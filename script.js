/** 1. HỆ THỐNG ÂM THANH 8-BIT (Web Audio API) **/
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      let audioCtx = new AudioContext();

      function playSound(type) {
        if (audioCtx.state === "suspended") audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);

        if (type === "step") {
          // Tiếng bước chân
          osc.type = "square";
          osc.frequency.setValueAtTime(150, audioCtx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(
            40,
            audioCtx.currentTime + 0.1
          );
          gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
          gain.gain.exponentialRampToValueAtTime(
            0.01,
            audioCtx.currentTime + 0.1
          );
          osc.start();
          osc.stop(audioCtx.currentTime + 0.1);
        } else if (type === "mud") {
          // Tiếng lội bùn
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(80, audioCtx.currentTime);
          gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
          gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.3);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.3);
        } else if (type === "win") {
          // Tiếng thắng
          osc.type = "square";
          osc.frequency.setValueAtTime(400, audioCtx.currentTime);
          osc.frequency.setValueAtTime(600, audioCtx.currentTime + 0.1);
          osc.frequency.setValueAtTime(1000, audioCtx.currentTime + 0.2);
          gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
          gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.6);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.6);
        } else if (type === "lose") {
          // Tiếng thua
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(300, audioCtx.currentTime);
          osc.frequency.linearRampToValueAtTime(50, audioCtx.currentTime + 0.5);
          gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
          gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.5);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.5);
        } else if (type === "wall") {
          // Va tường
          osc.type = "square";
          osc.frequency.setValueAtTime(100, audioCtx.currentTime);
          gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.05);
        }
      }

      /** 2. CẤU HÌNH GAME **/
      const canvas = document.getElementById("gridCanvas");
      const ctx = canvas.getContext("2d");
      const COLS = 40;
      const ROWS = 30;
      const TILE_SIZE = 20;
      const MAX_ENERGY = 200; // Năng lượng tối đa

      let grid = [];
      let startNode = null,
        endNode = null;
      let currentTool = "wall";

      // Game State
      let isRunning = false,
        isPaused = false,
        isFinished = false;
      let gameMode = "versus";
      let playerPos = { x: 0, y: 0 };
      let botPath = [],
        botStep = 0;
      let playerCost = 0,
        botCost = 0;
      let playerEnergy = MAX_ENERGY;
      let nodesVisited = 0,
        visualPathCost = 0;

      let loopId = null; // Main game loop

      // Particles Effect
      let particles = [];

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
        draw(ctx, showFog) {
          // Logic vẽ sương mù (Fog of War)
          let dist = Math.sqrt(
            (this.x - playerPos.x) ** 2 + (this.y - playerPos.y) ** 2
          );
          let isVisible = !showFog || dist < 7 || this.visited || this.scanning; // Nhìn thấy 7 ô xung quanh

          if (showFog && !isVisible && gameMode === "versus" && isRunning) {
            ctx.fillStyle = "#000"; // Che đen
            ctx.fillRect(
              this.x * TILE_SIZE,
              this.y * TILE_SIZE,
              TILE_SIZE,
              TILE_SIZE
            );
            return;
          }

          let color = "#ecf0f1"; // Default road
          if (this.type === "wall") color = "#2c3e50";
          else if (this.type === "mud") color = "#795548";
          else if (this.type === "start") color = "#3498db";
          else if (this.type === "end") color = "#e74c3c";

          // Visual Mode colors
          if (gameMode === "visual") {
            if (this.visited) color = "#bdc3c7"; // Closed
            if (this.scanning) color = "#2ecc71"; // Open
            if (this.isPath) color = "#f1c40f"; // Path
          } else {
            // Versus Mode: Đã đi qua thì tối lại chút
            if (this.visited) color = "#95a5a6";
          }

          ctx.fillStyle = color;
          ctx.fillRect(
            this.x * TILE_SIZE,
            this.y * TILE_SIZE,
            TILE_SIZE - 1,
            TILE_SIZE - 1
          );

          // Họa tiết bùn
          if (this.type === "mud") {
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
        startNode.type = "start";
        endNode = grid[37][15];
        endNode.type = "end";
        playerPos = { x: startNode.x, y: startNode.y };
        drawGrid();
      }

      // Vẽ nhân vật Pixel Art
      function drawSprite(x, y, type) {
        const p = TILE_SIZE,
          px = x * p,
          py = y * p;
        ctx.save();
        if (type === "player") {
          ctx.fillStyle = "#3498db";
          ctx.fillRect(px + 5, py + 2, 10, 6); // Mũ
          ctx.fillStyle = "#f1c40f";
          ctx.fillRect(px + 6, py + 8, 8, 5); // Mặt
          ctx.fillStyle = "#fff";
          ctx.fillRect(px + 7, py + 9, 2, 2);
          ctx.fillRect(px + 11, py + 9, 2, 2); // Mắt
          ctx.fillStyle = "#2980b9";
          ctx.fillRect(px + 4, py + 13, 12, 6); // Áo
        } else {
          // Bot
          ctx.fillStyle = "#8e44ad";
          ctx.fillRect(px + 4, py + 4, 12, 12);
          ctx.fillStyle = "#e74c3c";
          ctx.fillRect(px + 6, py + 6, 4, 2);
          ctx.fillRect(px + 11, py + 6, 4, 2);
          ctx.fillStyle = "#95a5a6";
          ctx.fillRect(px + 9, py + 1, 2, 3);
        }
        ctx.restore();
      }

      function drawParticles() {
        for (let i = 0; i < particles.length; i++) {
          let p = particles[i];
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.size, p.size);
          p.x += p.vx;
          p.y += p.vy;
          p.life--;
        }
        particles = particles.filter((p) => p.life > 0);
      }

      function createExplosion(x, y, color) {
        for (let i = 0; i < 20; i++) {
          particles.push({
            x: x * TILE_SIZE + 10,
            y: y * TILE_SIZE + 10,
            vx: (Math.random() - 0.5) * 4,
            vy: (Math.random() - 0.5) * 4,
            life: 30 + Math.random() * 20,
            color: color,
            size: Math.random() * 4 + 2,
          });
        }
      }

      function drawGrid() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Draw Map
        let showFog = gameMode === "versus" && isRunning;
        for (let x = 0; x < COLS; x++)
          for (let y = 0; y < ROWS; y++) grid[x][y].draw(ctx, showFog);

        // Draw Entities
        if (gameMode === "versus" && isRunning) {
          drawSprite(playerPos.x, playerPos.y, "player");
          if (botPath.length > 0 && botStep < botPath.length) {
            let b = botPath[botStep];
            drawSprite(b.x, b.y, "bot");
          }
        }

        drawParticles();

        // Draw Highlight
        if (isFinished) {
          ctx.strokeStyle = "#f1c40f";
          ctx.lineWidth = 4;
          let t = Date.now() / 200;
          let offset = Math.sin(t) * 3;
          ctx.strokeRect(
            endNode.x * TILE_SIZE - offset,
            endNode.y * TILE_SIZE - offset,
            TILE_SIZE + offset * 2,
            TILE_SIZE + offset * 2
          );
        }
      }

      /** 3. GAME LOGIC & LOOPS **/

      // Main Loop (60 FPS)
      function gameLoop() {
        if (!isRunning) return;
        drawGrid();
        requestAnimationFrame(gameLoop);
      }

      // Bot Logic Loop
      function startBotLoop(speed) {
        loopId = setInterval(() => {
          if (isPaused) return;

          if (botPath && botStep < botPath.length - 1) {
            botStep++;
            botCost += botPath[botStep].weight;
            document.getElementById("b-val").innerText = botCost;
            checkWin();
          }
        }, speed);
      }

      async function toggleGame() {
        if (isRunning) {
          // Pause Logic
          if (gameMode === "versus") {
            isPaused = !isPaused;
            document.getElementById("btn-action").innerText = isPaused
              ? "RESUME"
              : "PAUSE";
          } else {
            resetGame(); // Visual mode stop = reset
          }
          return;
        }

        // START GAME
        // Init Audio
        if (audioCtx.state === "suspended") audioCtx.resume();

        clearPath();
        isRunning = true;
        isPaused = false;
        isFinished = false;
        gameMode = document.getElementById("modeSelect").value;
        let algo = document.getElementById("algoSelect").value;

        document.getElementById("btn-action").innerText =
          gameMode === "visual" ? "STOP" : "PAUSE";

        // Run Algo Calculation
        let path = await runAlgorithm(algo, gameMode === "visual");

        if (gameMode === "visual") {
          if (path.length === 0)
            endGame("THẤT BẠI", "Thuật toán không tìm thấy đường!", false);
          else
            endGame(
              "HOÀN THÀNH",
              `Thuật toán: ${algo}<br>Đã duyệt: ${nodesVisited} ô<br>Cost: ${visualPathCost}`,
              true
            );
        } else {
          // Versus Mode Setup
          botPath = path;
          botStep = 0;
          playerPos = { x: startNode.x, y: startNode.y };
          playerCost = 0;
          botCost = 0;
          playerEnergy = MAX_ENERGY;
          updateUI();

          // Start Loops
          gameLoop(); // Visual loop
          let speed = algo === "AStar" || algo === "Dijkstra" ? 150 : 250;
          startBotLoop(speed); // Logic loop
        }
      }

      function updateUI() {
        document.getElementById("p-val").innerText = playerCost;
        document.getElementById("b-val").innerText = botCost;

        let pct = (playerEnergy / MAX_ENERGY) * 100;
        document.getElementById("energy-fill").style.width = pct + "%";
        document.getElementById(
          "energy-text"
        ).innerText = `ENERGY: ${playerEnergy}/${MAX_ENERGY}`;

        if (pct < 20)
          document.getElementById("energy-fill").style.background = "#e74c3c";
        else
          document.getElementById("energy-fill").style.background =
            "linear-gradient(90deg, #2ecc71, #f1c40f, #e74c3c)";
      }

      // Input Handling
      window.addEventListener("keydown", (e) => {
        if (!isRunning || gameMode !== "versus" || isPaused) return;

        let nx = playerPos.x,
          ny = playerPos.y;
        if (e.key === "ArrowUp" || e.key === "w") ny--;
        if (e.key === "ArrowDown" || e.key === "s") ny++;
        if (e.key === "ArrowLeft" || e.key === "a") nx--;
        if (e.key === "ArrowRight" || e.key === "d") nx++;

        if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS) {
          let cell = grid[nx][ny];
          if (cell.type !== "wall") {
            // Energy Check
            let moveCost = cell.weight; // 1 or 5
            if (playerEnergy < moveCost) {
              playSound("lose");
              endGame("HẾT NĂNG LƯỢNG", "Bạn đã kiệt sức giữa đường!", false);
              return;
            }

            playerPos.x = nx;
            playerPos.y = ny;
            playerCost += moveCost;
            playerEnergy -= moveCost;

            if (cell.type === "mud") playSound("mud");
            else playSound("step");

            updateUI();
            checkWin();
          } else {
            playSound("wall");
          }
        }
      });

      function checkWin() {
        let pWin = playerPos.x === endNode.x && playerPos.y === endNode.y;
        let bWin =
          botPath.length > 0 &&
          botPath[botStep].x === endNode.x &&
          botPath[botStep].y === endNode.y;

        if (pWin || bWin) {
          if (pWin && !bWin) {
            playSound("win");
            createExplosion(endNode.x, endNode.y, "#3498db");
            endGame(
              "CHIẾN THẮNG!",
              `Bạn (${playerCost}) nhanh hơn AI (${botCost})!`,
              true
            );
          } else if (!pWin && bWin) {
            playSound("lose");
            endGame(
              "THẤT BẠI!",
              `AI (${botCost}) đã đến trước bạn (${playerCost}).`,
              false
            );
          } else {
            playSound("win");
            endGame("HÒA!", "Tốc độ ngang nhau!", true);
          }
        }
      }

      function endGame(title, msg, isWin) {
        isRunning = false;
        isFinished = true;
        clearInterval(loopId);
        document.getElementById("btn-action").innerText = "START GAME";
        drawGrid(); // Final draw

        setTimeout(() => {
          let mTitle = document.getElementById("m-title");
          mTitle.innerText = title;
          mTitle.style.color = isWin ? "#2ecc71" : "#e74c3c";
          document.getElementById("m-text").innerHTML = msg;
          document.getElementById("modal-overlay").style.display = "flex";
        }, 200);
      }

      function closeModal() {
        document.getElementById("modal-overlay").style.display = "none";
      }

      /** 4. ALGORITHMS **/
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
          if (
            nx >= 0 &&
            nx < COLS &&
            ny >= 0 &&
            ny < ROWS &&
            grid[nx][ny].type !== "wall"
          )
            res.push(grid[nx][ny]);
        }
        return res;
      }

      async function runAlgorithm(name, visual) {
        let open = [startNode],
          closed = [];
        // Reset props
        for (let x = 0; x < COLS; x++)
          for (let y = 0; y < ROWS; y++) {
            let n = grid[x][y];
            n.g = Infinity;
            n.f = Infinity;
            n.parent = null;
            n.visited = false;
            n.scanning = false;
            n.isPath = false;
          }
        startNode.g = 0;
        startNode.f =
          Math.abs(startNode.x - endNode.x) + Math.abs(startNode.y - endNode.y);
        nodesVisited = 0;
        visualPathCost = 0;

        while (open.length > 0) {
          if (!isRunning && visual) return [];

          // Select Node
          let curr = open[0],
            idx = 0;
          if (name === "AStar" || name === "Dijkstra") {
            let minVal = Infinity;
            open.forEach((n, i) => {
              let val = name === "AStar" ? n.f : n.g;
              if (val < minVal) {
                minVal = val;
                curr = n;
                idx = i;
              }
            });
          } else if (name === "DFS") {
            curr = open[open.length - 1];
            idx = open.length - 1;
          }

          if (curr === endNode) {
            visualPathCost = curr.g;
            let path = [],
              temp = curr;
            while (temp) {
              path.push(temp);
              if (visual) temp.isPath = true;
              temp = temp.parent;
            }
            if (visual) drawGrid();
            return path.reverse();
          }

          open.splice(idx, 1);
          closed.push(curr);
          if (visual) {
            nodesVisited++;
            curr.visited = true;
            curr.scanning = false;
            document.getElementById("p-val").innerText = nodesVisited;
            if (closed.length % 3 === 0) {
              drawGrid();
              await new Promise((r) => setTimeout(r, 5));
            }
          }

          getNeighbors(curr).forEach((neighbor) => {
            if (closed.includes(neighbor)) return;
            let tG = curr.g + neighbor.weight;
            let newPath = false;

            if (name === "BFS" || name === "DFS") {
              if (!open.includes(neighbor)) {
                neighbor.g = tG;
                open.push(neighbor);
                newPath = true;
              }
            } else {
              if (!open.includes(neighbor)) {
                open.push(neighbor);
                newPath = true;
              } else if (tG < neighbor.g) newPath = true;
            }

            if (newPath) {
              neighbor.parent = curr;
              neighbor.g = tG;
              if (name === "AStar")
                neighbor.h =
                  Math.abs(neighbor.x - endNode.x) +
                  Math.abs(neighbor.y - endNode.y);
              neighbor.f = neighbor.g + neighbor.h;
              if (visual) neighbor.scanning = true;
            }
          });
        }
        return [];
      }

      /** 5. MAP & TOOLS **/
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
          let n = grid[x][y];
          if (
            (n === startNode || n === endNode) &&
            currentTool !== "start" &&
            currentTool !== "end"
          )
            return;
          if (currentTool === "wall") {
            n.type = "wall";
            n.weight = Infinity;
          } else if (currentTool === "mud") {
            n.type = "mud";
            n.weight = 5;
          } else if (currentTool === "start") {
            startNode.type = "empty";
            startNode = n;
            n.type = "start";
            playerPos = { x: n.x, y: n.y };
          } else if (currentTool === "end") {
            endNode.type = "empty";
            endNode = n;
            n.type = "end";
          }
          drawGrid();
        }
      }

      function setTool(t) {
        currentTool = t;
        document
          .querySelectorAll(".tool-grid button")
          .forEach((b) => b.classList.remove("active-tool"));
        document.getElementById("btn-" + t).classList.add("active-tool");
      }

      function resetGame() {
        isRunning = false;
        isPaused = false;
        clearInterval(loopId);
        playerCost = 0;
        botCost = 0;
        playerEnergy = MAX_ENERGY;
        updateUI();
        drawGrid();
      }

      function clearPath() {
        resetGame();
        for (let x = 0; x < COLS; x++)
          for (let y = 0; y < ROWS; y++) {
            let n = grid[x][y];
            n.g = 0;
            n.f = 0;
            n.parent = null;
            n.visited = false;
            n.scanning = false;
            n.isPath = false;
          }
        drawGrid();
      }

      function generateMaze() {
        resetGame();
        for (let x = 0; x < COLS; x++)
          for (let y = 0; y < ROWS; y++) {
            grid[x][y].type =
              Math.random() < 0.25
                ? "wall"
                : Math.random() < 0.05
                ? "mud"
                : "empty";
            grid[x][y].weight =
              grid[x][y].type === "mud"
                ? 5
                : grid[x][y].type === "wall"
                ? Infinity
                : 1;
          }
        cleanStartEnd();
        drawGrid();
      }

      function loadLevel(lv) {
        resetGame();
        // Xóa map
        for (let x = 0; x < COLS; x++)
          for (let y = 0; y < ROWS; y++) {
            grid[x][y].type = "empty";
            grid[x][y].weight = 1;
          }

        if (lv === 1) {
          // Dễ
          for (let i = 10; i < 30; i++) {
            grid[20][i].type = "wall";
            grid[20][i].weight = Infinity;
          }
        } else if (lv === 2) {
          // Có bùn
          for (let x = 0; x < COLS; x++)
            if (Math.random() < 0.2) {
              grid[x][15].type = "mud";
              grid[x][15].weight = 5;
            }
          for (let i = 5; i < 25; i++) {
            grid[10][i].type = "wall";
            grid[10][i].weight = Infinity;
          }
          for (let i = 5; i < 25; i++) {
            grid[30][i].type = "wall";
            grid[30][i].weight = Infinity;
          }
        } else if (lv === 3) {
          // Khó
          generateMaze();
        }
        cleanStartEnd();
        drawGrid();
      }

      function cleanStartEnd() {
        startNode.type = "start";
        startNode.weight = 1;
        endNode.type = "end";
        endNode.weight = 1;
        // Clear area around start/end
        for (let i = -2; i <= 2; i++)
          for (let j = -2; j <= 2; j++) {
            try {
              grid[startNode.x + i][startNode.y + j].type = "empty";
              grid[startNode.x + i][startNode.y + j].weight = 1;
            } catch (e) {}
            try {
              grid[endNode.x + i][endNode.y + j].type = "empty";
              grid[endNode.x + i][endNode.y + j].weight = 1;
            } catch (e) {}
          }
        startNode.type = "start";
        endNode.type = "end";
      }

      // Init
      initGrid();
      setTool("wall");
      updateUI();