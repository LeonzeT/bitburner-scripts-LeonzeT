// Actual casino.js completion target for the opt-in fresh BN3 bootstrap.
// The casino itself is unchanged; this callback never creates money.
import { readRecord, writeRecord, callbackAcceptance, FRONTLOAD_HOME_RECORD } from '/policies/frontload-home.js';
/** @param {NS} ns */
export async function main(ns) {
    const {ok,value:r}=readRecord(ns),e=ns.getResetInfo();
    const casino=ns.getMoneySources().sinceInstall.casino,token=String(ns.args[0]??"");
    const now=Date.now();
    if(ok&&r&&r.token===token&&['first-casino','second-casino'].includes(r.stage)) {
        const accepted=callbackAcceptance(r,e,casino,token,now);
        const row=writeRecord(ns,{...r,stage:accepted?(r.stage==='first-casino'?'first-returned':'second-returned'):'aborted',
            returnedAt:now,callbackCasino:casino,updatedAt:now,...(accepted?{}:{reason:'native casino callback guard'})});
        ns.tprint('FRONTLOAD_CASINO_CALLBACK '+JSON.stringify({stage:row.stage,casino,epoch:e.lastAugReset,node:e.currentNode}));
    } else ns.tprint('FRONTLOAD_CASINO_CALLBACK rejected missing/stale token');
    // Match casino.js normal continuation, allowing that worker to terminate first.
    await ns.sleep(100);
    if(!ns.run('/autopilot.js',1))ns.spawn('/autopilot.js',1);
}
