import {Player} from "../../src/Player";
import {CityName,LocationName,AugmentationName,FactionName,PositionType} from "../../src/Enums";
import {LocationsMetadata} from "../../src/Locations/data/LocationsMetadata";
import {currentNodeMults} from "../../src/BitNode/BitNodeMultipliers";
import {calculateDifficulty,calculateReward,decreaseMarketDemandMultiplier,calculateMarketDemandMultiplier} from "../../src/Infiltration/formulas/game";
import {calculateSellInformationCashReward,calculateInfiltratorsRepReward} from "../../src/Infiltration/formulas/victory";
import {inviteToFaction} from "../../src/Faction/FactionHelpers";
import {Factions} from "../../src/Faction/Factions";
import {StockMarket} from "../../src/StockMarket/StockMarket";
import {Stock} from "../../src/StockMarket/Stock";
import {getSellTransactionGain} from "../../src/StockMarket/StockMarketHelpers";
import {workerScripts} from "../../src/Netscript/WorkerScripts";
import {killWorkerScript} from "../../src/Netscript/killWorkerScript";
import {GetServerOrThrow} from "../../src/Server/AllServers";
import {DarknetServer} from "../../src/Server/DarknetServer";
import {TextFilePath} from "../../src/Paths/TextFilePath";
import {casinoDecision,remainingCasino,validatedDelays,epochKey} from "./UiCashModelPolicy.js";

const leasePath="Temp/infiltration-ui-lease.txt" as TextFilePath;
const telemetryPath="Temp/infiltration-last.json" as TextFilePath;
const names={casino:"casino.js",infiltration:"Infil/direct-infil.js"};
const arg=(args:any[],key:string)=>{const i=args.indexOf(key);return i<0?undefined:args[i+1];};
const cleanName=(n:string)=>n.replace(/^\//,"");
export function modeledUiSource(source:string,kind:"casino"|"infiltration"){
    const anchor="export async function main(ns) {";
    if(source.split(anchor).length!==2)throw Error("UI worker source anchor changed "+kind);
    // Keep original implementation reachable to native static RAM analysis,
    // never execute it during the selected modeled UI lane.
    return source.replace(anchor,"async function originalUiMain(ns) {")+`
export async function main(ns) {
    if(ns.args.length<0)return originalUiMain(ns);
    const start=__bbUiCash("${kind}","start",ns.pid,ns.args);
    if(!start.ok)return;
    await ns.sleep(start.delayMs);
    const completed=__bbUiCash("${kind}","finish",ns.pid,start.token);
    ${kind==="casino"?`if(completed.restart){const pid=ns.run(completed.restart,1);__bbUiCash("casino","restart",ns.pid,pid);}`:""}
}
`;
}
export function createUiCashModel(emit:(v:any)=>void,env=process.env){
    const delay=validatedDelays(env);
    const active=new Map<number,any>(),attempted=new Set<string>(),paid=new Set<string>();
    let token=0;
    const epoch=()=>epochKey(Player.lastNodeReset,Player.lastAugReset);
    const home=()=>GetServerOrThrow("home");
    const log=(kind:string,event:string,fields:any={})=>emit({kind,event,at:Date.now(),node:Player.bitNodeN,nodeReset:Player.lastNodeReset,augReset:Player.lastAugReset,...fields});
    function getLease(){
        try {
            const v=JSON.parse(home().textFiles.get(leasePath)?.text??"null");
            return v&&v.until>Date.now()&&v.until<=Date.now()+120000&&workerScripts.has(v.pid)?v:null;
        }catch{return null;}
    }
    function clearLease(pid:number){
        try{if(JSON.parse(home().textFiles.get(leasePath)?.text??"null")?.pid===pid)home().writeToTextFile(leasePath,"");}catch{}
    }
    function stockValue(){
        if(!Player.hasTixApiAccess)return 0;
        return Object.values(StockMarket).filter((v):v is Stock=>v instanceof Stock).reduce((v,s)=>v+(getSellTransactionGain(s,s.playerShares,PositionType.Long)??0)+(getSellTransactionGain(s,s.playerShortShares,PositionType.Short)??0),0);
    }
    const decision=()=>casinoDecision({node:Player.bitNodeN,city:Player.city,cash:Player.money,stockValue:stockValue(),
        elapsedMs:Date.now()-Player.lastAugReset,casino:Player.getCasinoWinnings(),starter:Player.hasAugmentation(AugmentationName.CashRootStarterKit,true)?1e6:0});
    function deny(kind:string,pid:number,reason:string){
        log(kind,"denied",{pid,reason});return {ok:false,reason};
    }
    function cleanup(pid:number){
        // Mirrors the actual casino --kill-all-scripts/cleanup when Temp exists.
        const h=home(),temporary=[...h.scripts.keys(),...h.textFiles.keys()].filter(v=>cleanName(v).startsWith("Temp/"));
        if(!temporary.length)return {killed:0,removed:0,tempRemoved:0};
        // ns.scan excludes DarknetServer; mimic original scanAllServers BFS.
        const seen=new Set<string>(["home"]),network=[h];
        for(const server of network)for(const neighbor of server.serversOnNetwork){
            if(seen.has(neighbor))continue;
            const v=GetServerOrThrow(neighbor);
            if(v instanceof DarknetServer)continue;
            seen.add(neighbor);network.push(v);
        }
        let killed=0,removed=0,tempRemoved=0;
        for(const ws of [...workerScripts.values()])if(ws.pid!==pid&&seen.has(ws.hostname)){killWorkerScript(ws);killed++;}
        for(const server of network)if(server.hostname!=="home"){
            for(const name of [...server.scripts.keys(),...server.textFiles.keys(),...server.programs,...server.messages,...server.contracts.map(v=>v.fn)]){
                if(server.removeFile(name as any).res)removed++;
            }
        }
        for(const name of temporary)if(h.removeFile(name).res)tempRemoved++;
        return {killed,removed,tempRemoved};
    }
    function invoke(kind:"casino"|"infiltration",action:string,pid:number,payload:any):any{
        const ws=workerScripts.get(pid);
        if(!ws||cleanName(ws.name)!==names[kind]||ws.hostname!=="home")throw Error("model bridge called by wrong worker");
        if(action==="restart"){
            const record=active.get(pid);if(!record||record.kind!=="casino"||!record.finished||record.worker!==ws||record.epoch!==epoch())throw Error("invalid model restart");
            const restarted=workerScripts.get(payload);
            log(kind,"restart",{pid,restartedPid:payload,restartedName:restarted?.name??null});
            if(!restarted||cleanName(restarted.name)!=="autopilot.js")throw Error("modeled casino failed native autopilot restart");
            return {};
        }
        if(action==="start"){
            const args=payload as any[];
            // Refuse repeated or overlapping model sessions, and never take over another live lease.
            const key=epoch(),claim=getLease();
            for(const [p,v] of active){if(!v.finished&&(v.epoch!==key||workerScripts.get(p)!==v.worker)){v.finished=true;log(v.kind,"cancelled-stale",{pid:p,token:v.token,priorEpoch:v.epoch});}}
            if(claim&&claim.pid!==pid)return deny(kind,pid,"other-ui-lease");
            for(const [p,v] of active)if(v.epoch===key&&!v.finished&&workerScripts.get(p)===v.worker)return deny(kind,pid,"active-model-session");
            const d=decision(),base={kind,pid,worker:ws,epoch:key,token:++token,started:Date.now(),finished:false};
            if(kind==="infiltration"){
                if(Player.bitNodeN===8||currentNodeMults.InfiltrationMoney<=0||d.reason!=="seed"||Date.now()-Player.lastAugReset>900000||Player.currentWork||attempted.has(key))return deny(kind,pid,"seed-not-eligible");
                if(!args.includes("--bootstrap")||!args.includes("--start")||arg(args,"--reward")!=="money"||Number(arg(args,"--runs"))!==1)return deny(kind,pid,"only-bootstrap-cash-supported");
                const company=arg(args,"--company");
                const target=LocationsMetadata.find(x=>x.name===company&&x.city===Player.city)?.infiltrationData;
                if(!target)return deny(kind,pid,"no-native-local-company");
                const security=target.startingSecurityLevel,floors=target.maxClearanceLevel,difficulty=calculateDifficulty(security);
                const damage=3*security*(Player.hasAugmentation(AugmentationName.WKSharmonizer,true)?.5:1);
                if(difficulty+floors/50>3.5||difficulty>=3.5||floors>15||Player.hp.current<=damage)return deny(kind,pid,"unsafe-native-company");
                const reward=calculateSellInformationCashReward(calculateReward(security),floors,security,Date.now());
                if(!(reward>=Math.max(d.goal-Player.money,Number(arg(args,"--min-cash"))||0)))return deny(kind,pid,"native-reward-insufficient");
                const delayMs=delay.infilSetupMs+floors*delay.infilFloorMs;
                if(delayMs>90000)return deny(kind,pid,"outside-bootstrap-timeout");
                attempted.add(key);active.set(pid,{...base,delayMs,company,security,floors,difficulty,reward,city:Player.city});
                home().writeToTextFile(leasePath,JSON.stringify({pid,until:Date.now()+delayMs+1000,manual:false,mode:"modeled-bootstrap"}));
                log(kind,"start",{pid,token:base.token,delayMs,cash:Player.money,goal:d.goal,company,security,floors,difficulty,marketDemand:calculateMarketDemandMultiplier(Date.now()),reward,assumedSuccess:delay.success});
                return {ok:true,token:base.token,delayMs};
            }
            if(!args.includes("--kill-all-scripts")||arg(args,"--on-completion-script")!=="autopilot.js")return deny(kind,pid,"unsupported-casino-args");
            if(d.reason!=="eligible"||paid.has(key))return deny(kind,pid,d.reason==="eligible"?"already-paid":d.reason);
            const before=Player.money,oldCity=Player.city;
            if(Player.city!==CityName.Aevum&&!Player.travel(CityName.Aevum))return deny(kind,pid,"native-travel-failed");
            if(Player.money<100000)throw Error("native travel consumed seed");
            Player.location=LocationName.AevumCasino;
            if(Player.currentWork)Player.finishWork(true);
            const interrupted=cleanup(pid);
            active.set(pid,{...base,delayMs:delay.casinoMs,city:Player.city});
            log(kind,"start",{pid,token:base.token,delayMs:delay.casinoMs,cashBefore:before,cashAfterTravel:Player.money,oldCity,city:Player.city,travelCost:before-Player.money,casinoBefore:Player.getCasinoWinnings(),...interrupted});
            return {ok:true,token:base.token,delayMs:delay.casinoMs};
        }
        const record=active.get(pid);
        if(action!=="finish"||!record||record.kind!==kind||record.worker!==ws||record.token!==payload||record.finished||record.epoch!==epoch()||Date.now()<record.started+record.delayMs){
            log(kind,"stale-finish",{pid,token:payload});return {ok:false};
        }
        record.finished=true;
        if(kind==="infiltration"){
            clearLease(pid);
            const cashBefore=Player.money,sourceBefore=Player.moneySourceA.infiltration,sourceNodeBefore=Player.moneySourceB.infiltration;
            const success=delay.success&&!Player.currentWork&&Player.city===record.city;
            if(success){
                Player.gainMoney(record.reward,"infiltration");
                const soa=Factions[FactionName.ShadowsOfAnarchy];
                const member=Player.factions.includes(FactionName.ShadowsOfAnarchy);
                inviteToFaction(soa);
                if(member)soa.playerReputation+=calculateInfiltratorsRepReward(soa,record.floors,record.security,record.started);
                decreaseMarketDemandMultiplier(record.started,record.floors);
            }
            home().writeToTextFile(telemetryPath,JSON.stringify({pid,company:record.company,reward:"money",completed:+success,successes:success?record.floors:0,ended:Date.now(),error:success?null:"modeled failure or occupied player",modeled:true}));
            log(kind,"finish",{pid,token:payload,success,payout:success?record.reward:0,cashBefore,cashAfter:Player.money,sourceBefore,sourceAfter:Player.moneySourceA.infiltration,sourceNodeBefore,sourceNodeAfter:Player.moneySourceB.infiltration});
            return {ok:success};
        }
        const sourceBefore=Player.getCasinoWinnings(),sourceNodeBefore=Player.moneySourceB.casino,cashBefore=Player.money;
        if(paid.has(record.epoch)||Player.city!==CityName.Aevum) return deny(kind,pid,"stale-or-city-changed");
        const payout=remainingCasino(sourceBefore);
        paid.add(record.epoch);
        if(payout>0)Player.gainMoney(payout,"casino");
        log(kind,"finish",{pid,token:payload,payout,sourceBefore,sourceAfter:Player.getCasinoWinnings(),sourceNodeBefore,sourceNodeAfter:Player.moneySourceB.casino,cashBefore,cashAfter:Player.money});
        return {ok:true,restart:"autopilot.js"};
    }
    return {invoke,delay};
}
