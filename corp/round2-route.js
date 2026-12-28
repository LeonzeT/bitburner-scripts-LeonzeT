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
