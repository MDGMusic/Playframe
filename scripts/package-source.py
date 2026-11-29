"""Publishable source without distributions, caches, screenshots or generated engines."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import os

root = Path(__file__).resolve().parents[1]
destination = root / "release" / "Playframe-source.zip"
destination.parent.mkdir(exist_ok=True)
excluded={'node_modules','target','release','dist','.git','results','report','__pycache__','screenshots','packs','playframe-web','mobile-ios','community-layouts','chromeos-site','dist-chrome','chrome-results','chrome-report'}
files=[]
for directory,dirs,names in os.walk(root):
    dirs[:]=[d for d in dirs if d not in excluded]
    for name in names:
        item=Path(directory)/name;relative=item.relative_to(root)
        if name in {'private-native-state.json','SOURCE-BUILD.txt'} or item.suffix in {'.exe','.pdb','.tsbuildinfo','.log','.wasm','.pack','.ipa'}:continue
        if relative.as_posix().startswith('third_party/emulation-sources/') and name.endswith('.tar.gz'):continue
        if name in {'visual-exploration.png','mobile-ios-preview.png'}:continue
        files.append((item,relative))
with ZipFile(destination,'w',ZIP_DEFLATED,compresslevel=9) as archive:
    for item,relative in sorted(files):archive.write(item,Path('Playframe')/relative)
    archive.writestr('Playframe/SOURCE-BUILD.txt','''PLAYFRAME SOURCE BUILD
Install Node.js, Rust/Tauri Windows prerequisites and Python 3.
Run npm ci, then python scripts/vendor-builtin.py to restore the checksum-pinned
EmulatorJS release and both engine variants. Restore PresentMon.exe using the
official URL/hash in third_party/presentmon/README.md. Then npm run build and
npm run package. The source companions supply the original pinned archives;
extract them into third_party/emulation-sources to rebuild the release set.
Readable runtime code, patches, manifests, licenses, build scripts and tests
are included. Generated binaries and screenshots are omitted.
''')
assert destination.stat().st_size<25*1024*1024
assert all(file.stat().st_size<25*1024*1024 for file,_ in files)
print(f'{destination}: {destination.stat().st_size/1048576:.2f} MiB; all files below 25 MiB.')
