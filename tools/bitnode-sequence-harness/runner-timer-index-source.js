// Injected inside pinned Sinon withGlobal closure. Runner-only, opt-in.
// Native clock.timers remains authoritative; native callback delivery unchanged.
const runnerRangeIndexes = new WeakMap();
const runnerRangeShadowEvery=process.env.HACK_TIMER_INDEX_SHADOW==="1"?1:Math.max(0,Number(process.env.HACK_TIMER_INDEX_SHADOW_EVERY||0)||0);
function runnerRangeStat(clock,k,n=1) {
    const s=clock.__runnerIndexStats;
    if(s)s[k]=(s[k]||0)+n;
}
function runnerRangeKey(timer) {
    if(!timer||![timer.callAt,timer.createdAt,timer.id].every(Number.isFinite))return null;
    return {callAt:timer.callAt,createdAt:timer.createdAt,immediate:!!timer.immediate,id:timer.id};
}
function runnerRangeCmp(a,b){return compareTimers(a,b)||0;}
function runnerRangeH(n){return n?n.h:0;}
function runnerRangeFix(n){n.h=1+Math.max(runnerRangeH(n.l),runnerRangeH(n.r));return n;}
function runnerRangeRotateRight(n){
    const x=n.l;n.l=x.r;x.r=runnerRangeFix(n);return runnerRangeFix(x);
}
function runnerRangeRotateLeft(n){
    const x=n.r;n.r=x.l;x.l=runnerRangeFix(n);return runnerRangeFix(x);
}
function runnerRangeBalance(n){
    if(!n)return n;
    runnerRangeFix(n);
    const d=runnerRangeH(n.l)-runnerRangeH(n.r);
    if(d>1){
        if(runnerRangeH(n.l.l)<runnerRangeH(n.l.r))n.l=runnerRangeRotateLeft(n.l);
        return runnerRangeRotateRight(n);
    }
    if(d< -1){
        if(runnerRangeH(n.r.r)<runnerRangeH(n.r.l))n.r=runnerRangeRotateRight(n.r);
        return runnerRangeRotateLeft(n);
    }
    return n;
}
function runnerRangeInsert(root,node){
    if(!root)return node;
    const c=runnerRangeCmp(node.key,root.key);
    if(c<0)root.l=runnerRangeInsert(root.l,node);
    else if(c>0)root.r=runnerRangeInsert(root.r,node);
    else throw new Error("runner range index duplicate timer key");
    return runnerRangeBalance(root);
}
function runnerRangeRemove(root,key){
    if(!root)throw new Error("runner range index missing timer key");
    const c=runnerRangeCmp(key,root.key);
    if(c<0)root.l=runnerRangeRemove(root.l,key);
    else if(c>0)root.r=runnerRangeRemove(root.r,key);
    else{
        if(!root.l)return root.r;
        if(!root.r)return root.l;
        let n=root.r;
        while(n.l)n=n.l;
        root.key=n.key;root.timer=n.timer;
        root.r=runnerRangeRemove(root.r,n.key);
    }
    return runnerRangeBalance(root);
}
function runnerRangeForget(clock){
    runnerRangeIndexes.delete(clock);
}
function runnerRangeRebuild(clock){
    const ix={table:clock.timers,root:null,keys:new Map(),usable:true,shadowCursor:0};
    runnerRangeIndexes.set(clock,ix);
    runnerRangeStat(clock,"rebuilds");
    for(const t of Object.values(clock.timers||{})){
        const k=runnerRangeKey(t);
        if(!k||ix.keys.has(k.id)){ix.usable=false;ix.root=null;ix.keys.clear();break;}
        ix.root=runnerRangeInsert(ix.root,{key:k,timer:t,h:1,l:null,r:null});
        ix.keys.set(k.id,k);runnerRangeStat(clock,"rebuildEntries");
    }
    return ix;
}
// Runs AFTER the native table mutation. Old immutable snapshots let refresh,
// interval changes and revival use the prior key even after timer.callAt changes.
function runnerRangeUpdate(clock,id,timer){
    const ix=runnerRangeIndexes.get(clock);
    if(!ix||ix.table!==clock.timers||!ix.usable)return;
    const prev=ix.keys.get(id);
    if(prev){ix.root=runnerRangeRemove(ix.root,prev);ix.keys.delete(id);runnerRangeStat(clock,"removes");}
    if(timer){
        const key=runnerRangeKey(timer);
        if(!key||key.id!==id){ix.usable=false;ix.root=null;ix.keys.clear();return;}
        ix.root=runnerRangeInsert(ix.root,{key,timer,h:1,l:null,r:null});
        ix.keys.set(id,key);runnerRangeStat(clock,"inserts");
    }
}
function runnerRangeQuery(clock,from,to){
    runnerRangeStat(clock,"queries");
    if(!Number.isFinite(from)||!Number.isFinite(to)){runnerRangeStat(clock,"fallbacks");return firstTimerInRangeScan(clock,from,to);}
    let ix=runnerRangeIndexes.get(clock);
    if(!ix||ix.table!==clock.timers)ix=runnerRangeRebuild(clock);
    if(!ix.usable){runnerRangeStat(clock,"fallbacks");return firstTimerInRangeScan(clock,from,to);}
    let best=null,node=ix.root;
    if(from<=to){
        while(node){
            runnerRangeStat(clock,"queryVisits");
            if(node.key.callAt>=from){best=node;node=node.l;}
            else node=node.r;
        }
    }
    const answer=best&&best.key.callAt<=to?best.timer:null;
    // Optional exhaustive oracle for small semantic tests only; no timing claims.
    // Undocumented external clock.timers mutation is outside this port's scope.
    if(runnerRangeShadowEvery>0&&(ix.shadowCursor++%runnerRangeShadowEvery===0)){
        runnerRangeStat(clock,"shadowChecks");
        const oracle=firstTimerInRangeScan(clock,from,to);
        if(answer!==oracle)throw new Error("runner range index disagrees with native inclusive comparator");
    }
    return answer;
}
