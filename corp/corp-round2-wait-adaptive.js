import { readProfile, privateLimit, target as offerGoal, accept as confirmOffer } from '/corp/economics.js';
/**
* Corporation round-2 bootstrap.
*
* Handles phase 4 only:
* - manage the round-2 valuation wait
* - scale the corp through the late private stage and accept round 2
*
* When round 2 is done, this script writes phase 5 and chains back to
* /corp/corp-setup.js.
*
* @param {NS} ns
*/
import { formatMoney } from '/helpers.js';
import { PRIVATE_STAGE_TARGETS, PRIVATE_STAGE_STRETCH_TARGETS, clamp, formatEta, estimateFundsWaitSeconds, combineRelativeGains, getPrivateOfferThreshold, optimalBoosts, parseOptions, getBoostConfig, getRequiredMaterialsConfig, makeMaterialHelpers, makeCorpHelpers, } from '/corp/corp-optimizer-shared.js';
import { makeWarehouseReliefFunctions } from '/corp/corp-warehouse-relief.js';
import { COMMON as C, ROUND2_WAIT_CONSTANTS as R2W} from '/corp/corp-constants.js';
import { r2PriorityWeight } from '/corp/r2-adaptive-policy.js';
function resolveRuntimePath(ns, key, fallbackFile) {
    try {
        const p = JSON.parse(ns.read('/script-paths.json') || '{}');
        if (typeof p[key] === 'string' && p[key].length > 0)
            return p[key];
    }
    catch { }
    return `corp/${fallbackFile}`;
}
export async function main(ns, sweep = null) {
    if (!sweep) return; // Only the stable entrypoint may select the strategy.
    const opts = parseOptions(ns, R2W.argsSchema, R2W.ARG_ALIASES);
    ns.disableLog('ALL');
    ns.clearLog();
    ns.ui.openTail();
    const CORP_PRICE_WORKER = '/corp/corp-price-worker-adaptive.js';
    const CORP_RESEARCH_WORKER = resolveRuntimePath(ns, 'corp-research-worker', 'corp-research-worker.js');
    const CORP_MORALE_WORKER = resolveRuntimePath(ns, 'corp-morale-worker', 'corp-morale-worker.js');
    const CORP_DEBUG_WORKER = resolveRuntimePath(ns, 'corp-debug-worker', 'corp-debug-worker.js');
    const CORP_PRODUCT_WORKER = resolveRuntimePath(ns, 'corp-product-worker', 'corp-product-worker.js');
    const WORKER_SOURCE = `${ns.getScriptName()}#${Date.now()}`;
    const CORP_MORALE_SNAPSHOT_FILE = '/Temp/corp-morale-last.txt';
    const CORP_PRODUCT_SNAPSHOT_FILE = '/Temp/corp-product-last.txt';
    const CORP_RESEARCH_SNAPSHOT_FILE = '/Temp/corp-research-last.txt';
    const CORP_PRICE_WORKER_INTERVAL_MS = sweep.priceCadenceMs;
    if (sweep.explicit) ns.print('INFO: R2_SWEEP_ACTIVE '+JSON.stringify(sweep));
    const CORP_RESEARCH_WORKER_INTERVAL_MS = 60000;
    const CORP_MORALE_WORKER_INTERVAL_MS = 30000;
    const CORP_DEBUG_WORKER_INTERVAL_MS = 60000;
    const CORP_PRODUCT_WORKER_INTERVAL_MS = 30000;
    const c = ns.corporation;
    const policy = readProfile(ns);
    const plateauRequested=String(ns.read('/Temp/r2-plateau-profile.txt')||'control').trim()||'control';
    if(!['control','conditional','always'].includes(plateauRequested))throw new Error('Invalid classic plateau profile: '+plateauRequested);
    const plateauNode=Number(ns.getResetInfo().currentNode);
    const plateauProfile=[9,10].includes(plateauNode)?plateauRequested:'control';
    const PLATEAU_MIN_PHASE_MS=6*3600*1000;
    const PLATEAU_MIN_STAGNANT_MS=2.5*3600*1000;
    const PLATEAU_NEXT_PURCHASE_MS=10*60*1000;
    const PLATEAU_BEST_RATIO=.85;
    const PLATEAU_MEANINGFUL_GAIN=.005;
    const plateauState={entryAt:0,best:0,meaningfulBest:0,meaningfulAt:0,profitableFrom:0,lastPurchaseAt:-Infinity};
    if(plateauRequested!=='control')ns.print('INFO: R2_PLATEAU_ACTIVE '+JSON.stringify({name:plateauProfile,node:plateauNode,minPhaseMs:PLATEAU_MIN_PHASE_MS,minStagnantMs:PLATEAU_MIN_STAGNANT_MS,nextPurchaseMs:PLATEAU_NEXT_PURCHASE_MS,bestRatio:PLATEAU_BEST_RATIO,meaningfulGain:PLATEAU_MEANINGFUL_GAIN}));
    function log(ns, message, _terminal = false, _level = 'info') {
        ns.print(String(message));
    }
    //  Debug mode 
    // Usage: run corp/corp-setup.js --debug
    // Prints a full corp snapshot every cycle to the tail window.
    const CORP_DEBUG = ns.args.includes('--debug');
    function tryOrWarn(fn, label) {
        try {
            return fn();
        }
        catch (e) {
            if (CORP_DEBUG)
                log(ns, `[CORP WARN] ${label}: ${e?.message ?? e}`);
            return undefined;
        }
    }
    function readPhaseFileSnapshot() {
        try {
            if (!ns.fileExists(C.SETUP_PHASE_FILE, 'home'))
                return 'missing';
            const raw = String(ns.read(C.SETUP_PHASE_FILE) ?? '').trim();
            return raw.length ? raw : 'empty';
        }
        catch (error) {
            return `error:${error?.message ?? error}`;
        }
    }
    function getStartupSnapshot(label = '') {
        const parts = [];
        if (label)
            parts.push(`label=${label}`);
        parts.push(`script=${ns.getScriptName()}`);
        parts.push(`phaseFile=${readPhaseFileSnapshot()}`);
        parts.push(`args=${JSON.stringify(ns.args)}`);
        try {
            const hasCorp = c?.hasCorporation?.() ?? false;
            parts.push(`hasCorp=${hasCorp ? 'yes' : 'no'}`);
            if (hasCorp) {
                const corp = c.getCorporation();
                const divs = Array.isArray(corp?.divisions) ? corp.divisions : [];
                parts.push(`public=${corp?.public ? 'yes' : 'no'}`);
                parts.push(`round=${Number(c.getInvestmentOffer().round ?? NaN)}`);
                parts.push(`divisions=${divs.length ? divs.join('/') : 'none'}`);
                parts.push(`funds=${formatMoney(Number(corp?.funds ?? 0))}`);
            }
        }
        catch (error) {
            parts.push(`corpErr=${error?.message ?? error}`);
        }
        return parts.join(' | ');
    }
    function traceStartup(message, terminal = false) {
        log(ns, message, true, 'info');
        if (terminal)
            ns.tprint(message);
    }
    function reportFatal(stage, error) {
        const lines = String(error?.stack ?? error?.message ?? error).split(/\r?\n/).filter(Boolean);
        const headline = lines.shift() ?? 'Unknown error';
        traceStartup(`ERROR: Fatal ${stage} in ${ns.getScriptName()} - ${headline}`, true);
        for (const line of lines.slice(0, 6))
            traceStartup(`ERROR: ${line}`, true);
        traceStartup(`ERROR: Snapshot - ${getStartupSnapshot(stage)}`, true);
    }
    traceStartup(`INFO: Startup - ${getStartupSnapshot('entry')}`, true);
    const runMainBody = async () => {
        const { maintainChemTobPlantRelief, maintainChemicalsRelief } = makeWarehouseReliefFunctions({
            c, hasDiv, CITIES: C.CITIES, DIV_CHEM: C.DIV_CHEM, DIV_AGRI: C.DIV_AGRI, DIV_TOBACCO: C.DIV_TOBACCO,
            getAgriPressure: () => getBn3AgriPressureSnapshot(),
        });
        let bn3HighBudgetRound2Locked = false;
        let bn3HighBudgetRound2StartFunds = 0;
        let lastCorpPriceWorkerKick = 0;
        let lastCorpResearchWorkerKick = 0;
        let lastCorpMoraleWorkerKick = 0;
        let lastCorpDebugWorkerKick = 0;
        let lastCorpProductWorkerKick = 0;
        let lastCorpProductSnapshotTime = 0;
        let lastCorpResearchSnapshotTime = 0;
        let phase = 0;
        let latestTeaSpend = 0;
        let latestPartySpend = 0;
        let lastTobaccoProductError = '';
        let lastResearchWorkerError = '';
        let lastTobaccoProductNoop = '';
        function kickCorpPriceWorker(force = false) {
            const now = Date.now();
            if (!force && now - lastCorpPriceWorkerKick < CORP_PRICE_WORKER_INTERVAL_MS)
                return;
            lastCorpPriceWorkerKick = now;
            try {
                if (!ns.isRunning(CORP_PRICE_WORKER, 'home', sweep.name))
                    ns.run(CORP_PRICE_WORKER, 1, sweep.name);
            }
            catch { }
        }
        function readJsonFile(path, fallback = null) {
            try {
                const raw = String(ns.read(path) ?? '').trim();
                return raw ? JSON.parse(raw) : fallback;
            }
            catch {
                return fallback;
            }
        }
        function syncMoraleWorkerSnapshot() {
            const snapshot = readJsonFile(CORP_MORALE_SNAPSHOT_FILE, null);
            const age = Date.now() - Number(snapshot?.time ?? 0);
            if (!snapshot || age > CORP_MORALE_WORKER_INTERVAL_MS * 3) {
                latestTeaSpend = 0;
                latestPartySpend = 0;
                return;
            }
            latestTeaSpend = Math.max(0, Number(snapshot.tea ?? 0));
            latestPartySpend = Math.max(0, Number(snapshot.party ?? 0));
        }
        function kickCorpResearchWorker(force = false) {
            const now = Date.now();
            if (!force && now - lastCorpResearchWorkerKick < CORP_RESEARCH_WORKER_INTERVAL_MS) {
                syncResearchWorkerSnapshot();
                return;
            }
            lastCorpResearchWorkerKick = now;
            try {
                if (!ns.isRunning(CORP_RESEARCH_WORKER, 'home')) {
                    ns.run(CORP_RESEARCH_WORKER, 1, '--phase', String(phase), '--source', WORKER_SOURCE);
                }
            }
            catch { }
            syncResearchWorkerSnapshot();
        }
        function syncResearchWorkerSnapshot() {
            const snapshot = readJsonFile(CORP_RESEARCH_SNAPSHOT_FILE, null);
            const time = Number(snapshot?.time ?? 0);
            if (!snapshot || !time || time <= lastCorpResearchSnapshotTime)
                return;
            if (String(snapshot.source ?? '') !== WORKER_SOURCE)
                return;
            lastCorpResearchSnapshotTime = time;
            if (snapshot.error) {
                const msg = String(snapshot.error ?? 'unknown research worker error');
                if (msg !== lastResearchWorkerError) {
                    lastResearchWorkerError = msg;
                    log(ns, `WARN: Research worker error: ${msg}`, true, 'warning');
                }
                return;
            }
            lastResearchWorkerError = '';
            const purchases = Array.isArray(snapshot.purchases) ? snapshot.purchases : [];
            if (purchases.length <= 0)
                return;
            const summary = purchases
                .slice(0, 3)
                .map((item) => `${item.div}:${item.name}`)
                .join(', ');
            const extra = purchases.length > 3 ? ` (+${purchases.length - 3} more)` : '';
            log(ns, `INFO: Research purchased ${summary}${extra}.`, true, 'info');
        }
        function kickCorpMoraleWorker(divs, spike = false, force = false) {
            const now = Date.now();
            if (!force && now - lastCorpMoraleWorkerKick < CORP_MORALE_WORKER_INTERVAL_MS) {
                syncMoraleWorkerSnapshot();
                return;
            }
            lastCorpMoraleWorkerKick = now;
            try {
                if (!ns.isRunning(CORP_MORALE_WORKER, 'home')) {
                    const args = ['--phase', String(phase), '--source', WORKER_SOURCE];
                    if (spike)
                        args.push('--spike');
                    for (const div of divs)
                        args.push('--div', div);
                    ns.run(CORP_MORALE_WORKER, 1, ...args);
                }
            }
            catch { }
            syncMoraleWorkerSnapshot();
        }
        function kickCorpDebugWorker(force = false) {
            const now = Date.now();
            if (!force && now - lastCorpDebugWorkerKick < CORP_DEBUG_WORKER_INTERVAL_MS)
                return;
            lastCorpDebugWorkerKick = now;
            try {
                if (!ns.isRunning(CORP_DEBUG_WORKER, 'home')) {
                    ns.run(CORP_DEBUG_WORKER, 1, '--phase', String(phase), '--source', WORKER_SOURCE);
                }
            }
            catch { }
        }
        function syncProductWorkerSnapshot() {
            const snapshot = readJsonFile(CORP_PRODUCT_SNAPSHOT_FILE, null);
            const time = Number(snapshot?.time ?? 0);
            if (!snapshot || !time || time <= lastCorpProductSnapshotTime)
                return;
            if (String(snapshot.source ?? '') !== WORKER_SOURCE)
                return;
            lastCorpProductSnapshotTime = time;
            if (snapshot.action === 'error') {
                const msg = String(snapshot.error ?? 'unknown product worker error');
                if (msg !== lastTobaccoProductError) {
                    lastTobaccoProductError = msg;
                    log(ns, `WARN: Could not start Tobacco product: ${msg}`, true, 'warning');
                }
                return;
            }
            if (snapshot.action === 'noop') {
                lastTobaccoProductError = '';
                const reason = String(snapshot.reason ?? 'noop');
                const detail = [
                    snapshot.route ? `route ${snapshot.route}` : '',
                    Number.isFinite(Number(snapshot.invest)) ? `invest ${formatMoney(Number(snapshot.invest))}` : '',
                    Number.isFinite(Number(snapshot.reserve)) ? `reserve ${formatMoney(Number(snapshot.reserve))}` : '',
                ].filter(Boolean).join(', ');
                const msg = detail ? `${reason} (${detail})` : reason;
                if (msg !== lastTobaccoProductNoop) {
                    lastTobaccoProductNoop = msg;
                    log(ns, `INFO: Tobacco product worker waiting - ${msg}.`, true, 'info');
                }
                return;
            }
            if (snapshot.action === 'started') {
                lastTobaccoProductError = '';
                lastTobaccoProductNoop = '';
                const retiredStr = snapshot.retired ? ` after retiring ${snapshot.retired}` : '';
                const routeStr = snapshot.route ? ` [route ${snapshot.route}]` : '';
                log(ns, `INFO: Started product ${snapshot.product} with ${formatMoney(Number(snapshot.invest ?? 0))} investment${retiredStr}${routeStr}.`, true, 'info');
            }
        }
        function kickCorpProductWorker(reserve = 0, bestOffer = 0, stagnantChecks = 0, force = false) {
            const now = Date.now();
            if (!force && now - lastCorpProductWorkerKick < CORP_PRODUCT_WORKER_INTERVAL_MS) {
                syncProductWorkerSnapshot();
                return;
            }
            lastCorpProductWorkerKick = now;
            try {
                if (!ns.isRunning(CORP_PRODUCT_WORKER, 'home')) {
                    const route = useBn3HighBudgetRound2()
                        ? 'high'
                        : useBn3LeanTobRound2()
                            ? 'lean'
                            : 'classic';
                    const args = [
                        '--phase', String(phase),
                        '--source', WORKER_SOURCE,
                        '--reserve', String(Math.max(0, Number(reserve ?? 0))),
                        '--best-offer', String(Math.max(0, Number(bestOffer ?? 0))),
                        '--stagnant', String(Math.max(0, Number(stagnantChecks ?? 0))),
                        '--route', route,
                    ];
                    if (opts['aggressive-round2'])
                        args.push('--aggressive');
                    if (isBn3HighBudgetPostfillUnlocked())
                        args.push('--postfill-unlocked');
                    if (isBn3HighBudgetLateSpikeReady())
                        args.push('--late-spike-ready');
                    if (isBn3Round2MaterialFilled())
                        args.push('--material-filled');
                    ns.run(CORP_PRODUCT_WORKER, 1, ...args);
                }
            }
            catch { }
            syncProductWorkerSnapshot();
        }
        let _dbgCycle = 0;
        function printCorpDebugDump() {
            if (!CORP_DEBUG)
                return;
            _dbgCycle++;
            const out = [];
            const pr = (s) => out.push(s);
            const fm = (n) => { try {
                return formatMoney(Number(n ?? 0));
            }
            catch {
                return String(n);
            } };
            const pct = (u, t) => t > 0 ? `${((u / t) * 100).toFixed(0)}%` : '0%';
            const f2 = (n) => Number.isFinite(n) ? n.toFixed(2) : '?';
            const f0 = (n) => Number.isFinite(n) ? n.toFixed(0) : '?';
            try {
                const corp = c.getCorporation();
                const funds = Number(corp.funds ?? 0);
                const rev = Number(corp.revenue ?? 0);
                const exp = Number(corp.expenses ?? 0);
                let phaseVal = '?';
                try {
                    phaseVal = phase;
                }
                catch { }
                let reserveVal = NaN;
                try {
                    reserveVal = getBn3Round2Reserve();
                }
                catch { }
                const headroom = Number.isFinite(reserveVal) ? fm(funds - reserveVal) : 'n/a';
                pr(`≫CORP DEBUG #${_dbgCycle} ≫ phase=${phaseVal}  state=${corp.state}`);
                pr(`  funds=${fm(funds)}  rev=${fm(rev)}/s  exp=${fm(exp)}/s  profit=${fm(rev - exp)}/s`);
                // Investment offer + reserve
                try {
                    const offer = c.getInvestmentOffer();
                    pr(`  offer=${fm(offer.funds)} (rnd=${offer.round})  target=${fm((useBn3Hard5tGoal() ? C.MIN_ROUND2 : offerGoal(policy,2,C.MIN_ROUND2)))}  ` +
                        `reserve=${Number.isFinite(reserveVal) ? fm(reserveVal) : 'n/a'}  headroom=${headroom}`);
                }
                catch { }
                // Corp-level upgrades (compact single line)
                const UPG = [
                    ['Wilson Analytics', 'Wilson'], ['Smart Factories', 'SF'], ['Smart Storage', 'SS'],
                    ['ABC SalesBots', 'SB'], ['FocusWires', 'FW'], ['Neural Accelerators', 'NA'],
                    ['Speech Processor Implants', 'Speech'], ['Nuoptimal Nootropic Injector Implants', 'Nuopt'],
                    ['Project Insight', 'Insight'], ['DreamSense', 'Dream'],
                ];
                const upgLine = UPG.map(([n, a]) => { try {
                    return `${a}:${c.getUpgradeLevel(n)}`;
                }
                catch {
                    return null;
                } })
                    .filter(Boolean).join(' ');
                pr(`  upgrades: ${upgLine}`);
                // Morale upkeep last cycle
                const teaStr = latestTeaSpend > 0 ? `tea=${fm(latestTeaSpend)}` : null;
                const partyStr = latestPartySpend > 0 ? `party=${fm(latestPartySpend)}` : null;
                const moraleNote = [teaStr, partyStr].filter(Boolean).join('  ');
                if (moraleNote)
                    pr(`  morale spend: ${moraleNote}`);
                // Per-division
                for (const [div, label] of [[C.DIV_AGRI, 'Agri'], [C.DIV_TOBACCO, 'Tob'], [C.DIV_CHEM, 'Chem']]) {
                    if (!hasDiv(div)) {
                        pr(`  [${label}] absent`);
                        continue;
                    }
                    try {
                        const division = c.getDivision(div);
                        const rp = f0(Number(division.researchPoints ?? 0));
                        const adv = (() => { try {
                            return c.getHireAdVertCount(div);
                        }
                        catch {
                            return '?';
                        } })();
                        const aware = f0(Number(division.awareness ?? 0));
                        const pop = f0(Number(division.popularity ?? 0));
                        pr(`   [${label}]  aware=${aware}  pop=${pop}  advert=${adv}  rp=${rp}`);
                        // Researches unlocked
                        const RESEARCHES = ['Hi-Tech R&D Laboratory', 'Market-TA.I', 'Market-TA.II',
                            'Self-Correcting Assemblers', 'Overclock', 'Shady Accounting', 'Government Partnership',
                            'uPgrade: Fulcrum', 'uPgrade: Capacity.I', 'uPgrade: Capacity.II'];
                        const resOn = RESEARCHES.filter(r => { try {
                            return c.hasResearched(div, r);
                        }
                        catch {
                            return false;
                        } })
                            .map(r => r.replace('Market-TA.', 'TA').replace('Hi-Tech R&D Laboratory', 'R&D-Lab')
                            .replace('Self-Correcting Assemblers', 'SCA').replace('uPgrade: ', 'up:')
                            .replace('Shady Accounting', 'Shady').replace('Government Partnership', 'GovPart'));
                        if (resOn.length)
                            pr(`    research: ${resOn.join(', ')}`);
                        for (const city of (division.cities ?? [])) {
                            try {
                                const off = c.getOffice(div, city);
                                const ej = off.employeeJobs ?? {};
                                const ep = off.employeeProductionByJob ?? {};
                                // Job counts: O/E/B/M/R/U
                                const jO = Number(ej['Operations'] ?? 0);
                                const jE = Number(ej['Engineer'] ?? 0);
                                const jB = Number(ej['Business'] ?? 0);
                                const jM = Number(ej['Management'] ?? 0);
                                const jR = Number(ej['Research & Development'] ?? 0);
                                const jU = Number(ej['Unassigned'] ?? 0);
                                const jobStr = `O:${jO} E:${jE} B:${jB} M:${jM} R:${jR}${jU > 0 ? ` U:${jU}` : ''}`;
                                // Employee stats
                                const energy = f0(Number(off.avgEnergy ?? 100));
                                const morale = f0(Number(off.avgMorale ?? 100));
                                const prodTotal = f2(Number(ep['total'] ?? 0));
                                // Warehouse
                                let whStr = 'WH:none';
                                try {
                                    const wh = c.getWarehouse(div, city);
                                    whStr = `WH:${pct(wh.sizeUsed, wh.size)}(${f0(wh.sizeUsed)}/${f0(wh.size)})`;
                                }
                                catch { }
                                pr(`    ${city.padEnd(12)} sz=${off.size} [${jobStr}]  nrg=${energy} mor=${morale} prod=${prodTotal}  ${whStr}`);
                            }
                            catch {
                                pr(`    ${city}: err`);
                            }
                            // Materials
                            const matList = div === C.DIV_AGRI
                                ? ['Food', 'Plants', 'Chemicals', 'Water', 'Hardware', 'Real Estate', 'AI Cores']
                                : div === C.DIV_TOBACCO
                                    ? ['Plants', 'Hardware', 'Chemicals', 'Real Estate', 'AI Cores']
                                    : ['Plants', 'Chemicals', 'Water', 'Hardware'];
                            for (const mat of matList) {
                                try {
                                    const m = c.getMaterial(div, city, mat);
                                    const stored = Number(m.stored ?? 0);
                                    const prod = Number(m.productionAmount ?? 0);
                                    const sell = Number(m.actualSellAmount ?? 0);
                                    const imp = Number(m.importAmount ?? 0);
                                    const buy = Number(m.buyAmount ?? 0);
                                    // Skip truly empty non-key materials
                                    const isCoreInput = (div === C.DIV_AGRI && (mat === 'Chemicals' || mat === 'Water'))
                                        || (div === C.DIV_CHEM && (mat === 'Plants' || mat === 'Water'))
                                        || (div === C.DIV_TOBACCO && mat === 'Plants');
                                    if (!isCoreInput && stored < 1 && prod === 0 && imp === 0 && buy === 0)
                                        continue;
                                    const parts = [`qty=${f0(stored)}`];
                                    if (prod !== 0)
                                        parts.push(`prd=${f2(prod)}/s`);
                                    if (sell !== 0)
                                        parts.push(`sll=${f2(sell)}/s`);
                                    if (imp !== 0)
                                        parts.push(`imp=${f2(imp)}/s`);
                                    if (buy !== 0)
                                        parts.push(`buy=${f2(buy)}/s`);
                                    pr(`      ${mat.padEnd(12)} ${parts.join('  ')}`);
                                }
                                catch { }
                            }
                            // Products (Tobacco only)
                            if (div === C.DIV_TOBACCO) {
                                for (const pName of tobaccoProducts()) {
                                    try {
                                        const prod = c.getProduct(div, city, pName);
                                        const progress = Number(prod.developmentProgress ?? 0);
                                        const stored = Number(prod.stored ?? 0);
                                        const prdAmt = Number(prod.productionAmount ?? 0);
                                        const sllAmt = Number(prod.actualSellAmount ?? 0);
                                        if (city === C.HQ_CITY) {
                                            // Full product stats once from HQ
                                            const rat = f2(Number(prod.rating ?? 0));
                                            const dmd = f2(Number(prod.demand ?? prod.dmd ?? 0));
                                            const cmp = f2(Number(prod.competition ?? prod.cmp ?? 0));
                                            const mku = f2(Number(prod.markup ?? prod.mku ?? 0));
                                            const pCost = fm(Number(prod.productionCost ?? prod.pCost ?? 0));
                                            const price = prod.desiredSellPrice ?? prod.sellCost ?? prod.sCost ?? '?';
                                            const ta1 = (() => { try {
                                                return c.hasResearched(div, 'Market-TA.I');
                                            }
                                            catch {
                                                return false;
                                            } })();
                                            const ta2 = (() => { try {
                                                return c.hasResearched(div, 'Market-TA.II');
                                            }
                                            catch {
                                                return false;
                                            } })();
                                            const taStr = ta2 ? ' TA2' : ta1 ? ' TA1' : '';
                                            pr(`    [${pName}${progress < 100 ? ` dev=${f0(progress)}%` : ''}]${taStr}  rat=${rat}  dmd=${dmd}  cmp=${cmp}  mku=${mku}  pCost=${pCost}  price=${typeof price === 'number' ? fm(price) : price}`);
                                        }
                                        pr(`      ${city.padEnd(12)} qty=${f0(stored)}  prd=${f2(prdAmt)}/s  sll=${f2(sllAmt)}/s`);
                                    }
                                    catch { }
                                }
                            }
                        }
                    }
                    catch (e) {
                        pr(`  [${label}] error: ${e?.message ?? e}`);
                    }
                }
            }
            catch (e) {
                out.push(`[CORP DEBUG ERROR] ${e?.message ?? e}`);
            }
            for (const line of out)
                ns.print(line);
        }
        function readSetupRoute() {
            try {
                const parsed = JSON.parse(ns.read(C.SETUP_ROUTE_FILE) || 'null');
                return parsed && typeof parsed === 'object' ? parsed : null;
            }
            catch {
                return null;
            }
        }
        function writeSetupRoute(route = null, startFunds = null) {
            try {
                if (!route) {
                    ns.rm(C.SETUP_ROUTE_FILE, 'home');
                    return;
                }
                const safeFunds = Number(startFunds ?? 0);
                ns.write(C.SETUP_ROUTE_FILE, JSON.stringify({
                    bn3Round2: String(route),
                    startFunds: Number.isFinite(safeFunds) ? safeFunds : 0,
                }), 'w');
            }
            catch { }
        }
        function restorePersistedBn3Round2State() {
            const savedRoute = readSetupRoute();
            const persistedStartFunds = Number(savedRoute?.startFunds ?? 0);
            if (!Number.isFinite(persistedStartFunds) || persistedStartFunds <= 0)
                return;
            bn3HighBudgetRound2Locked = true;
            bn3HighBudgetRound2StartFunds = Math.max(bn3HighBudgetRound2StartFunds, persistedStartFunds, policy.expanded ? C.ROUND2_BN3_HIGH_BUDGET_FUNDS_TRIGGER : 0);
        }
        function useBn3Round2() {
            return true;
        }
        function useBn3Round2RealEstatePush() {
            return useBn3Round2() && opts['bn3-re-push'];
        }
        function useBn3Round2Dummy() {
            return useBn3Round2() && opts['bn3-dummy-round2'];
        }
        function useBn3PostfillSales() {
            return useBn3Round2() && (opts['bn3-postfill-sales'] || useBn3ExpandedTobaccoRound2());
        }
        function useBn3Round2SalesBots() {
            return useBn3Round2() && opts['bn3-salesbots'];
        }
        function useBn3PostfillStorage() {
            return useBn3Round2() && opts['bn3-postfill-storage'];
        }
        function useBn3HeadroomFill() {
            return useBn3Round2() && opts['bn3-headroom-fill'];
        }
        function useBn3HighBudgetRound2() {
            return policy.expanded;
        }
        function useBn3LeanTobRound2() {
            return false;
        }
        function useBn3ExpandedTobaccoRound2() {
            return policy.expanded;
        }
        function useAggressiveRound2Targets() {
            return policy.expanded;
        }
        function useBn3LeanTobSupport() {
            return false;
        }
        function useBn3LeanTobHQPush() {
            return false;
        }
        function useBn3Hard5tGoal() {
            return opts['bn3-hard-5t-goal'];
        }
        function useBn3SoftAccept() {
            if (useBn3Hard5tGoal())
                return false;
            return opts['bn3-soft-accept'];
        }
        function useIncomeMode() {
            return opts['income-mode'];
        }
        function useRound4Path() {
            return opts['round4'];
        }
        function useRound1Route() {
            return true;
        }
        function lockBn3HighBudgetRound2Profile(baselineFunds = null) {
            if (bn3HighBudgetRound2Locked)
                return true;
            let funds = Number(baselineFunds ?? 0);
            if (!Number.isFinite(funds) || funds <= 0) {
                try {
                    funds = Number(c.getCorporation().funds ?? 0);
                }
                catch {
                    funds = 0;
                }
            }
            bn3HighBudgetRound2Locked = true;
            bn3HighBudgetRound2StartFunds = Math.max(bn3HighBudgetRound2StartFunds, funds, policy.expanded ? C.ROUND2_BN3_HIGH_BUDGET_FUNDS_TRIGGER : 0);
            writeSetupRoute('high', bn3HighBudgetRound2StartFunds);
            return true;
        }
        function getRound1Target() {
            return C.ROUND1_ROUTE_TARGET;
        }
        function getRound1SoftFloor() {
            return C.ROUND1_ROUTE_SOFT_FLOOR;
        }
        function getRound1StagnationLimit() {
            return C.ROUND1_ROUTE_STAGNATION_LIMIT;
        }
        function getRound1SmartStorageTarget() {
            return C.ROUND1_ROUTE_SMART_STORAGE_TARGET;
        }
        function getRound1WarehouseTarget() {
            return C.ROUND1_ROUTE_WAREHOUSE_TARGET;
        }
        function getRound1AdvertTarget() {
            return C.ROUND1_ROUTE_ADVERT_TARGET;
        }
        function getRound1FreezeRatio() {
            return C.ROUND1_ROUTE_FREEZE_RATIO;
        }
        function estimateSmartStorageSeriesCost(targetLevel) {
            try {
                let level = Number(c.getUpgradeLevel('Smart Storage') ?? 0);
                let cost = Number(c.getUpgradeLevelCost('Smart Storage') ?? 0);
                if (!Number.isFinite(level) || !Number.isFinite(cost) || cost < 0)
                    return 0;
                let total = 0;
                while (level < targetLevel) {
                    total += cost;
                    cost *= C.ROUND1_SMART_STORAGE_COST_MULT;
                    level++;
                }
                return total;
            }
            catch {
                return 0;
            }
        }
        function estimateAdvertSeriesCost(div, targetCount) {
            try {
                let count = Number(c.getHireAdVertCount(div) ?? 0);
                let cost = Number(c.getHireAdVertCost(div) ?? 0);
                if (!Number.isFinite(count) || !Number.isFinite(cost) || cost < 0)
                    return 0;
                let total = 0;
                while (count < targetCount) {
                    total += cost;
                    cost *= C.ROUND1_ADVERT_COST_MULT;
                    count++;
                }
                return total;
            }
            catch {
                return 0;
            }
        }
        function getBn3BaseMaterialTargets() {
            return useBn3HeadroomFill() ? C.ROUND2_BN3_HEADROOM_MATERIAL_TARGETS : C.ROUND2_BN3_MATERIAL_TARGETS;
        }
        function getRound2FinanceSnapshot() {
            try {
                const corp = c.getCorporation();
                const funds = Math.max(0, Number(corp.funds ?? 0));
                const revenue = Math.max(0, Number(corp.revenue ?? 0));
                const expenses = Math.max(0, Number(corp.expenses ?? 0));
                const profit = revenue - expenses;
                const margin = revenue > 0 ? profit / revenue : 0;
                return { funds, revenue, expenses, profit, margin };
            }
            catch {
                return { funds: 0, revenue: 0, expenses: 0, profit: 0, margin: 0 };
            }
        }
        function getBn3HighBudgetTrueProfit() {
            // Returns a "true" operational profit that strips out the temporary revenue
            // from liquidating Round-1 boost materials (Real Estate, AI Cores).
            // During buildout-zero, those sales inflate the apparent profit figure;
            // using it raw causes over-staffing before the corp can self-sustain.
            const finance = getRound2FinanceSnapshot();
            if (!isBn3HighBudgetBuildoutMode())
                return finance.profit;
            // Once products exist, trust the revenue boost mats exhausted or
            // product revenue now dominates the income picture.
            if (getTobaccoProductStats().finishedProducts > 0)
                return finance.profit;
            // Check if any Agri city still holds Real Estate (the primary boost mat).
            try {
                for (const city of C.CITIES) {
                    if (!hasDiv(C.DIV_AGRI) || !c.hasWarehouse(C.DIV_AGRI, city))
                        continue;
                    if (Number(c.getMaterial(C.DIV_AGRI, city, 'Real Estate').stored ?? 0) > 0) {
                        // Still liquidating: cap at a conservative multiple of expenses
                        // so scaling decisions are based on base operational capacity.
                        return Math.min(finance.profit, finance.expenses * C.ROUND2_BN3_HIGH_BUDGET_BOOST_MAT_SAFETY_MULT);
                    }
                }
            }
            catch { }
            return finance.profit; // boost mats exhausted, profit is genuine
        }
        function getRound2MoraleSpendPerSecond() {
            syncMoraleWorkerSnapshot();
            return (Math.max(0, Number(latestTeaSpend ?? 0)) + Math.max(0, Number(latestPartySpend ?? 0))) / Math.max(1, C.CYCLE_SECS);
        }
        function getManagedEmployeeCount() {
            let total = 0;
            for (const div of [C.DIV_AGRI, C.DIV_CHEM, C.DIV_TOBACCO]) {
                if (!hasDiv(div))
                    continue;
                for (const city of C.CITIES) {
                    try {
                        total += Math.max(0, Number(c.getOffice(div, city).numEmployees ?? 0));
                    }
                    catch { }
                }
            }
            return total;
        }
        function getEstimatedEmployeeOperatingCostPerSecond(finance = getRound2FinanceSnapshot()) {
            const headcount = getManagedEmployeeCount();
            if (headcount <= 0)
                return 0;
            const moraleSpend = getRound2MoraleSpendPerSecond();
            const salaryLikeExpenses = Math.max(0, finance.expenses - moraleSpend) * R2W.ROUND2_BN3_HIGH_BUDGET_EMPLOYEE_COST_WEIGHT;
            return Math.max(0, salaryLikeExpenses / headcount);
        }
        function getBn3OperatingProfitAfterUpkeep() {
            return getBn3HighBudgetTrueProfit() - getRound2MoraleSpendPerSecond();
        }
        function getProjectedBn3ExpansionProfit(additionalEmployees = 0, additionalMoraleOffices = 0) {
            const finance = getRound2FinanceSnapshot();
            const employeeCost = getEstimatedEmployeeOperatingCostPerSecond(finance);
            return getBn3OperatingProfitAfterUpkeep()
                - Math.max(0, Number(additionalEmployees ?? 0)) * employeeCost
                - Math.max(0, Number(additionalMoraleOffices ?? 0)) * C.ROUND2_BN3_HIGH_BUDGET_MORALE_COST_PER_OFFICE_S;
        }
        function getMoraleOfficeDelta(currentEmployees, targetEmployees) {
            return currentEmployees < 9 && targetEmployees >= 9 ? 1 : 0;
        }
        function canSupportBn3Expansion(additionalEmployees = 0, additionalMoraleOffices = 0) {
            if (!useBn3HighBudgetRound2())
                return true;
            const finance = getRound2FinanceSnapshot();
            const projectedProfit = getProjectedBn3ExpansionProfit(additionalEmployees, additionalMoraleOffices);
            const projectedExtraCost = Math.max(0, Number(additionalEmployees ?? 0)) * getEstimatedEmployeeOperatingCostPerSecond(finance) +
                Math.max(0, Number(additionalMoraleOffices ?? 0)) * C.ROUND2_BN3_HIGH_BUDGET_MORALE_COST_PER_OFFICE_S;
            const requiredBuffer = Math.max(R2W.ROUND2_BN3_HIGH_BUDGET_EXPANSION_MIN_NET_PROFIT, projectedExtraCost * (R2W.ROUND2_BN3_HIGH_BUDGET_EXPANSION_BUFFER - 1));
            return projectedProfit >= requiredBuffer;
        }
        function getBn3HighBudgetQualifyingOfficeCount() {
            // Count offices at >= 9 employees across all divisions.
            // Used to estimate total ongoing morale maintenance cost (tea + party)
            // when deciding whether the corp can afford pushing another city to 9+.
            let count = 0;
            for (const div of [C.DIV_AGRI, C.DIV_TOBACCO, C.DIV_CHEM]) {
                if (!hasDiv(div))
                    continue;
                try {
                    for (const city of C.CITIES) {
                        try {
                            if (c.getOffice(div, city).numEmployees >= 9)
                                count++;
                        }
                        catch { }
                    }
                }
                catch { }
            }
            return count;
        }
        function getEffectiveBn3BestOffer(bestOffer = 0) {
            return Math.max(0, Number(bestOffer ?? 0), Number(latestMeaningfulRound2Offer ?? 0), Number(latestRound2Offer ?? 0));
        }
        function isBn3HighBudgetBuildoutHealthy(bestOffer = 0) {
            if (!useBn3HighBudgetRound2())
                return true;
            const offer = getEffectiveBn3BestOffer(bestOffer);
            const finance = getRound2FinanceSnapshot();
            if (offer >= C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_HEALTHY_OFFER)
                return true;
            return finance.funds >= C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_MIN_FUNDS &&
                finance.profit >= C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_MIN_PROFIT &&
                finance.margin >= C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_MIN_MARGIN;
        }
        function getBn3HighBudgetBootstrapActionLimit(bestOffer = 0) {
            if (!useBn3HighBudgetRound2())
                return 32;
            const offer = getEffectiveBn3BestOffer(bestOffer);
            const finance = getRound2FinanceSnapshot();
            if (!isBn3HighBudgetPostfillUnlocked()) {
                return finance.funds >= C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_MIN_FUNDS
                    ? C.ROUND2_BN3_HIGH_BUDGET_BOOTSTRAP_ACTIONS_STABLE
                    : C.ROUND2_BN3_HIGH_BUDGET_BOOTSTRAP_ACTIONS_WEAK;
            }
            if (!isBn3HighBudgetBuildoutMode()) {
                return finance.funds >= C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_MIN_FUNDS || offer >= C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_HEALTHY_OFFER
                    ? C.ROUND2_BN3_HIGH_BUDGET_BOOTSTRAP_ACTIONS_STABLE
                    : C.ROUND2_BN3_HIGH_BUDGET_BOOTSTRAP_ACTIONS_WEAK;
            }
            if (offer >= 1e12 ||
                (finance.funds >= 20e9 && finance.profit >= 25e6 && finance.margin >= 0.40)) {
                return C.ROUND2_BN3_HIGH_BUDGET_BOOTSTRAP_ACTIONS_HEALTHY;
            }
            return isBn3HighBudgetBuildoutHealthy(offer)
                ? C.ROUND2_BN3_HIGH_BUDGET_BOOTSTRAP_ACTIONS_STABLE
                : C.ROUND2_BN3_HIGH_BUDGET_BOOTSTRAP_ACTIONS_WEAK;
        }
        function isBn3HighBudgetProductCycleReady(bestOffer = 0, stagnantChecks = 0, allowCreatorMinimum = false) {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_TOBACCO))
                return true;
            if (!isBn3HighBudgetPostfillUnlocked())
                return true;
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0)
                return true;
            if (isBn3HighBudgetLateSpikeReady())
                return true;
            if (!isBn3HighBudgetProductQualityReady(allowCreatorMinimum))
                return false;
            const offer = getEffectiveBn3BestOffer(bestOffer);
            const finance = getRound2FinanceSnapshot();
            if (offer >= C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RECYCLE_TRIGGER)
                return true;
            if (stagnantChecks >= C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RECYCLE_STAGNATION &&
                finance.funds >= C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RECYCLE_MIN_FUNDS &&
                finance.profit >= C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RECYCLE_MIN_PROFIT) {
                return true;
            }
            return finance.funds >= C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RECYCLE_MIN_FUNDS &&
                finance.profit >= C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RECYCLE_MIN_PROFIT &&
                finance.margin >= C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RECYCLE_MIN_MARGIN;
        }
        function isBn3HighBudgetChemBuildoutReady() {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_CHEM))
                return false;
            try {
                const division = c.getDivision(C.DIV_CHEM);
                if ((division.cities?.length ?? 0) < C.CITIES.length)
                    return false;
                for (const city of C.CITIES) {
                    if (!division.cities.includes(city))
                        return false;
                    if (!c.hasWarehouse(C.DIV_CHEM, city))
                        return false;
                    const wh = c.getWarehouse(C.DIV_CHEM, city);
                    const office = c.getOffice(C.DIV_CHEM, city);
                    const target = city === C.HQ_CITY
                        ? C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_BUILDOUT
                        : C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_BUILDOUT;
                    const warehouseTarget = getRound2ChemWarehouseTarget(city, true);
                    if (wh.level < warehouseTarget)
                        return false;
                    if (office.size < target || office.numEmployees < office.size)
                        return false;
                }
                return true;
            }
            catch {
                return false;
            }
        }
        function isBn3HighBudgetLateSpikeReady() {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_AGRI) || !isBn3HighBudgetPostfillUnlocked())
                return false;
            if (!hasDiv(C.DIV_CHEM) || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (!isBn3Round2OfficeBuiltOut())
                return false;
            if (!isBn3Round2UpgradeBuiltOut())
                return false;
            if (!isBn3Round2WarehouseBuiltOut())
                return false;
            if (!isBn3HighBudgetChemBuildoutReady())
                return false;
            if (getHighestTobaccoProductVersion() < C.ROUND2_BN3_HIGH_BUDGET_SPIKE_PRODUCT_VERSION)
                return false;
            try {
                const { finishedProducts } = getTobaccoProductStats();
                if (finishedProducts <= 0)
                    return false;
                if (c.getDivision(C.DIV_TOBACCO).cities.length < C.CITIES.length)
                    return false;
                if (c.getHireAdVertCount(C.DIV_TOBACCO) < C.ROUND2_BN3_HIGH_BUDGET_TOB_ADVERT)
                    return false;
                if (c.getUpgradeLevel('Smart Storage') < C.ROUND2_BN3_POSTFILL_SMART_STORAGE_TARGET)
                    return false;
                if (c.getUpgradeLevel('ABC SalesBots') < C.ROUND2_BN3_SALESBOT_TARGET)
                    return false;
            }
            catch {
                return false;
            }
            return true;
        }
        function isBn3HighBudgetForceSpikeEligible(offerFunds = latestRound2Offer) {
            if (!useBn3HighBudgetRound2())
                return false;
            if (Number(offerFunds ?? 0) < R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_TRIGGER)
                return false;
            if (!hasDiv(C.DIV_AGRI) || !hasDiv(C.DIV_CHEM) || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (!isBn3HighBudgetPostfillUnlocked())
                return false;
            return true;
        }
        function isBn3HighBudgetForceSpikeReady(offerFunds = latestRound2Offer) {
            if (!isBn3HighBudgetForceSpikeEligible(offerFunds))
                return false;
            try {
                return Number(c.getCorporation().funds ?? 0) >= R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_CASH_TARGET;
            }
            catch {
                return false;
            }
        }
        function isBn3HighBudgetSpikeOperational(offerFunds = latestRound2Offer) {
            return isBn3HighBudgetLateSpikeReady() || isBn3HighBudgetForceSpikeReady(offerFunds);
        }
        function getBn3HighBudgetLateSpikeBlockers() {
            const blockers = [];
            if (!useBn3HighBudgetRound2())
                return blockers;
            if (!hasDiv(C.DIV_AGRI)) {
                blockers.push('Agriculture missing');
                return blockers;
            }
            if (!isBn3HighBudgetPostfillUnlocked())
                blockers.push('postfill not unlocked');
            if (!hasDiv(C.DIV_CHEM))
                blockers.push('Chemical missing');
            if (!hasDiv(C.DIV_TOBACCO))
                blockers.push('Tobacco missing');
            try {
                for (const city of C.CITIES) {
                    const office = c.getOffice(C.DIV_AGRI, city);
                    if (office.size < C.ROUND2_CLASSIC_AGRI_OFFICE) {
                        blockers.push(`Agri ${city} office ${office.size}/${C.ROUND2_CLASSIC_AGRI_OFFICE}`);
                        break;
                    }
                    if (office.numEmployees < office.size) {
                        blockers.push(`Agri ${city} staffing ${office.numEmployees}/${office.size}`);
                        break;
                    }
                }
            }
            catch { }
            try {
                const sf = c.getUpgradeLevel('Smart Factories');
                if (sf < C.ROUND2_BN3_SMART_TARGET)
                    blockers.push(`Smart Factories ${sf}/${C.ROUND2_BN3_SMART_TARGET}`);
            }
            catch { }
            try {
                const ss = c.getUpgradeLevel('Smart Storage');
                if (ss < C.ROUND2_BN3_POSTFILL_SMART_STORAGE_TARGET)
                    blockers.push(`Smart Storage ${ss}/${C.ROUND2_BN3_POSTFILL_SMART_STORAGE_TARGET}`);
            }
            catch { }
            try {
                const salesBots = c.getUpgradeLevel('ABC SalesBots');
                if (salesBots < C.ROUND2_BN3_SALESBOT_TARGET)
                    blockers.push(`ABC SalesBots ${salesBots}/${C.ROUND2_BN3_SALESBOT_TARGET}`);
            }
            catch { }
            try {
                for (const city of C.CITIES) {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    if (wh.level < C.ROUND2_CLASSIC_AGRI_WAREHOUSE) {
                        blockers.push(`Agri ${city} warehouse ${wh.level}/${C.ROUND2_CLASSIC_AGRI_WAREHOUSE}`);
                        break;
                    }
                }
            }
            catch { }
            try {
                if (hasDiv(C.DIV_CHEM)) {
                    const division = c.getDivision(C.DIV_CHEM);
                    if ((division.cities?.length ?? 0) < C.CITIES.length) {
                        blockers.push(`Chemical cities ${(division.cities?.length ?? 0)}/${C.CITIES.length}`);
                    }
                    else {
                        for (const city of C.CITIES) {
                            const targetOffice = city === C.HQ_CITY
                                ? C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_BUILDOUT
                                : C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_BUILDOUT;
                            const targetWarehouse = getRound2ChemWarehouseTarget(city, true);
                            if (!c.hasWarehouse(C.DIV_CHEM, city)) {
                                blockers.push(`Chemical ${city} warehouse missing`);
                                break;
                            }
                            const wh = c.getWarehouse(C.DIV_CHEM, city);
                            if (wh.level < targetWarehouse) {
                                blockers.push(`Chemical ${city} warehouse ${wh.level}/${targetWarehouse}`);
                                break;
                            }
                            const office = c.getOffice(C.DIV_CHEM, city);
                            if (office.size < targetOffice) {
                                blockers.push(`Chemical ${city} office ${office.size}/${targetOffice}`);
                                break;
                            }
                            if (office.numEmployees < office.size) {
                                blockers.push(`Chemical ${city} staffing ${office.numEmployees}/${office.size}`);
                                break;
                            }
                        }
                    }
                }
            }
            catch { }
            try {
                const version = getHighestTobaccoProductVersion();
                if (version < C.ROUND2_BN3_HIGH_BUDGET_SPIKE_PRODUCT_VERSION) {
                    blockers.push(`Tobacco version ${version}/${C.ROUND2_BN3_HIGH_BUDGET_SPIKE_PRODUCT_VERSION}`);
                }
            }
            catch { }
            try {
                const { finishedProducts } = getTobaccoProductStats();
                if (finishedProducts <= 0)
                    blockers.push('no finished Tobacco product');
            }
            catch { }
            try {
                const tobaccoCities = c.getDivision(C.DIV_TOBACCO).cities.length;
                if (tobaccoCities < C.CITIES.length)
                    blockers.push(`Tobacco cities ${tobaccoCities}/${C.CITIES.length}`);
            }
            catch { }
            try {
                const adverts = c.getHireAdVertCount(C.DIV_TOBACCO);
                if (adverts < C.ROUND2_BN3_HIGH_BUDGET_TOB_ADVERT)
                    blockers.push(`Tobacco AdVert ${adverts}/${C.ROUND2_BN3_HIGH_BUDGET_TOB_ADVERT}`);
            }
            catch { }
            return blockers;
        }
        function formatBn3HighBudgetLateSpikeBlockers(blockers, limit = 3) {
            const list = (Array.isArray(blockers) ? blockers : []).filter(Boolean);
            if (list.length <= 0)
                return 'continuing buildout';
            const shown = list.slice(0, Math.max(1, Number(limit ?? 0) || 0));
            return shown.join(', ') + (list.length > shown.length ? ` (+${list.length - shown.length} more)` : '');
        }
        function getBn3HighBudgetAcceptTarget(offerFunds = latestRound2Offer) {
            return isBn3HighBudgetForceSpikeEligible(offerFunds)
                ? (useBn3Hard5tGoal() ? R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_ACCEPT_TARGET : offerGoal(policy,2,R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_ACCEPT_TARGET))
                : (useBn3Hard5tGoal() ? C.MIN_ROUND2 : offerGoal(policy,2,C.MIN_ROUND2));
        }
        function resetBn3HighBudgetPostTargetState() {
            bn3HighBudgetPostTargetHoldActive = false;
            bn3HighBudgetPostTargetHoldChecks = 0;
            bn3HighBudgetLateSpikeSeen = false;
            bn3HighBudgetLateSpikeHoldChecks = 0;
            bn3ForceSpikePrepEntryStagnant = 0;
        }
        function getBn3HighBudgetPostTargetAcceptDecision(offerFunds, bestOffer, stagnantChecks) {
            if (!useBn3HighBudgetRound2()) {
                resetBn3HighBudgetPostTargetState();
                return null;
            }
            const forceSpikeEligible = isBn3HighBudgetForceSpikeEligible(offerFunds);
            const acceptTarget = getBn3HighBudgetAcceptTarget(offerFunds);
            if (!bn3HighBudgetPostTargetHoldActive) {
                const holdTrigger = forceSpikeEligible
                    ? (useBn3Hard5tGoal() ? R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_TRIGGER : offerGoal(policy,2,R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_TRIGGER))
                    : (useBn3Hard5tGoal() ? C.MIN_ROUND2 : offerGoal(policy,2,C.MIN_ROUND2));
                if (offerFunds < holdTrigger)
                    return null;
                bn3HighBudgetPostTargetHoldActive = true;
                bn3HighBudgetPostTargetHoldChecks = 0;
                bn3HighBudgetLateSpikeSeen = false;
                bn3HighBudgetLateSpikeHoldChecks = 0;
                // Record the stagnation baseline at trigger entry so the stagnation limit
                // measures how long we've been stagnant *since* crossing the threshold,
                // not how long stagnation has accumulated over the entire run.
                bn3ForceSpikePrepEntryStagnant = forceSpikeEligible ? stagnantChecks : 0;
            }
            const lateSpikeReady = isBn3HighBudgetSpikeOperational(offerFunds);
            if (lateSpikeReady && !bn3HighBudgetLateSpikeSeen) {
                bn3HighBudgetLateSpikeSeen = true;
                bn3HighBudgetLateSpikeHoldChecks = 0;
            }
            if (!bn3HighBudgetLateSpikeSeen) {
                bn3HighBudgetPostTargetHoldChecks += 1;
                const blockerSummary = formatBn3HighBudgetLateSpikeBlockers(getBn3HighBudgetLateSpikeBlockers());
                const holdCheckLimit = forceSpikeEligible
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_PREP_MAX_CHECKS
                    : R2W.ROUND2_BN3_HIGH_BUDGET_POST5T_PRE_SPIKE_MAX_CHECKS;
                const holdStagnationLimit = forceSpikeEligible
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_PREP_STAGNATION
                    : R2W.ROUND2_BN3_HIGH_BUDGET_POST5T_PRE_SPIKE_STAGNATION;
                // For the force-spike path, measure stagnation delta from the moment the hold
                // was activated (not from script start) to avoid false plateaus caused by
                // stagnation accumulated before the offer crossed the 4.5T trigger.
                const effectiveStagnant = forceSpikeEligible
                    ? Math.max(0, stagnantChecks - bn3ForceSpikePrepEntryStagnant)
                    : stagnantChecks;
                if (bn3HighBudgetPostTargetHoldChecks <= holdCheckLimit &&
                    effectiveStagnant < holdStagnationLimit) {
                    const forceSpikeFunds = Number(c.getCorporation().funds ?? 0);
                    const forceSpikeCashMsg = forceSpikeEligible && forceSpikeFunds < R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_CASH_TARGET
                        ? ` Saving cash for a forced spike ${formatMoney(forceSpikeFunds)}/${formatMoney(C.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_CASH_TARGET)} before debt-fill.`
                        : '';
                    noteBn3Gate('post-5t-hold', `BN3 post-threshold hold active - delaying round-2 accept to try the late valuation spike. Offer ${formatMoney(offerFunds)} (best ${formatMoney(bestOffer)}), target ${formatMoney(acceptTarget)}, pre-spike hold ${bn3HighBudgetPostTargetHoldChecks}/${holdCheckLimit}. Still needs: ${blockerSummary}.${forceSpikeCashMsg}`);
                    return { hold: true };
                }
                return {
                    hold: false,
                    forceAccept: true,
                    acceptReason: effectiveStagnant >= holdStagnationLimit
                        ? `post-threshold plateau before late-spike (${blockerSummary})`
                        : `post-threshold timeout before late-spike (${blockerSummary})`,
                    acceptTarget,
                };
            }
            bn3HighBudgetLateSpikeHoldChecks += 1;
            const remainingFill = estimateBn3RemainingMaterialSpend();
            const fillProfile = getBn3MaterialTargetProfileLabel();
            const stillFilling = fillProfile === 'late-spike' && remainingFill > 0;
            if ((stillFilling || stagnantChecks < R2W.ROUND2_BN3_HIGH_BUDGET_POST5T_POST_SPIKE_STAGNATION) &&
                bn3HighBudgetLateSpikeHoldChecks <= R2W.ROUND2_BN3_HIGH_BUDGET_POST5T_POST_SPIKE_MAX_CHECKS) {
                noteBn3Gate('post-5t-hold', `BN3 post-threshold spike hold active - late-spike is armed and round 2 is waiting for the valuation push to settle. Offer ${formatMoney(offerFunds)} (best ${formatMoney(bestOffer)}), target ${formatMoney(acceptTarget)}, fill profile ${fillProfile}, remaining fill ${formatMoney(Math.max(0, remainingFill))}, settle ${bn3HighBudgetLateSpikeHoldChecks}/${C.ROUND2_BN3_HIGH_BUDGET_POST5T_POST_SPIKE_MAX_CHECKS}.`);
                return { hold: true };
            }
            return {
                hold: false,
                forceAccept: offerFunds < acceptTarget,
                acceptReason: stagnantChecks >= R2W.ROUND2_BN3_HIGH_BUDGET_POST5T_POST_SPIKE_STAGNATION
                    ? 'post-spike plateau'
                    : 'post-spike timeout',
                acceptTarget,
            };
        }
        function isBn3HighBudgetBuildoutMode() {
            return useBn3HighBudgetRound2() &&
                isBn3HighBudgetPostfillUnlocked() &&
                !isBn3HighBudgetSpikeOperational(latestRound2Offer);
        }
        function shouldDeferBn3HighBudgetGenericUpgradesForChem() {
            return useBn3HighBudgetRound2() &&
                isBn3HighBudgetPostfillUnlocked() &&
                !isBn3HighBudgetChemBuildoutReady();
        }
        function getBn3ActiveMaterialProfile() {
            const baseProfile = useBn3HeadroomFill() ? 'headroom90' : 'classic';
            const baseTargets = getBn3BaseMaterialTargets();
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_AGRI) || !isBn3HighBudgetPostfillUnlocked()) {
                // Lean-tob spike: once maturity + spike SS target are met, switch to the
                // late-spike targets and allow debt fill. Uses the same target set as the
                // high-budget late spike since those are calibrated to fit in the warehouse.
                if (useBn3LeanTobRound2() && isLeanTobSpikeUnlocked()) {
                    return { profile: 'lean-tob-spike', targets: C.ROUND2_BN3_LATE_SPIKE_MATERIAL_TARGETS };
                }
                bn3HighBudgetMaterialProfileState = '';
                return { profile: baseProfile, targets: baseTargets };
            }
            const nextProfile = isBn3HighBudgetSpikeOperational(latestRound2Offer) ? 'late-spike' : 'buildout-zero';
            bn3HighBudgetMaterialProfileState = nextProfile;
            return {
                profile: nextProfile,
                targets: nextProfile === 'late-spike'
                    ? C.ROUND2_BN3_LATE_SPIKE_MATERIAL_TARGETS
                    : baseTargets,
            };
        }
        function getBn3MaterialTargetProfileLabel() {
            return getBn3ActiveMaterialProfile().profile;
        }
        function getBn3MaterialTargets() {
            return getBn3ActiveMaterialProfile().targets;
        }
        function delayChemicalUntilPostRound2() {
            return false;
        }
        function delayTobaccoUntilPostRound2() {
            return false;
        }
        function resolvePath(key, fallbackFile) {
            try {
                const p = JSON.parse(ns.read('/script-paths.json') || '{}');
                if (typeof p[key] === 'string' && p[key].length > 0)
                    return p[key];
            }
            catch { }
            const script = ns.getScriptName();
            const slash = script.lastIndexOf('/');
            return slash === -1 ? fallbackFile : `${script.slice(0, slash)}/${fallbackFile}`;
        }
        function handoffToOrchestrator(reason) {
            const message = reason || 'Handing control back to /corp/corp-setup.js.';
            log(ns, `INFO: ${message}`, true, 'info');
            ns.tprint(`INFO: ${message}`);
            const pid = ns.run(resolvePath('corp-setup', 'corp-setup.js'), 1, ...ns.args);
            if (pid === 0) {
                const error = 'ERROR: Failed to launch /corp/corp-setup.js during corporation handoff.';
                log(ns, error, true, 'warning');
                ns.tprint(error);
            }
        }
        const AGRI_BOOST = getBoostConfig(c, C.IND_AGRI, C.AGRI_FACTORS, C.AGRI_SIZES, C.AGRI_MATS);
        const CHEM_BOOST = getBoostConfig(c, C.IND_CHEM, C.CHEM_FACTORS, C.CHEM_SIZES, C.CHEM_MATS);
        const TOB_BOOST = getBoostConfig(c, C.IND_TOBACCO, C.TOB_FACTORS, C.TOB_SIZES, C.TOB_MATS);
        const ROUND1_AGRI_REQUIRED = getRequiredMaterialsConfig(c, C.IND_AGRI, { Water: 0.5, Chemicals: 0.2 });
        const ROUND1_AGRI_MAT_SIZES = Object.fromEntries(Object.keys(ROUND1_AGRI_REQUIRED).map((mat) => [mat, c.getMaterialData(mat)?.size ?? 0.05]));
        const ROUND1_AGRI_PRODUCT_MAT_SIZES = Object.freeze({
            Food: c.getMaterialData('Food')?.size ?? 0.03,
            Plants: c.getMaterialData('Plants')?.size ?? 0.05,
        });
        const { getDivisionBoostConfig, getMaterialSize, getPhysicalMaterialSize, estimateBoostTargetsForSize, getMaterialBuyPrice, estimateBoostTopUpCost, estimateMaterialTargetSpend, scaleMaterialTargets, scaleMaterialTargetsFromStored, getProjectedMaterialTargetAddedSpace, fitMaterialTargetsToBudget, getCorpOfficeInitialCost, getCorpWarehouseInitialCost, estimateWarehouseUpgradeSpend, estimateSmartStorageUpgradeSpend, } = makeMaterialHelpers({ c, boostMap: { [C.DIV_AGRI]: AGRI_BOOST, [C.DIV_CHEM]: CHEM_BOOST, [C.DIV_TOBACCO]: TOB_BOOST }, matSizeFallbacks: ROUND1_AGRI_MAT_SIZES, CITIES: C.CITIES, DIV_AGRI: C.DIV_AGRI, DIV_CHEM: C.DIV_CHEM });
        const agriSupplyProdHints = {};
        const DEBUG_ASSET_MATS = ['Water', 'Chemicals', 'Food', 'Plants', 'Real Estate', 'Hardware', 'Robots', 'AI Cores'];
        let latestRound2Offer = 0;
        let latestMeaningfulRound2Offer = 0;
        let latestRound2StagnantNeed = 0;
        let latestBn3PragmaticFloorChecks = 0;
        let lastRound2AssetProxy = null;
        let lastExportRouteError = '';
        let lastBn3SalesPivotState = '';
        let bn3HighBudgetPostfillUnlocked = false;
        let bn3HighBudgetSupportTurn = 0;
        let bn3HighBudgetMaterialProfileState = '';
        let bn3LeanTobSpikeUnlocked = false;
        let bn3LeanTobPreSpikeDummySettleCounter = 0;
        let bn3DynamicLateCheckCounter = 0;
        let bn3DynamicLateSettleChecks = 0;
        let bn3DynamicLateRecoveryBasis = 0;
        let bn3DynamicLateRecoveryLabel = '';
        let bn3DynamicLateRecoveryRatio = C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO;
        let bn3DynamicLateRecoveryStagnation = C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION;
        let bn3HighBudgetPostTargetHoldActive = false;
        let bn3HighBudgetPostTargetHoldChecks = 0;
        let bn3HighBudgetLateSpikeSeen = false;
        let bn3HighBudgetLateSpikeHoldChecks = 0;
        let bn3ForceSpikePrepEntryStagnant = 0; // stagnantChecks value when force-spike hold first activated
        latestTeaSpend = 0;
        latestPartySpend = 0;
        const lastBn3GateNotes = {};
        const lastRound1GateNotes = {};
        const round1ExperimentalBoostTrimActive = {};
        const round1ExperimentalBoostTrimMode = {};
        const round1ExperimentalBoostTrimSellRates = {};
        //  Lock
        const WORKER_LOCK = '/Temp/corp-round2-wait.lock.txt';
        const { readLock, lockValid, acquireLock, readPhase, writePhase, readDoneFlag, corpIsPublic, hasRes } = makeCorpHelpers(ns, c, { lockFile: WORKER_LOCK, phaseFile: C.SETUP_PHASE_FILE, doneFlagFile: C.SETUP_DONE_FLAG });
        if (!acquireLock()) {
            const heldBy = readLock();
            traceStartup(`WARNING: Duplicate worker lock detected for ${ns.getScriptName()} - ` +
                `lock=${WORKER_LOCK} holder=${JSON.stringify(heldBy)}`, true);
            return;
        }
        traceStartup(`INFO: Worker lock acquired - lock=${WORKER_LOCK} pid=${ns.pid}`, true);
        ns.atExit(() => { try {
            ns.rm(WORKER_LOCK, 'home');
        }
        catch { } });
        function isPilotRunning() {
            const pilot = resolvePath('corp-autopilot', 'corp-autopilot.js');
            try {
                return ns.ps('home').some(p => p.filename === pilot);
            }
            catch {
                return false;
            }
        }
        function isPhase6ScalingReady() {
            if (!hasDiv(C.DIV_AGRI) || !hasDiv(C.DIV_CHEM) || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (!divisionInfraReady(C.DIV_CHEM) || !divisionInfraReady(C.DIV_TOBACCO))
                return false;
            if (!c.hasUnlock(C.UNLOCKS.export) || !c.hasUnlock(C.UNLOCKS.smartSupply))
                return false;
            for (const city of C.CITIES) {
                try {
                    const agriOffice = c.getOffice(C.DIV_AGRI, city);
                    const chemOffice = c.getOffice(C.DIV_CHEM, city);
                    const tobOffice = c.getOffice(C.DIV_TOBACCO, city);
                    const tobTarget = city === C.HQ_CITY ? 30 : 20;
                    if ((agriOffice.size ?? 0) < 20 || (agriOffice.numEmployees ?? 0) < 20)
                        return false;
                    if ((chemOffice.size ?? 0) < 9 || (chemOffice.numEmployees ?? 0) < 9)
                        return false;
                    if ((tobOffice.size ?? 0) < tobTarget || (tobOffice.numEmployees ?? 0) < tobTarget)
                        return false;
                }
                catch {
                    return false;
                }
                for (const div of [C.DIV_AGRI, C.DIV_CHEM, C.DIV_TOBACCO]) {
                    try {
                        if ((c.getWarehouse(div, city).level ?? 0) < 6)
                            return false;
                    }
                    catch {
                        return false;
                    }
                }
            }
            return true;
        }
        function isAgriRound1FoundationReady() {
            if (!hasDiv(C.DIV_AGRI) || !divisionInfraReady(C.DIV_AGRI))
                return false;
            try {
                if (Number(c.getDivision(C.DIV_AGRI).researchPoints ?? 0) < 55)
                    return false;
            }
            catch {
                return false;
            }
            return C.CITIES.every((city) => {
                try {
                    const office = c.getOffice(C.DIV_AGRI, city);
                    return Number(office.size ?? 0) >= 4 && Number(office.numEmployees ?? 0) >= 4;
                }
                catch {
                    return false;
                }
            });
        }
        function isAgriCurrentlyBoosted() {
            return C.CITIES.every((city) => {
                try {
                    return AGRI_BOOST.mats.some((mat) => Number(c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0) > 0);
                }
                catch {
                    return false;
                }
            });
        }
        function isRound1WaitStateReady(saved = 0) {
            if (!isAgriRound1FoundationReady())
                return false;
            if (saved >= 2)
                return true;
            if (isAgriCurrentlyBoosted())
                return true;
            try {
                return !useRound1Route() && getRound1PrepStatus().complete;
            }
            catch {
                return false;
            }
        }
        function isBn3LeanRound2ShellReady() {
            if (!useBn3Round2() || !useBn3LeanTobRound2())
                return false;
            if (!c.hasUnlock(C.UNLOCKS.export) || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (!divisionInfraReady(C.DIV_TOBACCO, C.PHASE3_TOB_START_CITIES))
                return false;
            try {
                if ((c.getWarehouse(C.DIV_TOBACCO, C.HQ_CITY).level ?? 0) < 3)
                    return false;
                const office = c.getOffice(C.DIV_TOBACCO, C.HQ_CITY);
                if ((office.size ?? 0) < C.PHASE3_TOB_INITIAL_HQ_OFFICE)
                    return false;
                if ((office.numEmployees ?? 0) < C.PHASE3_TOB_INITIAL_HQ_OFFICE)
                    return false;
            }
            catch {
                return false;
            }
            return tobaccoProducts().length > 0;
        }
        function getLatePrivateRound2RecoveryPhase(saved = 0, divs = null) {
            const liveDivs = divs ?? new Set(c.getCorporation().divisions);
            const requireTobaccoBeforeRound2 = !delayTobaccoUntilPostRound2();
            const requireChemicalBeforeRound2 = !delayChemicalUntilPostRound2();
            const needsPreRound2Bootstrap = requireChemicalBeforeRound2 || requireTobaccoBeforeRound2;
            const latePrivateSignals = liveDivs.has(C.DIV_CHEM) || liveDivs.has(C.DIV_TOBACCO) || c.hasUnlock(C.UNLOCKS.export);
            if (!latePrivateSignals)
                return { round2Phase: null, latePhase: null };
            let round2Phase = !needsPreRound2Bootstrap ? 4 : 4;
            if ((useBn3HighBudgetRound2() && !isBn3HighBudgetRound2ShellReady())
                || (useBn3LeanTobRound2() && !isBn3LeanRound2ShellReady())
                || (requireChemicalBeforeRound2 && !liveDivs.has(C.DIV_CHEM))
                || (requireTobaccoBeforeRound2 && !liveDivs.has(C.DIV_TOBACCO))
                || !c.hasUnlock(C.UNLOCKS.export)) {
                round2Phase = 3;
            }
            let latePhase = saved >= 5 ? saved : null;
            if (isPostRound2BootstrapReady())
                latePhase = Math.max(latePhase ?? 0, 5);
            if (isPhase6ScalingReady())
                latePhase = Math.max(latePhase ?? 0, 6);
            return { round2Phase, latePhase };
        }
        function inferPhase(saved = 0) {
            if (!c.hasCorporation())
                return 0;
            const corp = c.getCorporation();
            if (corpIsPublic(corp))
                return 10;
            const divs = new Set(corp.divisions);
            const requireTobaccoBeforeRound2 = !delayTobaccoUntilPostRound2();
            const requireChemicalBeforeRound2 = !delayChemicalUntilPostRound2();
            const needsPreRound2Bootstrap = requireChemicalBeforeRound2 || requireTobaccoBeforeRound2;
            const hasCoreUnlocks = c.hasUnlock(C.UNLOCKS.warehouseAPI) && c.hasUnlock(C.UNLOCKS.officeAPI);
            if (!hasCoreUnlocks)
                return 0;
            if (!divs.has(C.DIV_AGRI))
                return 1;
            const round = c.getInvestmentOffer().round;
            const recoveredPhase = getLatePrivateRound2RecoveryPhase(saved, divs);
            if (round <= 2 && recoveredPhase.latePhase != null)
                return recoveredPhase.latePhase;
            if (round <= 1 && recoveredPhase.round2Phase != null)
                return Math.max(recoveredPhase.round2Phase, Math.min(saved, 4));
            if (round <= 1)
                return isRound1WaitStateReady(saved) ? 2 : 1;
            if (!needsPreRound2Bootstrap && round <= 2)
                return 4;
            if (useBn3HighBudgetRound2() && !isBn3HighBudgetRound2ShellReady())
                return 3;
            if (useBn3LeanTobRound2() && !isBn3LeanRound2ShellReady())
                return 3;
            if ((requireChemicalBeforeRound2 && !divs.has(C.DIV_CHEM))
                || (requireTobaccoBeforeRound2 && !divs.has(C.DIV_TOBACCO))
                || (needsPreRound2Bootstrap && !c.hasUnlock(C.UNLOCKS.export)))
                return 3;
            if (round <= 2)
                return 4;
            if (!isPostRound2BootstrapReady())
                return 5;
            if (!isPhase6ScalingReady())
                return 6;
            if (round <= 3)
                return Math.max(saved, 7);
            if (round === 4)
                return Math.max(saved, 8);
            return Math.max(saved, 9);
        }
        function reconcilePhase() {
            const saved = readPhase();
            const inferred = inferPhase(saved);
            if (saved !== inferred) {
                log(ns, `INFO: Reconciled setup phase ${saved} -> ${inferred} from corporation state.`, true, 'info');
                writePhase(inferred);
            }
            return inferred;
        }
        if (!c.hasCorporation())
            writeSetupRoute(null);
        else
            restorePersistedBn3Round2State();
        phase = reconcilePhase();
        clearLingeringMaterialBuys();
        let round1ReinvestDebtSettleChecks = 0;
        traceStartup(`INFO: Post-reconcile - phase=${phase} | ${getStartupSnapshot('reconciled')}`, true);
        kickCorpDebugWorker(true);
        if (phase >= 10) {
            ns.write(C.SETUP_DONE_FLAG, 'true', 'w');
            const pilot = resolvePath('corp-autopilot', 'corp-autopilot.js');
            if (!ns.ps('home').some(p => p.filename === pilot))
                ns.run(pilot, 1, ...(useIncomeMode() ? ['--income-mode'] : []));
            return;
        }
        if (!c.hasCorporation() && phase !== 0) {
            phase = 0;
            writePhase(0);
            writeSetupRoute(null);
            try {
                ns.rm(C.SETUP_DONE_FLAG, 'home');
            }
            catch { }
        }
        if (phase >= 3) {
            lockBn3HighBudgetRound2Profile();
        }
        async function waitCycles(n = 1) {
            syncMoraleWorkerSnapshot();
            syncProductWorkerSnapshot();
            kickCorpDebugWorker();
            printCorpDebugDump();
            await ns.sleep(C.CYCLE_MS * n);
        }
        function getCorpStateName() {
            try {
                return String(c.getCorporation().nextState ?? '');
            }
            catch {
                return '';
            }
        }
        async function waitForFreshPurchasePass() {
            // nextUpdate resolves with the state that just completed, including during bonus time.
            while (await c.nextUpdate() !== "PURCHASE") { /* wait */ }
            return true;
        }
        async function waitUntilNotPurchase(timeoutMs = C.CYCLE_MS + 5000) {
            const deadline = Date.now() + Math.max(2000, Number(timeoutMs ?? 0) || 0);
            while (Date.now() < deadline) {
                if (getCorpStateName() !== 'PURCHASE')
                    return true;
                await ns.sleep(100);
            }
            return getCorpStateName() !== 'PURCHASE';
        }
        function noteBn3Gate(key, message, level = 'info') {
            if (!message)
                return;
            if (lastBn3GateNotes[key] === message)
                return;
            lastBn3GateNotes[key] = message;
            log(ns, `INFO: ${message}`, true, level);
        }
        //  Job assignment (two-pass zero first, then set targets) 
        // setJobAssignment operates on employeeNextJobs (pending state).
        // Pass 1 zeros all freed to Unassigned pool. Pass 2 draws from that pool.
        function getDivisionJobFillOrder(div, city, jobCounts = {}) {
            if (div === C.DIV_CHEM)
                return ['eng', 'ops', 'mgmt', 'rnd', 'biz'];
            if (div === C.DIV_TOBACCO) {
                if (city === C.HQ_CITY && hasActiveTobaccoDevelopment())
                    return ['eng', 'mgmt', 'ops', 'biz', 'rnd'];
                return ['biz', 'eng', 'mgmt', 'ops', 'rnd'];
            }
            if (div === C.DIV_AGRI) {
                if (Number(jobCounts.biz ?? 0) >= 3)
                    return ['biz', 'eng', 'mgmt', 'ops', 'rnd'];
                if (Number(jobCounts.rnd ?? 0) >= 3 && sumJobCounts(jobCounts) <= 6)
                    return ['rnd', 'eng', 'ops', 'mgmt', 'biz'];
                return ['eng', 'ops', 'mgmt', 'biz', 'rnd'];
            }
            return ['eng', 'ops', 'mgmt', 'biz', 'rnd'];
        }
        function normalizeJobCountsForOffice(div, city, jobCounts = {}, targetSize = null) {
            const normalized = {
                ops: Math.max(0, Math.floor(Number(jobCounts.ops ?? 0) || 0)),
                eng: Math.max(0, Math.floor(Number(jobCounts.eng ?? 0) || 0)),
                biz: Math.max(0, Math.floor(Number(jobCounts.biz ?? 0) || 0)),
                mgmt: Math.max(0, Math.floor(Number(jobCounts.mgmt ?? 0) || 0)),
                rnd: Math.max(0, Math.floor(Number(jobCounts.rnd ?? 0) || 0)),
            };
            let totalEmployees = 0;
            try {
                const office = c.getOffice(div, city);
                totalEmployees = Math.max(0, Math.floor(Number(targetSize ?? office.numEmployees ?? office.size ?? 0) || 0));
            }
            catch {
                totalEmployees = Math.max(0, Math.floor(Number(targetSize ?? 0) || 0));
            }
            if (totalEmployees <= 0)
                return normalized;
            const fillOrder = getDivisionJobFillOrder(div, city, normalized);
            const requestedOrder = Object.entries(normalized)
                .filter(([, count]) => count > 0)
                .sort((a, b) => {
                if (b[1] !== a[1])
                    return b[1] - a[1];
                return fillOrder.indexOf(a[0]) - fillOrder.indexOf(b[0]);
            })
                .map(([job]) => job);
            const cycleOrder = requestedOrder.length > 0 ? requestedOrder : fillOrder;
            const capped = { ops: 0, eng: 0, biz: 0, mgmt: 0, rnd: 0 };
            let assigned = 0;
            for (const job of requestedOrder) {
                const wanted = normalized[job];
                const take = Math.min(wanted, Math.max(0, totalEmployees - assigned));
                capped[job] = take;
                assigned += take;
                if (assigned >= totalEmployees)
                    return capped;
            }
            for (let i = 0; assigned < totalEmployees; i++, assigned++) {
                const job = cycleOrder[i % cycleOrder.length];
                capped[job] = Number(capped[job] ?? 0) + 1;
            }
            return capped;
        }
        function assignJobs(div, city, { ops = 0, eng = 0, biz = 0, mgmt = 0, rnd = 0 } = {}) {
            const jobCounts = normalizeJobCountsForOffice(div, city, { ops, eng, biz, mgmt, rnd });
            for (const job of [C.JOBS.ops, C.JOBS.eng, C.JOBS.biz, C.JOBS.mgmt, C.JOBS.rnd])
                try {
                    c.setJobAssignment(div, city, job, 0);
                }
                catch { }
            if (jobCounts.ops > 0)
                try {
                    c.setJobAssignment(div, city, C.JOBS.ops, jobCounts.ops);
                }
                catch { }
            if (jobCounts.eng > 0)
                try {
                    c.setJobAssignment(div, city, C.JOBS.eng, jobCounts.eng);
                }
                catch { }
            if (jobCounts.biz > 0)
                try {
                    c.setJobAssignment(div, city, C.JOBS.biz, jobCounts.biz);
                }
                catch { }
            if (jobCounts.mgmt > 0)
                try {
                    c.setJobAssignment(div, city, C.JOBS.mgmt, jobCounts.mgmt);
                }
                catch { }
            if (jobCounts.rnd > 0)
                try {
                    c.setJobAssignment(div, city, C.JOBS.rnd, jobCounts.rnd);
                }
                catch { }
        }
        function fillOffice(div, city, targetSize, jobCounts) {
            const off = c.getOffice(div, city);
            if (off.size < targetSize)
                c.upgradeOfficeSize(div, city, targetSize - off.size);
            const n = c.getOffice(div, city).numEmployees;
            for (let i = n; i < targetSize; i++)
                c.hireEmployee(div, city, C.JOBS.unassigned);
            assignJobs(div, city, normalizeJobCountsForOffice(div, city, jobCounts, targetSize));
        }
        //  Boost materials 
        // Uses 70% of warehouse capacity for boosts (30% reserved for production stock).
        // Warehouse size = level 100 SmartStorageMult DivResearchMult.
        function getExperimentalRound1AgriBoostTargets(city, profile = 'dynamic') {
            try {
                if (!useRound1Route() || !hasDiv(C.DIV_AGRI) || !c.hasWarehouse(C.DIV_AGRI, city)) {
                    return getBoostTargets(C.DIV_AGRI, city, AGRI_BOOST.factors, AGRI_BOOST.sizes, AGRI_BOOST.mats);
                }
                if (profile === 'initial') {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    return optimalBoosts(wh.size * C.ROUND1_ROUTE_FIXED_INITIAL_BOOST_USAGE_PCT, [...AGRI_BOOST.factors], [...AGRI_BOOST.sizes], [...AGRI_BOOST.mats]);
                }
                const metrics = getExperimentalRound1AgriPressureMetrics(city, profile);
                return optimalBoosts(metrics.boostSpace, [...AGRI_BOOST.factors], [...AGRI_BOOST.sizes], [...AGRI_BOOST.mats]);
            }
            catch {
                return getBoostTargets(C.DIV_AGRI, city, AGRI_BOOST.factors, AGRI_BOOST.sizes, AGRI_BOOST.mats);
            }
        }
        function getExperimentalRound1AgriPressureMetrics(city, profile = 'dynamic') {
            try {
                const wh = c.getWarehouse(C.DIV_AGRI, city);
                const flow = getAgriCityFlowNumbers(city);
                const size = Math.max(0, Number(wh.size ?? 0));
                const used = Math.max(0, Number(wh.sizeUsed ?? 0));
                const productStoredSpace = (flow.foodStored * ROUND1_AGRI_PRODUCT_MAT_SIZES.Food) +
                    (flow.plantsStored * ROUND1_AGRI_PRODUCT_MAT_SIZES.Plants);
                const currentInputSpace = (flow.waterStored * getMaterialSize('Water')) +
                    (flow.chemicalsStored * getMaterialSize('Chemicals'));
                const usage = size > 0 ? used / size : 0;
                const baseExpected = getExperimentalRound1AgriExpectedFlow(city);
                const computeMetrics = (expected) => {
                    const inputLeeway = profile === 'initial'
                        ? C.ROUND1_ROUTE_INITIAL_BOOST_INPUT_LEEWAY
                        : C.ROUND1_ROUTE_DYNAMIC_BOOST_INPUT_LEEWAY;
                    const pressureBufferCycles = useRound1Route()
                        ? C.ROUND1_ROUTE_BOOST_PRESSURE_SUPPLY_BUFFER_CYCLES
                        : C.ROUND1_SUPPLY_BUFFER_CYCLES;
                    const baseTargetInputSpace = Object.entries(ROUND1_AGRI_REQUIRED).reduce((total, [mat, coeff]) => {
                        const sizePerUnit = getMaterialSize(mat);
                        const targetUnits = expected.perProduct *
                            coeff *
                            C.CYCLE_SECS *
                            pressureBufferCycles *
                            inputLeeway;
                        return total + Math.max(0, targetUnits) * sizePerUnit;
                    }, 0);
                    const targetInputSpace = profile === 'initial'
                        ? Math.max(C.ROUND1_ROUTE_INITIAL_BOOST_MIN_INPUT_SPACE, baseTargetInputSpace)
                        : baseTargetInputSpace;
                    const prodCycles = profile === 'initial'
                        ? C.ROUND1_ROUTE_INITIAL_BOOST_PROD_CYCLES
                        : C.ROUND1_ROUTE_DYNAMIC_BOOST_PROD_CYCLES;
                    const productSpikeSpace = ((expected.food * ROUND1_AGRI_PRODUCT_MAT_SIZES.Food) +
                        (expected.plants * ROUND1_AGRI_PRODUCT_MAT_SIZES.Plants)) *
                        C.CYCLE_SECS *
                        prodCycles *
                        C.ROUND1_ROUTE_DYNAMIC_BOOST_PROD_LEEWAY;
                    const safetyPct = profile === 'initial'
                        ? C.ROUND1_ROUTE_INITIAL_BOOST_SAFETY_PCT
                        : C.ROUND1_ROUTE_DYNAMIC_BOOST_SAFETY_PCT;
                    const safetySpace = Math.max(1, size * safetyPct);
                    const maxTotalUsagePct = profile === 'initial'
                        ? C.ROUND1_ROUTE_INITIAL_BOOST_MAX_TOTAL_USAGE_PCT
                        : C.ROUND1_ROUTE_DYNAMIC_BOOST_MAX_TOTAL_USAGE_PCT;
                    const nonBoostSpace = productStoredSpace + Math.max(currentInputSpace, targetInputSpace);
                    const safeTotalUsageSpace = Math.min(size * maxTotalUsagePct, Math.max(0, size - productSpikeSpace - safetySpace));
                    const boostSpace = Math.max(0, safeTotalUsageSpace - nonBoostSpace);
                    const inputCatchupSpace = Math.max(0, targetInputSpace - currentInputSpace);
                    const predictedUsage = size > 0
                        ? Math.min(1, (used + productSpikeSpace + inputCatchupSpace + safetySpace) / size)
                        : 0;
                    return {
                        size,
                        used,
                        usage,
                        predictedUsage,
                        boostSpace,
                        productSpikeSpace,
                        inputCatchupSpace,
                        safetySpace,
                    };
                };
                let projectedBoostRatio = 1;
                let metrics = computeMetrics(baseExpected);
                if (profile === 'initial') {
                    for (let i = 0; i < 2; i++) {
                        const nextRatio = Math.min(C.ROUND1_ROUTE_INITIAL_BOOST_EXPECTED_RATIO_CAP, estimateExperimentalRound1AgriProjectedBoostRatio(city, metrics.boostSpace));
                        if (nextRatio <= projectedBoostRatio + 0.01)
                            break;
                        projectedBoostRatio = nextRatio;
                        metrics = computeMetrics({
                            perProduct: baseExpected.perProduct * projectedBoostRatio,
                            food: baseExpected.food * projectedBoostRatio,
                            plants: baseExpected.plants * projectedBoostRatio,
                        });
                    }
                }
                return { ...metrics, projectedBoostRatio };
            }
            catch {
                return {
                    size: 0,
                    used: 0,
                    usage: 0,
                    predictedUsage: 0,
                    boostSpace: 0,
                    productSpikeSpace: 0,
                    inputCatchupSpace: 0,
                    safetySpace: 0,
                    projectedBoostRatio: 1,
                };
            }
        }
        function getExperimentalRound1AgriExpectedFlow(city) {
            try {
                const flow = getAgriCityFlowNumbers(city);
                const officeSize = Math.max(1, Number(c.getOffice(C.DIV_AGRI, city).size ?? 0));
                const bootstrapProd = Math.max(8, officeSize * (useBn3Round2() ? 3 : 2));
                const hintedProd = Math.max(Number(agriSupplyProdHints[city] ?? 0) * 0.9, bootstrapProd);
                const perProduct = Math.max(Number(flow.foodProduction ?? 0), Number(flow.plantsProduction ?? 0), hintedProd);
                return {
                    perProduct,
                    food: Math.max(Number(flow.foodProduction ?? 0), perProduct),
                    plants: Math.max(Number(flow.plantsProduction ?? 0), perProduct),
                };
            }
            catch {
                return { perProduct: 0, food: 0, plants: 0 };
            }
        }
        function estimateExperimentalRound1AgriProjectedBoostRatio(city, boostSpace) {
            try {
                const currentContribution = getDivisionCityBoostContribution(C.DIV_AGRI, city);
                const projectedTargets = optimalBoosts(Math.max(0, Number(boostSpace ?? 0)), [...AGRI_BOOST.factors], [...AGRI_BOOST.sizes], [...AGRI_BOOST.mats]);
                const projectedContribution = getDivisionCityBoostContribution(C.DIV_AGRI, city, projectedTargets);
                if (!Number.isFinite(currentContribution) || currentContribution <= 0)
                    return 1;
                return Math.max(1, projectedContribution / currentContribution);
            }
            catch {
                return 1;
            }
        }
        function getBoostTargets(div, city, factors, sizes, mats, usagePct = 0.70) {
            try {
                const wh = c.getWarehouse(div, city);
                return optimalBoosts(wh.size * usagePct, [...factors], [...sizes], [...mats]);
            }
            catch {
                return {};
            }
        }
        function getDivisionCityBoostContribution(div, city, targets = null) {
            try {
                const config = getDivisionBoostConfig(div);
                if (!config || !c.hasWarehouse(div, city))
                    return 1;
                let cityMult = 1;
                for (let i = 0; i < config.mats.length; i++) {
                    const mat = config.mats[i];
                    const factor = Math.max(0, Number(config.factors[i] ?? 0));
                    if (factor <= 0)
                        continue;
                    const qty = Math.max(0, Number(targets?.[mat] ?? c.getMaterial(div, city, mat).stored ?? 0));
                    cityMult *= Math.pow(1 + 0.002 * qty, factor);
                }
                return Math.max(1, Math.pow(cityMult, 0.73));
            }
            catch {
                return 1;
            }
        }
        async function applyBoostMaterials(div, city, targets, reserve = 0) {
            let scale = 1;
            if (Number.isFinite(reserve)) {
                const spend = estimateMaterialTargetSpend(div, city, targets);
                const budget = Math.max(0, Number(c.getCorporation().funds ?? 0) - reserve);
                if (!Number.isFinite(spend) || spend <= 0 || budget <= 0)
                    return;
                if (spend > budget)
                    scale = budget / spend;
            }
            try {
                if (c.hasWarehouse(div, city)) {
                    prevWHCapacity[`${div}|${city}`] = Number(c.getWarehouse(div, city).size ?? 0);
                }
            }
            catch { }
            let anyNeeded = false;
            await waitUntilNotPurchase();
            for (const [mat, target] of Object.entries(targets)) {
                const stored = c.getMaterial(div, city, mat).stored;
                const needed = Math.max(0, target - stored) * scale;
                if (needed > 0) {
                    c.buyMaterial(div, city, mat, needed / C.CYCLE_SECS);
                    anyNeeded = true;
                }
            }
            if (anyNeeded) {
                await waitForFreshPurchasePass();
                for (const mat of Object.keys(targets))
                    c.buyMaterial(div, city, mat, 0);
            }
        }
        async function applyBoostMaterialsBatch(div, cityTargets, reserve = 0) {
            const targetsByCity = Object.fromEntries(Object.entries(cityTargets ?? {}).filter(([, targets]) => targets && Object.keys(targets).length > 0));
            const cities = Object.keys(targetsByCity);
            if (!cities.length)
                return 0;
            let scale = 1;
            if (Number.isFinite(reserve)) {
                const spend = cities.reduce((total, city) => total + estimateMaterialTargetSpend(div, city, targetsByCity[city]), 0);
                const budget = Math.max(0, Number(c.getCorporation().funds ?? 0) - reserve);
                if (!Number.isFinite(spend) || spend <= 0 || budget <= 0)
                    return 0;
                if (spend > budget)
                    scale = budget / spend;
            }
            let anyNeeded = false;
            const activeBuys = [];
            await waitUntilNotPurchase();
            for (const city of cities) {
                try {
                    if (c.hasWarehouse(div, city)) {
                        prevWHCapacity[`${div}|${city}`] = Number(c.getWarehouse(div, city).size ?? 0);
                    }
                }
                catch { }
                for (const [mat, target] of Object.entries(targetsByCity[city])) {
                    const stored = c.getMaterial(div, city, mat).stored;
                    const needed = Math.max(0, target - stored) * scale;
                    if (needed <= 0)
                        continue;
                    c.buyMaterial(div, city, mat, needed / C.CYCLE_SECS);
                    activeBuys.push([city, mat]);
                    anyNeeded = true;
                }
            }
            if (anyNeeded) {
                await waitForFreshPurchasePass();
                for (const [city, mat] of activeBuys)
                    c.buyMaterial(div, city, mat, 0);
            }
            return scale;
        }
        async function applyBoostMaterialsBatchChunked(div, cityTargets, reserve = 0, chunkFraction = 1, maxPasses = 1) {
            const finalTargetsByCity = Object.fromEntries(Object.entries(cityTargets ?? {}).filter(([, targets]) => targets && Object.keys(targets).length > 0));
            const cities = Object.keys(finalTargetsByCity);
            if (!cities.length)
                return { passes: 0 };
            const clampedChunkFraction = clamp(chunkFraction, 0.05, 1);
            const cappedPasses = Math.max(1, Math.floor(Number(maxPasses ?? 1) || 1));
            let passes = 0;
            for (let pass = 0; pass < cappedPasses; pass++) {
                const chunkTargetsByCity = {};
                let hasRemainingNeed = false;
                for (const city of cities) {
                    const chunkTargets = {};
                    for (const [mat, finalTarget] of Object.entries(finalTargetsByCity[city])) {
                        const stored = Math.max(0, Number(c.getMaterial(div, city, mat).stored ?? 0));
                        const deficit = Math.max(0, Number(finalTarget ?? 0) - stored);
                        if (deficit <= 0.5)
                            continue;
                        chunkTargets[mat] = stored + deficit * clampedChunkFraction;
                        hasRemainingNeed = true;
                    }
                    if (Object.keys(chunkTargets).length > 0) {
                        chunkTargetsByCity[city] = chunkTargets;
                    }
                }
                if (!hasRemainingNeed)
                    break;
                await applyBoostMaterialsBatch(div, chunkTargetsByCity, reserve);
                passes++;
            }
            return { passes };
        }
        // Re-apply boosts whenever warehouse capacity changes from level, Smart Storage, or research.
        const prevWHCapacity = {};
        async function refreshBoosts(div, factors, sizes, mats) {
            for (const city of C.CITIES) {
                try {
                    const key = `${div}|${city}`;
                    const cap = c.getWarehouse(div, city).size;
                    if (cap !== prevWHCapacity[key]) {
                        prevWHCapacity[key] = cap;
                        const targets = useRound1Route() && div === C.DIV_AGRI
                            ? getExperimentalRound1AgriBoostTargets(city)
                            : getBoostTargets(div, city, factors, sizes, mats);
                        await applyBoostMaterials(div, city, targets);
                    }
                }
                catch { }
            }
        }
        //  Division helpers 
        function hasDiv(div) {
            try {
                return c.getCorporation().divisions.includes(div);
            }
            catch {
                return false;
            }
        }
        function stopManagedMaterialBuys(div, materials, cities = C.CITIES) {
            if (!hasDiv(div))
                return;
            for (const city of cities) {
                for (const mat of materials) {
                    try {
                        c.buyMaterial(div, city, mat, 0);
                    }
                    catch { }
                }
            }
        }
        function clearLingeringMaterialBuys() {
            stopManagedMaterialBuys(C.DIV_AGRI, [...new Set([...Object.keys(ROUND1_AGRI_REQUIRED), ...C.AGRI_MATS, ...Object.keys(C.ROUND2_BN3_MATERIAL_TARGETS)])]);
            stopManagedMaterialBuys(C.DIV_CHEM, [...new Set(['Water', ...C.CHEM_MATS])]);
            stopManagedMaterialBuys(C.DIV_TOBACCO, [...new Set(['Plants', ...C.TOB_MATS])]);
        }
        function expandIndustryCost(industry) {
            try {
                return c.getIndustryData(industry).startingCost;
            }
            catch {
                return Infinity;
            }
        }
        function expandToCities(div, targetCities = C.CITIES) {
            const existing = c.getDivision(div).cities;
            for (const city of targetCities) {
                if (!existing.includes(city))
                    try {
                        c.expandCity(div, city);
                    }
                    catch { }
            }
            for (const city of targetCities)
                if (!c.hasWarehouse(div, city))
                    try {
                        c.purchaseWarehouse(div, city);
                    }
                    catch { }
        }
        function buyUnlock(name) {
            try {
                if (!c.hasUnlock(name)) {
                    c.purchaseUnlock(name);
                    log(ns, `  Purchased: ${name}`, false, 'info');
                }
            }
            catch (e) {
                log(ns, `  WARN: Could not buy "${name}": ${e?.message}`, false, 'warning');
            }
        }
        function enableSmartSupply(div, cities = C.CITIES) {
            if (!c.hasUnlock(C.UNLOCKS.smartSupply))
                return;
            for (const city of cities)
                try {
                    if (c.hasWarehouse(div, city))
                        c.setSmartSupply(div, city, true);
                }
                catch { }
        }
        function disableSmartSupply(div, cities = C.CITIES) {
            if (!c.hasUnlock(C.UNLOCKS.smartSupply))
                return;
            for (const city of cities)
                try {
                    if (c.hasWarehouse(div, city))
                        c.setSmartSupply(div, city, false);
                }
                catch { }
        }
        function setLeftovers(div, city, materials) {
            if (!c.hasUnlock(C.UNLOCKS.smartSupply))
                return;
            for (const material of materials) {
                try {
                    c.setSmartSupplyOption(div, city, material, 'leftovers');
                }
                catch { }
            }
        }
        function divisionInfraReady(div, targetCities = C.CITIES) {
            try {
                const cities = c.getDivision(div).cities;
                return targetCities.every(city => cities.includes(city) && c.hasWarehouse(div, city));
            }
            catch {
                return false;
            }
        }
        async function waitForDivisionInfrastructure(div, label, targetCities = C.CITIES) {
            while (!divisionInfraReady(div, targetCities)) {
                expandToCities(div, targetCities);
                if (!divisionInfraReady(div, targetCities)) {
                    log(ns, `  Waiting for ${label} city/warehouse expansion...`, false);
                    await waitCycles(2);
                }
            }
        }
        async function waitForWarehouseLevel(div, city, targetLevel) {
            while (true) {
                try {
                    const wh = c.getWarehouse(div, city);
                    if (wh.level >= targetLevel)
                        return;
                    c.upgradeWarehouse(div, city, 1);
                }
                catch { }
                await waitCycles(1);
            }
        }
        function bulkUpgradeWarehousesToLevel(div, targetLevel, reserve = 0, targetCities = C.CITIES) {
            let complete = true;
            for (const city of targetCities) {
                try {
                    while (true) {
                        const wh = c.getWarehouse(div, city);
                        if (wh.level >= targetLevel)
                            break;
                        const cost = c.getUpgradeWarehouseCost(div, city, 1);
                        const funds = Number(c.getCorporation().funds ?? 0);
                        if (!Number.isFinite(cost) || funds - cost < reserve) {
                            complete = false;
                            break;
                        }
                        c.upgradeWarehouse(div, city, 1);
                    }
                    if (c.getWarehouse(div, city).level < targetLevel)
                        complete = false;
                }
                catch {
                    complete = false;
                }
            }
            return complete;
        }
        async function waitFillOffice(div, city, targetSize, jobCounts) {
            while (true) {
                try {
                    fillOffice(div, city, targetSize, jobCounts);
                    return;
                }
                catch { }
                await waitCycles(1);
            }
        }
        async function warmupBn3HighBudgetTobacco() {
            if (!useBn3HighBudgetRound2())
                return;
            if (hasDiv(C.DIV_TOBACCO) && tobaccoProducts().length > 0)
                return;
            log(ns, 'INFO: BN3 high-budget phase-3 warmup - bringing the Tobacco HQ/product shell online.', true, 'info');
            while (!hasDiv(C.DIV_TOBACCO)) {
                const tobCost = expandIndustryCost(C.IND_TOBACCO);
                if (c.getCorporation().funds >= tobCost + C.PHASE3_EXPORT_RESERVE) {
                    c.expandIndustry(C.IND_TOBACCO, C.DIV_TOBACCO);
                    log(ns, 'INFO: Tobacco launched.', true, 'success');
                    break;
                }
                maintainRound1AgriSupply();
                log(ns, `  Waiting for Tobacco: ${formatMoney(c.getCorporation().funds)} / ${formatMoney(tobCost)}`, false);
                await waitCycles(2);
            }
            await waitForDivisionInfrastructure(C.DIV_TOBACCO, 'Tobacco', C.PHASE3_TOB_START_CITIES);
            await waitFillOffice(C.DIV_TOBACCO, C.HQ_CITY, C.PHASE3_TOB_INITIAL_HQ_OFFICE, { ops: 1, eng: 3, biz: 1, mgmt: 1 });
            boostMorale(C.DIV_AGRI, C.DIV_TOBACCO);
            ensureTobaccoProduct(C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RESERVE);
        }
        function getBn3HighBudgetPhase3Reserve() {
            const liveFunds = Math.max(0, Number(c.getCorporation().funds ?? 0));
            const baseline = Math.max(0, Number(bn3HighBudgetRound2StartFunds ?? 0)) || liveFunds;
            return Math.max(C.ROUND2_BN3_HIGH_BUDGET_RESERVE, baseline * C.ROUND2_BN3_HIGH_BUDGET_RESERVE_PCT);
        }
        async function launchBn3HighBudgetPhase3Shell() {
            lockBn3HighBudgetRound2Profile();
            const chemCost = expandIndustryCost(C.IND_CHEM);
            const tobCost = expandIndustryCost(C.IND_TOBACCO);
            const exportCost = unlockCost(C.UNLOCKS.export, 20e9);
            while (!hasDiv(C.DIV_CHEM) || !hasDiv(C.DIV_TOBACCO) || !c.hasUnlock(C.UNLOCKS.export)) {
                const missingChem = !hasDiv(C.DIV_CHEM);
                const missingTob = !hasDiv(C.DIV_TOBACCO);
                const missingExport = !c.hasUnlock(C.UNLOCKS.export);
                const needed = (missingChem ? chemCost : 0) +
                    (missingTob ? tobCost : 0) +
                    (missingExport ? exportCost : 0) +
                    C.PHASE3_EXPORT_RESERVE;
                if (c.getCorporation().funds >= needed) {
                    if (missingChem) {
                        c.expandIndustry(C.IND_CHEM, C.DIV_CHEM);
                        log(ns, 'INFO: Chemical launched.', true, 'success');
                    }
                    if (missingTob) {
                        c.expandIndustry(C.IND_TOBACCO, C.DIV_TOBACCO);
                        log(ns, 'INFO: Tobacco launched.', true, 'success');
                    }
                    if (missingExport) {
                        buyUnlock(C.UNLOCKS.export);
                    }
                    continue;
                }
                await investInAgricultureWhileWaitingForChemical();
                log(ns, `  Waiting for BN3 high-budget shell: ${formatMoney(c.getCorporation().funds)} / ${formatMoney(needed)} ` +
                    `(Chem ${missingChem ? 'pending' : 'ok'}, Tobacco ${missingTob ? 'pending' : 'ok'}, Export ${missingExport ? 'pending' : 'ok'})`, false);
                await waitCycles(2);
            }
            await waitForDivisionInfrastructure(C.DIV_CHEM, 'Chemical', C.PHASE3_CHEM_START_CITIES);
            await waitForDivisionInfrastructure(C.DIV_TOBACCO, 'Tobacco', C.PHASE3_TOB_START_CITIES);
            for (const city of C.PHASE3_CHEM_START_CITIES) {
                await waitForWarehouseLevel(C.DIV_CHEM, city, C.PHASE3_CHEM_INITIAL_WAREHOUSE);
                await waitFillOffice(C.DIV_CHEM, city, C.PHASE3_CHEM_INITIAL_OFFICE, { ops: 1, eng: 1, rnd: 1 });
                try {
                    c.sellMaterial(C.DIV_CHEM, city, 'Chemicals', 'MAX', 'MP');
                }
                catch { }
            }
            await warmupBn3HighBudgetTobacco();
            configureExports();
            maintainChemicalWaterSupply();
            boostMorale(C.DIV_AGRI, C.DIV_CHEM, C.DIV_TOBACCO);
        }
        async function runBn3HighBudgetPhase3Budget(maxActions = 64) {
            const actions = [];
            for (let i = 0; i < maxActions; i++) {
                const reserve = getBn3HighBudgetPhase3Reserve();
                ensureTobaccoProduct(getBn3LeanTobaccoProductReserve(reserve));
                let action = tryAggressiveWarmupHQStep(reserve) ??
                    tryRound2TobaccoStep(reserve, false, true) ??
                    tryBn3HighBudgetWilsonSeedStep(reserve) ??
                    tryRound2ChemStep(reserve, 0) ??
                    tryBn3Round2UpgradeStep(reserve) ??
                    tryBn3Round2OfficeStep(reserve) ??
                    tryBn3Round2WarehouseStep(reserve);
                if (!action) {
                    action = await tryBn3Round2MaterialStep(reserve);
                }
                if (!action)
                    break;
                actions.push({ action, reserve });
                maintainPreRound2SupplyState();
                configureExports();
                if (c.hasUnlock(C.UNLOCKS.smartSupply)) {
                    stopRound1AgriSupply();
                    stopChemicalWaterSupply();
                    enableSmartSupply(C.DIV_AGRI);
                    enableSmartSupply(C.DIV_CHEM);
                    enableSmartSupply(C.DIV_TOBACCO);
                }
            }
            return actions;
        }
        function maintainAgriSalesAndJobs(jobCounts = { ops: 1, eng: 1, biz: 1, mgmt: 1 }) {
            for (const city of C.CITIES) {
                try {
                    c.sellMaterial(C.DIV_AGRI, city, 'Food', 'MAX', 'MP');
                }
                catch { }
                try {
                    c.sellMaterial(C.DIV_AGRI, city, 'Plants', 'MAX', 'MP');
                }
                catch { }
                try {
                    assignJobs(C.DIV_AGRI, city, jobCounts);
                }
                catch { }
            }
        }
        function maintainRound1AgriSupply(cities = C.CITIES, reserve = 0, refreshSecs = C.CYCLE_SECS, profile = 'dynamic') {
            if (!C.ROUND1_USE_CUSTOM_SUPPLY)
                return;
            const funds = Number(c.getCorporation().funds ?? 0);
            const reserveConstrained = Number.isFinite(reserve) && reserve > 0 && funds <= reserve;
            const clampBn3Inputs = useBn3Round2() && phase >= 4 && !c.hasUnlock(C.UNLOCKS.smartSupply);
            const startupSupplyMode = useRound1Route() && (profile === 'initial' || profile === 'startup');
            const initialSeedMode = startupSupplyMode;
            const effectiveRefreshSecs = Math.max(1, Number(refreshSecs ?? C.CYCLE_SECS) || C.CYCLE_SECS);
            const refillHorizonSecs = startupSupplyMode
                ? Math.min(effectiveRefreshSecs, C.CYCLE_SECS)
                : effectiveRefreshSecs;
            const bufferCycles = useRound1Route()
                ? (startupSupplyMode
                    ? C.ROUND1_ROUTE_STARTUP_SUPPLY_BUFFER_CYCLES
                    : C.ROUND1_ROUTE_AGRI_SUPPLY_BUFFER_CYCLES)
                : C.ROUND1_SUPPLY_BUFFER_CYCLES;
            for (const city of cities) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    const freeSpace = Math.max(0, wh.size - wh.sizeUsed);
                    const usage = Number(wh.size ?? 0) > 0 ? Number(wh.sizeUsed ?? 0) / Number(wh.size ?? 1) : 0;
                    const observedProd = Math.max(c.getMaterial(C.DIV_AGRI, city, 'Plants').productionAmount || 0, c.getMaterial(C.DIV_AGRI, city, 'Food').productionAmount || 0, 0);
                    const food = c.getMaterial(C.DIV_AGRI, city, 'Food');
                    const plants = c.getMaterial(C.DIV_AGRI, city, 'Plants');
                    const productStock = Math.max(0, Number(food.stored ?? 0)) + Math.max(0, Number(plants.stored ?? 0));
                    const officeSize = Math.max(1, Number(c.getOffice(C.DIV_AGRI, city).size ?? 0));
                    const bootstrapProd = Math.max(8, officeSize * (useBn3Round2() ? 3 : 2));
                    const hintedProd = Math.max(Number(agriSupplyProdHints[city] ?? 0) * 0.9, bootstrapProd);
                    const rawProd = Math.max(observedProd, hintedProd);
                    agriSupplyProdHints[city] = Math.max(Number(agriSupplyProdHints[city] ?? 0), observedProd, bootstrapProd);
                    const needed = {};
                    const targets = {};
                    let totalNeedSize = 0;
                    for (const [mat, coeff] of Object.entries(ROUND1_AGRI_REQUIRED)) {
                        const stored = c.getMaterial(C.DIV_AGRI, city, mat).stored;
                        const initialSeed = initialSeedMode
                            ? (C.ROUND1_ROUTE_INITIAL_SUPPLY_SPACE[mat] ?? 0) /
                                Math.max(ROUND1_AGRI_MAT_SIZES[mat] ?? 0.05, 1e-9)
                            : 0;
                        const seed = Math.max(C.ROUND1_SUPPLY_SEED[mat] ?? 0, initialSeed, clampBn3Inputs
                            ? (((mat === 'Water' ? 0.06 : 0.024) * Number(wh.size ?? 0)) / Math.max(ROUND1_AGRI_MAT_SIZES[mat] ?? 0.05, 1e-9))
                            : 0);
                        const baseTarget = Math.max(seed, rawProd * coeff * C.CYCLE_SECS * bufferCycles);
                        const target = clampBn3Inputs
                            ? Math.min(baseTarget, seed * C.ROUND2_BN3_AGRI_INPUT_CAP_MULT)
                            : baseTarget;
                        const activeTarget = reserveConstrained ? seed : target;
                        const deficit = Math.max(0, activeTarget - stored);
                        targets[mat] = activeTarget;
                        needed[mat] = deficit;
                        totalNeedSize += deficit * (ROUND1_AGRI_MAT_SIZES[mat] ?? 0.05);
                    }
                    const scale = totalNeedSize > freeSpace && totalNeedSize > 0 ? freeSpace / totalNeedSize : 1;
                    for (const [mat, deficit] of Object.entries(needed)) {
                        c.buyMaterial(C.DIV_AGRI, city, mat, Math.max(0, deficit * scale / refillHorizonSecs));
                    }
                    if (clampBn3Inputs) {
                        const pressure = usage >= C.ROUND2_BN3_AGRI_INPUT_PRESSURE_PCT &&
                            productStock < Math.max(250, rawProd * 5);
                        for (const [mat, target] of Object.entries(targets)) {
                            const stored = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0));
                            c.sellMaterial(C.DIV_AGRI, city, mat, '0', 'MP');
                        }
                    }
                }
                catch { }
            }
        }
        function stopRound1AgriSupply(cities = C.CITIES) {
            if (!C.ROUND1_USE_CUSTOM_SUPPLY)
                return;
            for (const city of cities) {
                for (const mat of Object.keys(ROUND1_AGRI_REQUIRED)) {
                    try {
                        c.buyMaterial(C.DIV_AGRI, city, mat, 0);
                    }
                    catch { }
                }
            }
        }
        function maintainChemicalWaterSupply(cities = C.PHASE3_CHEM_START_CITIES) {
            for (const city of cities) {
                try {
                    if (!c.hasWarehouse(C.DIV_CHEM, city))
                        continue;
                    const wh = c.getWarehouse(C.DIV_CHEM, city);
                    const freeSpace = Math.max(0, wh.size - wh.sizeUsed);
                    const chemProd = Math.max(c.getMaterial(C.DIV_CHEM, city, 'Chemicals').productionAmount || 0, 0);
                    const stored = c.getMaterial(C.DIV_CHEM, city, 'Water').stored;
                    const target = Math.max(C.PHASE3_CHEM_WATER_SEED, chemProd * 0.5 * C.CYCLE_SECS * C.PHASE3_CHEM_WATER_BUFFER_CYCLES);
                    const deficit = Math.max(0, target - stored);
                    const maxBySpace = (ROUND1_AGRI_MAT_SIZES.Water ?? 0.05) > 0 ? freeSpace / (ROUND1_AGRI_MAT_SIZES.Water ?? 0.05) : deficit;
                    c.buyMaterial(C.DIV_CHEM, city, 'Water', Math.max(0, Math.min(deficit, maxBySpace) / C.CYCLE_SECS));
                }
                catch { }
            }
        }
        function shouldLeanOnTobaccoPlantExports() {
            return hasDiv(C.DIV_AGRI) && c.hasUnlock(C.UNLOCKS.export);
        }
        function maintainTobaccoPlantSupply(cities = C.CITIES) {
            if (!hasDiv(C.DIV_TOBACCO))
                return;
            const exportBuffered = shouldLeanOnTobaccoPlantExports();
            for (const city of cities) {
                try {
                    if (!c.hasWarehouse(C.DIV_TOBACCO, city))
                        continue;
                    if (c.getWarehouse(C.DIV_TOBACCO, city).smartSupplyEnabled) {
                        c.buyMaterial(C.DIV_TOBACCO, city, 'Plants', 0);
                        continue;
                    }
                    if (exportBuffered) {
                        c.buyMaterial(C.DIV_TOBACCO, city, 'Plants', 0);
                        continue;
                    }
                    const wh = c.getWarehouse(C.DIV_TOBACCO, city);
                    const freeSpace = Math.max(0, wh.size - wh.sizeUsed);
                    const plants = c.getMaterial(C.DIV_TOBACCO, city, 'Plants');
                    const stored = Math.max(0, Number(plants.stored ?? 0));
                    const consumption = Math.max(0, -Number(plants.productionAmount ?? 0));
                    const target = exportBuffered
                        ? Math.max(C.ROUND2_TOB_PLANT_EXPORT_SEED, consumption * C.CYCLE_SECS * C.ROUND2_TOB_PLANT_EXPORT_BUFFER_CYCLES)
                        : Math.max(200, consumption * C.CYCLE_SECS * C.ROUND2_TOB_PLANT_DIRECT_BUFFER_CYCLES);
                    const deficit = Math.max(0, target - stored);
                    const maxBySpace = (ROUND1_AGRI_MAT_SIZES.Plants ?? 0.05) > 0
                        ? freeSpace / (ROUND1_AGRI_MAT_SIZES.Plants ?? 0.05)
                        : deficit;
                    c.buyMaterial(C.DIV_TOBACCO, city, 'Plants', Math.max(0, Math.min(deficit, maxBySpace) / C.CYCLE_SECS));
                }
                catch { }
            }
        }
        function stopTobaccoPlantSupply(cities = C.CITIES) {
            if (!hasDiv(C.DIV_TOBACCO))
                return;
            for (const city of cities) {
                try {
                    c.buyMaterial(C.DIV_TOBACCO, city, 'Plants', 0);
                }
                catch { }
            }
        }
        function stopChemicalWaterSupply(cities = C.CITIES) {
            for (const city of cities) {
                try {
                    c.buyMaterial(C.DIV_CHEM, city, 'Water', 0);
                }
                catch { }
            }
        }
        function stopChemicalPlantSupply(cities = C.CITIES) {
            for (const city of cities) {
                try {
                    c.buyMaterial(C.DIV_CHEM, city, 'Plants', 0);
                }
                catch { }
            }
        }
        function getDivisionSmartSupplyCounts(div, cities = C.CITIES) {
            let enabled = 0;
            let total = 0;
            for (const city of cities) {
                try {
                    if (!c.hasWarehouse(div, city))
                        continue;
                    total++;
                    if (c.getWarehouse(div, city).smartSupplyEnabled)
                        enabled++;
                }
                catch { }
            }
            return { enabled, total };
        }
        function maintainPreRound2SupplyState(cities = C.CITIES) {
            if (c.hasUnlock(C.UNLOCKS.smartSupply)) {
                enableSmartSupply(C.DIV_AGRI, cities);
                disableSmartSupply(C.DIV_CHEM, cities);
                disableSmartSupply(C.DIV_TOBACCO, cities);
                stopChemicalPlantSupply(cities);
                stopChemicalWaterSupply(cities);
                stopTobaccoPlantSupply(cities);
                maintainChemicalWaterSupply(cities);
                maintainTobaccoPlantSupply(cities);
                return;
            }
            maintainRound1AgriSupply(cities);
            maintainChemicalWaterSupply(cities);
            // Bitburner Smart Supply only buys product inputs from the previous cycle's
            // production, so a product division stuck at 0 production will keep buying 0.
            // Keep a direct Plants safety-net alive until Smart Supply itself is unlocked.
            maintainTobaccoPlantSupply(cities);
        }
        function unlockCost(name, fallback = Infinity) {
            try {
                return c.getUnlockCost(name);
            }
            catch {
                return fallback;
            }
        }
        function canConfigureMaterialExport(sourceDiv, sourceCity, targetDiv, targetCity, material) {
            try {
                if (!hasDiv(sourceDiv) || !hasDiv(targetDiv))
                    return false;
                if (!c.getDivision(sourceDiv).cities.includes(sourceCity))
                    return false;
                if (!c.getDivision(targetDiv).cities.includes(targetCity))
                    return false;
                if (!c.hasWarehouse(sourceDiv, sourceCity))
                    return false;
                if (!c.hasWarehouse(targetDiv, targetCity))
                    return false;
                c.getMaterial(sourceDiv, sourceCity, material);
                c.getMaterial(targetDiv, targetCity, material);
                return true;
            }
            catch {
                return false;
            }
        }
        function getWarehouseMaterialCapacity(div, city, material) {
            try {
                if (!c.hasWarehouse(div, city))
                    return 0;
                const wh = c.getWarehouse(div, city);
                return Math.max(0, Number(wh.size ?? 0)) / getMaterialSize(material);
            }
            catch {
                return 0;
            }
        }
        function getExportRateStep(rate) {
            if (rate >= 1000)
                return 25;
            if (rate >= 250)
                return 5;
            if (rate >= 50)
                return 1;
            if (rate >= 10)
                return 0.5;
            return 0.1;
        }
        function formatExportRate(rate) {
            const safeRate = Math.max(0, Number(rate ?? 0));
            if (!Number.isFinite(safeRate) || safeRate <= 0.01)
                return '0';
            const step = getExportRateStep(safeRate);
            const quantized = Math.max(0, Math.round(safeRate / step) * step);
            return step >= 1 ? quantized.toFixed(0) : quantized.toFixed(1);
        }
        function parseExportRate(rate) {
            const parsed = Number.parseFloat(String(rate ?? '0'));
            return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
        }
        function scaleByMaturity(base, mature, maturity) {
            return base + (mature - base) * clamp(Number(maturity ?? 0), 0, 1);
        }
        function getDivisionCityCoverageRatio(div) {
            try {
                return clamp((Number(c.getDivision(div).cities?.length ?? 0) - 1) / Math.max(C.CITIES.length - 1, 1), 0, 1);
            }
            catch {
                return 0;
            }
        }
        function getOfficeGrowthRatio(div, city, baseSize = 3, matureSize = 18) {
            try {
                const size = Number(c.getOffice(div, city).size ?? 0);
                return clamp((size - baseSize) / Math.max(matureSize - baseSize, 1), 0, 1);
            }
            catch {
                return 0;
            }
        }
        function getWarehouseGrowthRatio(div, city, baseLevel = 1, matureLevel = 10) {
            try {
                const level = Number(c.getWarehouse(div, city).level ?? 0);
                return clamp((level - baseLevel) / Math.max(matureLevel - baseLevel, 1), 0, 1);
            }
            catch {
                return 0;
            }
        }
        function getTobaccoDemandMaturity(city) {
            if (!hasDiv(C.DIV_TOBACCO))
                return 0;
            try {
                const { finishedProducts, highestProgress } = getTobaccoProductStats();
                const progressRatio = clamp(Number(highestProgress ?? 0) / 100, 0, 1);
                const finishedRatio = clamp(Number(finishedProducts ?? 0) / 3, 0, 1);
                const cityRatio = getDivisionCityCoverageRatio(C.DIV_TOBACCO);
                const officeRatio = getOfficeGrowthRatio(C.DIV_TOBACCO, city, 3, C.ROUND2_BN3_LEAN_TOB_SPEED_HQ_OFFICE);
                const warehouseRatio = getWarehouseGrowthRatio(C.DIV_TOBACCO, city, 1, 12);
                return clamp(progressRatio * 0.30 +
                    finishedRatio * 0.30 +
                    cityRatio * 0.15 +
                    officeRatio * 0.15 +
                    warehouseRatio * 0.10, 0, 1);
            }
            catch {
                return 0;
            }
        }
        function getChemicalDemandMaturity(city) {
            if (!hasDiv(C.DIV_CHEM))
                return 0;
            try {
                const chemProd = Math.max(0, Number(c.getMaterial(C.DIV_CHEM, city, 'Chemicals').productionAmount ?? 0));
                const prodRatio = clamp(chemProd / 80, 0, 1); // ceiling lowered from 250 to 80: a size-6 Chem office peaks around 60-90 u/s, 250 kept maturity permanently depressed
                const cityRatio = getDivisionCityCoverageRatio(C.DIV_CHEM);
                const officeRatio = getOfficeGrowthRatio(C.DIV_CHEM, city, C.PHASE3_CHEM_INITIAL_OFFICE, C.ROUND2_CHEM_OFFICE_AGGR);
                const warehouseRatio = getWarehouseGrowthRatio(C.DIV_CHEM, city, C.PHASE3_CHEM_INITIAL_WAREHOUSE, Math.max(getRound2ChemWarehouseTarget(city, true), C.PHASE3_CHEM_INITIAL_WAREHOUSE + 1));
                return clamp(prodRatio * 0.35 +
                    cityRatio * 0.20 +
                    officeRatio * 0.20 +
                    warehouseRatio * 0.25, 0, 1);
            }
            catch {
                return 0;
            }
        }
        function getChemicalPlantDemandFloor(city) {
            if (!hasDiv(C.DIV_CHEM))
                return 0;
            try {
                const office = c.getOffice(C.DIV_CHEM, city);
                const jobs = office.employeeJobs ?? {};
                const throughputStaff = Number(jobs[C.JOBS.ops] ?? 0) +
                    Number(jobs[C.JOBS.eng] ?? 0) +
                    Number(jobs[C.JOBS.mgmt] ?? 0);
                const officeSize = Math.max(0, Number(office.size ?? 0));
                const chemProd = Math.max(0, Number(c.getMaterial(C.DIV_CHEM, city, 'Chemicals').productionAmount ?? 0));
                const plantStored = Math.max(0, Number(c.getMaterial(C.DIV_CHEM, city, 'Plants').stored ?? 0));
                const chemStored = Math.max(0, Number(c.getMaterial(C.DIV_CHEM, city, 'Chemicals').stored ?? 0));
                const wh = c.getWarehouse(C.DIV_CHEM, city);
                const freePct = Number(wh.size ?? 0) > 0
                    ? Math.max(0, Number(wh.size ?? 0) - Number(wh.sizeUsed ?? 0)) / Number(wh.size ?? 1)
                    : 0;
                const buildoutPhase = useBn3HighBudgetRound2() &&
                    (!isBn3HighBudgetPostfillUnlocked() || getTobaccoProductStats().finishedProducts === 0);
                let floor = Math.max(C.EXPORT_DYNAMIC_CHEM_PLANT_MIN_DEMAND, throughputStaff * C.EXPORT_DYNAMIC_CHEM_PLANT_MIN_DEMAND_PER_THROUGHPUT_EMPLOYEE, officeSize * C.EXPORT_DYNAMIC_CHEM_PLANT_MIN_DEMAND_PER_OFFICE_EMPLOYEE, chemProd * 0.9);
                if (buildoutPhase)
                    floor *= C.EXPORT_DYNAMIC_CHEM_PLANT_BUILDOUT_DEMAND_MULT;
                if (freePct < 0.10 && plantStored > C.EXPORT_DYNAMIC_CHEM_PLANT_SEED)
                    floor *= 0.6;
                if (freePct < 0.18 && chemStored > Math.max(250, chemProd * C.CYCLE_SECS * 2.5))
                    floor *= 0.55;
                return Math.max(0, floor);
            }
            catch {
                return 0;
            }
        }
        // Tobacco reqMats: Plants:1 1 Plant consumed per unit of product produced.
        // Like getChemicalPlantDemandFloor, this breaks the consumption=0 export=seed production=0
        // circular lock that occurs when support cities first switch to production jobs post-v1.
        function getTobaccoPlantDemandFloor(city) {
            if (!hasDiv(C.DIV_TOBACCO))
                return 0;
            try {
                const { finishedProducts } = getTobaccoProductStats();
                if (finishedProducts === 0)
                    return 0; // pre-v1: support cities don't produce, no floor needed
                const hasWH = city === C.HQ_CITY
                    ? true
                    : (c.getDivision(C.DIV_TOBACCO).cities.includes(city) && c.hasWarehouse(C.DIV_TOBACCO, city));
                if (!hasWH)
                    return 0;
                const office = c.getOffice(C.DIV_TOBACCO, city);
                const jobs = office.employeeJobs ?? {};
                const throughputStaff = Number(jobs[C.JOBS.ops] ?? 0) +
                    Number(jobs[C.JOBS.eng] ?? 0) +
                    Number(jobs[C.JOBS.mgmt] ?? 0);
                // Use observed product production if available (1:1 Plants per product unit).
                let observed = 0;
                for (const pName of tobaccoProducts()) {
                    try {
                        const info = c.getProduct(C.DIV_TOBACCO, city, pName);
                        if (Number(info.developmentProgress ?? 0) < 100)
                            continue;
                        observed += Math.max(0, Number(info.productionAmount ?? 0));
                    }
                    catch { }
                }
                return Math.max(observed * 0.9, // 90% of observed production (Plants:1 ratio)
                throughputStaff * 0.8, // staffing-based fallback when production hasn't started
                Number(office.size ?? 0) * 0.25);
            }
            catch {
                return 0;
            }
        }
        // Agriculture reqMats: Water:0.5, Chemicals:0.2 Plants + Food.
        // Chemicals is a required input if Agri has none it produces zero Plants, which means
        // consumption reads 0, the export formula falls to just the seed refill, which then reaches
        // the seed cap and drops to '0'. This floor breaks that circular stall.
        function getAgriChemDemandFloor(city) {
            if (!hasDiv(C.DIV_AGRI))
                return 0;
            try {
                const office = c.getOffice(C.DIV_AGRI, city);
                const jobs = office.employeeJobs ?? {};
                const throughputStaff = Number(jobs[C.JOBS.ops] ?? 0) +
                    Number(jobs[C.JOBS.eng] ?? 0) +
                    Number(jobs[C.JOBS.mgmt] ?? 0);
                // Agri Chemicals ratio: 0.2 per Plants/Food unit produced.
                // Use observed Plants/Food production scaled by 0.2 as the primary signal.
                const plantsRate = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, 'Plants').productionAmount ?? 0));
                const foodRate = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, 'Food').productionAmount ?? 0));
                const observedChemRate = (plantsRate + foodRate) * 0.2;
                // Staffing fallback: rough throughput estimate when observed production is near 0.
                const staffFloor = throughputStaff * 0.2;
                const officeFloor = Number(office.size ?? 0) * 0.05;
                return Math.max(observedChemRate, staffFloor, officeFloor, 0.5);
            }
            catch {
                return 0;
            }
        }
        function getAgricultureDemandMaturity(city) {
            if (!hasDiv(C.DIV_AGRI))
                return 0;
            try {
                const plants = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, 'Plants').productionAmount ?? 0));
                const food = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, 'Food').productionAmount ?? 0));
                const prodRatio = clamp(Math.max(plants, food) / 4000, 0, 1);
                const officeRatio = getOfficeGrowthRatio(C.DIV_AGRI, city, C.PHASE3_AGRI_TARGET_OFFICE, C.ROUND2_CLASSIC_AGRI_OFFICE);
                const warehouseRatio = getWarehouseGrowthRatio(C.DIV_AGRI, city, C.ROUND1_ROUTE_WAREHOUSE_TARGET, C.ROUND2_AGRI_WAREHOUSE_LATE);
                return clamp(prodRatio * 0.40 +
                    officeRatio * 0.25 +
                    warehouseRatio * 0.25 +
                    getDivisionCityCoverageRatio(C.DIV_AGRI) * 0.10, 0, 1);
            }
            catch {
                return 0;
            }
        }
        function getDynamicMaterialExportAmount({ targetDiv, city, material, seed = 0, minDemandRate = 0, maturity = 0, baseBufferCycles = 2, matureBufferCycles = 4, baseWarehousePct = 0.10, matureWarehousePct = 0.18, refillCycles = C.EXPORT_DYNAMIC_REFILL_CYCLES, headroomMult = C.EXPORT_DYNAMIC_HEADROOM_MULT, }) {
            try {
                const targetMat = c.getMaterial(targetDiv, city, material);
                const stored = Math.max(0, Number(targetMat.stored ?? 0));
                const consumption = Math.max(0, -Number(targetMat.productionAmount ?? 0));
                const effectiveDemand = Math.max(consumption, Math.max(0, Number(minDemandRate ?? 0)));
                const bufferCycles = scaleByMaturity(baseBufferCycles, matureBufferCycles, maturity);
                const warehousePct = scaleByMaturity(baseWarehousePct, matureWarehousePct, maturity);
                const warehouseCap = getWarehouseMaterialCapacity(targetDiv, city, material) * warehousePct;
                const bufferedDemand = effectiveDemand * headroomMult;
                const uncappedTarget = Math.max(seed, bufferedDemand * C.CYCLE_SECS * bufferCycles);
                const targetStock = warehouseCap > 0
                    ? Math.min(uncappedTarget, warehouseCap)
                    : uncappedTarget;
                const deficit = Math.max(0, targetStock - stored);
                const refillRate = deficit / Math.max(C.CYCLE_SECS * refillCycles, 1);
                return formatExportRate(bufferedDemand + refillRate);
            }
            catch {
                return '0';
            }
        }
        function refreshMaterialExport(sourceDiv, sourceCity, targetDiv, targetCity, material, amount) {
            if (!canConfigureMaterialExport(sourceDiv, sourceCity, targetDiv, targetCity, material))
                return false;
            const routeLabel = `${sourceDiv}/${sourceCity} ${material} -> ${targetDiv}/${targetCity}`;
            try {
                const sourceMat = c.getMaterial(sourceDiv, sourceCity, material);
                const existing = Array.isArray(sourceMat.exports)
                    ? sourceMat.exports.find((exp) => exp.division === targetDiv && exp.city === targetCity)
                    : null;
                if (existing?.amount === amount)
                    return true;
                // Only rewrite the route when the formula changed; constantly
                // cancel/re-adding the same export makes debugging harder and gains nothing.
                if (existing) {
                    try {
                        c.cancelExportMaterial(sourceDiv, sourceCity, targetDiv, targetCity, material);
                    }
                    catch { }
                }
                c.exportMaterial(sourceDiv, sourceCity, targetDiv, targetCity, material, amount);
                lastExportRouteError = '';
                return true;
            }
            catch (e) {
                const msg = `${routeLabel}: ${e?.message ?? String(e)}`;
                if (msg !== lastExportRouteError) {
                    lastExportRouteError = msg;
                    log(ns, `WARN: Could not configure export route ${msg}`, true, 'warning');
                }
                return false;
            }
        }
        function configureExports() {
            if (!c.hasUnlock(C.UNLOCKS.export))
                return;
            const { finishedProducts: finishedTobaccoProducts } = getTobaccoProductStats();
            for (const city of C.CITIES) {
                const chemPlantsDesired = getDynamicMaterialExportAmount({
                    targetDiv: C.DIV_CHEM,
                    city,
                    material: 'Plants',
                    seed: C.EXPORT_DYNAMIC_CHEM_PLANT_SEED,
                    minDemandRate: getChemicalPlantDemandFloor(city),
                    maturity: getChemicalDemandMaturity(city),
                    baseBufferCycles: C.EXPORT_DYNAMIC_CHEM_PLANT_BUFFER_CYCLES,
                    matureBufferCycles: C.EXPORT_DYNAMIC_CHEM_PLANT_BUFFER_CYCLES_MATURE,
                    baseWarehousePct: C.EXPORT_DYNAMIC_CHEM_PLANT_WAREHOUSE_PCT,
                    matureWarehousePct: C.EXPORT_DYNAMIC_CHEM_PLANT_WAREHOUSE_PCT_MATURE,
                });
                const tobPlantsDesired = finishedTobaccoProducts > 0
                    ? getDynamicMaterialExportAmount({
                        targetDiv: C.DIV_TOBACCO,
                        city,
                        material: 'Plants',
                        seed: C.ROUND2_TOB_PLANT_EXPORT_SEED,
                        minDemandRate: getTobaccoPlantDemandFloor(city),
                        maturity: getTobaccoDemandMaturity(city),
                        baseBufferCycles: C.EXPORT_DYNAMIC_TOB_PLANT_BUFFER_CYCLES,
                        matureBufferCycles: C.EXPORT_DYNAMIC_TOB_PLANT_BUFFER_CYCLES_MATURE,
                        baseWarehousePct: C.EXPORT_DYNAMIC_TOB_PLANT_WAREHOUSE_PCT,
                        matureWarehousePct: C.EXPORT_DYNAMIC_TOB_PLANT_WAREHOUSE_PCT_MATURE,
                    })
                    : '0';
                const agriPlantBudget = (() => {
                    try {
                        return Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, 'Plants').productionAmount ?? 0)) * 0.98;
                    }
                    catch {
                        return 0;
                    }
                })();
                // Allocate proportionally so neither div starves when the budget is tight.
                // If both fit in the budget, each gets exactly what it asked for.
                const chemDesired = parseExportRate(chemPlantsDesired);
                const tobDesired = parseExportRate(tobPlantsDesired);
                const totalDesired = chemDesired + tobDesired;
                let chemPlantsRate, tobPlantsRate;
                if (totalDesired <= agriPlantBudget || totalDesired <= 0) {
                    chemPlantsRate = chemDesired;
                    tobPlantsRate = tobDesired;
                }
                else {
                    chemPlantsRate = agriPlantBudget * (chemDesired / totalDesired);
                    tobPlantsRate = agriPlantBudget * (tobDesired / totalDesired);
                }
                const chemPlantsExp = formatExportRate(chemPlantsRate);
                const tobPlantsExp = formatExportRate(tobPlantsRate);
                const agriChemExp = getDynamicMaterialExportAmount({
                    targetDiv: C.DIV_AGRI,
                    city,
                    material: 'Chemicals',
                    seed: C.EXPORT_DYNAMIC_AGRI_CHEM_SEED,
                    minDemandRate: getAgriChemDemandFloor(city),
                    maturity: getAgricultureDemandMaturity(city),
                    baseBufferCycles: C.EXPORT_DYNAMIC_AGRI_CHEM_BUFFER_CYCLES,
                    matureBufferCycles: C.EXPORT_DYNAMIC_AGRI_CHEM_BUFFER_CYCLES_MATURE,
                    baseWarehousePct: C.EXPORT_DYNAMIC_AGRI_CHEM_WAREHOUSE_PCT,
                    matureWarehousePct: C.EXPORT_DYNAMIC_AGRI_CHEM_WAREHOUSE_PCT_MATURE,
                });
                refreshMaterialExport(C.DIV_AGRI, city, C.DIV_CHEM, city, 'Plants', chemPlantsExp);
                refreshMaterialExport(C.DIV_AGRI, city, C.DIV_TOBACCO, city, 'Plants', tobPlantsExp);
                refreshMaterialExport(C.DIV_CHEM, city, C.DIV_AGRI, city, 'Chemicals', agriChemExp);
            }
            for (const city of C.CITIES) {
                setLeftovers(C.DIV_AGRI, city, ['Chemicals', 'Water']);
                setLeftovers(C.DIV_CHEM, city, ['Plants', 'Water']);
                setLeftovers(C.DIV_TOBACCO, city, ['Plants']);
            }
            // Stop selling Chem Chemicals to market they must flow to Agri via export.
            // tryRound2ChemStep calls sellMaterial('MAX','MP') for HQ every cycle, which
            // takes priority over the export route and causes imp=0 at Agri HQ while
            // Agri buys from market instead.  Zero-out the sell order here so the export
            // configured above actually delivers.
            if (hasDiv(C.DIV_CHEM)) {
                for (const city of C.CITIES) {
                    try {
                        if (c.hasWarehouse(C.DIV_CHEM, city)) {
                            c.sellMaterial(C.DIV_CHEM, city, 'Chemicals', 0, 'MP');
                        }
                    }
                    catch { }
                }
            }
        }
        function tryUpgradeWarehouseTo(div, city, targetLevel) {
            try {
                while (c.getWarehouse(div, city).level < targetLevel) {
                    const cost = c.getUpgradeWarehouseCost(div, city, 1);
                    if (c.getCorporation().funds < cost)
                        break;
                    c.upgradeWarehouse(div, city, 1);
                }
            }
            catch { }
        }
        function tryFillOffice(div, city, targetSize, jobs) {
            try {
                fillOffice(div, city, targetSize, jobs);
            }
            catch { }
        }
        function tobaccoProducts() {
            try {
                return [...c.getDivision(C.DIV_TOBACCO).products];
            }
            catch {
                return [];
            }
        }
        function hasActiveTobaccoDevelopment() {
            for (const name of tobaccoProducts()) {
                try {
                    if (c.getProduct(C.DIV_TOBACCO, C.HQ_CITY, name).developmentProgress < 100)
                        return true;
                }
                catch { }
            }
            return false;
        }
        function nextTobaccoProductName() {
            let max = 0;
            for (const name of tobaccoProducts()) {
                const m = /^Tobac-v(\d+)$/.exec(name);
                if (!m)
                    continue;
                const n = Number(m[1]);
                if (Number.isFinite(n))
                    max = Math.max(max, n);
            }
            return `Tobac-v${max + 1}`;
        }
        function tobaccoProductVersion(name) {
            const m = /^Tobac-v(\d+)$/.exec(name);
            const n = m ? Number(m[1]) : NaN;
            return Number.isFinite(n) ? n : 0;
        }
        function getHighestTobaccoProductVersion() {
            let maxVersion = 0;
            for (const name of tobaccoProducts()) {
                maxVersion = Math.max(maxVersion, tobaccoProductVersion(name));
            }
            return maxVersion;
        }
        function getTobaccoProductCapacity() {
            if (!hasDiv(C.DIV_TOBACCO))
                return 0;
            let capacity = 3;
            try {
                if (c.hasResearched(C.DIV_TOBACCO, 'uPgrade: Capacity.I'))
                    capacity++;
            }
            catch { }
            try {
                if (c.hasResearched(C.DIV_TOBACCO, 'uPgrade: Capacity.II'))
                    capacity++;
            }
            catch { }
            return capacity;
        }
        function getTobaccoRetirementCandidate() {
            const finished = [];
            for (const name of tobaccoProducts()) {
                try {
                    const product = c.getProduct(C.DIV_TOBACCO, C.HQ_CITY, name);
                    const progress = Number(product.developmentProgress ?? 0);
                    if (progress < 100)
                        continue;
                    const rating = Number(product.rating ?? 0);
                    const version = tobaccoProductVersion(name);
                    finished.push({ name, rating, version });
                }
                catch { }
            }
            if (finished.length === 0)
                return null;
            const highestVersion = finished.reduce((max, product) => Math.max(max, product.version), 0);
            const pool = finished.length > 1
                ? finished.filter((product) => product.version < highestVersion)
                : finished;
            let candidate = null;
            for (const product of pool) {
                if (!candidate ||
                    product.rating < candidate.rating - 1e-9 ||
                    (Math.abs(product.rating - candidate.rating) <= 1e-9 && product.version < candidate.version)) {
                    candidate = product;
                }
            }
            return candidate?.name ?? null;
        }
        function getTobaccoProductStats() {
            let highestProgress = 0;
            let activeProgress = 0;
            let activeProducts = 0;
            let finishedProducts = 0;
            for (const name of tobaccoProducts()) {
                try {
                    const progress = c.getProduct(C.DIV_TOBACCO, C.HQ_CITY, name).developmentProgress || 0;
                    if (progress > highestProgress)
                        highestProgress = progress;
                    if (progress >= 100) {
                        finishedProducts++;
                    }
                    else {
                        activeProducts++;
                        if (progress > activeProgress)
                            activeProgress = progress;
                    }
                }
                catch { }
            }
            return { highestProgress, activeProgress, activeProducts, finishedProducts };
        }
        function isBn3Round2MaterialTargetSetFilled(targets) {
            for (const city of C.CITIES) {
                try {
                    for (const [mat, target] of Object.entries(targets)) {
                        if ((c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0) + 0.5 < target)
                            return false;
                    }
                }
                catch {
                    return false;
                }
            }
            return true;
        }
        function isBn3HighBudgetPostfillUnlocked() {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_AGRI))
                return false;
            if (bn3HighBudgetPostfillUnlocked)
                return true;
            if (isBn3Round2MaterialTargetSetFilled(getBn3BaseMaterialTargets())) {
                bn3HighBudgetPostfillUnlocked = true;
                return true;
            }
            try {
                const { finishedProducts } = getTobaccoProductStats();
                if (finishedProducts > 0 ||
                    c.getUpgradeLevel('Smart Storage') > C.ROUND2_BN3_SMART_TARGET ||
                    c.getUpgradeLevel('ABC SalesBots') > C.ROUND2_BN3_SALESBOT_TARGET) {
                    bn3HighBudgetPostfillUnlocked = true;
                    return true;
                }
            }
            catch { }
            return false;
        }
        // One-way latch: set once the corp is mature enough to enter the debt-spike phase.
        // Checks base (pre-spike) maturity so there's no circular dep with isBn3Round2MaterialFilled.
        function isLeanTobSpikeUnlocked() {
            if (!useBn3LeanTobRound2() || !hasDiv(C.DIV_AGRI) || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (bn3LeanTobSpikeUnlocked)
                return true;
            // Base targets must be filled first once spike activates these targets switch to spike levels.
            if (!isBn3Round2MaterialTargetSetFilled(getBn3BaseMaterialTargets()))
                return false;
            if (!isBn3LateThroughputReady())
                return false;
            if (getHighestTobaccoProductVersion() < 5)
                return false;
            try {
                const { finishedProducts } = getTobaccoProductStats();
                if (finishedProducts <= 0)
                    return false;
                if (c.getUpgradeLevel('Wilson Analytics') < C.ROUND2_BN3_LATE_WILSON_TARGET)
                    return false;
                if (c.getHireAdVertCount(C.DIV_TOBACCO) < C.ROUND2_BN3_LATE_TOB_ADVERT_TARGET)
                    return false;
                if (c.getUpgradeLevel('Smart Storage') < C.ROUND2_BN3_LEAN_TOB_SPIKE_SMART_STORAGE)
                    return false;
                // All pre-spike dummy divisions must exist and settle period must be complete.
                const divNames = c.getCorporation().divisions;
                for (let i = 1; i <= C.ROUND2_BN3_LEAN_TOB_SPIKE_DUMMY_TARGET; i++) {
                    if (!divNames.includes(`Dummy-${i}`))
                        return false;
                }
            }
            catch {
                return false;
            }
            // Settle period: wait for the offer to absorb the cash dip from dummy creation.
            if (bn3LeanTobPreSpikeDummySettleCounter > 0)
                return false;
            bn3LeanTobSpikeUnlocked = true;
            log(ns, `INFO: Lean-tob spike unlocked ${C.ROUND2_BN3_LEAN_TOB_SPIKE_DUMMY_TARGET} dummies settled, switching to spike targets with debt fill up to ${formatMoney(C.ROUND2_BN3_LEAN_TOB_SPIKE_DEBT_MAX)}.`, true, 'info');
            return true;
        }
        function sumJobCounts({ ops = 0, eng = 0, biz = 0, mgmt = 0, rnd = 0 } = {}) {
            return ops + eng + biz + mgmt + rnd;
        }
        function fillJobRemainder(jobCounts, targetSize, order) {
            const filled = { ...jobCounts };
            let assigned = sumJobCounts(filled);
            for (let i = 0; assigned < targetSize; i++, assigned++) {
                const job = order[i % order.length];
                filled[job] = Number(filled[job] ?? 0) + 1;
            }
            return filled;
        }
        function getRound2TobaccoHQCompletedJobs(size) {
            if (size >= C.ROUND2_TOB_HQ_OFFICE) {
                return fillJobRemainder(C.ROUND2_TOB_HQ_JOBS, size, ['eng', 'mgmt', 'ops']);
            }
            if (size >= 9) {
                return fillJobRemainder(C.ROUND2_TOB_HQ_MID_JOBS, size, ['eng', 'mgmt', 'eng', 'ops', 'mgmt', 'eng']);
            }
            return fillJobRemainder(C.ROUND2_TOB_HQ_SMALL_JOBS, size, ['eng', 'mgmt', 'ops']);
        }
        function getTobaccoFlowStats() {
            if (!hasDiv(C.DIV_TOBACCO))
                return {};
            try {
                const flow = getTobaccoFlowNumbers();
                return {
                    tobActive: flow.activeProducts,
                    tobRev: formatMoney(flow.revenue),
                    tobExp: formatMoney(flow.expenses),
                    tobProfit: formatMoney(flow.revenue - flow.expenses),
                    tobStore: flow.stored.toFixed(0),
                    tobMake: `${flow.production.toFixed(1)}/s`,
                    tobSell: `${flow.sell.toFixed(1)}/s`,
                    tobPlants: flow.plants.toFixed(0),
                    tobImp: `${flow.imports.toFixed(1)}/s`,
                    tobBuy: `${flow.buy.toFixed(1)}/s`,
                    tobIdle: flow.idle,
                };
            }
            catch {
                return {};
            }
        }
        function getTobaccoFlowNumbers() {
            if (!hasDiv(C.DIV_TOBACCO)) {
                return {
                    activeProducts: 0, revenue: 0, expenses: 0, stored: 0, production: 0, sell: 0,
                    imports: 0, buy: 0, plants: 0, idle: 0,
                };
            }
            try {
                const division = c.getDivision(C.DIV_TOBACCO);
                const revenue = Number(division.lastCycleRevenue ?? 0);
                const expenses = Number(division.lastCycleExpenses ?? 0);
                let activeProducts = 0;
                let stored = 0;
                let production = 0;
                let sell = 0;
                let imports = 0;
                let buy = 0;
                for (const name of division.products) {
                    let progress = 0;
                    try {
                        progress = Number(c.getProduct(C.DIV_TOBACCO, C.HQ_CITY, name).developmentProgress ?? 0);
                    }
                    catch { }
                    if (progress < 100) {
                        activeProducts++;
                        continue;
                    }
                    for (const city of division.cities) {
                        try {
                            const info = c.getProduct(C.DIV_TOBACCO, city, name);
                            stored += Number(info.stored ?? 0);
                            production += Number(info.productionAmount ?? 0);
                            sell += Number(info.actualSellAmount ?? 0);
                        }
                        catch { }
                    }
                }
                let plants = 0;
                for (const city of division.cities) {
                    try {
                        const plant = c.getMaterial(C.DIV_TOBACCO, city, 'Plants');
                        plants += Number(plant.stored ?? 0);
                        imports += Number(plant.importAmount ?? 0);
                        buy += Number(plant.buyAmount ?? 0);
                    }
                    catch { }
                }
                const office = c.getOffice(C.DIV_TOBACCO, C.HQ_CITY);
                const jobs = office.employeeJobs ?? {};
                const assigned = Number(jobs[C.JOBS.ops] ?? 0) +
                    Number(jobs[C.JOBS.eng] ?? 0) +
                    Number(jobs[C.JOBS.biz] ?? 0) +
                    Number(jobs[C.JOBS.mgmt] ?? 0) +
                    Number(jobs[C.JOBS.rnd] ?? 0);
                return {
                    activeProducts,
                    revenue,
                    expenses,
                    stored,
                    production,
                    sell,
                    imports,
                    buy,
                    plants,
                    idle: Math.max(0, Number(office.size ?? 0) - assigned),
                };
            }
            catch {
                return {
                    activeProducts: 0, revenue: 0, expenses: 0, stored: 0, production: 0, sell: 0,
                    imports: 0, buy: 0, plants: 0, idle: 0,
                };
            }
        }
        function getTobaccoExportRouteStats() {
            if (!hasDiv(C.DIV_AGRI) || !hasDiv(C.DIV_TOBACCO) || !c.hasUnlock(C.UNLOCKS.export))
                return {};
            try {
                const exports = c.getMaterial(C.DIV_AGRI, C.HQ_CITY, 'Plants').exports ?? [];
                const route = exports.find((exp) => exp.division === C.DIV_TOBACCO && exp.city === C.HQ_CITY);
                return {
                    tobRoute: route ? 'yes' : 'no',
                    tobRouteAmt: route?.amount ?? 'none',
                };
            }
            catch {
                return {};
            }
        }
        function getTobaccoProductInvestment(bestOffer = 0) {
            const funds = c.getCorporation().funds;
            const { finishedProducts, highestProgress } = getTobaccoProductStats();
            let investPct = useBn3HighBudgetRound2()
                ? R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_PCT
                : opts['aggressive-round2']
                    ? C.ROUND2_AGGR_PRODUCT_INVEST_PCT
                    : useBn3LeanTobRound2()
                        ? C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_PCT
                        : 0.01;
            let investCap = useBn3HighBudgetRound2()
                ? R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_CAP
                : opts['aggressive-round2']
                    ? C.ROUND2_PRODUCT_MAX_INVEST_AGGR
                    : useBn3LeanTobRound2()
                        ? C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_CAP
                        : C.ROUND2_PRODUCT_MAX_INVEST;
            let investMin = useBn3HighBudgetRound2() ? R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_MIN : C.ROUND2_PRODUCT_MIN_INVEST;
            if (useBn3HighBudgetRound2() && finishedProducts > 0) {
                const late = bestOffer >= C.ROUND2_BN3_LATE_VALUATION_TRIGGER;
                investPct = late
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_PCT_LATE
                    : R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_PCT_POSTDONE;
                investCap = late
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_CAP_LATE
                    : R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_CAP_POSTDONE;
                investMin = late
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_MIN_LATE
                    : R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_MIN_POSTDONE;
            }
            else if (useBn3LeanTobRound2() && finishedProducts > 0) {
                const late = bestOffer >= C.ROUND2_BN3_LEAN_TOB_SUPPORT_TRIGGER;
                investPct = late
                    ? C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_PCT_LATE
                    : C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_PCT_POSTDONE;
                investCap = late
                    ? C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_CAP_LATE
                    : C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_CAP_POSTDONE;
                investMin = late
                    ? C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_MIN_LATE
                    : C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_MIN_POSTDONE;
            }
            const desired = Math.max(investMin, Math.min(funds * investPct, investCap));
            const capacity = getTobaccoProductCapacity();
            const hasOpenSlot = tobaccoProducts().length < capacity;
            if (useBn3HighBudgetRound2() && finishedProducts > 0 && hasOpenSlot) {
                const affordable = Math.max(0, funds - Math.max(0, Number(getRound2Reserve(bestOffer, false) ?? 0)));
                if (affordable >= R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_MIN) {
                    // A spare-slot product is a cashflow experiment; retain the
                    // native minimum and reserve but cap exposure until realized demand.
                    const minimum = R2W.ROUND2_BN3_HIGH_BUDGET_PRODUCT_INVEST_MIN;
                    return Math.max(minimum, Math.min(desired, affordable, sweep.freeSlotCap, Math.max(minimum, affordable * sweep.freeSlotFraction)));
                }
            }
            return desired;
        }
        function isLeanTobaccoProductCycleReady(bestOffer = 0, stagnantChecks = 0) {
            if (!useBn3LeanTobRound2())
                return true;
            if (bestOffer + C.ROUND2_BN3_LEAN_TOB_PRODUCT_CYCLE_TOLERANCE >= C.ROUND2_BN3_LEAN_TOB_PREFILL_HQ_TRIGGER)
                return true;
            return stagnantChecks >= C.ROUND2_BN3_LEAN_TOB_PRODUCT_CYCLE_STAGNATION;
        }
        function shouldFreezeBn3LeanTobaccoProductCycle(bestOffer = 0) {
            if (!useBn3LeanTobRound2() || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (bestOffer < C.ROUND2_BN3_LATE_VALUATION_TRIGGER)
                return false;
            if (!isBn3Round2MaterialFilled())
                return false;
            const { finishedProducts, highestProgress } = getTobaccoProductStats();
            if (finishedProducts < 2)
                return false;
            return getHighestTobaccoProductVersion() >= C.ROUND2_BN3_LEAN_TOB_PRODUCT_FREEZE_VERSION;
        }
        function hasRealizedTobaccoDemandForFreeSlot() {
            try {
                const cities = c.getDivision(C.DIV_TOBACCO).cities;
                let production = 0, sold = 0, stock = 0;
                for (const product of tobaccoProducts()) for (const city of cities) {
                    const p = c.getProduct(C.DIV_TOBACCO, city, product);
                    if (Number(p.developmentProgress) < 100) continue;
                    production += Math.max(0, Number(p.productionAmount));
                    sold += Math.max(0, Number(p.actualSellAmount));
                    stock += Math.max(0, Number(p.stored));
                }
                return Number.isFinite(production+sold+stock) && production > 0 &&
                    sold >= production * sweep.freeSlotDemand && stock <= production * C.CYCLE_SECS * sweep.freeSlotStockCycles;
            } catch { return false; }
        }
        function ensureTobaccoProduct(reserve = 0, bestOffer = 0, stagnantChecks = 0, freeSlotsOnly = false) {
            if (!hasDiv(C.DIV_TOBACCO) || hasActiveTobaccoDevelopment())
                return;
            if (shouldFreezeBn3LeanTobaccoProductCycle(bestOffer))
                return;
            if (tobaccoProducts().length > 0 && tobaccoProducts().length < getTobaccoProductCapacity() && !hasRealizedTobaccoDemandForFreeSlot()) return;
            // A free slot does not replace a productive product. Keep the existing
            // stricter creator/support quality check for retirement and all other callers.
            const strictQualityHold = getBn3HighBudgetProductQualityHoldReason();
            const relaxedFreeSlotQuality = strictQualityHold != null && useBn3HighBudgetRound2() &&
                tobaccoProducts().length < getTobaccoProductCapacity();
            const productQualityHold = relaxedFreeSlotQuality ? getBn3HighBudgetProductQualityHoldReason(true) : strictQualityHold;
            if (productQualityHold) {
                noteBn3Gate('product-quality', `BN3 high-budget product quality hold active - delaying the next Tobacco product until offices catch up (${productQualityHold}).`);
                return;
            }
            if (!isBn3HighBudgetProductCycleReady(bestOffer, stagnantChecks, relaxedFreeSlotQuality)) {
                noteBn3Gate('product-cycle', 'BN3 high-budget product cycle hold active - pausing new Tobacco product spending until cashflow and valuation recover.');
                return;
            }
            try {
                const invest = getTobaccoProductInvestment(bestOffer);
                const funds = c.getCorporation().funds;
                if (funds - invest < reserve) {
                    if (!relaxedFreeSlotQuality && !freeSlotsOnly) kickCorpProductWorker(reserve, bestOffer, stagnantChecks);
                    return;
                }
                const capacity = getTobaccoProductCapacity();
                const products = tobaccoProducts();
                const name = nextTobaccoProductName();
                if (products.length >= capacity) {
                    if (relaxedFreeSlotQuality || freeSlotsOnly) return;
                    const cycleReady = isLeanTobaccoProductCycleReady(bestOffer, stagnantChecks);
                    if (!cycleReady)
                        return;
                    const retired = getTobaccoRetirementCandidate();
                    if (!retired)
                        return;
                    c.discontinueProduct(C.DIV_TOBACCO, retired);
                    log(ns, `INFO: Retired ${retired} to free a Tobacco product slot.`, true, 'info');
                }
                c.makeProduct(C.DIV_TOBACCO, C.HQ_CITY, name, invest / 2, invest / 2);
                lastTobaccoProductError = '';
                log(ns, `INFO: Started product ${name} with ${formatMoney(invest)} investment [route ${useBn3HighBudgetRound2() ? 'high' : (useBn3LeanTobRound2() ? 'lean' : 'classic')}${relaxedFreeSlotQuality ? ', creator minimum free-slot' : ''}].`, true, 'info');
            }
            catch (e) {
                const msg = e?.message ?? String(e);
                if (msg !== lastTobaccoProductError) {
                    lastTobaccoProductError = msg;
                    log(ns, `WARN: Could not start Tobacco product: ${msg}`, true, 'warning');
                }
                if (!relaxedFreeSlotQuality && !freeSlotsOnly) kickCorpProductWorker(reserve, bestOffer, stagnantChecks);
            }
        }
        function getBn3LeanTobaccoProductReserve(baseReserve) {
            if (!useBn3ExpandedTobaccoRound2() || !hasDiv(C.DIV_TOBACCO))
                return baseReserve;
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts > 0)
                return baseReserve;
            const preFinishReserve = useBn3HighBudgetRound2()
                ? C.ROUND2_BN3_HIGH_BUDGET_PRODUCT_RESERVE
                : C.ROUND2_BN3_LEAN_TOB_PRODUCT_RESERVE;
            return Math.max(baseReserve, preFinishReserve);
        }
        function canSpend(cost, reserve = 0) {
            return Number.isFinite(cost) && cost >= 0 && c.getCorporation().funds - cost >= reserve;
        }
        function getRound2ReserveInfo(bestOffer, rpGateCleared) {
            const funds = c.getCorporation().funds;
            if (opts['aggressive-round2']) {
                const { highestProgress, finishedProducts } = getTobaccoProductStats();
                const productWarm = finishedProducts > 0 || highestProgress >= C.ROUND2_AGGR_FREEZE_PROGRESS;
                if (rpGateCleared || bestOffer >= 2e12)
                    return { reserve: Math.max(80e9, funds * 0.65), label: 'aggr-peak' };
                if (productWarm && bestOffer >= C.ROUND2_FREEZE_BEST_OFFER)
                    return { reserve: Math.max(55e9, funds * 0.48), label: 'aggr-high' };
                if (bestOffer >= C.ROUND2_AGGR_EARLY_SUPPORT_TRIGGER || highestProgress >= C.ROUND2_AGGR_EARLY_SUPPORT_PROGRESS) {
                    return { reserve: Math.max(25e9, funds * 0.30), label: 'aggr-mid' };
                }
                return { reserve: Math.max(12e9, funds * 0.18), label: 'aggr-low' };
            }
            if (rpGateCleared || bestOffer >= 2e12)
                return { reserve: Math.max(C.ROUND2_RESERVE_PEAK, funds * 0.90), label: 'peak' };
            if (bestOffer >= C.ROUND2_FREEZE_BEST_OFFER)
                return { reserve: Math.max(C.ROUND2_RESERVE_HIGH, funds * 0.82), label: 'high' };
            if (bestOffer >= 5e11)
                return { reserve: Math.max(C.ROUND2_RESERVE_MID, funds * 0.72), label: 'mid' };
            return { reserve: Math.max(C.ROUND2_RESERVE_MIN, funds * 0.58), label: 'low' };
        }
        function getRound2Reserve(bestOffer, rpGateCleared) {
            return getRound2ReserveInfo(bestOffer, rpGateCleared).reserve;
        }
        function formatRound2Debug(parts) {
            return Object.entries(parts)
                .filter(([, value]) => value !== undefined && value !== null && value !== '')
                .map(([key, value]) => `${key}=${value}`)
                .join(' ');
        }
        function getRound2StagnationDebugStats() {
            return {
                meaningfulBest: formatMoney(latestMeaningfulRound2Offer),
                stagnantNeed: formatMoney(latestRound2StagnantNeed),
                floorHold: `${latestBn3PragmaticFloorChecks}/${C.ROUND2_BN3_PRAGMATIC_ACCEPT_FLOOR_HOLD_CHECKS}`,
            };
        }
        function estimateRound2AssetProxy() {
            try {
                let assets = Number(c.getCorporation().funds ?? 0);
                for (const div of c.getCorporation().divisions) {
                    let cities = [];
                    try {
                        cities = c.getDivision(div).cities ?? [];
                    }
                    catch { }
                    for (const city of cities) {
                        for (const mat of DEBUG_ASSET_MATS) {
                            try {
                                const info = c.getMaterial(div, city, mat);
                                const stored = Number(info.stored ?? 0);
                                const price = Number(info.averagePrice ?? info.marketPrice ?? 0);
                                if (stored > 0 && price > 0)
                                    assets += stored * price;
                            }
                            catch { }
                        }
                    }
                }
                return assets;
            }
            catch {
                return Number(c.getCorporation().funds ?? 0);
            }
        }
        function countRound2OfficesAndWarehouses() {
            try {
                let total = 0;
                for (const div of c.getCorporation().divisions) {
                    let cities = [];
                    try {
                        cities = c.getDivision(div).cities ?? [];
                    }
                    catch { }
                    total += cities.length;
                    for (const city of cities) {
                        try {
                            if (c.hasWarehouse(div, city))
                                total++;
                        }
                        catch { }
                    }
                }
                return total;
            }
            catch {
                return 0;
            }
        }
        function getAgriWarehouseUsageSummary() {
            try {
                if (!hasDiv(C.DIV_AGRI))
                    return { avg: 0, peak: 0 };
                let totalUse = 0;
                let totalSize = 0;
                let peakUse = 0;
                for (const city of C.CITIES) {
                    try {
                        const wh = c.getWarehouse(C.DIV_AGRI, city);
                        const size = Number(wh.size ?? 0);
                        const used = Number(wh.sizeUsed ?? 0);
                        if (size <= 0)
                            continue;
                        totalUse += used;
                        totalSize += size;
                        peakUse = Math.max(peakUse, used / size);
                    }
                    catch { }
                }
                if (totalSize <= 0)
                    return { avg: 0, peak: 0 };
                return {
                    avg: totalUse / totalSize,
                    peak: peakUse,
                };
            }
            catch {
                return { avg: 0, peak: 0 };
            }
        }
        function getAgriWarehouseUseStats() {
            const usage = getAgriWarehouseUsageSummary();
            const stats = {
                whAvg: `${(usage.avg * 100).toFixed(1)}%`,
                whPeak: `${(usage.peak * 100).toFixed(1)}%`,
            };
            // Per-city breakdown: only shown when at least one city is  85% full,
            // so it's silent in normal operation and visible when a city is pinned.
            try {
                if (hasDiv(C.DIV_AGRI)) {
                    const parts = [];
                    for (const city of C.CITIES) {
                        try {
                            const wh = c.getWarehouse(C.DIV_AGRI, city);
                            const pct = Number(wh.sizeUsed ?? 0) / Number(wh.size ?? 1);
                            if (pct >= 0.85)
                                parts.push(`${getAgriCityDebugLabel(city)}:${(pct * 100).toFixed(0)}%`);
                        }
                        catch { }
                    }
                    if (parts.length > 0)
                        stats.whCities = parts.join(',');
                }
            }
            catch { }
            return stats;
        }
        function getAgriFlowNumbers() {
            try {
                let production = 0;
                let sell = 0;
                let stored = 0;
                let water = 0;
                let chemicals = 0;
                let foodStock = 0;
                let plantsStock = 0;
                for (const city of C.CITIES) {
                    try {
                        const food = c.getMaterial(C.DIV_AGRI, city, 'Food');
                        const plants = c.getMaterial(C.DIV_AGRI, city, 'Plants');
                        const waterMat = c.getMaterial(C.DIV_AGRI, city, 'Water');
                        const chemMat = c.getMaterial(C.DIV_AGRI, city, 'Chemicals');
                        production += Number(food.productionAmount ?? 0) + Number(plants.productionAmount ?? 0);
                        sell += Number(food.actualSellAmount ?? 0) + Number(plants.actualSellAmount ?? 0);
                        foodStock += Number(food.stored ?? 0);
                        plantsStock += Number(plants.stored ?? 0);
                        stored += Number(food.stored ?? 0) + Number(plants.stored ?? 0);
                        water += Number(waterMat.stored ?? 0);
                        chemicals += Number(chemMat.stored ?? 0);
                    }
                    catch { }
                }
                return { production, sell, stored, water, chemicals, foodStock, plantsStock };
            }
            catch {
                return { production: 0, sell: 0, stored: 0, water: 0, chemicals: 0, foodStock: 0, plantsStock: 0 };
            }
        }
        function getBn3AgriPressureSnapshot() {
            const usage = getAgriWarehouseUsageSummary();
            const flow = getAgriFlowNumbers();
            const production = Math.max(0, Number(flow.production ?? 0));
            const sell = Math.max(0, Number(flow.sell ?? 0));
            const stored = Math.max(0, Number(flow.stored ?? 0));
            const sellRatio = production > 0 ? sell / production : 1;
            const stockCycles = sell > 0
                ? stored / sell
                : (production > 0 ? stored / production : 0);
            const moderate = usage.peak >= C.ROUND2_BN3_HIGH_BUDGET_PRESSURE_SUPPORT_PCT ||
                (usage.avg >= 0.88 &&
                    sellRatio < 1.02 &&
                    stockCycles >= C.ROUND2_BN3_HIGH_BUDGET_PRESSURE_STOCK_CYCLES);
            const severe = usage.peak >= C.ROUND2_BN3_HIGH_BUDGET_PRESSURE_FULL_SUPPORT_PCT ||
                (usage.avg >= 0.94 &&
                    sellRatio < 1.01 &&
                    stockCycles >= C.ROUND2_BN3_HIGH_BUDGET_PRESSURE_STOCK_CYCLES_FULL);
            return {
                avg: usage.avg,
                peak: usage.peak,
                production,
                sell,
                stored,
                sellRatio,
                stockCycles,
                moderate,
                severe,
            };
        }
        function getAgriCityFlowNumbers(city) {
            try {
                const food = c.getMaterial(C.DIV_AGRI, city, 'Food');
                const plants = c.getMaterial(C.DIV_AGRI, city, 'Plants');
                const waterMat = c.getMaterial(C.DIV_AGRI, city, 'Water');
                const chemMat = c.getMaterial(C.DIV_AGRI, city, 'Chemicals');
                return {
                    foodProduction: Math.max(0, Number(food.productionAmount ?? 0)),
                    plantsProduction: Math.max(0, Number(plants.productionAmount ?? 0)),
                    foodStored: Math.max(0, Number(food.stored ?? 0)),
                    plantsStored: Math.max(0, Number(plants.stored ?? 0)),
                    waterStored: Math.max(0, Number(waterMat.stored ?? 0)),
                    chemicalsStored: Math.max(0, Number(chemMat.stored ?? 0)),
                };
            }
            catch {
                return {
                    foodProduction: 0,
                    plantsProduction: 0,
                    foodStored: 0,
                    plantsStored: 0,
                    waterStored: 0,
                    chemicalsStored: 0,
                };
            }
        }
        function getAgriFlowStats() {
            try {
                const { production, sell, stored, water, chemicals } = getAgriFlowNumbers();
                return {
                    agriProd: `${production.toFixed(1)}/s`,
                    agriSell: `${sell.toFixed(1)}/s`,
                    agriStock: stored.toFixed(0),
                    agriWC: `${water.toFixed(0)}/${chemicals.toFixed(0)}`,
                };
            }
            catch {
                return {};
            }
        }
        function getAgriCityDebugLabel(city) {
            switch (city) {
                case 'Aevum': return 'Aev';
                case 'Chongqing': return 'Cho';
                case 'Sector-12': return 'S12';
                case 'New Tokyo': return 'NT';
                case 'Ishima': return 'Ish';
                case 'Volhaven': return 'Vol';
                default: return city.slice(0, 3);
            }
        }
        function getAgriCityWarehouseCompositionDebug() {
            try {
                return C.CITIES.map((city) => {
                    try {
                        if (!c.hasWarehouse(C.DIV_AGRI, city))
                            return `${getAgriCityDebugLabel(city)}:na`;
                        const wh = c.getWarehouse(C.DIV_AGRI, city);
                        const size = Math.max(0, Number(wh.size ?? 0));
                        const used = Math.max(0, Number(wh.sizeUsed ?? 0));
                        const flow = getAgriCityFlowNumbers(city);
                        const wcSpace = (flow.waterStored * getPhysicalMaterialSize('Water', getMaterialSize('Water'))) +
                            (flow.chemicalsStored * getPhysicalMaterialSize('Chemicals', getMaterialSize('Chemicals')));
                        const fpSpace = (flow.foodStored * ROUND1_AGRI_PRODUCT_MAT_SIZES.Food) +
                            (flow.plantsStored * ROUND1_AGRI_PRODUCT_MAT_SIZES.Plants);
                        let boostSpace = 0;
                        for (const mat of C.AGRI_MATS) {
                            try {
                                const stored = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0));
                                boostSpace += stored * getPhysicalMaterialSize(mat);
                            }
                            catch { }
                        }
                        const knownSpace = wcSpace + fpSpace + boostSpace;
                        const otherSpace = Math.max(0, used - knownSpace);
                        const freeSpace = Math.max(0, size - used);
                        const pct = (value) => size > 0 ? Math.round((value / size) * 100) : 0;
                        return (`${getAgriCityDebugLabel(city)}:${pct(used)}` +
                            `(wc${pct(wcSpace)},fp${pct(fpSpace)},b${pct(boostSpace)},o${pct(otherSpace)},f${pct(freeSpace)})`);
                    }
                    catch {
                        return `${getAgriCityDebugLabel(city)}:err`;
                    }
                }).join('|');
            }
            catch {
                return 'na';
            }
        }
        function getAgriCityInputsDebug() {
            try {
                return C.CITIES.map((city) => {
                    try {
                        const flow = getAgriCityFlowNumbers(city);
                        return `${getAgriCityDebugLabel(city)}:${flow.waterStored.toFixed(0)}/${flow.chemicalsStored.toFixed(0)}`;
                    }
                    catch {
                        return `${getAgriCityDebugLabel(city)}:err`;
                    }
                }).join('|');
            }
            catch {
                return 'na';
            }
        }
        function getStableCorpCycleStats() {
            try {
                const corp = c.getCorporation();
                let revenue = 0;
                let expenses = 0;
                for (const div of corp.divisions ?? []) {
                    try {
                        const info = c.getDivision(div);
                        revenue += Number(info.lastCycleRevenue ?? 0);
                        expenses += Number(info.lastCycleExpenses ?? 0);
                    }
                    catch { }
                }
                return {
                    revenue,
                    expenses,
                    liveRevenue: Number(corp.revenue ?? 0),
                    nextState: corp.nextState ?? '?',
                    prevState: corp.prevState ?? '?',
                };
            }
            catch {
                return { revenue: 0, expenses: 0, liveRevenue: 0, nextState: '?', prevState: '?' };
            }
        }
        function getRound2CorpDebugStats() {
            try {
                const cycle = getStableCorpCycleStats();
                const revenue = cycle.revenue;
                const expenses = cycle.expenses;
                const assetProxy = estimateRound2AssetProxy();
                const assetDelta = lastRound2AssetProxy === null ? 0 : assetProxy - lastRound2AssetProxy;
                lastRound2AssetProxy = assetProxy;
                const offerFunds = Number(latestRound2Offer ?? 0);
                const valuationAvg = offerFunds > 0 ? offerFunds / C.ROUND2_EFFECTIVE_OFFER_MULT : 0;
                const ow = countRound2OfficesAndWarehouses();
                const divisions = Number(c.getCorporation().divisions?.length ?? 0);
                const salesBots = Number(c.getUpgradeLevel('ABC SalesBots') ?? 0);
                const smartFactories = Number(c.getUpgradeLevel('Smart Factories') ?? 0);
                const smartStorage = Number(c.getUpgradeLevel('Smart Storage') ?? 0);
                const agriSmartSupply = getDivisionSmartSupplyCounts(C.DIV_AGRI);
                const liveRevenueDrift = Math.abs(cycle.liveRevenue - revenue) > Math.max(1e3, Math.abs(revenue) * 0.05);
                return {
                    assets: formatMoney(assetProxy),
                    dAssets: formatMoney(assetDelta),
                    avgVal: formatMoney(valuationAvg),
                    to5t: formatMoney(Math.max(0, (useBn3Hard5tGoal() ? C.MIN_ROUND2 : offerGoal(policy,2,C.MIN_ROUND2)) - offerFunds)),
                    goal: `${((offerFunds / (useBn3Hard5tGoal() ? C.MIN_ROUND2 : offerGoal(policy,2,C.MIN_ROUND2))) * 100).toFixed(1)}%`,
                    rev: formatMoney(revenue),
                    exp: formatMoney(expenses),
                    profit: formatMoney(revenue - expenses),
                    state: `${cycle.prevState}->${cycle.nextState}`,
                    revNow: liveRevenueDrift ? formatMoney(cycle.liveRevenue) : undefined,
                    sf: smartFactories,
                    ss: smartStorage,
                    divs: divisions,
                    divMult: `${Math.pow(1.1, divisions).toFixed(3)}x`,
                    ow,
                    owMult: `${Math.pow(C.ROUND2_OW_MULT_BASE, ow).toFixed(3)}x`,
                    salesBots,
                    agriSS: `${agriSmartSupply.enabled}/${agriSmartSupply.total}`,
                    tea: latestTeaSpend > 0 ? formatMoney(latestTeaSpend) : undefined,
                    party: latestPartySpend > 0 ? formatMoney(latestPartySpend) : undefined,
                    ...getAgriWarehouseUseStats(),
                    ...getAgriFlowStats(),
                };
            }
            catch {
                return {};
            }
        }
        function getExpandedTobaccoDebugStats() {
            if (!useBn3ExpandedTobaccoRound2())
                return {};
            const route = useBn3HighBudgetRound2() ? 'high' : 'lean';
            if (!hasDiv(C.DIV_TOBACCO)) {
                return {
                    tobPath: route,
                    tobDiv: 'no',
                    exportUnlock: c.hasUnlock(C.UNLOCKS.export) ? 'yes' : 'no',
                };
            }
            try {
                const off = c.getOffice(C.DIV_TOBACCO, C.HQ_CITY);
                const cityCount = c.getDivision(C.DIV_TOBACCO).cities.length;
                const { highestProgress, activeProgress, activeProducts, finishedProducts } = getTobaccoProductStats();
                return {
                    tobPath: route,
                    tobHQ: off.size,
                    tobAdv: c.getHireAdVertCount(C.DIV_TOBACCO),
                    tobCities: cityCount,
                    tobProd: (activeProducts > 0 ? activeProgress : highestProgress).toFixed(0),
                    tobDone: finishedProducts,
                    ...getTobaccoFlowStats(),
                    ...getTobaccoExportRouteStats(),
                };
            }
            catch {
                return { tobPath: route };
            }
        }
        function supportCities() {
            return C.CITIES.filter((city) => city !== C.HQ_CITY);
        }
        function getRound2AgriOfficeTarget() {
            if (useBn3HighBudgetRound2() && isBn3HighBudgetBuildoutMode()) {
                // Profit-gated: true profit (boost mats excluded) must comfortably cover
                // salaries + morale overhead before scaling from 6 9 employees.
                return getBn3HighBudgetAgriDynamicTarget();
            }
            return (opts['classic-round2'] || useBn3Round2()) ? C.ROUND2_CLASSIC_AGRI_OFFICE : C.ROUND2_AGRI_OFFICE;
        }
        function getRound2AgriWarehouseTarget() {
            return (opts['classic-round2'] || useBn3Round2()) ? C.ROUND2_CLASSIC_AGRI_WAREHOUSE : C.ROUND2_AGRI_WAREHOUSE;
        }
        function getRound2AgriAdvertTarget() {
            return opts['classic-round2'] ? getRound1AdvertTarget() : C.ROUND2_AGRI_ADVERT;
        }
        function getRound2AgriJobs(size) {
            if (useBn3HighBudgetRound2()) {
                // Formula-based, RP-aware allocation scales continuously with office size
                // and Agri research progress.  Agri needs balanced Ops/Eng for output and
                // quality, Biz for sell throughput, Mgmt at 6 to buffer morale/energy.
                //
                // R&D ratio interpolates from 22% (RP=0) down to 8% (RP=700) as the
                // quality loop matures and production weight becomes more valuable.
                let agriRP = 0;
                try {
                    agriRP = Number(c.getDivision(C.DIV_AGRI).researchPoints ?? 0);
                }
                catch { }
                const rpProgress = Math.min(1, agriRP / C.RP_TARGET_AGRI);
                const rndRatio = 0.22 - rpProgress * (0.22 - 0.08); // 22% 8%
                const rndCount = Math.max(1, Math.round(size * rndRatio));
                const mgmtCount = size >= 6 ? Math.max(1, Math.round(size * 0.20)) : 0;
                const bizCount = Math.max(1, Math.round(size * 0.12));
                const engCount = Math.max(1, Math.round(size * 0.25));
                const opsCount = size - rndCount - mgmtCount - bizCount - engCount;
                if (opsCount >= 1)
                    return { ops: opsCount, eng: engCount, biz: bizCount, mgmt: mgmtCount, rnd: rndCount };
                // Fallback: ensure at least 1 Ops and keep sensible proportions
                const safeRnd = Math.max(1, Math.floor(size / 5));
                const safeMgmt = size >= 6 ? 1 : 0;
                const safeBiz = 1;
                const safeEng = Math.max(1, Math.round((size - safeRnd - safeMgmt - safeBiz) * 0.45));
                return { ops: Math.max(1, size - safeRnd - safeMgmt - safeBiz - safeEng), eng: safeEng, biz: safeBiz, mgmt: safeMgmt, rnd: safeRnd };
            }
            if (opts['classic-round2'] || useBn3Round2()) {
                if (size >= C.ROUND2_CLASSIC_AGRI_OFFICE)
                    return C.ROUND2_CLASSIC_AGRI_JOBS;
                if (size >= 8)
                    return C.ROUND2_CLASSIC_AGRI_MID_JOBS;
                if (size <= 4)
                    return C.ROUND2_AGRI_PRODUCTION_JOBS;
            }
            return size >= C.ROUND2_AGRI_OFFICE ? C.ROUND2_AGRI_JOBS : C.ROUND2_AGRI_SMALL_JOBS;
        }
        function getRound2AgriPostfillSalesJobs(size) {
            if (size >= C.ROUND2_CLASSIC_AGRI_OFFICE)
                return C.ROUND2_CLASSIC_AGRI_POSTFILL_SALES_JOBS;
            if (size >= 8)
                return C.ROUND2_CLASSIC_AGRI_POSTFILL_SALES_MID_JOBS;
            return getRound2AgriJobs(size);
        }
        function getBn3AgriPressureReliefJobs(size) {
            if (size >= C.ROUND2_CLASSIC_AGRI_OFFICE)
                return { ops: 2, eng: 2, biz: 2, mgmt: 2, rnd: Math.max(0, size - 8) };
            if (size >= 8)
                return { ops: 2, eng: 2, biz: 2, mgmt: 1, rnd: Math.max(0, size - 7) };
            return getRound2AgriJobs(size);
        }
        function getBn3AgriPostfillReliefJobs(size) {
            if (size >= C.ROUND2_CLASSIC_AGRI_OFFICE)
                return { ops: 1, eng: 1, biz: 5, mgmt: 2 };
            if (size >= 8)
                return { ops: 1, eng: 1, biz: 4, mgmt: 2 };
            if (size <= 4)
                return { ops: 1, biz: 2, mgmt: 1 };
            return { ops: 1, eng: 1, biz: 3, mgmt: 1, rnd: Math.max(0, size - 6) };
        }
        function shouldUseBn3AgriPressureRelief(city) {
            if (!useBn3Round2())
                return false;
            if (isBn3Round2MaterialFilled())
                return false;
            try {
                const wh = c.getWarehouse(C.DIV_AGRI, city);
                const usage = Number(wh.size ?? 0) > 0 ? Number(wh.sizeUsed ?? 0) / Number(wh.size ?? 1) : 0;
                if (usage >= 0.95)
                    return true;
                const food = c.getMaterial(C.DIV_AGRI, city, 'Food');
                const plants = c.getMaterial(C.DIV_AGRI, city, 'Plants');
                const stored = Number(food.stored ?? 0) + Number(plants.stored ?? 0);
                const actualSell = Number(food.actualSellAmount ?? 0) + Number(plants.actualSellAmount ?? 0);
                return usage >= 0.85 && stored > 25 && actualSell <= 0;
            }
            catch {
                return false;
            }
        }
        function shouldUseBn3AgriPostfillRelief(city) {
            if (!useBn3Round2())
                return false;
            if (!isBn3Round2MaterialFilled() && !isBn3HighBudgetPostfillUnlocked())
                return false;
            try {
                const wh = c.getWarehouse(C.DIV_AGRI, city);
                const usage = Number(wh.size ?? 0) > 0 ? Number(wh.sizeUsed ?? 0) / Number(wh.size ?? 1) : 0;
                const food = c.getMaterial(C.DIV_AGRI, city, 'Food');
                const plants = c.getMaterial(C.DIV_AGRI, city, 'Plants');
                const stored = Number(food.stored ?? 0) + Number(plants.stored ?? 0);
                const production = Math.max(0, Number(food.productionAmount ?? 0)) + Math.max(0, Number(plants.productionAmount ?? 0));
                const actualSell = Math.max(0, Number(food.actualSellAmount ?? 0)) + Math.max(0, Number(plants.actualSellAmount ?? 0));
                if (usage >= 0.95)
                    return true;
                return usage >= 0.80 &&
                    stored > Math.max(250, production * 5) &&
                    actualSell < production * 0.97;
            }
            catch {
                return false;
            }
        }
        function getBn3PostfillSalesMode() {
            if (!useBn3PostfillSales())
                return 'off';
            if (!isBn3Round2MaterialFilled() && !isBn3HighBudgetPostfillUnlocked())
                return 'armed';
            return 'balanced';
        }
        function shouldStabilizeBn3Round2Offer(bestOffer, stagnantChecks) {
            if (!useBn3Round2() || !useBn3LeanTobRound2())
                return false;
            if (!isBn3Round2MaterialFilled())
                return false;
            if (bestOffer < C.ROUND2_BN3_LATE_VALUATION_TRIGGER)
                return false;
            if (stagnantChecks > C.ROUND2_BN3_PEAK_STABILIZE_MAX_STAGNATION)
                return false;
            const currentOffer = Math.max(0, Number(latestRound2Offer ?? 0));
            return currentOffer >= bestOffer * C.ROUND2_BN3_PEAK_STABILIZE_RATIO;
        }
        function getRound2AgriProductionJobs(size) {
            if (size <= 4)
                return C.ROUND2_AGRI_PRODUCTION_JOBS;
            if (size < C.ROUND2_AGRI_OFFICE)
                return { ops: 2, eng: 2, biz: 1, mgmt: 1, rnd: Math.max(0, size - 6) };
            return { ops: 2, eng: 3, biz: 1, mgmt: 1, rnd: Math.max(0, size - 7) };
        }
        function getRound2TobaccoHQTargetSize() {
            if (useBn3LeanTobRound2())
                return C.ROUND2_BN3_LEAN_TOB_HQ_OFFICE;
            if (useBn3HighBudgetRound2() && isBn3HighBudgetBuildoutMode()) {
                // Profit-gated: keep HQ small while true cash flow is thin, scale up as
                // operational profit (boost-mat revenue excluded) justifies the overhead.
                return getBn3HighBudgetTobHQDynamicTarget();
            }
            return useAggressiveRound2Targets() ? C.ROUND2_TOB_HQ_OFFICE_AGGR : C.ROUND2_TOB_HQ_OFFICE;
        }
        function getRound2TobaccoHQProgressJobs(size) {
            if (useBn3ExpandedTobaccoRound2()) {
                // Product development speed only depends on Operations, Engineer, and
                // Management in the creation-city office. Choose the best O/E/M split
                // for the current office size using the game's own progress formula.
                let best = { ops: 0, eng: Math.max(1, size), mgmt: 0 };
                let bestScore = -Infinity;
                for (let ops = 0; ops <= size; ops++) {
                    for (let eng = 1; eng <= size - ops; eng++) {
                        const mgmt = size - ops - eng;
                        const total = ops + eng + mgmt;
                        if (total <= 0)
                            continue;
                        const mgmtFactor = 1 + mgmt / (1.2 * total);
                        const score = (Math.pow(eng, 0.34) + Math.pow(Math.max(ops, 0), 0.2)) * mgmtFactor;
                        if (score > bestScore) {
                            bestScore = score;
                            best = { ops, eng, mgmt };
                        }
                    }
                }
                return best;
            }
            if (size <= 6)
                return { ops: 1, eng: Math.max(1, size - 2), mgmt: 1 };
            if (size <= 9)
                return { ops: 2, eng: Math.max(1, size - 4), mgmt: 2 };
            if (size <= 15)
                return { ops: 3, eng: Math.max(1, size - 7), mgmt: 4 };
            return { ops: 4, eng: Math.max(1, size - 9), mgmt: 5 };
        }
        function getRound2TobaccoHQJobs(size) {
            if (hasActiveTobaccoDevelopment())
                return getRound2TobaccoHQProgressJobs(size);
            if (useAggressiveRound2Targets() && size >= C.ROUND2_TOB_HQ_OFFICE_AGGR)
                return C.ROUND2_TOB_HQ_JOBS_AGGR;
            return getRound2TobaccoHQCompletedJobs(size);
        }
        function getRound2TobaccoSupportTargetSize() {
            if (useBn3LeanTobRound2()) {
                const { finishedProducts } = getTobaccoProductStats();
                return finishedProducts > 0 ? C.ROUND2_BN3_LEAN_TOB_SUPPORT_OFFICE_POSTDONE : 3;
            }
            if (useBn3HighBudgetRound2() && isBn3HighBudgetBuildoutMode()) {
                // Profit-gated: support cities start at 3 (pre-v1 R&D only) and scale up
                // to 6 or 9 only once genuine operational profit comfortably covers overhead.
                return getBn3HighBudgetTobSupportDynamicTarget();
            }
            return useAggressiveRound2Targets() ? C.ROUND2_TOB_SUPPORT_OFFICE_AGGR : C.ROUND2_TOB_SUPPORT_OFFICE;
        }
        function getBn3HighBudgetProductQualityHoldReason(allowCreatorMinimum = false) {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_TOBACCO))
                return null;
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0)
                return null;
            const openSlotMinimum = allowCreatorMinimum && tobaccoProducts().length < getTobaccoProductCapacity();
            const hqTarget = openSlotMinimum ? Math.max(R2W.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_POST_V1, sweep.creatorMin) : getRound2TobaccoHQTargetSize();
            const supportTarget = getRound2TobaccoSupportTargetSize();
            try {
                const hqOffice = c.getOffice(C.DIV_TOBACCO, C.HQ_CITY);
                const hqSize = Number(hqOffice?.size ?? 0);
                const hqEmployees = Number(hqOffice?.numEmployees ?? 0);
                if (hqSize < hqTarget || hqEmployees < hqTarget) {
                    return `HQ ${Math.min(hqSize, hqEmployees)}/${hqTarget}`;
                }
            }
            catch {
                return `HQ 0/${hqTarget}`;
            }
            if (openSlotMinimum) return null;
            for (const city of C.CITIES) {
                if (city === C.HQ_CITY)
                    continue;
                try {
                    const office = c.getOffice(C.DIV_TOBACCO, city);
                    const size = Number(office?.size ?? 0);
                    const employees = Number(office?.numEmployees ?? 0);
                    if (size < supportTarget || employees < supportTarget) {
                        return `${city} ${Math.min(size, employees)}/${supportTarget}`;
                    }
                }
                catch {
                    return `${city} 0/${supportTarget}`;
                }
            }
            return null;
        }
        function isBn3HighBudgetProductQualityReady(allowCreatorMinimum = false) {
            return getBn3HighBudgetProductQualityHoldReason(allowCreatorMinimum) == null;
        }
        function getRound2TobaccoSupportJobs(size = getRound2TobaccoSupportTargetSize()) {
            const { finishedProducts } = getTobaccoProductStats();
            // TA.II researched: pricing already optimal, R&D adds nothing in support cities.
            // Switch to pure production regardless of path and size.
            let hasTA2 = false;
            try {
                hasTA2 = c.hasResearched(C.DIV_TOBACCO, 'Market-TA.II');
            }
            catch { }
            if (hasTA2) {
                const mgmt = size >= 6 ? Math.max(1, Math.round(size * 0.20)) : 0;
                const eng = Math.max(1, Math.round(size * 0.35));
                const ops = Math.max(1, size - eng - mgmt);
                return { ops, eng, mgmt };
            }
            // Lean path already has the post/pre-product split (static sizes, unchanged).
            if (useBn3LeanTobRound2()) {
                return finishedProducts > 0 ? C.ROUND2_BN3_LEAN_TOB_SUPPORT_JOBS_POSTDONE : C.ROUND2_BN3_LEAN_TOB_SUPPORT_JOBS_PREFINISHED;
            }
            // High-budget path: formula-based allocation that scales with office size.
            if (useBn3HighBudgetRound2()) {
                if (finishedProducts === 0) {
                    // Pre-v1: R&D-dominant to build RP; small Eng for quality baseline.
                    // Support cities can't develop products maximize RP accumulation.
                    const rndCount = Math.max(1, Math.round(size * 0.70));
                    const engCount = Math.max(1, Math.round(size * 0.15));
                    const mgmtCount = size >= 6 ? Math.max(1, size - rndCount - engCount) : 0;
                    const opsCount = Math.max(0, size - rndCount - engCount - mgmtCount);
                    return { ops: opsCount, eng: engCount, mgmt: mgmtCount, rnd: rndCount };
                }
                // Post-v1: produce and sell; keep trailing R&D for RP TA.I/TA.II.
                // As office grows, add Biz for sell throughput and more Mgmt for morale.
                const rndCount = Math.max(1, Math.round(size * 0.14));
                const mgmtCount = size >= 6 ? Math.max(1, Math.round(size * 0.22)) : 0;
                const bizCount = Math.max(1, Math.round(size * 0.20));
                const engCount = Math.max(1, Math.round(size * 0.30));
                const opsCount = size - rndCount - mgmtCount - bizCount - engCount;
                if (opsCount >= 1)
                    return { ops: opsCount, eng: engCount, biz: bizCount, mgmt: mgmtCount, rnd: rndCount };
                // Fallback: guarantee at least Eng + Biz + R&D when office is tiny
                const safeRnd = Math.max(1, Math.floor(size / 5));
                const safeMgmt = size >= 6 ? 1 : 0;
                const safeBiz = size >= 3 ? 1 : 0;
                const safeEng = Math.max(1, size - safeRnd - safeMgmt - safeBiz);
                return { ops: 0, eng: safeEng, biz: safeBiz, mgmt: safeMgmt, rnd: safeRnd };
            }
            // Aggressive path: post-v1 swap the heavy R&D into production roles.
            if (useAggressiveRound2Targets()) {
                // Pre-v1: C.ROUND2_TOB_SUPPORT_JOBS_AGGR = { eng:1, mgmt:1, rnd:7 } R&D dominant while building RP.
                if (finishedProducts === 0)
                    return C.ROUND2_TOB_SUPPORT_JOBS_AGGR;
                // Post-v1: production-focused, keep 1 R&D slot for residual RP accumulation.
                return { eng: 2, ops: 1, mgmt: 1, rnd: 1 };
            }
            // Standard path.
            // Pre-v1: support cities can't develop products, so pure R&D builds RP fastest.
            if (finishedProducts === 0)
                return C.ROUND2_TOB_SUPPORT_JOBS; // { rnd: 3 }
            // Post-v1: produce and sell. ~20% R&D slot keeps RP flowing toward TA.I/TA.II.
            return { eng: 2, ops: 1, mgmt: 1, rnd: 1 };
        }
        // Generic profit-gated office size selector used by all high-budget divisions.
        // trueProfit (boost-mat revenue excluded during liquidation) must comfortably
        // cover total overhead before each size step is unlocked:
        //   minSz  returned when profit < SCALE_RATIO_MID baseOverhead
        //   midSz  returned when profit >= SCALE_RATIO_MID baseOverhead
        //   maxSz  returned when profit >= SCALE_RATIO_FULL (baseOverhead + one morale unit)
        // The extra morale unit in the maxSz gate prices in the new tea/party obligation
        // that comes with expanding a city to 9 employees.
        function getBn3HighBudgetDynamicOfficeTarget(minSz, midSz, maxSz) {
            const trueProfit = getBn3OperatingProfitAfterUpkeep();
            const finance = getRound2FinanceSnapshot();
            const qualifyingCount = getBn3HighBudgetQualifyingOfficeCount();
            const liveMoraleSpend = getRound2MoraleSpendPerSecond();
            const moraleCost = qualifyingCount * C.ROUND2_BN3_HIGH_BUDGET_MORALE_COST_PER_OFFICE_S;
            const baseOverhead = finance.expenses + liveMoraleSpend + moraleCost;
            const overheadWithMax = baseOverhead + C.ROUND2_BN3_HIGH_BUDGET_MORALE_COST_PER_OFFICE_S;
            if (trueProfit >= overheadWithMax * C.ROUND2_BN3_HIGH_BUDGET_SCALE_RATIO_FULL)
                return maxSz;
            if (trueProfit >= baseOverhead * C.ROUND2_BN3_HIGH_BUDGET_SCALE_RATIO_MID)
                return midSz;
            return minSz;
        }
        function getBn3HighBudgetChemDynamicTarget() {
            return getBn3HighBudgetDynamicOfficeTarget(C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_PRELAUNCH, // 3
            C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_POSTDONE, // 6
            C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_BUILDOUT);
        }
        function getBn3HighBudgetAgriDynamicTarget() {
            // Agri starts at 6 (2 employees per role minimum) below that production
            // degrades too far. Top is 9 (classic target), same as C.ROUND2_CLASSIC_AGRI_OFFICE.
            return getBn3HighBudgetDynamicOfficeTarget(C.ROUND2_BN3_HIGH_BUDGET_AGRI_OFFICE_PRELAUNCH, // 6
            C.ROUND2_BN3_HIGH_BUDGET_AGRI_OFFICE_FULL, // 9
            C.ROUND2_BN3_HIGH_BUDGET_AGRI_OFFICE_FULL);
        }
        function getBn3HighBudgetTobHQDynamicTarget() {
            const { finishedProducts, highestProgress } = getTobaccoProductStats();
            const postfillUnlocked = isBn3HighBudgetPostfillUnlocked();
            if (finishedProducts > 0) {
                return getBn3HighBudgetDynamicOfficeTarget(R2W.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_POST_V1, finishedProducts > 1 || highestProgress >= 80
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_POST_V1_STRETCH
                    : R2W.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_POST_V1, postfillUnlocked || finishedProducts > 2
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_POST_V1_SURGE
                    : R2W.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_POST_V1_STRETCH);
            }
            return getBn3HighBudgetDynamicOfficeTarget(C.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_PRELAUNCH, // 6
            C.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_MID, // 9
            C.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_FULL);
        }
        function getBn3HighBudgetTobSupportDynamicTarget() {
            const { finishedProducts, highestProgress } = getTobaccoProductStats();
            const postfillUnlocked = isBn3HighBudgetPostfillUnlocked();
            if (finishedProducts > 0) {
                return getBn3HighBudgetDynamicOfficeTarget(R2W.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_POST_V1, finishedProducts > 1 || highestProgress >= 80
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_POST_V1_STRETCH
                    : R2W.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_POST_V1, postfillUnlocked || finishedProducts > 2
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_POST_V1_SURGE
                    : R2W.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_POST_V1_STRETCH);
            }
            return getBn3HighBudgetDynamicOfficeTarget(C.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_PRELAUNCH, // 3
            C.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_MID, // 6
            C.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_FULL);
        }
        function getBn3HighBudgetLateOfficeGrowthStep(currentSize) {
            if (currentSize < 9)
                return 3;
            if (currentSize < 18)
                return 3;
            if (currentSize < 36)
                return 6;
            if (currentSize < 72)
                return 12;
            if (currentSize < 144)
                return 24;
            return 48;
        }
        function getBn3HighBudgetLateOfficeCap(div, city) {
            if (div === C.DIV_AGRI)
                return R2W.ROUND2_BN3_HIGH_BUDGET_LATE_AGRI_OFFICE_CAP;
            if (div === C.DIV_CHEM)
                return city === C.HQ_CITY
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_LATE_CHEM_HQ_OFFICE_CAP
                    : R2W.ROUND2_BN3_HIGH_BUDGET_LATE_CHEM_SUPPORT_OFFICE_CAP;
            if (div === C.DIV_TOBACCO)
                return city === C.HQ_CITY
                    ? R2W.ROUND2_BN3_HIGH_BUDGET_LATE_TOB_HQ_OFFICE_CAP
                    : R2W.ROUND2_BN3_HIGH_BUDGET_LATE_TOB_SUPPORT_OFFICE_CAP;
            return 0;
        }
        function getBn3HighBudgetLateOfficeStepTarget(div, city, currentSize, minTarget = currentSize + 1) {
            const cap = getBn3HighBudgetLateOfficeCap(div, city);
            if (cap <= currentSize)
                return currentSize;
            const step = getBn3HighBudgetLateOfficeGrowthStep(currentSize);
            return Math.max(Math.min(cap, currentSize + step), Math.min(cap, minTarget));
        }
        function getRound2ChemTargetOffice() {
            if (useBn3HighBudgetRound2()) {
                const { finishedProducts } = getTobaccoProductStats();
                const postfillUnlocked = isBn3HighBudgetPostfillUnlocked();
                const agriPressure = postfillUnlocked ? getBn3AgriPressureSnapshot() : null;
                if (agriPressure?.severe)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_PRESSURE_FULL;
                if (agriPressure?.moderate)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_PRESSURE;
                if (isBn3HighBudgetBuildoutMode()) {
                    // Profit-gated: true profit (boost mats excluded) must comfortably
                    // cover salaries + morale overhead before each size step is unlocked.
                    return getBn3HighBudgetChemDynamicTarget();
                }
                if (finishedProducts > 0 || postfillUnlocked)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_POSTDONE;
            }
            return useAggressiveRound2Targets() ? C.ROUND2_CHEM_OFFICE_AGGR : C.ROUND2_CHEM_OFFICE;
        }
        function getRound2ChemHQTargetOffice() {
            if (useBn3HighBudgetRound2()) {
                const { finishedProducts } = getTobaccoProductStats();
                const postfillUnlocked = isBn3HighBudgetPostfillUnlocked();
                const agriPressure = postfillUnlocked ? getBn3AgriPressureSnapshot() : null;
                if (agriPressure?.severe)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_PRESSURE_FULL;
                if (agriPressure?.moderate)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_PRESSURE;
                if (isBn3HighBudgetBuildoutMode()) {
                    // Dynamic: start at 9 (POSTDONE), scale to 12 (BUILDOUT) once profit
                    // comfortably covers overhead replaces the always-true buildoutHealthy gate.
                    return getBn3HighBudgetDynamicOfficeTarget(C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_POSTDONE, // 9
                    C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_BUILDOUT, // 12
                    C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_BUILDOUT);
                }
                if (finishedProducts > 0 || postfillUnlocked)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_POSTDONE;
            }
            return getRound2ChemTargetOffice();
        }
        function getRound2ChemWarehouseTarget(city = C.HQ_CITY, readinessMode = false) {
            if (useBn3HighBudgetRound2()) {
                const isHQ = city === C.HQ_CITY;
                if (readinessMode) {
                    return isHQ
                        ? C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_WAREHOUSE_BUILDOUT
                        : C.ROUND2_BN3_HIGH_BUDGET_CHEM_WAREHOUSE_BUILDOUT;
                }
                const { finishedProducts } = getTobaccoProductStats();
                const postfillUnlocked = isBn3HighBudgetPostfillUnlocked();
                const agriPressure = postfillUnlocked ? getBn3AgriPressureSnapshot() : null;
                const buildoutHealthy = isBn3HighBudgetBuildoutHealthy();
                if (isHQ) {
                    if (agriPressure?.severe)
                        return C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_WAREHOUSE_PRESSURE_FULL;
                    if (agriPressure?.moderate)
                        return C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_WAREHOUSE_PRESSURE;
                    if (isBn3HighBudgetBuildoutMode()) {
                        return buildoutHealthy
                            ? C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_WAREHOUSE_BUILDOUT
                            : C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_WAREHOUSE_POSTDONE;
                    }
                    if (finishedProducts > 0 || postfillUnlocked)
                        return C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_WAREHOUSE_POSTDONE;
                    return C.PHASE3_CHEM_INITIAL_WAREHOUSE;
                }
                if (agriPressure?.severe)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_WAREHOUSE_PRESSURE_FULL;
                if (agriPressure?.moderate)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_WAREHOUSE_PRESSURE;
                if (isBn3HighBudgetBuildoutMode()) {
                    return buildoutHealthy
                        ? C.ROUND2_BN3_HIGH_BUDGET_CHEM_WAREHOUSE_BUILDOUT
                        : C.ROUND2_BN3_HIGH_BUDGET_CHEM_WAREHOUSE_POSTDONE;
                }
                if (finishedProducts > 0 || postfillUnlocked)
                    return C.ROUND2_BN3_HIGH_BUDGET_CHEM_WAREHOUSE_POSTDONE;
            }
            return city === C.HQ_CITY ? C.PHASE3_CHEM_INITIAL_WAREHOUSE : 1;
        }
        function getRound2ChemJobs(size = getRound2ChemTargetOffice()) {
            if (useBn3HighBudgetRound2()) {
                // Formula-based, RP-aware allocation scales continuously with office
                // size and division research progress rather than hardcoded breakpoints.
                //
                // R&D ratio interpolates from 40% (RP=0, build quality loop fast) down
                // to 12% (RP=target, shift toward production now loop is established).
                // This ensures Chem RP grows proportionally as offices scale, not just
                // when the static fill order happens to slot in an R&D employee.
                let chemRP = 0;
                try {
                    chemRP = Number(c.getDivision(C.DIV_CHEM).researchPoints ?? 0);
                }
                catch { }
                const rpProgress = Math.min(1, chemRP / C.RP_TARGET_CHEM);
                const rndRatio = 0.40 - rpProgress * (0.40 - 0.12); // 40% 12%
                const rndCount = Math.max(1, Math.round(size * rndRatio));
                // Management only at sz >= 6 buffers morale/energy at higher headcounts
                const mgmtCount = size >= 6 ? Math.max(1, Math.round(size * 0.15)) : 0;
                const opsCount = Math.max(1, Math.round(size * 0.15));
                const engCount = size - rndCount - mgmtCount - opsCount;
                if (engCount >= 1)
                    return { ops: opsCount, eng: engCount, mgmt: mgmtCount, rnd: rndCount };
                // Fallback if rounding leaves no room for engineers
                const safeRnd = Math.max(1, Math.floor(size / 3));
                const safeMgmt = size >= 6 ? 1 : 0;
                return { ops: 1, eng: Math.max(1, size - safeRnd - 1 - safeMgmt), mgmt: safeMgmt, rnd: safeRnd };
            }
            if (useAggressiveRound2Targets()) {
                if (size <= 3)
                    return C.ROUND2_CHEM_JOBS_SMALL;
                if (size < C.ROUND2_CHEM_OFFICE_AGGR)
                    return C.ROUND2_CHEM_JOBS_MID;
                return size <= C.ROUND2_CHEM_OFFICE_AGGR
                    ? C.ROUND2_CHEM_JOBS_AGGR
                    : fillJobRemainder(C.ROUND2_CHEM_JOBS_AGGR, size, ['eng', 'rnd', 'ops', 'mgmt']);
            }
            // Production-focused: eng and ops drive Chemical output; rnd last.
            return size <= 3 ? C.ROUND2_CHEM_JOBS : fillJobRemainder({ ops: 1, eng: 2, mgmt: 1, rnd: 1 }, size, ['eng', 'ops', 'mgmt', 'rnd']);
        }
        function shouldPreserveAggressiveRound2(bestOffer, rpGateCleared, stagnantChecks) {
            if (!opts['aggressive-round2'])
                return false;
            const { highestProgress, finishedProducts } = getTobaccoProductStats();
            return !rpGateCleared &&
                finishedProducts === 0 &&
                highestProgress >= C.ROUND2_AGGR_FREEZE_PROGRESS &&
                bestOffer >= C.ROUND2_AGGR_WARMUP_TARGET &&
                stagnantChecks < C.ROUND2_AGGR_WARMUP_STAGNATION;
        }
        function shouldPreferChemBeforeTobaccoInBn3HighBudget(highestProgress, finishedProducts, agriPressure = null) {
            if (!useBn3HighBudgetRound2())
                return false;
            try {
                const chemDivision = c.getDivision(C.DIV_CHEM);
                const chemCities = Array.isArray(chemDivision?.cities) ? chemDivision.cities : [];
                if (chemCities.length < C.CITIES.length)
                    return true;
                for (const city of supportCities()) {
                    if (!chemCities.includes(city))
                        return true;
                    if (!c.hasWarehouse(C.DIV_CHEM, city))
                        return true;
                }
            }
            catch { }
            if (agriPressure?.moderate || agriPressure?.severe)
                return true;
            if (finishedProducts > 0)
                return false;
            return highestProgress < C.ROUND2_BN3_HIGH_BUDGET_TOB_NEAR_COMPLETION_PROGRESS;
        }
        function tryBn3HighBudgetPriorityStep(reserve, highestProgress, finishedProducts, agriPressure, allowTobSupport, chemSupportCities, coreOnly = false) {
            const preferChem = shouldPreferChemBeforeTobaccoInBn3HighBudget(highestProgress, finishedProducts, agriPressure);
            // Don't lock Tobacco support out when the quality hold is actively blocking product
            // development — if Chem can't act right now and Tob needs city expansion to clear the
            // hold, both would stall permanently with the old hard-lock logic.
            const needsTobaccoQualityUnblock = allowTobSupport && !isBn3HighBudgetProductQualityReady();
            const lockChemSupport = preferChem && isBn3ChemSupportIncomplete(supportCities().length) && !needsTobaccoQualityUnblock;
            const suppressChemOfficeGrowth = Boolean(agriPressure?.moderate);
            const chemAction = () => tryRound2ChemStep(reserve, coreOnly ? 0 : chemSupportCities, suppressChemOfficeGrowth);
            const tobAction = () => tryRound2TobaccoStep(reserve, coreOnly ? false : allowTobSupport, true);
            if (coreOnly) {
                if (lockChemSupport)
                    return chemAction();
                return preferChem
                    ? chemAction() ?? tobAction()
                    : tobAction() ?? chemAction();
            }
            if (preferChem) {
                return lockChemSupport ? chemAction() : (chemAction() ?? tobAction());
            }
            if (finishedProducts > 0) {
                return tobAction() ?? chemAction();
            }
            return preferChem
                ? chemAction() ?? tobAction()
                : tobAction() ?? chemAction();
        }
        function maintainRound2DivisionState(preserveOffer = false, stabilizeOffer = false) {
            if (hasDiv(C.DIV_AGRI)) {
                const bn3PostfillSalesMode = getBn3PostfillSalesMode();
                for (const city of C.CITIES) {
                    try {
                        c.sellMaterial(C.DIV_AGRI, city, 'Food', 'MAX', 'MP');
                        c.sellMaterial(C.DIV_AGRI, city, 'Plants', 'MAX', 'MP');
                        const office = c.getOffice(C.DIV_AGRI, city);
                        const pressureRelief = !preserveOffer && !stabilizeOffer && bn3PostfillSalesMode === 'armed' && shouldUseBn3AgriPressureRelief(city);
                        const postfillRelief = !preserveOffer && !stabilizeOffer && bn3PostfillSalesMode === 'balanced' && shouldUseBn3AgriPostfillRelief(city);
                        const agriJobs = preserveOffer
                            ? getRound2AgriProductionJobs(office.size)
                            : stabilizeOffer
                                ? getRound2AgriJobs(office.size)
                                : pressureRelief
                                    ? getBn3AgriPressureReliefJobs(office.size)
                                    : postfillRelief
                                        ? getBn3AgriPostfillReliefJobs(office.size)
                                        : bn3PostfillSalesMode === 'balanced'
                                            ? getRound2AgriPostfillSalesJobs(office.size)
                                            : getRound2AgriJobs(office.size);
                        fillOffice(C.DIV_AGRI, city, office.size, agriJobs);
                    }
                    catch { }
                }
            }
            if (hasDiv(C.DIV_CHEM)) {
                for (const city of c.getDivision(C.DIV_CHEM).cities) {
                    try {
                        const office = c.getOffice(C.DIV_CHEM, city);
                        fillOffice(C.DIV_CHEM, city, office.size, getRound2ChemJobs(office.size));
                        if (c.hasWarehouse(C.DIV_CHEM, city))
                            c.sellMaterial(C.DIV_CHEM, city, 'Chemicals', 'MAX', 'MP');
                    }
                    catch { }
                }
            }
            if (hasDiv(C.DIV_TOBACCO)) {
                for (const city of c.getDivision(C.DIV_TOBACCO).cities) {
                    try {
                        if (city !== C.HQ_CITY && !c.hasWarehouse(C.DIV_TOBACCO, city))
                            continue;
                        const office = c.getOffice(C.DIV_TOBACCO, city);
                        const jobs = city === C.HQ_CITY ? getRound2TobaccoHQJobs(office.size) : getRound2TobaccoSupportJobs();
                        fillOffice(C.DIV_TOBACCO, city, office.size, jobs);
                    }
                    catch { }
                }
            }
        }
        function tryRound2AgriStep(reserve, allowOfficeGrowth = false) {
            const targetWarehouse = getRound2AgriWarehouseTarget();
            const targetAdvert = getRound2AgriAdvertTarget();
            const targetOffice = getRound2AgriOfficeTarget();
            for (const city of C.CITIES) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    if (wh.level < targetWarehouse) {
                        const spendCost = estimateWarehouseUpgradeSpend(C.DIV_AGRI, city);
                        if (canSpend(spendCost, reserve)) {
                            c.upgradeWarehouse(C.DIV_AGRI, city, 1);
                            return `Agriculture ${city} warehouse -> ${wh.level + 1}`;
                        }
                    }
                }
                catch { }
            }
            try {
                if (c.getHireAdVertCount(C.DIV_AGRI) < targetAdvert) {
                    const cost = c.getHireAdVertCost(C.DIV_AGRI);
                    if (canSpend(cost, reserve)) {
                        c.hireAdVert(C.DIV_AGRI);
                        return `Agriculture advert -> ${c.getHireAdVertCount(C.DIV_AGRI)}`;
                    }
                }
            }
            catch { }
            if (!allowOfficeGrowth)
                return null;
            for (const city of C.CITIES) {
                try {
                    const off = c.getOffice(C.DIV_AGRI, city);
                    if (off.size < targetOffice) {
                        const increase = targetOffice - off.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_AGRI, city, increase);
                        const additionalEmployees = Math.max(0, targetOffice - Number(off.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(off.numEmployees ?? 0), targetOffice);
                        if (canSpend(cost, reserve) && canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                            fillOffice(C.DIV_AGRI, city, targetOffice, getRound2AgriJobs(targetOffice));
                            return `Agriculture ${city} office -> ${targetOffice}`;
                        }
                    }
                }
                catch { }
            }
            return null;
        }
        function isRound2AgriBuiltOut() {
            try {
                if (c.getHireAdVertCount(C.DIV_AGRI) < getRound2AgriAdvertTarget())
                    return false;
            }
            catch {
                return false;
            }
            for (const city of C.CITIES) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    const off = c.getOffice(C.DIV_AGRI, city);
                    if (wh.level < getRound2AgriWarehouseTarget())
                        return false;
                    if (off.size < getRound2AgriOfficeTarget())
                        return false;
                }
                catch {
                    return false;
                }
            }
            return true;
        }
        function tryRound2UpgradeStep(reserve, target = C.ROUND2_GLOBAL_UPGRADE_TARGET) {
            for (const upg of ['Smart Factories', 'Smart Storage']) {
                try {
                    if (c.getUpgradeLevel(upg) >= target)
                        continue;
                    const cost = c.getUpgradeLevelCost(upg);
                    const spendCost = upg === 'Smart Storage' ? estimateSmartStorageUpgradeSpend() : cost;
                    if (!canSpend(spendCost, reserve))
                        continue;
                    c.levelUpgrade(upg);
                    return `${upg} -> ${c.getUpgradeLevel(upg)}`;
                }
                catch { }
            }
            return null;
        }
        function tryRound2LateAgriStep(reserve) {
            for (const city of C.CITIES) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    if (wh.level < C.ROUND2_AGRI_WAREHOUSE_LATE) {
                        const spendCost = estimateWarehouseUpgradeSpend(C.DIV_AGRI, city);
                        if (canSpend(spendCost, reserve)) {
                            c.upgradeWarehouse(C.DIV_AGRI, city, 1);
                            return `Agriculture ${city} warehouse -> ${wh.level + 1}`;
                        }
                    }
                }
                catch { }
            }
            return null;
        }
        function tryRound2ChemStep(reserve, maxSupportCities = supportCities().length, suppressOfficeGrowth = false) {
            if (!hasDiv(C.DIV_CHEM))
                return null;
            const chemTargetOffice = getRound2ChemTargetOffice();
            const chemJobs = getRound2ChemJobs(chemTargetOffice);
            const chemHQTargetOffice = getRound2ChemHQTargetOffice();
            const chemHQJobs = getRound2ChemJobs(chemHQTargetOffice);
            const chemHQWarehouseTarget = getRound2ChemWarehouseTarget(C.HQ_CITY);
            try {
                const hqWh = c.getWarehouse(C.DIV_CHEM, C.HQ_CITY);
                if (hqWh.level < chemHQWarehouseTarget) {
                    const cost = estimateWarehouseUpgradeSpend(C.DIV_CHEM, C.HQ_CITY);
                    if (canSpend(cost, reserve)) {
                        c.upgradeWarehouse(C.DIV_CHEM, C.HQ_CITY, 1);
                        return `Chemical ${C.HQ_CITY} warehouse -> ${hqWh.level + 1}`;
                    }
                }
            }
            catch { }
            try {
                const hqOffice = c.getOffice(C.DIV_CHEM, C.HQ_CITY);
                if (hqOffice.numEmployees < hqOffice.size) {
                    const additionalEmployees = Math.max(0, Number(hqOffice.size ?? 0) - Number(hqOffice.numEmployees ?? 0));
                    const additionalMoraleOffices = getMoraleOfficeDelta(Number(hqOffice.numEmployees ?? 0), Number(hqOffice.size ?? 0));
                    if (canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                        fillOffice(C.DIV_CHEM, C.HQ_CITY, hqOffice.size, getRound2ChemJobs(hqOffice.size));
                        return `Chemical staffed in ${C.HQ_CITY}`;
                    }
                }
                if (!suppressOfficeGrowth && hqOffice.size < chemHQTargetOffice) {
                    const increase = chemHQTargetOffice - hqOffice.size;
                    const cost = c.getOfficeSizeUpgradeCost(C.DIV_CHEM, C.HQ_CITY, increase);
                    const additionalEmployees = Math.max(0, chemHQTargetOffice - Number(hqOffice.numEmployees ?? 0));
                    const additionalMoraleOffices = getMoraleOfficeDelta(Number(hqOffice.numEmployees ?? 0), chemHQTargetOffice);
                    if (canSpend(cost, reserve) && canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                        fillOffice(C.DIV_CHEM, C.HQ_CITY, chemHQTargetOffice, chemHQJobs);
                        return `Chemical ${C.HQ_CITY} office -> ${chemHQTargetOffice}`;
                    }
                }
                assignJobs(C.DIV_CHEM, C.HQ_CITY, getRound2ChemJobs(hqOffice.size));
                try {
                    c.sellMaterial(C.DIV_CHEM, C.HQ_CITY, 'Chemicals', 'MAX', 'MP');
                }
                catch { }
            }
            catch { }
            for (const city of supportCities().slice(0, Math.max(0, maxSupportCities))) {
                try {
                    if (!c.getDivision(C.DIV_CHEM).cities.includes(city)) {
                        const supportEmployees = Math.max(0, chemTargetOffice);
                        const moraleOfficeDelta = getMoraleOfficeDelta(0, chemTargetOffice);
                        if (canSpend(9e9, reserve) && canSupportBn3Expansion(supportEmployees, moraleOfficeDelta)) {
                            c.expandCity(C.DIV_CHEM, city);
                            return `Chemical expanded to ${city}`;
                        }
                        continue;
                    }
                    if (!c.hasWarehouse(C.DIV_CHEM, city)) {
                        if (canSpend(5e9, reserve)) {
                            c.purchaseWarehouse(C.DIV_CHEM, city);
                            return `Chemical warehouse purchased in ${city}`;
                        }
                        continue;
                    }
                    const wh = c.getWarehouse(C.DIV_CHEM, city);
                    const chemCityWarehouseTarget = getRound2ChemWarehouseTarget(city);
                    if (wh.level < chemCityWarehouseTarget) {
                        const spendCost = estimateWarehouseUpgradeSpend(C.DIV_CHEM, city);
                        if (canSpend(spendCost, reserve)) {
                            c.upgradeWarehouse(C.DIV_CHEM, city, 1);
                            return `Chemical ${city} warehouse -> ${wh.level + 1}`;
                        }
                    }
                    const off = c.getOffice(C.DIV_CHEM, city);
                    if (off.numEmployees < off.size) {
                        const additionalEmployees = Math.max(0, Number(off.size ?? 0) - Number(off.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(off.numEmployees ?? 0), Number(off.size ?? 0));
                        if (canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                            fillOffice(C.DIV_CHEM, city, chemTargetOffice, getRound2ChemJobs(off.size));
                            return `Chemical staffed in ${city}`;
                        }
                    }
                    if (!suppressOfficeGrowth && off.size < chemTargetOffice) {
                        const increase = chemTargetOffice - off.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_CHEM, city, increase);
                        const additionalEmployees = Math.max(0, chemTargetOffice - Number(off.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(off.numEmployees ?? 0), chemTargetOffice);
                        if (canSpend(cost, reserve) && canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                            fillOffice(C.DIV_CHEM, city, chemTargetOffice, chemJobs);
                            return `Chemical ${city} office -> ${chemTargetOffice}`;
                        }
                    }
                    assignJobs(C.DIV_CHEM, city, getRound2ChemJobs(off.size));
                    try {
                        c.sellMaterial(C.DIV_CHEM, city, 'Chemicals', 'MAX', 'MP');
                    }
                    catch { }
                }
                catch { }
            }
            try {
                const hqOffice = c.getOffice(C.DIV_CHEM, C.HQ_CITY);
                // Use actual office size (not just target) so normalizeJobCountsForOffice
                // assigns all employees if target < actual size the office can't shrink
                // and passing target as targetSize would leave extras unassigned.
                const safeSize = Math.max(hqOffice.size, chemHQTargetOffice);
                tryFillOffice(C.DIV_CHEM, C.HQ_CITY, safeSize, getRound2ChemJobs(safeSize));
            }
            catch {
                tryFillOffice(C.DIV_CHEM, C.HQ_CITY, chemHQTargetOffice, chemHQJobs);
            }
            try {
                c.sellMaterial(C.DIV_CHEM, C.HQ_CITY, 'Chemicals', 'MAX', 'MP');
            }
            catch { }
            return null;
        }
        function tryBn3HighBudgetWilsonSeedStep(reserve) {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_TOBACCO))
                return null;
            try {
                if (c.getHireAdVertCount(C.DIV_TOBACCO) >= (useBn3HighBudgetRound2() ? C.ROUND2_BN3_HIGH_BUDGET_TOB_ADVERT : C.ROUND2_TOB_ADVERT))
                    return null;
                if (c.getUpgradeLevel('Wilson Analytics') >= C.ROUND2_BN3_HIGH_BUDGET_EARLY_WILSON_TARGET)
                    return null;
                const cost = c.getUpgradeLevelCost('Wilson Analytics');
                if (canSpend(cost, reserve)) {
                    c.levelUpgrade('Wilson Analytics');
                    return `Wilson Analytics -> ${c.getUpgradeLevel('Wilson Analytics')}`;
                }
            }
            catch { }
            return null;
        }
        function tryRound2TobaccoStep(reserve, allowSupportCities = false, allowAdvert = true) {
            if (!hasDiv(C.DIV_TOBACCO))
                return null;
            const tobHQTarget = getRound2TobaccoHQTargetSize();
            const tobHQJobs = getRound2TobaccoHQJobs(tobHQTarget);
            const tobSupportTarget = getRound2TobaccoSupportTargetSize();
            const tobSupportJobs = getRound2TobaccoSupportJobs();
            const targetAdvert = useBn3LeanTobRound2()
                ? C.ROUND2_BN3_LEAN_TOB_ADVERT
                : useBn3HighBudgetRound2()
                    ? C.ROUND2_BN3_HIGH_BUDGET_TOB_ADVERT
                    : C.ROUND2_TOB_ADVERT;
            const supportExpandCost = useBn3LeanTobRound2() ? 4e9 : 5e9; // lowered from 9e9: high-budget expansion was permanently blocked because funds never reached the 9b threshold
            const supportWarehouseCost = 5e9;
            const leanSupportPackaging = useBn3LeanTobRound2();
            let holdAdvertForWilson = false;
            if (useBn3HighBudgetRound2() && allowAdvert) {
                try {
                    holdAdvertForWilson =
                        c.getHireAdVertCount(C.DIV_TOBACCO) < targetAdvert &&
                            c.getUpgradeLevel('Wilson Analytics') < C.ROUND2_BN3_HIGH_BUDGET_EARLY_WILSON_TARGET &&
                            canSpend(c.getUpgradeLevelCost('Wilson Analytics'), reserve);
                }
                catch { }
            }
            try {
                const off = c.getOffice(C.DIV_TOBACCO, C.HQ_CITY);
                if (off.size < tobHQTarget) {
                    const increase = tobHQTarget - off.size;
                    const cost = c.getOfficeSizeUpgradeCost(C.DIV_TOBACCO, C.HQ_CITY, increase);
                    const additionalEmployees = Math.max(0, tobHQTarget - Number(off.numEmployees ?? 0));
                    const additionalMoraleOffices = getMoraleOfficeDelta(Number(off.numEmployees ?? 0), tobHQTarget);
                    if (canSpend(cost, reserve) && canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                        fillOffice(C.DIV_TOBACCO, C.HQ_CITY, tobHQTarget, tobHQJobs);
                        return `Tobacco HQ office -> ${tobHQTarget}`;
                    }
                }
                else {
                    assignJobs(C.DIV_TOBACCO, C.HQ_CITY, getRound2TobaccoHQJobs(off.size));
                }
            }
            catch { }
            if (allowAdvert && !holdAdvertForWilson) {
                try {
                    if (c.getHireAdVertCount(C.DIV_TOBACCO) < targetAdvert) {
                        const cost = c.getHireAdVertCost(C.DIV_TOBACCO);
                        if (canSpend(cost, reserve)) {
                            c.hireAdVert(C.DIV_TOBACCO);
                            return `Tobacco advert -> ${c.getHireAdVertCount(C.DIV_TOBACCO)}`;
                        }
                    }
                }
                catch { }
            }
            if (!allowSupportCities)
                return null;
            for (const city of supportCities()) {
                try {
                    if (!c.getDivision(C.DIV_TOBACCO).cities.includes(city))
                        continue;
                    if (c.hasWarehouse(C.DIV_TOBACCO, city))
                        continue;
                    if (canSpend(supportWarehouseCost, reserve)) {
                        c.purchaseWarehouse(C.DIV_TOBACCO, city);
                        return `Tobacco warehouse purchased in ${city}`;
                    }
                    if (leanSupportPackaging)
                        return null;
                    continue;
                }
                catch { }
            }
            for (const city of supportCities()) {
                try {
                    if (!c.getDivision(C.DIV_TOBACCO).cities.includes(city))
                        continue;
                    if (!c.hasWarehouse(C.DIV_TOBACCO, city))
                        continue;
                    const off = c.getOffice(C.DIV_TOBACCO, city);
                    if (off.size < tobSupportTarget) {
                        const nextSupportTarget = useBn3LeanTobRound2() && getTobaccoProductStats().finishedProducts > 0
                            ? getBn3LeanSupportOfficeStepTarget(off.size, tobSupportTarget)
                            : tobSupportTarget;
                        const increase = nextSupportTarget - off.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_TOBACCO, city, increase);
                        const additionalEmployees = Math.max(0, nextSupportTarget - Number(off.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(off.numEmployees ?? 0), nextSupportTarget);
                        if (canSpend(cost, reserve) && canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                            fillOffice(C.DIV_TOBACCO, city, nextSupportTarget, getRound2TobaccoSupportJobsForSize(nextSupportTarget));
                            return `Tobacco ${city} office -> ${nextSupportTarget}`;
                        }
                        continue;
                    }
                    if (off.numEmployees < off.size) {
                        const additionalEmployees = Math.max(0, Number(off.size ?? 0) - Number(off.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(off.numEmployees ?? 0), Number(off.size ?? 0));
                        if (canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                            fillOffice(C.DIV_TOBACCO, city, tobSupportTarget, tobSupportJobs);
                            return `Tobacco staffed in ${city}`;
                        }
                    }
                    assignJobs(C.DIV_TOBACCO, city, tobSupportJobs);
                }
                catch { }
            }
            for (const city of supportCities()) {
                try {
                    if (c.getDivision(C.DIV_TOBACCO).cities.includes(city))
                        continue;
                    if (leanSupportPackaging) {
                        const packageCost = supportExpandCost + supportWarehouseCost;
                        const packageEmployees = Math.max(0, tobSupportTarget);
                        const packageMoraleOffices = getMoraleOfficeDelta(0, tobSupportTarget);
                        if (canSpend(packageCost, reserve) && canSupportBn3Expansion(packageEmployees, packageMoraleOffices)) {
                            c.expandCity(C.DIV_TOBACCO, city);
                            c.purchaseWarehouse(C.DIV_TOBACCO, city);
                            return `Tobacco expanded to ${city} with warehouse`;
                        }
                        continue;
                    }
                    if (canSpend(supportExpandCost, reserve) && canSupportBn3Expansion(tobSupportTarget, getMoraleOfficeDelta(0, tobSupportTarget))) {
                        c.expandCity(C.DIV_TOBACCO, city);
                        return `Tobacco expanded to ${city}`;
                    }
                }
                catch { }
            }
            return null;
        }
        function getBn3ChemBootstrapSavingsHold(reserve, chemSupportCities = 0) {
            if (!useBn3HighBudgetRound2() || chemSupportCities <= 0 || !hasDiv(C.DIV_CHEM))
                return null;
            try {
                const division = c.getDivision(C.DIV_CHEM);
                for (const city of supportCities().slice(0, Math.max(0, chemSupportCities))) {
                    if (!division.cities.includes(city)) {
                        const packageCost = getCorpOfficeInitialCost() + getCorpWarehouseInitialCost();
                        if (!canSpend(packageCost, reserve)) {
                            const funds = c.getCorporation().funds;
                            return `BN3 high-budget Chem buildout hold active - saving for ${city} city+warehouse (${formatMoney(funds)} / ${formatMoney(reserve + packageCost)} including reserve).`;
                        }
                        return null;
                    }
                    if (!c.hasWarehouse(C.DIV_CHEM, city)) {
                        const warehouseCost = getCorpWarehouseInitialCost();
                        if (!canSpend(warehouseCost, reserve)) {
                            const funds = c.getCorporation().funds;
                            return `BN3 high-budget Chem buildout hold active - saving for ${city} warehouse (${formatMoney(funds)} / ${formatMoney(reserve + warehouseCost)} including reserve).`;
                        }
                        return null;
                    }
                }
            }
            catch { }
            return null;
        }
        function tryAggressiveWarmupHQStep(reserve) {
            if (hasDiv(C.DIV_TOBACCO)) {
                try {
                    const off = c.getOffice(C.DIV_TOBACCO, C.HQ_CITY);
                    if (off.size < C.ROUND2_AGGR_TOB_HQ_WARMUP) {
                        const increase = C.ROUND2_AGGR_TOB_HQ_WARMUP - off.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_TOBACCO, C.HQ_CITY, increase);
                        if (canSpend(cost, reserve)) {
                            fillOffice(C.DIV_TOBACCO, C.HQ_CITY, C.ROUND2_AGGR_TOB_HQ_WARMUP, C.ROUND2_AGGR_TOB_HQ_WARMUP_JOBS);
                            return `Tobacco HQ office -> ${C.ROUND2_AGGR_TOB_HQ_WARMUP}`;
                        }
                    }
                }
                catch { }
            }
            if (hasDiv(C.DIV_CHEM)) {
                try {
                    const off = c.getOffice(C.DIV_CHEM, C.HQ_CITY);
                    if (off.size < C.ROUND2_AGGR_CHEM_HQ_WARMUP) {
                        const increase = C.ROUND2_AGGR_CHEM_HQ_WARMUP - off.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_CHEM, C.HQ_CITY, increase);
                        if (canSpend(cost, reserve)) {
                            fillOffice(C.DIV_CHEM, C.HQ_CITY, C.ROUND2_AGGR_CHEM_HQ_WARMUP, getRound2ChemJobs(C.ROUND2_AGGR_CHEM_HQ_WARMUP));
                            return `Chemical HQ office -> ${C.ROUND2_AGGR_CHEM_HQ_WARMUP}`;
                        }
                    }
                }
                catch { }
            }
            return null;
        }
        function isBn3ChemSupportIncomplete(chemSupportCities = supportCities().length) {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_CHEM) || chemSupportCities <= 0)
                return false;
            try {
                const division = c.getDivision(C.DIV_CHEM);
                for (const city of supportCities().slice(0, Math.max(0, chemSupportCities))) {
                    if (!division.cities.includes(city))
                        return true;
                    if (!c.hasWarehouse(C.DIV_CHEM, city))
                        return true;
                }
            }
            catch {
                return false;
            }
            return false;
        }
        function tryRound2DummyStep(bestOffer, stagnantChecks, reserve, allowEarly = false) {
            if (!allowEarly && (bestOffer < C.ROUND2_DUMMY_TRIGGER || stagnantChecks < C.ROUND2_DUMMY_STAGNATION_LIMIT))
                return null;
            const cityCost = supportCities().length * 9e9;
            const warehouseCost = C.CITIES.length * 5e9;
            const dummyCost = expandIndustryCost('Restaurant') + cityCost + warehouseCost;
            const floor = opts['aggressive-round2'] ? Math.max(15e9, reserve * 0.35) : Math.max(25e9, reserve * 0.5);
            if (!canSpend(dummyCost, floor))
                return null;
            try {
                for (let i = 1; i <= 5; i++) {
                    const dName = `Dummy-${i}`;
                    if (c.getCorporation().divisions.includes(dName))
                        continue;
                    c.expandIndustry('Restaurant', dName);
                    for (const city of C.CITIES) {
                        try {
                            c.expandCity(dName, city);
                        }
                        catch { }
                        try {
                            c.purchaseWarehouse(dName, city);
                        }
                        catch { }
                    }
                    return `Created ${dName}`;
                }
            }
            catch { }
            return null;
        }
        function getBn3Round2Reserve() {
            const funds = c.getCorporation().funds;
            if (useBn3HighBudgetRound2()) {
                if (isBn3HighBudgetPostfillUnlocked()) {
                    // Force-spike savings mode: once the offer qualifies, block all purchases
                    // and let cash accumulate to the spike cash target before firing.
                    // When funds reach the target, isBn3HighBudgetForceSpikeReady flips true,
                    // spike becomes operational, and the reserve drops back to normal — at which
                    // point the last upgrades buy through and the debt-fill fires naturally.
                    if (isBn3HighBudgetForceSpikeEligible(latestRound2Offer) &&
                        !isBn3HighBudgetSpikeOperational(latestRound2Offer)) {
                        return R2W.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_CASH_TARGET;
                    }
                    let reserve = Math.max(C.ROUND2_BN3_HIGH_BUDGET_POSTFILL_RESERVE, funds * C.ROUND2_BN3_HIGH_BUDGET_POSTFILL_RESERVE_PCT);
                    if (isBn3HighBudgetBuildoutMode() && !isBn3HighBudgetBuildoutHealthy()) {
                        const rawRecovery = Math.max(C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_RECOVERY_RESERVE, funds * C.ROUND2_BN3_HIGH_BUDGET_BUILDOUT_RECOVERY_RESERVE_PCT);
                        // Cap so the reserve never exceeds 50% of funds.
                        // Without this, a low-funds early buildout ($215M funds) would hit
                        // the $1B recovery floor and block all spending indefinitely.
                        reserve = Math.max(reserve, Math.min(rawRecovery, funds * 0.5));
                    }
                    return reserve;
                }
                return Math.max(C.ROUND2_BN3_HIGH_BUDGET_RESERVE, funds * C.ROUND2_BN3_HIGH_BUDGET_RESERVE_PCT);
            }
            return Math.max(C.ROUND2_BN3_RESERVE, funds * C.ROUND2_BN3_RESERVE_PCT);
        }
        function getBn3HighBudgetMaterialSpendFloor(reserve) {
            if (!useBn3HighBudgetRound2() || !isBn3HighBudgetSpikeOperational(latestRound2Offer)) {
                // Lean-tob spike: once unlocked, allow up to SPIKE_DEBT_MAX in debt.
                // The investment received will far exceed the debt, so this is safe.
                if (useBn3LeanTobRound2() && isLeanTobSpikeUnlocked()) {
                    return -privateLimit(policy,2,c.getInvestmentOffer(),C.ROUND2_BN3_LEAN_TOB_SPIKE_DEBT_MAX);
                }
                return reserve;
            }
            const debtAllowance = privateLimit(policy,2,c.getInvestmentOffer(),C.ROUND2_BN3_HIGH_BUDGET_SPIKE_DEBT_MAX);
            return -debtAllowance;
        }
        function estimateBn3RemainingMaterialSpend() {
            let total = 0;
            const targets = getBn3MaterialTargets();
            for (const city of C.CITIES) {
                total += estimateMaterialTargetSpend(C.DIV_AGRI, city, targets);
            }
            return total;
        }
        function getBn3DynamicDummyExtraBuffer(finance = null) {
            const liveFinance = finance ?? getBn3LateFinanceProfile(latestRound2Offer);
            const remainingMaterialSpend = estimateBn3RemainingMaterialSpend();
            const runwayBuffer = liveFinance.profit > 0
                ? liveFinance.profit * 120
                : liveFinance.expenses * 240;
            const cashPctBuffer = liveFinance.progress < 0.55
                ? liveFinance.funds * 0.06
                : liveFinance.funds * 0.03;
            const extra = clamp(Math.max(2e9, remainingMaterialSpend + runwayBuffer, cashPctBuffer), 2e9, 7e9);
            return extra;
        }
        function getBn3DummySpendFloor(reserve, finance = null) {
            return Math.max(reserve, reserve + getBn3DynamicDummyExtraBuffer(finance));
        }
        function getBn3ValuationCashDragWeight(finance = null) {
            const liveFinance = finance ?? getBn3LateFinanceProfile(latestRound2Offer);
            return clamp(0.25 + liveFinance.progress * 0.35 + (liveFinance.margin < 0.25 ? 0.10 : 0), 0.25, 0.75);
        }
        function isBn3LateValuationSpendReady(bestOffer, materialFilled, stagnantChecks) {
            if (!useBn3ExpandedTobaccoRound2() || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (materialFilled)
                return true;
            return bestOffer >= C.ROUND2_BN3_LATE_VALUATION_TRIGGER &&
                stagnantChecks >= C.ROUND2_BN3_LATE_VALUATION_STAGNATION;
        }
        function isBn3LateThroughputReady() {
            if (!useBn3ExpandedTobaccoRound2() || !hasDiv(C.DIV_TOBACCO))
                return false;
            try {
                if (c.getDivision(C.DIV_TOBACCO).cities.length < C.CITIES.length)
                    return false;
                if (c.getUpgradeLevel('Smart Storage') < R2W.ROUND2_BN3_LATE_POSTFILL_SMART_STORAGE_TARGET)
                    return false;
                if (c.getUpgradeLevel('ABC SalesBots') < R2W.ROUND2_BN3_LATE_SALESBOT_TARGET)
                    return false;
                return true;
            }
            catch {
                return false;
            }
        }
        function shouldUseBn3LatePostdoneBoost(bestOffer, stagnantChecks) {
            if (!useBn3ExpandedTobaccoRound2() || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (!isBn3Round2MaterialFilled())
                return false;
            if (!isBn3LateThroughputReady())
                return false;
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0)
                return false;
            return bestOffer >= C.ROUND2_BN3_LATE_POSTDONE_BOOST_TRIGGER ||
                stagnantChecks >= C.ROUND2_BN3_LATE_POSTDONE_BOOST_STAGNATION;
        }
        function getBn3LateWilsonTarget(bestOffer, stagnantChecks) {
            const targetAdvert = getBn3LateTobaccoAdvertTarget(bestOffer, stagnantChecks);
            let target = shouldUseBn3LatePostdoneBoost(bestOffer, stagnantChecks)
                ? C.ROUND2_BN3_LATE_WILSON_BOOST_TARGET
                : C.ROUND2_BN3_LATE_WILSON_TARGET;
            if (targetAdvert >= 5)
                target = Math.max(target, R2W.ROUND2_BN3_LATE_WILSON_STRETCH_TARGET);
            if (targetAdvert >= 7)
                target = Math.max(target, R2W.ROUND2_BN3_LATE_WILSON_MAX_TARGET);
            return target;
        }
        function getBn3LateTobaccoAdvertTarget(bestOffer, stagnantChecks) {
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0)
                return C.ROUND2_BN3_LEAN_TOB_ADVERT;
            if (!isBn3LateThroughputReady())
                return C.ROUND2_BN3_LATE_TOB_ADVERT_TARGET;
            const version = getHighestTobaccoProductVersion();
            const lateBoost = shouldUseBn3LatePostdoneBoost(bestOffer, stagnantChecks);
            let target = C.ROUND2_BN3_LATE_TOB_ADVERT_TARGET;
            if (version >= 5 &&
                (bestOffer >= C.ROUND2_BN3_LATE_TOB_ADVERT4_TRIGGER ||
                    stagnantChecks >= C.ROUND2_BN3_LATE_TOB_ADVERT4_STAGNATION)) {
                target = 4;
            }
            if (version >= 6 &&
                (bestOffer >= C.ROUND2_BN3_LATE_TOB_ADVERT5_TRIGGER ||
                    stagnantChecks >= C.ROUND2_BN3_LATE_TOB_ADVERT5_STAGNATION)) {
                target = 5;
            }
            if (version >= 7 && lateBoost) {
                target = Math.max(target, C.ROUND2_BN3_LATE_POSTDONE_ADVERT_BOOST_TARGET);
            }
            if (version >= 7 &&
                (bestOffer >= C.ROUND2_BN3_LATE_TOB_ADVERT6_TRIGGER ||
                    stagnantChecks >= C.ROUND2_BN3_LATE_TOB_ADVERT6_STAGNATION)) {
                target = 6;
            }
            if (version >= 8 &&
                (bestOffer >= R2W.ROUND2_BN3_LATE_TOB_ADVERT7_TRIGGER ||
                    stagnantChecks >= R2W.ROUND2_BN3_LATE_TOB_ADVERT7_STAGNATION)) {
                target = 7;
            }
            if (version >= 9 &&
                (bestOffer >= R2W.ROUND2_BN3_LATE_TOB_ADVERT8_TRIGGER ||
                    stagnantChecks >= R2W.ROUND2_BN3_LATE_TOB_ADVERT8_STAGNATION)) {
                target = 8;
            }
            return target;
        }
        function getBn3UnfinishedResearchState() {
            let unfinishedAgriResearch = false;
            let unfinishedTobResearch = false;
            try {
                unfinishedAgriResearch = hasDiv(C.DIV_AGRI) &&
                    C.MAT_RESEARCH.some((research) => !c.hasResearched(C.DIV_AGRI, research));
            }
            catch { }
            try {
                unfinishedTobResearch = hasDiv(C.DIV_TOBACCO) &&
                    C.TOB_RESEARCH.some((research) => !c.hasResearched(C.DIV_TOBACCO, research));
            }
            catch { }
            return {
                unfinishedAgriResearch,
                unfinishedTobResearch,
                any: unfinishedAgriResearch || unfinishedTobResearch,
            };
        }
        function getBn3LateProjectInsightTarget(bestOffer, stagnantChecks) {
            const researchState = getBn3UnfinishedResearchState();
            if (!researchState.any)
                return 0;
            let target = R2W.ROUND2_BN3_LATE_PROJECT_INSIGHT_TARGET;
            try {
                const { finishedProducts } = getTobaccoProductStats();
                if (finishedProducts > 0 || researchState.unfinishedTobResearch) {
                    target = Math.max(target, R2W.ROUND2_BN3_LATE_PROJECT_INSIGHT_POSTDONE_TARGET);
                }
            }
            catch { }
            if (researchState.unfinishedAgriResearch &&
                researchState.unfinishedTobResearch &&
                (bestOffer >= R2W.ROUND2_BN3_LATE_PROJECT_INSIGHT_STRETCH_TRIGGER ||
                    stagnantChecks >= R2W.ROUND2_BN3_LATE_PROJECT_INSIGHT_STRETCH_STAGNATION)) {
                target = Math.max(target, R2W.ROUND2_BN3_LATE_PROJECT_INSIGHT_STRETCH_TARGET);
            }
            return target;
        }
        function getBn3LateEmployeeUpgradeTarget(bestOffer, stagnantChecks) {
            let target = C.ROUND2_BN3_LATE_EMPLOYEE_UPGRADE_TARGET;
            try {
                const { finishedProducts } = getTobaccoProductStats();
                if (finishedProducts > 0) {
                    target = Math.max(target, R2W.ROUND2_BN3_LATE_EMPLOYEE_UPGRADE_POSTDONE_TARGET);
                }
                if (finishedProducts > 0 &&
                    (bestOffer >= R2W.ROUND2_BN3_LATE_EMPLOYEE_UPGRADE_STRETCH_TRIGGER ||
                        stagnantChecks >= R2W.ROUND2_BN3_LATE_EMPLOYEE_UPGRADE_STRETCH_STAGNATION)) {
                    target = Math.max(target, R2W.ROUND2_BN3_LATE_EMPLOYEE_UPGRADE_STRETCH_TARGET);
                }
            }
            catch { }
            return target;
        }
        function isBn3Round2OfficeBuiltOut() {
            for (const city of C.CITIES) {
                try {
                    const off = c.getOffice(C.DIV_AGRI, city);
                    if (off.size < C.ROUND2_CLASSIC_AGRI_OFFICE || off.numEmployees < off.size)
                        return false;
                }
                catch {
                    return false;
                }
            }
            return true;
        }
        function isBn3Round2UpgradeBuiltOut() {
            return ['Smart Factories', 'Smart Storage'].every((upg) => {
                try {
                    return c.getUpgradeLevel(upg) >= C.ROUND2_BN3_SMART_TARGET;
                }
                catch {
                    return false;
                }
            });
        }
        function isBn3Round2WarehouseBuiltOut() {
            for (const city of C.CITIES) {
                try {
                    if (c.getWarehouse(C.DIV_AGRI, city).level < C.ROUND2_CLASSIC_AGRI_WAREHOUSE)
                        return false;
                }
                catch {
                    return false;
                }
            }
            return true;
        }
        function isBn3Round2MaterialFilled() {
            return isBn3Round2MaterialTargetSetFilled(getBn3MaterialTargets());
        }
        function isBn3PragmaticAcceptReady() {
            if (!useBn3Round2() || !useBn3LeanTobRound2())
                return false;
            if (!isBn3Round2MaterialFilled())
                return false;
            if (!isBn3LateThroughputReady())
                return false;
            if (getHighestTobaccoProductVersion() < 5)
                return false;
            try {
                const { finishedProducts } = getTobaccoProductStats();
                const requiredAdvert = finishedProducts > 0
                    ? C.ROUND2_BN3_LATE_TOB_ADVERT_TARGET
                    : C.ROUND2_BN3_LEAN_TOB_ADVERT;
                if (c.getUpgradeLevel('Wilson Analytics') < C.ROUND2_BN3_LATE_WILSON_TARGET)
                    return false;
                if (c.getHireAdVertCount(C.DIV_TOBACCO) < requiredAdvert)
                    return false;
            }
            catch {
                return false;
            }
            return true;
        }
        function getBn3Round2AcceptReason(offerFunds, bestOffer, stagnantChecks, floorChecks = 0) {
            if (!useBn3SoftAccept())
                return null;
            if (!useBn3Round2())
                return null;
            if (useBn3HighBudgetRound2())
                return null;
            if (!isBn3Round2MaterialFilled())
                return null;
            if (!isBn3PragmaticAcceptReady())
                return null;
            if (bestOffer >= C.ROUND2_BN3_PRAGMATIC_ACCEPT &&
                stagnantChecks >= C.ROUND2_BN3_PRAGMATIC_ACCEPT_NEAR_BEST_STAGNATION &&
                offerFunds >= bestOffer * C.ROUND2_BN3_PRAGMATIC_ACCEPT_NEAR_BEST_RATIO) {
                return 'pragmatic plateau';
            }
            if (bestOffer >= C.ROUND2_BN3_PRAGMATIC_ACCEPT_FLOOR &&
                floorChecks >= C.ROUND2_BN3_PRAGMATIC_ACCEPT_FLOOR_HOLD_CHECKS &&
                stagnantChecks >= C.ROUND2_BN3_PRAGMATIC_ACCEPT_DECAY_STAGNATION &&
                offerFunds >= bestOffer * C.ROUND2_BN3_PRAGMATIC_ACCEPT_DECAY_RATIO) {
                return 'pragmatic fallback';
            }
            return null;
        }
        function tryBn3Round2OfficeStep(reserve) {
            const targetOffice = getRound2AgriOfficeTarget();
            for (const city of C.CITIES) {
                try {
                    const off = c.getOffice(C.DIV_AGRI, city);
                    if (off.size < targetOffice) {
                        const increase = targetOffice - off.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_AGRI, city, increase);
                        if (canSpend(cost, reserve)) {
                            fillOffice(C.DIV_AGRI, city, targetOffice, getRound2AgriJobs(targetOffice));
                            return `Agriculture ${city} office -> ${targetOffice}`;
                        }
                    }
                    if (off.numEmployees < off.size) {
                        fillOffice(C.DIV_AGRI, city, off.size, getRound2AgriJobs(off.size));
                        return `Agriculture staffed in ${city}`;
                    }
                }
                catch { }
            }
            return null;
        }
        function tryBn3Round2UpgradeStep(reserve) {
            if (shouldDeferBn3HighBudgetGenericUpgradesForChem())
                return null;
            for (const upg of ['Smart Factories', 'Smart Storage']) {
                try {
                    if (c.getUpgradeLevel(upg) >= C.ROUND2_BN3_SMART_TARGET)
                        continue;
                    const cost = c.getUpgradeLevelCost(upg);
                    if (canSpend(cost, reserve)) {
                        c.levelUpgrade(upg);
                        return `${upg} -> ${c.getUpgradeLevel(upg)}`;
                    }
                }
                catch { }
            }
            return null;
        }
        function tryBn3Round2WarehouseStep(reserve) {
            const candidates = [];
            for (const city of C.CITIES) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    if (wh.level < C.ROUND2_CLASSIC_AGRI_WAREHOUSE)
                        candidates.push({ city, level: wh.level });
                }
                catch { }
            }
            candidates.sort((a, b) => a.level - b.level || a.city.localeCompare(b.city));
            for (const { city } of candidates) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    const cost = c.getUpgradeWarehouseCost(C.DIV_AGRI, city, 1);
                    if (canSpend(cost, reserve)) {
                        c.upgradeWarehouse(C.DIV_AGRI, city, 1);
                        return `Agriculture ${city} warehouse -> ${wh.level + 1}`;
                    }
                }
                catch { }
            }
            return null;
        }
        function runBn3Round2BootstrapBatch(reserve, bestOffer, stagnantChecks, materialFilled = false, maxActions = 32) {
            const actions = [];
            const actionLimit = Math.min(maxActions, getBn3HighBudgetBootstrapActionLimit(bestOffer));
            for (let i = 0; i < actionLimit; i++) {
                const { highestProgress, finishedProducts } = getTobaccoProductStats();
                const agriPressure = materialFilled ? getBn3AgriPressureSnapshot() : null;
                const buildoutMode = isBn3HighBudgetBuildoutMode();
                const buildoutHealthy = isBn3HighBudgetBuildoutHealthy(bestOffer);
                const pressureHeadroomAction = agriPressure?.moderate
                    ? (tryBn3Round2PressureWarehouseStep(reserve, true) ??
                        tryBn3Round2PostfillStorageStep(reserve, true))
                    : null;
                const preFinishTobSupportReady = highestProgress >= C.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_PROGRESS &&
                    bestOffer >= C.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_TRIGGER;
                const sustainablePostdoneSupportReady = finishedProducts > 0 &&
                    buildoutHealthy;
                const allowTobSupport = finishedProducts > 0 && (sustainablePostdoneSupportReady ||
                    preFinishTobSupportReady ||
                    (buildoutMode && buildoutHealthy));
                const preFinishChemSupportReady = highestProgress >= C.ROUND2_BN3_HIGH_BUDGET_CHEM_SUPPORT_PROGRESS &&
                    bestOffer >= C.ROUND2_BN3_HIGH_BUDGET_CHEM_SUPPORT_TRIGGER;
                const fullChemSupportReady = sustainablePostdoneSupportReady ||
                    (highestProgress >= C.ROUND2_BN3_HIGH_BUDGET_FULL_SUPPORT_PROGRESS &&
                        bestOffer >= C.ROUND2_BN3_HIGH_BUDGET_FULL_SUPPORT_TRIGGER);
                const pressureChemSupportReady = Boolean(agriPressure?.moderate);
                const pressureFullChemSupportReady = Boolean(agriPressure?.severe);
                const chemCitiesIncomplete = isBn3ChemSupportIncomplete(supportCities().length);
                const chemSupportCities = chemCitiesIncomplete && (finishedProducts > 0 || materialFilled || agriPressure?.moderate || agriPressure?.severe)
                    ? supportCities().length
                    : fullChemSupportReady || pressureFullChemSupportReady
                        ? supportCities().length
                        : (preFinishChemSupportReady || pressureChemSupportReady)
                            ? C.ROUND2_CHEM_BOOTSTRAP_SUPPORT_CITIES
                            : (buildoutMode && buildoutHealthy)
                                ? supportCities().length
                                : 0;
                const chemSavingsHold = getBn3ChemBootstrapSavingsHold(reserve, chemSupportCities);
                const action = chemSavingsHold
                    ? (tryAggressiveWarmupHQStep(reserve) ??
                        pressureHeadroomAction ??
                        tryBn3HighBudgetPriorityStep(reserve, highestProgress, finishedProducts, agriPressure, false, 0, true) ??
                        tryBn3HighBudgetPriorityStep(reserve, highestProgress, finishedProducts, agriPressure, allowTobSupport, chemSupportCities, false))
                    : (tryAggressiveWarmupHQStep(reserve) ??
                        pressureHeadroomAction ??
                        tryBn3HighBudgetPriorityStep(reserve, highestProgress, finishedProducts, agriPressure, false, 0, true) ??
                        tryBn3HighBudgetWilsonSeedStep(reserve) ??
                        tryBn3Round2OfficeStep(reserve) ??
                        tryBn3Round2WarehouseStep(reserve) ??
                        tryBn3HighBudgetPriorityStep(reserve, highestProgress, finishedProducts, agriPressure, allowTobSupport, chemSupportCities, false) ??
                        tryBn3Round2UpgradeStep(reserve));
                if (!action && chemSavingsHold) {
                    noteBn3Gate('high-budget-chem-buildout-hold', chemSavingsHold);
                    break;
                }
                if (!action)
                    break;
                actions.push(action);
            }
            return actions;
        }
        async function tryBn3Round2MaterialStep(reserve) {
            const targets = getBn3MaterialTargets();
            const targetProfile = getBn3MaterialTargetProfileLabel();
            const pending = [];
            const availableFunds = Number(c.getCorporation().funds ?? 0);
            const materialFloor = getBn3HighBudgetMaterialSpendFloor(reserve);
            for (const city of C.CITIES) {
                try {
                    let needsFill = false;
                    for (const [mat, target] of Object.entries(targets)) {
                        if ((c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0) + 0.5 < target) {
                            needsFill = true;
                            break;
                        }
                    }
                    if (!needsFill)
                        continue;
                    const cost = estimateMaterialTargetSpend(C.DIV_AGRI, city, targets);
                    if (!Number.isFinite(cost) || cost <= 0)
                        continue;
                    pending.push({ city, cost });
                }
                catch { }
            }
            if (pending.length <= 0)
                return null;
            pending.sort((a, b) => a.cost - b.cost || a.city.localeCompare(b.city));
            const selected = [];
            let spend = 0;
            for (const entry of pending) {
                if (availableFunds - (spend + entry.cost) < materialFloor)
                    continue;
                selected.push(entry);
                spend += entry.cost;
            }
            if (selected.length <= 0)
                return null;
            const selectedCities = selected.map((entry) => entry.city);
            for (const city of selectedCities) {
                stopRound1AgriSupply([city]);
                stopChemicalWaterSupply([city]);
                for (const [mat, target] of Object.entries(targets)) {
                    try {
                        const stored = c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0;
                        const needed = Math.max(0, target - stored);
                        c.buyMaterial(C.DIV_AGRI, city, mat, needed > 0.5 ? needed / C.CYCLE_SECS : 0);
                    }
                    catch { }
                }
            }
            try {
                await waitForFreshPurchasePass();
            }
            finally {
                for (const city of selectedCities) {
                    for (const mat of Object.keys(targets)) {
                        try {
                            c.buyMaterial(C.DIV_AGRI, city, mat, 0);
                        }
                        catch { }
                    }
                }
                maintainPreRound2SupplyState(selectedCities);
            }
            const targetLabel = targetProfile === 'late-spike'
                ? 'BN3 late-spike targets'
                : useBn3HeadroomFill()
                    ? 'BN3 headroom targets'
                    : 'BN3 targets';
            return selected.length === 1
                ? `Agriculture ${selected[0].city} materials -> ${targetLabel}`
                : `Agriculture materials -> ${targetLabel} (${selected.length} cities, ${formatMoney(spend)})`;
        }
        function getRound1PrepStatus() {
            const smartStorageTarget = getRound1SmartStorageTarget();
            const advertTarget = getRound1AdvertTarget();
            const warehouseTarget = getRound1WarehouseTarget();
            let smartStorageCurrent = 0;
            let advertCurrent = 0;
            let warehouseMin = Infinity;
            const missingWarehouseCities = [];
            try {
                smartStorageCurrent = Number(c.getUpgradeLevel('Smart Storage') ?? 0);
            }
            catch { }
            try {
                advertCurrent = Number(c.getHireAdVertCount(C.DIV_AGRI) ?? 0);
            }
            catch { }
            for (const city of C.CITIES) {
                try {
                    const level = Number(c.getWarehouse(C.DIV_AGRI, city).level ?? 0);
                    warehouseMin = Math.min(warehouseMin, level);
                    if (level < warehouseTarget)
                        missingWarehouseCities.push(`${city}:${level}/${warehouseTarget}`);
                }
                catch {
                    warehouseMin = 0;
                    missingWarehouseCities.push(`${city}:0/${warehouseTarget}`);
                }
            }
            if (!Number.isFinite(warehouseMin))
                warehouseMin = 0;
            const missing = [];
            if (smartStorageCurrent < smartStorageTarget)
                missing.push(`SS ${smartStorageCurrent}/${smartStorageTarget}`);
            if (advertCurrent < advertTarget)
                missing.push(`AdVert ${advertCurrent}/${advertTarget}`);
            if (warehouseMin < warehouseTarget) {
                const cityPreview = missingWarehouseCities.slice(0, 2).join(', ');
                missing.push(`Warehouses ${warehouseMin}/${warehouseTarget}` +
                    (cityPreview ? ` (${cityPreview}${missingWarehouseCities.length > 2 ? ', ...' : ''})` : ''));
            }
            return {
                complete: missing.length === 0,
                smartStorageCurrent,
                smartStorageTarget,
                advertCurrent,
                advertTarget,
                warehouseMin,
                warehouseTarget,
                missing,
            };
        }
        async function tryBn3Round2RealEstatePush(reserve) {
            const reSize = C.AGRI_SIZES[C.AGRI_MATS.indexOf('Real Estate')];
            if (!Number.isFinite(reSize) || reSize <= 0)
                return null;
            for (const city of C.CITIES) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    const targetUsage = wh.size * C.ROUND2_BN3_RE_PUSH_USAGE_PCT;
                    const freeHeadroom = Math.max(0, targetUsage - wh.sizeUsed);
                    if (freeHeadroom < reSize)
                        continue;
                    const price = getMaterialBuyPrice(C.DIV_AGRI, city, 'Real Estate');
                    if (!Number.isFinite(price) || price <= 0)
                        continue;
                    const budget = Math.max(0, c.getCorporation().funds - reserve);
                    const affordable = Math.floor(budget / price);
                    const spaceLimited = Math.floor(freeHeadroom / reSize);
                    const needed = Math.min(affordable, spaceLimited);
                    if (!Number.isFinite(needed) || needed <= 0)
                        continue;
                    if (needed * price < C.ROUND2_BN3_RE_PUSH_MIN_SPEND)
                        continue;
                    await waitUntilNotPurchase();
                    c.buyMaterial(C.DIV_AGRI, city, 'Real Estate', needed / C.CYCLE_SECS);
                    try {
                        await waitForFreshPurchasePass();
                    }
                    finally {
                        try {
                            c.buyMaterial(C.DIV_AGRI, city, 'Real Estate', 0);
                        }
                        catch { }
                    }
                    return `Agriculture ${city} extra Real Estate push`;
                }
                catch { }
            }
            return null;
        }
        function tryBn3DummyExpansion(floor, maxDummies = Math.min(C.ROUND2_BN3_DUMMY_MAX,Math.max(0,policy.divisions-3))) {
            for (let i = 1; i <= maxDummies; i++) {
                const dName = `Dummy-${i}`;
                if (c.getCorporation().divisions.includes(dName))
                    continue;
                const startCost = expandIndustryCost('Restaurant');
                if (!canSpend(startCost, floor))
                    return null;
                try {
                    c.expandIndustry('Restaurant', dName);
                    return `${dName} launched`;
                }
                catch {
                    return null;
                }
            }
            return null;
        }
        function tryBn3Round2DummyStep(reserve, bestOffer, materialFilled) {
            if (!useBn3Round2Dummy())
                return null;
            if (!materialFilled && bestOffer < C.ROUND2_BN3_DUMMY_TRIGGER)
                return null;
            return tryBn3DummyExpansion(getBn3DummySpendFloor(reserve));
        }
        function scaleJobPlanToSize(jobCounts, targetSize, order = ['eng', 'mgmt', 'biz', 'ops', 'rnd']) {
            const roles = ['ops', 'eng', 'biz', 'mgmt', 'rnd'];
            const base = Object.fromEntries(roles.map((role) => [role, Math.max(0, Number(jobCounts?.[role] ?? 0))]));
            if (targetSize <= 0)
                return Object.fromEntries(roles.map((role) => [role, 0]));
            const total = sumJobCounts(base);
            if (total <= 0)
                return fillJobRemainder({}, targetSize, order);
            if (total === targetSize)
                return base;
            if (total < targetSize)
                return fillJobRemainder(base, targetSize, order);
            const scaled = {};
            let assigned = 0;
            const fractions = [];
            for (const role of roles) {
                const raw = (base[role] * targetSize) / total;
                scaled[role] = Math.floor(raw);
                assigned += scaled[role];
                fractions.push({ role, frac: raw - scaled[role], pref: Math.max(0, order.indexOf(role)) });
            }
            fractions.sort((a, b) => b.frac - a.frac || a.pref - b.pref || a.role.localeCompare(b.role));
            let remaining = targetSize - assigned;
            for (const item of fractions) {
                if (remaining <= 0)
                    break;
                scaled[item.role] += 1;
                remaining--;
            }
            return scaled;
        }
        function getBn3UpgradeMultiplierEstimate(name, level) {
            switch (name) {
                case 'Smart Factories': return 1 + level * 0.03;
                case 'Smart Storage': return 1 + level * 0.10;
                case 'Wilson Analytics': return 1 + level * 0.005;
                case 'ABC SalesBots': return 1 + level * 0.01;
                case 'Project Insight': return 1 + level * 0.05;
                case 'FocusWires':
                case 'Neural Accelerators':
                case 'Speech Processor Implants':
                case 'Nuoptimal Nootropic Injector Implants':
                    return 1 + level * 0.10;
                default:
                    return 1;
            }
        }
        function estimateOfficeProductivityFromJobs(opProd, engProd, mgmtProd, forProduct = false) {
            const total = opProd + engProd + mgmtProd;
            if (total <= 0)
                return 0;
            const mgmtFactor = 1 + mgmtProd / (1.2 * total);
            const prod = (Math.pow(Math.max(0, opProd), 0.4) + Math.pow(Math.max(0, engProd), 0.3)) * mgmtFactor;
            return (forProduct ? 0.5 : 1) * 0.05 * prod;
        }
        function estimateProductDevelopmentScore(opProd, engProd, mgmtProd) {
            const total = opProd + engProd + mgmtProd;
            if (total <= 0)
                return 0;
            const mgmtFactor = 1 + mgmtProd / (1.2 * total);
            return (Math.pow(Math.max(0, engProd), 0.34) + Math.pow(Math.max(0, opProd), 0.2)) * mgmtFactor;
        }
        function estimateBusinessFactorFromProduction(bizProd) {
            return Math.pow(Math.max(1, 1 + bizProd), 0.26);
        }
        function getDivisionRolePerHeadFallback(div, roleKey, excludeCity = null) {
            try {
                let totalProd = 0;
                let totalWorkers = 0;
                for (const city of c.getDivision(div).cities ?? []) {
                    if (city === excludeCity)
                        continue;
                    if (div === C.DIV_TOBACCO && city !== C.HQ_CITY) {
                        try {
                            if (!c.hasWarehouse(div, city))
                                continue;
                        }
                        catch {
                            continue;
                        }
                    }
                    try {
                        const office = c.getOffice(div, city);
                        const jobs = office.employeeJobs ?? {};
                        const prod = office.employeeProductionByJob ?? {};
                        const count = Number(jobs[C.JOBS[roleKey]] ?? 0);
                        const amount = Number(prod[C.JOBS[roleKey]] ?? 0);
                        if (count > 0 && amount > 0) {
                            totalWorkers += count;
                            totalProd += amount;
                        }
                    }
                    catch { }
                }
                return totalWorkers > 0 ? totalProd / totalWorkers : 0;
            }
            catch {
                return 0;
            }
        }
        function getProjectedRoleProduction(div, city, office, roleKey, targetCount, gains = null) {
            if (targetCount <= 0)
                return 0;
            const jobs = office?.employeeJobs ?? {};
            const prod = office?.employeeProductionByJob ?? {};
            const currentCount = Number(jobs[C.JOBS[roleKey]] ?? 0);
            const currentProd = Number(prod[C.JOBS[roleKey]] ?? 0);
            let perHead = currentCount > 0 && currentProd > 0 ? currentProd / currentCount : 0;
            if (perHead <= 0)
                perHead = getDivisionRolePerHeadFallback(div, roleKey, city);
            if (perHead <= 0 && office) {
                const totalProd = Number(prod.total ?? 0);
                const numEmployees = Number(office.numEmployees ?? 0);
                if (totalProd > 0 && numEmployees > 0)
                    perHead = totalProd / numEmployees / 2;
            }
            if (perHead <= 0)
                perHead = 1;
            return targetCount * perHead * (1 + Number(gains?.[roleKey] ?? 0));
        }
        function getProjectedTobaccoOfficeScores(city, targetSize, targetJobs) {
            let office = null;
            try {
                office = c.getOffice(C.DIV_TOBACCO, city);
            }
            catch { }
            const jobs = targetJobs ?? (city === C.HQ_CITY ? getRound2TobaccoHQJobs(targetSize) : getRound2TobaccoSupportJobsForSize(targetSize));
            const opProd = getProjectedRoleProduction(C.DIV_TOBACCO, city, office, 'ops', Number(jobs.ops ?? 0));
            const engProd = getProjectedRoleProduction(C.DIV_TOBACCO, city, office, 'eng', Number(jobs.eng ?? 0));
            const bizProd = getProjectedRoleProduction(C.DIV_TOBACCO, city, office, 'biz', Number(jobs.biz ?? 0));
            const mgmtProd = getProjectedRoleProduction(C.DIV_TOBACCO, city, office, 'mgmt', Number(jobs.mgmt ?? 0));
            const finishedScore = estimateOfficeProductivityFromJobs(opProd, engProd, mgmtProd, true) * estimateBusinessFactorFromProduction(bizProd);
            const devScore = estimateProductDevelopmentScore(opProd, engProd, mgmtProd);
            return { opProd, engProd, bizProd, mgmtProd, finishedScore, devScore };
        }
        function getCurrentTobaccoOfficeScores() {
            const perCity = {};
            let total = 0;
            try {
                if (!hasDiv(C.DIV_TOBACCO))
                    return { total: 0, perCity };
                const hasDev = hasActiveTobaccoDevelopment();
                for (const city of c.getDivision(C.DIV_TOBACCO).cities ?? []) {
                    let office = null;
                    try {
                        office = c.getOffice(C.DIV_TOBACCO, city);
                    }
                    catch { }
                    if (!office)
                        continue;
                    const prod = office.employeeProductionByJob ?? {};
                    const opProd = Number(prod[C.JOBS.ops] ?? 0);
                    const engProd = Number(prod[C.JOBS.eng] ?? 0);
                    const bizProd = Number(prod[C.JOBS.biz] ?? 0);
                    const mgmtProd = Number(prod[C.JOBS.mgmt] ?? 0);
                    const hasWarehouse = city === C.HQ_CITY || safeHasWarehouse(C.DIV_TOBACCO, city);
                    const finishedScore = hasWarehouse
                        ? estimateOfficeProductivityFromJobs(opProd, engProd, mgmtProd, true) * estimateBusinessFactorFromProduction(bizProd)
                        : 0;
                    const devScore = city === C.HQ_CITY && hasDev
                        ? estimateProductDevelopmentScore(opProd, engProd, mgmtProd) * C.ROUND2_BN3_TOB_DEV_VALUE_WEIGHT
                        : 0;
                    const value = finishedScore + devScore;
                    perCity[city] = { finishedScore, devScore, value };
                    total += value;
                }
                return { total, perCity };
            }
            catch {
                return { total, perCity };
            }
        }
        function safeHasWarehouse(div, city) {
            try {
                return c.hasWarehouse(div, city);
            }
            catch {
                return false;
            }
        }
        function getRound2TobaccoSupportJobsForSize(size) {
            // High-budget path: the formula already produces exact counts for any size 
            // pass size directly instead of scaling a fixed-size template.
            if (useBn3HighBudgetRound2())
                return getRound2TobaccoSupportJobs(size);
            const { finishedProducts } = getTobaccoProductStats();
            let hasTA2 = false;
            try {
                hasTA2 = c.hasResearched(C.DIV_TOBACCO, 'Market-TA.II');
            }
            catch { }
            // Pre-v1: fill extras into R&D first, then eng/ops to ensure some throughput capability.
            // Post-v1 (or TA.II): fill extras into production roles; R&D last.
            const fillOrder = (hasTA2 || finishedProducts > 0)
                ? ['eng', 'ops', 'mgmt', 'biz', 'rnd']
                : ['rnd', 'eng', 'ops', 'mgmt'];
            return scaleJobPlanToSize(getRound2TobaccoSupportJobs(), size, fillOrder);
        }
        function getBn3LeanSupportOfficeStepTarget(currentSize, targetSize) {
            const current = Math.max(0, Number(currentSize ?? 0));
            const target = Math.max(current, Number(targetSize ?? current));
            return Math.min(target, Math.max(current + 3, 3));
        }
        function getBn3LateFinanceProfile(bestOffer) {
            const cycle = getStableCorpCycleStats();
            const revenue = Math.max(0, Number(cycle.revenue ?? 0));
            const expenses = Math.max(0, Number(cycle.expenses ?? 0));
            const profit = revenue - expenses;
            const margin = revenue > 0 ? profit / revenue : (profit > 0 ? 1 : 0);
            return {
                funds: Math.max(0, Number(c.getCorporation().funds ?? 0)),
                revenue,
                expenses,
                profit,
                margin,
                progress: clamp(Number(bestOffer ?? 0) / (useBn3Hard5tGoal() ? C.MIN_ROUND2 : offerGoal(policy,2,C.MIN_ROUND2)), 0, 1.25),
            };
        }
        function calculateBn3AdvertisingSalesFactor(awareness, popularity, advertisingFactor = C.ROUND2_BN3_TOB_ADVERTISING_FACTOR) {
            const safeAwareness = Math.max(0, awareness);
            const safePopularity = Math.max(0, popularity);
            const awarenessFac = Math.pow(safeAwareness + 1, advertisingFactor);
            const popularityFac = Math.pow(safePopularity + 1, advertisingFactor);
            const ratioFac = safeAwareness <= 0 ? 0.01 : Math.max((safePopularity + 0.001) / safeAwareness, 0.01);
            return Math.pow(awarenessFac * popularityFac * ratioFac, 0.85);
        }
        function simulateBn3NextTobaccoAdvertFactor(wilsonLevelOffset = 0, popularityRoll = 1.01) {
            if (!hasDiv(C.DIV_TOBACCO))
                return 0;
            try {
                const division = c.getDivision(C.DIV_TOBACCO);
                const currentWilson = c.getUpgradeLevel('Wilson Analytics');
                const advMult = getBn3UpgradeMultiplierEstimate('Wilson Analytics', currentWilson + wilsonLevelOffset);
                const nextAwareness = (Number(division.awareness ?? 0) + 3 * advMult) * (1.005 * advMult);
                const nextPopularity = (Number(division.popularity ?? 0) + 1 * advMult) * (popularityRoll * advMult);
                return calculateBn3AdvertisingSalesFactor(nextAwareness, nextPopularity);
            }
            catch {
                return 0;
            }
        }
        function getBn3TobaccoValueShare() {
            if (!hasDiv(C.DIV_TOBACCO))
                return 0.03;
            try {
                const cycle = getStableCorpCycleStats();
                const division = c.getDivision(C.DIV_TOBACCO);
                const tobaccoRevenue = Math.max(0, Number(division.lastCycleRevenue ?? 0));
                const tobaccoExpenses = Math.max(0, Number(division.lastCycleExpenses ?? 0));
                const { finishedProducts } = getTobaccoProductStats();
                const corpRevenue = Math.max(0, Number(cycle.revenue ?? 0));
                const corpProfit = Math.max(0, corpRevenue - Math.max(0, Number(cycle.expenses ?? 0)));
                const tobaccoProfit = Math.max(0, tobaccoRevenue - tobaccoExpenses);
                const revenueShare = corpRevenue > 0 ? tobaccoRevenue / corpRevenue : 0;
                const profitShare = corpProfit > 0 ? tobaccoProfit / corpProfit : revenueShare;
                const fallback = finishedProducts <= 0
                    ? 0.03
                    : finishedProducts === 1
                        ? 0.05
                        : 0.07;
                const weightedShare = Math.max(revenueShare, profitShare * 0.9, Math.min(revenueShare, profitShare) * 1.1);
                if (tobaccoRevenue > 0 || tobaccoProfit > 0) {
                    return clamp(Math.max(0.01, weightedShare), 0.01, 0.65);
                }
                return clamp(Math.max(fallback, weightedShare), fallback, 0.65);
            }
            catch {
                return 0.07;
            }
        }
        function getDivisionHeadcount(div, cities = null) {
            let total = 0;
            try {
                const cityList = cities ?? (c.getDivision(div).cities ?? []);
                for (const city of cityList) {
                    try {
                        total += Math.max(0, Number(c.getOffice(div, city).numEmployees ?? 0));
                    }
                    catch { }
                }
            }
            catch { }
            return total;
        }
        function getBn3LateTobaccoHeadcountTargets(bestOffer = 0, stagnantChecks = 0) {
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0) {
                return {
                    hq: Math.max(getRound2TobaccoHQTargetSize(), C.ROUND2_BN3_HIGH_BUDGET_TOB_HQ_FULL),
                    support: Math.max(getRound2TobaccoSupportTargetSize(), C.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_FULL),
                };
            }
            let hq = R2W.ROUND2_BN3_LATE_TOB_HQ_HEADCOUNT_TARGET_BASE;
            let support = R2W.ROUND2_BN3_LATE_TOB_SUPPORT_HEADCOUNT_TARGET_BASE;
            if (bestOffer >= R2W.ROUND2_BN3_LATE_TOB_HEADCOUNT_MID_TRIGGER ||
                stagnantChecks >= R2W.ROUND2_BN3_LATE_TOB_HEADCOUNT_MID_STAGNATION) {
                hq = R2W.ROUND2_BN3_LATE_TOB_HQ_HEADCOUNT_TARGET_MID;
                support = R2W.ROUND2_BN3_LATE_TOB_SUPPORT_HEADCOUNT_TARGET_MID;
            }
            if (bestOffer >= R2W.ROUND2_BN3_LATE_TOB_HEADCOUNT_HIGH_TRIGGER ||
                stagnantChecks >= R2W.ROUND2_BN3_LATE_TOB_HEADCOUNT_HIGH_STAGNATION) {
                hq = R2W.ROUND2_BN3_LATE_TOB_HQ_HEADCOUNT_TARGET_HIGH;
                support = R2W.ROUND2_BN3_LATE_TOB_SUPPORT_HEADCOUNT_TARGET_HIGH;
            }
            return { hq, support };
        }
        function getBn3LateTobaccoHeadcountDeficit(bestOffer = 0, stagnantChecks = 0) {
            const targets = getBn3LateTobaccoHeadcountTargets(bestOffer, stagnantChecks);
            const support = supportCities();
            const hqEmployees = getDivisionHeadcount(C.DIV_TOBACCO, [C.HQ_CITY]);
            const supportEmployees = getDivisionHeadcount(C.DIV_TOBACCO, support);
            const supportTargetTotal = support.length * targets.support;
            return {
                hqTarget: targets.hq,
                supportTarget: targets.support,
                hqEmployees,
                supportEmployees,
                hqDeficit: Math.max(0, targets.hq - hqEmployees),
                supportDeficit: Math.max(0, supportTargetTotal - supportEmployees),
                totalDeficit: Math.max(0, targets.hq - hqEmployees) + Math.max(0, supportTargetTotal - supportEmployees),
            };
        }
        function shouldPrioritizeBn3LateTobaccoExpansion(bestOffer = 0, stagnantChecks = 0) {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_TOBACCO))
                return false;
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0)
                return false;
            const pressure = getBn3AgriPressureSnapshot();
            if (pressure.moderate || pressure.severe)
                return false;
            const deficit = getBn3LateTobaccoHeadcountDeficit(bestOffer, stagnantChecks);
            return deficit.hqDeficit >= 3 || deficit.supportDeficit >= 6 || deficit.totalDeficit >= 9;
        }
        function getBn3LateTobaccoOfficeBias(city, targetSize, bestOffer = 0, stagnantChecks = 0) {
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0)
                return 1;
            const targets = getBn3LateTobaccoHeadcountTargets(bestOffer, stagnantChecks);
            const targetForCity = city === C.HQ_CITY ? targets.hq : targets.support;
            let currentEmployees = 0;
            try {
                const office = c.getOffice(C.DIV_TOBACCO, city);
                currentEmployees = Math.max(0, Number(office.numEmployees ?? office.size ?? 0));
            }
            catch { }
            let bias = city === C.HQ_CITY ? 1.08 : 1.0;
            if (currentEmployees < targetForCity) {
                const deficitRatio = clamp((targetForCity - currentEmployees) / Math.max(targetForCity, 1), 0, 1);
                bias *= city === C.HQ_CITY
                    ? (1.22 + deficitRatio * 0.38)
                    : (1.12 + deficitRatio * 0.28);
                if (targetSize <= targetForCity)
                    bias *= city === C.HQ_CITY ? 1.14 : 1.08;
            }
            else if (targetSize > targetForCity) {
                bias *= city === C.HQ_CITY ? 0.96 : 0.92;
            }
            if (finishedProducts >= 2)
                bias *= city === C.HQ_CITY ? 1.12 : 1.08;
            if (shouldPrioritizeBn3LateTobaccoExpansion(bestOffer, stagnantChecks)) {
                bias *= city === C.HQ_CITY ? 1.18 : 1.12;
            }
            return clamp(bias, 0.92, city === C.HQ_CITY ? 1.85 : 1.55);
        }
        function getBn3LateChemOfficeBias(city, bestOffer = 0, stagnantChecks = 0) {
            const pressure = getBn3AgriPressureSnapshot();
            const agriFlow = getAgriFlowNumbers();
            const chemicalStock = Math.max(0, Number(agriFlow.chemicals ?? 0));
            const chemicalFloor = Math.max(200, Math.max(0, Number(agriFlow.production ?? 0)) * 0.10);
            const { finishedProducts } = getTobaccoProductStats();
            const tobaccoDeficit = getBn3LateTobaccoHeadcountDeficit(bestOffer, stagnantChecks);
            let bias = city === C.HQ_CITY ? 0.70 : 0.48;
            if (chemicalStock < chemicalFloor)
                bias *= 1.18;
            else if (chemicalStock > chemicalFloor * 1.5)
                bias *= 0.88;
            if (pressure.severe)
                bias *= 1.55;
            else if (pressure.moderate)
                bias *= 1.28;
            else
                bias *= 0.90;
            if (finishedProducts >= 2 && tobaccoDeficit.totalDeficit > 0) {
                bias *= city === C.HQ_CITY ? 0.72 : 0.52;
            }
            return clamp(bias, 0.18, pressure.severe ? 1.35 : 1.0);
        }
        function shouldAllowBn3LateChemOfficeGrowth(city, currentSize, bestOffer = 0, stagnantChecks = 0) {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_CHEM))
                return true;
            const pressure = getBn3AgriPressureSnapshot();
            if (pressure.moderate || pressure.severe)
                return true;
            const agriFlow = getAgriFlowNumbers();
            const chemicalFloor = Math.max(200, Math.max(0, Number(agriFlow.production ?? 0)) * 0.10);
            const chemicalStock = Math.max(0, Number(agriFlow.chemicals ?? 0));
            if (chemicalStock < chemicalFloor)
                return true;
            const baselineTarget = city === C.HQ_CITY
                ? getRound2ChemHQTargetOffice()
                : getRound2ChemTargetOffice();
            if (currentSize < baselineTarget)
                return true;
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0)
                return true;
            const supportBaseline = city === C.HQ_CITY
                ? C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_POSTDONE
                : C.ROUND2_BN3_HIGH_BUDGET_CHEM_OFFICE_POSTDONE;
            if (currentSize < supportBaseline)
                return true;
            const tobaccoDeficit = getBn3LateTobaccoHeadcountDeficit(bestOffer, stagnantChecks);
            return tobaccoDeficit.totalDeficit <= 0;
        }
        function simulateBn3TobaccoAdvertFactorAfterPurchases(additionalAdverts = 1, wilsonLevelOffset = 0, popularityRoll = 1.01) {
            if (!hasDiv(C.DIV_TOBACCO))
                return 0;
            try {
                const division = c.getDivision(C.DIV_TOBACCO);
                const currentWilson = c.getUpgradeLevel('Wilson Analytics');
                const advMult = getBn3UpgradeMultiplierEstimate('Wilson Analytics', currentWilson + wilsonLevelOffset);
                let awareness = Number(division.awareness ?? 0);
                let popularity = Number(division.popularity ?? 0);
                const count = Math.max(0, Math.floor(Number(additionalAdverts ?? 0)));
                if (count <= 0)
                    return calculateBn3AdvertisingSalesFactor(awareness, popularity);
                for (let i = 0; i < count; i++) {
                    awareness = (awareness + 3 * advMult) * (1.005 * advMult);
                    popularity = (popularity + 1 * advMult) * (popularityRoll * advMult);
                }
                return calculateBn3AdvertisingSalesFactor(awareness, popularity);
            }
            catch {
                return 0;
            }
        }
        function estimateBn3NextTobaccoAdvertRelativeGain(wilsonLevelOffset = 0) {
            const currentFactor = simulateBn3TobaccoAdvertFactorAfterPurchases(0, wilsonLevelOffset);
            const nextFactor = simulateBn3TobaccoAdvertFactorAfterPurchases(1, wilsonLevelOffset);
            if (currentFactor <= 0)
                return nextFactor > 0 ? 1 : 0;
            return Math.max(0, nextFactor / currentFactor - 1);
        }
        function estimateBn3WilsonRelativeGain(bestOffer, stagnantChecks) {
            if (!hasDiv(C.DIV_TOBACCO))
                return 0;
            try {
                const currentAdvert = c.getHireAdVertCount(C.DIV_TOBACCO);
                const currentWilson = c.getUpgradeLevel('Wilson Analytics');
                const targetWilson = getBn3LateWilsonTarget(bestOffer, stagnantChecks);
                if (currentWilson >= targetWilson)
                    return 0;
                const targetAdvert = getBn3LateTobaccoAdvertTarget(bestOffer, stagnantChecks);
                const plannedAdvertTarget = Math.max(targetAdvert, currentAdvert + Math.max(1, targetWilson - currentWilson));
                const remainingAdverts = Math.max(0, plannedAdvertTarget - currentAdvert);
                if (remainingAdverts <= 0)
                    return 0;
                const currentPlan = simulateBn3TobaccoAdvertFactorAfterPurchases(remainingAdverts, 0);
                const boostedPlan = simulateBn3TobaccoAdvertFactorAfterPurchases(remainingAdverts, 1);
                if (currentPlan <= 0)
                    return boostedPlan > 0 ? getBn3TobaccoValueShare() : 0;
                return Math.max(0, boostedPlan / currentPlan - 1) * getBn3TobaccoValueShare();
            }
            catch {
                return 0;
            }
        }
        function estimateBn3StoredSalesRealization(stored, sell, marginalRelGain) {
            const currentSell = Math.max(0, Number(sell ?? 0));
            const marginalGain = Math.max(0, Number(marginalRelGain ?? 0));
            if (currentSell <= 0 || marginalGain <= 0)
                return 0;
            const availableSellPerSecond = Math.max(0, Number(stored ?? 0)) / C.CYCLE_SECS;
            const extraPossible = Math.max(0, availableSellPerSecond - currentSell);
            const extraFromUpgrade = currentSell * marginalGain;
            if (extraFromUpgrade <= 0)
                return 0;
            return clamp(extraPossible / extraFromUpgrade, 0, 1);
        }
        function estimateBn3SalesBotRelativeGain() {
            try {
                const level = c.getUpgradeLevel('ABC SalesBots');
                const marginalRelGain = 0.01 / getBn3UpgradeMultiplierEstimate('ABC SalesBots', level);
                const agri = getAgriFlowNumbers();
                const tob = getTobaccoFlowNumbers();
                const tobaccoShare = getBn3TobaccoValueShare();
                const agriRealization = estimateBn3StoredSalesRealization(agri.stored, agri.sell, marginalRelGain);
                const tobRealization = estimateBn3StoredSalesRealization(tob.stored, tob.sell, marginalRelGain);
                return marginalRelGain * ((1 - tobaccoShare) * agriRealization + tobaccoShare * tobRealization);
            }
            catch {
                return 0;
            }
        }
        function estimateBn3SmartFactoriesRelativeGain() {
            try {
                const level = c.getUpgradeLevel('Smart Factories');
                const base = 0.03 / getBn3UpgradeMultiplierEstimate('Smart Factories', level);
                const agri = getAgriFlowNumbers();
                const tob = getTobaccoFlowNumbers();
                const agriUtil = agri.production > 0 ? clamp(agri.sell / agri.production, 0.35, 1.0) : 0.5;
                const tobUtil = tob.production > 0 ? clamp(tob.sell / tob.production, 0.35, 1.0) : (tob.stored <= 100 ? 0.8 : 0.45);
                const tobaccoShare = getBn3TobaccoValueShare();
                return base * ((1 - tobaccoShare) * agriUtil + tobaccoShare * tobUtil);
            }
            catch {
                return 0;
            }
        }
        function estimateBn3StorageRelativeGain() {
            try {
                const usage = getAgriWarehouseUsageSummary();
                const { production, sell, stored } = getAgriFlowNumbers();
                const avgPressure = clamp((usage.avg - 0.78) / 0.15, 0, 1.5);
                const peakPressure = clamp((usage.peak - 0.90) / 0.08, 0, 1.5);
                const flowPressure = production > 0 ? clamp((production - sell) / production, 0, 1) : 0;
                const stockPressure = clamp(stored / 125000, 0, 1);
                const pressure = Math.max(avgPressure, peakPressure, flowPressure * 0.8, stockPressure * 0.6);
                if (pressure <= 0)
                    return 0;
                const level = c.getUpgradeLevel('Smart Storage');
                return (0.10 / getBn3UpgradeMultiplierEstimate('Smart Storage', level)) * pressure;
            }
            catch {
                return 0;
            }
        }
        function estimateBn3EmployeeUpgradeRelativeGain(upgrade) {
            const gains = C.ROUND2_BN3_EMPLOYEE_UPGRADE_ROLE_GAINS[upgrade];
            if (!gains)
                return 0;
            try {
                let productionBefore = 0;
                let productionAfter = 0;
                let businessBefore = 0;
                let businessAfter = 0;
                for (const div of c.getCorporation().divisions ?? []) {
                    if (`${div}`.startsWith('Dummy-'))
                        continue;
                    let cities = [];
                    try {
                        cities = c.getDivision(div).cities ?? [];
                    }
                    catch {
                        continue;
                    }
                    for (const city of cities) {
                        try {
                            if (div === C.DIV_TOBACCO && !c.hasWarehouse(div, city))
                                continue;
                        }
                        catch { }
                        try {
                            const office = c.getOffice(div, city);
                            const prod = office.employeeProductionByJob ?? {};
                            const opProd = Number(prod[C.JOBS.ops] ?? 0);
                            const engProd = Number(prod[C.JOBS.eng] ?? 0);
                            const bizProd = Number(prod[C.JOBS.biz] ?? 0);
                            const mgmtProd = Number(prod[C.JOBS.mgmt] ?? 0);
                            const forProduct = div === C.DIV_TOBACCO;
                            productionBefore += estimateOfficeProductivityFromJobs(opProd, engProd, mgmtProd, forProduct);
                            productionAfter += estimateOfficeProductivityFromJobs(opProd * (1 + gains.ops), engProd * (1 + gains.eng), mgmtProd * (1 + gains.mgmt), forProduct);
                            businessBefore += bizProd;
                            businessAfter += bizProd * (1 + gains.biz);
                        }
                        catch { }
                    }
                }
                const prodRel = productionBefore > 0 ? Math.max(0, productionAfter / productionBefore - 1) : 0;
                const bizRel = businessBefore > 0 ? Math.max(0, businessAfter / businessBefore - 1) : 0;
                return prodRel * 0.75 + bizRel * 0.25;
            }
            catch {
                return 0;
            }
        }
        function estimateBn3ProjectInsightRelativeGain() {
            try {
                const researchState = getBn3UnfinishedResearchState();
                if (!researchState.any)
                    return 0;
                const level = c.getUpgradeLevel('Project Insight');
                const base = 0.05 / getBn3UpgradeMultiplierEstimate('Project Insight', level);
                const scopeBias = researchState.unfinishedAgriResearch && researchState.unfinishedTobResearch ? 0.18 : 0.12;
                return base * scopeBias;
            }
            catch {
                return 0;
            }
        }
        function estimateBn3OwRelativeGain(additionalCount) {
            return Math.max(0, Math.pow(C.ROUND2_OW_MULT_BASE, Math.max(0, Number(additionalCount ?? 0))) - 1);
        }
        function estimateBn3DivisionRelativeGain(additionalCount = 1) {
            // Source valuation uses a 1.1^divisions multiplier while private.
            return Math.max(0, Math.pow(1.1, Math.max(0, Number(additionalCount ?? 0))) - 1);
        }
        function estimateBn3DummyCandidate(maxDummies = Math.min(C.ROUND2_BN3_DUMMY_MAX,Math.max(0,policy.divisions-3))) {
            for (let i = 1; i <= maxDummies; i++) {
                const dName = `Dummy-${i}`;
                if (!c.getCorporation().divisions.includes(dName)) {
                    return {
                        label: `${dName} launched`,
                        cost: expandIndustryCost('Restaurant'),
                        relGain: estimateBn3DivisionRelativeGain(1),
                        maxDummies,
                    };
                }
            }
            return null;
        }
        function getBn3PeakStabilizeDummyBypassCandidate(reserve, bestOffer, stagnantChecks) {
            if (!useBn3LeanTobRound2() || !hasDiv(C.DIV_TOBACCO))
                return null;
            if (!isBn3Round2MaterialFilled())
                return null;
            if (bestOffer < C.ROUND2_BN3_PEAK_STABILIZE_DUMMY_TRIGGER)
                return null;
            try {
                // During lean-tob pre-spike, dummy creation is managed exclusively by
                // tryBn3LeanTobPreSpikeDummyStep. Block dynamic-late from interfering.
                const leanTobPreSpikeOwns = useBn3LeanTobRound2() && !isLeanTobSpikeUnlocked();
                const allowSecondDummy = !leanTobPreSpikeOwns && getHighestTobaccoProductVersion() >= 6 &&
                    (bestOffer >= C.ROUND2_BN3_LATE_SECOND_DUMMY_TRIGGER ||
                        stagnantChecks >= C.ROUND2_BN3_LATE_SECOND_DUMMY_STAGNATION ||
                        shouldUseBn3LatePostdoneBoost(bestOffer, stagnantChecks));
                const maxDummies = leanTobPreSpikeOwns ? 0 : (allowSecondDummy ? 2 : 1);
                const dummy = maxDummies > 0 && shouldAllowBn3LateDummyCandidate(bestOffer, stagnantChecks)
                    ? estimateBn3DummyCandidate(maxDummies)
                    : null;
                if (!dummy)
                    return null;
                const finance = getBn3LateFinanceProfile(bestOffer);
                let relGain = dummy.relGain;
                if (!isBn3LateThroughputReady())
                    relGain *= 0.35;
                if (c.getHireAdVertCount(C.DIV_TOBACCO) < getBn3LateTobaccoAdvertTarget(bestOffer, stagnantChecks))
                    relGain *= 0.5;
                const dummyBias = clamp(0.45 + finance.progress * 0.85, 0.45, 1.25) * clamp(finance.margin / 0.35, 0.25, 1.0);
                relGain *= dummyBias;
                const floor = getBn3DummySpendFloor(reserve, finance);
                const candidate = buildBn3DynamicLateCandidate({
                    id: 'dummy',
                    label: dummy.label,
                    cost: dummy.cost,
                    floor,
                    relGain,
                    bestOffer,
                    finance,
                    perform: () => tryBn3DummyExpansion(floor, dummy.maxDummies),
                });
                if (!candidate?.affordable)
                    return null;
                if (candidate.cost > finance.funds * C.ROUND2_BN3_PEAK_STABILIZE_DUMMY_MAX_SPEND_PCT)
                    return null;
                return candidate;
            }
            catch {
                return null;
            }
        }
        function shouldAllowBn3LateDummyCandidate(bestOffer = 0, stagnantChecks = 0) {
            if (!useBn3Round2Dummy() || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (!useBn3HighBudgetRound2())
                return true;
            if (!hasActiveTobaccoDevelopment())
                return false;
            const deficit = getBn3LateTobaccoHeadcountDeficit(bestOffer, stagnantChecks);
            if (deficit.totalDeficit > 0)
                return false;
            if (c.getHireAdVertCount(C.DIV_TOBACCO) < getBn3LateTobaccoAdvertTarget(bestOffer, stagnantChecks))
                return false;
            return true;
        }
        function getBn3DynamicTobaccoHQTarget(bestOffer, stagnantChecks) {
            const { finishedProducts, highestProgress } = getTobaccoProductStats();
            const speedHQPush = highestProgress >= C.ROUND2_BN3_LEAN_TOB_SPEED_HQ_PROGRESS &&
                (bestOffer >= C.ROUND2_BN3_LEAN_TOB_SPEED_HQ_TRIGGER ||
                    stagnantChecks >= C.ROUND2_BN3_LEAN_TOB_SPEED_HQ_STAGNATION);
            const prefillHQPush = bestOffer >= C.ROUND2_BN3_LEAN_TOB_PREFILL_HQ_TRIGGER ||
                stagnantChecks >= C.ROUND2_BN3_LEAN_TOB_PREFILL_HQ_STAGNATION;
            if (finishedProducts > 0) {
                return shouldUseBn3LatePostdoneBoost(bestOffer, stagnantChecks)
                    ? C.ROUND2_BN3_LATE_POSTDONE_HQ_BOOST_OFFICE
                    : C.ROUND2_BN3_LEAN_TOB_POSTDONE_HQ_OFFICE;
            }
            if (speedHQPush)
                return C.ROUND2_BN3_LEAN_TOB_SPEED_HQ_OFFICE;
            if (prefillHQPush)
                return C.ROUND2_BN3_LEAN_TOB_HQ_PUSH_OFFICE;
            return C.ROUND2_BN3_LEAN_TOB_HQ_OFFICE;
        }
        function getBn3DynamicTobaccoSupportTarget(bestOffer, stagnantChecks) {
            const baseTarget = getRound2TobaccoSupportTargetSize();
            const { finishedProducts } = getTobaccoProductStats();
            if (finishedProducts <= 0)
                return baseTarget;
            return shouldUseBn3LatePostdoneBoost(bestOffer, stagnantChecks)
                ? Math.max(baseTarget, C.ROUND2_BN3_LATE_POSTDONE_SUPPORT_BOOST_OFFICE)
                : baseTarget;
        }
        function estimateBn3TobaccoOfficeRelativeGain(city, targetSize, targetJobs = null, bestOffer = 0, stagnantChecks = 0) {
            try {
                const current = getCurrentTobaccoOfficeScores();
                const currentValue = Number(current.perCity?.[city]?.value ?? 0);
                const scores = getProjectedTobaccoOfficeScores(city, targetSize, targetJobs ?? (city === C.HQ_CITY ? getRound2TobaccoHQJobs(targetSize) : getRound2TobaccoSupportJobsForSize(targetSize)));
                const projectedValue = Number(scores.finishedScore ?? 0) +
                    (city === C.HQ_CITY && hasActiveTobaccoDevelopment() ? Number(scores.devScore ?? 0) * C.ROUND2_BN3_TOB_DEV_VALUE_WEIGHT : 0);
                if (projectedValue <= currentValue)
                    return 0;
                const tobaccoBase = Math.max(0.05, current.total);
                const rawGain = getBn3TobaccoValueShare() * Math.max(0, projectedValue - currentValue) / tobaccoBase;
                return rawGain * getBn3LateTobaccoOfficeBias(city, targetSize, bestOffer, stagnantChecks);
            }
            catch {
                return 0;
            }
        }
        function estimateBn3NewTobaccoSupportCityRelativeGain(targetSize = 3, targetJobs = null) {
            try {
                const { finishedProducts } = getTobaccoProductStats();
                if (finishedProducts <= 0)
                    return 0;
                const current = getCurrentTobaccoOfficeScores();
                const projected = getProjectedTobaccoOfficeScores('__new__', targetSize, targetJobs ?? getRound2TobaccoSupportJobsForSize(targetSize));
                const projectedValue = Number(projected.finishedScore ?? 0);
                if (projectedValue <= 0)
                    return 0;
                return getBn3TobaccoValueShare() * projectedValue / Math.max(0.05, current.total);
            }
            catch {
                return 0;
            }
        }
        function getBn3RelativeLift(currentValue, projectedValue) {
            const current = Math.max(0, Number(currentValue ?? 0));
            const projected = Math.max(0, Number(projectedValue ?? 0));
            if (projected <= current)
                return 0;
            if (current <= 0)
                return projected > 0 ? 1 : 0;
            return Math.max(0, projected / current - 1);
        }
        function getDivisionRoleProductivityPerEmployee(div) {
            const roleMap = {
                ops: C.JOBS.ops,
                eng: C.JOBS.eng,
                biz: C.JOBS.biz,
                mgmt: C.JOBS.mgmt,
                rnd: C.JOBS.rnd,
            };
            const totals = { ops: 0, eng: 0, biz: 0, mgmt: 0, rnd: 0 };
            const counts = { ops: 0, eng: 0, biz: 0, mgmt: 0, rnd: 0 };
            try {
                const cities = c.getDivision(div).cities ?? [];
                for (const city of cities) {
                    try {
                        const office = c.getOffice(div, city);
                        const jobs = office.employeeJobs ?? {};
                        const prod = office.employeeProductionByJob ?? {};
                        for (const [role, jobName] of Object.entries(roleMap)) {
                            const jobCount = Math.max(0, Number(jobs[jobName] ?? 0));
                            if (jobCount <= 0)
                                continue;
                            totals[role] += Math.max(0, Number(prod[jobName] ?? 0));
                            counts[role] += jobCount;
                        }
                    }
                    catch { }
                }
            }
            catch { }
            return {
                ops: counts.ops > 0 ? totals.ops / counts.ops : 1,
                eng: counts.eng > 0 ? totals.eng / counts.eng : 1,
                biz: counts.biz > 0 ? totals.biz / counts.biz : 1,
                mgmt: counts.mgmt > 0 ? totals.mgmt / counts.mgmt : 1,
                rnd: counts.rnd > 0 ? totals.rnd / counts.rnd : 1,
            };
        }
        function getProjectedOfficeValueSnapshot(div, city, targetJobs) {
            const averages = getDivisionRoleProductivityPerEmployee(div);
            let currentOp = 0;
            let currentEng = 0;
            let currentBiz = 0;
            let currentMgmt = 0;
            let currentRnd = 0;
            try {
                const office = c.getOffice(div, city);
                const prod = office.employeeProductionByJob ?? {};
                currentOp = Math.max(0, Number(prod[C.JOBS.ops] ?? 0));
                currentEng = Math.max(0, Number(prod[C.JOBS.eng] ?? 0));
                currentBiz = Math.max(0, Number(prod[C.JOBS.biz] ?? 0));
                currentMgmt = Math.max(0, Number(prod[C.JOBS.mgmt] ?? 0));
                currentRnd = Math.max(0, Number(prod[C.JOBS.rnd] ?? 0));
            }
            catch { }
            const projectedOp = averages.ops * Math.max(0, Number(targetJobs.ops ?? 0));
            const projectedEng = averages.eng * Math.max(0, Number(targetJobs.eng ?? 0));
            const projectedBiz = averages.biz * Math.max(0, Number(targetJobs.biz ?? 0));
            const projectedMgmt = averages.mgmt * Math.max(0, Number(targetJobs.mgmt ?? 0));
            const projectedRnd = averages.rnd * Math.max(0, Number(targetJobs.rnd ?? 0));
            const forProduct = div === C.DIV_TOBACCO;
            return {
                currentProdValue: estimateOfficeProductivityFromJobs(currentOp, currentEng, currentMgmt, forProduct),
                projectedProdValue: estimateOfficeProductivityFromJobs(projectedOp, projectedEng, projectedMgmt, forProduct),
                currentBiz,
                projectedBiz,
                currentRnd,
                projectedRnd,
            };
        }
        function estimateBn3AgriOfficeRelativeGain(city, targetSize, targetJobs = null) {
            try {
                const jobs = targetJobs ?? getRound2AgriJobs(targetSize);
                const snapshot = getProjectedOfficeValueSnapshot(C.DIV_AGRI, city, jobs);
                const prodRel = getBn3RelativeLift(snapshot.currentProdValue, snapshot.projectedProdValue);
                const bizRel = getBn3RelativeLift(snapshot.currentBiz, snapshot.projectedBiz);
                const flow = getAgriFlowNumbers();
                const production = Math.max(0, Number(flow.production ?? 0));
                const sell = Math.max(0, Number(flow.sell ?? 0));
                const sellUtil = production > 0 ? clamp(sell / production, 0.35, 1.0) : 0.8;
                const pressure = getBn3AgriPressureSnapshot();
                const productionWeight = pressure.severe ? 0.55 : pressure.moderate ? 0.60 : 0.70;
                const salesWeight = 1 - productionWeight;
                const productionRealization = Math.max(0.45, sellUtil);
                const salesRealization = Math.max(0.55, 2 - sellUtil);
                return Math.max(0, prodRel * productionWeight * productionRealization + bizRel * salesWeight * salesRealization);
            }
            catch {
                return 0;
            }
        }
        function estimateBn3ChemOfficeRelativeGain(city, targetSize, targetJobs = null, bestOffer = 0, stagnantChecks = 0) {
            try {
                const jobs = targetJobs ?? getRound2ChemJobs(targetSize);
                const snapshot = getProjectedOfficeValueSnapshot(C.DIV_CHEM, city, jobs);
                const prodRel = getBn3RelativeLift(snapshot.currentProdValue, snapshot.projectedProdValue);
                const rndRel = getBn3RelativeLift(snapshot.currentRnd, snapshot.projectedRnd);
                let chemRP = 0;
                try {
                    chemRP = Number(c.getDivision(C.DIV_CHEM).researchPoints ?? 0);
                }
                catch { }
                const rpNeed = clamp(1 - chemRP / C.RP_TARGET_CHEM, 0.12, 1.0);
                const agriFlow = getAgriFlowNumbers();
                const agriPressure = getBn3AgriPressureSnapshot();
                const chemicalFloor = Math.max(200, Math.max(0, Number(agriFlow.production ?? 0)) * 0.10);
                const chemicalStock = Math.max(0, Number(agriFlow.chemicals ?? 0));
                const shortageBias = chemicalStock < chemicalFloor ? 1.12 : chemicalStock > chemicalFloor * 1.5 ? 0.88 : 1.0;
                const pressureBias = agriPressure.severe ? 1.30 : agriPressure.moderate ? 1.15 : 0.95;
                const prodWeight = city === C.HQ_CITY ? 0.78 : 0.88;
                const rndWeight = city === C.HQ_CITY ? 0.22 * rpNeed : 0.12 * rpNeed;
                const tobaccoPriorityBias = getBn3LateChemOfficeBias(city, bestOffer, stagnantChecks);
                return Math.max(0, (prodRel * prodWeight + rndRel * rndWeight) * shortageBias * pressureBias * tobaccoPriorityBias);
            }
            catch {
                return 0;
            }
        }
        function buildBn3DynamicLateCandidate({ id, label, cost, floor, relGain, perform, bestOffer, finance = null }) {
            if (!Number.isFinite(cost) || cost <= 0)
                return null;
            if (!Number.isFinite(relGain) || relGain <= 0)
                return null;
            const liveFinance = finance ?? getBn3LateFinanceProfile(bestOffer);
            const funds = Math.max(0, Number(liveFinance.funds ?? c.getCorporation().funds ?? 0));
            const requiredFunds = Math.max(0, Number(floor ?? 0)) + cost;
            const shortfall = Math.max(0, requiredFunds - funds);
            const waitSeconds = estimateFundsWaitSeconds(requiredFunds, funds, liveFinance.profit);
            const offerBasis = Math.max(1, Number(bestOffer ?? 0), Number(latestRound2Offer ?? 0));
            const grossOfferGain = offerBasis * relGain;
            const cashDrag = cost * C.ROUND2_EFFECTIVE_OFFER_MULT * getBn3ValuationCashDragWeight(liveFinance);
            const dragPenalty = grossOfferGain > 0
                ? clamp(1 - cashDrag / grossOfferGain, 0, 1)
                : 0;
            const baseScore = grossOfferGain * dragPenalty / cost * r2PriorityWeight(sweep,id);
            const waitPenalty = waitSeconds <= 0
                ? 1
                : (Number.isFinite(waitSeconds) ? 1 / (1 + waitSeconds / C.ROUND2_BN3_DYNAMIC_WAIT_HORIZON_SEC) : 0);
            const isOfficeCandidate = id.includes('office');
            return {
                id,
                label,
                cost,
                floor,
                requiredFunds,
                shortfall,
                waitSeconds,
                relGain,
                offerBasis,
                grossOfferGain,
                cashDrag,
                score: baseScore,
                futureScore: baseScore * waitPenalty,
                affordable: shortfall <= 0,
                recoveryRatio: isOfficeCandidate ? R2W.ROUND2_BN3_DYNAMIC_OFFICE_RECOVERY_RATIO : C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO,
                recoveryStagnation: isOfficeCandidate ? R2W.ROUND2_BN3_DYNAMIC_OFFICE_RECOVERY_STAGNATION : C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION,
                perform,
            };
        }
        function getBn3DynamicAffordablePackage(candidates, startingFunds) {
            let funds = Math.max(0, Number(startingFunds ?? 0));
            let relGain = 0;
            let spent = 0;
            const picked = [];
            for (const candidate of candidates) {
                if (picked.length >= C.ROUND2_BN3_DYNAMIC_PACKAGE_MAX)
                    break;
                if (funds - candidate.cost < candidate.floor)
                    continue;
                picked.push(candidate);
                relGain = combineRelativeGains(relGain, candidate.relGain);
                spent += candidate.cost;
                funds -= candidate.cost;
            }
            return { picked, relGain, spent };
        }
        function executeBn3DynamicLatePackage(picked) {
            const actions = [];
            for (const candidate of picked ?? []) {
                const action = candidate.perform?.();
                if (!action)
                    break;
                actions.push(action);
            }
            return actions;
        }
        function chooseBn3DynamicLateCandidate(candidates, finance) {
            const affordable = candidates
                .filter((candidate) => candidate.affordable)
                .sort((a, b) => b.score - a.score || b.relGain - a.relGain || a.cost - b.cost);
            const blocked = candidates
                .filter((candidate) => !candidate.affordable)
                .sort((a, b) => b.futureScore - a.futureScore || b.relGain - a.relGain || a.requiredFunds - b.requiredFunds);
            const bestAffordable = affordable[0] ?? null;
            const bestBlocked = blocked[0] ?? null;
            const packageNow = getBn3DynamicAffordablePackage(affordable, finance.funds);
            const bundlePreferred = packageNow.picked.length >= R2W.ROUND2_BN3_DYNAMIC_PACKAGE_MIN &&
                packageNow.relGain > bestAffordable?.relGain * R2W.ROUND2_BN3_DYNAMIC_PACKAGE_EDGE &&
                packageNow.spent <= finance.funds * R2W.ROUND2_BN3_DYNAMIC_PACKAGE_MAX_SPEND_PCT;
            if (!bestAffordable)
                return { mode: 'wait', bestBlocked, packageNow };
            if (!bestBlocked) {
                return bundlePreferred
                    ? { mode: 'bundle', packageNow, candidate: bestAffordable }
                    : { mode: 'buy', candidate: bestAffordable, packageNow };
            }
            const blockedBeatsSingle = bestBlocked.futureScore > bestAffordable.score * C.ROUND2_BN3_DYNAMIC_WAIT_EDGE;
            const blockedBeatsPackage = bestBlocked.relGain > packageNow.relGain * C.ROUND2_BN3_DYNAMIC_WAIT_EDGE;
            const blockedSoon = Number.isFinite(bestBlocked.waitSeconds) &&
                bestBlocked.waitSeconds <= C.ROUND2_BN3_DYNAMIC_WAIT_HORIZON_SEC;
            const currentOffer = Math.max(0, Number(latestRound2Offer ?? 0));
            const bestSeen = Math.max(currentOffer, Number(bestAffordable.offerBasis ?? 0), Number(bestBlocked.offerBasis ?? 0));
            const nearPeak = bestSeen > 0 && currentOffer >= bestSeen * C.ROUND2_BN3_DYNAMIC_NEAR_PEAK_RATIO;
            const bigSpend = finance.funds > 0 && bestAffordable.cost >= finance.funds * C.ROUND2_BN3_DYNAMIC_NEAR_PEAK_BIG_SPEND_PCT;
            const modestGain = bestAffordable.relGain <= C.ROUND2_BN3_DYNAMIC_NEAR_PEAK_MIN_REL_GAIN;
            if (nearPeak && blockedSoon && bigSpend && modestGain) {
                return { mode: 'wait', bestBlocked, packageNow, bestAffordable };
            }
            const bestAffordableId = String(bestAffordable.id ?? '');
            const bestBlockedId = String(bestBlocked.id ?? '');
            const isCoreOfficeBlocked = bestBlockedId.startsWith('tob-') ||
                bestBlockedId.startsWith('chem-');
            const shouldHoldForCoreOfficeStep = isCoreOfficeBlocked &&
                Number.isFinite(bestBlocked.waitSeconds) &&
                bestBlocked.waitSeconds <= 10 * 60 &&
                !bestAffordableId.startsWith('tob-') &&
                !bestAffordableId.startsWith('chem-') &&
                bestBlocked.relGain >= Math.max(0.02, bestAffordable.relGain * 2);
            if (shouldHoldForCoreOfficeStep) {
                return { mode: 'wait', bestBlocked, packageNow, bestAffordable };
            }
            if (blockedSoon && blockedBeatsSingle && blockedBeatsPackage) {
                return { mode: 'wait', bestBlocked, packageNow, bestAffordable };
            }
            if (bundlePreferred)
                return { mode: 'bundle', packageNow, bestBlocked, bestAffordable };
            return { mode: 'buy', candidate: bestAffordable, packageNow, bestBlocked };
        }
        // Experimental expanded-route throughput lane: only allow the next small
        // Smart Factories increment when real recent output is being realized.
        // Plants may be exported before SALE; require a conservative actual
        // gross sell ratio as well as low inventories, never count configured
        // export orders as completed sales.
        let factoryFlowChecks = 0, factoryFlowLastAt = -Infinity;
        function readFactoryFlowHeadroom() {
            try {
                let production = 0, sold = 0, stored = 0, peak = 0;
                for (const city of C.CITIES) {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    const use = Number(wh.sizeUsed) / Number(wh.size);
                    if (!Number.isFinite(use) || use >= 0.85) return null;
                    peak = Math.max(peak, use);
                    for (const mat of ['Food', 'Plants']) {
                        const m = c.getMaterial(C.DIV_AGRI, city, mat);
                        const p = Number(m.productionAmount), q = Number(m.actualSellAmount), inv = Number(m.stored);
                        if (![p,q,inv].every(Number.isFinite) || p <= 0 ||
                            q < p * (mat === 'Food' ? 0.98 : 0.85) ||
                            inv > Math.max(10, p * C.CYCLE_SECS)) return null;
                        production += p; sold += q; stored += inv;
                    }
                }
                if (sold < production * 0.92) return null;
                return {production,sold,stored,peak};
            } catch { return null; }
        }
        function sustainedFactoryFlowHeadroom() {
            if (!readFactoryFlowHeadroom()) { factoryFlowChecks = 0; factoryFlowLastAt = -Infinity; return false; }
            const now = Date.now();
            if (now - factoryFlowLastAt >= C.CYCLE_SECS * 1000) {
                factoryFlowLastAt = now;
                factoryFlowChecks++;
            }
            return factoryFlowChecks >= 3;
        }
        function isAgriRealizedProfitDominant() {
            try {
                const a = c.getDivision(C.DIV_AGRI), total = getStableCorpCycleStats();
                const agriNet=Number(a.lastCycleRevenue)-Number(a.lastCycleExpenses);
                const net=Number(total.revenue)-Number(total.expenses);
                return Number.isFinite(agriNet+net) && agriNet>0 && net>0 &&
                    Number(a.lastCycleRevenue)>=Number(total.revenue)*sweep.agriShare;
            } catch { return false; }
        }
        function getAgriCityRealizedShare(city) {
            try {
                const t=getAgriFlowNumbers(), a=c.getMaterial(C.DIV_AGRI,city,'Food'), b=c.getMaterial(C.DIV_AGRI,city,'Plants');
                return clamp((Number(a.actualSellAmount)+Number(b.actualSellAmount))/Math.max(1,t.sell),.01,1);
            } catch { return 0; }
        }
        // Classic route has no expanded dynamic allocator. A small cash-backed
        // production package competes only after actual material fill, profitable
        // output and real warehouse headroom. Never touches investment targets.
        function updateClassicPlateauObserved(offer) {
            if(plateauProfile!=='conditional'||useBn3ExpandedTobaccoRound2())return;
            const now=Date.now(), quote=Number(offer?.funds??0);
            if(!plateauState.entryAt){plateauState.entryAt=now;plateauState.meaningfulAt=now;}
            if(offer.round!==2||!Number.isFinite(quote)||quote<=0){plateauState.profitableFrom=0;return;}
            plateauState.best=Math.max(plateauState.best,quote);
            if(!plateauState.meaningfulBest||quote>=plateauState.meaningfulBest+Math.max(1e9,plateauState.meaningfulBest*PLATEAU_MEANINGFUL_GAIN)){
                plateauState.meaningfulBest=quote;plateauState.meaningfulAt=now;
            }
            const stats=getStableCorpCycleStats();
            if(Number(stats.revenue)>Number(stats.expenses)&&isAgriRealizedProfitDominant()){
                if(!plateauState.profitableFrom)plateauState.profitableFrom=now;
            }else plateauState.profitableFrom=0;
        }
        function getClassicPlateauEligibility(goal,materialFilled) {
            const now=Date.now(),offer=c.getInvestmentOffer(),quote=Number(offer.funds??0);
            const phaseAge=now-plateauState.entryAt, stagnantAge=now-plateauState.meaningfulAt;
            if(plateauProfile!=='conditional'||offer.round!==2||!plateauState.entryAt||!materialFilled||
                !isBn3Round2OfficeBuiltOut()||!isBn3Round2UpgradeBuiltOut()||!isBn3Round2WarehouseBuiltOut()||
                !(Number.isFinite(goal)&&goal>0&&plateauState.best>=goal*PLATEAU_BEST_RATIO&&quote>0&&quote<goal*.90)||
                phaseAge<PLATEAU_MIN_PHASE_MS||stagnantAge<PLATEAU_MIN_STAGNANT_MS||
                !plateauState.profitableFrom||now-plateauState.profitableFrom<60*1000||
                now-plateauState.lastPurchaseAt<PLATEAU_NEXT_PURCHASE_MS)return null;
            return {phaseAge,stagnantAge,profitableAge:now-plateauState.profitableFrom,best:plateauState.best,meaningfulBest:plateauState.meaningfulBest,quote,goal};
        }
        function tryClassicProductionLedSpend(reserve,bestOffer,materialFilled) {
            if (useBn3ExpandedTobaccoRound2() || !materialFilled ||
                !isAgriRealizedProfitDominant() || !sustainedFactoryFlowHeadroom()) return null;
            const goal=useBn3Hard5tGoal()?C.MIN_ROUND2:offerGoal(policy,2,C.MIN_ROUND2);
            if (Number(c.getInvestmentOffer().funds)>=goal*.90) return null;
            const finance=getBn3LateFinanceProfile(bestOffer);
            const funds=Number(c.getCorporation().funds), profit=Number(finance.profit);
            const floor=Math.max(reserve+sweep.classicExtraReserve,funds*sweep.classicReservePct);
            if (!(funds>floor && profit>0)) return null;
            const options=[];
            function gatherClassicCandidates(extended=false,aboveOriginal=false){
                for (const name of ['Smart Factories',...C.ROUND2_BN3_LATE_EMPLOYEE_UPGRADES]) {
                    const level=c.getUpgradeLevel(name), originalCap=name==='Smart Factories'?sweep.sfCap:sweep.employeeCap;
                    const cap=extended?(name==='Smart Factories'?32:12):originalCap;
                    if(level>=cap||(aboveOriginal&&level<originalCap))continue;
                    const cost=c.getUpgradeLevelCost(name);
                    const gain=name==='Smart Factories'?estimateBn3SmartFactoriesRelativeGain():estimateBn3EmployeeUpgradeRelativeGain(name);
                    if (!(cost>0 && gain>0 && Number.isFinite(gain) && canSpend(cost,floor)))continue;
                    const payback=cost/(profit*gain);
                    if(payback<=sweep.classicPaybackHours*3600) options.push({name,level,cost,gain,payback});
                }
            }
            gatherClassicCandidates(plateauProfile==='always');
            // Preserve all eligible original-cap purchases. Escape only if no
            // original action qualifies, and only for a native upgrade already at its old cap.
            let escape=null;
            if(options.length===0&&plateauProfile==='conditional'){
                escape=getClassicPlateauEligibility(goal,materialFilled);
                if(escape)gatherClassicCandidates(true,true);
            }
            options.sort((a,b)=>a.payback/(a.name==='Smart Factories'?sweep.factoryWeight:sweep.employeeWeight)-b.payback/(b.name==='Smart Factories'?sweep.factoryWeight:sweep.employeeWeight)||a.cost-b.cost||a.name.localeCompare(b.name));
            const chosen=options[0];
            const flow=chosen?readFactoryFlowHeadroom():null;
            if (!chosen || !flow || !canSpend(chosen.cost,floor))return null;
            if(c.getUpgradeLevel(chosen.name)!==chosen.level || c.getUpgradeLevelCost(chosen.name)!==chosen.cost)return null;
            const oldCap=chosen.name==='Smart Factories'?sweep.sfCap:sweep.employeeCap;
            const aboveCap=chosen.level>=oldCap;
            if(aboveCap&&plateauProfile==='conditional'){
                escape=getClassicPlateauEligibility(goal,materialFilled);
                if(!escape)return null;
            }
            const before=Number(c.getCorporation().funds);
            c.levelUpgrade(chosen.name);
            if(c.getUpgradeLevel(chosen.name)!==chosen.level+1)return null;
            const after=Number(c.getCorporation().funds);
            factoryFlowChecks=0;factoryFlowLastAt=-Infinity;
            log(ns,'INFO: classic production-led upgrade '+JSON.stringify({...chosen,floor,before,after}));
            if(aboveCap){
                if(!Number.isFinite(after)||after<floor-Math.max(1,floor*1e-8)||Math.abs((before-after)-chosen.cost)>Math.max(1,chosen.cost*1e-8)) throw new Error('Classic plateau native debit/reserve mismatch');
                plateauState.lastPurchaseAt=Date.now();
                log(ns,'INFO: R2_PLATEAU_PURCHASE '+JSON.stringify({profile:plateauProfile,...chosen,oldCap,newCap:chosen.name==='Smart Factories'?32:12,before,after,debit:before-after,floor,...(escape??{}),flow}),true,'info');
            }
            return `${chosen.name} -> ${chosen.level+1}`;
        }
        function getBn3DynamicLateCandidates(reserve, bestOffer, materialFilled, stagnantChecks) {
            if (!isBn3LateValuationSpendReady(bestOffer, materialFilled, stagnantChecks))
                return [];
            if (!materialFilled || !useBn3ExpandedTobaccoRound2() || !hasDiv(C.DIV_TOBACCO))
                return [];
            const candidates = [];
            const productGuard = hasActiveTobaccoDevelopment() || shouldFreezeBn3LeanTobaccoProductCycle(bestOffer)
                ? 0
                : getTobaccoProductInvestment(bestOffer);
            const productionLed = isAgriRealizedProfitDominant() && sustainedFactoryFlowHeadroom();
            const prioritizeLateTobaccoExpansion = shouldPrioritizeBn3LateTobaccoExpansion(bestOffer, stagnantChecks) && !productionLed;
            const tobaccoShare = getBn3TobaccoValueShare();
            const finance = getBn3LateFinanceProfile(bestOffer);
            const throughputBias = finance.margin < 0.45 ? 1.15 : 1.0;
            const dummyBias = clamp(0.45 + finance.progress * 0.85, 0.45, 1.25) * clamp(finance.margin / 0.35, 0.25, 1.0);
            const researchBias = clamp(1.1 - finance.progress * 0.5, 0.45, 1.05);
            try {
                const level = c.getUpgradeLevel('Smart Storage');
                if (level < R2W.ROUND2_BN3_LATE_POSTFILL_SMART_STORAGE_TARGET) {
                    const cost = c.getUpgradeLevelCost('Smart Storage');
                    const floor = Math.max(reserve, reserve + C.ROUND2_BN3_LATE_POSTFILL_STORAGE_BUFFER);
                    // Pre-spike: storage competes at a fraction of normal weight unless
                    // warehouses are genuinely filling up. Profit-boosting upgrades should
                    // win at moderate utilization; storage only dominates near capacity.
                    const leanPreSpikeFactor = (useBn3LeanTobRound2() && !isLeanTobSpikeUnlocked())
                        ? clamp((getAgriWarehouseUsageSummary().peak - 0.90) / 0.06, 0, 1)
                        : 1.0;
                    const candidate = buildBn3DynamicLateCandidate({
                        id: 'storage',
                        label: 'Smart Storage',
                        cost,
                        floor,
                        relGain: estimateBn3StorageRelativeGain() * throughputBias * leanPreSpikeFactor,
                        bestOffer,
                        perform: () => {
                            if (!canSpend(cost, floor))
                                return null;
                            c.levelUpgrade('Smart Storage');
                            return `Smart Storage -> ${c.getUpgradeLevel('Smart Storage')}`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                const level = c.getUpgradeLevel('ABC SalesBots');
                if (level < R2W.ROUND2_BN3_LATE_SALESBOT_TARGET) {
                    const cost = c.getUpgradeLevelCost('ABC SalesBots');
                    const floor = Math.max(reserve, reserve + C.ROUND2_BN3_LATE_SALESBOT_BUFFER);
                    const candidate = buildBn3DynamicLateCandidate({
                        id: 'salesbots',
                        label: 'ABC SalesBots',
                        cost,
                        floor,
                        relGain: estimateBn3SalesBotRelativeGain() * throughputBias,
                        bestOffer,
                        perform: () => {
                            if (!canSpend(cost, floor))
                                return null;
                            c.levelUpgrade('ABC SalesBots');
                            return `ABC SalesBots -> ${c.getUpgradeLevel('ABC SalesBots')}`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                const level = c.getUpgradeLevel('Smart Factories');
                const baseTarget = R2W.ROUND2_BN3_LATE_SMART_FACTORIES_TARGET;
                const extraFactory = level >= baseTarget && level < sweep.sfCap && sustainedFactoryFlowHeadroom();
                if (level < baseTarget || extraFactory) {
                    const cost = c.getUpgradeLevelCost('Smart Factories');
                    const floor = reserve + productGuard;
                    const candidate = buildBn3DynamicLateCandidate({
                        id: 'smart-factories',
                        label: 'Smart Factories',
                        cost,
                        floor,
                        relGain: estimateBn3SmartFactoriesRelativeGain() * throughputBias,
                        bestOffer,
                        perform: () => {
                            if (!canSpend(cost, floor))
                                return null;
                            const flow = extraFactory ? readFactoryFlowHeadroom() : null;
                            if (extraFactory && (!flow || c.getUpgradeLevel('Smart Factories') !== level || c.getUpgradeLevelCost('Smart Factories') !== cost)) return null;
                            const before = Number(c.getCorporation().funds);
                            c.levelUpgrade('Smart Factories');
                            const afterLevel = c.getUpgradeLevel('Smart Factories');
                            if (extraFactory && afterLevel === level + 1) {
                                factoryFlowChecks = 0; factoryFlowLastAt = -Infinity;
                                log(ns,'INFO: guarded factory flow upgrade ' + JSON.stringify({level,afterLevel,cost,floor,before,after:Number(c.getCorporation().funds),...flow}));
                            }
                            return `Smart Factories -> ${afterLevel}`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                const level = c.getUpgradeLevel('Wilson Analytics');
                const target = getBn3LateWilsonTarget(bestOffer, stagnantChecks);
                if (level < target) {
                    const cost = c.getUpgradeLevelCost('Wilson Analytics');
                    const floor = reserve + C.ROUND2_BN3_LATE_WILSON_BUFFER;
                    const candidate = buildBn3DynamicLateCandidate({
                        id: 'wilson',
                        label: 'Wilson Analytics',
                        cost,
                        floor,
                        relGain: estimateBn3WilsonRelativeGain(bestOffer, stagnantChecks),
                        bestOffer,
                        perform: () => {
                            if (!canSpend(cost, floor))
                                return null;
                            c.levelUpgrade('Wilson Analytics');
                            return `Wilson Analytics -> ${c.getUpgradeLevel('Wilson Analytics')}`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                const level = c.getUpgradeLevel('Project Insight');
                const target = getBn3LateProjectInsightTarget(bestOffer, stagnantChecks);
                if (level < target) {
                    const cost = c.getUpgradeLevelCost('Project Insight');
                    const floor = reserve + productGuard;
                    const candidate = buildBn3DynamicLateCandidate({
                        id: 'project-insight',
                        label: 'Project Insight',
                        cost,
                        floor,
                        relGain: estimateBn3ProjectInsightRelativeGain() * researchBias,
                        bestOffer,
                        perform: () => {
                            if (!canSpend(cost, floor))
                                return null;
                            c.levelUpgrade('Project Insight');
                            return `Project Insight -> ${c.getUpgradeLevel('Project Insight')}`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                const { finishedProducts } = getTobaccoProductStats();
                const stageBias = finishedProducts > 0 ? 1.0 : 0.85;
                const floor = reserve + productGuard;
                const baseTarget = getBn3LateEmployeeUpgradeTarget(bestOffer, stagnantChecks);
                const target = productionLed ? Math.max(baseTarget,sweep.employeeCap) : baseTarget;
                for (const upg of C.ROUND2_BN3_LATE_EMPLOYEE_UPGRADES) {
                    if (c.getUpgradeLevel(upg) >= target)
                        continue;
                    const cost = c.getUpgradeLevelCost(upg);
                    const candidate = buildBn3DynamicLateCandidate({
                        id: `employee-${upg}`,
                        label: upg,
                        cost,
                        floor,
                        relGain: estimateBn3EmployeeUpgradeRelativeGain(upg) * throughputBias * stageBias,
                        bestOffer,
                        perform: () => {
                            if (!canSpend(cost, floor))
                                return null;
                            c.levelUpgrade(upg);
                            return `${upg} -> ${c.getUpgradeLevel(upg)}`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                if (useBn3HighBudgetRound2() && hasDiv(C.DIV_AGRI) && !prioritizeLateTobaccoExpansion) {
                    for (const city of C.CITIES) {
                        const office = c.getOffice(C.DIV_AGRI, city);
                        const nextTarget = getBn3HighBudgetLateOfficeStepTarget(C.DIV_AGRI, city, Number(office.size ?? 0), Math.max(getRound2AgriOfficeTarget(), Number(office.size ?? 0) + 1));
                        if (nextTarget <= Number(office.size ?? 0))
                            continue;
                        const increase = nextTarget - Number(office.size ?? 0);
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_AGRI, city, increase);
                        const additionalEmployees = Math.max(0, nextTarget - Number(office.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(office.numEmployees ?? 0), nextTarget);
                        if (!canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices))
                            continue;
                        const floor = reserve + 5e8;
                        const candidate = buildBn3DynamicLateCandidate({
                            id: `agri-office-${city}`,
                            label: `Agriculture ${city} office`,
                            cost,
                            floor,
                            relGain: estimateBn3AgriOfficeRelativeGain(city, nextTarget, getRound2AgriJobs(nextTarget)) * throughputBias *
                                (productionLed ? getAgriCityRealizedShare(city) : 1),
                            bestOffer,
                            perform: () => {
                                if (!canSpend(cost, floor) || !canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices))
                                    return null;
                                fillOffice(C.DIV_AGRI, city, nextTarget, getRound2AgriJobs(nextTarget));
                                return `Agriculture ${city} office -> ${nextTarget}`;
                            },
                        });
                        if (candidate)
                            candidates.push(candidate);
                    }
                }
            }
            catch { }
            try {
                if (useBn3HighBudgetRound2() && hasDiv(C.DIV_CHEM)) {
                    const division = c.getDivision(C.DIV_CHEM);
                    const hqOffice = c.getOffice(C.DIV_CHEM, C.HQ_CITY);
                    if (!shouldAllowBn3LateChemOfficeGrowth(C.HQ_CITY, Number(hqOffice.size ?? 0), bestOffer, stagnantChecks)) {
                        throw new Error('late chem HQ growth suppressed in favor of tobacco');
                    }
                    const hqTarget = getBn3HighBudgetLateOfficeStepTarget(C.DIV_CHEM, C.HQ_CITY, Number(hqOffice.size ?? 0), Math.max(getRound2ChemHQTargetOffice(), Number(hqOffice.size ?? 0) + 1));
                    if (hqTarget > Number(hqOffice.size ?? 0)) {
                        const increase = hqTarget - Number(hqOffice.size ?? 0);
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_CHEM, C.HQ_CITY, increase);
                        const additionalEmployees = Math.max(0, hqTarget - Number(hqOffice.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(hqOffice.numEmployees ?? 0), hqTarget);
                        if (canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                            const floor = reserve + 5e8;
                            const candidate = buildBn3DynamicLateCandidate({
                                id: 'chem-hq-office',
                                label: 'Chemical HQ office',
                                cost,
                                floor,
                                relGain: estimateBn3ChemOfficeRelativeGain(C.HQ_CITY, hqTarget, getRound2ChemJobs(hqTarget), bestOffer, stagnantChecks) * throughputBias,
                                bestOffer,
                                perform: () => {
                                    if (!canSpend(cost, floor) || !canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices))
                                        return null;
                                    fillOffice(C.DIV_CHEM, C.HQ_CITY, hqTarget, getRound2ChemJobs(hqTarget));
                                    return `Chemical ${C.HQ_CITY} office -> ${hqTarget}`;
                                },
                            });
                            if (candidate)
                                candidates.push(candidate);
                        }
                    }
                    for (const city of supportCities()) {
                        if (!division.cities.includes(city))
                            continue;
                        const office = c.getOffice(C.DIV_CHEM, city);
                        if (!shouldAllowBn3LateChemOfficeGrowth(city, Number(office.size ?? 0), bestOffer, stagnantChecks))
                            continue;
                        const nextTarget = getBn3HighBudgetLateOfficeStepTarget(C.DIV_CHEM, city, Number(office.size ?? 0), Math.max(getRound2ChemTargetOffice(), Number(office.size ?? 0) + 1));
                        if (nextTarget <= Number(office.size ?? 0))
                            continue;
                        const increase = nextTarget - Number(office.size ?? 0);
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_CHEM, city, increase);
                        const additionalEmployees = Math.max(0, nextTarget - Number(office.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(office.numEmployees ?? 0), nextTarget);
                        if (!canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices))
                            continue;
                        const floor = reserve + 5e8;
                        const candidate = buildBn3DynamicLateCandidate({
                            id: `chem-office-${city}`,
                            label: `Chemical ${city} office`,
                            cost,
                            floor,
                            relGain: estimateBn3ChemOfficeRelativeGain(city, nextTarget, getRound2ChemJobs(nextTarget), bestOffer, stagnantChecks) * throughputBias,
                            bestOffer,
                            perform: () => {
                                if (!canSpend(cost, floor) || !canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices))
                                    return null;
                                fillOffice(C.DIV_CHEM, city, nextTarget, getRound2ChemJobs(nextTarget));
                                return `Chemical ${city} office -> ${nextTarget}`;
                            },
                        });
                        if (candidate)
                            candidates.push(candidate);
                    }
                    const missingChemCity = supportCities().find((city) => !division.cities.includes(city));
                    if (missingChemCity) {
                        const packageCost = getCorpOfficeInitialCost() + getCorpWarehouseInitialCost();
                        const initialSize = Math.max(3, Math.min(9, getRound2ChemTargetOffice()));
                        const initialJobs = getRound2ChemJobs(initialSize);
                        const packageEmployees = initialSize;
                        const packageMoraleOffices = getMoraleOfficeDelta(0, initialSize);
                        if (canSupportBn3Expansion(packageEmployees, packageMoraleOffices)) {
                            const floor = reserve + 1e9;
                            const candidate = buildBn3DynamicLateCandidate({
                                id: `chem-expand-${missingChemCity}`,
                                label: `Chemical ${missingChemCity} city+warehouse`,
                                cost: packageCost,
                                floor,
                                relGain: combineRelativeGains(estimateBn3ChemOfficeRelativeGain(missingChemCity, initialSize, initialJobs, bestOffer, stagnantChecks) * throughputBias, estimateBn3OwRelativeGain(2)),
                                bestOffer,
                                perform: () => {
                                    if (!canSpend(packageCost, floor) || !canSupportBn3Expansion(packageEmployees, packageMoraleOffices))
                                        return null;
                                    c.expandCity(C.DIV_CHEM, missingChemCity);
                                    c.purchaseWarehouse(C.DIV_CHEM, missingChemCity);
                                    fillOffice(C.DIV_CHEM, missingChemCity, initialSize, initialJobs);
                                    return `Chemical expanded to ${missingChemCity} with warehouse`;
                                },
                            });
                            if (candidate)
                                candidates.push(candidate);
                        }
                    }
                }
            }
            catch { }
            try {
                const targetAdvert = getBn3LateTobaccoAdvertTarget(bestOffer, stagnantChecks);
                const adverts = c.getHireAdVertCount(C.DIV_TOBACCO);
                if (adverts < targetAdvert) {
                    const cost = c.getHireAdVertCost(C.DIV_TOBACCO);
                    const extraProductGuard = targetAdvert > C.ROUND2_BN3_LATE_TOB_ADVERT_TARGET
                        ? C.ROUND2_BN3_LEAN_TOB_PRODUCT_INVEST_MIN_LATE
                        : 0;
                    const floor = reserve + C.ROUND2_BN3_LATE_TOB_ADVERT_BUFFER + productGuard + extraProductGuard;
                    const candidate = buildBn3DynamicLateCandidate({
                        id: 'advert',
                        label: 'Tobacco advert',
                        cost,
                        floor,
                        relGain: estimateBn3NextTobaccoAdvertRelativeGain(0) * tobaccoShare,
                        bestOffer,
                        perform: () => {
                            if (!canSpend(cost, floor))
                                return null;
                            c.hireAdVert(C.DIV_TOBACCO);
                            return `Tobacco advert -> ${c.getHireAdVertCount(C.DIV_TOBACCO)}`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                const hqOffice = c.getOffice(C.DIV_TOBACCO, C.HQ_CITY);
                const hqTarget = useBn3HighBudgetRound2()
                    ? getBn3HighBudgetLateOfficeStepTarget(C.DIV_TOBACCO, C.HQ_CITY, Number(hqOffice.size ?? 0), Math.max(getRound2TobaccoHQTargetSize(), Number(hqOffice.size ?? 0) + 1))
                    : getBn3DynamicTobaccoHQTarget(bestOffer, stagnantChecks);
                if (hqOffice.size < hqTarget) {
                    const increase = hqTarget - hqOffice.size;
                    const cost = c.getOfficeSizeUpgradeCost(C.DIV_TOBACCO, C.HQ_CITY, increase);
                    const floor = reserve + 1e9;
                    const additionalEmployees = Math.max(0, hqTarget - Number(hqOffice.numEmployees ?? 0));
                    const additionalMoraleOffices = getMoraleOfficeDelta(Number(hqOffice.numEmployees ?? 0), hqTarget);
                    if (useBn3HighBudgetRound2() && !canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                        throw new Error('high-budget tobacco HQ expansion not yet sustainable');
                    }
                    const candidate = buildBn3DynamicLateCandidate({
                        id: 'tob-hq-office',
                        label: 'Tobacco HQ office',
                        cost,
                        floor,
                        relGain: estimateBn3TobaccoOfficeRelativeGain(C.HQ_CITY, hqTarget, getRound2TobaccoHQJobs(hqTarget), bestOffer, stagnantChecks) * throughputBias,
                        bestOffer,
                        perform: () => {
                            if (!canSpend(cost, floor))
                                return null;
                            fillOffice(C.DIV_TOBACCO, C.HQ_CITY, hqTarget, getRound2TobaccoHQJobs(hqTarget));
                            return `Tobacco HQ office -> ${hqTarget}`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                const division = c.getDivision(C.DIV_TOBACCO);
                const supportTarget = useBn3HighBudgetRound2()
                    ? getBn3HighBudgetLateOfficeCap(C.DIV_TOBACCO, supportCities()[0] ?? C.HQ_CITY)
                    : getBn3DynamicTobaccoSupportTarget(bestOffer, stagnantChecks);
                for (const city of supportCities()) {
                    if (!division.cities.includes(city))
                        continue;
                    if (!safeHasWarehouse(C.DIV_TOBACCO, city)) {
                        const cost = getCorpWarehouseInitialCost();
                        const floor = reserve + 5e8;
                        const office = c.getOffice(C.DIV_TOBACCO, city);
                        const targetSize = Math.max(3, Number(office.size ?? 3));
                        const targetJobs = getRound2TobaccoSupportJobsForSize(targetSize);
                        const candidate = buildBn3DynamicLateCandidate({
                            id: `tob-support-warehouse-${city}`,
                            label: `Tobacco warehouse ${city}`,
                            cost,
                            floor,
                            relGain: combineRelativeGains(estimateBn3TobaccoOfficeRelativeGain(city, targetSize, targetJobs, bestOffer, stagnantChecks) * throughputBias, estimateBn3OwRelativeGain(1)),
                            bestOffer,
                            perform: () => {
                                if (!canSpend(cost, floor))
                                    return null;
                                c.purchaseWarehouse(C.DIV_TOBACCO, city);
                                fillOffice(C.DIV_TOBACCO, city, targetSize, targetJobs);
                                return `Tobacco warehouse purchased in ${city}`;
                            },
                        });
                        if (candidate)
                            candidates.push(candidate);
                        continue;
                    }
                    const office = c.getOffice(C.DIV_TOBACCO, city);
                    const supportStepTarget = useBn3HighBudgetRound2()
                        ? getBn3HighBudgetLateOfficeStepTarget(C.DIV_TOBACCO, city, Number(office.size ?? 0), Math.max(getRound2TobaccoSupportTargetSize(), Number(office.size ?? 0) + 1))
                        : useBn3LeanTobRound2() && getTobaccoProductStats().finishedProducts > 0
                            ? getBn3LeanSupportOfficeStepTarget(office.size, supportTarget)
                            : supportTarget;
                    if (office.size < supportStepTarget) {
                        const increase = supportStepTarget - office.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_TOBACCO, city, increase);
                        const floor = reserve + 5e8;
                        const additionalEmployees = Math.max(0, supportStepTarget - Number(office.numEmployees ?? 0));
                        const additionalMoraleOffices = getMoraleOfficeDelta(Number(office.numEmployees ?? 0), supportStepTarget);
                        if (useBn3HighBudgetRound2() && !canSupportBn3Expansion(additionalEmployees, additionalMoraleOffices)) {
                            continue;
                        }
                        const candidate = buildBn3DynamicLateCandidate({
                            id: `tob-support-office-${city}`,
                            label: `Tobacco ${city} office`,
                            cost,
                            floor,
                            relGain: estimateBn3TobaccoOfficeRelativeGain(city, supportStepTarget, getRound2TobaccoSupportJobsForSize(supportStepTarget), bestOffer, stagnantChecks) * throughputBias,
                            bestOffer,
                            perform: () => {
                                if (!canSpend(cost, floor))
                                    return null;
                                fillOffice(C.DIV_TOBACCO, city, supportStepTarget, getRound2TobaccoSupportJobsForSize(supportStepTarget));
                                return `Tobacco ${city} office -> ${supportStepTarget}`;
                            },
                        });
                        if (candidate)
                            candidates.push(candidate);
                    }
                }
                const missingSupportCity = supportCities().find((city) => !division.cities.includes(city));
                // For lean-tob: don't expand to new cities before the first product is done.
                // Pre-product cities add salary overhead with zero Tobacco revenue, causing
                // the valuation to drop immediately after the spend (seen as ~12% crash).
                // The bootstrap early-support step has its own gate; this closes the same
                // gap for the dynamic-late evaluator.
                const allowNewSupportCity = !useBn3LeanTobRound2() || getTobaccoProductStats().finishedProducts > 0;
                if (missingSupportCity && allowNewSupportCity) {
                    const packageCost = getCorpOfficeInitialCost() + getCorpWarehouseInitialCost();
                    const floor = reserve + 5e8;
                    const initialSize = useBn3HighBudgetRound2() ? 3 : 3;
                    const initialJobs = getRound2TobaccoSupportJobsForSize(initialSize);
                    const packageEmployees = initialSize;
                    const packageMoraleOffices = getMoraleOfficeDelta(0, initialSize);
                    if (useBn3HighBudgetRound2() && !canSupportBn3Expansion(packageEmployees, packageMoraleOffices)) {
                        throw new Error('high-budget tobacco support expansion not yet sustainable');
                    }
                    const candidate = buildBn3DynamicLateCandidate({
                        id: `tob-support-expand-${missingSupportCity}`,
                        label: `Tobacco ${missingSupportCity} city+warehouse`,
                        cost: packageCost,
                        floor,
                        relGain: combineRelativeGains(estimateBn3NewTobaccoSupportCityRelativeGain(initialSize, initialJobs) * getBn3LateTobaccoOfficeBias(missingSupportCity, initialSize, bestOffer, stagnantChecks) * throughputBias, estimateBn3OwRelativeGain(2)),
                        bestOffer,
                        perform: () => {
                            if (!canSpend(packageCost, floor))
                                return null;
                            c.expandCity(C.DIV_TOBACCO, missingSupportCity);
                            c.purchaseWarehouse(C.DIV_TOBACCO, missingSupportCity);
                            fillOffice(C.DIV_TOBACCO, missingSupportCity, initialSize, initialJobs);
                            return `Tobacco expanded to ${missingSupportCity} with warehouse`;
                        },
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            try {
                // During lean-tob pre-spike, dummy creation is managed exclusively by
                // tryBn3LeanTobPreSpikeDummyStep. Block dynamic-late from interfering.
                const leanTobPreSpikeOwns = useBn3LeanTobRound2() && !isLeanTobSpikeUnlocked();
                const allowSecondDummy = !leanTobPreSpikeOwns && getHighestTobaccoProductVersion() >= 6 &&
                    (bestOffer >= C.ROUND2_BN3_LATE_SECOND_DUMMY_TRIGGER ||
                        stagnantChecks >= C.ROUND2_BN3_LATE_SECOND_DUMMY_STAGNATION ||
                        shouldUseBn3LatePostdoneBoost(bestOffer, stagnantChecks));
                const maxDummies = leanTobPreSpikeOwns ? 0 : (allowSecondDummy ? 2 : 1);
                const dummy = maxDummies > 0 && shouldAllowBn3LateDummyCandidate(bestOffer, stagnantChecks)
                    ? estimateBn3DummyCandidate(maxDummies)
                    : null;
                if (dummy) {
                    let relGain = dummy.relGain;
                    if (!isBn3LateThroughputReady())
                        relGain *= 0.35;
                    if (c.getHireAdVertCount(C.DIV_TOBACCO) < getBn3LateTobaccoAdvertTarget(bestOffer, stagnantChecks))
                        relGain *= 0.5;
                    relGain *= dummyBias;
                    const floor = getBn3DummySpendFloor(reserve, finance);
                    const candidate = buildBn3DynamicLateCandidate({
                        id: 'dummy',
                        label: dummy.label,
                        cost: dummy.cost,
                        floor,
                        relGain,
                        bestOffer,
                        perform: () => tryBn3DummyExpansion(floor, dummy.maxDummies),
                    });
                    if (candidate)
                        candidates.push(candidate);
                }
            }
            catch { }
            candidates.sort((a, b) => b.score - a.score || b.relGain - a.relGain || a.cost - b.cost);
            return candidates;
        }
        function shouldEvaluateBn3DynamicLate(materialFilled) {
            if (!materialFilled) {
                bn3DynamicLateCheckCounter = 0;
                bn3DynamicLateSettleChecks = 0;
                return false;
            }
            if (bn3DynamicLateSettleChecks > 0) {
                bn3DynamicLateSettleChecks -= 1;
                return false;
            }
            bn3DynamicLateCheckCounter += 1;
            return bn3DynamicLateCheckCounter === 1 ||
                ((bn3DynamicLateCheckCounter - 1) % C.ROUND2_BN3_DYNAMIC_LATE_INTERVAL) === 0;
        }
        function tryBn3DynamicLateSpendStep(reserve, bestOffer, materialFilled, stagnantChecks) {
            if (!useBn3ExpandedTobaccoRound2() || !hasDiv(C.DIV_TOBACCO))
                return null;
            if (!isBn3LateValuationSpendReady(bestOffer, materialFilled, stagnantChecks)) {
                if (!materialFilled) {
                    bn3DynamicLateCheckCounter = 0;
                    bn3DynamicLateSettleChecks = 0;
                    bn3DynamicLateRecoveryBasis = 0;
                    bn3DynamicLateRecoveryLabel = '';
                    bn3DynamicLateRecoveryRatio = C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO;
                    bn3DynamicLateRecoveryStagnation = C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION;
                }
                return null;
            }
            const currentOffer = Math.max(0, Number(latestRound2Offer ?? 0));
            if (useBn3LeanTobRound2() && shouldStabilizeBn3Round2Offer(bestOffer, stagnantChecks)) {
                const dummyBypass = getBn3PeakStabilizeDummyBypassCandidate(reserve, bestOffer, stagnantChecks);
                if (dummyBypass) {
                    const action = dummyBypass.perform?.();
                    if (action) {
                        bn3DynamicLateCheckCounter = 0;
                        bn3DynamicLateSettleChecks = C.ROUND2_BN3_DYNAMIC_SETTLE_CHECKS;
                        bn3DynamicLateRecoveryBasis = Math.max(currentOffer, bestOffer);
                        bn3DynamicLateRecoveryLabel = dummyBypass.label;
                        bn3DynamicLateRecoveryRatio = C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO;
                        bn3DynamicLateRecoveryStagnation = C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION;
                        noteBn3Gate('dynamic-late', `BN3 dynamic late used a peak-hold bypass for ${dummyBypass.label} - est +${(dummyBypass.relGain * 100).toFixed(2)}% for ${formatMoney(dummyBypass.cost)}.`);
                        return action;
                    }
                }
                noteBn3Gate('dynamic-late-recovery', `BN3 dynamic late holding near the current peak - current ${formatMoney(currentOffer)} vs best ${formatMoney(bestOffer)}.`);
                return null;
            }
            if (bn3DynamicLateRecoveryBasis > 0) {
                const recoveryTarget = bn3DynamicLateRecoveryBasis * bn3DynamicLateRecoveryRatio;
                if (currentOffer >= recoveryTarget || stagnantChecks >= bn3DynamicLateRecoveryStagnation) {
                    bn3DynamicLateRecoveryBasis = 0;
                    bn3DynamicLateRecoveryLabel = '';
                    bn3DynamicLateRecoveryRatio = C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO;
                    bn3DynamicLateRecoveryStagnation = C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION;
                }
                else {
                    noteBn3Gate('dynamic-late-recovery', `BN3 dynamic late holding after ${bn3DynamicLateRecoveryLabel || 'the last late spend'} - current ${formatMoney(currentOffer)}, wants about ${formatMoney(recoveryTarget)} before another late buy.`);
                    return null;
                }
            }
            if (!shouldEvaluateBn3DynamicLate(materialFilled))
                return null;
            if (useBn3HighBudgetRound2() &&
                isBn3HighBudgetForceSpikeEligible(bestOffer) &&
                !isBn3HighBudgetSpikeOperational(bestOffer)) {
                const funds = Math.max(0, Number(c.getCorporation().funds ?? 0));
                noteBn3Gate('dynamic-late', `BN3 dynamic late is paused while banking cash for the forced late-spike ${formatMoney(funds)}/${formatMoney(C.ROUND2_BN3_HIGH_BUDGET_FORCE_SPIKE_CASH_TARGET)}.`);
                return null;
            }
            if (useBn3HighBudgetRound2()) {
                const chemSupportCities = supportCities().length;
                const chemSavingsHold = getBn3ChemBootstrapSavingsHold(reserve, chemSupportCities);
                if (chemSavingsHold && isBn3ChemSupportIncomplete(chemSupportCities)) {
                    noteBn3Gate('dynamic-late', 'BN3 dynamic late is paused while high-budget Chemical support buildout is still saving for the next city/warehouse package.');
                    return null;
                }
            }
            const candidates = getBn3DynamicLateCandidates(reserve, bestOffer, materialFilled, stagnantChecks);
            if (candidates.length <= 0) {
                noteBn3Gate('dynamic-late', 'BN3 dynamic late eval found no positive post-fill spend candidates worth buying right now.');
                return null;
            }
            const finance = getBn3LateFinanceProfile(bestOffer);
            const decision = chooseBn3DynamicLateCandidate(candidates, finance);
            if (decision.mode === 'bundle' && decision.packageNow?.picked?.length) {
                const actions = executeBn3DynamicLatePackage(decision.packageNow.picked);
                if (actions.length <= 0)
                    return null;
                const officePackage = decision.packageNow.picked.some((candidate) => candidate.id.includes('office'));
                bn3DynamicLateCheckCounter = 0;
                bn3DynamicLateSettleChecks = C.ROUND2_BN3_DYNAMIC_SETTLE_CHECKS;
                bn3DynamicLateRecoveryBasis = Math.max(currentOffer, ...decision.packageNow.picked.map((candidate) => Number(candidate.offerBasis ?? 0)), Number(bestOffer ?? 0));
                bn3DynamicLateRecoveryLabel = decision.packageNow.picked.map((candidate) => candidate.label).join(', ');
                bn3DynamicLateRecoveryRatio = officePackage ? R2W.ROUND2_BN3_DYNAMIC_OFFICE_RECOVERY_RATIO : C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO;
                bn3DynamicLateRecoveryStagnation = officePackage ? R2W.ROUND2_BN3_DYNAMIC_OFFICE_RECOVERY_STAGNATION : C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION;
                noteBn3Gate('dynamic-late', `BN3 dynamic late chose bundle ${decision.packageNow.picked.map((candidate) => candidate.label).join(', ')} - ` +
                    `est +${(decision.packageNow.relGain * 100).toFixed(2)}% for ${formatMoney(decision.packageNow.spent)}.` +
                    (decision.bestBlocked && Number.isFinite(decision.bestBlocked.waitSeconds)
                        ? ` Held over ${decision.bestBlocked.label} (ETA ${formatEta(decision.bestBlocked.waitSeconds)}).`
                        : ''));
                return actions.join(', ');
            }
            if (decision.mode === 'buy' && decision.candidate) {
                const action = decision.candidate.perform();
                if (!action)
                    return null;
                bn3DynamicLateCheckCounter = 0;
                bn3DynamicLateSettleChecks = C.ROUND2_BN3_DYNAMIC_SETTLE_CHECKS;
                bn3DynamicLateRecoveryBasis = Math.max(currentOffer, Number(decision.candidate.offerBasis ?? 0), Number(bestOffer ?? 0));
                bn3DynamicLateRecoveryLabel = decision.candidate.label;
                bn3DynamicLateRecoveryRatio = Number(decision.candidate.recoveryRatio ?? C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO);
                bn3DynamicLateRecoveryStagnation = Number(decision.candidate.recoveryStagnation ?? C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION);
                noteBn3Gate('dynamic-late', `BN3 dynamic late chose ${decision.candidate.label} - est +${(decision.candidate.relGain * 100).toFixed(2)}% for ${formatMoney(decision.candidate.cost)}.` +
                    (decision.bestBlocked && Number.isFinite(decision.bestBlocked.waitSeconds)
                        ? ` Held over ${decision.bestBlocked.label} (ETA ${formatEta(decision.bestBlocked.waitSeconds)}).`
                        : ''));
                return action;
            }
            const bestBlocked = decision.bestBlocked ?? candidates[0];
            const packageMsg = decision.packageNow?.picked?.length
                ? ` Best cheaper bundle now is +${(decision.packageNow.relGain * 100).toFixed(2)}% for ${formatMoney(decision.packageNow.spent)} (${decision.packageNow.picked.map((candidate) => candidate.label).join(', ')}).`
                : '';
            noteBn3Gate('dynamic-late', `BN3 dynamic late waiting - best next option ${bestBlocked.label} is est +${(bestBlocked.relGain * 100).toFixed(2)}% for ${formatMoney(bestBlocked.cost)}; ` +
                `needs total ${formatMoney(bestBlocked.requiredFunds)} (${formatMoney(bestBlocked.cost)} + floor ${formatMoney(bestBlocked.floor)}), ` +
                `short ${formatMoney(bestBlocked.shortfall)}, ETA ${formatEta(bestBlocked.waitSeconds)} at current profit.${packageMsg}`);
            return null;
        }
        function hasAgriEarlyPressure() {
            if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_AGRI))
                return false;
            try {
                for (const city of C.CITIES) {
                    try {
                        const wh = c.getWarehouse(C.DIV_AGRI, city);
                        if (Number(wh.size ?? 1) > 0 &&
                            Number(wh.sizeUsed ?? 0) / Number(wh.size ?? 1) >= C.ROUND2_BN3_HIGH_BUDGET_EARLY_PRESSURE_WH_PCT)
                            return true;
                    }
                    catch { }
                }
            }
            catch { }
            return false;
        }
        function tryBn3Round2SalesBotStep(reserve, materialFilled) {
            const autoLate = useBn3ExpandedTobaccoRound2() && hasDiv(C.DIV_TOBACCO);
            if (!(useBn3Round2SalesBots() || autoLate) || !materialFilled)
                return null;
            const agriPressure = useBn3HighBudgetRound2() ? getBn3AgriPressureSnapshot() : null;
            const chemSavingsHold = useBn3HighBudgetRound2()
                ? getBn3ChemBootstrapSavingsHold(reserve, supportCities().length)
                : null;
            if (chemSavingsHold && (agriPressure?.moderate || agriPressure?.severe))
                return null;
            if (shouldDeferBn3HighBudgetGenericUpgradesForChem())
                return null;
            try {
                const level = c.getUpgradeLevel('ABC SalesBots');
                let target = autoLate ? R2W.ROUND2_BN3_LATE_SALESBOT_TARGET : C.ROUND2_BN3_SALESBOT_TARGET;
                if (useBn3HighBudgetRound2() && agriPressure?.moderate) {
                    target = Math.max(target, C.ROUND2_BN3_HIGH_BUDGET_PRESSURE_SALESBOT_TARGET);
                }
                if (level >= target)
                    return null;
                const cost = c.getUpgradeLevelCost('ABC SalesBots');
                const floor = Math.max(reserve, reserve + (autoLate ? C.ROUND2_BN3_LATE_SALESBOT_BUFFER : C.ROUND2_BN3_SALESBOT_BUFFER));
                if (!canSpend(cost, floor))
                    return null;
                c.levelUpgrade('ABC SalesBots');
                return `ABC SalesBots -> ${c.getUpgradeLevel('ABC SalesBots')}`;
            }
            catch {
                return null;
            }
        }
        function tryBn3Round2PostfillStorageStep(reserve, materialFilled) {
            const autoLate = useBn3ExpandedTobaccoRound2() && hasDiv(C.DIV_TOBACCO);
            if (!(useBn3PostfillStorage() || autoLate) || !materialFilled)
                return null;
            if (shouldDeferBn3HighBudgetGenericUpgradesForChem())
                return null;
            const usage = getAgriWarehouseUsageSummary();
            if (usage.avg < C.ROUND2_BN3_POSTFILL_STORAGE_AVG_PCT && usage.peak < C.ROUND2_BN3_POSTFILL_STORAGE_PEAK_PCT)
                return null;
            try {
                const level = c.getUpgradeLevel('Smart Storage');
                const agriPressure = useBn3HighBudgetRound2() ? getBn3AgriPressureSnapshot() : null;
                let target = autoLate ? R2W.ROUND2_BN3_LATE_POSTFILL_SMART_STORAGE_TARGET : C.ROUND2_BN3_POSTFILL_SMART_STORAGE_TARGET;
                if (useBn3HighBudgetRound2() && agriPressure?.moderate) {
                    target = Math.max(target, C.ROUND2_BN3_HIGH_BUDGET_PRESSURE_SMART_STORAGE_TARGET);
                }
                if (level >= target)
                    return null;
                const cost = c.getUpgradeLevelCost('Smart Storage');
                const floor = Math.max(reserve, reserve + (autoLate ? C.ROUND2_BN3_LATE_POSTFILL_STORAGE_BUFFER : C.ROUND2_BN3_POSTFILL_STORAGE_BUFFER));
                if (!canSpend(cost, floor))
                    return null;
                c.levelUpgrade('Smart Storage');
                return `Smart Storage -> ${c.getUpgradeLevel('Smart Storage')}`;
            }
            catch {
                return null;
            }
        }
        function tryBn3HighBudgetEarlyPressureWarehouseStep(reserve, materialFilled) {
            // Proactively upgrades per-city warehouses before the aggregate pressure
            // system (which triggers at 93% peak) kicks in. Covers both Agriculture
            // and Chemical since both can pin individually without tripping the aggregate.
            // A profit gate and a $2B fund buffer ensure this only runs when income is
            // healthy enough that accumulating funds is worthwhile.
            if (!useBn3HighBudgetRound2() || !materialFilled)
                return null;
            const agriPressure = getBn3AgriPressureSnapshot();
            const chemSavingsHold = getBn3ChemBootstrapSavingsHold(reserve, supportCities().length);
            const chemSupportIncomplete = isBn3ChemSupportIncomplete(supportCities().length);
            try {
                const finance = getRound2FinanceSnapshot();
                if (Number(finance.profit ?? 0) < C.ROUND2_BN3_HIGH_BUDGET_EARLY_PRESSURE_WH_MIN_PROFIT)
                    return null;
            }
            catch {
                return null;
            }
            const urgentAgriRelief = Boolean(agriPressure?.moderate || agriPressure?.severe);
            const preserveChemSavings = urgentAgriRelief && chemSupportIncomplete;
            const reliefBuffer = urgentAgriRelief && chemSavingsHold
                ? 250e6
                : C.ROUND2_BN3_HIGH_BUDGET_EARLY_PRESSURE_WH_BUFFER;
            const floor = reserve + reliefBuffer;
            if (preserveChemSavings) {
                const chemAction = tryRound2ChemStep(reserve, supportCities().length, true);
                if (chemAction)
                    return chemAction;
            }
            // Agriculture: cap at level 13, same threshold as before.
            if (hasDiv(C.DIV_AGRI)) {
                const candidates = [];
                for (const city of C.CITIES) {
                    try {
                        const wh = c.getWarehouse(C.DIV_AGRI, city);
                        if (wh.level >= C.ROUND2_BN3_HIGH_BUDGET_EARLY_PRESSURE_WH_CAP)
                            continue;
                        const usage = Number(wh.size ?? 1) > 0 ? Number(wh.sizeUsed ?? 0) / Number(wh.size ?? 1) : 0;
                        if (usage >= C.ROUND2_BN3_HIGH_BUDGET_EARLY_PRESSURE_WH_PCT)
                            candidates.push({ city, level: wh.level, usage });
                    }
                    catch { }
                }
                candidates.sort((a, b) => b.usage - a.usage || a.level - b.level || a.city.localeCompare(b.city));
                for (const { city, usage } of candidates) {
                    if (preserveChemSavings && !agriPressure?.severe)
                        break;
                    if (preserveChemSavings && usage < 0.99)
                        continue;
                    try {
                        const wh = c.getWarehouse(C.DIV_AGRI, city);
                        const cost = c.getUpgradeWarehouseCost(C.DIV_AGRI, city, 1);
                        if (canSpend(cost, floor)) {
                            c.upgradeWarehouse(C.DIV_AGRI, city, 1);
                            return `Agriculture ${city} warehouse -> ${wh.level + 1} (early-pressure ${(usage * 100).toFixed(0)}%)`;
                        }
                    }
                    catch { }
                }
            }
            // Chemical: cap at the existing moderate-pressure target per city,
            // so this step proactively reaches what the pressure system would buy anyway.
            if (hasDiv(C.DIV_CHEM) && isBn3HighBudgetPostfillUnlocked()) {
                const candidates = [];
                try {
                    const chemCities = c.getDivision(C.DIV_CHEM).cities;
                    for (const city of chemCities) {
                        try {
                            const wh = c.getWarehouse(C.DIV_CHEM, city);
                            const cap = city === C.HQ_CITY
                                ? C.ROUND2_BN3_HIGH_BUDGET_CHEM_HQ_WAREHOUSE_PRESSURE
                                : C.ROUND2_BN3_HIGH_BUDGET_CHEM_WAREHOUSE_PRESSURE;
                            if (wh.level >= cap)
                                continue;
                            const usage = Number(wh.size ?? 1) > 0 ? Number(wh.sizeUsed ?? 0) / Number(wh.size ?? 1) : 0;
                            if (usage >= C.ROUND2_BN3_HIGH_BUDGET_EARLY_PRESSURE_WH_PCT)
                                candidates.push({ city, level: wh.level, usage });
                        }
                        catch { }
                    }
                }
                catch { }
                candidates.sort((a, b) => b.usage - a.usage || a.level - b.level || a.city.localeCompare(b.city));
                for (const { city, usage } of candidates) {
                    try {
                        const wh = c.getWarehouse(C.DIV_CHEM, city);
                        const cost = c.getUpgradeWarehouseCost(C.DIV_CHEM, city, 1);
                        if (canSpend(cost, floor)) {
                            c.upgradeWarehouse(C.DIV_CHEM, city, 1);
                            return `Chemical ${city} warehouse -> ${wh.level + 1} (early-pressure ${(usage * 100).toFixed(0)}%)`;
                        }
                    }
                    catch { }
                }
            }
            return null;
        }
        function tryBn3Round2PressureWarehouseStep(reserve, materialFilled) {
            if (!useBn3HighBudgetRound2() || !materialFilled || !hasDiv(C.DIV_AGRI))
                return null;
            const agriPressure = getBn3AgriPressureSnapshot();
            if (!agriPressure.moderate)
                return null;
            const target = agriPressure.severe
                ? C.ROUND2_BN3_HIGH_BUDGET_PRESSURE_WAREHOUSE_TARGET_FULL
                : C.ROUND2_BN3_HIGH_BUDGET_PRESSURE_WAREHOUSE_TARGET;
            const candidates = [];
            for (const city of C.CITIES) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    if (wh.level < target) {
                        const usage = Number(wh.size ?? 0) > 0 ? Number(wh.sizeUsed ?? 0) / Number(wh.size ?? 1) : 0;
                        candidates.push({ city, level: wh.level, usage });
                    }
                }
                catch { }
            }
            candidates.sort((a, b) => a.level - b.level || b.usage - a.usage || a.city.localeCompare(b.city));
            for (const { city } of candidates) {
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    const spendCost = estimateWarehouseUpgradeSpend(C.DIV_AGRI, city);
                    if (canSpend(spendCost, reserve)) {
                        c.upgradeWarehouse(C.DIV_AGRI, city, 1);
                        return `Agriculture ${city} warehouse -> ${wh.level + 1}`;
                    }
                }
                catch { }
            }
            return null;
        }
        function maintainBn3Round2MaterialRelief() {
            if (!useBn3Round2() || !hasDiv(C.DIV_AGRI))
                return;
            const baseProfile = useBn3HeadroomFill() ? 'headroom90' : 'classic';
            const activeProfile = getBn3MaterialTargetProfileLabel();
            const postfillUnlocked = isBn3HighBudgetPostfillUnlocked();
            const reliefActive = useBn3HighBudgetRound2() && activeProfile !== baseProfile && postfillUnlocked;
            const targets = reliefActive ? getBn3MaterialTargets() : null;
            if (useBn3LeanTobRound2() && isLeanTobSpikeUnlocked()) {
                noteBn3Gate('material-relief', `BN3 lean-tob spike active filling Agriculture boost mats to spike targets (${activeProfile}) with up to ${formatMoney(C.ROUND2_BN3_LEAN_TOB_SPIKE_DEBT_MAX)} debt allowed.`);
            }
            if (useBn3HighBudgetRound2() && (postfillUnlocked || reliefActive)) {
                if (activeProfile === 'buildout-zero') {
                    noteBn3Gate('material-relief', 'BN3 buildout mode active - holding Agriculture boost mats at base targets (not selling) until late-spike fill begins.');
                }
                else if (activeProfile === 'late-spike') {
                    noteBn3Gate('material-relief', 'BN3 late valuation spike active - rebuilding Agriculture boost mats for the final round-2 offer push, including bounded material debt if needed.');
                }
                else if (reliefActive) {
                    noteBn3Gate('material-relief', `BN3 material relief active - trimming Agriculture boost mats to the ${activeProfile} profile to free warehouse room for Chemical and Agriculture throughput.`);
                }
                else {
                    noteBn3Gate('material-relief', `BN3 material relief cleared - restoring the standard ${baseProfile} Agriculture boost profile.`);
                }
            }
            for (const city of C.CITIES) {
                for (const mat of Object.keys(C.ROUND2_BN3_MATERIAL_TARGETS)) {
                    try {
                        if (!reliefActive) {
                            c.sellMaterial(C.DIV_AGRI, city, mat, '0', 'MP');
                            continue;
                        }
                        const stored = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0));
                        const target = Math.max(0, Number(targets?.[mat] ?? 0));
                        try {
                            c.buyMaterial(C.DIV_AGRI, city, mat, 0);
                        }
                        catch { }
                        c.sellMaterial(C.DIV_AGRI, city, mat, '0', 'MP');
                    }
                    catch { }
                }
            }
        }
        function tryBn3Round2WilsonStep(reserve, bestOffer, materialFilled, stagnantChecks) {
            if (!useBn3ExpandedTobaccoRound2() || !hasDiv(C.DIV_TOBACCO) || !materialFilled)
                return null;
            if (!isBn3LateValuationSpendReady(bestOffer, materialFilled, stagnantChecks))
                return null;
            if (!isBn3LateThroughputReady())
                return null;
            try {
                const level = c.getUpgradeLevel('Wilson Analytics');
                const target = getBn3LateWilsonTarget(bestOffer, stagnantChecks);
                if (level >= target)
                    return null;
                const cost = c.getUpgradeLevelCost('Wilson Analytics');
                const floor = reserve + C.ROUND2_BN3_LATE_WILSON_BUFFER;
                if (!canSpend(cost, floor))
                    return null;
                c.levelUpgrade('Wilson Analytics');
                bn3DynamicLateCheckCounter = 0;
                bn3DynamicLateSettleChecks = C.ROUND2_BN3_DYNAMIC_SETTLE_CHECKS;
                return `Wilson Analytics -> ${c.getUpgradeLevel('Wilson Analytics')}`;
            }
            catch {
                return null;
            }
        }
        async function manageBn3Round2Scaling(bestOffer, stagnantChecks) {
            const reserve = getBn3Round2Reserve();
            const expandedTobacco = useBn3ExpandedTobaccoRound2();
            if (expandedTobacco)
                ensureTobaccoProduct(getBn3LeanTobaccoProductReserve(reserve), bestOffer, stagnantChecks);
            const officeBuiltOut = isBn3Round2OfficeBuiltOut();
            const upgradeBuiltOut = isBn3Round2UpgradeBuiltOut();
            const warehouseBuiltOut = isBn3Round2WarehouseBuiltOut();
            const materialFilled = isBn3Round2MaterialFilled();
            if (!expandedTobacco && materialFilled && hasDiv(C.DIV_TOBACCO) &&
                getTobaccoProductStats().finishedProducts > 0 && tobaccoProducts().length < getTobaccoProductCapacity())
                ensureTobaccoProduct(reserve, bestOffer, stagnantChecks, true);
            const postfillUnlocked = isBn3HighBudgetPostfillUnlocked();
            const postfillActive = materialFilled || postfillUnlocked;
            const postfillSales = useBn3PostfillSales();
            const postfillSalesMode = getBn3PostfillSalesMode();
            const salesPivotState = !postfillSales ? 'off' : (postfillActive ? 'active' : 'armed');
            const remainingFillCost = estimateBn3RemainingMaterialSpend();
            const dummyEnabled = useBn3Round2Dummy();
            const dummyFloor = dummyEnabled ? getBn3DummySpendFloor(reserve) : null;
            if (!postfillActive) {
                bn3DynamicLateCheckCounter = 0;
                bn3DynamicLateSettleChecks = 0;
                bn3DynamicLateRecoveryBasis = 0;
                bn3DynamicLateRecoveryLabel = '';
                bn3DynamicLateRecoveryRatio = C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO;
                bn3DynamicLateRecoveryStagnation = C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION;
            }
            if (salesPivotState !== lastBn3SalesPivotState) {
                lastBn3SalesPivotState = salesPivotState;
                if (salesPivotState === 'armed') {
                    noteBn3Gate('sales-pivot', 'BN3 sales pivot armed - Agriculture will switch into the post-fill sales mix once material fill finishes.');
                }
                else if (salesPivotState === 'active') {
                    noteBn3Gate('sales-pivot', 'BN3 sales pivot active - Agriculture is now using the post-fill sales mix.');
                }
            }
            if (useBn3HighBudgetRound2() && postfillActive) {
                const agriPressure = getBn3AgriPressureSnapshot();
                if (agriPressure.severe) {
                    noteBn3Gate('high-budget-pressure', `BN3 high-budget pressure relief active - Agriculture warehouses are pinned (${(agriPressure.peak * 100).toFixed(1)}% peak), so the scaler is prioritizing Chemical support and extra headroom.`);
                }
                else if (agriPressure.moderate) {
                    noteBn3Gate('high-budget-pressure', `BN3 high-budget pressure relief active - Agriculture warehouses are running hot (${(agriPressure.peak * 100).toFixed(1)}% peak), so the scaler is leaning into Chemical throughput and more capacity.`);
                }
                if (shouldDeferBn3HighBudgetGenericUpgradesForChem()) {
                    noteBn3Gate('high-budget-upgrade-hold', 'BN3 high-budget upgrade hold active - deferring SalesBots / generic upgrades until Chemical buildout catches up.');
                }
                if (isBn3HighBudgetBuildoutMode() && !isBn3HighBudgetBuildoutHealthy(bestOffer)) {
                    noteBn3Gate('high-budget-sustainability', 'BN3 high-budget sustainability hold active - pacing Chem/Tobacco buildout until cashflow and valuation recover.');
                }
            }
            if (useBn3LeanTobRound2()) {
                try {
                    const division = c.getDivision(C.DIV_TOBACCO);
                    const { finishedProducts, highestProgress } = getTobaccoProductStats();
                    const adverts = c.getHireAdVertCount(C.DIV_TOBACCO);
                    if (division.cities.length <= 1 && finishedProducts <= 0) {
                        const triggerReady = bestOffer >= C.ROUND2_BN3_LEAN_TOB_EARLY_SUPPORT_TRIGGER ||
                            stagnantChecks >= C.ROUND2_BN3_LEAN_TOB_EARLY_SUPPORT_STAGNATION;
                        if (highestProgress < C.ROUND2_BN3_LEAN_TOB_EARLY_SUPPORT_PROGRESS) {
                            noteBn3Gate('early-support', `BN3 early support waiting for Tobacco v1 progress - currently ${highestProgress.toFixed(0)}%, wants ${C.ROUND2_BN3_LEAN_TOB_EARLY_SUPPORT_PROGRESS.toFixed(0)}% before buying a pre-v1 support city.`);
                        }
                        else if (!triggerReady) {
                            noteBn3Gate('early-support', `BN3 early support waiting for trigger - best ${formatMoney(bestOffer)} / stagnant ${stagnantChecks}, needs ${formatMoney(C.ROUND2_BN3_LEAN_TOB_EARLY_SUPPORT_TRIGGER)} or stagnation ${C.ROUND2_BN3_LEAN_TOB_EARLY_SUPPORT_STAGNATION}.`);
                        }
                        else {
                            const supportExpandCost = 4e9;
                            const supportWarehouseCost = 5e9;
                            const supportFloor = C.ROUND2_BN3_LEAN_TOB_EARLY_SUPPORT_MIN_CASH;
                            const needed = supportFloor + supportExpandCost + supportWarehouseCost;
                            if (c.getCorporation().funds < needed) {
                                noteBn3Gate('early-support', `BN3 early support waiting for a city+warehouse package - funds ${formatMoney(c.getCorporation().funds)}, needs about ${formatMoney(needed)} before the first finished Tobacco product.`);
                            }
                        }
                    }
                    if (finishedProducts <= 0 && adverts >= C.ROUND2_BN3_LEAN_TOB_ADVERT) {
                        noteBn3Gate('pre-v1-advert', `BN3 Tobacco advert holding at ${adverts} until the first Tobacco product finishes - extra AdVert levels are deferred pre-v1.`);
                    }
                }
                catch { }
            }
            const ret = (branch, action = null) => ({
                action,
                reserve,
                debug: formatRound2Debug({
                    mode: useBn3HighBudgetRound2() ? 'bn3-high' : 'bn3',
                    branch,
                    reserveBranch: 'bn3',
                    reserve: formatMoney(reserve),
                    funds: formatMoney(c.getCorporation().funds),
                    ...getRound2CorpDebugStats(),
                    ...getRound2StagnationDebugStats(),
                    ...getExpandedTobaccoDebugStats(),
                    best: formatMoney(bestOffer),
                    tobMode: expandedTobacco ? (useBn3HighBudgetRound2() ? 'high-budget' : 'lean') : 'off',
                    office9: officeBuiltOut ? 'yes' : 'no',
                    smart10: upgradeBuiltOut ? 'yes' : 'no',
                    wh2k: warehouseBuiltOut ? 'yes' : 'no',
                    fill: postfillActive ? 'yes' : 'no',
                    fillProfile: getBn3MaterialTargetProfileLabel(),
                    salesPivot: !postfillSales ? 'off' : (postfillActive ? 'active' : 'armed'),
                    salesMode: postfillSalesMode,
                    remFill: formatMoney(remainingFillCost),
                    dummy: dummyEnabled ? 'on' : 'off',
                    dummyFloor: dummyFloor === null ? undefined : formatMoney(dummyFloor),
                    stagnant: stagnantChecks,
                }),
            });
            if (useBn3HighBudgetRound2() && !c.hasUnlock(C.UNLOCKS.smartSupply)) {
                const { highestProgress, finishedProducts } = getTobaccoProductStats();
                const cost = unlockCost(C.UNLOCKS.smartSupply, 25e9);
                const floor = Math.max(reserve, reserve + 20e9);
                const shouldBuySmartSupply = bestOffer >= C.ROUND2_BN3_HIGH_BUDGET_SMART_SUPPLY_TRIGGER ||
                    highestProgress >= C.ROUND2_BN3_HIGH_BUDGET_TOB_SUPPORT_PROGRESS ||
                    finishedProducts > 0;
                if (shouldBuySmartSupply && canSpend(cost, floor)) {
                    buyUnlock(C.UNLOCKS.smartSupply);
                    stopRound1AgriSupply();
                    stopChemicalWaterSupply();
                    enableSmartSupply(C.DIV_AGRI);
                    enableSmartSupply(C.DIV_CHEM);
                    enableSmartSupply(C.DIV_TOBACCO);
                    return ret('bn3-smart-supply', 'Purchased Smart Supply');
                }
            }
            const bootstrapActions = runBn3Round2BootstrapBatch(reserve, bestOffer, stagnantChecks, postfillActive);
            if (bootstrapActions.length > 0)
                return ret('bn3-bootstrap', bootstrapActions.join(', '));
            const materialAction = await tryBn3Round2MaterialStep(reserve);
            if (materialAction)
                return ret('bn3-material', materialAction);
            const earlyPressureWarehouseAction = tryBn3HighBudgetEarlyPressureWarehouseStep(reserve, postfillActive);
            if (earlyPressureWarehouseAction)
                return ret('bn3-early-pressure-wh', earlyPressureWarehouseAction);
            const pressureWarehouseAction = tryBn3Round2PressureWarehouseStep(reserve, postfillActive);
            if (pressureWarehouseAction)
                return ret('bn3-pressure-warehouse', pressureWarehouseAction);
            const postfillStorageAction = tryBn3Round2PostfillStorageStep(reserve, postfillActive);
            if (postfillStorageAction)
                return ret('bn3-postfill-storage', postfillStorageAction);
            const salesBotAction = tryBn3Round2SalesBotStep(reserve, postfillActive);
            if (salesBotAction)
                return ret('bn3-salesbots', salesBotAction);
            const wilsonAction = tryBn3Round2WilsonStep(reserve, bestOffer, postfillActive, stagnantChecks);
            if (wilsonAction)
                return ret('bn3-wilson', wilsonAction);
            const dynamicLateAction = tryBn3DynamicLateSpendStep(reserve, bestOffer, postfillActive, stagnantChecks);
            if (dynamicLateAction)
                return ret('bn3-dynamic-late', dynamicLateAction);
            const classicProductionAction=tryClassicProductionLedSpend(reserve,bestOffer,materialFilled);
            if(classicProductionAction) return ret('bn3-classic-production-led',classicProductionAction);
            const dummyAction = expandedTobacco && postfillActive
                ? null
                : (shouldAllowBn3LateDummyCandidate(bestOffer, stagnantChecks)
                    ? tryBn3Round2DummyStep(reserve, bestOffer, postfillActive)
                    : null);
            if (dummyAction)
                return ret('bn3-dummy', dummyAction);
            if (useBn3Round2RealEstatePush()) {
                const rePushAction = await tryBn3Round2RealEstatePush(reserve);
                if (rePushAction)
                    return ret('bn3-re-push', rePushAction);
            }
            return ret('bn3-wait');
        }
        async function manageRound2Scaling(bestOffer, rpGateCleared, stagnantChecks) {
            return manageBn3Round2Scaling(bestOffer, stagnantChecks);
        }
        function getPostRound2BootstrapReserve() {
            const funds = c.getCorporation().funds;
            return Math.max(C.ROUND2_POST_ACCEPT_BOOTSTRAP_RESERVE, funds * C.ROUND2_POST_ACCEPT_BOOTSTRAP_RESERVE_PCT);
        }
        function getPostRound2TobaccoOfficeTarget(city) {
            return city === C.HQ_CITY ? C.ROUND2_POST_ACCEPT_TOB_HQ_OFFICE : C.ROUND2_POST_ACCEPT_TOB_SUPPORT_OFFICE;
        }
        function getPostRound2OfficeJobs(div, city) {
            if (div === C.DIV_TOBACCO)
                return city === C.HQ_CITY ? C.ROUND2_POST_ACCEPT_TOB_HQ_JOBS : C.ROUND2_POST_ACCEPT_TOB_SUPPORT_JOBS;
            if (div === C.DIV_AGRI)
                return C.ROUND2_POST_ACCEPT_AGRI_JOBS;
            if (div === C.DIV_CHEM)
                return C.ROUND2_POST_ACCEPT_CHEM_JOBS;
            return {};
        }
        function isPostRound2BootstrapReady() {
            if (!hasDiv(C.DIV_AGRI) || !hasDiv(C.DIV_CHEM) || !hasDiv(C.DIV_TOBACCO))
                return false;
            if (!divisionInfraReady(C.DIV_AGRI) || !divisionInfraReady(C.DIV_CHEM) || !divisionInfraReady(C.DIV_TOBACCO))
                return false;
            if (!c.hasUnlock(C.UNLOCKS.export) || !c.hasUnlock(C.UNLOCKS.smartSupply))
                return false;
            try {
                if (c.getUpgradeLevel('Smart Factories') < C.ROUND2_POST_ACCEPT_SMART_FACTORIES_TARGET)
                    return false;
                if (c.getUpgradeLevel('Smart Storage') < C.ROUND2_POST_ACCEPT_SMART_STORAGE_TARGET)
                    return false;
                if (c.getUpgradeLevel('Wilson Analytics') < C.ROUND2_POST_ACCEPT_WILSON_TARGET)
                    return false;
                if (c.getHireAdVertCount(C.DIV_TOBACCO) < C.ROUND2_POST_ACCEPT_TOB_ADVERT_TARGET)
                    return false;
            }
            catch {
                return false;
            }
            for (const city of C.CITIES) {
                try {
                    const agriOffice = c.getOffice(C.DIV_AGRI, city);
                    const tobOffice = c.getOffice(C.DIV_TOBACCO, city);
                    const chemOffice = c.getOffice(C.DIV_CHEM, city);
                    const tobTarget = getPostRound2TobaccoOfficeTarget(city);
                    if (agriOffice.size < C.ROUND2_POST_ACCEPT_AGRI_OFFICE || agriOffice.numEmployees < C.ROUND2_POST_ACCEPT_AGRI_OFFICE)
                        return false;
                    if (tobOffice.size < tobTarget || tobOffice.numEmployees < tobTarget)
                        return false;
                    if (chemOffice.size < C.ROUND2_POST_ACCEPT_CHEM_OFFICE || chemOffice.numEmployees < C.ROUND2_POST_ACCEPT_CHEM_OFFICE)
                        return false;
                    if (c.getWarehouse(C.DIV_AGRI, city).level < C.ROUND2_POST_ACCEPT_WAREHOUSE_LEVEL)
                        return false;
                    if (c.getWarehouse(C.DIV_TOBACCO, city).level < C.ROUND2_POST_ACCEPT_WAREHOUSE_LEVEL)
                        return false;
                    if (c.getWarehouse(C.DIV_CHEM, city).level < C.ROUND2_POST_ACCEPT_WAREHOUSE_LEVEL)
                        return false;
                }
                catch {
                    return false;
                }
            }
            return true;
        }
        function tryPostRound2BootstrapStep(reserve) {
            if (!hasDiv(C.DIV_CHEM)) {
                const cost = expandIndustryCost(C.IND_CHEM);
                if (canSpend(cost, reserve)) {
                    c.expandIndustry(C.IND_CHEM, C.DIV_CHEM);
                    return 'Chemical launched';
                }
                return null;
            }
            if (!hasDiv(C.DIV_TOBACCO)) {
                const cost = expandIndustryCost(C.IND_TOBACCO);
                if (canSpend(cost, reserve)) {
                    c.expandIndustry(C.IND_TOBACCO, C.DIV_TOBACCO);
                    return 'Tobacco launched';
                }
                return null;
            }
            const officeCost = getCorpOfficeInitialCost();
            const warehouseCost = getCorpWarehouseInitialCost();
            for (const [div, label] of [[C.DIV_CHEM, 'Chemical'], [C.DIV_TOBACCO, 'Tobacco']]) {
                for (const city of C.CITIES) {
                    try {
                        const cities = c.getDivision(div).cities;
                        if (!cities.includes(city)) {
                            const floor = reserve + warehouseCost;
                            if (!canSpend(officeCost, floor))
                                return null;
                            c.expandCity(div, city);
                            return `${label} expanded to ${city}`;
                        }
                        if (!c.hasWarehouse(div, city)) {
                            if (!canSpend(warehouseCost, reserve))
                                return null;
                            c.purchaseWarehouse(div, city);
                            return `${label} warehouse purchased in ${city}`;
                        }
                    }
                    catch {
                        return null;
                    }
                }
            }
            if (!c.hasUnlock(C.UNLOCKS.export)) {
                const cost = unlockCost(C.UNLOCKS.export, Infinity);
                if (!canSpend(cost, reserve))
                    return null;
                buyUnlock(C.UNLOCKS.export);
                return `Unlock ${C.UNLOCKS.export}`;
            }
            if (!c.hasUnlock(C.UNLOCKS.smartSupply)) {
                const cost = unlockCost(C.UNLOCKS.smartSupply, Infinity);
                if (!canSpend(cost, reserve))
                    return null;
                buyUnlock(C.UNLOCKS.smartSupply);
                return `Unlock ${C.UNLOCKS.smartSupply}`;
            }
            for (const [upgrade, target] of [
                ['Smart Factories', C.ROUND2_POST_ACCEPT_SMART_FACTORIES_TARGET],
                ['Smart Storage', C.ROUND2_POST_ACCEPT_SMART_STORAGE_TARGET],
                ['Wilson Analytics', C.ROUND2_POST_ACCEPT_WILSON_TARGET],
            ]) {
                try {
                    if (c.getUpgradeLevel(upgrade) >= target)
                        continue;
                    const cost = c.getUpgradeLevelCost(upgrade);
                    if (!canSpend(cost, reserve))
                        return null;
                    c.levelUpgrade(upgrade);
                    return `${upgrade} -> ${c.getUpgradeLevel(upgrade)}`;
                }
                catch {
                    return null;
                }
            }
            try {
                if (c.getHireAdVertCount(C.DIV_TOBACCO) < C.ROUND2_POST_ACCEPT_TOB_ADVERT_TARGET) {
                    const cost = c.getHireAdVertCost(C.DIV_TOBACCO);
                    if (!canSpend(cost, reserve))
                        return null;
                    c.hireAdVert(C.DIV_TOBACCO);
                    return `Tobacco advert -> ${c.getHireAdVertCount(C.DIV_TOBACCO)}`;
                }
            }
            catch {
                return null;
            }
            for (const city of C.CITIES) {
                try {
                    const tobTarget = getPostRound2TobaccoOfficeTarget(city);
                    const tobOffice = c.getOffice(C.DIV_TOBACCO, city);
                    if (tobOffice.size < tobTarget) {
                        const increase = tobTarget - tobOffice.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_TOBACCO, city, increase);
                        if (!canSpend(cost, reserve))
                            return null;
                        fillOffice(C.DIV_TOBACCO, city, tobTarget, getPostRound2OfficeJobs(C.DIV_TOBACCO, city));
                        return `Tobacco ${city} office -> ${tobTarget}`;
                    }
                    if (tobOffice.numEmployees < tobOffice.size) {
                        fillOffice(C.DIV_TOBACCO, city, tobOffice.size, getPostRound2OfficeJobs(C.DIV_TOBACCO, city));
                        return `Tobacco staffed in ${city}`;
                    }
                    assignJobs(C.DIV_TOBACCO, city, getPostRound2OfficeJobs(C.DIV_TOBACCO, city));
                }
                catch {
                    return null;
                }
            }
            for (const city of C.CITIES) {
                try {
                    const agriOffice = c.getOffice(C.DIV_AGRI, city);
                    if (agriOffice.size < C.ROUND2_POST_ACCEPT_AGRI_OFFICE) {
                        const increase = C.ROUND2_POST_ACCEPT_AGRI_OFFICE - agriOffice.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_AGRI, city, increase);
                        if (!canSpend(cost, reserve))
                            return null;
                        fillOffice(C.DIV_AGRI, city, C.ROUND2_POST_ACCEPT_AGRI_OFFICE, C.ROUND2_POST_ACCEPT_AGRI_JOBS);
                        return `Agriculture ${city} office -> ${C.ROUND2_POST_ACCEPT_AGRI_OFFICE}`;
                    }
                    if (agriOffice.numEmployees < agriOffice.size) {
                        fillOffice(C.DIV_AGRI, city, agriOffice.size, C.ROUND2_POST_ACCEPT_AGRI_JOBS);
                        return `Agriculture staffed in ${city}`;
                    }
                    assignJobs(C.DIV_AGRI, city, C.ROUND2_POST_ACCEPT_AGRI_JOBS);
                }
                catch {
                    return null;
                }
            }
            for (const city of C.CITIES) {
                try {
                    const chemOffice = c.getOffice(C.DIV_CHEM, city);
                    if (chemOffice.size < C.ROUND2_POST_ACCEPT_CHEM_OFFICE) {
                        const increase = C.ROUND2_POST_ACCEPT_CHEM_OFFICE - chemOffice.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_CHEM, city, increase);
                        if (!canSpend(cost, reserve))
                            return null;
                        fillOffice(C.DIV_CHEM, city, C.ROUND2_POST_ACCEPT_CHEM_OFFICE, C.ROUND2_POST_ACCEPT_CHEM_JOBS);
                        return `Chemical ${city} office -> ${C.ROUND2_POST_ACCEPT_CHEM_OFFICE}`;
                    }
                    if (chemOffice.numEmployees < chemOffice.size) {
                        fillOffice(C.DIV_CHEM, city, chemOffice.size, C.ROUND2_POST_ACCEPT_CHEM_JOBS);
                        return `Chemical staffed in ${city}`;
                    }
                    assignJobs(C.DIV_CHEM, city, C.ROUND2_POST_ACCEPT_CHEM_JOBS);
                }
                catch {
                    return null;
                }
            }
            for (const div of [C.DIV_AGRI, C.DIV_TOBACCO, C.DIV_CHEM]) {
                for (const city of C.CITIES) {
                    try {
                        const wh = c.getWarehouse(div, city);
                        if (wh.level >= C.ROUND2_POST_ACCEPT_WAREHOUSE_LEVEL)
                            continue;
                        const cost = c.getUpgradeWarehouseCost(div, city, 1);
                        if (!canSpend(cost, reserve))
                            return null;
                        c.upgradeWarehouse(div, city, 1);
                        return `${div} ${city} warehouse -> ${wh.level + 1}`;
                    }
                    catch {
                        return null;
                    }
                }
            }
            return null;
        }
        function runPostRound2BootstrapBatch(maxActions = 64) {
            const actions = [];
            for (let i = 0; i < maxActions; i++) {
                const reserve = getPostRound2BootstrapReserve();
                const action = tryPostRound2BootstrapStep(reserve);
                if (!action)
                    break;
                actions.push({ action, reserve });
                if (c.hasUnlock(C.UNLOCKS.smartSupply)) {
                    stopRound1AgriSupply();
                    stopChemicalWaterSupply();
                    enableSmartSupply(C.DIV_AGRI);
                    enableSmartSupply(C.DIV_CHEM);
                    enableSmartSupply(C.DIV_TOBACCO);
                }
                configureExports();
                if (isPostRound2BootstrapReady())
                    break;
            }
            return actions;
        }
        function getPhase3ChemicalReserve() {
            const chemCost = expandIndustryCost(C.IND_CHEM);
            const funds = c.getCorporation().funds;
            const gap = Math.max(0, chemCost - funds);
            if (gap <= C.PHASE3_CHEM_FREEZE_GAP) {
                return Math.max(chemCost - 2e9, funds * 0.95);
            }
            if (gap <= 20e9) {
                return Math.max(C.PHASE3_CHEM_MID_RESERVE, funds * 0.72);
            }
            return Math.max(C.PHASE3_CHEM_MIN_RESERVE, funds * 0.60);
        }
        async function investInAgricultureWhileWaitingForChemical() {
            maintainAgriSalesAndJobs({ ops: 2, eng: 3, biz: 1, mgmt: 1, rnd: 1 });
            if (!c.hasUnlock(C.UNLOCKS.smartSupply))
                maintainRound1AgriSupply();
            tryResearch(C.DIV_AGRI, C.MAT_RESEARCH);
            const reserve = getPhase3ChemicalReserve();
            const corpFunds = () => c.getCorporation().funds;
            for (const city of C.CITIES) {
                try {
                    const off = c.getOffice(C.DIV_AGRI, city);
                    if (off.size < C.PHASE3_AGRI_TARGET_OFFICE) {
                        const increase = C.PHASE3_AGRI_TARGET_OFFICE - off.size;
                        const cost = c.getOfficeSizeUpgradeCost(C.DIV_AGRI, city, increase);
                        if (corpFunds() - cost >= reserve) {
                            fillOffice(C.DIV_AGRI, city, C.PHASE3_AGRI_TARGET_OFFICE, { ops: 2, eng: 3, biz: 1, mgmt: 1, rnd: 1 });
                        }
                    }
                    else {
                        fillOffice(C.DIV_AGRI, city, off.size, { ops: 2, eng: 3, biz: 1, mgmt: 1, rnd: 1 });
                    }
                }
                catch { }
                try {
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    if (wh.level < C.PHASE3_AGRI_TARGET_WAREHOUSE) {
                        const cost = c.getUpgradeWarehouseCost(C.DIV_AGRI, city, 1);
                        if (corpFunds() - cost >= reserve) {
                            c.upgradeWarehouse(C.DIV_AGRI, city, 1);
                        }
                    }
                }
                catch { }
            }
            try {
                while (c.getHireAdVertCount(C.DIV_AGRI) < C.PHASE3_AGRI_TARGET_ADVERT) {
                    const cost = c.getHireAdVertCost(C.DIV_AGRI);
                    if (corpFunds() - cost < reserve)
                        break;
                    c.hireAdVert(C.DIV_AGRI);
                }
            }
            catch { }
            for (const upg of ['Smart Factories', 'Smart Storage']) {
                try {
                    while (c.getUpgradeLevel(upg) < C.PHASE3_AGRI_GLOBAL_UPGRADE_TARGET) {
                        const cost = c.getUpgradeLevelCost(upg);
                        if (corpFunds() - cost < reserve)
                            break;
                        c.levelUpgrade(upg);
                    }
                }
                catch { }
            }
            await refreshBoosts(C.DIV_AGRI, AGRI_BOOST.factors, AGRI_BOOST.sizes, AGRI_BOOST.mats);
        }
        // Docs: "Buy tea / throw party every cycle. Maintain maximum energy/morale."
        function boostMorale(...divs) {
            kickCorpMoraleWorker(divs, false);
        }
        // Spike-mode morale management: bypasses the upkeep floor check entirely.
        // During debt-spike, funds are deeply negative but tea ($500k) and minimum
        // parties ($100k) are rounding error vs. $400B material debt safe to spend.
        // Only triggers at crisis thresholds, not the normal 98% maintenance level.
        function boostMoraleSpike(...divs) {
            kickCorpMoraleWorker(divs, true);
        }
        //  Research (with RP threshold enforcement) 
        function getResearchSpendThreshold(div, name) {
            if (C.PRODUCTION_RESEARCH.has(name))
                return 10;
            // After round-3 setup, TA2 is no longer a product-quality tradeoff.
            // Research it as soon as its RP cost is available instead of waiting for
            // a full 2x-cost buffer.
            if (phase >= 7 && div === C.DIV_TOBACCO && name === 'Market-TA.II')
                return 1;
            return 2;
        }
        function tryResearch(div, queue) {
            try {
                let availableRp = c.getDivision(div).researchPoints;
                for (const name of queue) {
                    if (c.hasResearched(div, name))
                        continue;
                    const cost = c.getResearchCost(div, name);
                    const threshold = getResearchSpendThreshold(div, name);
                    if (availableRp < cost * threshold)
                        continue;
                    try {
                        c.research(div, name);
                        availableRp -= cost;
                        log(ns, `INFO: Research purchased ${div}:${name}`, true, 'info');
                    }
                    catch { }
                }
            }
            catch {
                kickCorpResearchWorker();
            }
        }
        //  Upgrades 
        // All names are exact CorpUpgradeName enum VALUES (not keys).
        function buyUpgrades(upgs, mult) {
            const funds = c.getCorporation().funds;
            for (const upg of upgs)
                try {
                    if (funds > c.getUpgradeLevelCost(upg) * mult)
                        c.levelUpgrade(upg);
                }
                catch { }
        }
        //  Product pricing 
        // setProductMarketTA2 sets auto-pricing only.
        // sellProduct must ALSO be called to configure the sell AMOUNT (MAX).
        // Without this the product sells 0 units if the amount was never set.
        function priceProducts() {
            kickCorpPriceWorker();
        }
        if (phase <= 3) {
            handoffToOrchestrator(`Reconciled to phase ${phase}; /corp/corp-round2-wait.js handles phase 4 only, so control is returning to /corp/corp-setup.js.`);
            return;
        }
        // 
        // PHASE 4 Wait for and accept investment round 2
        // 
        function isBn3HighBudgetRound2ShellReady() {
            if (!c.hasUnlock(C.UNLOCKS.export) || !hasDiv(C.DIV_CHEM) || !hasDiv(C.DIV_TOBACCO))
                return false;
            try {
                for (const city of C.PHASE3_CHEM_START_CITIES) {
                    const wh = c.getWarehouse(C.DIV_CHEM, city);
                    const off = c.getOffice(C.DIV_CHEM, city);
                    if ((wh.level ?? 0) < C.PHASE3_CHEM_INITIAL_WAREHOUSE)
                        return false;
                    if ((off.size ?? 0) < C.PHASE3_CHEM_INITIAL_OFFICE || (off.numEmployees ?? 0) < C.PHASE3_CHEM_INITIAL_OFFICE)
                        return false;
                }
                for (const city of C.PHASE3_TOB_START_CITIES) {
                    if (!c.hasWarehouse(C.DIV_TOBACCO, city))
                        return false;
                    const off = c.getOffice(C.DIV_TOBACCO, city);
                    if ((off.size ?? 0) < C.PHASE3_TOB_INITIAL_HQ_OFFICE || (off.numEmployees ?? 0) < C.PHASE3_TOB_INITIAL_HQ_OFFICE)
                        return false;
                }
            }
            catch {
                return false;
            }
            return tobaccoProducts().length > 0;
        }
        async function ensureBn3HighBudgetRound2ShellRecovered() {
            if (isBn3HighBudgetRound2ShellReady())
                return;
            log(ns, 'INFO: BN3 high-budget recovery - rebuilding any missing Chem/Tob/Export shell pieces before the round-2 wait.', true, 'warning');
            await launchBn3HighBudgetPhase3Shell();
            log(ns, 'INFO: BN3 high-budget recovery complete - phase-3 shell is back in sync.', true, 'info');
        }
        if (phase <= 4) {
            log(ns, `INFO: Waiting for round-2 offer  ${formatMoney((useBn3Hard5tGoal() ? C.MIN_ROUND2 : offerGoal(policy,2,C.MIN_ROUND2)))}...`, true);
            log(ns, 'INFO: BN3 high-budget route enabled - full Agri/Chem/Tob setup, earlier Chem/Tob support, and stronger Tobacco product warmup before the late valuation spend phase.', true, 'info');
            if (useBn3Hard5tGoal()) {
                log(ns, 'INFO: BN3 hard 5t goal enabled - pragmatic accept is disabled and round 2 will wait for 5.000t.', true, 'info');
            }
            else if (useBn3SoftAccept()) {
                log(ns, 'INFO: BN3 soft accept enabled - round 2 can settle slightly below the absolute peak once the buildout is ready.', true, 'info');
            }
            if (useBn3Round2Dummy()) {
                log(ns, 'INFO: BN3 dummy route enabled - spending only protected surplus on a Restaurant valuation dummy.', true, 'info');
            }
            if (useBn3PostfillSales()) {
                log(ns, 'INFO: BN3 post-fill sales mode enabled - shifting Agriculture into a balanced sales-heavy office mix after the material fill completes.', true, 'info');
            }
            if (useBn3Round2SalesBots()) {
                log(ns, 'INFO: BN3 SalesBots mode enabled - using protected post-fill surplus on a small ABC SalesBots bump.', true, 'info');
            }
            if (useBn3PostfillStorage()) {
                log(ns, 'INFO: BN3 post-fill storage mode enabled - using protected post-fill surplus on extra Smart Storage when warehouses stay pinned.', true, 'info');
            }
            if (useBn3HeadroomFill()) {
                log(ns, 'INFO: BN3 headroom-fill mode enabled - trimming the material stack to a 90% profile to leave more permanent warehouse room.', true, 'info');
            }
            await ensureBn3HighBudgetRound2ShellRecovered();
            // Initialise warehouse tracking for boost refresh.
            for (const div of useBn3Round2() ? [C.DIV_AGRI] : [C.DIV_AGRI, C.DIV_CHEM])
                for (const city of C.CITIES)
                    try {
                        prevWHCapacity[`${div}|${city}`] = c.getWarehouse(div, city).size;
                    }
                    catch { }
            let rpGateCleared = false;
            let bestRound2Offer = 0;
            let lastMeaningfulRound2Offer = 0;
            let stagnantRound2Checks = 0;
            let bn3PragmaticFloorChecks = 0;
            let lastRound2Debug = '';
            latestRound2Offer = 0;
            latestMeaningfulRound2Offer = 0;
            latestRound2StagnantNeed = 0;
            latestBn3PragmaticFloorChecks = 0;
            lastRound2AssetProxy = null;
            lastBn3SalesPivotState = '';
            bn3HighBudgetPostfillUnlocked = false;
            bn3LeanTobSpikeUnlocked = false;
            bn3LeanTobPreSpikeDummySettleCounter = 0;
            bn3HighBudgetSupportTurn = 0;
            bn3DynamicLateCheckCounter = 0;
            bn3DynamicLateSettleChecks = 0;
            bn3DynamicLateRecoveryBasis = 0;
            bn3DynamicLateRecoveryLabel = '';
            bn3DynamicLateRecoveryRatio = C.ROUND2_BN3_DYNAMIC_RECOVERY_RATIO;
            bn3DynamicLateRecoveryStagnation = C.ROUND2_BN3_DYNAMIC_RECOVERY_STAGNATION;
            if(plateauProfile==='conditional'){plateauState.entryAt=Date.now();plateauState.meaningfulAt=plateauState.entryAt;}
            while (true) {
                await waitCycles(1);
                // Tick down the pre-spike dummy settle counter each cycle.
                if (bn3LeanTobPreSpikeDummySettleCounter > 0)
                    bn3LeanTobPreSpikeDummySettleCounter--;
                // During the debt-spike fill, normal morale upkeep is blocked (funds < 0).
                // Use the spike-mode function which bypasses the floor check at crisis thresholds.
                if (useBn3LeanTobRound2() && isLeanTobSpikeUnlocked()) {
                    boostMoraleSpike(C.DIV_TOBACCO, C.DIV_AGRI);
                }
                else {
                    boostMorale(C.DIV_TOBACCO, C.DIV_AGRI, C.DIV_CHEM);
                }
                maintainPreRound2SupplyState();
                configureExports();
                maintainBn3Round2MaterialRelief();
                if (useBn3HighBudgetRound2()) {
                    maintainChemTobPlantRelief();
                    maintainChemicalsRelief();
                }
                const preserveAggressiveOffer = shouldPreserveAggressiveRound2(bestRound2Offer, rpGateCleared, stagnantRound2Checks);
                const stabilizeBn3Offer = shouldStabilizeBn3Round2Offer(bestRound2Offer, stagnantRound2Checks);
                if (stabilizeBn3Offer) {
                    noteBn3Gate('peak-stabilize', 'BN3 peak stabilize active - holding Agriculture on the standard post-fill mix near the current best offer.');
                }
                maintainRound2DivisionState(preserveAggressiveOffer, stabilizeBn3Offer);
                // Price finished products (sellProduct required even when TA2 active).
                priceProducts();
                // Research with RP threshold (50% general, 10% production).
                tryResearch(C.DIV_TOBACCO, C.TOB_RESEARCH);
                tryResearch(C.DIV_AGRI, C.MAT_RESEARCH);
                tryResearch(C.DIV_CHEM, C.MAT_RESEARCH);
                // Wilson must be bought BEFORE Advert it multiplies future Advert benefit (not retroactive).
                // Docs: "Buy Wilson if you can afford it, then use 20% of funds on Advert."
                try {
                    const wCost = c.getUpgradeLevelCost('Wilson Analytics');
                    if (c.getCorporation().funds > wCost * 2)
                        c.levelUpgrade('Wilson Analytics');
                }
                catch { }
                if (false)
                    buyUpgrades([
                        'Smart Factories', 'Smart Storage',
                        'Nuoptimal Nootropic Injector Implants', // Correct spacing
                        'Neural Accelerators', 'FocusWires', 'Speech Processor Implants',
                        'ABC SalesBots',
                    ], 1.5);
                // Advert for Tobacco after Wilson.
                try {
                    const funds = c.getCorporation().funds;
                    const advCost = c.getHireAdVertCost(C.DIV_TOBACCO);
                    if (false && funds > advCost && advCost < funds * 0.2)
                        c.hireAdVert(C.DIV_TOBACCO);
                }
                catch { }
                // Re-apply boosts if SmartStorage has expanded warehouse capacity.
                if (!useBn3Round2()) {
                    await refreshBoosts(C.DIV_AGRI, AGRI_BOOST.factors, AGRI_BOOST.sizes, AGRI_BOOST.mats);
                    await refreshBoosts(C.DIV_CHEM, CHEM_BOOST.factors, CHEM_BOOST.sizes, CHEM_BOOST.mats);
                }
                // Dummy Restaurant divisions each adds 12 office+warehouse pairs,
                // boosting private valuation by .1 (~10% better round-2 offer).
                try {
                    if (false)
                        for (let i = 1; i <= 5; i++) {
                            const dName = `Dummy-${i}`;
                            if (c.getCorporation().divisions.includes(dName))
                                continue;
                            if (c.getCorporation().funds < 80e9)
                                break;
                            c.expandIndustry('Restaurant', dName);
                            for (const city of C.CITIES) {
                                try {
                                    c.expandCity(dName, city);
                                }
                                catch { }
                                try {
                                    c.purchaseWarehouse(dName, city);
                                }
                                catch { }
                            }
                            log(ns, `INFO: Created ${dName} (valuation dummy, +10% offer).`, true, 'info');
                            break; // One per iteration re-check funds next loop.
                        }
                }
                catch { }
                // RP gate log progress toward quality-loop threshold.
                if (!useBn3Round2() && !rpGateCleared) {
                    try {
                        const agriRP = c.getDivision(C.DIV_AGRI).researchPoints;
                        const chemRP = c.getDivision(C.DIV_CHEM).researchPoints;
                        if (agriRP >= C.RP_TARGET_AGRI && chemRP >= C.RP_TARGET_CHEM) {
                            rpGateCleared = true;
                            log(ns, `INFO: RP targets met (Agri=${agriRP.toFixed(0)}, Chem=${chemRP.toFixed(0)}). Quality loop is strong.`, true, 'success');
                        }
                        else {
                            log(ns, `  RP: Agri=${agriRP.toFixed(0)}/${C.RP_TARGET_AGRI}  Chem=${chemRP.toFixed(0)}/${C.RP_TARGET_CHEM}`, false);
                        }
                    }
                    catch { }
                }
                const offer = c.getInvestmentOffer();
                updateClassicPlateauObserved(offer);
                if (offer.funds > bestRound2Offer) {
                    bestRound2Offer = offer.funds;
                }
                latestRound2Offer = offer.funds;
                const meaningfulGain = Math.max(C.ROUND2_STAGNATION_ABS, lastMeaningfulRound2Offer * C.ROUND2_STAGNATION_PCT);
                if (offer.funds >= lastMeaningfulRound2Offer + meaningfulGain) {
                    lastMeaningfulRound2Offer = offer.funds;
                    stagnantRound2Checks = 0;
                }
                else {
                    stagnantRound2Checks++;
                }
                // Detect and rebase a boost-mat liquidation spike. The boost-mat sell-off
                // generates a large temporary revenue burst that pins lastMeaningfulRound2Offer
                // far above the real ongoing baseline. Once:
                //   ｢ high-budget postfill is active (boost mats sold/zeroed),
                //   ｢ the corp is still in buildout mode (not yet late-spike ready),
                //   ｢ the offer has dropped more than 60% below the watermark, and
                //   ｢ stagnation has been confirmed for 50+ cycles,
                // rebase the watermark to the current offer so the stagnation counter
                // reflects real progress from the post-liquidation baseline.
                if (useBn3HighBudgetRound2() &&
                    isBn3HighBudgetPostfillUnlocked() &&
                    !isBn3HighBudgetLateSpikeReady() &&
                    stagnantRound2Checks >= C.ROUND2_BN3_HIGH_BUDGET_POSTLIQ_RESET_STAGNATION &&
                    lastMeaningfulRound2Offer > 0 &&
                    offer.funds < lastMeaningfulRound2Offer * C.ROUND2_BN3_HIGH_BUDGET_POSTLIQ_RESET_RATIO &&
                    estimateBn3RemainingMaterialSpend() <= 0) {
                    log(ns, `INFO: BN3 post-liquidation baseline reset stagnation watermark was ${formatMoney(lastMeaningfulRound2Offer)} (boost-mat spike); rebasing to current offer ${formatMoney(offer.funds)}.`, true, 'info');
                    lastMeaningfulRound2Offer = offer.funds;
                    stagnantRound2Checks = 0;
                }
                const nextMeaningfulGain = Math.max(C.ROUND2_STAGNATION_ABS, lastMeaningfulRound2Offer * C.ROUND2_STAGNATION_PCT);
                if (useBn3Round2() && useBn3LeanTobRound2() && offer.funds >= C.ROUND2_BN3_PRAGMATIC_ACCEPT_FLOOR) {
                    bn3PragmaticFloorChecks++;
                }
                else {
                    bn3PragmaticFloorChecks = 0;
                }
                latestMeaningfulRound2Offer = lastMeaningfulRound2Offer;
                latestRound2StagnantNeed = Math.max(0, lastMeaningfulRound2Offer + nextMeaningfulGain - offer.funds);
                latestBn3PragmaticFloorChecks = bn3PragmaticFloorChecks;
                log(ns, `  Round ${offer.round} offer: ${formatMoney(offer.funds)} (best ${formatMoney(bestRound2Offer)})`, false);
                if (offer.round > 2) {
                    resetBn3HighBudgetPostTargetState();
                    log(ns, 'INFO: Round 2 already accepted.', true, 'info');
                    break;
                }
                const highBudgetAcceptDecision = offer.round === 2
                    ? getBn3HighBudgetPostTargetAcceptDecision(offer.funds, bestRound2Offer, stagnantRound2Checks)
                    : null;
                const highBudgetAcceptTarget = highBudgetAcceptDecision?.acceptTarget ?? (useBn3Hard5tGoal() ? C.MIN_ROUND2 : offerGoal(policy,2,C.MIN_ROUND2));
                if (offer.round === 2 &&
                    !highBudgetAcceptDecision?.hold &&
                    (offer.funds >= highBudgetAcceptTarget || highBudgetAcceptDecision?.forceAccept)) {
                    if (!confirmOffer(c,2,Math.max(offer.funds,300e9-c.getCorporation().funds))) { await ns.sleep(1000); continue; }
                    log(ns, highBudgetAcceptDecision?.acceptReason
                        ? `INFO: Accepted Round 2 BN3 ${highBudgetAcceptDecision.acceptReason} - received ${formatMoney(offer.funds)} (best ${formatMoney(bestRound2Offer)}).`
                        : `INFO: Accepted Round 2 received ${formatMoney(offer.funds)}!`, true, 'success');
                    break;
                }
                const bn3AcceptReason = offer.round === 2
                    ? getBn3Round2AcceptReason(offer.funds, bestRound2Offer, stagnantRound2Checks, bn3PragmaticFloorChecks)
                    : null;
                if (bn3AcceptReason) {
                    if (!confirmOffer(c,2,Math.max(offer.funds,300e9-c.getCorporation().funds))) { await ns.sleep(1000); continue; }
                    log(ns, `INFO: Accepted Round 2 BN3 ${bn3AcceptReason} - received ${formatMoney(offer.funds)} (best ${formatMoney(bestRound2Offer)}).`, true, 'success');
                    break;
                }
                const scaling = await manageRound2Scaling(bestRound2Offer, rpGateCleared, stagnantRound2Checks);
                if (scaling.debug && (scaling.debug !== lastRound2Debug || scaling.action)) {
                    log(ns, `  Round 2 debug: ${scaling.debug}`, false);
                    lastRound2Debug = scaling.debug;
                }
                if (scaling.action) {
                    log(ns, `  Round 2 scaling: ${scaling.action} (reserve ${formatMoney(scaling.reserve)})`, false);
                }
                if (!useBn3Round2()) {
                    await refreshBoosts(C.DIV_AGRI, AGRI_BOOST.factors, AGRI_BOOST.sizes, AGRI_BOOST.mats);
                    await refreshBoosts(C.DIV_CHEM, CHEM_BOOST.factors, CHEM_BOOST.sizes, CHEM_BOOST.mats);
                }
            }
            await waitCycles(1);
            writePhase(5);
            phase = 5;
        }
        // Chain back to orchestrator when this script's phases are done
        handoffToOrchestrator('Phase 4 is complete; returning control to /corp/corp-setup.js for the next corporation phase.');
    };
    await runMainBody().catch((error) => {
        reportFatal('main', error);
        throw error;
    });
}
