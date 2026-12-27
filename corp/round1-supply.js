// Allocate purchase space with a production reserve. A saturated warehouse
// cannot create output even if every input is already present.
export function planAgriSupply({capacity,used,prod,cycle=10,refresh=10,buffer=3,inputs,outputSize}){
    capacity=Math.max(0,Number(capacity)||0);
    const free=Math.max(0,capacity-Math.max(0,Number(used)||0));
    const inputPerUnit=inputs.reduce((s,x)=>s+x.coeff*x.size,0);
    // Keep room for an entire production pass, capped to 30% of total
    // capacity so tiny warehouses can still bootstrap with partial output.
    const expected=Math.max(0,Number(prod)||0)*cycle;
    const reserve=Math.min(capacity*.30,Math.max(capacity*.12,expected*outputSize*1.1));
    const buySpace=Math.max(0,free-reserve);
    const targets=inputs.map(x=>Math.max(0,x.target));
    const storedSpace=inputs.reduce((s,x)=>s+x.stored*x.size,0);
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
