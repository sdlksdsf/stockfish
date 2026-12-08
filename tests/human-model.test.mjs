import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Chess} from 'chess.js';
import {humanMoveFeatures,predictHumanMove,ratingGroup} from '../src/human-model.js';

test('browser features match Python training features including black, en passant and promotion', () => {
  const cases=readFileSync('tests/human-features.jsonl','utf8').trim().split('\n').map(JSON.parse);
  for (const c of cases) {
    const game=new Chess(c.fen);
    const move=game.moves({verbose:true}).find(x=>`${x.from}${x.to}${x.promotion || ''}`===c.move);
    assert.ok(move,c.move);
    assert.deepEqual(humanMoveFeatures(game,move,c.time,c.elo),c.indices,c.move);
  }
});
test('rating and time controls are checked', () => {
  assert.equal(ratingGroup(599),400); assert.equal(ratingGroup(600),600);
  assert.throws(()=>ratingGroup(399)); assert.throws(()=>ratingGroup(2200));
  const game=new Chess(); assert.throws(()=>humanMoveFeatures(game,game.moves({verbose:true})[0],'bullet',400));
});
test('trained model returns legal moves for either side', () => {
  const model=JSON.parse(readFileSync('models/human-move.json','utf8'));
  for (const t of ['rapid','blitz']) for (const elo of [400,1200,2000]) {
    const game=new Chess();
    for (let i=0;i<4;i++) {
      const move=predictHumanMove(game.fen(),model,t,elo);
      assert.ok(game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4] || 'q'}));
    }
  }
});
