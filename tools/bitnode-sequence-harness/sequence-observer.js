// Pure transition acceptance gate, reused by the native progression and fixture.
export function makeSequenceObserver(api,plan,goal,initial) {
    let current={...initial,owned:api.normalizeInventory(initial.owned)};
    const events=[];
    const first=api.nextTarget(plan,current.owned);
    if(!first||first.node!==current.node)throw Error("Starting node doesn't match the plan");
    return {
        events,
        current:()=>({...current,owned:{...current.owned}}),
        observe(snapshot) {
            const next={...snapshot,owned:api.normalizeInventory(snapshot.owned)};
            if(next.nodeReset===current.nodeReset&&next.node===current.node&&api.sameInventory(next.owned,current.owned))return null;
            const target=api.nextTarget(plan,current.owned);
            const expected=api.projectVictory(current.owned,current.node);
            const destination=api.nextTarget(plan,expected)?.node??null;
            const creditLevel=expected[current.node];
            const valid=Number.isFinite(next.nodeReset)&&next.nodeReset>current.nodeReset&&
                target?.node===current.node&&(current.owned[current.node]??0)+1===creditLevel&&
                api.sameInventory(next.owned,expected)&&next.node===destination;
            const event={index:events.length+1,credit:`${current.node}.${creditLevel}`,from:current.node,to:next.node,
                previousNodeReset:current.nodeReset,actualNodeReset:next.nodeReset,observedAt:next.observedAt,
                before:current.owned,after:next.owned,expectedInventory:expected,expectedDestination:destination,
                verified:valid,goalReached:valid&&api.sameInventory(next.owned,goal)};
            events.push(event);
            if(valid)current=next;
            return event;
        }
    };
}
