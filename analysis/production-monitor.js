/** production-monitor.js
 * Measures player money change over a given interval (seconds).
 * Usage:
 *   run production-monitor.js 60    # measure for 60 seconds
 */

/**
 * Use the game numeric display settings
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
  const secs = Number(ns.args[0]) || 60;
  const start = ns.getPlayer().money;
  ns.tprint(`Monitoring production for ${secs}s... start=${formatMoney(ns, start, "$0.00a")}`);
  for (let i = 0; i < secs; i++) {
    await ns.sleep(1000);
    // optional per-second print:
    // ns.tprint(`${i+1}s`);
  }
  const end = ns.getPlayer().money;
  const gained = end - start;
  const perSec = gained / secs;
  ns.tprint(`Done: gained ${formatMoney(ns, gained, "$0.00a")} over ${secs}s (${formatMoney(ns, perSec, "$0.00a")}/s)`);
}
