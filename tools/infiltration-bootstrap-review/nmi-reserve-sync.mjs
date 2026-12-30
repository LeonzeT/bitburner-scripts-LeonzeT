import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { main as sync } from '../sync.js';
const prior='298a376403402c978efcd6ad52b6fe9e9a9c3635', nmi='b3b54388e402308afc1faf800ae62813fc5f93f0', reserve='c55832b31fcd26fae8dc518e0e28756c2bca6587';
const base=process.env.BASE_PIN||nmi, candidate=process.env.SOURCE_PIN;
assert.ok([prior,nmi,reserve].includes(base));assert.ok(candidate);
const nmiChanges=['Infil/adaptive-policy.js','Infil/bootstrap-policy.js','Infil/post-install-policy.js','autopilot.js','daemon/daemon.js','faction-manager.js','work-for-factions.js'];
const expectChanges=(base===nmi?['corp/corp-autopilot.js']:base===reserve?nmiChanges:[...nmiChanges,'corp/corp-autopilot.js']).sort();
const source=p=>readFileSync(p,'utf8'), old=p=>execFileSync('git',['show',base+':'+p],{encoding:'utf8'});
const hash=s=>createHash('sha256').update(s.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'),'utf8').digest('hex');
const before=JSON.parse(old('manifest.json')), after=JSON.parse(source('manifest.json'));
assert.equal(Object.keys(before).length,base===nmi?134:132);assert.equal(Object.keys(after).length,134);
assert.ok(Object.keys(before).every(p=>Object.hasOwn(after,p)));
assert.deepEqual(Object.keys(after).filter(p=>!Object.hasOwn(before,p)).sort(),base===nmi?[]:['Infil/adaptive-policy.js','Infil/post-install-policy.js']);
const changes=Object.keys(after).filter(p=>before[p]!==after[p]);assert.deepEqual(changes.sort(),expectChanges);
const files=new Map(), latest=new Map();
for(const p of Object.keys(after)){
 const s=source(p);assert.equal(hash(s),after[p],p);latest.set(p,s);
 if(Object.hasOwn(before,p)){const t=old(p);assert.equal(hash(t),before[p],p);files.set(p,t);}
}
const cfg='autopilot.js.config.txt';const saved=JSON.stringify([['corp-mode','self'],['frontload-home-pilot',true],['corp-liquidity-pilot',true],['corp-r2-policy','adaptive'],['disable-auto-destroy-bn',true],['no-tail-windows',true],['infiltration-mode',base===nmi?'post-nmi':'bootstrap']]);files.set(cfg,saved);
const installer=files.get('sync.js'), fetched=[],logs=[],stage='/Temp/sync-42.txt';
const ns={args:[candidate],pid:42,getHostname:()=> 'home',tprint:s=>logs.push(String(s)),read:p=>files.get(p)??'',write:(p,v,m)=>{assert.equal(m,'w');files.set(p,v)},rm:p=>files.delete(p),wget:async(url,path,host)=>{assert.equal(host,'home');assert.equal(path,stage);const prefix='https://raw.githubusercontent.com/LeonzeT/bitburner-scripts-LeonzeT/'+candidate+'/';assert.ok(url.startsWith(prefix),url);const p=url.slice(prefix.length).split('?')[0];fetched.push(p);const v=p==='manifest.json'?source(p):latest.get(p);if(v===undefined)return false;files.set(path,v);return true;}};
await sync(ns);assert.deepEqual(fetched,['manifest.json',...Object.keys(after).filter(p=>changes.includes(p))]);assert.ok(logs.some(x=>x.includes(`${expectChanges.length} updated`)&&x.includes('0 failed')),logs);assert.equal(files.get(cfg),saved);assert.equal(files.get('sync.js'),installer);assert.ok(!files.has(stage));for(const [p,v] of latest)assert.equal(files.get(p),v,p);
console.log('INFIL_SYNC_GATE '+JSON.stringify({base,managed:Object.keys(after).length,changes,logs,configPreserved:true}));
const enabled=JSON.stringify(JSON.parse(saved).map(([k,v])=>[k,k==='infiltration-mode'?'post-nmi':v]));files.set(cfg,enabled);fetched.length=0;logs.length=0;await sync(ns);assert.deepEqual(fetched,['manifest.json']);assert.ok(logs.some(x=>x.includes('0 updated')&&x.includes('0 failed')),logs);assert.equal(files.get(cfg),enabled);assert.ok(!files.has(stage));console.log('INFIL_SYNC_REPEAT_GATE '+JSON.stringify({logs,configPreserved:true}));
