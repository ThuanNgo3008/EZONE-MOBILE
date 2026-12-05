"""Explicit approved artifact/runtime setup, outside the repository."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import urllib.request
import venv

parser = argparse.ArgumentParser()
parser.add_argument('--directory', required=True)
directory = Path(parser.parse_args().directory).resolve()
directory.mkdir(parents=True, exist_ok=True)
environment = directory / 'venv'
if not environment.exists():
    venv.EnvBuilder(with_pip=True, system_site_packages=True).create(environment)
python = environment / ('Scripts/python.exe' if sys.platform == 'win32' else 'bin/python')
subprocess.run([str(python), '-m', 'pip', 'install', 'onnxruntime==1.23.2', 'tokenizers==0.22.2'], check=True)
manifest = json.loads(Path(__file__).with_name('moderation_manifest.json').read_text())
for name, expected in manifest['files'].items():
    target = directory / name
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        urllib.request.urlretrieve(f"https://huggingface.co/{manifest['model']}/resolve/{manifest['revision']}/{name}", target)
    if hashlib.sha256(target.read_bytes()).hexdigest() != expected:
        raise RuntimeError(f'Unverified artifact: {name}')
print('Approved moderation runtime and model verified')
