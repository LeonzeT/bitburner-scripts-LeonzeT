// A single optional volatility boost. Do not retry expired orders.
export async function main(ns) {
    const [sym, expires] = ns.args;
    if (!sym || Date.now() >= expires) return;
    try {
        const result = await ns.dnet.promoteStock(sym);
        if (result.success) ns.port.tryWrite(3, JSON.stringify({t: 'promoted', sym}));
    } catch { ns.print('Promotion unavailable for ' + sym); }
}
