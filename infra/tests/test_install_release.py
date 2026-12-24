import hashlib
import importlib.util
import json
from pathlib import Path
import stat
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location(
    "installer", Path(__file__).resolve().parents[1] / "scripts/install-release.py")
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class InstallerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.root = self.base / "site"

    def candidate(self, name, entries, symlink=None):
        candidate = self.base / name
        candidate.mkdir()
        with zipfile.ZipFile(candidate / "dist.zip", "w") as archive:
            for path, data in entries.items():
                info = zipfile.ZipInfo(path)
                info.create_system = 3
                info.external_attr = ((stat.S_IFLNK if path == symlink else stat.S_IFREG) | 0o644) << 16
                archive.writestr(info, data)
        (candidate / "sbom.cdx.json").write_text('{"bomFormat":"CycloneDX","components":[]}')
        archive, sbom = [installer.digest(path, (candidate / path).read_bytes())
                         for path in ("dist.zip", "sbom.cdx.json")]
        manifest = {"schemaVersion": 1, "sbomScope": "npm-lockfile-runtime-dependencies",
                    "source": {"commit": "a" * 40}, "archive": archive, "sbom": sbom,
                    "files": [installer.digest(path, data) for path, data in entries.items()]}
        body = json.dumps(manifest).encode()
        (candidate / "release-manifest.json").write_bytes(body)
        (candidate / "SHA256SUMS").write_text("".join(
            f"{entry['sha256']}  {entry['path']}\n"
            for entry in (archive, sbom, installer.digest("release-manifest.json", body))))
        return candidate, hashlib.sha256(body).hexdigest()

    def install(self, candidate):
        return installer.activate(self.root, *candidate, lambda path: self.assertTrue(
            (path / "index.html").is_file()))

    def test_activation_retains_prior_release_and_immutable_assets(self):
        first = self.candidate("first", {"index.html": b"one", "assets/a.js": b"a"})
        second = self.candidate("second", {"index.html": b"two", "assets/b.js": b"b"})
        self.install(first)
        self.install(second)
        self.install(second)
        self.assertEqual((self.root / "current/index.html").read_bytes(), b"two")
        self.assertEqual((self.root / "releases" / first[1] / "index.html").read_bytes(), b"one")
        self.assertEqual((self.root / "assets/a.js").read_bytes(), b"a")
        self.assertEqual((self.root / "assets/b.js").read_bytes(), b"b")

    def test_bad_archive_or_collision_leaves_current(self):
        self.install(self.candidate("first", {"index.html": b"one", "assets/a.js": b"a"}))
        collision = self.candidate("collision", {"index.html": b"two", "assets/a.js": b"new"})
        with self.assertRaisesRegex(ValueError, "collision"):
            self.install(collision)
        bad = self.candidate("bad", {"index.html": b"three"})
        (bad[0] / "dist.zip").write_bytes(b"tampered")
        with self.assertRaisesRegex(ValueError, "digest"):
            self.install(bad)
        self.assertEqual((self.root / "current/index.html").read_bytes(), b"one")
        self.assertEqual((self.root / "assets/a.js").read_bytes(), b"a")

    def test_rejects_traversal_symlink_and_unexpected_manifest(self):
        for name, entries, symlink in [
            ("traversal", {"index.html": b"ok", "../outside": b"bad"}, None),
            ("symlink", {"index.html": b"ok", "link": b"/etc/passwd"}, "link"),
            ("missing-index", {"assets/a.js": b"a"}, None),
        ]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.install(self.candidate(name, entries, symlink))
        valid = self.candidate("valid", {"index.html": b"ok"})
        with self.assertRaisesRegex(ValueError, "manifest digest"):
            self.install((valid[0], "0" * 64))
        self.assertFalse((self.root / "current").exists())

    def test_smoke_failure_is_not_automatic_rollback(self):
        self.install(self.candidate("first", {"index.html": b"one"}))
        second = self.candidate("second", {"index.html": b"two"})

        def fail(_):
            raise ValueError("simulated HTTP failure")

        with self.assertRaisesRegex(RuntimeError, "Activated .* smoke failed"):
            installer.activate(self.root, *second, fail)
        self.assertEqual((self.root / "current/index.html").read_bytes(), b"two")

    def test_existing_release_tamper_refused(self):
        first = self.candidate("first", {"index.html": b"one"})
        self.install(first)
        (self.root / "current/index.html").write_bytes(b"bad")
        with self.assertRaisesRegex(ValueError, "Existing release differs"):
            self.install(first)

    def test_manifest_file_digest_mismatch_refused(self):
        candidate, _ = self.candidate("bad", {"index.html": b"one"})
        path = candidate / "release-manifest.json"
        manifest = json.loads(path.read_bytes())
        manifest["files"][0]["sha256"] = "0" * 64
        body = json.dumps(manifest).encode()
        path.write_bytes(body)
        (candidate / "SHA256SUMS").write_text("".join(
            f"{entry['sha256']}  {entry['path']}\n" for entry in (
                manifest["archive"], manifest["sbom"], installer.digest(path.name, body))))
        with self.assertRaisesRegex(ValueError, "entry digest"):
            self.install((candidate, installer.sha(body)))
        self.assertFalse((self.root / "current").exists())


if __name__ == "__main__":
    unittest.main()
