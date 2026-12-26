/** Shared dashboard command/feedback protocol for one explicitly selected raid. */
export const MANUAL_STATUS='/Temp/dashboard-infiltration-status.txt';
export const MANUAL_STOP='/Temp/dashboard-infiltration-stop.txt';
export const INSTALL_WINDOW='/Temp/infiltration-install-window.txt';
const ACTIVE=new Set(['queued','preparing','waiting','travelling','running']);
let serial=0;

export function validateManualRequest(cmd={}) {
    const company=typeof cmd.company==='string'?cmd.company.trim():'';
    const city=typeof cmd.city==='string'?cmd.city.trim():'';
    const reward=cmd.reward??'money';
    const faction=typeof cmd.faction==='string'?cmd.faction.trim():'';
    if(!company||!city||!['money','rep'].includes(reward)||reward==='rep'&&!faction)return null;
    return {company,city,reward,faction:reward==='rep'?faction:''};
}

export function readManualStatus(ns,now=Date.now(),since=0) {
    try {
        const s=JSON.parse(ns.read(MANUAL_STATUS));
        if(!s||!Number.isFinite(s.time)||s.time>now||!s.phase)return null;
        const active=ACTIVE.has(s.phase);
        if(active&&((s.pid>0&&ns.isRunning(s.pid))||(s.phase==='queued'&&!s.pid&&now-s.time<5000)))
            return {...s,active:true};
        if(s.time<since||now-s.time>5*60000)return null;
        if(active)return {...s,phase:'failed',active:false,message:'Manual infiltration controller ended before recording a result.'};
        return {...s,active:false};
    }catch{return null;}
}

export function writeManualStatus(ns,status) {
    ns.write(MANUAL_STATUS,JSON.stringify(status),'w');
    return status;
}

export function activeInstallWindow(ns,procs,reset,now=Date.now()) {
    try {
        const s=JSON.parse(ns.read(INSTALL_WINDOW));
        return !!s&&s.reset===reset&&Number.isFinite(s.time)&&s.time<=now&&
            Number.isFinite(s.deadline)&&s.deadline>0&&Number(s.reserve)>0&&
            procs.some(p=>p.pid===s.pid&&/(?:^|\/)autopilot\.js$/i.test(p.filename))&&ns.isRunning(s.pid);
    }catch{return false;}
}

// No background or legacy takeover. The helper waits for an existing AP
// lease without interrupting it. A duplicate click cannot overwrite a
// running explicit request's visible status.
export function launchManualInfiltration(ns,cmd,script) {
    const now=Date.now(), current=readManualStatus(ns,now);
    if(current?.active)return {ok:false,reason:'A manual raid is already in progress.'};
    const request=validateManualRequest(cmd);
    const id=now+':'+ns.pid+':'+(++serial);
    const fail=reason=>{
        writeManualStatus(ns,{id,time:now,phase:'blocked',request,message:reason});
        ns.print('WARN: '+reason);
        return {ok:false,reason};
    };
    if(!request)return fail('Select a company, city, and valid reward (and faction for reputation).');
    writeManualStatus(ns,{id,time:now,phase:'queued',request,message:'Preparing a single manual raid…'});
    let pid=0;
    try{pid=ns.exec(script,'home',1,JSON.stringify({id,request}));}catch(e){return fail('Cannot launch manual infiltration: '+String(e));}
    if(!pid)return fail('Manual infiltration could not start: helper missing or insufficient free home RAM.');
    // The helper may already have published a newer phase; do not overwrite it.
    const queued=readManualStatus(ns,Date.now());
    if(queued?.id===id&&queued.phase==='queued')
        writeManualStatus(ns,{id,time:now,pid,phase:'queued',request,message:'Preparing a single manual raid…'});
    return {ok:true,pid,id};
}

export function requestManualStop(ns) {
    const s=readManualStatus(ns);
    if(!s?.active||!s.pid)return false;
    ns.write(MANUAL_STOP,JSON.stringify({id:s.id,pid:s.pid,time:Date.now()}),'w');
    ns.print('INFO: Requested stop of the selected manual raid.');
    return true;
}

export function stopRequested(ns,id,pid,now=Date.now()) {
    try {const s=JSON.parse(ns.read(MANUAL_STOP));return s?.id===id&&s.pid===pid&&s.time<=now&&now-s.time<=300000;}
    catch{return false;}
}
