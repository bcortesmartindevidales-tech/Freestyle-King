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
          // Ojo: 0 (Cobre) es un nivel válido; no usar "|| -1".
          tierIndex: Math.max(-1, Math.min(MEDAL_TIERS.length - 1, Number.isFinite(Number(entry.tierIndex)) ? Number(entry.tierIndex) : -1)),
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

// Pantallas en las que se puede mostrar una medalla sin interrumpir nada.
const MEDAL_IDLE_SCREENS = ["home", "shop", "rapperPass", "medals", "stats", "profile", "friends", "settings"];
let medalReturnScreen = "home";
let medalShownAt = 0;
const MEDAL_MIN_VISIBLE_MS = 450;

// El estado guardado indica la medalla más alta YA MOSTRADA de cada categoría.
// Todo lo que el progreso supere a ese valor está pendiente de mostrar.
function hasMedalRecord(session = loadAuthSession()) {
  try {
    return localStorage.getItem(getMedalsStorageKey(session)) !== null;
  } catch {
    return false;
  }
}

function saveSeenMedals(state, session = loadAuthSession()) {
  medalsCache = state;
  try {
    localStorage.setItem(getMedalsStorageKey(session), JSON.stringify(state));
  } catch {}
  // En la nube para no perder medallas pendientes al cerrar sesión o cambiar de dispositivo.
  if (db && session && !session.guest && session.uid) {
    db.ref(`users/${session.uid}/medalsSeen`).set(state).catch(() => {});
  }
}

// Combina las medallas vistas en la nube con las de este dispositivo (gana el nivel más alto).
function mergeCloudSeenMedals(cloud, session = loadAuthSession()) {
  const local = loadLocalMedalsState(session);
  let localChanged = !hasMedalRecord(session);
  let cloudBehind = false;
  MEDAL_CATEGORIES.forEach(cat => {
    const localTier = getSeenTierIndex(local, cat.key);
    const cloudTier = getSeenTierIndex(cloud, cat.key);
    if (cloudTier > localTier) {
      local.byCategory[cat.key] = { tierIndex: cloudTier };
      localChanged = true;
    } else if (localTier > cloudTier) {
      cloudBehind = true;
    }
  });
  if (localChanged || cloudBehind) saveSeenMedals(local, session);
}

function getSeenTierIndex(state, categoryKey) {
  const value = Number(state?.byCategory?.[categoryKey]?.tierIndex);
  return Number.isFinite(value) ? value : -1;
}

// Da por vistas las medallas actuales (al entrar con una cuenta en un dispositivo nuevo).
function markAllMedalsSeen(session = loadAuthSession()) {
  const metrics = getMedalMetricValues(loadStats(session), session);
  const state = createEmptyMedalsState();
  MEDAL_CATEGORIES.forEach(cat => {
    const prog = computeMedalProgressForCategory(cat.key, metrics[cat.key] || 0);
    state.byCategory[cat.key] = { tierIndex: prog.tierIndex, value: prog.value };
  });
  saveSeenMedals(state, session);
}

function getPendingMedals(session = loadAuthSession()) {
  if (!session || !session.username) return [];
  // Cuenta registrada sin registro local: esperar a tener el progreso de la nube.
  if (db && !session.guest && session.uid && !hasMedalRecord(session)) return [];

  const seen = loadLocalMedalsState(session);
  const metrics = getMedalMetricValues(loadStats(session), session);
  const pending = [];
  MEDAL_CATEGORIES.forEach(cat => {
    const prog = computeMedalProgressForCategory(cat.key, metrics[cat.key] || 0);
    for (let t = getSeenTierIndex(seen, cat.key) + 1; t <= prog.tierIndex; t++) {
      const tier = MEDAL_TIERS[t];
      if (tier) pending.push({ categoryKey: cat.key, categoryTitle: cat.title, tierIndex: t, tier });
    }
  });
  return pending;
}

function getVisibleScreenName() {
  return Object.keys(screens).find(name => screens[name] && !screens[name].classList.contains("hidden")) || null;
}

function showPendingMedalsIfIdle() {
  if (!MEDAL_IDLE_SCREENS.includes(getVisibleScreenName())) return;
  if (document.querySelector(".modal-overlay:not(.hidden)")) return;
  startNextMedalUnlockFromQueue();
}

function syncMedalsFromProgress(session = loadAuthSession()) {
  const metrics = getMedalMetricValues(loadStats(session), session);

  if (db && session && !session.guest && session.uid) {
    const unlockedList = MEDAL_CATEGORIES.map(cat => {
      const prog = computeMedalProgressForCategory(cat.key, metrics[cat.key] || 0);
      return prog.currentTier ? `${cat.title}: ${prog.currentTier.label}` : null;
    }).filter(Boolean);
    db.ref(`users/${session.uid}/medals`).set(unlockedList).catch(() => {});
  }

  // Si el jugador está en un menú, la medalla sale en cuanto termine la acción actual.
  window.setTimeout(showPendingMedalsIfIdle, 0);
}

function startNextMedalUnlockFromQueue() {
  const session = loadAuthSession();
  const pending = getPendingMedals(session);
  if (pending.length === 0) {
    activeMedalUnlockEntry = null;
    return false;
  }

  const nextEntry = pending[0];
  activeMedalUnlockEntry = nextEntry;
  medalShownAt = Date.now();

  const current = getVisibleScreenName();
  if (current && current !== "medalUnlock") medalReturnScreen = current;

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
    hintEl.textContent = pending.length > 1
      ? "Toca la pantalla para ver la siguiente medalla"
      : "Toca la pantalla para continuar";
  }

  showScreen("medalUnlock");
  return true;
}

// Una medalla solo cuenta como vista cuando el jugador la toca para continuar.
// Si algo interrumpe la pantalla (un duelo, recargar la web...), volverá a salir.
function markMedalSeen(entry, session = loadAuthSession()) {
  const seen = loadLocalMedalsState(session);
  if (entry.tierIndex <= getSeenTierIndex(seen, entry.categoryKey)) return;
  seen.byCategory[entry.categoryKey] = { tierIndex: entry.tierIndex };
  saveSeenMedals(seen, session);
}

function handleMedalUnlockTap(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  if (activeMedalUnlockEntry) {
    // Evita que un doble toque se salte la medalla sin llegar a verla.
    if (Date.now() - medalShownAt < MEDAL_MIN_VISIBLE_MS) return;
    markMedalSeen(activeMedalUnlockEntry);
    activeMedalUnlockEntry = null;
    if (startNextMedalUnlockFromQueue()) return;
  }
  showScreen(medalReturnScreen);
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

// --- Desplegable con la jerarquía de medallas (de Diamante a Cobre) ---
(function setupMedalsInfo() {
  const btn = document.getElementById("btn-medals-info");
  const popover = document.getElementById("medals-info-popover");
  if (!btn || !popover) return;

  [...MEDAL_TIERS].reverse().forEach(tier => {
    const row = document.createElement("div");
    row.className = "medals-info-row";
    const img = document.createElement("img");
    img.src = tier.image;
    img.alt = "";
    const name = document.createElement("span");
    name.textContent = tier.label;
    row.append(img, name);
    popover.appendChild(row);
  });

  const setOpen = open => {
    popover.classList.toggle("hidden", !open);
    btn.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", String(open));
    if (open) popover.scrollTop = 0;
  };

  btn.addEventListener("click", () => setOpen(popover.classList.contains("hidden")));

  // Cualquier toque fuera del desplegable (y del propio botón) lo pliega.
  document.addEventListener("click", e => {
    if (!popover.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });
})();
