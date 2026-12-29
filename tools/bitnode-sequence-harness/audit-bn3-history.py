import json,hashlib,pathlib,sys
p=pathlib.Path(sys.argv[1])
def rows(name):return [json.loads(x) for x in (p/name).read_text().splitlines() if x.strip()]
def sha(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
def emit(tag,x):print(tag+' '+json.dumps(x,separators=(',',':'),default=str))
m=dict(l.split('=',1) for l in (p/'manifest.txt').read_text().splitlines() if '=' in l)
assert m['revision']=='4a7b0ab7ebd752c1c3b4b5474f96ce6a4e7e95ef' and m['seed']=='0' and m['order']=='legacy' and m['duration_seconds']=='432000' and m['exit_code']=='0'
cfg=json.loads(m['strategy_config']);assert cfg['bn3-bootstrap-pilot'] is True and cfg['early-aug-budget-pilot'] is False and cfg['corp-mode']=='auto'
r=json.loads((p/'workload.json').read_text()); assert not any(r[k] for k in ('errors','consoleErrors','nativeErrors'))
log=(p/'runner.log').read_text(errors='replace')
def markers(tag):return [json.loads(l.split(tag+' ',1)[1]) for l in log.splitlines() if tag+' ' in l]
valid=lambda x: x.get('sequence') and not x.get('postTransition') and not x.get('postError') and 0<=x['seconds']<=432000 and abs(x['seconds']-x['cycles']/5)<1e-6
s=[x for x in rows('samples.jsonl') if valid(x)]
assert len(s)==2400 and [x['seconds'] for x in s]==list(range(180,432001,180))
assert s==[x for x in markers('HACK_SAMPLE') if valid(x)]
events=rows('transitions.jsonl');assert events==r['sequenceTransitions']==markers('NATIVE_SEQUENCE_TRANSITION')
assert len(events)==1 and events[0]['verified'] and events[0]['credit']=='3.1' and events[0]['seconds']==272654.633
resets=markers('NATIVE_AUG_RESET'); assert resets==r['resetHistory']
a=[x for x in s if x['sequence']['step']==1]; b=[x for x in s if x['sequence']['step']==2]
assert len(a)+len(b)==2400
first_resets=[x for x in resets if x['gameResetAt']<=events[0]['seconds']]
def c(x):return x['sequence']['corporation'] or {}
def info(x):
  if x is None:return None
  return {k:x.get(k) for k in ('seconds','cash','hack','homeRam','homeUsed','workers','hackingIncome','nodeIncome','activeWork','workDetail','homePrograms','purchasedServers','stock','nodeProgress')} | {'resetCount':x['sequence']['resetCount'],'corp':c(x),'age':x['sequence']['nodeAgeSeconds'],'factions':x['factions'],'nf':next((v['level'] for v in x['installed'] if v['name']=='NeuroFlux Governor'),0),'running':[v for v in x['running'] if 'corp' in v['name'].lower()]}
def first(fn):return next((x for x in a if fn(x)),None)
def minis(x):
  if x is None:return None
  return {'sec':x['seconds'],'cash':x['cash'],'hack':x['hack'],'ram':x['homeRam'],'used':x['homeUsed'],'corp':c(x),'aug':x['nodeProgress']['installedUnique'],'red':x['nodeProgress']['redPill'],'stock4s':x['stock']['full'],'dividend':x['nodeIncome'].get('corporation',None),'resets':x['sequence']['resetCount']}
emit('BN3_PROVENANCE',{'rows':len(s),'firstRows':len(a),'secondRows':len(b),'sampleSha':sha(s),'firstSha':sha(a),'transition':events[0],'resetsFirst':len(first_resets),'resetsTotal':len(resets),'resetSha':sha(resets),'config':cfg,'firstKeys':list(s[0]['nodeIncome']),'duration':r.get('duration'),'cleanup':r.get('cleanupClock'),'milestones':r['milestones'],'ramCatalog':r['ramCatalog']})
milestones={}
for h in (64,128,256,512,1024,4096,16384,65536,1048576):milestones['ram'+str(h)]=first(lambda x:x['homeRam']>=h)
for h in (100,250,500,1000,1500,2000,2500,3000,4000):milestones['hack'+str(h)]=first(lambda x:x['hack']>=h)
for v in (1e8,1e9,8e9,20e9,100e9,150e9,1e12,1e13,1e14):milestones['cash'+str(v)]=first(lambda x:x['cash']>=v)
for k in ('daedalusInvited','daedalusJoined','redPill','nmi','daemonRooted','daemonHackReady'):milestones[k]=first(lambda x:x['nodeProgress'][k])
milestones['corpFounded']=first(lambda x:bool(c(x)))
milestones['corpPublic']=first(lambda x:c(x).get('public'))
milestones['corpPositiveNet']=first(lambda x:c(x).get('revenue',0)>c(x).get('expenses',0))
for i in (1,2,3,4,5):milestones['fundingRound'+str(i)]=first(lambda x:c(x).get('fundingRound',0)>=i)
for i in (1,2,3,4,5):milestones['divisions'+str(i)]=first(lambda x:c(x).get('divisions',0)>=i)
for k in s[0]['nodeIncome']:milestones['income:'+k]=first(lambda x:x['nodeIncome'].get(k,0)>0)
milestones['4s']=first(lambda x:x['stock']['full'])
emit('BN3_MILESTONES',{k:minis(v) for k,v in milestones.items()})
emit('BN3_RESETS',first_resets)
for k,x in [('first',a[0]),('bootstrap2h',first(lambda x:x['seconds']>=8100)),('pre_corp',next((y for y in reversed(a) if not c(y)),None)),('corp_first',milestones['corpFounded']),('last_before_transition',a[-1]),('last_second_node',b[-1])]:
  emit('BN3_DETAIL',{'label':k,'state':info(x)})
for h in range(0,76,4):
  x=first(lambda x:x['seconds']>=h*3600)
  if x:emit('BN3_PHASE',{'h':h,'state':info(x)})
changes=[];prev=None
for x in a:
  corp=c(x); key=(bool(corp),corp.get('fundingRound'),corp.get('divisions'),corp.get('public'))
  if key!=prev:changes.append(minis(x));prev=key
emit('BN3_CORP_CHANGES',changes)
stages={}
for x in a:
  for v in x['running']:
    if 'corp' in v['name'].lower():stages.setdefault(v['name'],[x['seconds'],x['seconds']])[1]=x['seconds']
emit('BN3_OBSERVED_CORP_WORKERS',stages)
emit('BN3_FINAL_INCOME',a[-1]['nodeIncome'])
print('BN3_HISTORY_GATE exact native raw rows/reset/transition/provenance; no new gameplay')
