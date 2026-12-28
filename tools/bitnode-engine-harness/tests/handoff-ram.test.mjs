import { test } from "node:test";
import assert from "node:assert/strict";
import { readHandoffScratch, HANDOFF_RAM_FILE } from "../../../gangs/handoff-ram.js";
const now=1000000;
const fake=v=>({read:path=>{assert.equal(path,HANDOFF_RAM_FILE);return v;}});
test("scratch reservation is bounded, current and fail-closed",()=>{
  assert.equal(readHandoffScratch(fake(JSON.stringify({time:now-10000,floor:20})),now),20);
  assert.equal(readHandoffScratch(fake(JSON.stringify({time:now-10000,floor:8})),now),8);
  for(const x of [null,{}, {time:now+1,floor:8}, {time:now-120001,floor:8},{time:now,floor:21},{time:now,floor:-1},{time:now,floor:"8"}])
    assert.equal(readHandoffScratch(fake(JSON.stringify(x)),now),0);
  assert.equal(readHandoffScratch(fake("not json"),now),0);
});
