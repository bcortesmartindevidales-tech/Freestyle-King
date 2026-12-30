// ===== SISTEMA DE MEDALLAS (12 niveles + 8 categorías desde umbrales_medallas.XLSX) =====
const MEDAL_TIERS = [
  { key: "cobre", label: "Cobre", image: "medallas/medalla_cobre.png" },
  { key: "cuarzo", label: "Cuarzo", image: "medallas/medalla_cuarzo.png" },
  { key: "bronce", label: "Bronce", image: "medallas/medalla_bronce.png" },
  { key: "plata", label: "Plata", image: "medallas/medalla_plata.png" },
  { key: "oro", label: "Oro", image: "medallas/medalla_oro.png" },
  { key: "obsidiana", label: "Obsidiana", image: "medallas/medalla_obsidiana.png" },
  { key: "esmeralda", label: "Esmeralda", image: "medallas/medalla_esmeralda.png" },
  { key: "amatista", label: "Amatista", image: "medallas/medalla_amatista.png" },
  { key: "platino", label: "Platino", image: "medallas/medalla_platino.png" },
  { key: "rubi", label: "Rubí", image: "medallas/medalla_rubi.png" },
  { key: "zafiro", label: "Zafiro", image: "medallas/medalla_zafiro.png" },
  { key: "diamante", label: "Diamante", image: "medallas/medalla_diamante.png" },
];

const MEDAL_CATEGORIES = [
  {
    key: "streak",
    title: "Racha de aciertos",
    thresholds: [5, 10, 15, 22, 30, 40, 55, 70, 90, 115, 150, 200],
  },
  {
    key: "daysStreak",
    title: "Racha de días jugando",
    thresholds: [4, 7, 14, 21, 30, 45, 60, 90, 120, 180, 270, 365],
  },
  {
    key: "questions",
    title: "Respuestas totales",
    thresholds: [50, 200, 600, 1500, 3500, 8000, 18000, 40000, 90000, 200000, 450000, 1000000],
  },
  {
    key: "correct",
    title: "Respuestas correctas",
    thresholds: [25, 120, 400, 1000, 2500, 6000, 13000, 28000, 65000, 140000, 330000, 750000],
  },
  {
    key: "hardCorrect",
    title: "Aciertos en difícil",
    thresholds: [5, 25, 80, 200, 500, 1200, 2800, 6500, 15000, 35000, 80000, 200000],
  },
  {
    key: "chestsOpened",
    title: "Cofres abiertos",
    thresholds: [3, 8, 18, 35, 60, 95, 140, 200, 280, 400, 600, 1000],
  },
  {
    key: "cardsCollected",
    title: "Cartas conseguidas",
    thresholds: [1, 3, 6, 10, 15, 22, 30, 40, 52, 65, 76, 85],
  },
  {
    key: "rapperPassCompleted",
    title: "Rapper Pass completados",
    thresholds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  },
];

let medalsCache = createEmptyMedalsState();
let medalUnlockReturnScreen = "home";

function createEmptyMedalsState() {
  const byCategory = {};
  MEDAL_CATEGORIES.forEach(c => {
    byCategory[c.key] = { tierIndex: -1, value: 0 };
  });
  return { byCategory };
}

function getMedalsStorageKey(session = loadAuthSession()) {
  if (session && !session.guest && session.uid) {
    return `${MEDALS_STORAGE_KEY}_${session.uid}`;
  }
  return `${MEDALS_STORAGE_KEY}_guest`;
}

function loadLocalMedalsState(session = loadAuthSession()) {
  try {
    const raw = localStorage.getItem(getMedalsStorageKey(session));
    if (!raw) return createEmptyMedalsState();
    const parsed = JSON.parse(raw);
    const next = createEmptyMedalsState();
    MEDAL_CATEGORIES.forEach(cat => {
      const entry = parsed?.byCategory?.[cat.key];
      if (entry && typeof entry === "object") {
        next.byCategory[cat.key] = {
          tierIndex: Math.max(-1, Math.min(MEDAL_TIERS.length - 1, Number(entry.tierIndex) || -1)),
          value: Math.max(0, Number(entry.value) || 0),
        };
      }
    });
    return next;
  } catch {
    return createEmptyMedalsState();
  }
}

function getRapperPassCompletedCount(session = loadAuthSession()) {
  const state = loadRapperPassState(session);
  const completedMonths = Array.isArray(state?.completedMonths) ? state.completedMonths : [];
  const monthSet = new Set(completedMonths.filter(Boolean));
  if (getPassUnlockedLevel(state?.answered) >= RAPPER_PASS_MAX_LEVEL && state?.month) {
    monthSet.add(state.month);
  }
  return monthSet.size;
}

function getMedalMetricValues(stats = loadStats(), session = loadAuthSession()) {
  const cardsCount = Array.isArray(cardsCache) ? cardsCache.length : 0;
  return {
    streak: Math.max(Number(stats?.bestStreak) || 0, Number(stats?.streak) || 0),
    daysStreak: Math.max(Number(stats?.bestDaysStreak) || 0, Number(stats?.daysStreak) || 0),
    questions: Number(stats?.total) || 0,
    correct: Number(stats?.correct) || 0,
    hardCorrect: Number(stats?.byDifficulty?.dificil?.correct) || 0,
    chestsOpened: Math.max(Number(stats?.chestsOpened) || 0, 0),
    cardsCollected: Math.max(Number(stats?.cardsCollected) || 0, cardsCount),
    rapperPassCompleted: Math.max(Number(stats?.rapperPassCompleted) || 0, getRapperPassCompletedCount(session)),
  };
}

function computeMedalProgressForCategory(categoryKey, metricValue) {
  const cat = MEDAL_CATEGORIES.find(c => c.key === categoryKey);
  if (!cat) {
    return { tierIndex: -1, currentTier: null, nextTier: MEDAL_TIERS[0], prevThreshold: 0, nextThreshold: 1, value: metricValue, isMaxed: false };
  }

  const thresholds = cat.thresholds;
  let tierIndex = -1;
  for (let i = 0; i < thresholds.length; i++) {
    if (metricValue >= thresholds[i]) {
      tierIndex = i;
    } else {
      break;
    }
  }

  const isMaxed = tierIndex >= thresholds.length - 1;
  const currentTier = tierIndex >= 0 ? MEDAL_TIERS[tierIndex] : null;
  const nextTier = !isMaxed ? MEDAL_TIERS[tierIndex + 1] : null;
  const prevThreshold = tierIndex >= 0 ? thresholds[tierIndex] : 0;
  const nextThreshold = !isMaxed ? thresholds[tierIndex + 1] : thresholds[thresholds.length - 1];

  return {
    tierIndex,
    currentTier,
    nextTier,
    prevThreshold,
    nextThreshold,
    value: metricValue,
    isMaxed,
  };
}

function getDefaultMedalContextForCategory(categoryKey) {
  if (categoryKey === "chestsOpened" || categoryKey === "cardsCollected") {
    return "reward";
  }
  if (
    categoryKey === "streak" ||
    categoryKey === "daysStreak" ||
    categoryKey === "questions" ||
    categoryKey === "correct" ||
    categoryKey === "hardCorrect"
  ) {
    return "match";
  }
  return "any";
}

function syncMedalsFromProgress(session = loadAuthSession(), options = {}) {
  const { queueUnlocks = false, context = null } = options;
  const prevState = loadLocalMedalsState(session);
  const stats = loadStats(session);
  const metrics = getMedalMetricValues(stats, session);
  const nextState = createEmptyMedalsState();
  const newlyUnlocked = [];

  MEDAL_CATEGORIES.forEach(cat => {
    const prog = computeMedalProgressForCategory(cat.key, metrics[cat.key] || 0);
    const prevTierIndex = Number(prevState?.byCategory?.[cat.key]?.tierIndex);
    const safePrevTierIndex = Number.isFinite(prevTierIndex) ? prevTierIndex : -1;

    nextState.byCategory[cat.key] = {
      tierIndex: prog.tierIndex,
      value: prog.value,
    };

    if (queueUnlocks && prog.tierIndex > safePrevTierIndex) {
      const entryContext = context || getDefaultMedalContextForCategory(cat.key);
      for (let t = safePrevTierIndex + 1; t <= prog.tierIndex; t++) {
        const tier = MEDAL_TIERS[t];
        if (tier) {
          newlyUnlocked.push({
            categoryKey: cat.key,
            categoryTitle: cat.title,
            tierIndex: t,
            tier,
            context: entryContext,
          });
        }
      }
    }
  });

  medalsCache = nextState;
  try {
    localStorage.setItem(getMedalsStorageKey(session), JSON.stringify(nextState));
  } catch {}
  if (db && session && !session.guest && session.uid) {
    const unlockedList = MEDAL_CATEGORIES.map(cat => {
      const prog = computeMedalProgressForCategory(cat.key, metrics[cat.key] || 0);
      return prog.currentTier ? `${cat.title}: ${prog.currentTier.label}` : null;
    }).filter(Boolean);
    db.ref(`users/${session.uid}/medals`).set(unlockedList).catch(() => {});
  }

  if (newlyUnlocked.length > 0) {
    if (!Array.isArray(pendingMedalUnlockQueue)) {
      pendingMedalUnlockQueue = [];
    }
    newlyUnlocked.forEach(item => {
      const duplicate = pendingMedalUnlockQueue.some(
        existing => existing.categoryKey === item.categoryKey && existing.tierIndex === item.tierIndex
      );
      if (!duplicate) {
        pendingMedalUnlockQueue.push(item);
      }
    });
  }

  return nextState;
}

function hasPendingMedalUnlocksForScreen(screenName) {
  if (!Array.isArray(pendingMedalUnlockQueue) || pendingMedalUnlockQueue.length === 0) {
    return false;
  }
  if (screenName === "home") {
    return true;
  }
  if (screenName === "shop" || screenName === "rapperPass") {
    return pendingMedalUnlockQueue.some(item => (item?.context || "any") !== "match");
  }
  return false;
}

function dequeueNextMedalForScreen(screenName) {
  if (!Array.isArray(pendingMedalUnlockQueue) || pendingMedalUnlockQueue.length === 0) {
    return null;
  }
  if (screenName === "home") {
    return pendingMedalUnlockQueue.shift();
  }
  if (screenName === "shop" || screenName === "rapperPass") {
    const idx = pendingMedalUnlockQueue.findIndex(item => (item?.context || "any") !== "match");
    if (idx === -1) return null;
    return pendingMedalUnlockQueue.splice(idx, 1)[0];
  }
  return null;
}

function startNextMedalUnlockFromQueue(options = {}) {
  const { targetScreen = "home", returnScreen = null } = options;

  if (activeMedalUnlockEntry) {
    const remainingForScreen = pendingMedalUnlockQueue.filter(item => {
      if (targetScreen === "home") return true;
      if (targetScreen === "shop" || targetScreen === "rapperPass") {
        return (item?.context || "any") !== "match";
      }
      return false;
    });
    if (remainingForScreen.length === 0) {
      activeMedalUnlockEntry = null;
      return false;
    }
  }

  const nextEntry = dequeueNextMedalForScreen(targetScreen);
  if (!nextEntry) {
    activeMedalUnlockEntry = null;
    return false;
  }

  activeMedalUnlockEntry = nextEntry;
  if (returnScreen) {
    medalUnlockReturnScreen = returnScreen;
  } else if (targetScreen === "shop" || targetScreen === "rapperPass" || targetScreen === "home") {
    medalUnlockReturnScreen = targetScreen;
  }

  const imgEl = document.getElementById("medal-unlock-img");
  const catEl = document.getElementById("medal-unlock-category");
  const hintEl = document.getElementById("medal-unlock-hint");

  if (imgEl) {
    imgEl.style.animation = "none";
    void imgEl.offsetWidth;
    imgEl.src = nextEntry.tier.image;
    imgEl.alt = `Medalla ${nextEntry.tier.label}`;
    imgEl.style.animation = "";
  }
  if (catEl) {
    catEl.textContent = nextEntry.categoryTitle;
  }
  if (hintEl) {
    const hasMore = hasPendingMedalUnlocksForScreen(medalUnlockReturnScreen) || pendingMedalUnlockQueue.length > 0;
    hintEl.textContent = hasMore
      ? "Toca la pantalla para ver la siguiente medalla"
      : "Toca la pantalla para continuar";
  }

  showScreen("medalUnlock");
  return true;
}

function handleMedalUnlockTap(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  const returnTo = medalUnlockReturnScreen || "home";
  if (startNextMedalUnlockFromQueue({ targetScreen: returnTo, returnScreen: returnTo })) {
    return;
  }
  activeMedalUnlockEntry = null;
  medalUnlockReturnScreen = "home";
  showScreen(returnTo);
}

function renderMedalsScreen() {
  const container = document.getElementById("medals-content");
  if (!container) return;
  container.innerHTML = "";

  const stats = loadStats();
  const metrics = getMedalMetricValues(stats);

  MEDAL_CATEGORIES.forEach(cat => {
    const prog = computeMedalProgressForCategory(cat.key, metrics[cat.key] || 0);

    const card = document.createElement("div");
    card.className = `medal-progress-card ${prog.isMaxed ? "is-maxed" : ""}`;

    const title = document.createElement("h3");
    title.className = "medal-category-title";
    title.textContent = cat.title;

    const layout = document.createElement("div");
    layout.className = "medal-bar-layout";

    // Medalla actual (izquierda)
    const leftSlot = document.createElement("div");
    leftSlot.className = "medal-slot";
    if (prog.currentTier) {
      const img = document.createElement("img");
      img.src = prog.currentTier.image;
      img.alt = `Medalla ${prog.currentTier.label}`;
      leftSlot.appendChild(img);
    } else {
      const empty = document.createElement("span");
      empty.className = "medal-slot-empty";
      leftSlot.appendChild(empty);
    }

    // Barra central con X/Y encima
    const center = document.createElement("div");
    center.className = "medal-bar-center";

    const text = document.createElement("span");
    text.className = "medal-progress-text";
    text.textContent = `${formatNum(prog.value)}/${formatNum(prog.nextThreshold)}`;

    const track = document.createElement("div");
    track.className = "medal-progress-track";

    const fill = document.createElement("div");
    fill.className = "medal-progress-fill";
    let pct = 100;
    if (!prog.isMaxed) {
      const span = Math.max(1, prog.nextThreshold - prog.prevThreshold);
      pct = Math.max(0, Math.min(100, ((prog.value - prog.prevThreshold) / span) * 100));
    }
    fill.style.width = `${pct}%`;

    track.appendChild(fill);
    center.append(text, track);

    // Siguiente medalla (derecha)
    const rightSlot = document.createElement("div");
    rightSlot.className = "medal-slot";
    if (prog.nextTier) {
      const img = document.createElement("img");
      img.src = prog.nextTier.image;
      img.alt = `Siguiente medalla ${prog.nextTier.label}`;
      rightSlot.appendChild(img);
    } else if (prog.currentTier) {
      const img = document.createElement("img");
      img.src = prog.currentTier.image;
      img.alt = `Medalla máxima ${prog.currentTier.label}`;
      rightSlot.appendChild(img);
    }

    layout.append(leftSlot, center, rightSlot);
    card.append(title, layout);
    container.appendChild(card);
  });
}