function setAuthError(msg) {
  if (!authErrorTextEl) return;
  if (!msg) {
    authErrorTextEl.textContent = "";
    authErrorTextEl.classList.add("hidden");
  } else {
    authErrorTextEl.textContent = msg;
    authErrorTextEl.classList.remove("hidden");
  }
}

function syncAuthUI(mode = authMode) {
  authMode = mode;
  setAuthError("");

  const u = inputAuthUsername ? inputAuthUsername.value.trim() : "";
  const p = inputAuthPassword ? inputAuthPassword.value : "";
  const validCreds = u.length >= 4 && p.length >= 4;

  if (mode === "login") {
    authTitleEl.textContent = "Inicia sesión";
    inputAuthUsername.classList.remove("hidden");
    inputAuthPassword.classList.remove("hidden");
    registerBoxEl.classList.add("hidden");
    guestBoxEl.classList.add("hidden");
    btnAuthSubmit.classList.remove("hidden");
    btnAuthSubmit.textContent = "Iniciar sesión";
    btnAuthSubmit.disabled = !validCreds;
  } else if (mode === "register") {
    authTitleEl.textContent = "Registrarse";
    inputAuthUsername.classList.remove("hidden");
    inputAuthPassword.classList.remove("hidden");
    registerBoxEl.classList.remove("hidden");
    guestBoxEl.classList.add("hidden");
    btnAuthSubmit.classList.add("hidden");
    btnRegisterConfirm.disabled = !validCreds;
  } else {
    authTitleEl.textContent = "Iniciar sesión como invitado";
    inputAuthUsername.classList.add("hidden");
    inputAuthPassword.classList.add("hidden");
    registerBoxEl.classList.add("hidden");
    guestBoxEl.classList.remove("hidden");
    btnAuthSubmit.classList.add("hidden");
    const gName = inputInitialUsername ? inputInitialUsername.value.trim() : "";
    btnConfirmInitialUsername.disabled = gName.length === 0;
  }
}

function saveDuelSession(code, role) {
  try {
    sessionStorage.setItem(DUEL_SESSION_KEY, JSON.stringify({ code, role }));
  } catch {}
}

function loadDuelSession() {
  try {
    const raw = sessionStorage.getItem(DUEL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.code && (parsed?.role === "host" || parsed?.role === "guest")) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function clearDuelSession() {
  try {
    sessionStorage.removeItem(DUEL_SESSION_KEY);
  } catch {}
  clearPersistedQuestionTimer();
}

function savePersistedQuestionTimer(timerKey, deadlineMs) {
  if (!timerKey) return;
  try {
    sessionStorage.setItem(QUESTION_TIMER_KEY, JSON.stringify({ key: timerKey, deadlineMs }));
  } catch {}
}

function loadPersistedQuestionTimer(timerKey) {
  if (!timerKey) return null;
  try {
    const raw = sessionStorage.getItem(QUESTION_TIMER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.key === timerKey && Number.isFinite(Number(parsed.deadlineMs))) {
      return Number(parsed.deadlineMs);
    }
    return null;
  } catch {
    return null;
  }
}

function clearPersistedQuestionTimer() {
  try {
    sessionStorage.removeItem(QUESTION_TIMER_KEY);
  } catch {}
}

function showHomeNotice(text) {
  if (!homeNoticeEl) return;
  homeNoticeEl.textContent = text;
  homeNoticeEl.classList.remove("hidden");
}

function clearHomeNotice() {
  if (!homeNoticeEl) return;
  homeNoticeEl.textContent = "";
  homeNoticeEl.classList.add("hidden");
}

function getEstimatedServerNow() {
  return Date.now() + serverTimeOffset;
}

// --- Estadísticas ---
function createEmptyStats() {
  const byDifficulty = {};
  Object.keys(DIFFICULTY_LABELS).forEach(k => {
    byDifficulty[k] = { total: 0, correct: 0 };
  });

  const byCategory = {};
  Object.keys(CATEGORY_LABELS).forEach(k => {
    byCategory[k] = { total: 0, correct: 0 };
  });

  const byDuelMode = {};
  Object.keys(DUEL_MODE_LABELS).forEach(k => {
    byDuelMode[k] = { played: 0, wins: 0 };
  });

  return {
    total: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    daysStreak: 0,
    bestDaysStreak: 0,
    chestsOpened: 0,
    cardsCollected: 0,
    rapperPassCompleted: 0,
    lastPlayedDay: "",
    solo: { total: 0, correct: 0 },
    duel: { played: 0, wins: 0, byMode: byDuelMode },
    byDifficulty,
    byCategory,
  };
}

function normalizeStats(parsed) {
  const base = createEmptyStats();
  if (!parsed || typeof parsed !== "object") return base;

  base.total = Number(parsed?.total) || 0;
  base.correct = Number(parsed?.correct) || 0;
  base.streak = Math.max(0, Number(parsed?.streak) || 0);
  base.bestStreak = Math.max(base.streak, Number(parsed?.bestStreak) || 0);
  base.daysStreak = Math.max(0, Number(parsed?.daysStreak) || 0);
  base.bestDaysStreak = Math.max(base.daysStreak, Number(parsed?.bestDaysStreak) || 0);
  base.chestsOpened = Math.max(0, Number(parsed?.chestsOpened) || 0);
  base.cardsCollected = Math.max(0, Number(parsed?.cardsCollected) || 0);
  base.rapperPassCompleted = Math.max(0, Number(parsed?.rapperPassCompleted) || 0);
  base.lastPlayedDay = typeof parsed?.lastPlayedDay === "string" ? parsed.lastPlayedDay : "";

  base.solo = {
    total: Number(parsed?.solo?.total) || 0,
    correct: Number(parsed?.solo?.correct) || 0,
  };

  base.duel.played = Number(parsed?.duel?.played) || 0;
  base.duel.wins = Number(parsed?.duel?.wins) || 0;

  Object.keys(DUEL_MODE_LABELS).forEach(k => {
    base.duel.byMode[k] = {
      played: Number(parsed?.duel?.byMode?.[k]?.played) || 0,
      wins: Number(parsed?.duel?.byMode?.[k]?.wins) || 0,
    };
  });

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
}

function mergeStats(a, b) {
  const na = normalizeStats(a);
  const nb = normalizeStats(b);
  const merged = createEmptyStats();

  merged.total = Math.max(na.total, nb.total);
  merged.correct = Math.max(na.correct, nb.correct);
  merged.streak = Math.max(na.streak, nb.streak);
  merged.bestStreak = Math.max(na.bestStreak, nb.bestStreak, merged.streak);
  merged.bestDaysStreak = Math.max(na.bestDaysStreak, nb.bestDaysStreak, na.daysStreak, nb.daysStreak);
  merged.chestsOpened = Math.max(na.chestsOpened, nb.chestsOpened);
  merged.cardsCollected = Math.max(na.cardsCollected, nb.cardsCollected);
  merged.rapperPassCompleted = Math.max(na.rapperPassCompleted, nb.rapperPassCompleted);
  if (na.lastPlayedDay && nb.lastPlayedDay) {
    merged.lastPlayedDay = na.lastPlayedDay >= nb.lastPlayedDay ? na.lastPlayedDay : nb.lastPlayedDay;
    merged.daysStreak = na.lastPlayedDay >= nb.lastPlayedDay ? na.daysStreak : nb.daysStreak;
  } else {
    merged.lastPlayedDay = na.lastPlayedDay || nb.lastPlayedDay;
    merged.daysStreak = na.lastPlayedDay ? na.daysStreak : nb.daysStreak;
  }
  merged.solo.total = Math.max(na.solo.total, nb.solo.total);
  merged.solo.correct = Math.max(na.solo.correct, nb.solo.correct);
  merged.duel.played = Math.max(na.duel.played, nb.duel.played);
  merged.duel.wins = Math.max(na.duel.wins, nb.duel.wins);

  Object.keys(DUEL_MODE_LABELS).forEach(k => {
    merged.duel.byMode[k] = {
      played: Math.max(na.duel.byMode[k].played, nb.duel.byMode[k].played),
      wins: Math.max(na.duel.byMode[k].wins, nb.duel.byMode[k].wins),
    };
  });

  Object.keys(DIFFICULTY_LABELS).forEach(k => {
    merged.byDifficulty[k] = {
      total: Math.max(na.byDifficulty[k].total, nb.byDifficulty[k].total),
      correct: Math.max(na.byDifficulty[k].correct, nb.byDifficulty[k].correct),
    };
  });

  Object.keys(CATEGORY_LABELS).forEach(k => {
    merged.byCategory[k] = {
      total: Math.max(na.byCategory[k].total, nb.byCategory[k].total),
      correct: Math.max(na.byCategory[k].correct, nb.byCategory[k].correct),
    };
  });

  return merged;
}

function loadStats(session = loadAuthSession()) {
  try {
    const key = getStatsStorageKeyForSession(session);
    const raw = localStorage.getItem(key);
    if (!raw) return createEmptyStats();
    return normalizeStats(JSON.parse(raw));
  } catch {
    return createEmptyStats();
  }
}

function syncStatsToCloudIfRegistered(stats, session = loadAuthSession()) {
  if (!db || !session || session.guest || !session.uid) return;
  db.ref(`users/${session.uid}/stats`).set(stats).catch(() => {});
}

function saveStats(stats, medalOptions = {}) {
  const session = loadAuthSession();
  const normalized = normalizeStats(stats);
  const key = getStatsStorageKeyForSession(session);
  localStorage.setItem(key, JSON.stringify(normalized));
  syncStatsToCloudIfRegistered(normalized, session);
  if (medalOptions.syncMedals !== false) {
    syncMedalsFromProgress(session, medalOptions);
  }
}

function recordPlayedDayStreak() {
  const stats = loadStats();
  const today = getLocalDayKey();
  const yesterday = getPreviousLocalDayKey();

  if (stats.lastPlayedDay === today) {
    return;
  }

  if (stats.lastPlayedDay === yesterday) {
    stats.daysStreak = (Number(stats.daysStreak) || 0) + 1;
  } else {
    stats.daysStreak = 1;
  }

  stats.lastPlayedDay = today;
  stats.bestDaysStreak = Math.max(Number(stats.bestDaysStreak) || 0, stats.daysStreak);
  saveStats(stats, { syncMedals: false });
}

function recordAnswer(normDiff, normCat, isCorrect, mode = "solo") {
  const stats = loadStats();
  stats.total += 1;
  if (isCorrect) {
    stats.correct += 1;
    stats.streak = (Number(stats.streak) || 0) + 1;
    stats.bestStreak = Math.max(Number(stats.bestStreak) || 0, stats.streak);
  } else {
    stats.streak = 0;
  }

  if (mode === "solo") {
    stats.solo.total += 1;
    if (isCorrect) stats.solo.correct += 1;
  }

  if (stats.byDifficulty[normDiff]) {
    stats.byDifficulty[normDiff].total += 1;
    if (isCorrect) stats.byDifficulty[normDiff].correct += 1;
  }

  if (stats.byCategory[normCat]) {
    stats.byCategory[normCat].total += 1;
    if (isCorrect) stats.byCategory[normCat].correct += 1;
  }

  saveStats(stats, { syncMedals: false });
  addRapperPassQuestionProgress(1);
}

function recordDuelMatchResult(duelMode, won) {
  if (duelResultRecordedForMatch) return;
  duelResultRecordedForMatch = true;

  const stats = loadStats();
  stats.duel.played += 1;
  if (won) stats.duel.wins += 1;

  const modeKey = DUEL_MODE_LABELS[duelMode] ? duelMode : "flash";
  stats.duel.byMode[modeKey].played += 1;
  if (won) stats.duel.byMode[modeKey].wins += 1;

  saveStats(stats, { syncMedals: false });
}

function formatPercent(part, total) {
  if (!total) return "0.0%";
  return `${((part / total) * 100).toFixed(1)}%`;
}

function createStatsRow(label, value) {
  const row = document.createElement("div");
  row.className = "stats-row";

  const labelSpan = document.createElement("span");
  labelSpan.textContent = label;

  const valStrong = document.createElement("strong");
  valStrong.textContent = value;

  row.appendChild(labelSpan);
  row.appendChild(valStrong);
  return row;
}

function createStatsCard(title, rows, extraClass = "") {
  const card = document.createElement("div");
  card.className = "stats-card";

  const heading = document.createElement("h3");
  heading.textContent = title;
  if (extraClass) heading.classList.add(extraClass);
  card.appendChild(heading);

  rows.forEach(([label, value]) => {
    card.appendChild(createStatsRow(label, value));
  });

  return card;
}

function renderStats() {
  const stats = loadStats();
  statsContentEl.innerHTML = "";

  statsContentEl.appendChild(
    createStatsCard("Total", [
      ["Respuestas totales:", formatNum(stats.total)],
      ["Respuestas correctas:", formatNum(stats.correct)],
      ["Porcentaje de acierto:", formatPercent(stats.correct, stats.total)],
      ["Mejor racha de aciertos:", formatNum(stats.bestStreak)],
      ["Racha de días jugando:", formatNum(stats.daysStreak)],
    ])
  );

  statsContentEl.appendChild(
    createStatsCard("Partida individual", [
      ["Respuestas totales:", formatNum(stats.solo.total)],
      ["Respuestas correctas:", formatNum(stats.solo.correct)],
      ["Porcentaje de acierto:", formatPercent(stats.solo.correct, stats.solo.total)],
    ])
  );

  const duelCard = createStatsCard("Duelo", [
    ["Partidas de duelo jugadas:", formatNum(stats.duel.played)],
    ["Porcentaje de victorias finales:", formatPercent(stats.duel.wins, stats.duel.played)],
  ]);

  Object.entries(DUEL_MODE_LABELS).forEach(([key, label]) => {
    const modeData = stats.duel.byMode[key] || { played: 0, wins: 0 };
    const sub = document.createElement("div");
    sub.className = "stats-subsection";

    const h4 = document.createElement("h4");
    h4.textContent = label;
    sub.appendChild(h4);

    sub.appendChild(createStatsRow("Partidas jugadas:", formatNum(modeData.played)));
    sub.appendChild(createStatsRow("Porcentaje de victorias:", formatPercent(modeData.wins, modeData.played)));

    duelCard.appendChild(sub);
  });

  statsContentEl.appendChild(duelCard);

  Object.entries(DIFFICULTY_LABELS).forEach(([key, label]) => {
    const data = stats.byDifficulty[key] || { total: 0, correct: 0 };
    statsContentEl.appendChild(
      createStatsCard(
        `Dificultad: ${label}`,
        [
          ["Respuestas totales:", formatNum(data.total)],
          ["Respuestas correctas:", formatNum(data.correct)],
          ["Porcentaje de acierto:", formatPercent(data.correct, data.total)],
        ],
        `diff-${key}`
      )
    );
  });

  Object.entries(CATEGORY_LABELS).forEach(([key, label]) => {
    const data = stats.byCategory[key] || { total: 0, correct: 0 };
    statsContentEl.appendChild(
      createStatsCard(`Categoría: ${label}`, [
        ["Respuestas totales:", formatNum(data.total)],
        ["Respuestas correctas:", formatNum(data.correct)],
        ["Porcentaje de acierto:", formatPercent(data.correct, data.total)],
      ])
    );
  });
}

function getSavedUsername() {
  const session = loadAuthSession();
  if (session?.username) return session.username.trim();
  try {
    return (localStorage.getItem(USERNAME_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

function saveUsername(name) {
  const trimmed = name.trim();
  localStorage.setItem(USERNAME_STORAGE_KEY, trimmed);
  const session = loadAuthSession();
  if (session) {
    session.username = trimmed;
    saveAuthSession(session);
    if (!session.guest && session.uid && db) {
      db.ref(`users/${session.uid}/username`).set(trimmed).catch(() => {});
    }
  }
  updateUsernameUI();
}

function deleteAccountData() {
  const session = loadAuthSession();
  cleanupSocialSubscriptions();
  localStorage.removeItem(USERNAME_STORAGE_KEY);
  localStorage.removeItem(STATS_STORAGE_KEY);
  localStorage.removeItem(getStatsStorageKeyForSession(session));
  localStorage.removeItem(getCurrenciesStorageKeyForSession(session));
  localStorage.removeItem(getChestsStorageKeyForSession(session));
  localStorage.removeItem(getCardsStorageKeyForSession(session));
  localStorage.removeItem(getDailyChestsStorageKey(session));
  localStorage.removeItem(getPassStorageKey(session));
  localStorage.removeItem(getPassChestQueueKey(session));
  localStorage.removeItem(getMedalsStorageKey(session));
  clearAuthSession();

  if (db && session && !session.guest && session.uid) {
    const key = normalizeUsernameKey(session.username);
    db.ref(`users/${session.uid}`).remove().catch(() => {});
    if (key) db.ref(`accounts/${key}`).remove().catch(() => {});
  }
  updateUsernameUI();
  renderRapperPassWidget();
}

function formatDateEs(timestamp) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || ts <= 0) return "--/--/----";
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function closeProfileDropdown() {
  if (!profileDropdownEl) return;
  profileDropdownEl.classList.add("hidden");
  homeUsernameEl.setAttribute("aria-expanded", "false");
}

function toggleProfileDropdown() {
  if (!profileDropdownEl) return;
  const isOpen = !profileDropdownEl.classList.contains("hidden");
  if (isOpen) {
    closeProfileDropdown();
  } else {
    renderDropdownRequests();
    profileDropdownEl.classList.remove("hidden");
    homeUsernameEl.setAttribute("aria-expanded", "true");
  }
}