import { readFileSync, writeFileSync } from "node:fs";

const [source, target, ...practiceSets] = process.argv.slice(2);
if (!source || !target) {
  throw new Error("Usage: node scripts/prepare-o11-quiz.mjs SOURCE.html TARGET.html [PRACTICE.json|PRACTICE.html ...]");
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
const resultCopy = readFileSync(new URL("./o11-result-copy.js", import.meta.url), "utf8");
if (practiceSets.length) {
  if (!html.includes("Blueprint Quiz V11</title>")) throw new Error("Practice sets require the V11 base.");
  const pools = new Map();
  const domains = new Set(["UI Design", "Logic", "Fetching Data", "Data Modeling",
    "Reactive Apps", "Architecture & Security"]);
  const practice = practiceSets.flatMap(path => {
    const input = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
    // Parse only the question JSON literal. The standalone quiz UI is not imported.
    const questions = /\.html$/i.test(path)
      ? JSON.parse(input.match(/^const Q=(\[.*\]);\r?$/m)?.[1] || "null")
      : JSON.parse(input).questions;
    if (!Array.isArray(questions) || questions.length !== 50) throw new Error("Expected 50 questions.");
    const prefix = questions[0]?.id?.match(/^(VER-00[1-3]|NEW-0[1-4])-01$/)?.[1];
    if (!prefix) throw new Error("Unexpected practice set.");
    const key = prefix.startsWith("NEW-") ? "newver0" + prefix.slice(4) : "ver" + prefix.slice(4);
    if (pools.has(key)) throw new Error("Duplicate practice set.");
    pools.set(key, prefix);
    return questions.map(({ id, domain, q, opts, a, exp, docs = [], img }, index) => {
      if (id !== prefix + "-" + String(index + 1).padStart(2, "0") || !domains.has(domain)
          || typeof q !== "string" || !Array.isArray(opts) || opts.length !== 4
          || opts.some(option => typeof option !== "string") || !Number.isInteger(a) || a < 0 || a > 3
          || typeof exp !== "string" || !Array.isArray(docs)
          || docs.some(doc => !doc || typeof doc.title !== "string"
            || typeof doc.url !== "string" || new URL(doc.url).protocol !== "https:")
          || (img && !/^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+={0,2}$/.test(img))) {
        throw new Error("Invalid " + prefix + " question at position " + (index + 1));
      }
      if (html.includes(JSON.stringify(id))) throw new Error("Question ID already exists: " + id);
      return { id, domain, q, opts, a, exp, docs, img };
    });
  });
  const newPools = [...pools].filter(([key]) => key.startsWith("newver"));
  const replacing = newPools.length > 0;
  if (replacing && !["ver001", "ver002", "ver003", "newver001"].every(key => pools.has(key))) {
    throw new Error("NEW practice sets require NEW VER001 and the three legacy sets to restore saved attempts.");
  }
  for (const [current, previous] of [["newver003", "newver002"], ["newver004", "newver003"]]) {
    if (pools.has(current) && !pools.has(previous)) {
      throw new Error(current + " requires " + previous + " to restore saved attempts.");
    }
  }
  const active = replacing ? new Map(newPools.sort(([a], [b]) => a.localeCompare(b))) : pools;
  const keys = [...active.keys()].map(key => "'" + key + "'").join(",");
  const isPractice = "[" + keys + "].includes(c.pool)";
  const label = prefix => prefix.startsWith("NEW-") ? "실전 제작 NEW VER0" + prefix.slice(4) + " · 50문항"
    : "실전 제작 VER" + prefix.slice(4) + " · 50문항";
  const labels = map => JSON.stringify(Object.fromEntries([...map].map(([key, prefix]) => [key, label(prefix)])));
  const count = active.size * 50;
  const encoded = JSON.stringify(practice).replaceAll("<", "\\u003c");
  replaceOnce(/const \$=id=>/g, "const PRACTICE = " + encoded
    + ";\nconst PRACTICE_POOLS = " + JSON.stringify(Object.fromEntries(active))
    + ";\nconst PRACTICE_LABELS = " + labels(pools)
    + ";\nconst ACTIVE_PRACTICE = PRACTICE.filter(q => Object.values(PRACTICE_POOLS).includes(q.id.slice(0, -3)));"
    + "\nfor (const q of PRACTICE) MAP[q.id] = q.domain;\nconst $=id=>");
  replaceOnce(/ALL=\[\.\.\.BANK,\.\.\.SAMPLE,\.\.\.EXTENDED,\.\.\.ACADEMY_NEW\]/g,
    "ALL=[...BANK,...SAMPLE,...EXTENDED,...ACADEMY_NEW,...ACTIVE_PRACTICE]");
  replaceOnce(/new Map\(\[\.\.\.ALL,\.\.\.ACADEMY,\.\.\.RETIRED\]/g,
    "new Map([...ALL,...ACADEMY,...RETIRED,...PRACTICE]");
  replaceOnce(/POOL_NAMES\[p\]\|\|p/g, "POOL_NAMES[p]||PRACTICE_LABELS[p]||p");
  replaceOnce(/'extended','academy','all','images','wrong'/g,
    "'extended','academy'," + keys + ",'all','images','wrong'");
  replaceOnce(/function intro\(\)\{let c=state\.config,p=selectPool\(c\)/g,
    "function intro(){let c=state.config;if(" + isPractice + "){c.mode='random';c.count='all';c.domain='all'}let p=selectPool(c)");
  replaceOnce(/c\.pool==='academy'\?ACADEMY:c\.pool==='images'/g,
    "c.pool==='academy'?ACADEMY:" + isPractice + "?ACTIVE_PRACTICE.filter(q=>q.id.slice(0,-3)===PRACTICE_POOLS[c.pool]):c.pool==='images'");
  if (replacing) {
    // Keep old question IDs resolvable without offering them in any fresh attempt.
    replaceOnce(/state\.wrong\.length\+'개\)'/g, "selectPool({pool:'wrong',mode:'random',domain:'all'}).length+'개)'");
    replaceOnce(/byId\.get\(x\.id\)\?\.academyImage\?figure\(byId\.get\(x\.id\)\)/g,
      "(byId.get(x.id)?.academyImage||byId.get(x.id)?.img&&PRACTICE.some(q=>q.id===x.id))?figure(byId.get(x.id))");
    replaceOnce(/state\.wrong\.includes\(q\.id\)\):ALL;/g,
      "state.wrong.includes(q.id)):c.pool==='all'&&c.includePractice===false?ALL.filter(q=>!PRACTICE.some(p=>p.id===q.id)):ALL;");
    replaceOnce(/<div class="notice \$\{def\.length\|\|short\?'warn':''\}">/g,
      "${c.pool==='all'?'<div class=\"row\"><label><input id=\"includePractice\" type=\"checkbox\"> 실전 제작 문항 포함 (" + count + "문항)</label></div>':''}"
      + "<div class=\"notice ${def.length||short?'warn':''}\">");
    replaceOnce(/\$\('start'\)\.onclick=start;/g,
      "if($('includePractice')){$('includePractice').checked=c.includePractice!==false;"
      + "$('includePractice').onchange=()=>{c.includePractice=$('includePractice').checked;save();intro()}}$('start').onclick=start;");
  }
  html = html.replaceAll("['sample','academy']", "['sample','academy'," + keys + "]");
  replaceOnce(/\$\('count'\)\.disabled=c\.mode==='bp';/g,
    "$('count').disabled=c.mode==='bp'||" + isPractice + ";$('mode').disabled=" + isPractice + ";");
  replaceOnce(/academy:'Academy 기초 원본 20',all:'통합 460 \(중복 제외\)'/g,
    "academy:'Academy 기초 원본 20',..." + labels(active)
      + (replacing ? ",all:'통합 (실전 제작 포함 선택)'" : ",all:'통합 " + (460 + count) + " (중복 제외)'"));
  replaceOnce(/통합 460문항/g, "실전 제작 " + count + " 추가 · 통합 " + (460 + count) + "문항");
  replaceOnce(/const questionLabel=id=>/g,
    "const questionLabel=id=>typeof id==='string'&&/^(VER-00[1-3]|NEW-0[1-4])-/.test(id)?'실전 제작 '+id:");
  replaceOnce(/function figure\(q\)\{/g, "function figure(q){if(q.img&&typeof q.id==='string'&&/^(VER-00[1-3]|NEW-0[1-4])-/.test(q.id))"
    + "return '<figure class=\"samplefig\"><img src=\"'+esc(q.img)+'\" alt=\"실전 제작 문항 참고 그림\"><figcaption>실전 제작 · 참고 그림</figcaption></figure>';");
}
// Both shuffles are independent. Store each order when the attempt starts.
replaceOnce(/const off=k==='shuffle'\?\(\['sample','academy'(?:,'(?:newver00[1-4]|ver00[1-3])')*\]\.includes\(c\.pool\)&&c\.mode==='random'\):!p\.some\(q=>Number\.isInteger\(q\.id\)&&q\.id<=200\);\$\(k\)\.checked=off\?false:c\[k\];\$\(k\)\.disabled=off;/g,
  "$(k).checked=!!c[k];");
replaceOnce(/c\.shuffle&&!\['sample','academy'(?:,'(?:newver00[1-4]|ver00[1-3])')*\]\.includes\(c\.pool\)\?shuffle\(p\):p/g,
  "c.shuffle?shuffle(p):p");
replaceOnce(/orders\[id\]=c\.options&&Number\.isInteger\(id\)&&id<=200\?shuffle\(a\):a/g,
  "orders[id]=c.options?shuffle(a):a");
replaceOnce(/원본 200문항 보기 랜덤/g, "보기 랜덤");
replaceOnce(/공식 샘플 및 Academy 일반 학습은 원문 순서와 보기 순서를 유지합니다\./g,
  "공식 샘플 및 Academy 일반 학습에서 문항 랜덤과 보기 랜덤을 모두 끄면 원문 순서로 출제합니다.");
replaceOnce(/<button id="copy" class="primary">결과 복사<\/button>/g, "");
replaceOnce(/\$\('copy'\)\.onclick=async\(\)=>\{try\{await navigator\.clipboard\.writeText\(copy\);\$\('copy'\)\.textContent='복사됨'\}catch\(e\)\{prompt\('결과 복사',copy\)\}\}/g, [
  "const archived = state.history.find(h=>r.attemptId && h.attemptId===r.attemptId && h.status==='completed' && Array.isArray(h.items));",
  "mountResultCopyButtons($('result'), archived || {",
  "  mode:r.mode,pool:r.pool,count:r.count,score:sc,total:r.ids.length,elapsed:r.elapsed,",
  "  stats:stats.map(s=>({domain:s.d,total:s.n,correct:s.c})),wrongIds:wrong,items:attemptDetails(r),",
  "});",
].join("\n"));
replaceOnce(/\$\('historyBack'\)\.onclick=/g, "mountResultCopyButtons(panel,h);$('historyBack').onclick=");
replaceOnce(/x\.order\.map\(\(n,i\)=>/g, "(Array.isArray(x.order)?x.order:[]).map((n,i)=>");
// Preserve the original light appearance regardless of browser color preference.
replaceOnce(/^@media\(prefers-color-scheme:dark\)\{\s*:root\{[^{}]*\}\s*\}\r?\n/gm, "");
replaceOnce(/^:root\{/gm, ":root{color-scheme:only light;");
replaceOnce(/<div class="wrap">/g, '<div class="wrap" inert>');
replaceOnce(/<script>/g, "<script>\n(async () => {\n" + sync + "\n" + resultCopy);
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
