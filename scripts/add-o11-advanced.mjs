// Apply to either prepared V11 edition. Keep private question content out of Git.
import { readFileSync, writeFileSync } from "node:fs";
import { Script } from "node:vm";

const [source, bank, target] = process.argv.slice(2);
if (!target) throw new Error("Usage: node scripts/add-o11-advanced.mjs PREPARED.html ADVANCED.json OUTPUT.html");

let html = readFileSync(source, "utf8");
const items = JSON.parse(readFileSync(bank, "utf8"));
const domains = JSON.parse(html.match(/const DOMAINS=(\[[^;]+\]);/)?.[1] ?? "[]");
const hasText = value => typeof value === "string" && value.trim().length > 0;
if (!Array.isArray(items) || items.length !== 100 || html.includes("ADV100-")) {
  throw new Error("Expected 100 questions and an unpatched V11 page.");
}
const questions = items.map(({ id, domain, q, opts, a, exp }, index) => {
  if (id !== "ADV100-" + String(index + 1).padStart(3, "0") ||
      !domains.includes(domain) || !hasText(q) || !hasText(exp) ||
      !Array.isArray(opts) || opts.length !== 4 || !opts.every(hasText) ||
      new Set(opts.map(option => option.trim())).size !== 4 ||
      !Number.isInteger(a) || a < 0 || a >= opts.length) {
    throw new Error("Invalid advanced question " + (index + 1));
  }
  return { id, domain, q, opts, a, exp };
});

function patch(anchor, replacement) {
  if (!html.includes(anchor) || html.indexOf(anchor) !== html.lastIndexOf(anchor)) {
    throw new Error("Unexpected V11 template: " + anchor);
  }
  html = html.replace(anchor, () => replacement);
}

// Keep the regular Blueprint pool unchanged, but register IDs for history and review.
patch("const PRACTICE = ", "const ADVANCED = " + JSON.stringify(questions).replaceAll("<", "\\u003c")
  + ";\nfor (const q of ADVANCED) MAP[q.id] = q.domain;\nconst PRACTICE = ");
patch("byId=new Map([...ALL,", "byId=new Map([...ALL,...ADVANCED,");
patch("c.pool==='wrong'?[...ALL,", "c.pool==='wrong'?[...ALL,...ADVANCED,");
patch("const POOL_NAMES={bank:", "const POOL_NAMES={advanced100:'실전 심화 100선',bank:");
patch("questionLabel=id=>", "questionLabel=id=>String(id).startsWith('ADV100-')?'실전 심화 '+id:");
patch("function selectPool(c){let pool=", "function selectPool(c){let pool=c.pool==='advanced100'?ADVANCED:");
// Reuse the fixed full-set controls, migration and shuffle switches of the NEW sets.
const fixedPools = /'newver004'(?=,\s*'all'|\]\.includes\(c\.pool\))/g;
if (!html.match(fixedPools)) throw new Error("Missing fixed-set controls");
html = html.replace(fixedPools, "'newver004','advanced100'");
patch("Academy 원본 20 별도", "Academy 원본 20 · 실전 심화 100선 별도");

new Script(html.split("<script>")[1].split("</script>")[0]);
writeFileSync(target, html, { flag: "wx" });
