import { bladeburnerJoinDeferred, guardedBladeburnerJoin, guardedBladeburnerCommand, reachableNmiProspect, readJson, savedPostMode, POST_GOALS, POST_TRAVEL, postTravelCooldown, NMI } from '/Infil/post-install-policy.js';
import { log, disableLogs, getConfiguration, instanceCount, getNsDataThroughFile, getFilePath, getActiveSourceFiles, formatNumberShort, formatDuration } from '/helpers.js'

const cityNames = ["Sector-12", "Aevum", "Volhaven", "Chongqing", "New Tokyo", "Ishima"];
const antiChaosOperation = "Stealth Retirement Operation"; // Note: Faster and more effective than Diplomacy at reducing city chaos
const simulacrumAugName = "The Blade's Simulacrum"; // This augmentation lets you do bladeburner actions while busy

// In general, we will buy the skill upgrade with the next highest cost, but to tweak the priority of various skills,
// we use the following configuration to change their relative cost. Higher number means lower priority
// Note: Ideally we could emphasize Tracer "early-game" and Digital Observer "late-game", but this is too much of a pain to solve for
const costAdjustments = {
    "Overclock": 0.8, // Speed up contracts/operations. More important now that sleeves remove the operation count bottleneck
    "Reaper": 1.2, // Combat boost. Early effect is paltry (because stats are so low), will get plenty of points late game
    "Evasive Systems": 1.2, // Dex/Agi boost. Mildly deprioritized for same reasoning as above.
    "Cloak": 1.5, // Cheap, and stealth ends up with plenty of boost, so we don't need to invest in Cloak as much.
    "Hyperdrive": 2, // Improves stats gained, but not Rank gained. Less useful if training outside of BB
    "Tracer": 2, // Only boosts Contract success chance, which are relatively easy to begin with.
    "Cyber's Edge": 5, // Boosts stamina, but contract counts are much more limiting than stamina, so isn't really needed
    "Hands of Midas": 2, // Improves money gain. Deprioritized, but not ignored — in BN7 where hacking income is 50%, BB contracts are a meaningful supplement.
    "Blade's Intuition": 0.7, // Contract success chance boost — very valuable early when Tracking/Bounty Hunter success is borderline.
    "Digital Observer": 0.7, // Operation success chance boost — same reasoning; prioritize before raw combat boosts.
};

// Some bladeburner info gathered at startup and cached
let skillNames, generalActionNames, contractNames, operationNames, remainingBlackOpsNames, blackOpsRanks;
let inFaction, haveSimulacrum, lastBlackOpComplete, lowStaminaTriggered, timesTrained, currentTaskEndTime, maxRankNeeded, lastAssignedTask;
let ownedSourceFiles;
let player = (/**@returns{Player}*/() => undefined)();
let resetInfo = (/**@returns{ResetInfo}*/() => undefined)(); // Information about the current bitnode
let options;

const argsSchema = [
    ['post-nmi-ui-cooperative', false], // Respect managed raid and pending NMI join gate 
    // NOTE: success-threshold is now dynamic — the script picks the best available action
    //       above a minimum floor, adapting automatically to weak early-game stats.
    ['min-success-floor', 0.5], // Never attempt an action with min success below this (avoids catastrophic failures)
    ['chaos-recovery-threshold', 25], // Prefer to do "Stealth Retirement" operations to reduce chaos when it reaches this number
    ['max-chaos', 100], // If chaos exceeds this amount in every city, we will reluctantly resort to diplomacy to reduce it.
    ['toast-upgrades', false], // Set to true to toast each time a skill is upgraded
    ['toast-operations', false], // Set to true to toast each time we switch operations
    ['toast-relocations', false], // Set to true to toast each time we change cities
    ['low-stamina-pct', 0.5], // Switch to no-stamina actions when we drop below this stamina percent
    ['high-stamina-pct', 0.6], // Switch back to stamina-consuming actions when we rise above this stamina percent
    // NOTE: training-limit is now dynamic — trains whenever no action meets the floor threshold
    //       and stops when success rates improve. Adapts to BN7 weak stats automatically.
    ['update-interval', 2000], // How often to refresh bladeburner status
    ['ignore-busy-status', false], // If set to true, we will attempt to do bladeburner tasks even if we are currently busy and don't have The Blade's Simulacrum
    ['allow-raiding-highest-pop-city', false], // Set to true, we will allow Raid to be used even in our highest-population city (disabled by default)
    ['reserved-action-count', 200], // Some operation types are "reserved" for chaos reduction / population estimate increase. Start by reserving this many, reduced automatically as we approach maxRankNeeded
    ['disable-spending-hashes', false], // Set to true to not spawn spend-hacknet-hashes.js to spend hashes on bladeburner
];
export function autocomplete(data, _) {
    data.flags(argsSchema);
    return [];
}

/** @param {NS} ns */
export async function main(ns) {
    const runOptions = getConfiguration(ns, argsSchema);
    if (!runOptions || await instanceCount(ns) > 1) return; // Prevent multiple instances of this script from being started, even with different args.
    options = runOptions; // We don't set the global "options" until we're sure this is the only running instance
    disableLogs(ns, ['sleep'])
    player = await getNsDataThroughFile(ns, 'ns.getPlayer()');
    resetInfo = await getNsDataThroughFile(ns, 'ns.getResetInfo()');
    // Ensure we have access to bladeburner
    ownedSourceFiles = await getActiveSourceFiles(ns);
    //if (!(6 in ownedSourceFiles) && resetInfo.currentNode != 7) // NOTE: Despite the SF6 description, it seems you don't need SF6
    //    return log(ns, "ERROR: You have not yet unlocked bladeburner outside of BNs 6 & 7 (need SF6)", true, 'error');
    if (!(7 in ownedSourceFiles))
        return log(ns, "ERROR: You have not yet unlocked the bladeburner API (need SF7 or to be in BN7)", true, 'error');
    if (resetInfo.currentNode == 8)
        return log(ns, "ERROR: Bladeburner is completely disabled in Bitnode 8 :`(\nHappy stonking", true, 'error');
    // Ensure we've joined bladeburners before proceeding further
    await beingInBladeburner(ns);
    // Gather one-time info such as contract and operation names
    await gatherBladeburnerInfo(ns);
    // Adapt skill cost priorities based on current BitNode multipliers
    await adaptSkillPriorities(ns);
    // Start the main loop which monitors stats and changes activities as needed
    while (true) {
        try { await mainLoop(ns); }
        catch (err) {
            log(ns, `WARNING: bladeburner.js Caught (and suppressed) an unexpected error in the main loop:\n` +
                (typeof err === 'string' ? err : err.message || JSON.stringify(err)), false, 'warning');
        }
        const nextTaskComplete = currentTaskEndTime - Date.now();
        await ns.sleep(Math.min(options['update-interval'], nextTaskComplete > 0 ? nextTaskComplete : Number.MAX_VALUE));
    }
}

/** @param {NS} ns
 * Adapt skill cost priorities based on BN multipliers so the script
 * behaves optimally regardless of which BitNode we're in. */
async function adaptSkillPriorities(ns) {
    // /Temp/bitNode-multipliers.txt is written by tryGetBitNodeMultipliers() in helpers.js,
    // called by daemon/autopilot on startup. Reading it with ns.read() costs zero RAM.
    let bnMults = null;
    try {
        const raw = ns.read('/Temp/bitNode-multipliers.txt');
        if (raw && raw !== '<Insufficient RAM>') bnMults = JSON.parse(raw);
    } catch { }
    if (!bnMults) return; // File not written yet or SF5 unavailable — use defaults
    // Hands of Midas: deprioritized by default because hacking usually out-earns BB.
    // But if script hack money is significantly penalized, BB contracts become meaningful income.
    if ((bnMults.ScriptHackMoney ?? 1) < 0.6) {
        costAdjustments["Hands of Midas"] = 2;
        log(ns, `INFO: BN hack money mult is ${bnMults.ScriptHackMoney} — raising Hands of Midas priority (cost adj: 2)`);
    }
    // Overclock: already prioritized. If BladeburnerRank is penalized, faster actions = more rank/time.
    if ((bnMults.BladeburnerRank ?? 1) < 0.7) {
        costAdjustments["Overclock"] = 0.6; // Even higher priority when rank gain is slow
        log(ns, `INFO: BN bladeburner rank mult is ${bnMults.BladeburnerRank} — boosting Overclock priority (cost adj: 0.6)`);
    }
    // Reaper/Evasive: combat stat boosts. If combat stat growth is penalized, these matter more.
    const combatMult = Math.min(bnMults.StrengthLevelMultiplier ?? 1, bnMults.AgilityLevelMultiplier ?? 1);
    if (combatMult < 0.8) {
        costAdjustments["Reaper"] = 0.9;
        costAdjustments["Evasive Systems"] = 0.9;
        log(ns, `INFO: BN combat mult is ${combatMult} — boosting Reaper/Evasive priority`);
    }
}

// Calculate how long we've been in the current bitnode
function getTimeInBitnode() { return Date.now() - resetInfo.lastNodeReset; }

// Ram dodging helper to execute a parameterless bladeburner function
const getBBInfo = async (ns, strFunction, ...args) =>
    await getNsDataThroughFile(ns, `ns.bladeburner.${strFunction}`, null, args);
// Ram-dodging helper to get information for each item in a list (bit hacky). Temp script will be created such that
// the first argument recieved is an array of values to map, and any additional arguments are appended afterwards.
// The strFunction should contain a '%' sign indicating where the elements from the list should be mapped to a single call.
const getBBDict = async (ns, strFunction, elements, ...args) => await getNsDataThroughFile(ns,
    `Object.fromEntries(JSON.parse(ns.args[0]).map(e => [e, ns.bladeburner.${strFunction.replace('%', 'e')}]))`,
    `/Temp/bladeburner-${strFunction.split('(')[0]}-all.txt`, [JSON.stringify(elements), ...args]);
// Helper for dual-parameter bladeburner functions e.g. getActionCountRemaining(actionType, action)
const getBBDictByActionType = async (ns, strFunction, actionType, elements) =>
    await getBBDict(ns, `${strFunction}(ns.args[1], %)`, elements, actionType);

/** @param {NS} ns
 * Gather all one-time bladeburner info using ram-dodging scripts. */
async function gatherBladeburnerInfo(ns) {
    skillNames = await getBBInfo(ns, 'getSkillNames()');
    generalActionNames = await getBBInfo(ns, 'getGeneralActionNames()');
    contractNames = (await getBBInfo(ns, 'getContractNames()')).reverse(); // Reversed to put in order of highest rep to lowest
    operationNames = (await getBBInfo(ns, 'getOperationNames()')).reverse(); // Reversed to put in order of highest rep to lowest
    // Blackops data is a bit special, each can be completed one time, they should be done in order
    const blackOpsNames = await getBBInfo(ns, 'getBlackOpNames()');
    blackOpsRanks = await getBBDict(ns, 'getBlackOpRank(%)', blackOpsNames);
    const blackOpsToBeDone = await getBBDictByActionType(ns, 'getActionCountRemaining', "Black Operations", blackOpsNames);
    remainingBlackOpsNames = blackOpsNames.filter(n => blackOpsToBeDone[n] === 1)
        .sort((b1, b2) => blackOpsRanks[b1] - blackOpsRanks[b2]);
    log(ns, `There are ${remainingBlackOpsNames.length} remaining BlackOps operations to complete in order:\n` +
        remainingBlackOpsNames.map(n => `${n} (${blackOpsRanks[n]})`).join(", "));
    maxRankNeeded = blackOpsRanks[remainingBlackOpsNames[remainingBlackOpsNames.length - 1]];
    // Check if we have the aug that lets us do bladeburner while otherwise busy
    haveSimulacrum = !(4 in ownedSourceFiles) ? true : // If player doesn't have SF4, we cannot check, so hope for the best.
        await getNsDataThroughFile(ns, `ns.singularity.getOwnedAugmentations().includes("${simulacrumAugName}")`, '/Temp/bladeburner-hasSimulacrum.txt');
    // Initialize some flags that may change over time
    lastAssignedTask = null;
    lastBlackOpComplete = false; // Flag will track whether we've notified the user that the last black-op is ready
    lowStaminaTriggered = false; // Flag will track whether we've previously switched to stamina recovery to reduce noise
    timesTrained = 0; // Count of how many times we've trained (capped at --training-limit)
    currentTaskEndTime = 0; // When set to a date, we will not assign new tasks until that date.
    inFaction = player.factions.includes("Bladeburners"); // Whether we've joined the Bladeburner faction yet
}

// Helpers to determine the the dict keys with the lowest/highest value (returns an array [key, minValue] for destructuring)
const getMinKeyValue = (dict, filteredKeys = null) => (filteredKeys || Object.keys(dict)).reduce(([k, min], key) =>
    dict[key] < min ? [key, dict[key]] : [k, min], [null, Number.MAX_VALUE]);
const getMaxKeyValue = (dict, filteredKeys = null) => (filteredKeys || Object.keys(dict)).reduce(([k, max], key) =>
    dict[key] > max ? [key, dict[key]] : [k, max], [null, -Number.MAX_VALUE]);

/** @param {NS} ns
 * The main loop that decides what we should be doing in bladeburner. */
async function mainLoop(ns) {
    // Existing native BB actions keep processing. We only defer newly issued
    // action/relocation/UI commands during an active lease or reachable NMI request.
    if(options['post-nmi-ui-cooperative']&&bladeburnerJoinDeferred(ns,resetInfo.lastAugReset,resetInfo.currentNode))return;
    // ── Optimization: batch getRank + isBusy into one call (was 2 separate spawns) ──
    // Skip isBusy when haveSimulacrum/ignore-busy-status — avoids a singularity call we don't need.
    const [rank, busy] = (haveSimulacrum || options['ignore-busy-status'])
        ? [await getBBInfo(ns, 'getRank()'), false]
        : await getNsDataThroughFile(ns,
            '[ns.bladeburner.getRank(), ns.singularity.isBusy()]',
            '/Temp/bb-rank-busy.txt', []);
    if (!inFaction) await tryJoinFaction(ns, rank);
    await spendSkillPoints(ns);
    if (!(await canDoBladeburnerWork(ns, busy))) return;

    // Early exit: if the current action is still running, skip all expensive
    // data-gathering API calls.
    if (Date.now() < currentTaskEndTime) return;

    // NEXT STEP: Gather data needed to determine what and where to work
    // ── Optimization: fetch all action counts in one temp-script call (was 3) ──
    // IMPORTANT: this batch must come before remainingBlackOpsNames.filter() which uses blackOpsToBeDone.
    const allCounts = await getNsDataThroughFile(ns,
        `[Object.fromEntries(JSON.parse(ns.args[0]).map(a=>[a,ns.bladeburner.getActionCountRemaining("Contracts",a)])),` +
        `Object.fromEntries(JSON.parse(ns.args[1]).map(a=>[a,ns.bladeburner.getActionCountRemaining("Operations",a)])),` +
        `Object.fromEntries(JSON.parse(ns.args[2]).map(a=>[a,ns.bladeburner.getActionCountRemaining("Black Operations",a)]))]`,
        '/Temp/bladeburner-all-counts.txt',
        [JSON.stringify(contractNames), JSON.stringify(operationNames), JSON.stringify(remainingBlackOpsNames)]);
    const contractCounts   = allCounts[0];
    const operationCounts  = allCounts[1];
    const blackOpsToBeDone = allCounts[2];
    // If any blackops have been completed, remove them from the list of remaining blackops
    remainingBlackOpsNames = remainingBlackOpsNames.filter(n => blackOpsToBeDone[n] === 1);
    const nextBlackOp = remainingBlackOpsNames.length === 0 ? null : remainingBlackOpsNames[0];
    // If we have completed the last bladeburner operation notify the user that they can leave the BN
    if (nextBlackOp == null && !lastBlackOpComplete) {
        if(options['post-nmi-ui-cooperative']&&bladeburnerJoinDeferred(ns,resetInfo.lastAugReset,resetInfo.currentNode))return;
        const msg = `Bladeburner has completed the last BlackOp! (At ${formatDuration(getTimeInBitnode())}). ` +
            `You can destroy the Bitnode on the Bladeburner > BlackOps tab.`;
        log(ns, `SUCCESS: ${msg}`, true, 'success');
        ns.alert(msg);
        lastBlackOpComplete = true;
    }

    // Define a helper that gets the count for an action based only on the name (type is auto-determined)
    const getCount = actionName => contractNames.includes(actionName) ? contractCounts[actionName] :
        operationNames.includes(actionName) ? operationCounts[actionName] :
            generalActionNames.includes(actionName) ? Number.POSITIVE_INFINITY :
                remainingBlackOpsNames.includes(actionName) ? 1 : 0;
    // Create some quick-reference collections of action names that are limited in count and/or reserved for special purpose
    const limitedActions = operationNames.concat(contractNames);
    if (nextBlackOp) limitedActions.unshift(nextBlackOp);
    const populationActions = ["Undercover Operation", "Investigation", "Tracking"];
    const reservedActions = ["Raid", "Stealth Retirement Operation"].concat(populationActions
        // Only reserve these actions if their count is below the configured reserve amount, scaled down as we approach our final rank (stop reserving at 99% of max rank)
        .filter(a => getCount(a) <= (options['reserved-action-count'] * (1 - rank / (0.99 * maxRankNeeded)))));
    if (nextBlackOp && rank < blackOpsRanks[nextBlackOp]) reservedActions.push(nextBlackOp); // Remove blackop from "available actions" if we have insufficient rank.
    const unreservedActions = limitedActions.filter(o => !reservedActions.includes(o));
    //log(ns, 'Unreserved Action Counts: ' + unreservedActions.map(a => `${a}: ${getCount(a)}`).join(", ")); // Debug log to see what unreserved actions remain
    //log(ns, 'Reserved Action Counts: ' + reservedActions.map(a => `${a}: ${getCount(a)}`).join(", ")); // Debug log to see what unreserved actions remain

    // NEXT STEP: Determine which city to work in
    // ── Optimization: fetch all three city stats in one temp-script call (was 3) ──
    const cityData = await getNsDataThroughFile(ns,
        `Object.fromEntries(ns.args.map(c=>[c,[ns.bladeburner.getCityEstimatedPopulation(c),ns.bladeburner.getCityCommunities(c),ns.bladeburner.getCityChaos(c)]]))`,
        '/Temp/bladeburner-cities-all.txt', cityNames);
    const populationByCity  = Object.fromEntries(cityNames.map(c => [c, cityData[c][0]]));
    const communitiesByCity = Object.fromEntries(cityNames.map(c => [c, cityData[c][1]]));
    const chaosByCity       = Object.fromEntries(cityNames.map(c => [c, cityData[c][2]]));
    let goToCity, population, travelReason, goingRaiding = false;

    // SPECIAL CASE: GO TO LOWEST-POPULATION CITY
    // If the only operations left to us are "Raid" (reduces population by a %, which, counter-intuitively, is bad for us),
    // thrash the city with the lowest population (but still having some communities to enable Raid).
    if (getCount("Raid") > 0 && unreservedActions.every(c => getCount(c) == 0)) {
        const raidableCities = cityNames.filter(c => communitiesByCity[c] > 0); // Cities with at least one community
        // Only allow Raid if we would not be raiding our highest-population city (need to maintain at least one)
        const [highestPopCity, _] = getMaxKeyValue(populationByCity, cityNames);
        goingRaiding = raidableCities.length > 0 && (raidableCities[0] != highestPopCity || options['allow-raiding-highest-pop-city']);
        if (goingRaiding) { // Select the raid-able city with the smallest population
            [goToCity, population] = getMinKeyValue(populationByCity, raidableCities);
            travelReason = `Lowest population (${formatNumberShort(population)}) city with communities (${communitiesByCity[goToCity]}) to use up ${getCount("Raid")} Raid operations`;
        }// else log(ns, `INFO: Cannot use up raid operations because there are ${raidableCities.length} cities with communities. ` +
        //    `(--allow-raiding-highest-pop-city is set to ${options['allow-raiding-highest-pop-city']})`);
    }
    // SPECIAL CASE: GO TO HIGHEST-CHAOS CITY
    if (!goToCity && unreservedActions.every(c => getCount(c) == 0)) {
        let [maxChaosCity, maxChaos] = getMaxKeyValue(chaosByCity, cityNames);
        // If all we have left is "Stealth Retirement Operation", switch to the city with the most chaos (if it's a decent amount), and use them up.
        if (getCount("Stealth Retirement Operation") && maxChaos > options['chaos-recovery-threshold']) {
            goToCity = maxChaosCity;
            travelReason = `Highest-chaos (${maxChaos.toFixed(1)}) city to use up Stealth Retirement Operations`;
        } else if (maxChaos > options['max-chaos']) {
            goToCity = maxChaosCity;
            travelReason = `Nothing better to do, and city chaos ${maxChaos.toFixed(1)} is above --max-chaos threshold ${options['max-chaos']} - should use Diplomacy`;
        }
    } // Also, if we have nothing to do (even no Stealth Retirement), but chaos is above 'max-chaos' in some city, switch to it to do Diplomacy

    // GENERAL CASE: GO TO HIGHEST-POPULATION CITY
    if (!goToCity) { // Otherwise, cities with higher populations give better operation chances
        // Try to narrow down the cities we wish to work in to the ones with no chaos penalties
        let acceptableCities = cityNames.filter(city => chaosByCity[city] <= options['chaos-recovery-threshold']);
        // Pick the city (within chaos thresholds) with the highest population to maximize success chance.
        // If no city is within thresholds, the largest population city will be picked regardless of chaos
        [goToCity, population] = getMaxKeyValue(populationByCity, acceptableCities.length > 0 ? acceptableCities : cityNames);
        travelReason = `Highest population (${formatNumberShort(population)}) city, with chaos ${chaosByCity[goToCity].toFixed(1)}` +
            (acceptableCities.length == 0 ? ` (all cities above chaos threshold of ${options['chaos-recovery-threshold']})` : '');
    }

    // ── Optimization: batch getCity + getStamina + getCurrentAction + (conditional) getActionTime into one call ──
    // An IIFE in the eval string avoids calling getCurrentAction() twice while still using its result for getActionTime.
    let [currentCity, stamina, currentAction, currentDuration] = await getNsDataThroughFile(ns,
        `(()=>{` +
        `const city=ns.bladeburner.getCity(),` +
        `st=ns.bladeburner.getStamina(),` +
        `act=ns.bladeburner.getCurrentAction();` +
        `return[city,st,act,act?.name?ns.bladeburner.getActionTime(act.type,act.name):0];` +
        `})()`,
        '/Temp/bb-city-stamina-action.txt', []);
    // Change cities if we aren't blocked on our last task, and found a better city to work in
    if (currentCity != goToCity && Date.now() > currentTaskEndTime && (await switchToCity(ns, goToCity, travelReason)))
        currentCity = goToCity;

    // ── Optimization: fetch contract + operation + blackOps success chances in one call (was 2-3) ──
    // ns.args[2] is '' (falsy) when nextBlackOp is null, so the ternary safely returns [0,0] in the temp script.
    const allChances = await getNsDataThroughFile(ns,
        `[Object.fromEntries(JSON.parse(ns.args[0]).map(a=>[a,ns.bladeburner.getActionEstimatedSuccessChance("Contracts",a)])),` +
        `Object.fromEntries(JSON.parse(ns.args[1]).map(a=>[a,ns.bladeburner.getActionEstimatedSuccessChance("Operations",a)])),` +
        `ns.args[2]?ns.bladeburner.getActionEstimatedSuccessChance("Black Operations",ns.args[2]):[0,0]]`,
        '/Temp/bladeburner-chances-all.txt',
        [JSON.stringify(contractNames), JSON.stringify(operationNames), nextBlackOp ?? '']);
    const contractChances  = allChances[0];
    const operationChances = allChances[1];
    // Apply rank gate locally — the temp script fetches the raw chance unconditionally when nextBlackOp is set
    const blackOpsChance = (nextBlackOp === null || rank < blackOpsRanks[nextBlackOp]) ? [0, 0] : allChances[2];
    // Define some helpers for determining min/max chance for each action
    const getChance = actionName => contractNames.includes(actionName) ? contractChances[actionName] :
        operationNames.includes(actionName) ? operationChances[actionName] :
            generalActionNames.includes(actionName) ? [1, 1] : nextBlackOp == actionName ? blackOpsChance : [0, 0];
    const minChance = actionName => getChance(actionName)[0];
    const maxChance = actionName => getChance(actionName)[1];

    // NEXT STEP: Pick the action we should be working on.
    let bestActionName, reason;
    const actionSummaryString = (action) => `Success Chance: ${(100 * minChance(action)).toFixed(1)}%` +
        (maxChance(action) - minChance(action) < 0.001 ? '' : ` to ${(100 * maxChance(action)).toFixed(1)}%`) + `, Remaining: ${getCount(action)}`

    const staminaPct = stamina[0] / stamina[1];
    lowStaminaTriggered = staminaPct < options['low-stamina-pct'] || lowStaminaTriggered && staminaPct < options['high-stamina-pct'];
    // If we are suffering a stamina penalty, perform an action that consumes no stamina
    if (lowStaminaTriggered) {
        bestActionName = chaosByCity[currentCity] > options['max-chaos'] ? "Diplomacy" : "Field Analysis";
        reason = `Stamina is low: ${(100 * staminaPct).toFixed(1)}% < ${(100 * options['low-stamina-pct']).toFixed(1)}%`
    } // If current city chaos is greater than our threshold, keep it low with "Stealth Retirement" if odds are good
    else if (chaosByCity[currentCity] > options['chaos-recovery-threshold'] && getCount(antiChaosOperation) > 0 && minChance(antiChaosOperation) > 0.8) {
        bestActionName = antiChaosOperation;
        reason = `Chaos is high: ${chaosByCity[currentCity].toFixed(2)} > ${options['chaos-recovery-threshold']} (--chaos-recovery-threshold) ${actionSummaryString(bestActionName)}`;
    } // If current city chaos is very high, we should be very wary of the snowballing effects, and try to reduce it.
    else if (chaosByCity[currentCity] > options['max-chaos']) {
        bestActionName = getCount(antiChaosOperation) > 0 && minChance(antiChaosOperation) > 0.8 ? antiChaosOperation : "Diplomacy";
        reason = `Out of ${antiChaosOperation}s, and chaos ${chaosByCity[currentCity].toFixed(2)} is higher than --max-chaos ${options['max-chaos']}`;
    } // If we've previously detemined we will be raiding the lowest-population city
    else if (goingRaiding && maxChance("Raid") > options['min-success-floor']) { // Special-case: Ignore min-chance. Population estimate turns bad as we decimate it, but doesn't seem to affect success.
        bestActionName = "Raid";
        reason = `Only remaining Operations. ${actionSummaryString(bestActionName)}`;
    } else { // Otherwise, pick the "highest-tier" action we can confidently perform, which should lead to the fastest rep-gain.
        // Note: Candidate actions will be maintained in order of highest-rep to lowest-rep earning, so we can pick the first after filtering.
        let candidateActions = limitedActions;
        // We should deal with population uncertainty if its causing some mission to be on the verge of our success threshold
        const _floor = options['min-success-floor'];
        let populationUncertain = candidateActions.some(a => maxChance(a) > _floor && minChance(a) < _floor);
        // If current population uncertainty is such that some actions have a maxChance of ~100%, but not a minChance of ~100%,
        //   focus on actions that improve the population estimate, otherwise, reserve these actions for later
        // TODO: "Field Analysis" is the only population action that scales with player stats, so we should calculate and sort by
        //       "effectiveness per second" of each and see which is the most worthwhile way of improving the population estimate.
        candidateActions = populationUncertain ? populationActions : unreservedActions;
        // Filter out candidates with no contract counts remaining
        candidateActions = candidateActions.filter(a => getCount(a) > 0);
        //log(ns, `The following actions are available: ${candidateActions}`); // Debug log to see what candidate actions are

        // Dynamic action selection: pick the action with HIGHEST min success that clears the floor.
        // Adapts automatically — no fixed threshold needed. BN7 weak stats just pick the best available.
        const floor = _floor;
        const aboveFloor = candidateActions.filter(a => getCount(a) >= 1 &&
            (populationUncertain ? maxChance(a) : minChance(a)) >= floor);
        // Tier order preserved — candidateActions is already sorted highest-tier first.
        // Sorting by minChance here would pick low-tier high-chance actions (e.g. Tracking)
        // over high-tier lower-chance ones (e.g. Assassination), costing hundreds of rank/action.
        bestActionName = aboveFloor[0];
        if (bestActionName)
            reason = actionSummaryString(bestActionName);

        // If there were no operations/contracts, resort to a "General" action which always have 100% chance, but take longer and gives less reward
        if (!bestActionName) {
            if (populationUncertain) { // Lower population uncertainty
                bestActionName = "Field Analysis";
                reason = `High population uncertainty in ${currentCity}`;
            } // If all (non-reserved) operation counts are 0, and chaos isn't too high, Incite Violence to get more work (logic above should subsequently reduce chaos)
            else if (unreservedActions.every(a => getCount(a) == 0) && cityNames.every(c => chaosByCity[c] < options['max-chaos'])) {
                bestActionName = "Incite Violence";
                let [maxChaosCity, maxChaos] = getMaxKeyValue(chaosByCity, cityNames);
                reason = `No work available, and max city chaos is ${maxChaos.toFixed(1)} in ${maxChaosCity}, ` +
                    `which is less than --max-chaos threshold ${options['max-chaos']}`;
            } // Otherwise, consider training
            else if (staminaPct > options['high-stamina-pct'] &&
                unreservedActions.some(a => getCount(a) >= 1 && maxChance(a) > options['min-success-floor'] && minChance(a) <= options['min-success-floor'])) {
                // Adaptive training: train whenever actions exist that COULD be done (maxChance > floor)
                // but can't be done reliably yet (minChance <= floor). Combat stat gains close this gap.
                // Naturally trains more in BN7 (wide min/max gap from weak stats) and stops automatically.
                bestActionName = "Training";
                const improvable = unreservedActions.filter(a => getCount(a) >= 1 && maxChance(a) > options['min-success-floor'] && minChance(a) <= options['min-success-floor']);
                reason = `Improving stats for: ` +
                    improvable.map(a => `${a} (min:${(100*minChance(a)).toFixed(0)}% max:${(100*maxChance(a)).toFixed(0)}%)`).join(", ");
            } else { // Otherwise, Field Analysis
                bestActionName = "Field Analysis"; // Gives a little rank, and improves population estimate. Best we can do when there's nothing else.
                reason = `Nothing better to do`;
            }
        }
        // NOTE: We never "Recruit". Community consensus is that team mates die too readily, and have minimal impact on success.
        // NOTE: We don't use the "Hyperbolic Regeneration Chamber". We are cautious enough that we should never need healing.
    }

    // currentAction and currentDuration already fetched in the city/stamina/action batch above
    // Special case: If the user has manually kicked off the last BlackOps, don't interrupt it
    // Special case: If the user has manually kicked off the last BlackOps, don't interrupt it, let it be our last task
    if (currentAction?.name == remainingBlackOpsNames[remainingBlackOpsNames - 1]) lastAssignedTask = currentAction;
    // Warn the user if it looks like a task was interrupted by something else (user activity or bladeburner automation). Ignore if our last assigned task has run out of actions.
    if (lastAssignedTask && lastAssignedTask != currentAction?.name && getCount(lastAssignedTask) > 0) {
        log(ns, `WARNING: The last task this script assigned was "${lastAssignedTask}", but you're now doing "${currentAction?.name || '(nothing)'}". ` +
            `Have you been using Bladeburner Automation? If so, try typing "automate dis" in the Bladeburner Console.`, false, 'warning');
    } else if (currentAction?.name) {
        // currentDuration already fetched alongside currentAction in the IIFE batch above
        if (!lastAssignedTask) { // Leave a log acknowledging if we just started up and there was an activity already underway.
            log(ns, `INFO: At startup, Bladeburner was already doing "${currentAction?.name}", ` +
                (bestActionName != currentAction.name ? `but we would prefer to do "${bestActionName}", so we will be switching.` :
                    `which is what we were planning to do, so we will leave the current task alone.`));
            lastAssignedTask = bestActionName;
        }
        // Normally, we don't switch tasks if our previously assigned task hasn't had time to complete once.
        // EXCEPTION: Early after a reset, this time is LONG, and in a few seconds it may be faster to just stop and restart it.
        if (currentDuration < currentTaskEndTime - Date.now()) {
            log(ns, `INFO: ${bestActionName == currentAction.name ? 'Restarting' : 'Cancelling'} action "${currentAction.name}" because its new duration ` +
                `is less than the time remaining (${formatDuration(currentDuration)} < ${formatDuration(currentTaskEndTime - Date.now())})`);
        } else if (Date.now() < currentTaskEndTime || bestActionName == currentAction.name) return;
    } // Otherwise prior action was stopped or ended and no count remain, so we should start a new one regardless of expected currentTaskEndTime

    // Stamina gate: don't start a Black Op with low stamina — they're long actions
    // and draining to near-zero mid-operation wastes the entire run time on Field Analysis.
    if (bestActionName && remainingBlackOpsNames.includes(bestActionName) && staminaPct < options['high-stamina-pct']) {
        bestActionName = staminaPct < options['low-stamina-pct'] ? "Field Analysis" : "Field Analysis";
        reason = `Waiting for stamina to recover before Black Op (${(staminaPct*100).toFixed(1)}% < ${(options['high-stamina-pct']*100).toFixed(1)}%)`;
    }

    // When native BB is idle, bridge the AP startup gap for a currently
    // reachable NMI prospect (including an eligible bounded city relocation).
    if(options['post-nmi-ui-cooperative']&&!currentAction&&![6,7].includes(resetInfo.currentNode)&&savedPostMode(ns)){
        player=await getNsDataThroughFile(ns,'ns.getPlayer()');
        if(await reachableNmiBeforeJoin(ns))return;
    }

    // Change actions if we're not currently doing the desired action
    const bestActionType = nextBlackOp == bestActionName ? "Black Operations" : contractNames.includes(bestActionName) ? "Contracts" :
        operationNames.includes(bestActionName) ? "Operations" : "General";
    // ── Optimization: startAction + getActionTime in one temp-script call (was 2) ──
    const cooperative=options['post-nmi-ui-cooperative'];
    const [success, expectedDuration, deferred] = await getNsDataThroughFile(ns,
        cooperative?guardedBladeburnerCommand('[ns.bladeburner.startAction(ns.args[2],ns.args[3]),ns.bladeburner.getActionTime(ns.args[2],ns.args[3])]','[false,0,true]'):
            '[ns.bladeburner.startAction(ns.args[0],ns.args[1]),ns.bladeburner.getActionTime(ns.args[0],ns.args[1])]',
        cooperative?'/Temp/bladeburner-guarded-start.txt':null,cooperative?[resetInfo.lastAugReset,resetInfo.currentNode,bestActionType,bestActionName]:[bestActionType,bestActionName]);
    if(deferred)return;
    log(ns, (success ? `INFO: Switched to Bladeburner ${bestActionType} "${bestActionName}" (${reason}). ETA: ${formatDuration(expectedDuration)}` :
        `ERROR: Failed to switch to Bladeburner ${bestActionType} "${bestActionName}" (Count: ${getCount(bestActionName)}, ` +
        `ETA: ${formatDuration(expectedDuration)}, Details: ${reason})`),
        !success, success ? (options['toast-operations'] ? 'info' : undefined) : 'error');
    // Ensure we perform this new action at least once before interrupting it
    lastAssignedTask = bestActionName;
    currentTaskEndTime = !success ? 0 : Date.now() + expectedDuration + 10; // Pad this a little to ensure we don't interrupt it.
}

/** @param {NS} ns
 * Helper to switch cities. */
async function switchToCity(ns, city, reason) {
    const success=options['post-nmi-ui-cooperative']?await getNsDataThroughFile(ns,guardedBladeburnerCommand('ns.bladeburner.switchCity(ns.args[2])','null'),'/Temp/bladeburner-guarded-switch.txt',[resetInfo.lastAugReset,resetInfo.currentNode,city]):await getBBInfo(ns,'switchCity(ns.args[0])',city);
    if(success===null)return false;
    log(ns, (success ? 'INFO: Switched' : 'ERROR: Failed to switch') + ` to Bladeburner city "${city}" (${reason})`,
        !success, success ? (options['toast-relocations'] ? 'info' : undefined) : 'error');
    return success;
}

/** @param {NS} ns
 * Decides how to spend skill points. */
async function spendSkillPoints(ns) {
    while (true) {
        // ── Optimization: fetch skill points + levels + costs in one call (was 3) ──
        const skillInfo = await getNsDataThroughFile(ns,
            `[ns.bladeburner.getSkillPoints(),` +
            `Object.fromEntries(ns.args.map(s=>[s,ns.bladeburner.getSkillLevel(s)])),` +
            `Object.fromEntries(ns.args.map(s=>[s,ns.bladeburner.getSkillUpgradeCost(s)]))]`,
            '/Temp/bladeburner-skills-all.txt', skillNames);
        const [unspent, skillLevels, skillCosts] = skillInfo;
        if (unspent == 0) return;

        let skillToUpgrade, minPercievedCost = Number.MAX_SAFE_INTEGER;
        for (const skillName of skillNames) {
            let percievedCost = (skillCosts[skillName] ?? Number.POSITIVE_INFINITY) * (costAdjustments[skillName] || 1);
            if (skillName === "Overclock" && skillLevels[skillName] == 90) percievedCost = Number.POSITIVE_INFINITY;
            if (percievedCost < minPercievedCost)
                [skillToUpgrade, minPercievedCost] = [skillName, percievedCost];
        }
        if (skillCosts[skillToUpgrade] > unspent) return;
        if (await getBBInfo(ns, `upgradeSkill(ns.args[0])`, skillToUpgrade))
            log(ns, `SUCCESS: Upgraded Bladeburner skill ${skillToUpgrade}`, false, options['toast-upgrades'] ? 'success' : undefined);
        else
            log(ns, `WARNING: Something went wrong while trying to upgrade Bladeburner skill ${skillToUpgrade}. ` +
                `Currently have ${unspent} SP, upgrade should cost ${skillCosts[skillToUpgrade]} SP.`, false, 'warning');
        await ns.sleep(10);
    }
}

/** @param {NS} ns
 * Helper to try and join the Bladeburner faction ASAP. */
async function tryJoinFaction(ns, rank) {
    if (inFaction) return;
    if (rank >= 25 && await getBBInfo(ns, 'joinBladeburnerFaction()')) {
        log(ns, 'SUCCESS: Joined the Bladeburner Faction!', false, 'success');
        inFaction = true;
    } else if (rank >= 25)
        log(ns, `WARNING: Failed to join the Bladeburner faction despite rank of ${rank.toFixed(1)}`, false, 'warning');
}

let lastCanWorkCheckIdle = true;

/** @param {NS} ns
 * @param {boolean} busy - Pre-fetched isBusy() result (batched with getRank at the top of mainLoop) */
async function canDoBladeburnerWork(ns, busy) {
    if (options['ignore-busy-status'] || haveSimulacrum) return true;
    if (!busy) return lastCanWorkCheckIdle = true;
    if (lastCanWorkCheckIdle)
        log(ns, `WARNING: Cannot perform Bladeburner actions because the player is busy ` +
            `and hasn't installed the augmentation "${simulacrumAugName}"...`, false, 'warning');
    return lastCanWorkCheckIdle = false;
}

// Bridge the startup gap before AP has emitted a fresh NMI request. Only
// a verified native reachable prospect with a live post-mode AP can delay
// the optional automatic join. BN6/7 still prioritize their own mechanic.
async function reachableNmiBeforeJoin(ns){
    if(!options['post-nmi-ui-cooperative']||[6,7].includes(resetInfo.currentNode)||!savedPostMode(ns)||!(4 in ownedSourceFiles)||!player.factions.includes('Tian Di Hui'))return false;
    const g=readJson(ns,POST_GOALS),age=Date.now()-g?.time;
    if(g?.epoch===resetInfo.lastAugReset&&age>=0&&age<=120000&&Array.isArray(g.rows)&&!g.rows.some(r=>r.aug===NMI&&r.faction==='Tian Di Hui'))return false;
    const c=readJson(ns,'autopilot.js.config.txt'),cfg=Array.isArray(c)?Object.fromEntries(c):c;
    const skip=(cfg?.['skip-factions']||[]).map(f=>String(f).replaceAll('_',' '));
    if(skip.includes('Tian Di Hui'))return false;
    try{
        const q=await getNsDataThroughFile(ns,'[ns.singularity.getOwnedAugmentations(true),ns.singularity.getAugmentationPrice(ns.args[0]),ns.singularity.getAugmentationRepReq(ns.args[0]),ns.singularity.getAugmentationPrereq(ns.args[0]),ns.singularity.getFactionRep(ns.args[1]),ns.ps("home").some(p=>p.filename.replace(/^\\//,"")==="autopilot.js")]','/Temp/bladeburner-nmi-prospect.txt',[NMI,'Tian Di Hui']);
        const mult=readJson(ns,'/Temp/bitNode-multipliers.txt');
        const relocation=cfg?.['disable-infiltration-travel']?null:{reserve:Number(ns.read('reserve.txt')||0),recent:postTravelCooldown(readJson(ns,POST_TRAVEL),resetInfo.lastAugReset,resetInfo.lastNodeReset)};
        return Array.isArray(q)&&q[5]===true&&reachableNmiProspect(player,q.slice(0,5),skip,mult,relocation);
    }catch{return false;}
}
/** @param {NS} ns
 * Ensure we're in the Bladeburner division */
async function beingInBladeburner(ns) {
    // Ensure we're in the Bladeburner division. If not, wait until we've joined it.
    while (!(await getNsDataThroughFile(ns, 'ns.bladeburner.inBladeburner()'))) {
        try {
            if(options['post-nmi-ui-cooperative']&&bladeburnerJoinDeferred(ns,resetInfo.lastAugReset,resetInfo.currentNode)){
                await ns.sleep(5000);
                player=await getNsDataThroughFile(ns,'ns.getPlayer()');
                continue;
            }
            if (player.skills.strength < 100 || player.skills.defense < 100 || player.skills.dexterity < 100 || player.skills.agility < 100)
                log(ns, `Waiting for physical stats >100 to join bladeburner ` +
                    `(Currently Str: ${player.skills.strength}, Def: ${player.skills.defense}, Dex: ${player.skills.dexterity}, Agi: ${player.skills.agility})`);
            else if(await reachableNmiBeforeJoin(ns)){
                await ns.sleep(5000);
                player=await getNsDataThroughFile(ns,'ns.getPlayer()');
                continue;
            }
            else if (await (options['post-nmi-ui-cooperative']?getNsDataThroughFile(ns,guardedBladeburnerJoin(),'/Temp/bladeburner-guarded-join.txt',[resetInfo.lastAugReset,resetInfo.currentNode]):getBBInfo(ns,'joinBladeburnerDivision()'))) {
                let message = `SUCCESS: Joined Bladeburner (At ${formatDuration(getTimeInBitnode())} into BitNode)`;
                if (9 in ownedSourceFiles && options['disable-spending-hashes'])
                    message += ' --disable-spending-hashes is set, but consider running the following command to give it a boost:\n' +
                        'run spend-hacknet-hashes.js --spend-on Exchange_for_Bladeburner_Rank --spend-on Exchange_for_Bladeburner_SP --liquidate';
                log(ns, message, true, 'success');
                break;
            } else
                log(ns, 'WARNING: Failed to joined Bladeburner despite physical stats. Will try again...', false, 'warning');
            player = await getNsDataThroughFile(ns, 'ns.getPlayer()');
        }
        catch (err) {
            log(ns, `WARNING: bladeburner.js Caught (and suppressed) an unexpected error while waiting to join bladeburner, but will keep going:\n` +
                (typeof err === 'string' ? err : err.message || JSON.stringify(err)), false, 'warning');
        }
        await ns.sleep(5000);
    }
    log(ns, "INFO: We are in Bladeburner. Starting main loop...")
    // If not disabled, launch an external script to spend hashes on bladeburner rank
    if (!(9 in ownedSourceFiles)) return; // Hacknet not unlocked
    if (options['disable-spending-hashes'])
        return log(ns, `INFO: Not spending hashes on bladeburner (--disable-spending-hashes flag is set)`);
    const fPath = getFilePath('spend-hacknet-hashes.js');
    const args = ['--spend-on', 'Exchange_for_Bladeburner_Rank', '--spend-on', 'Exchange_for_Bladeburner_SP', '--liquidate'];
    if (ns.run(fPath, { preventDuplicates: true }, ...args))
        log(ns, `INFO: Launched '${fPath}' to gain Bladeburner Rank and Skill Points more quickly (Can be disabled with --disable-spending-hashes)`)
    else
        log(ns, `WARNING: Failed to launch '${fPath}' (already running?)`)
}