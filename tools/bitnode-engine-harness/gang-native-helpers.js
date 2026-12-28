import {formatMoney,formatDuration,formatNumberShort} from './real-helpers.js';
export {formatMoney,formatDuration,formatNumberShort};
export function log(ns,msg){ns.print(msg)}
export function getConfiguration(ns,schema){const opt=Object.fromEntries(schema); return {...opt,...JSON.parse(process.env.GANG_OPTIONS||'{}')}}
export async function instanceCount(){return 1}
export async function getActiveSourceFiles(ns){return Object.fromEntries([...ns.getResetInfo().ownedSF].concat([[ns.getResetInfo().currentNode,3]]))}
export async function tryGetBitNodeMultipliers(ns){return ns.getBitNodeMultipliers()}
function scoped(ns,args){return new Proxy(ns,{get(t,k){return k==='args'?args??[]:Reflect.get(t,k)}})}
export async function getNsDataThroughFile(ns,expr,_file,args){const v=JSON.parse(JSON.stringify(Function('ns','return ('+expr+')')(scoped(ns,args)))); if(Number(process.env.GANG_HELPER_LATENCY_MS||0)>0)await ns.sleep(Number(process.env.GANG_HELPER_LATENCY_MS));return v}
export async function runCommand(ns,expr,_file,args){Function('ns',expr)(scoped(ns,args));if(Number(process.env.GANG_HELPER_LATENCY_MS||0)>0)await ns.sleep(Number(process.env.GANG_HELPER_LATENCY_MS));return 1}
