"""Copy only distributable application source and verified build to the hosting checkout."""
from pathlib import Path
import shutil,json
ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/'chromeos-site'
identity=DEST/'.openai/hosting.json'
assert identity.exists(),'Create and persist the hosting identity first.'
assert json.loads(identity.read_text())['static']['directory']=='dist'
def ignore(folder,names):
 return [n for n in names if n in {'node_modules','.git','packs','__pycache__'} or n.endswith(('.tar.gz','.exe','.log','.tsbuildinfo'))]
for name in ['src','public','scripts','third_party','docs']:
 shutil.copytree(ROOT/name,DEST/name,dirs_exist_ok=True,ignore=ignore)
for name in ['package.json','package-lock.json','tsconfig.json','vite.config.ts','index.html','.gitignore','README.md']:
 shutil.copy2(ROOT/name,DEST/name)
package=json.loads((DEST/'package.json').read_text(encoding='utf-8-sig'))
package['scripts']['build']='tsc -b && vite build --mode chrome'
(DEST/'package.json').write_text(json.dumps(package,indent=2),encoding='utf-8')
shutil.copytree(ROOT/'dist-chrome',DEST/'dist',dirs_exist_ok=True)
print('Prepared Chrome hosting source and production build without user libraries or release files.')
