import { Chess } from 'chess.js';
import { parseEngineInfo, choosePracticeMove } from './practice-style.js';
import { predictHumanMove } from './human-model.js';
const $ = id => document.getElementById(id);
let state = {fen:null, visible:null, flipped:false, board:false}, worker = null, generation = 0, watchdog = null;
let settings = {live:true, side:'auto', strength:'10', style:'engine', rating:'1000', time:'rapid'};
let lastSignature = '', humanModelPromise = null;
function loadHumanModel() {
  if (!humanModelPromise) humanModelPromise = fetch(chrome.runtime.getURL('models/human-move.json')).then(r => { if (!r.ok) throw Error('Model unavailable'); return r.json(); }).catch(e => { humanModelPromise=null; throw e; });
  return humanModelPromise;
}
const send = (type, data={}) => parent.postMessage({source:'clearboard-panel',type,...data}, '*');
function open(value) { $('launcher').hidden=value; $('panel').hidden=!value; send('resize',{open:value}); }
const header = document.querySelector('header');
header.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; header.setPointerCapture(e.pointerId); send('drag-start',{x:e.screenX,y:e.screenY}); });
header.addEventListener('pointermove', e => { if (header.hasPointerCapture(e.pointerId)) send('drag-move',{x:e.screenX,y:e.screenY}); });
header.addEventListener('pointerup', e => { send('drag-end'); });
header.addEventListener('pointercancel', e => { send('drag-end'); });
$('launcher').onclick = () => open(true); $('close').onclick = () => open(false);
function stop() { generation++; clearTimeout(watchdog); watchdog=null; if (worker) worker.terminate(); worker=null; send('arrow',{move:null}); }
function eligible() { if (!state.fen) return false; const turn = state.fen.split(' ')[1]; return settings.side === 'both' || turn === (settings.side === 'auto' ? (state.flipped ? 'b' : 'w') : settings.side); }
function render() {
  $('live').checked=settings.live; $('side').value=settings.side; $('strength').value=settings.strength; $('style').value=settings.style;
  $('rating').value=settings.rating; $('time').value=settings.time;
  $('strength-row').hidden=settings.style==='human'; $('rating-row').hidden=settings.style!=='human'; $('time-row').hidden=settings.style!=='human';
  $('status').textContent = !state.board ? 'Looking for a board' : !state.fen ? 'Position needs syncing' : 'Position synced';
  $('turn').textContent = state.fen ? (state.fen.split(' ')[1] === 'w' ? 'WHITE TO MOVE' : 'BLACK TO MOVE') : '—';
  $('analyze').disabled = !state.fen || !eligible();
}
function resetMessage() {
  $('move').textContent='—';
  $('explanation').textContent = !state.board ? 'Open a supported chess board to get started.' : !state.fen ? 'Start from the initial position, or sync a FEN below.' : !eligible() ? 'Waiting for your selected side to move.' : settings.live ? 'Live hints are on. Analyzing your side automatically.' : 'Live hints are off. Find a move to explore the position.';
}
function showMove(game, uci, suffix='') {
  const move=game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4] || 'q'});
  if (!move) throw Error('No legal move');
  $('move').textContent=move.san;
  let note = `${move.from} → ${move.to}`;
  if (suffix) note += ` · ${suffix}`;
  else if (move.isKingsideCastle() || move.isQueensideCastle()) note += ' · Castle to bring your king to safety.';
  else if (move.isPromotion()) note += ` · Promote your pawn to a ${ {q:'queen',r:'rook',b:'bishop',n:'knight'}[move.promotion]}.`;
  else if (move.captured) note += ` · Capture the ${ {p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen'}[move.captured] || 'piece'}.`;
  else if (move.san.includes('+') || move.san.includes('#')) note += ' · This move gives check.';
  else note += ' · Explore the position from here.';
  $('explanation').textContent=note;
  send('arrow',{move:uci});
}
function analyze() {
  if (!state.fen || !eligible()) return;
  stop();
  const game = new Chess(state.fen);
  if (game.isGameOver()) { $('move').textContent='Game over'; $('explanation').textContent='There are no moves to suggest in this position.'; return; }
  const searchFen = state.fen, id = generation;
  $('move').textContent='Thinking…'; $('explanation').textContent='Calculating locally on your device.';
  if (settings.style === 'human') {
    const rating=Number(settings.rating), time=settings.time;
    loadHumanModel().then(model => {
      if (generation!==id || state.fen!==searchFen) return;
      const uci=predictHumanMove(searchFen,model,time,rating);
      if (!uci) throw Error('No move');
      showMove(game,uci,'Experimental human-game model; not Elo calibrated.');
    }).catch(() => {
      if (generation!==id || state.fen!==searchFen) return;
      stop(); $('move').textContent='Unavailable'; $('explanation').textContent='The human-game model could not be loaded. Reload the extension and page.';
    });
    return;
  }
  worker = new Worker(chrome.runtime.getURL('vendor/stockfish.asm.js'));
  const engine = worker;
  const lines = new Map();
  engine.onerror = () => { if (generation!==id) return; stop(); $('move').textContent='Unavailable'; $('explanation').textContent='The engine could not start. Reload the page and try again.'; };
  engine.onmessage = e => {
    if (generation!==id || state.fen!==searchFen) return;
    const line=String(e.data);
    if (settings.style === 'practice') {
      const info = parseEngineInfo(line);
      if (info && info.index <= 8) lines.set(`${info.depth}:${info.index}`, info);
    }
    if (!line.startsWith('bestmove ')) return;
    const bestmove=line.split(' ')[1];
    const uci=settings.style === 'practice' ? choosePracticeMove(searchFen,bestmove,[...lines.values()],Number(settings.strength)) : bestmove;
    try {
      showMove(game,uci); clearTimeout(watchdog); watchdog=null; engine.terminate(); if (worker===engine) worker=null;
    } catch { stop(); $('move').textContent='No move'; $('explanation').textContent='Could not find a legal move for this position.'; }
  };
  // The single-threaded Stockfish.js build already defaults to one thread.
  // Sending its Threads option can hang this version, even when setting it to 1.
  watchdog = setTimeout(() => {
    if (generation !== id) return;
    stop(); $('move').textContent='Timed out';
    $('explanation').textContent='The engine did not respond. Try again or reload the page.';
  }, 20000);
  engine.postMessage('uci');
  engine.postMessage(`setoption name Skill Level value ${settings.style === 'practice' ? 20 : settings.strength}`);
  if (settings.style === 'practice') engine.postMessage('setoption name MultiPV value 8');
  engine.postMessage(`position fen ${searchFen}`);
  engine.postMessage('go depth 12 movetime 1800');
}
function save() { chrome.storage.local.set({clearboard:settings}); }
for (const id of ['live','side','strength','style','rating','time']) $(id).addEventListener('change', () => {
  settings[id] = id === 'live' ? $(id).checked : $(id).value; save(); stop(); render(); resetMessage(); if (settings.live && eligible()) analyze();
});
$('analyze').onclick=analyze;
$('sync').onclick=()=> { $('fen-error').textContent=''; send('set-fen',{fen:$('fen').value}); };
window.addEventListener('message', event => {
  if (event.source!==parent || event.data?.source!=='clearboard-host') return;
  const msg=event.data;
  if (msg.type==='open') open(true);
  if (msg.type==='fen-error') $('fen-error').textContent=msg.error;
  if (msg.type==='position') {
    state={fen:msg.fen, visible:msg.visible, flipped:msg.flipped, board:msg.board};
    const signature = JSON.stringify(state);
    if (signature===lastSignature) return;
    lastSignature=signature; stop(); render(); resetMessage();
    if (state.fen) $('fen-error').textContent='';
    if (settings.live && eligible()) analyze();
  }
});
chrome.storage.local.get('clearboard', result => {
  settings={...settings,...result.clearboard}; render(); resetMessage(); send('ready');
});
