#!/usr/bin/env python3
"""Local owner-only media snapshot; never deletes a backup or follows symlinks."""
import argparse
import datetime
import hashlib
import json
import os
import stat
import tarfile
import uuid
from pathlib import Path, PurePosixPath


def signature(s):
    return (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns)


def fail_walk(error):
    raise error


def inventory(source):
    """Fail closed on unreadable directories and reject non-regular media."""
    result = {}
    for root, dirs, files, rootfd in os.fwalk(source, follow_symlinks=False, onerror=fail_walk):
        for name in sorted(dirs + files):
            st = os.stat(name, dir_fd=rootfd, follow_symlinks=False)
            rel = (Path(root) / name).relative_to(source).as_posix()
            if stat.S_ISDIR(st.st_mode):
                continue
            if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
                raise ValueError("Unsupported media entry: " + rel)
            result[rel] = signature(st)
    return result


def snapshot(source, destination):
    source, destination = Path(source), Path(destination)
    for p in (source, destination):
        if not p.is_absolute() or p.resolve() != p or not p.is_dir():
            raise ValueError("Require canonical existing directories")
    if source == destination or source in destination.parents or destination in source.parents:
        raise ValueError("Source and backup destination must be separate")
    if destination.stat().st_mode & 0o077:
        raise ValueError("Backup destination must be private")
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d-%H%M%SZ")
    base = "persistent-media-" + stamp + "-" + uuid.uuid4().hex[:12]
    archive = destination / (base + ".tar.gz")
    partial = destination / (base + ".partial")
    expected = {}
    baseline = inventory(source)
    try:
        fd = os.open(partial, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "wb") as raw:
            with tarfile.open(fileobj=raw, mode="w:gz") as tar:
                for root, dirs, files, rootfd in os.fwalk(source, follow_symlinks=False, onerror=fail_walk):
                    for name in sorted(dirs + files):
                        st = os.stat(name, dir_fd=rootfd, follow_symlinks=False)
                        rel = (Path(root) / name).relative_to(source).as_posix()
                        if stat.S_ISDIR(st.st_mode):
                            continue
                        if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
                            raise ValueError("Unsupported media entry: " + rel)
                        filefd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=rootfd)
                        with os.fdopen(filefd, "rb") as f:
                            before = os.fstat(f.fileno())
                            if signature(before) != signature(st) or signature(before) != baseline.get(rel):
                                raise ValueError("Media changed during enumeration")
                            digest = digest_stream(f)
                            f.seek(0)
                            info = tarfile.TarInfo("media-uploads/" + rel)
                            info.size = before.st_size
                            info.mode = 0o600
                            info.mtime = int(before.st_mtime)
                            tar.addfile(info, f)
                            if signature(before) != signature(os.fstat(f.fileno())):
                                raise ValueError("Media changed during backup")
                            expected[info.name] = digest
            raw.flush()
            os.fsync(raw.fileno())
        if inventory(source) != baseline or set(expected) != {"media-uploads/" + rel for rel in baseline}:
            raise ValueError("Media inventory changed during snapshot")
        verify(partial, expected)
        # Publish only a verified archive. Unique names prevent replacement.
        os.link(partial, archive)
        partial.unlink()
        evidence = dict(archive=archive.name, files=len(expected),
                        sha256=hash_file(archive), verified=True)
        receipt = destination / (base + ".json")
        with receipt.open("x", encoding="utf-8") as f:
            os.chmod(receipt, 0o600)
            json.dump(evidence, f, sort_keys=True)
            f.write("\n")
            f.flush()
            os.fsync(f.fileno())
        fd = os.open(destination, os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
        return evidence
    finally:
        partial.unlink(missing_ok=True)


def digest_stream(f):
    h = hashlib.sha256()
    for chunk in iter(lambda: f.read(1024 * 1024), b""):
        h.update(chunk)
    return h.hexdigest()


def hash_file(path):
    with path.open("rb") as f:
        return digest_stream(f)


def verify(archive, expected):
    seen = {}
    with tarfile.open(archive, "r:gz") as tar:
        for m in tar:
            p = PurePosixPath(m.name)
            if not m.isfile() or p.is_absolute() or ".." in p.parts or p.parts[0] != "media-uploads" or m.name in seen:
                raise ValueError("Unsafe or duplicate archive member")
            with tar.extractfile(m) as f:
                seen[m.name] = digest_stream(f)
    if seen != expected:
        raise ValueError("Archive verification mismatch")


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True)
    parser.add_argument("--destination", required=True)
    args = parser.parse_args()
    print(json.dumps(snapshot(args.source, args.destination), sort_keys=True))
