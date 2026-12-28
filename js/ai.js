/*
 * Gomoku Master — strong AI engine
 * Pattern-based positional evaluation + alpha-beta minimax with iterative deepening.
 * No external dependencies. Works in browser and Node.js.
 */
(function (global) {
  'use strict';

  var N = 15;
  var EMPTY = 0, BLACK = 1, WHITE = 2;
  var DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

  // Shape scores (centi-ish units)
  var SCORE = {
    FIVE: 100000000,
    LIVE_FOUR: 5000000,
    RUSH_FOUR: 300000,
    LIVE_THREE: 120000,
    SLEEP_THREE: 18000,
    LIVE_TWO: 5000,
    SLEEP_TWO: 600,
    ONE: 40
  };

  function inBoard(x, y) {
    return x >= 0 && x < N && y >= 0 && y < N;
  }

  function opponent(color) {
    return color === BLACK ? WHITE : BLACK;
  }

  function checkWin(board, x, y, color) {
    for (var d = 0; d < DIRS.length; d++) {
      var dx = DIRS[d][0], dy = DIRS[d][1];
      var count = 1;
      for (var s = 1; s < 5; s++) {
        var nx = x + dx * s, ny = y + dy * s;
        if (inBoard(nx, ny) && board[ny][nx] === color) count++; else break;
      }
      for (s = 1; s < 5; s++) {
        nx = x - dx * s; ny = y - dy * s;
        if (inBoard(nx, ny) && board[ny][nx] === color) count++; else break;
      }
      if (count >= 5) return true;
    }
    return false;
  }

  function boardFull(board) {
    for (var y = 0; y < N; y++)
      for (var x = 0; x < N; x++)
        if (board[y][x] === EMPTY) return false;
    return true;
  }

  // All empty cells where placing `color` immediately makes five.
  function findWinningMoves(board, color) {
    var res = [];
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        if (board[y][x] !== EMPTY) continue;
        board[y][x] = color;
        var win = checkWin(board, x, y, color);
        board[y][x] = EMPTY;
        if (win) res.push([x, y]);
      }
    }
    return res;
  }

  // Candidate cells near existing stones (Chebyshev distance <= range).
  function getCandidates(board, range) {
    range = range || 2;
    var seen = {};
    var hasStone = false;
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        if (board[y][x] === EMPTY) continue;
        hasStone = true;
        for (var dy = -range; dy <= range; dy++) {
          for (var dx = -range; dx <= range; dx++) {
            var nx = x + dx, ny = y + dy;
            if (inBoard(nx, ny) && board[ny][nx] === EMPTY) {
              seen[nx + ',' + ny] = [nx, ny];
            }
          }
        }
      }
    }
    if (!hasStone) return [[7, 7]];
    return Object.keys(seen).map(function (k) { return seen[k]; });
  }

  function shapeScore(count, openEnds) {
    if (count >= 5) return SCORE.FIVE;
    if (count === 4) {
      if (openEnds === 2) return SCORE.LIVE_FOUR;
      if (openEnds === 1) return SCORE.RUSH_FOUR;
      return 0;
    }
    if (count === 3) {
      if (openEnds === 2) return SCORE.LIVE_THREE;
      if (openEnds === 1) return SCORE.SLEEP_THREE;
      return 0;
    }
    if (count === 2) {
      if (openEnds === 2) return SCORE.LIVE_TWO;
      if (openEnds === 1) return SCORE.SLEEP_TWO;
      return 0;
    }
    return SCORE.ONE;
  }

  // Score a whole line segment of one color; segment processed only at its head.
  function evalColor(board, color) {
    var score = 0;
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        if (board[y][x] !== color) continue;
        for (var d = 0; d < DIRS.length; d++) {
          var dx = DIRS[d][0], dy = DIRS[d][1];
          var px = x - dx, py = y - dy;
          if (inBoard(px, py) && board[py][px] === color) continue; // not head
          var count = 0, cx = x, cy = y;
          while (inBoard(cx, cy) && board[cy][cx] === color) {
            count++; cx += dx; cy += dy;
          }
          var headOpen = inBoard(px, py) && board[py][px] === EMPTY;
          var tailOpen = inBoard(cx, cy) && board[cy][cx] === EMPTY;
          var openEnds = (headOpen ? 1 : 0) + (tailOpen ? 1 : 0);
          score += shapeScore(count, openEnds);
        }
      }
    }
    return score;
  }

  // Static evaluation from AI perspective.
  function evaluateBoard(board, aiColor) {
    var hu = opponent(aiColor);
    var aiScore = evalColor(board, aiColor);
    var huScore = evalColor(board, hu);
    // Slightly weight defense: punish opponent threats a touch more.
    return aiScore * 1.05 - huScore * 1.1;
  }

  // Potential score of placing `color` at (x,y) — used for move ordering.
  function pointScore(board, x, y, color) {
    var total = 0;
    for (var d = 0; d < DIRS.length; d++) {
      var dx = DIRS[d][0], dy = DIRS[d][1];
      var count = 1, openEnds = 0;
      for (var s = 1; s < 5; s++) {
        var nx = x + dx * s, ny = y + dy * s;
        if (inBoard(nx, ny) && board[ny][nx] === color) count++;
        else {
          if (inBoard(nx, ny) && board[ny][nx] === EMPTY) openEnds++;
          break;
        }
      }
      for (s = 1; s < 5; s++) {
        nx = x - dx * s; ny = y - dy * s;
        if (inBoard(nx, ny) && board[ny][nx] === color) count++;
        else {
          if (inBoard(nx, ny) && board[ny][nx] === EMPTY) openEnds++;
          break;
        }
      }
      total += shapeScore(count, openEnds);
    }
    // Center bias
    var centerBias = 14 - (Math.abs(x - 7) + Math.abs(y - 7));
    return total + centerBias * 3;
  }

  function orderMoves(board, mover, aiColor) {
    var moves = getCandidates(board, 2);
    var hu = opponent(mover);
    moves.forEach(function (m) {
      var atk = pointScore(board, m[0], m[1], mover);
      var def = pointScore(board, m[0], m[1], hu);
      m._score = atk + def * 0.9;
    });
    moves.sort(function (a, b) { return b._score - a._score; });
    return moves;
  }

  var TimeUp = function () { this.name = 'TimeUp'; };

  function minimax(board, depth, alpha, beta, maximizing, aiColor, deadline, stats) {
    if (Date.now() > deadline) throw new TimeUp();
    if (stats) stats.nodes++;
    var mover = maximizing ? aiColor : opponent(aiColor);
    var moves = orderMoves(board, mover, aiColor);
    if (moves.length === 0) return 0;

    if (maximizing) {
      var best = -Infinity;
      for (var i = 0; i < moves.length; i++) {
        var x = moves[i][0], y = moves[i][1];
        board[y][x] = aiColor;
        var score;
        if (checkWin(board, x, y, aiColor)) {
          score = SCORE.FIVE - (100 - depth);
        } else if (depth <= 1) {
          score = evaluateBoard(board, aiColor);
        } else {
          score = minimax(board, depth - 1, alpha, beta, false, aiColor, deadline, stats);
        }
        board[y][x] = EMPTY;
        if (score > best) best = score;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      var worst = Infinity;
      for (i = 0; i < moves.length; i++) {
        x = moves[i][0]; y = moves[i][1];
        board[y][x] = opponent(aiColor);
        var score;
        if (checkWin(board, x, y, opponent(aiColor))) {
          score = -SCORE.FIVE + (100 - depth);
        } else if (depth <= 1) {
          score = evaluateBoard(board, aiColor);
        } else {
          score = minimax(board, depth - 1, alpha, beta, true, aiColor, deadline, stats);
        }
        board[y][x] = EMPTY;
        if (score < worst) worst = score;
        if (worst < beta) beta = worst;
        if (beta <= alpha) break;
      }
      return worst;
    }
  }

  // Difficulty presets
  var LEVELS = {
    easy: { depth: 1, timeMs: 400 },
    normal: { depth: 2, timeMs: 1200 },
    master: { depth: 4, timeMs: 2600 }
  };

  function chooseMove(board, aiColor, level) {
    var preset = LEVELS[level] || LEVELS.master;
    var human = opponent(aiColor);
    var stats = { nodes: 0 };

    // 1. Immediate win
    var win = findWinningMoves(board, aiColor);
    if (win.length) return { move: win[0], score: SCORE.FIVE, level: level, stats: stats };

    // 2. Block opponent immediate win
    var block = findWinningMoves(board, human);
    if (block.length) return { move: block[0], score: SCORE.RUSH_FOUR, level: level, stats: stats };

    // 3. Empty board: take center
    var hasStone = false;
    for (var y = 0; y < N && !hasStone; y++)
      for (var x = 0; x < N; x++)
        if (board[y][x] !== EMPTY) { hasStone = true; break; }
    if (!hasStone) return { move: [7, 7], score: 0, level: level, stats: stats };

    var deadline = Date.now() + preset.timeMs;
    var rootMoves = orderMoves(board, aiColor, aiColor);
    var bestMove = rootMoves[0];
    var bestScore = -Infinity;

    for (var depth = 2; depth <= preset.depth; depth++) {
      var alpha = -Infinity, beta = Infinity;
      var depthBest = -Infinity, depthMove = rootMoves[0];
      try {
        for (var i = 0; i < rootMoves.length; i++) {
          var mx = rootMoves[i][0], my = rootMoves[i][1];
          board[my][mx] = aiColor;
          var score;
          if (checkWin(board, mx, my, aiColor)) {
            score = SCORE.FIVE - (100 - depth);
          } else {
            score = minimax(board, depth - 1, alpha, beta, false, aiColor, deadline, stats);
          }
          board[my][mx] = EMPTY;
          if (score > depthBest) { depthBest = score; depthMove = [mx, my]; }
          if (depthBest > alpha) alpha = depthBest;
        }
        bestMove = depthMove; bestScore = depthBest;
      } catch (e) {
        if (e instanceof TimeUp) break;
        throw e;
      }
      if (Date.now() > deadline) break;
    }

    return { move: bestMove, score: bestScore, level: level, stats: stats };
  }

  var Engine = {
    N: N, EMPTY: EMPTY, BLACK: BLACK, WHITE: WHITE,
    DIRS: DIRS,
    inBoard: inBoard,
    opponent: opponent,
    checkWin: checkWin,
    boardFull: boardFull,
    findWinningMoves: findWinningMoves,
    evaluateBoard: evaluateBoard,
    chooseMove: chooseMove,
    LEVELS: LEVELS
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Engine;
  } else {
    global.GomokuAI = Engine;
  }
})(typeof window !== 'undefined' ? window : this);
