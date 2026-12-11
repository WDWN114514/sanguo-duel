// 网络集成测试：模拟两个客户端进同一个房间
const WebSocket = require("ws");
const PORT = process.env.PORT || 3000;
const URL = `ws://localhost:${PORT}`;

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.log("  ✗ " + name + (extra !== undefined ? "  → " + JSON.stringify(extra) : "")); }
}

function makeClient(tag) {
  const ws = new WebSocket(URL);
  const inbox = [];
  const waiters = [];
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    inbox.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].pred(msg)) {
        const w = waiters.splice(i, 1)[0];
        clearTimeout(w.timer);
        w.resolve(msg);
      }
    }
  });
  ws.tag = tag;
  ws.inbox = inbox;
  ws.waitFor = (pred, ms = 4000) => new Promise((resolve, reject) => {
    const hit = inbox.find(pred);
    if (hit) return resolve(hit);
    const timer = setTimeout(() => reject(new Error(tag + " 等待超时")), ms);
    waiters.push({ pred, resolve, timer });
  });
  ws.open = new Promise((resolve) => ws.on("open", resolve));
  ws.sendJSON = (o) => ws.send(JSON.stringify(o));
  return ws;
}

(async () => {
  console.log("\n=== 网络测试开始 ===");

  const A = makeClient("A");
  const B = makeClient("B");
  await A.open; await B.open;
  check("两个客户端都已连接", A.readyState === 1 && B.readyState === 1);

  // 建房
  A.sendJSON({ type: "create", name: "甲" });
  const joinedA = await A.waitFor((m) => m.type === "joined");
  check("A 建房成功拿到房间码", typeof joinedA.code === "string" && joinedA.code.length === 4, joinedA.code);
  check("A 座位是 0", joinedA.seat === 0);
  const code = joinedA.code;

  // 加入
  B.sendJSON({ type: "join", name: "乙", code });
  const joinedB = await B.waitFor((m) => m.type === "joined");
  check("B 加入成功", joinedB.seat === 1, joinedB);

  // 双方都应该收到开局状态
  const stateA = await A.waitFor((m) => m.type === "state");
  const stateB = await B.waitFor((m) => m.type === "state");
  check("A 收到开局状态", !!stateA.view);
  check("B 收到开局状态", !!stateB.view);

  check("A 视图里对手没有 items 字段", stateA.view.opp.items === undefined);
  check("A 视图里对手有 itemCount", typeof stateA.view.opp.itemCount === "number");
  check("A 视图里对手名字是乙", stateA.view.opp.name === "乙", stateA.view.opp.name);
  check("B 视图里对手名字是甲", stateB.view.opp.name === "甲", stateB.view.opp.name);
  check("双方都进第1大局", stateA.view.roundIdx === 0 && stateB.view.roundIdx === 0);

  // 错误房间码
  const C = makeClient("C");
  await C.open;
  C.sendJSON({ type: "join", name: "丙", code: "ZZZZ" });
  const errC = await C.waitFor((m) => m.type === "error");
  check("错误房间码被拒绝", errC.msg.includes("房间不存在"), errC.msg);
  C.close();

  // 非当前玩家操作
  B.sendJSON({ type: "action", action: { type: "shoot", target: "opp" } });
  const errB = await B.waitFor((m) => m.type === "error");
  check("不是自己回合时操作被拒", errB.msg.includes("还没轮到你"), errB.msg);

  // 当前玩家开枪（第1局没有道具，只能开枪）
  const beforeSolid = stateA.view.bullet.solid;
  const beforeHollow = stateA.view.bullet.hollow;
  A.sendJSON({ type: "action", action: { type: "shoot", target: "opp" } });
  const afterA = await A.waitFor((m) => m.type === "state" && m.view.log.length > stateA.view.log.length);
  const totalBefore = beforeSolid + beforeHollow;
  const totalAfter = afterA.view.bullet.solid + afterA.view.bullet.hollow;
  check("开枪后子弹减少 1 发（或已重新装填）", totalAfter === totalBefore - 1 || totalAfter > totalBefore, {
    before: totalBefore, after: totalAfter
  });
  check("开枪记录进了公共日志", afterA.view.log.some((l) => l.includes("开枪")), afterA.view.log.slice(-3));

  // 满房
  const D = makeClient("D");
  await D.open;
  D.sendJSON({ type: "join", name: "丁", code });
  const errD = await D.waitFor((m) => m.type === "error");
  check("房间满员时第三人被拒", errD.msg.includes("满了"), errD.msg);
  D.close();

  // 心跳
  A.sendJSON({ type: "ping" });
  const pong = await A.waitFor((m) => m.type === "pong");
  check("心跳有响应", pong.type === "pong");

  // 一方退出
  B.close();
  const left = await A.waitFor((m) => m.type === "peerLeft", 3000);
  check("对手退出时另一方收到通知", typeof left.seat === "number");

  A.close();
  console.log(`\n===== 结果：通过 ${pass}，失败 ${fail} =====`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
  console.error("\n测试异常：", e.message);
  process.exit(1);
});