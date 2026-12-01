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
 def test_valid_archive(self):
  self.assertEqual(c.prove(self.p,self.assets,self.now)[:2],('worker',self.sha))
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
if __name__=='__main__':unittest.main(verbosity=2)
