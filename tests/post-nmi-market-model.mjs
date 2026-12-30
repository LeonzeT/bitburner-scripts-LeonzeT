import assert from "node:assert/strict";
import { candidates, chooseAdaptivePlan, optimalPeriod, steadyRate, demandFromFloors, decayedFloors, marketWait } from "../Infil/adaptive-policy.js";
const mkSkills=v=>({strength:v,defense:v,dexterity:v,agility:v,charisma:v,intelligence:0});
function simulate(target,horizon,policy) {
    let now=0,stamp=0,acc=0,total=0,runs=0,active=0,minDemand=1;
    while(true){
        acc=decayedFloors(acc,now-stamp);stamp=now;
        if(policy==="market") {const wait=marketWait(acc,target.optimal.targetFloors); now+=wait;acc=decayedFloors(acc,wait);stamp=now;}
        if(now+target.duration>horizon)break;
        const demand=demandFromFloors(acc);
        total+=target.gross*demand;minDemand=Math.min(minDemand,demand);
        // Official market charge is stamped at START of successful infiltration.
        acc+=target.floors;stamp=now;now+=target.duration;runs++;active+=target.duration;
    }
    return {total,runs,active,minDemand};
}
const scenarios=[];let wins=0,ties=0,losses=0;
for(const city of ["Sector-12","Aevum","Ishima","New Tokyo","Volhaven","Chongqing"])for(const skill of [1,100,500,1500,3000])
    for(const duration of [1.5,2.5,4]) {
        for(const target of candidates({city,skills:mkSkills(skill),multiplier:1,secondsPerFloor:duration,maxFloors:50})){
            assert.ok(target.optimal.rate+1e-8>=steadyRate(target.gross,target.floors,target.duration));
            const spam=simulate(target,3600,"spam"),market=simulate(target,3600,"market");
            if(market.total>spam.total+1)wins++;else if(market.total<spam.total-1)losses++;else ties++;
            scenarios.push({city,skill,secondsPerFloor:duration,target:target.name,floors:target.floors,duration:target.duration,
                period:target.optimal.period,minimumDemand:target.optimal.minimumActualDemand,
                spam:spam.total,market:market.total,spamActive:spam.active,marketActive:market.active});
        }
    }
const fmt=(x)=>x.toFixed(2);
console.log("Cases:",scenarios.length,{wins,ties,losses});
for(const key of [["Joe's Guns",1,1.5],["Joe's Guns",1,2.5],["Alpha Enterprises",500,1.5],["NWO",3000,1.5],["NWO",3000,2.5]]){
    const row=scenarios.find(x=>x.target===key[0]&&x.skill===key[1]&&x.secondsPerFloor===key[2]);
    console.log(JSON.stringify(row));
}
const cases=candidates({city:"Sector-12",skills:mkSkills(1),multiplier:3});
assert.equal(chooseAdaptivePlan({targets:cases,marketFloors:0,currentWork:null,incomeRate:1000}).action,"run");
assert.equal(chooseAdaptivePlan({targets:cases,marketFloors:0,currentWork:{type:"FACTION"},incomeRate:1000}).action,"defer");
assert.equal(chooseAdaptivePlan({targets:cases,marketFloors:0,currentWork:null,uiBusy:true,incomeRate:1000}).action,"defer");
assert.equal(chooseAdaptivePlan({targets:cases,marketFloors:100,currentWork:null,incomeRate:1000}).action,"wait");
assert.equal(chooseAdaptivePlan({targets:cases,marketFloors:0,currentWork:null,incomeRate:1e10}).action,"defer");
assert.equal(chooseAdaptivePlan({targets:cases,marketFloors:0,currentWork:null,idleSeconds:1,incomeRate:1000}).action,"defer");
console.log("Idle and market guards passed");
// Test deviation from optimum across periods around the numerical optimum.
for(const n of [5,10,15,25,50])for(const duration of [5,10,20,60,120]){
    const p=optimalPeriod(1,n,duration);
    for(const t of [duration,p.period*.99,p.period*1.01,300])if(t>=duration)
        assert.ok(p.rate+1e-6>=steadyRate(1,n,t));
}
