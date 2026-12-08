// Chess.com's game object belongs to the page's JavaScript world. This narrow,
// read-only bridge exposes candidate FENs; the isolated script checks them
// against the actual visible pieces before trusting them.
(() => {
  const selectors = 'wc-chess-board, chess-board, #board-layout-chessboard .board, #board-single, #board';
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'clearboard-host' || event.data?.type !== 'request-site-positions') return;
    const fens = [];
    for (const board of document.querySelectorAll(selectors)) {
      try {
        if (board.getBoundingClientRect().width < 160) continue;
        const game = board.game;
        const fen = typeof game?.getFEN === 'function' ? game.getFEN() : typeof game?.fen === 'function' ? game.fen() : game?.fen;
        if (typeof fen === 'string' && fen.length < 200 && fen.trim().split(/\s+/).length === 6) fens.push(fen.trim());
      } catch { /* A board may not have a ready game object. */ }
    }
    window.postMessage({source:'clearboard-chesscom-site',type:'site-positions',fens:fens.slice(0, 12)}, location.origin);
  });
})();
