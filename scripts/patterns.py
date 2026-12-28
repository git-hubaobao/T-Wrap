"""Rebuild original texture assets using numpy, opencv and Pillow."""
from pathlib import Path
import numpy as np, cv2
from PIL import Image, ImageDraw
import math, random
out = Path("public/paint")
out.mkdir(parents=True,exist_ok=True)
n=1024
Y,X=np.mgrid[:n,:n].astype('float32')/n
def noise(s):
    return cv2.resize(np.random.randn(s,s).astype('float32'),(n,n),interpolation=cv2.INTER_CUBIC)
def grad(t,colors):
    cs=np.array([list(bytes.fromhex(c)) for c in colors.split()])
    return np.stack([np.interp(t,np.linspace(0,1,len(c)),c) for c in cs.T],axis=-1)
for i,colors in enumerate([
    '060b16 041655 1243df 288aff 76edff e6fcff',
    '110d13 330811 b7100c f8400d ff992d fff5a9',
    '0c061f 331880 7340f9 f951da ff8594 fef3da',
    '040708 181e20 293136 42484c e6ae67 fff2ab',
    '112621 045045 10ab88 70ead7 dcfff6 ffffff',
    '03060a 151821 454e63 9aa4b8 eaeef7 ffffff',
    '11153e 19346e b04ca3 ed515d ffb553 fffccd']):
    np.random.seed(135+i)
    def fb(): return sum(noise(k)*amp for k,amp in [(3,.088),(6,.032),(12,.013),(24,.004),(48,.002),(96,.001)])
    def warp(m,x,y):return cv2.remap(m,x*n,y*n,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
    x,y=X.copy(),Y.copy()
    for j in range(4):
        x,y=x+warp(fb(),x,y)*.65,y+warp(fb(),x,y)*.72
    t=x*.52+y+.04*np.sin(12*x)
    waves=np.sin(t*29)
    if i in [3,5]:
        t=np.sin(t*19)*.2+t
        q=np.abs(np.sin(t*9))**10
        p=.17+q*.58+.12*np.cos(t*170)+.2*np.cos(t*38)+.046*noise(420)
    elif i==6:
        p=np.floor((np.sin(12*t)*.27+.56+.1*noise(3))*10)/10
    else:
        p=.41+.23*waves+.15*np.sin(61*t)+.067*np.sin(t*122)+.067*np.cos(t*260)+.02*np.sin(t*700)+.095*noise(4)+.04*noise(620)
    im=grad(p,colors)+grad(.54*waves+.4,colors)*np.power(np.maximum(0,np.cos(t*201)),42)[:,:,None]*.29
    Image.fromarray(np.clip(im,0,255).astype('uint8')).save(out/f'{i+1}.webp',quality=94)
random.seed(33)
s=3
im=Image.new('RGB',(n*s,n*s),'#11141a')
d=ImageDraw.Draw(im)
for i in range(-200,310):
    pts=[(s*x,s*(i*5+29*math.sin(x/63+i/14)+40*math.cos(x/121-i/23))) for x in range(-1,n+4,3)]
    d.line(pts,fill='#373b3c',width=2)
def poly(points,fill): d.polygon([(round(s*x),round(s*y)) for x,y in points],fill=fill)
for a in range(90):
    x=random.randint(-200,1200)
    y=random.randint(-100,1150)
    v=random.randrange(80,440)
    w=random.randint(8,82)
    poly([(x,y),(x+v,y-v*.53-w),(x+v*.56,y-v*.19)],random.choice(['#06080c','#252930','#111317','#373d43']))
for a in range(3):
    for b in range(44):
        t=random.uniform(-80,75)
        x=random.uniform(-240,880)
        y=390+a*408-x*.62+t
        v=random.randrange(80,680)
        w=random.choice([2,3,7,10,21,38,45,70])
        poly([(x,y),(x+v,y-v*.62-w),(x+v*.76,y-v*.46)],random.choice(['#fafafa','#caff04','#cbff13','#b4f803','#eff3f4','#191c1f']))
    y=390+a*408
    poly([(-10,y),(1040,y-705),(1040,y-570),(-10,y+100)],'#c5fa00')
    for j in range(38):
        x=random.randrange(-40,1080)
        v=random.randrange(35,360)
        t=random.choice([-70,-54,80,110])+random.randint(-15,15)
        poly([(x,y-x*.62+t),(x+v,y-(x+v)*.62+t+random.randint(-60,65)),(x+v*.6,y-(x+v*.6)*.62+t)],random.choice(['#070b0d','#222628','#eeff9a','#ceff03']))
for j in range(3200):
    x=random.randrange(1024)*s
    y=random.randrange(1024)*s
    r=random.choice([1,1,2,2,3,4,7])
    d.ellipse([x-r,y-r,x+r,y+r],random.choice(['#151719','#f3f5ff','#c5fa08']))
im.resize((n,n),Image.Resampling.LANCZOS).save(out/'0.webp',quality=97)
