// Experimental isolated corporation-only strategy screen, not production.
export const R1_BUNDLES=Object.freeze({
    baseline: null,
    lean: Object.freeze({warehouse:3,storage:3,advert:3,deferSurplus:true,minDebt:0,maxDebt:0,boostSpace:.72,cashReserve:true}),
    infrastructure: Object.freeze({warehouse:6,storage:4,advert:5,deferSurplus:false,minDebt:25e9,maxDebt:50e9,boostSpace:.78,cashReserve:false}),
    parallel: Object.freeze({warehouse:6,storage:4,advert:5,deferSurplus:false,minDebt:25e9,maxDebt:50e9,boostSpace:.78,cashReserve:false,parallelResearch:true}),
    balanced: Object.freeze({warehouse:4,storage:4,advert:4,deferSurplus:true,minDebt:12.5e9,maxDebt:25e9,boostSpace:.75,cashReserve:true}),
});
export function resolveStrategy(name) {
    if (!Object.hasOwn(R1_BUNDLES,name)) throw Error('Unknown experimental R1 strategy '+name);
    return R1_BUNDLES[name];
}
// Per-city maximum of concave log native boost subject to TWO actual resource
// constraints: cash and new warehouse space. For positive factors the KKT
// stationary quantity is f/(lambda*price+mu*size)-500, clamped to existing
// stock (buy-only). Nested bisection solves the dual; integer orders round
// downward. City budgets remain separate, no claim of global stage optimum.
export function planJointCityBoost(raw, budget, room) {
    if (![budget,room].every(Number.isFinite)||budget<=0||room<=0)
        return {orders:[],cost:0,space:0,logGain:0};
    const rows=raw.filter(r=>[r.stored,r.price,r.size,r.factor].every(Number.isFinite)&&r.stored>=0&&r.price>0&&r.size>0&&r.factor>0);
    if (!rows.length) return {orders:[],cost:0,space:0,logGain:0};
    const maxLambda=Math.max(...rows.map(r=>r.factor/(r.price*(r.stored+500))));
    const maxMu=Math.max(...rows.map(r=>r.factor/(r.size*(r.stored+500))));
    function quantities(lambda,mu){
        return rows.map(r=>{
            const denominator=lambda*r.price+mu*r.size;
            const cap=Math.min(budget/r.price,room/r.size);
            return Math.max(0,Math.min(cap,denominator>0?r.factor/denominator-500-r.stored:cap));
        });
    }
    const cost=q=>q.reduce((s,n,i)=>s+n*rows[i].price,0);
    const space=q=>q.reduce((s,n,i)=>s+n*rows[i].size,0);
    function solveCash(mu){
        let q=quantities(0,mu);
        if (cost(q)<=budget) return q;
        let lo=0,hi=maxLambda;
        for(let i=0;i<48;i++){
            const mid=(lo+hi)/2;
            if(cost(quantities(mid,mu))>budget)lo=mid;else hi=mid;
        }
        return quantities(hi,mu);
    }
    let q=solveCash(0);
    if(space(q)>room){
        let lo=0,hi=maxMu;
        for(let i=0;i<48;i++){
            const mid=(lo+hi)/2;
            if(space(solveCash(mid))>room)lo=mid;else hi=mid;
        }
        q=solveCash(hi);
    }
    q=q.map(n=>Math.max(0,Math.floor(n)));
    return {
        orders:rows.map((r,i)=>({...r,units:q[i]})).filter(r=>r.units>0),
        cost:cost(q),space:space(q),
        logGain:q.reduce((s,n,i)=>s+.73*rows[i].factor*Math.log1p(.002*n/(1+.002*rows[i].stored)),0),
    };
}
