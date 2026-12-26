// Round 3 writes phase 10 before the final flag. Either survives an interrupted handoff.
export function setupComplete(phase, done) {
    return done === true || phase >= 10;
}
