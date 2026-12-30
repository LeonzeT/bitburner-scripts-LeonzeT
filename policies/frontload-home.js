// Optional fresh BN3 two-payout hardware bootstrap. No modeled payout,
// save injection or UI replacement. Managed seed infiltration requires native receipt. All money/upgrades are native.
export const FRONTLOAD_HOME_RECORD = 'frontload-home-pilot.txt';
export const FRONTLOAD_CALLBACK = '/policies/frontload-casino-return.js';
export const TARGET_RAM = 2048;
export const TARGET_CORES = 2;
export const TARGET_CASINO = 1e10;
export const FRESH_WINDOW = 60000; // admission only, not a casino completion time claim
export const SEED_WINDOW = 20 * 60000;
export const CASINO_WINDOW = 60 * 60000;
const terminal = r => r && ['done','aborted'].includes(r.stage);
export function readRecord(ns) {
    try {
        const value=JSON.parse(ns.read(FRONTLOAD_HOME_RECORD)||'null');
        if(value===null)return {ok:true,value:null};
        const r=value,stages=['done','aborted','first-armed','second-armed','first-casino','second-casino',
            'first-returned','second-returned','ram-pending','reset-pending','core-pending'];
        if(typeof r!=='object'||r.version!==1||!stages.includes(r.stage)||!Number.isFinite(r.nodeReset)||!Number.isFinite(r.firstEpoch))
            return {ok:false,value:null};
        if(!terminal(r)) {
            if(r.firstEpoch!==r.nodeReset||!Number.isFinite(r.armedAt)||r.seedDeadline!==r.armedAt+SEED_WINDOW)
                return {ok:false,value:null};
            if((r.stage.startsWith('second')||r.stage==='core-pending')&&!(r.secondEpoch>r.firstEpoch))return {ok:false,value:null};
            if(!r.stage.endsWith('-armed')&&(!Number.isFinite(r.launchedAt)||typeof r.token!=='string'||!r.token))
                return {ok:false,value:null};
            if(!r.stage.endsWith('-armed')&&!r.stage.endsWith('-casino')&&(!Number.isFinite(r.returnedAt)||!Number.isFinite(r.callbackCasino)||r.callbackCasino<TARGET_CASINO))
                return {ok:false,value:null};
        }
        return {ok:true,value:r};
    } catch { return {ok:false,value:null}; }
}
export function writeRecord(ns,r) {
    ns.write(FRONTLOAD_HOME_RECORD,JSON.stringify(r),'w');
    return r;
}
export function abortRecord(ns,r,reason,report) {
    const row=writeRecord(ns,{...r,stage:'aborted',reason,updatedAt:Date.now()});
    report?.(JSON.stringify(row)); return false;
}
export function callbackAcceptance(r,epoch,casino,token,now) {
    return !!(r && r.version===1 && ['first-casino','second-casino'].includes(r.stage) &&
        r.token===token && r.nodeReset===epoch.lastNodeReset && epoch.currentNode===3 &&
        epoch.lastAugReset===(r.stage==='first-casino'?r.firstEpoch:r.secondEpoch) &&
        Number.isFinite(r.launchedAt) && now>=r.launchedAt && now-r.launchedAt<=60*60000 &&
        !epoch.bitNodeOptions?.restrictHomePCUpgrade && Number.isFinite(casino) && casino>=1e10);
}
// v3.0.2 PlayerObjectServerMethods: cost doubles RAM and multiplies per-doubling
// premium by 1.58. Scale the REAL current native quote by 2*1.58, preflight
// whole target before any spend, then recheck each actual quote/debit.
export function ramQuotePlan(start,firstQuote,target=2048) {
    if(!Number.isFinite(firstQuote)||firstQuote<=0||!Number.isInteger(Math.log2(start))||
        start<32||start>target||!Number.isInteger(Math.log2(target)))return null;
    const steps=[];let cost=firstQuote,total=0;
    for(let ram=start;ram<target;ram*=2){steps.push({ram,cost});total+=cost;cost*=3.16;}
    return Number.isFinite(total)?{steps,total}:null;
}
const BASE_FUNCTIONS=['getResetInfo','getMoneySources','singularity.getOwnedAugmentations','getServer',
    'getServerMoneyAvailable','stock.hasTixApiAccess','stock.getSymbols','stock.getPosition','corporation.hasCorporation',
    'singularity.getCurrentWork','scan','ps','getScriptName'];
// Executed inside a native RAM-dodging helper. A conservative snapshot also
// detects existing remote workers, holdings, productive ledger income and work.
const snapshotBody=`
const e=ns.getResetInfo(),home=ns.getServer("home"),installed=ns.singularity.getOwnedAugmentations(false),
    queued=ns.singularity.getOwnedAugmentations(true).length-installed.length;
const ledger=ns.getMoneySources().sinceInstall;
const productive=Object.entries(ledger).filter(([k,v])=>!["total","casino","crime","servers"].includes(k)&&\n    (["other","hospitalization"].includes(k)?v>0:v!==0));
const positions=ns.stock.hasTixApiAccess()&&ns.stock.getSymbols().some(sym=>{const p=ns.stock.getPosition(sym);return p[0]>0||p[2]>0});
const seen=new Set(["home"]),hosts=["home"],other=[];
for(let i=0;i<hosts.length;i++){for(const h of ns.scan(hosts[i]))if(!seen.has(h)){seen.add(h);hosts.push(h)}}
for(const host of hosts)for(const p of ns.ps(host)){
    const name=p.filename.replace(/^\\//,"");
    if(host==="home"&&(p.pid===ns.args[0]||name===ns.getScriptName().replace(/^\\//,"")||
        name==="policies/frontload-casino-return.js"))continue;
    other.push({host,name,pid:p.pid});
}
const work=ns.singularity.getCurrentWork();
const snap={node:e.currentNode,nodeReset:e.lastNodeReset,epoch:e.lastAugReset,restricted:!!e.bitNodeOptions?.restrictHomePCUpgrade,
    installed,queued,ram:home.maxRam,cores:home.cpuCores,cash:ns.getServerMoneyAvailable("home"),
    casino:ledger.casino,serversSpent:ledger.servers,infiltration:ledger.infiltration||0,productive,positions,corp:ns.corporation.hasCorporation(),other,work:work?.type||null};
`;
const snapshotCommand=`(()=>{${snapshotBody}return snap})()`;
function seededProductive(s,r) {
    const receipt=r?.seedInfiltration;
    if(!receipt)return s.productive.length===0;
    return !!(receipt&&receipt.epoch===s.epoch&&receipt.nodeReset===s.nodeReset&&receipt.armedAt===r.armedAt&&
        Number.isFinite(receipt.cashBefore)&&receipt.cashBefore>=0&&receipt.cashBefore<=1e6&&Number.isFinite(receipt.cashAfter)&&
        Number.isFinite(receipt.gain)&&receipt.gain>0&&Math.abs(receipt.cashAfter-receipt.cashBefore-receipt.gain)<=.01&&receipt.gain===s.infiltration&&s.productive.length===1&&
        s.productive[0][0]==="infiltration"&&s.productive[0][1]===receipt.gain);
}
const cleanBody=`
const record=JSON.parse(ns.read("frontload-home-pilot.txt")||"null");
const clean=snap.node===3&&!snap.restricted&&snap.installed.length===0&&snap.queued===0&&
    !snap.positions&&!snap.corp&&(${seededProductive.toString()})(snap,record)&&snap.other.length===0&&(!snap.work||snap.work==="CRIME");
const match=record&&record.version===1&&record.nodeReset===snap.nodeReset&&record.nodeReset===ns.args[1]&&
    snap.epoch===ns.args[2]&&record.token===ns.args[3]&&record.stage===ns.args[4];
`;
export function nativeRamCommand() {
    return `(()=>{${snapshotBody}${cleanBody}
    if(!clean||!match||snap.ram!==32||snap.cores!==1||snap.casino<1e10||snap.serversSpent!==0||record.firstEpoch!==snap.epoch)
        return {ok:false,reason:"native RAM guard",snap};
    const plan=(${ramQuotePlan.toString()})(snap.ram,ns.singularity.getUpgradeHomeRamCost(),2048);
    const coreQuote=ns.singularity.getUpgradeHomeCoresCost(),cashBefore=snap.cash,receipts=[];
    if(!plan||cashBefore<plan.total||!Number.isFinite(coreQuote)||coreQuote<=0||coreQuote>9.9e9)
        return {ok:false,reason:"full hardware preflight unaffordable",snap,plan,coreQuote,receipts};
    for(const step of plan.steps){
        const before=ns.getServer("home").maxRam,quote=ns.singularity.getUpgradeHomeRamCost(),cash=ns.getServerMoneyAvailable("home");
        if(before!==step.ram||Math.abs(quote-step.cost)>Math.max(1e-4,step.cost*1e-10)||cash<quote||!ns.singularity.upgradeHomeRam())
            return {ok:false,reason:"native step refused or quote changed; never reset",snap,plan,coreQuote,receipts};
        const after=ns.getServer("home").maxRam,cashAfter=ns.getServerMoneyAvailable("home");
        receipts.push({before,after,quote,cashBefore:cash,cashAfter});
        if(after!==before*2||Math.abs((cash-cashAfter)-quote)>Math.max(.01,quote*1e-10))
            return {ok:false,reason:"native RAM receipt mismatch; never reset",snap,plan,coreQuote,receipts};
    }
    const end=ns.getServer("home").maxRam;
    return {ok:end===2048,reason:end===2048?"target":"RAM target incomplete",snap,plan,coreQuote,receipts,end,cashAfter:ns.getServerMoneyAvailable("home")};
    })()`;
}
export function nativeCoreCommand() {
    return `(()=>{${snapshotBody}${cleanBody}
    if(!clean||!match||snap.ram!==2048||snap.cores!==1||snap.casino<1e10||snap.serversSpent!==0||record.secondEpoch!==snap.epoch||
        !(record.firstEpoch<snap.epoch)||record.ram?.end!==2048)
        return {ok:false,reason:"native core guard",snap};
    const quote=ns.singularity.getUpgradeHomeCoresCost(),cashBefore=snap.cash;
    if(!Number.isFinite(quote)||quote<=0||cashBefore<quote||!ns.singularity.upgradeHomeCores())
        return {ok:false,reason:"native core unaffordable or refused",snap,quote};
    const end=ns.getServer("home").cpuCores,cashAfter=ns.getServerMoneyAvailable("home");
    return {ok:end===2&&Math.abs((cashBefore-cashAfter)-quote)<=Math.max(.01,quote*1e-10),snap,quote,end,cashBefore,cashAfter};
    })()`;
}
export function nativeResetCommand() {
    return `${snapshotBody}${cleanBody}
    let config;try{config=JSON.parse(ns.read("autopilot.js.config.txt")||"[]")}catch{}
    const persisted=Array.isArray(config)?config.some(p=>Array.isArray(p)&&p[0]==="frontload-home-pilot"&&p[1]===true):config?.["frontload-home-pilot"]===true;
    const receipt=record?.ram,steps=receipt?.receipts;\n    const expected=receipt?.plan?.steps,initial=receipt?.snap;
    const exactReceipt=Array.isArray(steps)&&steps.length===6&&Array.isArray(expected)&&expected.length===6&&
        initial?.node===3&&initial.nodeReset===snap.nodeReset&&initial.epoch===snap.epoch&&initial.ram===32&&initial.cores===1&&
        initial.installed?.length===0&&initial.queued===0&&initial.serversSpent===0&&initial.casino===snap.casino&&
        steps.every((p,i)=>p.before===32*2**i&&p.after===64*2**i&&Number.isFinite(p.quote)&&p.quote>0&&
        Math.abs(p.quote-expected[i].cost)<=Math.max(.0001,p.quote*1e-10)&&
        Math.abs(p.cashBefore-p.cashAfter-p.quote)<=Math.max(.01,p.quote*1e-10)&&
        Math.abs(p.cashBefore-(i===0?initial.cash:steps[i-1].cashAfter))<.01)&&
        Math.abs(steps[5].cashAfter-receipt.cashAfter)<.01&&Math.abs(snap.cash-receipt.cashAfter)<.01&&
        Math.abs(snap.serversSpent+steps.reduce((s,p)=>s+p.quote,0))<.01;
    if(clean&&match&&record.firstEpoch===snap.epoch&&receipt?.end===2048&&exactReceipt&&snap.ram===2048&&snap.cores===1&&snap.casino>=1e10&&persisted)
        ns.singularity.softReset("/autopilot.js");
    `;
}
function clean(s,ram,casino=0,r=null) {
    return s && s.node===3&&!s.restricted&&s.installed.length===0&&s.queued===0&&
        s.ram===ram&&s.cores===1&&s.casino===casino&&s.serversSpent===0&&!s.positions&&!s.corp&&seededProductive(s,r)&&s.other.length===0&&
        (!s.work||s.work==='CRIME');
}
const stageEpoch=r=>r.stage.startsWith('second')?r.secondEpoch:r.firstEpoch;
const activeStage=r=>r&&['first-armed','second-armed','first-casino','second-casino','first-returned','second-returned','reset-pending','ram-pending','core-pending'].includes(r.stage);
function validContext(c) { return c.enabled && c.resetInfo.currentNode===3 && c.hasSF4 && !c.restricted && !c.stockOnly && !c.disableCasino && !c.priority; }
async function snapshot(c,ns,functions=BASE_FUNCTIONS,command=snapshotCommand,path='/Temp/frontload-snapshot.txt',args=[ns.pid]) {
    if(c.freeRam()+1e-9<c.helperRam(...functions))return null;
    return await c.query(command,path,args);
}
function reportWrite(ns,r,c) {
    const row=writeRecord(ns,{...r,updatedAt:Date.now()});c.report(JSON.stringify(row));return row;
}
// Before ordinary casino logic. Only arm from an actual initial epoch start,
// with the clean 32GB/1-core native state. Return true only if we own that
// bounded bootstrap; the existing real casino/seed logic still runs as normal.
export async function frontloadHomeBootstrap(ns,c) {
    const parsed=readRecord(ns),now=Date.now(),e=c.resetInfo;
    if(!parsed.ok){if(c.enabled)c.report("invalid record; skip");return false;}
    let r=parsed.value;
    if(r&&r.nodeReset!==e.lastNodeReset)r=null;
    if(!validContext(c)) {
        if(activeStage(r))return abortRecord(ns,r,"disabled/restricted/priority context",c.report);
        if(c.enabled)c.report("skip: not eligible fresh BN3 context");
        return false;
    }
    if(terminal(r))return false;
    if(r&&!activeStage(r))return abortRecord(ns,r,"invalid stage",c.report);
    if(!r || r.stage==='reset-pending') {
        const second=!!r;
        const expectedRam=second?2048:32;
        // A soft reset must have genuinely advanced the exact native epoch.
        const fresh=second?e.lastAugReset>r.firstEpoch&&r.ram?.end===2048:
            e.lastAugReset===e.lastNodeReset;
        if(!fresh||now<e.lastAugReset||now-e.lastAugReset>FRESH_WINDOW)
            return abortRecord(ns,r||{version:1,nodeReset:e.lastNodeReset,firstEpoch:e.lastAugReset},"not fresh native epoch",c.report);
        const s=await snapshot(c,ns);
        if(!clean(s,expectedRam)||s.epoch!==e.lastAugReset||s.nodeReset!==e.lastNodeReset||
            !Number.isFinite(s.cash)||s.cash>1e6)
            return abortRecord(ns,r||{version:1,nodeReset:e.lastNodeReset,firstEpoch:e.lastAugReset},"fresh hardware/augs/cash/worker guard",c.report);
        r=reportWrite(ns,{...r,version:1,nodeReset:e.lastNodeReset,firstEpoch:second?r.firstEpoch:e.lastAugReset,
            ...(second?{secondEpoch:e.lastAugReset}:{}),stage:second?'second-armed':'first-armed',
            armedAt:now,seedDeadline:now+SEED_WINDOW,seedInfiltration:null,initial:s},c);
        return true;
    }
    if(r.stage==='ram-pending'||r.stage==='core-pending')return abortRecord(ns,r,"interrupted purchase; never repeat",c.report);
    if(stageEpoch(r)!==e.lastAugReset)return abortRecord(ns,r,"epoch mismatch",c.report);
    if(r.stage.endsWith('-armed')) {
        if(now>r.seedDeadline||now<r.armedAt)return abortRecord(ns,r,"seed deadline expired",c.report);
        return true;
    }
    if(r.stage.endsWith('-casino')) {
        // Only the real casino callback writes the returned stage. A manual AP
        // restart after an interrupted casino does not authorize hardware/reset.
        return abortRecord(ns,r,"missing casino completion callback",c.report);
    }
    if(!r.stage.endsWith('-returned')||now-r.returnedAt>FRESH_WINDOW||now<r.returnedAt)
        return abortRecord(ns,r,"missing/stale callback",c.report);
    const args=[ns.pid,r.nodeReset,e.lastAugReset,r.token];
    if(r.stage==='first-returned') {
        r=reportWrite(ns,{...r,stage:"ram-pending"},c);
        const receipt=await snapshot(c,ns,[...BASE_FUNCTIONS,'singularity.getUpgradeHomeRamCost','singularity.upgradeHomeRam','singularity.getUpgradeHomeCoresCost'],
            nativeRamCommand(),'/Temp/frontload-ram.txt',[...args,'ram-pending']);
        // Full quote preflight means an unaffordable target never spends any
        // cash. On unexpected native refusal, retain actual partial hardware
        // but explicitly abort without resetting.
        if(!receipt?.ok||receipt.end!==2048)return abortRecord(ns,{...r,ram:receipt??null},"RAM target not reached; no soft reset",c.report);
        if(c.freeRam()+1e-9<c.helperRam(...BASE_FUNCTIONS,'singularity.softReset'))
            return abortRecord(ns,{...r,ram:receipt},"native reset helper lacks RAM",c.report);
        r=reportWrite(ns,{...r,stage:"reset-pending",ram:receipt},c);
        const pid=await c.run(nativeResetCommand(),"/Temp/frontload-soft-reset.js",[...args,'reset-pending']);
        if(!pid)return abortRecord(ns,r,"native soft reset launch refused",c.report);
        await c.wait(pid);
        return abortRecord(ns,r,"soft reset returned without stopping autopilot",c.report);
    }
    r=reportWrite(ns,{...r,stage:"core-pending"},c);
    const receipt=await snapshot(c,ns,[...BASE_FUNCTIONS,'singularity.getUpgradeHomeCoresCost','singularity.upgradeHomeCores'],
        nativeCoreCommand(),'/Temp/frontload-core.txt',[...args,'core-pending']);
    if(!receipt?.ok||receipt.end!==2)return abortRecord(ns,{...r,core:receipt??null},"core target unavailable",c.report);
    reportWrite(ns,{...r,stage:"done",core:receipt},c);return false;
}
// Permit only the exact native infiltration ledger and cash delta from an
// already armed, current-epoch, single managed attempt. No solver text trusted.
export async function frontloadRecordInfiltration(ns,c,seedTicket) {
    const {ok,value:r}=readRecord(ns),now=Date.now();
    if(!ok||!validContext(c)||!r||!r.stage.endsWith('-armed')||r.seedInfiltration||
        r.nodeReset!==c.resetInfo.lastNodeReset||stageEpoch(r)!==c.resetInfo.lastAugReset||
        seedTicket.nodeReset!==r.nodeReset||seedTicket.epoch!==stageEpoch(r)||seedTicket.armedAt!==r.armedAt||
        !Number.isInteger(seedTicket.pid)||seedTicket.pid<=0||seedTicket.finished||
        !Number.isFinite(seedTicket.started)||seedTicket.started<r.armedAt||now<seedTicket.started||now>seedTicket.deadline||
        seedTicket.deadline!==seedTicket.started+210000||now>r.seedDeadline||
        seedTicket.ledger!==0||!Number.isFinite(seedTicket.cash)||seedTicket.cash<0||seedTicket.cash>1e6)return false;
    const s=await snapshot(c,ns);
    if(!s)return false;
    const receipt={epoch:seedTicket.epoch,nodeReset:seedTicket.nodeReset,armedAt:r.armedAt,pid:seedTicket.pid,
        cashBefore:seedTicket.cash,cashAfter:s.cash,gain:s.infiltration};
    const updated={...r,seedInfiltration:receipt,[r.stage==="first-armed"?"firstSeedInfiltration":"secondSeedInfiltration"]:receipt};
    if(!clean(s,r.stage==="first-armed"?32:2048,0,updated)||s.epoch!==seedTicket.epoch||s.nodeReset!==seedTicket.nodeReset||
        !Number.isFinite(s.infiltration)||s.infiltration<=0||Math.abs(s.cash-seedTicket.cash-s.infiltration)>.01||
        s.cash<(c.city==='Aevum'?100000:300000))return false;
    reportWrite(ns,updated,c);return true;
}
export async function frontloadCasinoArgs(ns,c) {
    const {ok,value:r}=readRecord(ns),now=Date.now();
    if(!ok||!validContext(c)||!r||!r.stage.endsWith('-armed')||r.nodeReset!==c.resetInfo.lastNodeReset||stageEpoch(r)!==c.resetInfo.lastAugReset)return null;
    const first=r.stage==='first-armed',s=await snapshot(c,ns);
    if(now>r.seedDeadline||!clean(s,first?32:2048,0,r)||s.epoch!==stageEpoch(r)||s.nodeReset!==r.nodeReset||
        s.cash<(c.city==='Aevum'?100000:300000)||s.cash>1e6+(r.seedInfiltration?.gain||0)) {
        abortRecord(ns,r,"casino prelaunch fresh/native guard",c.report);return null;
    }
    const token=[r.nodeReset,s.epoch,now,ns.pid,first?1:2].join(':');
    reportWrite(ns,{...r,stage:first?'first-casino':'second-casino',token,launchedAt:now},c);
    return ['--kill-all-scripts','--on-completion-script',FRONTLOAD_CALLBACK,'--on-completion-script-args',token];
}
export function frontloadAfterCasinoPass(ns,c,{ranCasino,seedActive,money,goal}) {
    const {ok,value:r}=readRecord(ns);
    if(!ok||!r||!activeStage(r)||r.nodeReset!==c.resetInfo.lastNodeReset)return false;
    if(r.stage.endsWith('-casino'))return abortRecord(ns,r,"casino exited or launch failed without callback",c.report);
    if(r.stage.endsWith('-returned'))return true; // callback may have run before original AP exits
    if(!r.stage.endsWith('-armed'))return false;
    if(!validContext(c)||ranCasino||Date.now()>r.seedDeadline||(!seedActive&&money<goal))
        return abortRecord(ns,r,"ordinary casino/seed path not eligible; resume normal startup",c.report);
    return true; // bounded: defer only new optional controllers while real seed is actively earned
}

// Any failed native query, helper launch or interrupted policy pass must stop
// the optional transaction; never retry hardware or reset. Preserve malformed
// records byte-for-byte, and never write an unrelated node's record.
export function frontloadFail(ns,c,reason) {
    const {ok,value:r}=readRecord(ns);
    if(!ok){c.report("invalid record; skip");return false;}
    if(r?.nodeReset===c.resetInfo.lastNodeReset&&activeStage(r))return abortRecord(ns,r,reason,c.report);
    if((!r||r.nodeReset!==c.resetInfo.lastNodeReset)&&c.enabled&&c.resetInfo.currentNode===3)
        return abortRecord(ns,{version:1,nodeReset:c.resetInfo.lastNodeReset,firstEpoch:c.resetInfo.lastAugReset},reason,c.report);
    return false;
}
