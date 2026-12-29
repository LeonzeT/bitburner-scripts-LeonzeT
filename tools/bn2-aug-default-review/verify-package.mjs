import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { main as sync } from "../../sync.js";

const base = "a902282eec252d04b671cf788c0df6618e0796e4";
const branch = "bb-bn2-aug-default-review";
const source = path => readFileSync(path, "utf8");
const previous = path => execFileSync("git",["show",base+":"+path],{encoding:"utf8"});
const sha = s => createHash("sha256").update(s.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n"),"utf8").digest("hex");
const before = JSON.parse(previous("manifest.json")), after = JSON.parse(source("manifest.json"));
assert.deepEqual(Object.keys(before),Object.keys(after));
const changes = Object.keys(after).filter(path=>before[path]!==after[path]).sort();
assert.deepEqual(changes,["autopilot.js","helpers.js"]);
const baseContents=new Map(),candidateContents=new Map();
for (const path of Object.keys(after)) {
    const old=previous(path),fresh=source(path);
    assert.equal(sha(old),before[path],"stale stable digest: "+path);
    assert.equal(sha(fresh),after[path],"stale candidate digest: "+path);
    baseContents.set(path,old);candidateContents.set(path,fresh);
}
const savedConfig='[["install-at-aug-plus-nf-count",12],["corp-mode","off"]]';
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
assert.ok(logs.some(s=>s.includes("2 updated")&&s.includes("0 failed")),logs);
for(const [path,content] of candidateContents)assert.equal(baseContents.get(path),content,path);
console.log("BN2_SYNC_PACKAGE_GATE "+JSON.stringify({managed:Object.keys(after).length,changed:changes,logs,configPreserved:true}));
fetches.length=0;logs.length=0;
await sync(ns);
assert.deepEqual(fetches,["manifest.json"]);
assert.ok(logs.some(s=>s.includes("0 updated")&&s.includes("0 failed")),logs);
assert.equal(baseContents.get("autopilot.js.config.txt"),savedConfig);
assert.ok(!baseContents.has(stage));
console.log("BN2_SYNC_REPEAT_GATE "+JSON.stringify({logs,configPreserved:true}));
