(() => {
'use strict';
const SAVE_KEY = 'einstein.game.v1';
function after(state, m) {
  const next = state.map(row => row.slice());
  next[m.x1][m.y1] = next[m.x0][m.y0];
  next[m.x0][m.y0] = 0;
  return next;
}
// Same three-ply search, weights and ordering as main.cpp.
function chooseMove(position, root, roll) {
  const WIN = 100000000;
  function score(state, color) {
    let count = 0, progress = 0, closest = 5, mobility = 0, wins = 0, safety = 0;
    const edge = color === RED ? 4 : 0;
    const step = color === RED ? 1 : -1;
    const memo = [];
    function clear(r,c) {
      if (r === edge && c === edge) return true;
      const i = r * 5 + c;
      if (memo[i] !== undefined) return memo[i];
      const pass = (x,y) => (x === edge && y === edge) ||
        (colorOf(state[x][y]) !== 1-color && clear(x,y));
      return memo[i] = (r !== edge && pass(r+step,c)) ||
        (c !== edge && pass(r,c+step)) ||
        (r !== edge && c !== edge && pass(r+step,c+step));
    }
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (colorOf(state[r][c]) !== color) continue;
        count++;
        const d = color === RED ? Math.max(4-r, 4-c) : Math.max(r,c);
        progress += 4-d;
        closest = Math.min(closest,d);
        if (r === edge || c === edge) safety++;
        if (clear(r,c)) safety += 0.5;
      }
    }
    for (let value = 1; value <= 6; value++) {
      const options = generateMoves(state, color, value);
      mobility += options.length;
      if (options.some(m => hasWon(after(state,m),color))) wins++;
    }
    const material = [0,2,3,4,4,3.5,3][count] * (1 + (mobility/6)/6);
    return 500*material + 15*progress - 80*closest + 150*safety + 5000*(wins/6);
  }
  function chance(state, color, depth) {
    if (depth === 0) return score(state,root) - score(state,1-root);
    const maximize = color === root;
    let total = 0;
    for (let value = 1; value <= 6; value++) {
      const options = generateMoves(state,color,value);
      let best = maximize ? -Infinity : Infinity;
      for (const option of options) {
        const next = after(state,option);
        const v = hasWon(next,color) ? (maximize ? WIN+depth : -WIN-depth)
                                       : chance(next,1-color,depth-1);
        best = maximize ? Math.max(best,v) : Math.min(best,v);
      }
      total += options.length ? best : (maximize ? -WIN : WIN);
    }
    return total/6;
  }
  let bestMove, bestValue = -Infinity;
  for (const m of generateMoves(position,root,roll)) {
    const next = after(position,m);
    if (hasWon(next,root)) return m;
    const v = chance(next,1-root,2);
    if (v > bestValue) {
      bestValue = v;
      bestMove = m;
    }
  }
  return bestMove;
}

const RED = 0;
const BLUE = 1;
const LAYOUT = [6, 1, 2, 5, 3, 4];
const STATS_KEY = 'einstein.stats.v1';
const REGIONS = [
  [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [2, 0]],
  [[4, 4], [4, 3], [4, 2], [3, 4], [3, 3], [2, 4]]
];

const elements = {
  board: document.getElementById('board'),
  gameStatus: document.getElementById('gameStatus'),
  statusDot: document.getElementById('statusDot'),
  turnCounter: document.getElementById('turnCounter'),
  moveHint: document.getElementById('moveHint'),
  dice: document.getElementById('dice'),
  diceTitle: document.getElementById('diceTitle'),
  diceDescription: document.getElementById('diceDescription'),
  rollButton: document.getElementById('rollButton'),
  undoButton: document.getElementById('undoButton'),
  resultUndoButton: document.getElementById('resultUndoButton'),
  sideBadge: document.getElementById('sideBadge'),
  redRole: document.getElementById('redRole'),
  blueRole: document.getElementById('blueRole'),
  redThinking: document.getElementById('redThinking'),
  blueThinking: document.getElementById('blueThinking'),
  redCount: document.getElementById('redCount'),
  blueCount: document.getElementById('blueCount'),
  redProgress: document.getElementById('redProgress'),
  blueProgress: document.getElementById('blueProgress'),
  redProgressText: document.getElementById('redProgressText'),
  blueProgressText: document.getElementById('blueProgressText'),
  historyEmpty: document.getElementById('historyEmpty'),
  historyList: document.getElementById('historyList'),
  toast: document.getElementById('toast'),
  rulesDialog: document.getElementById('rulesDialog'),
  newGameDialog: document.getElementById('newGameDialog'),
  resultDialog: document.getElementById('resultDialog'),
  resultTitle: document.getElementById('resultTitle'),
  resultDescription: document.getElementById('resultDescription'),
  resultMoves: document.getElementById('resultMoves'),
  changeSideButton: document.getElementById('changeSideButton'),
  totalGames: document.getElementById('totalGames'),
  totalWins: document.getElementById('totalWins'),
  winRate: document.getElementById('winRate'),
  saveGameButton: document.getElementById('saveGameButton'),
  loadGameButton: document.getElementById('loadGameButton'),
  saveStatus: document.getElementById('saveStatus')
};

let board = [];
let humanColor = RED;
let gameMode = 'bot';
let turn = RED;
let dice = null;
let phase = 'roll';
let selected = null;
let legalMoves = [];
let history = [];
let lastMove = null;
let undoStack = [];
// In two-player games a roll belongs to its turn, even across multiple undos.
let futureRolls = [];
let replayingRoll = false;
const validDie = n => Number.isInteger(n) && n >= 1 && n <= 6;
function validRolls(rolls) {
  return Array.isArray(rolls) && rolls.length <= 96 && rolls.every(validDie);
}
let busy = false;
let toastTimer = null;
let gameToken = 0;
let viewId = 0;
let statsRecorded = false;
let recordedWin = false;
let career = loadCareer();

function initialBoard() {
  const next = Array.from({ length: 5 }, () => Array(5).fill(0));
  for (const color of [RED, BLUE]) {
    REGIONS[color].forEach(([row, col], index) => {
      next[row][col] = color === RED ? LAYOUT[index] : -LAYOUT[index];
    });
  }
  return next;
}

function loadCareer() {
  try {
    const saved = JSON.parse(localStorage.getItem(STATS_KEY));
    if (saved && Number.isInteger(saved.total) && Number.isInteger(saved.wins) &&
        saved.total >= 0 && saved.wins >= 0 && saved.wins <= saved.total) {
      return { total: saved.total, wins: saved.wins };
    }
  } catch (error) {
  }
  return { total: 0, wins: 0 };
}

function renderCareer() {
  elements.totalGames.textContent = career.total;
  elements.totalWins.textContent = career.wins;
  elements.winRate.textContent = career.total ? `${Math.round(career.wins / career.total * 100)}%` : '—';
}

function recordCareer(humanWon) {
  if (statsRecorded) return;
  statsRecorded = true;
  career.total++;
  if (humanWon) career.wins++;
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(career));
  } catch (error) {
  }
  renderCareer();
}

function colorOf(piece) {
  return piece > 0 ? RED : piece < 0 ? BLUE : -1;
}

function findPiece(state, color, number) {
  const wanted = color === RED ? number : -number;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      if (state[row][col] === wanted) return [row, col];
    }
  }
  return null;
}

function allowedNumbers(state, color, value) {
  if (findPiece(state, color, value)) return [value];
  const result = [];
  for (let number = value - 1; number >= 1; number--) {
    if (findPiece(state, color, number)) {
      result.push(number);
      break;
    }
  }
  for (let number = value + 1; number <= 6; number++) {
    if (findPiece(state, color, number)) {
      result.push(number);
      break;
    }
  }
  return result;
}

function generateMoves(state, color, value) {
  const directions = color === RED ? [[1, 0], [0, 1], [1, 1]] : [[-1, 0], [0, -1], [-1, -1]];
  const moves = [];
  for (const number of allowedNumbers(state, color, value)) {
    const [row, col] = findPiece(state, color, number);
    for (const [dr, dc] of directions) {
      const nextRow = row + dr;
      const nextCol = col + dc;
      if (nextRow >= 0 && nextRow < 5 && nextCol >= 0 && nextCol < 5) {
        moves.push({ x0: row, y0: col, x1: nextRow, y1: nextCol });
      }
    }
  }
  return moves;
}

function hasWon(state, color) {
  if (color === RED && state[4][4] > 0) return true;
  if (color === BLUE && state[0][0] < 0) return true;
  return !state.flat().some(piece => piece !== 0 && colorOf(piece) === 1 - color);
}

function sameMove(a, b) {
  return a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1;
}

function isDestination(row, col) {
  return selected && legalMoves.some(move => move.x0 === selected[0] && move.y0 === selected[1] && move.x1 === row && move.y1 === col);
}

function isLegalOrigin(row, col) {
  return legalMoves.some(move => move.x0 === row && move.y0 === col);
}

function renderBoard() {
  elements.board.replaceChildren();
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const cell = document.createElement('button');
      const piece = board[row][col];
      const classes = ['cell'];
      if (REGIONS[RED].some(([r, c]) => r === row && c === col)) classes.push('red-home');
      if (REGIONS[BLUE].some(([r, c]) => r === row && c === col)) classes.push('blue-home');
      if ((row === 0 && col === 0) || (row === 4 && col === 4)) classes.push('target');
      if (phase === 'select' && isLegalOrigin(row, col)) classes.push('legal-origin');
      if (selected && selected[0] === row && selected[1] === col) classes.push('selected');
      if (phase === 'select' && isDestination(row, col)) classes.push('destination');
      if (lastMove && lastMove.x0 === row && lastMove.y0 === col) classes.push('last-from');
      if (lastMove && lastMove.x1 === row && lastMove.y1 === col) classes.push('last-to');
      if (classes.includes('destination') && piece) classes.push(colorOf(piece)===turn?'own':'takes');
      if (classes.includes('target')) {
        cell.innerHTML = '<svg aria-hidden="true" class="i-flag" viewBox="0 0 24 24"><use href="#i-flag"/></svg>';
        const home = row === 0 ? RED : BLUE;
        const sign = home === RED ? 1 : -1;
        if (phase === 'over' || [[sign,0],[0,sign],[sign,sign]].some(([x,y])=>colorOf(board[row+x][col+y])===1-home))
          classes.push('threat');
      }
      cell.className = classes.join(' ');
      cell.type = 'button';
      cell.dataset.row = row;
      cell.dataset.col = col;
      cell.setAttribute('role', 'gridcell');
      cell.title = '('+row+','+col+')'+ (classes.includes('own')?' 会吃掉己方棋子':classes.includes('takes')?' 可吃对方棋子':'');
      const pieceName = piece ? `${colorOf(piece) === RED ? '红' : '蓝'}方${Math.abs(piece)}号棋子` : '空位';
      cell.setAttribute('aria-label', `${row}行${col}列，${pieceName}${isDestination(row, col) ? '，可落子' : ''}`);
      cell.setAttribute('aria-selected', selected && selected[0] === row && selected[1] === col ? 'true' : 'false');
      if (piece) {
        const pieceElement = document.createElement('span');
        pieceElement.className = `piece ${colorOf(piece) === RED ? 'red' : 'blue'}`;
        pieceElement.textContent = Math.abs(piece);
        cell.appendChild(pieceElement);
      }
      elements.board.appendChild(cell);
    }
  }
}

function statsFor(color) {
  let count = 0;
  let progress = 0;
  board.forEach((row, r) => row.forEach((piece, c) => {
    if (colorOf(piece) !== color) return;
    count++;
    const distance = color === RED ? Math.max(4 - r, 4 - c) : Math.max(r, c);
    progress += 4 - distance;
  }));
  return { count, progress };
}

function renderStats() {
  for (const [color, name] of [[RED, 'red'], [BLUE, 'blue']]) {
    const stats = statsFor(color);
    elements[`${name}Count`].textContent = stats.count;
    elements[`${name}Progress`].style.width = `${Math.max(0, stats.progress) / 24 * 100}%`;
    elements[`${name}ProgressText`].textContent = `总推进 ${stats.progress} / 24`;
  }
}

// Replay the signed pieces so older saves also distinguish friendly captures.
function captureRuns(log) {
  const field = initialBoard();
  const counts = [0, 0];
  return log.map(({color, move: m, piece, captured}) => {
    const victim = field[m.x1][m.y1];
    const enemy = captured && colorOf(victim) === 1 - color;
    field[m.x0][m.y0] = 0;
    field[m.x1][m.y1] = color === RED ? piece : -piece;
    counts[color] = enemy ? counts[color] + 1 : 0;
    return counts[color];
  });
}

function renderHistory() {
  const runs = captureRuns(history);
  elements.historyEmpty.hidden = history.length > 0;
  const offset = elements.historyList.scrollTop;
  elements.historyList.replaceChildren();
  history.forEach((entry, index) => {
    const item = document.createElement('li');
    item.className = 'history-item';
    const number = document.createElement('span');
    number.className = `history-number ${entry.color === RED ? 'red-bg' : 'blue-bg'}`;
    number.textContent = entry.piece;
    const move = document.createElement('div');
    move.className = 'history-move';
    const title = document.createElement('strong');
    title.textContent = `${entry.color === RED ? '红方' : '蓝方'} · ${entry.actor==='Bot'?'电脑':entry.actor}`;
    const coords = document.createElement('span');
    const run = runs[index];
    const note = !entry.captured ? '' : !run ? '吃己子' : run===1 ? '吃子' : run+' 连吃';
    coords.textContent = `(${entry.move.x0},${entry.move.y0}) → (${entry.move.x1},${entry.move.y1})${note ? ' · '+note : ''}`;
    if (run>=2) item.dataset.streak=run;
    move.append(title, coords);
    const diceLabel = document.createElement('span');
    diceLabel.className = 'history-dice';
    diceLabel.textContent = `骰子 ${entry.dice}`;
    item.append(number, move, diceLabel);
    elements.historyList.appendChild(item);
    if (index === history.length - 1) item.dataset.latest = 'true';
  });
  elements.historyList.scrollTop=offset;
  return runs.at(-1) || 0;
}

function render() {
  renderBoard();

  renderStats();
  const streak = renderHistory();
  renderCareer();
  elements.saveGameButton.disabled = busy || phase === 'over' || phase === 'bot';
  const canUndo = !busy && undoStack.some(snapshot => gameMode === 'pvp' || snapshot.turn === humanColor);
  elements.undoButton.disabled = !canUndo;
  elements.resultUndoButton.disabled = !canUndo;
  const botTurn = gameMode === 'bot' && turn !== humanColor && phase !== 'over';
  const thinking = busy && botTurn;
  elements.redThinking.classList.toggle('visible', thinking && turn === RED);
  elements.blueThinking.classList.toggle('visible', thinking && turn === BLUE);
  elements.statusDot.className = `status-dot${phase === 'over' ? ' over' : botTurn ? ' bot' : ''}`;
  elements.turnCounter.textContent = `第 ${history.length} 手`;
  elements.redRole.textContent = gameMode === 'pvp' ? '玩家 1' : humanColor === RED ? '你' : 'Bot';
  elements.blueRole.textContent = gameMode === 'pvp' ? '玩家 2' : humanColor === BLUE ? '你' : 'Bot';
  elements.sideBadge.textContent = gameMode === 'pvp' ? `轮到${turn === RED ? '红方' : '蓝方'}` : `你执${humanColor === RED ? '红' : '蓝'}棋`;
  elements.sideBadge.classList.toggle('blue-side', gameMode === 'pvp' ? turn === BLUE : humanColor === BLUE);
  elements.changeSideButton.textContent = gameMode === 'pvp' ? '更换模式' : '换边再来';

  if (phase === 'over') {
    elements.gameStatus.textContent = '对局结束';
    elements.moveHint.textContent = gameMode === 'pvp' ? '可以再来一局，或更换对局模式。' : '可以再来一局，或换边挑战。';
    elements.rollButton.disabled = true;
    elements.rollButton.textContent = '对局结束';
  } else if (botTurn) {
    elements.gameStatus.textContent = thinking ? '电脑思考中' : '等待电脑行动';
    elements.moveHint.textContent = '电脑正在选择落点。';
    elements.rollButton.disabled = true;
    elements.rollButton.textContent = '电脑行动中';
  } else if (phase === 'roll') {
    elements.gameStatus.textContent = gameMode === 'pvp' ? `轮到${turn === RED ? '红方' : '蓝方'}行动` : '轮到你行动';
    elements.moveHint.textContent = '掷骰子后，选择一枚高亮棋子。';
    elements.rollButton.disabled = busy;
    elements.rollButton.textContent = '掷骰子';
  } else {
    elements.gameStatus.textContent = selected ? '请选择落点' : '选择要移动的棋子';
    elements.moveHint.textContent = '只有与骰子规则匹配的棋子可以移动。';
    elements.rollButton.disabled = true;
    elements.rollButton.textContent = `当前点数 ${dice}`;
  }

  if (dice) {
    const actor = gameMode === 'pvp' ? (turn === RED ? '红方' : '蓝方') : (turn === humanColor ? '你的' : '电脑的');
    elements.diceTitle.textContent = `${actor}点数：${dice}`;
    elements.diceDescription.textContent = phase === 'select' ? '棋盘已标出全部合法走法' : '等待本轮走子完成';
  } else {
    elements.diceTitle.textContent = phase === 'over' ? '本局已结束' : '等待掷骰';
    elements.diceDescription.textContent = '点数由系统随机生成';
  }
  if (room) renderRoom();
  if (selected && (!room || (room.ready && !room.pending))) {
    const choices=elements.board.querySelector('.destination:not(.takes,.own)') ? ['绿点可落子'] : [];
    if (elements.board.querySelector('.takes')) choices.push('“吃”可吃对方');
    if (elements.board.querySelector('.own')) choices.push('叹号表示会吃己方棋子');
    elements.moveHint.textContent=choices.join('，')+'。';
  }
  if (phase === 'select' && replayingRoll && !selected &&
      (!room || (room.ready && !room.pending && room.state.ask === null))) {
    const hint = room && turn !== humanColor ? '等待好友走棋' : '请选择高亮棋子';
    elements.moveHint.textContent = `${side(turn)}沿用原点数 ${dice}，${hint}。`;
  }
  if (!room && gameMode==='bot') elements[humanColor===RED?'blueRole':'redRole'].textContent='电脑';
  if (phase==='select' && !selected && legalMoves.length && !findPiece(board,turn,dice) && !replayingRoll) {
    elements.moveHint.textContent=dice+' 号已出局，可移动 '+allowedNumbers(board,turn,dice).join(' 或 ')+' 号棋子。';
  }
  if (phase==='roll' && !room) elements.diceTitle.textContent=gameMode==='bot'?'人机对战':'同屏双人';
  if (room && !dice && phase!=='over') elements.diceTitle.textContent=elements.sideBadge.textContent;
  if (phase==='select' && (!room || (room.ready && !room.pending && room.state.ask===null && turn===humanColor))) {
    elements.rollButton.textContent=selected?'选择落点':'选择棋子';
  }
  if (room) elements.sideBadge.textContent=humanColor===RED?'好友对战 · 红方':'好友对战 · 蓝方';
  for(const [btn,icon] of [[elements.rollButton,'die'],[elements.undoButton,'undo']]){
    if(!btn.querySelector('svg')) btn.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24"><use href="#i-'+icon+'"/></svg>');
  }
  table.draw({board,history,turn,dice,phase,selected,token:viewId,room,human:humanColor,mode:gameMode,replay:replayingRoll,streak});
}

function showToast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add('visible');
  toastTimer = setTimeout(() => elements.toast.classList.remove('visible'), 2200);
}

function rollValue() {
  const value = new Uint8Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= 252);
  return value[0] % 6 + 1;
}

// Only a fresh roll on the active player's own turn can be chosen.
let rollTaps = null;
function canRoll() {
  if (busy || phase !== 'roll') return false;
  if (room) return room.ready && !room.pending && room.state.ask === null && turn === humanColor;
  return gameMode === 'pvp' || turn === humanColor;
}

function tapDie(event) {
  if (!canRoll()) return;
  if (rollTaps?.token === gameToken && rollTaps.count === 5) return;
  const face = event.target.closest(turn === RED ? '#redRack b' : '#blueRack b');
  if (!face) {
    rollTaps = null;
    return;
  }
  const value = Number(face.textContent);
  if (!validDie(value)) return;
  const now = event.timeStamp;
  if (rollTaps?.token !== gameToken || rollTaps.value !== value || now - rollTaps.last > 600) {
    rollTaps = { token: gameToken, value, count: 0 };
  }
  rollTaps.last = now;
  rollTaps.count++;
}

function rollForHuman() {
  if (room && phase === 'over') return onlineAction('again');
  if (!canRoll()) return;
  const chosen = rollTaps?.token === gameToken && rollTaps.count === 5 ? rollTaps.value : undefined;
  rollTaps = null;
  if (room) return onlineAction('roll', undefined, chosen);
  dice = chosen ?? rollValue();
  legalMoves = generateMoves(board, turn, dice);
  selected = null;
  phase = 'select';
  render();
}

function handleCell(row, col) {
  if (room && (!room.ready || turn !== humanColor || room.pending)) return;
  if (busy || phase !== 'select' || (gameMode === 'bot' && turn !== humanColor)) return;
  if (selected) {
    const destination = legalMoves.find(move => move.x0 === selected[0] && move.y0 === selected[1] && move.x1 === row && move.y1 === col);
    if (destination) {
      if (room) return onlineAction("move", destination);
      const actor = gameMode === 'pvp' ? (turn === RED ? '玩家 1' : '玩家 2') : '你';
      commitMove(destination, actor);
      return;
    }
    if (selected[0] === row && selected[1] === col) {
      selected = null;
      render();
      return;
    }
  }
  if (isLegalOrigin(row, col)) {
    selected = [row, col];
    render();
  } else if (colorOf(board[row][col]) === turn) {
    showToast(`骰子为 ${dice}，这枚棋子本回合不能移动`);
  }
}

function commitMove(move, actor) {
  undoStack.push({
    board: board.map(row => row.slice()),
    turn, dice,
    history: history.map(entry => ({ ...entry, move: { ...entry.move } })),
    lastMove: lastMove ? { ...lastMove } : null
  });
  const piece = board[move.x0][move.y0];
  const captured = board[move.x1][move.y1] !== 0;
  board[move.x1][move.y1] = piece;
  board[move.x0][move.y0] = 0;
  history.push({ color: turn, actor, piece: Math.abs(piece), dice, move: { ...move }, captured });
  lastMove = { ...move };
  selected = null;
  legalMoves = [];

  if (hasWon(board, turn)) {
    finishGame(turn);
    return;
  }

  turn = 1 - turn;
  dice = gameMode === 'pvp' ? futureRolls.shift() ?? null : null;
  replayingRoll = dice !== null;
  phase = dice !== null ? 'select' : gameMode === 'pvp' || turn === humanColor ? 'roll' : 'bot';
  if (dice !== null) legalMoves = generateMoves(board, turn, dice);
  render();
  if (gameMode === 'bot' && turn !== humanColor) scheduleBot();
}

function undoMove() {
  if (busy) {
    showToast('请等待电脑行动结束后再悔棋');
    return;
  }
  let targetIndex = -1;
  for (let index = undoStack.length - 1; index >= 0; index--) {
    if (gameMode === 'pvp' || undoStack[index].turn === humanColor) {
      targetIndex = index;
      break;
    }
  }
  if (targetIndex < 0) {
    showToast('还没有可以撤销的回合');
    return;
  }

  gameToken++;
  if (statsRecorded && gameMode === 'bot') {
    career.total = Math.max(0, career.total - 1);
    if (recordedWin) career.wins = Math.max(0, career.wins - 1);
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(career));
    } catch (error) {
    }
  }
  const snapshot = undoStack[targetIndex];
  undoStack.length = targetIndex;
  board = snapshot.board;
  turn = snapshot.turn;
  history = snapshot.history;
  lastMove = snapshot.lastMove;
  if (gameMode === 'pvp' && phase === 'select') futureRolls.unshift(dice);
  dice = gameMode === 'pvp' ? snapshot.dice : null;
  replayingRoll = dice !== null;
  phase = dice === null ? 'roll' : 'select';
  selected = null;
  legalMoves = dice === null ? [] : generateMoves(board, turn, dice);
  busy = false;
  statsRecorded = false;
  recordedWin = false;
  if (elements.resultDialog.open) elements.resultDialog.close();
  render();
  if (gameMode === 'bot') showToast('已悔棋，请重新掷骰');
}

function finishGame(winner) {
  phase = 'over';
  busy = false;
  const humanWon = winner === humanColor;
  recordedWin = humanWon;
  if (gameMode === 'bot') recordCareer(humanWon);
  else statsRecorded = true;
  render();
  elements.resultTitle.textContent = gameMode === 'pvp' ? `${winner === RED ? '红方' : '蓝方'}获胜` : humanWon ? '你赢了' : '电脑获胜';
  elements.resultDescription.textContent = `${winner === RED ? '红方' : '蓝方'}通过${board[4][4] > 0 || board[0][0] < 0 ? '抵达目标角' : '吃光对方棋子'}赢下本局。`;
  elements.resultMoves.textContent = history.length;
  setTimeout(() => {
    if (phase === 'over' && !elements.resultDialog.open) elements.resultDialog.showModal();
  }, 300);
}

async function scheduleBot() {
  const token = gameToken;
  busy = true;
  phase = 'bot';
  render();
  await new Promise(resolve => setTimeout(resolve, 450));
  if (token !== gameToken || phase === 'over') return;
  dice = rollValue();
  const botColor = turn;
  render();

  try {
    const started = performance.now();
    const move = chooseMove(board, botColor, dice);
    const valid = generateMoves(board, botColor, dice).some(candidate => sameMove(candidate, move));
    if (!valid) throw new Error('Bot returned an illegal move');
    const remaining = 650 - (performance.now() - started);
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
    if (token !== gameToken || phase === 'over') return;
    busy = false;
    commitMove(move, 'Bot');
  } catch (error) {
    if (token !== gameToken) return;
    busy = false;
    phase = 'over';
    render();
    elements.gameStatus.textContent = '电脑走棋失败';
    elements.moveHint.textContent = '请读取存档或开始新对局。';
    showToast('请读取存档或开始新对局');
  }
}

function newGame(color, mode = 'bot') {
  if (room) return;
  gameToken++;
  viewId++; humanColor = color;
  gameMode = mode;
  board = initialBoard();
  turn = RED;
  dice = null;
  phase = gameMode === 'pvp' || RED === humanColor ? 'roll' : 'bot';
  selected = null;
  legalMoves = [];
  history = [];
  lastMove = null;
  undoStack = [];
  futureRolls = [];
  replayingRoll = false;
  elements.resultUndoButton.textContent = mode === 'pvp' ? '申请悔棋' : '悔棋并重新掷骰';
  busy = false;
  statsRecorded = false;
  recordedWin = false;
  elements.saveStatus.textContent = '尚未保存';
  if (elements.newGameDialog.open) elements.newGameDialog.close();
  if (elements.resultDialog.open) elements.resultDialog.close();
  render();
  if (gameMode === 'bot' && turn !== humanColor) scheduleBot();
}

function validMove(move) {
  return move === null || (move && ['x0', 'y0', 'x1', 'y1'].every(key =>
    Number.isInteger(move[key]) && move[key] >= 0 && move[key] < 5));
}

function validSave(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.board) || data.board.length !== 5 ||
      ![RED, BLUE].includes(data.humanColor) || ![RED, BLUE].includes(data.turn) ||
      (data.mode !== undefined && !['bot', 'pvp'].includes(data.mode)) ||
      !['roll', 'select', 'bot'].includes(data.phase) || !Array.isArray(data.history) ||
      !validMove(data.lastMove)) return false;
  const mode = data.mode || 'bot';
  if (data.futureRolls !== undefined && !validRolls(data.futureRolls)) return false;

  const pieces = new Set();
  for (const row of data.board) {
    if (!Array.isArray(row) || row.length !== 5) return false;
    for (const piece of row) {
      if (!Number.isInteger(piece) || piece < -6 || piece > 6 || pieces.has(piece)) return false;
      if (piece !== 0) pieces.add(piece);
    }
  }
  if (hasWon(data.board, RED) || hasWon(data.board, BLUE)) return false;
  if (data.dice !== null && (!Number.isInteger(data.dice) || data.dice < 1 || data.dice > 6)) return false;
  if (data.phase === 'roll' && ((mode === 'bot' && data.turn !== data.humanColor) || data.dice !== null)) return false;
  if (data.phase === 'select' &&
      ((mode === 'bot' && data.turn !== data.humanColor) || data.dice === null || generateMoves(data.board, data.turn, data.dice).length === 0)) return false;
  if (data.phase === 'bot' && (mode !== 'bot' || data.turn === data.humanColor || data.dice !== null)) return false;

  return data.history.every(entry => entry && [RED, BLUE].includes(entry.color) &&
    ['你', 'Bot', '玩家 1', '玩家 2'].includes(entry.actor) && Number.isInteger(entry.piece) && entry.piece >= 1 && entry.piece <= 6 &&
    Number.isInteger(entry.dice) && entry.dice >= 1 && entry.dice <= 6 &&
    validMove(entry.move) && entry.move !== null && typeof entry.captured === 'boolean');
}

async function saveGame() {
  if (busy || phase === 'over' || phase === 'bot') {
    showToast(phase === 'over' ? '已结束的对局不需要存档' : '请等待电脑行动结束');
    return;
  }
  const token = gameToken;
  const savedAt = new Date().toISOString();
  const snapshot = {
    version: 1, savedAt, board, humanColor, mode: gameMode, turn, dice, phase, history, lastMove, futureRolls, replayingRoll
  };
  elements.saveGameButton.disabled = true;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot));
    if (token === gameToken) {
      elements.saveStatus.textContent = `保存于 ${new Date(savedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
    }
    showToast('对局已保存在当前浏览器中');
  } catch (error) {
    if (token === gameToken) elements.saveStatus.textContent = '保存失败';
    showToast('保存失败，请允许浏览器在本机保存数据');
  } finally {
    render();
  }
}

async function loadGame() {
  elements.loadGameButton.disabled = true;
  try {
    let raw;
    try { raw = localStorage.getItem(SAVE_KEY); } catch (_) {}
    if (!raw) throw new Error('NO_SAVE');
    const data = JSON.parse(raw);
    if (!validSave(data)) throw new Error('INVALID_SAVE');

    gameToken++;
    viewId++; board = data.board.map(row => row.slice());
    humanColor = data.humanColor;
    gameMode = data.mode || 'bot';
    futureRolls = data.futureRolls ?? [];
    replayingRoll = gameMode === 'pvp' && data.replayingRoll === true;
    elements.resultUndoButton.textContent = gameMode === 'pvp' ? '申请悔棋' : '悔棋并重新掷骰';
    turn = data.turn;
    dice = data.dice;
    phase = data.phase;
    selected = null;
    legalMoves = phase === 'select' ? generateMoves(board, turn, dice) : [];
    history = data.history;
    lastMove = data.lastMove;
    undoStack = [];
    busy = false;
    statsRecorded = false;
    recordedWin = false;
    if (elements.resultDialog.open) elements.resultDialog.close();
    if (elements.newGameDialog.open) elements.newGameDialog.close();
    elements.saveStatus.textContent = '存档已读取';
    table.tab('history');
    render();
    showToast('已恢复棋盘、骰子和行棋记录');
    if (gameMode === 'bot' && turn !== humanColor) scheduleBot();
  } catch (error) {
    showToast(error.message === 'NO_SAVE' ? '还没有存档，请先保存一盘对局' : '存档不存在或内容无效');
  } finally {
    elements.loadGameButton.disabled = false;
    render();
  }
}

elements.board.addEventListener('click', event => {
  const cell = event.target.closest('.cell');
  if (cell) handleCell(Number(cell.dataset.row), Number(cell.dataset.col));
});
document.addEventListener('click', tapDie, true);
elements.rollButton.addEventListener('click', rollForHuman);
elements.undoButton.addEventListener('click', askUndo);
elements.resultUndoButton.addEventListener('click', askUndo);
elements.saveGameButton.addEventListener('click', saveGame);
elements.loadGameButton.addEventListener('click', loadGame);
document.getElementById('rulesButton').addEventListener('click', () => elements.rulesDialog.showModal());
document.getElementById('newGameButton').addEventListener('click', () => elements.newGameDialog.showModal());
document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
document.querySelectorAll('.color-choice').forEach(button => button.addEventListener('click', () => {
  newGame(Number(button.dataset.color || RED), button.dataset.mode || 'bot');
}));
document.getElementById('playAgainButton').addEventListener('click', () => room ? onlineAction('again') : newGame(humanColor, gameMode));
document.getElementById('changeSideButton').addEventListener('click', () => {
  if (room) { elements.resultDialog.close(); return; }
  if (elements.resultDialog.open) elements.resultDialog.close();
  elements.newGameDialog.showModal();
});
document.getElementById('clearViewButton').addEventListener('click', () => {
  const latest = elements.historyList.querySelector('[data-latest="true"]');
  if (latest) latest.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});

const $ = id => document.getElementById(id);
let room = null;
const side = color => color === RED ? '红方' : '蓝方';
const resultButton = $('playAgainButton');
const promptUndo = $('confirmUndo');
function askUndo() {
  if (room) return onlineAction('ask');
  if (gameMode !== 'pvp') return undoMove();
  $('undoTitle').textContent = side(1-turn)+'，同意悔棋吗？';
  $('undoNote').textContent = undoDetails()+'请将设备交给对方确认。';
  promptUndo.showModal();
}
function answerUndo(accept) {
  if (room) return onlineAction(accept ? 'accept' : 'decline');
  promptUndo.close();
  if (accept) undoMove();
}
$('allowUndo').onclick = () => answerUndo(true);
$('denyUndo').onclick = () => answerUndo(false);
promptUndo.addEventListener('cancel',e=>{
  if (room) { e.preventDefault(); answerUndo(false); }
});
function undoDetails() {
  const last = history.at(-1);
  return `同意后撤销最后一步，${side(last.color)}按原点数 ${last.dice} 重新走棋，不能重掷。`;
}
const blank = (v=0) => ({v, moves:[], roll:null, futureRolls:[], ask:null, votes:[false,false]});
function readGame(s) {
  if (s.futureRolls !== undefined && !validRolls(s.futureRolls)) throw Error();
  if (!Array.isArray(s.moves) || s.moves.length>96 || !Number.isSafeInteger(s.v) ||
      ![null,0,1].includes(s.ask) || !Array.isArray(s.votes) || s.votes.length!==2) throw Error();
  const field=initialBoard(), log=[];
  let player=RED, won=false;
  for (const [n,from,to] of s.moves) {
    if (won || !validDie(n)) throw Error();
    const m=generateMoves(field,player,n).find(m=>m.x0*5+m.y0===from && m.x1*5+m.y1===to);
    if (!m) throw Error();
    const piece=field[m.x0][m.y0];
    log.push({color:player,actor:player===humanColor?'你':'好友',piece:Math.abs(piece),dice:n,move:m,captured:!!field[m.x1][m.y1]});
    field[m.x1][m.y1]=piece;
    field[m.x0][m.y0]=0;
    won=hasWon(field,player);
    if (!won) player=1-player;
  }
  if (s.roll!==null && (!validDie(s.roll)||won)) throw Error();
  return {field,log,player,won};
}
function install(s) {
  const {field,log,player,won}=readGame(s);
  const prev=room.state;
  room.state=s;
  if (room.host) remember();
  board=field; history=log; lastMove=log.at(-1)?.move || null;
  turn=player; selected=null;
  dice=won ? log.at(-1).dice : s.roll;
  replayingRoll=s.replayingRoll===true;
  phase=won?'over':dice?'select':'roll';
  if (phase!=='roll' || turn!==humanColor) rollTaps=null;
  legalMoves=phase==='select' && turn===humanColor ? generateMoves(board,turn,dice) : [];
  if (prev?.ask!=null && s.ask===null && s.moves.length===prev.moves.length) showToast('悔棋未获同意，棋局不变');
  if (s.ask!==null || !won) elements.resultDialog.close();
  if (s.ask===null) promptUndo.close();
  render();
  if (won && s.ask===null) {
    elements.resultTitle.textContent=turn===humanColor?'你赢了':'对方获胜';
    elements.resultDescription.textContent=side(turn)+'获胜，可以邀请对方再来一局。';
    elements.resultMoves.textContent=history.length;
    if (!elements.resultDialog.open) elements.resultDialog.showModal();
  }
}
// Red is the sole sequencer. A request applies only to the revision seen by its sender.
function advance(who,action) {
  const current=room.state;
  if (!action || action.v!==current.v) return;
  let next=JSON.parse(JSON.stringify(current));
  next.futureRolls ??= [];
  const kind=action.kind;
  if (next.ask!==null) {
    if (kind==='accept' && next.ask!==who) {
      if (next.roll!==null) next.futureRolls.unshift(next.roll);
      next.roll=next.moves.pop()[0];
      next.replayingRoll=true;
      next.votes=[false,false];
    } else if (kind!=='decline') return;
    next.ask=null;
  } else if (kind==='ask' && history.length) {
    next.ask=who;
  } else if (kind==='again' && phase==='over' && !next.votes[who]) {
    next.votes[who]=true;
    if (next.votes.every(Boolean)) next=blank(current.v);
  } else if (turn===who && kind==='roll' && phase==='roll') {
    next.roll=validDie(action.chosen) ? action.chosen : rollValue();
    next.replayingRoll=false;
  } else if (turn===who && kind==='move' && phase==='select' && action.move) {
    const m=generateMoves(board,turn,dice).find(m=>sameMove(m,action.move));
    if (!m) return;
    next.moves.push([dice,m.x0*5+m.y0,m.x1*5+m.y1]);
    next.roll=hasWon(after(board,m),turn) ? null : next.futureRolls.shift() ?? null;
    next.replayingRoll=next.roll!==null;
  } else return;
  next.v++;
  install(next);
}
function onlineAction(kind,move,chosen) {
  if (!room?.ready || room.pending) return;
  const action={kind,move,chosen,v:room.state.v};
  if (room.host) { advance(RED,action); sendState(); }
  else { room.pending=action; ping(); render(); }
}
function remember() {
  try {
    sessionStorage.setItem('ec-host-'+room.code,JSON.stringify({peer:room.peer,state:room.state}));
  } catch {}
}
function ping() {
  if (room && !room.host && !room.full)
    room.net?.send({id:room.id,rev:room.state?.v??-1,action:room.pending});
}
function sendState(rev=-1) {
  if (room.peer) room.net?.send({to:room.peer,rev:room.state.v,state:rev===room.state.v?undefined:room.state});
}
function receive(msg) {
  const r=room;
  if (r.host) {
    if (typeof msg.id!=='string' || !/^[a-f0-9]{32}$/.test(msg.id)) return;
    if (r.peer && r.peer!==msg.id) {
      r.net.send({to:msg.id,full:true}); return;
    }
    if (!r.peer) {r.peer=msg.id;remember();}
    r.last=Date.now();
    if (msg.action) advance(BLUE,msg.action);
    sendState(msg.rev);
  } else {
    if (msg.to!==r.id) return;
    if (msg.full) {r.full=true;r.net.close();updateStatus();return;}
    if (!Number.isSafeInteger(msg.rev) || msg.rev<(r.state?.v??-1)) return;
    if (msg.rev!==(r.state?.v??-1)) {
      if (msg.state?.v!==msg.rev) return;
      r.pending=null;
      install(msg.state);
    }
    r.last=Date.now();
  }
  updateStatus();
}
function updateStatus() {
  const r=room;
  const ready=!!(r.connected && !r.full && r.state && Date.now()-r.last<18000);
  const key=[ready,r.connected,r.full,r.failed,!!r.last,Date.now()-r.start>15000].join('/');
  if (r.view!==key) {r.ready=ready;r.view=key;render();}
}
function renderRoom() {
  const r=room;
  const s=r.state;
  const can=r.ready && !r.pending;
  const ask=s?.ask!=null;
  const mine=turn===humanColor;
  const over=phase==='over';
  const waiting=!!s?.votes[humanColor];
  const status=r.failed?'连接失败，请刷新重试':r.full?'房间已满':r.ready?'双方已连接':r.last?'对方掉线，等待重连':!r.connected?'正在连接房间':r.host?'等待好友加入':'等待房主连接';
  $('roomStatus').textContent=status;
  $('roomNote').textContent=r.full?'这个房间已有两名玩家，请另开房间。':r.ready?
    '你执'+(r.host?'红':'蓝')+'棋 · 请保持页面开启':r.host && !r.last?'你执红棋先行。复制链接，发给一位好友。':
    Date.now()-r.start>15000?'请确认双方均已打开房间，也可换个网络重试。':'请保持双方页面开启，网络恢复后会自动同步。';
  elements.redRole.textContent=r.host?'你 · 房主':'好友 · 房主';
  elements.blueRole.textContent=r.host?'好友':'你';
  elements.sideBadge.textContent=r.host?'你执红棋':'你执蓝棋';
  elements.sideBadge.classList.toggle('blue-side',!r.host);
  const resume=waiting?'等待好友同意':s?.votes[1-humanColor]?'同意再来一局':'再来一局';
  elements.rollButton.disabled=!can || ask || (over ? waiting : !mine || phase!=='roll');
  elements.rollButton.textContent=!r.ready?'等待连接':r.pending?'正在同步':ask?'等待确认':over?resume:!mine?'对方回合':dice?'当前点数 '+dice:'掷骰子';
  elements.undoButton.disabled=elements.resultUndoButton.disabled=!can || !history.length || ask;
  elements.undoButton.textContent=elements.resultUndoButton.textContent='申请悔棋';
  elements.changeSideButton.textContent='查看棋盘';
  resultButton.textContent=resume;
  resultButton.disabled=!can || waiting || ask;
  if (mine && phase==='roll') elements.gameStatus.textContent='轮到你行动';
  if (!r.ready || ask || !mine || over || r.pending) {
    elements.gameStatus.textContent=!r.ready?status:ask?'等待悔棋确认':over?side(turn)+'获胜':r.pending?'正在同步':'轮到好友行动';
    elements.moveHint.textContent=!r.ready?'连接后即可继续对局。':over?'双方同意后可再来一局。':ask?'确认前棋局暂停。':'请等待对方完成操作。';
  }
  if (dice) elements.diceTitle.textContent=(mine?'你的':'好友的')+'点数：'+dice;
  if (!mine && phase==='select') elements.diceDescription.textContent='等待好友选择落点';
  if (ask) {
    const own=s.ask===humanColor;
    $('undoTitle').textContent=own?'等待好友确认':'好友申请悔棋';
    $('undoNote').textContent=!r.ready?'等待双方重新连接。':undoDetails();
    $('allowUndo').hidden=own;
    $('allowUndo').disabled=$('denyUndo').disabled=!can;
    $('denyUndo').textContent=own?'取消申请':'拒绝';
    if (!r.ready) promptUndo.close();
    else if (!promptUndo.open) promptUndo.showModal();
  }
}
async function enter(code,host,saved) {
  replayingRoll=false;
  viewId++; gameToken++; busy=false; humanColor=host?RED:BLUE; gameMode='pvp';
  elements.newGameDialog.close();
  elements.resultDialog.close();
  const r=room={host,code,id:randomId(),peer:saved?.peer,last:0,start:Date.now(),ready:false,pending:null};
  if (!host) {
    try {
      const k='ec-guest-'+code;
      r.id=sessionStorage.getItem(k) || r.id;
      sessionStorage.setItem(k,r.id);
    } catch {}
  }
  document.body.classList.add('online');
  $('invite').hidden=!host;
  $('invite').textContent='复制链接';
  $('leave').hidden=false;
  $('link').value=location.href;
  if (host) install(saved?.state || blank());
  else render();
  try {
    r.net=await connectRoom(code,host,receive,connected=>{r.connected=connected;updateStatus();if(connected)ping();});
    r.timer=setInterval(()=>{updateStatus();if (r.pending || !r.ready || Date.now()-r.last>3500) ping();},1300);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){updateStatus();ping();}});
  } catch {r.failed=true;updateStatus();}
}
async function invite() {
  if (!room) {
    if (!crypto.subtle) return showToast('请用浏览器打开 HTTPS 网页');
    const code=randomId();
    window.history.replaceState(null,'','#room='+code);
    enter(code,true);
  }
  try {
    await navigator.clipboard.writeText(location.href);
    showToast('邀请链接已复制，发给好友即可对战');
    $('invite').textContent='已复制';
    setTimeout(()=>{$('invite').textContent='复制链接';},2500);
  } catch {
    $('link').hidden=false;
    $('link').select();
    showToast('请复制已选中的房间链接');
  }
}
$('invite').onclick=$('createOnline').onclick=invite;
$('leave').onclick=()=>{
  if (room.ready && phase!=='over' && !confirm('确定离开房间？本局将中断。')) return;
  window.history.replaceState(null,'',location.pathname);
  location.reload();
};
window.addEventListener('hashchange',()=>location.reload());
newGame(RED);
const token=location.hash.match(/^#room=([a-f0-9]{32})$/);
if (token) {
  let saved=null;
  try { saved=JSON.parse(sessionStorage.getItem('ec-host-'+token[1])); } catch {}
  enter(token[1],!!saved,saved);
}


})();
