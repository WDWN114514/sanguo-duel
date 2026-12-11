// ============================================================
// 三国轮盘决斗 · 服务端
// 1) 提供前端网页（public 目录）
// 2) 用 WebSocket 管理房间和对局
// ============================================================

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");
const engine = require("./game.js");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

// ---------- 静态网页服务 ----------
const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  if (urlPath === "/") urlPath = "/index.html";

  // 保活探针：免费云平台会统计入站请求，定时打一下可以避免中途休眠
  if (urlPath === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    return res.end("ok");
  }

  const filePath = path.join(PUBLIC_DIR, urlPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404 Not Found");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(data);
  });
});

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server });

/** rooms: Map<code, { code, game, seats:[ws|null, ws|null], names:[a,b] }> */
const rooms = new Map();

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉易混的 I O 0 1

function genCode() {
  let code;
  do {
    code = Array.from({ length: 4 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function cleanName(name) {
  const s = String(name || "").trim().replace(/[<>&"]/g, "");
  return s.slice(0, 8) || "玩家";
}

// 把当前局面推给房间里还活着的连接
function broadcast(room) {
  if (!room.game) return;
  room.seats.forEach((ws, i) => {
    if (!ws) return;
    send(ws, { type: "state", view: engine.viewFor(room.game, i) });
  });
  resetTurnTimer(room);
}

// ---------- 回合倒计时 ----------
function resetTurnTimer(room) {
  clearTimeout(room.timer);
  room.timer = null;
  const g = room.game;
  if (!g || g.phase !== "playing") return;

  const remain = Math.max(0, engine.TURN_LIMIT_MS - (Date.now() - g.turnStartedAt));
  room.timer = setTimeout(() => handleTurnTimeout(room), remain + 150);
}

function handleTurnTimeout(room) {
  const g = room.game;
  if (!g || g.phase !== "playing") return;

  clearTimeout(room.timer);
  room.timer = null;

  // 能取消就取消（回合交给对方）；被强制开枪时必须打出去，那就朝对手打
  const target = g.forceNoCancel ? "opp" : "cancel";
  engine.pushLog(g, `⏱ ${g.players[g.current].name} 操作超时，自动结束回合`);
  const r = engine.act(g, g.current, { type: "shoot", target });
  if (!r.ok) engine.pushLog(g, `超时处理异常：${r.msg}`);

  broadcast(room);
}

function leaveRoom(ws) {
  const code = ws.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  if (!room) return;
  if (room.seats[ws.seat] === ws) room.seats[ws.seat] = null;

  // 两边都走光了，销毁房间
  if (!room.seats[0] && !room.seats[1]) {
    clearTimeout(room.timer);
    rooms.delete(code);
  } else {
    // 一方掉线，通知另一方
    room.seats.forEach((s, i) => {
      if (s) send(s, { type: "peerLeft", seat: ws.seat });
    });
  }
  ws.roomCode = null;
  ws.seat = null;
}

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.roomCode = null;
  ws.seat = null;

  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== "string") return;

    // 心跳
    if (msg.type === "ping") {
      return send(ws, { type: "pong" });
    }

    // 创建房间
    if (msg.type === "create") {
      if (ws.roomCode) return send(ws, { type: "error", msg: "你已经在一个房间里了" });
      const code = genCode();
      const room = {
        code,
        game: null,
        seats: [ws, null],
        names: [cleanName(msg.name), null],
        chat: [],
        timer: null
      };
      rooms.set(code, room);
      ws.roomCode = code;
      ws.seat = 0;
      send(ws, { type: "joined", code, seat: 0 });
      return;
    }

    // 加入房间
    if (msg.type === "join") {
      if (ws.roomCode) return send(ws, { type: "error", msg: "你已经在一个房间里了" });
      const code = String(msg.code || "").trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: "error", msg: "房间不存在，检查房间码" });
      if (room.seats[1]) return send(ws, { type: "error", msg: "这个房间已经满了" });

      room.seats[1] = ws;
      room.names[1] = cleanName(msg.name);
      ws.roomCode = room.code;
      ws.seat = 1;

      // 两人齐了，开局
      room.game = engine.createGame(room.names);

      send(ws, { type: "joined", code: room.code, seat: 1 });
      send(ws, { type: "chatHistory", list: room.chat });
      broadcast(room);
      return;
    }

    // 游戏动作
    if (msg.type === "action") {
      const room = rooms.get(ws.roomCode);
      if (!room || !room.game) return send(ws, { type: "error", msg: "对局还没开始" });

      const result = engine.act(room.game, ws.seat, msg.action);
      if (!result.ok) {
        send(ws, { type: "error", msg: result.msg });
        return;
      }
      // 私密信息（管中窥豹看到的子弹、攻心看穿的道具）只发给发起者
      if (result.private) {
        const payload = Object.assign({}, result.private);
        delete payload.to;
        send(ws, payload);
      }
      broadcast(room);
      return;
    }

    // 聊天
    if (msg.type === "chat") {
      const room = rooms.get(ws.roomCode);
      if (!room) return;

      const text = String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (!text) return;

      // 简单的防刷屏：同一个人 0.6 秒内只发一条
      const now = Date.now();
      if (ws.lastChatAt && now - ws.lastChatAt < 600) return;
      ws.lastChatAt = now;

      const item = { name: room.names[ws.seat] || "玩家", text, ts: now };
      room.chat.push(item);
      if (room.chat.length > 80) room.chat.shift();

      room.seats.forEach((s) => {
        if (s) send(s, { type: "chat", chat: item });
      });
      return;
    }

    // 返回大厅（一方点了，双方一起回大厅，房间解散）
    if (msg.type === "leaveRoom") {
      const room = rooms.get(ws.roomCode);
      if (!room) {
        send(ws, { type: "backToLobby" });
        return;
      }
      clearTimeout(room.timer);
      room.seats.forEach((s) => {
        if (s) {
          s.roomCode = null;
          s.seat = null;
          send(s, { type: "roomClosed" });
        }
      });
      rooms.delete(room.code);
      return;
    }
  });

  ws.on("close", () => leaveRoom(ws));
  ws.on("error", () => leaveRoom(ws));
});

// 30 秒心跳，防止被云平台掐断空闲连接
const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on("close", () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`三国轮盘决斗服务已启动：http://localhost:${PORT}`);
});