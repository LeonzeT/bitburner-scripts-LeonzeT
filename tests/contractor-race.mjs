import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../Tasks/contractor.js', import.meta.url), 'utf8');
const sandbox = vm.createContext({});
const logs = [], runs = [], calls = [];
const files = {
    'nectar-net': ['contract-vanished.cct', 'same.cct'],
    'max-hardware': ['same.cct', 'late.cct', 'unexpected.cct'],
};
let select = files;
let active = 1;
let failLaunch = false;
let invalid = false;
const ns = {
    print: m => logs.push(m),
    ls: server => select[server] ?? [],
    run: (...args) => { runs.push(args); return failLaunch ? 0 : 42; },
    codingcontract: {
        getContractType(contract, server) {
            calls.push(['type', contract, server]);
            if (contract.includes('vanished')) throw 'RUNTIME ERROR: Cannot find contract';
            return server === 'nectar-net' ? 'Find Largest Prime Factor' : 'Total Ways to Sum';
        },
        getData(contract, server) {
            calls.push(['data', contract, server]);
            if (contract === 'late.cct') throw Error('Cannot find contract');
            if (contract === 'unexpected.cct') throw Error('test API failure');
            return server === 'nectar-net' ? 0 : [1,2];
        }
    }
};
const helpers = new vm.SyntheticModule(['instanceCount','getFilePath','getNsDataThroughFile','disableLogs','log'], function() {
    this.setExport('instanceCount', async () => active);
    this.setExport('getFilePath', path => path);
    this.setExport('disableLogs', () => {});
    this.setExport('log', (ns,msg) => ns.print(msg));
    this.setExport('getNsDataThroughFile', async (ns, command, file, args) => {
        if (command === 'scanAllServers(ns)') return Object.keys(select);
        assert.match(file, /-safe.txt$/);
        assert.ok(!(command.includes('getData') && command.includes('getContractType')), 'preserve separate RAM-priced workers');
        if (invalid) return null;
        // Execute the actual generated worker expression with the same argument and JSON helper boundary.
        return JSON.parse(JSON.stringify(new Function('ns','jsonReplacer','return '+command)({...ns,args}, (k,v)=>v)));
    });
}, {context:sandbox});
const module = new vm.SourceTextModule(source,{context:sandbox});
await module.link(async () => helpers);
await module.evaluate();
const main = module.namespace.main;
await main(ns);
assert.equal(runs.length,1);
const result = JSON.parse(runs[0][4]);
assert.deepEqual(result,[
    {hostname:'nectar-net',contract:'same.cct',type:'Find Largest Prime Factor',dataJson:'0'},
    {hostname:'max-hardware',contract:'same.cct',type:'Total Ways to Sum',dataJson:'[1,2]'}
]);
assert(!calls.some(([kind,contract])=>kind==='data'&&contract==='contract-vanished.cct'));
assert(logs.some(m=>m.includes('Skipping disappeared contract contract-vanished.cct')));
assert(logs.some(m=>m.includes('Skipping disappeared contract late.cct')));
assert(logs.some(m=>m.includes('WARNING')&&m.includes('test API failure')));
select={'nectar-net':['contract-vanished.cct']}; runs.length=0; calls.length=0;
await main(ns); assert.equal(runs.length,0); assert.equal(calls.length,1);
select={}; await main(ns); assert.equal(runs.length,0);
select=files; active=2; calls.length=0; await main(ns); assert.equal(calls.length,0);
active=1; invalid=true; await assert.rejects(main(ns),/Invalid contract type collection response/);
console.log('PASS: stale type and data races, duplicate filenames across hosts, valid zero data, isolated unexpected error, empty and duplicate runs, malformed worker result');
