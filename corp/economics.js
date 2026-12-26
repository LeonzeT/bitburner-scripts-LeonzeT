// Bitburner 3.0.2. No Netscript dependencies. Dollar amounts, seconds, fractions.
export function profile(node, live = {}, level = 1) {
    // Fallback when SF5 isn't available. Prefer the actual node over guessed defaults.
    const [v,s,d] = ({
        2:[1,.9,.9], 5:[.75,1,.75], 6:[.2,.9,.8], 7:[.2,.9,.8], 8:[0,0,0],
        9:[.5,.75,.8], 10:[.5,.9,.9], 11:[.1,.9,.9], 12:[1.02 ** -level,.8,.5],
        13:[.001,.4,.4], 14:[.4,.9,.8], 15:[.2,.4,.4]
    })[node] || [1,1,1];
    const value = live?.CorporationValuation ?? v;
    const soft = live?.CorporationSoftcap ?? s;
    const divisions = Math.floor(20 * (live?.CorporationDivisions ?? d));
    return {node, value, soft, divisions, expanded: value >= .75 && divisions >= 15};
}

export function readProfile(ns) {
    const reset = ns.getResetInfo();
    try {
        const data = JSON.parse(ns.read('/Temp/corp-policy.txt'));
        if (data.node === reset.currentNode && data.reset === reset.lastNodeReset)
            return profile(data.node, data.live, data.level);
    } catch { /* Manual launch without Autopilot. */ }
    return profile(reset.currentNode, {}, (reset.ownedSF?.get?.(12) ?? 0) + 1);
}

export const price = 150e9;
export function funding(p, {cash, income, protectedCash = 0, horizon = 86400, mode = 'auto',
    eligible = true, ram = true, blocked = false, alternative = 0}) {
    const seed = p.node === 3 && mode !== 'self';
    const wait = reason => ({reason, seed, reserve:0, launch:false});
    if (mode === 'off' || !eligible || p.soft < .15 || !p.value || p.divisions < 3) return wait('unavailable');
    if (!ram || blocked) return wait('higher priority or insufficient RAM');
    if (seed) return {reason:'seed',seed,reserve:0,launch:true};
    const spare = Math.max(0,cash - protectedCash);
    const gap = Math.max(0,price - spare);
    // Scenario assumption, not a measured prediction. After three funding rounds,
    // 30% ownership, 20% payout, no accounting unlocks, $100B/s operating profit.
    const dividends = payout(100e9, .2, .3, p.soft - .15);
    const bootstrap = 3600 / Math.sqrt(p.value);
    const payback = price / Math.max(1, dividends - alternative);
    const save = gap ? gap / Math.max(1,income) : 0;
    const fraction = save <= 600 ? 1 : save <= 3600 ? .7 : save <= 14400 ? .35 : .1;
    const eta = save / fraction + bootstrap + payback;
    if (mode !== 'self' && (eta > horizon || p.value < .15 || p.soft < .75))
        return {...wait('payback outside window'),eta,dividends};
    return {seed,reason: gap ? 'saving' : 'funded',launch: !gap,eta,dividends,
        fraction: mode === 'self' ? 1 : fraction, reserve: price};
}

export function payout(profit, rate, ownership, exponent) {
    return Math.max(0,profit * 10 * rate * ownership) ** exponent / 10;
}

export function cycleValue(p, funds, assetRate, facilities) {
    const raw = (10e9 + funds / 3 + Math.max(0,assetRate) * 315000) * 1.1 ** (facilities / 12);
    return Math.max(10e9,Math.floor(raw/1e6)*1e6)*p.value;
}

export const multiple = [0,.3,.7,.5,.3];
export function debt(p, round, corp, cap, seconds, projectedGain, facilities = 12) {
    // Bound the loss of cash plus its valuation penalty by the incremental
    // investment offer. Discount projections and require operating coverage.
    const profit = Math.max(0,corp.revenue - corp.expenses);
    const weight = multiple[round] * p.value * 1.1 ** (facilities / 12);
    const gain = projectedGain ?? profit * .1;
    const upside = .75 * Math.max(0,gain) * 315000 * weight / (1 + weight / 3);
    return Math.max(0,Math.min(cap,profit * seconds,upside)) || 0;
}

export function target(p, round, base, funds = 0) {
    // Minimum working capital estimates after settlement. Actual build costs
    // do not scale down with valuation.
    const buffer = [0,100e9,300e9,150e9,150e9][round];
    return Math.max(base * p.value,buffer - funds);
}

export function accept(api, round, minimum = 0) {
    const live = api.getInvestmentOffer();
    if (live.round > round) return true;
    if (live.round !== round || live.funds < minimum || !api.acceptInvestmentOffer()) return false;
    return api.getInvestmentOffer().round > round;
}

// 1M-share blocks bound price movement during a purchase. Buy one block at a time.
export function buyback(cash, reserve, quoted, issued, fraction) {
    const spare = Math.max(0,cash - Math.max(100e9, .35 * cash, reserve));
    return issued >= 1e6 && quoted > 0 && spare * fraction >= quoted * 1e6 ? 1e6 : 0;
}
