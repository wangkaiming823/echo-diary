"""Convert MLX-LM Qwen3 dense MLP and attention LoRA weights into a llama.cpp adapter.

Usage: python convert.py adapters.safetensors out.gguf
This reads only the adapter, optional adjacent adapter_config.json, and the
local GGUF base header. No network requests or MLX installation are needed.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import tempfile
from pathlib import Path

import gguf
import numpy as np
from safetensors import deserialize

ROOT = Path(__file__).resolve().parent
DEFAULT_BASE = ROOT / "Qwen3-0.6B-Q4_K_M.gguf"
KEY = re.compile(
    r"(?P<prefix>(?:\w+\.)*)layers\.(?P<layer>\d+)\.(?P<type>mlp|self_attn)\."
    r"(?P<proj>down|up|gate|q|k|v|o)_proj\.lora_(?P<part>a|b)"
)
PROJS = ("down", "up", "gate")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def matrix(item):
    """Decode MLX BF16 without narrowing to FP16 before checking the range."""
    dtype, buf = item["dtype"], item["data"]
    if dtype == "BF16":
        result = (np.frombuffer(buf, "<u2").astype("<u4") << 16).view("<f4")
    elif dtype in ("F16", "F32"):
        result = np.frombuffer(buf, "<f2" if dtype == "F16" else "<f4")
    else:
        raise ValueError(f"Unsupported adapter dtype {dtype!r}")
    return result.reshape(item["shape"])


def expected_shapes(base, layers, rank):
    reader = gguf.GGUFReader(str(base))
    arch = reader.fields["general.architecture"].contents()
    require(arch == "qwen3", f"Expected qwen3, found {arch}")
    count = int(reader.fields[arch + ".block_count"].contents())
    require(
        count == 28 and 0 < layers <= count,
        f"Unexpected block/layer count: {count}/{layers}",
    )
    tensors = {t.name: tuple(map(int, t.shape)) for t in reader.tensors}
    result = {}
    for layer in range(count - layers, count):
        for key, dims in {
            "q": (1024, 2048),
            "k": (1024, 1024),
            "v": (1024, 1024),
            "output": (2048, 1024),
        }.items():
            target = f"blk.{layer}.attn_{key}.weight"
            inputs, outputs = tensors[target]
            require(
                (inputs, outputs) == dims,
                f"Unexpected attention dimensions at {target}",
            )
            result[target + ".lora_a"] = (inputs, rank)
            result[target + ".lora_b"] = (rank, outputs)
        for projection in PROJS:
            target = f"blk.{layer}.ffn_{projection}.weight"
            # GGUF dimensions are fastest axis first, i.e. (input, output).
            inputs, outputs = tensors[target]
            require(
                (inputs, outputs)
                == ((3072, 1024) if projection == "down" else (1024, 3072)),
                f"Unexpected Qwen3-0.6B dimensions at {target}",
            )
            result[target + ".lora_a"] = (inputs, rank)
            result[target + ".lora_b"] = (rank, outputs)
    return arch, result


def read_adapter(src, expected, dtype):
    require(
        src.is_file() and src.stat().st_size <= 256 * 1024**2,
        "Expected a small local LoRA safetensors file",
    )
    raw = deserialize(src.read_bytes())
    tensors, prefixes = {}, set()
    for name, item in raw:
        match = KEY.fullmatch(name)
        require(match, f"Unknown tensor {name}. Refusing to drop unrelated weights.")
        prefixes.add(match["prefix"])
        projection = match["proj"]
        if match["type"] == "self_attn":
            field = "attn_" + ("output" if projection == "o" else projection)
        else:
            field = "ffn_" + projection
        target = f"blk.{int(match['layer'])}.{field}.weight.lora_{match['part']}"
        require(
            target in expected and target not in tensors,
            f"Unexpected or duplicate tensor {name}",
        )
        require(
            tuple(item["shape"]) == expected[target],
            f"{name} has shape {tuple(item['shape'])}, expected MLX {expected[target]}",
        )
        original = matrix(item)
        require(np.isfinite(original).all(), f"{name} contains NaN or infinity")
        if dtype == np.float16:
            require(
                np.abs(original).max() <= 65504,
                f"{name} overflows FP16. Use --precision f32.",
            )
        # MLX computes (x @ A) @ B, using A[in,r] / B[r,out]. gguf-py
        # reverses the numpy array dimensions when writing the GGUF header.
        # llama.cpp needs ggml ne(A)=(in,r), ne(B)=(r,out), so write both T.
        tensors[target] = np.ascontiguousarray(original.T, dtype=dtype)
    require(len(prefixes) == 1, "Mixed or missing model prefixes")
    missing = expected.keys() - tensors.keys()
    require(not missing, f"Missing {len(missing)} tensors: {sorted(missing)[:4]}")
    return tensors


def validate_config(src, rank, scale, layers):
    config = src.with_name("adapter_config.json")
    if not config.is_file():
        return
    info = json.loads(config.read_text(encoding="utf8"))
    require(info.get("fine_tune_type", "lora") == "lora", "Expected plain MLX LoRA")
    params = info.get("lora_parameters", {})
    for key, requested in [("rank", rank), ("scale", scale)]:
        if key in params:
            require(
                math.isclose(float(params[key]), requested),
                f"--{key} {requested} disagrees with adapter_config.json ({params[key]})",
            )
    if "num_layers" in info:
        require(
            int(info["num_layers"]) == layers,
            "Layer count disagrees with adapter_config.json",
        )


def verify_gguf(path, arch, alpha, expected, tensors):
    reader = gguf.GGUFReader(str(path))
    for key, wanted in [
        ("general.architecture", arch),
        ("general.type", "adapter"),
        ("adapter.type", "lora"),
        ("adapter.lora.alpha", float(np.float32(alpha))),
    ]:
        require(reader.fields[key].contents() == wanted, f"Invalid metadata: {key}")
    require(
        len(reader.tensors) == len(tensors), "Wrong tensor count after serialization"
    )
    for tensor in reader.tensors:
        require(
            tuple(tensor.shape) == expected[tensor.name],
            f"Invalid GGML dimensions for {tensor.name}",
        )
        require(
            np.array_equal(tensor.data, tensors[tensor.name]),
            f"Roundtrip error in {tensor.name}",
        )


def convert(
    src: Path,
    dst: Path,
    base: Path = DEFAULT_BASE,
    *,
    rank=8,
    scale=4.0,
    layers=20,
    precision="f16",
):
    if src.is_dir():
        src = src / "adapters.safetensors"
    require(
        src.suffix == ".safetensors" and dst.suffix == ".gguf",
        "Expected input .safetensors and output .gguf",
    )
    require(dst.resolve() != base.resolve(), "Refusing to overwrite base model")
    require(
        0 < rank <= 128 and math.isfinite(scale) and 0 < scale <= 10000,
        "Invalid rank or scale",
    )
    validate_config(src, rank, scale, layers)
    arch, expected = expected_shapes(base, layers, rank)
    tensors = read_adapter(
        src, expected, {"f16": np.float16, "f32": np.float32}[precision]
    )
    # MLX applies self.scale directly. llama.cpp applies adapter_scale * alpha/rank.
    # To match MLX use alpha=rank*scale and set node-llama-cpp's runtime scale to 1.
    alpha = float(rank * scale)
    dst.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        prefix="." + dst.stem + "-", suffix=".gguf", dir=dst.parent, delete=False
    ) as f:
        tmp = Path(f.name)
    try:
        writer = gguf.GGUFWriter(str(tmp), arch=arch)
        try:
            writer.add_type(gguf.GGUFType.ADAPTER)
            writer.add_name("Echo Qwen3 0.6B Diary LoRA")
            writer.add_string(gguf.Keys.Adapter.TYPE, "lora")
            writer.add_float32(gguf.Keys.Adapter.LORA_ALPHA, alpha)
            for name in sorted(tensors):
                writer.add_tensor(name, tensors[name])
            writer.write_header_to_file()
            writer.write_kv_data_to_file()
            writer.write_tensors_to_file()
        finally:
            writer.close()
        verify_gguf(tmp, arch, alpha, expected, tensors)
        os.replace(tmp, dst)
    finally:
        tmp.unlink(missing_ok=True)
    return {
        "output": str(dst),
        "bytes": dst.stat().st_size,
        "architecture": arch,
        "tensors": len(tensors),
        "precision": precision,
        "layers": layers,
        "rank": rank,
        "mlx_scale": scale,
        "gguf_alpha": alpha,
        "node_scale": 1,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="MLX folder or adapters.safetensors")
    parser.add_argument("output", type=Path, help="GGUF adapter output")
    parser.add_argument(
        "--base", type=Path, default=DEFAULT_BASE, help="Local Qwen3-0.6B GGUF"
    )
    parser.add_argument("--rank", type=int, default=8)
    parser.add_argument("--scale", type=float, default=4.0)
    parser.add_argument("--layers", type=int, default=20)
    parser.add_argument("--precision", choices=["f16", "f32"], default="f16")
    args = parser.parse_args()
    try:
        result = convert(
            args.input,
            args.output,
            args.base,
            rank=args.rank,
            scale=args.scale,
            layers=args.layers,
            precision=args.precision,
        )
    except (ValueError, KeyError, OSError) as error:
        parser.error(str(error))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
