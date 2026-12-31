import test from "node:test";
import assert from "node:assert/strict";
import {displayPixelRatio} from "../js/island-display-quality.js";

test("narrow displays render at least their native density with multisample-aware supersampling",()=>{
 assert.equal(displayPixelRatio(390,844,3,4,[16384,16384]),3.75);
 assert.equal(displayPixelRatio(390,844,2,4,[8192,8192]),2.5);
 assert.equal(displayPixelRatio(390,844,1,4,[8192,8192]),2);
 assert.equal(displayPixelRatio(390,844,3,0,[8192,8192]),5.25);
});
test("physical GPU limits, not a density or scene-detail budget, bound framebuffer size",()=>{
 assert.equal(displayPixelRatio(400,900,3,4,[4096,2048]),2048/900);
 assert.equal(displayPixelRatio(500,700,3,4,[1500,8192]),3);
 assert.equal(displayPixelRatio(1920,1080,2,4,[16384,16384]),2);
 assert.equal(displayPixelRatio(1920,1080,1,4,[16384,16384]),1);
});
