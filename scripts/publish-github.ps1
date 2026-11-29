$ErrorActionPreference='Stop'
$repoRoot=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $repoRoot
function Invoke-Checked([string]$Program,[string[]]$Arguments){ & $Program @Arguments; if($LASTEXITCODE -ne 0){throw "$Program failed with exit code $LASTEXITCODE"} }
$incoming=Join-Path $repoRoot 'release/incoming/manifest.json'
if(Test-Path -LiteralPath $incoming){
  # Validate the reviewed archive before importing ordinary browsable source.
  @'
from pathlib import Path
from zipfile import ZipFile
import hashlib,json,os
root=Path.cwd();folder=root/'release/incoming'
manifest=json.loads((folder/'manifest.json').read_text())
raw=bytearray()
for item in manifest['parts']:
    name=item['name']
    assert Path(name).name==name and name.startswith('source.part')
    data=(folder/name).read_bytes()
    assert len(data)==item['bytes'] and hashlib.sha256(data).hexdigest()==item['sha256']
    raw.extend(data)
assert len(raw)==manifest['bytes'] and hashlib.sha256(raw).hexdigest()==manifest['sha256']
archive=root/'release/source-upload.zip';archive.write_bytes(raw)
extract=Path(os.environ['RUNNER_TEMP'])/'playframe-import'
extract.mkdir(exist_ok=True)
with ZipFile(archive) as source:
    for item in source.infolist():
        assert (extract/item.filename).resolve().is_relative_to(extract.resolve())
    source.extractall(extract)
print('Source archive integrity verified.')
'@ | python -
  if($LASTEXITCODE -ne 0){throw 'Source archive validation failed'}
  $sourceRoot=Join-Path $env:RUNNER_TEMP 'playframe-import/Playframe'
  foreach($sourceFile in Get-ChildItem -LiteralPath $sourceRoot -Force){Copy-Item -LiteralPath $sourceFile.FullName -Destination $repoRoot -Recurse -Force}
  Invoke-Checked git @('config','user.name','github-actions[bot]')
  Invoke-Checked git @('config','user.email','41898282+github-actions[bot]@users.noreply.github.com')
  Invoke-Checked git @('rm','--cached','-r','--','release/incoming')
  Invoke-Checked git @('add','--all')
  Invoke-Checked git @('commit','-m','Import complete Playframe 0.6.0 source')
  Invoke-Checked git @('push','origin','HEAD:main')
}
$env:PATH="$env:SystemRoot\System32;$env:PATH"
$env:PYTHONUTF8='1'
$prebuilt=Test-Path -LiteralPath 'release/prebuilt/manifest.json'
if($prebuilt){
  Invoke-Checked python @('scripts/prepare-prebuilt-release.py')
  Invoke-Checked git @('config','user.name','github-actions[bot]')
  Invoke-Checked git @('config','user.email','41898282+github-actions[bot]@users.noreply.github.com')
  Invoke-Checked git @('rm','--cached','-r','--','release/prebuilt')
  Invoke-Checked git @('add','--all')
  Invoke-Checked git @('commit','-m','Keep release transport out of the source tree')
  Invoke-Checked git @('push','origin','HEAD:main')
  Invoke-Checked python @('scripts/restore-release-dependencies.py')
  Invoke-Checked python @('scripts/package-source.py')
  Copy-Item -LiteralPath 'release/Playframe-source.zip' -Destination 'release/github-upload/Playframe-source.zip' -Force
  Invoke-Checked python @('scripts/package-emulator-sources.py')
  Invoke-Checked python @('scripts/prepare-prebuilt-release.py','--checksums')
}else{
  $env:CARGO_TARGET_DIR=Join-Path $env:RUNNER_TEMP 'playframe-target'
  Invoke-Checked rustup @('default','stable-x86_64-pc-windows-msvc')
  Invoke-Checked npm @('ci')
  Invoke-Checked python @('scripts/restore-release-dependencies.py')
  Invoke-Checked python @('scripts/vendor-builtin.py')
  Invoke-Checked npm @('test')
  Invoke-Checked npm @('run','test:native')
  Invoke-Checked npm @('run','package')
  Invoke-Checked python @('scripts/finalize-release.py')
}
$version=(Get-Content -LiteralPath 'package.json' -Raw|ConvertFrom-Json).version
$tag='v'+$version
$commit=(git rev-parse HEAD).Trim()
$buildDescription=if($prebuilt){'The original locally tested Windows installer and portable app were transferred and verified byte-for-byte with SHA-256. GitHub packaged and checked the release assets.'}else{"Built from source on GitHub's Windows runner."}
$notes=@"
Playframe $version for Windows x64.

Download Playframe_$($version)_x64-setup.exe to install. The portable ZIP is optional. Quit the running app from its tray menu before updating.

Includes confirmed game/child-process tracking, automatic per-game HUD preferences, a cleaner genre library, automatic ROM detection, backups, diagnostics and verified manual updates. The sharp blue gaming style is retained.

$buildDescription Source commit: $commit. This Windows build is unsigned. Hardware sensors, physical controllers, ETW permissions and individual game compatibility vary. No ROMs or BIOS files are included.

For developers, the application source and all seven corresponding emulator-source companions are attached. sizes-and-checksums.json records the exact asset hashes.
"@
$notesPath=Join-Path $repoRoot 'release/release-notes.md'
[IO.File]::WriteAllText($notesPath,$notes,[Text.UTF8Encoding]::new($false))
& gh release view $tag --repo $env:GITHUB_REPOSITORY --json isDraft *> $null
if($LASTEXITCODE -ne 0){Invoke-Checked gh @('release','create',$tag,'--repo',$env:GITHUB_REPOSITORY,'--target',$commit,'--title',"Playframe $version",'--notes-file',$notesPath,'--draft')}
$existing=(& gh release view $tag --repo $env:GITHUB_REPOSITORY --json isDraft | ConvertFrom-Json)
if(!$existing.isDraft){throw 'This version is already published; existing assets will not be replaced.'}
$assets=@(Get-ChildItem -LiteralPath 'release/github-upload' -File|Where-Object {$_.Extension -in @('.exe','.zip','.json','.md')}|ForEach-Object FullName)
Invoke-Checked gh (@('release','upload',$tag,'--repo',$env:GITHUB_REPOSITORY,'--clobber')+$assets)
$uploaded=(& gh release view $tag --repo $env:GITHUB_REPOSITORY --json assets | ConvertFrom-Json).assets
if($uploaded.Count -ne $assets.Count){throw 'Release upload is incomplete; it remains a draft.'}
Invoke-Checked gh @('release','edit',$tag,'--repo',$env:GITHUB_REPOSITORY,'--draft=false','--latest')
Write-Output "Published https://github.com/$env:GITHUB_REPOSITORY/releases/tag/$tag"
