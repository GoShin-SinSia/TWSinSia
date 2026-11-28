from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
src = Image.open(ROOT / 'stories/台灣神宮/photo.png').convert('RGBA')
a = np.asarray(src).copy()
h, w = a.shape[:2]
yy, xx = np.mgrid[:h, :w]
rng = np.random.default_rng(1128)

def inward_distance(binary, limit=24):
    current = Image.fromarray(np.pad((binary * 255).astype('uint8'),1))
    dist = np.zeros(binary.shape, dtype=np.float32)
    for _ in range(limit):
        dist += np.asarray(current)[1:-1,1:-1] > 127
        current = current.filter(ImageFilter.MinFilter(3))
    return dist

# Only the actual paper participates; invisible RGB colors never become paper.
paper = a[:, :, 3] >= 128
old_distance = inward_distance(paper)
erosion = 1.2 + 1.6*(1+np.sin(yy*.073+np.sin(xx*.039))) + .8*(1+np.sin(xx*.14+yy*.11))
paper &= old_distance > erosion

S = 4
holes = Image.new('L', (w*S, h*S), 0)
draw = ImageDraw.Draw(holes)

def polygon(points):
    draw.polygon([(round(x*S), round(y*S)) for x,y in points], fill=255)

def organic(cx, cy, rx, ry, seed, angle=0):
    r = np.random.default_rng(seed)
    phases = r.uniform(0, 2*math.pi, 4)
    pts=[]
    for t in np.linspace(0, 2*math.pi, 160, endpoint=False):
        radius=1+.12*math.sin(3*t+phases[0])+.075*math.sin(5*t+phases[1])+.035*math.sin(11*t+phases[2])+.018*math.sin(23*t+phases[3])
        u,v=rx*radius*math.cos(t),ry*radius*math.sin(t)
        pts.append((cx+u*math.cos(angle)-v*math.sin(angle),cy+u*math.sin(angle)+v*math.cos(angle)))
    polygon(pts)

# Asymmetric eye apertures, including a taper beneath the viewer-left eye.
polygon([(600,330),(609,326),(619,328),(628,333),(632,342),(628,351),(621,356),(617,367),(611,373),(607,385),(600,394),(602,378),(604,366),(600,356),(597,345)])
organic(675,346,22,24,7,.18)
organic(650,414,31,18,9,.13)
for args in [(290,160,12,20,11,.35),(185,225,26,17,12,-.2),
             (285,420,29,34,13,.3),(105,480,8,17,14,-.2),
             (195,775,28,18,15,-.28),(165,855,13,16,16,.4),
             (500,645,32,40,17,-.2),(665,845,11,17,18,-.5)]:
    organic(*args)

hole_alpha=np.asarray(holes.resize((w,h), Image.Resampling.LANCZOS)).astype(np.float32)/255
remaining=paper & (hole_alpha < .5)
distance=inward_distance(remaining)
# Localized singeing only, at most 15 pixels from a real cut edge.
noise=rng.random((h,w))
edge_strength=np.exp(-np.maximum(distance-1,0)/3.8)
edge_strength[distance>15]=0
edge_strength*=remaining
edge_strength*=.86+.14*noise
char=np.stack([35+noise*14,24+noise*10,18+noise*8],axis=-1)
rgb=a[:,:,:3].astype(np.float32)
mix=edge_strength*.91
out=rgb*(1-mix[:,:,None])+char*mix[:,:,None]
result=a.copy()
result[:,:,:3]=np.clip(out,0,255).astype('uint8')
result[:,:,3]=np.minimum(a[:,:,3].astype(float),255*paper*(1-hole_alpha)).astype('uint8')
result[result[:,:,3]==0,:3]=0
dest=ROOT/'output/imagegen/kato-memory-stage3-paper-mask-v15.png'
Image.fromarray(result).save(dest)

# Verification: pixels away from cut edges are byte-identical to original.
safe=(distance>15)&(hole_alpha==0)&paper
assert np.array_equal(result[safe,:3],a[safe,:3])
assert result[:,800:,3].max()==0
for x,y in [(615,340),(675,346),(650,414),(290,160),(500,645),(665,845)]:
    assert result[y,x,3]==0
print(f'Saved: {dest}\nUnchanged original RGB pixels: {safe.sum()}\nVerified transparent holes and right side.')
bg=np.zeros((h,w,4),dtype='uint8')
checker=((xx//24+yy//24)%2)*24+220
bg[:,:,:3]=checker[:,:,None]
bg[:,:,3]=255
preview=Image.alpha_composite(Image.fromarray(bg),Image.fromarray(result))
preview.save(ROOT/'output/imagegen/kato-memory-stage3-paper-mask-v15-preview.png')
