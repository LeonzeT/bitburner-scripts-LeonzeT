/** Legacy entry point. Bootstrap the same manifest installer as a clean install. */
export async function main(ns) {
    if (ns.getHostname() !== "home") return ns.tprint("Run on home.");
    if (!await ns.wget("https://raw.githubusercontent.com/LeonzeT/bitburner-scripts-LeonzeT/bb-stable-302/sync.js", "sync.js"))
        return ns.tprint("Could not download sync.js.");
    ns.spawn("sync.js", 1);
}
