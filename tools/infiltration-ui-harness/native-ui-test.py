import subprocess,time,os,json,sys,pathlib,hashlib
from playwright.sync_api import sync_playwright
SRC=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '../infil-active-fix').resolve()
MODE=sys.argv[2] if len(sys.argv)>2 else 'direct'
CASE=sys.argv[3] if len(sys.argv)>3 else 'money'
PORT=int(os.environ.get("UI_PORT","18765"))
out=pathlib.Path(f'ui-{SRC.name}-{MODE}-{CASE}.jsonl');out.unlink(missing_ok=True)
files={f:(SRC/f).read_text() for f in json.loads((SRC/'manifest.json').read_text()) if f.endswith(('.js','.txt','.json')) and (SRC/f).is_file()}
if 'script-paths.json' not in files: files['script-paths.json']=(SRC/'script-paths.json').read_text()
print('SOURCE_SHA256', json.dumps({k:hashlib.sha256(v.encode()).hexdigest() for k,v in files.items() if k in ['autopilot.js','Infil/direct-infil.js','Infil/post-install-policy.js','bladeburner/bladeburner.js','work-for-factions.js','daemon/daemon.js']}),flush=True)
server=subprocess.Popen(['python','-m','http.server',str(PORT),'--bind','127.0.0.1'],cwd='engine',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def record(kind,data):
 line=json.dumps({'at':time.time(),'kind':kind,'data':data},default=str);print(line,flush=True)
 with out.open('a') as f:f.write(line+'\n')
def command(page,cmd):
 if not page.locator('#terminal-input').count():page.get_by_text('Terminal',exact=True).first.click();page.wait_for_timeout(200)
 page.locator('#terminal-input').fill(cmd);page.locator('#terminal-input').press('Enter')
def state(page):
 return page.evaluate('''()=>{const p=Bitburner.Player,h=p.getHomeComputer(),read=(k)=>h.textFiles.get(k)?.text??h.textFiles.get(k)?.content??null;return {city:p.city,money:p.money,hp:p.hp,skills:p.skills,rep:Bitburner.Factions['Tian Di Hui'].playerReputation,ledger:p.moneySourceA.infiltration,travel:p.moneySourceA.travel,crimeIncome:p.moneySourceA.crime,karma:p.karma,work:p.currentWork?.type??null,workDetail:p.currentWork?.crimeType??null,focus:p.focus,bb:p.bladeburner?.action??null,member:!!p.bladeburner,raid:p.infiltration?{location:p.infiltration.location.name,level:p.infiltration.level,stage:p.infiltration.stage?.constructor?.name}:null,worker:!!window.__directInfilRunning,processes:[...h.runningScriptMap.values()].flatMap(m=>[...m.values()]).map(x=>({name:x.filename,pid:x.pid,args:x.args,logs:x.logs?.filter(line=>!line.includes("sleep: Sleeping")).slice(-14)})),last:read('Temp/infiltration-last.json')??read('/Temp/infiltration-last.json'),lease:read('Temp/post-nmi-infiltration.txt')??read('/Temp/post-nmi-infiltration.txt')}}''')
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
  record('fixture',page.evaluate('''({files,mode,scenario})=>{const p=Bitburner.Player,h=p.getHomeComputer(),S=[...h.scripts.values()][0].constructor,T=[...h.textFiles.values()][0].constructor;for(const [k,v] of Object.entries(files)){if(k.endsWith('.js'))h.scripts.set(k,new S(k,v,'home'));else h.textFiles.set(k,new T(k,v));}p.sourceFiles.set(4,3);p.sourceFiles.set(5,1);p.sourceFiles.set(7,1);p.money=100000000;p.factions=['Tian Di Hui'];Bitburner.Factions['Tian Di Hui'].isMember=true;p.augmentations=mode==='ap'?[{name:'Neuroreceptor Management Implant',level:1}]:[];p.reapplyAllAugmentations();for(const key of ['Hacking','Strength','Defense','Dexterity','Agility','Charisma'])p['gain'+key+'Exp'](25e3);p.hp.current=p.hp.max;h.maxRam=1024;p.city=scenario==='chongqing'?'Chongqing':'Sector-12';p.lastAugReset=Date.now()-120000;p.lastNodeReset=Date.now()-120000;p.playtimeSinceLastAug=120000;p.playtimeSinceLastBitnode=120000;if(scenario==='bbidle'||scenario==='bbactive'){p.startBladeburner();}return {city:p.city,skills:p.skills,hp:p.hp,ram:h.maxRam,files:files&&Object.keys(files).length,sourceFiles:[...p.sourceFiles],member:!!p.bladeburner,augmentations:p.augmentations,fixtureMoney:p.money}}''',{'files':files,'mode':MODE,'scenario':CASE}))
  # actual setup script only genuine native NS APIs; no payout modifications
  if CASE in ('crime','bbidle','bbactive'):
   setup='export async function main(ns){ '+('ns.bladeburner.startAction("General","Training");' if CASE=='bbactive' else 'ns.singularity.commitCrime("Homicide",false);')+' }'
   page.evaluate('code=>{const h=Bitburner.Player.getHomeComputer(),S=[...h.scripts.values()][0].constructor;h.scripts.set("work.js",new S("work.js",code,"home"))}',setup);command(page,'run work.js');page.wait_for_timeout(1000)
  record('initial',state(page));page.screenshot(path=f'ui-{SRC.name}-{MODE}-{CASE}-start.png')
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
   cmd='run autopilot.js --infiltration-mode post-nmi --disable-casino --corp-mode off --disable-auto-destroy-bn --disable-hacknet --no-tail-windows'
   command(page,cmd);record('started-ap',cmd);t=time.monotonic();last=None
   while time.monotonic()-t<int(os.environ.get("UI_AP_SECONDS","240")):
    page.wait_for_timeout(1000);s=state(page);sig=(s['city'],s['worker'],s['raid'],s['ledger'],s['rep'],s['lease'],s['last'])
    if sig!=last:record('actual-live',s);last=sig
    if False:break
   record('end-ap',state(page));page.screenshot(path=f'ui-{SRC.name}-{MODE}-{CASE}-end.png')
  b.close()
finally:server.terminate()
