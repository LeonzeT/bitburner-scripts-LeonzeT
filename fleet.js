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
    for (; changes < 4; changes++) {
        const protectedCash = Math.max(reserve, Number(ns.read('reserve.txt') || 0));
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
    }
    status('Fleet expanded', spent, changes);
}
