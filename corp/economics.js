import { buildFundingForecast } from './funding-forecast.js';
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
// Two adjacent 90-second windows. Median filters individual windfalls and purchases.
export function trend(samples) {
    const median = a => [...a].sort((a,b)=>a-b)[Math.floor(a.length/2)] || 0;
    const income = Math.max(0,median(samples.slice(-3)));
    const prior = median(samples.slice(-6,-3));
    const growth = samples.length >= 6 && prior > 0 && income > 0
        ? Math.max(-1,Math.min(1,Math.log2(income/prior)*300/90)) : 0;
    return {income,growth};
}

// A single plausible purchase, never a permanent subtraction from dividend income.
export function opportunity(data, fleet, now, reset, income, horizon) {
    const fresh = t => t >= reset && t <= now && now-t < 300000;
    if (!fresh(data?.timestamp) || !fresh(fleet?.timestamp)) return null;
    let best = null;
    for (const [gb,raw] of Object.entries(data.gains || {})) {
        const cost = fleet.costs[gb];
        // Realization discount and a cap until measured income catches up.
        const gain = Math.min(raw*.5,income);
        if (!(cost > 0 && cost <= price && gain > 0 && cost/gain < horizon)) continue;
        if (!best || gain*horizon-cost > best.gain*horizon-best.cost)
            best = {gb:Number(gb),cost,gain,raw};
    }
    return best;
}

export function funding(p, {cash, income=0, protectedCash=0, horizon=86400, mode='auto',
    eligible=true, ram=true, blocked=false, host=null, growth=0, saved=0, ramDrag=0}) {
    const seed = p.node === 3 && mode !== 'self';
    const wait = reason => ({reason, seed, reserve:0, launch:false, eta:null});
    if (mode === 'off' || !eligible || p.soft < .15 || !p.value || p.divisions < 3) return wait('unavailable');
    if (!ram || blocked) return wait('higher priority or insufficient RAM');
    if (seed) return {reason:'seed',seed,reserve:0,launch:true};
    const spare = cash-protectedCash;
    if (mode === 'self') return {seed,reason:'manual self-funding',launch:spare>=price,fraction:1,reserve:price};
    if (!(horizon>0)) return wait('no planning time');
    // Extrapolate at most ten minutes, then hold income flat. Replan each sample.
    const k = growth*Math.LN2/300;
    function earned(t) {
        const u = Math.min(t,600);
        return income*((k ? Math.expm1(k*u)/k : u) + (t-u)*Math.exp(k*u));
    }
    function when(amount, start=Infinity, gain=0) {
        if (amount<=0) return 0;
        const available = t => earned(t)+Math.max(0,t-start)*gain;
        if (available(horizon)<amount) return Infinity;
        let lo=0,hi=horizon;
        for(let i=0;i<32;i++) {
            const mid=(lo+hi)/2;
            if (available(mid)>=amount) hi=mid;
            else lo=mid;
        }
        return hi;
    }
    const cost=host?.cost || 0, gain=host?.gain || 0;
    const forecast=buildFundingForecast(p,{seed:false});
    const distributions=forecast.distribution;
    // Estimated opportunity loss from home worker RAM displacement. This is
    // sensitivity input, not a precise hacking-RAM/fleet accounting claim.
    const drag=Math.max(0,Math.min(.75,Number(ramDrag)||0));
    const first=when(cost-spare);
    const plans=[];
    for (const [strategy,fraction] of [['hacking',0],['corp-first',1],['split',.35],['host-first',0]]) {
        const initial=Math.max(0,Math.min(saved,spare),spare*fraction);
        const hostAt = !host ? Infinity : fraction===0 ? first :
            when(Math.min(price+cost-spare, fraction===1 ? Infinity : (cost-spare+initial)/(1-fraction)));
        const launchAt = strategy==='hacking' ? Infinity : !host || fraction===1 ? when(price-spare) :
            when(price+cost-spare,hostAt,gain);
        const displaced=t=>launchAt<=t?drag*Math.max(0,earned(t)-earned(launchAt)
            + Math.max(0,t-Math.max(launchAt,hostAt))*gain):0;
        const value = t => (hostAt<=t ? (t-hostAt)*gain-cost : 0)
            + (launchAt<=t ? distributions(t-launchAt)-price-displaced(t) : 0);
        plans.push({strategy,fraction,hostAt,launchAt,value});
    }
    const baseline=plans[0].value;
    const best=plans.reduce((a,b)=>b.value(horizon)>a.value(horizon) ? b : a);
    const checkpoints={};
    for (const t of new Set([3600,10800,21600,43200,86400,horizon])) {
        if (t>horizon) continue;
        checkpoints[t]=Object.fromEntries(plans.map(x=>[x.strategy,Math.round(x.value(t)-baseline(t))]));
    }
    const bestCorp=plans.filter(x=>x.strategy!=="hacking").reduce((a,b)=>b.value(horizon)>a.value(horizon)?b:a);
    const projectedAge=Number.isFinite(bestCorp.launchAt)?Math.max(0,horizon-bestCorp.launchAt):0;
    const info={strategy:best.strategy,dividends:projectedAge>10?(distributions(projectedAge)-distributions(projectedAge-10))/10:0,
        checkpoints,growth,host,ramDrag:drag,forecast:{version:forecast.version,
            validatedNode:forecast.validatedNode,selfFunded:true,ownership:forecast.ownership,
            timeScale:forecast.timeScale,incomeScale:forecast.incomeScale,
            privateSeconds:forecast.privateSeconds,observedPublicSeconds:forecast.observedPublicSeconds,
            projectedAge,projectedPayoutRange:forecast.range(projectedAge),
            netAdvantage:Math.round(bestCorp.value(horizon)-baseline(horizon))},
        launchSeconds:Number.isFinite(best.launchAt)?best.launchAt:null};
    if (best===plans[0]) return {...wait('no projected advantage within window'),...info};
    // Earliest sustained crossover on a 15-minute grid; private cash
    // opportunity and host purchase can introduce discontinuities.
    let hi=horizon,lo=Math.max(0,horizon-900);
    while(lo>0 && best.value(lo)>baseline(lo)){hi=lo;lo=Math.max(0,lo-900);}
    for(let i=0;i<24;i++) {
        const mid=(lo+hi)/2;
        if(best.value(mid)>baseline(mid))hi=mid;else lo=mid;
    }
    const eta=Math.ceil(hi);
    if (best.strategy==='host-first' && spare<price+cost)
        return {...wait('prioritize server'),...info,eta};
    // A distant forecast should not lock the entire early-game budget.
    // Reassess as liquid cash and observed earnings rise.
    const fraction = Math.min(best.fraction,best.launchAt>3600 ? .1 : best.launchAt>600 ? .35 : 1);
    const launch=spare>=price && (best.strategy!=='split' || spare>=price+cost);
    return {...info,seed,reason:launch?'funded':'saving',launch,eta,
        fraction,reserve:price};
}

export function payout(profit, rate, ownership, exponent) {
    const gross=Math.max(0,profit*10*rate*ownership);
    return gross>0?gross**exponent/10:0;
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

// Private rounds can repay material orders from investment proceeds. Limit
// later spikes to 10% of a real offer and preserve post-settlement capital.
export function privateLimit(p, round, offer, cap) {
    if (!(p.value > 0) || offer.round !== round) return 0;
    if (round === 1) return Math.min(cap, Math.max(0,435e9*p.value-100e9));
    if (![2,3,4].includes(round) || !(offer.funds>0)) return 0;
    const buffer = round === 2 ? 300e9 : 150e9;
    // Extra ceiling only for well-backed spikes. This limits debt, never sets
    // order quantities. Actual targets still come from warehouse capacity.
    const extraRoom = Math.min(round===2 ? 100e9 : 400e9,offer.funds*.02);
    return Math.max(0,Math.min(Math.max(cap,extraRoom),offer.funds*.1,offer.funds-buffer));
}

// Candidate asset rates are scenario inputs. The game averages ten cycle values.
export function settlement(p,round,funds,rates,facilities) {
    const valuation = rates.reduce((sum,r)=>sum+cycleValue(p,funds,r,facilities),0)/rates.length;
    const offer = multiple[round]*valuation;
    return {valuation,offer,net:funds+offer};
}
