import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { main as sync } from "../../sync.js";

const base = "d9eb310f78bbe877b589ad0a25e2749578af93b3";
const branch = "bb-stable-config-validation-review";
const source = path => readFileSync(path, "utf8");
const previous = path => execFileSync("git",["show",base+":"+path],{encoding:"utf8"});
const sha = s => createHash("sha256").update(s.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n"),"utf8").digest("hex");
const before = JSON.parse(previous("manifest.json")), after = JSON.parse(source("manifest.json"));
assert.deepEqual(Object.keys(before),Object.keys(after));
const changes = Object.keys(after).filter(path=>before[path]!==after[path]).sort();
assert.deepEqual(changes,["helpers.js"]);
const baseContents=new Map(),candidateContents=new Map();
for (const path of Object.keys(after)) {
    const old=previous(path),fresh=source(path);
    assert.equal(sha(old),before[path],"stale stable digest: "+path);
    assert.equal(sha(fresh),after[path],"stale candidate digest: "+path);
    baseContents.set(path,old);candidateContents.set(path,fresh);
}
const savedConfig='[["gang-handoff-pilot",true],["idle-crime-pilot",true],["corp-growth-pilot",true],["corp-q-focused",true],["corp-mode","self"],["disable-auto-destroy-bn",true],["infiltration-mode","adaptive"],["no-tail-windows",true]]';
baseContents.set("autopilot.js.config.txt",savedConfig);
const originalInstaller=baseContents.get("sync.js");
const fetches=[],logs=[],stage="/Temp/sync-42.txt";
const ns={
    args:[branch],pid:42,
    getHostname:()=> "home",
    tprint:s=>logs.push(String(s)),
    read:file=>baseContents.get(file)??"",
    write:(file,data,mode)=>{assert.equal(mode,"w");baseContents.set(file,data);},
    rm:file=>baseContents.delete(file),
    wget:async(url,file,host)=>{
        assert.equal(host,"home");
        assert.equal(file,stage);
        const prefix="https://raw.githubusercontent.com/LeonzeT/bitburner-scripts-LeonzeT/"+branch+"/";
        assert.ok(url.startsWith(prefix),url);
        const path=url.slice(prefix.length).split("?")[0];
        fetches.push(path);
        const data=path==="manifest.json"?source(path):candidateContents.get(path);
        if(data===undefined)return false;
        baseContents.set(file,data);
        return true;
    }
};
await sync(ns);
assert.deepEqual(fetches,["manifest.json",...Object.keys(after).filter(path=>changes.includes(path))]);
assert.equal(baseContents.get("autopilot.js.config.txt"),savedConfig);
assert.equal(baseContents.get("sync.js"),originalInstaller);
assert.ok(!baseContents.has(stage),"staged download not removed");
assert.ok(logs.some(s=>s.includes("1 updated")&&s.includes("0 failed")),logs);
for(const [path,content] of candidateContents)assert.equal(baseContents.get(path),content,path);
console.log("CONFIG_SYNC_PACKAGE_GATE "+JSON.stringify({managed:Object.keys(after).length,changed:changes,logs,configPreserved:true}));
fetches.length=0;logs.length=0;
await sync(ns);
assert.deepEqual(fetches,["manifest.json"]);
assert.ok(logs.some(s=>s.includes("0 updated")&&s.includes("0 failed")),logs);
assert.equal(baseContents.get("autopilot.js.config.txt"),savedConfig);
assert.ok(!baseContents.has(stage));
console.log("CONFIG_SYNC_REPEAT_GATE "+JSON.stringify({logs,configPreserved:true}));
