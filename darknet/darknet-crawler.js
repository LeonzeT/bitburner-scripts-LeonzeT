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
 * darknet-crawler.js — Darknet coordinator
 *
 * Runs persistently on home. Execs darknet-worker.js onto darkweb and then
 * recursively onto each cracked server. Reads results from port 3 and
 * displays status. Re-execs workers after each mutation cycle.
 *
 * USAGE:
 *   run darknet/darknet-crawler.js
 *   run darknet/darknet-crawler.js --max-depth 12
 *   run darknet/darknet-crawler.js --phish
 *   run darknet/darknet-crawler.js --packet-capture   (adds 6 GB to worker RAM)
 *   run darknet/darknet-crawler.js --once             (single pass, then exit)
 *
 * Both files must be in darknet/ directory.
 * @param {NS} ns
 */
export async function main(ns) {
    const flags = ns.flags([
        ["max-depth",      8],
        ["phish",          false],
        ["packet-capture", false],
        ["once",           false],
        ["no-share", false],
        ["promote-stocks", false], // Opt in. Higher volatility increases risk in both directions.
        ["quiet",          false],
    ]);

    ns.disableLog("ALL");

    const maxDepth = flags["max-depth"];
    const doPhish  = flags["phish"];
    const doPacket = flags["packet-capture"];
    const once     = flags["once"];
    const quiet    = flags["quiet"];

    const log  = (msg) => ns.print(msg);
    const logT = (msg) => ns.print(msg);

    const PORT      = 3;
    const WORKER    = 'darknet/darknet-worker.js';
    const PASS_FILE = "/Temp/dnet-passwords.txt";

    if (!ns.fileExists("DarkscapeNavigator.exe", "home")) {
        logT("FATAL: DarkscapeNavigator.exe not found on home.");
        return;
    }

    const passwords   = new Map([["darkweb", ""]]);
    let   totalCracks = 0;
    let   totalCaches = 0;
    const spare = new Set();
    const started = Date.now();
    const stats = { cash: 0, karmaLoss: 0, cleared: 0, freedGB: 0, efforts: 0,
        shareThreadSeconds: 0, promotions: 0, rewards: {} };
    let nextPromotion = 0;
    const runSpare = (host, script, maxThreads, args) => {
        try {
            const cost = ns.getScriptRam(script, 'home');
            // Keep space for the next local worker even after the host goes idle.
            const free = ns.getServerMaxRam(host) - ns.getServerUsedRam(host) - ns.getScriptRam(WORKER, 'home');
            const threads = cost > 0 ? Math.min(maxThreads, Math.floor(free / cost)) : 0;
            if (!(threads > 0) || !ns.scp(script, host, 'home')) return false;
            return ns.exec(script, host, threads, ...(args || [threads])) > 0;
        } catch { return false; } // A mutation can remove this host mid-cycle.
    };

    const savePasswords = () =>
        ns.write(PASS_FILE, JSON.stringify(Object.fromEntries(passwords)), "w");

    const workerArgs = () => [
        "--max-depth",      maxDepth,
        "--phish",          doPhish,
        "--packet-capture", doPacket,
        "--quiet",          quiet,
    ];

    const execWorker = (host, depth) => {
        try {
            if (ns.isRunning(WORKER, host, "--depth", depth, ...workerArgs())) return false;
        } catch { return false; }
        const need = ns.getScriptRam(WORKER, "home");
        const free = ns.getServerMaxRam(host) - ns.getServerUsedRam(host);
        if (free < need) { log(`  [${host}] ${free.toFixed(1)}/${need.toFixed(1)} GB — skip`); return false; }
        if (!ns.scp(WORKER, host, "home")) return false;
        const pid = ns.exec(WORKER, host, 1, "--depth", depth, ...workerArgs());
        if (pid > 0) { log(`  → exec'd worker on "${host}" (depth ${depth}, pid ${pid})`); return true; }
        log(`  → exec failed on "${host}"`);
        return false;
    };

    // Drain stale port data
    while (ns.port.peek(PORT) !== "NULL PORT DATA") ns.port.read(PORT);

    logT(`Darknet crawler started (max-depth=${maxDepth})`);
    savePasswords();
    execWorker("darkweb", 0);

    do {
        // Read all port messages
        while (ns.port.peek(PORT) !== "NULL PORT DATA") {
            const raw = ns.port.read(PORT);
            let msg;
            try { msg = JSON.parse(raw); } catch { continue; }

            switch (msg.t) {
                case "cracked":
                    if (!passwords.has(msg.host)) {
                        totalCracks++;
                        logT(`✓ Cracked "${msg.host}" depth=${msg.depth} pw="${msg.password}"`);
                    }
                    passwords.set(msg.host, msg.password);
                    savePasswords();
                    execWorker(msg.host, msg.depth);
                    break;
                case 'spare':
                    if (msg.host && msg.host !== 'home' && msg.host !== 'darkweb' && ns.dnet.isDarknetServer(msg.host)) spare.add(msg.host);
                    break;
                case 'shared': stats.shareThreadSeconds += 10 * msg.threads; break;
                case 'promoted': stats.promotions++; break;
                case 'ram': stats.freedGB += msg.freed || 0; break;
                case "cache":
                    stats.cash += msg.cash || 0;
                    stats.karmaLoss += msg.karma || 0;
                    for (const key of ['wse','tix','fourS','program','augmentation'])
                        if (msg[key]) stats.rewards[key] = (stats.rewards[key] || 0) + 1;
                    totalCaches++;
                    logT(`💾 [${msg.host}] ${msg.file}: ${msg.result} (karma ${msg.karma})`);
                    break;
                case "clue":
                    logT(`📄 [${msg.host}] ${msg.file}: ${msg.content}`);
                    break;
                case "phish":
                    if (msg.success) logT(`🎣 [${msg.host}] ${msg.msg}`);
                    break;
                case "probe":
                    log(`🔍 [${msg.host}] depth=${msg.depth} sees: [${msg.neighbours.join(", ")}]`);
                    break;
                case "failed":
                    log(`✗ [${msg.host}] model=${msg.model}`);
                    break;
                case "realloc_start":
                    stats.efforts++;
                    log(`[realloc] ${msg.host} → ${msg.target}: liberating ${msg.blocked} GB blocked RAM (${msg.threads} threads)`);
                    break;
                case "realloc_done":
                    stats.freedGB += msg.freed || 0;
                    stats.cleared++;
                    logT(`[realloc] RAM fully liberated on "${msg.host}". Re-exec'ing worker.`);
                    execWorker(msg.host, msg.host === "darkweb" ? 0 : 1);
                    break;
            }
        }

        // Re-exec workers that died after mutations
        for (const [host] of passwords) {
            execWorker(host, host === "darkweb" ? 0 : 1);
        }

        log(`Status: ${passwords.size} known, ${totalCracks} cracked, ${totalCaches} caches`);
        const now = Date.now();
        let symbol;
        if (flags['promote-stocks'] && now >= nextPromotion) {
            try { symbol = pickPromotion(JSON.parse(ns.read('/Temp/stock-probabilities.txt')), now); }
            catch { /* No fresh Stockmaster feed. */ }
        }
        for (const host of spare) {
            if (symbol && runSpare(host, 'darknet/darknet-promote.js', 1, [symbol, now + 2000])) {
                nextPromotion = now + 30000;
                symbol = undefined;
            }
            if (!flags['no-share']) runSpare(host, 'darknet/darknet-share.js', 8);
        }
        spare.clear();
        const seconds = Math.max(1, (now - started) / 1000);
        ns.write('/Temp/darknet-status.txt', JSON.stringify({ ...stats, started, timestamp: now,
            caches: totalCaches, cashPerSecond: stats.cash / seconds,
            recoveredGBPerMinute: stats.freedGB * 60 / seconds }, null, 2), 'w');
        if (once) break;

        try { await ns.dnet.nextMutation(); }
        catch { await ns.sleep(30_000); }

    } while (true);

    logT(`Done. Cracked: ${totalCracks}, caches: ${totalCaches}`);
}
export function pickPromotion(rows, now) {
    let pick, score = 0;
    for (const [sym,r] of Object.entries(rows || {})) {
        if (!r?.has4s || r.mock || r.liquidating || !(r.asOf <= now && now - r.asOf <= 12000)) continue;
        const edge = (r.prob - .5) * 2;
        const net = r.sharesLong - r.sharesShort;
        if (!(Math.abs(edge) >= .2 && Math.abs(edge) <= 1 && edge * net > 0 && r.price > 0)) continue;
        const value = edge * net * r.price;
        if (value > score) { score = value; pick = sym; }
    }
    return pick;
}
