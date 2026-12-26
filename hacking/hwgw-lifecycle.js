// Process identity is based on the registered script path and FIRST argument.
// Bitburner may report the same filename with or without a leading slash.
export const scriptKey = path => String(path ?? '').replace(/^\/+/, '');
export const sameScript = (a,b) => !!scriptKey(a) && scriptKey(a) === scriptKey(b);

export function targetProcesses(processes, paths, target = undefined) {
    const groups = new Map();
    for (const p of processes) {
        const isBatcher = sameScript(p.filename, paths.batcher);
        const isPrep = sameScript(p.filename, paths.prep);
        const t = p.args?.[0];
        if ((!isBatcher && !isPrep) || typeof t !== 'string' || !t || (target !== undefined && t !== target)) continue;
        const row = groups.get(t) ?? { batchers: [], preps: [] };
        (isBatcher ? row.batchers : row.preps).push(p);
        groups.set(t,row);
    }
    return groups;
}

export function runningTargetControllers(ns, paths, target) {
    return targetProcesses(ns.ps('home'), paths, target).get(target) ?? { batchers: [], preps: [] };
}

// If a previous owner crashed, its H/G/W jobs have no owner. Stop just
// the relevant role(s) on that target before re-prepping; never kill
// unrelated scripts or use args.includes(target), which can match flags.
export function stopTargetWorkers(ns, paths, target, hosts, kind = 'all') {
    let count = 0, pending = false;
    for (const host of new Set(['home',...hosts])) {
        for (const p of ns.ps(host)) {
            const prepRole = p.args?.[3] === 'PREP';
            if (!paths.workers.some(file => sameScript(p.filename,file)) || p.args?.[0] !== target ||
                (kind === 'prep' && !prepRole) || (kind === 'batch' && prepRole)) continue;
            if (ns.kill(p.pid)) count++;
            if (ns.isRunning(p.pid)) pending = true;
        }
    }
    return {count,pending};
}

// A duplicate legacy target has ambiguous outstanding workers. Quiesce the
// controllers FIRST, then exactly this target's workers; don't preserve one
// controller with unknown in-flight jobs from another. A healthy singleton
// is never passed here merely because the manager itself restarted.
export function quiesceTarget(ns, paths, target, hosts) {
    const group = runningTargetControllers(ns,paths,target);
    let count = 0;
    for (const p of [...group.batchers,...group.preps])
        if (ns.kill(p.pid)) count++;
    const surviving = runningTargetControllers(ns,paths,target);
    if (surviving.batchers.length || surviving.preps.length)
        return {count,pending:true};
    const workers = stopTargetWorkers(ns,paths,target,hosts);
    if (!workers.pending) ns.write(`/Temp/hwgw-prep-${target}.txt`,'','w');
    return {count:count+workers.count,pending:workers.pending};
}

// Reconcile rather than rely on stale PID maps. At startup (targets=null)
// adopt all existing home controllers. Subsequently reconcile only the
// manager's selected targets, plus targets already quarantined for cleanup.
// Other targets can be independently controlled by the user.
export function reconcileTargetControllers(ns, paths, targets, state, now, getHosts, log = () => {}) {
    const groups = targetProcesses(ns.ps('home'),paths);
    const requested = targets === null ? [...groups.keys()] : [...targets];
    const inspect = new Set([...requested,...state.quarantined]);
    const wanted = new Set(requested);
    const blocked = new Set();
    for (const target of inspect) {
        let group = groups.get(target) ?? {batchers:[],preps:[]};
        const oldBatcher = state.batchers.get(target)?.pid;
        const oldPrep = state.preps.get(target);
        if (group.batchers.length > 1 || group.preps.length > 1 || state.quarantined.has(target)) {
            const out = quiesceTarget(ns,paths,target,getHosts());
            if (out.count) log(`Quiesced ${out.count} HWGW process(es) for "${target}" (duplicate/orphan recovery).`);
            state.batchers.delete(target);
            state.preps.delete(target);
            if (out.pending) {
                state.quarantined.add(target);
                blocked.add(target);
                continue;
            }
            state.quarantined.delete(target);
            group = {batchers:[],preps:[]};
        } else {
            // A known dead controller can leave its workers running. If a
            // different live controller has already been adopted, its jobs
            // can't be distinguished from previous jobs, so don't sweep them.
            if (oldBatcher && group.batchers.length === 0) {
                const out = stopTargetWorkers(ns,paths,target,getHosts(),'batch');
                if (out.pending) blocked.add(target);
                if (out.count) log(`Stopped ${out.count} orphaned batch worker(s) for "${target}".`);
            }
            if (oldPrep && group.preps.length === 0) {
                const out = stopTargetWorkers(ns,paths,target,getHosts(),'prep');
                if (out.pending) blocked.add(target);
                if (out.count) log(`Stopped ${out.count} orphaned prep worker(s) for "${target}".`);
            }
            if (blocked.has(target)) {
                state.quarantined.add(target);
                continue;
            }
        }
        if (!wanted.has(target)) {
            state.batchers.delete(target);
            state.preps.delete(target);
            continue;
        }
        const b = group.batchers[0], p = group.preps[0];
        if (b) {
            const prior = state.batchers.get(target);
            state.batchers.set(target,prior?.pid === b.pid
                ? {...prior,lastSeenAlive:now}
                : {pid:b.pid,startTime:now,lastSeenAlive:now});
        } else state.batchers.delete(target);
        if (p) state.preps.set(target,p.pid);
        else state.preps.delete(target);
    }
    return {targets:requested,blocked};
}

// A prep process may have crashed while remote prep workers are still alive.
// Use the actual target slice (plus global pool and home) to avoid overlapping
// a new prep/batch with those workers. Manager reconciliation sweeps known
// orphans across the network; standalone batchers can safely wait instead.
function prepJobsRemain(ns, paths, target) {
    const hosts = new Set(['home']);
    for (const file of [`/Temp/hwgw-exec-hosts-${target}.txt`,'/Temp/hwgw-exec-hosts.txt']) {
        try {
            const names = JSON.parse(ns.read(file) || '[]');
            if (Array.isArray(names)) for (const name of names) if (typeof name === 'string') hosts.add(name);
        } catch { /* malformed file, retain known hosts */ }
    }
    for (const host of hosts) {
        if (!ns.serverExists(host)) continue;
        if (ns.ps(host).some(p => paths.workers.some(file=>sameScript(p.filename,file)) &&
            p.args?.[0] === target && p.args?.[3] === 'PREP')) return true;
    }
    return false;
}

// Single prep coordinator used by a batcher. Unlike the prior dual temp
// script checks, direct process inspection is authoritative and synchronous:
// no stale result files, no "check could not fit in RAM" = absent mistake,
// no clearing an active prep's signal. A 0.2 GB controller-only ps cost is
// much smaller than the transient checks or duplicate prep jobs it replaces.
export async function ensureTargetPrepped(ns,paths,target,reserveRam,log=()=>{},error=()=>{},detail=()=>{},
    {timeoutMs=30*60*1000,pollMs=1000,maxLaunchFailures=3}={}) {
    const signalFile=`/Temp/hwgw-prep-${target}.txt`;
    const alreadyPrepped=()=>{
        const min=ns.getServerMinSecurityLevel(target),max=ns.getServerMaxMoney(target);
        return min>0 && max>0 && ns.getServerSecurityLevel(target)<=min*1.01 && ns.getServerMoneyAvailable(target)>=max*.99;
    };
    const start=Date.now();
    let waited=false, launchFailures=0, launchPending=0;
    while (Date.now()-start < timeoutMs) {
        const {preps}=runningTargetControllers(ns,paths,target);
        // Existing or just-spawned prep may have work landing after the server
        // is momentarily at its threshold. Wait for the process AND its jobs.
        if (preps.length || (launchPending && ns.isRunning(launchPending)) || prepJobsRemain(ns,paths,target)) {
            waited=true;
            await ns.sleep(pollMs);
            continue;
        }
        if (alreadyPrepped()) {
            if (waited) log(`Prep complete for "${target}".`);
            else detail(`"${target}" is already prepped. Skipping prep.`);
            return true;
        }
        if (waited) {
            const signal=ns.read(signalFile);
            if (signal.startsWith('FAILED:')) {
                error(`Prep failed for "${target}": ${signal.slice(7)||'unknown'}`);
                return false;
            }
        }
        // Verify absence again immediately before the launch. All these NS
        // calls are synchronous, so another game script cannot interleave.
        if (runningTargetControllers(ns,paths,target).preps.length) {
            waited=true;
            await ns.sleep(pollMs);
            continue;
        }
        ns.write(signalFile,'','w');
        const pid=ns.exec(paths.prep,'home',{threads:1,preventDuplicates:true},
            target,'--reserve',reserveRam,'--quiet','--for-batcher',ns.pid);
        if (pid) {
            waited=true;launchPending=pid;launchFailures=0;
            detail(`Launched prep for "${target}" (PID ${pid}).`);
        } else if (++launchFailures>=maxLaunchFailures) {
            error(`Unable to launch prep for "${target}" (insufficient RAM?).`);
            return false;
        }
        await ns.sleep(pollMs);
    }
    error(`Prep for "${target}" timed out after ${Math.round(timeoutMs/60000)} minutes.`);
    return false;
}

export function matchesBatchSettings(args,{reserveRam,period,delta,hackPercent}) {
    const value=(key,fallback)=>{
        const i=args.indexOf('--'+key);
        if(i>=0)return Number(args[i+1]);
        const joined=args.find(a=>typeof a==='string'&&a.startsWith('--'+key+'='));
        return joined===undefined?fallback:Number(joined.slice(key.length+3));
    };
    const d=Math.max(10,value('delta',50));
    const r=value('reserve',32);
    return (r<0?32:r)===reserveRam && d===delta &&
        Math.max(4*d,value('period',200))===period &&
        value('hack-percent',0)===hackPercent;
}
