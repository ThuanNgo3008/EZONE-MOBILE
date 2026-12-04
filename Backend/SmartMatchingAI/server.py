"""Loopback-only learned semantic inference. No Firebase, IDs, remote calls or body logs."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


class Embedder:
    def __init__(self, root):
        self.manifest = json.loads(Path(__file__).with_name("model_manifest.json").read_text())
        for name, expected in self.manifest["files"].items():
            if hashlib.sha256((root / name).read_bytes()).hexdigest() != expected:
                raise RuntimeError("Unverified model artifact")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(root / "onnx/model_quint8_avx2.onnx"), options,
                                            providers=["CPUExecutionProvider"])
        self.tokenizer = Tokenizer.from_file(str(root / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=128)
        self.tokenizer.enable_padding()

    def rank(self, preferences):
        if not isinstance(preferences, list) or not 2 <= len(preferences) <= 25:
            raise ValueError("Invalid batch")
        texts = []
        for item in preferences:
            if not isinstance(item, dict) or set(item) != {"purpose", "interests"}:
                raise ValueError("Invalid preferences")
            purpose, interests = item["purpose"], item["interests"]
            if not isinstance(purpose, str) or not purpose.strip() or len(purpose) > 160:
                raise ValueError("Invalid purpose")
            if not isinstance(interests, list) or not 1 <= len(interests) <= 10 or any(
                not isinstance(value, str) or not value.strip() or len(value) > 60 for value in interests
            ):
                raise ValueError("Invalid interests")
            texts.extend([purpose, ", ".join(interests)])
        encoded = self.tokenizer.encode_batch(texts)
        feed = {"input_ids": np.array([e.ids for e in encoded], dtype=np.int64),
                "attention_mask": np.array([e.attention_mask for e in encoded], dtype=np.int64),
                "token_type_ids": np.array([e.type_ids for e in encoded], dtype=np.int64)}
        inputs = {value.name: feed[value.name] for value in self.session.get_inputs()}
        hidden = self.session.run(None, inputs)[0]
        mask = feed["attention_mask"][:, :, None]
        vectors = (hidden * mask).sum(1) / np.maximum(mask.sum(1), 1)
        vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)
        scores = []
        for offset in range(2, len(vectors), 2):
            purpose = float(np.dot(vectors[0], vectors[offset]))
            interests = float(np.dot(vectors[1], vectors[offset + 1]))
            scores.append({"purpose": purpose, "interests": interests})
        return {"model": self.manifest["model"], "revision": self.manifest["revision"], "scores": scores}


def serve(root):
    model = Embedder(root)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def respond(self, status, value):
            body = json.dumps(value, allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass  # A cancelled caller must not trigger a second HTTP response.

        def do_GET(self):
            self.respond(200 if self.path == "/health" else 404, {"ready": True, "model": model.manifest["model"]})

        def do_POST(self):
            if self.path != "/rank":
                self.respond(404, {})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 65536:
                    raise ValueError("Invalid size")
                payload = json.loads(self.rfile.read(size))
                if set(payload) != {"preferences"}:
                    raise ValueError("Unexpected input")
                self.respond(200, model.rank(payload["preferences"]))
            except (ValueError, TypeError, KeyError):
                self.respond(400, {"error": "Invalid preferences"})
            except Exception:
                self.respond(503, {"error": "Inference unavailable"})

    print("Local CPU Smart Matching ready on 127.0.0.1:5055", flush=True)
    HTTPServer(("127.0.0.1", 5055), Handler).serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", required=True)
    serve(Path(parser.parse_args().directory).resolve())
