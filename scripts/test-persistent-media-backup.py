import importlib.util
import os
import pathlib
import tarfile
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("backup", pathlib.Path(__file__).with_name("backup-persistent-media.py"))
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


class BackupTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name)
        self.source = self.root / "media"
        self.dest = self.root / "backups"
        self.source.mkdir()
        self.dest.mkdir(mode=0o700)

    def test_snapshot_and_restore(self):
        files = {"poster.webp": b"image", "pending-creator-videos/private.mp4": b"video"}
        for n, data in files.items():
            p = self.source / n
            p.parent.mkdir(exist_ok=True)
            p.write_bytes(data)
        r = backup.snapshot(self.source, self.dest)
        self.assertEqual(r["files"], 2)
        path = self.dest / r["archive"]
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(r["sha256"], backup.hash_file(path))
        with tarfile.open(path) as t:
            self.assertEqual({m.name: t.extractfile(m).read() for m in t}, {"media-uploads/" + n: data for n, data in files.items()})
        self.assertEqual(len(list(self.dest.glob("*.json"))), 1)

    def test_symlink_rejected(self):
        (self.source / "external").symlink_to("/etc/passwd")
        with self.assertRaises(ValueError):
            backup.snapshot(self.source, self.dest)
        self.assertEqual(list(self.dest.iterdir()), [])

    def test_hardlink_rejected(self):
        outside = self.root / "external"
        outside.write_bytes(b"not media")
        os.link(outside, self.source / "external")
        with self.assertRaises(ValueError):
            backup.snapshot(self.source, self.dest)

    def test_walk_error_is_not_ignored(self):
        def failed_walk(*args, **kwargs):
            kwargs["onerror"](PermissionError("synthetic unreadable directory"))
        with patch.object(backup.os, "fwalk", failed_walk):
            with self.assertRaises(PermissionError):
                backup.snapshot(self.source, self.dest)
        self.assertEqual(list(self.dest.iterdir()), [])

    def test_inventory_change_rejected(self):
        file = self.source / "poster.webp"
        file.write_bytes(b"original")
        original = backup.inventory
        calls = 0
        def changing_inventory(source):
            nonlocal calls
            calls += 1
            if calls == 2:
                (self.source / "new.webp").write_bytes(b"new upload")
            return original(source)
        with patch.object(backup, "inventory", changing_inventory):
            with self.assertRaisesRegex(ValueError, "inventory changed"):
                backup.snapshot(self.source, self.dest)
        self.assertEqual(list(self.dest.iterdir()), [])

    def test_public_backup_directory_rejected(self):
        self.dest.chmod(0o755)
        with self.assertRaises(ValueError):
            backup.snapshot(self.source, self.dest)

    def test_overlapping_directory_rejected(self):
        with self.assertRaises(ValueError):
            backup.snapshot(self.source, self.source)


if __name__ == "__main__":
    os.umask(0o077)
    unittest.main()
