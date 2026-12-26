/**
 * hwgw-hack.js — Single-shot hack worker for HWGW batching.
 *
 * Uses additionalMsec for the H → W1 → G → W2 completion sequence.
 *
 * Args:
 *   ns.args[0]  {string}  target   — hostname of the server to hack
 *   ns.args[1]  {number}  delay    — extra milliseconds before completion
 *   ns.args[2]  {number}  batchId  — batch identifier (for desync detection)
 *   ns.args[3]  {string}  role     — always "H" for hack workers
 *   ns.args[4]  {number}  stockFlag — 1 to pass {stock:true} to ns.hack() (influences stock price), 0 otherwise
 *
 * A note on hack failure: if the server isn't fully prepped when hack
 * lands (min security, max money), the hack will either steal less than
 * expected or fail entirely. This is how desync cascades — one bad batch
 * leaves the server in a degraded state, which makes the next batch worse,
 * and so on. The orchestrator detects this through the completion port
 * and triggers a prep cycle to recover.
 *
 * RAM cost: ~1.7 GB
 */

/** @param {NS} ns */
export async function main(ns) {
    ns.disableLog("hack");
    ns.disableLog("sleep");

    const [target, delay, batchId, role, stockFlag] = ns.args;

    if (!target) {
        ns.tprint("ERROR hwgw-hack: no target specified.");
        return;
    }

    // Start now so later security fluctuations cannot change the run time.
    const additionalMsec = Math.max(0, Math.round(delay || 0));

    // ns.hack() returns the actual amount of money stolen (or 0 on failure).
    // When stockFlag is set, pass {stock: true} so the hack influences the
    // associated stock's second-order forecast (pushes price down — good for
    // short positions or bearish stocks that stockmaster is tracking).
    const moneyStolen = await ns.hack(target, { additionalMsec, stock: !!stockFlag });

    const port = ns.port.getHandle(1);
    const message = `${role}:${batchId}:${moneyStolen.toFixed(2)}:${target}`;
    if (!port.tryWrite(message)) {
        const deadline = Date.now() + 2000;
        while (Date.now() < deadline) {
            await ns.sleep(25);
            if (port.tryWrite(message)) return;
        }
        ns.print(`WARN hwgw-hack: completion port stayed full for batch ${batchId} on ${target}`);
    }
}
