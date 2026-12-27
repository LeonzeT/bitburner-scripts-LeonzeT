const CITIES = ['Aevum', 'Chongqing', 'Sector-12', 'New Tokyo', 'Ishima', 'Volhaven'];

const CORP_TEA_COST = 500e3;
const CORP_MORALE_PARTY_SPEND_MIN = 100e3;
const CORP_MORALE_PARTY_SPEND_MAX = 250e3;
const CORP_MORALE_UPKEEP_MIN_FUNDS = 50e6;
const CORP_MORALE_UPKEEP_RESERVE_SECS = 60;
const CORP_MORALE_THRESHOLD = 98;
const CORP_ENERGY_THRESHOLD = 98;
const CORP_MORALE_ACTION_COOLDOWN_MS = 30_000;
const CORP_SPIKE_ENERGY_THRESHOLD = 45;
const CORP_SPIKE_MORALE_THRESHOLD = 55;

const LOG_FILE = '/Temp/corp-workers.log.txt';
const STATE_FILE = '/Temp/corp-morale-state.txt';
const SNAPSHOT_FILE = '/Temp/corp-morale-last.txt';

function parseOptions(args) {
    const opts = {
        phase: 0,
        source: '',
        spike: false,
        cycleUpkeep: false,
        divs: [],
    };
    for (let i = 0; i < args.length; i++) {
        const arg = String(args[i]);
        if (arg === '--phase' && i + 1 < args.length) {
            opts.phase = Number(args[++i]) || 0;
        } else if (arg === '--source' && i + 1 < args.length) {
            opts.source = String(args[++i]);
        } else if (arg === '--cycle-upkeep') {
            opts.cycleUpkeep = true;
        } else if (arg === '--spike') {
            opts.spike = true;
        } else if (arg === '--div' && i + 1 < args.length) {
            opts.divs.push(String(args[++i]));
        }
    }
    return opts;
}

function appendWorkerLog(ns, worker, message) {
    try {
        const stamp = new Date().toISOString();
        ns.write(LOG_FILE, `${stamp} [${worker}] ${message}\n`, 'a');
    } catch { }
}

function readJson(ns, path, fallback) {
    try {
        const raw = String(ns.read(path) ?? '').trim();
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

function writeJson(ns, path, payload) {
    try {
        ns.write(path, JSON.stringify(payload), 'w');
    } catch { }
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function getOfficeSpendKey(div, city) {
    return `${div}::${city}`;
}

function getMoraleUpkeepFloor(c) {
    const corp = c.getCorporation();
    const funds = Math.max(0, Number(corp?.funds ?? 0));
    const revenue = Math.max(0, Number(corp?.revenue ?? 0));
    const expenses = Math.max(0, Number(corp?.expenses ?? 0));
    const profit = revenue - expenses;
    const raw = Math.max(
        CORP_MORALE_UPKEEP_MIN_FUNDS,
        expenses * CORP_MORALE_UPKEEP_RESERVE_SECS,
    );
    const profitBudget = profit > 0
        ? Math.max(CORP_TEA_COST * 2, profit)
        : CORP_TEA_COST * 2;
    return Math.min(raw, Math.max(0, funds - profitBudget));
}

// Phase 4 dispatches after an actual START, not wall-clock throttling.
// Native prices are PER employee; use a budget for the whole game cycle.
// Keep at least 60 seconds' operating expenses and cap upkeep by profit,
// with a small bounded recovery allocation for productive crisis offices.
export function planCycleUpkeep(offices, funds, revenue, expenses, {recoverAll=false, recoveryThreshold=75}={}) {
    const profit = Math.max(0, revenue - expenses);
    const floor = Math.max(50e6, expenses * 60);
    const critical = offices.some(o => (recoverAll || o.div === 'Agriculture') && o.n >= 9 && (o.energy < (o.maxEnergy??100)-(100-recoveryThreshold) || o.morale < (o.maxMorale??100)-(100-recoveryThreshold)));
    const budget = Math.max(0, Math.min(funds - floor,
        profit * 10 * .70 + (critical ? Math.max(0, funds) * .005 : 0)));
    const actions = [];
    // Prioritize marginal productivity recovery per dollar, weighting
    // Agriculture as the current operating-income engine and then HQs.
    for (const o of offices) {
        if (!Number.isFinite(o.n) || o.n < 9) continue;
        const weight = o.div === 'Agriculture' ? 2 : o.city === 'Sector-12' ? 1.25 : 1;
        const maxEnergy=o.maxEnergy??100, maxMorale=o.maxMorale??100;
        if (!o.autoTea && o.energy < maxEnergy-2) actions.push({
            ...o, type:'tea', cost:CORP_TEA_COST * o.n,
            score:weight * Math.min(2, maxEnergy-o.energy)/Math.max(1,o.energy)/(CORP_TEA_COST * o.n)
        });
        if (!o.autoParty && o.morale < maxMorale-2) {
            // A small party gives multiplicative and flat recovery.
            // Near cap, reduce spending instead of wasting a full party.
            const unit = Math.max(100e3, Math.min(o.morale < 75 ? 500e3 : 250e3,
                (maxMorale-o.morale)*10e6/(Math.max(1,o.morale)+10)));
            const gain = Math.min(maxMorale-o.morale, (o.morale+10)*unit/10e6);
            actions.push({...o,type:'party', unit, cost:unit*o.n,
                score:weight*gain/Math.max(1,o.morale)/(unit*o.n)});
        }
    }
    actions.sort((a,b)=>b.score-a.score || a.div.localeCompare(b.div) || a.city.localeCompare(b.city));
    let remaining=budget;
    return {budget,floor,actions:actions.filter(a=>{
        if(a.cost>remaining)return false;
        remaining-=a.cost;return true;
    })};
}
export async function main(ns) {
    const opts = parseOptions(ns.args);
    const c = ns.corporation;
    try {
        if (!c?.hasCorporation?.()) return;
        const corp = c.getCorporation();
        const availableDivs = new Set(Array.isArray(corp?.divisions) ? corp.divisions : []);
        const divs = opts.divs.filter((div) => availableDivs.has(div));
        if (!divs.length) {
            writeJson(ns, SNAPSHOT_FILE, {
                time: Date.now(),
                source: opts.source,
                phase: opts.phase,
                spike: opts.spike,
                tea: 0,
                party: 0,
            });
            return;
        }

        if (opts.cycleUpkeep && !opts.spike) {
            const offices = [];
            for (const div of divs) for (const city of CITIES) {
                try {
                    const o = c.getOffice(div, city);
                    offices.push({div,city,n:Number(o.numEmployees),energy:Number(o.avgEnergy),
                        morale:Number(o.avgMorale),autoTea: o.autoTea,autoParty:o.autoParty});
                } catch { }
            }
            const plan = planCycleUpkeep(offices, Number(corp.funds), Number(corp.revenue), Number(corp.expenses));
            let tea = 0, party = 0;
            for (const a of plan.actions) {
                if (Number(c.getCorporation().funds)-a.cost<plan.floor) continue;
                try {
                    if (a.type==='tea' && c.buyTea(a.div,a.city)) tea+=a.cost;
                    else if (a.type==='party' && c.throwParty(a.div,a.city,a.unit)>0) party+=a.cost;
                } catch { }
            }
            writeJson(ns,SNAPSHOT_FILE,{time:Date.now(),source:opts.source,phase:opts.phase,
                spike:false,cycleUpkeep:true,tea,party,budget:plan.budget,
                agriMorale:offices.filter(o=>o.div==='Agriculture').map(o=>[o.city,o.morale,o.energy])});
            return;
        }
        const state = readJson(ns, STATE_FILE, {
            teaCooldownByOffice: {},
            partyCooldownByOffice: {},
        });
        const teaCooldownByOffice = state?.teaCooldownByOffice && typeof state.teaCooldownByOffice === 'object'
            ? state.teaCooldownByOffice
            : {};
        const partyCooldownByOffice = state?.partyCooldownByOffice && typeof state.partyCooldownByOffice === 'object'
            ? state.partyCooldownByOffice
            : {};
        const now = Date.now();
        const upkeepFloor = opts.spike ? Number.NEGATIVE_INFINITY : getMoraleUpkeepFloor(c);
        let teaSpend = 0;
        let partySpend = 0;

        for (const div of divs) {
            for (const city of CITIES) {
                try {
                    const office = c.getOffice(div, city);
                    if (Number(office?.numEmployees ?? 0) < 9) continue;
                    const key = getOfficeSpendKey(div, city);
                    const teaCooldown = Number(teaCooldownByOffice[key] ?? 0);
                    const partyCooldown = Number(partyCooldownByOffice[key] ?? 0);
                    if (opts.spike) {
                        if (Number(office?.avgEnergy ?? 100) < CORP_SPIKE_ENERGY_THRESHOLD && now >= teaCooldown) {
                            try {
                                c.buyTea(div, city);
                                teaCooldownByOffice[key] = now + CORP_MORALE_ACTION_COOLDOWN_MS;
                                teaSpend += CORP_TEA_COST;
                            } catch { }
                        }
                        const moraleGap = Math.max(0, CORP_SPIKE_MORALE_THRESHOLD - Number(office?.avgMorale ?? 100));
                        if (moraleGap > 0 && now >= partyCooldown) {
                            try {
                                c.throwParty(div, city, CORP_MORALE_PARTY_SPEND_MIN);
                                partyCooldownByOffice[key] = now + CORP_MORALE_ACTION_COOLDOWN_MS;
                                partySpend += CORP_MORALE_PARTY_SPEND_MIN;
                            } catch { }
                        }
                        continue;
                    }

                    if (
                        Number(office?.avgEnergy ?? 100) < CORP_ENERGY_THRESHOLD
                        && now >= teaCooldown
                        && Number(c.getCorporation().funds ?? 0) - CORP_TEA_COST >= upkeepFloor
                    ) {
                        try {
                            c.buyTea(div, city);
                            teaCooldownByOffice[key] = now + CORP_MORALE_ACTION_COOLDOWN_MS;
                            teaSpend += CORP_TEA_COST;
                        } catch { }
                    }
                    const moraleGap = Math.max(0, CORP_MORALE_THRESHOLD - Number(office?.avgMorale ?? 100));
                    if (moraleGap <= 0 || now < partyCooldown) continue;
                    const spend = clamp(
                        Math.round(Number(office?.numEmployees ?? 0) * moraleGap * 15e3),
                        CORP_MORALE_PARTY_SPEND_MIN,
                        CORP_MORALE_PARTY_SPEND_MAX,
                    );
                    if (Number(c.getCorporation().funds ?? 0) - spend < upkeepFloor) continue;
                    try {
                        c.throwParty(div, city, spend);
                        partyCooldownByOffice[key] = now + CORP_MORALE_ACTION_COOLDOWN_MS;
                        partySpend += spend;
                    } catch { }
                } catch { }
            }
        }

        writeJson(ns, STATE_FILE, {
            teaCooldownByOffice,
            partyCooldownByOffice,
        });
        writeJson(ns, SNAPSHOT_FILE, {
            time: now,
            source: opts.source,
            phase: opts.phase,
            spike: opts.spike,
            tea: teaSpend,
            party: partySpend,
        });
    } catch (error) {
        appendWorkerLog(ns, 'corp-morale-worker', `fatal: ${error?.stack ?? error?.message ?? error}`);
        writeJson(ns, SNAPSHOT_FILE, {
            time: Date.now(),
            source: opts.source,
            phase: opts.phase,
            spike: opts.spike,
            tea: 0,
            party: 0,
            error: String(error?.message ?? error),
        });
    }
}
