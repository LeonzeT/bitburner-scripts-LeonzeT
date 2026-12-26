// Home-only, bounded cooperative reservation for the experimental idle scheduler.
export const LEASE = "/Temp/infiltration-ui-lease.txt";
export const TELEMETRY = "/Temp/infiltration-last.json";
export function validLease(value,now,isAlive) {
    return !!(value && Number.isInteger(value.pid) && value.pid>0 && Number.isFinite(value.until) &&
        value.until>now && value.until<=now+120000 && isAlive(value.pid));
}
export function readLease(ns,now=Date.now()) {
    try {const v=JSON.parse(ns.read(LEASE));return validLease(v,now,p=>ns.isRunning(p))?v:null;}
    catch {return null;}
}
export function releaseLease(ns,pid) {
    try {if(JSON.parse(ns.read(LEASE))?.pid===pid)ns.write(LEASE,"","w");}catch {}
}
export function sensitiveScript(filename) {
    const path=String(filename||"");
    const name=path.split("/").pop();
    if(/(?:^|\/)Temp\//i.test(path)&&/singularity.*(?:workForFaction|workForCompany|commitCrime|travelToCity|gymWorkout|universityCourse|installBackdoor|connect|stopAction)/i.test(name))return true;
    return /^(?:casino|work-for-factions|faction-manager|backdoor-all-servers(?:\.js\.backdoor-one)?|bladeburner|stanek|ascend|autoinfil|infiltrator|infil-nav|direct-infil|graft(?:ing)?)(?:\.js)?$/i.test(name);
}
export function incompatibleController(running,daemonMature) {
    if(!Array.isArray(running))return true;
    return running.some(p=>{
        const file=String(p.filename||"").split("/").pop();
        if(/^daemon(?:\.js)?$/i.test(file)) return !(daemonMature && (p.args||[]).includes("--infiltration-ui-lease"));
        return sensitiveScript(p.filename);
    });
}

// Periodic workers may be drained under the lease. A custom controller or
// active user-facing task still blocks; don't cancel it to get a raid.
export function classifyRaidBlockers(running,mature){
    const soft=[],hard=[];
    if(!Array.isArray(running))return {soft,hard:["process list unavailable"]};
    for(const p of running) {
        if(!incompatibleController([p],mature))continue;
        const path=String(p.filename||"");
        const name=path.split("/").pop();
        const transient=/^(?:faction-manager|backdoor-all-servers(?:\.js\.backdoor-one)?)(?:\.js)?$/i.test(name)
            && !(p.args||[]).includes("--purchase") || /(?:^|\/)Temp\//i.test(path);
        (transient?soft:hard).push(path);
    }
    return {soft,hard};
}
