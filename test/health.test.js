"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizeStats,classify}=require("../health");
test("normalizes Lavalink v4 player and uptime statistics",()=>{
 const value=normalizeStats({players:12,playingPlayers:8,uptime:3600,cpu:{systemLoad:.2}});
 assert.equal(value.players,12);assert.equal(value.playing,8);assert.equal(value.uptime,3600);
 assert.equal(classify(value).state,"ok");
});
test("defaults absent numeric fields safely",()=>{
 const value=normalizeStats({});
 assert.equal(value.players,0);assert.equal(value.playing,0);assert.equal(value.uptime,0);
});
test("flags inconsistent player counts as degraded",()=>{
 assert.equal(classify({players:2,playing:3}).state,"warn");
});
test("flags high CPU system load as degraded",()=>{
 assert.equal(classify({players:2,playing:1,cpu:{systemLoad:.95}}).state,"warn");
});
test("flags reported audio-frame deficits as degraded",()=>{
 assert.equal(classify({players:2,playing:1,frameStats:{deficit:1}}).state,"warn");
});
