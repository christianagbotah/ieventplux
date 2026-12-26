#!/usr/bin/env python3
"""Bounded recurring iEventPlux retention. Only existing verified pruners delete.
Restored databases, source trees and evidence always require separate review."""
import argparse, hashlib, importlib.util, json, os, re, stat, subprocess, tempfile
from pathlib import Path
P=Path('/home/lightworld/private/ieventplux')
R=Path('/home/lightworld/releases/ieventplux')
TOOL=Path('/usr/local/libexec/ieventplux-retention-tools/prune-consumed-deployment-archives.py')
def runtime_pruner_path(script):
 return (script.parent/'ieventplux-retention-tools'/'prune-runtime-releases.py'
         if script.name=='ieventplux-daily-retention-review.py'
         else script.with_name('prune-runtime-releases.py'))
spec=importlib.util.spec_from_file_location('runtime_pruner',runtime_pruner_path(Path(__file__)))
retention=importlib.util.module_from_spec(spec)
spec.loader.exec_module(retention)
COMPONENTS=retention.COMPONENTS
def command(*args):
 return subprocess.check_output(args,text=True,timeout=30).strip()
def digest(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def private_manifest(path):
 s=path.stat()
 if path.is_symlink() or s.st_uid!=0 or s.st_mode&0o077:raise ValueError('Private manifest required')
 return json.loads(path.read_text())
def active_items(manifest):
 active=manifest['active']
 if set(active)!={'ieventplux-'+c+'.service' for c in COMPONENTS}:raise ValueError('Unexpected active mapping')
 for unit,item in active.items():
  c=item['component'];sha=item['sha']
  if c not in COMPONENTS or unit!='ieventplux-'+c+'.service' or not re.fullmatch('[0-9a-f]{40}',sha) or not any(re.fullmatch(re.escape(c)+'-'+sha[:n]+r'-[0-9]{8}',item['name']) for n in (7,12)):raise ValueError('Unexpected release identity')
 for unit,item in active.items():
  path=R/item['name']
  if path.resolve()!=path or command('systemctl','show',unit,'-p','WorkingDirectory','--value')!=str(path) or command('systemctl','is-active',unit)!='active':raise ValueError('Stale active manifest')
  try:retention.local_identity(retention.entry(R,item),item)
  except (OSError,ValueError) as error:raise ValueError('Stale active manifest') from error
 return list(active.values())
def review_archives(items):
 result=[]
 for item in items:
  c,sha=item['component'],item['sha']
  d=P/'deployments'/('candidate-'+sha)
  path=d/('ieventplux'+('' if c=='web' else '-'+c)+'-'+sha+'.tar.gz')
  if not path.exists():continue
  if path.resolve()!=path or d.resolve()!=d or not path.is_file():raise ValueError('Unexpected archive path')
  s=path.stat()
  if s.st_uid!=0 or s.st_nlink!=1 or s.st_mode&0o077:raise ValueError('Unexpected archive permissions')
  if not all((d/n).is_file() for n in ('CI_RUN_ID','SOURCE_SHA','SHA256SUMS')):continue
  result.append({'path':str(path),'sha256':digest(path)})
 return result
def main():
 a=argparse.ArgumentParser();a.add_argument('--apply-consumed',action='store_true');args=a.parse_args()
 if os.geteuid()!=0:raise SystemExit('Root required')
 m=private_manifest(P/'runtime-retention-manifest.json')
 if m['repo']!=retention.REPOSITORY or m['locks']!=retention.LOCKS or Path(m['root'])!=R:raise ValueError('Unexpected manifest scope')
 retention.protected_identities(R,m['active'],m['rollback'])
 active=active_items(m)
 for item in m['rollback']:retention.local_identity(retention.entry(R,item),item)
 keep={i['name'] for i in active+m['rollback']}
 print('ACTIVE_ROLLBACK_REVIEW',len(keep))
 for path in sorted(R.iterdir()):
  if path.is_dir() and path.name not in keep:print('RUNTIME_REVIEW_REQUIRED',path)
 # Never destroy a restore database or recovery evidence based on age.
 for path in sorted(P.iterdir()):
  if path.is_dir() and (path.name.startswith('rehearsal-') or 'restore-rehearsal' in path.name or '-acceptance-' in path.name or path.name.startswith('certification-restore-')):
   try:
    size=command('du','-sxB1',str(path)).split()[0]
    print('WORKSPACE_REVIEW_REQUIRED',size,path)
   except (OSError,subprocess.SubprocessError): print('WORKSPACE_REVIEW_INCOMPLETE',path)
 rows=review_archives(active)
 if not rows:print('NO_CURRENT_CONSUMED_ARCHIVES');return
 with tempfile.TemporaryDirectory(prefix='ievx-reviewed-retention-',dir='/run') as t:
  review=Path(t)/'review.json';review.write_text(json.dumps(rows));review.chmod(0o600)
  argv=['/usr/bin/python3','-u',str(TOOL),'--review',str(review),'--limit','5']
  # The existing pruner independently verifies age, consumed source marker,
  # GitHub checksum and download, health, configuration, links and process refs.
  if args.apply_consumed:argv.append('--apply')
  subprocess.run(argv,check=True,timeout=240)
if __name__=='__main__':main()
