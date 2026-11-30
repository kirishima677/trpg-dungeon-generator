#!/usr/bin/env python3
"""Install optional analyzers into ignored repository-local directories, never system locations."""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'node_modules/.cache'
BIN = CACHE / 'quality-cli/bin'
BIN.mkdir(parents=True, exist_ok=True)


def run(*args, **kwargs):
    subprocess.run(args, cwd=ROOT, check=True, **kwargs)


def download(url, destination, checksum=None):
    with urllib.request.urlopen(url) as response, destination.open('wb') as out:
        shutil.copyfileobj(response, out, length=8 * 1024 * 1024)
    if checksum:
        digest = hashlib.sha256()
        with destination.open('rb') as stream:
            while chunk := stream.read(8 * 1024 * 1024):
                digest.update(chunk)
        if digest.hexdigest() != checksum:
            raise RuntimeError('Release checksum mismatch: ' + destination.name)


venv = CACHE / 'quality-semgrep'
if not (venv / 'bin/semgrep').exists():
    if shutil.which('uv'):
        env = {**os.environ, 'UV_CACHE_DIR': str(CACHE / 'uv'), 'UV_PYTHON_INSTALL_DIR': str(CACHE / 'python')}
        run('uv', 'venv', '--python', '3.12', str(venv), env=env)
        run('uv', 'pip', 'install', '--python', str(venv / 'bin/python'), 'semgrep==1.187.0', env=env)
    else:
        if sys.version_info[:2] != (3, 12):
            raise RuntimeError('Use Python 3.12 or install uv; Semgrep environment was not created.')
        run(sys.executable, '-m', 'venv', str(venv))
        run(str(venv / 'bin/pip'), 'install', 'semgrep==1.187.0')

if not (BIN / 'tokei').exists():
    env = dict(os.environ)
    # Some local Apple linkers do not understand the newer SDK's architecture tags.
    compatible = Path('/Library/Developer/CommandLineTools/SDKs/MacOSX15.4.sdk')
    if platform.system() == 'Darwin' and compatible.exists():
        env['SDKROOT'] = str(compatible)
    run('cargo', 'install', '--locked', '--root', str(BIN.parent), 'tokei', '--version', '15.0.0', env=env)

if not (BIN / 'cloc').exists() and not shutil.which('cloc'):
    file = BIN / 'cloc'
    download('https://raw.githubusercontent.com/AlDanial/cloc/v2.10/cloc', file)
    file.chmod(0o755)

system = platform.system()
arch = 'aarch64' if platform.machine() in ('arm64', 'aarch64') else 'x86_64'
triple = arch + ('-apple-darwin' if system == 'Darwin' else '-unknown-linux-gnu')
if not (BIN / 'lychee').exists():
    name = 'lychee-' + triple + '.tar.gz'
    url = 'https://github.com/lycheeverse/lychee/releases/download/lychee-v0.24.2/' + name
    checksum = urllib.request.urlopen(url + '.sha256').read().decode().split()[0]
    archive = CACHE / 'lychee.tar.gz'
    download(url, archive, checksum)
    with tarfile.open(archive) as tar:
        for entry in tar.getmembers():
            if Path(entry.name).name == 'lychee':
                entry.name = 'lychee'
                tar.extract(entry, BIN, filter='data')
    (BIN / 'lychee').chmod(0o755)
    archive.unlink()

if '--codeql' in sys.argv:
    target = CACHE / 'quality-codeql'
    if not (target / 'codeql/codeql').exists():
        if system == 'Darwin':
            run('arch', '-x86_64', '/usr/bin/true')  # Rosetta is a prerequisite, never installed by this script.
        elif arch != 'x86_64':
            raise RuntimeError('This pinned CodeQL bundle requires x86_64 Linux or macOS with Rosetta.')
        name = 'codeql-bundle-' + ('osx64' if system == 'Darwin' else 'linux64') + '.tar.zst'
        url = 'https://github.com/github/codeql-action/releases/download/codeql-bundle-v2.27.6/' + name
        checksum = urllib.request.urlopen(url + '.checksum.txt').read().decode().split()[0]
        archive = CACHE / name
        download(url, archive, checksum)
        target.mkdir(parents=True, exist_ok=True)
        run('tar', '-xf', str(archive), '-C', str(target))
        archive.unlink()
print(json.dumps({'installed_into': 'node_modules/.cache', 'semgrep': '1.187.0', 'tokei': '15.0.0', 'lychee': '0.24.2', 'codeql_requested': '--codeql' in sys.argv}))
