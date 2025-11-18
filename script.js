/** CẤU HÌNH **/
const canvas = document.getElementById("gridCanvas");
const ctx = canvas.getContext("2d");
const COLS = 40,
  ROWS = 30,
  TILE_SIZE = 20;
const COLORS = {
  empty: "#ecf0f1",
  wall: "#2c3e50",
  mud: "#795548",
  start: "#3498db",
  end: "#e74c3c",
  open: "#90EE90",
  closed: "#FFcccb",
  path: "#f1c40f",
};

let grid = [],
  startNode = null,
  endNode = null,
  currentTool = "wall";
let isRunning = false,
  isPaused = false,
  isFinished = false,
  gameMode = "visual";
let playerPos = { x: 0, y: 0 },
  botPath = [],
  botStep = 0,
  animationId = null,
  blinkInterval = null;
let playerCost = 0,
  botCost = 0,
  nodesVisited = 0,
  finalPathCost = 0;
const btnAction = document.getElementById("btn-action");

// --- MODAL LOGIC ---
const modalOverlay = document.getElementById("modal-overlay");
const modalTitle = document.getElementById("modal-title");
const modalMsg = document.getElementById("modal-msg");

function showModal(title, msg) {
  modalTitle.innerText = title;
  modalMsg.innerHTML = msg; // Cho phép dùng thẻ <br>
  modalOverlay.style.display = "flex";

  // Đổi màu tiêu đề dựa trên kết quả
  if (title.includes("THẮNG")) modalTitle.style.color = "#2ecc71"; // Xanh
  else if (title.includes("THUA")) modalTitle.style.color = "#e74c3c"; // Đỏ
  else modalTitle.style.color = "#f1c40f"; // Vàng
}

function closeModal() {
  modalOverlay.style.display = "none";
}
// -------------------

class Node {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.type = "empty";
    this.weight = 1;
    this.g = 0;
    this.f = 0;
    this.h = 0;
    this.parent = null;
    this.visited = false;
    this.scanning = false;
    this.isPath = false;
  }
  draw(ctx) {
    let color = COLORS[this.type];
    if (this.type === "empty" || this.type === "mud") {
      if (this.visited) color = COLORS.closed;
      if (this.scanning) color = COLORS.open;
    }
    if (this.isPath) color = COLORS.path;
    ctx.fillStyle = color;
    ctx.fillRect(
      this.x * TILE_SIZE,
      this.y * TILE_SIZE,
      TILE_SIZE - 1,
      TILE_SIZE - 1
    );
    if (this.type === "mud" && !this.visited && !this.isPath) {
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(
        this.x * TILE_SIZE + 4,
        this.y * TILE_SIZE + 4,
        TILE_SIZE - 8,
        TILE_SIZE - 8
      );
    }
  }
}

function initGrid() {
  grid = [];
  for (let x = 0; x < COLS; x++) {
    grid[x] = [];
    for (let y = 0; y < ROWS; y++) grid[x][y] = new Node(x, y);
  }
  startNode = grid[2][15];
  endNode = grid[37][15];
  startNode.type = "start";
  endNode.type = "end";
  drawGrid();
}

function drawPixelSprite(ctx, x, y, type) {
  const p = TILE_SIZE,
    px = x * p,
    py = y * p;
  ctx.save();
  if (type === "player") {
    ctx.fillStyle = "#3498db";
    ctx.fillRect(px + 4, py + 2, 12, 6);
    ctx.fillStyle = "#f1c40f";
    ctx.fillRect(px + 6, py + 8, 8, 4);
    ctx.fillStyle = "#2980b9";
    ctx.fillRect(px + 2, py + 12, 16, 6);
  } else {
    ctx.fillStyle = "#8e44ad";
    ctx.fillRect(px + 4, py + 4, 12, 12);
    ctx.fillStyle = "#e74c3c";
    ctx.fillRect(px + 6, py + 6, 3, 3);
    ctx.fillRect(px + 11, py + 6, 3, 3);
  }
  ctx.restore();
}

function drawGrid() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let x = 0; x < COLS; x++)
    for (let y = 0; y < ROWS; y++) grid[x][y].draw(ctx);
  if (gameMode === "versus" && isRunning) {
    drawPixelSprite(ctx, playerPos.x, playerPos.y, "player");
    if (botPath.length > 0 && botStep < botPath.length) {
      let b = botPath[botStep];
      drawPixelSprite(ctx, b.x, b.y, "bot");
    }
  }
  if (isFinished) {
    drawHighlightBox(startNode.x, startNode.y, "#00FF00");
    drawHighlightBox(endNode.x, endNode.y, "#FF0000");
  }
}

function drawHighlightBox(x, y, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.strokeRect(
    x * TILE_SIZE - 2,
    y * TILE_SIZE - 2,
    TILE_SIZE + 4,
    TILE_SIZE + 4
  );
  ctx.globalAlpha = 0.5;
  let boom = (Date.now() % 1000) / 50;
  ctx.strokeRect(
    x * TILE_SIZE - 2 - boom,
    y * TILE_SIZE - 2 - boom,
    TILE_SIZE + 4 + boom * 2,
    TILE_SIZE + 4 + boom * 2
  );
  ctx.globalAlpha = 1.0;
}

function setTool(tool) {
  currentTool = tool;
  document
    .querySelectorAll("#editTools button")
    .forEach((b) => b.classList.remove("active-tool"));
  document.getElementById("btn-" + tool).classList.add("active-tool");
}

canvas.addEventListener("mousedown", handleInput);
canvas.addEventListener("mousemove", (e) => {
  if (e.buttons === 1) handleInput(e);
});

function handleInput(e) {
  if (isRunning) return;
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) / TILE_SIZE);
  const y = Math.floor((e.clientY - rect.top) / TILE_SIZE);
  if (x >= 0 && x < COLS && y >= 0 && y < ROWS) {
    const node = grid[x][y];
    if (
      (node === startNode || node === endNode) &&
      currentTool !== "start" &&
      currentTool !== "end"
    )
      return;
    if (currentTool === "wall") {
      node.type = "wall";
      node.weight = Infinity;
    } else if (currentTool === "mud") {
      node.type = "mud";
      node.weight = 5;
    } else if (currentTool === "start") {
      if (startNode) startNode.type = "empty";
      startNode = node;
      node.type = "start";
    } else if (currentTool === "end") {
      if (endNode) endNode.type = "empty";
      endNode = node;
      node.type = "end";
    }
    drawGrid();
  }
}

function stopGame() {
  isRunning = false;
  isPaused = false;
  isFinished = false;
  clearInterval(animationId);
  clearInterval(blinkInterval);
  btnAction.innerText = "START GAME";
  btnAction.style.background = "#c0392b";
  document.getElementById("status").innerText = "SẴN SÀNG";
  updateScoreUI();
}

function toggleGame() {
  if (!isRunning) {
    startGameFlow();
    return;
  }
  if (gameMode === "visual") {
    stopGame();
    resetGrid();
  } else {
    isPaused = !isPaused;
    if (isPaused) {
      btnAction.innerText = "RESUME";
      btnAction.style.background = "#2980b9";
      document.getElementById("status").innerText = "TẠM DỪNG";
    } else {
      btnAction.innerText = "PAUSE";
      btnAction.style.background = "#f39c12";
      document.getElementById("status").innerText = "ĐANG CHẠY...";
    }
  }
}

function updateScoreUI() {
  const mode = document.getElementById("modeSelect").value;
  const scoreLeft = document.getElementById("score-left");
  const scoreRight = document.getElementById("score-right");
  scoreRight.classList.remove("visual-result");
  if (mode === "visual") {
    scoreLeft.innerHTML =
      'NODES VISITED: <span id="p-val" class="score-val">0</span>';
    scoreRight.innerHTML =
      'PATH COST: <span id="b-val" class="score-val">0</span>';
    scoreRight.classList.add("visual-result");
    document.getElementById("p-val").innerText = nodesVisited;
    document.getElementById("b-val").innerText = finalPathCost;
  } else {
    scoreLeft.innerHTML =
      'PLAYER Cost: <span id="p-val" class="score-val">0</span>';
    scoreRight.innerHTML =
      'BOT Cost: <span id="b-val" class="score-val">0</span>';
    document.getElementById("p-val").innerText = playerCost;
    document.getElementById("b-val").innerText = botCost;
  }
}

async function startGameFlow() {
  clearPath(false);
  isRunning = true;
  isPaused = false;
  gameMode = document.getElementById("modeSelect").value;
  const algo = document.getElementById("algoSelect").value;
  updateScoreUI();

  if (gameMode === "visual") {
    btnAction.innerText = "STOP";
    document.getElementById("status").innerText =
      "ĐANG MÔ PHỎNG " + algo + "...";
    nodesVisited = 0;
    finalPathCost = 0;
    updateScoreUI();

    const path = await runAlgorithm(algo, true);

    if (isRunning) {
      isRunning = false;
      finishGameAnimation();
      btnAction.innerText = "START GAME";
      btnAction.style.background = "#c0392b";
      // HIỂN THỊ MODAL KẾT QUẢ CHO VISUAL
      if (path.length > 0) {
        showModal(
          "HOÀN THÀNH!",
          `Thuật toán: ${algo}<br>Đã duyệt: ${nodesVisited} ô<br>Chi phí đường đi: ${finalPathCost}`
        );
      } else {
        showModal("KHÔNG TÌM THẤY!", "Không có đường đi đến đích.");
      }
    }
  } else {
    btnAction.innerText = "PAUSE";
    btnAction.style.background = "#f39c12";
    document.getElementById("status").innerText = "ĐUA NGAY!";
    playerPos = { x: startNode.x, y: startNode.y };
    playerCost = 0;
    botCost = 0;
    updateScoreUI();

    let path = await runAlgorithm(algo, false);
    botPath = path;
    botStep = 0;

    if (animationId) clearInterval(animationId);
    let botSpeed = algo === "AStar" || algo === "Dijkstra" ? 120 : 200;

    animationId = setInterval(() => {
      if (isPaused) return;
      if (botPath && botStep < botPath.length - 1) {
        botStep++;
        botCost += botPath[botStep].weight;
        document.getElementById("b-val").innerText = botCost;
      }
      drawGrid();
      checkWin();
    }, botSpeed);
  }
}

function getNeighbors(node) {
  let res = [],
    dirs = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ];
  for (let d of dirs) {
    let nx = node.x + d[0],
      ny = node.y + d[1];
    if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS) {
      if (grid[nx][ny].type !== "wall") res.push(grid[nx][ny]);
    }
  }
  return res;
}

function heuristic(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

async function runAlgorithm(algoName, visualize) {
  let openSet = [startNode],
    closedSet = [];
  for (let x = 0; x < COLS; x++)
    for (let y = 0; y < ROWS; y++) {
      grid[x][y].g = Infinity;
      grid[x][y].f = Infinity;
      grid[x][y].parent = null;
    }
  startNode.g = 0;
  startNode.f = heuristic(startNode, endNode);

  while (openSet.length > 0) {
    if (!isRunning && visualize) return [];
    let current = null,
      idx = 0;

    if (algoName === "AStar" || algoName === "Dijkstra") {
      let minF = Infinity;
      for (let i = 0; i < openSet.length; i++) {
        let score = algoName === "AStar" ? openSet[i].f : openSet[i].g;
        if (score < minF) {
          minF = score;
          current = openSet[i];
          idx = i;
        }
      }
    } else if (algoName === "BFS") {
      current = openSet[0];
      idx = 0;
    } else if (algoName === "DFS") {
      current = openSet[openSet.length - 1];
      idx = openSet.length - 1;
    }

    if (current === endNode) {
      if (visualize) {
        finalPathCost = current.g;
        document.getElementById("b-val").innerText = finalPathCost;
      }
      let temp = current,
        path = [];
      while (temp) {
        path.push(temp);
        if (visualize) temp.isPath = true;
        temp = temp.parent;
      }
      if (visualize) drawGrid();
      return path.reverse();
    }

    openSet.splice(idx, 1);
    closedSet.push(current);

    if (visualize) {
      nodesVisited++;
      document.getElementById("p-val").innerText = nodesVisited;
      current.visited = true;
      current.scanning = false;
      if (closedSet.length % 2 === 0) {
        drawGrid();
        await new Promise((r) => setTimeout(r, 10));
      }
    }

    let neighbors = getNeighbors(current);
    for (let neighbor of neighbors) {
      if (closedSet.includes(neighbor)) continue;
      let tempG = current.g + neighbor.weight;
      let newPath = false;
      if (algoName === "BFS" || algoName === "DFS") {
        if (!openSet.includes(neighbor)) {
          neighbor.g = tempG;
          newPath = true;
          openSet.push(neighbor);
        }
      } else {
        if (!openSet.includes(neighbor)) {
          openSet.push(neighbor);
          newPath = true;
        } else if (tempG < neighbor.g) {
          newPath = true;
        }
      }
      if (newPath) {
        neighbor.parent = current;
        neighbor.g = tempG;
        if (algoName === "AStar") neighbor.h = heuristic(neighbor, endNode);
        neighbor.f = neighbor.g + neighbor.h;
        if (visualize) neighbor.scanning = true;
      }
    }
  }
  return [];
}

window.addEventListener("keydown", (e) => {
  if (!isRunning || gameMode !== "versus" || isPaused) return;
  let nextX = playerPos.x,
    nextY = playerPos.y;
  if (e.key === "ArrowUp" || e.key === "w") nextY--;
  if (e.key === "ArrowDown" || e.key === "s") nextY++;
  if (e.key === "ArrowLeft" || e.key === "a") nextX--;
  if (e.key === "ArrowRight" || e.key === "d") nextX++;
  if (nextX >= 0 && nextX < COLS && nextY >= 0 && nextY < ROWS) {
    let cell = grid[nextX][nextY];
    if (cell.type !== "wall") {
      playerPos.x = nextX;
      playerPos.y = nextY;
      playerCost += cell.weight;
      document.getElementById("p-val").innerText = playerCost;
      drawGrid();
      checkWin();
    }
  }
});

function checkWin() {
  let playerWin = playerPos.x === endNode.x && playerPos.y === endNode.y;
  let botWin = false;
  if (botPath.length > 0) {
    let botPos = botPath[botStep];
    botWin = botPos.x === endNode.x && botPos.y === endNode.y;
  }

  if (playerWin || botWin) {
    stopGame();
    finishGameAnimation();
    // THAY THẾ ALERT BẰNG SHOW MODAL
    if (playerWin && !botWin) {
      showModal(
        "BẠN THẮNG!",
        `Con người > Máy móc<br>Chi phí của bạn: ${playerCost}<br>Máy tính mới đi được: ${botCost}`
      );
    } else if (!playerWin && botWin) {
      showModal(
        "BẠN THUA!",
        `Máy tính quá nhanh!<br>Chi phí Máy: ${botCost}<br>Chi phí Bạn: ${playerCost}`
      );
    } else {
      showModal("HÒA!", `Tốc độ ngang nhau.<br>Cả hai cùng về đích.`);
    }
  }
}

function finishGameAnimation() {
  isFinished = true;
  if (blinkInterval) clearInterval(blinkInterval);
  blinkInterval = setInterval(() => {
    drawGrid();
  }, 50);
}

function resetGrid() {
  stopGame();
  initGrid();
  playerCost = 0;
  botCost = 0;
  nodesVisited = 0;
  finalPathCost = 0;
  updateScoreUI();
}

function clearPath(resetStatus = true) {
  if (resetStatus) stopGame();
  for (let x = 0; x < COLS; x++)
    for (let y = 0; y < ROWS; y++) {
      let n = grid[x][y];
      n.g = 0;
      n.f = 0;
      n.h = 0;
      n.parent = null;
      n.visited = false;
      n.scanning = false;
      n.isPath = false;
    }
  drawGrid();
  if (resetStatus) document.getElementById("status").innerText = "SẴN SÀNG";
}

function generateMaze() {
  stopGame();
  for (let x = 0; x < COLS; x++)
    for (let y = 0; y < ROWS; y++) {
      let n = grid[x][y];
      n.type = "empty";
      n.weight = 1;
      n.g = 0;
      n.f = 0;
      n.h = 0;
      n.parent = null;
      n.visited = false;
      n.scanning = false;
      n.isPath = false;
    }
  for (let x = 0; x < COLS; x++)
    for (let y = 0; y < ROWS; y++) {
      if (Math.random() < 0.3) {
        grid[x][y].type = "wall";
        grid[x][y].weight = Infinity;
      } else if (Math.random() < 0.1) {
        grid[x][y].type = "mud";
        grid[x][y].weight = 5;
      }
    }
  cleanArea(startNode.x, startNode.y);
  cleanArea(endNode.x, endNode.y);
  startNode.type = "start";
  endNode.type = "end";
  playerCost = 0;
  botCost = 0;
  nodesVisited = 0;
  finalPathCost = 0;
  updateScoreUI();
  drawGrid();
}

function cleanArea(cx, cy) {
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      let nx = cx + i,
        ny = cy + j;
      if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS) {
        grid[nx][ny].type = "empty";
        grid[nx][ny].weight = 1;
      }
    }
}

initGrid();
setTool("wall");
updateScoreUI();
