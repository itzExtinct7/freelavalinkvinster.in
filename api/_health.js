"use strict";

function loadPenalty(value) {
  if (!Number.isFinite(value)) return 0;
  if (value >= 0.95) return 25;
  if (value >= 0.85) return 15;
  if (value >= 0.70) return 7;
  return 0;
}

function calculateHealthScore(stats, latencyMs, online = true) {
  if (!online || !stats || !Number.isFinite(Number(stats.players)) || !Number.isFinite(Number(stats.playingPlayers))) return 0;

  let score = 100;
  const cpu = stats.cpu || {};
  const frames = stats.frameStats || {};
  const systemLoad = Number(cpu.systemLoad);
  const lavalinkLoad = Number(cpu.lavalinkLoad);
  const frameDeficit = Number(frames.deficit);
  const players = Number(stats.players);
  const playing = Number(stats.playingPlayers);

  score -= loadPenalty(systemLoad);
  score -= loadPenalty(lavalinkLoad);
  if (Number.isFinite(frameDeficit) && frameDeficit > 0) score -= 15;
  if (Number.isFinite(latencyMs)) {
    if (latencyMs >= 2000) score -= 25;
    else if (latencyMs >= 1000) score -= 15;
    else if (latencyMs >= 500) score -= 7;
  }
  if (playing > players) score -= 20;

  return Math.max(0, Math.min(100, Math.round(score)));
}

function statusForScore(score) {
  return Number.isFinite(score) && score <= 85 ? "degraded" : "operational";
}

module.exports = { calculateHealthScore, statusForScore };
