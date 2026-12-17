"""Run local acceptance checks. Uses isolated test inputs and versioned outputs."""
import datetime,json,subprocess,sys,time
from pathlib import Path
from generate import BASE,generate,resolve
import pipeline
from unittest.mock import patch
import os
os.chdir(BASE)
folder=BASE/'runs'/datetime.datetime.now().strftime('tests-%Y%m%d-%H%M%S-%f')
folder.mkdir(parents=True)
print(folder,flush=True)
def invoke(*plans,fail=False):
    start=time.monotonic()
    p=subprocess.run([sys.executable,'run.py','auto',*plans],capture_output=True,text=True)
    out=Path(p.stdout.splitlines()[0])
    report=json.loads((out/'result.json').read_text())
    print(out.name,round(time.monotonic()-start,2),'s',[(z['name'],z['ran']) for z in report['zones']],flush=True)
    assert p.returncode==int(fail) and report['passed']==(not fail),p.stderr
    return report,out

def write(name,plan):
    path=folder/(name+'.plan.json')
    pipeline.dump(path,plan)
    return path

village=BASE/'plans/village.plan.json'
sample=json.loads((BASE/'fixtures/slope.plan.json').read_text())
sample['path']=[[x+200,y,z] for x,y,z in sample['path']]
slope=write('slope',sample)
first,_=invoke(village,slope)
same,_=invoke(village,slope)
assert all(len(z['cached'])==6 for z in same['zones'])
other=write('changed',dict(json.loads(slope.read_text()),houses=5,seed=folder.name))
changed,_=invoke(village,other)
assert next(z for z in changed['zones'] if z['name'].startswith('六十戶'))['ran']==[]
assert next(z for z in changed['zones'] if z['name'].startswith('坡道'))['ran']
bad=write('crowded',dict(name='擁擠',path=[[0,0,0],[0,0,10]],houses=40))
failure,_=invoke(bad,fail=True)
assert '空地不足' in failure['errors'][0]
duplicate=write('duplicate',json.loads(slope.read_text()))
collision,_=invoke(slope,duplicate,fail=True)
assert 'overlap' in str(collision['errors']) or '重疊' in str(collision['errors'])
# Cache integrity check with a synthetic index. Never modify an existing result.
bucket=folder/'cache/probe';bucket.mkdir(parents=True)
artifact=folder/'probe';artifact.mkdir()
(artifact/'clean').write_text('verified')
(artifact/'damaged').write_text('damaged')
with patch.object(pipeline,'BASE',folder):
    for name in ('clean','damaged'):
        pipeline.dump(bucket/(name+'.json'),dict(key='probe',path='probe',sha={name:pipeline.digest(artifact/'clean')}))
        if name=='clean':assert pipeline.cache_hit('probe')
    assert 'clean' in pipeline.cache_hit('probe')[1]['sha']
pipeline.dump(folder/'tests.json',dict(cache=same,changed=changed,crowded=failure,collision=collision,corruptionRejected=True))
print('PASS')
