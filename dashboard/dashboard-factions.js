// Resolve registered script paths via script-paths.json (0 GB — ns.read only)
let _scriptPaths = null;
function resolveScript(ns, key) {
    if (!_scriptPaths) {
        _scriptPaths = {};
        try { const r = ns.read('/script-paths.json'); if (r && r !== '') { _scriptPaths = JSON.parse(r); delete _scriptPaths._comment; } } catch {}
    }
    return _scriptPaths[key] ?? (key.endsWith('.js') ? key : key + '.js');
}
/**
 * dashboard-factions.js — on-demand, Factions tab only (~3 GB static)
 *
 * ALL ns.singularity.* calls are delegated to temp scripts via ns.exec,
 * matching the same pattern as dashboard-shortcuts.js and dashboard-servers.js.
 * This script only uses: ns.exec(1.3) + ns.isRunning(0.05) + ns.read/write(0)
 * = ~3 GB total static RAM.
 *
 * Singularity costs at SF4-1 are ×16 — keeping them inline would cost
 * 528 GB for gathering alone, or 980 GB including all command handlers.
 * With exec-delegation, we only pay the full cost for <1s per gather cycle.
 *
 * RAM comparison:
 *   Old (inline):   SF4-1 ~980 GB  |  SF4-2 ~248 GB  |  SF4-3 ~65 GB
 *   New (exec):     SF4-1   ~3 GB  |  SF4-2   ~3 GB  |  SF4-3  ~3 GB
 *
 * @param {NS} ns
 */

const SING_PORT       = 18;
const FACTIONS_FILE   = '/Temp/dashboard-factions.txt';
const ACTIVE_TAB_FILE = '/Temp/dashboard-active-tab.txt';
const MY_TAB          = 'Factions';
const GATHER_SCRIPT   = '/Temp/dash-factions-gather.js';
const GATHER_OUT      = '/Temp/dash-factions-gathered.txt';
const DETAIL_SCRIPT   = '/Temp/dash-factions-details.js';
const DETAIL_OUT      = '/Temp/dash-factions-details.txt';
const CMD_SCRIPT      = '/Temp/dash-factions-cmd.js';

function writeGatherScript(ns) {
    ns.write(GATHER_SCRIPT, `
export async function main(ns) {
    const safe = f => { try { return f(); } catch { return undefined; } };
    const d = {};

    const player = safe(() => ns.getPlayer());
    const bnMults = safe(() => JSON.parse(ns.read('/Temp/bitNode-multipliers.txt') || "{}")) ?? {};
    d.donateMinFavor = Math.floor(150 * (bnMults.FavorToDonateToFaction ?? 1));
    d.fRepMult = (player?.mults?.faction_rep ?? 1) * (bnMults.FactionWorkRepGain ?? 1);
    d.currentWork = safe(() => ns.singularity.getCurrentWork());
    const installed = safe(() => ns.singularity.getOwnedAugmentations(false));
    const withPend = safe(() => ns.singularity.getOwnedAugmentations(true));
    d.factionsAvailable = Array.isArray(installed) && Array.isArray(withPend);
    d.factionAugDetailsLoaded = false;
    d.factionData = [];
    if (d.factionsAvailable && player) {
        d.pendingAugs = withPend.length - installed.length;
        const owned = new Set(withPend);
        d._owned = withPend;
        d._money = player.money;
        d.factionData = (player.factions ?? []).map(name => {
            const rep = safe(() => ns.singularity.getFactionRep(name));
            const favor = safe(() => ns.singularity.getFactionFavor(name));
            const workTypes = safe(() => ns.singularity.getFactionWorkTypes(name)) ?? [];
            const names = safe(() => ns.singularity.getAugmentationsFromFaction(name));
            const augNames = Array.isArray(names) ? names.filter(a => !owned.has(a)) : null;
            return { name, rep, favor, workTypes, augNames, augs: [], buyable: 0,
                canDonate: Number.isFinite(favor) && favor >= d.donateMinFavor };
        }).sort((a,b) => (b.rep ?? 0) - (a.rep ?? 0));
    }
    d.factionsLoaded = !!player || !d.factionsAvailable;
    d.factionsTimestamp = Date.now();
    ns.write('${GATHER_OUT}', JSON.stringify(d), 'w');
}
`, 'w');

    // Keep the expensive augmentation lookups in a separate one-shot job.
    // Summary and detail launch sequentially, so their RAM never overlaps.
    ns.write(DETAIL_SCRIPT, `
export async function main(ns) {
    const safe = f => { try { return f(); } catch { return undefined; } };
    const d = safe(() => JSON.parse(ns.read('${GATHER_OUT}')));
    if (!d || !d.factionsAvailable || !Array.isArray(d.factionData)) return;
    const owned = new Set(d._owned ?? []);
    const cache = new Map();
    let complete = true;
    for (const f of d.factionData) {
        if (!Array.isArray(f.augNames)) { complete = false; continue; }
        f.augs = f.augNames.map(name => {
            if (!cache.has(name)) {
                const repReq = safe(() => ns.singularity.getAugmentationRepReq(name));
                const price = safe(() => ns.singularity.getAugmentationPrice(name));
                const prereq = safe(() => ns.singularity.getAugmentationPrereq(name));
                const stats = safe(() => ns.singularity.getAugmentationStats(name));
                const valid = Number.isFinite(repReq) && Number.isFinite(price) && Array.isArray(prereq);
                if (!valid || !stats) complete = false;
                cache.set(name, {name, repReq, price, prereq:prereq ?? [], stats:stats ?? {}, valid});
            }
            const {valid,...aug} = cache.get(name);
            const canBuy = valid && Number.isFinite(f.rep) && Number.isFinite(d._money) &&
                f.rep >= aug.repReq && d._money >= aug.price && aug.prereq.every(p => owned.has(p));
            return {...aug,canBuy};
        }).sort((a,b)=>(a.repReq ?? Infinity)-(b.repReq ?? Infinity));
        f.buyable = f.augs.filter(a=>a.canBuy).length;
    }
    d.factionData.sort((a,b)=>b.buyable-a.buyable || (b.rep ?? 0)-(a.rep ?? 0));
    d.factionAugDetailsLoaded = complete;
    ns.write('${DETAIL_OUT}', JSON.stringify(d), 'w');
}
`, 'w');
}

async function runTemp(ns, script, timeout = 8000) {
    const pid = ns.exec(script, 'home');
    if (!pid) { ns.print('WARN: could not exec ' + script); await ns.sleep(3000); return false; }
    const deadline = Date.now() + timeout;
    while (ns.isRunning(pid) && Date.now() < deadline) await ns.sleep(50);
    return !ns.isRunning(pid);
}

async function runCmd(ns, code, uiScript = '') {
    ns.write(CMD_SCRIPT, `export async function main(ns) { ${code} }`, 'w');
    return runTemp(ns, CMD_SCRIPT, 5000);
}

/** @param {NS} ns */
export async function main(ns) {
    ns.disableLog('ALL');
    const uiScript = ns.getScriptName().replace(/dashboard-factions\.js$/, 'dashboard.js');
    const cmdPort  = ns.port.getHandle(SING_PORT);
    writeGatherScript(ns);

    ns.atExit(() => ns.write(FACTIONS_FILE, '', 'w'));

    while (true) {
        if (!ns.isRunning(uiScript, 'home')) {
            ns.print('UI closed. Exiting.'); ns.write(FACTIONS_FILE, '', 'w'); return;
        }
        try {
            const activeTab = ns.read(ACTIVE_TAB_FILE).trim();
            if (activeTab && activeTab !== MY_TAB) {
                ns.print(`Tab = "${activeTab}". Freeing RAM.`);
                ns.write(FACTIONS_FILE, '', 'w'); return;
            }
        } catch {}

        // Process commands via temp scripts — singularity calls only cost RAM during exec
        while (!cmdPort.isEmpty()) {
            try {
                const cmd = JSON.parse(cmdPort.read());
                if (cmd.dashboardTab && cmd.dashboardTab !== MY_TAB) continue;
                switch (cmd.type) {
                    case 'buyAug':
                        await runCmd(ns, `ns.singularity.purchaseAugmentation("${cmd.faction}", "${cmd.aug}")`);
                        break;
                    case 'workForFaction':
                        await runCmd(ns, `ns.singularity.workForFaction("${cmd.faction}", "${cmd.workType}", ${!!cmd.focus})`);
                        break;
                    case 'donateToFaction':
                        await runCmd(ns, `ns.singularity.donateToFaction("${cmd.faction}", ${cmd.amount})`);
                        break;
                    case 'installAugs':
                        // Pass uiScript so dashboard relaunches automatically after reset
                        await runCmd(ns, `ns.singularity.installAugmentations("${uiScript}")`);
                        break;
                    case 'upgradeRam':
                        await runCmd(ns, 'ns.singularity.upgradeHomeRam()');
                        break;
                    case 'upgradeCores':
                        await runCmd(ns, 'ns.singularity.upgradeHomeCores()');
                        break;
                    case 'buyProgram':
                        await runCmd(ns, `ns.singularity.purchaseProgram("${cmd.program}")`);
                        break;
                    case 'purchaseTor':
                        await runCmd(ns, 'ns.singularity.purchaseTor()');
                        break;
                    case 'clearWffOverride':
                        ns.write('/Temp/wff-override.txt', '', 'w');
                        break;
                    default:
                        // Commands for other tabs (ascendMember, server ops, etc.) can
                        // land here if tabs switch mid-flight — silently ignore them.
                        ns.print(`Ignored cmd: ${cmd.type}`);
                }
            } catch (e) { ns.print('CMD error: ' + (e?.message ?? e)); }
        }

        // Run the two gathers sequentially. Even if RAM is too scarce for
        // augmentation details, show the current faction/rep summary instead
        // of a permanently blank tab.
        if (!ns.isRunning(GATHER_SCRIPT,'home') && !ns.isRunning(DETAIL_SCRIPT,'home')) {
            ns.write(GATHER_OUT,'','w');
            if (await runTemp(ns,GATHER_SCRIPT,8000)) {
                try {
                    const summary = JSON.parse(ns.read(GATHER_OUT));
                    let data = summary;
                    if (summary.factionsAvailable && summary.factionData.some(f=>!Array.isArray(f.augNames) || f.augNames.length)) {
                        if (ns.read(ACTIVE_TAB_FILE).trim() === MY_TAB) {
                            ns.write(DETAIL_OUT,'','w');
                            if (await runTemp(ns,DETAIL_SCRIPT,8000)) {
                                const raw = ns.read(DETAIL_OUT);
                                if (raw) { try { data = JSON.parse(raw); } catch {} }
                            }
                        }
                    } else if (summary.factionsAvailable) data.factionAugDetailsLoaded = true;
                    delete data._owned; delete data._money;
                    if (ns.read(ACTIVE_TAB_FILE).trim() === MY_TAB)
                        ns.write(FACTIONS_FILE,JSON.stringify(data),'w');
                } catch {}
            }
        }

        await ns.sleep(2000); // Faction data changes slowly — 2s refresh is plenty
    }
}