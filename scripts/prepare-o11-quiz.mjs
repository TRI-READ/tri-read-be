import { readFileSync, writeFileSync } from "node:fs";

const [source, target] = process.argv.slice(2);
if (!source || !target) throw new Error("Usage: node scripts/prepare-o11-quiz.mjs SOURCE.html TARGET.html");

let html = readFileSync(source, "utf8");
if (!/<title>OutSystems O11 · Blueprint Quiz V(?:8|9|10|11)<\/title>/.test(html)
    || (html.match(/<script\b/g) || []).length !== 1) {
  throw new Error("Expected a single-script O11 Blueprint Quiz V8 through V11 document.");
}

function replaceOnce(pattern, replacement) {
  const matches = [...html.matchAll(pattern)];
  if (matches.length !== 1) throw new Error("Unexpected O11 document structure: " + pattern);
  html = html.replace(pattern, () => replacement);
}

const sync = readFileSync(new URL("./o11-quiz-sync.js", import.meta.url), "utf8");
// Preserve the original light appearance regardless of browser color preference.
replaceOnce(/^@media\(prefers-color-scheme:dark\)\{\s*:root\{[^{}]*\}\s*\}\r?\n/gm, "");
replaceOnce(/^:root\{/gm, ":root{color-scheme:only light;");
replaceOnce(/<div class="wrap">/g, '<div class="wrap" inert>');
replaceOnce(/<script>/g, "<script>\n(async () => {\n" + sync);
replaceOnce(/^[ \t]*try\{let x=migrate\(JSON\.parse\(localStorage\.getItem\(KEY\).*$/gm, "");
replaceOnce(/^[ \t]*function save\(\)\{.*$/gm, " function save(immediate = true) { queueProgress(state, immediate !== false); }");
replaceOnce(/!state\.run\.done\)save\(\)\},1000\)/g, "!state.run.done)save(false)},1000)");
// The original contains a personalized fallback record. The import file provides real history.
replaceOnce(/^[ \t]*const REPORTED_WRONG=.*\r?\n[ \t]*function hydrateHistory\(\)\{.*$/gm,
  " function hydrateHistory(){state.detailSchema=1;state.reportSeeded=true;if(state.run?.done)archiveRun(state.run,'completed')}");
replaceOnce(/자동 저장 · 이 브라우저/g, "자동 저장 · 내 계정");
replaceOnce(/\$\('history'\)\.onclick=\(\)=>\{tick\(\);save\(\);historyIndex=null;view='history';render\(\)\};hydrateHistory\(\);save\(\);render\(\);/g,
  `$('history').onclick=()=>{tick();save();historyIndex=null;view='history';render()};
const existing = await loadProgress();
if (existing != null) {
  const restored = migrate(existing);
  if (!valid(restored)) throw new Error("저장된 진행 기록 형식을 확인할 수 없습니다.");
  state = restored;
  view = state.run ? (state.run.done ? 'result' : 'quiz') : 'intro';
  notice = '계정에 저장된 진행 상황을 복원했습니다.';
}
hydrateHistory();
render();
last = performance.now();
if (existing != null) lastSaved = JSON.stringify(state);
progressReady = true;
document.querySelector('.wrap').inert = false;`);
// Keep imported text out of interpolated HTML even if numeric fields arrive as strings.
html = html.replaceAll('${h.score}/${h.total}', '${esc(h.score)}/${esc(h.total)}')
  .replaceAll('${x.correct}/${x.total}', '${esc(x.correct)}/${esc(x.total)}')
  .replace('</script>', `})().catch(error => {
    document.getElementById('save').textContent = '기록 불러오기 실패';
    const panel = document.getElementById('intro');
    panel.classList.remove('hidden');
    panel.textContent = error.message;
  });
</script>`);
if (html.includes("localStorage.") || html.includes("REPORTED_WRONG") || /<\/script\s*>[\s\S]*<\/script\s*>/i.test(html)) {
  throw new Error("Unexpected local storage, personal seed, or additional script in prepared page.");
}
writeFileSync(target, html, { flag: "wx" });
