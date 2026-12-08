import { Chess } from 'chess.js';

const SIZE = 1 << 18;
export function ratingGroup(elo) {
  if (!Number.isFinite(elo) || elo < 400 || elo >= 2200) throw Error('Rating must be between 400 and 2199');
  return Math.floor(elo / 200) * 200;
}
function hash(value) {
  let h = 2166136261;
  for (let i=0;i<value.length;i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return (h >>> 0) & (SIZE-1);
}
function sqIndex(sq) { return sq.charCodeAt(0)-97 + (Number(sq[1])-1)*8; }
function square(index) { return String.fromCharCode(97 + index % 8) + (Math.floor(index/8)+1); }

// Must remain byte-for-byte equivalent to training/train.py. Board features
// are normalized from the mover's perspective, so black uses the same model.
export function humanMoveFeatures(game, move, time, elo) {
  if (time !== 'rapid' && time !== 'blitz') throw Error('Unsupported time class');
  const black = game.turn() === 'b', flip = black ? 56 : 0;
  const frm=sqIndex(move.from)^flip, to=sqIndex(move.to)^flip;
  function symbol(index) {
    const piece=game.get(square(index ^ flip));
    if (!piece) return '.';
    return piece.color === game.turn() ? piece.type.toUpperCase() : piece.type;
  }
  const p=move.piece.toUpperCase(), capture=move.captured || '-', promo=move.promotion || '-';
  const stage=Math.min(3,Math.floor(Number(game.fen().split(' ')[5])/10));
  const features=[`p:${p}`,`f:${p}:${frm}`,`t:${p}:${to}`,`m:${p}:${frm}:${to}`,
    `c:${p}:${capture}`,`ct:${p}:${capture}:${to}`,`prom:${promo}`,
    `phase:${stage}:${p}:${to}`,`step:${p}:${to%8-frm%8}:${Math.floor(to/8)-Math.floor(frm/8)}`];
  for (const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,1]]) {
    const x=to%8+dx,y=Math.floor(to/8)+dy;
    if (x>=0 && x<8 && y>=0 && y<8) features.push(`n:${p}:${dx}:${dy}:${symbol(y*8+x)}`);
  }
  const context=`${time}:${ratingGroup(elo)}`;
  return [...features.map(x=>hash(`g:${x}`)),...features.map(x=>hash(`${context}:${x}`))];
}
export function predictHumanMove(fen, model, time, elo) {
  if (!model || model.version !== 1 || model.size !== SIZE || !Array.isArray(model.weights) || model.weights.length !== SIZE) throw Error('Invalid model');
  ratingGroup(elo);
  const game=new Chess(fen), moves=game.moves({verbose:true});
  if (!moves.length) return null;
  let best=null, bestScore=-Infinity;
  for (const move of moves) {
    let score=0;
    for (const index of humanMoveFeatures(game,move,time,elo)) {
      const weight=model.weights[index];
      if (!Number.isFinite(weight)) throw Error('Invalid model weight');
      score+=weight;
    }
    if (score>bestScore) { bestScore=score; best=move; }
  }
  return `${best.from}${best.to}${best.promotion || ''}`;
}
