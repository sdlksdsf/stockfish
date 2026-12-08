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
- **Human-data · experimental** uses a small supervised move-ranking model trained on human Chess.com games, not Stockfish. Select Rapid or Blitz and a 200-point rating band from 400–2199. It ranks legal moves and deterministically selects the top-ranked one. It has **not** been shown to play at the selected Elo, reproduce human behavior or reach a given game accuracy; the accuracy of its move predictions is not Chess.com game accuracy. Rapid data above 1800 is especially limited. It is not an evasion tool.

### Human-data model: dataset and validation

The experimental model is a sparse linear model trained with pairwise logistic updates on human moves versus randomly chosen legal alternatives. The dataset was the [60,000+ Chess.com game dataset](https://www.kaggle.com/datasets/adityajha1504/chesscom-user-games-60000-games) supplied separately by the user. Of 66,879 CSV records, the training pipeline keeps rated, standard chess rapid/blitz games with compatible time controls and both ratings in 400–2199; it removes duplicate links and games with invalid PGNs. It used 22,135 training games and 233,868 sampled positions, balanced approximately evenly between White and Black, with separate rapid/blitz and rating-band features. Source games and usernames are not included in this repository or extension.

The test set holds out players by a hash of their username; games involving a held-out player are excluded from training, and only held-out players' moves are evaluated. Opponents in those test games may also appear in training; repeated standard positions and openings can appear in both sets. On 23,502 sampled held-out positions, the model's top-ranked legal move matched the actual move **26.1%** of the time; choosing uniformly from legal moves would match **5.6%** on average. This weak baseline is not a measure of playing strength or a comparison with established human-prediction models. An additional small rating-conditioning check showed mixed results compared with using a fixed rating, and the 2000–2199 rapid test band contains just 22 positions in the main evaluation. Do not interpret the selector as a validated Elo or accuracy setting. Details: `training/run-report.json` and `training/rating-evaluation.json`.

To reproduce training with the separately obtained ZIP: create a Python virtual environment, install `training/requirements.txt`, then run `.venv/bin/python training/train.py /path/to/archive.zip`. Run `training/evaluate.py` for the additional rating-conditioning check. The training is CPU-oriented and can take several minutes. The model includes no raw games.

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
