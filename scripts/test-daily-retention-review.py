"""Isolated daily-retention contract tests; no live services or deletions."""
import importlib.util
import tempfile
import shutil
import runpy
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("daily_review", Path(__file__).with_name("daily-retention-review.py"))
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)

class DailyReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.sha = "a" * 40
        self.active = {}
        for c in sorted(review.COMPONENTS):
            name = c + "-" + self.sha[:7] + "-20261213"
            directory = self.root / name
            directory.mkdir()
            (directory / ".source_sha_verified").write_text(self.sha)
            self.active["ieventplux-" + c + ".service"] = {"component": c, "sha": self.sha, "name": name}
        self.manifest = {"active": self.active}
    def systemctl(self, *args):
        if args[1] == "show":
            return str(self.root / self.active[args[2]]["name"])
        if args[1] == "is-active":
            return "active"
        raise AssertionError(args)
    def test_script_imports_from_installed_layout(self):
        target = self.root/'ieventplux-daily-retention-review.py'
        tools = self.root/'ieventplux-retention-tools'
        tools.mkdir()
        shutil.copyfile(review.__file__,target)
        shutil.copyfile(Path(review.__file__).with_name('prune-runtime-releases.py'),
                        tools/'prune-runtime-releases.py')
        module = runpy.run_path(str(target))
        self.assertEqual(module['retention'].COMPONENTS,review.COMPONENTS)
        self.assertTrue(callable(module['retention'].protected_identities))

    def test_all_five_components_verified(self):
        with patch.object(review, "R", self.root), patch.object(review, "command", self.systemctl):
            self.assertEqual(len(review.active_items(self.manifest)), 5)
    def test_twelve_character_release_names_verified(self):
        for item in self.active.values():
            old = self.root / item["name"]
            item["name"] = item["component"] + "-" + self.sha[:12] + "-20261213"
            old.rename(self.root / item["name"])
        with patch.object(review, "R", self.root), patch.object(review, "command", self.systemctl):
            self.assertEqual(len(review.active_items(self.manifest)), 5)
            item = self.active["ieventplux-web.service"]
            item["name"] = "web-" + self.sha[:7] + "b"*5 + "-20261213"
            with self.assertRaisesRegex(ValueError, "Unexpected release identity"):
                review.active_items(self.manifest)
    def test_stale_source_marker_is_rejected(self):
        item = self.active["ieventplux-web.service"]
        (self.root / item["name"] / ".source_sha_verified").write_text("b" * 40)
        with patch.object(review, "R", self.root), patch.object(review, "command", self.systemctl):
            with self.assertRaisesRegex(ValueError, "Stale active manifest"):
                review.active_items(self.manifest)
    def test_incomplete_or_malformed_mapping_rejected(self):
        with patch.object(review, "command") as command:
            original = self.active.pop("ieventplux-web.service")
            with self.assertRaisesRegex(ValueError, "Unexpected active mapping"):
                review.active_items(self.manifest)
            self.active["ieventplux-web.service"] = {**original, "sha": "b" * 40}
            with self.assertRaisesRegex(ValueError, "Unexpected release identity"):
                review.active_items(self.manifest)
            command.assert_not_called()
    def test_mixed_active_services_are_independently_verified(self):
        item = self.active['ieventplux-web.service']
        item.update(name='web-bbbbbbb-20261214',sha='b'*40)
        path = self.root/item['name']
        path.mkdir()
        (path/'.source_sha_verified').write_text(item['sha'])
        with patch.object(review,'R',self.root), patch.object(review,'command',self.systemctl):
            self.assertEqual(review.active_items(self.manifest),list(self.active.values()))
            (path/'.source_sha_verified').write_text('c'*40)
            with self.assertRaisesRegex(ValueError,'Stale active manifest'):
                review.active_items(self.manifest)
    def test_missing_archive_is_not_nominated(self):
        with patch.object(review, "P", self.root):
            self.assertEqual(review.review_archives(list(self.active.values())), [])
    def test_symlink_manifest_is_rejected(self):
        target = self.root / "target.json"
        target.write_text("{}")
        target.chmod(0o600)
        alias = self.root / "alias.json"
        alias.symlink_to(target)
        with self.assertRaisesRegex(ValueError, "Private manifest required"):
            review.private_manifest(alias)

if __name__ == "__main__":
    unittest.main()
