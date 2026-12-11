// v4 新道具自测：无中生有 / 顺手牵羊
const E = require("./game.js");

let pass = 0;
let fail = 0;
function ck(name, cond, extra = "") {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${extra ? "  → " + extra : ""}`); }
}

function toRound2(g) {
  let guard = 0;
  while (g.phase === "playing" && guard++ < 60) {
    const r = E.act(g, g.current, { type: "shoot", target: "opp" });
    if (!r.ok) break;
  }
  E.act(g, 0, { type: "nextRound" });
  return g;
}

function freshRound2(aItems, bItems) {
  const g = toRound2(E.createGame(["甲", "乙"]));
  g.players[0].items = aItems.slice();
  g.players[1].items = bItems.slice();
  g.current = 0;
  g.itemUsed = [0, 0];
  g.itemUsedDetail = {};
  return g;
}

console.log("=== 1. 无中生有：净赚一张 ===");
const g1 = freshRound2(["无中生有"], ["桃", "酒"]);
const deckBefore = g1.deck.length;
const r1 = E.act(g1, 0, { type: "useItem", item: "无中生有" });
ck("使用成功", r1.ok, r1.msg);
ck("手牌从 1 张变 2 张（用掉 1 摸 2）", g1.players[0].items.length === 2,
  String(g1.players[0].items.length));
ck("牌堆少 2 张", g1.deck.length === deckBefore - 2,
  `${deckBefore} → ${g1.deck.length}`);
ck("日志有记录", g1.log.some((l) => l.includes("无中生有")), JSON.stringify(g1.log.slice(-2)));

console.log("\n=== 2. 无中生有：牌堆空了也能摸 ===");
const g2 = freshRound2(["无中生有"], ["桃"]);
g2.deck = [];
const r2 = E.act(g2, 0, { type: "useItem", item: "无中生有" });
ck("牌堆空时也能用", r2.ok, r2.msg);
ck("摸到 2 张", g2.players[0].items.length === 2, String(g2.players[0].items.length));
ck("自动重洗了牌堆", g2.deck.length === 23 - 2, String(g2.deck.length));

console.log("\n=== 3. 无中生有：计入回合道具次数 ===");
const g3 = freshRound2(["无中生有", "无中生有", "无中生有"], ["桃"]);
E.act(g3, 0, { type: "useItem", item: "无中生有" });
E.act(g3, 0, { type: "useItem", item: "无中生有" });
const r3 = E.act(g3, 0, { type: "useItem", item: "无中生有" });
ck("第2局上限 2，第三个被拒", !r3.ok, r3.ok ? "竟然成功" : r3.msg);

console.log("\n=== 4. 顺手牵羊：随机拿一张 ===");
const g4 = freshRound2(["顺手牵羊"], ["桃", "酒", "画地为牢"]);
const deck4 = g4.deck.length;
const r4 = E.act(g4, 0, { type: "useItem", item: "顺手牵羊" });
ck("使用成功", r4.ok, r4.msg);
ck("对方少一张", g4.players[1].items.length === 2, String(g4.players[1].items.length));
ck("我拿到 1 张（顺手牵羊本身用掉了）", g4.players[0].items.length === 1,
  String(g4.players[0].items.length));
ck("拿到的是对方原有的牌",
  ["桃", "酒", "画地为牢"].includes(g4.players[0].items[0]), String(g4.players[0].items[0]));
ck("牌堆数量不变", g4.deck.length === deck4, `${deck4} → ${g4.deck.length}`);
ck("日志记录了被拿走的牌",
  g4.log.some((l) => l.includes("顺手牵羊") && l.includes(g4.players[0].items[0])),
  JSON.stringify(g4.log.slice(-2)));

console.log("\n=== 5. 顺手牵羊：指定拿走已看穿的那张 ===");
const g5 = freshRound2(["攻心", "顺手牵羊"], ["桃", "酒", "釜底抽薪"]);
const peek = E.act(g5, 0, { type: "useItem", item: "攻心" });
ck("先攻心成功", peek.ok, peek.msg);
const seen = g5.revealed[0][0];
ck("看到了一张", typeof seen === "string", String(seen));

const r5 = E.act(g5, 0, { type: "useItem", item: "顺手牵羊", targetItem: seen });
ck("指定拿取成功", r5.ok, r5.msg);
ck("拿到的是看穿的那张", g5.players[0].items.includes(seen), g5.players[0].items.join(","));
ck("对方失去该张", !g5.players[1].items.includes(seen), g5.players[1].items.join(","));
ck("揭示同步移除", !g5.revealed[0].includes(seen), JSON.stringify(g5.revealed[0]));

console.log("\n=== 6. 顺手牵羊：指定一张没看穿的，退回随机 ===");
const g6 = freshRound2(["顺手牵羊"], ["桃", "酒"]);
const r6 = E.act(g6, 0, { type: "useItem", item: "顺手牵羊", targetItem: "釜底抽薪" });
ck("未看穿的指定不会报错，按随机处理", r6.ok, r6.msg);
ck("对方仍少一张", g6.players[1].items.length === 1, String(g6.players[1].items.length));
ck("拿到的是对方真实持有的牌", ["桃", "酒"].includes(g6.players[0].items[0]),
  String(g6.players[0].items[0]));

console.log("\n=== 7. 顺手牵羊：对方空手不能白扣 ===");
const g7 = freshRound2(["顺手牵羊"], []);
const r7 = E.act(g7, 0, { type: "useItem", item: "顺手牵羊" });
ck("被拒绝", !r7.ok, r7.msg);
ck("道具没被扣掉", g7.players[0].items.length === 1, String(g7.players[0].items.length));

console.log("\n=== 8. 顺手牵羊：拿走攻心看穿的牌后，对方看我的揭示不受影响 ===");
const g8 = freshRound2(["攻心", "顺手牵羊"], ["桃", "酒"]);
// 先让乙攻心看甲一张牌，再让甲顺手牵羊
g8.players[0].items = ["顺手牵羊"];
g8.revealed[1] = ["顺手牵羊"];   // 模拟：乙之前看穿过甲的顺手牵羊
g8.current = 0;
E.act(g8, 0, { type: "useItem", item: "顺手牵羊" });
ck("甲的牌被乙看穿的记录随消耗失效",
  !g8.revealed[1].includes("顺手牵羊"), JSON.stringify(g8.revealed[1]));

console.log("\n=== 9. 两个新道具都在整副牌里各只有 1 张 ===");
const cnt = {};
E.DECK_TEMPLATE.forEach((n) => { cnt[n] = (cnt[n] || 0) + 1; });
ck("无中生有 1 张", cnt["无中生有"] === 1, String(cnt["无中生有"]));
ck("顺手牵羊 1 张", cnt["顺手牵羊"] === 1, String(cnt["顺手牵羊"]));
ck("总数 23 张", E.DECK_TEMPLATE.length === 23, String(E.DECK_TEMPLATE.length));

console.log(`\n===== 结果：通过 ${pass}，失败 ${fail} =====`);
process.exit(fail === 0 ? 0 : 1);