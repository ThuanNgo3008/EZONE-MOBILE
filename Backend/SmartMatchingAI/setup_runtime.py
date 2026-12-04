"""Explicit operator setup; public pinned artifacts only, never preference data."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import urllib.request
import venv

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", required=True)
    args = parser.parse_args()
    root = Path(args.directory).resolve()
    root.mkdir(parents=True, exist_ok=True)
    environment = root / "venv"
    if not environment.exists():
        venv.EnvBuilder(with_pip=True, system_site_packages=True).create(environment)
    python = environment / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
    subprocess.run([str(python), "-m", "pip", "install", "onnxruntime==1.23.2"], check=True)
    manifest = json.loads(Path(__file__).with_name("model_manifest.json").read_text())
    for name, expected in manifest["files"].items():
        target = root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            url = f"https://huggingface.co/{manifest['model']}/resolve/{manifest['revision']}/{name}"
            # urllib does not load Hugging Face account tokens or execute remote code.
            urllib.request.urlretrieve(url, target)
        if hashlib.sha256(target.read_bytes()).hexdigest() != expected:
            raise RuntimeError(f"Artifact hash mismatch: {name}")
    subprocess.run([str(python), "-c", "import onnxruntime, tokenizers, numpy; print('CPU runtime imports passed')"], check=True)
    print(f"Pinned model ready at {root}")
