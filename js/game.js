/* Gomoku Master — frontend game controller (mobile-first). */
(function () {
  'use strict';

  var AI = window.GomokuAI;
  var N = AI.N;

  var canvas = document.getElementById('board');
  var ctx = canvas.getContext('2d');
  var statusEl = document.getElementById('status');
  var overlay = document.getElementById('overlay');
  var overlayTitle = document.getElementById('overlay-title');
  var overlaySub = document.getElementById('overlay-sub');
  var levelSel = document.getElementById('level');

  var board, history, gameOver, thinking, level;
  var lastMove = null;
  var winLine = null;

  var humanColor = AI.BLACK;
  var aiColor = AI.WHITE;

  var cssSize = 300, pad = 0, cell = 0;

  function emptyBoard() {
    return Array.from({ length: N }, function () { return Array(N).fill(AI.EMPTY); });
  }

  function reset() {
    board = emptyBoard();
    history = [];
    gameOver = false;
    thinking = false;
    lastMove = null;
    winLine = null;
    level = levelSel.value;
    overlay.classList.add('hidden');
    setStatus('你执黑先行，请落子');
    render();
  }

  function setStatus(text) { statusEl.textContent = text; }

  function resize() {
    var wrap = document.getElementById('board-wrap');
    var avail = Math.min(wrap.clientWidth, 540);
    var dpr = window.devicePixelRatio || 1;
    cssSize = avail;
    canvas.style.width = cssSize + 'px';
    canvas.style.height = cssSize + 'px';
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pad = cssSize / (N + 1);
    cell = (cssSize - 2 * pad) / (N - 1);
    render();
  }

  function gridXY(i) { return pad + i * cell; }

  function drawBoard() {
    ctx.clearRect(0, 0, cssSize, cssSize);
    // grid lines
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 1;
    for (var i = 0; i < N; i++) {
      ctx.beginPath();
      ctx.moveTo(gridXY(0), gridXY(i));
      ctx.lineTo(gridXY(N - 1), gridXY(i));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gridXY(i), gridXY(0));
      ctx.lineTo(gridXY(i), gridXY(N - 1));
      ctx.stroke();
    }
    // star points
    var stars = [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]];
    ctx.fillStyle = '#7a5230';
    stars.forEach(function (p) {
      ctx.beginPath();
      ctx.arc(gridXY(p[0]), gridXY(p[1]), cell * 0.12, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawStone(x, y, color) {
    var cx = gridXY(x), cy = gridXY(y), r = cell * 0.42;
    var g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    if (color === AI.BLACK) {
      g.addColorStop(0, '#555');
      g.addColorStop(1, '#0a0a0a');
    } else {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#c9c9c9');
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawLastMove() {
    if (!lastMove) return;
    var cx = gridXY(lastMove[0]), cy = gridXY(lastMove[1]);
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = lastMove[2] === AI.BLACK ? '#ff5a5a' : '#2f7dff';
    ctx.fill();
  }

  function drawWinLine() {
    if (!winLine) return;
    ctx.strokeStyle = '#e63946';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    var a = winLine[0], b = winLine[winLine.length - 1];
    ctx.beginPath();
    ctx.moveTo(gridXY(a[0]), gridXY(a[1]));
    ctx.lineTo(gridXY(b[0]), gridXY(b[1]));
    ctx.stroke();
    winLine.forEach(function (p) {
      ctx.beginPath();
      ctx.arc(gridXY(p[0]), gridXY(p[1]), cell * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = '#e63946';
      ctx.fill();
    });
  }

  function render() {
    drawBoard();
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        if (board[y][x] !== AI.EMPTY) drawStone(x, y, board[y][x]);
      }
    }
    drawLastMove();
    drawWinLine();
  }

  function collectWinLine(x, y, color) {
    for (var d = 0; d < AI.DIRS.length; d++) {
      var dx = AI.DIRS[d][0], dy = AI.DIRS[d][1];
      var line = [[x, y]];
      var s;
      for (s = 1; s < 5; s++) {
        var nx = x + dx * s, ny = y + dy * s;
        if (AI.inBoard(nx, ny) && board[ny][nx] === color) line.push([nx, ny]); else break;
      }
      for (s = 1; s < 5; s++) {
        nx = x - dx * s; ny = y - dy * s;
        if (AI.inBoard(nx, ny) && board[ny][nx] === color) line.unshift([nx, ny]); else break;
      }
      if (line.length >= 5) return line.slice(0, 5);
    }
    return null;
  }

  function place(x, y, color) {
    board[y][x] = color;
    history.push({ x: x, y: y, color: color });
    lastMove = [x, y, color];
  }

  function afterMove(x, y, color) {
    if (AI.checkWin(board, x, y, color)) {
      gameOver = true;
      winLine = collectWinLine(x, y, color);
      render();
      if (color === humanColor) {
        showResult('你赢了！', '漂亮的五子连珠，大师也甘拜下风。');
      } else {
        showResult('AI 获胜', '再接再厉，悔棋或重新开始挑战大师。');
      }
      return true;
    }
    if (AI.boardFull(board)) {
      gameOver = true;
      render();
      showResult('平局', '棋盘下满了，不分胜负。');
      return true;
    }
    return false;
  }

  function showResult(title, sub) {
    overlayTitle.textContent = title;
    overlaySub.textContent = sub;
    overlay.classList.remove('hidden');
  }

  function humanPlay(x, y) {
    if (thinking || gameOver) return;
    if (!AI.inBoard(x, y) || board[y][x] !== AI.EMPTY) return;
    place(x, y, humanColor);
    render();
    if (afterMove(x, y, humanColor)) return;
    aiTurn();
  }

  function aiTurn() {
    thinking = true;
    setStatus('AI 思考中…');
    setTimeout(function () {
      var result = AI.chooseMove(board, aiColor, level);
      var m = result.move;
      place(m[0], m[1], aiColor);
      thinking = false;
      render();
      if (!afterMove(m[0], m[1], aiColor)) {
        setStatus('轮到你落子');
      }
    }, 80);
  }

  function undo() {
    if (thinking || history.length === 0) return;
    history.pop();
    if (history.length && history[history.length - 1].color === aiColor) history.pop();
    board = emptyBoard();
    history.forEach(function (h) { board[h.y][h.x] = h.color; });
    gameOver = false;
    winLine = null;
    lastMove = history.length ? [history[history.length - 1].x, history[history.length - 1].y, history[history.length - 1].color] : null;
    overlay.classList.add('hidden');
    setStatus('轮到你落子');
    render();
  }

  function onPointer(e) {
    e.preventDefault();
    var rect = canvas.getBoundingClientRect();
    var cx = e.clientX - rect.left;
    var cy = e.clientY - rect.top;
    var x = Math.round((cx - pad) / cell);
    var y = Math.round((cy - pad) / cell);
    humanPlay(x, y);
  }

  canvas.addEventListener('pointerdown', onPointer);
  document.getElementById('btn-restart').addEventListener('click', reset);
  document.getElementById('btn-undo').addEventListener('click', undo);
  document.getElementById('btn-again').addEventListener('click', reset);
  levelSel.addEventListener('change', function () { level = levelSel.value; });

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });

  reset();
  resize();
})();
