import { Chess } from 'chess.js';

// UCI scores are relative to the player to move. Never mix search depths or
// compare mate scores with centipawns; bounds are not exact evaluations.
export function parseEngineInfo(line) {
  const match = /^info\s+depth\s+(\d+)\b.*?\bmultipv\s+(\d+)\b.*?\bscore\s+(cp|mate)\s+(-?\d+)\b(.*?)\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)(?:\s|$)/.exec(line);
  if (!match || /\b(?:lowerbound|upperbound)\b/.test(match[5])) return null;
  return {depth:Number(match[1]), index:Number(match[2]), type:match[3], score:Number(match[4]), uci:match[6]};
}

function practicalBias(move, game) {
  let bonus = 0;
  const fullmove = Number(game.fen().split(' ')[5]);
  const startRank = move.color === 'w' ? '1' : '8';
  if (move.isKingsideCastle() || move.isQueensideCastle()) bonus += 35;
  if ((move.piece === 'n' || move.piece === 'b') && move.from[1] === startRank && fullmove <= 12) bonus += 24;
  if (move.piece === 'p' && 'de'.includes(move.to[0]) && fullmove <= 8) bonus += 12;
  if (move.captured) bonus += 6;
  if (move.piece === 'q' && fullmove <= 6) bonus -= 18;
  if (move.piece === 'n' && 'ah'.includes(move.to[0])) bonus -= 18;
  return bonus;
}

// The same position and level always produce the same suggestion, so a board
// refresh or repeated analysis doesn't cause distracting changes of mind.
function positionSample(fen, strength) {
  let hash = 2166136261;
  for (const char of `${fen.split(' ').slice(0, 4).join(' ')}:${strength}`) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  hash ^= hash >>> 16; hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15; hash = Math.imul(hash, 0x846ca68b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export function choosePracticeMove(fen, bestmove, lines, strength, sample = positionSample) {
  const profiles = {4:{budget:240, temperature:110}, 10:{budget:150, temperature:65}, 16:{budget:70, temperature:28}};
  const profile = profiles[strength];
  if (strength === 20) return bestmove;
  if (!profile) return bestmove;
  let game;
  try { game = new Chess(fen); } catch { return bestmove; }
  const valid = lines.filter(x => x && Number.isInteger(x.depth) && x.depth > 0 && Number.isInteger(x.index) && x.index > 0);
  // A search can stop partway through an iteration. Prefer the deepest depth
  // with a full set of requested lines, rather than comparing partial depths.
  const needed = Math.min(8, game.moves().length);
  const depths = [...new Set(valid.map(x => x.depth))].sort((a,b) => b-a);
  const depth = depths.find(d => new Set(valid.filter(x => x.depth === d).map(x => x.index)).size >= needed);
  if (depth === undefined) return bestmove;
  const sameDepth = valid.filter(x => x.depth === depth);
  const top = sameDepth.find(x => x.index === 1);
  if (!top || top.type !== 'cp' || !Number.isFinite(top.score)) return bestmove;
  const candidates = [];
  const seen = new Set();
  for (const candidate of sameDepth.sort((a,b) => a.index-b.index)) {
    if (candidate.type !== 'cp' || !Number.isFinite(candidate.score) || typeof candidate.uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(candidate.uci) || seen.has(candidate.uci)) continue;
    const loss = top.score - candidate.score;
    if (loss < 0 || loss > profile.budget) continue;
    try {
      const move = game.move({from:candidate.uci.slice(0,2),to:candidate.uci.slice(2,4),promotion:candidate.uci[4] || 'q'});
      if (!move) continue;
      game.undo();
      seen.add(candidate.uci);
      // Weigh evaluation loss and simple chess preferences, rather than always
      // choosing the single highest scoring candidate. This is not human data.
      const weight = Math.exp((-loss + practicalBias(move, game)) / profile.temperature);
      candidates.push({uci:candidate.uci, weight});
    } catch { /* Ignore an invalid or stale line. */ }
  }
  if (!candidates.length || candidates[0].uci !== top.uci) return bestmove;
  const total = candidates.reduce((sum, c) => sum+c.weight, 0);
  let choice = Math.max(0, Math.min(0.999999999, sample(fen, strength))) * total;
  for (const candidate of candidates) {
    choice -= candidate.weight;
    if (choice < 0) return candidate.uci;
  }
  return candidates[candidates.length-1].uci;
}
