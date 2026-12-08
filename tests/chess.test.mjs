import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { PositionTracker, boardFen, placement, START, matchingSiteFen } from '../src/chess-state.js';
import { detectBoard } from '../src/board.js';
import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';

test('tracks legal moves including en passant and castling rights', () => {
  const tracker = new PositionTracker(), game = new Chess();
  assert.equal(tracker.update(placement(START)), START);
  for (const san of ['e4','a6','e5','d5','exd6','exd6','Nf3','Nf6','Be2','Be7','O-O']) {
    game.move(san); assert.equal(tracker.update(placement(game.fen())),game.fen(),san);
  }
  assert.equal(tracker.game.fen().split(' ')[2], 'kq');
});
test('unknown positions are not guessed; a full matching FEN can resync', () => {
  const tracker = new PositionTracker(), game = new Chess(); game.move('e4');
  assert.equal(tracker.update(placement(game.fen())),null);
  assert.match(tracker.setFen(placement(game.fen()),placement(game.fen())),/six/);
  assert.match(tracker.setFen(START,placement(game.fen())),/match/);
  assert.equal(tracker.setFen(game.fen(),placement(game.fen())),null);
  game.move('c5'); assert.equal(tracker.update(placement(game.fen())),game.fen());
});
test('skipped moves invalidate the position rather than guessing metadata', () => {
  const tracker = new PositionTracker(), game = new Chess(); tracker.update(placement(game.fen()));
  game.move('e4'); game.move('e5'); assert.equal(tracker.update(placement(game.fen())),null);
});
test('builds placement and rejects duplicate squares', () => {
  assert.equal(boardFen([{square:'a1',piece:'K'},{square:'h8',piece:'k'}]),'7k/8/8/8/8/8/8/K7');
  assert.equal(boardFen([{square:'a1',piece:'K'},{square:'a1',piece:'k'}]),null);
});
test('reads chess.com pieces and orientation', () => {
  const dom = new JSDOM('<chess-board class="flipped"><div class="piece wk square-51"></div><div class="piece bk square-58"></div></chess-board>');
  const board=dom.window.document.querySelector('chess-board'); board.getBoundingClientRect=()=>({width:400,height:400});
  const found=detectBoard(dom.window.document);
  assert.equal(found.visible,'4k3/8/8/8/8/8/8/4K3'); assert.equal(found.flipped,true);
});
test('reads lichess piece coordinates on a flipped board', () => {
  const dom = new JSDOM('<div class="orientation-black"><cg-board><piece class="white king"></piece><piece class="black king"></piece></cg-board></div>');
  const doc=dom.window.document, board=doc.querySelector('cg-board'); board.getBoundingClientRect=()=>({width:800,height:800,left:0,top:0});
  const [w,b]=doc.querySelectorAll('piece'); w.getBoundingClientRect=()=>({left:300,top:0,width:100,height:100}); b.getBoundingClientRect=()=>({left:300,top:700,width:100,height:100});
  const found=detectBoard(doc); assert.equal(found.visible,'4k3/8/8/8/8/8/8/4K3'); assert.equal(found.flipped,true);
});
test('bundled Stockfish returns a legal move', {timeout:10000}, async () => {
  const require=createRequire(import.meta.url), engine=require('../vendor/stockfish.asm.js')();
  const result=await new Promise(resolve=> {engine.onmessage=line=>{if (line.startsWith('bestmove ')) resolve(line.split(' ')[1]);};engine.postMessage('uci');engine.postMessage('position startpos');engine.postMessage('go depth 3');});
  const game=new Chess(); assert.ok(game.move({from:result.slice(0,2),to:result.slice(2,4),promotion:result[4] || 'q'}));
});

test('bundled engine responds through its browser worker interface', {timeout:10000}, async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const { webcrypto } = await import('node:crypto');
  let resolveMove;
  const result = new Promise(resolve => { resolveMove=resolve; });
  const context = {console, setTimeout, clearTimeout, setInterval, clearInterval, performance, TextDecoder, TextEncoder, WebAssembly, crypto:webcrypto, importScripts(){}, onmessage:null,
    postMessage(line){if (line.startsWith('bestmove ')) resolveMove(line.split(' ')[1]);}};
  context.self=context; context.location={href:'chrome-extension://test/vendor/stockfish.asm.js',hash:''};
  vm.createContext(context); vm.runInContext(readFileSync('vendor/stockfish.asm.js','utf8'),context);
  for (const data of ['uci','setoption name Skill Level value 10',`position fen ${START}`,'go depth 3 movetime 1800']) context.onmessage({data});
  const move=await result; assert.ok(new Chess().move({from:move.slice(0,2),to:move.slice(2,4)}));
});


test('reads alternate chess.com board markup, choosing the largest board', () => {
  const dom = new JSDOM('<chess-board><div class="piece wk square-51"></div><div class="piece bk square-58"></div></chess-board><div id="board-layout-chessboard"><div class="board" flipped="true"><div class="piece wk square-51"></div><div class="piece bk square-58"></div></div></div>');
  const [small, big] = dom.window.document.querySelectorAll('chess-board, .board');
  small.getBoundingClientRect=()=>({width:200,height:200}); big.getBoundingClientRect=()=>({width:500,height:500});
  const found=detectBoard(dom.window.document); assert.equal(found.board,big); assert.equal(found.flipped,true);
});
test('accepts only a unique site FEN matching visible pieces and normalizes it', () => {
  const g = new Chess(); g.move('e4');
  const normalized=g.fen(), ep=normalized.replace(' - 0 1',' e3 0 1');
  assert.equal(matchingSiteFen([ep,normalized],placement(normalized)),normalized);
  assert.equal(matchingSiteFen([START],placement(normalized)),null);
  assert.equal(matchingSiteFen([normalized,normalized.replace(' b ',' w ')],placement(normalized)),null);
  assert.equal(matchingSiteFen(['not fen'],placement(normalized)),null);
});

test('Chess.com page bridge reads game FEN only on a trusted request', async () => {
  const { readFileSync } = await import('node:fs');
  const dom = new JSDOM('<wc-chess-board></wc-chess-board>', {url:'https://www.chess.com/play/computer',runScripts:'outside-only'});
  const { window } = dom, board = window.document.querySelector('wc-chess-board');
  board.getBoundingClientRect=()=>({width:400,height:400}); board.game={getFEN:()=>START};
  let sent; window.postMessage=(message,origin)=>{sent={message,origin}};
  window.eval(readFileSync('src/chesscom-main.js','utf8'));
  window.dispatchEvent(new window.MessageEvent('message',{source:window,origin:'https://www.chess.com',data:{source:'clearboard-host',type:'request-site-positions'}}));
  assert.deepEqual(Array.from(sent.message.fens),[START]); assert.equal(sent.origin,'https://www.chess.com');
  sent=null;
  window.dispatchEvent(new window.MessageEvent('message',{source:window,origin:'https://other.example',data:{source:'clearboard-host',type:'request-site-positions'}}));
  assert.equal(sent,null);
});

test('reads supported data-square piece markup', () => {
  const dom = new JSDOM('<chess-board><div data-piece="wk" data-square="e1"></div><div data-piece="bk" data-square="58"></div></chess-board>');
  dom.window.document.querySelector('chess-board').getBoundingClientRect=()=>({width:400,height:400});
  assert.equal(detectBoard(dom.window.document).visible,'4k3/8/8/8/8/8/8/4K3');
});
