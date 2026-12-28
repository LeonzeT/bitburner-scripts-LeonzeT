/** Calibrated public distributions, not investment offers or corporate treasury.
 * Native BN3 reference only. Different BN valuation changes accessible capital;
 * transferring the curve to another node is explicitly a conservative stress
 * scenario, not a measured non-BN3 speed. No exponential beyond observed runs.
 */
import { nativeCurves } from './funding-curve-data.js';
const positive=(x)=>Number.isFinite(Number(x))?Math.max(0,Number(x)):0;
const halfPower=x=>2**(x/2);
const taxCosts=[500e12,2e15],taxDeltas=[.05,.1];
const grossPayout=(gross,exponent)=>gross>0?gross**exponent/10:0;
export const forecastVersion="native-v3.0.2-funding-curve-20261228";
export function buildFundingForecast(p,{seed=p.node===3,variant="conservative"}={}) {
    const value=Math.min(1,positive(p.value));
    const soft=positive(p.soft);
    // Engine adds 500M seed investor shares to the initial 1B. R1/R2/R3
    // sell fixed original-share amounts totalling 700M; goPublic(0).
    const ownership=seed?.2:.3;
    const timeScale=value>0?1/Math.sqrt(value):Infinity;
    // This haircut is not an engine multiplier on profit. It is a stress
    // assumption for the reduced investment proceeds on other BitNodes.
    const incomeScale=value;
    const curves=nativeCurves.map(curve=>{
        const privateSeconds=curve.privateSeconds*timeScale;
        let elapsed=0,cumulative=0,unlocks=0,exponent=soft-.15;
        const segments=[];
        for(const [duration,logFunds,logProfit,hist] of curve.bins) {
            const t=duration*timeScale;
            const funds=halfPower(logFunds)*incomeScale;
            const profit=halfPower(logProfit)*incomeScale;
            // Deliberately assume tax relief no earlier than observed native
            // spend, plus reserve and projected one-day incremental income.
            // Never subtract corporate unlock costs from player cash.
            const observedFlags=hist.reduce((bits,x)=>bits|x[2],0);
            const currentRate=.25*(soft<.9?.5:1);
            for(let j=0;j<2;j++){
                if((unlocks&(1<<j)) || !(observedFlags&(1<<j)))continue;
                const gross=profit*10*currentRate*ownership;
                const gain=grossPayout(gross,exponent+taxDeltas[j])-grossPayout(gross,exponent);
                if(funds*.65>=taxCosts[j]*1.1&&gain*86400>=taxCosts[j]){
                    exponent+=taxDeltas[j];unlocks|=1<<j;
                }
            }
            let total=0;
            for(const [grossLog,low,observedTax,count] of hist){
                // Never assume tax purchased at beginning of the same native
                // bin where it was still absent for some observations.
                const applicable=unlocks&observedTax;
                const e=soft-.15+((applicable&1)?.05:0)+((applicable&2)?.1:0);
                const reducedRate=low&&soft<.9?.5:1;
                const gross=halfPower(grossLog)*(ownership/.2)*incomeScale*reducedRate;
                total+=grossPayout(gross,e)*10*count;
            }
            const perSec=total/duration;
            // The period lengths are stretched under lower funding valuation;
            // payout is not double-counted or awarded in private stages.
            segments.push({start:elapsed,end:elapsed+t,rate:perSec,before:cumulative});
            elapsed+=t;cumulative+=perSec*t;
        }
        // No unobserved exponential growth. Hold a lower conservative local
        // rate near the end of the measured range; short last bin cannot
        // inflate the extrapolation.
        const tailRate=Math.min(...segments.slice(-3).map(x=>x.rate));
        function distribution(age) {
            const t=age-privateSeconds;
            if(!(t>0)||!value||!(soft>=.15)||!Number.isFinite(age))return 0;
            const b=segments.find(x=>t<=x.end);
            return b?b.before+b.rate*Math.max(0,t-b.start):cumulative+Math.max(0,t-elapsed)*tailRate;
        }
        return {id:curve.id,privateSeconds,publicSeconds:elapsed,distribution,tailRate};
    });
    const range=age=>{
        const v=curves.map(x=>x.distribution(age)).sort((a,b)=>a-b);
        return {low:v[0],central:(v[1]+v[2])/2,high:v[v.length-1]};
    };
    // Runtime policy uses lower measured/stressed trajectory; median and
    // upper are diagnostic only and not promises.
    const distribution=age=>range(age)[variant==="central"?"central":"low"];
    return {version:forecastVersion,ownership,timeScale,incomeScale,validatedNode:3,scenario:variant,
        privateSeconds:[Math.min(...curves.map(x=>x.privateSeconds)),Math.max(...curves.map(x=>x.privateSeconds))],
        observedPublicSeconds:[Math.min(...curves.map(x=>x.publicSeconds)),Math.max(...curves.map(x=>x.publicSeconds))],
        distribution,range,series:curves};
}
