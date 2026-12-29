// Harness-only policy; mirrors frozen autopilot eligibility, not blackjack odds.
export const casinoTarget=1e10;
export function casinoDecision({node,city,cash,stockValue,elapsedMs,casino,starter=0}){
    const wealth=cash+stockValue, goal=city==="Aevum"?100000:300000;
    if(casino>=casinoTarget)return {reason:"casino-cap",goal};
    if(wealth>=1e12)return {reason:"wealth",goal};
    if(node!==8&&elapsedMs>=60000&&(wealth-starter)*60000/elapsedMs>=5e9)return {reason:"income",goal};
    if(cash<goal)return {reason:"seed",goal};
    if(node!==8&&elapsedMs<60000&&wealth>=5e9)return {reason:"wealth-observation-window",goal};
    return {reason:"eligible",goal};
}
export function validatedDelays(env){
    const read=(key,fallback,min,max)=>{const value=Number(env[key]??fallback);if(!Number.isFinite(value)||value<min||value>max)throw Error("invalid "+key);return value*1000;};
    return {casinoMs:read("HACK_MODEL_CASINO_SECONDS",120,1,3600),infilSetupMs:read("HACK_MODEL_INFIL_SETUP_SECONDS",8,1,30),
        infilFloorMs:read("HACK_MODEL_INFIL_FLOOR_SECONDS",4,1,10),success:env.HACK_MODEL_INFIL_SUCCESS!=="0"};
}
export const epochKey=(nodeReset,augReset)=>nodeReset+":"+augReset;
export function remainingCasino(current){return Math.max(0,casinoTarget-current);}
