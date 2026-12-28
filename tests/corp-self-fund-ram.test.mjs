import assert from 'node:assert/strict';
import {profile,funding,price} from '../corp/economics.js';
import {startupFundingRoom,attachFundingRoom,fundedStartupAllowed,reserveGap} from '../corp/ram-policy.js';
const required=500,home=32768,base={cash:500e9,protectedCash:8e9,income:0,eligible:true,mode:'self',horizon:86400};
const now=100000;
const ready=(free,overrides={},h=home)=>{
    const room=startupFundingRoom(required,h,free);
    return attachFundingRoom(funding(profile(2),{...base,...overrides,ram:room.capacity}),room,now,price+base.protectedCash);
};
const allowed=(plan,extra={})=>fundedStartupAllowed(plan,{now,cash:base.cash,reserve:price+base.protectedCash,mode:'self',...extra});
const old=funding(profile(2),{...base,ram:false});
assert.equal(old.launch,false);
assert.equal(old.reserve,0);
// Synthetic fully funded 32TiB home, only 64GiB transiently free.
const pending=ready(64);
assert.equal(pending.fundingReady,true);
assert.equal(pending.waitingRam,true);
assert.equal(pending.launch,false);
assert.equal(pending.reserve,price);
assert.equal(pending.ramCapacity,true);
assert.equal(allowed(pending),true);
assert.equal(reserveGap(required,0,home),required);
const afterDrain=ready(required);
assert.equal(afterDrain.fundingReady,true);
assert.equal(afterDrain.waitingRam,false);
assert.equal(afterDrain.launch,true);
assert.equal(allowed(afterDrain),true);
assert.equal(reserveGap(required,100,home),400);
// Stage already uses its RAM; funding stays valid even when another startup
// window is no longer free. The actual launch guard stays false.
const founding=ready(100);
assert.equal(founding.fundingReady,true);
assert.equal(founding.launch,false);
assert.equal(allowed(founding),true);
// Do not starve early home, ignore stale/future approval, or override
// aug/Daedalus/casino/disabled mode or insufficient liquid cash.
for(const [p,extra] of [
    [ready(64,{},256),{}], [ready(64,{cash:100e9}),{}],
    [ready(64,{eligible:false}),{}], [ready(64,{blocked:true}),{}],
    [ready(64,{mode:'off'}),{}], [pending,{blocked:true}],
    [pending,{reserve:1e12}], [pending,{cash:100e9}],
    [pending,{now:now+60001}], [pending,{now:now-1}], [pending,{mode:'off'}]
]) assert.equal(allowed(p,extra),false);
const automatic=ready(64,{mode:'auto'});
assert.equal(automatic.fundingReady,false);
assert.equal(automatic.launch,false);
assert.equal(automatic.reason,'no projected advantage within window');
const seed=attachFundingRoom(funding(profile(3),{cash:0,ram:true}),{capacity:true,ready:false},now,0);
assert.equal(seed.seed,true);assert.equal(fundedStartupAllowed(seed,{now,cash:0}),false);
console.log('CORP_SELF_FUND_RAM: funded intent reserves 500 GiB, then admits after drain; capacity, reserves, stale plan, automatic forecast and seed guards passed.');
