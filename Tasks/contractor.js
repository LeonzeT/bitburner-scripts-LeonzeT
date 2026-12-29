import { instanceCount, getFilePath, getNsDataThroughFile, disableLogs, log, helperRam } from '../helpers.js'
const scriptSolver = getFilePath("/Tasks/contractor.js.solver.js");

/** @param {NS} ns **/
export async function main(ns) {
    // Prevent multiple instances of this script from being started
    if (await instanceCount(ns, "home", false, false) > 1)
        return log(ns, 'Another instance is already running. Shutting down...');

    disableLogs(ns, ["scan"]);
    const pilot=ns.args.includes("--resource-admission");
    const host=pilot ? ns.getHostname() : null;
    const defer=(stage,required,free)=>ns.print(`CONTRACTOR_HELPER defer ${stage} host=${host} free=${free} need=${required}`);
    const guarded=async (stage,api,command,tempName,args=[])=>{
        if(!pilot)return getNsDataThroughFile(ns,command,tempName,args);
        const required=helperRam(ns,api), free=()=>ns.getServerMaxRam(host)-ns.getServerUsedRam(host);
        if(free()+1e-9<required){defer(stage,required,free());return null;}
        try{return await getNsDataThroughFile(ns,command,tempName,args);}
        catch(err){
            // Never swallow syntax, API, malformed data or uncertain launch failures.
            // Only exact matching helper admission failure while live capacity still insufficient.
            const message=String(err?.message??err);
            const path=tempName||"/Temp/scanAllServers.txt";
            if(!message.includes("The temp script was not run") || !message.includes(`Script:  ${path}.js`) ||
               !/likely due to insufficient RAM|as it requires [\\d.]+ GB RAM/.test(message) || free()+1e-9>=required)throw err;
            defer(stage,required,free());return null;
        }
    };
    ns.print("Getting server list...");
    const servers = await guarded('scan','scan','scanAllServers(ns)',null);
    if(pilot&&servers===null)return;
    ns.print(`Got ${servers.length} servers. Searching for contracts on each...`);
    // Retrieve all contracts and convert them to objects with the required information to solve
    const contractsDb = servers.map(hostname => ({ hostname, contracts: ns.ls(hostname, '.cct') }))
        .filter(o => o.contracts.length > 0)
        .map(o => o.contracts.map(contract => ({ contract, hostname: o.hostname }))).flat();
    if (contractsDb.length == 0)
        return ns.print("Found no contracts to solve.");

    // Spawn temporary scripts to gather the remainder of contract data required for solving
    ns.print(`Found ${contractsDb.length} contracts to solve. Gathering contract data via separate scripts..."`);
    // A contract may disappear after listing (e.g. another solver completed it).
    // Keep each API in its own temporary script for low peak RAM, and isolate
    // individual failures. Preserve positional identity: filenames can repeat on different hosts.
    const collect = async (rows, command, tempName, field) => {
        if (!rows.length) return [];
        const results = await guarded(field,field === 'type' ? 'codingcontract.getContractType':'codingcontract.getData',
            `JSON.parse(ns.args[0]).map(c => {
                try { return { value: ${command} }; }
                catch (e) { return { error: typeof e === 'string' ? e : e?.message ?? String(e) }; }
            })`, tempName, [JSON.stringify(rows)]);
        if(pilot&&results===null)return null;
        if (!Array.isArray(results) || results.length !== rows.length)
            throw Error(`Invalid contract ${field} collection response`);
        return rows.flatMap((c, i) => {
            const result = results[i];
            if (typeof result?.value === 'string') return [{ ...c, [field]: result.value }];
            const error = result?.error ?? 'Missing lookup result';
            if (/Cannot find contract/i.test(error))
                ns.print(`Skipping disappeared contract ${c.contract} on ${c.hostname} (${field}).`);
            else
                ns.print(`WARNING: Could not collect ${field} for ${c.contract} on ${c.hostname}: ${error}`);
            return [];
        });
    };
    let ready;
    try {
        const typed = await collect(contractsDb,
        'ns.codingcontract.getContractType(c.contract, c.hostname)', '/Temp/contract-types-safe.txt', 'type');
        if(pilot&&typed===null)return;
        ready = await collect(typed,
        'JSON.stringify(ns.codingcontract.getData(c.contract, c.hostname), jsonReplacer)', '/Temp/contract-data-safe.txt', 'dataJson');
        if(pilot&&ready===null)return;
    } catch (err) {
        if(pilot)throw err;
        const message=String(err?.message ?? err);
        // The helper is transient. Competing native workers may claim the last RAM
        // after the scheduler admits this contractor. Let the periodic caller retry.
        if (!/requires [\d.]+ GB RAM|<Insufficient RAM>|insufficient ram/i.test(message)) throw err;
        ns.print("INFO: Deferring contract scan until helper RAM becomes available.");
        return;
    }
    if (!ready.length)
        return ns.print("No contracts remained available to solve; will retry on the next scan.");
    ns.print(`Collected ${ready.length}/${contractsDb.length} contracts for solving.`);

    // Let this script die to free up ram, and start up a new script (after a delay) that will solve all these contracts using the minimum ram footprint of 11.6 GB
    const pid=ns.run(getFilePath('/Tasks/run-with-delay.js'), { temporary: true }, scriptSolver, 1, JSON.stringify(ready));
    if (!pid) ns.print('INFO: Contract solver handoff lacked RAM; will retry on next scan.');
}