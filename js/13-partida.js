function renderQuestion() {
  clearNextTimer();
  clearQuestionTimer();

  const q = sessionQuestions[index];
  if (!q) { showResults(); return; }

  const normCat = normalizeText(q.category);
  const normDiff = normalizeText(q.difficulty);

  document.getElementById("progress").textContent = `${formatNum(index + 1)}/${formatNum(sessionQuestions.length)}`;
  document.getElementById("q-category").textContent = CATEGORY_LABELS[normCat] || q.category;

  const diffEl = document.getElementById("q-difficulty");
  diffEl.textContent = DIFFICULTY_LABELS[normDiff] || q.difficulty || "";
  diffEl.classList.remove("diff-facil", "diff-medio", "diff-dificil");
  if (normDiff === "facil" || normDiff === "medio" || normDiff === "dificil") {
    diffEl.classList.add(`diff-${normDiff}`);
  }

  document.getElementById("q-text").textContent = q.question;

  const box = document.getElementById("q-options");
  box.innerHTML = "";

  const optionButtons = [];
  const shuffledOptions = buildShuffledOptions(q);
  let questionResolved = false;

  const scheduleNextQuestion = () => {
    nextQuestionTimeout = setTimeout(() => {
      index++;
      if (index < sessionQuestions.length) renderQuestion();
      else showResults();
    }, FEEDBACK_DELAY_MS);
  };

  shuffledOptions.forEach(entry => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = entry.text;
    btn.dataset.correct = entry.isCorrect ? "1" : "0";
    btn.onclick = () => {
      if (questionResolved) return;
      questionResolved = true;
      clearQuestionTimer();
      optionButtons.forEach(b => { b.disabled = true; });

      const isCorrect = entry.isCorrect;
      bufferAnswerReward(normDiff, normCat, isCorrect, "solo");

      if (isCorrect) {
        correctCount++;
        btn.classList.add("is-correct");
      } else {
        btn.classList.add("is-wrong");
        const correctBtn = optionButtons.find(b => b.dataset.correct === "1");
        if (correctBtn) {
          correctBtn.classList.add("is-correct");
        }
      }

      scheduleNextQuestion();
    };
    optionButtons.push(btn);
    box.appendChild(btn);
  });

  startQuestionTimer(normDiff, () => {
    if (questionResolved) return;
    questionResolved = true;
    optionButtons.forEach(b => { b.disabled = true; });

    const correctBtn = optionButtons.find(b => b.dataset.correct === "1");
    if (correctBtn) {
      correctBtn.classList.add("is-correct");
    }

    bufferAnswerReward(normDiff, normCat, false, "solo");
    scheduleNextQuestion();
  });
}

