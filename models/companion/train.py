"""Adapt attention and feed-forward projections using fictional conversations."""

import argparse
import json
import random
import re
import sys
import time
from pathlib import Path

import mlx.core as mx
import mlx.optimizers as opt
import numpy as np
from mlx import nn
from mlx.utils import tree_flatten
from mlx_lm.tuner.utils import linear_to_lora_layers
from mlx_lm.utils import load_model
from tokenizers import Tokenizer

parser = argparse.ArgumentParser()
parser.add_argument("--model", default="m3")
parser.add_argument("--data", default="samples")
parser.add_argument("--out", default="runs/base")
parser.add_argument("--batch", default=4, type=int)
parser.add_argument("--layers", default=20, type=int)
parser.add_argument("--epochs", default=1, type=int)
parser.add_argument("--rate", default=0.000093, type=float)
parser.add_argument("--save", default=137, type=int)
parser.add_argument("--check", default=False, action="store_true")
parser.add_argument("--init", default=None)
args = parser.parse_args()
BASE = Path(args.model)
OUT = Path(args.out)
OUT.mkdir(parents=True, exist_ok=True)
rng = random.Random(4117)
mx.random.seed(4117)
np.random.seed(4117)
mx.set_cache_limit(520 * 1024 * 1024)
print("model", BASE, "batch", args.batch, flush=True)
model, config = load_model(BASE, lazy=True)
model.set_dtype(mx.bfloat16, predicate=lambda x: x == mx.float16)
mx.eval(model.parameters())
tok = Tokenizer.from_file(str(BASE / "tokenizer.json"))
wrap = {
    "reply": "读朋友刚写的日记。接住其中一个细节，自然地追问一句。",
    "revisit": "过几天再关心朋友的这件事。只问一句，别预设结果。",
    "review": "读朋友的前后两篇日记。通过两个细节的变化，问一句让人想回顾的问题。",
    "comfort": "听朋友分享今天的事。说一句体贴的心里话，不追问。",
    "reflect": "对照前后两篇日记。用一句温柔的话说出你在细节中发现的变化，不追问。",
}


def quote(text, answer):
    # A continuous excerpt anchors attention on a real detail. During training,
    # choose the clause closest to the author's target response.
    parts = [
        p.strip() for p in re.split(r"[。！？，；,?!\n]", text) if len(p.strip()) >= 2
    ]

    def score(p):
        grams = sum(
            len(k) ** 1.25
            for i in range(len(p))
            for n in (2, 3)
            if len(k := p[i : i + n]) == n and k in answer
        )
        return grams + 0.2 * sum(ch in answer for ch in p) + len(p) * 0.01

    return "“" + max(parts or [text], key=score) + "”"


def encode(mode, earlier, latest, answer=""):
    body = ("当时：" + earlier + "\n后来：" if earlier else "") + latest
    prefix = (
        "<|im_start|>system\n"
        + wrap[mode]
        + "<|im_end|>\n<|im_start|>user\n"
        + body
        + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
    )
    ref = (
        quote(earlier, answer) + " → "
        if earlier and mode in ("review", "reflect")
        else ""
    ) + quote(latest, answer)
    return (
        tok.encode(prefix, add_special_tokens=False).ids
        + tok.encode(ref + "\n", add_special_tokens=False).ids
    )


stop = tok.token_to_id("<|im_end|>")
if args.check:
    for mode, earlier, latest in [
        ("reply", "", "到家才发现小猫在门口等我。"),
        ("revisit", "", "明天约老同学去看日出，担心起不来。"),
    ]:
        ids = encode(mode, earlier, latest)
        print("test tokens", ids)
        for _ in range(10):
            logits = model(mx.array([ids]))[0, -1]
            chosen = np.argsort(np.array(logits.astype(mx.float32)))[-4:][::-1]
            print(chosen.tolist(), tok.decode(chosen.tolist()), flush=True)
            ids.append(int(chosen[0]))
    print("check OK")
    sys.exit()
model.freeze()
lora = {
    "keys": [
        "mlp.down_proj",
        "mlp.gate_proj",
        "mlp.up_proj",
        "self_attn.q_proj",
        "self_attn.k_proj",
        "self_attn.o_proj",
        "self_attn.v_proj",
    ],
    "rank": 8,
    "scale": 4.0,
    "dropout": 0.045,
}
linear_to_lora_layers(model, args.layers, lora)
if args.init:
    model.load_weights(args.init, strict=False)
trainable = dict(tree_flatten(model.trainable_parameters()))
assert len(trainable) == args.layers * 14
(OUT / "adapter_config.json").write_text(
    json.dumps(
        {"fine_tune_type": "lora", "num_layers": args.layers, "lora_parameters": lora}
    )
)
print("params", sum(arr.size for arr in trainable.values()), flush=True)
trainset = []
devset = []
seen = set()
for series in sorted(Path(args.data).glob("*.txt")):
    rows = []
    for line in series.read_text().splitlines():
        if not line.strip():
            continue
        cols = line.strip().split("|")
        assert len(cols) == 4, (series, line)
        mode, earlier, latest, answer = cols
        assert (
            mode in wrap
            and latest
            and answer.endswith("。" if mode in ("comfort", "reflect") else "？")
            and (mode not in ("review", "reflect") or earlier)
            and answer not in seen
            and "<|" not in line
        ), (series, line)
        seen.add(answer)
        ids = encode(mode, earlier, latest, answer)
        target = tok.encode(answer, add_special_tokens=False).ids + [stop]
        rows.append((ids, target))
    rng.shuffle(rows)
    devset.extend(rows[:4])
    trainset.extend(rows[4:])
print(
    "sequences",
    len(trainset),
    "held out",
    len(devset),
    "width",
    max(len(x[0]) + len(x[1]) for x in trainset),
    "response",
    max(len(x[1]) for x in trainset),
    flush=True,
)


def batches(examples, shuffle=True):
    data = sorted(
        examples,
        key=lambda x: len(x[0]) + len(x[1]) + (rng.randint(-10, 10) if shuffle else 0),
    )
    batches = [
        data[i : i + args.batch]
        for i in range(0, len(data) - args.batch + 1, args.batch)
    ]
    if shuffle:
        rng.shuffle(batches)
    for b in batches:
        width = 16 * ((max(len(x[0]) + len(x[1]) for x in b) + 15) // 16)
        rw = 8 * ((max(len(x[1]) for x in b) + 7) // 8)
        X = np.zeros((args.batch, width), dtype=np.int32)
        Y = np.zeros((args.batch, rw), dtype=np.int32)
        idx = np.zeros_like(Y)
        mask = np.zeros_like(Y)
        for i, (src, dst) in enumerate(b):
            X[i, : len(src) + len(dst)] = src + dst
            Y[i, : len(dst)] = dst
            idx[i, : len(dst)] = np.arange(len(src) - 1, len(src) + len(dst) - 1)
            mask[i, : len(dst)] = 1
        yield tuple(mx.array(x) for x in [X, Y, idx, mask])


def loss(model, x, y, idx, mask):
    net = model.model
    hidden = net(x)
    pred = net.embed_tokens.as_linear(hidden[mx.arange(x.shape[0])[:, None], idx])
    return (
        mx.sum(nn.losses.cross_entropy(pred, y).astype(mx.float32) * mask) / mask.sum()
    )


def save(i):
    mx.save_safetensors(
        str(OUT / f"step-{i:04d}.safetensors"),
        dict(tree_flatten(model.trainable_parameters())),
    )


def validate():
    model.eval()
    vals = [loss(model, *b).item() for b in batches(devset, False)]
    model.train()
    return float(np.mean(vals))


n = len(trainset) // args.batch * args.epochs
lr = opt.join_schedules(
    [
        opt.linear_schedule(args.rate * 0.15, args.rate, 12),
        opt.cosine_decay(args.rate, max(1, n - 12), end=args.rate * 0.14),
    ],
    [12],
)
optimizer = opt.AdamW(learning_rate=lr, weight_decay=0.008)
loss_grad = nn.value_and_grad(model, loss)


def update(*batch):
    v, g = loss_grad(model, *batch)
    g, norm = opt.clip_grad_norm(g, 1.0)
    optimizer.update(model, g)
    return v, norm


t = time.time()
print("dev loss at start", round(validate(), 4), flush=True)
i = 0
acc = []
for epoch in range(args.epochs):
    for b in batches(trainset):
        i += 1
        val, gn = update(*b)
        mx.eval(val, gn, model.trainable_parameters(), optimizer.state)
        acc.append(val.item())
        if not np.isfinite(acc[-1]):
            raise ArithmeticError("bad gradient")
        if i % 15 == 0 or i in (1, 3):
            print(
                f"step {i}/{n} {np.mean(acc):.3f} loss {gn.item():.2f} norm "
                f"{mx.get_peak_memory() / 1e9:.2f}GB peak {time.time() - t:.2f}s elapsed",
                flush=True,
            )
            acc = []
        if i % args.save == 0 or i == n:
            save(i)
            print("step", i, "dev loss", round(validate(), 4), flush=True)
        time.sleep(0.025)
