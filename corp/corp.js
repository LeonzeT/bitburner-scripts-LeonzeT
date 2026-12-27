import { handoff } from "/corp/lifecycle.js";
/** @param {NS} ns */
export async function main(ns) {
    ns.disableLog("ALL");

    function resolveSiblingPath(key, fallbackFile) {
        try {
            const paths = JSON.parse(ns.read("/script-paths.json") || "{}");
            if (typeof paths[key] === "string" && paths[key].length > 0) return paths[key];
        } catch { }

        const script = ns.getScriptName();
        const slash = script.lastIndexOf("/");
        return slash === -1 ? fallbackFile : `${script.slice(0, slash)}/${fallbackFile}`;
    }

    const SETUP_SCRIPT = resolveSiblingPath("corp-setup", "corp-setup.js");
    // The setup router inspects live public/private state, so stale phase
    // files from liquidated companies cannot launch the mature manager.
    handoff(ns, SETUP_SCRIPT, ns.args);
}
