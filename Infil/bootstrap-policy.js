// Bitburner v3.0.2. Source: LocationsMetadata.ts and Infiltration/formulas/{game,victory}.ts.
// Small current-city index avoids loading the 15 GB getInfiltration API at startup.
// Entries: [exact in-game company name, starting security, floors].
export const CITY = {
    "Sector-12": [["Joe's Guns",3.13,5],["Alpha Enterprises",3.62,10],["Carmichael Security",4.66,15],["Icarus Microsystems",6.02,17],["DeltaOne",5.9,12],["Universal Energy",5.9,12],["Four Sigma",8.18,25],["Blade Industries",10.59,25],["MegaCorp",16.36,31]],
    Aevum: [["NetLink Technologies",3.29,6],["Rho Construction",5.02,5],["Aevum Police Headquarters",5.35,6],["Watchdog Security",5.85,7],["Galactic Cybersystems",7.89,12],["AeroCorp",8.18,12],["Bachman & Associates",8.19,15],["Clarke Incorporated",9.55,18],["Fulcrum Technologies",15.54,25],["ECorp",17.02,37]],
    Chongqing: [["Solaris Space Systems",12.59,18],["KuaiGong International",16.25,25]],
    Ishima: [["Omega Software",3.2,10],["Nova Medical",5.02,12],["Storm Technologies",5.38,25]],
    "New Tokyo": [["Noodle Bar",2.5,5],["VitaLife",5.52,25],["Global Pharmaceuticals",5.9,20],["DefComm",7.18,17]],
    Volhaven: [["CompuTek",3.59,15],["LexoCorp",4.35,15],["SysCore Securities",4.77,18],["Omnia Cybersystems",6,22],["Helios Labs",7.28,18],["OmniTek Incorporated",7.74,25],["NWO",8.53,50]],
};
export function cashAtFullDemand(security, floors, moneyMult) {
    const reward = Math.max(0, Math.min(3, security - Math.pow(465,.9)/250));
    return (reward+1)**2 * security**3 * 3000 * floors * 1.01**floors * moneyMult;
}
export function chooseBootstrapTarget(player, deficit, moneyMult) {
    if (!player?.skills || !(deficit > 0) || !Number.isFinite(moneyMult) || moneyMult <= 0) return null;
    const keys = ["strength","defense","dexterity","agility","charisma"];
    if (keys.some(k => !Number.isFinite(player.skills[k]) || player.skills[k] < 0)) return null;
    const intelligence = player.skills.intelligence ?? 0;
    if (!Number.isFinite(intelligence) || intelligence < 0) return null;
    const reduction = Math.pow(keys.reduce((n,k)=>n+player.skills[k],0),.9)/250 + intelligence/1600;
    const options = (CITY[player.city] || []).map(([company,security,floors])=>({
        company, floors, difficulty:Math.max(0,security-reduction),
        estimatedCash:cashAtFullDemand(security,floors,moneyMult),
    })).filter(x=>x.difficulty < 3.5 && x.estimatedCash >= deficit && x.floors <= 15);
    // At bootstrap, prefer a short run that reaches the seed target. The helper
    // verifies actual difficulty/reward in the game before pressing Start.
    return options.sort((a,b)=>a.floors-b.floors || a.difficulty-b.difficulty || b.estimatedCash-a.estimatedCash)[0] || null;
}
export function bootstrapAllowed({mode,node,moneyMult,goal,player,attempted,elapsed,reservedPurchase,reservingMoneyForDaedalus}) {
    return ["bootstrap","adaptive","reputation"].includes(mode) && node !== 8 && moneyMult > 0 &&
        !attempted && elapsed >= 0 && elapsed <= 15*60*1000 &&
        !reservedPurchase && !reservingMoneyForDaedalus && player.money < goal;
}
// Do not displace live player/UI controllers. Background income scripts need not
// be killed, but daemon may initiate studies or open other screens.
export function uiConflict(running) {
    return (running || []).some(p=>{
        const file=String(p.filename || "").split("/").pop();
        return /^(?:casino|daemon|work-for-factions|ascend|autoinfil|infiltrator|infil-nav|direct-infil|bladeburner|graft(?:ing)?)(?:\.js)?$/i.test(file);
    });
}
