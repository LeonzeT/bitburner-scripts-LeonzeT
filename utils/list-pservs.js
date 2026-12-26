/** list-pservs.js
 * List all purchased servers and their status.
 * Usage: run list-pservs.js
 */

/**
 * Format number for both v2.x and v3.x compatibility
 * @param {NS} ns
 * @param {number} value
 * @param {string} format
 */
function formatMoney(ns, value) {
  return "$" + ns.format.number(value, 2);
}

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("sleep");

  const pservs = ns.cloud.getServerNames();
  
  ns.tprint("Purchased Servers:");
  ns.tprint("Name | RAM | Used | Free | Root | Money");
  ns.tprint("-----|-----|------|------|------|------");

  for (const pserv of pservs) {
    try {
      const maxRam = ns.getServerMaxRam(pserv);
      const usedRam = ns.getServerUsedRam(pserv);
      const freeRam = maxRam - usedRam;
      const hasRoot = ns.hasRootAccess(pserv);
      const money = ns.getServerMoneyAvailable(pserv);
      
      ns.tprint(`${pserv} | ${maxRam}GB | ${usedRam.toFixed(2)}GB | ${freeRam.toFixed(2)}GB | ${hasRoot ? "YES" : "NO"} | ${formatMoney(ns, money, "$0.00a")}`);
    } catch (e) {
      ns.tprint(`${pserv} | ERROR: ${e}`);
    }
  }
}
