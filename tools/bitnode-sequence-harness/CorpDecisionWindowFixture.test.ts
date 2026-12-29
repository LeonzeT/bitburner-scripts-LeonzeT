import {readFileSync} from "node:fs";
import {Corporation} from "../../src/Corporation/Corporation";
import {secondsPerMarketCycle} from "../../src/Corporation/data/Constants";
import {BitNodeMultipliers,replaceCurrentNodeMults} from "../../src/BitNode/BitNodeMultipliers";
import {initGameEnvironment,setupBasicTestingEnvironment} from "./Utilities";
import {privateDecisionWindow} from "./CorpPrivateDecisionWindow.js";
initGameEnvironment();
const frozen=readFileSync(process.env.ROUND3_FROZEN!,"utf8");
const stable=readFileSync(process.env.ROUND3_STABLE!,"utf8");
const constants=readFileSync(process.env.ROUND3_CONSTANTS!,"utf8");
const C:any={};
for(const name of ["PRIVATE_STAGE_ACCEPT_READY_CHECKS","PRIVATE_STAGE_ACCEPT_NEAR_BEST_RATIO","PRIVATE_STAGE_ACCEPT_STAGNATION","PRIVATE_STAGE_ACCEPT_DECAY_RATIO"]){
    const value=constants.match(new RegExp("const "+name+" = ([0-9.]+);"))?.[1];
    if(!value)throw Error("missing frozen constant "+name);
    C[name]=Number(value);
}
function getGate(source:string){
    const start=source.indexOf("function shouldAcceptPrivateOffer("),end=source.indexOf("async function waitForPrivateFundingRound(",start);
    if(start<0||end<0)throw Error("native strategy gate source missing");
    return Function("C","r3RequireTa2","c","r3ReadyStagnation","r3PeakFraction","return ("+source.slice(start,end).trim()+")")(C,false,{hasResearched:()=>true},6,.985);
}
const oldGate=getGate(frozen),stableGate=getGate(stable);
const logSample={round:3,offerFunds:36.928e12,bestOffer:41.589e12,readyBestOffer:36.990e12,threshold:20.222e12,missing:[],readyChecks:4,stagnantChecks:15,readyStagnantChecks:3,actionsTaken:0};
const later={...logSample,offerFunds:41.384e12,readyBestOffer:0,threshold:20.216e12,readyChecks:0,stagnantChecks:16,readyStagnantChecks:0,actionsTaken:1};
const windowInput=(sample:any)=>({enabled:true,round:3,missing:sample.missing,offer:sample.offerFunds,threshold:sample.threshold,best:sample.bestOffer,peakFraction:.985,readyStagnation:6});
test("Actual retained log regression, frozen vs stable acceptance and optional window only",()=>{
    expect(oldGate(logSample)).toBe(false);expect(oldGate(later)).toBe(false);
    expect(stableGate(logSample)).toBe(true);expect(stableGate(later)).toBe(false);
    expect(privateDecisionWindow(null,windowInput(logSample)).holdOptional).toBe(false);
    expect(privateDecisionWindow(null,windowInput(later)).holdOptional).toBe(true);
    expect(privateDecisionWindow(null,{...windowInput(later),enabled:false}).holdOptional).toBe(false);
    expect(privateDecisionWindow(null,{...windowInput(later),missing:["TA2"]}).holdOptional).toBe(false);
    expect(privateDecisionWindow(null,{...windowInput(later),offer:19e12}).holdOptional).toBe(false);
    console.log("CORP_R3_LOG_FIXTURE "+JSON.stringify({frozenFirst:oldGate(logSample),frozenLater:oldGate(later),stableSameInputsFirst:stableGate(logSample),stableSameInputsLater:stableGate(later),quietFirst:false,quietLater:true,note:"rounded actual retained logs; stable counterfactual not stable trajectory"}));
});
test("Native valuation quote microbenchmark with synthetic accounting state and optional scaling opportunities",()=>{
    setupBasicTestingEnvironment();
    replaceCurrentNodeMults(new BitNodeMultipliers()); // BN3 corporation valuation multiplier is native 1.
    const corp=new Corporation({name:"Isolated formula fixture",seedFunded:true});
    // Detached hypothetical company; not a player grant, not historical reconstructed assets.
    corp.fundingRound=2;corp.funds=4.962e12;corp.numberOfOfficesAndWarehouses=36;
    corp.revenue=233.976e6;corp.expenses=11.824e6;
    corp.valuationsList=[];
    const threshold=Math.max(2e12,2*corp.funds,86400*corp.revenue,150e9-corp.funds);
    const quote=(delta:number)=>{
        corp.previousTotalAssets=5e12;
        corp.totalAssets=corp.previousTotalAssets+delta*secondsPerMarketCycle;
        corp.cycleValuation=corp.determineCycleValuation();
        corp.determineValuation();
        const offer=corp.getInvestmentOffer();
        expect(offer.round).toBe(3);expect(offer.shares).toBeGreaterThan(0);
        return offer.funds;
    };
    for(let i=0;i<10;i++)quote(200e6);
    const nativeQuotes=Array.from({length:24},()=>quote(199e6));
    expect(nativeQuotes[nativeQuotes.length-1]).toBeGreaterThan(threshold);
    const priorPeak=quote(200e6);
    const run=(enabled:boolean,requiredEvery=false)=>{
        let state:any=null,ready=0,stagnant=0,readyBest=0,best=priorPeak,accepted:number|null=null,optionalPasses=0;
        for(let i=0;i<nativeQuotes.length;i++){
            const offer=nativeQuotes[i];best=Math.max(best,offer);
            const missing=requiredEvery?["TA2"]:[];
            const decision=privateDecisionWindow(state,{enabled,round:3,missing,offer,threshold,best,peakFraction:.985,readyStagnation:6});
            state=decision.state;
            // Deliberately adversarial fixture: optional stretch available every
            // cycle; required action, when present, is never suppressed.
            const actions=requiredEvery||!decision.holdOptional?1:0;
            if(!decision.holdOptional)optionalPasses++;
            if(actions||missing.length){ready=0;readyBest=0;stagnant=0;}
            else{ready++;stagnant=offer>readyBest+Math.max(1e9,readyBest*.0025)?0:stagnant+1;readyBest=Math.max(readyBest,offer);}
            if(oldGate({round:3,offerFunds:offer,bestOffer:best,readyBestOffer:readyBest,threshold,missing,readyChecks:ready,stagnantChecks:stagnant,readyStagnantChecks:stagnant,actionsTaken:actions})){accepted=i+1;break;}
        }
        return {acceptedCycle:accepted,optionalPasses};
    };
    const baseline=run(false),candidate=run(true),blocked=run(true,true);
    expect(baseline.acceptedCycle).toBeNull();expect(candidate.acceptedCycle).not.toBeNull();expect(blocked.acceptedCycle).toBeNull();
    // Window expiry/resumption when quotes remain above economic threshold but below peak;
    // no acceptance force, no permanent halt of ordinary scaling.
    let state:any=null;let holds=0,resumed=false;
    const valid={enabled:true,round:3,missing:[],offer:nativeQuotes[0],threshold,best:nativeQuotes[0],peakFraction:.985,readyStagnation:6};
    for(let i=0;i<25;i++){
        const d=privateDecisionWindow(state,{...valid,offer:i===0?valid.offer:threshold*1.01});
        state=d.state;if(d.holdOptional)holds++;else if(i>0)resumed=true;
    }
    expect(holds).toBe(14);expect(resumed).toBe(true);
    console.log("CORP_NATIVE_VALUATION_FIXTURE "+JSON.stringify({syntheticAccountingInputs:{funds:corp.funds,revenue:corp.revenue,expenses:corp.expenses,facilities:corp.numberOfOfficesAndWarehouses,assetDeltaS:"200M then 199M"},threshold,nativeFirstQuote:nativeQuotes[0],nativeLastQuote:nativeQuotes.at(-1),baseline,candidate,requiredBlocked:blocked,expiryHolds:holds,resumed,note:"actual native detached valuation/offer; hypothetical scaling schedule, not actual BN3 route performance"}));
});
