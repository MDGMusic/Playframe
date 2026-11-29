"""Keep exact emulator sources downloadable with each release in browser-sized ZIPs."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib, json
ROOT=Path(__file__).resolve().parents[1]
SOURCES=ROOT/'third_party/emulation-sources'
NOTICES=ROOT/'third_party/emulation-notices'
LIMIT=20*1024*1024

def prepare_notices():
    (NOTICES/'licenses').mkdir(parents=True,exist_ok=True)
    for source in (ROOT/'public/emulator/licenses').glob('*'):
        if source.is_file():(NOTICES/'licenses'/source.name).write_bytes(source.read_bytes())
    for name in ['manifest.json','submodules.json']:(NOTICES/name).write_bytes((SOURCES/name).read_bytes())

def package():
    prepare_notices()
    out=ROOT/'release/github-upload';out.mkdir(parents=True,exist_ok=True)
    groups=[];group=[];size=0
    for file in sorted(SOURCES.iterdir()):
        if not file.is_file():continue
        data=file.read_bytes()
        parts=[data[i:i+LIMIT] for i in range(0,len(data),LIMIT)]
        for index,chunk in enumerate(parts):
            name=file.name if len(parts)==1 else f'{file.name}.part{index+1:03d}'
            if group and size+len(chunk)>LIMIT:groups.append(group);group=[];size=0
            group.append((name,chunk));size+=len(chunk)
    if group:groups.append(group)
    restore=r'''# Joins exact source archive parts; verifies the pinned checksum before replacing.
$ErrorActionPreference='Stop'
$manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') -Raw | ConvertFrom-Json
foreach($entry in $manifest){
  if($entry.component -notmatch '^[A-Za-z0-9_-]+$'){throw 'Invalid source component name'}
  $name=$entry.component+'.tar.gz'
  $parts=@(Get-ChildItem -LiteralPath $PSScriptRoot -File | Where-Object Name -like ($name+'.part*') | Sort-Object Name)
  if(!$parts.Count){continue}
  $target=Join-Path $PSScriptRoot $name
  $temporary=$target+'.joining'
  $output=[IO.File]::Create($temporary)
  try {foreach($part in $parts){$inputFile=[IO.File]::OpenRead($part.FullName);try{$inputFile.CopyTo($output)}finally{$inputFile.Dispose()}}}finally{$output.Dispose()}
  $actual=(Get-FileHash -LiteralPath $temporary -Algorithm SHA256).Hash.ToLowerInvariant()
  if($actual -ne $entry.sha256){Remove-Item -LiteralPath $temporary;throw ('Source checksum mismatch: '+$name)}
  Move-Item -LiteralPath $temporary -Destination $target -Force
  Write-Output ('Verified '+$name)
}
'''.replace('\n+','\n')
    for index,group in enumerate(groups,1):
        destination=out/f'Playframe-emulator-sources-{index:02d}.zip'
        with ZipFile(destination,'w',ZIP_DEFLATED,compresslevel=9) as z:
            for name,data in group:z.writestr('Playframe-emulator-sources/'+name,data)
            if index==1:
                z.writestr('Playframe-emulator-sources/Restore-RetroArch.ps1',restore)
                z.writestr('Playframe-emulator-sources/DISTRIBUTION.txt',(NOTICES/'README.txt').read_bytes())
        assert destination.stat().st_size<25*1024*1024
    # Check every original archive/manifest byte, not just the ZIP container.
    entries={}
    for index in range(1,len(groups)+1):
        with ZipFile(out/f'Playframe-emulator-sources-{index:02d}.zip') as z:
            assert z.testzip() is None
            for name in z.namelist():entries[Path(name).name]=z.read(name)
    for file in SOURCES.iterdir():
        if not file.is_file():continue
        restored=entries.get(file.name)
        if restored is None:restored=b''.join(entries[n] for n in sorted(entries) if n.startswith(file.name+'.part'))
        assert hashlib.sha256(restored).digest()==hashlib.sha256(file.read_bytes()).digest(),file.name
    print(f'Verified exact corresponding sources in {len(groups)} ZIP files, each below 25 MiB.')
if __name__=='__main__':package()
