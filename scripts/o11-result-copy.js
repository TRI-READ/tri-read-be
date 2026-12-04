function resultCopyData(record) {
  const statusLabels = {
    correct: "정답", incorrect: "오답", unanswered: "미응답",
    ungraded: "미채점", unknown: "기록 없음",
  };
  const questions = Array.isArray(record.items) ? record.items.map((item, index) => {
    const original = Array.isArray(item.options) ? item.options : [];
    const order = item.order;
    const knownOrder = original.length > 0 && Array.isArray(order)
      && order.length === original.length && new Set(order).size === order.length
      && order.every(i => Number.isInteger(i) && i >= 0 && i < original.length);
    const letter = position => position >= 0 ? String.fromCharCode(65 + position) : null;
    const choice = (originalIndex, savedText) => ({
      letter: knownOrder ? letter(order.indexOf(originalIndex)) : null,
      text: typeof savedText === "string" ? savedText : original[originalIndex] ?? null,
    });
    const selected = item.selected ?? null;
    let status = "unknown";
    if (item.selected === null) status = "unanswered";
    else if (item.correct === true) status = "correct";
    else if (item.correct === false) status = "incorrect";
    else if (Number.isInteger(selected)) status = "ungraded";
    return {
      number: index + 1,
      id: item.id,
      domain: item.domain || null,
      question: item.question ?? null,
      displayOrder: knownOrder ? order : null,
      options: knownOrder ? order.map((originalIndex, position) => ({
        letter: letter(position), text: original[originalIndex], originalIndex,
      })) : null,
      optionsInBankOrder: knownOrder || !original.length ? null : original,
      selectedAnswer: selected === null && item.selectedText == null ? null : choice(selected, item.selectedText),
      correctAnswer: choice(item.correctIndex, item.correctText),
      status,
      statusLabel: statusLabels[status],
    };
  }) : null;

  return {
    exam: modeName(record.mode, record.pool, record.count) || "시험 유형 기록 없음",
    score: record.score,
    total: record.total,
    accuracyPercent: record.total > 0 ? Number((100 * record.score / record.total).toFixed(1)) : null,
    elapsedSeconds: Number.isFinite(record.elapsed) ? Math.floor(record.elapsed) : null,
    elapsed: Number.isFinite(record.elapsed) ? fmt(record.elapsed) : null,
    domains: record.stats ?? null,
    wrongQuestionIds: record.wrongIds ?? null,
    questions,
  };
}

function formatO11Copy(data, kind) {
  if (kind === "json") return JSON.stringify(data, null, 2);
  const percent = data.accuracyPercent == null ? "기록 없음" : data.accuracyPercent.toFixed(1) + "%";
  const summary = [
    "시험: " + data.exam,
    "총점: " + data.score + "/" + data.total + " · 정답률 " + percent,
    "영역별 성적: " + (data.domains?.filter(x => x.total > 0)
      .map(x => x.domain + " " + x.correct + "/" + x.total).join(" · ") || "기록 없음"),
    "소요 시간: " + (data.elapsed || "기록 없음"),
    "오답: " + (data.wrongQuestionIds == null ? "기록 없음" : data.wrongQuestionIds.map(displayId).join(", ") || "없음"),
  ].join("\n");
  if (kind === "summary") return summary;
  if (data.questions == null) return summary + "\n\n이 회차에는 문항별 답안과 보기 순서가 저장되지 않았습니다.";
  const questions = kind === "wrong"
    ? data.questions.filter(q => q.status === "incorrect" || q.status === "unanswered")
    : data.questions;
  const answer = (choice, empty) => choice
    ? (choice.letter == null ? "보기 글자 기록 없음 · " : choice.letter + ". ") + (choice.text ?? "텍스트 기록 없음")
    : empty;
  const details = questions.map(q => [
    q.number + ". [" + q.id + "] " + (q.domain || "영역 기록 없음") + " · " + q.statusLabel,
    q.question ?? "지문 기록 없음",
    ...(q.options ? q.options.map(option => option.letter + ". " + option.text)
      : ["응시 당시 보기 순서 기록 없음",
        ...(q.optionsInBankOrder?.map(text => "• " + text) || [])]),
    "내 답: " + answer(q.selectedAnswer, q.status === "unanswered" ? "미응답" : "기록 없음"),
    "정답: " + answer(q.correctAnswer, "기록 없음"),
  ].join("\n"));
  return summary + "\n\n" + (details.join("\n\n") || "해당 문항 없음");
}

function mountResultCopyButtons(container, record) {
  const actions = document.createElement("div");
  actions.className = "actions";
  const row = document.createElement("div");
  row.className = "row";
  for (const [kind, label] of [
    ["summary", "요약 복사"], ["wrong", "오답 상세 복사"],
    ["all", "전체 문항 상세 복사"], ["json", "전체 답안 JSON 복사"],
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = async () => {
      const text = formatO11Copy(resultCopyData(record), kind);
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = "복사됨";
        setTimeout(() => { button.textContent = label; }, 1200);
      } catch {
        const dialog = document.createElement("dialog");
        const field = document.createElement("textarea");
        field.value = text;
        field.setAttribute("aria-label", label);
        field.readOnly = true;
        field.rows = 12;
        const close = document.createElement("button");
        close.textContent = "닫기";
        close.onclick = () => dialog.close();
        dialog.addEventListener("close", () => dialog.remove(), { once: true });
        dialog.append(field, close);
        document.body.append(dialog);
        dialog.showModal();
        field.select();
      }
    };
    row.append(button);
  }
  actions.append(row);
  container.append(actions);
}
