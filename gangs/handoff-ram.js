// Shared short-lived home scratch budget for the opt-in gang bootstrap pilot.
// Only a running autopilot refreshes it; old/stopped sessions cannot reserve RAM forever.
export const HANDOFF_RAM_FILE='/Temp/gang-handoff-ram-reserve.txt';
export function readHandoffScratch(ns,now=Date.now()){
    try{
        const v=JSON.parse(ns.read(HANDOFF_RAM_FILE)||'null');
        if(!v||!Number.isFinite(v.floor)||v.floor<0||v.floor>20||
            !Number.isFinite(v.time)||v.time>now||now-v.time>120000)return 0;
        return v.floor;
    }catch{return 0;}
}
