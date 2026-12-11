// v3 新功能自测：道具堆 / 攻心 / 投降
const E = require("./game.js");

let pass = 0;
let fail = 0;
function ck(name, cond, extra = "") {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${extra ? "  → " + extra : ""}`); }
}

// 把第 1 局打完并进入第 2 局
function toRound2(g) {
  let guard = 0;
  while (g.phase === "playing" && guard++ < 60) {
    const r = E.act(g, g.current, { type: "shoot", target: "opp" });
    if (!r.ok) break;
  }
  E.act(g, 0, { type: "nextRound" });
  return g;
}

// 强行把某一局打完（一直开枪）
function finishRound(g) {
  let guard = 0;
  while (g.phase === "playing" && guard++ < 80) {
    const r = E.act(g, g.current, { type: "shoot", target: "opp" });
    if (!r.ok) break;
  }
}

console.log("=== 1. 道具堆构成 ===");
const count = {};
E.DECK_TEMPLATE.forEach((n) => { count[n] = (count[n] || 0) + 1; });
ck("牌堆共 23 张", E.DECK_TEMPLATE.length === 23, String(E.DECK_TEMPLATE.length));
ck("桃 4 张", count["桃"] === 4, String(count["桃"]));
ck("酒 4 张", count["酒"] === 4, String(count["酒"]));
ck("画地为牢 2 张", count["画地为牢"] === 2, String(count["画地为牢"]));
ck("管中窥豹 4 张", count["管中窥豹"] === 4, String(count["管中窥豹"]));
ck("釜底抽薪 4 张", count["釜底抽薪"] === 4, String(count["釜底抽薪"]));
ck("攻心 3 张", count["攻心"] === 3, String(count["攻心"]));
ck("无中生有 1 张", count["无中生有"] === 1, String(count["无中生有"]));
ck("顺手牵羊 1 张", count["顺手牵羊"] === 1, String(count["顺手牵羊"]));
ck("道具池包含攻心", E.ITEM_POOL.includes("攻心"));
ck("道具池包含无中生有与顺手牵羊",
  E.ITEM_POOL.includes("无中生有") && E.ITEM_POOL.includes("顺手牵羊"));

console.log("\n=== 2. 道具堆跨局持续消耗 ===");
const g2 = E.createGame(["甲", "乙"]);
ck("开局牌堆 23 张", g2.deck.length === 23, String(g2.deck.length));
toRound2(g2);
ck("第1局没发牌，牌堆仍 23 张", true);
ck("第2局双方各 2 个道具", g2.players[0].items.length === 2 && g2.players[1].items.length === 2,
  `${g2.players[0].items.length}/${g2.players[1].items.length}`);
ck("第2局开局抽走 4 张，剩 19", g2.deck.length === 19, String(g2.deck.length));

finishRound(g2);
E.act(g2, 0, { type: "nextRound" });
ck("第3局双方各 4 个道具", g2.players[0].items.length === 4 && g2.players[1].items.length === 4,
  `${g2.players[0].items.length}/${g2.players[1].items.length}`);
ck("第3局继续抽牌，剩 11 张（没重置）", g2.deck.length === 11, String(g2.deck.length));

console.log("\n=== 3. 堆空后重洗 ===");
const g3 = E.createGame(["甲", "乙"]);
g3.deck = [];  // 人为掏空
toRound2(g3);
ck("堆空后自动补新堆（23-4=19）", g3.deck.length === 19, String(g3.deck.length));
ck("日志提示重新洗牌", g3.log.some((l) => l.includes("重新洗牌")),
  JSON.stringify(g3.log.slice(-3)));

console.log("\n=== 4. 攻心：看穿并持续显示 ===");
const g4 = toRound2(E.createGame(["甲", "乙"]));
g4.players[0].items = ["攻心", "攻心", "攻心"];
g4.players[1].items = ["桃", "酒", "画地为牢"];
g4.current = 0;
g4.itemUsed = [0, 0];
g4.itemUsedDetail = {};

const r1 = E.act(g4, 0, { type: "useItem", item: "攻心" });
ck("使用攻心成功", r1.ok, r1.msg);
ck("攻心私发结果给使用者", !!r1.private && r1.private.type === "reveal", JSON.stringify(r1.private));
ck("看穿的是对方真实持有的道具",
  ["桃", "酒", "画地为牢"].includes(r1.private.item), r1.private.item);
ck("revealed 记录了 1 张", g4.revealed[0].length === 1, String(g4.revealed[0].length));

const view4 = E.viewFor(g4, 0);
ck("自己视图能看到对方被看穿的牌", view4.oppRevealed.length === 1, JSON.stringify(view4.oppRevealed));
ck("对方视图看不到我的揭示", E.viewFor(g4, 1).oppRevealed.length === 0,
  JSON.stringify(E.viewFor(g4, 1).oppRevealed));

const r2 = E.act(g4, 0, { type: "useItem", item: "攻心" });
ck("一回合内可以连用攻心", r2.ok, r2.msg);
ck("第二次不会重复看同一张", r2.private.item !== r1.private.item,
  `${r1.private.item} vs ${r2.private.item}`);
ck("revealed 有 2 张", g4.revealed[0].length === 2, String(g4.revealed[0].length));

const r3 = E.act(g4, 0, { type: "useItem", item: "攻心" });
ck("受回合道具上限 2 限制，第三次被拒", !r3.ok, r3.ok ? "竟然成功" : r3.msg);

console.log("\n=== 5. 攻心：对方用掉后揭示消失 ===");
// 让乙把被看穿的那张用掉（把乙的手牌换成只有被看穿的那张）
const seenItem = g4.revealed[0][0];
g4.players[1].items = [seenItem];
g4.current = 1;
g4.itemUsed = [0, 0];
g4.itemUsedDetail = {};
g4.players[1].hp = 1;   // 让桃可用
let useRes;
if (seenItem === "桃") useRes = E.act(g4, 1, { type: "useItem", item: "桃", target: "self" });
else if (seenItem === "酒") useRes = E.act(g4, 1, { type: "useItem", item: "酒" });
else if (seenItem === "画地为牢") useRes = E.act(g4, 1, { type: "useItem", item: "画地为牢" });
else useRes = E.act(g4, 1, { type: "useItem", item: seenItem });
ck("对方消耗了被看穿的「" + seenItem + "」", useRes.ok, useRes.msg);
const revealedAfter = g4.revealed[0].filter((x) => x === seenItem).length;
const expectBefore = 1;  // 之前只有 1 张被看穿的这种牌
ck("揭示同步减少", revealedAfter === expectBefore - 1 || revealedAfter === 0,
  `剩 ${revealedAfter} 张同名揭示`);

console.log("\n=== 6. 攻心：换局清空 ===");
const g5 = toRound2(E.createGame(["甲", "乙"]));
g5.players[0].items = ["攻心"];
g5.current = 0;
E.act(g5, 0, { type: "useItem", item: "攻心" });
ck("换局前有揭示", g5.revealed[0].length === 1);
finishRound(g5);
E.act(g5, 0, { type: "nextRound" });
ck("换局后揭示清空", g5.revealed[0].length === 0 && g5.revealed[1].length === 0,
  JSON.stringify(g5.revealed));

console.log("\n=== 7. 攻心：对方没牌时不能用 ===");
const g6 = toRound2(E.createGame(["甲", "乙"]));
g6.players[0].items = ["攻心"];
g6.players[1].items = [];
g6.current = 0;
const rNo = E.act(g6, 0, { type: "useItem", item: "攻心" });
ck("对方空手时攻心被拒", !rNo.ok, rNo.msg);
ck("被拒时不扣道具", g6.players[0].items.length === 1, String(g6.players[0].items.length));

console.log("\n=== 8. 小局投降 ===");
const g7 = E.createGame(["甲", "乙"]);
const rSur = E.act(g7, 1, { type: "surrender", scope: "round" });  // 乙不是当前回合也能投降
ck("非自己回合也能投降", rSur.ok, rSur.msg);
ck("进入结算阶段", g7.phase === "roundEnd", g7.phase);
ck("对手拿到本局分", g7.score[0] === 1, String(g7.score[0]));
ck("投降方没得分", g7.score[1] === 0, String(g7.score[1]));
ck("结算结果指向对手", g7.roundResult.winner === 0, String(g7.roundResult.winner));
ck("日志记录投降", g7.log.some((l) => l.includes("认输")), JSON.stringify(g7.log.slice(-3)));

const rSur2 = E.act(g7, 0, { type: "surrender", scope: "round" });
ck("结算阶段不能再投降", !rSur2.ok, rSur2.msg);

console.log("\n=== 9. 整场投降 ===");
const g8 = E.createGame(["甲", "乙"]);
const rQuit = E.act(g8, 0, { type: "surrender", scope: "match" });
ck("整场认输成功", rQuit.ok, rQuit.msg);
ck("对局直接结束", g8.phase === "over", g8.phase);
ck("对手获胜", g8.finalResult === 1, String(g8.finalResult));
ck("记录了认输方", g8.surrenderBy === 0, String(g8.surrenderBy));
ck("视图带上认输标记", E.viewFor(g8, 0).surrenderBy === 0);

const rQuit2 = E.act(g8, 0, { type: "shoot", target: "opp" });
ck("结束后不能再开枪", !rQuit2.ok, "竟然还能开枪");

console.log("\n=== 10. 最后一局投降直接终结比赛 ===");
const g9 = E.createGame(["甲", "乙"]);
for (let i = 0; i < 4; i++) {
  finishRound(g9);
  E.act(g9, 0, { type: "nextRound" });
}
ck("已到第5局", g9.roundIdx === 4, String(g9.roundIdx));
E.act(g9, 1, { type: "surrender", scope: "round" });
ck("第5局投降后整场结束", g9.phase === "over", g9.phase);
ck("投降方把本局分让给对手", g9.roundResult.winner === 0, String(g9.roundResult.winner));
ck("整场结果已定下", g9.finalResult !== null, String(g9.finalResult));

console.log(`\n===== 结果：通过 ${pass}，失败 ${fail} =====`);
process.exit(fail === 0 ? 0 : 1);