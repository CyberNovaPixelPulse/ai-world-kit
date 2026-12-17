"""AI assisted. Immutable products, incremental dependency checks, no daemon."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from generate import BASE,generate,resolve

def dump(path,obj):
    path.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False))

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def fingerprint(value):
    s=json.dumps(value,sort_keys=True,ensure_ascii=False,allow_nan=False)
    return hashlib.sha256(s.encode()).hexdigest()

def run(cmd,log):
    with log.open('w') as output:
        code=subprocess.run(cmd,stdout=output,stderr=subprocess.STDOUT).returncode
    if code:
        raise RuntimeError(log.name+' '+log.read_text(errors='replace')[-700:])
    return [json.loads(line) for line in log.read_text().splitlines() if line.startswith('{')][-1]

def cache_hit(key):
    bucket=BASE/'cache'/key
    if bucket.exists():
        for stamp in sorted(bucket.glob('*.json'),reverse=True):
            try:
                record=json.loads(stamp.read_text())
                src=BASE/record['path']
                if record['key']==key and all(digest(src/f)==sha for f,sha in record['sha'].items()):
                    return src,record
            except (OSError,ValueError,KeyError):
                continue
    return None

def compile_one(plan,folder,force):
    folder.mkdir()
    p=resolve(json.loads(plan.read_text()))
    dump(folder/'input.json',p)
    steps={}
    def stage(name,deps,outputs,action,extra=None):
        key=fingerprint([name,extra,{k:digest(BASE/k) for k in deps},
            {f:digest(folder/f) for f in inputs.get(name,[])},sys.version,versions['node'],versions['pipeline']])
        hit=None if force else cache_hit(key)
        if hit:
            src,record=hit
            for f in outputs:
                # macOS clonefile when available. An edit cannot affect the original.
                import shutil
                shutil.copyfile(src/f,folder/f)
            value=record['value']
        else:
            value=action()
            if name=='validator':
                value['messages']=value['messages'][:1]
            sha={f:digest(folder/f) for f in outputs}
            bucket=BASE/'cache'/key
            bucket.mkdir(exist_ok=True,parents=True)
            stamp=bucket/(folder.parent.name+'-'+folder.name+'.json')
            dump(stamp,dict(key=key,path=str(folder.relative_to(BASE)),value=value,sha=sha))
        steps[name]=dict(cached=bool(hit),result=value)
        return value

    inputs={'geometry':['zone.world.json'],'pack':['scene.json'],'validator':['zone.glb'],
            'roundtrip':['zone.glb','scene.json'],'walk':['index.html']}
    def layout():
        scene,world,stats=generate(p)
        dump(folder/'scene.json',scene)
        dump(folder/'zone.world.json',world)
        return stats
    stats=stage('layout',['generate.py'],['scene.json','zone.world.json'],layout,p)
    def node(name,script,argument,deps=(),products=()):
        log=name+'.log'
        return stage(name,[script,'package-lock.json',*deps],[log,*products],
                 lambda:run(['node',script,argument],folder/log),versions['chrome'] if name=='walk' else None)
    node('geometry','geo.mjs',folder/'zone.world.json')
    node('pack','pack.mjs',folder,['explore.mjs','explore.html','scenery.mjs'],['zone.glb','index.html'])
    node('validator','validate.mjs',folder/'zone.glb')
    node('roundtrip','roundtrip.mjs',folder,['scenery.mjs'])
    node('walk','smoke.mjs',folder,products=['walk.png','overview.png','walk.json'])
    dump(folder/'checks.json',steps)
    return dict(name=p['name'],input=str(plan),directory=folder.name,stats=stats,
        cached=[k for k,v in steps.items() if v['cached']],
        ran=[k for k,v in steps.items() if not v['cached']])

def crosscheck(out,zones):
    # No guessed connections. Check only overlapping/touching footprints.
    checks=[]
    for i,left in enumerate(zones):
        for right in zones[:i]:
            a,c,b,e=left['stats']['bounds']
            u,w,v,z=right['stats']['bounds']
            if max(a,u)>min(b,v) or max(c,w)>min(e,z):continue
            x0,z0,x1,z1=max(a,u),max(c,w),min(b,v),min(e,z)
            pair=left['directory']+'-'+right['directory']
            scenes=[json.loads((out/item['directory']/'scene.json').read_text()) for item in (left,right)]
            boxes=[]
            for item in (left,right):
                src=json.loads((out/item['directory']/'zone.world.json').read_text())
                boxes.extend([[item['directory']+'/'+box[0],*box[1:]] for box in src['boxes']])
            def point(m,x,z):
                a,c,*_=m['bounds']
                return [x,m['ground'][z-c][x-a],z]
            seams=[[pair,point(scenes[0],x,z),point(scenes[1],x,z)]
                for x in range(x0,x1+1) for z in range(z0,z1+1)
                if x in (x0,x1) or z in (z0,z1)]
            f=out/(pair+'.world.json')
            dump(f,dict(boxes=boxes,seams=seams))
            run(['node','geo.mjs',f],out/(pair+'.log'))
            if x1>x0 and z1>z0:
                raise ValueError(f'{pair} 地表重疊 [{x0},{z0}]–[{x1},{z1}]，請合併為一份 path 或分開測試')
            checks.append(pair)
    return checks

def main(files,force=False):
    global versions
    os.chdir(BASE)
    versions=dict(node=subprocess.check_output(['node','-v'],text=True).strip(),
        chrome=subprocess.check_output(['/usr/bin/plutil','-extract','CFBundleShortVersionString','raw',
            '/Applications/Google Chrome.app/Contents/Info.plist'],text=True).strip(),
        pipeline=digest(BASE/'pipeline.py'))
    out=BASE/'runs'/datetime.datetime.now().strftime('auto-%Y%m%d-%H%M%S-%f')
    out.mkdir(parents=True)
    print(out,flush=True)
    plans=sorted(set(files or (BASE/'plans').rglob('*.plan.json')))

    zones=[];errors=[];pairs=[]
    if not plans:errors.append('找不到 *.plan.json')
    for i,plan in enumerate(plans):
        try:
            item=compile_one(plan,out/f'zone{i+1}',force)
            zones.append(item)
            print(item['name'],'執行',item['ran'],'沿用',item['cached'],flush=True)
        except Exception as err:
            errors.append(f'{plan.name} · zone{i+1} · {err}')
    try:
        pairs=crosscheck(out,zones)
    except Exception as err:
        errors.append(str(err))
    report=dict(passed=not errors,force=force,zones=zones,neighbors=pairs,errors=errors,versions=versions)
    dump(out/'result.json',report)
    lines=['# AI World Kit · 程序化樣區｜AI 自測，未人工審閱','',
        '失敗，以下項目需要處理' if errors else '本輪樣區通過。未測正式遊戲及區域間通行。','']
    lines.extend('- '+e for e in errors)
    for item in zones:
        k=item['directory'];s=item['stats']
        lines.extend([f"## {item['name']} · {s['length']} m",
            f"{s['houses']} 戶，{s['trees']} 棵樹，{s['chunks']} 格，{s['routes']} 條路線，{s['seams']} 個邊界樣本。",
            f"重用 {len(item['cached'])}/6 步。本輪執行 {', '.join(item['ran']) or '無'}。",'',
            f'[離線漫遊]({k}/index.html) · [GLB]({k}/zone.glb) · [世界清單]({k}/zone.world.json) · [實測]({k}/checks.json)',
            f'![樣區]({k}/walk.png)',''])
    (out/'report.md').write_text('\n\n'.join(lines))
    for e in errors: print(e,file=sys.stderr)
    return int(bool(errors))
