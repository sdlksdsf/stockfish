import { boardFen } from './chess-state.js';
export function detectBoard(doc) {
  const boards = [...doc.querySelectorAll('chess-board, wc-chess-board, cg-board, #board-layout-chessboard .board, #board-single, #board')];
  // Prefer the largest readable board rather than a hidden or miniature preview.
  const board = boards.filter(b => {
    const rect = b.getBoundingClientRect();
    return rect.width >= 160 && rect.height >= 160 && b.querySelector('.piece, piece, [data-piece][data-square]');
  }).sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
  if (!board) return null;
  const lichess = board.tagName.toLowerCase() === 'cg-board';
  const flipped = lichess ? !!board.closest('.orientation-black') : !!(board.classList.contains('flipped') || board.getAttribute('flipped') === 'true' || board.closest('.flipped, .board-flipped'));
  const pieces = [];
  if (!lichess) {
    for (const el of board.querySelectorAll('.piece, [data-piece][data-square]')) {
      const cls = [...el.classList];
      const p = cls.find(c => /^[wb][pnbrqk]$/.test(c)) || (/^[wb][pnbrqk]$/.test(el.dataset.piece || '') ? el.dataset.piece : null);
      const sq = cls.find(c => /^square-[1-8][1-8]$/.test(c));
      const rawSquare = el.dataset.square || '';
      const square = sq ? 'abcdefgh'[Number(sq[7])-1] + sq[8]
        : /^[a-h][1-8]$/.test(rawSquare) ? rawSquare
        : /^[1-8][1-8]$/.test(rawSquare) ? 'abcdefgh'[Number(rawSquare[0])-1] + rawSquare[1] : null;
      if (!p || !square) continue;
      pieces.push({square, piece: p[0] === 'w' ? p[1].toUpperCase() : p[1]});
    }
  } else {
    const rect = board.getBoundingClientRect();
    for (const el of board.querySelectorAll('piece')) {
      if (el.classList.contains('ghost') || el.classList.contains('dragging') || el.classList.contains('fading')) continue;
      const color = el.classList.contains('white') ? 'w' : el.classList.contains('black') ? 'b' : null;
      const role = ['pawn','knight','bishop','rook','queen','king'].find(c => el.classList.contains(c));
      if (!color || !role) continue;
      const r = el.getBoundingClientRect();
      let x = Math.floor((r.left + r.width/2 - rect.left) / rect.width * 8);
      let y = Math.floor((r.top + r.height/2 - rect.top) / rect.height * 8);
      if (x < 0 || x > 7 || y < 0 || y > 7) return null;
      if (flipped) { x = 7-x; y = 7-y; }
      const p = {pawn:'p', knight:'n', bishop:'b', rook:'r', queen:'q', king:'k'}[role];
      pieces.push({square:'abcdefgh'[x] + (8-y), piece:color === 'w' ? p.toUpperCase() : p});
    }
  }
  return { board, flipped, visible: boardFen(pieces) };
}
