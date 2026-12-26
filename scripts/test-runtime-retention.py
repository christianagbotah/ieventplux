#!/usr/bin/env python3
"""Isolated fixtures only; never invoke the deployment or removal entry point."""
import importlib.util
import io
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("retention", Path(__file__).with_name("prune-runtime-releases.py"))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)

class RuntimeRetentionPolicy(unittest.TestCase):
    def test_mixed_component_manifest_runs_pruner_dry_run_without_removal(self):
        import json
        from contextlib import ExitStack
        with tempfile.TemporaryDirectory() as tmp, ExitStack() as mock:
            root = Path(tmp).resolve()
            def identity(component, prefix):
                return dict(component=component, name=f"{component}-{prefix*7}-20261226", sha=prefix*40)
            active = {u: identity(c, "a" if c == "web" else "b") for u,c in r.UNIT_COMPONENTS.items()}
            rollback = [identity(c, "b" if c == "web" else "c") for c in sorted(r.COMPONENTS)]
            candidate = dict(identity("web", "d"), durable=True)
            for i in list(active.values()) + rollback + [candidate]:
                path = root/i["name"]
                path.mkdir()
                (path/".source_sha_verified").write_text(i["sha"])
            manifest = root/"private-manifest.json"
            lock = root/"test.lock"
            manifest.write_text(json.dumps(dict(repo=r.REPOSITORY, locks=[str(lock)], root=str(root),
                active=active, rollback=rollback, candidates=[candidate], reference_paths=[], link_roots=[])))
            manifest.chmod(0o600)
            for key,value in {"RELEASE_ROOT":root,"LOCKS":[str(lock)]}.items():
                mock.enter_context(patch.object(r,key,value))
            mock.enter_context(patch.object(r.os,"geteuid",return_value=0))
            mock.enter_context(patch.object(r,"read_manifest",side_effect=lambda path:json.loads(path.read_text())))
            mock.enter_context(patch("sys.argv",["prune","--manifest",str(manifest)]))
            for key,value in {"check_health":None,"release_metadata":None,"download":root/"mock.tgz",
                              "compare_archive":2,"command":"512","process_references":[]}.items():
                mock.enter_context(patch.object(r,key,return_value=value))
            remove = mock.enter_context(patch.object(r.shutil,"rmtree",wraps=r.shutil.rmtree))
            log = mock.enter_context(patch.object(r,"log"))
            r.main()
            self.assertTrue((root/candidate["name"]).exists())
            self.assertTrue(any("CANDIDATE " in a.args[0] for a in log.call_args_list))
            self.assertFalse(any(a.args[0] == root/candidate["name"] for a in remove.call_args_list))
            old = json.loads(manifest.read_text())
            new = dict(old,rollback=[identity(i["component"],"d") if i["component"]=="web" else i
                                     for i in old["rollback"]])
            with patch.object(r,"read_manifest",side_effect=[old,new]):
                with self.assertRaisesRegex(ValueError,"changed while acquiring"):
                    r.main()
            self.assertTrue((root/candidate["name"]).exists())

    def test_rejects_wrong_component_and_path(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for name in ("../worker-abcdef0-20261128", "web-abcdef0-20261128"):
                with self.assertRaises(ValueError):
                    r.entry(root, {"name": name, "sha": "abcdef0" + "1"*33, "component": "worker"})

    def test_guard_and_monitor_identity_and_archive_members(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for kind in ("monitor", "sfu-guard"):
                name = kind + "-abcdef0-20261128"
                self.assertEqual(r.entry(root, {"name":name,"sha":"abcdef0"+"1"*33,"component":kind}), root/name)
                self.assertEqual(r.relative_name(tarfile.TarInfo(kind+".mjs"),kind),kind+".mjs")
                with self.assertRaises(ValueError):
                    r.relative_name(tarfile.TarInfo("production.env"),kind)
    def test_rejects_unsafe_archive_members(self):
        for name in ("../secret", "/etc/passwd", "node_modules/.env", "node_modules/cache.db", "public/uploads/a"):
            with self.assertRaises(ValueError):
                r.relative_name(tarfile.TarInfo(name), "web")
        link = tarfile.TarInfo("node_modules/link")
        link.type = tarfile.SYMTYPE
        link.linkname = "../../private"
        with self.assertRaises(ValueError):
            r.relative_name(link, "web")

    def test_compiled_upload_route_is_not_persistent_media(self):
        self.assertEqual(r.relative_name(tarfile.TarInfo(".next/server/app/uploads/route.js"), "web"),
                         ".next/server/app/uploads/route.js")
        with self.assertRaises(ValueError):
            r.relative_name(tarfile.TarInfo(".next/server/app/uploads/customer.png"), "web")
        with self.assertRaises(ValueError):
            r.relative_name(tarfile.TarInfo("public/uploads/unknown.png"), "web")
        self.assertEqual(r.relative_name(tarfile.TarInfo("public/uploads/reviewed.png"), "web",
                                        {"public/uploads/reviewed.png": "a"*64}),
                         "public/uploads/reviewed.png")

    def test_exact_archive_comparison_and_extra_data_hold(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d) / "runtime"
            root.mkdir()
            archive = Path(d) / "worker.tar.gz"
            content = b"example worker"
            with tarfile.open(archive, "w:gz") as tar:
                member = tarfile.TarInfo("worker.mjs")
                member.size = len(content)
                tar.addfile(member, io.BytesIO(content))
            (root / "worker.mjs").write_bytes(content)
            (root / ".source_sha_verified").write_text("a"*40)
            self.assertEqual(r.compare_archive(root, archive, "worker", allow_extra_static=True), 1)
            (root / "unrecognized").write_text("do not remove")
            with self.assertRaises(ValueError):
                r.compare_archive(root, archive, "worker", allow_extra_static=True)
            (root / "unrecognized").unlink()
            (root / "worker.mjs").write_bytes(b"changed")
            with self.assertRaises(ValueError):
                r.compare_archive(root, archive, "worker", allow_extra_static=True)

    def test_local_identity_refuses_source_checkout(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / ".git").mkdir()
            (root / ".source_sha_verified").write_text("a"*40)
            with self.assertRaises(ValueError):
                r.local_identity(root, {"sha": "a"*40})

if __name__ == "__main__":
    unittest.main(verbosity=2)
