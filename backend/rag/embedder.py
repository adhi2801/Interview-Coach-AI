"""
Turns a sentence into numbers, so that similar questions can be found.

all-MiniLM-L6-v2 on ONNX Runtime, a tenth of what PyTorch needs. The weights
are the same, and so are the numbers (to 0.0000004), which is why embeddings
stored before the change still match.

    python -m rag.embedder     downloads the pinned files (Docker build, CI)

Without that they are downloaded on first use.
"""

import hashlib
import os
import urllib.request
from pathlib import Path

import numpy as np

HOME = Path(os.getenv("EMBEDDER_DIR") or Path(__file__).resolve().parent / "files")
SOURCE = "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/"
FILES = {
    "model.onnx": ("onnx/model.onnx", "6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452"),
    "tokenizer.json": ("tokenizer.json", "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037"),
}
MOST_TOKENS = 256  # what the model was trained on; the rest of a text is ignored
BATCH = 16


def fetch() -> None:
    HOME.mkdir(parents=True, exist_ok=True)
    for name, (path, sha256) in FILES.items():
        if (HOME / name).exists():
            continue
        with urllib.request.urlopen(SOURCE + path, timeout=120) as answer:  # noqa: S310 - the https address above
            data = answer.read()
        if hashlib.sha256(data).hexdigest() != sha256:
            raise RuntimeError(f"{path} is not the file we checked")
        part = HOME / f"{name}.{os.getpid()}"
        part.write_bytes(data)
        part.replace(HOME / name)  # whole or not at all


class Embedder:
    def __init__(self):
        import onnxruntime
        from tokenizers import Tokenizer

        fetch()
        self._tokenizer = Tokenizer.from_file(str(HOME / "tokenizer.json"))
        self._tokenizer.enable_truncation(MOST_TOKENS)
        self._tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")  # noqa: S106 - not a password
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = 1
        options.enable_cpu_mem_arena = False  # gives memory back after a batch
        self._model = onnxruntime.InferenceSession(str(HOME / "model.onnx"), options, providers=["CPUExecutionProvider"])

    def encode(self, texts: list[str]) -> np.ndarray:
        """One row of length 1 for each text."""
        rows = [np.zeros((0, 384), np.float32)]
        for i in range(0, len(texts), BATCH):
            tokens = self._tokenizer.encode_batch(list(texts[i:i + BATCH]))
            ids = np.array([t.ids for t in tokens], np.int64)
            mask = np.array([t.attention_mask for t in tokens], np.int64)
            words = self._model.run(None, {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)})[0]
            row = (words * mask[..., None]).sum(1) / mask.sum(1, keepdims=True)
            rows.append((row / np.linalg.norm(row, axis=1, keepdims=True)).astype(np.float32))
        return np.concatenate(rows)


if __name__ == "__main__":
    fetch()
    print("embedder: ready")
