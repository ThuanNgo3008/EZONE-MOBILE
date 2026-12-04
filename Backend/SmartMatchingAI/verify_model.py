"""Small real-inference smoke check, not a compatibility-quality benchmark."""
import argparse
import json
from pathlib import Path
from server import Embedder

parser = argparse.ArgumentParser()
parser.add_argument("--directory", required=True)
model = Embedder(Path(parser.parse_args().directory))
scores = model.rank([
    {"purpose": "Tìm bạn trò chuyện về âm nhạc", "interests": ["âm nhạc", "guitar"]},
    {"purpose": "Find friends to discuss music", "interests": ["music", "guitar"]},
    {"purpose": "Discuss competitive computer programming", "interests": ["algorithms", "coding"]},
])
assert scores["scores"][0]["purpose"] > scores["scores"][1]["purpose"] + .2
assert scores["scores"][0]["interests"] > scores["scores"][1]["interests"] + .2
for invalid in [[], [{"purpose": "", "interests": []}] * 2, [{"purpose": "music", "interests": ["music"], "email": "forbidden"}] * 2]:
    try:
        model.rank(invalid)
    except ValueError:
        continue
    raise AssertionError("Unexpected input accepted")
print(json.dumps({"checksPassed": 5, "actualInference": scores}, indent=2))
