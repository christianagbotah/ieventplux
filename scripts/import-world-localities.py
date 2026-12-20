#!/usr/bin/env python3
"""Generate bounded, country-compressed global public place data from GeoNames cities15000."""
import argparse
import base64
import gzip
import json
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

parser=argparse.ArgumentParser()
parser.add_argument('cities_zip',type=Path)
parser.add_argument('admin_codes',type=Path)
parser.add_argument('--out',type=Path,default=Path('src/server/data'))
args=parser.parse_args()
regions={f[0]:f[1] for line in args.admin_codes.read_text().splitlines() if len(f:=line.split('\t'))>=2}
rows=defaultdict(list)
allowed={'PPL','PPLA','PPLA2','PPLA3','PPLA4','PPLA5','PPLC','PPLX','PPLL','PPLG','PPLS'}
with ZipFile(args.cities_zip) as z, z.open('cities15000.txt') as source:
    for line in source:
        f=line.decode('utf8').rstrip('\r\n').split('\t')
        if len(f)!=19 or f[6]!='P' or f[7] not in allowed or len(f[8])!=2 or f[8]=='GH': continue
        name=f[1].strip()
        if not 2<=len(name)<=100 or any(ord(c)<32 for c in name): continue
        country=f[8]
        region=regions.get(country+'.'+f[10],'')
        aliases=list(dict.fromkeys(a.strip() for a in (f[2]+','+f[3]).split(',') if 2<=len(a.strip())<=100 and a.strip().casefold()!=name.casefold()))[:4]
        rows[country].append([f[0],name,region,round(float(f[4]),2),round(float(f[5]),2),int(f[14] or 0),aliases])
# Split into deterministic chunks so TypeScript never parses a massive JSON array.
# A country remains one compressed stream; encoded streams are split into short literals.
args.out.mkdir(parents=True,exist_ok=True)
entries=[]
total=0
for country,items in sorted(rows.items()):
    items.sort(key=lambda row:(-row[5],row[0]))
    seen=set()
    data=[]
    for row in items:
        key=(row[1].casefold(),row[2],row[3],row[4])
        if key not in seen:
            seen.add(key);data.append(row)
    total+=len(data)
    encoded=base64.b64encode(gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),mtime=0)).decode()
    # Split even a single very large country into several independently published source chunks.
    for i in range(0,len(encoded),160000):
        entries.append((country,encoded[i:i+160000]))
parts=[]
current=[]
size=0
for country,data in entries:
    if current and size+len(data)>220000:
        parts.append(current);current=[];size=0
    current.append([country,data]);size+=len(data)
if current:parts.append(current)
for stale in args.out.glob('world-localities-[0-9][0-9].ts'):
    stale.unlink()
for i,part in enumerate(parts):
    (args.out/f'world-localities-{i:02d}.ts').write_text('// Generated from GeoNames cities15000, CC BY 4.0. See README.md.\nexport const PART: readonly (readonly [string,string])[] = '+json.dumps(part,separators=(',',':'))+'\n')
index='// Generated from GeoNames cities15000, CC BY 4.0.\n'
for i in range(len(parts)):index+=f"import {{PART as p{i}}} from './world-localities-{i:02d}'\n"
index+='export const WORLD_LOCALITY_PARTS = ['+','.join('p'+str(i) for i in range(len(parts)))+'] as const\n'
index+=f'export const WORLD_LOCALITY_COUNT = {total}\nexport const WORLD_COUNTRY_COUNT = {len(rows)}\n'
(args.out/'world-localities.ts').write_text(index)
print(f'{total} public localities in {len(rows)} non-Ghana countries/territories, {len(parts)} source chunks, {sum(len(d) for _,d in entries)} encoded bytes')
