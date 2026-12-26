// Run with node --experimental-default-type=module tests/hwgw-sim.mjs
import assert from 'node:assert/strict';
import { choices, best, allocate, position, usable } from '../hacking/hwgw-plan.js';

const ram = { hack: 1.7, grow: 1.75, weaken: 1.75 };
const sample = { pct: .002, weakenTime: 60000, period: 200, delta: 50, growth: 60,
    minSec: 5, weaken: .05, ram };
const sizes = [32, 128, 512, 2048, 8192, 65536, 1048576];
let cases = 0;
for (const pct of [.0002, .002, .01, .04]) {
    for (const weakenTime of [8000, 60000, 300000]) {
        for (const growth of [12, 60, 110]) {
            const inputs = { ...sample, pct, weakenTime, growth };
            const rows = choices(inputs);
            for (const gb of sizes) {
                const capacity = usable(gb, ram);
                const winner = best(rows, capacity);
                for (const fixed of [.25, .05, .01, .002]) {
                    const alt = best(choices({ ...inputs, fixed }), capacity);
                    assert.ok(!alt || (winner && winner.rate >= alt.rate - 1e-10));
                }
                if (winner) {
                    assert.ok(winner.count * winner.cost <= gb + 1e-8);
                    assert.ok(winner.w1 * .05 >= .002 * winner.h - 1e-8);
                    assert.ok(winner.w2 * .05 >= .004 * winner.g - 1e-8);
                    assert.ok(winner.count <= 200 && winner.fraction < 1);
                }
                cases++;
            }
        }
    }
}
const rows = choices(sample);
assert.equal(best(rows, 0), null);
const candidates = ['A','B','C'].map((host,i) => ({ host, rows, value: 100 - i }));
const hosts = sizes.map((gb, i) => ({ name: 's' + i, gb }));
const slices = allocate(candidates, hosts, 2);
const assigned = [...slices.values()].flat();
assert.equal(new Set(assigned).size, assigned.length);
assert.equal(slices.size, 2);
assert.equal(allocate(candidates, hosts, 0).size, 0);
const long = { asOf: 100, price: 100, sharesLong: 3, sharesShort: 0, prob: .1 };
assert.equal(position(long, 101), 300);
assert.equal(position({ ...long, sharesShort: 5, prob: .9 }, 101), -200);
for (const row of [undefined, {}, { ...long, mock: true }, { ...long, liquidating: true },
    { ...long, sharesLong: 0 }]) assert.equal(position(row, 101), 0);
assert.equal(position(long, 31000), 0);
console.log(cases + ' capacity scenarios passed');
console.table(sizes.map(gb => {
    const plan = best(rows, usable(gb, ram));
    return { gb, fraction: plan.fraction, batches: plan.count,
        estimatedPerSecond: Math.round(plan.rate * 1e8 * .9) };
}));
