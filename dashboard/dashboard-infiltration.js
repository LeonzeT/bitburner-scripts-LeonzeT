/** A single user-selected manual infiltration, using the native direct solver.
 * Holds a bounded cooperative lease; never selects another target/reward.
 */
import { LEASE, TELEMETRY, readLease, releaseLease, classifyRaidBlockers } from '../Infil/ui-lease.js';
import { isManagedFactionWorker, inactiveBladeburner } from '../Infil/reputation-policy.js';
import {
    validateManualRequest, writeManualStatus, activeInstallWindow, stopRequested, MANUAL_STOP,
} from './infiltration-manual-policy.js';

const NMI='Neuroreceptor Management Implant';
const DIRECT='/Infil/direct-infil.js';
const NAV='/Temp/dashboard-manual-infil-travel.js';
const NAV_OUT='/Temp/dashboard-manual-infil-travel.txt';
const AP=/(?:^|\/)autopilot\.js$/i;

function directArgs(req){
    const args=['--bootstrap','--priority','--start','--reward',req.reward,'--company',req.company,
        '--runs',1,'--wait',180,'--min-demand',0,'--max-final-difficulty',3.5];
    if(req.reward==='rep')args.push('--faction',req.faction,'--min-rep',1);
    else args.push('--min-cash',1);
    return args;
}

export function safeManualWork(work,focused,hasNmi,tagged,currentCity,requestedCity){
    if(work===null)return {ok:true};
    if(!hasNmi)return {ok:false,reason:'An existing player activity is active before NMI. Finish it or stop it manually first.'};
    if(focused!==false||!['FACTION','CRIME','COMPANY'].includes(work?.type))
        return {ok:false,reason:'Focused or protected player activity is active. Finish it or stop it manually first.'};
    // v3.0.2 Person.travel only pays the fee and updates city. Unfocused
    // faction/crime work is not location-bound with NMI; the user explicitly
    // selected the other city. Keep company/class and focused work protected.
    if(currentCity!==requestedCity&&work.type==='COMPANY')
        return {ok:false,reason:'Travel could interrupt existing work. Select a company in the current city or stop the activity first.'};
    return {ok:true};
}

// Only AP's explicitly tagged, single WFF instance can be paused; never stop
// manual scripts, pending installs or other controllers on the user's behalf.
export function pauseCandidate(procs,hasNmi){
    const tagged=procs.filter(isManagedFactionWorker);
    return hasNmi&&tagged.length===1&&procs.some(p=>AP.test(p.filename))?tagged[0]:null;
}

export async function main(ns) {
    ns.disableLog('ALL');
    let envelope;
    try{envelope=JSON.parse(String(ns.args[0]??''));}catch{return;}
    const req=validateManualRequest(envelope?.request),id=envelope?.id;
    if(!req||typeof id!=='string')return;
    let worker=0,navPid=0,leaseOwned=false,paused=false;
    const publish=(phase,message,extra={})=>{
        const s=writeManualStatus(ns,{id,pid:ns.pid,time:Date.now(),phase,request:req,message,...extra});
        if(['blocked','failed','complete','stopped'].includes(phase)){
            ns.print(message);
            try{ns.toast(message,phase==='complete'?'success':phase==='stopped'?'info':'warning',8000);}catch{}
        }
        return s;
    };
    const stop=()=>stopRequested(ns,id,ns.pid);
    const owned=()=>readLease(ns)?.pid===ns.pid;
    const renew=()=>{
        if(!owned())return false;
        ns.write(LEASE,JSON.stringify({pid:ns.pid,until:Date.now()+120000,manual:true}),'w');
        return true;
    };
    const cleanup=()=>{
        if(worker&&ns.isRunning(worker))ns.kill(worker);
        if(navPid&&ns.isRunning(navPid))ns.kill(navPid);
        if(leaseOwned)releaseLease(ns,ns.pid);
        if(stop())ns.write(MANUAL_STOP,'','w');
    };
    ns.atExit(cleanup);
    try {
        let player=ns.getPlayer();const reset=ns.getResetInfo();
        const hasNmi=!!reset.ownedAugs?.has(NMI);
        const sf4=reset.currentNode===4||reset.ownedSF?.has(4);
        const locations=ns.infiltration.getPossibleLocations();
        if(!locations.some(l=>l.name===req.company&&l.city===req.city))
            return publish('blocked','Selected company/city does not match an available infiltration.');
        if(req.reward==='rep'&&!player.factions.includes(req.faction))
            return publish('blocked','Selected faction is no longer joined. Choose a joined faction.');
        const running=()=>ns.ps('home').filter(p=>p.pid!==ns.pid);
        if(!sf4)return publish('blocked','Manual dashboard infiltration needs Singularity to verify existing work/city. Open the target manually and use direct-infil if SF4 is unavailable.');
        // An explicitly queued user request may wait briefly for AP to finish
        // its current raid. Never overwrite or interrupt an existing UI lease.
        const queueUntil=Date.now()+120000;
        let announcedWaiting=false;
        while(true){
            if(stop())return publish('stopped','Cancelled queued manual infiltration.');
            const all=running(),l=readLease(ns);
            if(activeInstallWindow(ns,all,reset.lastAugReset))
                return publish('blocked','An augmentation installation is scheduled. Wait for the reset and try again.');
            const activeApRaid=all.some(p=>AP.test(p.filename))&&all.some(p=>/(?:^|\/)direct-infil\.js$/i.test(p.filename));
            if(!l&&!activeApRaid)break;
            if(l?.manual)return publish('blocked','Another manual infiltration owns the game UI.');
            if(Date.now()>=queueUntil)return publish('blocked','Autopilot has not released the game UI after two minutes. Try again after the current campaign ends.');
            if(!announcedWaiting){publish('waiting','Queued: waiting for Autopilot to release the game UI (up to two minutes)…');announcedWaiting=true;}
            await ns.sleep(250);
        }
        player=ns.getPlayer();
        if(req.reward==='rep'&&!player.factions.includes(req.faction))
            return publish('blocked','Selected faction is no longer joined. Choose a joined faction.');

        let inDivision=false;
        try{inDivision=ns.bladeburner.inBladeburner();}catch{}
        const inactiveBB=p=>inactiveBladeburner(p,inDivision,player.skills);
        // Inspect before touching any existing script or player activity.
        const first=running();
        let work=ns.singularity.getCurrentWork();
        const candidate=pauseCandidate(first,hasNmi||work===null);
        let decision=safeManualWork(work,ns.singularity.isFocused(),hasNmi,candidate,player.city,req.city);
        if(!decision.ok)return publish('blocked',decision.reason);
        let conflicts=classifyRaidBlockers(first.filter(p=>p.pid!==candidate?.pid&&!inactiveBB(p)),true);
        if(conflicts.hard.length)return publish('blocked','A UI controller is active: '+conflicts.hard.join(', ')+'. Wait for it to finish.');
        // Atomic cooperative claim. AP and compatible daemon yield; already
        // running transient jobs are allowed to finish without killing them.
        if(readLease(ns))return publish('blocked','Autopilot reclaimed the game UI while preparing the raid; please retry.');
        ns.write(LEASE,JSON.stringify({pid:ns.pid,until:Date.now()+120000,manual:true}),'w');
        leaseOwned=true;
        publish('preparing','Holding the game UI for one selected raid…');
        const drainDeadline=Date.now()+20000;
        let announcedDrain=false;
        await ns.sleep(300);
        while(true){
            if(stop())return publish('stopped','Manual infiltration stopped before launch.');
            if(!renew())return publish('blocked','Manual UI reservation was lost; stopped without starting a raid.');
            const all=running();
            if(activeInstallWindow(ns,all,reset.lastAugReset))
                return publish('blocked','An augmentation installation became scheduled. Wait for the reset.');
            conflicts=classifyRaidBlockers(all.filter(p=>p.pid!==candidate?.pid&&!inactiveBB(p)),true);
            if(conflicts.hard.length)return publish('blocked','Another UI controller is active: '+conflicts.hard.join(', ')+'.');
            if(!conflicts.soft.length)break;
            if(Date.now()>=drainDeadline)return publish('blocked','Waiting UI jobs did not finish in time: '+conflicts.soft.join(', ')+'. Try again.');
            if(!announcedDrain){publish('waiting','Waiting for active UI jobs to finish…');announcedDrain=true;}
            await ns.sleep(500);
        }
        // Recheck the real current work before pausing AP's *exact* tagged
        // script. Killing only that script leaves the underlying unfocused
        // work running, and AP will relaunch it once this lease is released.
        let current=ns.getPlayer();
        work=ns.singularity.getCurrentWork();
        decision=safeManualWork(work,ns.singularity.isFocused(),hasNmi,candidate,current.city,req.city);
        if(!decision.ok)return publish('blocked',decision.reason);
        if(candidate&&ns.isRunning(candidate.pid)){
            if(!running().some(p=>p.pid===candidate.pid&&isManagedFactionWorker(p))||!ns.kill(candidate.pid))
                return publish('blocked','Could not pause Autopilot\'s tagged faction controller safely.');
            paused=true;
            await ns.sleep(250);
        }
        if(stop())return publish('stopped','Manual infiltration stopped before launch.');
        const again=classifyRaidBlockers(running().filter(p=>!inactiveBB(p)),true);
        if(again.hard.length||again.soft.length)return publish('blocked','UI is no longer idle; manual raid not started.');
        if(!renew())return publish('blocked','Manual UI reservation was lost.');
        current=ns.getPlayer();
        if(current.city!==req.city){
            if(current.money<200000)return publish('blocked','Need $200,000 available to travel to '+req.city+'.');
            // Borrow the expensive travel function only when the chosen
            // company is in another city. Verify the lease in the helper.
            ns.write(NAV,`export async function main(ns) {
              const [owner,id,city]=ns.args;
              let ok=false,error=null;
              try {
                const l=JSON.parse(ns.read("${LEASE}"));
                if(l?.pid!==owner||!l.manual||l.until<=Date.now()||!ns.isRunning(owner))throw Error("Manual UI lease lost");
                ok=ns.singularity.travelToCity(city);
              }catch(e){error=String(e);}
              ns.write("${NAV_OUT}",JSON.stringify({id,pid:ns.pid,ok,error}),"w");
            }`,'w');
            ns.write(NAV_OUT,'','w');
            publish('travelling','Traveling to selected city '+req.city+'…');
            navPid=ns.exec(NAV,'home',1,ns.pid,id,req.city);
            if(!navPid)return publish('failed','Travel helper could not launch (insufficient free RAM).');
            const cutoff=Date.now()+15000;
            while(ns.isRunning(navPid)&&Date.now()<cutoff&&!stop())await ns.sleep(100);
            if(stop())return publish('stopped','Manual infiltration stopped while preparing travel.');
            if(ns.isRunning(navPid))return publish('failed','Travel helper timed out.');
            let result;
            try{result=JSON.parse(ns.read(NAV_OUT));}catch{}
            if(result?.id!==id||result.pid!==navPid||!result.ok||ns.getPlayer().city!==req.city)
                return publish('failed','Travel to the chosen city failed: '+(result?.error??'travel API returned false'));
            navPid=0;
            await ns.sleep(300);
        }
        if(stop())return publish('stopped','Manual infiltration stopped before launch.');
        if(!renew())return publish('blocked','Manual UI reservation was lost before solver launch.');
        if(activeInstallWindow(ns,running(),reset.lastAugReset))
            return publish('blocked','An augmentation install is scheduled. Manual raid was deferred.');
        const selected=ns.getPlayer();
        if(selected.city!==req.city||req.reward==='rep'&&!selected.factions.includes(req.faction))
            return publish('blocked','Selected city/faction changed before launch. Please retry.');
        decision=safeManualWork(ns.singularity.getCurrentWork(),ns.singularity.isFocused(),hasNmi,candidate,selected.city,req.city);
        if(!decision.ok)return publish('blocked',decision.reason);
        worker=ns.exec(DIRECT,'home',1,...directArgs(req));
        if(!worker)return publish('failed','Direct solver could not launch (missing script or insufficient free home RAM).');
        publish('running','Infiltrating '+req.company+' for '+(req.reward==='rep'?'reputation with '+req.faction:'cash')+'…',{worker});
        const deadline=Date.now()+210000;
        let nextRenew=0;
        while(ns.isRunning(worker)){
            if(stop())return publish('stopped','Stopped the selected manual raid.');
            if(Date.now()>=deadline)return publish('failed','Manual raid exceeded the time limit and was stopped.');
            if(Date.now()>=nextRenew){
                if(!renew())return publish('failed','Manual UI reservation was lost; stopped the selected solver.');
                nextRenew=Date.now()+30000;
            }
            if(activeInstallWindow(ns,running(),reset.lastAugReset))
                return publish('stopped','Autopilot has scheduled an augmentation installation; selected raid stopped.');
            await ns.sleep(500);
        }
        let result;
        try{result=JSON.parse(ns.read(TELEMETRY));}catch{}
        const exact=result?.pid===worker&&result.company===req.company&&result.reward===req.reward&&
            (req.reward==='money'||result.faction===req.faction);
        if(!exact||result.completed!==1||result.error)
            return publish('failed',exact?'Selected raid stopped: '+(result.error??'no confirmed completed reward') :
                'Direct solver ended without a matching result. Check terminal for an active legacy solver or unsupported game view.');
        const amount=req.reward==='rep'?result.rep:result.cash;
        publish('complete','Completed one raid at '+req.company+(Number.isFinite(amount)?': '+amount.toLocaleString()+(req.reward==='rep'?' reputation for '+req.faction:' cash'):'')+'.',
            {worker,amount});
    }catch(e){return publish('failed','Manual infiltration error: '+String(e));}
    finally{
        cleanup();
        if(paused)ns.print('Released manual raid reservation; Autopilot can resume its tagged faction worker.');
    }
}
