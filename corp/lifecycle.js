// Corporation controller lifecycle. Lock files are advisory: a reload may
// restore a running script with exactly the PID recorded in an old file.
export const norm = name => String(name || '').replace(/^\/+/, '');
const isStage=path=>/^corp\/corp-(round(?:1|2-buildout|2-wait|2-promotion|3)|autopilot)\.js$/.test(norm(path));
export const otherStage=(ns)=>ns.ps(ns.getHostname()).some(p=>p.pid!==ns.pid&&isStage(p.filename)&&norm(p.filename)!==norm(ns.getScriptName()));
export function workerLease(ns, file) {
    const host = ns.getHostname(), path = norm(ns.getScriptName());
    let mine = null;
    const readLock = () => { try { return JSON.parse(ns.read(file)||'null'); } catch { return null; } };
    const peers = () => ns.ps(host).filter(p => norm(p.filename) === path);
    const valid = lock => !!lock && lock.host === host && norm(lock.file) === path &&
        lock.pid !== ns.pid && peers().some(p => p.pid === lock.pid);
    function acquireLock() {
        if(isStage(path)&&otherStage(ns))return false;
        const old = readLock();
        if (valid(old)) return false;
        // Never mistake our own reused PID for another worker. If several new
        // instances start together, the lowest live PID wins deterministically.
        if (peers().some(p => p.pid < ns.pid)) return false;
        mine = {pid:ns.pid,host,file:ns.getScriptName(),started:Date.now(),token:Math.random().toString(36).slice(2)};
        ns.write(file,JSON.stringify(mine),'w');
        return true;
    }
    function releaseLock() {
        const current = readLock();
        if (mine && current?.pid === mine.pid && current?.token === mine.token) ns.rm(file,host);
    }
    return {readLock, lockValid:valid, acquireLock, releaseLock};
}
// Preserve the target's admitted RAM without paying for two heavy phase
// workers simultaneously. spawnDelay 0 releases the current script before
// launching the next one; if more RAM is needed, AP retries from saved phase.
export function handoff(ns, target, args = [], buffer = 0) {
    const host = ns.getHostname();
    if (ns.ps(host).some(p => p.pid !== ns.pid && (norm(p.filename) === norm(target)||isStage(p.filename)))) return false;
    const targetRam = ns.getScriptRam(target,host), own = ns.getScriptRam(ns.getScriptName(),host);
    const room = ns.getServerMaxRam(host) - ns.getServerUsedRam(host) + own;
    if (!(targetRam > 0) || room + 1e-9 < targetRam + buffer) {
        ns.tprint('INFO: Corp handoff waiting for ' + (targetRam+buffer).toFixed(2) + ' GB: ' + target + ', after current worker exit ' + room.toFixed(2) + ' GB available.');
        return false;
    }
    ns.tprint('INFO: Corp sequential handoff to ' + target);
    ns.spawn(target,{threads:1,spawnDelay:0,preventDuplicates:true},...args);
    return true; // for mocks only; live spawn terminates this script.
}
