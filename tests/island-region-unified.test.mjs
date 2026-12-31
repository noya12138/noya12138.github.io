import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {ISLAND_VERSION} from "../js/island-version.js";
import {islandCalendar} from "../js/island-region-climate.js";
test("one region only, all JavaScript assets belong to its current dependency graph",()=>{
 const q=["island-region-controller.js","island-region-worker.js"],seen=new Set();
 while(q.length){const p=q.shift();if(seen.has(p))continue;seen.add(p);const s=fs.readFileSync(new URL("../js/"+p,import.meta.url),"utf8");for(const m of s.matchAll(/["']\.\/(island-[^"'?]+\.js)(?:\?[^"']*)?["']/g))q.push(m[1]);}
 assert.deepEqual([...seen].sort(),fs.readdirSync(new URL("../js/",import.meta.url)).filter(s=>s.endsWith(".js")).sort());
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");assert(html.includes("island-region-controller.js?v="+ISLAND_VERSION));assert(!html.includes("island-renderer.js")&&!html.includes("layout=mosaic")&&!html.includes("layout=regional"));assert(!fs.existsSync(new URL("../vendor/rapier/rapier.mjs",import.meta.url)));
});
test("new calendar directly consumes real SI seconds",()=>{const a=islandCalendar(0),b=islandCalendar(86400);assert.equal(b.dayIndex,a.dayIndex+1);assert(Math.abs(b.phase-a.phase)<1e-14);});
