"""Apply verified local shortcuts and downloaded artwork to this user's library."""
import hashlib,json,os,sqlite3,time
from pathlib import Path
data=Path(os.environ['APPDATA'])/'com.consoledeck.frontend'
cache=data/'artwork'
db=sqlite3.connect(data/'library.sqlite3')
state=json.loads(db.execute('select value from app_state where id=1').fetchone()[0])
state['entries']=[e for e in state['entries'] if e['id']!='steam:228980']
for entry in state['entries']:
    appid='1456760' if entry['name']=='ROBOBEAT' else entry['id'].removeprefix('steam:') if entry['source']=='steam' else ''
    for field,asset in [('cover','library_600x900.jpg'),('hero','library_hero.jpg')]:
        path=cache/f'{appid}-{asset}'
        if appid and path.is_file(): entry[field]=str(path)
apps=json.loads((cache/'connected-apps.json').read_text(encoding='utf-8-sig'))
for app in apps:
    if any(e['target'].lower()==app['target'].lower() for e in state['entries']):continue
    state['entries'].append(dict(id='connected:'+hashlib.sha256(app['target'].encode()).hexdigest()[:16],name=app['name'],target=app['target'],icon=app['icon'],kind='app',source='shortcut',args=[],description='Installed Windows application',categories=['Applications'],collections=[],favorite=False,addedAt=int(time.time()*1000),playtime=0))
for theme in state['themes']:
    if theme['id']=='midnight':
        theme.update(accent='#5bbaff',primary='#1a9fff',background='#121923',surface='#253245',text='#f4f7fc',radius=3,cardRatio='portrait',cardWidth=260)
state['settings']['showDemo']=False
db.execute('update app_state set value=? where id=1',(json.dumps(state),));db.commit()
print(f"Connected {len(state['entries'])} real games and apps with local artwork.")
