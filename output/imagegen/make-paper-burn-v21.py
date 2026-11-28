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

def inward_distance(binary, limit=32):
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
organic(641,399,25,10,9,.05)
for args in [(290,160,12,20,11,.35),(185,225,26,17,12,-.2),
             (285,420,29,34,13,.3),(105,480,8,17,14,-.2),
             (195,775,28,18,15,-.28),(165,855,13,16,16,.4),
             (500,645,32,40,17,-.2),(665,845,11,17,18,-.5)]:
    organic(*args)

# Save the accepted aperture layout before the exterior bites are drawn.
interior_holes=holes.resize((w,h), Image.Resampling.LANCZOS)

# Physically consumed perimeter bites, rather than just a tinted rectangular rim.
for args in [(15,16,26,23,31,.1),(749,12,27,17,32,.1),
             (10,1008,27,29,33,.2),(750,1009,32,24,34,.2),
             (184,1,23,10,35,.2),(438,1,34,13,36,-.2),
             (4,248,13,25,37,.2),(3,666,10,20,38,-.2),
             (763,179,13,29,39,.1),(763,582,16,26,40,-.2),
             (761,916,18,21,41,.2),(278,1021,29,15,42,-.1),
             (592,1022,21,12,43,.2)]:
    organic(*args)
hole_image=holes.resize((w,h), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.35))
outer_bites=Image.fromarray(np.maximum(np.asarray(hole_image).astype(int)-np.asarray(interior_holes).astype(int),0).astype('uint8'))
hole_alpha=np.asarray(hole_image).astype(np.float32)/255
remaining=paper & (hole_alpha < .5)
distance=inward_distance(remaining)
# Gaussian coverage gives isotropic, continuous scorch falloff: no square-distance rings.
coverage=Image.fromarray(np.clip(255*paper*(1-hole_alpha),0,255).astype('uint8'))
alpha_image=coverage.filter(ImageFilter.GaussianBlur(.45))
alpha=np.asarray(alpha_image).copy()
alpha[~paper]=0
def outside_blur(radius):
    padded=Image.new('L',(w+80,h+80),0)
    padded.paste(coverage,(40,40))
    blurred=padded.filter(ImageFilter.GaussianBlur(radius)).crop((40,40,w+40,h+40))
    return 1-np.asarray(blurred).astype(np.float32)/255
fine=outside_blur(1.25)
wide=outside_blur(4.5)
soft=outside_blur(8)
noise_base=Image.fromarray(rng.integers(0,256,(h,w),dtype='uint8'))
noise=np.asarray(noise_base.filter(ImageFilter.GaussianBlur(1.4))).astype(float)/255
edge_strength=np.clip(1.65*fine+.55*wide+.16*soft,0,.96)
connected=Image.fromarray((remaining*255).astype('uint8'))
ImageDraw.floodfill(connected,(w-1,h//2),128)
outside=Image.fromarray(((np.asarray(connected)==128)*255).astype('uint8'))
outer_heat=np.asarray(outside.filter(ImageFilter.GaussianBlur(7))).astype(float)/255
edge_strength=np.maximum(edge_strength,np.clip(outer_heat*2.4,0,.98))
edge_strength*=.84+.28*noise
edge_strength[distance>24]=0
edge_strength*=remaining
char=np.stack([25+noise*12,19+noise*9,14+noise*7],axis=-1)
# Stronger local charring around all accepted apertures, without moving the alpha edge.
def hole_blur(radius):
    return np.asarray(interior_holes.filter(ImageFilter.GaussianBlur(radius))).astype(float)/255
rim=hole_blur(2.2)
stain=hole_blur(6.5)
broad=hole_blur(11)
def cloud(seed, cell):
    random=np.random.default_rng(seed)
    small=Image.fromarray(random.integers(0,256,(max(2,h//cell),max(2,w//cell)),dtype='uint8'))
    return np.asarray(small.resize((w,h),Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(1))).astype(float)/255
cloud_fine=cloud(913,7)
cloud_mid=cloud(914,19)
cloud_broad=cloud(915,43)
# Separate patchy heat discoloration from broken charcoal; do not trace a continuous rim.
hole_char=np.clip((2.1*rim+.35*stain)*(.20+1.8*cloud_mid**1.4),0,.96)
edge_strength=np.maximum(edge_strength*.60,hole_char*remaining)
local_burn=(rim>.012)&remaining
char[local_burn]=np.stack([19+cloud_fine[local_burn]*30,12+cloud_fine[local_burn]*17,8+cloud_fine[local_burn]*10],axis=-1)
rgb=a[:,:,:3].astype(np.float32)
# Broad nonuniform brown heat stain, staying strictly near the cut edges.
heat=np.clip((stain*1.0+broad*.75)*(.18+1.5*cloud_broad),0,.65)*remaining
heat[distance>24]=0
heat_color=np.stack([95+cloud_mid*25,50+cloud_mid*15,23+cloud_mid*12],axis=-1)
rgb=rgb*(1-heat[:,:,None])+heat_color*heat[:,:,None]
mix=edge_strength
out=rgb*(1-mix[:,:,None])+char*mix[:,:,None]
# Broken carbon flecks/short fibrous streaks live on paper, never across transparent holes.
flecks=Image.new('L',(w*S,h*S),0)
fd=ImageDraw.Draw(flecks)
near=np.argwhere((rim>.035)&(rim<.30)&remaining)
for idx in rng.choice(len(near),size=min(520,len(near)),replace=False):
    y,x=near[idx]
    length=rng.uniform(.6,3.3)
    angle=rng.uniform(0,2*math.pi)
    fd.line([(x*S,y*S),((x+math.cos(angle)*length)*S,(y+math.sin(angle)*length)*S)],fill=int(rng.integers(75,185)),width=max(1,round(rng.uniform(.2,.6)*S)))
fibers=np.asarray(flecks.resize((w,h),Image.Resampling.LANCZOS)).astype(float)/255
fibers*=remaining
out=out*(1-fibers[:,:,None])+np.array([12,9,7])*fibers[:,:,None]
# Discontinuous tan flecks beside the black crust suggest exposed brittle paper fibers.
ash=np.clip((cloud_fine-.61)*2.5,0,.25)*(rim>.04)*(rim<.20)*remaining
out=out*(1-ash[:,:,None])+np.array([154,112,64])*ash[:,:,None]

# A rescued-from-fire print has broad heat damage, not just outlined cutouts.
# Pad before blur so the top/left/bottom of the canvas also receive real perimeter heat.
def perimeter_smoke(radius):
    padded=Image.new('L',(w+240,h+240),255)
    padded.paste(outside,(120,120))
    im=padded.filter(ImageFilter.GaussianBlur(radius)).crop((120,120,w+120,h+120))
    return np.asarray(im).astype(float)/255
outer_close=perimeter_smoke(12)
outer_medium=perimeter_smoke(28)
outer_far=perimeter_smoke(50)
# Fire approached mostly from the right and lower corners, with local hot pockets.
rightward=.60+.65*np.clip(xx/770,0,1)
hot_pockets=(
    .75*np.exp(-((xx-740)/110)**2-((yy-920)/150)**2)+
    .60*np.exp(-((xx-35)/95)**2-((yy-80)/110)**2)+
    .45*np.exp(-((xx-430)/150)**2-((yy-1010)/65)**2)+
    .60*np.exp(-((xx-755)/65)**2-((yy-220)/130)**2))
varied_width=.25+1.25*cloud_broad+1.1*hot_pockets
def bite_blur(radius):
    return np.asarray(outer_bites.filter(ImageFilter.GaussianBlur(radius))).astype(float)/255
bite_close=bite_blur(3)
bite_middle=bite_blur(11)
bite_far=bite_blur(22)
# Heat follows the actual missing concavities; intact straight margins stay lightly aged.
perimeter_field=np.clip((1.15*bite_middle+.6*bite_far)*(.55+.8*cloud_broad),0,.72)
perimeter_field[perimeter_field<.025]=0
perimeter_field*=remaining
# Around apertures, asymmetric smoke plumes spread into paper beyond the black crust.
hole_field=hole_blur(15)*(.25+1.7*cloud_broad)+hole_blur(26)*(.1+cloud_mid)
hole_field=np.clip(hole_field*1.25,0,.52)*remaining
hole_field[hole_field<.018]=0
# Three facial apertures get only narrow edge charring, never a joined smoke mask.
face_zone=((xx-645)/105)**2+((yy-365)/110)**2<1
hole_field[face_zone]=0
perimeter_field[face_zone]*=.12
thermal=np.maximum(perimeter_field,hole_field)
thermal_color=np.stack([63+cloud_mid*23,41+cloud_mid*16,27+cloud_mid*12],axis=-1)
out=out*(1-thermal[:,:,None])+thermal_color*thermal[:,:,None]
# Uneven carbonized patches are much wider at some edge segments than others.
patchiness=np.clip((cloud_mid-.31)*2.7,0,1)
carbon=np.clip((bite_close*4.2+bite_middle*.9+rim*4.0+stain*.4)*patchiness,0,.97)*remaining
carbon[face_zone]=np.clip(rim[face_zone]*2.7*patchiness[face_zone],0,.84)*remaining[face_zone]
carbon[carbon<.025]=0
out=out*(1-carbon[:,:,None])+np.array([22,17,12])*carbon[:,:,None]
# Local emulsion loss keeps a little pale ash and broken brown flecks within hot margins.
micro=cloud(1920,3)
peel=np.clip((micro-.70)*3,0,.24)*np.clip(thermal*2,0,1)*remaining
out=out*(1-peel[:,:,None])+np.array([162,128,84])*peel[:,:,None]
# Restore original face except for a soft, narrow dark rim hugging each aperture.
facial_rim=np.clip(hole_blur(1.4)*2.0,0,.88)*(.72+.32*cloud_mid)
facial_stain=np.clip(hole_blur(3.5)*.48,0,.20)
face_mix=np.clip(facial_rim+facial_stain,0,.92)
face_mix[face_mix<.006]=0
face_rgb=a[:,:,:3].astype(float)*(1-face_mix[:,:,None])+np.array([37,25,17])*face_mix[:,:,None]
out[face_zone]=face_rgb[face_zone]
result=a.copy()
result[:,:,:3]=np.clip(out,0,255).astype('uint8')
result[:,:,3]=np.minimum(a[:,:,3],alpha)
result[result[:,:,3]==0,:3]=0
dest=ROOT/'output/imagegen/kato-memory-stage3-paper-mask-v21.png'
Image.fromarray(result).save(dest)

# Verification: pixels away from cut edges are byte-identical to original.
safe=(distance>24)&(hole_alpha==0)&paper&(hole_char<1e-6)&(heat==0)&(thermal==0)&(carbon==0)&(peel==0)&(~face_zone | (face_mix==0))
assert np.array_equal(result[safe,:3],a[safe,:3])
assert result[:,800:,3].max()==0
previous=np.asarray(Image.open(ROOT/'output/imagegen/kato-memory-stage3-paper-mask-v17.png'))
assert np.array_equal(result[:,:,3],previous[:,:,3]), 'Aperture alpha must remain unchanged'
for x,y in [(615,340),(675,346),(641,399),(290,160),(500,645),(665,845)]:
    assert result[y,x,3]==0
print(f'Saved: {dest}\nUnchanged original RGB pixels: {safe.sum()}\nVerified transparent holes and right side.')
lip_region=result[393:401,619:656,3]
coverage_fraction=(lip_region<10).mean()
assert coverage_fraction>.80, coverage_fraction
print(f'Lip region transparent coverage: {coverage_fraction:.1%}')
bg=np.zeros((h,w,4),dtype='uint8')
checker=((xx//24+yy//24)%2)*24+220
bg[:,:,:3]=checker[:,:,None]
bg[:,:,3]=255
preview=Image.alpha_composite(Image.fromarray(bg),Image.fromarray(result))
preview.save(ROOT/'output/imagegen/kato-memory-stage3-paper-mask-v21-preview.png')
