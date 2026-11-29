"""Reproduce the pinned, offline EmulatorJS asset bundle. No user ROMs are read."""
from pathlib import Path
import hashlib,json,subprocess,urllib.request,tarfile,re
ROOT=Path(__file__).resolve().parents[1]
VERSION='4.2.3'
DIGEST='07d451bc06fa3ad04ab30d9b94eb63ac34ad0babee52d60357b002bde8f3850b'
CORES=['fceumm','snes9x','gambatte','mgba','picodrive','mupen64plus_next','desmume2015','pcsx_rearmed','stella2014']
cache=Path.home()/'.codex/cache';cache.mkdir(parents=True,exist_ok=True)
archive=cache/f'emulatorjs-{VERSION}.7z'
if not archive.exists():urllib.request.urlretrieve(f'https://github.com/EmulatorJS/EmulatorJS/releases/download/v{VERSION}/{VERSION}.7z',archive)
assert hashlib.sha256(archive.read_bytes()).hexdigest()==DIGEST,'Release checksum mismatch'
public=ROOT/'public/emulator';public.mkdir(parents=True,exist_ok=True)
names=subprocess.check_output(['tar','-tf',str(archive)],text=True).splitlines()
files=[n for n in names if n.startswith('data/') and not n.startswith('data/cores/') and not n.endswith('/')]
files+=['data/cores/cores.json']+[f'data/cores/reports/{c}.json' for c in CORES]
subprocess.run(['tar','-xf',str(archive),'-C',str(public),*files],check=True)
core_cache=cache/f'emulatorjs-{VERSION}-cores';core_cache.mkdir(exist_ok=True)
archives=[f'data/cores/{c}{variant}-wasm.data' for c in CORES for variant in ['', '-legacy']]
subprocess.run(['tar','-xf',str(archive),'-C',str(core_cache),*archives],check=True)
for core in CORES:
 for variant in ['wasm','legacy-wasm']:
  original=core_cache/'data/cores'/f'{core}-{variant}.data'
  target=public/'data/cores/unpacked'/f'{core}-{variant}';target.mkdir(parents=True,exist_ok=True)
  members=subprocess.check_output(['tar','-tf',str(original)],text=True).splitlines()
  assert all('..' not in Path(n).parts and not Path(n).is_absolute() for n in members)
  subprocess.run(['tar','-xf',str(original),'-C',str(target)],check=True)
  js=target/f'{core}_libretro.js';js.write_text(js.read_text().replace('navigator.wakeLock.request("screen")','navigator.wakeLock.request("screen").catch(()=>null)'))
  license=target/'license.txt';bundled_license=public/'licenses'/f'{core}.txt'
  if license.exists() and license.read_bytes().strip():bundled_license.write_bytes(license.read_bytes())
  else:license.write_bytes(bundled_license.read_bytes())
def apply_patch(file,patch):
 lines=file.read_text().splitlines(True);output=[];cursor=0;diff=patch.read_text().splitlines(True);i=2
 while i<len(diff):
  if not diff[i].startswith('@@'):i+=1;continue
  match=re.match(r'@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@',diff[i]);assert match
  start=int(match[1])-1;output.extend(lines[cursor:start]);cursor=start;i+=1
  while i<len(diff) and not diff[i].startswith('@@'):
   line=diff[i];i+=1
   if line.startswith('\\'):continue
   if line[0] in ' -':assert lines[cursor]==line[1:],f'Patch context mismatch in {file}';cursor+=1
   if line[0] in ' +':output.append(line[1:])
 output.extend(lines[cursor:]);file.write_text(''.join(output))
for name in ['loader.js','emulator.js']:
 file=public/('data/loader.js' if name=='loader.js' else 'data/src/emulator.js')
 apply_patch(file,ROOT/'third_party/emulation-patches'/f'{name}.patch')
manifest={'runtime':'EmulatorJS','version':VERSION,'release_sha256':DIGEST,'cores':CORES,'modifications':['Readable offline loader','Unpacked engine files; no eval-based archive worker','No online update check or CDN fallback','Optional wake-lock denial is caught in core JS glue'],'sources':'emulation-sources (installer/portable folder)'}
(public/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('Verified and reconstructed',len(CORES),'bundled engines and their fallback variants.')
