"""Reconstruct an MLX training model from a pinned Qwen3 GGUF."""

import argparse
import shutil
from pathlib import Path

import gguf
import numpy as np
from safetensors.numpy import save_file

parser = argparse.ArgumentParser()
parser.add_argument("gguf")
parser.add_argument("--out", default="m3")
args = parser.parse_args()
base = Path("model3")
out = Path(args.out)
out.mkdir(exist_ok=True)
r = gguf.GGUFReader(args.gguf)
fields = {
    "output_norm.weight": "norm.weight",
    "token_embd.weight": "embed_tokens.weight",
    "attn_norm.weight": "input_layernorm.weight",
    "ffn_norm.weight": "post_attention_layernorm.weight",
    "ffn_up.weight": "mlp.up_proj.weight",
    "ffn_down.weight": "mlp.down_proj.weight",
    "ffn_gate.weight": "mlp.gate_proj.weight",
    "attn_output.weight": "self_attn.o_proj.weight",
    **{
        f"attn_{name}.weight": "self_attn."
        + name
        + ("_proj" if len(name) == 1 else "")
        + ".weight"
        for name in ["q", "k", "v", "q_norm", "k_norm"]
    },
}
for f in [
    "tokenizer.json",
    "tokenizer_config.json",
    "config.json",
    "merges.txt",
    "vocab.json",
]:
    shutil.copy(base / f, out / f)
data = {}
for t in r.tensors:
    name = t.name
    root = "model."
    if name.startswith("blk."):
        _, layer, name = name.split(".", 2)
        root += "layers." + layer + "."
    key = root + fields[name]
    assert key not in data
    val = gguf.dequantize(t.data, t.tensor_type)
    data[key] = np.ascontiguousarray(
        val, dtype=np.float16 if val.ndim >= 2 else np.float32
    )
assert len(data) == 28 * 11 + 2
save_file(data, str(out / "model.safetensors"))
print(len(data), "persisted", flush=True)
