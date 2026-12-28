import { readHandoffScratch } from "../gangs/handoff-ram.js";
import { readCorpRamGap } from "../corp/ram-policy.js";
import { choices, best, allocate, position, usable } from './hwgw-plan.js';
import { sameScript, runningTargetControllers, reconcileTargetControllers, quiesceTarget, stopTargetWorkers, matchesBatchSettings } from './hwgw-lifecycle.js';
/**
 * hwgw-manager.js — HWGW Batcher Coordinator
 *
 * Sits above hwgw-batcher.js and handles three responsibilities:
 *
 *   1. TARGET SELECTION — scans all rooted servers, scores them by estimated
 *      income per second per GB of RAM, and picks the best one(s) to batch.
 *
 *   2. BATCHER LIFECYCLE — launches hwgw-batcher.js, monitors it, and restarts
 *      it if it dies unexpectedly (desync recovery, script crash, etc.).
 *
 *   3. DAEMON.JS COORDINATION — claims purchased servers as exclusive execution
 *      hosts for worker scripts, writes that claim to a shared file so daemon.js
 *      knows to stay off those hosts. Surplus hosts remain available to the daemon.
 *
 * Usage:
 *   run hwgw-manager.js [--targets N] [--hack-percent 0-1] [--period ms]
 *                       [--delta ms] [--min-hack-chance 0-1] [--min-money $] [--quiet]
 *
 * Args:
 *   --targets         How many targets to batch simultaneously (0 = auto, default)
 *                     Auto mode picks as many targets as needed to saturate purchased server RAM.
 *   --hack-percent    Fixed fraction to steal per batch (default: automatic)
 *                     Higher = more money per batch but fewer concurrent batches.
 *                     With billions from blackjack, 10% is a reasonable default.
 *   --period          ms between batch starts (default: 200, must be >= 4×delta)
 *   --delta           ms between operations within a batch (default: 50)
 *   --min-hack-chance Minimum hack success chance to consider a target (default: 0.50)
 *                     Targets below this threshold aren't worth batching — failed
 *                     hacks waste a full batch's timing window.
 *   --min-money       Minimum maxMoney ($) a target must have. If omitted, this
 *                     is auto-derived from current hack level and BN multipliers.
 *   --quiet           Suppress terminal output
 *
 * Coordination files (shared with daemon.js):
 *   reserve.txt                    — home RAM to leave free (written by daemon.js)
 *   /Temp/hwgw-exec-hosts.txt      — purchased servers claimed for worker use
 *                                    (written by this script, read by daemon.js patch)
 *   /Temp/hwgw-status.txt          — current target + income stats for dashboards
 *
 * RAM cost: ~5.1 GB
 *   Includes: brutessh/ftpcrack/relaysmtp/httpworm/sqlinject/nuke (0.30 GB)
 *   Darknet servers excluded from exec hosts (ns.exec requires direct dnet connection).
 *   1.6 base + 1.3 exec + 0.5 kill + 0.5 ps + 0.6 scp + 0.2 scan
 *   + cheap getServerhasRootAccess/getWeakenTime/hackAnalyze calls
 *   No helpers.js import — uses readBnMults() cache pattern for 0 GB BN mults.
 */

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

// Duration ratios from game source — used for estimating thread counts in scoring
const HACK_TIME_RATIO = 0.25;
const GROW_TIME_RATIO = 0.80;
const WEAKEN_SECURITY_PER_THREAD = 0.05;
const GROW_SECURITY_PER_THREAD = 0.004;
const HACK_SECURITY_PER_THREAD = 0.002;

// How often to re-evaluate target quality (ms).
// In income BNs: 5 minutes — hacking level rises slowly, re-scoring is cheap.
// In manipulation-only BNs (BN8): 30 seconds — stock positions change as
// stockmaster trades, and we want to follow those positions quickly.
const TARGET_EVAL_INTERVAL_INCOME = 5 * 60 * 1000;
const TARGET_EVAL_INTERVAL_MANIP  = 30 * 1000;

// Must match hwgw-batcher.js MAX_BATCHES_PER_TARGET.
// Used here so RAM accounting in selectTargets reflects what the batcher
// will actually consume, preventing over-allocation at PB-scale RAM.
const MAX_BATCHES_PER_TARGET = 200;

// How long to wait before deciding a batcher has died (ms).
// A healthy batcher wakes up every period/2 ms to check completions.
// If we haven't seen it alive in 30 seconds, something is wrong.
const BATCHER_WATCHDOG_INTERVAL = 30 * 1000;

// Paths — resolved from /script-paths.json (0 GB — ns.read only). Falls back to bare filenames.
const EXEC_HOSTS_FILE = "/Temp/hwgw-exec-hosts.txt";
const STATUS_FILE = "/Temp/hwgw-status.txt";
let MANAGER_SCRIPT, BATCHER_SCRIPT, PREP_SCRIPT, WORKER_SCRIPTS;

// Worker script RAM costs, cached after the first resolveScripts() call.
// getScriptRam() is called once at startup instead of on every target in
// every estimateScore() and estimateRamPerBatch() invocation.
let HACK_RAM = 0, GROW_RAM = 0, WEAKEN_RAM = 0;

function resolveScripts(ns) {
    let paths = {};
    try {
        const raw = ns.read('/script-paths.json');
        if (raw && raw !== '') paths = JSON.parse(raw);
    } catch {}
    MANAGER_SCRIPT = paths['hwgw-manager'] ?? 'hacking/hwgw-manager.js';
    BATCHER_SCRIPT = paths['hwgw-batcher'] ?? "hacking/hwgw-batcher.js";
    PREP_SCRIPT    = paths['hwgw-prep']    ?? "hacking/hwgw-prep.js";
    WORKER_SCRIPTS = [
        paths['hwgw-weaken'] ?? "hacking/hwgw-weaken.js",
        paths['hwgw-hack']   ?? "hacking/hwgw-hack.js",
        paths['hwgw-grow']   ?? "hacking/hwgw-grow.js",
    ];
    // Cache RAM costs once here — these never change at runtime
    WEAKEN_RAM = ns.getScriptRam(WORKER_SCRIPTS[0], "home") || 0;
    HACK_RAM   = ns.getScriptRam(WORKER_SCRIPTS[1], "home") || 0;
    GROW_RAM   = ns.getScriptRam(WORKER_SCRIPTS[2], "home") || 0;
}

/** @param {NS} ns */
export async function main(ns) {
  // ── Parse arguments ───────────────────────────────────────────────────────
  const flags = ns.flags([
    ["targets", 0],  // 0 = auto-scale to fill available RAM
                     // set > 0 to cap the number of simultaneous targets
    ["hack-percent", 0], // 0 optimizes integer threads for each target's slice
    ["period", 200],           // ms between batch starts. MUST be >= 4×delta to avoid batch overlap.
                               // With delta=50: min period=200. Lower values cause operations from
                               // consecutive batches to interleave, corrupting server state.
    ["delta", 50],
    ["min-hack-chance", 0.50],
    ["min-money", 0],          // Minimum maxMoney ($) a target must have.
                               // If omitted, manager auto-derives this from
                               // hack level and BN multipliers.
    ["quiet", false],
    ["reserve-ram", 32],   // GB of home RAM to keep free. Do NOT use reserve.txt for this —
    // that file stores DOLLAR amounts for stockmaster/daemon, not RAM GB.
    ["world-server-min-ram", 8], // Minimum RAM (GB) a world server must have to be claimed as an
    // hwgw exec host. Servers below this threshold are left to daemon.js
    // for XP farming, share threads, and misc tasks.
    // 8 GB = 4 weaken threads minimum, which is worth the overhead.
    // Set to 0 to claim all rooted world servers; set very high to use
    // purchased servers only (original behaviour).
  ]);

  const maxTargets = flags["targets"];  // 0 = auto-detect below; clamped in selectTargets
  let hackPercent = flags["hack-percent"];
  const worldMinRam = flags["world-server-min-ram"];
  const delta = Math.max(10, flags.delta);
  const period = Math.max(4 * delta, flags.period);
  const minHackChance = flags["min-hack-chance"];
  const rawMinMoney = flags["min-money"];
  const quiet = flags["quiet"];

  ns.disableLog("sleep");
  ns.disableLog("exec");
  ns.disableLog("kill");
  ns.disableLog("scp");
  ns.disableLog("scan");
  ns.disableLog("getServerMaxRam");
  ns.disableLog("getServerUsedRam");

  // Resolve script paths from /script-paths.json (0 GB)
  resolveScripts(ns);

  const log = (msg) => { ns.print(msg); if (!quiet) ns.tprint(msg); };
  const logAlways = (msg) => ns.print(msg);
  const logQuiet = (msg) => ns.print(msg);

  // Multiple managers started with different arguments would each claim the
  // same workers. Keep the existing owner (or earliest live PID if no owner
  // file exists); newer launches exit before touching claims or children.
  const ownerFile = '/Temp/hwgw-owner.txt';
  const managers = ns.ps('home').filter(p => sameScript(p.filename, MANAGER_SCRIPT) && p.pid !== ns.pid);
  let ownerPid;
  try { ownerPid = JSON.parse(ns.read(ownerFile) || '{}').pid; } catch {}
  if (managers.some(p => p.pid === ownerPid || p.pid < ns.pid)) {
    logAlways('Another HWGW manager is already running. Leaving its pipeline untouched.');
    return;
  }
  // ── Read home RAM reserve ─────────────────────────────────────────────────
  // IMPORTANT: reserve.txt stores DOLLAR amounts written by autopilot.js/daemon.js
  // for stockmaster and faction-manager (e.g. $8B augmentation purchase cost).
  // Reading it as GB of RAM gives "8,000,000,000 GB reserved" which zeroes all RAM.
  // We use --reserve-ram instead, which defaults to 32 GB.
  const reserveRam = flags["reserve-ram"];
  logQuiet(`Home RAM reserve: ${reserveRam}GB`);

  // ── Claim exec hosts ─────────────────────────────────────────────────────
  // Workers run on purchased servers PLUS any rooted world servers with
  // enough RAM to be worth the overhead (>= --world-server-min-ram GB).
  // The full list is written to a coordination file so daemon.js knows to
  // leave those servers alone for hwgw workers.
  writeTempScripts(ns);
  const lease = ownerFile;
  const heartbeat = () => ns.write(lease, JSON.stringify({pid: ns.pid, time: Date.now()}), 'w');
  // Do not publish an empty claim on restart while healthy children are alive.
  // Refresh ownership, then replace the claims with the current rooted host set.
  heartbeat();
  ns.atExit(() => {
    try {
      if (JSON.parse(ns.read(lease) || '{}').pid === ns.pid) {
        ns.write(EXEC_HOSTS_FILE, '[]', 'w');
        ns.write(lease, '{}', 'w');
      }
    } catch { /* malformed claim, don't overwrite another owner */ }
  });
  await crackAllServers(ns);
  await refreshPurchasedServerCache(ns);
  let execHosts = getExecHosts(ns, worldMinRam);
  const purchasedCount = getPurchasedServers(ns).length;
  const worldCount    = execHosts.length - purchasedCount;
  if (execHosts.length === 0) {
    logAlways(`WARNING: No exec hosts found (no purchased servers, no rooted world servers >= ${worldMinRam}GB).`);
  } else {
    ns.write(EXEC_HOSTS_FILE, JSON.stringify(execHosts), "w");
    logQuiet(`Claimed ${execHosts.length} exec hosts: ${purchasedCount} purchased + ${worldCount} world (>=${worldMinRam}GB).`);
    await copyWorkerScripts(ns, execHosts, logQuiet);
  }

  // ── BitNode awareness ─────────────────────────────────────────────────────
  const bnMults = readBnMults(ns);
  const userSpecifiedMinMoney = ns.args.includes("--min-money");
  const hackLevel = Number(ns.getPlayer()?.skills?.hacking ?? 0);
  const minMoney = userSpecifiedMinMoney
    ? rawMinMoney
    : getDynamicMinMoneyThreshold(hackLevel, bnMults);

  // Determine operating mode — affects scoring, target selection, and manipulation.
  // hackIncomeViable: hacking actually earns money for the player this BN.
  // stockManipViable: stockmaster is running and has written position data we can use.
  //
  // We no longer hard-exit in BN8 (ScriptHackMoneyGain=0). Instead, scoring
  // transitions smoothly: when hackIncomeViable=false, the hack-income term in
  // estimateScore() contributes 0 and the manipulation bonus carries all the weight,
  // naturally ranking stock-linked servers highest. This removes every BN-specific
  // branch — the same code path handles BN1, BN8, BN9, BN12, and everything else.
  const hackIncomeViable = (bnMults.ScriptHackMoney ?? 1) * (bnMults.ScriptHackMoneyGain ?? 1) > 0;
  hackIncomeViableGlobal = hackIncomeViable;
  const stockPositionsFile = '/Temp/stock-probabilities.txt';

  if (!hackIncomeViable) {
    // In BNs where hack earns nothing (BN8), only run if stockmaster is active.
    // Check once at startup — if the file appears later the next target eval cycle
    // will see it and start scoring manipulation targets automatically.
    const posRaw = ns.read(stockPositionsFile);
    if (!posRaw || posRaw === '') {
      logAlways(`INFO: Hacking income disabled in this BN and stockmaster not yet running.`);
      logAlways(`      hwgw-manager will exit. Restart once stockmaster is running.`);
      ns.write(EXEC_HOSTS_FILE, "[]", "w");
      return;
    }
    logAlways(`INFO: Hack income disabled this BN — running in stock-manipulation-only mode.`);
  }
  const actualWeakenPerThread = WEAKEN_SECURITY_PER_THREAD * (bnMults.ServerWeakenRate ?? 1);
  ns.write('/Temp/hwgw-rates.txt', JSON.stringify({ ...bnMults,
    playerGrowth: ns.getPlayer().mults?.hacking_grow ?? 1, timestamp: Date.now() }), 'w');
  const hasFormulas = ns.fileExists("Formulas.exe", "home");

  // ── State ─────────────────────────────────────────────────────────────────
  // activeBatchers maps target → { pid, startTime, lastSeenAlive }
  // We track these to detect crashes and decide when to restart.
  const activeBatchers = new Map();
  let lastTargetEval = 0;
  let lastExecHostsRefresh = 0;
  let fleetRevision = ns.read('/Temp/fleet-change.txt');
  let reclaiming = false;
  let targetExecSlices = new Map(); // target → assigned server list
  let lastPositionSnapshot = ''; // JSON of owned positions, for change detection
  const prepPids = new Map(); // target → prep PID (for gate-before-batcher)
  const paths = {batcher:BATCHER_SCRIPT,prep:PREP_SCRIPT,workers:WORKER_SCRIPTS};
  const lifecycle = {batchers:activeBatchers,preps:prepPids,quarantined:new Set()};
  const rootedHosts = () => getAllRootedHosts(ns);
  const reconcile = (targets,now=Date.now()) =>
    reconcileTargetControllers(ns,paths,targets,lifecycle,now,rootedHosts,logQuiet);
  const retire = (target) => {
    const out = quiesceTarget(ns,paths,target,rootedHosts());
    activeBatchers.delete(target);
    prepPids.delete(target);
    if (out.pending) lifecycle.quarantined.add(target);
    else lifecycle.quarantined.delete(target);
    if (out.count) logQuiet(`Stopped ${out.count} HWGW process(es) for retired target "${target}".`);
  };
  // Reuse live, non-duplicate children after manager restart rather than
  // starting a second batcher/prep for the same target. Legacy duplicates
  // have ambiguous workers; only those affected targets are reset.
  const startup = reconcile(null);
  let currentTargets = startup.targets.filter(t=>activeBatchers.has(t)||prepPids.has(t)||lifecycle.quarantined.has(t));
  // A prior status can identify workers whose controller died before restart.
  // Never touch workers on a target that still has a live controller.
  try {
    const prior = JSON.parse(ns.read(STATUS_FILE) || '{}');
    for (const t of Array.isArray(prior.targets) ? prior.targets : []) {
      if (typeof t !== 'string') continue;
      if (!currentTargets.includes(t)) { retire(t); continue; }
      // A deliberately changed manager configuration should still apply after
      // restart. Compare only children provably owned by the previous manager;
      // otherwise an independent singleton is retained rather than disrupted.
      const inherited=runningTargetControllers(ns,paths,t).batchers[0];
      if (inherited && inherited.pid===prior.batchers?.[t]?.pid &&
          !matchesBatchSettings(inherited.args,{reserveRam,period,delta,
            hackPercent:hackIncomeViableGlobal?hackPercent:.002})) {
        retire(t);
        currentTargets=currentTargets.filter(target=>target!==t);
        logQuiet(`Restarting old HWGW target "${t}" because manager settings changed.`);
      }
    }
  } catch { /* stale/missing status is safe */ }
  let lastForceTarget = null; // Last value of the force-target file, to detect changes
  plannedSlices = new Map();

  logAlways(`hwgw-manager started. Targets: ${maxTargets}, hackPercent: ${(hackPercent * 100).toFixed(0)}%, minMoney: ${formatMoneyThreshold(minMoney)}${userSpecifiedMinMoney ? '' : ' (auto)'}`);

  // ── Main management loop ──────────────────────────────────────────────────
  while (true) {
    heartbeat();
    const now = Date.now();
    let blocked = reconcile(currentTargets,now).blocked;

    // ── Force-target override ─────────────────────────────────────────────
    // Written by the dashboard "Set Target" button via setForceTarget command.
    // When the value changes, retire only nonselected targets and re-evaluate
    // immediately — no waiting for the 5-minute TARGET_EVAL_INTERVAL.
    // An empty/blank file means "clear override, return to auto-select".
    try {
      const raw = ns.read('/Temp/hwgw-force-target.txt').trim();
      const forceTarget = raw || null;
      if (forceTarget !== lastForceTarget) {
        lastForceTarget = forceTarget;
        if (forceTarget) {
          logAlways(`Force-target set to "${forceTarget}" — switching immediately.`);
          // Keep the requested target's healthy existing controller, retire
          // only other selected targets, then immediately re-evaluate slices.
          for (const t of currentTargets)
            if (t !== forceTarget) retire(t);
          currentTargets = currentTargets.filter(t => t === forceTarget);
          lastTargetEval = 0;
        } else {
          logAlways(`Force-target cleared — returning to auto-select.`);
          // Scoring will retain the same target if it is still optimal.
          lastTargetEval = 0;
        }
      }
    } catch {}

    // ── Refresh exec hosts ────────────────────────────────────────────────
    // host-manager.js can buy new servers at any time. When a new purchased
    // server appears, we must claim it so workers use it and daemon.js doesn't.
    // Checked every 60 seconds — infrequent enough to be cheap, frequent enough
    // to pick up new servers before the target eval cycle fires.
    const revision = ns.read('/Temp/fleet-change.txt');
    const expanded = revision !== fleetRevision;
    if (expanded || now - lastExecHostsRefresh > 60_000) {
      fleetRevision = revision;
      const newCracks = await crackAllServers(ns);
      if (newCracks > 0) logAlways(`Cracked ${newCracks} new server(s).`);
      await refreshPurchasedServerCache(ns);
      const freshHosts = getExecHosts(ns, worldMinRam);
      const hostsChanged = freshHosts.length !== execHosts.length ||
        freshHosts.some(h => !execHosts.includes(h));
      if (hostsChanged || expanded) {
        const prevCount = execHosts.length;
        execHosts = freshHosts;
        // Invalidate slices so they're recomputed on the next target eval
        lastTargetEval = 0;
        targetExecSlices = new Map();
        // Always write the file — even an empty list tells daemon.js
        // that the partition has been released.
        ns.write(EXEC_HOSTS_FILE, JSON.stringify(execHosts), "w");
        if (execHosts.length > 0) {
          const pCount = getPurchasedServers(ns).length;
          const wCount = execHosts.length - pCount;
          await copyWorkerScripts(ns, execHosts, logQuiet);
          logAlways(`Exec hosts updated (${prevCount}→${execHosts.length}): ${pCount} purchased + ${wCount} world `);
        } else {
          logAlways(`Exec hosts cleared — purchased servers reset (aug install?). Waiting for new servers.`);
          // Hosts gone entirely — batcher has no RAM. Force re-eval so it gets
          // killed cleanly rather than spinning on empty exec hosts.
          lastTargetEval = 0;
        }
      }
      lastExecHostsRefresh = now;
    }

    // ── Re-evaluate targets periodically ─────────────────────────────────
    // Target quality changes as your hacking level rises — weaken times
    // decrease, hack chance increases, and previously-locked servers
    // become viable. Re-running the scorer every 5 minutes catches this.
    const targetEvalInterval = hackIncomeViableGlobal
      ? TARGET_EVAL_INTERVAL_INCOME
      : TARGET_EVAL_INTERVAL_MANIP;

    // In manipulation-only mode, detect position changes and force immediate
    // re-evaluation. Stockmaster may buy/sell between our 30s intervals;
    // we want to follow those positions within one loop tick (2s).
    if (!hackIncomeViableGlobal) {
      const pos = readStockPositions(ns);
      const snapshot = pos ? JSON.stringify(
        Object.fromEntries(Object.entries(pos)
          .filter(([, v]) => position(v))
          .map(([k, v]) => [k, { l: v.sharesLong, s: v.sharesShort }])
        )) : '';
      if (snapshot !== lastPositionSnapshot) {
        lastPositionSnapshot = snapshot;
        if (lastTargetEval > 0) { // don't trigger on first startup
          logAlways(`Stock positions changed — forcing target re-evaluation.`);
          lastTargetEval = 0;
        }
      }
    }

    if (now - lastTargetEval > targetEvalInterval) {
      const player = hasFormulas ? ns.getPlayer() : null;
      // If a force-target override is active, skip scoring entirely and use it directly.
      let newTargets = lastForceTarget
        ? [lastForceTarget]
        : await selectTargets(ns, maxTargets, minHackChance, minMoney, hackPercent,
        period, bnMults, hasFormulas,
        actualWeakenPerThread, execHosts, player, logQuiet,
        readStockPositions(ns));

      // Only relax an automatically derived money floor.
      if (!newTargets.length && !currentTargets.length && !lastForceTarget &&
          execHosts.length && minMoney && !userSpecifiedMinMoney) {
        newTargets = await selectTargets(ns, maxTargets, minHackChance, 0, hackPercent, period,
          bnMults, hasFormulas, actualWeakenPerThread, execHosts, player, logQuiet, readStockPositions(ns));
      }
      // Check if our target list has changed. If a better target emerged,
      // kill the batcher on the old target and let it restart on the new one.
      if (lastForceTarget) plannedSlices = new Map([[lastForceTarget, execHosts]]);
      const targetsChanged = !arraysEqual(currentTargets, newTargets);
      const positionsClosed = !hackIncomeViableGlobal && !lastForceTarget &&
        !Object.values(readStockPositions(ns) || {}).some(row => position(row));
      if (!targetsChanged && newTargets.length)
        targetExecSlices = publishSlices(ns, newTargets);
      if (targetsChanged && (newTargets.length || positionsClosed || !execHosts.length)) {
        if (currentTargets.length > 0) {
          logAlways(`Target update: ${currentTargets.join(", ")} → ${newTargets.join(", ")}`);
          for (const oldTarget of currentTargets) {
            if (!newTargets.includes(oldTarget)) {
              retire(oldTarget);
            }
          }
        }
        const before = currentTargets;
        currentTargets = newTargets;
        blocked = reconcile(currentTargets,now).blocked;
        // A newly selected target may have old workers without a controller.
        // Clear only its pipeline jobs before starting a fresh prep.
        for (const t of currentTargets) {
          if (before.includes(t) || activeBatchers.has(t) || prepPids.has(t) || blocked.has(t)) continue;
          const orphaned = stopTargetWorkers(ns,paths,t,rootedHosts());
          if (orphaned.pending) { lifecycle.quarantined.add(t); blocked.add(t); }
        }

        // Assign per-target server slices so batchers don't contend for RAM.
        // Must happen before prep launch so prep also uses the correct slice.
        targetExecSlices = publishSlices(ns, currentTargets);

        // Launch one prep per target, each constrained to its own server slice.
        // This prevents prep from one target eating into the RAM another
        // batcher needs, which would cause immediate desyncs on that batcher.
        for (const t of currentTargets) {
          if (blocked.has(t) || activeBatchers.has(t) || prepPids.has(t)) continue;
          // Recheck actual home processes immediately before exec (including
          // argument variants and leading slash differences).
          const existing = runningTargetControllers(ns,paths,t);
          if (existing.batchers.length || existing.preps.length) continue;
          ns.write(`/Temp/hwgw-prep-${t}.txt`, "", "w");
          const slice = targetExecSlices.get(t) ?? execHosts;
          // Prep reads its per-target slice from /Temp/hwgw-exec-hosts-{target}.txt.
          if (ns.getScriptRam(PREP_SCRIPT, 'home') > ns.getServerMaxRam('home') - ns.getServerUsedRam('home') - Math.max(readCorpRamGap(ns),readHandoffScratch(ns))) continue;
          const pp = ns.exec(PREP_SCRIPT, "home", {threads:1,preventDuplicates:true}, t,
            "--reserve", reserveRam, "--quiet", "--manager-prep");
          if (pp > 0) {
            logQuiet(`Launched prep for "${t}" on ${slice.length} servers (PID ${pp})`);
            prepPids.set(t, pp); // track for batcher gate
          } else {
            logAlways(`WARNING: Could not launch prep for "${t}" (insufficient RAM?). Batcher will self-prep.`);
          }
        }
      }
      lastTargetEval = now;

      if (currentTargets.length === 0) {
        // Allow one daemon targeting pass to vacate claimed RAM before scoring again.
        if (!reclaiming && execHosts.length) {
          reclaiming = true;
          lastTargetEval = 0;
          await ns.sleep(3000);
          continue;
        }
        reclaiming = false;
        logAlways('No viable HWGW targets. Rechecking in 30s or on fleet expansion.');
        ns.write(EXEC_HOSTS_FILE, '[]', 'w');
        for (let i = 0; i < 15 && ns.read('/Temp/fleet-change.txt') === fleetRevision; i++) {
          heartbeat();
          await ns.sleep(2000);
        }
        heartbeat();
        ns.write(EXEC_HOSTS_FILE, JSON.stringify(execHosts), 'w');
        lastTargetEval = 0;
        reclaiming = true;
        await ns.sleep(3000);
        continue;
      }
    }

    reclaiming = false;
    // ── Watchdog: restart dead batchers ──────────────────────────────────
    // A batcher that crashes (unhandled exception, killed by user, etc.)
    // won't clean up after itself. We detect this by checking whether its
    // PID is still running, then restart it against the same target.
    blocked = reconcile(currentTargets,now).blocked;
    for (const target of currentTargets) {
      if (blocked.has(target)) continue;
      const batcherInfo = activeBatchers.get(target);

      if (batcherInfo) {
        const isAlive = ns.isRunning(batcherInfo.pid);
        if (isAlive) {
          // Still running — update its "last seen alive" timestamp
          batcherInfo.lastSeenAlive = now;
          continue;
        }
        // PID is gone — batcher exited (normal after desync+prep, or crashed)
        logQuiet(`Batcher for "${target}" (PID ${batcherInfo.pid}) has exited. Restarting...`);
        activeBatchers.delete(target);
      }

      // Gate: don't launch batcher while prep is still running for this target.
      // Prep's grow workers raise security; if hack workers land simultaneously,
      // security spikes further and grow becomes far less effective (see notes §3).
      const prepPidForTarget = prepPids.get(target);
      if (prepPidForTarget && ns.isRunning(prepPidForTarget)) {
        logQuiet(`Prep still running for "${target}" (PID ${prepPidForTarget}). Deferring batcher.`);
        continue;
      }
      if (prepPidForTarget) prepPids.delete(target); // prep finished, clear the gate

      // A stale PID map is never authority to launch a duplicate.
      const existing = runningTargetControllers(ns,paths,target);
      if (existing.batchers.length || existing.preps.length) continue;
      // Launch a new batcher for this target, using its dedicated server slice
      const targetSlice = targetExecSlices.get(target) ?? execHosts;
      const pid = launchBatcher(ns, target, hackPercent, period, delta,
        reserveRam, quiet, targetSlice, logQuiet);
      if (pid > 0) {
        activeBatchers.set(target, { pid, startTime: now, lastSeenAlive: now });
        log(`Launched batcher for "${target}" (PID ${pid})`);
      } else {
        logAlways(`ERROR: Failed to launch batcher for "${target}". Not enough home RAM?`);
        if (!activeBatchers.size && ![...prepPids.values()].some(pid => ns.isRunning(pid))) {
          logAlways('Releasing hosts to daemon until autopilot can retry.');
          return;
        }
      }
    }
    const status = {
      timestamp: now,
      targets: currentTargets,
      batchers: Object.fromEntries(
        [...activeBatchers.entries()].map(([t, info]) => [t, {
          pid: info.pid,
          uptimeS: Math.floor((now - info.startTime) / 1000),
        }])
      ),
      execHosts,
      reserveRam,
      minMoney,
      bnMults: {
        ServerWeakenRate: bnMults.ServerWeakenRate,
        ServerGrowthRate: bnMults.ServerGrowthRate
      },
    };
    ns.write(STATUS_FILE, JSON.stringify(status, null, 2), "w");

    // Check back in every 2 seconds.
    // 2s keeps force-target latency low and makes the underutilization watchdog
    // react 5× faster with negligible extra CPU cost (manager does almost nothing
    // on most iterations — it only acts when an interval or threshold fires).
    await ns.sleep(2 * 1000);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TARGET SELECTION
// ─────────────────────────────────────────────────────────────────────────────

let plannedSlices = new Map();
function publishSlices(ns, targets) {
  // Leave whole hosts that cannot increase throughput available to daemon XP jobs.
  ns.write(EXEC_HOSTS_FILE, JSON.stringify([...plannedSlices.values()].flat()), 'w');
  for (const t of targets)
    ns.write('/Temp/hwgw-exec-hosts-' + t + '.txt', JSON.stringify(plannedSlices.get(t) || []), 'w');
  return plannedSlices;
}

// Reclaim only our worker capacity in projections. Actual launches always
// check free RAM again. Unrelated scripts remain charged against each host.
function capacity(ns, name) {
  const max = ns.getServerMaxRam(name);
  const own = ns.ps(name).reduce((sum, p) => sum + (WORKER_SCRIPTS.some(file=>sameScript(p.filename,file))
    ? p.threads * ns.getScriptRam(p.filename, 'home') : 0), 0);
  return { name, gb: usable(Math.min(max, Math.max(0, max - ns.getServerUsedRam(name) + own)),
    { hack: HACK_RAM, grow: GROW_RAM, weaken: WEAKEN_RAM }) };
}

// Server → stock symbol map (mirrors hwgw-batcher.js and daemon.js).
// Used by selectTargets() and estimateScore() to look up position data.
// Server hostname → stock symbol.
// Source: src/StockMarket/Enums.ts (LocationName → symbol) cross-referenced
// with src/Server/data/servers.ts (hostname → organizationName).
// WDS (Watchdog Security) has no hackable server — omitted by design.
const SERVER_STOCK_SYMBOLS = {
    "foodnstuff":"FNS",  "joesguns":"JGN",   "sigma-cosmetics":"SGC",
    "omega-net":"OMGA",  "comptek":"CTK",    "netlink":"NTLK",
    "syscore":"SYSC",   "catalyst":"CTYS",  "lexo-corp":"LXO",
    "alpha-ent":"APHE", "rho-construction":"RHOC", "aerocorp":"AERO",
    "global-pharm":"GPH","omnia":"OMN",    "defcomm":"DCOMM",
    "solaris":"SLRS",   "icarus":"ICRS",   "univ-energy":"UNV",
    "nova-med":"NVMD",  "titan-labs":"TITN","microdyne":"MDYN",
    "stormtech":"STM",  "helios":"HLS",    "vitalife":"VITA",
    "fulcrumtech":"FLCM","4sigma":"FSIG",  "kuai-gong":"KGI",
    "omnitek":"OMTK",  "blade":"BLD",      "clarkinc":"CLRK",
    "ecorp":"ECP",     "megacorp":"MGCP",  "fulcrumassets":"FLCM",
};

/**
 * Read stockmaster's position data from the shared file.
 * Returns a map of { sym → { prob, sharesLong, sharesShort } }, or null if unavailable.
 * Uses ns.read() (0 GB) — called once per selectTargets() invocation.
 */
function readStockPositions(ns) {
  try {
    const raw = ns.read('/Temp/stock-probabilities.txt');
    if (!raw || raw === '') return null;
    return JSON.parse(raw); // { SYM: { prob, sharesLong, sharesShort }, ... }
  } catch {
    return null;
  }
}

let hackIncomeViableGlobal = true;

async function selectTargets(ns, maxTargets, minHackChance, minMoney, hackPercent, period,
  bnMults, hasFormulas, actualWeakenPerThread, execHosts, player, logFn, stockPositions = null) {
  const myHackLevel = ns.getHackingLevel();
  const scored = [];
  const playerGrowth = ns.getPlayer().mults?.hacking_grow ?? 1;
  const usesPreparedChance = hasFormulas && !!player;
  const hosts = (execHosts || []).filter(h => ns.serverExists(h)).map(h => capacity(ns, h));
  const totalRam = hosts.reduce((sum,h) => sum + h.gb, 0);
  const delta = ns.args.includes("--delta") ? Math.max(10, Number(ns.args[ns.args.indexOf("--delta") + 1]) || 50) : 50;

  if (totalRam <= 0) {
    logFn(`No viable targets: exec RAM is 0. No purchased servers? All servers full? ` +
      `Exec hosts: ${hosts.length}.`);
    return [];
  }

  // Read stockmaster positions once for the whole scoring pass.
  // Callers may pass pre-fetched positions (for the watchdog path); otherwise we read here.
  const stockPos = stockPositions ?? readStockPositions(ns);

  let skipNoMoney = 0, skipMinMoney = 0, skipLevel = 0, skipChance = 0, skipRam = 0;

  // Pre-compute hackPct/hackChance for all rooted hosts in one batch.
  // With Formulas.exe this uses the prepped server state (max money, min sec),
  // because target selection should judge what prep can reach, not the current
  // live state of a half-drained or half-weakened server.
  // Saves 2 GB static RAM by avoiding direct ns.hackAnalyze/ns.hackAnalyzeChance.
  const allRooted = getAllRootedHosts(ns);
  const hackData = await precomputeHackData(ns, allRooted, hasFormulas, player);

  ns.write('/Temp/hwgw-analysis.txt', JSON.stringify({timestamp: Date.now(), data: hackData}), 'w');
  for (const host of allRooted) {
    const maxMoney = ns.getServerMaxMoney(host);
    const reqLevel = ns.getServerRequiredHackingLevel(host);
    if (!maxMoney || maxMoney <= 0) { skipNoMoney++; continue; }
    if (minMoney > 0 && maxMoney < minMoney) { skipMinMoney++; continue; }
    if (reqLevel > myHackLevel) { skipLevel++; continue; }

    const hd = hackData[host] ?? { hackPct: 0, hackChance: 0 };
    if (usesPreparedChance && hd.hackChance < minHackChance) { skipChance++; continue; }

    const weakenTime = ns.getWeakenTime(host);
    const exposure = Math.abs(position(stockPos?.[SERVER_STOCK_SYMBOLS[host]]));
    if (!hackIncomeViableGlobal && !exposure) continue;
    let timing;
    try {
      const report = JSON.parse(ns.read('/Temp/hwgw-performance-' + host + '.txt') || '{}');
      if (Date.now() - report.timestamp < 90000) timing = report;
    } catch { /* use requested spacing */ }
    const rows = choices({ pct: hd.hackPct, weakenTime,
      period: Math.max(period, timing?.period || 0), delta: Math.max(delta, timing?.delta || 0),
      growth: ns.getServerGrowth(host) * playerGrowth * (bnMults.ServerGrowthRate ?? 1),
      minSec: ns.getServerMinSecurityLevel(host), weaken: actualWeakenPerThread,
      ram: { hack: HACK_RAM, grow: GROW_RAM, weaken: WEAKEN_RAM },
      fixed: hackIncomeViableGlobal ? hackPercent : .002 });
    if (!rows.length) continue;
    const cash = maxMoney * hd.hackChance * (bnMults.ScriptHackMoneyGain ?? 1);
    // Bounded ranking preference only. Never count stock influence as earned cash.
    const value = hackIncomeViableGlobal ? cash * (1 + .1 * exposure / (maxMoney + exposure)) : exposure;
    if (value > 0) scored.push({ host, rows, value, cash });
  }
  const controllerRam = ns.getScriptRam(BATCHER_SCRIPT, 'home');
  if (!(controllerRam > 0)) return [];
  const existing = new Set(ns.ps('home').filter(p => sameScript(p.filename,BATCHER_SCRIPT)).map(p=>p.args?.[0])).size;
  const room = ns.getServerMaxRam('home') - ns.getServerUsedRam('home') - Math.max(readCorpRamGap(ns),readHandoffScratch(ns));
  const cap = Math.min(maxTargets > 0 ? maxTargets : 20,
    existing + Math.max(0, Math.floor(room / controllerRam)));
  plannedSlices = allocate(scored, hosts, cap);
  // Estimate marginal cash from one extra host. Exclude speculative stock returns.
  const capacities = new Map(hosts.map(h => [h.name, h.gb]));
  const gains = {};
  for (let gb = 2; gb <= 2 ** 20; gb *= 2) {
    let extra = 0;
    for (const c of scored) {
      if (!plannedSlices.has(c.host) && plannedSlices.size >= cap) continue;
      const used = (plannedSlices.get(c.host) || []).reduce((s,h) => s + capacities.get(h), 0);
      extra = Math.max(extra, c.cash * ((best(c.rows, used + gb)?.rate || 0) - (best(c.rows, used)?.rate || 0)));
    }
    gains[gb] = extra;
  }
  ns.write('/Temp/hwgw-marginal.txt', JSON.stringify({ timestamp: Date.now(), gains }), 'w');
  logFn('Allocated ' + hosts.length + ' execution hosts across ' + plannedSlices.size + ' targets');
  return [...plannedSlices.keys()];
}

// ─────────────────────────────────────────────────────────────────────────────
// BATCHER LIFECYCLE
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Launch hwgw-batcher.js against the given target.
 *
 * The batcher is launched on home with 1 thread (it's a controller, not a worker).
 * Its RAM cost is charged against home's reserved pool — that's the point of the
 * reserve. We pass --quiet so the batcher doesn't flood the terminal; it logs
 * to its own tail window.
 *
 * @returns {number} PID of the launched batcher, or 0 on failure
 */
function launchBatcher(ns, target, hackPercent, period, delta, reserveRam,
  quiet, execHosts, logFn) {
  // Build the argument list for the batcher.
  // Note: we pass --exec-hosts so the batcher knows to restrict workers to
  // purchased servers. This is the mechanism that enforces the partition.
  // The batcher's getAllRootedHosts will need to respect this — see below.
  // In manipulation-only BNs, use a tiny hackPercent so thread counts stay
  // within available RAM. The batcher's income is $0 anyway (ScriptHackMoneyGain=0)
  // so all that matters is manipulation throughput (batches/s × hack probability).
  const effectiveBatcherHackPct = hackIncomeViableGlobal
    ? hackPercent
    : 0.002;
  const args = [
    target,
    "--reserve", reserveRam,
    "--period", period,
    "--delta", delta,
    "--hack-percent", effectiveBatcherHackPct,
  ];
  if (quiet) args.push("--quiet");

  // Ensure the batcher script is on home (it should be, but be defensive)
  if (!ns.fileExists(BATCHER_SCRIPT, "home")) {
    logFn(`ERROR: ${BATCHER_SCRIPT} not found on home. Cannot launch.`);
    return 0;
  }

  if (ns.getScriptRam(BATCHER_SCRIPT, 'home') > ns.getServerMaxRam('home') - ns.getServerUsedRam('home') - Math.max(readCorpRamGap(ns),readHandoffScratch(ns))) return 0;
  return ns.exec(BATCHER_SCRIPT, "home", {threads:1,preventDuplicates:true}, ...args);
}

// ─────────────────────────────────────────────────────────────────────────────
// UTILITY FUNCTIONS
// ─────────────────────────────────────────────────────────────────────────────

// ── RAM-saving temp script helpers ─────────────────────────────────────────
// These delegate expensive ns.* calls to short-lived temp scripts so the
// parent (hwgw-manager.js) doesn't pay their static RAM cost.
// ns.exec (1.3 GB) and ns.isRunning (0.05 GB) are already in our RAM budget.

const PSERV_GATHER   = '/Temp/pserv-gather.js';
const PSERV_FILE     = '/Temp/pserv-list.txt';
const HACK_GATHER    = '/Temp/hackdata-gather.js';
const HACK_DATA_FILE = '/Temp/hackdata-cache.txt';

/** Write the temp scripts to disk once at startup */
function writeTempScripts(ns) {
  ns.write(PSERV_GATHER,
    'export async function main(ns) { ns.write("/Temp/pserv-list.txt", JSON.stringify(ns.cloud.getServerNames()), "w"); }', 'w');
  ns.write(HACK_GATHER, [
    'export async function main(ns) {',
    '  const hosts = JSON.parse(ns.args[0]);',
    '  const data = {};',
    '  for (const h of hosts) {',
    '    const pct = ns.hackAnalyze(h);',
    '    data[h] = { hackPct: pct, hackChance: pct > 0 ? ns.hackAnalyzeChance(h) : 0 };',
    '  }',
    '  ns.write("/Temp/hackdata-cache.txt", JSON.stringify(data), "w");',
    '}',
  ].join('\n'), 'w');
}

async function runTempAndWait(ns, script, args = [], timeout = 10000) {
  if (ns.getScriptRam(script, "home") > ns.getServerMaxRam("home") - ns.getServerUsedRam("home") - Math.max(readCorpRamGap(ns),readHandoffScratch(ns))) return false;
  const pid = ns.exec(script, 'home', 1, ...args);
  if (!pid) return false;
  const dl = Date.now() + timeout;
  while (ns.isRunning(pid) && Date.now() < dl) await ns.sleep(50);
  return !ns.isRunning(pid);
}

/** Fetch purchased server names via temp script (saves 1.05 GB vs ns.cloud.getServerNames) */
async function refreshPurchasedServerCache(ns) {
  await runTempAndWait(ns, PSERV_GATHER, [], 3000);
}

/** Read cached purchased server list (synchronous, 0 GB) */
function getPurchasedServers(ns) {
  try { return JSON.parse(ns.read(PSERV_FILE) || '[]'); } catch { return []; }
}

/**
 * Pre-compute hackAnalyze + hackAnalyzeChance for a list of hosts.
 * With Formulas.exe: uses ns.formulas.hacking.* on the prepped server state
 * (max money, min security).
 * Without: delegates to temp script (saves 2 GB vs direct ns.hackAnalyze/hackAnalyzeChance)
 * and only provides live-state estimates, so chance filtering is skipped.
 * Returns: { hostname: { hackPct, hackChance }, ... }
 */
async function precomputeHackData(ns, hosts, hasFormulas, player) {
  if (hasFormulas && player) {
    const data = {};
    for (const h of hosts) {
      const srv = ns.getServer(h);
      srv.moneyAvailable = ns.getServerMaxMoney(h);
      srv.hackDifficulty = ns.getServerMinSecurityLevel(h);
      data[h] = {
        hackPct:    ns.formulas.hacking.hackPercent(srv, player),
        hackChance: ns.formulas.hacking.hackChance(srv, player),
      };
    }
    return data;
  }
  // No Formulas.exe: temp script computes hackAnalyze + hackAnalyzeChance
  if (!await runTempAndWait(ns, HACK_GATHER, [JSON.stringify(hosts)], 10000)) return {};
  try { return JSON.parse(ns.read(HACK_DATA_FILE) || '{}'); } catch { return {}; }
}

/**
 * Get all servers to claim as hwgw exec hosts: purchased servers PLUS rooted
 * world servers with at least worldMinRam GB of RAM.
 *
 * Why include world servers?
 *   Purchased servers hold most of the RAM budget, but world servers (32–512 GB
 *   at the high end) add meaningful capacity — especially early in a BN before
 *   large purchased servers are online. hwgw workers are single-shot scripts at
 *   1.70–1.75 GB each, so even a 16 GB world server contributes ~9 useful threads.
 *   Claiming them here tells daemon.js to stop running /Remote/ hack scripts on
 *   them, eliminating the last source of daemon/batcher RAM contention.
 *
 * Why worldMinRam >= 8 GB default?
 *   Servers below 8 GB contribute < 4 threads — barely worth the overhead of
 *   iterating them in every launchWorker call. They're left to daemon for share
 *   threads, XP farming, and other misc tasks that need a home base.
 *
 * Home is always excluded — the batcher respects --reserve-ram for home,
 * and daemon needs home for its own orchestration scripts.
 *
 * @param {NS} ns
 * @param {number} worldMinRam — minimum server RAM (GB) to include world servers
 * @returns {string[]} combined list of exec host hostnames
 */
function getExecHosts(ns, worldMinRam) {
  const purchased = getPurchasedServers(ns).filter(host => ns.serverExists(host));
  const purchasedSet = new Set(purchased);

  // worldMinRam <= 0 means caller explicitly wants purchased-only
  if (worldMinRam <= 0) return purchased;

  // The root sweep is in-process. No helper produces a rooted-hosts file.
  const worldServers = getAllRootedHosts(ns).filter(h =>
    h !== 'home' && !h.startsWith('hacknet') && !purchasedSet.has(h)
    && ns.getServerMaxRam(h) >= worldMinRam);

  return [...purchased, ...worldServers];
}

/**
 * Copy all worker scripts to the given execution hosts.
 * Done once at startup so workers can be exec'd there without per-launch scp calls.
 *
 * @param {NS} ns
 * @param {string[]} hosts
 * @param {Function} logFn
 */
async function copyWorkerScripts(ns, hosts, logFn) {
  const scripts = [...WORKER_SCRIPTS, BATCHER_SCRIPT, PREP_SCRIPT];
  for (const host of hosts) {
    for (const script of scripts) {
      if (ns.fileExists(script, "home") && host !== "home") {
        ns.scp(script, host, "home");
      }
    }
  }
  logFn(`Worker scripts copied to ${hosts.length} exec hosts.`);
}

/**
 * Read BitNode multipliers from daemon.js's cache file at no RAM cost.
 * See hwgw-prep.js and hwgw-batcher.js for the full explanation of why
 * this pattern is used instead of importing from helpers.js.
 */
function readBnMults(ns) {
  try {
    const cached = ns.read('/Temp/bitNode-multipliers.txt');
    if (cached && cached !== '') return JSON.parse(cached);
  } catch { /* fall through */ }

  // Comprehensive fallback from game source (BitNode.tsx). Only HWGW-relevant fields.
  // BN12 uses level 1 estimate (inc=1.02, dec=0.98) — real values come from cache file.
  const currentBN = ns.getResetInfo().currentNode;
  const table = {
    1:  {},
    2:  { HackingLevelMultiplier: 0.8, ServerGrowthRate: 0.8, ServerMaxMoney: 0.08 },
    3:  { HackingLevelMultiplier: 0.8, ServerGrowthRate: 0.2, ServerMaxMoney: 0.04, ScriptHackMoney: 0.2 },
    4:  { ServerMaxMoney: 0.1125, ScriptHackMoney: 0.2, HackExpGain: 0.4 },
    5:  { ScriptHackMoney: 0.15, HackExpGain: 0.5 },
    6:  { HackingLevelMultiplier: 0.35, ServerMaxMoney: 0.2, ScriptHackMoney: 0.75, HackExpGain: 0.25 },
    7:  { HackingLevelMultiplier: 0.35, ServerMaxMoney: 0.2, ScriptHackMoney: 0.5, HackExpGain: 0.25 },
    8:  { ScriptHackMoney: 0.3, ScriptHackMoneyGain: 0 },
    9:  { HackingLevelMultiplier: 0.5, ServerMaxMoney: 0.01, ScriptHackMoney: 0.1, HackExpGain: 0.05 },
    10: { HackingLevelMultiplier: 0.35, ScriptHackMoney: 0.5 },
    11: { HackingLevelMultiplier: 0.6, ServerGrowthRate: 0.2, ServerMaxMoney: 0.01, ServerWeakenRate: 2, HackExpGain: 0.5 },
    12: { HackingLevelMultiplier: 0.98, ServerGrowthRate: 0.98, ServerMaxMoney: 0.96, ServerWeakenRate: 0.98, ScriptHackMoney: 0.98, HackExpGain: 0.98 },
    13: { HackingLevelMultiplier: 0.25, ServerMaxMoney: 0.3375, ScriptHackMoney: 0.2, HackExpGain: 0.1 },
    14: { HackingLevelMultiplier: 0.4, ServerMaxMoney: 0.7, ScriptHackMoney: 0.3 },
    15: { HackingLevelMultiplier: 0.6, ServerMaxMoney: 0.8 },
  };
  const overrides = table[currentBN] ?? {};
  return { ServerWeakenRate: 1, ServerGrowthRate: 1, ServerMaxMoney: 1, ScriptHackMoney: 1,
           ScriptHackMoneyGain: 1, HackingLevelMultiplier: 1, HackExpGain: 1, ...overrides };
}

function getDynamicMinMoneyThreshold(hackLevel, bnMults = {}) {
  const effectiveHackLevel = Math.max(0, Number(hackLevel ?? 0) * Math.max(0.01, Number(bnMults.HackingLevelMultiplier ?? 1)));
  let baseThreshold = 0;
  if (effectiveHackLevel >= 1000) baseThreshold = 1e9;
  else if (effectiveHackLevel >= 500) baseThreshold = 1e8;
  else if (effectiveHackLevel >= 250) baseThreshold = 2e7;
  else if (effectiveHackLevel >= 100) baseThreshold = 1e7;
  else if (effectiveHackLevel >= 50) baseThreshold = 1e6;
  else return 0;

  const serverMoneyScale = Math.max(0.01, Number(bnMults.ServerMaxMoney ?? 1));
  return roundMoneyThreshold(baseThreshold * serverMoneyScale);
}

function roundMoneyThreshold(value) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const power = Math.max(0, Math.floor(Math.log10(value)) - 1);
  const unit = 10 ** power;
  return Math.max(unit, Math.round(value / unit) * unit);
}

function formatMoneyThreshold(value) {
  if (!Number.isFinite(value) || value <= 0) return '$0';
  const abs = Math.abs(value);
  if (abs >= 1e12) return '$' + (value / 1e12).toFixed(2) + 't';
  if (abs >= 1e9)  return '$' + (value / 1e9).toFixed(2) + 'b';
  if (abs >= 1e6)  return '$' + (value / 1e6).toFixed(2) + 'm';
  if (abs >= 1e3)  return '$' + (value / 1e3).toFixed(1) + 'k';
  return '$' + value.toFixed(0);
}

/**
 * Try to crack (root) every reachable server we don't already own.
 * Port openers cost 0.05 GB each (6 total = 0.30 GB added to manager static RAM).
 * Try only installed programs and skip NUKE until enough ports can open.
 * Returns number of newly rooted servers.
 */
function crackAllServers(ns) {
  const programs = [
    ['BruteSSH.exe','sshPortOpen',h=>ns.brutessh(h)],
    ['FTPCrack.exe','ftpPortOpen',h=>ns.ftpcrack(h)],
    ['relaySMTP.exe','smtpPortOpen',h=>ns.relaysmtp(h)],
    ['HTTPWorm.exe','httpPortOpen',h=>ns.httpworm(h)],
    ['SQLInject.exe','sqlPortOpen',h=>ns.sqlinject(h)]
  ].filter(([file])=>ns.fileExists(file,'home'));
  let cracked = 0;
  for (const host of getAllRootedHosts(ns,true)) {
    if (host === 'home' || ns.hasRootAccess(host)) continue;
    const server = ns.getServer(host);
    if (!Number.isFinite(server.numOpenPortsRequired)) continue;
    const needed = server.numOpenPortsRequired - (server.openPortCount ?? 0);
    const available = programs.filter(([,port])=>!server[port]);
    if (needed > available.length) continue;
    try {
      for (let i=0;i<needed;i++) available[i][2](host);
      ns.nuke(host);
      if (ns.hasRootAccess(host)) cracked++;
    } catch (error) {
      ns.print('Root attempt failed on '+host+': '+String(error));
    }
  }
  return cracked;
}

/**
 * BFS from home to find all servers we have root access on.
 * Excludes hacknet servers.
 */
function getAllRootedHosts(ns, includeUnrooted = false) {
  const visited = new Set();
  const queue = ["home"];
  const rooted = [];

  while (queue.length > 0) {
    const host = queue.shift();
    if (visited.has(host)) continue;
    visited.add(host);

    if (!host.startsWith("hacknet-")) {
      if (host === "home" || ns.hasRootAccess(host) || includeUnrooted) rooted.push(host);
    }

    for (const neighbor of ns.scan(host)) {
      if (!visited.has(neighbor)) queue.push(neighbor);
    }
  }
  return rooted;
}

/** Compare two string arrays for equality (order-sensitive) */
function arraysEqual(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
