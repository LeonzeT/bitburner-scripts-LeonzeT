// Default to a progress-based run. Explicit positive cycle limits still work.
export async function main(ns) {
    ns.disableLog('ALL');
    if (!ns.args[0]) return;
    const refresh = ns.args[0] === '--queue';
    const initial = refresh ? JSON.parse(ns.read('/Temp/dnet-ram-queue.txt') || '{}') : {};
    const jobs = new Set(refresh ? initial.hosts : [ns.args[0]]);
    let last = initial.at || 0;
    while (jobs.size) {
        const next = [...jobs].map(host => ({host, gb: ns.dnet.getBlockedRam(host)}))
            .filter(job => job.gb > 0).sort((a,b) => a.gb - b.gb)[0];
        if (!next) break;
        jobs.delete(next.host);
        const pending = () => {
            if (!refresh) return false;
            try {
                const update = JSON.parse(ns.read('/Temp/dnet-ram-queue.txt') || '{}');
                if (!(update.at > last) || !Array.isArray(update.hosts)) return false;
                last = update.at;
                for (const host of update.hosts) if (host !== next.host) jobs.add(host);
                return [...jobs].some(h => {
                    const gb = ns.dnet.getBlockedRam(h);
                    return gb > 0 && gb < ns.dnet.getBlockedRam(next.host);
                });
            } catch { return false; }
        };
        if (await recover(ns, next.host, pending)) jobs.add(next.host);
    }
}

async function recover(ns, target, pending) {
    const limit = Number(ns.args[1]) > 0 ? Math.floor(Number(ns.args[1])) : Infinity;
    const start = Date.now();
    let freed = 0, cycles = 0, window = 0;
    const report = (remaining, done) => {
        if (ns.port.tryWrite(3, JSON.stringify({ t: done ? 'realloc_done' : 'ram',
            host: target, freed: window, remaining, cycles, elapsed: Date.now() - start }))) window = 0;
    };
    for (; cycles < limit;) {
        const before = ns.dnet.getBlockedRam(target);
        if (!(before > 0)) break;
        const result = await ns.dnet.memoryReallocation(target);
        if (!result.success) break;
        const left = ns.dnet.getBlockedRam(target);
        const gain = Math.round((before - left) * 100) / 100;
        if (!(gain > 0)) break;
        cycles++;
        window += gain;
        freed += gain;
        if (left === 0 || cycles % 10 === 0 || cycles === limit) report(left, left === 0);
        if (!left) break;
        if (cycles % 10 === 0 && pending()) return true;
    }
    if (window > 0) report(ns.dnet.getBlockedRam(target), false);
    ns.print('Observed ' + freed.toFixed(2) + ' GB freed in ' + cycles + ' operations on ' + target);
}
