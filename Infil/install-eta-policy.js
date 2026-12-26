// Post-NMI adaptive install ETA planner. Pure decisions; purchasing/resetting
// remains the faction manager / Autopilot's normal responsibility.
import { CITY, raidSafety, trainingSeconds } from "./bootstrap-policy.js";
import { candidates, decayedFloors, demandFromFloors, marketWait, sampleIncome } from "./adaptive-policy.js";

const NF = "NeuroFlux Governor";
const positive = v => Number.isFinite(v) ? Math.max(0,v) : 0;
const rateTime=(gap,rate)=>gap<=0?0:rate>0?gap/rate:Infinity;
const sum=xs=>xs.reduce((a,b)=>a+b,0);

// Shared by the forecast and maybeInstallAugmentations; do not make a new reset policy.
export function installThresholds(options,{node,firstBN9,ageMs,sf11Level=0,playerInGang=false}) {
    const reduction=firstBN9||node===8?-2:Math.floor((options["reduced-aug-requirement-per-hour"]??0.5)*ageMs/3.6e6);
    return {unique:Math.max(1,(options["install-at-aug-count"]??8)+sf11Level-reduction),
        total:Math.max(1,(options["install-at-aug-plus-nf-count"]??12)+sf11Level-reduction),
        quick:playerInGang?6:4, quickWindow:firstBN9?0:Math.max(0,(20*60000-ageMs)/1000),
        milestones:options["install-for-augs"]??["The Red Pill"]};
}
export function readyToInstall(facman,thresholds) {
    const unique=(facman.awaiting_install_count_ex_nf??0)+(facman.affordable_count_ex_nf??0);
    const total=unique+(facman.awaiting_install_count_nf??0)+(facman.affordable_count_nf??0);
    return thresholds.milestones.some(a=>facman.affordable_augs?.includes(a)) ||
        unique>=thresholds.unique || total>=thresholds.total ||
        thresholds.quickWindow>0&&total>=thresholds.quick;
}
// Preserve the authoritative manager's desired/priority/omit and donation
// policy. Inputs are its own AugmentationData/FactionData instances, not a
// separate hard-coded augmentation catalogue.
export function makeInstallSnapshot({time,reset,multiplier,priorities,nfReserve,augs,factions,omit,disableDonations,donationRate,purchaseable,stockAllowed=true}) {
    return {version:1,time,reset,priceMultiplier:multiplier,priorities:priorities.slice(),nfReserve,stockAllowed,
        factions:Object.fromEntries(factions.filter(f=>f.joined).map(f=>[f.name,{
            donationRate:f.donationsUnlocked&&!disableDonations&&Number.isFinite(donationRate)?Math.max(0,donationRate):0
        }])),
        augs:augs.filter(a=>a.desired&&!a.owned&&a.name!==NF&&!omit.includes(a.name))
            .map(a=>({name:a.name,providers:a.joinedFactionsWithAug().map(f=>f.name)})).filter(a=>a.providers.length),
        nf:purchaseable.filter(a=>a.name===NF).map((a,level)=>({
            name:a.name,id:a.name+"#"+level,level,price:a.price,required:a.reputation,
            providers:[a.getFromJoined()].filter(Boolean),prereqs:[]
        }))
    };
}
export function validInstallSnapshot(facman,now,reset) {
    const s=facman?.infiltration_eta;
    return s?.version===1&&s.reset===reset&&Number.isFinite(s.time)&&now>=s.time&&now-s.time<=120000&&
        Number.isFinite(s.priceMultiplier)&&s.priceMultiplier>=1&&Array.isArray(s.augs)&&Array.isArray(s.priorities)&&Array.isArray(s.nf)&&
        s.factions&&typeof s.factions==="object";
}

// An observed lower-conservatism passive estimate from net liquid wealth, not
// casino/infil rewards or a stock position being converted back into cash.
// Faction reputation is observed live; subtract the exact redeemed raid since
// the previous sample (the controller polls again between every pair of raids).
export function measureInstallIncome(previous,{time,reset,budget,reps,moneySources,telemetry}) {
    const next={time,reset,budget,reps,moneySources,rates:null};
    if(previous?.reset!==reset||!Number.isFinite(previous?.time))return {sample:next,rates:null};
    const dt=(time-previous.time)/1000;
    const complete=telemetry?.completed===1&&!telemetry.error&&telemetry.reward==="rep"&&
        telemetry.ended>previous.time&&telemetry.ended<=time&&positive(telemetry.rep)>0;
    const key=complete?String(telemetry.pid)+"/"+telemetry.ended:null;
    const seen=previous.seenRepRaids??[], redeemed=previous.redeemedRep??{};
    const fresh=key&&!seen.includes(key);
    const accumulated=fresh?{...redeemed,[telemetry.faction]:(redeemed[telemetry.faction]??0)+telemetry.rep}:redeemed;
    if(dt>=0&&dt<10)return {sample:fresh?{...previous,seenRepRaids:[...seen,key],redeemedRep:accumulated}:previous,rates:previous.rates};
    if(dt<0||dt>300)return {sample:next,rates:null};
    const source=sampleIncome(sampleIncome(null,previous.moneySources,previous.time).sample,moneySources,time);
    if(source.rate===null)return {sample:next,rates:null};
    const earnedInfil=positive((moneySources?.infiltration??0)-(previous.moneySources?.infiltration??0));
    const earnedCasino=positive((moneySources?.casino??0)-(previous.moneySources?.casino??0));
    const conservative=raw=>raw*.9; // forecast conservatively, revise after a raid
    const cash=conservative(Math.min(source.rate,positive(budget-previous.budget-earnedInfil-earnedCasino)/dt));
    const rep=Object.fromEntries(Object.entries(reps).map(([f,v])=>{
        const old=previous.reps?.[f];
        const delta=Number.isFinite(old)?v-old-positive(accumulated[f]):0;
        return [f,conservative(positive(delta)/dt)];
    }));
    const rates={cash,rep};
    next.rates=rates;
    return {sample:next,rates};
}

// One shared UI/market: only one cash or one faction reputation raid may occupy
// a second. Find the smallest feasible T by bisection. Donation shortfall (if a
// provider permits it) is converted to the game's real cash cost, not an
// invented rep-to-money valuation.
export function batchEta(batch,{budget,reps,passive,raidRates,allowRep=true}) {
    const passiveCash=positive(passive.cash), cashRate=positive(raidRates.cash);
    const needs=Object.entries(batch.repGoals);
    const feasible=t=>{
        let seconds=0,cost=batch.price+(batch.nfReserve??0);
        for(const [f,req] of needs)seconds+=rateTime(req-positive(reps[f])-positive(passive.rep?.[f])*t,allowRep&&batch.repRaidable?.[f]!==false?positive(raidRates.rep):0);
        for(const [f,req] of Object.entries(batch.donationGoals)){
            const atLeast=Math.max(positive(batch.repGoals[f]),positive(reps[f])+positive(passive.rep?.[f])*t);
            cost+=Math.max(0,req-atLeast)*batch.donationRates[f];
        }
        seconds+=rateTime(cost-budget-passiveCash*t,cashRate);
        return seconds<=t+1e-8;
    };
    if(feasible(0))return 0;
    let hi=1;
    while(hi<24*3600&&!feasible(hi))hi=Math.min(24*3600,hi*2);
    if(!feasible(hi))return Infinity;
    let lo=0;
    for(let i=0;i<34;i++){const mid=(lo+hi)/2;if(feasible(mid))hi=mid;else lo=mid;}
    return hi;
}

// Same most-expensive-first then bubble-prerequisites order as faction-manager.
// Current prices already include penalties for previous purchases this reset;
// the multiplier applies only to additional purchases in this proposed batch.
export function purchaseCost(records,multiplier) {
    const nf=records.filter(a=>a.name===NF).sort((a,b)=>a.level-b.level);
    const ordered=records.filter(a=>a.name!==NF).sort((a,b)=>b.price-a.price||
        b.required-a.required||a.name.localeCompare(b.name));
    let iterations=0;
    for(let i=0;i<ordered.length;i++){
        if(++iterations>ordered.length**2+1)return Infinity;
        const prereq=ordered[i].prereqs.find(p=>ordered.findIndex(x=>x.name===p)>i);
        if(prereq!==undefined){const at=ordered.findIndex(x=>x.name===prereq);ordered.splice(i,0,...ordered.splice(at,1));i--;}
    }
    // Same NF insertion as the ordinary manager: a block of ascending levels
    // directly above the cheaper trailing unique augs.
    let at=ordered.length;
    if(nf.length){while(at>0&&ordered[at-1].price<nf[0].price)at--;ordered.splice(at,0,...nf);}
    return sum(ordered.map((a,i)=>a.price*multiplier**i));
}

function pack(parts,multiplier,nfReserve=0) {
    const repGoals={},donationGoals={},donationRates={},repRaidable={};
    for(const a of parts) {
        const to=a.donate?donationGoals:repGoals;
        to[a.faction]=Math.max(to[a.faction]??0,a.required);
        if(a.donate)donationRates[a.faction]=a.donationRate;
        else repRaidable[a.faction]=!!a.raid;
    }
    return {records:parts,price:purchaseCost(parts,multiplier),nfReserve:parts.some(a=>a.name===NF)?nfReserve:0,repGoals,donationGoals,donationRates,repRaidable,
        unique:parts.filter(a=>a.name!==NF).length,count:parts.length};
}

function qualifies(batch,thresholds,queued,eta) {
    return batch.records.some(a=>thresholds.milestones.includes(a.name)) ||
        batch.unique+queued.unique>=thresholds.unique || batch.count+queued.total>=thresholds.total ||
        batch.count+queued.total>=thresholds.quick&&eta<thresholds.quickWindow;
}

// Bounded beam search: retain best candidates at each batch size. Branch on
// alternate joined providers and real donation eligibility; prerequisites
// must be in the same batch or already owned. NF is included only at levels
// the ordinary faction manager already judged affordable (no endless NF goal).
export function candidateBatches({augs,nf=[],owned,thresholds,queued,multiplier,context,priorities=[],nfReserve=0,beamWidth=16,poolLimit=40}) {
    const ownedSet=new Set(owned), byName=new Map(augs.map(a=>[a.name,a]));
    const all=[...augs,...nf].filter(a=>a.providers?.length&&Number.isFinite(a.price)&&a.price>=0&&Number.isFinite(a.required));
    const byId=new Map(all.map(a=>[a.id??a.name,a]));
    const idOf=a=>a.id??a.name;
    const evaluate=records=>{const batch=pack(records,multiplier,nfReserve);return {...batch,eta:batchEta(batch,context),
        priority:priorities.reduce((v,p,i)=>v+(records.some(a=>a.name===p)?(priorities.length-i)/Math.max(1,priorities.length):0),0)};};
    const compare=(a,b)=>a.eta-b.eta||b.priority-a.priority||a.price-b.price;
    const extend=(records,aug)=>{
        const id=idOf(aug);
        if(records.some(a=>idOf(a)===id))return [];
        if(aug.prereqs.some(p=>!ownedSet.has(p)&&!records.some(a=>a.name===p)))return [];
        if(aug.name===NF&&aug.level>0&&!records.some(a=>a.name===NF&&a.level===aug.level-1))return [];
        const variants=aug.providers.flatMap(p=>{
            if(!Number.isFinite(context.reps[p.faction]))return [];
            const alreadyReady=context.reps[p.faction]>=aug.required;
            const canWork=p.work||alreadyReady||positive(context.passive.rep?.[p.faction])>0;
            const list=[];
            if(canWork||context.allowRep&&p.raid)list.push({...aug,faction:p.faction,donate:false,raid:!!p.raid});
            if(!alreadyReady&&p.donationRate>0)list.push({...aug,faction:p.faction,donate:true,donationRate:p.donationRate});
            return list;
        });
        return variants.map(a=>evaluate([...records,a])).filter(a=>Number.isFinite(a.eta)).sort(compare).slice(0,3);
    };
    // Seed pool with immediately reachable or preferred goals; retain
    // dependency chains and high-overlap factions so batching isn't restricted
    // to the cheapest single augmentation in isolation.
    const singles=all.flatMap(a=>extend([],a)).sort(compare);
    const chosen=new Set([...new Set(singles.map(b=>idOf(b.records[0])))].slice(0,poolLimit));
    for(const a of all)if(priorities.includes(a.name)||thresholds.milestones.includes(a.name)||a.name===NF||a.prereqs.length)chosen.add(idOf(a));
    const dependencies=[...chosen].flatMap(id=>byId.get(id)?.prereqs??[]);
    for(let i=0;i<dependencies.length;i++){const p=dependencies[i],a=byName.get(p);if(a&&!chosen.has(p)){chosen.add(p);dependencies.push(...a.prereqs);}}
    const pool=all.filter(a=>chosen.has(idOf(a)));
    const maxCount=Math.min(24,Math.max(1,thresholds.unique-queued.unique,thresholds.total-queued.total,thresholds.quick-queued.total,
        ...all.filter(a=>thresholds.milestones.includes(a.name)).map(a=>a.prereqs.length+1)));
    const finalists=[];
    let beam=[evaluate([])];
    for(let depth=1;depth<=maxCount&&beam.length;depth++){
        const best=new Map();
        for(const b of beam)for(const a of pool)for(const next of extend(b.records,a)){
            const key=next.records.map(r=>idOf(r)+"@"+r.faction+(r.donate?"$":"")).sort().join("|");
            const old=best.get(key);if(!old||compare(next,old)<0)best.set(key,next);
        }
        const ranked=[...best.values()].sort(compare);
        for(const b of ranked)if(qualifies(b,thresholds,queued,b.eta))finalists.push(b);
        beam=ranked.slice(0,beamWidth);
        if(finalists.length>300)break;
    }
    // A configured milestone may have a long dependency chain whose early
    // pieces don't survive the ordinary low-ETA beam. Evaluate that closure
    // directly as well, excluding missing/unjoined prerequisites.
    function chain(a,visiting=new Set()){
        if(!a||visiting.has(a.name))return null;
        const seen=new Set(visiting).add(a.name),parts=[];
        for(const p of a.prereqs)if(!ownedSet.has(p)){
            const branch=chain(byName.get(p),seen);if(!branch)return null;
            parts.push(...branch);
        }
        return [...new Map([...parts,a].map(r=>[idOf(r),r])).values()];
    }
    for(const a of all.filter(a=>thresholds.milestones.includes(a.name))){
        const list=chain(a);if(!list)continue;
        let states=[evaluate([])];
        for(const x of list)states=states.flatMap(b=>extend(b.records,x)).sort(compare).slice(0,beamWidth);
        finalists.push(...states.filter(b=>qualifies(b,thresholds,queued,b.eta)));
    }
    // Priority is a tie-break within a 10% ETA window, not a reason to block a
    // much faster valid install indefinitely. A ready batch always wins.
    const min=Math.min(...finalists.map(b=>b.eta));
    const preferred=finalists.filter(b=>b.eta<=min*1.1+3).sort((a,b)=>b.priority-a.priority||compare(a,b));
    const diverse=new Map();
    for(const b of [...preferred,...finalists.sort(compare)]){
        const key=b.records.map(a=>idOf(a)).sort().join("|");
        if(!diverse.has(key))diverse.set(key,b);
        if(diverse.size>=12)break;
    }
    return [...diverse.values()];
}

// Companies modeled once per evaluation; one shared demand accumulator for
// cash and reputation. A company's next discrete reward is evaluated using
// current demand, travel and recovery time rather than raw gross rewards.
export const raidCompanyKey=(city,name,reward)=>city+"|"+name+"|"+reward;
// Failures of the minigame are independent of cash versus rep redemption.
export const gameplayRaidFailure=reason=>/missed guard distraction window|game recorded a failure|infiltration closed before victory; hospitalized|stage stalled/i.test(String(reason??""));
export const companySpecificRaidFailure=reason=>gameplayRaidFailure(reason)||/current market demand is too low|current infiltration reward is below|start not available: difficulty|live late-floor difficulty exceeds safe limit|game recorded a failure|cannot open the selected company infiltration|company infiltration did not open after verified selection|navigation did not converge/i.test(String(reason??""));
// Worker failures are tied to the exact selected company, not a stale preview.
// Exponential, capped respite encourages a different company or ordinary work.
export function markRejectedCompany(rejected,city,name,reward,now,reason) {
    const key=raidCompanyKey(city,name,reward),old=rejected.get(key);
    const streak=old&&now-old.last<60*60000?old.streak+1:1;
    const value={city,name,reward,last:now,streak,until:now+Math.min(30,5*2**(streak-1))*60000,reason};
    rejected.set(key,value);
    return value;
}
export function companyRejected(rejected,city,name,reward,now) {
    return (rejected?.get(raidCompanyKey(city,name,reward))?.until??0)>now;
}
export function raidChoices({player,marketFloors,repMultiplier,moneyMultiplier,stayInCity=false,rejected=null,now=0,maxFloors=15,damageMultiplier=1}) {
    const result={rep:[],money:[],blocked:[]};
    for(const city of Object.keys(CITY)){
        if(stayInCity&&city!==player.city)continue;
        const travelCost=city===player.city?0:200000;
        if(travelCost&&player.money<1e6)continue;
        for(const [mode,multiplier] of [["rep",repMultiplier],["money",moneyMultiplier]]){
            if(!(multiplier>0))continue;
            for(const target of candidates({city,skills:player.skills,multiplier,mode,maxFloors,navigationSeconds:travelCost?6:3})){
                const safety=raidSafety(player,target,{damageMultiplier});
                if(!safety.safe){
                    if(!result.blocked.some(x=>x.city===city&&x.company===target.name))
                        result.blocked.push({city,company:target.name,floors:target.floors,...safety});
                    continue;
                }
                if(!target.optimal||companyRejected(rejected,city,target.name,mode,now))continue;
                result[mode].push({city,travelCost,target:{...target,safety},rate:target.optimal.rate});
            }
        }
    }
    return result;
}

function gapMoney(b,context){
    const donationCost=sum(Object.entries(b.donationGoals).map(([f,req])=>Math.max(0,req-Math.max(positive(b.repGoals[f]),positive(context.reps[f])))*b.donationRates[f]));
    return Math.max(0,b.price+(b.nfReserve??0)+donationCost-context.budget);
}

// Compare wait, any possible cash raid and every distinct reputation target
// via discrete first-raid lookahead and a continuation ETA. Never raid a
// resource already sufficient; stop if waiting alone is essentially as fast.
export function chooseInstallAction({batches,context,raids,marketFloors,maxRaidSeconds=75,thresholds,queued}) {
    const evaluated=[];
    for(const b of batches){
        const idleEta=batchEta(b,{...context,raidRates:{cash:0,rep:0}});
        if(idleEta===0)return {action:"ready",batch:b,eta:0,passiveEta:0};
        const choices=[];
        const consider=(mode,faction)=>{
            const deficit=mode==="money"?gapMoney(b,context):Math.max(0,(b.repGoals[faction]??0)-positive(context.reps[faction]));
            if(deficit<=0)return;
            for(const c of raids[mode]){
                const wait=marketWait(marketFloors,c.target.optimal.targetFloors);
                const elapsed=wait+c.target.duration;
                if(!Number.isFinite(elapsed)||elapsed>maxRaidSeconds)continue;
                const startFloors=decayedFloors(marketFloors,wait);
                const demand=demandFromFloors(startFloors);
                const expected=c.target.gross*demand;
                if(!(expected>0))continue;
                const futureReps=Object.fromEntries(Object.entries(context.reps).map(([f,v])=>[f,v+positive(context.passive.rep?.[f])*elapsed]));
                if(mode==="rep")futureReps[faction]+=expected;
                const future={...context,reps:futureReps,budget:context.budget-c.travelCost+positive(context.passive.cash)*elapsed+(mode==="money"?expected:0)};
                const tail=batchEta(b,future);
                const eta=elapsed+tail;
                if(!qualifies(b,thresholds,queued,eta))continue;
                // The following raid shares the changed market, regardless of
                // reward. Charge a conservative recovery delay only when more
                // raids are actually needed; passive work continues during it.
                const postFloors=decayedFloors(startFloors+c.target.floors,c.target.duration);
                const nextWait=Math.min(...[...raids.money,...raids.rep].map(x=>marketWait(postFloors,x.target.optimal.targetFloors)));
                const passiveTail=batchEta(b,{...future,raidRates:{cash:0,rep:0}});
                let adjusted=eta;
                if(Number.isFinite(nextWait)&&nextWait>0&&tail+1<passiveTail){
                    const later={...future,budget:future.budget+positive(context.passive.cash)*nextWait,
                        reps:Object.fromEntries(Object.entries(future.reps).map(([f,v])=>[f,v+positive(context.passive.rep?.[f])*nextWait]))};
                    adjusted=elapsed+Math.min(passiveTail,nextWait+batchEta(b,later));
                }
                choices.push({action:wait>.01?"wait":mode,mode,faction,eta:adjusted,passiveEta:idleEta,batch:b,deficit,
                    plan:{action:wait>.01?"wait":"run",target:c.target,city:c.city,travelCost:c.travelCost,wait,expected,score:expected/elapsed}});
            }
        };
        consider("money",null);
        if(context.allowRep)for(const f of Object.keys(b.repGoals))if(b.repRaidable?.[f]!==false)consider("rep",f);
        choices.sort((a,c)=>a.eta-c.eta||a.plan.wait-c.plan.wait);
        const best=choices[0];
        // Don't perpetually micromanage a gain too small to pay the worker and
        // UI transition overhead. Wait if natural completion is within 5s or 5%.
        if(best&&best.eta+Math.max(5,best.eta*.05)<idleEta)evaluated.push(best);
        else if(Number.isFinite(idleEta)&&qualifies(b,thresholds,queued,idleEta))evaluated.push({action:"wait",eta:idleEta,passiveEta:idleEta,batch:b});
    }
    const min=Math.min(...evaluated.map(c=>c.eta));
    return evaluated.filter(c=>c.eta<=min*1.1+3).sort((a,b)=>b.batch.priority-a.batch.priority||a.eta-b.eta)[0]??{action:"wait",reason:"no feasible worthwhile batch at current market/stats"};
}

export function planNextInstall({augs,nf,owned,thresholds,queued,multiplier,priorities,nfReserve=0,budget,reps,passive,allowRep,raids,marketFloors}){
    if(!passive)return {action:"wait",reason:"collecting passive income and reputation sample"};
    const raidRates={cash:Math.max(0,...raids.money.map(r=>r.rate)),rep:Math.max(0,...raids.rep.map(r=>r.rate))};
    const context={budget,reps,passive,allowRep,raidRates};
    const batches=candidateBatches({augs,nf,owned,thresholds,queued,multiplier,context,priorities,nfReserve});
    if(!batches.length)return {action:"wait",reason:"no reachable worthwhile batch from joined factions"};
    return chooseInstallAction({batches,context,raids,marketFloors,thresholds,queued});
}

// Compare a blocked higher-yield company against the current safe raid for
// the same immediate resource. Include actual measured training time and
// passive earnings; merely earning a stat increase is not sufficient.
export function forecastTraining({player,decision,rates,passive,damageMultiplier=1,repMultiplier,moneyMultiplier,stayInCity=false}){
    if(!decision?.plan||!["rep","money"].includes(decision.mode))return null;
    const mode=decision.mode,remaining=decision.deficit,base=decision.plan.target.optimal.rate;
    if(!(remaining>0&&base>0))return null;
    const passiveRate=mode==="money"?positive(passive.cash):positive(passive.rep?.[decision.faction]);
    const baselineTime=remaining/(base+passiveRate),out=[];
    // This is a conservative single-resource comparison, not a second
    // full batch search. Don't delay if another bottleneck dominates.
    if(Number.isFinite(decision.eta)&&baselineTime<decision.eta*.6)return null;
    for(const city of Object.keys(CITY)){
        if(stayInCity&&city!==player.city||city!==player.city&&player.money<1e6)continue;
        // Include locked targets for forecasting; do not make them eligible.
        for(const [name,security,floors] of CITY[city]){
            if(floors>15)continue;
            const safety=raidSafety(player,{security,floors},{damageMultiplier});
            if(safety.safe)continue;
            const training=trainingSeconds(safety,rates);
            if(training===null||training<=0||training>60)continue;
            if(safety.hp!==null&&safety.hp<safety.maxHP)continue; // first recover current health
            // Project the exact aggregate skill threshold as a single skill
            // increase; reward is independent of which stat grants it.
            const projected={...player,skills:{...player.skills,defense:(player.skills.defense??0)+safety.statGap},
                hp:{current:Math.max(safety.hp??0,safety.requiredHP),max:Math.max(safety.maxHP??0,safety.requiredHP)}};
            const t=candidates({city,skills:projected.skills,multiplier:mode==="money"?moneyMultiplier:repMultiplier,
                mode,maxFloors:15,navigationSeconds:city===player.city?3:6}).find(x=>x.name===name);
            if(!t?.optimal||t.optimal.rate<=base)continue;
            const projectedTime=training+Math.max(0,remaining-passiveRate*training)/(t.optimal.rate+passiveRate);
            if(projectedTime+Math.max(10,baselineTime*.15)<baselineTime)out.push({city,name,training,baselineTime,projectedTime,safety});
        }
    }
    return out.sort((a,b)=>a.projectedTime-b.projectedTime)[0]??null;
}
