// One bounded share interval. The crawler rechecks spare capacity before renewal.
export async function main(ns) {
    await ns.share();
    ns.port.tryWrite(3, JSON.stringify({ t: 'shared', threads: Number(ns.args[0]) || 1 }));
}
