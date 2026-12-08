#!/usr/bin/env python3
"""Train a small, sparse human-move preference model from a Chess.com CSV ZIP.

This is a supervised research baseline, not a calibrated Elo engine. Split by
held-out mover and game, exclude nonstandard/unrated games, and never export names.
"""
import argparse, collections, csv, hashlib, io, json, math, random, re, zipfile
from pathlib import Path
import chess, chess.pgn
import numpy as np

SIZE=1 << 18
RANGES=(400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000)
def group(elo): return min(2000, max(400, int(elo)//200*200))
def heldout(name):
    return int.from_bytes(hashlib.sha256(name.strip().lower().encode()).digest()[:4], 'little') % 10 < 2

def index(s):
    h=2166136261
    for b in s.encode('ascii'):
        h=((h ^ b)*16777619)&0xffffffff
    return h & (SIZE-1)

def move_features(board, move, time, rating):
    black=board.turn == chess.BLACK
    def norm(s): return s ^ (56 if black else 0)
    def sym(piece):
        if piece is None: return '.'
        return piece.symbol().upper() if piece.color == board.turn else piece.symbol().lower()
    frm,to=norm(move.from_square),norm(move.to_square)
    p=sym(board.piece_at(move.from_square)); dest=board.piece_at(move.to_square)
    captured='p' if board.is_en_passant(move) else sym(dest)
    capture=captured.lower() if captured!='.' else '-'
    promo=chess.piece_symbol(move.promotion) if move.promotion else '-'
    stage=min(3,board.fullmove_number//10)
    f=[f'p:{p}',f'f:{p}:{frm}',f't:{p}:{to}',f'm:{p}:{frm}:{to}',
       f'c:{p}:{capture}',f'ct:{p}:{capture}:{to}',f'prom:{promo}',
       f'phase:{stage}:{p}:{to}',f'step:{p}:{(to%8)-(frm%8)}:{(to//8)-(frm//8)}']
    for dx,dy in ((0,1),(0,-1),(1,0),(-1,0),(1,1),(-1,1)):
        x,y=to%8+dx,to//8+dy
        if 0<=x<8 and 0<=y<8:
            sq=(y*8+x) ^ (56 if black else 0)
            f.append(f'n:{p}:{dx}:{dy}:{sym(board.piece_at(sq))}')
    context=f'{time}:{group(rating)}'
    return [index('g:'+x) for x in f]+[index(context+':'+x) for x in f]

def valid_time(t,tc):
    try:
        parts=tc.split('+'); seconds=int(parts[0])+40*(int(parts[1]) if len(parts)==2 else 0)
        return (t=='blitz' and 180<=seconds<600) or (t=='rapid' and 600<=seconds<86400)
    except (ValueError,IndexError): return False

def games(path, stats):
    csv.field_size_limit(10000000); seen=set()
    with zipfile.ZipFile(path) as z:
        members=[n for n in z.namelist() if n.endswith('.csv') and not n.startswith('__MACOSX/')]
        if len(members)!=1: raise ValueError('Expected exactly one CSV in ZIP')
        with z.open(members[0]) as raw:
            for row in csv.DictReader(io.TextIOWrapper(raw,encoding='utf-8-sig',newline='')):
                stats['rows']+=1
                if row.get('time_class') not in ('blitz','rapid') or row.get('rules')!='chess' or row.get('rated','').lower()!='true' or not valid_time(row['time_class'],row.get('time_control','')):
                    stats['excluded_type']+=1; continue
                names=(row.get('white_username','').strip(),row.get('black_username','').strip())
                if not all(names) or '?' in names: stats['excluded_names']+=1; continue
                try: ratings=(int(float(row['white_rating'])),int(float(row['black_rating'])))
                except (ValueError,KeyError): stats['excluded_rating']+=1; continue
                if any(not (400<=r<2200) for r in ratings): stats['excluded_rating']+=1; continue
                pgn=row.get('pgn','')
                key=re.search(r'\[Link "([^"]+)"\]',pgn)
                key=key.group(1) if key else hashlib.sha256(pgn.encode()).hexdigest()
                if key in seen: stats['duplicates']+=1; continue
                seen.add(key)
                try:
                    game=chess.pgn.read_game(io.StringIO(pgn))
                    if game is None or game.errors or game.board().fen()!=chess.Board().fen(): raise ValueError()
                except Exception: stats['bad_pgn']+=1; continue
                test=[heldout(n) for n in names]
                # Training games contain no held-out players. Test only held-out
                # movers. Their opponents may appear in the training population.
                split='test' if any(test) else 'train'
                stats['games_'+split]+=1
                yield game,row['time_class'],ratings,test,split

def score(w,idx): return float(w[idx].sum())

def run(args):
    rng=random.Random(args.seed); weights=np.zeros(SIZE,dtype=np.float32); stats=collections.Counter(); test=[]; by=collections.Counter()
    for game,t,ratings,held,split in games(args.zip,stats):
        board=game.board(); offset=rng.randrange(args.stride)
        for ply,move in enumerate(game.mainline_moves()):
            if move not in board.legal_moves: stats['illegal_pgn']+=1; break
            side=0 if board.turn == chess.WHITE else 1
            # Limit correlated positions per game, while retaining all phases.
            take=(ply % args.stride == offset and ply<160 and (split=='train' or held[side]))
            if take:
                moves=list(board.legal_moves)
                if len(moves)>1:
                    pos=move_features(board,move,t,ratings[side]); label=f'{t}:{group(ratings[side])}'
                    if split=='train':
                        alternatives=[m for m in moves if m!=move]
                        for other in rng.sample(alternatives,min(args.negatives,len(alternatives))):
                            neg=move_features(board,other,t,ratings[side]);
                            delta=score(weights,pos)-score(weights,neg)
                            rate=args.learning_rate/(1+math.exp(max(-20,min(20,delta))))
                            # np.add.at handles feature hash collisions correctly.
                            np.add.at(weights,pos,rate); np.add.at(weights,neg,-rate)
                        by['train:'+label]+=1; stats['train_positions']+=1; stats['train_'+('white' if side==0 else 'black')]+=1
                    else:
                        # Fixed seeded sample to keep validation cost bounded.
                        if rng.random()<args.test_fraction:
                            test.append((board.copy(stack=False),move,t,ratings[side])); by['test:'+label]+=1; stats['test_'+('white' if side==0 else 'black')]+=1
            board.push(move)
    top=uniform=0.; by_test=collections.defaultdict(lambda:[0,0,0.])
    for board,move,t,rating in test:
        moves=list(board.legal_moves); scores=[score(weights,move_features(board,m,t,rating)) for m in moves]
        correct=int(moves[max(range(len(moves)),key=lambda i:scores[i])]==move)
        top+=correct; uniform+=1/len(moves); b=by_test[f'{t}:{group(rating)}']; b[0]+=1; b[1]+=correct; b[2]+=1/len(moves)
    report={'stats':dict(stats),'counts':dict(sorted(by.items())), 'test_positions':len(test), 'top1':top/len(test) if test else None,'uniform_baseline':uniform/len(test) if test else None,
      'test_by_band':{k:{'n':v[0],'top1':v[1]/v[0],'uniform':v[2]/v[0]} for k,v in sorted(by_test.items())},
      'method':'pairwise logistic preference with random legal negatives; held-out-mover split by username hash; hashed features; one pass',
      'seed':args.seed,'stride':args.stride,'negatives':args.negatives,'source_sha256':hashlib.sha256(Path(args.zip).read_bytes()).hexdigest()}
    out=Path(args.out); out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps({'version':1,'size':SIZE,'weights':[round(float(x),6) for x in weights], 'report':report},separators=(',',':')))
    print(json.dumps(report,indent=2),flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('zip');p.add_argument('--out',default='models/human-move.json');p.add_argument('--stride',type=int,default=6);p.add_argument('--negatives',type=int,default=3);p.add_argument('--test-fraction',type=float,default=.3);p.add_argument('--learning-rate',type=float,default=.035);p.add_argument('--seed',type=int,default=1138)
    run(p.parse_args())
