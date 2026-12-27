// Allocate purchase space with a production reserve. A saturated warehouse
// cannot create output even if every input is already present.
export function planAgriSupply({capacity,used,prod,cycle=10,refresh=10,buffer=3,inputs,outputSize}){
    capacity=Math.max(0,Number(capacity)||0);
    const free=Math.max(0,capacity-Math.max(0,Number(used)||0));
    const inputPerUnit=inputs.reduce((s,x)=>s+x.coeff*x.size,0);
    // Keep room for an entire production pass, capped to 30% of total
    // capacity so tiny warehouses can still bootstrap with partial output.
    const expected=Math.max(0,Number(prod)||0)*cycle;
    const storedSpace=inputs.reduce((s,x)=>s+x.stored*x.size,0);
    // v3.0.2 limits production on NET storage growth after consuming inputs.
    // Allocate input purchases and net growth together; a fixed gross-output
    // reserve is especially wasteful when boosts already occupy most space.
    const safety=Math.min(capacity*.04,Math.max(1,(free+storedSpace)*.10));
    const feasible=Math.max(0,(free+storedSpace-safety)/Math.max(inputPerUnit,outputSize,1e-9));
    const net=Math.max(0,outputSize-inputPerUnit);
    const reserve=Math.min(capacity*.30,Math.max(capacity*.04,Math.min(expected,feasible)*net+safety));
    const buySpace=Math.max(0,free-reserve);
    const targets=inputs.map(x=>Math.min(Math.max(0,x.target),Math.max(x.coeff*expected,x.coeff*cycle)));
    const storageBudget=Math.max(0,storedSpace+buySpace);
    const targetSpace=targets.reduce((s,x,i)=>s+x*inputs[i].size,0);
    // Preserve input ratios when desired buffers no longer fit.
    const limit=targetSpace>0?Math.min(1,storageBudget/targetSpace):0;
    const needs=targets.map((x,i)=>Math.max(0,x*limit-inputs[i].stored));
    const needSpace=needs.reduce((s,x,i)=>s+x*inputs[i].size,0);
    const scale=needSpace>0?Math.min(1,buySpace/needSpace):0;
    // At saturation unload only surplus input inventory. INV-based sale
    // formulas are self-limiting even if the script exits during a cycle.
    const pressured=capacity>0 && free+1e-6<reserve && used/capacity>=.88;
    const maxCycles=Math.max(0,(capacity-reserve)/(Math.max(inputPerUnit,1e-9)*Math.max(expected,1e-9)));
    const retainCycles=Math.min(1.25,maxCycles);
    const keeps=inputs.map(x=>Math.min(x.stored,Math.max(0,expected*x.coeff*retainCycles)));
    const excessSpace=inputs.reduce((s,x,i)=>s+Math.max(0,x.stored-keeps[i])*x.size,0);
    const relief=Math.max(0,reserve-free);
    const fraction=pressured&&excessSpace>0?Math.min(1,relief/excessSpace):0;
    return {reserve,buySpace,pressured,unsatisfiedRelief:Math.max(0,relief-excessSpace),
        orders:inputs.map((x,i)=>({name:x.name,buy:pressured?0:needs[i]*scale/Math.max(cycle,refresh),
        keep:Math.max(0,x.stored-(x.stored-keeps[i])*fraction),
        sell:pressured&&fraction>0&&x.stored>keeps[i]+1e-6}))};
}

// SELL formula is evaluated anew at every SALE state, so an interrupted
// worker cannot repeatedly liquidate the retained boost inventory.
export function boundedSellOrder(stored,units,cycle=10){
    const keep=Math.max(0,Math.ceil(stored-Math.max(0,units)));
    return units>0&&stored>keep ? {amount:`MAX-${keep/cycle}`,keep} : {amount:'0',keep:Math.ceil(stored)};
}

// Unconstrained material production, per second, in game v3.0.2.
export function agriProductionPotential(jobs,divisionMult=1,factories=0){
    const ops=Math.max(0,Number(jobs?.Operations)||0);
    const eng=Math.max(0,Number(jobs?.Engineer)||0);
    const management=Math.max(0,Number(jobs?.Management)||0);
    const total=ops+eng+management;
    return total>0 ? .05*(ops**.4+eng**.3)*(1+management/(1.2*total))*Math.max(1,divisionMult)*(1+.03*Math.max(0,factories)) : 0;
}

// The PURCHASE step follows START. Wait for a newly completed START so
// the measured inventory is after the prior production/sale, regardless
// of when the worker resumed or how long a reinvest action took.
export async function awaitSupplyWindow(nextUpdate){
    while(await nextUpdate()!=='START') { /* observe actual market state */ }
}
