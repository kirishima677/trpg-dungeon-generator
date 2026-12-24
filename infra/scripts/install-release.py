#!/usr/bin/env python3
"""Verify and activate a release on the SSM-managed instance. No build or DB work."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile

MAX_BYTES = 128 * 1024 * 1024
MAX_FILES = 10_000
FILES = ("dist.zip", "sbom.cdx.json", "release-manifest.json", "SHA256SUMS")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_regular(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_size <= MAX_BYTES,
            f"Invalid file: {path}")
    return path.read_bytes()


def digest(name, data):
    return {"path": name, "bytes": len(data), "sha256": sha(data)}


def valid_path(path):
    return (isinstance(path, str)
            and not re.search(r"[\\:\x00-\x1f\x7f]", path)
            and not any(part in ("", ".", "..", "__proto__", "prototype", "constructor")
                        for part in path.split("/")))


def extract_verified(candidate, staging, release_id):
    """Extract only verified regular entries; the staging directory is not served."""
    manifest_bytes = read_regular(candidate / "release-manifest.json")
    require(sha(manifest_bytes) == release_id, "Unexpected manifest digest")
    manifest = json.loads(manifest_bytes)
    require(manifest["schemaVersion"] == 1
            and manifest["sbomScope"] == "npm-lockfile-runtime-dependencies"
            and bool(re.fullmatch(r"[0-9a-f]{40}", manifest["source"]["commit"])),
            "Invalid manifest schema or commit")
    archive = read_regular(candidate / "dist.zip")
    sbom = read_regular(candidate / "sbom.cdx.json")
    entries = [digest("dist.zip", archive), digest("sbom.cdx.json", sbom),
               digest("release-manifest.json", manifest_bytes)]
    require(manifest["archive"] == entries[0] and manifest["sbom"] == entries[1],
            "Artifact digest mismatch")
    require(read_regular(candidate / "SHA256SUMS") ==
            "".join(f"{entry['sha256']}  {entry['path']}\n" for entry in entries).encode(),
            "Checksum sidecar mismatch")
    listing = manifest["files"]
    require(isinstance(listing, list) and 0 < len(listing) <= MAX_FILES,
            "Invalid manifest file count")
    expected = {}
    for entry in listing:
        name = entry["path"]
        require(valid_path(name) and name not in expected, "Unsafe or duplicate manifest path")
        expected[name] = entry
    require("index.html" in expected, "Missing index.html")

    with zipfile.ZipFile(candidate / "dist.zip") as zipped:
        infos = zipped.infolist()
        require(len(infos) == len(expected) and
                sum(info.file_size for info in infos) <= MAX_BYTES, "ZIP size/count mismatch")
        seen = set()
        for info in infos:
            name = info.filename
            mode = info.external_attr >> 16
            require(valid_path(name) and name in expected and name not in seen
                    and not info.is_dir() and stat.S_IFMT(mode) in (0, stat.S_IFREG)
                    and not info.flag_bits & 1, "Unsafe ZIP entry")
            require(info.file_size == expected[name]["bytes"], "ZIP entry size mismatch")
            seen.add(name)
            data = zipped.read(info)
            require(digest(name, data) == expected[name], "ZIP entry digest mismatch")
            destination = staging / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open("xb") as output:
                output.write(data)
            destination.chmod(0o644)
    return manifest


def activate(root, candidate, release_id, smoke):
    """Serialize deployments. Before activation, failures leave current untouched."""
    require(bool(re.fullmatch(r"[0-9a-f]{64}", release_id)), "Invalid release identifier")
    root.mkdir(parents=True, exist_ok=True)
    releases = root / "releases"
    assets = root / "assets"
    releases.mkdir(exist_ok=True)
    assets.mkdir(exist_ok=True)
    with (root / ".deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        with tempfile.TemporaryDirectory(dir=releases, prefix=".stage-") as temporary:
            staged = Path(temporary) / "dist"
            staged.mkdir(mode=0o755)
            manifest = extract_verified(candidate, staged, release_id)
            final = releases / release_id

            # Existing releases and immutable assets are never overwritten.
            if final.exists():
                actual = {str(path.relative_to(final)) for path in final.rglob("*") if path.is_file()}
                require(actual == {entry["path"] for entry in manifest["files"]},
                        "Existing release file set differs")
                for entry in manifest["files"]:
                    require(digest(entry["path"], read_regular(final / entry["path"])) == entry,
                            "Existing release differs")
            asset_entries = [entry for entry in manifest["files"] if entry["path"].startswith("assets/")]
            for entry in asset_entries:
                target = assets / entry["path"].removeprefix("assets/")
                if target.exists() or target.is_symlink():
                    require(digest(entry["path"], read_regular(target)) == entry,
                            f"Immutable asset collision: {entry['path']}")

            for entry in asset_entries:
                target = assets / entry["path"].removeprefix("assets/")
                if not target.exists():
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as file:
                        temporary_asset = Path(file.name)
                    try:
                        shutil.copyfile(staged / entry["path"], temporary_asset)
                        temporary_asset.chmod(0o644)
                        # Atomic creation without overwriting a published asset.
                        os.link(temporary_asset, target)
                    finally:
                        temporary_asset.unlink(missing_ok=True)

            if not final.exists():
                os.rename(staged, final)
            # Temporary symlink is on the same filesystem as current.
            next_link = Path(temporary) / "next"
            next_link.symlink_to(final.resolve(), target_is_directory=True)
            os.replace(next_link, root / "current")
            # No automatic rollback: a browser might already have migrated its DB.
            try:
                smoke(final)
            except Exception as exc:
                raise RuntimeError(f"Activated {release_id}, but smoke failed; investigate current state") from exc
            return manifest


def command(*args):
    subprocess.run(args, check=True)


def main():
    require(len(sys.argv) == 3, "Usage: trpg-deploy manifest-sha256 upload-uuid")
    release_id, upload = sys.argv[1:]
    require(bool(re.fullmatch(r"[0-9a-f]{64}", release_id)), "Invalid manifest SHA")
    require(bool(re.fullmatch(r"[0-9a-f-]{36}", upload)), "Invalid upload ID")
    config = json.loads(Path("/etc/trpg/target.json").read_text())
    root = Path("/opt/trpg")
    command("systemctl", "is-active", "caddy")
    with tempfile.TemporaryDirectory(prefix="trpg-candidate-") as temporary:
        candidate = Path(temporary)
        for name in FILES:
            command("aws", "s3api", "get-object", "--no-cli-pager",
                    "--region", config["region"], "--bucket", config["bucket"],
                    "--expected-bucket-owner", config["account_id"],
                    "--key", f"releases/{release_id}/{upload}/{name}", str(candidate / name))

        def smoke(final):
            # Verify the active file over the actual web server, not just on disk.
            received = subprocess.check_output([
                "curl", "--fail", "--silent", "--show-error", "--max-time", "15",
                "--noproxy", "*", "http://127.0.0.1:8080/",
            ])
            require(sha(received) == sha(read_regular(final / "index.html")), "HTTP index mismatch")

        manifest = activate(root, candidate, release_id, smoke)
        print(json.dumps({"active": release_id, "commit": manifest["source"]["commit"]}))


if __name__ == "__main__":
    main()
