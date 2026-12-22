// Firebase Realtime Database (compat)
const firebaseConfig = {
  apiKey: "AIzaSyA2TiyfyF0gC7DdMXVbU05iESEPvZzcMbU",
  authDomain: "freestyle-king-aacf0.firebaseapp.com",
  databaseURL: "https://freestyle-king-aacf0-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "freestyle-king-aacf0",
  storageBucket: "freestyle-king-aacf0.firebasestorage.app",
  messagingSenderId: "937858653793",
  appId: "1:937858653793:web:27717a83fead246f539420"
};

let db = null;
if (window.firebase && firebase.apps && firebase.apps.length === 0) {
  firebase.initializeApp(firebaseConfig);
  db = firebase.database();
} else if (window.firebase && firebase.apps && firebase.apps.length > 0) {
  db = firebase.database();
}

let allQuestions = [];
let sessionQuestions = [];
let index = 0;
let correctCount = 0;
let selectedCount = null;
let nextQuestionTimeout = null;
let questionTimerInterval = null;

// Estado 1v1
let duelRole = null; // "host" | "guest" | null
let currentRoomCode = null;
let roomRef = null;
let roomListener = null;
let lastRenderedDuelIndex = -1;
let duelAdvanceTimeout = null;

const FEEDBACK_DELAY_MS = 1200;
const USERNAME_STORAGE_KEY = "freestyle_king_username_v1";
const STATS_STORAGE_KEY = "freestyle_king_stats_v1";

const DIFFICULTY_TIME_LIMITS = {
  facil: 20,
  medio: 25,
  dificil: 30,
};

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
  onboarding: document.getElementById("screen-onboarding"),
  home: document.getElementById("screen-home"),
  duelLobby: document.getElementById("screen-1v1"),
  stats: document.getElementById("screen-stats"),
  settings: document.getElementById("screen-settings"),
  setup: document.getElementById("screen-setup"),
  game: document.getElementById("screen-game"),
  results: document.getElementById("screen-results"),
};

const countButtons = document.querySelectorAll(".count-btn");
const startBtn = document.getElementById("btn-start");
const diffInputs = document.querySelectorAll('#fieldset-difficulty input[type="checkbox"]');
const catInputs = document.querySelectorAll('#fieldset-categories input[type="checkbox"]');

// Elementos de usuario, configuración, 1v1 y juego
const homeUsernameEl = document.getElementById("home-username");
const statsContentEl = document.getElementById("stats-content");
const qTimerEl = document.getElementById("q-timer");
const inputInitialUsername = document.getElementById("input-initial-username");
const btnConfirmInitialUsername = document.getElementById("btn-confirm-initial-username");

const duelQuestionCountEl = document.getElementById("duel-question-count");
const btnCreateRoom = document.getElementById("btn-create-room");
const roomWaitingBox = document.getElementById("room-waiting-box");
const roomCodeDisplay = document.getElementById("room-code-display");
const roomStatusText = document.getElementById("room-status-text");
const inputJoinCode = document.getElementById("input-join-code");
const btnJoinRoom = document.getElementById("btn-join-room");
const joinErrorText = document.getElementById("join-error-text");

const duelScoreboardEl = document.getElementById("duel-scoreboard");
const duelP1El = document.getElementById("duel-p1");
const duelP2El = document.getElementById("duel-p2");
const duelRoomTagEl = document.getElementById("duel-room-tag");
const duelRoundInfoEl = document.getElementById("duel-round-info");

const modalChangeName = document.getElementById("modal-change-name");
const inputNewUsername = document.getElementById("input-new-username");
const btnCancelChangeName = document.getElementById("btn-cancel-change-name");
const btnConfirmChangeName = document.getElementById("btn-confirm-change-name");

const modalDeleteAccount = document.getElementById("modal-delete-account");
const btnCancelDeleteAccount = document.getElementById("btn-cancel-delete-account");
const btnConfirmDeleteAccount = document.getElementById("btn-confirm-delete-account");

function createEmptyStats() {
  const byDifficulty = {};
  Object.keys(DIFFICULTY_LABELS).forEach(k => {
    byDifficulty[k] = { total: 0, correct: 0 };
  });

  const byCategory = {};
  Object.keys(CATEGORY_LABELS).forEach(k => {
    byCategory[k] = { total: 0, correct: 0 };
  });

  return {
    total: 0,
    correct: 0,
    byDifficulty,
    byCategory,
  };
}

function loadStats() {
  const base = createEmptyStats();
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);

    base.total = Number(parsed?.total) || 0;
    base.correct = Number(parsed?.correct) || 0;

    Object.keys(DIFFICULTY_LABELS).forEach(k => {
      base.byDifficulty[k] = {
        total: Number(parsed?.byDifficulty?.[k]?.total) || 0,
        correct: Number(parsed?.byDifficulty?.[k]?.correct) || 0,
      };
    });

    Object.keys(CATEGORY_LABELS).forEach(k => {
      base.byCategory[k] = {
        total: Number(parsed?.byCategory?.[k]?.total) || 0,
        correct: Number(parsed?.byCategory?.[k]?.correct) || 0,
      };
    });

    return base;
  } catch {
    return base;
  }
}

function saveStats(stats) {
  localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
}

function recordAnswer(normDiff, normCat, isCorrect) {
  const stats = loadStats();
  stats.total += 1;
  if (isCorrect) stats.correct += 1;

  if (stats.byDifficulty[normDiff]) {
    stats.byDifficulty[normDiff].total += 1;
    if (isCorrect) stats.byDifficulty[normDiff].correct += 1;
  }

  if (stats.byCategory[normCat]) {
    stats.byCategory[normCat].total += 1;
    if (isCorrect) stats.byCategory[normCat].correct += 1;
  }

  saveStats(stats);
}

function formatPercent(correct, total) {
  if (!total) return "0.0%";
  return `${((correct / total) * 100).toFixed(1)}%`;
}

function createStatsCard(title, total, correct, extraClass = "") {
  const card = document.createElement("div");
  card.className = "stats-card";

  const heading = document.createElement("h3");
  heading.textContent = title;
  if (extraClass) heading.classList.add(extraClass);
  card.appendChild(heading);

  const rows = [
    ["Respuestas totales:", String(total)],
    ["Respuestas correctas:", String(correct)],
    ["Porcentaje de acierto:", formatPercent(correct, total)],
  ];

  rows.forEach(([label, value]) => {
    const row = document.createElement("div");
    row.className = "stats-row";

    const labelSpan = document.createElement("span");
    labelSpan.textContent = label;

    const valStrong = document.createElement("strong");
    valStrong.textContent = value;

    row.appendChild(labelSpan);
    row.appendChild(valStrong);
    card.appendChild(row);
  });

  return card;
}

function renderStats() {
  const stats = loadStats();
  statsContentEl.innerHTML = "";

  statsContentEl.appendChild(
    createStatsCard("Total acumulado", stats.total, stats.correct)
  );

  Object.entries(DIFFICULTY_LABELS).forEach(([key, label]) => {
    const data = stats.byDifficulty[key] || { total: 0, correct: 0 };
    statsContentEl.appendChild(
      createStatsCard(`Dificultad: ${label}`, data.total, data.correct, `diff-${key}`)
    );
  });

  Object.entries(CATEGORY_LABELS).forEach(([key, label]) => {
    const data = stats.byCategory[key] || { total: 0, correct: 0 };
    statsContentEl.appendChild(
      createStatsCard(`Categoría: ${label}`, data.total, data.correct)
    );
  });
}

function getSavedUsername() {
  try {
    return (localStorage.getItem(USERNAME_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

function saveUsername(name) {
  localStorage.setItem(USERNAME_STORAGE_KEY, name.trim());
  updateUsernameUI();
}

function deleteAccountData() {
  localStorage.removeItem(USERNAME_STORAGE_KEY);
  localStorage.removeItem(STATS_STORAGE_KEY);
  updateUsernameUI();
}

function updateUsernameUI() {
  const username = getSavedUsername();
  homeUsernameEl.textContent = username;
}

function closeModals() {
  modalChangeName.classList.add("hidden");
  modalDeleteAccount.classList.add("hidden");
}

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
  if (duelAdvanceTimeout !== null) {
    clearTimeout(duelAdvanceTimeout);
    duelAdvanceTimeout = null;
  }
}

function clearQuestionTimer() {
  if (questionTimerInterval !== null) {
    window.clearInterval(questionTimerInterval);
    questionTimerInterval = null;
  }
}

function startQuestionTimer(normDiff, onExpire) {
  clearQuestionTimer();

  const initialSeconds = DIFFICULTY_TIME_LIMITS[normDiff] ?? 20;
  let timeLeft = initialSeconds;

  qTimerEl.classList.remove("time-up");
  qTimerEl.textContent = String(timeLeft);

  questionTimerInterval = window.setInterval(() => {
    timeLeft -= 1;

    if (timeLeft <= 0) {
      clearQuestionTimer();
      qTimerEl.textContent = "¡Se acabó el tiempo!";
      qTimerEl.classList.add("time-up");
      onExpire();
      return;
    }

    qTimerEl.textContent = String(timeLeft);
  }, 1000);
}

function cleanupDuelSubscription() {
  if (roomRef && roomListener) {
    roomRef.off("value", roomListener);
  }
  roomRef = null;
  roomListener = null;
  lastRenderedDuelIndex = -1;
}

function resetDuelSession() {
  cleanupDuelSubscription();
  duelRole = null;
  currentRoomCode = null;
  duelScoreboardEl.classList.add("hidden");
  duelRoundInfoEl.classList.add("hidden");
  roomWaitingBox.classList.add("hidden");
}

function showScreen(name) {
  clearNextTimer();
  clearQuestionTimer();
  closeModals();
  Object.values(screens).forEach(el => el.classList.add("hidden"));
  screens[name].classList.remove("hidden");

  if (name === "setup") {
    selectedCount = null;
    countButtons.forEach(b => b.classList.remove("active"));
    validateSetup();
  }

  if (name === "stats") {
    renderStats();
  }
}

function validateSetup() {
  const hasDiff = [...diffInputs].some(cb => cb.checked);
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
  .then(data => { allQuestions = Array.isArray(data) ? data : []; })
  .catch(() => { allQuestions = []; });

// Onboarding (primera vez)
inputInitialUsername.addEventListener("input", () => {
  btnConfirmInitialUsername.disabled = inputInitialUsername.value.trim().length === 0;
});

btnConfirmInitialUsername.onclick = () => {
  const name = inputInitialUsername.value.trim();
  if (!name) return;
  saveUsername(name);
  inputInitialUsername.value = "";
  btnConfirmInitialUsername.disabled = true;
  showScreen("home");
};

// Navegación principal
document.getElementById("btn-go-setup").onclick = () => showScreen("setup");
document.getElementById("btn-go-1v1").onclick = () => {
  joinErrorText.classList.add("hidden");
  inputJoinCode.value = "";
  btnJoinRoom.disabled = true;
  showScreen("duelLobby");
};
document.getElementById("btn-1v1-back").onclick = () => {
  resetDuelSession();
  showScreen("home");
};
document.getElementById("btn-go-stats").onclick = () => showScreen("stats");
document.getElementById("btn-stats-back").onclick = () => showScreen("home");
document.getElementById("btn-go-settings").onclick = () => showScreen("settings");
document.getElementById("btn-settings-back").onclick = () => showScreen("home");
document.getElementById("btn-back-home").onclick = () => showScreen("home");
document.getElementById("btn-quit").onclick = () => {
  resetDuelSession();
  showScreen("home");
};
document.getElementById("btn-results-home").onclick = () => {
  resetDuelSession();
  showScreen("home");
};

// Configuración: Cambiar nombre de usuario
document.getElementById("btn-open-change-name").onclick = () => {
  inputNewUsername.value = "";
  btnConfirmChangeName.disabled = true;
  modalChangeName.classList.remove("hidden");
  inputNewUsername.focus();
};

inputNewUsername.addEventListener("input", () => {
  btnConfirmChangeName.disabled = inputNewUsername.value.trim().length === 0;
});

btnCancelChangeName.onclick = () => {
  modalChangeName.classList.add("hidden");
};

btnConfirmChangeName.onclick = () => {
  const newName = inputNewUsername.value.trim();
  if (!newName) return;
  saveUsername(newName);
  modalChangeName.classList.add("hidden");
};

// Configuración: Borrar cuenta
document.getElementById("btn-open-delete-account").onclick = () => {
  modalDeleteAccount.classList.remove("hidden");
};

btnCancelDeleteAccount.onclick = () => {
  modalDeleteAccount.classList.add("hidden");
};

btnConfirmDeleteAccount.onclick = () => {
  deleteAccountData();
  resetDuelSession();
  inputInitialUsername.value = "";
  btnConfirmInitialUsername.disabled = true;
  showScreen("onboarding");
};

// --- Lógica 1v1 con Firebase Realtime Database ---
function generateRoomCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

inputJoinCode.addEventListener("input", () => {
  const cleaned = inputJoinCode.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  inputJoinCode.value = cleaned;
  btnJoinRoom.disabled = cleaned.length < 4;
  joinErrorText.classList.add("hidden");
});

function showJoinError(message) {
  joinErrorText.textContent = message;
  joinErrorText.classList.remove("hidden");
}

function subscribeToRoom(code) {
  cleanupDuelSubscription();
  currentRoomCode = code;
  roomRef = db.ref(`rooms/${code}`);

  roomListener = snapshot => {
    const room = snapshot.val();
    if (!room) return;

    const hostName = room.host?.name || "Host";
    const hostScore = Number(room.host?.score) || 0;
    const guestName = room.guest?.name || "Esperando...";
    const guestScore = Number(room.guest?.score) || 0;

    duelP1El.textContent = `${hostName}: ${hostScore}`;
    duelP2El.textContent = `${guestName}: ${guestScore}`;
    duelRoomTagEl.textContent = `Sala ${code}`;

    if (room.status === "waiting") {
      roomWaitingBox.classList.remove("hidden");
      roomCodeDisplay.textContent = code;
      roomStatusText.textContent = "Esperando a que se una el rival...";
      return;
    }

    if (room.status === "playing") {
      const ids = Array.isArray(room.questionIds) ? room.questionIds : [];
      sessionQuestions = ids
        .map(id => allQuestions.find(q => q.id === id))
        .filter(Boolean);

      if (sessionQuestions.length === 0) {
        sessionQuestions = [...allQuestions].slice(0, 5);
      }

      const currentIdx = Number(room.currentIndex) || 0;
      if (currentIdx >= sessionQuestions.length) {
        if (duelRole === "host") {
          roomRef.child("status").set("finished");
        }
        return;
      }

      if (screens.game.classList.contains("hidden")) {
        duelScoreboardEl.classList.remove("hidden");
        showScreen("game");
      }

      if (currentIdx !== lastRenderedDuelIndex) {
        lastRenderedDuelIndex = currentIdx;
        index = currentIdx;
        renderDuelQuestion(room);
      } else {
        updateDuelRoundUI(room);
      }
      return;
    }

    if (room.status === "finished") {
      clearQuestionTimer();
      clearNextTimer();
      const myScore = duelRole === "host" ? hostScore : guestScore;
      const rivalScore = duelRole === "host" ? guestScore : hostScore;
      const rivalName = duelRole === "host" ? guestName : hostName;

      let msg = "Empate";
      if (myScore > rivalScore) msg = "¡Victoria en 1v1!";
      else if (myScore < rivalScore) msg = `Derrota frente a ${rivalName}`;

      document.getElementById("result-message").textContent = msg;
      document.getElementById("result-score").textContent = `Marcador final: ${myScore} - ${rivalScore}`;
      showScreen("results");
    }
  };

  roomRef.on("value", roomListener);
}

btnCreateRoom.onclick = () => {
  if (!db) {
    showJoinError("Firebase no está inicializado.");
    return;
  }
  const username = getSavedUsername() || "Jugador 1";
  const count = Number(duelQuestionCountEl.value) || 5;
  const pool = [...allQuestions].sort(() => Math.random() - 0.5).slice(0, count);
  const questionIds = pool.map(q => q.id);
  const code = generateRoomCode(6);

  duelRole = "host";
  const roomData = {
    status: "waiting",
    createdAt: Date.now(),
    host: { name: username, score: 0 },
    guest: null,
    questionIds,
    currentIndex: 0,
    roundState: {
      attempts: {},
      winner: null,
      resolved: false
    }
  };

  db.ref(`rooms/${code}`).set(roomData).then(() => {
    subscribeToRoom(code);
  });
};

btnJoinRoom.onclick = () => {
  if (!db) {
    showJoinError("Firebase no está inicializado.");
    return;
  }
  const code = inputJoinCode.value.trim().toUpperCase();
  const username = getSavedUsername() || "Jugador 2";
  const targetRef = db.ref(`rooms/${code}`);

  targetRef.once("value").then(snapshot => {
    const room = snapshot.val();
    if (!room) {
      showJoinError("No existe ninguna sala con ese código.");
      return;
    }
    if (room.status === "finished") {
      showJoinError("Esa partida ya terminó.");
      return;
    }
    if (room.guest && room.guest.name) {
      showJoinError("La sala ya está completa.");
      return;
    }

    duelRole = "guest";
    targetRef.update({
      guest: { name: username, score: 0 },
      status: "playing"
    }).then(() => {
      subscribeToRoom(code);
    });
  });
};

function updateDuelRoundUI(room) {
  const q = sessionQuestions[index];
  if (!q || !room) return;

  const round = room.roundState || {};
  const attempts = round.attempts || {};
  const myAttempt = attempts[duelRole];
  const rivalRole = duelRole === "host" ? "guest" : "host";
  const rivalAttempt = attempts[rivalRole];

  const optionButtons = document.querySelectorAll("#q-options button");
  const correctIndex = Number(q.answer);

  if (round.resolved) {
    clearQuestionTimer();
    optionButtons.forEach((btn, i) => {
      btn.disabled = true;
      btn.classList.remove("is-correct", "is-wrong");
      if (i === correctIndex) btn.classList.add("is-correct");
    });

    if (round.winner === "host") {
      duelRoundInfoEl.textContent = `Punto para ${room.host?.name || "Host"}`;
    } else if (round.winner === "guest") {
      duelRoundInfoEl.textContent = `Punto para ${room.guest?.name || "Guest"}`;
    } else {
      duelRoundInfoEl.textContent = "Ronda sin puntos";
    }
    duelRoundInfoEl.classList.remove("hidden");

    if (duelRole === "host" && duelAdvanceTimeout === null) {
      duelAdvanceTimeout = window.setTimeout(() => {
        duelAdvanceTimeout = null;
        const nextIdx = index + 1;
        if (nextIdx >= sessionQuestions.length) {
          roomRef.update({ status: "finished" });
        } else {
          roomRef.update({
            currentIndex: nextIdx,
            roundState: { attempts: {}, winner: null, resolved: false }
          });
        }
      }, FEEDBACK_DELAY_MS);
    }
    return;
  }

  // Si yo ya fallé y el rival aún no ha respondido, espero el rebote
  if (myAttempt && !myAttempt.correct && !rivalAttempt) {
    optionButtons.forEach(btn => { btn.disabled = true; });
    duelRoundInfoEl.textContent = "Fallaste. Esperando rebote del rival...";
    duelRoundInfoEl.classList.remove("hidden");
  } else if (rivalAttempt && !rivalAttempt.correct && !myAttempt) {
    duelRoundInfoEl.textContent = "¡El rival falló! Tienes rebote para llevarte el punto.";
    duelRoundInfoEl.classList.remove("hidden");
  } else {
    duelRoundInfoEl.classList.add("hidden");
  }
}

function renderDuelQuestion(room) {
  clearNextTimer();
  clearQuestionTimer();

  const q = sessionQuestions[index];
  if (!q) return;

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
  const correctIndex = Number(q.answer);

  q.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = opt;
    btn.onclick = () => {
      if (!roomRef || !duelRole) return;
      const isCorrect = i === correctIndex;
      recordAnswer(normDiff, normCat, isCorrect);

      roomRef.child("roundState").transaction(current => {
        const state = current || { attempts: {}, winner: null, resolved: false };
        if (state.resolved) return state;

        state.attempts = state.attempts || {};
        if (state.attempts[duelRole]) return state;

        state.attempts[duelRole] = { option: i, correct: isCorrect };

        if (isCorrect) {
          state.winner = duelRole;
          state.resolved = true;
        } else {
          const rivalRole = duelRole === "host" ? "guest" : "host";
          if (state.attempts[rivalRole] && !state.attempts[rivalRole].correct) {
            state.winner = null;
            state.resolved = true;
          }
        }
        return state;
      }, (error, committed, snap) => {
        if (error || !committed) return;
        const finalState = snap.val();
        if (finalState && finalState.resolved && finalState.winner === duelRole) {
          roomRef.child(`${duelRole}/score`).transaction(s => (Number(s) || 0) + 1);
        }
      });
    };
    box.appendChild(btn);
  });

  startQuestionTimer(normDiff, () => {
    if (!roomRef) return;
    roomRef.child("roundState").transaction(current => {
      const state = current || { attempts: {}, winner: null, resolved: false };
      if (state.resolved) return state;
      state.resolved = true;
      state.winner = null;
      return state;
    });
  });

  updateDuelRoundUI(room);
}

// --- Setup y juego en solitario ---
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
  resetDuelSession();

  const diffs = [...diffInputs]
    .filter(cb => cb.checked)
    .map(cb => normalizeText(cb.value));

  const cats = [...catInputs]
    .filter(cb => cb.checked)
    .map(cb => normalizeText(cb.value));

  let pool = allQuestions.filter(q => {
    const qCat = normalizeText(q.category);
    const qDiff = normalizeText(q.difficulty);
    return cats.includes(qCat) && diffs.includes(qDiff);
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
  showScreen("game");
  renderQuestion();
};

function renderQuestion() {
  clearNextTimer();
  clearQuestionTimer();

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
  const correctIndex = Number(q.answer);
  let questionResolved = false;

  const scheduleNextQuestion = () => {
    nextQuestionTimeout = setTimeout(() => {
      index++;
      if (index < sessionQuestions.length) renderQuestion();
      else showResults();
    }, FEEDBACK_DELAY_MS);
  };

  q.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = opt;
    btn.onclick = () => {
      if (questionResolved) return;
      questionResolved = true;
      clearQuestionTimer();
      optionButtons.forEach(b => { b.disabled = true; });

      const isCorrect = i === correctIndex;
      recordAnswer(normDiff, normCat, isCorrect);

      if (isCorrect) {
        correctCount++;
        btn.classList.add("is-correct");
      } else {
        btn.classList.add("is-wrong");
        if (optionButtons[correctIndex]) {
          optionButtons[correctIndex].classList.add("is-correct");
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

    if (optionButtons[correctIndex]) {
      optionButtons[correctIndex].classList.add("is-correct");
    }

    recordAnswer(normDiff, normCat, false);
    scheduleNextQuestion();
  });
}

// Estado inicial al abrir la app
validateSetup();
updateUsernameUI();
if (getSavedUsername()) {
  showScreen("home");
} else {
  showScreen("onboarding");
}