#!/usr/bin/env python3
import hashlib
import importlib.util
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('cleaner',Path(__file__).with_name('prune-consumed-deployment-archives.py'))
c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
class Tests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
  self.root=Path(self.tmp.name); self.sha='a'*40
  self.p=self.root/f'ieventplux-worker-{self.sha}.tar.gz';self.p.write_bytes(b'archive')
  (self.root/'SOURCE_SHA').write_text(self.sha+'\n')
  (self.root/'CI_RUN_ID').write_text('123\n')
  (self.root/'SHA256SUMS').write_text(hashlib.sha256(b'archive').hexdigest()+'  '+self.p.name+'\n')
  self.assets={f.name:{'size':f.stat().st_size,'digest':'sha256:'+c.digest(f)} for f in self.root.iterdir()}
  self.now=time.time()+c.MIN_AGE+60
  original=c.regular
  def fixture_regular(p):
   st=p.lstat()
   if p.is_symlink() or not p.is_file() or st.st_nlink!=1:raise ValueError('unsafe fixture')
   return st
  self.patch=patch.object(c,'regular',side_effect=fixture_regular);self.patch.start();self.addCleanup(self.patch.stop)
 def test_consumed_runtime_names_and_exact_marker(self):
  with patch.object(c,'RELEASES',self.root):
   for n in (7,12):
    with tempfile.TemporaryDirectory() as scratch:
     root=Path(scratch).resolve()
     with patch.object(c,'RELEASES',root):
      d=root/f'worker-{self.sha[:n]}-20261213';d.mkdir()
      marker=d/'.source_sha_verified';marker.write_text(self.sha)
      self.assertTrue(c.consumed('worker',self.sha))
      marker.write_text('b'*40)
      self.assertFalse(c.consumed('worker',self.sha))
      marker.write_text(self.sha)
      d.rename(root/f'worker-{self.sha[:7]}-not-a-date')
      self.assertFalse(c.consumed('worker',self.sha))
   with self.assertRaises(ValueError):c.consumed('../worker',self.sha)
   with self.assertRaises(ValueError):c.consumed('worker','*')
 def test_valid_archive(self):
  self.assertEqual(c.prove(self.p,self.assets,self.now)[:2],('worker',self.sha))
 def test_access_time_only_does_not_change_identity(self):
  from types import SimpleNamespace
  original=self.p.stat()
  keys=('st_dev','st_ino','st_mode','st_nlink','st_uid','st_gid','st_size','st_mtime_ns','st_ctime_ns','st_blocks','st_atime_ns')
  fixture={k:getattr(original,k) for k in keys}
  accessed=SimpleNamespace(**dict(fixture,st_atime_ns=original.st_atime_ns+1))
  self.assertEqual(c.stable_identity(original),c.stable_identity(accessed))
  for k in ('st_ino','st_size','st_mtime_ns','st_ctime_ns','st_mode','st_uid','st_nlink'):
   changed=SimpleNamespace(**dict(fixture,**{k:fixture[k]+1}))
   self.assertNotEqual(c.stable_identity(original),c.stable_identity(changed))
 def test_recent_or_modified_archive(self):
  with self.assertRaises(ValueError):c.prove(self.p,self.assets,time.time())
  self.p.write_bytes(b'changed')
  with self.assertRaises(ValueError):c.prove(self.p,self.assets,self.now)
 def test_remote_recovery_and_marker_required(self):
  for key in ('SOURCE_SHA','CI_RUN_ID',self.p.name):
   assets=dict(self.assets);del assets[key]
   with self.assertRaises(ValueError):c.prove(self.p,assets,self.now)
  (self.root/'CI_RUN_ID').write_text('999\n')
  with self.assertRaises(ValueError):c.prove(self.p,self.assets,self.now)
 def test_hard_link_rejected(self):
  os.link(self.p,self.root/'other')
  with self.assertRaises(ValueError):c.prove(self.p,self.assets,self.now)
 def test_no_other_archive_names(self):
  for n in ('customer-backup.tar.gz','ieventplux-db-'+'a'*40+'.tar.gz'):
   with self.assertRaises(ValueError):c.parse_identity(self.root/n)
 def test_mountinfo_bind_mount(self):
  with patch.object(c.Path,'read_text',return_value='27 1 8:1 '+str(self.p)+' /other rw - ext4 /dev/sda rw'):
   self.assertTrue(c.mount_references(self.p))
 def test_directory_symlink_reference(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp); (root/'alias').symlink_to(self.root,target_is_directory=True)
   with patch.object(c,'RELEASES',root),patch.object(c,'PRIVATE',root):
    self.assertTrue(c.linked(self.p))
 def test_review_requires_exact_hash_and_scope(self):
  review=self.root/'review.json';review.write_text('[{"path": "'+str(self.p)+'", "sha256": "'+'b'*64+'"}]');review.chmod(0o600)
  with patch.object(c,'PRIVATE',self.root):
   self.assertEqual(c.reviewed_paths(review),{self.p:'b'*64})
   review.write_text('[{"path": "'+str(self.p)+'", "sha256": "*"}]')
   with self.assertRaises(ValueError):c.reviewed_paths(review)
if __name__=='__main__':unittest.main(verbosity=2)
