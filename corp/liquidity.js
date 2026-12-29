// Corporate liquidity is a short-lived, request-specific lease, not reserve.txt.
export const corporateRequestPath = '/Temp/corp-liquidity.txt';
export const corporatePrice = 150e9;
export const leaseMs = 15000;
export function parseCashRequest(raw, epoch, now, ownerAlive) {
    let r;
    try { r = JSON.parse(raw || '{}'); } catch { return null; }
    if (r.version !== 1 || r.mode !== 'self' || !Number.isInteger(r.owner) || r.owner <= 0 ||
        !Number.isInteger(r.stockPid) || r.stockPid <= 0 || !ownerAlive(r.owner) ||
        r.node !== epoch.currentNode || r.aug !== epoch.lastAugReset || r.nodeReset !== epoch.lastNodeReset ||
        !Number.isFinite(r.now) || r.now > now || now-r.now > 15000 ||
        !Number.isFinite(r.protectedCash) || r.protectedCash < 8e9 || r.protectedCash > 20e9 ||
        r.floor !== 150e9+r.protectedCash || !Number.isFinite(r.needed) || r.needed <= 0 ||
        !['active','hold'].includes(r.state)) return null;
    return r;
}
// gain(position,n) must return the actual native net proceeds, including commission.
// Always preflight total executable proceeds before selling even one share.
export function chooseSale(positions, deficit, gain) {
    if (!(deficit > 0) || !Number.isFinite(deficit)) return null;
    const available = positions.map(p=>({...p, net:gain(p,p.shares)})).filter(p=>p.shares>0 && Number.isFinite(p.net) && p.net>0);
    if (available.reduce((s,p)=>s+p.net,0) < deficit) return null;
    // Positions passed weakest expected return first. If one is insufficient, sell
    // only that position and let next native transaction re-read every input.
    const p = available[0];
    if (p.net < deficit) return {...p,count:p.shares};
    let lo=1, hi=p.shares;
    while(lo<hi) { const mid=Math.floor((lo+hi)/2); if(gain(p,mid)>=deficit) hi=mid; else lo=mid+1; }
    const expected=gain(p,lo);
    return expected>=deficit ? {...p,count:lo,expected} : null;
}
// These are native helper source strings; keep the recheck and native spend in
// one synchronous execution, without a sleep or async boundary after approval.
const readNative = `const parse = (${parseCashRequest.toString()});
const request=()=>parse(ns.read('/Temp/corp-liquidity.txt'),ns.getResetInfo(),Date.now(),pid=>ns.isRunning(pid))`;
export function liquidationCommand() {
    return `(()=>{ ${readNative};
        const r=request(), before=ns.getServerMoneyAvailable('home');
        if(!r || r.stockPid!==ns.args[0] || r.state!=='active' || ns.corporation.hasCorporation() ||
            ns.corporation.canCreateCorporation(true)!=='Success' ||
            ns.getServerMaxRam('home')-ns.getServerUsedRam('home')+ns.getScriptRam(ns.getScriptName(),'home')+1e-9<r.needed) return {status:'inactive'};
        if(before>=r.floor) return {status:'funded',before};
        const order=JSON.parse(ns.args[1]);
        const positions=[];
        for(const sym of ns.stock.getSymbols()){
            const [long,,short]=ns.stock.getPosition(sym);
            for(const [side,shares] of [['L',long],['S',short]]) if(shares>0)
                positions.push({sym,side,shares,rank:order.indexOf(sym)});
        }
        positions.sort((a,b)=>(a.rank<0?1e9:a.rank)-(b.rank<0?1e9:b.rank)||a.sym.localeCompare(b.sym)||a.side.localeCompare(b.side));
        const choose=(${chooseSale.toString()});
        const p=choose(positions,r.floor-before,(p,n)=>ns.stock.getSaleGain(p.sym,n,p.side));
        if(!p) return {status:'insufficient',before,floor:r.floor};
        const expected=ns.stock.getSaleGain(p.sym,p.count,p.side);
        const price=p.side==='L'?ns.stock.sellStock(p.sym,p.count):ns.stock.sellShort(p.sym,p.count);
        const after=ns.getServerMoneyAvailable('home');
        return {status:price>0?'sold':'failed',sym:p.sym,side:p.side,shares:p.count,owned:p.shares,expected,before,after,floor:r.floor,price};
    })()`;
}
export function guardedBuyCommand(action) {
    if (!['buyStock','buyShort'].includes(action)) throw Error('Unsupported stock purchase');
    return `(()=>{ ${readNative};
        const r=request();
        if(r && ns.getServerMoneyAvailable('home')-ns.stock.getPurchaseCost(ns.args[0],ns.args[1],'${action==='buyStock'?'L':'S'}')<r.floor) return -1;
        return ns.stock.${action}(ns.args[0],ns.args[1]);
    })()`;
}
export function guardedAccessCommand(action) {
    if (!['purchaseWseAccount','purchaseTixApi','purchase4SMarketData','purchase4SMarketDataTixApi'].includes(action)) throw Error('Unsupported access purchase');
    return `(()=>{ ${readNative};
        const r=request();
        if(r && ns.getServerMoneyAvailable('home')-ns.args[0]<r.floor) return false;
        return ns.stock.${action}();
    })()`;
}

// Only optional stock-access funding sales use this guard. Explicit user or
// Daedalus liquidation retains its authorized independent behavior.
export function guardedAccessSaleCommand(action) {
    if (!['sellStock','sellShort'].includes(action)) throw Error('Unsupported sale');
    return `(()=>{ ${readNative};
        if(request()) return -1;
        return ns.stock.${action}(ns.args[0],ns.args[1]);
    })()`;
}

// Cheap path when the trader saw no lease. Recheck the file in the same native
// call before spending: if a lease appeared since the snapshot, defer the
// transaction. Invalid/expired epochs cannot permanently block early trading.
export function noLeaseCommand(action, access=false) {
    if(!['buyStock','buyShort','sellStock','sellShort','purchaseWseAccount','purchaseTixApi','purchase4SMarketData','purchase4SMarketDataTixApi'].includes(action))throw Error('Unsupported transaction');
    const parse=parseCashRequest.toString();
    return `(()=>{const parse=(${parse});
        if(parse(ns.read('/Temp/corp-liquidity.txt'),JSON.parse(ns.args[${access?1:2}]),Date.now(),()=>true)) return ${access?'false':'-1'};
        return ns.stock.${action}(${access?'':'ns.args[0],ns.args[1]'});
    })()`;
}
