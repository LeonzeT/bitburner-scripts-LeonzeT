/** @param {NS} ns */
export async function main(ns) {
    if (ns.getHostname() !== "home") return ns.tprint("Run sync.js on home.");
    const ref = String(ns.args?.[0] ?? "main");
    if (!/^[a-zA-Z0-9_-]+$/.test(ref)) return ns.tprint("Expected a branch name or commit SHA.");
    const base = "https://raw.githubusercontent.com/LeonzeT/bitburner-scripts-LeonzeT/" + ref + "/";
    const SKIP = ["sync.js", "manifest.json", "push.py", "generate-manifest.py"];
    const HASH_FILE = "/Temp/sync-hashes.json";

    ns.tprint("Fetching manifest...");
    const ok = await ns.wget(base + "manifest.json", "/Temp/sync-manifest.json", "home");
    if (!ok) { ns.tprint("ERR: Could not fetch manifest.json"); return; }

    const raw = ns.read("/Temp/sync-manifest.json");
    if (!raw) { ns.tprint("ERR: manifest.json was empty"); return; }

    // Load remote manifest { filename: content fingerprint }
    let remote;
    try {
        remote = JSON.parse(raw);
        if (!remote?.["autopilot.js"] || !remote?.["Remote/weak-target.js"] ||
            !remote?.["script-paths.json"]) throw Error("missing core files");
    } catch (error) {
        return ns.tprint("Invalid deployment manifest: " + error);
    }

    // Load previously synced hashes (what we downloaded last time)
    let local = {};
    try {
        const savedRaw = ns.read(HASH_FILE);
        if (savedRaw) local = JSON.parse(savedRaw);
    } catch {}

    const files = Object.keys(remote).filter(f => !SKIP.includes(f));
    const changed = files.filter(f => remote[f] !== local[f] || !ns.fileExists(f, "home"));
    const unchanged = files.length - changed.length;

    if (changed.length === 0) {
        ns.tprint(`Already up to date. ${unchanged} files unchanged.`);
        ns.rm("/Temp/sync-manifest.json");
        return;
    }

    ns.tprint(`${changed.length} changed, ${unchanged} unchanged. Syncing...`);

    let success = 0, fail = 0;
    for (const f of changed) {
        const pulled = await ns.wget(base + f, f, "home");
        ns.tprint(pulled ? `OK  ${f}` : `ERR ${f}`);
        if (pulled) {
            local[f] = remote[f]; // Update hash only on success
            success++;
        } else {
            fail++;
        }
    }

    // Save updated hashes
    ns.write(HASH_FILE, JSON.stringify(local), "w");
    ns.rm("/Temp/sync-manifest.json");
    ns.tprint(`Done. ${success} synced, ${fail} failed, ${unchanged} unchanged.`);
}