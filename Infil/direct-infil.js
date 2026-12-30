/**
 * Experimental Bitburner 3.0.2 single-player infiltration solver.
 * Manually visit a company and enter Infiltrate Company. Then this script can
 * start and solve that one run. No external Python bridge or Autopilot hook.
 * Uses private game models, not the public NS infiltration API; version-sensitive.
 */
const ARROW = { "↑": "ArrowUp", "↓": "ArrowDown", "←": "ArrowLeft", "→": "ArrowRight" };
const BRACKET = { "[": "]", "(": ")", "{": "}", "<": ">" };
const FAIL = message => ({error: message});
const WAIT = {wait: true};
const key = k => ({key: k});
const int = Number.isInteger;
function validGrid(grid) {
    return Array.isArray(grid) && grid.length > 0 && grid.length <= 12 &&
        Array.isArray(grid[0]) && grid[0].length > 0 && grid[0].length <= 12 &&
        grid.every(row => Array.isArray(row) && row.length === grid[0].length);
}
function coordinateOK(s, grid) {
    return int(s.x) && int(s.y) && s.y >= 0 && s.y < grid.length && s.x >= 0 && s.x < grid[0].length;
}
function stepAxis(from, to, size, positive, negative) {
    if (from === to) return null;
    return (to - from + size) % size <= (from - to + size) % size ? positive : negative;
}
function distance(s, x, y, grid) {
    const dx = Math.abs(s.x - x), dy = Math.abs(s.y - y);
    return Math.min(dx, grid[0].length - dx) + Math.min(dy, grid.length - dy);
}
function chooseNearest(s, grid, predicate) {
    let best = null, cost = Infinity;
    for (let y = 0; y < grid.length; y++) for (let x = 0; x < grid[y].length; x++) {
        if (!predicate(grid[y][x], y, x)) continue;
        const d = distance(s, x, y, grid);
        if (d < cost) { cost = d; best = {x, y}; }
    }
    if (!best) return FAIL("No valid target cell");
    return key(stepAxis(s.x, best.x, grid[0].length, "ArrowRight", "ArrowLeft") ||
        stepAxis(s.y, best.y, grid.length, "ArrowDown", "ArrowUp") || " ");
}
/** Derive precisely one action from the current stage. Never guess a key. */
export function nextAction(s) {
    if (!s || typeof s.onKey !== "function") return FAIL("Unknown stage model");
    // All supported stages expose structurally distinct properties.
    if (typeof s.answer === "string" && typeof s.guess === "string") {
        if (!s.answer.startsWith(s.guess) || s.guess.length >= s.answer.length) return FAIL("Invalid typing state");
        return key(s.answer[s.guess.length]);
    }
    if (typeof s.left === "string" && typeof s.right === "string") {
        const solution = [...s.left].reverse().map(c => BRACKET[c]);
        if (solution.some(c => !c) || !solution.join("").startsWith(s.right) || s.right.length >= solution.length)
            return FAIL("Invalid brackets state");
        return key(solution[s.right.length]);
    }
    if (Array.isArray(s.choices) && int(s.correctIndex)) {
        const n = s.choices.length;
        if (!int(s.index) || s.index < 0 || s.index >= n || s.correctIndex < 0 || s.correctIndex >= n)
            return FAIL("Invalid choice index");
        return key(stepAxis(s.index, s.correctIndex, n, "ArrowRight", "ArrowLeft") || " ");
    }
    if (Array.isArray(s.code) && int(s.index)) {
        if (!ARROW[s.code[s.index]]) return FAIL("Unknown code arrow");
        return key(ARROW[s.code[s.index]]);
    }
    if (Array.isArray(s.grid) && Array.isArray(s.answers)) {
        if (!validGrid(s.grid) || !coordinateOK(s, s.grid) ||
            !int(s.currentAnswerIndex) || typeof s.answers[s.currentAnswerIndex] !== "string")
            return FAIL("Invalid symbol-grid state");
        return chooseNearest(s, s.grid, value => value === s.answers[s.currentAnswerIndex]);
    }
    if (Array.isArray(s.minefield) && Array.isArray(s.answer)) {
        if (s.memoryPhase === true) return WAIT;
        if (s.memoryPhase !== false || !validGrid(s.minefield) || !validGrid(s.answer) ||
            !coordinateOK(s, s.minefield) || s.answer.length !== s.minefield.length ||
            s.answer[0].length !== s.minefield[0].length ||
            s.minefield.some((r,y) => r.some((v,x) => typeof v !== "boolean" ||
                typeof s.answer[y][x] !== "boolean" || (s.answer[y][x] && !v)))) return FAIL("Invalid memory-grid state");
        return chooseNearest(s, s.minefield, (v,y,x) => v && !s.answer[y][x]);
    }
    if (typeof s.phase === "number" && typeof s.guardingEndTime === "number") {
        if (s.phase === 0) return WAIT;
        if (s.phase === 1) return key(" ");
        return FAIL("Missed guard distraction window");
    }
    if (Array.isArray(s.wires) && Array.isArray(s.cutWires) &&
        s.wiresToCut && typeof s.wiresToCut.values === "function" && typeof s.wiresToCut.has === "function") {
        const outstanding = Array.from(s.wiresToCut.values());
        if (!outstanding.length || s.wires.length > 9 || s.cutWires.length !== s.wires.length ||
            !outstanding.every(i => int(i) && i >= 0 && i < s.wires.length && !s.cutWires[i]))
            return FAIL("Invalid wire state");
        return key(String(Math.min(...outstanding) + 1));
    }
    if (int(s.count) && s.count >= 0 && s.count <= 3) return WAIT; // countdown
    return FAIL("Unsupported stage; no action taken");
}
function isState(s) {
    return s && s.location && typeof s.location.name === "string" && int(s.level) &&
        int(s.maxLevel) && s.level >= 1 && s.level <= s.maxLevel &&
        typeof s.gameStartTimestamp === "number" && typeof s.results === "string" &&
        Array.isArray(s.gameIds) && s.stage && typeof s.stage.onKey === "function" &&
        typeof s.startInfiltration === "function" && typeof s.onSuccess === "function" &&
        typeof s.onFailure === "function" && typeof s.cancel === "function";
}
export function findState(doc) {
    // Limit discovery to the active infiltration view. Never scan arbitrary pages.
    const headings = [...doc.querySelectorAll("h1,h2,h3,h4,h5,h6")];
    const label = h => (h.textContent || "").trim();
    if (!headings.some(h => /^(?:Infiltrating\s+|Level\s+\d+\s*\/\s*\d+$|Infiltration successful!$)/i.test(label(h))))
        return null;
    for (const element of [...headings, ...doc.querySelectorAll("button,p")].slice(0, 400)) {
        for (let dom = element, depth = 0; dom && depth < 8; dom = dom.parentElement, depth++) {
            const prop = Object.keys(dom).find(k => k.startsWith("__reactFiber$"));
            if (!prop) continue;
            for (let f = dom[prop], hops = 0; f && hops < 64; f = f.return, hops++) {
                for (const p of [f.memoizedProps, f.pendingProps]) {
                    if (isState(p?.state)) return p.state;
                }
            }
        }
    }
    return null;
}
function visibleVictory(doc) {
    return [...doc.querySelectorAll("h1,h2,h3,h4,h5,h6")].some(h => (h.textContent || "").trim() === "Infiltration successful!");
}
function findUniqueButton(doc, predicate, selector = "button") {
    const matches = [...doc.querySelectorAll(selector)].filter(b =>
        !b.disabled && b.isConnected !== false && predicate((b.textContent || "").trim()));
    return matches.length === 1 ? matches[0] : null;
}
export function previewCash(doc) {
    const labels = [...doc.querySelectorAll("li")].map(e => (e.textContent || "").trim());
    const amounts = labels.filter(v => /^Money:\s*\$/i.test(v));
    if (amounts.length !== 1) return null;
    const m=amounts[0].match(/^Money:\s*\$\s*([0-9][0-9,.]*)([kmbtq]?)$/i);
    if (!m) return null;
    const scale=({"":1,k:1e3,m:1e6,b:1e9,t:1e12,q:1e15})[m[2].toLowerCase()];
    const value=Number(m[1].replace(/,/g,""))*scale;
    return Number.isFinite(value) ? value : null;
}
export function previewRep(doc) {
    const labels=[...doc.querySelectorAll("li")].map(e=>(e.textContent||"").trim());
    const m=labels.find(t=>/^Reputation:/i.test(t))?.match(/^Reputation:\s*([0-9][0-9,.]*)\s*([kmbtq]?)$/i);
    if(!m)return null;
    const scale=({"":1,k:1e3,m:1e6,b:1e9,t:1e12,q:1e15})[m[2].toLowerCase()];
    const value=Number(m[1].replace(/,/g,""))*scale;
    return Number.isFinite(value)?value:null;
}
export function previewMarket(doc) {
    const labels=[...doc.querySelectorAll("li")].map(e=>(e.textContent||"").trim());
    const m=labels.find(t=>/^Market demand:/i.test(t))?.match(/^Market demand:\s*([0-9][0-9,.]*)\s*%/i);
    if(!m)return null;
    const demand=Number(m[1].replace(/,/g,""))/100;
    return Number.isFinite(demand)&&demand>=0&&demand<=1?demand:null;
}
function getButtonHandler(button) {
    const prop = Object.keys(button).find(k => k.startsWith("__reactProps$"));
    return prop && typeof button[prop]?.onClick === "function" ? button[prop].onClick : null;
}
function executeClick(button) {
    // Some in-game handlers reject regular DOM .click(); invoke only the specific
    // React handler belonging to a verified, user-requested game button.
    const handler = getButtonHandler(button);
    if (!handler) return false;
    handler({isTrusted: true, currentTarget: button, target: button,
        preventDefault() {}, stopPropagation() {}});
    return true;
}
const HOSPITAL_NOTICE="Infiltration was cancelled because you were hospitalized";
function hospitalizationModal(doc) {
    return [...doc.querySelectorAll(".MuiModal-root")].find(m=>
        (m.textContent||"").trim()===HOSPITAL_NOTICE)??null;
}
function closeHospitalNotice(doc) {
    const modal=hospitalizationModal(doc);
    if(!modal)return false;
    const buttons=[...modal.querySelectorAll("button")].filter(b=>
        !b.disabled&&b.querySelector('[data-testid="CloseIcon"]'));
    return buttons.length===1&&executeClick(buttons[0]);
}
function stageDescription(stage) {
    if(!stage)return "unknown";
    if(typeof stage.phase==="number"&&typeof stage.guardingEndTime==="number")return "guard distraction (phase "+stage.phase+")";
    if(typeof stage.answer==="string"&&typeof stage.guess==="string")return "backward typing";
    if(typeof stage.left==="string"&&typeof stage.right==="string")return "brackets";
    if(Array.isArray(stage.choices))return "bribe";
    if(Array.isArray(stage.code))return "arrow code";
    if(Array.isArray(stage.grid))return "symbol grid";
    if(Array.isArray(stage.minefield))return "minefield";
    if(Array.isArray(stage.wires))return "wire cutting";
    if(typeof stage.count==="number")return "countdown";
    return "unknown stage";
}
const stageKeyEvent=key=>({key,altKey:false,ctrlKey:false,metaKey:false,shiftKey:false,preventDefault(){}});
// The actual SlashModel emits updateEvent synchronously as soon as the guard
// becomes distracted. A subscription handles it before a delayed Netscript
// polling timer or background-tab throttle can skip the 250–800ms window.
// Only use the ordinary stage.onKey action, never set phase or award victory.
export function watchGuardWindow(state,onStage=()=>{}) {
    if(typeof state?.updateEvent?.subscribe!=="function")return ()=>{};
    const handled=new WeakSet();
    let enabled=true;
    const unsubscribe=state.updateEvent.subscribe(()=>{
        if(!enabled)return;
        const stage=state.stage;
        onStage(stage);
        if(state.gameStartTimestamp<0||state.results.includes("✗")||!stage||
            typeof stage.guardingEndTime!=="number"||stage.phase!==1||
            typeof stage.onKey!=="function"||handled.has(stage))return;
        handled.add(stage); // before the nested state.updateEvent emit
        try { if(state.stage===stage)stage.onKey(stageKeyEvent(" ")); } catch {}
    });
    let disposed=false;
    return ()=>{if(disposed)return;disposed=true;enabled=false;try{unsubscribe();}catch{}};
}
export async function runSession(doc, options) {
    const {sleep, log, waitMs = 180000, reward = "manual", company = "", autoStart = false,
        delay = 15, runs = 1, now = Date.now, bootstrap = false, faction = "", minRep = 0, priority = false, managedUi=false, minCash = 0, minDemand = 0, maxFinalDifficulty=0, onActive = () => {}, onPreview = () => {}, onGuardCleanup = () => {}} = options;
    let victoryAt = null, selectOpened = false;
    let active = null, resultLength = 0, successes = 0, completed = 0, actedAt = now(), findAt = now(),
        stageSeen = null, steps = 0, navigationAt = 0, claimed = false, justCompleted = false;
    // The v3.0.2 location title is sometimes animated/obfuscated (observed
    // "Toodlu Bar" for Noodle Bar). The city map's aria-label is canonical.
    // Track a verified map selection, then independently verify the internal
    // model's canonical location before any Start or reward action.
    let mapSelected = false, openingAt = null, navigationSteps = 0, lastNavigation = "initial";
    const blockedModal = () => !!doc.querySelector('[role="dialog"], .MuiModal-root');
    let cleanupGuard=()=>{}, observedStage=null, observedLevel=null, failedStage=null, failedLevel=null;
    const observe=(stage,state)=>{
        if(state.results.includes("✗")&&!failedStage){
            failedStage=stageDescription(observedStage??stage);failedLevel=observedLevel??state.level;
        }
        observedStage=stage;observedLevel=state.level;
    };
    const navFail = error => ({completed, successes, error, navigationSteps, lastNavigation,
        failedStage:failedStage??stageDescription(observedStage),failedLevel:failedLevel??observedLevel});
    try {
    while (now() - findAt <= waitMs) {
        // Autopilot owns only an infiltration model opened by this worker.
        // Never adopt or cancel the player's pre-existing raid, even same company.
        if(managedUi&&!active&&openingAt===null&&findState(doc))return navFail("Existing manual infiltration; left untouched");
        // Fresh nodes receive faction invitations during travel and startup.
        // Defer this specific prompt; never join or reject a faction from the
        // raid worker, and never dismiss unrelated error or approval dialogs.
        if(bootstrap&&[...doc.querySelectorAll("h1,h2,h3,h4,h5,h6")].some(h=>
            (h.textContent||"").trim()==="You received a faction invitation.")){
            const later=findUniqueButton(doc,t=>t==="Decide later");
            if(later&&executeClick(later)){await sleep(100);continue;}
        }
        const state = findState(doc);
        if (!state) {
            if (active && !justCompleted) {
                const hospitalized=!!hospitalizationModal(doc);
                if(hospitalized){
                    const failure=navFail("Infiltration closed before victory; hospitalized");
                    if(bootstrap&&closeHospitalNotice(doc))log("Dismissed exact infiltration hospitalization notice.");
                    return failure;
                }
                if(active.results.includes("✗"))return navFail("Game recorded a failure before infiltration closed");
                return navFail("Infiltration closed before victory; stopped");
            }
            // Only the exact informational alert from a previous infiltration;
            // other native dialogs remain protected.
            if(bootstrap&&closeHospitalNotice(doc)){log("Dismissed previous infiltration hospitalization notice.");await sleep(100);continue;}
            if (claimed && completed >= runs) return {completed, successes};
            if (company && now() >= navigationAt) {
                if (blockedModal()) {
                    lastNavigation="blocked by game dialog";
                    await sleep(100);continue;
                }
                // Do not bounce to City if a company intro is still loading.
                if (openingAt!==null) {
                    if (now()-openingAt>=8000) return navFail("Company infiltration did not open after verified selection");
                    await sleep(100);continue;
                }
                if(navigationSteps>=8)return navFail("Navigation did not converge; stopped");
                const companyElements = [...doc.querySelectorAll("[aria-label]")].filter(e => e.getAttribute("aria-label") === company);
                const infiltration = findUniqueButton(doc, t => t === "Infiltrate Company");
                const headings = [...doc.querySelectorAll("h1,h2,h3,h4,h5,h6")];
                const atCompany = headings.some(h => (h.textContent || "").trim() === company);
                const atSelectedLocation = mapSelected && headings.length>0 &&
                    !!findUniqueButton(doc,t=>t==="Return to World");
                if (infiltration && (atCompany || atSelectedLocation)) {
                    lastNavigation=atCompany?"exact company heading":"canonical map selection (display title changed)";
                    navigationSteps++;
                    if (!executeClick(infiltration)) return navFail("Cannot open the selected company infiltration");
                    openingAt=now();navigationAt=now()+1000;
                } else if (companyElements.length === 1 && !infiltration) {
                    companyElements[0].click();
                    mapSelected=true;lastNavigation="selected exact city map label";navigationSteps++;
                    navigationAt = now() + 1000;
                } else if (priority && findUniqueButton(doc,t=>t==="Do something else simultaneously")) {
                    if(managedUi)return navFail("Focused work appeared; left untouched");
                    if(!executeClick(findUniqueButton(doc,t=>t==="Do something else simultaneously")))
                        return navFail("Could not background existing work");
                    mapSelected=false;lastNavigation="backgrounded existing work";navigationSteps++;
                    navigationAt=now()+500;
                } else if (bootstrap && (priority || doc.querySelector("#terminal-input"))) {
                    const city = findUniqueButton(doc,t => t === "City",'button,[role="button"]');
                    if (!city && priority) {await sleep(100);continue;}
                    if (!city || !executeClick(city))
                        return navFail("Cannot open City from Terminal");
                    mapSelected=false;lastNavigation="opened City";navigationSteps++;
                    navigationAt = now() + 1000;
                }
            }
            await sleep(50); continue;
        }
        if (company && state.location.name !== company) {
            // We may have opened a preview via the exact map marker while a
            // competing controller changed locations. Cancel only a preview
            // this worker just opened, never a pre-existing/manual raid.
            if(bootstrap&&openingAt!==null&&state.gameStartTimestamp<0) {
                try {state.cancel();}catch {}
            }
            return navFail("Unexpected company: "+state.location.name+"; stopped before starting");
        }
        openingAt=null;mapSelected=false;
        if (active !== state) {
            cleanupGuard();
            active = state; onActive(state);observedStage=state.stage;observedLevel=state.level;failedStage=null;failedLevel=null;
            cleanupGuard=watchGuardWindow(state,stage=>observe(stage,state));onGuardCleanup(cleanupGuard);
            resultLength = state.results.length; stageSeen = null; steps = 0;
            findAt = now(); actedAt = now(); claimed = false; justCompleted = false; victoryAt=null; selectOpened=false;
            log("Infiltration model found: " + state.location.name);
        }
        if (state.results.length > resultLength) {
            const recent = state.results.slice(resultLength);
            if ([...recent].some(x => x !== "✓")) return navFail("Game recorded a failure; stopped");
            successes += recent.length; resultLength = state.results.length; actedAt = now();
        }
        if (visibleVictory(doc)) {
            if (state.level !== state.maxLevel || state.results.length < state.maxLevel ||
                [...state.results].some(c => c !== "✓")) return {completed, successes, error: "Unexpected victory state"};
            if (!claimed) {
                if(victoryAt===null) {victoryAt=now();log("Infiltration complete: " + state.location.name + " (" + state.maxLevel + " levels)");}
                if (reward === "manual") return {completed:completed+1, successes};
                if(reward==="rep") {
                    if(now()-victoryAt>6000)return {completed,successes,error:"Could not verify selected faction; claim manually"};
                    const displays=[...doc.querySelectorAll(".MuiSelect-select,[role=combobox]")];
                    const unique=[...new Set(displays)];
                    if(unique.length!==1){await sleep(100);continue;}
                    const display=unique[0];
                    if((display.textContent||"").trim()!==faction) {
                        if(!selectOpened) {
                            // MUI Select opens on mouseDown, not click.
                            const prop=Object.keys(display).find(k=>k.startsWith("__reactProps$"));
                            const handler=prop&&display[prop]?.onMouseDown;
                            if(typeof handler==="function") handler({button:0,currentTarget:display,target:display,preventDefault(){},stopPropagation(){}});
                            else display.dispatchEvent(new doc.defaultView.MouseEvent("mousedown",{bubbles:true,button:0}));
                            selectOpened=true;
                        } else {
                            const matches=[...doc.querySelectorAll('[role="option"]')].filter(e=>(e.textContent||"").trim()===faction);
                            if(matches.length===1)matches[0].click();
                        }
                        await sleep(100);continue;
                    }
                    if(doc.querySelector('[role="listbox"]')){await sleep(100);continue;}
                }
                const button = findUniqueButton(doc, t => reward==="rep"?t.startsWith("Trade for")&&t.endsWith("reputation"):t.startsWith("Sell for"));
                if (!button || !executeClick(button)) return {completed, successes, error: "Victory reached; claim reward manually"};
                completed++; claimed = true; justCompleted = true; findAt = now(); navigationAt = now() + 800;
                navigationSteps=0;mapSelected=false;openingAt=null;lastNavigation="reward claimed";
            }
            if (now() - findAt > 5000) return {completed, successes, error: "Could not confirm reward screen closed; stopped"};
            await sleep(50); continue;
        }
        if (justCompleted) { await sleep(50); continue; }
        if (state.gameStartTimestamp < 0) {
            if (autoStart) {
                if (bootstrap) {
                    if(blockedModal()){lastNavigation="blocked by game dialog before start";await sleep(100);continue;}
                    if(maxFinalDifficulty>0&&(!Number.isFinite(state.startingDifficulty)||
                        state.startingDifficulty+state.maxLevel/50>maxFinalDifficulty))
                        return navFail("Live late-floor difficulty exceeds safe limit");
                    const cash = previewCash(doc);
                    const demand = previewMarket(doc);
                    const rep = previewRep(doc);
                    onPreview({cash,rep,faction,reward,demand,floors:state.maxLevel,start:now(),navigationSteps,lastNavigation});
                    if (minDemand>0 && (demand===null || demand<minDemand))
                        return navFail("Current market demand is too low");
                    if (reward==="rep" ? rep===null || rep<minRep : cash === null || cash < minCash)
                        return navFail("Current infiltration reward is below the required minimum");
                }
                const button = findUniqueButton(doc, t => t === "Start");
                if (!button) return {completed, successes, error: "Start not available: difficulty may be impossible"};
                if (!executeClick(button)) return {completed, successes, error: "Cannot start game"};
                await sleep(100);
            } else await sleep(50);
            continue;
        }
        const stage = state.stage;
        observe(stage,state);
        if (stage !== stageSeen) { stageSeen = stage; steps = 0; actedAt = now(); }
        if (now() - actedAt > 30000) return navFail("Stage stalled; stopped");
        // React may briefly display the prior stage. Allow it to commit before
        // classifying a no-key stage as unknown (including victory transition).
        const a = nextAction(stage);
        if (a.error) {
            if (steps === 0 && now() - actedAt < 120) { await sleep(15); continue; }
            return navFail(a.error);
        }
        if (a.wait) { await sleep(15); continue; }
        if (++steps > 200) return {completed, successes, error: "Unexpected number of inputs; stopped"};
        if (state.stage !== stage) continue;
        // Submit one key to the in-game stage model, not to the document listener.
        // Never directly award completion or modify a save/reward.
        stage.onKey(stageKeyEvent(a.key));
        await sleep(delay);
    }
    return navFail("Timed out waiting for infiltration ("+lastNavigation+")");
    } finally {cleanupGuard();onGuardCleanup(()=>{});}
}
export async function main(ns) {
    const f = ns.flags([["start", false], ["reward","manual"], ["faction",""], ["priority",false], ["managed-ui",false], ["min-rep",0], ["company",""], ["runs",1], ["delay",15], ["wait",180], ["bootstrap",false], ["min-cash",0], ["min-demand",0], ["max-final-difficulty",0], ["help",false]]);
    if (f.help || f._.length || !["manual","money","rep"].includes(f.reward) || (f.reward==="rep"&&(!f.faction||!f.priority||!f.bootstrap)) ||
        !int(f.runs) || f.runs < 1 || f.runs > 100 || !Number.isFinite(f.delay) || f.delay < 10 || f.delay > 50 ||
        !Number.isFinite(f.wait) || f.wait < 10 || f.wait > 600 ||
        (f.runs > 1 && (!f.company || f.reward !== "money" || !f.start)) ||
        (f.bootstrap && (!f.company || !["money","rep"].includes(f.reward) || !f.start || f.runs !== 1 ||
            (f.reward==="money"&&(!Number.isFinite(f["min-cash"]) || f["min-cash"] <= 0)) ||
            (f.reward==="rep"&&(!Number.isFinite(f["min-rep"])||f["min-rep"]<=0)) || !Number.isFinite(f["min-demand"]) || f["min-demand"]<0 || f["min-demand"]>1 ||
            !Number.isFinite(f["max-final-difficulty"]) || f["max-final-difficulty"]<0 || f["max-final-difficulty"]>3.5))) {
        ns.tprint("Usage: run Infil/direct-infil.js [--start] [--reward manual|money|rep] [--company NAME --runs N] [--delay 15] [--wait 180] [--bootstrap --min-cash N --min-demand FRACTION]");
        ns.tprint("Visit the company and click Infiltrate Company first, or specify an exact company in your current city.");
        ns.tprint("Multiple runs require --company, --start, and --reward money. Rep mode is a single managed run: --bootstrap --priority --faction NAME --min-rep N.");
        return;
    }
    let win, doc;
    try { win = eval("window"); doc = eval("document"); } catch { ns.tprint("Game UI is unavailable"); return; }
    if (!doc) { ns.tprint("Game UI unavailable"); return; }
    if (win.__directInfilRunning || win._infTimer) { ns.tprint("Another infiltration solver is active; stop it first."); return; }
    const token = {};
    let ownedState = null, preview = null, cleanupGuard=()=>{};
    const cancelManaged = () => {
        if (!f.bootstrap || !ownedState || visibleVictory(doc) || findState(doc) !== ownedState) return;
        try { ownedState.cancel(); } catch { /* game may already have cancelled */ }
    };
    win.__directInfilRunning = token;
    ns.atExit(() => {
        cleanupGuard();
        cancelManaged();
        if (win.__directInfilRunning === token) delete win.__directInfilRunning;
    });
    ns.tprint("Experimental solver armed. Only operates on an active Bitburner infiltration view. Kill script to stop.");
    try {
        const outcome = await runSession(doc, {
            sleep: ms => ns.sleep(ms), log: msg => ns.print(msg), autoStart: f.start,
            reward: f.reward, faction:f.faction, priority:f.priority, managedUi:f["managed-ui"], minRep:f["min-rep"], company: f.company, runs: f.runs, delay: f.delay, waitMs: f.wait * 1000,
            bootstrap: f.bootstrap, minCash: f["min-cash"], onActive: s => { ownedState = s; },
            minDemand:f["min-demand"],maxFinalDifficulty:f["max-final-difficulty"], onPreview: p=>{preview=p;},onGuardCleanup: fn=>{cleanupGuard=fn;},
        });
        if(f.bootstrap) {
            ns.write("/Temp/infiltration-last.json",JSON.stringify({
                ...(preview||{}),company:f.company,reward:f.reward,faction:f.faction,
                completed:outcome.completed,successes:outcome.successes,
                navigationSteps:outcome.navigationSteps??preview?.navigationSteps??null,lastNavigation:outcome.lastNavigation??preview?.lastNavigation??null,
                failedStage:outcome.failedStage??null,failedLevel:outcome.failedLevel??null,
                ended:Date.now(),pid:ns.pid,error:outcome.error||null
            }),"w");
        }
        ns.tprint(`Direct infiltration: ${outcome.completed} complete, ${outcome.successes} successful levels.`);
        if (outcome.error) ns.tprint("Stopped: " + outcome.error+
            (outcome.failedLevel?" [floor "+outcome.failedLevel+": "+outcome.failedStage+"]":""));
    } catch (e) {
        if(f.bootstrap)ns.write("/Temp/infiltration-last.json",JSON.stringify({
            ...(preview||{}),company:f.company,reward:f.reward,faction:f.faction,
            completed:0,successes:0,ended:Date.now(),pid:ns.pid,error:String(e)
        }),"w");
        ns.tprint("Stopped safely: " + String(e));
    }
    finally { cleanupGuard();cancelManaged(); if (win.__directInfilRunning === token) delete win.__directInfilRunning; }
}
