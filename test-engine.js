// 规则引擎自测（我自己跑，验证逻辑对不对）
const E = require("./game.js");

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.log("  ✗ " + name + (extra ? "  → " + JSON.stringify(extra) : "")); }
}
function eq(name, a, b) { check(name + ` (期望 ${b}，实际 ${a})`, a === b); }

console.log("\n=== 1. 开局基础 ===");
let g = E.createGame(["甲", "乙"]);
eq("第1局序号", g.roundIdx, 0);
eq("第1局血量", g.players[0].hp, 1);
eq("第1局道具数", g.players[0].items.length, 0);
eq("先手", g.current, 0);
check("第1局子弹3或4发", g.bulletQueue.length === 3 || g.bulletQueue.length === 4, g.bulletQueue.length);

console.log("\n=== 2. buff 判定 ===");
let cfg4 = E.ROUNDS[3];
g.score = [0, 1];
check("第4局 0分方触发(甲0乙1)", E.checkBuff(g, cfg4).owner === 0, E.checkBuff(g, cfg4));
g.score = [1, 0];
check("第4局 0分方触发(甲1乙0)", E.checkBuff(g, cfg4).owner === 1, E.checkBuff(g, cfg4));
g.score = [0, 0];
check("第4局 双方0分不触发", E.checkBuff(g, cfg4).owner === null);
g.score = [1, 1];
check("第4局 双方有分不触发", E.checkBuff(g, cfg4).owner === null);

let cfg5 = E.ROUNDS[4];
g.score = [1, 4];
check("第5局 落后方(甲1乙4)→甲触发", E.checkBuff(g, cfg5).owner === 0);
g.score = [4, 1];
check("第5局 落后方(甲4乙1)→乙触发", E.checkBuff(g, cfg5).owner === 1);
g.score = [2, 2];
check("第5局 平局不触发", E.checkBuff(g, cfg5).owner === null);

console.log("\n=== 3. 视图隔离（对手手牌只给数量）===");
let v = E.viewFor(g, 0);
check("自己视图有 items 数组", Array.isArray(v.me.items));
check("对手视图没有 items 字段", v.opp.items === undefined);
check("对手视图有 itemCount 数字", typeof v.opp.itemCount === "number");
check("视图不泄露酒层数", v.me.wine === undefined && v.opp.wine === undefined);

console.log("\n=== 4. 回合控制 ===");
g = E.createGame(["甲", "乙"]);
g.roundIdx = 2;                       // 第3局
g.players[0].hp = 3; g.players[1].hp = 3;
g.players[0].maxHp = 5; g.players[1].maxHp = 5;
g.players[0].items = ["画地为牢", "管中窥豹", "酒", "桃"];
g.players[1].items = ["酒"];
g.bulletQueue = ["空心", "空心", "空心", "空心", "空心", "空心", "空心", "空心"];
g.current = 0; g.itemUsed = [0, 0]; g.itemUsedDetail = {};

let r = E.act(g, 1, { type: "shoot", target: "opp" });
check("非当前玩家开枪被拒", r.ok === false, r);

r = E.act(g, 0, { type: "useItem", item: "画地为牢" });
check("使用画地为牢成功", r.ok === true, r);
check("画地为牢标记已设置", g.skipTurn === true);

r = E.act(g, 0, { type: "shoot", target: "self" });
check("开枪成功", r.ok === true, r);
eq("画地为牢后仍是自己的回合", g.current, 0);
check("画地为牢标记已清除", g.skipTurn === false);
eq("保留回合后道具计数清零", g.itemUsed[0], 0);

console.log("\n=== 5. 空心弹打自己保留回合 ===");
r = E.act(g, 0, { type: "shoot", target: "self" });
eq("仍自己的回合", g.current, 0);
eq("道具计数再次清零", g.itemUsed[0], 0);

console.log("\n=== 6. 第3局单回合道具上限 2 ===");
g.itemUsed[0] = 0; g.itemUsedDetail = {};
g.players[0].items = ["酒", "酒", "酒"];
eq("第1个酒", E.act(g, 0, { type: "useItem", item: "酒" }).ok, true);
eq("第2个酒", E.act(g, 0, { type: "useItem", item: "酒" }).ok, true);
r = E.act(g, 0, { type: "useItem", item: "酒" });
check("第3个酒被上限拦住", r.ok === false, r);

console.log("\n=== 7. 管中窥豹只私发、单回合限 1 次 ===");
g.itemUsed[0] = 0; g.itemUsedDetail = {};
g.players[0].items = ["管中窥豹", "管中窥豹"];
r = E.act(g, 0, { type: "useItem", item: "管中窥豹" });
check("第一次成功", r.ok === true);
check("返回私密子弹信息", r.private && (r.private.bullet === "实心" || r.private.bullet === "空心"), r);
r = E.act(g, 0, { type: "useItem", item: "管中窥豹" });
check("同回合第二次被拦", r.ok === false, r);

console.log("\n=== 8. 桃 满血不能吃 ===");
g.itemUsed[0] = 0; g.itemUsedDetail = {};
g.players[0].items = ["桃"];
g.players[0].hp = 3; g.players[0].maxHp = 3;
r = E.act(g, 0, { type: "useItem", item: "桃", target: "self" });
check("满血吃桃被拒", r.ok === false, r);
eq("被拒后桃还在手里", g.players[0].items.length, 1);

console.log("\n=== 9. 装填补道具（第3局每轮补2）===");
g = E.createGame(["甲", "乙"]);
g.roundIdx = 2;
g.players[0].items = []; g.players[1].items = [];
g.current = 0;
g.bulletQueue = ["实心"];                // 只剩一发
g.players[1].hp = 2;
E.act(g, 0, { type: "shoot", target: "opp" });
eq("甲补2个道具", g.players[0].items.length, 2);
eq("乙补2个道具", g.players[1].items.length, 2);

console.log("\n=== 10. 第4局 buff 方 3 个道具、对手 2 个 ===");
g = E.createGame(["甲", "乙"]);
g.roundIdx = 3;
g.score = [0, 1];                          // 甲(0分) 触发背水一战
g.players[0].items = ["酒", "酒", "酒"];
g.players[1].items = ["酒", "酒", "酒"];
g.current = 0; g.itemUsed = [0, 0]; g.itemUsedDetail = {};
let b = E.checkBuff(g, E.ROUNDS[3]);
g.buffOwner = b.owner;
eq("buff 归属", g.buffOwner, 0);
eq("甲(有buff)第1个", E.act(g, 0, { type: "useItem", item: "酒" }).ok, true);
eq("甲第2个", E.act(g, 0, { type: "useItem", item: "酒" }).ok, true);
eq("甲第3个", E.act(g, 0, { type: "useItem", item: "酒" }).ok, true);
r = E.act(g, 0, { type: "useItem", item: "酒" });
check("甲第4个被拦（上限3）", r.ok === false, r);

console.log("\n=== 11. 结算与下一局 ===");
g = E.createGame(["甲", "乙"]);
g.players[1].hp = 1;
g.bulletQueue = ["实心"];
E.act(g, 0, { type: "shoot", target: "opp" });
check("phase 进入 roundEnd", g.phase === "roundEnd", g.phase);
eq("甲得1分", g.score[0], 1);
r = E.act(g, 0, { type: "nextRound" });
check("下一局成功", r.ok === true, r);
eq("进入第2局", g.roundIdx, 1);
eq("第2局血量", g.players[0].hp, 2);
eq("phase 回到 playing", g.phase, "playing");

console.log("\n=== 12. 取消开枪：酒转遗赠 + 对方不能取消 ===");
g = E.createGame(["甲", "乙"]);
g.roundIdx = 1;
g.players[0].items = ["酒"];
g.current = 0; g.itemUsed = [0, 0]; g.itemUsedDetail = {};
E.act(g, 0, { type: "useItem", item: "酒" });
eq("甲酒气 1 层", g.players[0].selfWine, 1);
E.act(g, 0, { type: "shoot", target: "cancel" });
eq("甲酒气清零", g.players[0].selfWine, 0);
eq("乙收到遗赠 1 层", g.players[1].giftWine, 1);
eq("回合交给乙", g.current, 1);
check("乙不能取消", g.forceNoCancel === true);
r = E.act(g, 1, { type: "shoot", target: "cancel" });
check("乙取消被拒", r.ok === false, r);

console.log("\n=== 13. 实弹伤害叠加酒气 ===");
g = E.createGame(["甲", "乙"]);
g.roundIdx = 1;
g.players[0].items = ["酒", "酒"];
g.players[1].hp = 5; g.players[1].maxHp = 5;
g.current = 0; g.itemUsed = [0, 0]; g.itemUsedDetail = {};
E.act(g, 0, { type: "useItem", item: "酒" });
E.act(g, 0, { type: "useItem", item: "酒" });
g.bulletQueue = ["实心"];
E.act(g, 0, { type: "shoot", target: "opp" });
eq("1+2层酒=3点伤害", g.players[1].hp, 2);

console.log(`\n===== 结果：通过 ${pass}，失败 ${fail} =====`);
process.exit(fail === 0 ? 0 : 1);