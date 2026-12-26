import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import assert from 'node:assert/strict';
import { nextAction, findState, runSession, main, watchGuardWindow } from '../Infil/direct-infil.js';
const sourceFiles = ['Backward','Bracket','Bribe','CheatCode','Cyberpunk2077','Minesweeper','Slash','WireCutting'];
const arrows = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
const KEY = { SPACE:' ', UP_ARROW:'ArrowUp', DOWN_ARROW:'ArrowDown', LEFT_ARROW:'ArrowLeft', RIGHT_ARROW:'ArrowRight',
 W:'w', A:'a', S:'s', D:'d', OPEN_BRACKET:'[', CLOSE_BRACKET:']', OPEN_PARENTHESIS:'(', CLOSE_PARENTHESIS:')',
 OPEN_BRACE:'{', CLOSE_BRACE:'}', LESS_THAN:'<', GREATER_THAN:'>', BACKSPACE:'Backspace' };
let augment = false;
const deps = {
  KEY, Player:{hasAugmentation:()=>augment}, AugmentationName:{}, shuffle:(a)=>{ for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a; },
  interpolate:(options,d)=>({...options[Object.keys(options)[d]]}),
  randomInRange:(min,max)=>Math.floor(min+Math.random()*(max-min+1)),
  getArrow:e=>arrows[e.key], upArrowSymbol:'↑',downArrowSymbol:'↓',leftArrowSymbol:'←',rightArrowSymbol:'→',
  isPositiveInteger:i=>Number.isInteger(i)&&i>0,
};
function loadModel(name) {
  const ext = name === 'WireCutting' ? '.tsx' : '.ts';
  const modelPath = name + ext;
  const url = 'https://raw.githubusercontent.com/bitburner-official/bitburner-src/5b36fe243bf74d3b667a9224f3a8579e61b24f28/src/Infiltration/model/' + name + 'Model' + ext;
  let src = process.env.BB_MODEL_DIR ? readFileSync(join(process.env.BB_MODEL_DIR,modelPath),'utf8') : execFileSync('curl',['--fail','--silent','--show-error','--location','--max-time','20',url],{encoding:'utf8'});
  // Remove module imports: we inject only the simple external dependencies above.
  src=src.replace(/^import[\s\S]*?;\n/gm,'').replace(/export class /g,'class ');
  // The omitted JSX only formats the question, not the game logic or answers.
  if(name==='WireCutting') src=src.replace(/return \(\s*<>[\s\S]*?<\/>,?\s*\);/,'return null;');
  const js=stripTypeScriptTypes(src,{mode:'transform'});
  return new Function(...Object.keys(deps),js+'\nreturn '+name+'Model;')(...Object.values(deps));
}
const models=Object.fromEntries(sourceFiles.map(name=>[name,loadModel(name)]));
function makeState(d=0) {
  return {difficulty:()=>d, setStageTime(){}, setTimeSequence(_s,_d,cb){this.callback=cb;},
  updateEvent:{emit(){}}, onSuccess(){this.done=true;}, onFailure(){this.failed=true;}, done:false, failed:false};
}
function simulate(name,difficulty) {
  const state=makeState(difficulty), stage=new models[name](state);
  let count=0;
  if(name==='Minesweeper'||name==='Slash'){ assert.equal(nextAction(stage).wait,true); state.callback(0); }
  while(!state.done && !state.failed && count<201) {
    const action=nextAction(stage);assert.ok(action.key, name+JSON.stringify(action));
    stage.onKey({key:action.key,altKey:false,ctrlKey:false,metaKey:false,shiftKey:false,preventDefault(){}});
    count++;
  }
  assert.equal(state.done,true,name);assert.equal(state.failed,false,name);assert.ok(count<=200);
  return count;
}
let total=0,maxKeys=0;
for(const name of sourceFiles){
  let count=0; for(let d=0;d<4;d++)for(let a=0;a<2;a++)for(let i=0;i<100;i++){
    augment=Boolean(a); maxKeys=Math.max(maxKeys,simulate(name,d));count++;total++;
  } console.log(name,count,'passed');
}
assert.ok(nextAction({onKey(){},grid:[['x']],answers:['z'],currentAnswerIndex:0,x:0,y:0}).error);
assert.ok(nextAction({onKey(){},phase:2,guardingEndTime:1}).error);
assert.ok(nextAction({onKey(){},unrecognized:true}).error);
assert.ok(nextAction({onKey(){},left:'[',right:'x'}).error);
assert.ok(nextAction({onKey(){},minefield:[[false]],answer:[[true]],memoryPhase:false,x:0,y:0}).error);
console.log('Malformed/unknown states stop safely');
// Actual upstream SlashModel emits at the start of the distraction window.
// Deliberately skip polling entirely, as happens when a browser timer stalls.
function eventState(){
  const listeners=new Set();
  const state={...makeState(3),gameStartTimestamp:1,results:"",
    updateEvent:{subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
      emit(){for(const fn of [...listeners])fn();}},
    onSuccess(){this.done=true;this.results+="✓";this.stage={onKey(){}};this.updateEvent.emit();},
    onFailure(){this.failed=true;this.results+="✗";this.stage={onKey(){}};this.updateEvent.emit();}};
  return {state,listeners};
}
for(let n=0;n<100;n++){
  const {state,listeners}=eventState(), slash=new models.Slash(state);state.stage=slash;
  const stop=watchGuardWindow(state);assert.equal(listeners.size,1);
  state.updateEvent.emit();assert.equal(state.done,false);
  state.callback(0); // timer phase 0 → 1; listener must act synchronously
  assert.equal(state.done,true);assert.equal(state.failed,false);
  assert.notEqual(state.stage,slash);
  stop();stop();assert.equal(listeners.size,0);
}
{
  const {state,listeners}=eventState();state.stage=new models.Slash(state);
  const stop=watchGuardWindow(state);stop();state.callback(0);
  assert.equal(state.done,false);assert.equal(listeners.size,0);
}
console.log("100 actual SlashModel event-window simulations pass without polling; subscription cleanup passed.");

function fixture({failAt=-1,autoReward=false}={}) {
  let time=0, index=0, phase='intro', clicks=0, sentKeys=0, state;
  function refreshStage(){
    if(index>=sourceFiles.length){phase='victory';state.stage={onKey(){}};return;}
    phase='game';const name=sourceFiles[index];
    state.stage=new models[name](state);
    if(name==='Minesweeper'||name==='Slash')state.callback(0);
  }
  const base=makeState(2);
  state={...base,location:{name:'Test Company'},level:1,maxLevel:sourceFiles.length,gameIds:[0,-1,-1],
    gameStartTimestamp:-1,results:'',stage:{onKey(){}},
    onSuccess(){ if(index===failAt){this.onFailure();return;}this.results+='✓';index++;this.level=Math.min(index+1,this.maxLevel);refreshStage();},
    onFailure(){this.results+='✗';phase='game';},
    startInfiltration(){this.gameStartTimestamp=time;refreshStage();},cancel(){phase='outside';}
  };
  const button=(label,fn)=>({textContent:label,isConnected:true,disabled:false,'__reactProps$test':{onClick:()=>{clicks++;fn();}}});
  const doc={querySelectorAll(q){
    if(q==='h1,h2,h3,h4,h5,h6'){
      if(phase==='outside')return [];
      return [{textContent:phase==='intro'?'Infiltrating Test Company':phase==='victory'?'Infiltration successful!':'Level '+state.level+' / '+state.maxLevel,
        '__reactFiber$test':{memoizedProps:{state}}}];
    }
    if(q==='button')return phase==='intro'?[button('Start',()=>state.startInfiltration())]:
      phase==='victory'?[button('Sell for $1',()=>state.cancel())]:[];
    return [];
  }};
  return {doc, state, get clicks(){return clicks}, sleep:async n=>{time+=n;},now:()=>time, get phase(){return phase}};
}
let f=fixture();
assert.equal(findState(f.doc),f.state);
let result=await runSession(f.doc,{sleep:f.sleep,now:f.now,log:()=>{},autoStart:true,delay:15});
assert.deepEqual(result,{completed:1,successes:8});assert.equal(f.phase,'victory');assert.equal(f.clicks,1);
f=fixture(); result=await runSession(f.doc,{sleep:f.sleep,now:f.now,log:()=>{},autoStart:true,reward:'money'});
assert.deepEqual(result,{completed:1,successes:8});assert.equal(f.phase,'outside');assert.equal(f.clicks,2);
f=fixture({failAt:1});result=await runSession(f.doc,{sleep:f.sleep,now:f.now,log:()=>{},autoStart:true});
assert.ok(result.error.includes('failure'));assert.equal(result.completed,0);
f=fixture();result=await runSession(f.doc,{sleep:f.sleep,now:f.now,log:()=>{},autoStart:true,company:'Wrong Company'});
assert.ok(result.error.includes('Unexpected company'));assert.equal(f.clicks,0);
assert.equal(findState({querySelectorAll:()=>[]}),null);
console.log('Session state discovery, manual reward, auto sell, failure stop, company mismatch passed');
let help=[]; await main({flags:()=>({help:true,_:[]}),tprint:x=>help.push(x)}); assert.ok(help[0].includes('Usage:'));
console.log(total,'source-model simulations; max keys',maxKeys,'; main --help passed');
