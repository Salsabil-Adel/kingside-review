/** Replay logic tested with the REFERENCE rules (proven by perft) and real game fixtures. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGameFromRaw } from '../../src/services/pgn/buildGame';
import { parsePgnText } from '../../src/services/pgn/tokenizer';
import { validateGame } from '../../src/services/pgn/validateGame';
import {
  canExplore, canGoNext, canGoPrev, currentFen, gameFenAt, initialReplayState, lastMoveSquares, playablePlies, replayReducer, startFen,
  type ReplayAction, type ReplayState,
} from '../../src/replay/model';
import { referenceRules, referenceValidator } from '../support/referenceRules';
import { readPgn } from '../helpers';
import type { ImportedGame } from '../../src/domain/types';

const load = (file: string): ImportedGame => validateGame(buildGameFromRaw(parsePgnText(readPgn(file))[0], 'pgn'), referenceValidator);
const run = (game: ImportedGame, actions: ReplayAction[], from: ReplayState = initialReplayState) =>
  actions.reduce((s, a) => replayReducer(s, a, game, referenceRules), from);

test('every position of the Opera Game matches an independent replay, ply by ply', () => {
  const game = load('opera-game-chesscom.pgn');
  assert.equal(playablePlies(game), 33);
  let s = initialReplayState;
  assert.equal(currentFen(s, game), startFen(game));
  const sans = game.moves.map((m) => m.san);
  let fen = startFen(game);
  for (let i = 0; i < 33; i++) {
    s = run(game, [{ type: 'next' }], s);
    assert.equal(s.ply, i + 1);
    const expected = referenceRules.uciLineToSan(fen, [game.moves[i].uci as string]);
    assert.equal(expected[0], sans[i]);
    fen = currentFen(s, game);
    assert.equal(fen, game.moves[i].fenAfter);
  }
  assert.equal(canGoNext(s, game), false);
  assert.equal(referenceRules.status(currentFen(s, game)).checkmate, true);
});

test('navigation: first / prev / next / last / goto, with clamping', () => {
  const game = load('scholars-mate.pgn'); // 7 plies
  assert.equal(run(game, [{ type: 'last' }]).ply, 7);
  assert.equal(run(game, [{ type: 'last' }, { type: 'first' }]).ply, 0);
  assert.equal(run(game, [{ type: 'last' }, { type: 'prev' }, { type: 'prev' }]).ply, 5);
  assert.equal(run(game, [{ type: 'prev' }]).ply, 0); // cannot go below the start
  assert.equal(run(game, [{ type: 'last' }, { type: 'next' }]).ply, 7); // cannot go past the end
  assert.equal(run(game, [{ type: 'goto', ply: 4 }]).ply, 4);
  assert.equal(run(game, [{ type: 'goto', ply: 99 }]).ply, 7);
  assert.equal(run(game, [{ type: 'goto', ply: -5 }]).ply, 0);
  assert.equal(canGoPrev(initialReplayState), false);
  assert.equal(canGoNext(initialReplayState, game), true);
});

test('last move squares follow the replay (including castling and en passant)', () => {
  const opera = load('opera-game-chesscom.pgn');
  assert.equal(lastMoveSquares(initialReplayState, opera), null);
  assert.deepEqual(lastMoveSquares(run(opera, [{ type: 'goto', ply: 23 }]), opera), { from: 'e1', to: 'c1' });
  const ep = load('en-passant-unfinished.pgn');
  assert.deepEqual(lastMoveSquares(run(ep, [{ type: 'goto', ply: 5 }]), ep), { from: 'e5', to: 'd6' });
});

test('exploring a side line leaves the imported game untouched', () => {
  const game = load('scholars-mate.pgn');
  const before = JSON.stringify(game);
  let s = run(game, [{ type: 'goto', ply: 2 }]); // after 1.e4 e5
  s = run(game, [{ type: 'play', from: 'g1', to: 'f3' }, { type: 'play', from: 'b8', to: 'c6' }], s);
  assert.deepEqual(s.line.map((m) => m.san), ['Nf3', 'Nc6']);
  assert.equal(s.ply, 2);
  assert.equal(currentFen(s, game).split(' ')[1], 'w');
  assert.deepEqual(lastMoveSquares(s, game), { from: 'b8', to: 'c6' });
  assert.equal(JSON.stringify(game), before);
});

test('illegal moves are ignored; prev undoes the line step by step; first/last/goto leave the line', () => {
  const game = load('scholars-mate.pgn');
  let s = run(game, [{ type: 'goto', ply: 2 }]);
  assert.equal(run(game, [{ type: 'play', from: 'e1', to: 'e5' }], s), s); // illegal -> same state object
  s = run(game, [{ type: 'play', from: 'g1', to: 'f3' }, { type: 'play', from: 'b8', to: 'c6' }], s);
  assert.equal(canGoNext(s, game), false); // "next" is off while exploring
  assert.equal(run(game, [{ type: 'next' }], s), s);
  s = run(game, [{ type: 'prev' }], s);
  assert.deepEqual(s.line.map((m) => m.san), ['Nf3']);
  s = run(game, [{ type: 'prev' }], s);
  assert.equal(s.line.length, 0);
  assert.equal(s.ply, 2);
  s = run(game, [{ type: 'play', from: 'g1', to: 'f3' }, { type: 'exitLine' }], s);
  assert.equal(s.line.length, 0);
  s = run(game, [{ type: 'play', from: 'g1', to: 'f3' }, { type: 'last' }], s);
  assert.deepEqual(s, { ply: 7, line: [] });
});

test('exploration works from the very end of a finished game and from the start position', () => {
  const game = load('fools-mate.pgn');
  const atEnd = run(game, [{ type: 'last' }, { type: 'play', from: 'e1', to: 'e2' }]);
  assert.equal(atEnd.line.length, 0); // checkmate: no legal moves, so nothing happens
  const atStart = run(game, [{ type: 'play', from: 'e2', to: 'e4' }]);
  assert.deepEqual(atStart.line.map((m) => m.san), ['e4']);
});

test('promotion needs a chosen piece; the chosen piece is used', () => {
  const game = load('promotion-mate-fen.pgn');
  assert.equal(startFen(game), '7k/P7/6K1/8/8/8/8/8 w - - 0 1');
  assert.equal(run(game, [{ type: 'play', from: 'a7', to: 'a8' }]).line.length, 0);
  const s = run(game, [{ type: 'play', from: 'a7', to: 'a8', promotion: 'r' }]);
  assert.equal(s.line[0].san, 'a8=R#'); // king on g6 covers g7/h7, so the rook promotion is mate too
});

test('black-to-move custom start position replays correctly', () => {
  const game = load('black-to-move-fen.pgn');
  assert.equal(playablePlies(game), 2);
  const s = run(game, [{ type: 'next' }]);
  assert.equal(currentFen(s, game), game.moves[0].fenAfter);
  assert.equal(currentFen(s, game).split(' ')[1], 'w');
});

test('a game that fails midway can still be replayed up to the failure', () => {
  const g = validateGame(buildGameFromRaw(parsePgnText(readPgn('illegal-move.pgn'))[0], 'pgn'), referenceValidator);
  assert.equal(g.validation.state, 'invalid');
  assert.equal(playablePlies(g), 2); // 1.e4 e5 are fine, 2.Qxf7# is not
  assert.equal(run(g, [{ type: 'last' }]).ply, 2);
  assert.equal(currentFen(run(g, [{ type: 'last' }]), g), g.moves[1].fenAfter);
  assert.equal(gameFenAt(g, 5), startFen(g)); // out-of-range ply falls back safely
});

test('variant games show their start position but cannot be replayed or explored', () => {
  const g = validateGame(
    buildGameFromRaw(parsePgnText('[Variant "Chess960"]\n[SetUp "1"]\n[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1"]\n1. g3 g6 *')[0], 'pgn'),
    referenceValidator,
  );
  assert.equal(playablePlies(g), 0);
  assert.equal(canExplore(g), false);
  assert.equal(currentFen(initialReplayState, g), 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1');
  assert.equal(run(g, [{ type: 'play', from: 'e2', to: 'e4' }]).line.length, 0);
});
