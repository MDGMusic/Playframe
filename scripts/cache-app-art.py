"""Discover official Open Graph artwork; retain local logos when unavailable."""
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
import hashlib,json,os,sqlite3,urllib.request,urllib.parse
cache=Path(os.environ['APPDATA'])/'com.consoledeck.frontend'/'artwork'
db=sqlite3.connect(cache.parent/'library.sqlite3');state=json.loads(db.execute('select value from app_state where id=1').fetchone()[0]);db.close()
sources=dict(zip(['Discord','Blender 5.2','Roblox Player','Roblox Studio','Steam','Epic Games Launcher','Microsoft Edge','Riot Client'],['https://discord.com/branding','https://www.blender.org/download/demo-files/','https://www.roblox.com/','https://create.roblox.com/','https://store.steampowered.com/about/','https://www.epicgames.com/site/en-US/home','https://www.microsoft.com/en-us/edge','https://www.riotgames.com/en']))
class Metadata(HTMLParser):
 def __init__(self):super().__init__();self.images=[]
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='meta' and a.get('property',a.get('name','')) in ('og:image','twitter:image') and a.get('content'):self.images.append(a['content'])
def fetch(url):
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=15) as r:return r.read(8*1024*1024),r.headers.get_content_type()
def collect(e):
 name=e['name'];url=sources.get(name)
 try:
  raw,_=fetch(url);p=Metadata();p.feed(raw.decode('utf8',errors='replace'))
  for candidate in dict.fromkeys(p.images):
   try:
    image=urllib.parse.urljoin(url,candidate)
    if not image.startswith('https://'):continue
    data,mime=fetch(image);ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}.get(mime)
    if not ext or len(data)<5000:continue
    filename='app-'+hashlib.sha256(name.encode()).hexdigest()[:12]+'.'+ext;(cache/filename).write_bytes(data)
    return name,dict(file=filename,source=url,imageSource=image,status='official artwork')
   except Exception:continue
 except Exception:pass
 return name,dict(source=url,status='local-logo fallback; artwork unavailable')
with ThreadPoolExecutor(max_workers=8) as pool:catalog=dict(pool.map(collect,[e for e in state['entries'] if e['kind']=='app']))
(cache/'app-artwork.json').write_text(json.dumps(catalog,indent=2),encoding='utf8')
for name,r in catalog.items():print(name+': '+r['status'])
