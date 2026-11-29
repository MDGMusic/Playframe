import json,urllib.request
from pathlib import Path
root=Path('third_party/emulation-sources');manifest=json.loads((root/'manifest.json').read_text());extra=[]
for name in ['picodrive','pcsx_rearmed']:
 parent=next(x for x in manifest if x['component']==name)
 tree=json.load(urllib.request.urlopen(f"https://api.github.com/repos/{parent['repo']}/git/trees/{parent['ref']}?recursive=1"))
 for node in tree['tree']:
  if node['mode']!='160000':continue
  path=node['path'];info=json.load(urllib.request.urlopen(f"https://api.github.com/repos/{parent['repo']}/contents/{path}?ref={parent['ref']}"))
  url=info.get('submodule_git_url','')
  if not url.startswith('https://github.com/'):continue
  repo=url.removeprefix('https://github.com/').removesuffix('.git');filename=name+'-'+path.replace('/','_')+'.tar.gz';link=f"https://codeload.github.com/{repo}/tar.gz/{node['sha']}"
  if not (root/filename).exists():urllib.request.urlretrieve(link,root/filename)
  import hashlib
  data=(root/filename).read_bytes();extra.append({'component':filename,'parent':name,'path':path,'repo':repo,'ref':node['sha'],'url':link,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)})
  print(filename,len(data),flush=True)
(root/'submodules.json').write_text(json.dumps(extra,indent=2))
