import { earlyAugFloor } from "./policies/early-aug-budget.js";
// One daemon pass. Keep the existing host-manager CLI for manual purchases.
export async function main(ns) {
    const [budget, reserve] = ns.args.slice(0, 2).map(Number);
    const status = (reason, spent = 0, changes = 0) => {
        ns.write('/Temp/fleet-status.txt', JSON.stringify({time:Date.now(),budget,reserve,spent,changes,reason}), 'w');
        ns.print(reason);
    };
    if (!Number.isFinite(budget) || budget <= 0 || !Number.isFinite(reserve) || reserve < 0)
        return status('Invalid or empty fleet budget');
    const {limit, max, hosts, prices} = JSON.parse(ns.args[2] || '{}');
    if (!limit || max < 2 || !Array.isArray(hosts) || !prices) return status('Missing catalog or cloud disabled');
    let spent = 0, changes = 0;
    let forecast;
    try {
        const data = JSON.parse(ns.read('/Temp/hwgw-marginal.txt') || '{}');
        const age = Date.now() - data.timestamp;
        const lease = JSON.parse(ns.read('/Temp/hwgw-owner.txt') || '{}');
        if (age >= 0 && age < 300000 && data.timestamp >= Number(ns.read('/Temp/fleet-change.txt') || 0)
            && Date.now() - lease.time < 30000) forecast = data.gains;
    } catch { /* No HWGW estimate. Keep the existing purchase policy. */ }
    for (; changes < 4; changes++) {
        const protectedCash = Math.max(reserve, earlyAugFloor(ns), Number(ns.read('reserve.txt') || 0));
        const available = Math.min(budget - spent, ns.getServerMoneyAvailable('home') - protectedCash);
        hosts.sort((a,b) => a.ram - b.ram);
        const weakest = hosts[0];
        const upgrading = hosts.length >= limit;
        if (upgrading && weakest.ram >= max) return status('Fleet at maximum RAM', spent, changes);
        const floor = upgrading ? weakest.ram * 2 : Math.min(32, max);
        const price = ram => upgrading ? ns.cloud.getServerUpgradeCost(weakest.name, ram) : prices[ram];
        let ram = floor, cost = price(ram);
        if (!(cost > 0 && cost <= available)) return status('Saving for ' + floor + ' GB at $' + cost, spent, changes);
        while (ram < max) {
            const next = price(ram * 2);
            if (!(next > 0 && next <= available)) break;
            ram *= 2;
            cost = next;
        }
        // Only the first change can use this snapshot. Subsequent changes
        // would count the same incremental revenue twice.
        if (forecast && changes === 0) {
            const base = upgrading ? weakest.ram : 0;
            let bestSeconds = Infinity, pick;
            for (let size = floor; size <= ram; size *= 2) {
                const quote = price(size);
                const gain = forecast[2 ** Math.floor(Math.log2(size - base))];
                if (!(gain > 0 && quote > 0 && quote <= available)) continue;
                const seconds = quote / gain;
                if (seconds <= bestSeconds) { bestSeconds = seconds; pick = size; }
            }
            if (pick) {
                ram = pick;
                cost = price(ram);
                if (!(cost > 0 && cost <= available)) return status('Fleet price changed', spent, changes);
                ns.print('HWGW estimated payback for ' + ram + ' GB: ' + Math.ceil(bestSeconds) + 's');
            }
        }
        if (upgrading) {
            if (!ns.cloud.upgradeServer(weakest.name, ram)) return status('Upgrade rejected', spent, changes);
            weakest.ram = ram;
        } else {
            const name = ns.cloud.purchaseServer('daemon', ram);
            if (!name) return status('Purchase rejected', spent, changes);
            hosts.push({name,ram});
        }
        spent += cost;
        ns.write('/Temp/pserv-list.txt', JSON.stringify(hosts.map(h=>h.name)), 'w');
        ns.write('/Temp/fleet-change.txt', String(Date.now()), 'w');
        ns.print((upgrading ? 'Upgraded to ' : 'Bought ') + ram + ' GB for $' + cost);
        if (forecast && Object.values(forecast).some(v => v > 0))
            return status('Fleet expanded, refreshing return estimates', spent, changes + 1);
    }
    status('Fleet expanded', spent, changes);
}
