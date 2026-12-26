// node --experimental-default-type=module tests/darknet-sim.mjs
// Requires the baseline commit in local git history. No game save required.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { main as current } from '../darknet/darknet-realloc.js';
import { recoveryThreads } from '../darknet/darknet-worker.js';
import { pickPromotion } from '../darknet/darknet-crawler.js';
const revision = '21846c882c1905167c833787ba4a337113e4bb7e';
const source = execFileSync('git', ['show', revision + ':darknet/darknet-realloc.js'], {encoding:'utf8'});
const previous = (await import('data:text/javascript,' + encodeURIComponent(source))).main;

// Replay identical usable lifetimes on already available hosts. One job per host.
// Credit the baseline with unlimited restarts, varying only the wait between runs.
// Fixed Charisma, no XP multiplier, no assumed cash value for a clearance.
async function replay(run, blocked, difficulty, charisma, threads, lifetime, wait) {
    const initial = blocked;
    const duration = Math.max(.2, 4000 / (500 + charisma));
    const rate = .04 * .92 ** (difficulty + 1) * threads * (1 + charisma / 100);
    let elapsed = 0, calls = 0, runs = 0;
    const ns = {read:()=>'', args:['fixture'], disableLog(){}, print(){}, port:{tryWrite:()=>true},
        dnet:{getBlockedRam:()=>blocked, async memoryReallocation() {
            if (elapsed + duration > lifetime + 1e-8) return {success:false};
            elapsed += duration;
            calls++;
            const freed = Math.round(Math.min(rate, blocked) * 100) / 100;
            blocked = Math.round((blocked - freed) * 100) / 100;
            return {success:true, message:'Liberated ' + freed + 'GB'};
        }}};
    while (blocked > 0 && elapsed + duration <= lifetime + 1e-8) {
        runs++;
        const before = blocked;
        await run(ns);
        if (blocked === before) break;
        if (blocked) elapsed += wait;
    }
    return {gb: initial - blocked, clears: Number(blocked === 0),
        xp: calls * threads * 10 * 1.1 ** (difficulty + 1), runs};
}

const totals = () => ({gb:0, clears:0, xp:0, runs:0});
function add(x,y) { for (const k in x) x[k] += y[k]; }
for (const wait of [0,5,15,30]) {
    const old = totals(), updated = totals();
    let wins = 0, losses = 0, ties = 0;
    for (const charisma of [100,500,1000])
    for (const difficulty of [1,5,10])
    for (const threads of [1,4,8,16])
    for (const gb of [2,16,32,56,128])
    for (const lifetime of [60,180,300,600,1200]) {
        const a = await replay(previous,gb,difficulty,charisma,threads,lifetime,wait);
        const b = await replay(current,gb,difficulty,charisma,threads,lifetime,wait);
        add(old,a); add(updated,b);
        if (b.gb > a.gb) wins++; else if (b.gb < a.gb) losses++; else ties++;
    }
    assert.equal(losses,0);
    if (!wait) assert.equal(wins,0);
    console.log(JSON.stringify({wait,wins,ties,losses,old,updated}));
}
assert.equal(recoveryThreads(2.59,2.6),0);
assert.equal(recoveryThreads(10.4,2.6),4);
assert.equal(recoveryThreads(10,0),0);
const long = {price:100, sharesLong:10, sharesShort:0, asOf:100, has4s:true, prob:.7};
assert.equal(pickPromotion({A:long},101),'A');
assert.equal(pickPromotion({A:{...long,sharesLong:0,sharesShort:10,prob:.3}},101),'A');
for (const change of [{has4s:false},{mock:true},{prob:.2},{liquidating:true},{asOf:-20000}])
    assert.equal(pickPromotion({A:{...long,...change}},101),undefined);

// Contention for a single execution slot. Round-robin after 50 baseline calls.
// One thread, 500 CHA, difficulty 5. A new small job can arrive after dispatch.
async function compete(run, smallAvailable, refresh = true) {
    const ram = { big: 32, small: 2 };
    let t = 0;
    const ns = { read:()=>JSON.stringify({at:t >= 160 && refresh ? 2 : 1,
        hosts:smallAvailable || (t >= 160 && refresh) ? ['big','small'] : ['big']}), disableLog(){}, print(){}, port:{tryWrite:()=>true},
        dnet:{getBlockedRam:h=>ram[h], async memoryReallocation(h) {
            if (t + 4 > 300) return {success:false};
            t += 4;
            ram[h] = Math.max(0, Math.round((ram[h] - .15)*100)/100);
            return {success:true, message:'Liberated RAM'};
        }}};
    ns.args = run === current ? ['--queue'] : ['big',50];
    await run(ns);
    for (const h of ['small','big']) {
        ns.args = [h];
        await run(ns);
    }
    return ram;
}
for (const available of [true,false]) {
    const old = await compete(previous, available);
    const updated = await compete(current, available);
    assert.equal(old.small,0);
    assert.equal(updated.small,0);
    console.log({available, old, updated});
}
const missed = await compete(current, false, false);
assert.equal(missed.small,2);
console.log({noQueueRefresh:missed});
