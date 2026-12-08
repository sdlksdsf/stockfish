import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from 'chess.js';
import {parseEngineInfo,choosePracticeMove} from '../src/practice-style.js';

const fen = new Chess().fen();
const candidates = [
  ['e2e4',50],['d2d4',40],['g1f3',30],['c2c4',20],
  ['b1c3',0],['a2a3',-40],['h2h3',-100],['g2g3',-190]
].map(([uci,score],i) => ({depth:8,index:i+1,type:'cp',score,uci}));

test('parses complete MultiPV info and rejects bounds', () => {
  assert.deepEqual(parseEngineInfo('info depth 8 seldepth 12 multipv 2 score cp -17 nodes 123 time 40 pv g1f3 e7e5'),{depth:8,index:2,type:'cp',score:-17,uci:'g1f3'});
  assert.equal(parseEngineInfo('info depth 8 multipv 1 score cp 20 lowerbound nodes 1 pv e2e4'),null);
  assert.equal(parseEngineInfo('info depth 8 multipv 1 score cp 20 upperbound nodes 1 pv e2e4'),null);
  assert.deepEqual(parseEngineInfo('info depth 8 multipv 1 score mate 2 pv e2e4'),{depth:8,index:1,type:'mate',score:2,uci:'e2e4'});
});
test('lower levels choose varied legal moves within their evaluation budgets', () => {
  const samples = Array.from({length:1000},(_,i) => (i+0.5)/1000);
  const choices = level => samples.map(x => choosePracticeMove(fen,'e2e4',candidates,level,()=>x));
  const gentle = choices(4), strong = choices(16);
  assert.ok(new Set(gentle).size > new Set(strong).size);
  assert.ok(gentle.some(x => x !== 'e2e4'));
  assert.ok(gentle.includes('g2g3'));
  assert.ok(!strong.includes('g2g3'));
  for (const uci of gentle) assert.ok(new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4)}));
  assert.equal(choosePracticeMove(fen,'e2e4',candidates,20,()=>0.99),'e2e4');
});
test('selection is stable for the same position and level', () => {
  const first=choosePracticeMove(fen,'e2e4',candidates,4);
  assert.equal(first,choosePracticeMove(fen,'e2e4',candidates,4));
  assert.equal(first,choosePracticeMove(fen.replace(' 0 1',' 4 7'),'e2e4',candidates,4));
});
test('uses deepest complete iteration, not partial deeper lines', () => {
  const deeper=[{depth:9,index:1,type:'cp',score:200,uci:'a2a3'}];
  assert.equal(choosePracticeMove(fen,'e2e4',[...candidates,...deeper],4,()=>0),'e2e4');
  assert.equal(choosePracticeMove(fen,'e2e4',deeper,4),'e2e4');
});
test('falls back for mate, missing or illegal top lines', () => {
  assert.equal(choosePracticeMove(fen,'e2e4',[],4),'e2e4');
  const mate = candidates.map(x => x.index === 1 ? {...x,type:'mate',score:1} : x);
  assert.equal(choosePracticeMove(fen,'e2e4',mate,4),'e2e4');
  const illegal = candidates.map(x => x.index === 1 ? {...x,uci:'e2e5'} : x);
  assert.equal(choosePracticeMove(fen,'e2e4',illegal,4),'e2e4');
});
