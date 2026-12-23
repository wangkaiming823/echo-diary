"""Download pinned public weights and tokenizer for local training only."""

import hashlib
import os
import subprocess
from pathlib import Path

MODEL = "https://huggingface.co/Qwen/Qwen3-0.6B/resolve/c1899de289a04d12100db370d81485cdf75e47ca/"
GGUF = "https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/"
FILES = {
    "config.json": "660db3b73d788119c04535e48cf9be5f55bc3100841a718637ae695b442f27dd",
    "merges.txt": "8831e4f1a044471340f7c0a83d7bd71306a5b867e95fd870f74d0c5308a904d5",
    "tokenizer.json": "aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4",
    "tokenizer_config.json": "d5d09f07b48c3086c508b30d1c9114bd1189145b74e982a265350c923acd8101",
    "vocab.json": "ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910",
}


def matches(path, digest):
    if not path.is_file():
        return False
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == digest


def download(url, path, digest):
    if matches(path, digest):
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".partial")
    try:
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--proto",
                "=https",
                "--retry",
                "2",
                "--max-time",
                "480",
                url + path.name,
                "-o",
                str(part),
            ],
            check=True,
        )
        if not matches(part, digest):
            raise ValueError("Checksum mismatch for " + path.name)
        os.replace(part, path)
    finally:
        part.unlink(missing_ok=True)


if __name__ == "__main__":
    for filename, digest in FILES.items():
        download(MODEL, Path("model3") / filename, digest)
    download(
        GGUF,
        Path("Qwen3-0.6B-Q4_K_M.gguf"),
        "ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a",
    )
    download(
        GGUF,
        Path("Qwen3-0.6B-Q6_K.gguf"),
        "1c15a88244c9e852516e5ba0e394fc97f2182f1f2757413fb99fe6a9214c033b",
    )
