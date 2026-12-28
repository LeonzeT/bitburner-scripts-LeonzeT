// Pure route admission: the high-budget buildout requires both a sufficiently
// generous BitNode and actual cash after R1 settlement. Once committed, do not
// oscillate because construction consumes cash. An old 'high' marker on a
// non-expanded node does not unlock the high-budget route.
export function round2Route(profile, funds, threshold, persisted = null) {
    if (!profile?.expanded) return 'classic';
    if (persisted === 'high') return 'high';
    if (persisted === 'classic' || persisted === 'lean') return 'classic';
    return Number.isFinite(Number(funds)) && Number(funds) >= threshold ? 'high' : 'classic';
}
export function eligibleHighBudget(profile, funds, threshold) {
    return round2Route(profile, funds, threshold) === 'high';
}

// Keep the launcher and stage-specific phase reconciler on the same shell
// requirements. The classic stage may deliberately defer first product or
// larger HQ staffing until its wait worker can afford them.
export function round2ShellReady({route,hasChem,hasTob,hasExport,highReady}) {
    if(route==='classic'||route==='lean')return Boolean(hasChem&&hasTob&&hasExport);
    return Boolean(highReady);
}
