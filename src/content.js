import { PositionTracker, matchingSiteFen } from './chess-state.js';
import { detectBoard } from './board.js';

const tracker = new PositionTracker();
const origin = chrome.runtime.getURL('').replace(/\/$/, '');
let current = null, lastKey = '', arrow = null, timer = null, drag = null, lastUrl = location.href, boardIdentity = null, panelReady = false, openPending = false;
const root = document.createElement('div');
root.id = 'clearboard-root';
root.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483646;';
const iframe = document.createElement('iframe');
iframe.src = chrome.runtime.getURL('panel.html');
iframe.title = 'Clearboard chess coach';
iframe.style.cssText = 'display:block;border:0;width:64px;height:64px;background:transparent;color-scheme:normal;';
root.append(iframe);
document.documentElement.append(root);
const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
svg.style.cssText = 'position:fixed;z-index:2147483645;pointer-events:none;overflow:visible;';
svg.setAttribute('viewBox','0 0 800 800');
document.documentElement.append(svg);
function send(type, data = {}) { iframe.contentWindow?.postMessage({source:'clearboard-host',type,...data}, origin); }
function draw() {
  svg.replaceChildren();
  if (!current?.board?.isConnected || !arrow) return;
  const r = current.board.getBoundingClientRect();
  Object.assign(svg.style, {left:r.left+'px', top:r.top+'px', width:r.width+'px', height:r.height+'px'});
  const point = sq => {
    let x = sq.charCodeAt(0)-97, y = 8-Number(sq[1]);
    if (current.flipped) { x=7-x; y=7-y; }
    return [x*100+50,y*100+50];
  };
  const [x1,y1] = point(arrow.slice(0,2)), [x2,y2] = point(arrow.slice(2,4));
  const dx=x2-x1, dy=y2-y1, len=Math.hypot(dx,dy), ux=dx/len, uy=dy/len;
  const line=document.createElementNS(svg.namespaceURI,'line');
  for (const [k,v] of Object.entries({x1,y1,x2:x2-ux*25,y2:y2-uy*25,stroke:'#58d6a4','stroke-width':18,'stroke-linecap':'round',opacity:'.9'})) line.setAttribute(k,v);
  const head=document.createElementNS(svg.namespaceURI,'polygon');
  head.setAttribute('points',`${x2},${y2} ${x2-ux*48-uy*25},${y2-uy*48+ux*25} ${x2-ux*48+uy*25},${y2-uy*48-ux*25}`);
  head.setAttribute('fill','#58d6a4'); head.setAttribute('opacity','.95'); svg.append(line,head);
}
function requestSitePositions() {
  if (location.hostname === 'chess.com' || location.hostname.endsWith('.chess.com')) {
    window.postMessage({source:'clearboard-host',type:'request-site-positions'}, location.origin);
  }
}
function scan() {
  if (location.href !== lastUrl) { lastUrl = location.href; tracker.game = null; lastKey = '__refresh__'; }
  const found = detectBoard(document);
  requestSitePositions();
  if ((found?.board || null) !== boardIdentity) { boardIdentity = found?.board || null; tracker.game = null; lastKey = '__refresh__'; }
  // Debounce transient piece animations before committing a position.
  const key = found?.visible || '';
  if (key !== lastKey) {
    lastKey = key; arrow = null; draw(); clearTimeout(timer);
    send('position',{fen:null, visible:null, flipped:!!found?.flipped, board:!!found});
    timer = setTimeout(() => {
      const stable = detectBoard(document);
      if (!stable?.visible || stable.visible !== lastKey) { current = stable; send('position',{fen:null, visible:null, flipped:!!stable?.flipped, board:!!stable}); return; }
      current = stable;
      const fen = tracker.update(stable.visible);
      send('position',{fen, visible:stable.visible, flipped:stable.flipped, board:true});
      draw();
    }, 350);
  } else if (found) {
    const changed = current && (current.flipped !== found.flipped || current.board !== found.board);
    current = found;
    if (changed) send('position',{fen:tracker.game?.fen() || null, visible:found.visible, flipped:found.flipped, board:true});
    draw();
  }
}
window.addEventListener('message', event => {
  if (event.source === window && event.origin === location.origin && event.data?.source === 'clearboard-chesscom-site' && event.data?.type === 'site-positions') {
    const found = detectBoard(document);
    if (!found?.visible || found.visible !== lastKey || !Array.isArray(event.data.fens)) return;
    // If two boards advertise different states with the same pieces, do not guess.
    const fen = matchingSiteFen(event.data.fens, found.visible);
    if (!fen || tracker.game?.fen() === fen) return;
    const error = tracker.setFen(fen, found.visible);
    if (!error) { current=found; arrow=null; draw(); send('position',{fen:tracker.game.fen(),visible:found.visible,flipped:found.flipped,board:true}); }
    return;
  }
  if (event.origin !== origin || event.source !== iframe.contentWindow || event.data?.source !== 'clearboard-panel') return;
  const {type} = event.data;
  if (type === 'ready') { panelReady = true; lastKey = '__refresh__'; scan(); if (openPending) { openPending = false; send('open'); } }
  if (type === 'resize') { iframe.style.width = event.data.open ? '320px':'64px'; iframe.style.height = event.data.open ? Math.min(550, window.innerHeight - 12)+'px':'64px'; }
  if (type === 'drag-start') { const r = root.getBoundingClientRect(); drag = {x:event.data.x, y:event.data.y, left:r.left, top:r.top}; }
  if (type === 'drag-move' && drag) {
    root.style.right='auto'; root.style.bottom='auto';
    root.style.left = Math.max(0, Math.min(window.innerWidth - iframe.offsetWidth, drag.left + event.data.x - drag.x))+'px';
    root.style.top = Math.max(0, Math.min(window.innerHeight - iframe.offsetHeight, drag.top + event.data.y - drag.y))+'px';
  }
  if (type === 'drag-end') drag = null;
  if (type === 'arrow') { arrow = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(event.data.move || '') ? event.data.move : null; draw(); }
  if (type === 'set-fen') {
    const found = detectBoard(document);
    const error = !found?.visible ? 'No readable board found.' : tracker.setFen(event.data.fen || '', found.visible);
    if (error) send('fen-error',{error});
    else { current=found; arrow=null; draw(); send('position',{fen:tracker.game.fen(), visible:found.visible, flipped:found.flipped, board:true}); }
  }
});
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type === 'clearboard-open') {
    if (panelReady) send('open'); else openPending = true;
    respond({ready:panelReady});
  }
});
window.addEventListener('scroll',draw,{passive:true}); window.addEventListener('resize',draw,{passive:true});
setInterval(scan,250); scan();
