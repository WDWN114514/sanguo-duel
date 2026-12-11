// ============================================================
// 三国轮盘决斗 · 规则引擎（纯逻辑，不碰网络、不碰页面）
// 所有随机数都在这里生成，客户端拿不到，改浏览器也作弊不了
// ============================================================

const ITEM_POOL = ["桃", "酒", "画地为牢", "管中窥豹", "釜底抽薪", "攻心", "无中生有", "顺手牵羊"];

// ---------- 道具堆 ----------
// 全场共用一个牌堆：4 桃、4 酒、2 画地为牢、4 管中窥豹、4 釜底抽薪、3 攻心、1 无中生有、1 顺手牵羊 = 23 张
// 两人都从这个堆里抽；堆空了自动重洗一个新的
const DECK_TEMPLATE = [
  "桃", "桃", "桃", "桃",
  "酒", "酒", "酒", "酒",
  "画地为牢", "画地为牢",
  "管中窥豹", "管中窥豹", "管中窥豹", "管中窥豹",
  "釜底抽薪", "釜底抽薪", "釜底抽薪", "釜底抽薪",
  "攻心", "攻心", "攻心",
  "无中生有",
  "顺手牵羊"
];

// ---------- 五大 局 配置 ----------
const ROUNDS = [
  {
    name: "第1大局",
    baseHp: 1,
    baseMaxHp: 5,
    scoreWin: 1,
    bulletRule: {
      type: "random3or4",
      case3: { solid: 1, hollow: 2 },
      case4List: [
        { solid: 2, hollow: 2 },
        { solid: 1, hollow: 3 }
      ]
    },
    itemStartCount: 0,
    itemRefillPerBulletRound: 0,
    itemUseLimitPerTurn: 0
  },
  {
    name: "第2大局",
    baseHp: 2,
    baseMaxHp: 5,
    scoreWin: 1,
    bulletRule: { type: "fixed", solid: 3, hollow: 3 },
    itemStartCount: 2,
    itemRefillPerBulletRound: 2,
    itemUseLimitPerTurn: 2
  },
  {
    name: "第3大局",
    baseHp: 3,
    baseMaxHp: 5,
    scoreWin: 1,
    bulletRule: { type: "random8", solid: 4, hollow: 4 },
    itemStartCount: 4,
    itemRefillPerBulletRound: 2,
    itemUseLimitPerTurn: 2
  },
  {
    name: "第4大局",
    baseHp: 4,
    baseMaxHp: 5,
    scoreWinBuffActive: 2,
    scoreWinNormal: 1,
    buffTriggerRule: "zero",      // 得分为 0 的一方触发
    buffName: "背水一战",
    bulletRule: { type: "random8", solid: 4, hollow: 4 },
    itemStartCount: 4,
    itemRefillPerBulletRoundNormal: 2,
    itemRefillPerBulletRoundBuff: 3,
    itemUseLimitPerTurnNormal: 2,
    itemUseLimitPerTurnBuff: 3
  },
  {
    name: "第5大局",
    baseHp: 4,
    baseMaxHp: 5,
    scoreWinBuffActive: 2,
    scoreWinNormal: 1,
    buffTriggerRule: "behind",    // 比分落后的一方触发
    buffName: "绝境反击",
    bulletRule: { type: "random8", solid: 4, hollow: 4 },
    itemStartCount: 4,
    itemRefillPerBulletRoundNormal: 2,
    itemRefillPerBulletRoundBuff: 3,
    itemUseLimitPerTurnNormal: 2,
    itemUseLimitPerTurnBuff: 3
  }
];

// 单种道具每回合可用次数
const ITEM_TURN_LIMIT = {
  "桃": 999,
  "酒": 999,
  "画地为牢": 1,
  "管中窥豹": 1,
  "釜底抽薪": 999,
  "攻心": 999,
  "无中生有": 999,
  "顺手牵羊": 999
};

const num = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);

// ---------- 随机工具 ----------
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 从道具堆抽一张；堆空了就重洗一个新的
function drawItem(g) {
  if (!g.deck || g.deck.length === 0) {
    g.deck = shuffle(DECK_TEMPLATE.slice());
    pushLog(g, `道具堆已抽空，重新洗牌（新堆 ${g.deck.length} 张）`);
  }
  return g.deck.pop();
}

// 连续抽 n 张
function drawItems(g, n) {
  const out = [];
  for (let i = 0; i < num(n); i++) out.push(drawItem(g));
  return out;
}

function genBulletQueue(cfg) {
  const rule = cfg.bulletRule;
  const arr = [];
  if (rule.type === "fixed") {
    for (let i = 0; i < rule.solid; i++) arr.push("实心");
    for (let i = 0; i < rule.hollow; i++) arr.push("空心");
  } else if (rule.type === "random3or4") {
    const useSmall = Math.random() < 0.5;
    const setting = useSmall
      ? rule.case3
      : rule.case4List[Math.floor(Math.random() * rule.case4List.length)];
    for (let i = 0; i < setting.solid; i++) arr.push("实心");
    for (let i = 0; i < setting.hollow; i++) arr.push("空心");
  } else {
    for (let i = 0; i < rule.solid; i++) arr.push("实心");
    for (let i = 0; i < rule.hollow; i++) arr.push("空心");
  }
  return shuffle(arr);
}

// ---------- buff 判定 ----------
// 返回 { owner: 0 | 1 | null, name: string }
function checkBuff(g, cfg) {
  if (!cfg.buffTriggerRule) return { owner: null, name: "" };
  const s0 = num(g.score[0]);
  const s1 = num(g.score[1]);

  if (cfg.buffTriggerRule === "zero") {
    // 得分为 0 的一方触发（双方都 0 分则不触发；一方 0 一方有分，则 0 分方触发）
    if (s0 === 0 && s1 > 0) return { owner: 0, name: cfg.buffName };
    if (s1 === 0 && s0 > 0) return { owner: 1, name: cfg.buffName };
    return { owner: null, name: "" };
  }

  if (cfg.buffTriggerRule === "behind") {
    if (s0 === s1) return { owner: null, name: "" };
    return { owner: s0 < s1 ? 0 : 1, name: cfg.buffName };
  }

  return { owner: null, name: "" };
}

// 某玩家的单回合道具上限
function itemLimitOf(cfg, idx, buffOwner) {
  if (buffOwner === idx && cfg.itemUseLimitPerTurnBuff != null) {
    return num(cfg.itemUseLimitPerTurnBuff);
  }
  if (cfg.itemUseLimitPerTurnNormal != null) return num(cfg.itemUseLimitPerTurnNormal);
  return num(cfg.itemUseLimitPerTurn);
}

// 某玩家每轮装填时补充的道具数
function refillOf(cfg, idx, buffOwner) {
  if (buffOwner === idx && cfg.itemRefillPerBulletRoundBuff != null) {
    return num(cfg.itemRefillPerBulletRoundBuff);
  }
  if (cfg.itemRefillPerBulletRoundNormal != null) return num(cfg.itemRefillPerBulletRoundNormal);
  return num(cfg.itemRefillPerBulletRound);
}

// 赢下本局得分
function scoreGainOf(cfg, buffActive) {
  if (buffActive && cfg.scoreWinBuffActive != null) return num(cfg.scoreWinBuffActive) || 1;
  if (cfg.scoreWinNormal != null) return num(cfg.scoreWinNormal) || 1;
  return num(cfg.scoreWin) || 1;
}

// ---------- 建房 ----------
function createGame(names) {
  const g = {
    phase: "playing",          // playing | roundEnd | over
    roundIdx: 0,
    score: [0, 0],
    players: [
      { name: names[0] || "玩家A", hp: 0, maxHp: 5, items: [], selfWine: 0, giftWine: 0 },
      { name: names[1] || "玩家B", hp: 0, maxHp: 5, items: [], selfWine: 0, giftWine: 0 }
    ],
    current: 0,
    bulletQueue: [],
    forceNoCancel: false,
    skipTurn: false,
    itemUsed: [0, 0],
    itemUsedDetail: {},
    deck: shuffle(DECK_TEMPLATE.slice()),   // 全场共用的道具堆
    revealed: [[], []],                     // revealed[i] = i 看穿到的对手道具
    surrenderBy: null,                      // 整场认输的人（null 表示正常打完）
    buffOwner: null,
    buffName: "",
    roundResult: null,
    finalResult: null,
    turnStartedAt: Date.now(),
    log: []
  };
  startRound(g);
  return g;
}

function startRound(g) {
  const cfg = ROUNDS[g.roundIdx];
  const buff = checkBuff(g, cfg);
  g.buffOwner = buff.owner;
  g.buffName = buff.name;

  g.players.forEach((p) => {
    p.hp = cfg.baseHp;
    p.maxHp = cfg.baseMaxHp;
    p.selfWine = 0;
    p.giftWine = 0;
    p.items = drawItems(g, cfg.itemStartCount);
  });

  g.bulletQueue = genBulletQueue(cfg);
  g.current = 0;
  g.forceNoCancel = false;
  g.skipTurn = false;
  g.itemUsed = [0, 0];
  g.itemUsedDetail = {};
  g.revealed = [[], []];     // 进入新的大局，之前看穿的信息全部作废
  g.roundResult = null;

  pushLog(g, `—— ${cfg.name} 开始 ——`);
  if (buff.owner !== null) {
    pushLog(g, `${g.players[buff.owner].name} 触发【${buff.name}】`);
  }
}

function pushLog(g, text) {
  g.log.push(text);
  if (g.log.length > 200) g.log.shift();
}

// 回合开始，重置该玩家的道具计数
function resetTurnCounters(g, idx) {
  g.itemUsed[idx] = 0;
  g.itemUsedDetail = {};
}

// ---------- 动作入口 ----------
// 单回合思考时间上限：180 秒（可用环境变量覆盖，仅测试用）
const TURN_LIMIT_MS = Number(process.env.TURN_LIMIT_MS) || 180 * 1000;

// 包装：任何一次有效动作都重新开始计时
function act(g, idx, action) {
  const result = actInner(g, idx, action);
  if (result.ok) g.turnStartedAt = Date.now();
  return result;
}

// 返回 { ok: true } 或 { ok: false, msg: "..." }
function actInner(g, idx, action) {
  if (!action || typeof action.type !== "string") return fail("无效操作");

  if (action.type === "nextRound") {
    if (g.phase !== "roundEnd") return fail("现在不能开始下一局");
    g.roundIdx += 1;
    g.roundResult = null;
    g.phase = "playing";
    startRound(g);
    return ok();
  }

  if (action.type === "playAgain") {
    if (g.phase !== "over") return fail("对局还没结束");
    g.roundIdx = 0;
    g.score = [0, 0];
    g.roundResult = null;
    g.finalResult = null;
    g.surrenderBy = null;
    g.deck = shuffle(DECK_TEMPLATE.slice());
    g.revealed = [[], []];
    g.log = [];
    g.phase = "playing";
    startRound(g);
    return ok();
  }

  if (g.phase !== "playing") return fail("现在不是行动阶段");

  // 投降不受回合限制，随时可以点
  if (action.type === "surrender") return surrender(g, idx, action);

  if (g.current !== idx) return fail("还没轮到你");

  if (action.type === "useItem") return useItem(g, idx, action);
  if (action.type === "shoot") return shoot(g, idx, action);

  return fail("未知操作");
}

// 某张牌离开某人手牌后，另一边对它的「攻心」揭示同步失效
function removeReveal(g, watcher, name) {
  if (!Array.isArray(g.revealed[watcher])) return;
  const k = g.revealed[watcher].indexOf(name);
  if (k >= 0) g.revealed[watcher].splice(k, 1);
}

// 攻心：对方手上还没被我看穿的那部分道具（多重集合，支持同名多张）
function unwatchedOppItems(g, idx) {
  const opp = g.players[1 - idx];
  const pool = opp.items.slice();
  (g.revealed[idx] || []).forEach((n) => {
    const k = pool.indexOf(n);
    if (k >= 0) pool.splice(k, 1);
  });
  return pool;
}

// 投降：scope = "round"（认输本局）| "match"（退出整场）
function surrender(g, idx, action) {
  const scope = action.scope === "match" ? "match" : "round";
  const oppIdx = 1 - idx;
  const me = g.players[idx];
  const opp = g.players[oppIdx];

  if (scope === "match") {
    g.surrenderBy = idx;
    g.roundResult = null;
    g.phase = "over";
    g.finalResult = oppIdx;
    pushLog(g, `${me.name} 认输，退出对局`);
    pushLog(g, `${opp.name} 获得最终胜利`);
    return ok();
  }

  pushLog(g, `${me.name} 认输，放弃 ${ROUNDS[g.roundIdx].name}`);
  endRound(g, oppIdx);
  return ok();
}

function useItem(g, idx, action) {
  const cfg = ROUNDS[g.roundIdx];
  const p = g.players[idx];
  const oppIdx = 1 - idx;
  const opp = g.players[oppIdx];

  const name = String(action.item || "");
  if (!ITEM_POOL.includes(name)) return fail("没有这个道具");

  const pos = p.items.indexOf(name);
  if (pos === -1) return fail("你手上没有这个道具");

  // 回合总道具次数
  const turnLimit = itemLimitOf(cfg, idx, g.buffOwner);
  if (g.itemUsed[idx] >= turnLimit) {
    return fail(`本回合最多只能用 ${turnLimit} 个道具`);
  }

  // 单种道具次数
  const usedSame = g.itemUsedDetail[name] || 0;
  const cap = ITEM_TURN_LIMIT[name] || 999;
  if (usedSame >= cap) return fail(`「${name}」本回合已经用过了`);

  // 桃：先检查目标合法性，避免白白扣道具
  if (name === "桃") {
    const targetKey = action.target === "opp" ? "opp" : "self";
    const target = targetKey === "self" ? p : opp;
    if (target.hp <= 0) return fail("目标已经倒下，不能使用桃");
    if (target.hp >= target.maxHp) return fail("目标血量已满，不能使用桃");
  }

  // 攻心：对方没有可看穿的道具就别浪费
  if (name === "攻心" && unwatchedOppItems(g, idx).length === 0) {
    return fail("对方没有可查看的道具了");
  }

  // 顺手牵羊：对方空手就别浪费
  if (name === "顺手牵羊" && opp.items.length === 0) {
    return fail("对方没有道具可以拿");
  }

  // 扣道具
  p.items.splice(pos, 1);
  g.itemUsed[idx] += 1;
  g.itemUsedDetail[name] = usedSame + 1;

  // 我消耗掉一张道具 → 对手之前看穿这张的揭示同步失效
  removeReveal(g, 1 - idx, name);

  if (name === "桃") {
    const targetKey = action.target === "opp" ? "opp" : "self";
    const target = targetKey === "self" ? p : opp;
    target.hp = Math.min(target.maxHp, target.hp + 1);
    pushLog(g, `${p.name} 使用「桃」→ ${targetKey === "self" ? "自己" : opp.name}，回 1 血`);
  } else if (name === "酒") {
    p.selfWine += 1;
    pushLog(g, `${p.name} 使用「酒」，酒气蓄势`);
  } else if (name === "画地为牢") {
    g.skipTurn = true;
    pushLog(g, `${p.name} 使用「画地为牢」，本回合开枪后回合保留`);
  } else if (name === "管中窥豹") {
    if (g.bulletQueue.length === 0) {
      nextBulletRound(g);
      pushLog(g, `${p.name} 使用「管中窥豹」，正好弹尽重装`);
      return ok();
    }
    // 结果只回给使用者，不进公共日志（避免对手看到）
    const head = g.bulletQueue[0];
    pushLog(g, `${p.name} 使用「管中窥豹」`);
    return ok({ private: { to: idx, type: "peek", bullet: head } });
  } else if (name === "釜底抽薪") {
    if (g.bulletQueue.length === 0) {
      nextBulletRound(g);
      pushLog(g, `${p.name} 使用「釜底抽薪」，正好弹尽重装`);
      return ok();
    }
    const removed = g.bulletQueue.shift();
    pushLog(g, `${p.name} 使用「釜底抽薪」，抽走一发「${removed}」`);
  } else if (name === "攻心") {
    const candidates = unwatchedOppItems(g, idx);
    const peeked = candidates[Math.floor(Math.random() * candidates.length)];
    g.revealed[idx].push(peeked);
    pushLog(g, `${p.name} 使用「攻心」，看穿对手一张牌`);
    // 看穿结果只给使用者，不进公共日志
    return ok({ private: { to: idx, type: "reveal", item: peeked } });
  } else if (name === "无中生有") {
    const got = drawItems(g, 2);
    p.items.push(...got);
    pushLog(g, `${p.name} 使用「无中生有」，摸到 2 张新牌`);
  } else if (name === "顺手牵羊") {
    // 指定拿走某张（只能是已经被攻心看穿过的那张），否则随机
    const want = String(action.targetItem || "");
    let takeIdx = -1;
    if (want && (g.revealed[idx] || []).includes(want)) {
      takeIdx = opp.items.indexOf(want);
    }
    if (takeIdx === -1) {
      takeIdx = Math.floor(Math.random() * opp.items.length);
    }
    const stolen = opp.items.splice(takeIdx, 1)[0];
    p.items.push(stolen);
    // 这张已经到我手上了，之前看穿它的记录作废
    removeReveal(g, idx, stolen);
    pushLog(g, `${p.name} 使用「顺手牵羊」，从 ${opp.name} 那里拿走一张「${stolen}」`);
  }

  return ok();
}

function shoot(g, idx, action) {
  const cfg = ROUNDS[g.roundIdx];
  const p = g.players[idx];
  const oppIdx = 1 - idx;
  const opp = g.players[oppIdx];
  const target = String(action.target || "");

  // ---- 取消开枪 ----
  if (target === "cancel") {
    if (g.forceNoCancel) return fail("这一枪必须打出去，不能取消");

    if (g.skipTurn) {
      g.skipTurn = false;
      pushLog(g, `${p.name} 取消开枪，「画地为牢」保留回合`);
      resetTurnCounters(g, idx);
      return ok();
    }

    // 普通取消：酒气转成对手的遗赠
    opp.giftWine += p.selfWine;
    p.selfWine = 0;
    g.forceNoCancel = true;
    pushLog(g, `${p.name} 放弃开枪，回合交给 ${opp.name}`);
    g.current = oppIdx;
    resetTurnCounters(g, oppIdx);
    return ok();
  }

  if (target !== "self" && target !== "opp") return fail("开枪方向无效");

  if (g.bulletQueue.length === 0) nextBulletRound(g);

  const bullet = g.bulletQueue.shift();
  const dmg = 1 + p.selfWine + p.giftWine;
  p.selfWine = 0;
  p.giftWine = 0;
  g.forceNoCancel = false;

  const targetIdx = target === "self" ? idx : oppIdx;
  const targetP = g.players[targetIdx];
  const dirText = target === "self" ? "自己" : targetP.name;

  if (bullet === "实心") {
    targetP.hp -= dmg;
    pushLog(g, `${p.name} 朝${dirText}开枪 · 实心 · 造成 ${dmg} 点伤害`);
  } else {
    pushLog(g, `${p.name} 朝${dirText}开枪 · 空心 · 无事发生`);
  }

  // 有人倒下 → 结算本局
  if (targetP.hp <= 0) {
    targetP.hp = 0;
    endRound(g, idx);
    return ok();
  }

  // 回合归属
  if (g.skipTurn) {
    g.skipTurn = false;
    pushLog(g, `「画地为牢」生效，${p.name} 继续行动`);
    resetTurnCounters(g, idx);
  } else if (target === "self" && bullet === "空心") {
    pushLog(g, `空心弹打自己，${p.name} 继续行动`);
    resetTurnCounters(g, idx);
  } else {
    g.current = oppIdx;
    resetTurnCounters(g, oppIdx);
  }

  if (g.bulletQueue.length === 0) nextBulletRound(g);
  return ok();
}

// 弹仓打空：装填 + 按规则补道具
function nextBulletRound(g) {
  const cfg = ROUNDS[g.roundIdx];
  g.bulletQueue = genBulletQueue(cfg);

  const r0 = refillOf(cfg, 0, g.buffOwner);
  const r1 = refillOf(cfg, 1, g.buffOwner);
  g.players[0].items.push(...drawItems(g, r0));
  g.players[1].items.push(...drawItems(g, r1));

  if (r0 > 0 || r1 > 0) {
    const parts = [];
    if (r0 > 0) parts.push(`${g.players[0].name} 补 ${r0} 个`);
    if (r1 > 0) parts.push(`${g.players[1].name} 补 ${r1} 个`);
    pushLog(g, `弹仓打空，重新装填 · ${parts.join("，")}`);
  } else {
    pushLog(g, `弹仓打空，重新装填 · 本局不补道具`);
  }
}

// 本局结束
function endRound(g, winnerIdx) {
  const cfg = ROUNDS[g.roundIdx];
  const buffActive = g.buffOwner !== null;
  const gain = scoreGainOf(cfg, buffActive);

  g.score[winnerIdx] += gain;
  pushLog(g, `${g.players[winnerIdx].name} 赢下 ${cfg.name}，+${gain} 分`);

  const isLast = g.roundIdx === ROUNDS.length - 1;
  g.roundResult = {
    winner: winnerIdx,
    winnerName: g.players[winnerIdx].name,
    gain,
    isLast,
    score: [g.score[0], g.score[1]]
  };

  if (isLast) {
    g.phase = "over";
    const [a, b] = g.score;
    g.finalResult = a === b ? "draw" : a > b ? 0 : 1;
    pushLog(g, a === b ? `五大 局 打完，双方同分` : `${g.players[a > b ? 0 : 1].name} 最终获胜`);
  } else {
    g.phase = "roundEnd";
  }
}

// ---------- 视图（按玩家过滤，别人的手牌只给数量） ----------
function viewFor(g, idx) {
  const cfg = ROUNDS[g.roundIdx];
  const me = g.players[idx];
  const opp = g.players[1 - idx];

  return {
    phase: g.phase,
    roundIdx: g.roundIdx,
    roundName: cfg.name,
    roundTotal: ROUNDS.length,
    score: { me: num(g.score[idx]), opp: num(g.score[1 - idx]) },
    bullet: {
      solid: g.bulletQueue.filter((x) => x === "实心").length,
      hollow: g.bulletQueue.filter((x) => x === "空心").length
    },
    me: {
      name: me.name,
      hp: me.hp,
      maxHp: me.maxHp,
      items: me.items.slice(),
      itemUsed: g.current === idx ? g.itemUsed[idx] : 0,
      itemLimit: itemLimitOf(cfg, idx, g.buffOwner)
    },
    opp: {
      name: opp.name,
      hp: opp.hp,
      maxHp: opp.maxHp,
      itemCount: opp.items.length
    },
    // 我用「攻心」看穿的对方道具（对方用掉或换局就自动消失）
    oppRevealed: (g.revealed[idx] || []).slice(),
    myTurn: g.current === idx && g.phase === "playing",
    canCancel: !g.forceNoCancel,
    buff: g.buffOwner === null
      ? null
      : { mine: g.buffOwner === idx, name: g.buffName },
    roundResult: g.roundResult,
    finalResult: g.finalResult,
    surrenderBy: g.surrenderBy,
    log: g.log.slice(-60),
    round: {
      startHp: cfg.baseHp
    },
    turnRemainMs: Math.max(0, TURN_LIMIT_MS - (Date.now() - g.turnStartedAt)),
    turnLimitMs: TURN_LIMIT_MS
  };
}

function ok(extra) {
  return Object.assign({ ok: true }, extra || {});
}

function fail(msg) {
  return { ok: false, msg };
}

module.exports = {
  ROUNDS,
  TURN_LIMIT_MS,
  ITEM_POOL,
  DECK_TEMPLATE,
  createGame,
  act,
  viewFor,
  checkBuff,
  genBulletQueue,
  pushLog
};