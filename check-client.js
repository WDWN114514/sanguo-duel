const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "public/index.html"), "utf8");

const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.log("没找到脚本"); process.exit(1); }
const code = m[1];

try { new Function(code); console.log("✓ 客户端脚本语法 OK"); }
catch (e) { console.log("✗ 客户端脚本语法错误：" + e.message); process.exit(1); }

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]));
const refs = new Set([...code.matchAll(/\$\("([^"]+)"\)/g)].map((x) => x[1]));
const missing = [...refs].filter((r) => !ids.has(r));
console.log(missing.length ? "⚠ 可能缺失的元素 id：" + missing.join(", ") : "✓ 静态引用的元素 id 全部存在（动态生成的除外）");

const dynIds = [...code.matchAll(/id="([A-Za-z]+)"/g)].map((x) => x[1]);
const dynMissing = [...new Set(dynIds)].filter((d) => !ids.has(d));
console.log(dynMissing.length
  ? "ℹ 弹层里动态创建的 id（正常，运行时才存在）：" + dynMissing.join(", ")
  : "✓ 无动态 id");

// 粗略检查标签配对
const open = (html.match(/<div\b/g) || []).length;
const close = (html.match(/<\/div>/g) || []).length;
console.log(open === close ? `✓ div 标签配对（${open} 组）` : `⚠ div 不配对：开 ${open} 闭 ${close}`);