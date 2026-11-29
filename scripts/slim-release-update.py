from pathlib import Path
import json
r=Path(__file__).resolve().parents[1]
p=r/'src-tauri/tauri.conf.json';o=json.loads(p.read_text());o['version']='0.5.1';del o['bundle']['resources']['../third_party/emulation-sources/'];o['bundle']['resources']['../third_party/emulation-notices/']='emulation-sources/';p.write_text(json.dumps(o,indent=2)+'\n')
for name in ['package.json','package-lock.json']:
 p=r/name;o=json.loads(p.read_text());o['version']='0.5.1'
 if name.endswith('lock.json'):o['packages']['']['version']='0.5.1'
 p.write_text(json.dumps(o,indent=2)+'\n')
p=r/'src-tauri/Cargo.toml';p.write_text(p.read_text().replace('version = "0.5.0"','version = "0.5.1"'))
p=r/'src/App.tsx';p.write_text(p.read_text(encoding='utf8').replace('Version<strong>0.5.0</strong>','Version<strong>0.5.1</strong>'),encoding='utf8')
p=r/'src/BuiltinPlayer.tsx';s=p.read_text(encoding='utf8').replace('EmulatorJS and bundled engine licenses and source archives are\n            included with this app.','Engine licenses are included. Complete development sources are\n            available separately with the same release.');p.write_text(s,encoding='utf8')
p=r/'src-tauri/windows/hooks.nsh';s=p.read_text();s='; Larger compression dictionary reduces download size; runtime memory is unchanged.\nSetCompressorDictSize 64\n'+s;p.write_text(s)
p=r/'scripts/copy-release.mjs';s=p.read_text().replace('path.join(root, "third_party", "emulation-sources"),','path.join(root, "third_party", "emulation-notices"),');p.write_text(s)
p=r/'.gitignore';s=p.read_text();s+='\n# Generated releases, vendored binaries and source downloads\nrelease/\nthird_party/emulation-sources/*.tar.gz\nthird_party/presentmon/PresentMon.exe\npublic/emulator/data/cores/unpacked/**/*.wasm\n';p.write_text(s)
