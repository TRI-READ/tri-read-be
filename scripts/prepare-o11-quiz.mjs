import { readFileSync, writeFileSync } from "node:fs";

const [source, target, practiceSet] = process.argv.slice(2);
if (!source || !target) {
  throw new Error("Usage: node scripts/prepare-o11-quiz.mjs SOURCE.html TARGET.html [VER001.json]");
}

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
if (practiceSet) {
  if (!html.includes("Blueprint Quiz V11</title>")) throw new Error("VER001 requires the V11 base.");
  const { questions } = JSON.parse(readFileSync(practiceSet, "utf8").replace(/^\uFEFF/, ""));
  if (!Array.isArray(questions) || questions.length !== 50) throw new Error("Expected 50 VER001 questions.");
  const domains = new Set(["UI Design", "Logic", "Fetching Data", "Data Modeling",
    "Reactive Apps", "Architecture & Security"]);
  const practice = questions.map(({ id, domain, q, opts, a, exp, docs = [], img }, index) => {
    if (id !== "VER-001-" + String(index + 1).padStart(2, "0") || !domains.has(domain)
        || typeof q !== "string" || !Array.isArray(opts) || opts.length !== 4
        || opts.some(option => typeof option !== "string") || !Number.isInteger(a) || a < 0 || a > 3
        || typeof exp !== "string" || !Array.isArray(docs)
        || docs.some(doc => !doc || typeof doc.title !== "string"
          || typeof doc.url !== "string" || new URL(doc.url).protocol !== "https:")
        || (img && !/^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+={0,2}$/.test(img))) {
      throw new Error("Invalid VER001 question at position " + (index + 1));
    }
    if (html.includes(JSON.stringify(id))) throw new Error("Question ID already exists: " + id);
    return { id, domain, q, opts, a, exp, docs, img };
  });
  const encoded = JSON.stringify(practice).replaceAll("<", "\\u003c");
  replaceOnce(/const \$=id=>/g, "const PRACTICE = " + encoded
    + ";\nfor (const q of PRACTICE) MAP[q.id] = q.domain;\nconst $=id=>");
  replaceOnce(/ALL=\[\.\.\.BANK,\.\.\.SAMPLE,\.\.\.EXTENDED,\.\.\.ACADEMY_NEW\]/g,
    "ALL=[...BANK,...SAMPLE,...EXTENDED,...ACADEMY_NEW,...PRACTICE]");
  replaceOnce(/'extended','academy','all','images','wrong'/g,
    "'extended','academy','ver001','all','images','wrong'");
  replaceOnce(/function intro\(\)\{let c=state\.config,p=selectPool\(c\)/g,
    "function intro(){let c=state.config;if(c.pool==='ver001'){c.mode='random';c.count='all';c.domain='all'}let p=selectPool(c)");
  replaceOnce(/c\.pool==='academy'\?ACADEMY:c\.pool==='images'/g,
    "c.pool==='academy'?ACADEMY:c.pool==='ver001'?PRACTICE:c.pool==='images'");
  html = html.replaceAll("['sample','academy']", "['sample','academy','ver001']");
  replaceOnce(/\$\('count'\)\.disabled=c\.mode==='bp';/g,
    "$('count').disabled=c.mode==='bp'||c.pool==='ver001';$('mode').disabled=c.pool==='ver001';");
  replaceOnce(/academy:'Academy 기초 원본 20',all:'통합 460 \(중복 제외\)'/g,
    "academy:'Academy 기초 원본 20',ver001:'실전 제작 VER001 · 50문항',all:'통합 510 (중복 제외)'");
  replaceOnce(/통합 460문항/g, "실전 제작 50 추가 · 통합 510문항");
  replaceOnce(/const questionLabel=id=>/g,
    "const questionLabel=id=>typeof id==='string'&&id.startsWith('VER-001-')?'실전 제작 '+id:");
  replaceOnce(/function figure\(q\)\{/g, "function figure(q){if(q.img&&typeof q.id==='string'&&q.id.startsWith('VER-001-'))"
    + "return '<figure class=\"samplefig\"><img src=\"'+esc(q.img)+'\" alt=\"실전 제작 문항 참고 그림\"><figcaption>실전 제작 · 참고 그림</figcaption></figure>';");
}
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
html = html.replace("모든 선택·채점·회차 기록은 이 브라우저에 자동 저장됩니다. 학습 기록에서 다시 확인할 수 있습니다. 다른 기기·파일 경로에는 자동 동기화되지 않습니다.",
  "선택·채점·회차 기록은 로그인한 계정에 자동 저장됩니다. 같은 계정으로 다른 기기에서 이어서 학습할 수 있습니다.");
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
