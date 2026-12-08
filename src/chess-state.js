import { Chess } from 'chess.js';

export const START = new Chess().fen();
export const placement = fen => fen.split(' ')[0];

// The board alone cannot reveal turn, castling rights or en passant. Only follow
// positions from a known FEN, and refuse to guess after an ambiguous transition.
export class PositionTracker {
  constructor() { this.game = null; }
  setFen(fen, visible) {
    try {
      if (fen.trim().split(/\s+/).length !== 6) return 'Invalid FEN. Include all six FEN fields.';
      const game = new Chess(fen.trim());
      if (placement(game.fen()) !== visible) return 'FEN pieces do not match the visible board.';
      this.game = game;
      return null;
    } catch { return 'Invalid FEN. Include all six FEN fields.'; }
  }
  update(visible) {
    if (!visible) return null;
    if (!this.game) {
      if (visible === placement(START)) this.game = new Chess();
      return this.game?.fen() || null;
    }
    if (placement(this.game.fen()) === visible) return this.game.fen();
    const matches = [];
    for (const move of this.game.moves({verbose: true})) {
      this.game.move(move);
      if (placement(this.game.fen()) === visible) matches.push(move);
      this.game.undo();
    }
    if (matches.length === 1) {
      this.game.move(matches[0]);
      return this.game.fen();
    }
    this.game = null;
    if (visible === placement(START)) this.game = new Chess();
    return this.game?.fen() || null;
  }
}

export function boardFen(pieces) {
  const seen = new Set();
  for (const {square, piece} of pieces) {
    if (!/^[a-h][1-8]$/.test(square) || !/^[pnbrqkPNBRQK]$/.test(piece) || seen.has(square)) return null;
    seen.add(square);
  }
  if (pieces.filter(p => p.piece === 'K').length !== 1 || pieces.filter(p => p.piece === 'k').length !== 1) return null;
  const map = new Map(pieces.map(p => [p.square, p.piece]));
  return Array.from({length: 8}, (_, rank) => {
    let line = '', empty = 0;
    for (const file of 'abcdefgh') {
      const p = map.get(file + (8-rank));
      if (p) { if (empty) line += empty; empty = 0; line += p; } else empty++;
    }
    return line + (empty || '');
  }).join('/');
}

// Normalize equivalent FENs (for example an uncapturable en-passant target)
// before comparing. Never use a site position whose pieces do not match.
export function matchingSiteFen(fens, visible) {
  const matches = new Set();
  for (const fen of fens) {
    if (typeof fen !== 'string' || fen.length > 200 || fen.trim().split(/\s+/).length !== 6) continue;
    try {
      const game = new Chess(fen.trim());
      if (placement(game.fen()) === visible) matches.add(game.fen());
    } catch { /* Ignore invalid or incomplete site states. */ }
  }
  return matches.size === 1 ? [...matches][0] : null;
}
