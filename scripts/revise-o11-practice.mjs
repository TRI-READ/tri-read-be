import { readFileSync, writeFileSync } from "node:fs";

const [source, revisionsPath, target] = process.argv.slice(2);
if (!source || !revisionsPath || !target) {
  throw new Error("Usage: node scripts/revise-o11-practice.mjs SOURCE.json REVISIONS.json TARGET.json");
}
const read = path => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
const bank = read(source);
const revisions = read(revisionsPath);
if (!Array.isArray(bank.questions) || !revisions || typeof revisions !== "object" || Array.isArray(revisions)) {
  throw new Error("Expected a question bank and revisions keyed by question ID.");
}
const ids = new Set(bank.questions.map(q => q.id));
for (const [id, revision] of Object.entries(revisions)) {
  if (!ids.has(id) || !revision || Object.keys(revision).some(k => !["q", "opts", "a", "exp", "img"].includes(k))
      || !revision.q?.trim() || !revision.exp?.trim() || !Array.isArray(revision.opts)
      || revision.opts.length !== 4 || revision.opts.some(option => typeof option !== "string" || !option.trim())
      || new Set(revision.opts.map(option => option.trim())).size !== 4
      || !Number.isInteger(revision.a) || revision.a < 0 || revision.a >= 4) {
    throw new Error("Invalid practice revision: " + id);
  }
}
bank.questions = bank.questions.map(q => {
  if (!Object.hasOwn(revisions, q.id)) return q;
  const updated = { ...q, ...revisions[q.id] };
  if (updated.img === null) {
    for (const key of ["img", "figure", "imageType"]) delete updated[key];
  }
  return updated;
});
writeFileSync(target, JSON.stringify(bank, null, 2) + "\n", { flag: "wx" });
