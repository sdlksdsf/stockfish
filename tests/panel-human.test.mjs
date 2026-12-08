import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {Chess} from 'chess.js';

test('human mode analyzes current position locally and ignores stale model responses', async () => {
  const dom=new JSDOM(readFileSync('panel.html','utf8'),{url:'https://example.test/panel.html',runScripts:'outside-only'});
  const w=dom.window, output=[]; let resolveFetch;
  const model=JSON.parse(readFileSync('models/human-move.json','utf8'));
  w.parent.postMessage=data=>output.push(data);
  w.chrome={runtime:{getURL:path=>`https://example.test/${path}`},storage:{local:{get:(_,cb)=>cb({clearboard:{live:true,side:'both',style:'human',rating:'400',time:'rapid'}}),set(){}}}};
  w.fetch=()=>new Promise(resolve=>{resolveFetch=()=>resolve({ok:true,json:async()=>model});});
  w.Worker=class {constructor(){throw Error('Human mode must not start Stockfish');}};
  w.eval(readFileSync('dist/panel.js','utf8'));
  const send=fen=>w.dispatchEvent(new w.MessageEvent('message',{source:w,data:{source:'clearboard-host',type:'position',fen,visible:fen.split(' ')[0],flipped:false,board:true}}));
  const game=new Chess(); send(game.fen()); game.move('e4'); send(game.fen());
  resolveFetch(); await new Promise(resolve=>setTimeout(resolve,50));
  assert.notEqual(w.document.querySelector('#move').textContent,'Thinking…');
  assert.notEqual(w.document.querySelector('#move').textContent,'Unavailable');
  const arrows=output.filter(x=>x.type==='arrow' && x.move);
  assert.equal(arrows.length,1);
  assert.ok(game.move({from:arrows[0].move.slice(0,2),to:arrows[0].move.slice(2,4)}));
  assert.equal(w.document.querySelector('#rating-row').hidden,false);
  w.document.querySelector('#live').checked=false;
  w.document.querySelector('#live').dispatchEvent(new w.Event('change'));
  assert.equal(output.at(-1).move,null);
  w.close();
});
