const DIV_TOBACCO = 'Tobacco';
const HQ_CITY = 'Sector-12';

/** @param {NS} ns */
export async function main(ns) {
    ns.disableLog('ALL');
    const c = ns.corporation;
    try {
        if (!c?.hasCorporation?.() || !c.hasCorporation()) return;
    } catch {
        return;
    }

    try {
        const corp = c.getCorporation();
        if (!corp?.divisions?.includes(DIV_TOBACCO)) return;
    } catch {
        return;
    }

    let division;
    try {
        division = c.getDivision(DIV_TOBACCO);
    } catch {
        return;
    }

    const products = Array.isArray(division?.products) ? division.products : [];
    if (products.length <= 0) return;

    // Native telemetry-driven, R2-only direct markup experiment. A city order
    // is adjusted only when the prior sale/stock observation is available.
    let adaptive = false, identity = "";
    try { const r=ns.getResetInfo(); identity=JSON.stringify([r.currentNode,r.lastNodeReset,c.getCorporation().name]);
      const phase=Number(String(ns.read("/corp-setup-phase.txt")||"").trim());
      adaptive=phase===3||phase===4; } catch { }
    const path="/Temp/corp-r2-price-pilot.txt";
    let prior={};
    if(adaptive)try{const stored=JSON.parse(ns.read(path)||"null");if(stored?.identity===identity)prior=stored.prices||{};}catch{}
    const next={};
    let hasTa2 = false;
    let hasTa1 = false;
    try { hasTa2 = c.hasResearched(DIV_TOBACCO, 'Market-TA.II'); } catch { }
    try { hasTa1 = hasTa2 || c.hasResearched(DIV_TOBACCO, 'Market-TA.I'); } catch { }

    for (const productName of products) {
        try {
            const product = c.getProduct(DIV_TOBACCO, HQ_CITY, productName);
            if (Number(product?.developmentProgress ?? 0) < 100) continue;
            if (hasTa2) c.setProductMarketTA2(DIV_TOBACCO, productName, true);
            else if (hasTa1) c.setProductMarketTA1(DIV_TOBACCO, productName, !adaptive);
            for (const city of division.cities ?? []) {
                try {
                    if(!c.hasWarehouse(DIV_TOBACCO,city))continue;
                    if(!adaptive||hasTa2){c.sellProduct(DIV_TOBACCO,city,productName,'MAX','MP',true);continue;}
                    const data=c.getProduct(DIV_TOBACCO,city,productName);
                    const warehouse=c.getWarehouse(DIV_TOBACCO,city);
                    const key=city+":"+productName;
                    let premium=Number(prior[key]??0.5);
                    if(!Number.isFinite(premium)||premium<0)premium=.5;
                    const production=Math.max(0,Number(data.productionAmount??0));
                    const sold=Math.max(0,Number(data.actualSellAmount??0));
                    const stored=Math.max(0,Number(data.stored??0));
                    const usage=(warehouse.size??0)>0?(warehouse.sizeUsed??0)/warehouse.size:1;
                    if(usage>=.85||production>0&&(sold<production*.90||stored>production*20))premium*=.5;
                    else if(production>0&&sold>=production*.995&&stored<=production*10)premium=Math.min(1e6,Math.max(.1,premium)*1.35);
                    else if(production>0&&sold<production*.98)premium*=.8;
                    if(usage>=.95)premium=0;
                    next[key]=premium;
                    // Individual city prices; avoid accidentally applying the last
                    // city's markup to every market. MP remains the recovery floor.
                    c.sellProduct(DIV_TOBACCO,city,productName,'MAX',premium>0?'MP*'+(1+premium).toFixed(6):'MP',false);
                } catch { } // A newly expanded city may not have its warehouse yet.
            }
        } catch { }
    }
    if(adaptive&&!hasTa2)try{ns.write(path,JSON.stringify({identity,prices:next}),"w");}catch{}
}
