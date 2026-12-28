// Experimental combined profile; exact flags/targets remain explicit and
// callers' existing overrides are respected. No default growth changes.
const has=(args,key)=>args.includes(key);
export function withGrowthPilot(args,profile){
    const out=[...args];
    const add=(key,value)=>{if(!has(out,key)){out.push(key);if(value!==undefined)out.push(value);}};
    if(has(out,'--corp-growth-pilot')){
        const v=Number(profile?.value);
        if(Number.isFinite(v)&&v>0){
            add('--round1-min-offer',Math.round(435e9*v));
            add('--round1-preferred-offer',Math.round(480e9*v));
            add('--round1-cash-recovery');
            add('--round1-adaptive');
            add('--round2-min-offer',Math.round(7.5e12*v));
            add('--r3-min-offer',Math.round(11115908300000*v));
            add('--r3-capital-reserve-pct',35);
            add('--r3-insight-budget-pct',3);
            add('--r3-focus-ta2');
            add('--r3-adaptive-ta2');
            if(has(out,'--corp-low-valuation-pilot')&&v<.75&&Number(profile?.divisions)>=15){
                add('--round1-net-floor');
                add('--round2-cash-promotion');
            }
        }
        add('--late-scale');add('--early-scale');add('--capital-surge-mode',7);
    }
    if(has(out,'--corp-q-focused'))add('--payout-timing-mode',1);
    return out;
}
// Public manager uses ns.flags (strict); never send private-stage arguments.
export function publicStageArgs(args,income=false){
    const out=[];
    const boolean=new Set(['--no-tail','--income-mode','--debug','--disable-material-pricing','--late-scale','--early-scale','--growth-mode']);
    const numeric=new Set(['--capital-surge-mode','--payout-timing-mode']);
    for(let i=0;i<args.length;i++){
        const a=args[i];
        if(boolean.has(a)&&!out.includes(a))out.push(a);
        else if(numeric.has(a)&&!out.includes(a)&&i+1<args.length&&Number.isFinite(Number(args[i+1])))out.push(a,Number(args[++i]));
    }
    if(income&&!out.includes('--income-mode'))out.push('--income-mode');
    return out;
}
