#!/usr/bin/env python3
"""Additional held-out-mover evaluation and rating-conditioning sanity check."""
import argparse, collections, json, random
from train import games, move_features

def main(args):
    model=json.load(open(args.model)); weights=model['weights']; stats=collections.Counter(); groups=collections.defaultdict(collections.Counter); rng=random.Random(8751)
    for game,t,ratings,held,split in games(args.zip,stats):
        if split!='test': continue
        board=game.board(); offset=rng.randrange(8)
        for ply,move in enumerate(game.mainline_moves()):
            side=0 if board.turn else 1
            if ply%8==offset and ply<160 and held[side] and rng.random()<args.sample:
                moves=list(board.legal_moves)
                if len(moves)>1:
                    # Compare the intended rating with a fixed 1000-1199 input.
                    values=[]; reference=[]
                    for m in moves:
                        values.append(sum(weights[i] for i in move_features(board,m,t,ratings[side])))
                        reference.append(sum(weights[i] for i in move_features(board,m,t,1000)))
                    actual=moves[max(range(len(moves)),key=values.__getitem__)]
                    fixed=moves[max(range(len(moves)),key=reference.__getitem__)]
                    key=f'{t}:{min(2000,ratings[side]//200*200)}'; cat=groups[key]
                    cat['n']+=1; cat['conditioned_correct']+=int(actual==move); cat['fixed_correct']+=int(fixed==move); cat['different_moves']+=int(fixed!=actual)
                    cat['opening' if ply<10 else 'later']+=1
            board.push(move)
    result={k:dict(v) for k,v in sorted(groups.items())}
    print(json.dumps({'method':'Held-out-mover positions; compare matched rating input with fixed 1000 rating on identical positions. Opponents may appear in training.','bands':result},indent=2))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('zip');p.add_argument('--model',default='models/human-move.json');p.add_argument('--sample',type=float,default=0.15);main(p.parse_args())
