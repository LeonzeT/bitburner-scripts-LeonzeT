// Default-off isolated BN3 frontload experiment. All purchases and reset use
// actual native Netscript helpers, never manufactured resources or a save graft.
export const FRONTLOAD_HOME_RECORD="frontload-home-pilot.txt";
export const FRONTLOAD_RAM_TARGET=2048;
export const FRONTLOAD_CORE_TARGET=2;
const CASINO_TARGET=1e10;
const RAM_FUNCTIONS=['getResetInfo','getMoneySources','singularity.getOwnedAugmentations','getServerMaxRam','getServerMoneyAvailable','singularity.getUpgradeHomeRamCost','singularity.upgradeHomeRam'];
const CORE_FUNCTIONS=['getResetInfo','getMoneySources','singularity.getOwnedAugmentations','getServer','getServerMoneyAvailable','singularity.getUpgradeHomeCoresCost','singularity.upgradeHomeCores'];
const THIRD_RESET_FUNCTIONS=['getResetInfo','getMoneySources','singularity.getOwnedAugmentations','getServer','singularity.softReset'];
const THIRD_VERIFY_FUNCTIONS=['getResetInfo','getMoneySources','singularity.getOwnedAugmentations','getServer','getServerMoneyAvailable'];
const RESET_FUNCTIONS=['getResetInfo','getMoneySources','singularity.getOwnedAugmentations','getServerMaxRam','singularity.softReset'];
const args=(info)=>[info.lastNodeReset,info.lastAugReset];
const commonCheck=`
const r=ns.getResetInfo();
const installed=ns.singularity.getOwnedAugmentations(false);
const queuedCount=ns.singularity.getOwnedAugmentations(true).length-installed.length;
const casino=ns.getMoneySources().sinceInstall.casino;
if(r.currentNode!==3||r.lastNodeReset!==ns.args[0]||r.lastAugReset!==ns.args[1]||queuedCount!==0||casino<10000000000)
return {ok:false,reason:"native fresh epoch / casino / augmentation guard",installed,queuedCount,casino,epoch:r.lastAugReset};
`;
const ramCommand=`(()=>{
${commonCheck}
const start=ns.getServerMaxRam("home"), cashBefore=ns.getServerMoneyAvailable("home"), receipts=[];
for(let i=0;i<16&&ns.getServerMaxRam("home")<2048;i++){
    const before=ns.getServerMaxRam("home"),cash=ns.getServerMoneyAvailable("home"),cost=ns.singularity.getUpgradeHomeRamCost();
    if(!(Number.isFinite(cost)&&cost>0&&cash>=cost))break;
    if(!ns.singularity.upgradeHomeRam())break;
    const after=ns.getServerMaxRam("home"),cashAfter=ns.getServerMoneyAvailable("home");
    receipts.push({before,after,cost,cashBefore:cash,cashAfter});
    if(after!==before*2)break;
}
const end=ns.getServerMaxRam("home");
return {ok:end>=2048,reason:end>=2048?"target":"next native RAM upgrade unaffordable or refused",start,end,cashBefore,cashAfter:ns.getServerMoneyAvailable("home"),receipts,installed,queuedCount,casino,epoch:r.lastAugReset};
})()`;
const coreCommand=`(()=>{
${commonCheck}
const before=ns.getServer("home").cpuCores,ram=ns.getServer("home").maxRam,cashBefore=ns.getServerMoneyAvailable("home"),cost=ns.singularity.getUpgradeHomeCoresCost();
if(JSON.stringify([...installed].sort())!==ns.args[2]||ram<2048||before!==1||!Number.isFinite(cost)||cost<=0||cashBefore<cost)
return {ok:false,reason:"native core target/affordability guard",before,ram,cost,cashBefore,installed,queuedCount,casino,epoch:r.lastAugReset};
const success=ns.singularity.upgradeHomeCores(),after=ns.getServer("home").cpuCores;
return {ok:success&&after===2,reason:success?"target":"native core purchase refused",before,after,ram,cost,cashBefore,cashAfter:ns.getServerMoneyAvailable("home"),installed,queuedCount,casino,epoch:r.lastAugReset};
})()`;
const resetCommand=`
const r=ns.getResetInfo();
if(r.currentNode===3&&r.lastNodeReset===ns.args[1]&&r.lastAugReset===ns.args[2]&&
   ns.getMoneySources().sinceInstall.casino>=10000000000&&ns.getServerMaxRam("home")>=2048&&
   ns.singularity.getOwnedAugmentations(true).length===ns.singularity.getOwnedAugmentations(false).length&&
   JSON.stringify(ns.singularity.getOwnedAugmentations(false).sort())===ns.args[3])
    ns.singularity.softReset(ns.args[0]);
`;

const thirdResetCommand=`
const r=ns.getResetInfo(),home=ns.getServer("home"),money=ns.getMoneySources();
if(r.currentNode===3&&r.lastNodeReset===ns.args[1]&&r.lastAugReset===ns.args[2]&&
   money.sinceInstall.casino>=10000000000&&money.sinceStart.casino>=20000000000&&
   home.maxRam===2048&&home.cpuCores===2&&
   ns.singularity.getOwnedAugmentations(true).length===ns.singularity.getOwnedAugmentations(false).length&&
   JSON.stringify(ns.singularity.getOwnedAugmentations(false).sort())===ns.args[3])
    ns.singularity.softReset(ns.args[0]);
`;
const thirdVerifyCommand=`(()=>{
${commonCheck}
const home=ns.getServer("home"),nodeCasino=ns.getMoneySources().sinceStart.casino,cash=ns.getServerMoneyAvailable("home");
const ok=home.maxRam===2048&&home.cpuCores===2&&nodeCasino>=30000000000&&JSON.stringify([...installed].sort())===ns.args[2];
return {ok,reason:ok?"third actual casino payout retained":"third epoch/hardware/ledger guard",ram:home.maxRam,cores:home.cpuCores,cash,casino,nodeCasino,installed,queuedCount,epoch:r.lastAugReset};
})()`;

/** Called once per AP main-loop pass, after ordinary casino eligibility/handoff.
 * Its only deliberate reset is a single native no-augmentation soft reset.
 * A persistent node/epoch-stamped transaction record prevents any retry loop.
 * Return true to pause remaining normal startup for this pass only. */
export async function frontloadHomeBootstrap(ns,{enabled,thirdPayout=false,resetInfo,ranCasino,query,run,wait,helperRam,freeRam,report}){
    if(!enabled||resetInfo.currentNode!==3)return false;
    const nodeReset=resetInfo.lastNodeReset,augReset=resetInfo.lastAugReset;
    let previous=null;
    try{previous=JSON.parse(ns.read(FRONTLOAD_HOME_RECORD)||"null");}catch{report("invalid persistent record; no frontload");return false;}
    if(previous&&previous.nodeReset!==nodeReset)previous=null;
    if(previous&&["done","aborted"].includes(previous.stage))return false;
    const save=(value)=>{previous={nodeReset,...value,updatedAt:Date.now()};ns.write(FRONTLOAD_HOME_RECORD,JSON.stringify(previous),"w");report(JSON.stringify(previous));};
    const abort=(reason,extra={})=>{save({...previous,...extra,stage:"aborted",reason});return false;};
    if(previous?.stage==="ram-pending")return abort("interrupted RAM purchase; never repeat an incomplete transaction");
    if(previous?.stage==="core-pending")return abort("interrupted core purchase; never repeat an incomplete transaction");
    if(previous?.stage==="reset-pending"&&previous.firstEpoch===augReset)return abort("native soft reset did not change epoch");
    if(previous?.stage==="third-reset-pending"&&(!thirdPayout||previous.secondEpoch===augReset))return abort("third variant disabled or second soft reset did not change epoch");
    // Casino may be in progress, skipped or unavailable. Never block ordinary
    // AP progression indefinitely to manufacture an eligible model payout.
    if(!ranCasino)return false;
    if(previous?.stage==="third-reset-pending"){
        if(!(augReset>previous.secondEpoch)||freeRam()<helperRam(...THIRD_VERIFY_FUNCTIONS))return abort("third epoch/helper guard");
        const third=await query(thirdVerifyCommand,"/Temp/frontload-home-third-verify.txt",[...args(resetInfo),JSON.stringify([...previous.ram.installed].sort())]);
        if(!third?.ok||third.queuedCount!==0)return abort("third native payout or hardware verification failed",{third:third??null});
        save({...previous,stage:"done",thirdEpoch:augReset,third});return false;
    }
    if(!previous){
        if(augReset!==nodeReset)return abort("not the initial augmentation epoch");
        if(freeRam()<helperRam(...RAM_FUNCTIONS))return abort("insufficient actual RAM for native RAM quotation/purchases");
        save({stage:"ram-pending",firstEpoch:augReset});
        const receipt=await query(ramCommand,"/Temp/frontload-home-ram-purchase.txt",args(resetInfo));
        if(!receipt?.ok||receipt.queuedCount!==0||receipt.end<FRONTLOAD_RAM_TARGET)return abort("RAM target not reached; do not reset",{ram:receipt??null});
        if(freeRam()<helperRam(...RESET_FUNCTIONS))return abort("insufficient real RAM for native reset helper",{ram:receipt});
        save({...previous,stage:"reset-pending",ram:receipt,firstEpoch:augReset});
        const pid=await run(resetCommand,"/Temp/frontload-home-soft-reset.js",[ns.getScriptName(),nodeReset,augReset,JSON.stringify([...receipt.installed].sort())]);
        if(!pid)return abort("native soft reset launch refused");
        await wait(pid);
        // Native successful soft reset kills this script. If it returns, abort.
        return abort("native soft reset returned without stopping autopilot");
    }
    if(previous.stage!=="reset-pending"||!(augReset>previous.firstEpoch))return abort("unrecognized or stale stage");
    if(freeRam()<helperRam(...CORE_FUNCTIONS))return abort("insufficient actual RAM for native core quote/purchase");
    save({...previous,stage:"core-pending",secondEpoch:augReset});
    const receipt=await query(coreCommand,"/Temp/frontload-home-core-purchase.txt",[...args(resetInfo),JSON.stringify([...previous.ram.installed].sort())]);
    if(!receipt?.ok||receipt.queuedCount!==0||receipt.after!==FRONTLOAD_CORE_TARGET||JSON.stringify([...receipt.installed].sort())!==JSON.stringify([...previous.ram.installed].sort()))return abort("core target not affordable or refused",{core:receipt??null});
    if(thirdPayout){
        if(freeRam()<helperRam(...THIRD_RESET_FUNCTIONS))return abort("insufficient real RAM for second native reset",{core:receipt});
        save({...previous,stage:"third-reset-pending",secondEpoch:augReset,core:receipt});
        const pid=await run(thirdResetCommand,"/Temp/frontload-home-third-soft-reset.js",[ns.getScriptName(),nodeReset,augReset,JSON.stringify([...receipt.installed].sort())]);
        if(!pid)return abort("second native soft reset launch refused");
        await wait(pid);
        return abort("second native soft reset returned without stopping autopilot");
    }
    save({...previous,stage:"done",secondEpoch:augReset,core:receipt});
    return false;
}
