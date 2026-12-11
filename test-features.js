// 新增功能自测：聊天、回合超时、返回大厅
const { spawn } = require("child_process");
const WebSocket = require("ws");

const PORT = 3101;
const URL = `ws://127.0.0.1:${PORT}`;
const LIMIT = 2500;

let pass = 0;
let fail = 0;
function ck(name, cond, extra = "") {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${extra ? "  → " + extra : ""}`); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function openClient() {
  const ws = new WebSocket(URL);
  const client = { ws, msgs: [] };
  ws.on("message", (d) => {
    try { client.msgs.push(JSON.parse(d)); } catch (e) {}
  });
  return new Promise((res, rej) => {
    ws.on("open", () => res(client));
    ws.on("error", rej);
  });
}

function waitFor(client, pred, ms = 6000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const t = setInterval(() => {
      const found = client.msgs.slice().reverse().find(pred);
      if (found) { clearInterval(t); resolve(found); }
      else if (Date.now() - start > ms) { clearInterval(t); reject(new Error("等待超时")); }
    }, 40);
  });
}

(async function main() {
  console.log("启动测试服务（端口 " + PORT + "，回合限时 " + LIMIT + "ms）");
  const srv = spawn(process.execPath, ["server.js"], {
    cwd: __dirname,
    env: { ...process.env, PORT: String(PORT), TURN_LIMIT_MS: String(LIMIT) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  srv.stderr.on("data", (d) => console.log("[srv]", String(d).trim()));
  await sleep(1200);

  try {
    // ---------- 1. 建房 / 加入 ----------
    console.log("\n=== 1. 建房与加入 ===");
    const a = await openClient();
    a.ws.send(JSON.stringify({ type: "create", name: "甲" }));
    const joinedA = await waitFor(a, (m) => m.type === "joined");
    ck("甲建房成功", !!joinedA.code);

    const b = await openClient();
    b.ws.send(JSON.stringify({ type: "join", name: "乙", code: joinedA.code }));
    const joinedB = await waitFor(b, (m) => m.type === "joined");
    ck("乙加入成功", joinedB.seat === 1);

    await waitFor(a, (m) => m.type === "state" && !!m.view);

    // ---------- 2. 计时字段 ----------
    console.log("\n=== 2. 回合倒计时字段 ===");
    const st = a.msgs.filter((m) => m.type === "state").pop();
    ck("view 带 turnRemainMs", typeof st.view.turnRemainMs === "number" && st.view.turnRemainMs > 0,
      String(st.view.turnRemainMs));
    ck("view 带 turnLimitMs", st.view.turnLimitMs === LIMIT, String(st.view.turnLimitMs));
    ck("剩余时间不超过上限", st.view.turnRemainMs <= LIMIT);

    // ---------- 3. 聊天 ----------
    console.log("\n=== 3. 聊天 ===");
    a.msgs.length = 0;
    b.msgs.length = 0;
    a.ws.send(JSON.stringify({ type: "chat", text: "  你好 啊  " }));
    const chatB = await waitFor(b, (m) => m.type === "chat");
    ck("对方收到聊天", chatB.chat.text === "你好 啊", JSON.stringify(chatB.chat));
    ck("聊天带昵称", chatB.chat.name === "甲", chatB.chat.name);

    const chatA = await waitFor(a, (m) => m.type === "chat");
    ck("自己也能看到自己发的", chatA.chat.text === "你好 啊");

    // 超长截断
    await sleep(700);
    a.ws.send(JSON.stringify({ type: "chat", text: "长".repeat(200) }));
    await sleep(700);
    const longMsg = b.msgs.filter((m) => m.type === "chat").pop();
    ck("超长消息截断到 80 字", longMsg.chat.text.length === 80, String(longMsg.chat.text.length));

    // 限频：连续两条只到一条
    a.msgs.length = 0; b.msgs.length = 0;
    a.ws.send(JSON.stringify({ type: "chat", text: "连1" }));
    a.ws.send(JSON.stringify({ type: "chat", text: "连2" }));
    await sleep(500);
    ck("连发被限频（只到 1 条）", b.msgs.filter((m) => m.type === "chat").length === 1,
      String(b.msgs.filter((m) => m.type === "chat").length));

    // ---------- 4. 回合超时 ----------
    console.log("\n=== 4. 回合超时自动交回合 ===");
    a.msgs.length = 0;
    b.msgs.length = 0;
    // 此刻是甲的回合（第1局先手甲），什么也不做，等超时
    const timeoutState = await waitFor(
      b,
      (m) => m.type === "state" && m.view.myTurn === true,
      LIMIT + 4000
    );
    ck("超时后回合交给乙", timeoutState.view.myTurn === true);
    ck("日志记录了超时", timeoutState.view.log.some((l) => l.includes("超时")),
      JSON.stringify(timeoutState.view.log.slice(-3)));

    // 计时器重新开始
    const remainAfter = timeoutState.view.turnRemainMs;
    ck("超时后倒计时重置", remainAfter > LIMIT * 0.5, String(remainAfter));

    // ---------- 5. 超时后再超时一次，说明计时器没停 ----------
    console.log("\n=== 5. 计时器持续工作 ===");
    a.msgs.length = 0;
    // 乙这边强制开枪（上一轮取消开枪的后果），可能直接打死 1 血的甲、提前结束本局，
    // 所以这里只验证「又一次超时被处理」。
    const secondTimeout = await waitFor(
      a,
      (m) => m.type === "state" && m.view.log.filter((l) => l.includes("超时")).length >= 2,
      LIMIT + 5000
    );
    ck("第二次超时也被处理", secondTimeout.view.log.filter((l) => l.includes("超时")).length >= 2,
      String(secondTimeout.view.log.filter((l) => l.includes("超时")).length));

    // ---------- 6. 返回大厅 ----------
    console.log("\n=== 6. 返回大厅 ===");
    a.msgs.length = 0;
    b.msgs.length = 0;
    a.ws.send(JSON.stringify({ type: "leaveRoom" }));
    const closedA = await waitFor(a, (m) => m.type === "roomClosed");
    ck("甲收到 roomClosed", !!closedA);
    const closedB = await waitFor(b, (m) => m.type === "roomClosed");
    ck("乙也收到 roomClosed", !!closedB);

    // 房间已解散，乙再发动作不会崩
    b.ws.send(JSON.stringify({ type: "action", action: { type: "nextRound" } }));
    await sleep(300);
    ck("空房间发动作不会让服务崩溃", srv.exitCode === null, String(srv.exitCode));

    // 解散后可以重新建房
    a.msgs.length = 0;
    a.ws.send(JSON.stringify({ type: "create", name: "甲" }));
    const rejoin = await waitFor(a, (m) => m.type === "joined");
    ck("解散后能重新建房", !!rejoin.code);

    a.ws.close();
    b.ws.close();
  } catch (err) {
    fail++;
    console.log("  ✗ 异常：" + err.message);
  } finally {
    await sleep(300);
    srv.kill();
    console.log(`\n===== 结果：通过 ${pass}，失败 ${fail} =====`);
    process.exit(fail === 0 ? 0 : 1);
  }
})();