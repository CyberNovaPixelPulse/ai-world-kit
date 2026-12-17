"""AI-assisted local layout compiler. World metres, +Y up, +Z south."""
import json,math,random
from pathlib import Path
from math import sin,cos,hypot,floor,ceil
BASE=Path(__file__).resolve().parent
FIELDS={'name','seed','path','houses','width','clear','density','margin','chunk','lot','anchors'}

def resolve(plan):
    unknown=set(plan)-FIELDS
    if unknown:
        raise ValueError(f'未知欄位 {unknown}')
    p=dict(plan)
    pts=p['path']
    if not isinstance(p.get('name'),str) or not p['name'].strip(): raise ValueError('缺少樣區名稱 name')
    for a,b,c,d in p.get('clear',[]):
        if not a<c or not b<d: raise ValueError('clear 須為 [西,北,東,南]，座標由小到大')
    if len(pts)<2 or any(len(pt)!=3 or not all(map(math.isfinite,pt)) for pt in pts):
        raise ValueError('path 至少兩組 [東,高,南] 公尺')
    if len(p.get('anchors',pts))!=len(pts): raise ValueError('地標數量不符')
    return p

def generate(p):
    pts=p['path']
    names=p.get('anchors',[f'P{i}' for i in range(len(pts))])
    width=p.get('width',5)
    margin=p.get('margin',21)
    n=p.get('houses',0)
    cell=p.get('chunk',32)
    density=p.get('density',1)
    if not (3<=width<=12 and 12<=margin<=100 and 12<=cell<=128 and isinstance(cell,int)
            and 0<=density<=3 and isinstance(n,int) and 0<=n<=1000):
        raise ValueError('寬度、留白、分格、密度或房屋數超出支援範圍')
    rng=random.Random(p.get('seed',32))
    xs,ys,zs=zip(*pts)
    x0,z0=floor(min(xs)-margin),floor(min(zs)-margin)
    X,Z=ceil(max(xs)+margin),ceil(max(zs)+margin)
    if (X-x0)*(Z-z0)>160000:
        raise ValueError('單區超過 16 萬平方公尺，請沿中心線拆段')
    segments=[]
    total=0
    for a,b in zip(pts,pts[1:]):
        x,y,z=a
        u,v,w=b
        length=hypot(u-x,w-z)
        if length<.1 or abs(v-y)/length>.32:
            raise ValueError(f'過陡或重複節點 {a} → {b}，需決定折返或分層')
        segments.append((x,y,z,(u-x)/length,(v-y)/length,(w-z)/length,length,total))
        total+=length
    def road(x,z):
        best=(math.inf,0)
        for a,b,c,dx,dy,dz,L,_ in segments:
            t=max(0,min(L,(x-a)*dx+(z-c)*dz))
            dist=hypot(x-a-t*dx,z-c-t*dz)
            if dist<best[0]: best=(dist,b+t*dy)
        return best
    def reserved(x,z,r):
        return any(a-r<=x<=c+r and b-r<=z<=d+r for a,b,c,d in p.get('clear',[]))
    houses=[]; repairs=[]; attempts=0
    def free(x,z,r):
        return (not reserved(x,z,r) and x0+r<x<X-r and z0+r<z<Z-r
            and road(x,z)[0]>width/2+r+1
            and all(hypot(x-a,z-c)>r+rad+1 for _,a,_,c,_,_,_,_,rad,_ in houses))
    # Fit lots in reproducible order, then try a further row before giving up.
    for j in range(max(n*60,1)):
        if len(houses)==n: break
        attempts+=1
        dist=(j*.61803398875%1)*total
        a,b,c,dx,dy,dz,L,start=next(s for s in segments if s[7]+s[6]>=dist)
        t=dist-start
        w,d=p.get('lot',[rng.randint(4,6),rng.randint(4,6)])
        if not (3<=w<=10 and 3<=d<=10): raise ValueError('lot 邊長限 3–10 m')
        r=hypot(w,d)/2+.55
        side=(-1 if j%2 else 1)
        offset=(width/2+r+2+(7 if j>=n*12 else 0))*side
        x,z=round(a+t*dx-dz*offset),round(c+t*dz+dx*offset)
        if not free(x,z,r): continue
        face=(0,-side*(1 if dx>=0 else -1)) if abs(dx)>=abs(dz) else (side*(1 if dz>=0 else -1),0)
        level=road(x,z)[1]
        houses.append([f'H{len(houses)+1:03}',x,level,z,w,rng.choice([3.4,4,5.6]),d,face,r,rng.randrange(4)])
    if len(houses)!=n:
        raise ValueError(f'空地不足，要求 {n} 戶只容納 {len(houses)} 戶。請增加路長或留白、縮小 lot 或減戶')
    if n: repairs.append(dict(action='自動避開道路、保留區與已有建物',rejected=attempts-n,placed=n))
    def height(x,z):
        dist,y=road(x,z)
        f=min(1,max(0,(dist-width/2-1)/12))
        y+=f*f*(3-2*f)*(1.8*sin(x*.14)+1.1*cos(z*.19)+.6*sin(x*.31+z*.27))
        for _,a,h,c,w,_,d,*_ in houses:
            gap=max(abs(x-a)-w/2,abs(z-c)-d/2)
            if gap<2.5:
                y=h+(y-h)*max(0,(gap-.5)/2)
        return round(y,4)
    ground=[[height(x,z) for x in range(x0,X+1)] for z in range(z0,Z+1)]
    def y(x,z):return ground[z-z0][x-x0]
    doors=[(x+fx*(ceil(w/2)+2),z+fz*(ceil(d/2)+2)) for _,x,_,z,w,_,d,(fx,fz),*_ in houses]
    trees=[]
    # Moisture is a synthetic valley proxy. Never infer real hydrology.
    occupied=set()
    for j in range(int((X-x0)*(Z-z0)*density/12)):
        x,z=rng.randrange(x0+1,X),rng.randrange(z0+1,Z)
        if not free(x,z,1.2) or (x,z) in occupied:continue
        if any(hypot(x-a,z-b)<1.6 for a,b in doors):continue
        h=y(x,z)
        slope=max(abs(y(x+1,z)-h),abs(y(x,z+1)-h))
        wet=.5+.25*cos(z*.14)+.25*sin(x*.16)
        if slope>.48 or rng.random()>wet+.16:continue
        trees.append([f'T{len(trees)+1:04}',x,h,z,round(rng.uniform(3,6.8),2),int(wet>.6)])
        occupied.update((x+i,z+k) for i in range(-2,3) for k in range(-2,3))
    boxes=[[name,x,h+H/2,z,w,H,d,h] for name,x,h,z,w,H,d,*_ in houses]
    boxes+=[[name,x,h+H/2,z,.5,H,.5,h] for name,x,h,z,H,_ in trees]
    blocked=set()
    for _,x,_,z,w,_,d,_ in boxes:
        for i in range(floor(x-w/2),ceil(x+w/2)):
            for k in range(floor(z-d/2),ceil(z+d/2)):blocked.add((i,k))
    chunks=[]
    for c in range(z0,Z,cell):
        for a in range(x0,X,cell):
            v=[];indices=[];colors=[];nav=[]
            u=min(X,a+cell);w=min(Z,c+cell);stride=u-a+1
            for z in range(c,w+1):
                for x in range(a,u+1):
                    k=len(v)//3
                    v.extend([x,y(x,z),z])
                    if x>=u or z>=w:continue
                    tri=[k,k+stride,k+stride+1,k,k+stride+1,k+1]
                    indices.extend(tri)
                    dist=road(x+.5,z+.5)[0]
                    colors.append(2 if dist<=width/2 else 1 if dist<=width/2+1 else 0)
                    if (x,z) not in blocked:nav.extend(tri)
            chunks.append(dict(id=f'{a}/{c}',v=v,i=indices,nav=nav,colors=colors,bounds=[a,c,u,w]))
    # Compare independent copies of every duplicated edge vertex.
    seen={};seams=[];gv=[];gi=[]
    for m in chunks:
        offset=len(gv)//3
        gv.extend(m['v']);gi.extend(i+offset for i in m.pop('nav'))
        for k in range(0,len(m['v']),3):
            pt=m['v'][k:k+3];key=(pt[0],pt[2])
            if key in seen:seams.append([m['id'],seen[key],pt])
            seen[key]=pt
    targets=list(zip(names[1:],pts[1:]))
    for name,x,h,z,w,H,d,(fx,fz),*_ in houses:
        a=x+fx*(ceil(w/2)+2);c=z+fz*(ceil(d/2)+2)
        targets.append((name,[a,y(a,c),c]))
    routes=[[name,pts[0],pt] for name,pt in targets]+[['return',pts[-1],pts[0]]]
    world=dict(boxes=boxes,seams=seams,grid=dict(v=gv,i=gi),routes=routes)
    scene=dict(name=p['name'],path=pts,labels=names,houses=houses,trees=trees,chunks=chunks,cell=cell,
               bounds=[x0,z0,X,Z],ground=ground,blocked=list(sorted(blocked)))
    return scene,world,dict(houses=n,trees=len(trees),chunks=len(chunks),routes=len(routes),seams=len(seams),
        length=round(total,2),actions=repairs,bounds=scene['bounds'])
