import subprocess,time,os,json,sys,pathlib,hashlib
from playwright.sync_api import sync_playwright
SRC=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '../infil-active-fix').resolve()
MODE='ap'
CASE=sys.argv[2] if len(sys.argv)>2 else 'chongqing'
PORT=int(os.environ.get("UI_PORT","18765"))
out=pathlib.Path(f'ui-{SRC.name}-{MODE}-{CASE}.jsonl');out.unlink(missing_ok=True)
files={f:(SRC/f).read_text() for f in json.loads((SRC/'manifest.json').read_text()) if f.endswith(('.js','.txt','.json')) and (SRC/f).is_file()}
files['work-for-factions.js.config.txt']=json.dumps({'first':['Tian Di Hui'],'no-studying':True,'no-focus':True})
if 'script-paths.json' not in files: files['script-paths.json']=(SRC/'script-paths.json').read_text()
print('SOURCE_SHA256', json.dumps({k:hashlib.sha256(v.encode()).hexdigest() for k,v in files.items() if k in ['autopilot.js','Infil/direct-infil.js','Infil/post-install-policy.js','bladeburner/bladeburner.js','work-for-factions.js','daemon/daemon.js','Tasks/backdoor-all-servers.js']}),flush=True)
server=subprocess.Popen(['python','-m','http.server',str(PORT),'--bind','127.0.0.1'],cwd='engine',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def record(kind,data):
 line=json.dumps({'at':time.time(),'kind':kind,'data':data},default=str);print(line,flush=True)
 with out.open('a') as f:f.write(line+'\n')
def command(page,cmd):
 if not page.locator('#terminal-input').count():page.get_by_text('Terminal',exact=True).first.click();page.wait_for_timeout(200)
 page.locator('#terminal-input').fill(cmd);page.locator('#terminal-input').press('Enter')
def state(page):
 return page.evaluate('''()=>{const p=Bitburner.Player,h=p.getHomeComputer(),read=(k)=>h.textFiles.get(k)?.text??h.textFiles.get(k)?.content??null;return {connected:p.currentServer,backdoors:Bitburner.GetAllServers().filter(x=>x.backdoorInstalled).map(x=>x.hostname).sort(),backdoorYield:read('Temp/post-nmi-backdoor-yield.txt')??read('/Temp/post-nmi-backdoor-yield.txt'),dialogs:[...document.querySelectorAll('.MuiModal-root,[role=dialog]')].map(e=>e.innerText.slice(0,1000)),headings:[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(e=>e.innerText).slice(0,20),city:p.city,money:p.money,hp:p.hp,skills:p.skills,rep:Bitburner.Factions['Tian Di Hui'].playerReputation,factionRep:Object.fromEntries(p.factions.map(f=>[f,Bitburner.Factions[f].playerReputation])),ledger:p.moneySourceA.infiltration,other:p.moneySourceA.other,crimeIncome:p.moneySourceA.crime,karma:p.karma,work:p.currentWork?.type??null,workDetail:p.currentWork?.crimeType??null,focus:p.focus,bb:p.bladeburner?.action??null,member:!!p.bladeburner,raid:p.infiltration?{location:p.infiltration.location.name,level:p.infiltration.level,stage:p.infiltration.stage?.constructor?.name}:null,worker:!!window.__directInfilRunning,processes:[...h.runningScriptMap.values()].flatMap(m=>[...m.values()]).map(x=>({name:x.filename,pid:x.pid,args:x.args,logs:x.logs?.filter(line=>!line.includes("sleep: Sleeping")).slice(-14)})),last:read('Temp/infiltration-last.json')??read('/Temp/infiltration-last.json'),lease:read('Temp/post-nmi-infiltration.txt')??read('/Temp/post-nmi-infiltration.txt'),travelReceipt:read('Temp/post-nmi-travel.txt')??read('/Temp/post-nmi-travel.txt'),queued:p.queuedAugmentations,aug:p.augmentations}}''')
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'])
  page=b.new_page(viewport={'width':1400,'height':1000})
  page.on('pageerror',lambda ex:record('page-error',str(ex)))
  page.goto(f'http://127.0.0.1:{PORT}/',wait_until='domcontentloaded');page.wait_for_function('!!window.Bitburner',timeout=60000)
  page.get_by_text('Exit Tutorial',exact=True).click();page.wait_for_timeout(200)
  command(page,'nano seed.js');page.locator('textarea').wait_for(timeout=10000)
  page.locator('textarea').focus();page.keyboard.press('Control+a');page.keyboard.insert_text('export async function main(ns){ns.write("ui-fixture.txt","x","w");}');page.get_by_text('Save',exact=True).click();page.wait_for_timeout(300)
  # actual native editor created Script; native seed creates TextFile before measurement
  page.evaluate('code=>{const h=Bitburner.Player.getHomeComputer(),s=h.scripts.get("seed.js");s.content=code;}', 'export async function main(ns){ns.write("ui-fixture.txt","x","w");}');command(page,'run seed.js');page.wait_for_timeout(1200);record('terminal-seed',page.locator('body').inner_text()[-2000:])
  record('fixture-file-probe',page.evaluate('()=>{const h=Bitburner.Player.getHomeComputer();return {scripts:[...h.scripts.keys()],texts:[...h.textFiles.keys()]}}'))
  record('fixture',page.evaluate('''({files,mode,scenario})=>{const p=Bitburner.Player,h=p.getHomeComputer(),S=[...h.scripts.values()][0].constructor,T=[...h.textFiles.values()][0].constructor;for(const [k,v] of Object.entries(files)){if(k.endsWith('.js'))h.scripts.set(k,new S(k,v,'home'));else h.textFiles.set(k,new T(k,v));}h.messages.push('j0.msg','j1.msg','csec-test.msg');h.pushProgram('fl1ght.exe');p.sourceFiles.set(4,3);p.sourceFiles.set(5,1);if(scenario.includes('bb'))p.sourceFiles.set(7,1);p.bitNodeN=11;p.money=scenario.includes('nmi')?2500000000:100000000;p.factions=['Tian Di Hui'];Bitburner.Factions['Tian Di Hui'].isMember=true;p.augmentations=scenario.includes('nmi')?[]:[{name:'Neuroreceptor Management Implant',level:1}];if(scenario.includes('nmi')){Bitburner.Factions['Tian Di Hui'].playerReputation=74800;p.augmentations=['Speech Processor Implant','Social Negotiation Assistant (S.N.A)','Nuoptimal Nootropic Injector Implant','ADR-V1 Pheromone Gene','Speech Enhancement','Wired Reflexes'].map(name=>({name,level:1}));}p.reapplyAllAugmentations();for(const key of ['Hacking','Strength','Defense','Dexterity','Agility','Charisma'])p['gain'+key+'Exp'](25e3);p.hp.current=p.hp.max;h.maxRam=1024;p.city=scenario.includes('chongqing')?'Chongqing':'Sector-12';p.lastAugReset=Date.now()-(scenario.includes('fresh')?120000:1800000);p.lastNodeReset=Date.now()-(scenario.includes('fresh')?120000:1800000);p.playtimeSinceLastAug=scenario.includes('fresh')?120000:1800000;p.playtimeSinceLastBitnode=p.playtimeSinceLastAug;if(scenario.includes('bb')){p.startBladeburner();}return {city:p.city,skills:p.skills,hp:p.hp,ram:h.maxRam,files:files&&Object.keys(files).length,sourceFiles:[...p.sourceFiles],alreadyReceived:h.messages,member:!!p.bladeburner,augmentations:p.augmentations,fixtureMoney:p.money}}''',{'files':files,'mode':MODE,'scenario':CASE}))
  if 'prebackdoored' in CASE:
   record('fixture-preexisting-backdoors',page.evaluate('''()=>{const out=[];for(const srv of Bitburner.GetAllServers()){if(srv.hostname!=='home'&&typeof srv.requiredHackingSkill==='number'&&srv.requiredHackingSkill<=101&&'backdoorInstalled' in srv){srv.hasAdminRights=true;srv.backdoorInstalled=true;out.push(srv.hostname);}}return out;}'''))
  page.get_by_role('button',name='save game').click();page.wait_for_timeout(1200);page.reload(wait_until='domcontentloaded');page.wait_for_function('window.Bitburner?.Player?.bitNodeN===11',timeout=20000);page.wait_for_timeout(900)
  offline=page.locator('.MuiModal-root').filter(has_text='While you were offline:');
  if offline.count():
   assert offline.count()==1;record('fixture-offline-popup-dismissed-before-start',offline.inner_text());offline.locator('button').first.click();page.wait_for_timeout(400)
  assert page.locator('.MuiModal-root').count()==0, 'Unrelated modal at fixture start'
  record('native-reloaded',page.evaluate('()=>{const p=Bitburner.Player;return {node:p.bitNodeN,city:p.city,skills:p.skills,hp:p.hp,money:p.money,member:!!p.bladeburner,aug:p.augmentations,home:p.getHomeComputer().maxRam,sourceFiles:[...p.sourceFiles],rep:Bitburner.Factions["Tian Di Hui"].playerReputation}}'))
  # Native pre-start experience adjustment via native gain functions (avoid synthetic credits); verify 96-101 exact
  page.evaluate('''()=>{const p=Bitburner.Player;for(const [k,target] of Object.entries({Hacking:101,Strength:96,Defense:101,Dexterity:96,Agility:101,Charisma:101})){const key=k.toLowerCase(),fn=p['gain'+k+'Exp'].bind(p);let lo=0,hi=1000000;for(let i=0;i<50;i++){let mid=(lo+hi)/2;fn(mid-p.exp[key]);if(p.skills[key]<target)lo=mid;else hi=mid;}fn(hi-p.exp[key]);}p.hp.current=p.hp.max;}''')
  # actual setup script only genuine native NS APIs; no payout modifications
  if True:
   setup='export async function main(ns){ '+('ns.bladeburner.startAction("General","Training");' if 'bbactive' in CASE else 'ns.singularity.commitCrime("Homicide",false);')+' ns.write("ui-native-fixture-quote.txt",JSON.stringify({node:ns.getResetInfo().currentNode,mults:ns.getBitNodeMultipliers(),nmiPrice:ns.singularity.getAugmentationPrice("Neuroreceptor Management Implant"),nmiRep:ns.singularity.getAugmentationRepReq("Neuroreceptor Management Implant")}),"w"); }'
   page.evaluate('code=>{const h=Bitburner.Player.getHomeComputer(),S=[...h.scripts.values()][0].constructor;h.scripts.set("work.js",new S("work.js",code,"home"))}',setup);command(page,'run work.js');page.wait_for_timeout(1000)
  record('native-fixture-quote',page.evaluate('()=>Bitburner.Player.getHomeComputer().textFiles.get("ui-native-fixture-quote.txt")?.text'));record('initial',state(page));page.screenshot(path=f'ui-{SRC.name}-{MODE}-{CASE}-start.png')
  if MODE=='direct':
   reward='rep' if CASE=='rep' else 'money'; extra='--faction "Tian Di Hui" --min-rep 1' if reward=='rep' else '--min-cash 1';
   cmd=f'run Infil/direct-infil.js --bootstrap --priority --managed-ui --start --reward {reward} --company "Joe\'s Guns" {extra} --max-final-difficulty 3.35 --wait 60'
   # user-facing native entry: explicit three separate managed starts
   for i in range(3 if reward=='money' else 1):
    start=state(page);record('start-run',{'index':i+1,'before':start,'command':cmd});command(page,cmd)
    t=time.monotonic();last=None
    while time.monotonic()-t<70:
     page.wait_for_timeout(400);s=state(page)
     sig=(s['worker'],s['raid'],s['ledger'],s['rep'],s['last'])
     if sig!=last:record('actual-live',s);last=sig
     if s['last']!=start['last'] and not s['worker']:
      record('end-run',s);page.screenshot(path=f'ui-{MODE}-{CASE}-{i+1}.png');break
    else:record('timeout',state(page));break
    if reward=='money' and s['ledger']<=start['ledger'] or reward=='rep' and s['rep']<=start['rep']:break
  else:
   cmd='run autopilot.js --infiltration-mode post-nmi --disable-casino --corp-mode off --disable-auto-destroy-bn --disable-hacknet --no-tail-windows'+(' --disable-infiltration-travel' if 'notravel' in CASE else '')
   if 'nmi' in CASE:cmd+=' --install-for-augs "Neuroreceptor Management Implant"'
   if 'fastinstall' in CASE:cmd+=' --install-countdown 10000'
   command(page,cmd);record('started-ap',cmd);t=time.monotonic();last=None
   while time.monotonic()-t<int(os.environ.get("UI_AP_SECONDS","260")):
    page.wait_for_timeout(1000);s=state(page);sig=(s['city'],s['worker'],s['raid'],s['ledger'],s['rep'],s['lease'],s['last'],s['dialogs'],s['queued'],s['aug'],s['connected'],s['backdoors'],s['backdoorYield'])
    if sig!=last:record('actual-live',s);last=sig
    if 'nmi' in CASE and any(a.get('name')=='Neuroreceptor Management Implant' for a in s.get('aug',[])) and not s['worker']:
     record('native-nmi-installed',s)
     if 'stop-on-nmi' in CASE:break
   record('end-ap',state(page));page.screenshot(path=f'ui-{SRC.name}-{MODE}-{CASE}-end.png')
  b.close()
finally:server.terminate()
