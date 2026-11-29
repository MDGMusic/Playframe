from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
root=Path(__file__).resolve().parents[1]
out=root/'src-tauri/icons';out.mkdir(exist_ok=True)
S=1024
# Angular frame silhouette and play glyph, drawn as vector polygons at 4x tray resolution.
tile=[(224,64),(800,64),(960,224),(960,800),(800,960),(224,960),(64,800),(64,224)]
frame=[(300,224),(780,224),(824,268),(824,430),(748,430),(748,310),(310,310),(310,714),(714,714),(714,594),(800,594),(800,756),(756,800),(268,800),(224,756),(224,300)]
play=[(432,350),(674,512),(432,674)]
img=Image.new('RGBA',(S,S));mask=Image.new('L',(S,S));ImageDraw.Draw(mask).polygon(tile,fill=255)
base=Image.new('RGBA',(S,S));d=ImageDraw.Draw(base)
for y in range(S):
 t=y/S;d.line((0,y,S,y),fill=(int(17-10*t),int(38-20*t),int(78-43*t),255))
img.paste(base,(0,0),mask)
edge=ImageDraw.Draw(img);edge.line(tile+[tile[0]],fill=(49,102,178,255),width=4)
mark=Image.new('L',(S,S));md=ImageDraw.Draw(mark);md.polygon(frame,fill=255);md.polygon(play,fill=255)
grad=Image.new('RGBA',(S,S));g=ImageDraw.Draw(grad)
for y in range(S):
 t=y/S;g.line((0,y,S,y),fill=(int(103-47*t),int(232-114*t),255,255))
glow=Image.new('RGBA',(S,S),(57,143,255,0));glow.putalpha(mark.filter(ImageFilter.GaussianBlur(20)).point(lambda a:int(a*.24)));img=Image.alpha_composite(img,glow);img.paste(grad,(0,0),mark)
img.save(out/'Playframe.png')
for size in [32,128]:img.resize((size,size),Image.Resampling.LANCZOS).save(out/f'{size}x{size}.png')
img.save(out/'icon.ico',sizes=[(n,n) for n in [16,20,24,32,40,48,64,128,256]])
(out/'Playframe.svg').write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="#11264e"/><stop offset="1" stop-color="#071223"/></linearGradient><linearGradient id="blue" x2="0" y2="1"><stop stop-color="#67e8ff"/><stop offset="1" stop-color="#3876ff"/></linearGradient></defs><path fill="url(#bg)" stroke="#3166b2" stroke-width="4" d="M224 64H800L960 224V800L800 960H224L64 800V224Z"/><path fill="url(#blue)" d="M300 224H780L824 268V430H748V310H310V714H714V594H800V756L756 800H268L224 756V300Z M432 350L674 512L432 674Z"/></svg>''',encoding='utf8')
public=root/'public';img.resize((256,256),Image.Resampling.LANCZOS).save(public/'Playframe-icon.png')
print('Created blue Playframe icons including 9 ICO sizes')
