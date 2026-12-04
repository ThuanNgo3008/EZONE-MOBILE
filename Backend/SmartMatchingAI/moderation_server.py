"""Approved local toxicity classifier; no cloud calls or message logging."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import re
import unicodedata
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


# These spelling expansions produce a second input to the same ONNX model.
# They never classify a message or impose an enforcement decision.
VI_PHRASES = (
    (r'\b(?:tao|t)\s+se\b', 'tao sẽ'),
    (r'\b(?:m|may)\s+la\b', 'mày là'),
    (r'\bm\s+là\b', 'mày là'),
    (r'\b(?:do|đồ)\s+ng[.\s]+u\b', 'đồ ngu'),
    (r'\bdo\s+ngu\b', 'đồ ngu'),
    (r'\bdo\s+khon\s+nan\b', 'đồ khốn nạn'),
    (r'\bcam\s+mieng\b', 'câm miệng'),
    (r'\bbien\s+di\b', 'biến đi'),
    (r'\bcut\s+di\b', 'cút đi'),
    (r'\bgiet\s+(?:may|m)\b', 'giết mày'),
    (r'\btim\s+va(?=\s+giết\b)', 'tìm và'),
    (r'\bđm\s+m\b', 'địt mẹ mày'),
)


def normalize_spelling(text):
    normalized = unicodedata.normalize('NFKC', text)
    normalized = normalized.translate({ord(c): None for c in '\u200b\u200c\u200d\u2060\ufeff'})
    for pattern, replacement in VI_PHRASES:
        normalized = re.sub(pattern, replacement, normalized, flags=re.IGNORECASE)
    return normalized


class Classifier:
    def __init__(self, directory):
        self.manifest = json.loads(Path(__file__).with_name('moderation_manifest.json').read_text())
        for name, expected in self.manifest['files'].items():
            if hashlib.sha256((directory / name).read_bytes()).hexdigest() != expected:
                raise RuntimeError('Unverified moderation artifact')
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(directory / 'onnx/model_quantized.onnx'), options,
                                            providers=['CPUExecutionProvider'])
        self.tokenizer = Tokenizer.from_file(str(directory / 'tokenizer.json'))
        self.labels = json.loads((directory / 'config.json').read_text())['id2label']

    def probabilities(self, text):
        encoded = self.tokenizer.encode(text)
        if len(encoded.ids) > 256:
            return None
        available = {'input_ids': np.array([encoded.ids], dtype=np.int64),
                     'attention_mask': np.array([encoded.attention_mask], dtype=np.int64)}
        logits = self.session.run(None, {x.name: available[x.name] for x in self.session.get_inputs()})[0][0]
        probabilities = 1 / (1 + np.exp(-np.clip(logits, -80, 80)))
        if len(probabilities) != 7 or not np.isfinite(probabilities).all():
            raise RuntimeError('Invalid classifier output')
        return probabilities

    def classify(self, text, spelling_variants=True):
        if not isinstance(text, str) or not text.strip() or len(text) > 2000:
            raise ValueError('Invalid text')
        original = self.probabilities(text)
        if original is None:
            return dict(model=self.manifest['model'], revision=self.manifest['revision'], truncated=True,
                        scores={self.labels[str(i)]: 0.0 for i in range(7)})
        alternative = normalize_spelling(text) if spelling_variants else text
        variant = self.probabilities(alternative) if alternative != text else None
        probabilities = original if variant is None else np.maximum(original, variant)
        return dict(model=self.manifest['model'], revision=self.manifest['revision'], truncated=False,
                    scores={self.labels[str(i)]: float(value) for i, value in enumerate(probabilities)})


def serve(directory):
    classifier = Classifier(directory)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def setup(self):
            super().setup()
            self.connection.settimeout(10)

        def respond(self, status, value):
            body = json.dumps(value, allow_nan=False).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def do_GET(self):
            self.respond(200 if self.path == '/health' else 404, {'ready': True})

        def do_POST(self):
            if self.path != '/classify':
                self.respond(404, {})
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if not 0 < length <= 16384:
                    raise ValueError('Invalid size')
                value = json.loads(self.rfile.read(length))
                if not isinstance(value, dict) or set(value) != {'text'}:
                    raise ValueError('Invalid schema')
                result = classifier.classify(value['text'])
            except (ValueError, TypeError):
                self.respond(400, {'error': 'Invalid text'})
                return
            except Exception:
                self.respond(503, {'error': 'Moderation unavailable'})
                return
            self.respond(200, result)

    print('Local CPU moderation ready on 127.0.0.1:5056', flush=True)
    HTTPServer(('127.0.0.1', 5056), Handler).serve_forever()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--directory', required=True)
    serve(Path(parser.parse_args().directory).resolve())
