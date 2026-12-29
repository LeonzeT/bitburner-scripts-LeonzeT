// Shared short-lived home scratch budget for the opt-in gang bootstrap pilot.
// Only a running autopilot refreshes it; old/stopped sessions cannot reserve RAM forever.
export const HANDOFF_RAM_FILE='/Temp/gang-handoff-ram-reserve.txt';
export function readHandoffScratch(ns,now=Date.now(),includeStartup=true){
    const shared=includeStartup?readStartupScratch(ns,now).floor:0;
    try{
        const v=JSON.parse(ns.read(HANDOFF_RAM_FILE)||'null');
        if(!v||!Number.isFinite(v.floor)||v.floor<0||v.floor>20||
            !Number.isFinite(v.time)||v.time>now||now-v.time>120000)return shared;
        return Math.max(shared,v.floor);
    }catch{return shared;}
}

export const STARTUP_RAM_FILE="/Temp/startup-helper-ram-reserve.txt";
// Read-only transient budget shared by admission and actual home-worker allocation.
// Expiration deliberately matches existing handoff reserve lifecycle.
export function readStartupScratch(ns,now=Date.now()){
    try{
        const v=JSON.parse(ns.read(STARTUP_RAM_FILE)||"null");
        if(v&&Number.isFinite(v.time)&&v.time<=now&&now-v.time<=120000&&
          ["core","factionHelper","lane","floor"].every(k=>Number.isFinite(v[k])&&v[k]>=0)&&v.floor>=v.core+v.lane)return v;
    }catch{}
    return {core:0,factionHelper:0,lane:0,floor:0};
}
// Calculate native RAM prices in this BitNode/source-file profile rather than assuming
// a universal home size. Each group is a real one-at-a-time ram-dodged helper API family.
export function startupScratchBudget(ns,{singularity,stock,working,managerRam,contractRam}){
    const ram=(...names)=>names.reduce((n,name)=>n+ns.getFunctionRamCost(name),ns.getFunctionRamCost("baseCost"));
    const max=(rows)=>Math.max(...rows.map(row=>ram(...row)));
    const ap=max([["getPlayer"],["getResetInfo"],["getMoneySources"],["ps"],...(singularity?[["singularity.getOwnedAugmentations"],["singularity.getCurrentWork"],["singularity.joinFaction"]]:[])]);
    const daemon=max([["getPlayer"],["scan"],["getMoneySources"],["cloud.getServerLimit","cloud.getRamLimit","cloud.getServerNames","cloud.getServerCost"]]);
    const factionHelper=singularity?max([["getPlayer"],["getResetInfo"],["gang.inGang","gang.getGangInformation"],["getFavorToDonate"],["getBitNodeMultipliers"],...["getOwnedAugmentations","checkFactionInvitations","getAugmentationsFromFaction","getFactionRep","getFactionFavor","getAugmentationRepReq","getAugmentationPrice","getAugmentationStats","getAugmentationPrereq","joinFaction","donateToFaction","purchaseAugmentation"].map(x=>["singularity."+x])]):0;
    const stockHelper=stock?max([["stock.getSymbols"],["stock.getPosition"],["stock.buyStock"],["stock.sellStock"]]):0;
    const workHelper=working&&singularity?max([["singularity.getCurrentWork"],["singularity.getAugmentationsFromFaction"],["singularity.getFactionRep"],["singularity.workForFaction"]]):0;
    const core=ap+daemon+stockHelper+workHelper;
    // One periodic lane, separate from AP/daemon and already-running work/stock helper budgets.
    const lane=Math.max(14.2,contractRam+max([["scan"],["codingcontract.getContractType"],["codingcontract.getData"]]),singularity?managerRam+factionHelper:0);
    return {time:Date.now(),core,factionHelper,lane,floor:core+lane,ap,daemon,stockHelper,workHelper};
}
