const PROGRESS_URL = "/api/o11/progress";
let progressReady = false;
let revision = 0;
let lastSaved = null;
let pending = null;
let saving = false;
let blocked = false;
let csrf = null;

function showSaveStatus(message) {
  document.getElementById("save").textContent = message;
}

async function loadProgress() {
  const response = await fetch(PROGRESS_URL, { cache: "no-store" });
  if (!response.ok) throw new Error("저장 기록을 불러올 수 없습니다. TRI:READ 로그인 후 새로고침해 주세요.");
  const result = await response.json();
  revision = result.revision;
  lastSaved = result.progress == null ? null : JSON.stringify(result.progress);
  showSaveStatus(result.progress == null ? "저장 기록 없음" : "서버에 저장됨");
  return result.progress;
}

function queueProgress(state, immediate) {
  if (!progressReady || blocked) return;
  pending = JSON.stringify(state);
  if (immediate) void flushProgress();
}

async function flushProgress() {
  if (!progressReady || saving || blocked || pending == null || pending === lastSaved) return;
  saving = true;
  const snapshot = pending;
  showSaveStatus("서버 저장 중");
  try {
    if (!csrf) {
      const response = await fetch("/api/csrf", { cache: "no-store" });
      if (!response.ok) throw new Error("CSRF");
      csrf = await response.json();
    }
    const response = await fetch(PROGRESS_URL, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Progress-Revision": String(revision),
        [csrf.headerName]: csrf.token,
      },
      body: snapshot,
      keepalive: new TextEncoder().encode(snapshot).length <= 60000,
    });
    if (response.status === 409) {
      blocked = true;
      showSaveStatus("다른 탭에서 저장됨 · 진행 내보내기 후 새로고침");
      return;
    }
    if (response.status === 401 || response.status === 404 || response.status === 413) {
      blocked = true;
      showSaveStatus("서버 저장 중단 · 진행 내보내기 필요");
      return;
    }
    if (!response.ok) throw new Error("Save");
    revision = (await response.json()).revision;
    lastSaved = snapshot;
    showSaveStatus("서버에 저장됨");
  } catch {
    csrf = null;
    showSaveStatus("저장 실패 · 재시도 예정");
  } finally {
    saving = false;
  }
}

setInterval(flushProgress, 5000);
window.addEventListener("online", flushProgress);
