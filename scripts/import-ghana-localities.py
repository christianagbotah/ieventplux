#!/usr/bin/env python3
"""Generate an attributed public-locality gazetteer from a GeoNames GH extract."""
import argparse
import base64
import gzip
import json
from pathlib import Path
from zipfile import ZipFile

parser = argparse.ArgumentParser()
parser.add_argument("country_zip", type=Path)
parser.add_argument("admin_codes", type=Path)
parser.add_argument("--out", type=Path, default=Path("src/server/data/ghana-public-localities.ts"))
args = parser.parse_args()
regions = {line.split("\t")[0].split(".")[1]: line.split("\t")[1]
           for line in args.admin_codes.read_text().splitlines() if line.startswith("GH.")}
allowed = {"PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLC", "PPLX", "PPLL", "PPLG", "PPLS"}
rows = []
with ZipFile(args.country_zip) as archive:
    for line in archive.read("GH.txt").decode().splitlines():
        f = line.split("\t")
        if len(f) != 19 or f[6] != "P" or f[7] not in allowed or f[8] != "GH" or f[10] not in regions:
            continue
        name = f[1].strip()
        if not 2 <= len(name) <= 100 or any(ord(c) < 32 for c in name):
            continue
        lat, lon = float(f[4]), float(f[5])
        if not 4 <= lat <= 12 or not -4 <= lon <= 2:
            continue
        aliases = list(dict.fromkeys(a.strip() for a in (f[2] + "," + f[3]).split(",")
                                    if 2 <= len(a.strip()) <= 100 and a.strip().casefold() != name.casefold()))[:24]
        rows.append([f[0], name, regions[f[10]], round(lat, 2), round(lon, 2), int(f[14] or 0), aliases])
rows.sort(key=lambda row: (-row[5], row[0]))
seen = set()
data = []
for row in rows:
    key = (row[1].casefold(), row[2])
    if key not in seen:
        seen.add(key)
        data.append(row)
encoded = base64.b64encode(gzip.compress(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)).decode()
args.out.parent.mkdir(parents=True, exist_ok=True)
args.out.write_text("// Generated from GeoNames, CC BY 4.0. See data/README.md.\nexport const GAZETTEER_GZIP_BASE64 = '" + encoded + "'\n")
print(f"{len(data)} localities across {len({r[2] for r in data})} regions")
