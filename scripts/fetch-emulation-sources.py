"""Fetch pinned upstream source snapshots and retain component licenses."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json,urllib.request,hashlib,tarfile,io
root=Path('third_party/emulation-sources');root.mkdir(parents=True,exist_ok=True)
cores=json.loads(Path('public/emulator/data/cores/cores.json').read_text())
selected=['fceumm','snes9x','gambatte','mgba','picodrive','mupen64plus_next','desmume2015','pcsx_rearmed','stella2014']
repos=[{'component':'EmulatorJS','repo':'EmulatorJS/EmulatorJS','ref':'v4.2.3'}]
for c in selected:
 metadata=next(x for x in cores if x['name']==c);repos.append({'component':c,'repo':metadata['repo'].removeprefix('https://github.com/'),'until':json.loads(Path(f'public/emulator/data/cores/reports/{c}.json').read_text())['buildStart']})
repos.extend([{'component':'build','repo':'EmulatorJS/build','until':'2025-06-14T17:55:31Z'},{'component':'RetroArch','repo':'EmulatorJS/RetroArch','until':'2025-06-14T17:55:31Z'}])
def get(item):
 try:
  if 'ref' not in item:
   uri='https://api.github.com/repos/'+item['repo']+'/commits?per_page=1&until='+urllib.parse.quote(item['until'])
   item['ref']=json.load(urllib.request.urlopen(uri))[0]['sha']
  url=f"https://codeload.github.com/{item['repo']}/tar.gz/{item['ref']}";file=root/(item['component']+'.tar.gz')
  if not file.exists():urllib.request.urlretrieve(url,file)
  content=file.read_bytes();item.update({'url':url,'sha256':hashlib.sha256(content).hexdigest(),'bytes':len(content)})
  if item['component'] in ['stella2014','desmume2015']:
   with tarfile.open(file,'r:gz') as archive:
    matches=[m for m in archive.getmembers() if m.isfile() and m.name.split('/')[-1].lower() in ['copying','license','license.txt']]
    if matches:
     member=min(matches,key=lambda x:len(x.name));license=archive.extractfile(member).read();Path(f"public/emulator/licenses/{item['component']}.txt").write_bytes(license)
     for variant in ['wasm','legacy-wasm']:Path(f"public/emulator/data/cores/unpacked/{item['component']}-{variant}/license.txt").write_bytes(license)
  print(item['component'],item['ref'],len(content),flush=True)
 except Exception as e:item['error']=str(e);print('ERROR',item,flush=True)
 return item
with ThreadPoolExecutor(max_workers=4) as pool:results=list(pool.map(get,repos))
(root/'manifest.json').write_text(json.dumps(results,indent=2))
if any('error'in x for x in results):raise SystemExit(1)
