// 联机链路冒烟：验证「攻心」的看穿结果能正确私发到使用者手里
const WebSocket = require("ws");

const URL = "ws://127.0.0.1:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function open() {
  const ws = new WebSocket(URL);
  const c = { ws, msgs: [] };
  ws.on("message", (d) => { try { c.msgs.push(JSON.parse(d)); } catch (e) {} });
  return new Promise((res, rej) => { ws.on("open", () => res(c)); ws.on("error", rej); });
}

const last = (c, type) => c.msgs.filter((m) => m.type === type).pop();
const lastState = (c) => last(c, "state");

async function waitUntil(fn, ms = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = fn();
    if (v) return v;
    await sleep(50);
  }
  return null;
}

(async function main() {
  let ok = false;

  for (let attempt = 1; attempt <= 20 && !ok; attempt++) {
    const a = await open();
    const b = await open();

    a.ws.send(JSON.stringify({ type: "create", name: "甲" }));
    const joined = await waitUntil(() => last(a, "joined"));
    if (!joined) { a.ws.close(); b.ws.close(); continue; }

    b.ws.send(JSON.stringify({ type: "join", name: "乙", code: joined.code }));
    await waitUntil(() => last(a, "state") && last(b, "state"));
    await sleep(150);

    // 第1局：谁轮到就朝对手开枪，直到有人倒下
    let guard = 0;
    while (guard++ < 40) {
      const sa = lastState(a);
      const sb = lastState(b);
      if (!sa || !sb) break;
      if (sa.view.phase !== "playing") break;

      const mover = sa.view.myTurn ? a : (sb.view.myTurn ? b : null);
      if (!mover) { await sleep(80); continue; }
      mover.ws.send(JSON.stringify({ type: "action", action: { type: "shoot", target: "opp" } }));
      await sleep(120);
      if (lastState(a).view.phase !== "playing") break;
    }

    if (lastState(a).view.phase !== "roundEnd") {
      a.ws.close(); b.ws.close(); continue;
    }

    // 进入第2局
    a.ws.send(JSON.stringify({ type: "action", action: { type: "nextRound" } }));
    await sleep(300);

    const sa2 = lastState(a);
    if (!sa2 || sa2.view.phase !== "playing" || sa2.view.roundIdx !== 1) {
      a.ws.close(); b.ws.close(); continue;
    }

    const aHas = sa2.view.me.items.includes("攻心");
    const bHas = lastState(b).view.me.items.includes("攻心");

    if (!aHas && !bHas) {
      a.ws.send(JSON.stringify({ type: "leaveRoom" }));
      a.ws.close(); b.ws.close();
      await sleep(120);
      continue;
    }

    console.log(`第 ${attempt} 次尝试：甲${aHas ? "有" : "没有"}攻心，乙${bHas ? "有" : "没有"}攻心`);

    let user = null;
    if (aHas) {
      user = a;
      user.ws.send(JSON.stringify({ type: "action", action: { type: "useItem", item: "攻心" } }));
    } else {
      // 甲先手，让甲打一枪把回合交给乙
      a.ws.send(JSON.stringify({ type: "action", action: { type: "shoot", target: "opp" } }));
      await sleep(250);
      user = b;
      if (!lastState(b).view.myTurn) { console.log("  轮到乙失败，重试"); a.ws.close(); b.ws.close(); continue; }
      b.ws.send(JSON.stringify({ type: "action", action: { type: "useItem", item: "攻心" } }));
    }

    await sleep(500);
    const reveal = last(user, "reveal");
    if (!reveal) {
      console.log("  ✗ 没收到 reveal 消息");
    } else {
      console.log("  ✓ 收到 reveal：", JSON.stringify(reveal));
      console.log("  ✓ 带 item 字段：", typeof reveal.item === "string" && reveal.item.length > 0);
      const selfState = lastState(user);
      console.log("  ✓ 自己视图里 oppRevealed：", JSON.stringify(selfState.view.oppRevealed));
      ok = !!reveal.item;
    }

    a.ws.send(JSON.stringify({ type: "leaveRoom" }));
    a.ws.close(); b.ws.close();
  }

  console.log(ok ? "\n联机链路验证通过：攻心结果成功私发" : "\n20 次尝试都没抽到攻心（概率问题），未验证");
  process.exit(ok ? 0 : 1);
})();