"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizeStats,classify}=require("../health");
test("normalizes Lavalink v4 player and uptime statistics",()=>{const value=normalizeStats({players:12,playingPlayers:8,uptime:3600,cpu:{systemLoad:.2}});assert.equal(value.players,12);assert.equal(value.playing,8);assert.equal(value.uptime,3600);assert.equal(classify(value).state,"ok");});
test("does not mark a payload without player metrics as healthy",()=>{const value=normalizeStats({});assert.ok(Number.isNaN(value.players));assert.ok(Number.isNaN(value.playing));assert.equal(classify(value).state,"down");});
test("flags inconsistent player counts as degraded",()=>{assert.equal(classify({players:2,playing:3}).state,"warn");});
test("flags high CPU system load as degraded",()=>{assert.equal(classify({players:2,playing:1,cpu:{systemLoad:.95}}).state,"warn");});
test("flags reported audio-frame deficits as degraded",()=>{assert.equal(classify({players:2,playing:1,frameStats:{deficit:1}}).state,"warn");});
