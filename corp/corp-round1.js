import { resolveStrategy, planJointCityBoost } from '/corp/r1-strategy-screen.js';
import { corporateRequestPath, corporatePrice } from '/corp/liquidity.js';
import { readProfile, privateLimit, target as offerGoal, accept as confirmOffer } from '/corp/economics.js';
/**
* Corporation round-1 bootstrap.
*
* Handles phases 0-2 only:
* - create the corporation
* - build the Agriculture shell and initial boost setup
* - wait for and accept the round-1 investment
*
* When round 1 is done, this script writes phase 3 and chains back to
* /corp/corp-setup.js.
*
* @param {NS} ns
*/
import { formatMoney } from '/helpers.js';
import { PRIVATE_STAGE_TARGETS, PRIVATE_STAGE_STRETCH_TARGETS, clamp, formatEta, estimateFundsWaitSeconds, combineRelativeGains, getPrivateOfferThreshold, optimalBoosts, } from '/corp/corp-optimizer-shared.js';
import { COMMON as C, ROUND1_CONSTANTS as R1} from '/corp/corp-constants.js';
// Names
function parseOptions(ns) {
    const defaults = Object.fromEntries([...R1.argsSchema,['round1-strategy','baseline']]);
    const opts = { ...defaults };
    for (let i = 0; i < ns.args.length; i++) {
        const arg = ns.args[i];
        if (typeof arg !== 'string' || !arg.startsWith('--'))
            continue;
        const rawKey = arg.slice(2);
        const key = R1.ARG_ALIASES[rawKey] ?? rawKey;
        if (!(key in opts))
            continue;
        const defaultValue = defaults[key];
        if (typeof defaultValue === 'boolean') {
            opts[key] = true;
        }
        else if (i + 1 < ns.args.length) {
            opts[key] = ns.args[++i];
        }
    }
    return opts;
}
export async function main(ns) {
    const opts = parseOptions(ns);
    const strategyName=String(opts['round1-strategy']);
    const strategy=resolveStrategy(strategyName);
    ns.disableLog('ALL');
    ns.clearLog();
    ns.ui.openTail();
    ns.tprint(`INFO: Round1 startup - args=${JSON.stringify(ns.args)}`);
    const c = ns.corporation;
    const policy = readProfile(ns);
    if (strategy) ns.tprint('R1_STRATEGY_ACTIVE '+JSON.stringify({name:strategyName,valuation:policy.value,settings:strategy}));
    let bn3HighBudgetRound2Locked = false;
    let bn3HighBudgetRound2StartFunds = 0;
    function log(ns, message, _terminal = false, _level = 'info') {
        ns.print(String(message));
    }
    // Debug mode 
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
            pr(`≫煤・CORP DEBUG #${_dbgCycle} ≫煤・ phase=${phaseVal}  state=${corp.state}`);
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
    function getPersistedBn3Round2Route() {
        if (!useBn3Round2())
            return null;
        const route = String(readSetupRoute()?.bn3Round2 ?? '').toLowerCase();
        return ['high', 'lean', 'classic'].includes(route) ? route : null;
    }
    function restorePersistedBn3Round2State() {
        const savedRoute = readSetupRoute();
        const route = String(savedRoute?.bn3Round2 ?? '').toLowerCase();
        if (route !== 'high')
            return;
        const persistedStartFunds = Number(savedRoute?.startFunds ?? 0);
        bn3HighBudgetRound2Locked = true;
        bn3HighBudgetRound2StartFunds = Math.max(bn3HighBudgetRound2StartFunds, Number.isFinite(persistedStartFunds) ? persistedStartFunds : 0, policy.expanded ? C.ROUND2_BN3_HIGH_BUDGET_FUNDS_TRIGGER : 0);
    }
    function useBn3Round2() {
        return opts['bn3-round2'] || opts['legacy-round2'];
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
        if (!useBn3Round2())
            return false;
        if (opts['bn3-lean-tob-round2'])
            return false;
        if (opts['bn3-no-lean-tob-round2'])
            return true;
        const persistedRoute = getPersistedBn3Round2Route();
        if (persistedRoute === 'high')
            return true;
        if (persistedRoute === 'lean' || persistedRoute === 'classic')
            return false;
        if (bn3HighBudgetRound2Locked)
            return true;
        try {
            const corp = c.getCorporation();
            if (!corp || corp.public)
                return false;
            return Number(corp.funds ?? 0) >= policy.expanded ? C.ROUND2_BN3_HIGH_BUDGET_FUNDS_TRIGGER : 0;
        }
        catch {
            return false;
        }
    }
    function useBn3LeanTobRound2() {
        if (!useBn3Round2())
            return false;
        if (opts['bn3-lean-tob-round2'])
            return true;
        if (opts['bn3-no-lean-tob-round2'])
            return false;
        const persistedRoute = getPersistedBn3Round2Route();
        if (persistedRoute === 'lean')
            return true;
        if (persistedRoute === 'high' || persistedRoute === 'classic')
            return false;
        return !useBn3HighBudgetRound2();
    }
    function useBn3ExpandedTobaccoRound2() {
        return useBn3LeanTobRound2() || useBn3HighBudgetRound2();
    }
    function useAggressiveRound2Targets() {
        return opts['aggressive-round2'] || useBn3HighBudgetRound2();
    }
    function useBn3LeanTobSupport() {
        return useBn3LeanTobRound2();
    }
    function useBn3LeanTobHQPush() {
        return useBn3LeanTobRound2();
    }
    function useBn3Hard5tGoal() {
        return useBn3Round2() && opts['bn3-hard-5t-goal'];
    }
    function useBn3SoftAccept() {
        if (useBn3Hard5tGoal())
            return false;
        return opts['bn3-soft-accept'] || useBn3LeanTobRound2();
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
    function canInferBn3HighBudgetShell() {
        if (!useBn3Round2() || opts['bn3-lean-tob-round2'])
            return false;
        try {
            if (!c.hasCorporation())
                return false;
            const corp = c.getCorporation();
            if (!corp || corp.public)
                return false;
            if (!hasDiv(C.DIV_CHEM) || !hasDiv(C.DIV_TOBACCO) || !c.hasUnlock(C.UNLOCKS.export))
                return false;
            return c.getDivision(C.DIV_CHEM).cities.includes(C.HQ_CITY) && c.getDivision(C.DIV_TOBACCO).cities.includes(C.HQ_CITY);
        }
        catch {
            return false;
        }
    }
    function lockBn3HighBudgetRound2Profile(baselineFunds = null) {
        if (!useBn3Round2() || opts['bn3-lean-tob-round2'])
            return false;
        if (bn3HighBudgetRound2Locked)
            return true;
        const inferred = canInferBn3HighBudgetShell();
        let funds = Number(baselineFunds ?? 0);
        if (!Number.isFinite(funds) || funds <= 0) {
            try {
                funds = Number(c.getCorporation().funds ?? 0);
            }
            catch {
                funds = 0;
            }
        }
        if (!(opts['bn3-no-lean-tob-round2'] || funds >= policy.expanded ? C.ROUND2_BN3_HIGH_BUDGET_FUNDS_TRIGGER : 0 || inferred))
            return false;
        bn3HighBudgetRound2Locked = true;
        bn3HighBudgetRound2StartFunds = Math.max(bn3HighBudgetRound2StartFunds, funds, inferred ? policy.expanded ? C.ROUND2_BN3_HIGH_BUDGET_FUNDS_TRIGGER : 0 : 0);
        writeSetupRoute('high', bn3HighBudgetRound2StartFunds);
        return true;
    }
    function getRound1Target() {
        return offerGoal(policy,1,C.ROUND1_ROUTE_TARGET);
    }
    function getRound1SoftFloor() {
        return offerGoal(policy,1,C.ROUND1_ROUTE_SOFT_FLOOR);
    }
    function getRound1StagnationLimit() {
        return C.ROUND1_ROUTE_STAGNATION_LIMIT;
    }
    function getRound1SmartStorageTarget() {
        return strategy?.storage ?? C.ROUND1_ROUTE_SMART_STORAGE_TARGET;
    }
    function getRound1WarehouseTarget() {
        return strategy?.warehouse ?? C.ROUND1_ROUTE_WAREHOUSE_TARGET;
    }
    function getRound1AdvertTarget() {
        return strategy?.advert ?? C.ROUND1_ROUTE_ADVERT_TARGET;
    }
    function round1OfferGate(base) { return strategy ? base*(getRound1Target()/C.ROUND1_ROUTE_TARGET) : base; }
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
    function getExperimentalRound1PrepCashReserve() {
        if (!useRound1Route())
            return 0;
        const buffer = C.ROUND1_ROUTE_PREP_RESERVE_BUFFER;
        try {
            if (c.getUpgradeLevel('Smart Storage') < getRound1SmartStorageTarget()) {
                return buffer + Math.max(0, Number(c.getUpgradeLevelCost('Smart Storage') ?? 0));
            }
        }
        catch { }
        try {
            if (c.getHireAdVertCount(C.DIV_AGRI) < getRound1AdvertTarget()) {
                return buffer + Math.max(0, Number(c.getHireAdVertCost(C.DIV_AGRI) ?? 0));
            }
        }
        catch { }
        try {
            const warehouseTarget = getRound1WarehouseTarget();
            let cheapestWarehouse = Infinity;
            for (const city of C.CITIES) {
                const wh = c.getWarehouse(C.DIV_AGRI, city);
                if (wh.level >= warehouseTarget)
                    continue;
                const cost = Number(c.getUpgradeWarehouseCost(C.DIV_AGRI, city, 1) ?? Infinity);
                if (Number.isFinite(cost))
                    cheapestWarehouse = Math.min(cheapestWarehouse, cost);
            }
            if (Number.isFinite(cheapestWarehouse)) {
                return buffer + Math.max(0, cheapestWarehouse);
            }
        }
        catch { }
        return 0;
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
    function isBn3HighBudgetProductCycleReady(bestOffer = 0, stagnantChecks = 0) {
        if (!useBn3HighBudgetRound2() || !hasDiv(C.DIV_TOBACCO))
            return true;
        if (!isBn3HighBudgetPostfillUnlocked())
            return true;
        const { finishedProducts } = getTobaccoProductStats();
        if (finishedProducts <= 0)
            return true;
        if (isBn3HighBudgetLateSpikeReady())
            return true;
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
    function getMoraleUpkeepFloor() {
        const finance = getRound2FinanceSnapshot();
        const raw = Math.max(C.CORP_MORALE_UPKEEP_MIN_FUNDS, finance.expenses * C.CORP_MORALE_UPKEEP_RESERVE_SECS);
        // Cap so morale spending stays net-positive each cycle.
        // funds*0.9 was too permissive: 10 offices ($500k tea + $250k party)
        // every 30s = $15M/min vs only ~$8.7M/min profit rapid fund drain.
        // Instead, keep at least one cycle's worth of profit as a spending buffer,
        // so the most we spend on morale in any cycle is bounded by what we earn.
        const profitBudget = finance.profit > 0
            ? Math.max(C.CORP_TEA_COST * 2, finance.profit * C.CYCLE_SECS)
            : C.CORP_TEA_COST * 2;
        return Math.min(raw, Math.max(0, finance.funds - profitBudget));
    }
    function getOfficeSpendKey(div, city) {
        return `${div}|${city}`;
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
    function isBn3HighBudgetBuildoutMode() {
        return useBn3HighBudgetRound2() &&
            isBn3HighBudgetPostfillUnlocked() &&
            !isBn3HighBudgetLateSpikeReady();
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
        const nextProfile = isBn3HighBudgetLateSpikeReady() ? 'late-spike' : 'buildout-zero';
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
        return useBn3Round2() && !useBn3HighBudgetRound2();
    }
    function delayTobaccoUntilPostRound2() {
        if (useBn3LeanTobRound2())
            return false;
        if (useBn3HighBudgetRound2())
            return false;
        if (useBn3Round2())
            return true;
        return C.DELAY_TOBACCO_UNTIL_POST_ROUND2 && !opts['aggressive-round2'];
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
    function getBoostConfig(industry, fallbackFactors, fallbackSizes, mats) {
        try {
            const data = c.getIndustryData(industry);
            return {
                factors: [
                    data.realEstateFactor ?? fallbackFactors[0],
                    data.hardwareFactor ?? fallbackFactors[1],
                    data.robotFactor ?? fallbackFactors[2],
                    data.aiCoreFactor ?? fallbackFactors[3],
                ],
                sizes: mats.map((mat, i) => c.getMaterialData(mat)?.size ?? fallbackSizes[i]),
                mats: [...mats],
            };
        }
        catch {
            return { factors: [...fallbackFactors], sizes: [...fallbackSizes], mats: [...mats] };
        }
    }
    // Industry and material metadata require ownership, even before the first division.
    const founding = !c.hasCorporation();
    if (founding) {
        log(ns, `INFO: Creating "${C.CORP_NAME}"...`, true, 'info');
        const inBn3 = ns.getResetInfo().currentNode === 3;
        if (ns.args.includes('--auto-funded')) {
            const plan = JSON.parse(ns.read('/Temp/corp-funding.txt') || '{}');
            const epoch=ns.getResetInfo();
            const cashFloor=corporatePrice+plan.protectedCash;
            const validPilot=!plan.liquidityPilot || (plan.aug===epoch.lastAugReset && plan.nodeReset===epoch.lastNodeReset &&
                Number.isInteger(plan.owner) && ns.isRunning(plan.owner) && plan.reason==='manual self-funding' &&
                Number.isFinite(plan.protectedCash) && plan.protectedCash>=8e9 && plan.protectedCash<=20e9 &&
                c.canCreateCorporation(true)==='Success');
            if (!plan.launch || plan.seed || plan.node !== epoch.currentNode || !validPilot ||
                !Number.isFinite(plan.now) || Date.now() < plan.now || Date.now() - plan.now > (plan.liquidityPilot?15000:60000) ||
                !(ns.getServerMoneyAvailable('home') >= (plan.liquidityPilot?cashFloor:Math.max(Number(ns.read('reserve.txt') || 0),cashFloor)))) {
                ns.print('Funding changed. Deferring corporation creation.');
                return;
            }
        }
        if (!c.createCorporation(C.CORP_NAME, !inBn3 || opts['self-fund'])) {
            log(ns, `ERROR: Could not create corp. ${inBn3 ? 'Need SF3.' : 'Need SF3 or $150B.'}`, true, 'error');
            return;
        }
        ns.write('/Temp/corp-funding.txt', JSON.stringify({created:true}), 'w');
        if(ns.read(corporateRequestPath)) ns.write(corporateRequestPath,'','w');
        if (!c.hasCorporation()) return;
        writePhase(0);
        writeSetupRoute(null);
        ns.rm(C.SETUP_DONE_FLAG, 'home');
    }
    const AGRI_BOOST = getBoostConfig(C.IND_AGRI, C.AGRI_FACTORS, C.AGRI_SIZES, C.AGRI_MATS);
    const CHEM_BOOST = getBoostConfig(C.IND_CHEM, C.CHEM_FACTORS, C.CHEM_SIZES, C.CHEM_MATS);
    const TOB_BOOST = getBoostConfig(C.IND_TOBACCO, C.TOB_FACTORS, C.TOB_SIZES, C.TOB_MATS);
    function getRequiredMaterialsConfig(industry, fallback) {
        try {
            return { ...(c.getIndustryData(industry).requiredMaterials ?? fallback) };
        }
        catch {
            return { ...fallback };
        }
    }
    const ROUND1_AGRI_REQUIRED = getRequiredMaterialsConfig(C.IND_AGRI, { Water: 0.5, Chemicals: 0.2 });
    const ROUND1_AGRI_MAT_SIZES = Object.fromEntries(Object.keys(ROUND1_AGRI_REQUIRED).map((mat) => [mat, c.getMaterialData(mat)?.size ?? 0.05]));
    const ROUND1_AGRI_PRODUCT_MAT_SIZES = Object.freeze({
        Food: c.getMaterialData('Food')?.size ?? 0.03,
        Plants: c.getMaterialData('Plants')?.size ?? 0.05,
    });
    const agriSupplyProdHints = {};
    const DEBUG_ASSET_MATS = ['Water', 'Chemicals', 'Food', 'Plants', 'Real Estate', 'Hardware', 'Robots', 'AI Cores'];
    let latestRound2Offer = 0;
    let latestMeaningfulRound2Offer = 0;
    let latestRound2StagnantNeed = 0;
    let latestBn3PragmaticFloorChecks = 0;
    let lastRound2AssetProxy = null;
    let lastTobaccoProductError = '';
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
    let latestTeaSpend = 0;
    let latestPartySpend = 0;
    const lastBn3GateNotes = {};
    const lastRound1GateNotes = {};
    const round1ExperimentalBoostTrimActive = {};
    const round1ExperimentalBoostTrimMode = {};
    const round1ExperimentalBoostTrimSellRates = {};
    const round1InputReliefOrders = new Map();
    const jointBoostOrders = [];
    const teaCooldownByOffice = {};
    const partyCooldownByOffice = {};
    //  Lock
    const WORKER_LOCK = '/Temp/corp-round1.lock.txt';
    function readLock() {
        try {
            return JSON.parse(ns.read(WORKER_LOCK) || 'null');
        }
        catch {
            return null;
        }
    }
    function lockValid(lock) {
        if (!lock || typeof lock !== 'object')
            return false;
        if (lock.host !== ns.getHostname())
            return false;
        return ns.ps(lock.host).some(p => p.pid === lock.pid && p.filename === ns.getScriptName());
    }
    function acquireLock() {
        if (lockValid(readLock()))
            return false;
        ns.write(WORKER_LOCK, JSON.stringify({
            pid: ns.pid, host: ns.getHostname(),
            file: ns.getScriptName(), started: Date.now(),
        }), 'w');
        return true;
    }
    if (!acquireLock()) {
        const heldBy = readLock();
        log(ns, `WARNING: Duplicate worker lock detected for ${ns.getScriptName()} - ${JSON.stringify(heldBy)}`, true, 'warning');
        ns.tprint(`WARNING: Round1 duplicate lock - ${JSON.stringify(heldBy)}`);
        return;
    }
    ns.tprint(`INFO: Round1 lock acquired - pid=${ns.pid}`);
    ns.atExit(() => { try {
        if(strategy)clearJointBoostOrders();
        clearRound1InputRelief();
        ns.rm(WORKER_LOCK, 'home');
    }
    catch { } });
    //  Phase tracking 
    function readPhase() {
        try {
            const n = parseInt(ns.read(C.SETUP_PHASE_FILE).trim(), 10);
            return isFinite(n) && n >= 0 ? n : 0;
        }
        catch {
            return 0;
        }
    }
    function writePhase(n) { try {
        ns.write(C.SETUP_PHASE_FILE, String(n), 'w');
    }
    catch { } }
    function readDoneFlag() {
        try {
            return ns.read(C.SETUP_DONE_FLAG).trim() === 'true';
        }
        catch {
            return false;
        }
    }
    function corpIsPublic(corp = null) {
        try {
            return !!(corp ?? c.getCorporation())?.public;
        }
        catch {
            return false;
        }
    }
    function hasRes(div, name) {
        try {
            return c.hasResearched(div, name);
        }
        catch {
            return false;
        }
    }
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
    function getLatePrivateRound2RecoveryPhase(divs = null) {
        const liveDivs = divs ?? new Set(c.getCorporation().divisions);
        const requireTobaccoBeforeRound2 = !delayTobaccoUntilPostRound2();
        const requireChemicalBeforeRound2 = !delayChemicalUntilPostRound2();
        const needsPreRound2Bootstrap = requireChemicalBeforeRound2 || requireTobaccoBeforeRound2;
        const latePrivateSignals = liveDivs.has(C.DIV_CHEM) || liveDivs.has(C.DIV_TOBACCO) || c.hasUnlock(C.UNLOCKS.export);
        if (!latePrivateSignals)
            return null;
        if (!needsPreRound2Bootstrap)
            return 4;
        if (useBn3HighBudgetRound2() && !isBn3HighBudgetRound2ShellReady())
            return 3;
        if (useBn3LeanTobRound2() && !isBn3LeanRound2ShellReady())
            return 3;
        if ((requireChemicalBeforeRound2 && !liveDivs.has(C.DIV_CHEM))
            || (requireTobaccoBeforeRound2 && !liveDivs.has(C.DIV_TOBACCO))
            || !c.hasUnlock(C.UNLOCKS.export))
            return 3;
        return 4;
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
        const recoveredRound2Phase = getLatePrivateRound2RecoveryPhase(divs);
        if (round <= 1 && recoveredRound2Phase != null)
            return Math.max(recoveredRound2Phase, Math.min(saved, 4));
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
    if (founding) await waitCycles(1);
    else restorePersistedBn3Round2State();
    ns.tprint('INFO: Round1 before reconcile');
    let phase = founding ? 0 : reconcilePhase();
    ns.tprint(`INFO: Round1 after reconcile - phase=${phase}`);
    try {
        clearLingeringMaterialBuys();
        ns.tprint('INFO: Round1 cleared lingering material buys');
    }
    catch (error) {
        ns.tprint(`ERROR: Round1 clearLingeringMaterialBuys failed - ${error?.message ?? error}`);
        throw error;
    }
    let round1ReinvestDebtSettleChecks = 0;
    ns.tprint('INFO: Round1 post-cleanup setup complete');
    function handoffToOrchestrator(reason) {
        log(ns, `INFO: ${reason}`, true, 'info');
        ns.tprint(`INFO: ${reason}`);
        const pid = ns.run(resolvePath('corp-setup', 'corp-setup.js'), 1, ...ns.args);
        if (pid === 0) {
            log(ns, 'ERROR: Failed to launch /corp/corp-setup.js during corporation handoff.', true, 'warning');
            ns.tprint('ERROR: Failed to launch /corp/corp-setup.js during corporation handoff.');
        }
    }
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
        handoffToOrchestrator(`Reconciled to phase ${phase}; /corp/corp-round1.js handles phases 0-2 only, so control is returning to /corp/corp-setup.js.`);
        return;
    }
    async function waitCycles(n = 1) {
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
    function noteRound1Gate(key, message, level = 'info') {
        if (!message)
            return;
        if (lastRound1GateNotes[key] === message)
            return;
        lastRound1GateNotes[key] = message;
        log(ns, `INFO: ${message}`, true, level);
    }
    // Job assignment (two-pass zero first, then set targets) 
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
    function getBoostTargets(div, city, factors, sizes, mats, usagePct = 0.70) {
        try {
            const wh = c.getWarehouse(div, city);
            return optimalBoosts(wh.size * usagePct, [...factors], [...sizes], [...mats]);
        }
        catch {
            return {};
        }
    }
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
    function getDivisionBoostConfig(div) {
        if (div === C.DIV_AGRI)
            return AGRI_BOOST;
        if (div === C.DIV_CHEM)
            return CHEM_BOOST;
        if (div === C.DIV_TOBACCO)
            return TOB_BOOST;
        return null;
    }
    function estimateBoostTargetsForSize(div, nextSize) {
        const config = getDivisionBoostConfig(div);
        if (!config || !Number.isFinite(nextSize) || nextSize <= 0)
            return {};
        return optimalBoosts(nextSize * 0.70, [...config.factors], [...config.sizes], [...config.mats]);
    }
    function getMaterialBuyPrice(div, city, mat) {
        try {
            const info = c.getMaterial(div, city, mat);
            return Math.max(0, Number(info.bCost ?? info.marketPrice ?? info.averagePrice ?? 0));
        }
        catch {
            return 0;
        }
    }
    function estimateBoostTopUpCost(div, city, nextSize) {
        try {
            const targets = estimateBoostTargetsForSize(div, nextSize);
            let total = 0;
            for (const [mat, target] of Object.entries(targets)) {
                const stored = c.getMaterial(div, city, mat).stored;
                const needed = Math.max(0, target - stored);
                total += needed * getMaterialBuyPrice(div, city, mat);
            }
            return total;
        }
        catch {
            return 0;
        }
    }
    function estimateMaterialTargetSpend(div, city, targets) {
        try {
            let total = 0;
            for (const [mat, target] of Object.entries(targets)) {
                const stored = c.getMaterial(div, city, mat).stored;
                total += Math.max(0, target - stored) * getMaterialBuyPrice(div, city, mat);
            }
            return total;
        }
        catch {
            return Infinity;
        }
    }
    function scaleMaterialTargets(targets, scale = 1) {
        if (!targets || !Number.isFinite(scale))
            return { ...(targets ?? {}) };
        const clampedScale = clamp(scale, 0, 1);
        if (clampedScale >= 0.9999)
            return { ...targets };
        return Object.fromEntries(Object.entries(targets).map(([mat, target]) => [mat, Math.max(0, Number(target ?? 0) * clampedScale)]));
    }
    function scaleMaterialTargetsFromStored(div, city, targets, scale = 1) {
        if (!targets || !Number.isFinite(scale))
            return { ...(targets ?? {}) };
        const clampedScale = clamp(scale, 0, 1);
        if (clampedScale >= 0.9999)
            return { ...targets };
        const scaledTargets = {};
        for (const [mat, target] of Object.entries(targets)) {
            let stored = 0;
            try {
                stored = Math.max(0, Number(c.getMaterial(div, city, mat).stored ?? 0));
            }
            catch { }
            const safeTarget = Math.max(0, Number(target ?? 0));
            const deficit = Math.max(0, safeTarget - stored);
            if (deficit <= 0)
                continue;
            scaledTargets[mat] = stored + deficit * clampedScale;
        }
        return scaledTargets;
    }
    function getProjectedMaterialTargetAddedSpace(div, city, targets) {
        try {
            let total = 0;
            for (const [mat, target] of Object.entries(targets ?? {})) {
                const stored = Math.max(0, Number(c.getMaterial(div, city, mat).stored ?? 0));
                const needed = Math.max(0, Number(target ?? 0) - stored);
                if (needed <= 0)
                    continue;
                total += needed * getPhysicalMaterialSize(mat, getMaterialSize(mat));
            }
            return total;
        }
        catch {
            return 0;
        }
    }
    function getRound1HighReinvestBoostTopUpWarehouseScale(pending, avgUsageCap, peakUsageCap) {
        try {
            if (!Array.isArray(pending) || pending.length <= 0)
                return 0;
            const pendingByCity = new Map(pending.map((entry) => [entry.city, entry]));
            let totalUsed = 0;
            let totalSize = 0;
            let totalAddedSpace = 0;
            let scale = 1;
            for (const city of C.CITIES) {
                try {
                    if (!c.hasWarehouse(C.DIV_AGRI, city))
                        continue;
                    const wh = c.getWarehouse(C.DIV_AGRI, city);
                    const size = Math.max(0, Number(wh.size ?? 0));
                    const used = Math.max(0, Number(wh.sizeUsed ?? 0));
                    if (size <= 0)
                        continue;
                    totalUsed += used;
                    totalSize += size;
                    const entry = pendingByCity.get(city);
                    if (!entry)
                        continue;
                    const addedSpace = getProjectedMaterialTargetAddedSpace(C.DIV_AGRI, city, entry.targets);
                    if (!Number.isFinite(addedSpace) || addedSpace <= 0)
                        continue;
                    totalAddedSpace += addedSpace;
                    const cityHeadroom = Math.max(0, size * peakUsageCap - used);
                    if (cityHeadroom <= 0)
                        return 0;
                    scale = Math.min(scale, cityHeadroom / addedSpace);
                }
                catch { }
            }
            if (totalAddedSpace <= 0 || totalSize <= 0)
                return 0;
            const totalHeadroom = Math.max(0, totalSize * avgUsageCap - totalUsed);
            if (totalHeadroom <= 0)
                return 0;
            scale = Math.min(scale, totalHeadroom / totalAddedSpace);
            return clamp(scale, 0, 1);
        }
        catch {
            return 0;
        }
    }
    function fitMaterialTargetsToBudget(div, city, targets, budget = Infinity) {
        const cappedBudget = Math.max(0, Number(budget ?? 0));
        if (!targets)
            return { targets: {}, spend: 0 };
        if (!Number.isFinite(cappedBudget)) {
            return {
                targets: { ...targets },
                spend: estimateMaterialTargetSpend(div, city, targets),
            };
        }
        if (cappedBudget <= 0)
            return { targets: scaleMaterialTargets(targets, 0), spend: 0 };
        const spend = estimateMaterialTargetSpend(div, city, targets);
        if (!Number.isFinite(spend) || spend <= 0)
            return { targets: { ...targets }, spend: 0 };
        if (spend <= cappedBudget)
            return { targets: { ...targets }, spend };
        const scaledTargets = scaleMaterialTargets(targets, cappedBudget / spend);
        return {
            targets: scaledTargets,
            spend: estimateMaterialTargetSpend(div, city, scaledTargets),
        };
    }
    // Also called when resuming an old Phase 2 save with empty boost inventories.
    // All non-baseline policies use one actual native PURCHASE pass, one
    // settlement, and a quoted aggregate budget. Explicit experimental
    // working-credit caps are real native corporation debt, not gifts. The
    // original native offer and post-settlement capital gate are unchanged.
    function jointDebtCap(offer) {
        return strategy ? Math.min(strategy.maxDebt,Math.max(strategy.minDebt,privateLimit(policy,1,offer,strategy.maxDebt))) : 0;
    }
    function jointOperatingReserve() {
        let pending=0;
        for (const city of C.CITIES) {
            if (!c.hasWarehouse(C.DIV_AGRI,city)) continue;
            for (const mat of Object.keys(ROUND1_AGRI_REQUIRED)) {
                const m=c.getMaterial(C.DIV_AGRI,city,mat),rate=Number(m.buyAmount),price=Number(m.marketPrice);
                if (!Number.isFinite(rate)||!Number.isFinite(price)||rate<0||price<0) return Infinity;
                pending+=rate*C.CYCLE_SECS*price;
            }
        }
        const corp=c.getCorporation();
        return Math.max(C.ROUND1_ROUTE_PREP_RESERVE_BUFFER,getExperimentalRound1PrepCashReserve())+
            Math.max(pending,Math.max(0,Number(corp.expenses??0))*C.CYCLE_SECS);
    }
    function clearJointBoostOrders() {
        for (const [city,mat] of jointBoostOrders.splice(0)) {
            try { c.buyMaterial(C.DIV_AGRI,city,mat,0); } catch { }
        }
    }
    async function runJointBoostFill(cities, initial=false, minimumReserve=0) {
        if (!strategy) return null;
        const offer=c.getInvestmentOffer();
        const pre=c.getCorporation().funds;
        if (offer.round!==1 || offer.funds>=getRound1Target() ||
            !(pre+jointDebtCap(offer)>Math.max(minimumReserve,jointOperatingReserve()))) return null;
        if (getCorpStateName()==='START') {
            if (await c.nextUpdate()!=='START') return null;
        } else if (getCorpStateName()!=='PURCHASE') {
            while (await c.nextUpdate()!=='START') { /* fresh native market quotes */ }
        }
        if (getCorpStateName()!=='PURCHASE') return null;
        const live=c.getInvestmentOffer(), funds=Number(c.getCorporation().funds);
        if (live.round!==1 || live.funds>=getRound1Target()) return null;
        const debt=jointDebtCap(live), reserve=Math.max(minimumReserve,jointOperatingReserve());
        const budget=Math.max(0,funds+debt-reserve);
        if (!(Number.isFinite(budget)&&budget>0)) return null;
        const work=[];
        for (const city of cities) {
            if (!c.hasWarehouse(C.DIV_AGRI,city)||round1ExperimentalBoostTrimActive[city]) continue;
            const wh=c.getWarehouse(C.DIV_AGRI,city), pressure=getExperimentalRound1AgriPressureMetrics(city,initial?'initial':'dynamic');
            const rows=AGRI_BOOST.mats.map((mat,index)=>{
                const info=c.getMaterial(C.DIV_AGRI,city,mat);
                return {mat,stored:Number(info.stored),price:Number(info.marketPrice),size:getPhysicalMaterialSize(mat,AGRI_BOOST.sizes[index]),factor:Number(AGRI_BOOST.factors[index])};
            });
            if (rows.some(m=>![m.stored,m.price,m.size,m.factor].every(Number.isFinite))) continue;
            const usedBoost=rows.reduce((s,m)=>s+m.stored*m.size,0);
            const pendingInput=Object.keys(ROUND1_AGRI_REQUIRED).reduce((sum,mat)=>{
                const m=c.getMaterial(C.DIV_AGRI,city,mat);
                return sum+Math.max(0,Number(m.buyAmount))*C.CYCLE_SECS*getMaterialSize(mat);
            },0);
            const observed=Math.max(0,c.getMaterial(C.DIV_AGRI,city,'Food').productionAmount,c.getMaterial(C.DIV_AGRI,city,'Plants').productionAmount,Number(agriSupplyProdHints[city]??0));
            const inputHeadroom=getRound1InputHeadroom(city,wh,observed).netReserve;
            const room=Math.max(0,Math.min(wh.size*strategy.boostSpace-usedBoost,
                pressure.boostSpace-usedBoost,wh.size-wh.sizeUsed-Math.max(pendingInput,pressure.inputCatchupSpace)-Math.max(inputHeadroom,pressure.productSpikeSpace)-pressure.safetySpace));
            if(room>0)work.push({city,rows,room});
        }
        if(!work.length)return null;
        // Equal initial city budgets, then redistribute unused cash among
        // remaining headroom; native sum of city log production is a useful
        // per-city objective, not a claim of global stage optimum.
        let remaining=budget;
        const planned=[];
        for(let pass=0;pass<2;pass++){
            for(let i=0;i<work.length;i++){
                const w=work[i];
                const share=remaining/Math.max(1,work.length-i);
                const plan=planJointCityBoost(w.rows,share,w.room);
                remaining=Math.max(0,remaining-plan.cost);w.room=Math.max(0,w.room-plan.space);
                for(const o of plan.orders){
                    let row=planned.find(x=>x.city===w.city&&x.mat===o.mat);
                    if(!row){row={...o,city:w.city,units:0};planned.push(row);}
                    row.units+=o.units;
                    w.rows.find(x=>x.mat===o.mat).stored+=o.units;
                }
            }
        }
        if(!planned.length)return null;
        let quote=0,actual=0,units=0;
        try{
            for(const o of planned){
                quote+=o.units*o.price;
                if(quote>budget+Math.max(.01,budget*1e-12)) throw Error('R1 joint boost aggregate native budget exceeded');
                jointBoostOrders.push([o.city,o.mat]);
                c.buyMaterial(C.DIV_AGRI,o.city,o.mat,o.units/C.CYCLE_SECS);
            }
            if(await c.nextUpdate()!=='PURCHASE')throw Error('R1 joint boost missed actual native PURCHASE');
            for(const o of planned){
                const delta=Math.max(0,Number(c.getMaterial(C.DIV_AGRI,o.city,o.mat).stored)-o.stored);
                actual+=delta*o.price;units+=delta;
            }
        }finally{clearJointBoostOrders();}
        while(await c.nextUpdate()!=='START'){/* native settlement */}
        const mix=Object.fromEntries(AGRI_BOOST.mats.map(mat=>[mat,planned.filter(o=>o.mat===mat).reduce((s,o)=>s+o.units,0)]));
        const msg='R1_JOINT_BOOST '+JSON.stringify({strategy:strategyName,initial,at:Date.now(),offer:live.funds,fundsBefore:funds,fundsAfter:c.getCorporation().funds,debtCap:debt,reserve,budget,quoted:quote,actualQuoted:actual,actualUnits:units,mix});
        log(ns,msg);return msg;
    }
    async function fillPrivateAgriculture(reason) {
        const offer = c.getInvestmentOffer();
        if (offer.round !== 1 || offer.funds >= getRound1SoftFloor()) return false;
        if (strategy) {
            let passes=0;
            for(let i=0;i<C.ROUND1_ROUTE_INITIAL_BOOST_MAX_PASSES;i++){
                if(!await runJointBoostFill(C.CITIES,true))break;
                passes++;
            }
            return passes>0;
        }
        const funds = c.getCorporation().funds;
        const cap = privateLimit(policy,1,offer,C.ROUND1_ROUTE_INITIAL_BOOST_DEBT);
        if (funds <= -cap) return false;
        const targets = {};
        let cost = 0;
        for (const city of C.CITIES) {
            const wh = c.getWarehouse(C.DIV_AGRI,city);
            const goal = getExperimentalRound1AgriBoostTargets(city,'initial');
            if (!Object.keys(goal).length) throw Error('Empty Agriculture boost targets in '+city);
            const deficits = AGRI_BOOST.mats.map((mat,i)=>{
                const stored = c.getMaterial(C.DIV_AGRI,city,mat).stored;
                const need = Math.max(0,(goal[mat]||0)*C.ROUND1_ROUTE_INITIAL_BOOST_SCALE_CAP-stored);
                return {mat,stored,need,size:AGRI_BOOST.sizes[i]};
            });
            const space = deficits.reduce((a,x)=>a+x.need*x.size,0);
            const room = Math.max(0,wh.size*.96-wh.sizeUsed-C.ROUND1_ROUTE_INITIAL_BOOST_MIN_INPUT_SPACE);
            const scale = space>0 ? Math.min(1,room/space) : 0;
            targets[city] = Object.fromEntries(deficits.map(x=>[x.mat,x.stored+x.need*scale]));
            cost += estimateMaterialTargetSpend(C.DIV_AGRI,city,targets[city]);
        }
        const budget = Math.max(0,funds+cap-getExperimentalRound1PrepCashReserve());
        if (!Number.isFinite(cost) || cost<=0 || budget<=0) return false;
        if (reason==='recovery' && Math.min(cost,budget)<1e9) return false;
        log(ns,'INFO: R1 '+reason+' boost deficit '+formatMoney(cost)+', budget '+formatMoney(budget)+
            ', debt limit '+formatMoney(cap)+', starting funds '+formatMoney(funds));
        const floor = funds-budget;
        const result = await applyBoostMaterialsBatchChunked(C.DIV_AGRI,targets,floor,
            C.ROUND1_ROUTE_INITIAL_BOOST_CHUNK_FRACTION,C.ROUND1_ROUTE_INITIAL_BOOST_MAX_PASSES);
        log(ns,'INFO: R1 '+reason+' boost passes '+result.passes+', funds '+formatMoney(c.getCorporation().funds));
        return result.passes>0;
    }
    function estimateRound1AgriBoostFillSpend() {
        try {
            if (!hasDiv(C.DIV_AGRI))
                return Infinity;
            let total = 0;
            for (const city of C.CITIES) {
                if (!c.hasWarehouse(C.DIV_AGRI, city))
                    continue;
                total += estimateMaterialTargetSpend(C.DIV_AGRI, city, getBoostTargets(C.DIV_AGRI, city, AGRI_BOOST.factors, AGRI_BOOST.sizes, AGRI_BOOST.mats));
            }
            return total;
        }
        catch {
            return Infinity;
        }
    }
    function tryExperimentalRound1PreBoostSurplusSpend() {
        if (strategy?.deferSurplus) return null;
        if (!useRound1Route() || !hasDiv(C.DIV_AGRI))
            return null;
        const prep = getRound1PrepStatus();
        if (!prep.complete)
            return null;
        const reserve = C.ROUND1_ROUTE_PREBOOST_CASH_FLOOR;
        const actions = [];
        try {
            while (true) {
                const options = [];
                try {
                    const level = c.getUpgradeLevel('Smart Factories');
                    if (level < C.ROUND1_ROUTE_PREBOOST_SURPLUS_SMART_FACTORIES_TARGET) {
                        options.push({
                            cost: Number(c.getUpgradeLevelCost('Smart Factories') ?? Infinity),
                            key: 'sf',
                            perform: () => {
                                c.levelUpgrade('Smart Factories');
                                actions.push(`Smart Factories -> ${c.getUpgradeLevel('Smart Factories')}`);
                            },
                        });
                    }
                }
                catch { }
                try {
                    const level = c.getUpgradeLevel('ABC SalesBots');
                    if (level < C.ROUND1_ROUTE_PREBOOST_SURPLUS_SALES_BOTS_TARGET) {
                        options.push({
                            cost: Number(c.getUpgradeLevelCost('ABC SalesBots') ?? Infinity),
                            key: 'sb',
                            perform: () => {
                                c.levelUpgrade('ABC SalesBots');
                                actions.push(`ABC SalesBots -> ${c.getUpgradeLevel('ABC SalesBots')}`);
                            },
                        });
                    }
                }
                catch { }
                try {
                    const count = c.getHireAdVertCount(C.DIV_AGRI);
                    if (count < C.ROUND1_ROUTE_PREBOOST_SURPLUS_ADVERT_TARGET) {
                        options.push({
                            cost: Number(c.getHireAdVertCost(C.DIV_AGRI) ?? Infinity),
                            key: 'adv',
                            perform: () => {
                                c.hireAdVert(C.DIV_AGRI);
                                actions.push(`Agriculture AdVert -> ${c.getHireAdVertCount(C.DIV_AGRI)}`);
                            },
                        });
                    }
                }
                catch { }
                options.sort((a, b) => a.cost - b.cost || a.key.localeCompare(b.key));
                const next = options.find((option) => Number.isFinite(option.cost) && canSpend(option.cost, reserve));
                if (!next)
                    break;
                next.perform();
            }
        }
        catch { }
        try {
            while (c.getUpgradeLevel('FocusWires') < C.ROUND1_ROUTE_PREBOOST_SURPLUS_FOCUS_WIRES_TARGET) {
                const cost = c.getUpgradeLevelCost('FocusWires');
                if (!canSpend(cost, reserve))
                    break;
                c.levelUpgrade('FocusWires');
                actions.push(`FocusWires -> ${c.getUpgradeLevel('FocusWires')}`);
            }
        }
        catch { }
        try {
            while (c.getUpgradeLevel('Smart Storage') < C.ROUND1_ROUTE_PREBOOST_SURPLUS_SMART_STORAGE_TARGET) {
                const cost = c.getUpgradeLevelCost('Smart Storage');
                if (!canSpend(cost, reserve))
                    break;
                c.levelUpgrade('Smart Storage');
                actions.push(`Smart Storage -> ${c.getUpgradeLevel('Smart Storage')}`);
            }
        }
        catch { }
        if (actions.length <= 0)
            return null;
        return {
            actions,
            reserve,
            funds: Number(c.getCorporation().funds ?? 0),
        };
    }
    function getCorpOfficeInitialCost() {
        try {
            return Number(c.getConstants().officeInitialCost ?? 4e9);
        }
        catch {
            return 4e9;
        }
    }
    function getCorpWarehouseInitialCost() {
        try {
            return Number(c.getConstants().warehouseInitialCost ?? 5e9);
        }
        catch {
            return 5e9;
        }
    }
    function estimateWarehouseUpgradeSpend(div, city) {
        try {
            const wh = c.getWarehouse(div, city);
            const cost = c.getUpgradeWarehouseCost(div, city, 1);
            if (!Number.isFinite(cost))
                return Infinity;
            if (!getDivisionBoostConfig(div) || wh.level <= 0)
                return cost;
            const nextSize = wh.size * ((wh.level + 1) / wh.level);
            return cost + estimateBoostTopUpCost(div, city, nextSize);
        }
        catch {
            return Infinity;
        }
    }
    function estimateSmartStorageUpgradeSpend() {
        try {
            const level = c.getUpgradeLevel('Smart Storage');
            const cost = c.getUpgradeLevelCost('Smart Storage');
            if (!Number.isFinite(cost))
                return Infinity;
            const currentMult = 1 + level * 0.1;
            const nextMult = 1 + (level + 1) * 0.1;
            const sizeRatio = currentMult > 0 ? nextMult / currentMult : 1;
            let total = cost;
            for (const div of [C.DIV_AGRI, C.DIV_CHEM]) {
                if (!getDivisionBoostConfig(div))
                    continue;
                for (const city of C.CITIES) {
                    try {
                        if (!c.hasWarehouse(div, city))
                            continue;
                        const wh = c.getWarehouse(div, city);
                        total += estimateBoostTopUpCost(div, city, wh.size * sizeRatio);
                    }
                    catch { }
                }
            }
            return total;
        }
        catch {
            return Infinity;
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
        try {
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
            if (anyNeeded) await waitForFreshPurchasePass();
        } finally {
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
            if (!await applyBoostMaterialsBatch(div, chunkTargetsByCity, reserve)) break;
            // Purchase expenses settle at START before sizing the next order.
            while (await c.nextUpdate() !== 'START') { /* wait */ }
            passes++;
        }
        return { passes };
    }
    // Re-apply boosts whenever warehouse capacity changes from level, Smart Storage, or research.
    const prevWHCapacity = {};
    async function refreshBoosts(div, factors, sizes, mats, minimumReserve=0) {
        const jointCities=[];
        for (const city of C.CITIES) {
            try {
                const key = `${div}|${city}`;
                const cap = c.getWarehouse(div, city).size;
                // A pressure trim owns these boost orders until it releases.
                // Defer capacity-triggered refill rather than buy and sell in
                // the same city; leave the old cap so normal refresh resumes.
                if (div === C.DIV_AGRI && useRound1Route() && round1ExperimentalBoostTrimActive[city])
                    continue;
                if (cap !== prevWHCapacity[key]) {
                    prevWHCapacity[key] = cap;
                    const targets = useRound1Route() && div === C.DIV_AGRI
                        ? getExperimentalRound1AgriBoostTargets(city)
                        : getBoostTargets(div, city, factors, sizes, mats);
                    if(strategy && div===C.DIV_AGRI)jointCities.push(city);
                    else await applyBoostMaterials(div, city, targets);
                }
            }
            catch { }
        }
        if(jointCities.length)await runJointBoostFill(jointCities,false,minimumReserve);
    }
    //  Division helpers 
    function getRound1HighReinvestRealEstatePushPlan(materialFloor, usagePct = C.ROUND1_RE_PUSH_USAGE_PCT, maxSpendCap = Infinity) {
        const reSize = C.AGRI_SIZES[C.AGRI_MATS.indexOf('Real Estate')];
        if (!Number.isFinite(reSize) || reSize <= 0)
            return null;
        const funds = Number(c.getCorporation().funds ?? 0);
        const budget = Math.max(0, Math.min(funds - materialFloor, maxSpendCap));
        if (!Number.isFinite(budget) || budget <= 0)
            return null;
        const candidates = [];
        for (const city of C.CITIES) {
            try {
                const wh = c.getWarehouse(C.DIV_AGRI, city);
                const targetUsage = wh.size * usagePct;
                const freeHeadroom = Math.max(0, targetUsage - wh.sizeUsed);
                if (freeHeadroom < reSize)
                    continue;
                const price = getMaterialBuyPrice(C.DIV_AGRI, city, 'Real Estate');
                if (!Number.isFinite(price) || price <= 0)
                    continue;
                const maxUnits = Math.floor(freeHeadroom / reSize);
                if (!Number.isFinite(maxUnits) || maxUnits <= 0)
                    continue;
                candidates.push({ city, price, maxUnits });
            }
            catch { }
        }
        if (candidates.length <= 0)
            return null;
        if (candidates.length === 1) {
            const candidate = candidates[0];
            const affordable = Math.floor(budget / candidate.price);
            const needed = Math.min(affordable, candidate.maxUnits);
            const spend = needed * candidate.price;
            if (!Number.isFinite(needed) || needed <= 0)
                return null;
            if (!Number.isFinite(spend) || spend < C.ROUND1_RE_PUSH_MIN_SPEND)
                return null;
            return {
                city: candidate.city,
                pushes: [{ city: candidate.city, needed, spend }],
                spend,
                label: `Agriculture ${candidate.city} extra Real Estate push`,
            };
        }
        const perCityBudget = budget / candidates.length;
        const pushes = [];
        let totalSpend = 0;
        for (const candidate of candidates) {
            const affordable = Math.floor(perCityBudget / candidate.price);
            const needed = Math.min(affordable, candidate.maxUnits);
            const spend = needed * candidate.price;
            if (!Number.isFinite(needed) || needed <= 0)
                continue;
            if (!Number.isFinite(spend) || spend <= 0)
                continue;
            pushes.push({ city: candidate.city, needed, spend });
            totalSpend += spend;
        }
        if (pushes.length <= 0)
            return null;
        if (totalSpend < C.ROUND1_RE_PUSH_MIN_SPEND)
            return null;
        return {
            city: pushes.length === 1 ? pushes[0].city : 'balanced',
            pushes,
            spend: totalSpend,
            label: pushes.length === 1
                ? `Agriculture ${pushes[0].city} extra Real Estate push`
                : 'Agriculture balanced Real Estate push',
        };
    }
    function getRound1ReinvestBoostTopUpPlan(materialFloor, maxSpendCap = Infinity, avgUsageCap = C.ROUND1_REINVEST_BOOST_TOPUP_MAX_USAGE_PCT, peakUsageCap = C.ROUND1_REINVEST_BOOST_TOPUP_MAX_PEAK_PCT) {
        const funds = Number(c.getCorporation().funds ?? 0);
        const budget = Math.max(0, Math.min(funds - materialFloor, maxSpendCap));
        if (!Number.isFinite(budget) || budget <= 0)
            return null;
        const usage = getAgriWarehouseUsageSummary();
        if (usage.avg > avgUsageCap ||
            usage.peak > peakUsageCap) {
            return null;
        }
        const pending = [];
        let projectedSpend = 0;
        for (const city of C.CITIES) {
            try {
                const initialTargets = getExperimentalRound1AgriBoostTargets(city, 'initial');
                const dynamicTargets = getExperimentalRound1AgriBoostTargets(city, 'dynamic');
                const targets = {};
                for (const mat of C.AGRI_MATS) {
                    const cappedTarget = Math.min(Number(initialTargets?.[mat] ?? 0), Number(dynamicTargets?.[mat] ?? 0));
                    if (cappedTarget > 0)
                        targets[mat] = cappedTarget;
                }
                const spend = estimateMaterialTargetSpend(C.DIV_AGRI, city, targets);
                if (!Number.isFinite(spend) || spend <= 0)
                    continue;
                pending.push({ city, targets, spend });
                projectedSpend += spend;
            }
            catch { }
        }
        if (pending.length <= 0 || !Number.isFinite(projectedSpend) || projectedSpend <= 0)
            return null;
        const budgetScale = Math.min(1, budget / projectedSpend);
        const warehouseScale = getRound1HighReinvestBoostTopUpWarehouseScale(pending, avgUsageCap, peakUsageCap);
        const scale = Math.min(1, budgetScale, warehouseScale);
        if (!Number.isFinite(scale) || scale <= 0)
            return null;
        const targetsByCity = {};
        let totalSpend = 0;
        for (const entry of pending) {
            const scaledTargets = scaleMaterialTargetsFromStored(C.DIV_AGRI, entry.city, entry.targets, scale);
            const spend = estimateMaterialTargetSpend(C.DIV_AGRI, entry.city, scaledTargets);
            if (!Number.isFinite(spend) || spend <= 1e6)
                continue;
            targetsByCity[entry.city] = scaledTargets;
            totalSpend += spend;
        }
        if (Object.keys(targetsByCity).length <= 0)
            return null;
        return {
            targetsByCity,
            spend: totalSpend,
            label: Object.keys(targetsByCity).length === 1
                ? `Agriculture ${Object.keys(targetsByCity)[0]} boost top-up`
                : 'Agriculture balanced boost top-up',
        };
    }
    async function tryRound1HighReinvestRealEstatePush(materialFloor, usagePct = C.ROUND1_RE_PUSH_USAGE_PCT, maxSpendCap = Infinity) {
        const plan = getRound1HighReinvestRealEstatePushPlan(materialFloor, usagePct, maxSpendCap);
        if (!plan)
            return null;
        await waitUntilNotPurchase();
        for (const push of plan.pushes) {
            c.buyMaterial(C.DIV_AGRI, push.city, 'Real Estate', push.needed / C.CYCLE_SECS);
        }
        try {
            await waitForFreshPurchasePass();
        }
        finally {
            for (const push of plan.pushes) {
                try {
                    c.buyMaterial(C.DIV_AGRI, push.city, 'Real Estate', 0);
                }
                catch { }
            }
        }
        return plan;
    }
    async function tryRound1ReinvestBoostTopUp(materialFloor, maxSpendCap = Infinity, avgUsageCap = C.ROUND1_REINVEST_BOOST_TOPUP_MAX_USAGE_PCT, peakUsageCap = C.ROUND1_REINVEST_BOOST_TOPUP_MAX_PEAK_PCT) {
        const plan = getRound1ReinvestBoostTopUpPlan(materialFloor, maxSpendCap, avgUsageCap, peakUsageCap);
        if (!plan)
            return null;
        await applyBoostMaterialsBatch(C.DIV_AGRI, plan.targetsByCity, materialFloor);
        return plan;
    }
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
    function stopExperimentalRound1BoostTrim(cities = C.CITIES) {
        if (!hasDiv(C.DIV_AGRI))
            return;
        for (const city of cities) {
            round1ExperimentalBoostTrimSellRates[city] = {};
            for (const mat of C.ROUND1_ROUTE_BOOST_TRIM_ORDER) {
                try {
                    c.buyMaterial(C.DIV_AGRI, city, mat, 0);
                }
                catch { }
                try {
                    c.sellMaterial(C.DIV_AGRI, city, mat, '0', 'MP');
                }
                catch { }
                round1ExperimentalBoostTrimSellRates[city][mat] = 0;
            }
            round1ExperimentalBoostTrimActive[city] = false;
            round1ExperimentalBoostTrimMode[city] = 'off';
        }
    }
    function shouldPreserveExperimentalRound1Offer(bestOffer = 0, currentOffer = 0, stagnantChecks = 0) {
        if (!useRound1Route())
            return false;
        const softFloor = Math.max(1, getRound1SoftFloor());
        return Number(bestOffer ?? 0) >= softFloor * C.ROUND1_ROUTE_BOOST_PRESERVE_SOFT_FLOOR_PCT &&
            Number(currentOffer ?? 0) >= Number(bestOffer ?? 0) * C.ROUND1_ROUTE_BOOST_PRESERVE_NEAR_BEST_PCT &&
            Number(stagnantChecks ?? 0) <= C.ROUND1_ROUTE_BOOST_PRESERVE_MAX_STAGNATION;
    }
    function manageExperimentalRound1BoostTrim(bestOffer = 0, currentOffer = 0, stagnantChecks = 0, maintenanceOnly = false) {
        if (!useRound1Route() || !hasDiv(C.DIV_AGRI)) {
            stopExperimentalRound1BoostTrim();
            return null;
        }
        const events = [];
        const corpState = String(c.getCorporation().nextState ?? '');
        const preserveOffer = shouldPreserveExperimentalRound1Offer(bestOffer, currentOffer, stagnantChecks);
        const jointCities=[];
        const cityStates = [];
        for (const city of C.CITIES) {
            try {
                if (!c.hasWarehouse(C.DIV_AGRI, city))
                    continue;
                const wh = c.getWarehouse(C.DIV_AGRI, city);
                const pressure = getExperimentalRound1AgriPressureMetrics(city);
                const usage = pressure.usage;
                const predictedUsage = pressure.predictedUsage;
                const boostTargets = getExperimentalRound1AgriBoostTargets(city, 'initial');
                const savedMode = round1ExperimentalBoostTrimMode[city];
                const wasMode = savedMode === 'pre' || savedMode === 'full'
                    ? savedMode
                    : (round1ExperimentalBoostTrimActive[city] ? 'full' : 'off');
                const wasActive = wasMode !== 'off';
                let hasTrimCapacity = false;
                for (const mat of C.ROUND1_ROUTE_BOOST_TRIM_ORDER) {
                    const target = Math.max(0, Number(boostTargets[mat] ?? 0));
                    const keepTarget = target * C.ROUND1_ROUTE_BOOST_PRETRIM_KEEP_RATIO;
                    const stored = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0));
                    if (stored > keepTarget + 1) {
                        hasTrimCapacity = true;
                        break;
                    }
                }
                const hasRefillNeed = C.ROUND1_ROUTE_BOOST_TRIM_ORDER.some((mat) => {
                    const target = Math.max(0, Number(boostTargets[mat] ?? 0));
                    const stored = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0));
                    return stored + 1 < target;
                });
                const nearBest = bestOffer <= 0 || currentOffer >= bestOffer * C.ROUND1_ROUTE_BOOST_REFILL_NEAR_BEST_PCT;
                const lowUsageWindow = usage <= C.ROUND1_ROUTE_BOOST_REFILL_START_PCT;
                const stateAllowsRefill = corpState === 'START' || corpState === 'PURCHASE';
                const shouldRefill = !maintenanceOnly && !wasActive && hasRefillNeed && lowUsageWindow && nearBest &&
                    stagnantChecks >= C.ROUND1_ROUTE_BOOST_REFILL_STAGNATION && stateAllowsRefill;
                const wantsPretrim = !preserveOffer && hasTrimCapacity &&
                    (usage >= C.ROUND1_ROUTE_BOOST_PRETRIM_TRIGGER_USAGE_PCT ||
                        (usage >= C.ROUND1_ROUTE_BOOST_PRETRIM_MIN_USAGE_FOR_PREDICTIVE_PCT &&
                            predictedUsage >= C.ROUND1_ROUTE_BOOST_PRETRIM_TRIGGER_PREDICTIVE_PCT));
                const wantsFullTrim = !preserveOffer && hasTrimCapacity &&
                    (usage >= C.ROUND1_ROUTE_BOOST_TRIM_PRESSURE_PCT ||
                        (usage >= C.ROUND1_ROUTE_BOOST_FULL_TRIGGER_MIN_USAGE_PCT &&
                            predictedUsage >= C.ROUND1_ROUTE_BOOST_FULL_TRIGGER_PREDICTIVE_PCT));
                cityStates.push({
                    city,
                    wh,
                    pressure,
                    usage,
                    predictedUsage,
                    boostTargets,
                    wasMode,
                    wasActive,
                    hasTrimCapacity,
                    hasRefillNeed,
                    shouldRefill,
                    wantsPretrim,
                    wantsFullTrim,
                });
            }
            catch { }
        }
        const allowedActivationModes = new Map();
        for (const state of cityStates
            .filter((entry) => entry.wasMode === 'off' && entry.wantsPretrim)
            .sort((a, b) => (b.predictedUsage - a.predictedUsage) || (b.usage - a.usage) || a.city.localeCompare(b.city))
            .slice(0, C.ROUND1_ROUTE_BOOST_TRIM_STAGGER_LIMIT)) {
            allowedActivationModes.set(state.city, 'pre');
        }
        for (const state of cityStates) {
            try {
                const { city, wh, pressure, usage, predictedUsage, boostTargets, wasMode, wasActive, hasRefillNeed, shouldRefill, wantsPretrim, wantsFullTrim, } = state;
                let mode = wasMode;
                if (preserveOffer) {
                    mode = 'off';
                }
                else if (mode === 'off') {
                    mode = allowedActivationModes.get(city) ?? 'off';
                }
                else if (mode === 'pre') {
                    if (wantsFullTrim) {
                        mode = 'full';
                    }
                    else if (usage <= C.ROUND1_ROUTE_BOOST_PRETRIM_RELEASE_PCT &&
                        predictedUsage < C.ROUND1_ROUTE_BOOST_PRETRIM_RELEASE_PREDICTIVE_PCT) {
                        mode = 'off';
                    }
                }
                else if (mode === 'full') {
                    if (!wantsFullTrim) {
                        if (wantsPretrim ||
                            usage > C.ROUND1_ROUTE_BOOST_PRETRIM_RELEASE_PCT ||
                            predictedUsage >= C.ROUND1_ROUTE_BOOST_PRETRIM_RELEASE_PREDICTIVE_PCT) {
                            mode = 'pre';
                        }
                        else {
                            mode = 'off';
                        }
                    }
                }
                const active = mode !== 'off';
                round1ExperimentalBoostTrimActive[city] = active;
                round1ExperimentalBoostTrimMode[city] = mode;
                if (!active && !shouldRefill) {
                    round1ExperimentalBoostTrimSellRates[city] ??= {};
                    for (const mat of C.ROUND1_ROUTE_BOOST_TRIM_ORDER) {
                        try {
                            c.buyMaterial(C.DIV_AGRI, city, mat, 0);
                        }
                        catch { }
                        try {
                            c.sellMaterial(C.DIV_AGRI, city, mat, '0', 'MP');
                        }
                        catch { }
                        round1ExperimentalBoostTrimSellRates[city][mat] = 0;
                    }
                    if (wasActive) {
                        events.push(`Agriculture ${city} ${wasMode === 'pre' ? 'boost pre-trim' : 'boost trim'} paused ` +
                            `(usage ${(usage * 100).toFixed(1)}%, pred ${(predictedUsage * 100).toFixed(1)}%).`);
                    }
                    continue;
                }
                if (shouldRefill && (!strategy || !active)) {
                    if(strategy){
                        for(const mat of C.ROUND1_ROUTE_BOOST_TRIM_ORDER){
                            c.buyMaterial(C.DIV_AGRI,city,mat,0);c.sellMaterial(C.DIV_AGRI,city,mat,'0','MP');
                            round1ExperimentalBoostTrimSellRates[city]??={};round1ExperimentalBoostTrimSellRates[city][mat]=0;
                        }
                        jointCities.push(city);continue;
                    }
                    const flow = getAgriCityFlowNumbers(city);
                    const productSpikeSpace = ((flow.foodProduction * ROUND1_AGRI_PRODUCT_MAT_SIZES.Food) +
                        (flow.plantsProduction * ROUND1_AGRI_PRODUCT_MAT_SIZES.Plants)) *
                        C.CYCLE_SECS *
                        C.ROUND1_ROUTE_BOOST_REFILL_PROD_CYCLES *
                        C.ROUND1_ROUTE_BOOST_REFILL_PROD_LEEWAY;
                    const refillCapUsage = Math.min(Number(wh.size ?? 0) * C.ROUND1_ROUTE_BOOST_REFILL_USAGE_PCT, Math.max(0, Number(wh.size ?? 0) - productSpikeSpace));
                    let refillSpace = Math.max(0, refillCapUsage - Number(wh.sizeUsed ?? 0));
                    const refillNotes = [];
                    for (const mat of C.ROUND1_ROUTE_BOOST_TRIM_ORDER) {
                        const target = Math.max(0, Number(boostTargets[mat] ?? 0));
                        const stored = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0));
                        const size = getPhysicalMaterialSize(mat, C.ROUND1_ROUTE_BOOST_TRIM_SIZES[mat] ?? 0);
                        const neededUnits = Math.max(0, target - stored);
                        let buyUnits = 0;
                        if (refillSpace > 0 && size > 0 && neededUnits > 0) {
                            buyUnits = Math.min(neededUnits, Math.floor(refillSpace / size));
                            refillSpace = Math.max(0, refillSpace - buyUnits * size);
                        }
                        try {
                            c.sellMaterial(C.DIV_AGRI, city, mat, '0', 'MP');
                        }
                        catch { }
                        try {
                            c.buyMaterial(C.DIV_AGRI, city, mat, buyUnits > 0 ? buyUnits / C.CYCLE_SECS : 0);
                        }
                        catch { }
                        round1ExperimentalBoostTrimSellRates[city] ??= {};
                        round1ExperimentalBoostTrimSellRates[city][mat] = 0;
                        if (buyUnits > 0)
                            refillNotes.push(`${mat} +${Math.round(buyUnits)}`);
                    }
                    if (refillNotes.length > 0) {
                        events.push(`Agriculture ${city} boost refill active ` +
                            `(usage ${(usage * 100).toFixed(1)}%, pred ${(predictedUsage * 100).toFixed(1)}%, ` +
                            `state ${corpState}, cap ${(refillCapUsage / Math.max(1, Number(wh.size ?? 1)) * 100).toFixed(1)}%, ${refillNotes.join(', ')}).`);
                    }
                    continue;
                }
                const isPretrim = mode === 'pre';
                const warehouseSize = Math.max(0, Number(wh.size ?? 0));
                const predictiveReservedSpace = Math.max(0, Number(pressure.productSpikeSpace ?? 0)) +
                    Math.max(0, Number(pressure.inputCatchupSpace ?? 0)) +
                    Math.max(0, Number(pressure.safetySpace ?? 0));
                const desiredUsedCap = isPretrim
                    ? Math.max(0, Math.min(warehouseSize * C.ROUND1_ROUTE_BOOST_PRETRIM_TARGET_USAGE_PCT, warehouseSize * C.ROUND1_ROUTE_BOOST_PRETRIM_TARGET_PREDICTIVE_PCT - predictiveReservedSpace))
                    : Math.max(0, Math.min(warehouseSize * C.ROUND1_ROUTE_BOOST_TRIM_RELEASE_PCT, warehouseSize * C.ROUND1_ROUTE_BOOST_TRIM_PREDICTIVE_PCT - predictiveReservedSpace));
                let remainingSpaceNeeded = Math.max(0, Number(wh.sizeUsed ?? 0) - desiredUsedCap);
                const trimNotes = [];
                const trimEntries = [];
                let totalSellableSpace = 0;
                for (const mat of C.ROUND1_ROUTE_BOOST_TRIM_ORDER) {
                    const target = Math.max(0, Number(boostTargets[mat] ?? 0));
                    const keepTarget = Math.max(0, target * (isPretrim ? C.ROUND1_ROUTE_BOOST_TRIM_KEEP_RATIO : C.ROUND1_ROUTE_BOOST_TRIM_KEEP_RATIO));
                    const stored = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, mat).stored ?? 0));
                    const size = getPhysicalMaterialSize(mat, C.ROUND1_ROUTE_BOOST_TRIM_SIZES[mat] ?? 0);
                    const sellableUnits = Math.max(0, stored - keepTarget);
                    const sellableSpace = sellableUnits * size;
                    trimEntries.push({ mat, size, stored, keepTarget, sellableUnits, sellableSpace, sellUnits: 0, fractional: 0 });
                    totalSellableSpace += sellableSpace;
                }
                if (remainingSpaceNeeded > 0 && totalSellableSpace > 0) {
                    const trimRatio = Math.min(1, remainingSpaceNeeded / totalSellableSpace);
                    let freedSpace = 0;
                    for (const entry of trimEntries) {
                        if (entry.size <= 0 || entry.sellableUnits <= 0)
                            continue;
                        const exactUnits = entry.sellableUnits * trimRatio;
                        const baseUnits = exactUnits >= 0.5
                            ? Math.min(entry.sellableUnits, Math.floor(exactUnits))
                            : 0;
                        entry.sellUnits = baseUnits;
                        entry.fractional = exactUnits - baseUnits;
                        freedSpace += entry.sellUnits * entry.size;
                    }
                    remainingSpaceNeeded = Math.max(0, remainingSpaceNeeded - freedSpace);
                    if (remainingSpaceNeeded > 0) {
                        for (const entry of [...trimEntries].sort((a, b) => {
                            if (b.fractional !== a.fractional)
                                return b.fractional - a.fractional;
                            if (a.size !== b.size)
                                return a.size - b.size;
                            return a.mat.localeCompare(b.mat);
                        })) {
                            if (remainingSpaceNeeded <= 0)
                                break;
                            if (entry.size <= 0)
                                continue;
                            const remainingUnits = Math.max(0, entry.sellableUnits - entry.sellUnits);
                            if (remainingUnits <= 0)
                                continue;
                            const extraUnits = Math.min(remainingUnits, Math.ceil(remainingSpaceNeeded / entry.size));
                            entry.sellUnits += extraUnits;
                            remainingSpaceNeeded = Math.max(0, remainingSpaceNeeded - extraUnits * entry.size);
                        }
                    }
                }
                for (const entry of trimEntries) {
                    const { mat, stored, keepTarget, sellUnits } = entry;
                    // In native v3.0.2 MAX is inventory / (sale cycle seconds
                    // * actual batched cycles), INV is current inventory. A
                    // numeric per-second order can unintentionally sell again
                    // in the second normal/bonus cycle before our next poll.
                    // Dynamic remaining-inventory floor caps the entire stale
                    // order at the planned quantity, never at all inventory.
                    const units = Number.isFinite(sellUnits) ? Math.max(0, Math.min(sellUnits, stored - keepTarget)) : 0;
                    const floor = Math.max(0, keepTarget, stored - units);
                    const sellRate = units > 0 ? units / C.CYCLE_SECS : 0; // requested one-cycle equivalent, not actual sale
                    const sellAmount = units > 0 && Number.isFinite(floor)
                        ? `MAX*(INV-${floor})/(INV+0.000000001)` : '0';
                    round1ExperimentalBoostTrimSellRates[city] ??= {};
                    try {
                        c.buyMaterial(C.DIV_AGRI, city, mat, 0);
                        c.sellMaterial(C.DIV_AGRI, city, mat, sellAmount, 'MP');
                        round1ExperimentalBoostTrimSellRates[city][mat] = sellAmount === '0' ? 0 : sellRate;
                        if (sellAmount !== '0')
                            trimNotes.push(`${mat} request -${Math.round(units)} (floor ${Math.round(floor)})`);
                    }
                    catch (error) {
                        // Do not claim a sale or leave a conflicting buy/sell
                        // order if native order submission failed.
                        let cancellation = '';
                        try { c.sellMaterial(C.DIV_AGRI, city, mat, '0', 'MP'); round1ExperimentalBoostTrimSellRates[city][mat] = 0; }
                        catch (cancelError) { cancellation = `; cancel failed: ${String(cancelError)}`; }
                        events.push(`WARNING: Agriculture ${city} ${mat} trim order rejected: ${String(error)}${cancellation}`);
                    }
                }
                if (trimNotes.length > 0) {
                    const label = isPretrim ? 'boost pre-trim' : 'boost trim';
                    const prefix = wasMode === 'off' ? 'active'
                        : wasMode === mode ? 'adjusted'
                            : wasMode === 'pre' && mode === 'full' ? 'escalated'
                                : 'stepped-down';
                    events.push(`Agriculture ${city} ${label} ${prefix} (scheduled orders, not yet actual sales) ` +
                        `(usage ${(usage * 100).toFixed(1)}%, pred ${(predictedUsage * 100).toFixed(1)}%, ${trimNotes.join(', ')}).`);
                }
            }
            catch { }
        }
        if(jointCities.length)return runJointBoostFill(jointCities,false).then(receipt=>{if(receipt)events.push(receipt);return events.length?events:null;});
        return events.length > 0 ? events : null;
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
    // Native Agriculture has positive net warehouse space per production
    // unit (Food + Plants - consumed Water/Chemicals). Full input orders can
    // deadlock production even with ample inputs. Scope this experiment to
    // the low-valuation R1 lane and retain the original inventory target.
    function useRound1InputHeadroom() {
        return useRound1Route() && (!!strategy || (Number.isFinite(policy.value) && policy.value > 0 &&
            policy.value <= 100e9/435e9));
    }
    function clearRound1InputRelief(city = null) {
        // A prior interrupted R1 process may have left an exact bounded
        // input-relief formula. Recognize only our own shape on the required
        // inputs before resuming purchases; do not touch unrelated sales.
        if (city!==null && useRound1InputHeadroom()) {
            for (const mat of Object.keys(ROUND1_AGRI_REQUIRED)) {
                const amount=String(c.getMaterial(C.DIV_AGRI,city,mat).desiredSellAmount??'');
                if (amount.startsWith('MAX*(INV-') && amount.endsWith(')/(INV+0.000000001)'))
                    round1InputReliefOrders.set(city+'|'+mat,{city,mat});
            }
        }
        for (const [key,order] of round1InputReliefOrders) {
            if (city!==null && order.city!==city) continue;
            try { c.sellMaterial(C.DIV_AGRI,order.city,order.mat,'0','MP'); round1InputReliefOrders.delete(key); }
            catch { /* Retry cleanup while this worker owns the order. */ }
        }
    }
    function getRound1InputHeadroom(city, wh, rawProd) {
        const inputData=Object.entries(ROUND1_AGRI_REQUIRED).map(([mat,coeff])=>{
            const info=c.getMaterial(C.DIV_AGRI,city,mat),size=getMaterialSize(mat);
            return {mat,coeff,stored:Math.max(0,Number(info.stored)),size};
        });
        const inputPerUnit=inputData.reduce((sum,m)=>sum+m.coeff*m.size,0);
        const outputPerUnit=getMaterialSize('Food')+getMaterialSize('Plants');
        const netPerUnit=Math.max(0,outputPerUnit-inputPerUnit);
        const actualInputSpace=inputData.reduce((sum,m)=>sum+m.stored*m.size,0);
        const nonInputSpace=Math.max(0,Number(wh.sizeUsed)-actualInputSpace);
        // Keep enough input and net output room for a feasible entire native
        // cycle, capped by physical capacity after existing boosts/products.
        const feasibleUnits=Math.max(0,Math.min(rawProd*C.CYCLE_SECS,
            Math.max(0,Number(wh.size)-nonInputSpace)/Math.max(outputPerUnit,inputPerUnit,1e-9)));
        const netReserve=feasibleUnits*netPerUnit;
        return {inputData,feasibleUnits,netReserve};
    }
    function relieveRound1InputLock(city, headroom, shortage) {
        const {inputData,feasibleUnits}=headroom;
        const excess=inputData.map(m=>({...m,keep:Math.min(m.stored,
            Math.max(C.ROUND1_SUPPLY_SEED[m.mat]??0,feasibleUnits*m.coeff))}))
            .map(m=>({...m,sellable:Math.max(0,m.stored-m.keep)}));
        const totalSpace=excess.reduce((sum,m)=>sum+m.sellable*m.size,0);
        if (!(totalSpace>0 && shortage>0)) return false;
        const fraction=Math.min(1,shortage/totalSpace);
        let planned=0;
        // Never order a purchase in a locked city during its bounded input
        // relief, and never sell below one feasible production cycle.
        for (const m of excess) c.buyMaterial(C.DIV_AGRI,city,m.mat,0);
        clearRound1InputRelief(city);
        for (const m of excess) {
            const units=m.sellable*fraction;
            if (!(units>0)) continue;
            const floor=Math.max(m.keep,m.stored-units);
            const formula=`MAX*(INV-${floor})/(INV+0.000000001)`;
            c.sellMaterial(C.DIV_AGRI,city,m.mat,formula,'MP');
            round1InputReliefOrders.set(city+'|'+m.mat,{city,mat:m.mat});
            planned+=units*m.size;
        }
        noteRound1Gate('input-lock-'+city,`Agriculture ${city} input headroom relief scheduled (not actual sale): ${planned.toFixed(2)} space, ${feasibleUnits.toFixed(1)} feasible production units retained for next native cycle.`);
        return planned>0;
    }
    function maintainRound1AgriSupply(cities = C.CITIES, reserve = 0, refreshSecs = C.CYCLE_SECS, profile = 'dynamic') {
        const funds = Number(c.getCorporation().funds ?? 0);
        const reserveConstrained = Number.isFinite(reserve) && reserve > 0 && funds <= reserve;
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
                    const seed = Math.max(C.ROUND1_SUPPLY_SEED[mat] ?? 0, initialSeed);
                    const target = Math.max(seed, rawProd * coeff * C.CYCLE_SECS * bufferCycles);
                    const activeTarget = reserveConstrained ? seed : target;
                    const deficit = Math.max(0, activeTarget - stored);
                    targets[mat] = activeTarget;
                    needed[mat] = deficit;
                    totalNeedSize += deficit * (ROUND1_AGRI_MAT_SIZES[mat] ?? 0.05);
                }
                let usableFreeSpace=freeSpace, guardedHorizon=refillHorizonSecs;
                if (useRound1InputHeadroom()) {
                    const h=getRound1InputHeadroom(city,wh,rawProd);
                    const sold=Math.max(0,Number(food.actualSellAmount??0))+Math.max(0,Number(plants.actualSellAmount??0));
                    const locked=usage>=.985 && freeSpace<Math.max(1,h.netReserve*.25) &&
                        productStock<Math.max(10,h.feasibleUnits*.1) && sold<Math.max(1,rawProd*.5);
                    if (locked && h.netReserve>freeSpace && relieveRound1InputLock(city,h,h.netReserve-freeSpace)) continue;
                    // Do not refill the same material while a relief sale is
                    // pending; this also clears our dynamic bounded orders
                    // as soon as the city recovers usable output space.
                    clearRound1InputRelief(city);
                    if ([...round1InputReliefOrders.values()].some(o=>o.city===city)) continue;
                    usableFreeSpace=Math.max(0,freeSpace-h.netReserve);
                    const hasCycle=h.inputData.every(m=>m.stored>=h.feasibleUnits*m.coeff);
                    // When a full input cycle is already stocked and headroom
                    // binds, allow one extra native purchase interval in the
                    // numeric rate so a stale 2-cycle order does not fill the
                    // reserved production space before our next update.
                    if (hasCycle && totalNeedSize>usableFreeSpace) guardedHorizon=Math.max(refillHorizonSecs,effectiveRefreshSecs+C.CYCLE_SECS);
                }
                const scale = totalNeedSize > usableFreeSpace && totalNeedSize > 0 ? usableFreeSpace / totalNeedSize : 1;
                for (const [mat, deficit] of Object.entries(needed)) {
                    c.buyMaterial(C.DIV_AGRI, city, mat, Math.max(0, deficit * scale / guardedHorizon));
                }
            }
            catch { }
        }
    }
    function stopRound1AgriSupply(cities = C.CITIES) {
        for (const city of cities) {
            if (useRound1InputHeadroom()) clearRound1InputRelief(city);
            for (const mat of Object.keys(ROUND1_AGRI_REQUIRED)) {
                try {
                    c.buyMaterial(C.DIV_AGRI, city, mat, 0);
                }
                catch { }
            }
        }
    }
    function getMaterialSize(material) {
        try {
            return Math.max(Number(c.getMaterialData(material)?.size ?? ROUND1_AGRI_MAT_SIZES[material] ?? 0.05), 1e-9);
        }
        catch {
            return Math.max(Number(ROUND1_AGRI_MAT_SIZES[material] ?? 0.05), 1e-9);
        }
    }
    function getPhysicalMaterialSize(material, fallback = 0) {
        const aliases = material === 'AI Cores'
            ? ['AI Cores', 'AICores']
            : (material === 'Real Estate' ? ['Real Estate', 'RealEstate'] : [material]);
        for (const name of aliases) {
            try {
                const size = Number(c.getMaterialData(name)?.size);
                if (Number.isFinite(size) && size >= 0)
                    return size;
            }
            catch { }
        }
        return Math.max(0, Number(fallback ?? 0));
    }
    // Tobacco reqMats: Plants:1 1 Plant consumed per unit of product produced.
    // Like getChemicalPlantDemandFloor, this breaks the consumption=0 export=seed production=0
    // circular lock that occurs when support cities first switch to production jobs post-v1.
    // Agriculture reqMats: Water:0.5, Chemicals:0.2 Plants + Food.
    // Chemicals is a required input if Agri has none it produces zero Plants, which means
    // consumption reads 0, the export formula falls to just the seed refill, which then reaches
    // the seed cap and drops to '0'. This floor breaks that circular stall.
    if (false) {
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
    function sumJobCounts({ ops = 0, eng = 0, biz = 0, mgmt = 0, rnd = 0 } = {}) {
        return ops + eng + biz + mgmt + rnd;
    }
    function canSpend(cost, reserve = 0) {
        return Number.isFinite(cost) && cost >= 0 && c.getCorporation().funds - cost >= reserve;
    }
    function formatRound2Debug(parts) {
        return Object.entries(parts)
            .filter(([, value]) => value !== undefined && value !== null && value !== '')
            .map(([key, value]) => `${key}=${value}`)
            .join(' ');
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
    function getExperimentalRound1TrimStats() {
        try {
            let revenue = 0;
            let activeCities = 0;
            let activeRate = 0;
            let actualRate = 0;
            for (const city of C.CITIES) {
                const cityRates = round1ExperimentalBoostTrimSellRates[city] ?? {};
                let cityActive = false;
                for (const mat of C.ROUND1_ROUTE_BOOST_TRIM_ORDER) {
                    const rate = Math.max(0, Number(cityRates[mat] ?? 0));
                    if (rate <= 0)
                        continue;
                    cityActive = true;
                    activeRate += rate;
                    const sold = Math.max(0, Number(c.getMaterial(C.DIV_AGRI, city, mat).actualSellAmount ?? 0));
                    actualRate += sold;
                    revenue += sold * getMaterialBuyPrice(C.DIV_AGRI, city, mat); // last native SALE rate at MP
                }
                if (cityActive)
                    activeCities++;
            }
            return { revenue, activeCities, activeRate, actualRate };
        }
        catch {
            return { revenue: 0, activeCities: 0, activeRate: 0, actualRate: 0 };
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
    // Generic profit-gated office size selector used by all high-budget divisions.
    // trueProfit (boost-mat revenue excluded during liquidation) must comfortably
    // cover total overhead before each size step is unlocked:
    //   minSz  returned when profit < SCALE_RATIO_MID baseOverhead
    //   midSz  returned when profit >= SCALE_RATIO_MID baseOverhead
    //   maxSz  returned when profit >= SCALE_RATIO_FULL (baseOverhead + one morale unit)
    // The extra morale unit in the maxSz gate prices in the new tea/party obligation
    // that comes with expanding a city to 9 employees.
    function getBn3Round2Reserve() {
        const funds = c.getCorporation().funds;
        if (useBn3HighBudgetRound2()) {
            if (isBn3HighBudgetPostfillUnlocked()) {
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
    function isRound1PrepBuiltOut() {
        try {
            if (c.getUpgradeLevel('Smart Storage') < getRound1SmartStorageTarget())
                return false;
        }
        catch {
            return false;
        }
        try {
            if (c.getHireAdVertCount(C.DIV_AGRI) < getRound1AdvertTarget())
                return false;
        }
        catch {
            return false;
        }
        for (const city of C.CITIES) {
            try {
                if (c.getWarehouse(C.DIV_AGRI, city).level < getRound1WarehouseTarget())
                    return false;
            }
            catch {
                return false;
            }
        }
        return true;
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
    function getRound1NextPrepCandidate() {
        try {
            const prep = getRound1PrepStatus();
            if (prep.smartStorageCurrent < prep.smartStorageTarget) {
                return {
                    label: `SS->${prep.smartStorageCurrent + 1}`,
                    cost: Number(c.getUpgradeLevelCost('Smart Storage') ?? 0),
                };
            }
            if (prep.advertCurrent < prep.advertTarget) {
                return {
                    label: `AdVert->${prep.advertCurrent + 1}`,
                    cost: Number(c.getHireAdVertCost(C.DIV_AGRI) ?? 0),
                };
            }
            if (prep.warehouseMin < prep.warehouseTarget) {
                let bestCity = '';
                let bestCost = Infinity;
                for (const city of C.CITIES) {
                    try {
                        const wh = c.getWarehouse(C.DIV_AGRI, city);
                        if (Number(wh.level ?? 0) >= prep.warehouseTarget)
                            continue;
                        const cost = Number(c.getUpgradeWarehouseCost(C.DIV_AGRI, city, 1) ?? Infinity);
                        if (Number.isFinite(cost) && cost < bestCost) {
                            bestCost = cost;
                            bestCity = city;
                        }
                    }
                    catch { }
                }
                if (bestCity && Number.isFinite(bestCost)) {
                    return {
                        label: `WH ${bestCity}->+1`,
                        cost: bestCost,
                    };
                }
            }
        }
        catch { }
        return null;
    }
    function shouldUseRound1Stretch(bestOffer, stagnantChecks) {
        if (!useRound1Route())
            return false;
        return bestOffer >= round1OfferGate(C.ROUND1_REINVEST_STRETCH_TRIGGER) ||
            stagnantChecks >= C.ROUND1_REINVEST_STRETCH_STAGNATION;
    }
    function getRound1ReinvestReserve(bestOffer) {
        const funds = Math.max(0, Number(c.getCorporation().funds ?? 0));
        if(strategy?.cashReserve)return Math.max(jointOperatingReserve(),funds*.25);
        const progress = clamp(bestOffer / Math.max(getRound1Target(), 1), 0, 1.25);
        if (progress >= getRound1FreezeRatio())
            return Math.max(24e9, funds * 0.72);
        if (progress >= 0.82)
            return Math.max(16e9, funds * 0.55);
        if (progress >= 0.65)
            return Math.max(10e9, funds * 0.40);
        return Math.max(C.ROUND1_REINVEST_RESERVE_MIN, funds * 0.25);
    }
    function advanceRound1Prep(smartStorageTarget, warehouseTarget, advertTarget) {
        const funds = Math.max(0, Number(c.getCorporation().funds ?? 0));
        const prepBuffer = useRound1Route() ? C.ROUND1_ROUTE_PREP_RESERVE_BUFFER : 0;
        if (funds > 2e9)
            try {
                while (c.getUpgradeLevel('Smart Storage') < smartStorageTarget
                    && c.getCorporation().funds > c.getUpgradeLevelCost('Smart Storage') + prepBuffer) {
                    c.levelUpgrade('Smart Storage');
                }
            }
            catch { }
        if (funds > 3e9)
            try {
                while (c.getHireAdVertCount(C.DIV_AGRI) < advertTarget
                    && c.getCorporation().funds > c.getHireAdVertCost(C.DIV_AGRI) + prepBuffer) {
                    c.hireAdVert(C.DIV_AGRI);
                }
            }
            catch { }
        if (funds > 1e9)
            for (const city of C.CITIES)
                try {
                    while (c.getWarehouse(C.DIV_AGRI, city).level < warehouseTarget
                        && c.getCorporation().funds > c.getUpgradeWarehouseCost(C.DIV_AGRI, city, 1) + prepBuffer) {
                        c.upgradeWarehouse(C.DIV_AGRI, city, 1);
                    }
                }
                catch { }
        return isRound1PrepBuiltOut();
    }
    async function investInAgricultureForRound1(bestOffer, stagnantChecks, currentOffer = bestOffer) {
        if (bestOffer < round1OfferGate(C.ROUND1_REINVEST_TRIGGER) &&
            stagnantChecks < C.ROUND1_REINVEST_TRIGGER_STAGNATION) {
            return {
                status: 'trigger-wait',
                message: `Round-1 route waiting for reinvest trigger - best ${formatMoney(bestOffer)} / stagnant ${stagnantChecks}, ` +
                    `needs ${formatMoney(round1OfferGate(C.ROUND1_REINVEST_TRIGGER))} or stagnation ${C.ROUND1_REINVEST_TRIGGER_STAGNATION}.`,
            };
        }
        const stretch = shouldUseRound1Stretch(bestOffer, stagnantChecks);
        const officeTarget = stretch ? C.ROUND1_REINVEST_OFFICE_STRETCH : C.ROUND1_REINVEST_OFFICE;
        const warehouseTarget = stretch ? C.ROUND1_REINVEST_WAREHOUSE : getRound1WarehouseTarget();
        const advertTarget = stretch ? C.ROUND1_REINVEST_ADVERT_STRETCH : C.ROUND1_REINVEST_ADVERT;
        const smartFactoriesTarget = stretch ? C.ROUND1_REINVEST_SMART_FACTORIES_STRETCH : C.ROUND1_REINVEST_SMART_FACTORIES;
        const smartStorageTarget = Math.max(getRound1SmartStorageTarget(), stretch ? C.ROUND1_REINVEST_SMART_STORAGE - 1 : C.ROUND1_REINVEST_SMART_STORAGE);
        const reserve = getRound1ReinvestReserve(bestOffer);
        const materialFloor = -privateLimit(policy,1,c.getInvestmentOffer(),stretch ? C.ROUND1_REINVEST_MATERIAL_DEBT_STRETCH : C.ROUND1_REINVEST_MATERIAL_DEBT);
        const maxDebtPushSpend = stretch ? C.ROUND1_RE_PUSH_MAX_SPEND_STRETCH : C.ROUND1_RE_PUSH_MAX_SPEND;
        const corpFunds = () => Number(c.getCorporation().funds ?? 0);
        const actions = [];
        let actionsTaken = 0;
        let capacityActionsTaken = 0;
        let debtPushGateReason = '';
        const canTakeAction = (cost, capacityAction = false) => actionsTaken < C.ROUND1_REINVEST_MAX_ACTIONS &&
            (!capacityAction || capacityActionsTaken < C.ROUND1_REINVEST_MAX_CAPACITY_ACTIONS) &&
            Number.isFinite(cost) &&
            corpFunds() - cost >= reserve;
        const recordAction = (capacityAction = false) => {
            actionsTaken++;
            if (capacityAction)
                capacityActionsTaken++;
        };
        for (const city of C.CITIES) {
            try {
                const off = c.getOffice(C.DIV_AGRI, city);
                const targetSize = Math.max(Number(off.size ?? 0), officeTarget);
                if ((off.size ?? 0) < targetSize) {
                    const nextSize = Math.min(targetSize, off.size + 3);
                    const increase = nextSize - off.size;
                    const cost = c.getOfficeSizeUpgradeCost(C.DIV_AGRI, city, increase);
                    if (canTakeAction(cost)) {
                        fillOffice(C.DIV_AGRI, city, nextSize, getRound2AgriProductionJobs(nextSize));
                        recordAction();
                        actions.push(`Agriculture ${city} office -> ${nextSize}`);
                    }
                    else {
                        fillOffice(C.DIV_AGRI, city, off.size, getRound2AgriProductionJobs(off.size));
                    }
                }
                else {
                    fillOffice(C.DIV_AGRI, city, off.size, getRound2AgriProductionJobs(off.size));
                }
            }
            catch { }
            try {
                const wh = c.getWarehouse(C.DIV_AGRI, city);
                if (wh.level < warehouseTarget) {
                    const spend = estimateWarehouseUpgradeSpend(C.DIV_AGRI, city);
                    if (canTakeAction(spend, true)) {
                        c.upgradeWarehouse(C.DIV_AGRI, city, 1);
                        recordAction(true);
                        actions.push(`Agriculture ${city} warehouse -> ${wh.level + 1}`);
                    }
                }
            }
            catch { }
        }
        try {
            while (c.getHireAdVertCount(C.DIV_AGRI) < advertTarget &&
                actionsTaken < C.ROUND1_REINVEST_MAX_ACTIONS) {
                const cost = c.getHireAdVertCost(C.DIV_AGRI);
                if (!canTakeAction(cost))
                    break;
                c.hireAdVert(C.DIV_AGRI);
                recordAction();
                actions.push(`Agriculture AdVert -> ${c.getHireAdVertCount(C.DIV_AGRI)}`);
            }
        }
        catch { }
        try {
            while (c.getUpgradeLevel('Smart Factories') < smartFactoriesTarget &&
                actionsTaken < C.ROUND1_REINVEST_MAX_ACTIONS) {
                const cost = c.getUpgradeLevelCost('Smart Factories');
                if (!canTakeAction(cost))
                    break;
                c.levelUpgrade('Smart Factories');
                recordAction();
                actions.push(`Smart Factories -> ${c.getUpgradeLevel('Smart Factories')}`);
            }
        }
        catch { }
        try {
            while (c.getUpgradeLevel('Smart Storage') < smartStorageTarget &&
                actionsTaken < C.ROUND1_REINVEST_MAX_ACTIONS) {
                const spend = estimateSmartStorageUpgradeSpend();
                if (!canTakeAction(spend, true))
                    break;
                c.levelUpgrade('Smart Storage');
                recordAction(true);
                actions.push(`Smart Storage -> ${c.getUpgradeLevel('Smart Storage')}`);
            }
        }
        catch { }
        await refreshBoosts(C.DIV_AGRI, AGRI_BOOST.factors, AGRI_BOOST.sizes, AGRI_BOOST.mats, strategy?reserve:0);
        if (!strategy && actionsTaken < C.ROUND1_REINVEST_MAX_ACTIONS) {
            const usage = getAgriWarehouseUsageSummary();
            const topUpWindowOpen = (bestOffer >= round1OfferGate(C.ROUND1_REINVEST_BOOST_TOPUP_TRIGGER) &&
                stagnantChecks >= R1.ROUND1_REINVEST_BOOST_TOPUP_MIN_STAGNATION) ||
                (stagnantChecks >= C.ROUND1_REINVEST_BOOST_TOPUP_STAGNATION &&
                    bestOffer >= round1OfferGate(C.ROUND1_REINVEST_BOOST_TOPUP_TRIGGER) *
                        C.ROUND1_REINVEST_BOOST_TOPUP_STAGNATION_TRIGGER_PCT);
            const bridgeTopUpWindowOpen = !topUpWindowOpen &&
                stagnantChecks >= R1.ROUND1_REINVEST_BRIDGE_TOPUP_MIN_STAGNATION &&
                bestOffer >= round1OfferGate(C.ROUND1_REINVEST_BRIDGE_TOPUP_TRIGGER) &&
                currentOffer >= bestOffer * C.ROUND1_REINVEST_BRIDGE_TOPUP_NEAR_BEST_PCT &&
                usage.avg <= C.ROUND1_REINVEST_BRIDGE_TOPUP_MAX_USAGE_PCT &&
                usage.peak <= C.ROUND1_REINVEST_BRIDGE_TOPUP_MAX_PEAK_PCT;
            if (round1ReinvestDebtSettleChecks > 0) {
                debtPushGateReason = `settling previous debt push (${round1ReinvestDebtSettleChecks} checks left)`;
                round1ReinvestDebtSettleChecks--;
            }
            else if (currentOffer < bestOffer * C.ROUND1_RE_PUSH_OFFER_PCT) {
                debtPushGateReason =
                    `waiting for offer recovery (${formatMoney(currentOffer)} vs best ${formatMoney(bestOffer)})`;
            }
            else if (topUpWindowOpen) {
                const boostTopUp = await tryRound1ReinvestBoostTopUp(materialFloor, maxDebtPushSpend, C.ROUND1_REINVEST_BOOST_TOPUP_MAX_USAGE_PCT, C.ROUND1_REINVEST_BOOST_TOPUP_MAX_PEAK_PCT);
                if (boostTopUp) {
                    round1ReinvestDebtSettleChecks = C.ROUND1_RE_PUSH_SETTLE_CHECKS;
                    recordAction();
                    actions.push(`${boostTopUp.label} (${formatMoney(boostTopUp.spend)})`);
                }
                else {
                    debtPushGateReason = 'no balanced boost top-up room or debt budget';
                }
            }
            else if (bridgeTopUpWindowOpen) {
                const bridgeBoostTopUp = await tryRound1ReinvestBoostTopUp(materialFloor, Math.min(maxDebtPushSpend, C.ROUND1_REINVEST_BRIDGE_TOPUP_MAX_SPEND), C.ROUND1_REINVEST_BRIDGE_TOPUP_MAX_USAGE_PCT, C.ROUND1_REINVEST_BRIDGE_TOPUP_MAX_PEAK_PCT);
                if (bridgeBoostTopUp) {
                    round1ReinvestDebtSettleChecks = C.ROUND1_RE_PUSH_SETTLE_CHECKS;
                    recordAction();
                    actions.push(`${bridgeBoostTopUp.label} (${formatMoney(bridgeBoostTopUp.spend)})`);
                }
                else {
                    debtPushGateReason = 'no bridge boost top-up room or debt budget';
                }
            }
            else if (bestOffer >= round1OfferGate(C.ROUND1_REINVEST_BOOST_TOPUP_TRIGGER) &&
                stagnantChecks < R1.ROUND1_REINVEST_BOOST_TOPUP_MIN_STAGNATION) {
                debtPushGateReason =
                    `offer still rising, waiting for stagnation before top-up ` +
                        `(${stagnantChecks}/${C.ROUND1_REINVEST_BOOST_TOPUP_MIN_STAGNATION})`;
            }
            else if (bestOffer >= round1OfferGate(C.ROUND1_REINVEST_BRIDGE_TOPUP_TRIGGER) &&
                stagnantChecks < R1.ROUND1_REINVEST_BRIDGE_TOPUP_MIN_STAGNATION) {
                debtPushGateReason =
                    `offer still rising, waiting for stagnation before bridge top-up ` +
                        `(${stagnantChecks}/${C.ROUND1_REINVEST_BRIDGE_TOPUP_MIN_STAGNATION})`;
            }
            else if (!topUpWindowOpen) {
                debtPushGateReason =
                    `waiting for late boost top-up window (${formatMoney(bestOffer)} vs trigger ` +
                        `${formatMoney(round1OfferGate(C.ROUND1_REINVEST_BOOST_TOPUP_TRIGGER))})`;
            }
            else {
                debtPushGateReason = 'bridge top-up blocked by warehouse headroom';
            }
        }
        if (actions.length > 0) {
            return {
                status: 'acted',
                actions,
                reserve,
                funds: corpFunds(),
            };
        }
        const smartStorageCurrent = (() => { try {
            return Number(c.getUpgradeLevel('Smart Storage') ?? 0);
        }
        catch {
            return 0;
        } })();
        const smartFactoriesCurrent = (() => { try {
            return Number(c.getUpgradeLevel('Smart Factories') ?? 0);
        }
        catch {
            return 0;
        } })();
        const advertCurrent = (() => { try {
            return Number(c.getHireAdVertCount(C.DIV_AGRI) ?? 0);
        }
        catch {
            return 0;
        } })();
        const minWarehouse = getMinWarehouseLevel(C.DIV_AGRI);
        const minOffice = getMinOfficeSize(C.DIV_AGRI, C.CITIES);
        const targetsMet = minOffice >= officeTarget &&
            minWarehouse >= warehouseTarget &&
            advertCurrent >= advertTarget &&
            smartFactoriesCurrent >= smartFactoriesTarget &&
            smartStorageCurrent >= smartStorageTarget;
        const pendingCosts = [];
        for (const city of C.CITIES) {
            try {
                const off = c.getOffice(C.DIV_AGRI, city);
                const targetSize = Math.max(Number(off.size ?? 0), officeTarget);
                if ((off.size ?? 0) < targetSize) {
                    const nextSize = Math.min(targetSize, off.size + 3);
                    const increase = nextSize - off.size;
                    pendingCosts.push({
                        label: `Agriculture ${city} office -> ${nextSize}`,
                        cost: c.getOfficeSizeUpgradeCost(C.DIV_AGRI, city, increase),
                    });
                }
            }
            catch { }
            try {
                const wh = c.getWarehouse(C.DIV_AGRI, city);
                if (wh.level < warehouseTarget) {
                    pendingCosts.push({
                        label: `Agriculture ${city} warehouse -> ${wh.level + 1}`,
                        cost: estimateWarehouseUpgradeSpend(C.DIV_AGRI, city),
                    });
                }
            }
            catch { }
        }
        try {
            if (advertCurrent < advertTarget) {
                pendingCosts.push({
                    label: `Agriculture AdVert -> ${advertCurrent + 1}`,
                    cost: c.getHireAdVertCost(C.DIV_AGRI),
                });
            }
        }
        catch { }
        try {
            if (smartFactoriesCurrent < smartFactoriesTarget) {
                pendingCosts.push({
                    label: `Smart Factories -> ${smartFactoriesCurrent + 1}`,
                    cost: c.getUpgradeLevelCost('Smart Factories'),
                });
            }
        }
        catch { }
        try {
            if (smartStorageCurrent < smartStorageTarget) {
                pendingCosts.push({
                    label: `Smart Storage -> ${smartStorageCurrent + 1}`,
                    cost: estimateSmartStorageUpgradeSpend(),
                });
            }
        }
        catch { }
        const cheapest = pendingCosts
            .filter((entry) => Number.isFinite(entry.cost) && entry.cost >= 0)
            .sort((a, b) => a.cost - b.cost)[0];
        const debtPushCandidate = getRound1ReinvestBoostTopUpPlan(materialFloor, maxDebtPushSpend);
        return {
            status: targetsMet ? 'complete' : 'no-action',
            message: targetsMet
                ? `Round-1 route has no further reinvest targets left right now - ` +
                    `Agri office ${minOffice}/${officeTarget}, warehouse ${minWarehouse}/${warehouseTarget}, ` +
                    `AdVert ${advertCurrent}/${advertTarget}, SF ${smartFactoriesCurrent}/${smartFactoriesTarget}, ` +
                    `SS ${smartStorageCurrent}/${smartStorageTarget}.`
                : `Round-1 route found no safe reinvest action - funds ${formatMoney(corpFunds())}, ` +
                    `reserve ${formatMoney(reserve)}, material debt floor ${formatMoney(materialFloor)}, ` +
                    `cheapest cash-only next is ${cheapest ? `${cheapest.label} for ${formatMoney(cheapest.cost)}` : 'unavailable'}, ` +
                    `best debt push is ${debtPushCandidate ? `${debtPushCandidate.label} for ${formatMoney(debtPushCandidate.spend)}` : 'unavailable'}, ` +
                    `debt gate is ${debtPushGateReason || 'open'}. ` +
                    `Current Agri office ${minOffice}/${officeTarget}, warehouse ${minWarehouse}/${warehouseTarget}, ` +
                    `AdVert ${advertCurrent}/${advertTarget}, SF ${smartFactoriesCurrent}/${smartFactoriesTarget}, ` +
                    `SS ${smartStorageCurrent}/${smartStorageTarget}.`,
        };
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
    function getRound2AgriProductionJobs(size) {
        if (size <= 4)
            return C.ROUND2_AGRI_PRODUCTION_JOBS;
        if (size < C.ROUND2_AGRI_OFFICE)
            return { ops: 2, eng: 2, biz: 1, mgmt: 1, rnd: Math.max(0, size - 6) };
        return { ops: 2, eng: 3, biz: 1, mgmt: 1, rnd: Math.max(0, size - 7) };
    }
    function isLeanTobSpikeUnlocked() {
        if (!useBn3LeanTobRound2() || !hasDiv(C.DIV_AGRI) || !hasDiv(C.DIV_TOBACCO))
            return false;
        if (bn3LeanTobSpikeUnlocked)
            return true;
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
            const divNames = c.getCorporation().divisions;
            for (let i = 1; i <= C.ROUND2_BN3_LEAN_TOB_SPIKE_DUMMY_TARGET; i++) {
                if (!divNames.includes(`Dummy-${i}`))
                    return false;
            }
        }
        catch {
            return false;
        }
        if (bn3LeanTobPreSpikeDummySettleCounter > 0)
            return false;
        bn3LeanTobSpikeUnlocked = true;
        log(ns, `INFO: Lean-tob spike unlocked ${C.ROUND2_BN3_LEAN_TOB_SPIKE_DUMMY_TARGET} dummies settled, switching to spike targets with debt fill up to ${formatMoney(C.ROUND2_BN3_LEAN_TOB_SPIKE_DEBT_MAX)}.`, true, 'info');
        return true;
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
    function getPostRound2TobaccoOfficeTarget(city) {
        return city === C.HQ_CITY ? C.ROUND2_POST_ACCEPT_TOB_HQ_OFFICE : C.ROUND2_POST_ACCEPT_TOB_SUPPORT_OFFICE;
    }
    function getMinOfficeSize(div, cities) {
        let minSize = Infinity;
        for (const city of cities) {
            try {
                minSize = Math.min(minSize, Number(c.getOffice(div, city).size ?? 0));
            }
            catch {
                return 0;
            }
        }
        return Number.isFinite(minSize) ? minSize : 0;
    }
    function getMinWarehouseLevel(div) {
        let minLevel = Infinity;
        for (const city of C.CITIES) {
            try {
                minLevel = Math.min(minLevel, Number(c.getWarehouse(div, city).level ?? 0));
            }
            catch {
                return 0;
            }
        }
        return Number.isFinite(minLevel) ? minLevel : 0;
    }
    // Docs: "Buy tea / throw party every cycle. Maintain maximum energy/morale."
    // Spike-mode morale management: bypasses the upkeep floor check entirely.
    // During debt-spike, funds are deeply negative but tea ($500k) and minimum
    // parties ($100k) are rounding error vs. $400B material debt safe to spend.
    // Only triggers at crisis thresholds, not the normal 98% maintenance level.
    //  Research (with RP threshold enforcement) 
    //  Upgrades 
    // All names are exact CorpUpgradeName enum VALUES (not keys).
    //  Product pricing 
    // setProductMarketTA2 sets auto-pricing only.
    // sellProduct must ALSO be called to configure the sell AMOUNT (MAX).
    // Without this the product sells 0 units if the amount was never set.
    function formatRound1Debug(corp, offerFunds, bestOffer, stagnantChecks, spendingFrozen, phase2PrepDone, actionState = '', offerBasis = null) {
        const prep = getRound1PrepStatus();
        const cycle = getStableCorpCycleStats();
        const prepReserve = !phase2PrepDone ? getExperimentalRound1PrepCashReserve() : 0;
        const reserveHold = prepReserve > 0 && Number(corp.funds ?? 0) <= prepReserve;
        const nextPrep = getRound1NextPrepCandidate();
        const { production, sell, stored, water, chemicals, foodStock, plantsStock } = getAgriFlowNumbers();
        const wh = getAgriWarehouseUseStats();
        const cycleProfit = Number(cycle.revenue ?? 0) - Number(cycle.expenses ?? 0);
        const offerRevenue = Number(offerBasis?.revenue ?? corp.revenue ?? 0);
        const offerExpenses = Number(offerBasis?.expenses ?? corp.expenses ?? 0);
        const offerProfit = offerRevenue - offerExpenses;
        const trim = getExperimentalRound1TrimStats();
        const cityWH = getAgriCityWarehouseCompositionDebug();
        const cityWC = getAgriCityInputsDebug();
        return formatRound2Debug({
            mode: 'r1-high',
            action: actionState || (phase2PrepDone ? (spendingFrozen ? 'frozen' : 'ready') : 'prep'),
            funds: formatMoney(corp.funds ?? 0),
            offer: formatMoney(offerFunds ?? 0),
            best: formatMoney(bestOffer ?? 0),
            target: formatMoney(getRound1Target()),
            floor: formatMoney(getRound1SoftFloor()),
            stagnant: stagnantChecks,
            freeze: spendingFrozen ? 'on' : 'off',
            prep: phase2PrepDone ? 'done' : 'wait',
            prepMissing: prep.missing.join(',') || 'none',
            prepRes: formatMoney(prepReserve),
            prepHold: reserveHold ? 'on' : 'off',
            nextPrep: nextPrep ? `${nextPrep.label} ${formatMoney(nextPrep.cost)}` : 'none',
            offerRev: formatMoney(offerRevenue),
            offerExp: formatMoney(offerExpenses),
            offerProfit: formatMoney(offerProfit),
            cycleRev: formatMoney(cycle.revenue),
            cycleExp: formatMoney(cycle.expenses),
            cycleProfit: formatMoney(cycleProfit),
            trimRevMP: formatMoney(trim.revenue),
            trimRequested: `${trim.activeRate.toFixed(2)}/s`,
            trimActual: `${trim.actualRate.toFixed(2)}/s`,
            trimCities: trim.activeCities,
            state: `${cycle.prevState}->${cycle.nextState}`,
            ss: `${prep.smartStorageCurrent}/${prep.smartStorageTarget}`,
            adv: `${prep.advertCurrent}/${prep.advertTarget}`,
            wh: `${prep.warehouseMin}/${prep.warehouseTarget}`,
            ...wh,
            agriProd: `${production.toFixed(1)}/s`,
            agriSell: `${sell.toFixed(1)}/s`,
            agriStock: stored.toFixed(0),
            agriFP: `${foodStock.toFixed(0)}/${plantsStock.toFixed(0)}`,
            agriWC: `${water.toFixed(0)}/${chemicals.toFixed(0)}`,
            cityWH,
            cityWC,
        });
    }
    ns.tprint(`INFO: Round1 entering phase runner - phase=${phase}`);
    // 
    // PHASE 0 Create corp + essential unlocks
    // 
    if (phase <= 0) {
        log(ns, `INFO: "${c.getCorporation().name}" active. Funds: ${formatMoney(c.getCorporation().funds)}`, true);
        for (const name of [C.UNLOCKS.warehouseAPI, C.UNLOCKS.officeAPI])
            buyUnlock(name);
        log(ns, 'INFO: Delaying Smart Supply until after round 1 to improve valuation.', true, 'info');
        writePhase(1);
        phase = 1;
    }
    // 
    // PHASE 1 Agriculture: all cities, offices, warehouses, initial boosts
    // 
    if (phase <= 1) {
        ns.tprint(`INFO: Round1 phase1 start - divisions=${c.getCorporation().divisions.join('/') || 'none'} funds=${formatMoney(c.getCorporation().funds)}`);
        const phase1Round1SmartStorageTarget = getRound1SmartStorageTarget();
        const phase1Round1WarehouseTarget = getRound1WarehouseTarget();
        const phase1Round1AdvertTarget = getRound1AdvertTarget();
        if (!c.getCorporation().divisions.includes(C.DIV_AGRI)) {
            ns.tprint(`INFO: Round1 expanding ${C.DIV_AGRI}`);
            log(ns, 'INFO: Expanding into Agriculture ($40B)...', true, 'info');
            c.expandIndustry(C.IND_AGRI, C.DIV_AGRI);
            ns.tprint(`INFO: Round1 expanded ${C.DIV_AGRI}`);
        }
        expandToCities(C.DIV_AGRI);
        ns.tprint(`INFO: Round1 expanded ${C.DIV_AGRI} to cities`);
        log(ns, `INFO: Round-1 route pre-boost warehouse step - raising Agriculture warehouses to ${phase1Round1WarehouseTarget} during initial setup.`, true, 'info');
        bulkUpgradeWarehousesToLevel(C.DIV_AGRI, phase1Round1WarehouseTarget);
        // Docs: "Upgrade from 3 to 4. Set 4 employees to R&D and wait until RP  55.
        // Switch to Ops(1)+Eng(1)+Biz(1)+Mgmt(1) before buying boost materials."
        // In the isolated parallel bundle two fixed cities produce/sell
        // while four retain full R&D. The real RP55 transition stays intact.
        const earlyProductionCities=new Set(strategy?.parallelResearch?C.CITIES.slice(0,2):[]);
        for (const city of C.CITIES)
            fillOffice(C.DIV_AGRI, city, 4, earlyProductionCities.has(city)?{ops:1,eng:1,biz:1,mgmt:1}:{rnd:4});
        for (const city of C.CITIES) {
            try {
                c.sellMaterial(C.DIV_AGRI, city, 'Food', 'MAX', 'MP');
            }
            catch { }
            try {
                c.sellMaterial(C.DIV_AGRI, city, 'Plants', 'MAX', 'MP');
            }
            catch { }
        }
        advanceRound1Prep(phase1Round1SmartStorageTarget, phase1Round1WarehouseTarget, phase1Round1AdvertTarget);
        const initialSurplus = tryExperimentalRound1PreBoostSurplusSpend();
        if (initialSurplus?.actions?.length) {
            noteRound1Gate('round1-preboost-surplus', `Round-1 route pre-boost surplus spend: ${initialSurplus.actions.join(', ')} ` +
                `(cash floor ${formatMoney(initialSurplus.reserve)}, funds ${formatMoney(initialSurplus.funds)}).`);
        }
        maintainRound1AgriSupply(C.CITIES, getExperimentalRound1PrepCashReserve(), C.CYCLE_SECS, 'initial');
        await waitCycles(1);
        if(strategy?.parallelResearch){
            log(ns,'R1_PARALLEL_RESEARCH_BEGIN '+JSON.stringify({at:Date.now(),rp:c.getDivision(C.DIV_AGRI).researchPoints,funds:c.getCorporation().funds,productionCities:[...earlyProductionCities],researchCities:C.CITIES.filter(city=>!earlyProductionCities.has(city))}));
            stopRound1AgriSupply(C.CITIES);
            await fillPrivateAgriculture('parallel-initial');
            maintainRound1AgriSupply(C.CITIES,getExperimentalRound1PrepCashReserve(),C.CYCLE_SECS,'initial');
        }
        // The real RP 55 readiness gate is unchanged; parallel bundle has already invested using native guarded quotes.
        log(ns, 'INFO: Waiting for Agriculture RP  55 before buying boost materials...', true);
        while (c.getDivision(C.DIV_AGRI).researchPoints < 55) {
            bulkUpgradeWarehousesToLevel(C.DIV_AGRI, phase1Round1WarehouseTarget);
            advanceRound1Prep(phase1Round1SmartStorageTarget, phase1Round1WarehouseTarget, phase1Round1AdvertTarget);
            const surplus = tryExperimentalRound1PreBoostSurplusSpend();
            if (surplus?.actions?.length) {
                noteRound1Gate('round1-preboost-surplus', `Round-1 route pre-boost surplus spend: ${surplus.actions.join(', ')} ` +
                    `(cash floor ${formatMoney(surplus.reserve)}, funds ${formatMoney(surplus.funds)}).`);
            }
            maintainRound1AgriSupply(C.CITIES, getExperimentalRound1PrepCashReserve(), C.CYCLE_SECS, 'initial');
            await ns.sleep(5000);
        }
        if(strategy?.parallelResearch)log(ns,'R1_PARALLEL_RESEARCH_READY '+JSON.stringify({at:Date.now(),rp:c.getDivision(C.DIV_AGRI).researchPoints,funds:c.getCorporation().funds,offer:c.getInvestmentOffer().funds}));
        log(ns, 'INFO: RP  55 switching to production jobs.', true, 'success');
        for (const city of C.CITIES)
            assignJobs(C.DIV_AGRI, city, { ops: 1, eng: 1, biz: 1, mgmt: 1 });
        advanceRound1Prep(phase1Round1SmartStorageTarget, phase1Round1WarehouseTarget, phase1Round1AdvertTarget);
        const postRpSurplus = tryExperimentalRound1PreBoostSurplusSpend();
        if (postRpSurplus?.actions?.length) {
            noteRound1Gate('round1-preboost-surplus', `Round-1 route pre-boost surplus spend: ${postRpSurplus.actions.join(', ')} ` +
                `(cash floor ${formatMoney(postRpSurplus.reserve)}, funds ${formatMoney(postRpSurplus.funds)}).`);
        }
        stopRound1AgriSupply(C.CITIES);
        maintainRound1AgriSupply(C.CITIES, getExperimentalRound1PrepCashReserve(), C.CYCLE_SECS, 'initial');
        await waitCycles(1);
        stopRound1AgriSupply(C.CITIES);
        log(ns, 'INFO: Applying Phase 1 Agriculture boost materials...', true);
        await fillPrivateAgriculture('initial');
        maintainRound1AgriSupply(C.CITIES, 0, 2 * C.CYCLE_SECS, 'initial');
        writePhase(2);
        phase = 2;
    }
    // 
    // PHASE 2 Wait for and accept investment round 1
    // Docs: "Focus on Smart Storage and warehouse upgrade. Buy 2 Advert levels."
    // 
    if (phase <= 2) {
        if (c.getInvestmentOffer().round === 1 && c.getDivision(C.DIV_AGRI).researchPoints >= 55 && c.getCorporation().funds >= 0) {
            advanceRound1Prep(getRound1SmartStorageTarget(),getRound1WarehouseTarget(),getRound1AdvertTarget());
            if (await fillPrivateAgriculture('recovery'))
                maintainRound1AgriSupply(C.CITIES,0,C.CYCLE_SECS,'startup');
        }
        const round1Target = getRound1Target();
        const round1SoftFloor = getRound1SoftFloor();
        const round1StagnationLimit = getRound1StagnationLimit();
        const round1SmartStorageTarget = getRound1SmartStorageTarget();
        const round1WarehouseTarget = getRound1WarehouseTarget();
        const round1AdvertTarget = getRound1AdvertTarget();
        log(ns, `INFO: Waiting for round-1 offer  ${formatMoney(round1Target)}...`, true);
        log(ns, `INFO: Round-1 route mode enabled - targeting ${formatMoney(round1Target)} with ` +
            `plateau accept at ${formatMoney(round1SoftFloor)}, plus post-prep Agri reinvest with bounded material debt before the final freeze.`, true, 'info');
        let bestOffer = 0;
        let stagnantChecks = 0;
        let spendingFrozen = false;
        let phase2PrepDone = isRound1PrepBuiltOut();
        // Pre-seed warehouse capacity so refreshBoosts doesn't fire for all cities on the
        // first iteration after a script restart (prevWHCapacity starts empty each run).
        for (const city of C.CITIES)
            try {
                prevWHCapacity[`${C.DIV_AGRI}|${city}`] = c.getWarehouse(C.DIV_AGRI, city).size;
            }
            catch { }
        while (true) {
            const lateRound1Window = spendingFrozen ||
                bestOffer >= round1SoftFloor * C.ROUND1_ROUTE_LATE_WINDOW_SOFT_FLOOR_PCT;
            await waitCycles(lateRound1Window ? 1 : 2);
            let round1ActionState = '';
            const startupSupplyProfile = !spendingFrozen && bestOffer < round1OfferGate(C.ROUND1_REINVEST_TRIGGER)
                ? 'startup'
                : 'dynamic';
            // Keep Agriculture selling and jobs assigned no office expansion yet.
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
                    assignJobs(C.DIV_AGRI, city, { ops: 1, eng: 1, biz: 1, mgmt: 1 });
                }
                catch { }
            }
            if (!spendingFrozen && !phase2PrepDone) {
                phase2PrepDone = advanceRound1Prep(round1SmartStorageTarget, round1WarehouseTarget, round1AdvertTarget);
            }
            maintainRound1AgriSupply(C.CITIES, !phase2PrepDone ? getExperimentalRound1PrepCashReserve() : 0, lateRound1Window ? C.CYCLE_SECS : 2 * C.CYCLE_SECS, startupSupplyProfile);
            const offer = c.getInvestmentOffer();
            const offerBasis = (() => {
                try {
                    const corpNow = c.getCorporation();
                    return {
                        revenue: Number(corpNow.revenue ?? 0),
                        expenses: Number(corpNow.expenses ?? 0),
                    };
                }
                catch {
                    return { revenue: 0, expenses: 0 };
                }
            })();
            if (offer.funds > bestOffer) {
                bestOffer = offer.funds;
                stagnantChecks = 0;
            }
            else {
                stagnantChecks++;
            }
            if (bestOffer >= round1Target * getRound1FreezeRatio())
                spendingFrozen = true;
            if (!spendingFrozen) {
                if (!phase2PrepDone) {
                    round1ActionState = 'prep';
                    phase2PrepDone = advanceRound1Prep(round1SmartStorageTarget, round1WarehouseTarget, round1AdvertTarget);
                    if (!phase2PrepDone) {
                        const prep = getRound1PrepStatus();
                        noteRound1Gate('round1-prep', `Round-1 route prep waiting on fixed setup - ${prep.missing.join(', ')}.`);
                    }
                }
                else {
                    const expRound1 = await investInAgricultureForRound1(bestOffer, stagnantChecks, offer.funds ?? 0);
                    round1ActionState = expRound1?.status || 'idle';
                    if (expRound1?.status === 'acted') {
                        noteRound1Gate('round1-spend', `Round-1 route spend: ${expRound1.actions.join(', ')} ` +
                            `(funds ${formatMoney(expRound1.funds)}, reserve ${formatMoney(expRound1.reserve)}).`);
                    }
                    else if (expRound1?.message) {
                        noteRound1Gate(expRound1.status === 'trigger-wait'
                            ? 'round1-trigger'
                            : 'round1-spend', expRound1.message);
                    }
                }
            }
            else {
                round1ActionState = 'frozen';
            }
            if (spendingFrozen && offer.funds >= round1SoftFloor) {
                stopExperimentalRound1BoostTrim();
            }
            else {
                // Freeze optional investment, not essential warehouse pressure relief.
                // Once the live quote falls below the floor, use only existing bounded trim;
                // forbid refills and keep the original near-best protection and release gates.
                let pressureEvents = manageExperimentalRound1BoostTrim(bestOffer, offer.funds ?? 0, stagnantChecks, spendingFrozen);
                if(pressureEvents&&typeof pressureEvents.then==='function')pressureEvents=await pressureEvents;
                if (pressureEvents?.length) {
                    noteRound1Gate('round1-pressure', `Round-1 route pressure relief: ${pressureEvents.join(', ')}`);
                }
            }
            // No boost purchases while investment is frozen, including capacity refresh.
            if (!spendingFrozen)
                await refreshBoosts(C.DIV_AGRI, AGRI_BOOST.factors, AGRI_BOOST.sizes, AGRI_BOOST.mats);
            log(ns, `  Round ${offer.round} offer: ${formatMoney(offer.funds)} (best ${formatMoney(bestOffer)})`, false);
            log(ns, `  Round ${offer.round} debug: ${formatRound1Debug(c.getCorporation(), offer.funds ?? 0, bestOffer, stagnantChecks, spendingFrozen, phase2PrepDone, round1ActionState, offerBasis)}`, false);
            if (offer.round > 1) {
                log(ns, 'INFO: Round 1 already accepted.', true, 'info');
                break;
            }
            if (offer.round === 1 && offer.funds >= round1Target) {
                if (!confirmOffer(c,1,Math.max(offer.funds,100e9-c.getCorporation().funds))) { await ns.sleep(1000); continue; }
                lockBn3HighBudgetRound2Profile(Number(offer.funds ?? 0));
                log(ns, `INFO: Accepted Round 1 received ${formatMoney(offer.funds)}!`, true, 'success');
                break;
            }
            const acceptExperimentalFrozenNearBest = offer.round === 1 &&
                spendingFrozen &&
                stagnantChecks >= C.ROUND1_ROUTE_FROZEN_ACCEPT_MIN_STAGNATION &&
                bestOffer >= round1Target * C.ROUND1_ROUTE_FROZEN_ACCEPT_TARGET_PCT &&
                offer.funds >= Math.max(round1SoftFloor, bestOffer * C.ROUND1_ROUTE_FROZEN_ACCEPT_NEAR_BEST_PCT);
            if (acceptExperimentalFrozenNearBest) {
                if (!confirmOffer(c,1,Math.max(offer.funds,100e9-c.getCorporation().funds))) { await ns.sleep(1000); continue; }
                lockBn3HighBudgetRound2Profile(Number(offer.funds ?? 0));
                log(ns, `INFO: Accepted Round 1 near-best freeze window received ${formatMoney(offer.funds)} ` +
                    `(best ${formatMoney(bestOffer)}).`, true, 'success');
                break;
            }
            if (offer.round === 1 && spendingFrozen && stagnantChecks >= round1StagnationLimit && offer.funds >= round1SoftFloor) {
                if (!confirmOffer(c,1,Math.max(offer.funds,100e9-c.getCorporation().funds))) { await ns.sleep(1000); continue; }
                lockBn3HighBudgetRound2Profile(Number(offer.funds ?? 0));
                log(ns, `INFO: Accepted Round 1 soft floor received ${formatMoney(offer.funds)} after offer plateau.`, true, 'success');
                break;
            }
        }
        stopExperimentalRound1BoostTrim();
        if (useRound1InputHeadroom()) clearRound1InputRelief();
        await waitCycles(1);
        writePhase(3);
        phase = 3;
        if (opts['round1-only']) {
            log(ns, 'INFO: Round-1-only mode enabled stopping after round 1 for comparison.', true, 'info');
            return;
        }
    }
    // 
    // PHASE 3 Launch Chemical (and optionally Tobacco); supply chain; first product
    // 
    // Chain back to orchestrator when this script's phases are done
    handoffToOrchestrator('Phase 2 is complete; returning control to /corp/corp-setup.js for the post-round-1 corporation phases.');
}
