# Clearboard

A compact, on-device chess coach for Chrome and Opera. It reads supported boards, tracks legal moves, and uses the bundled Stockfish 11 engine to suggest a move and draw an arrow. The engine is an established chess engine, not a custom AI model. No position is sent to a server by the extension.

## Install

1. Download or clone this repository. The built extension is included; Node is not needed just to install it.
2. In Chrome, open `chrome://extensions`; in Opera, open `opera://extensions`.
3. Enable **Developer mode**, choose **Load unpacked**, and select this repository folder (the folder containing `manifest.json`).
4. Open or refresh a Chess.com or Lichess board. Click the floating knight, or use the Clearboard toolbar icon. Drag the panel by its header to reposition it; minimize it when not needed.

## Use

- **Live hints** automatically analyzes the selected side whenever the tracked position changes and is on by default for new installations. Turn it off for manual analysis with **Find a move**. Existing saved settings are respected; if you previously turned it off, turn it back on once.
- **Play as** defaults to the side at the bottom of the board. Choose White, Black, or Both sides for analysis instead. The arrow is oriented with the board.
- **Move style** lets you choose Engine or Practical. Practical compares up to eight engine lines at the same search depth and uses a position-stable weighted selection, with modest preferences for development, castling and central play. Lower strengths allow more varied and sometimes significantly weaker choices; select **Practical · varied** and **Gentle** for the most variation. If the search yields insufficient comparable lines, or a mate score, it falls back to the engine best move. This is a heuristic, not a model trained on human games; it cannot guarantee any accuracy percentage, human-like play or evade fair-play detection. No moves are played automatically.
- **Engine strength** sets Stockfish's skill level in Engine mode; in Practical mode it controls both the allowed evaluation loss and how strongly better moves are preferred (Maximum always uses the engine best move). These levels are not calibrated Elo ratings. Search depth and time remain capped for responsiveness.
- On Chess.com, when the site exposes its full position, the extension checks it against the visible pieces and uses it to sync even after opening mid-game. Otherwise, the extension assumes a visible standard starting position represents a fresh game and then follows one legal move at a time. If the site position is unavailable, opening mid-game, skipping moves, replacing the board, or navigating a variation may require a full FEN to resume. Under **Position out of sync?**, paste all six FEN fields for the position currently displayed. The piece placement is checked against the board, but you must supply accurate side-to-move, castling, en passant and counters. A board image alone cannot establish those details. For custom starting positions, use FEN even if the pieces happen to match the starting layout.
- Detection supports the standard 2D board markup on Chess.com and Lichess. It does not support every page, board theme, variant, or other chess site; site changes can break detection. Don't rely on it for critical or competitive decisions. The board must be visible and large enough to read.

**Fair play:** Chess sites generally prohibit engine assistance in live games against other people, including rated games. Use this only in analysis, study, or other practice where both the site and other participants permit engine assistance. You are responsible for checking the applicable rules.

## Development

Requires Node 18+.

```sh
npm ci
npm run build
npm test
```

Reload the unpacked extension and refresh the chess page after rebuilding. `src/` contains the board adapters, position tracker, overlay and panel; `dist/` contains the browser-ready bundles. The tests exercise board extraction from representative markup, position tracking, FEN validation and the bundled engine. They do not replace live end-to-end testing against Chess.com and Lichess, whose markup may change.

## Third-party software

- [Stockfish.js 11](https://github.com/nmrugg/stockfish.js/tree/v11.0.0), GPL: `vendor/stockfish.asm.js` is the unmodified npm distribution. The full license is in `vendor/stockfish-license.txt`. The corresponding source is available via the linked project and the `stockfish@11.0.0` npm package.
- [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause, bundled into `dist/`. See `vendor/chess-js-license.txt`.
