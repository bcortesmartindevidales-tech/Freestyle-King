let allQuestions = [];
let sessionQuestions = [];
let index = 0;
let correctCount = 0;
let selectedCount = null;
let nextQuestionTimeout = null;

const FEEDBACK_DELAY_MS = 1200;

const CATEGORY_LABELS = {
  campeon_subcampeon: "Campeón/Subcampeón",
  completar_rima: "Completar la rima",
  quien_lo_dijo: "¿Quién lo dijo?",
  quien_lo_hizo: "¿Quién lo hizo?",
  curiosidades: "Curiosidades",
};

const DIFFICULTY_LABELS = {
  facil: "Fácil",
  medio: "Medio",
  dificil: "Difícil",
};

const screens = {
  home: document.getElementById("screen-home"),
  setup: document.getElementById("screen-setup"),
  game: document.getElementById("screen-game"),
  results: document.getElementById("screen-results"),
};

const countButtons = document.querySelectorAll(".count-btn");
const startBtn = document.getElementById("btn-start");
const diffInputs = document.querySelectorAll('input[name="diff"]');
const catInputs = document.querySelectorAll('#screen-setup input[type="checkbox"]');

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "_");
}

function clearNextTimer() {
  if (nextQuestionTimeout !== null) {
    clearTimeout(nextQuestionTimeout);
    nextQuestionTimeout = null;
  }
}

function showScreen(name) {
  clearNextTimer();
  Object.values(screens).forEach(el => el.classList.add("hidden"));
  screens[name].classList.remove("hidden");

  if (name === "setup") {
    selectedCount = null;
    countButtons.forEach(b => b.classList.remove("active"));
    validateSetup();
  }
}

function validateSetup() {
  const hasDiff = Boolean(document.querySelector('input[name="diff"]:checked'));
  const hasCategory = [...catInputs].some(cb => cb.checked);
  const hasCount = selectedCount !== null;

  startBtn.disabled = !(hasDiff && hasCategory && hasCount);
}

function getResultMessage(percent) {
  if (percent === 100) return "¡Perfecto, sigue así!";
  if (percent >= 90) return "¡Fantástico!";
  if (percent >= 70) return "¡Sigue así!";
  if (percent >= 50) return "¡Bien hecho!";
  if (percent >= 25) return "¡No está mal!";
  return "Vaya...";
}

function showResults() {
  const total = sessionQuestions.length;
  const percent = total > 0 ? (correctCount / total) * 100 : 0;

  document.getElementById("result-message").textContent = getResultMessage(percent);
  document.getElementById("result-score").textContent = `Respuestas correctas: ${correctCount}/${total}`;
  showScreen("results");
}

fetch("preguntas.json")
  .then(r => r.json())
  .then(data => { allQuestions = data; })
  .catch(() => { allQuestions = []; });

document.getElementById("btn-go-setup").onclick = () => showScreen("setup");
document.getElementById("btn-back-home").onclick = () => showScreen("home");
document.getElementById("btn-quit").onclick = () => showScreen("home");
document.getElementById("btn-results-home").onclick = () => showScreen("home");

countButtons.forEach(btn => {
  btn.onclick = () => {
    countButtons.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedCount = Number(btn.dataset.count);
    validateSetup();
  };
});

diffInputs.forEach(input => {
  input.onchange = validateSetup;
});

catInputs.forEach(input => {
  input.onchange = validateSetup;
});

startBtn.onclick = () => {
  if (startBtn.disabled) return;

  const diff = document.querySelector('input[name="diff"]:checked').value;
  const cats = [...catInputs]
    .filter(cb => cb.checked)
    .map(cb => normalizeText(cb.value));

  let pool = allQuestions.filter(q => {
    const qCat = normalizeText(q.category);
    const qDiff = normalizeText(q.difficulty);
    const matchCat = cats.includes(qCat);
    const matchDiff = diff === "todo" || qDiff === diff;
    return matchCat && matchDiff;
  });

  if (pool.length === 0) {
    pool = allQuestions.filter(q => cats.includes(normalizeText(q.category)));
  }

  if (pool.length === 0) {
    pool = [...allQuestions];
  }

  sessionQuestions = [...pool].sort(() => Math.random() - 0.5).slice(0, selectedCount);
  index = 0;
  correctCount = 0;
  renderQuestion();
  showScreen("game");
};

function renderQuestion() {
  clearNextTimer();
  const q = sessionQuestions[index];
  if (!q) { showResults(); return; }

  const normCat = normalizeText(q.category);
  const normDiff = normalizeText(q.difficulty);

  document.getElementById("progress").textContent = `${index + 1}/${sessionQuestions.length}`;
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

  q.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = opt;
    btn.onclick = () => {
      optionButtons.forEach(b => { b.disabled = true; });

      const correctIndex = Number(q.answer);
      if (i === correctIndex) {
        correctCount++;
        btn.classList.add("is-correct");
      } else {
        btn.classList.add("is-wrong");
        if (optionButtons[correctIndex]) {
          optionButtons[correctIndex].classList.add("is-correct");
        }
      }

      nextQuestionTimeout = setTimeout(() => {
        index++;
        if (index < sessionQuestions.length) renderQuestion();
        else showResults();
      }, FEEDBACK_DELAY_MS);
    };
    optionButtons.push(btn);
    box.appendChild(btn);
  });
}

// Estado inicial por si se abre directamente en setup
validateSetup();