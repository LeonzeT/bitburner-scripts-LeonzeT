// Shared by the manager and batcher. Pure functions also run under Node.
export function position(row, now = Date.now()) {
    if (!row || !Number.isFinite(row.asOf) || now < row.asOf || now - row.asOf > 30000 ||
        row.liquidating || row.mock || !(row.price > 0)) return 0;
    const shares = row.sharesLong - row.sharesShort;
    return Number.isFinite(shares * row.price) ? shares * row.price : 0;
}

// Score integer thread counts, including the old defaults and small breakpoints.
// GB is occupied until completion, including the launch buffer and final gap.
export function choices({ pct, weakenTime, period, delta, growth, minSec, weaken, ram, fixed }) {
    if (!(pct > 0 && pct < 1 && weaken > 0 && growth > 0 && weakenTime > 0 &&
        ram.hack > 0 && ram.grow > 0 && ram.weaken > 0)) return [];
    const rate = Math.log1p(Math.min(.0035, .03 / Math.max(1, minSec))) * growth / 100;
    const counts = new Set();
    if (fixed > 0) counts.add(Math.max(1, Math.floor(fixed / pct)));
    else {
        for (let n = 1; n <= 24 && n * pct <= Math.max(.5, pct); n++) counts.add(n);
        for (let i = 1; i <= 50; i++) counts.add(Math.max(1, Math.floor(i / 100 / pct)));
        counts.add(Math.max(1, Math.floor(.002 / pct)));
    }
    const duration = weakenTime + 1000 + 3 * delta;
    const limit = Math.max(1, Math.min(200, Math.floor(duration / period)));
    const rows = [];
    for (const h of counts) {
        const fraction = h * pct;
        if (fraction >= 1) continue;
        // Conservative one-core estimate. Preserve the existing growth safety margin.
        const g = Math.ceil(-Math.log1p(-fraction) * 1.2 / rate);
        const w1 = Math.ceil(h * .002 / weaken);
        const w2 = Math.ceil(g * .004 / weaken);
        const cost = ram.hack * h + ram.grow * g + ram.weaken * (w1 + w2);
        if (Number.isFinite(cost)) rows.push({ h, g, w1, w2, cost, fraction, limit, duration });
    }
    return rows;
}

// Ignore stranded RAM below one thread on small hosts. For larger servers
// the exact per-worker fit is checked during dispatch.
export function usable(gb, ram) {
    const unit = Math.max(ram.hack, ram.grow, ram.weaken);
    return gb < 64 && unit > 0 ? Math.floor(gb / unit) * unit : gb;
}

export function best(rows, capacity) {
    let pick = null;
    for (const row of rows) {
        const count = Math.min(row.limit, Math.floor((capacity + 1e-8) / row.cost));
        if (count < 1) continue;
        const rate = row.fraction * count * 1000 / row.duration;
        if (!pick || rate > pick.rate || (rate === pick.rate && count * row.cost < pick.count * pick.cost))
            pick = { ...row, count, rate };
    }
    return pick;
}

// Greedy marginal gain per whole execution host. Bundle small hosts when
// no individual host can unlock another batch. Never assign a host twice.
export function allocate(candidates, hosts, limit) {
    const slices = new Map(), capacities = new Map(), scores = new Map();
    const pool = hosts.filter(h => h.gb > 0).sort((a,b) => b.gb - a.gb);
    let bundle = [], gb = 0;
    for (const host of pool) {
        bundle.push(host.name);
        gb += host.gb;
        let winner, gain = 0;
        for (const c of candidates) {
            if (slices.size >= limit && !slices.has(c.host)) continue;
            const capacity = (capacities.get(c.host) || 0) + gb;
            const score = (best(c.rows, capacity)?.rate || 0) * c.value;
            const marginal = score - (scores.get(c.host) || 0);
            if (marginal > gain) {
                gain = marginal;
                winner = { host: c.host, capacity, score };
            }
        }
        if (!winner) continue;
        const t = winner.host;
        slices.set(t, [...(slices.get(t) || []), ...bundle]);
        capacities.set(t, winner.capacity);
        scores.set(t, winner.score);
        gb = 0;
        bundle = [];
    }
    return slices;
}
