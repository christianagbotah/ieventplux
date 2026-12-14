#!/usr/bin/env python3
"""Bounded cleanup of redundant iEventPlux deployment archive files only."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import time

REPO = 'christianagbotah/ieventplux'
RELEASES = Path('/home/lightworld/releases/ieventplux')
PRIVATE = Path('/home/lightworld/private/ieventplux/deployments')
LOCKS = ('/run/lock/lightworld-deploy/heavy-deploy.lock',
         '/run/lock/lightworld-deploy/ieventplux.lock')
NAME = re.compile(r'ieventplux(?:-(worker|realtime|sfu-guard|monitor))?-([0-9a-f]{40})\.tar\.gz')
MIN_AGE = 24 * 3600
# Explicit review and private directories are additional gates, not proof that
# a path is safe. Never authorize a directory or a wildcard.
def private_parent(path):
    for parent in (path.parent,*path.parent.parents):
        st=parent.lstat()
        if not stat.S_ISDIR(st.st_mode) or parent.is_symlink() or st.st_uid!=0:
            raise ValueError('untrusted archive parent')
        if st.st_mode & 0o022 and parent not in (Path('/tmp'),Path('/var/tmp')):
            raise ValueError('writable archive parent')
        if parent in (PRIVATE,Path('/tmp'),Path('/var/tmp')):
            return
    raise ValueError('outside scoped private archive roots')

def mount_references(path):
    # Linux mountinfo includes mount roots for bind mounts, even when mount
    # point and original path differ. Decode kernel octal escaping.
    decode=lambda s:re.sub(r'\\([0-7]{3})',lambda m:chr(int(m.group(1),8)),s)
    for line in Path('/proc/self/mountinfo').read_text().splitlines():
        fields=line.split()
        if len(fields)<6:raise ValueError('malformed mount table')
        for entry in (decode(fields[3]),decode(fields[4])):
            if entry==str(path) or entry.startswith(str(path)+'/'):
                return True
    return False

def reviewed_paths(file):
    st=regular(file)
    if stat.S_IMODE(st.st_mode)!=0o600 or st.st_size>65536:
        raise ValueError('review file must be root-owned mode 0600')
    obj=json.loads(file.read_text())
    if not isinstance(obj,list) or not obj or len(obj)>16:
        raise ValueError('review requires 1-16 exact archive paths')
    result={}
    for item in obj:
        if not isinstance(item,dict) or set(item)!={'path','sha256'}:
            raise ValueError('invalid reviewed archive identity')
        p=Path(item['path']); h=item['sha256']
        if not p.is_absolute() or p.resolve()!=p or p in result or not isinstance(h,str) or not re.fullmatch(r'[0-9a-f]{64}',h):
            raise ValueError('ambiguous reviewed archive')
        parse_identity(p)
        if not (PRIVATE in p.parents or any(x.parent in (Path('/tmp'),Path('/var/tmp')) and (x.name.startswith('ieventplux-runtime.') or re.fullmatch(r'ievx-.*-release\.[A-Za-z0-9]+',x.name)) for x in p.parents)):
            raise ValueError('review outside project roots')
        result[p]=h
    return result


def regular(path):
    st = path.lstat()
    if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1 or st.st_uid != 0:
        raise ValueError('not private regular single-link file')
    if path.resolve() != path or path.is_mount() or mount_references(path):
        raise ValueError('symlink or mount')
    return st

def stable_identity(st):
    # Reading the checksum may update atime. Preserve all mutation and
    # ownership indicators without treating access-only changes as writes.
    return (st.st_dev, st.st_ino, st.st_mode, st.st_nlink, st.st_uid,
            st.st_gid, st.st_size, st.st_mtime_ns, st.st_ctime_ns, st.st_blocks)


def parse_identity(path):
    m = NAME.fullmatch(path.name)
    if not m:
        raise ValueError('unknown archive identity')
    return m.group(1) or 'web', m.group(2)

def digest(path):
    with path.open('rb') as f:
        h = hashlib.sha256()
        for buf in iter(lambda:f.read(1024*1024), b''):
            h.update(buf)
        return h.hexdigest()

def remote_assets(sha):
    obj = json.loads(subprocess.check_output(['gh','api',f'repos/{REPO}/releases/tags/runtime-candidate-{sha}'],text=True))
    if obj['draft'] or not obj['prerelease'] or obj['tag_name'] != 'runtime-candidate-'+sha:
        raise ValueError('not verified recovery prerelease')
    return {a['name']:a for a in obj['assets'] if a['state']=='uploaded' and a['size']>0}

def prove(path, assets, now):
    st = regular(path)
    if now-st.st_mtime < MIN_AGE:
        raise ValueError('archive younger than 24 hours')
    component, sha = parse_identity(path)
    for name in ('SOURCE_SHA','SHA256SUMS','CI_RUN_ID'):
        regular(path.parent/name)
        if (path.parent/name).stat().st_size > 65536:
            raise ValueError('unexpected marker size')
    if (path.parent/'SOURCE_SHA').read_text().strip()!=sha:
        raise ValueError('source mismatch')
    run=(path.parent/'CI_RUN_ID').read_text().strip()
    if not re.fullmatch(r'[0-9]{1,20}',run):
        raise ValueError('run marker invalid')
    if not {'SOURCE_SHA','SHA256SUMS','CI_RUN_ID',path.name} <= set(assets):
        raise ValueError('remote recovery incomplete')
    if assets['SOURCE_SHA'].get('digest') != 'sha256:'+digest(path.parent/'SOURCE_SHA') or assets['CI_RUN_ID'].get('digest') != 'sha256:'+digest(path.parent/'CI_RUN_ID'):
        raise ValueError('remote marker mismatch')
    a=assets[path.name]
    if a['size']!=st.st_size:
        raise ValueError('remote size mismatch')
    h=digest(path)
    if a.get('digest')!='sha256:'+h or h+'  '+path.name not in (path.parent/'SHA256SUMS').read_text().splitlines():
        raise ValueError('local or remote checksum mismatch')
    return component,sha,st

def consumed(component,sha):
    if component not in {'web','worker','realtime','monitor','sfu-guard'} or not re.fullmatch(r'[0-9a-f]{40}',sha):
        raise ValueError('invalid consumed runtime identity')
    for n in (7,12):
        for d in RELEASES.glob(f'{component}-{sha[:n]}-*'):
            if not re.fullmatch(re.escape(component)+'-'+sha[:n]+r'-[0-9]{8}',d.name):
                continue
            marker=d/'.source_sha_verified'
            if d.is_dir() and d.resolve()==d and marker.is_file() and not marker.is_symlink() and marker.read_text().strip()==sha:
                return True
    return False

def referenced(path):
    target=str(path)
    for proc in Path('/proc').iterdir():
        if not proc.name.isdigit() or int(proc.name)==os.getpid():
            continue
        try:
            cwd=os.readlink(proc/'cwd')
            if cwd==str(path.parent) or cwd.startswith(str(path.parent)+'/'):
                return True
            if target in (proc/'cmdline').read_text(errors='replace') or target in (proc/'maps').read_text(errors='replace'):
                return True
            for fd in (proc/'fd').iterdir():
                try:
                    if os.readlink(fd)==target:
                        return True
                except FileNotFoundError:
                    pass
        except (FileNotFoundError, ProcessLookupError):
            continue
        except PermissionError:
            raise ValueError('cannot inspect process')
    return False

def configured(path):
    # Check current service/scheduler config and deployment scripts. Historical
    # evidence remains in place; references in executable rollback files hold.
    target=str(path)
    roots=[Path('/etc/systemd/system'),Path('/etc/nginx'),Path('/etc/cron.d'),
           Path('/var/spool/cron'),Path('/usr/local/libexec'),PRIVATE]
    for root in roots:
        if not root.is_dir():continue
        for f in root.rglob('*'):
            if f.is_symlink():
                dest=f.resolve(strict=True)
                if dest==path or dest in path.parents:return True
                if root in (Path('/etc/systemd/system'),Path('/etc/nginx')) and dest.is_file():
                    if dest.stat().st_size>1024*1024:raise ValueError('oversized linked config')
                    if target in dest.read_text(errors='replace'):return True
                continue
            if not f.is_file():continue
            if root==PRIVATE and f.suffix not in ('.sh','.py','.conf','.service','.json'):continue
            if f.stat().st_size > 1024*1024:raise ValueError('oversized reference file')
            try:
                if target in f.read_text(errors='replace'):return True
            except FileNotFoundError:continue
    return False

def linked(path):
    # Use directory entry types via find, without stat'ing every ordinary
    # file in historical node_modules. Never follow directory symlinks.
    for root in (RELEASES,PRIVATE,Path('/home/lightworld/webapps/ieventplux'),Path('/etc/systemd/system'),Path('/etc/nginx')):
        if not root.is_dir():continue
        raw=subprocess.check_output(['find',str(root),'-type','l','-print0'])
        for item in raw.split(b'\0'):
            if not item:continue
            dest=Path(os.path.realpath(os.fsdecode(item)))
            if dest==path or dest in path.parents:return True
    return False


def verify_download(path,sha,expected):
    # Stream the durable GitHub asset, never accumulate another local archive.
    command=['gh','release','download','runtime-candidate-'+sha,'-R',REPO,
             '--pattern',path.name,'--output','-']
    with subprocess.Popen(command,stdout=subprocess.PIPE) as proc:
        h=hashlib.sha256()
        for buf in iter(lambda:proc.stdout.read(1024*1024),b''):
            h.update(buf)
        if proc.wait()!=0 or h.hexdigest()!=expected:
            raise ValueError('durable recovery download checksum mismatch')


def candidates():
    roots=[PRIVATE,*Path('/var/tmp').glob('ieventplux-runtime.*'),*Path('/tmp').glob('ievx-*-release.*')]
    for root in roots:
        if not root.is_dir() or root.resolve()!=root or root.stat().st_uid!=0:continue
        for p in root.rglob('ieventplux*.tar.gz'):
            if NAME.fullmatch(p.name):yield p

def health():
    for url in ('https://ieventplux.lightworldtech.com/api/v1/health','http://127.0.0.1:3161/health','http://127.0.0.1:3162/health'):
        obj=json.loads(subprocess.check_output(['curl','-fsS','--max-time','8',url],text=True))
        if obj.get('status')!='healthy' or (url.startswith('https:') and obj.get('database')!='up'):
            raise RuntimeError('application health gate failed')

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--apply',action='store_true')
    ap.add_argument('--limit',type=int,default=8)
    ap.add_argument('--review',type=Path,help='root-owned 0600 JSON list of exact path and sha256 entries; required for apply')
    args=ap.parse_args()
    if os.geteuid()!=0 or not 1<=args.limit<=16:ap.error('root and limit 1-16 required')
    if args.apply and not args.review:ap.error('--apply requires explicit --review')
    reviewed=reviewed_paths(args.review) if args.review else None
    locks=[]
    try:
        for name in LOCKS:
            f=open(name,'r+');locks.append(f)
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit('HOLD shared or project maintenance lock')
    health()
    before=shutil.disk_usage('/').free
    cache={};count=0;allocated=0
    for path in sorted(reviewed if reviewed is not None else candidates()):
        if count>=args.limit:break
        try:
            private_parent(path)
            component,sha=parse_identity(path)
            if not consumed(component,sha):continue
            if sha not in cache:cache[sha]=remote_assets(sha)
            component,sha,st=prove(path,cache[sha],time.time())
            if configured(path) or linked(path) or referenced(path):
                raise ValueError('current reference')
            health()
            if stable_identity(regular(path))!=stable_identity(st) or referenced(path) or configured(path) or linked(path):
                raise ValueError('archive changed or new reference')
            if reviewed is not None and digest(path)!=reviewed[path]:
                raise ValueError('reviewed digest changed')
            if args.apply:
                verify_download(path,sha,reviewed[path])
                private_parent(path)
                health()
                if referenced(path) or configured(path) or linked(path):raise ValueError('new archive reference')
                if stable_identity(regular(path))!=stable_identity(st):raise ValueError('archive changed before unlink')
                path.unlink()
            count+=1;allocated+=st.st_blocks*512
            print('REMOVED' if args.apply else 'CANDIDATE',str(path),st.st_blocks*512,flush=True)
        except (ValueError,OSError,subprocess.CalledProcessError) as e:
            print('HOLD',str(path),type(e).__name__,str(e)[:120],flush=True)
    health()
    print('COUNT',count,'ALLOCATED_BYTES',allocated,'FILESYSTEM_FREE_DELTA',shutil.disk_usage('/').free-before,flush=True)

if __name__=='__main__':main()
