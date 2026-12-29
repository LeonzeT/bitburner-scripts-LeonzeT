import { readR2Sweep, R2_SWEEP_DEFAULTS } from '/corp/r2-sweep-profile.js';
const DIV_TOBACCO = 'Tobacco';
const HQ_CITY = 'Sector-12';

/** @param {NS} ns */
export async function main(ns) {
    ns.disableLog('ALL');
    const c = ns.corporation;
    try {
        if (!c?.hasCorporation?.() || !c.hasCorporation()) return;
    } catch {
        return;
    }

    try {
        const corp = c.getCorporation();
        if (!corp?.divisions?.includes(DIV_TOBACCO)) return;
    } catch {
        return;
    }

    let division;
    try {
        division = c.getDivision(DIV_TOBACCO);
    } catch {
        return;
    }

    const products = Array.isArray(division?.products) ? division.products : [];
    if (products.length <= 0) return;

    let hasTa2 = false;
    let hasTa1 = false;
    try { hasTa2 = c.hasResearched(DIV_TOBACCO, 'Market-TA.II'); } catch { }
    try { hasTa1 = hasTa2 || c.hasResearched(DIV_TOBACCO, 'Market-TA.I'); } catch { }

    const round2Feedback = String(ns.read('corp-setup-phase.txt')).trim() === '4' && !hasTa1 && !hasTa2;
    const sweep = round2Feedback ? readR2Sweep(ns) : R2_SWEEP_DEFAULTS;
    for (const productName of products) {
        try {
            const product = c.getProduct(DIV_TOBACCO, HQ_CITY, productName);
            if (Number(product?.developmentProgress ?? 0) < 100) continue;
            if (hasTa2) c.setProductMarketTA2(DIV_TOBACCO, productName, true);
            else if (hasTa1) c.setProductMarketTA1(DIV_TOBACCO, productName, true);
            for (const city of division.cities ?? []) {
                if (!round2Feedback) {
                    c.sellProduct(DIV_TOBACCO, city, productName, 'MAX', 'MP', true);
                    continue;
                }
                // Native market markup is not directly exposed. Use actual sale
                // realization and inventory feedback at the existing worker cadence,
                // independent per city. Never change TA or other phases.
                const p = c.getProduct(DIV_TOBACCO, city, productName);
                const old = /^MP\*([0-9]+(?:\.[0-9]+)?)$/.exec(String(p.desiredSellPrice ?? ''));
                const prior = old ? Math.max(1, Math.min(sweep.priceMax, Number(old[1]))) : 1;
                const production = Number(p.productionAmount), sold = Number(p.actualSellAmount), stored = Number(p.stored);
                let next = prior;
                if ([production,sold,stored].every(Number.isFinite) && production > 0) {
                    if (sold >= production * .98 && stored <= production * 10 * 1.10)
                        next = Math.min(sweep.priceMax, prior * sweep.priceUp);
                    else if (sold < production * .90 && stored > production * 10 * .5)
                        next = Math.max(1, prior * sweep.priceDown);
                }
                const price = next <= 1.00001 ? 'MP' : 'MP*' + next.toFixed(5);
                c.sellProduct(DIV_TOBACCO, city, productName, 'MAX', price, false);
                if (Math.abs(next-prior) > .00001)
                    ns.print('INFO: product feedback price '+JSON.stringify({product:productName,city,prior,next,production,sold,stored,...(sweep.explicit?{profile:sweep.name}: {})}));
            }
        } catch { }
    }
}
