export const corpStages = Object.freeze(['corp-round1','corp-round2-buildout','corp-round2-wait','corp-round3']);
export const phaseWorker = (phase, done) => done || phase >= 10 ? 'corp-autopilot'
    : corpStages[Math.max(0, Math.min(3, phase - 2))];
export const corpRamFile = '/Temp/corp-ram-reservation.txt';
export function stageRamNeed(stage, ram, buffer=32) {
    const worker=ram(stage);
    if (!(worker>0)) return Infinity;
    if(stage==='corp-autopilot') return Math.max(worker,ram('corp-setup')||0)+buffer;
    const launcher=ram('corp'), setup=ram('corp-setup');
    if(!(launcher>0&&setup>0))return Infinity;
    return Math.max(worker,launcher,setup)+buffer;
}
export function reserveGap(required, active, home, essential=16) {
    if (!Number.isFinite(required)||!(required>0)||!(home>=required))return 0;
    // Keep an operating margin for AP helpers; reserve as much of the
    // missing worker requirement as can actually fit.
    return Math.max(0,Math.min(required,Math.max(0,home-essential))-Math.max(0,active));
}
export function readCorpRamGap(ns,now=Date.now()) {
    try {
        const r=JSON.parse(ns.read(corpRamFile)||'null');
        return r && Number.isFinite(r.gap) && r.time<=now && now-r.time<180000 ? Math.max(0,r.gap) : 0;
    } catch {return 0;}
}
