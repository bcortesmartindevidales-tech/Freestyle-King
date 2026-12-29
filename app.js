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
if (window.firebase && window.firebase.apps && window.firebase.apps.length === 0) {
  firebase.initializeApp(firebaseConfig);
  db = firebase.database();
} else if (window.firebase && window.firebase.apps && window.firebase.apps.length > 0) {
  db = firebase.database();
}

let allQuestions = [];
let sessionQuestions = [];
let index = 0;
let correctCount = 0;
let selectedCount = null;
let nextQuestionTimeout = null;
let questionTimerInterval = null;

// Estado Duelo
let duelRole = null; // "host" | "guest" | null
let currentRoomCode = null;
let roomRef = null;
let roomListener = null;
let connectedRef = null;
let connectedListener = null;
let offsetRef = null;
let offsetListener = null;
let serverTimeOffset = 0;
let disconnectCheckInterval = null;
let lastRenderedDuelKey = null;
let pendingClasicoKey = null;
let duelAdvanceTimeout = null;
let tandaAdvancingShot = null;
let introAutoStartTimeout = null;
let flashCountdownTimers = [];
let flashIntroStartedKey = null;
let rematchAcceptedTimeout = null;
let rematchAcceptedKey = null;
let selectedDuelMode = "clasico";
let flashQuestionCount = 5;
let duelResultRecordedForMatch = false;
let latestRoomSnapshot = null;
let isIntentionalDuelExit = false;
let roundTransitionKey = null;
let rematchInProgress = false;
let suddenDeathBannerTimeout = null;
let shownSuddenDeathCycle = null;

// Suscripciones sociales y de sincronización en RTDB
let socialUid = null;
let friendsRef = null;
let friendsListener = null;
let friendRequestsRef = null;
let friendRequestsListener = null;
let duelChallengesRef = null;
let duelChallengesListener = null;
let currenciesRef = null;
let currenciesListener = null;
let statsRef = null;
let statsListener = null;
let dailyChestsRef = null;
let dailyChestsListener = null;
let rapperPassRef = null;
let rapperPassListener = null;
let medalsRef = null;
let medalsListener = null;
let friendsCache = {};
let friendRequestsCache = {};
let duelChallengesCache = {};
let openFriendMenuUid = null;
let openFriendFlashMenuUid = null;
const handledAcceptedChallenges = new Set();

// Divisas, cartas y cofres (Tienda)
const CURRENCIES_STORAGE_KEY = "freestyle_king_currencies_v1";
const CHESTS_STORAGE_KEY = "freestyle_king_chests_v1";
const CARDS_STORAGE_KEY = "freestyle_king_cards_v1";
const DAILY_CHESTS_STORAGE_KEY = "freestyle_king_daily_chests_v1";
const DAILY_SOLO_CHEST_LIMIT = 4;
const BASIC_CHEST_IMAGE_CANDIDATES = ["cofrbasico.png", "cofrebas.png"];
const TEST_GOLD_SEED_AMOUNT = 5000000;
const TEST_GOLD_SEED_FLAG_PREFIX = "freestyle_king_test_gold_5m_v1_";

// Parámetros internos de recompensas (no visibles al usuario)
const REWARD_CONFIG = {
  solo: { baseGold: 250, bonusCorrectGold: 300, winGold: 0 },
  clasico: { baseGold: 275, bonusCorrectGold: 325, winGold: 7000 },
  flash: { baseGold: 350, bonusCorrectGold: 650, winGold: 5500 },
  tanda: { baseGold: 350, bonusCorrectGold: 650, winGold: 5000 },
  hardCapChance: 0.75,
};

let pendingMatchState = createEmptyPendingMatchState();
let lastRewardsRenderedKey = null;
let pendingExitAction = null;

// Cofres diarios (0:00 local) y cola de medallas recién desbloqueadas
let autoOpenBasicChestOnHome = false;
let returnScreenAfterChest = "shop";
let dailyChestsCache = { date: "", soloUnlocked: 0, shopFreeClaimed: false, sundayGoldClaimed: false };
let pendingMedalUnlockQueue = [];
let activeMedalUnlockEntry = null;

function shuffleArray(items) {
  const arr = Array.isArray(items) ? items.slice() : [];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildShuffledOptions(question) {
  const options = Array.isArray(question?.options) ? question.options : [];
  const correctIndex = Number(question?.answer);
  const entries = options.map((text, originalIndex) => ({
    text,
    originalIndex,
    isCorrect: Number.isInteger(correctIndex)
      ? originalIndex === correctIndex
      : text === question?.answer,
  }));
  return shuffleArray(entries);
}

function applyImageWithFallback(imgEl, candidates) {
  if (!imgEl || !Array.isArray(candidates) || candidates.length === 0) return;
  let idx = 0;
  imgEl.src = candidates[0];
  imgEl.onerror = () => {
    idx += 1;
    if (idx < candidates.length) {
      imgEl.src = candidates[idx];
    } else {
      imgEl.onerror = null;
    }
  };
}

function getLocalDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getPreviousLocalDayKey(date = new Date()) {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return getLocalDayKey(prev);
}

function getLocalMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function isSundayLocal(date = new Date()) {
  return date.getDay() === 0;
}

function getDailyChestsStorageKey(session = loadAuthSession()) {
  if (session && !session.guest && session.uid) {
    return `${DAILY_CHESTS_STORAGE_KEY}_${session.uid}`;
  }
  return `${DAILY_CHESTS_STORAGE_KEY}_guest`;
}

function normalizeDailyChestState(parsed, today = getLocalDayKey()) {
  if (!parsed || parsed.date !== today) {
    return { date: today, soloUnlocked: 0, shopFreeClaimed: false, sundayGoldClaimed: false };
  }
  return {
    date: today,
    soloUnlocked: Math.max(0, Math.min(DAILY_SOLO_CHEST_LIMIT, Number(parsed.soloUnlocked) || 0)),
    shopFreeClaimed: Boolean(parsed.shopFreeClaimed),
    sundayGoldClaimed: Boolean(parsed.sundayGoldClaimed),
  };
}

function mergeDailyChestStates(a, b, today = getLocalDayKey()) {
  const na = normalizeDailyChestState(a, today);
  const nb = normalizeDailyChestState(b, today);
  return {
    date: today,
    soloUnlocked: Math.max(na.soloUnlocked, nb.soloUnlocked),
    shopFreeClaimed: na.shopFreeClaimed || nb.shopFreeClaimed,
    sundayGoldClaimed: na.sundayGoldClaimed || nb.sundayGoldClaimed,
  };
}

function loadDailyChestState(session = loadAuthSession()) {
  const today = getLocalDayKey();
  const fallback = { date: today, soloUnlocked: 0, shopFreeClaimed: false, sundayGoldClaimed: false };
  try {
    const raw = localStorage.getItem(getDailyChestsStorageKey(session));
    const localState = raw ? normalizeDailyChestState(JSON.parse(raw), today) : fallback;
    if (session && !session.guest && session.uid && dailyChestsCache.date === today) {
      return mergeDailyChestStates(localState, dailyChestsCache, today);
    }
    return localState;
  } catch {
    return fallback;
  }
}

function saveDailyChestState(state, session = loadAuthSession(), syncCloud = true) {
  const normalized = normalizeDailyChestState(state, getLocalDayKey());
  dailyChestsCache = normalized;
  try {
    localStorage.setItem(getDailyChestsStorageKey(session), JSON.stringify(normalized));
  } catch {}
  if (syncCloud && db && session && !session.guest && session.uid) {
    db.ref(`users/${session.uid}/dailyChests`).set(normalized).catch(() => {});
  }
  return normalized;
}

function getRemainingDailySoloChests() {
  const state = loadDailyChestState();
  return Math.max(0, DAILY_SOLO_CHEST_LIMIT - state.soloUnlocked);
}

function renderDailySoloChestsWidget() {
  const homeScreen = screens.home;
  const settingsBtn = document.getElementById("btn-go-settings");
  if (!homeScreen || !settingsBtn) return;

  const remaining = getRemainingDailySoloChests();
  let widget = document.getElementById("daily-solo-chests-widget");

  if (remaining <= 0) {
    if (widget) widget.classList.add("hidden");
    return;
  }

  if (!widget) {
    widget = document.createElement("div");
    widget.id = "daily-solo-chests-widget";
    widget.className = "daily-solo-chests-box";

    const iconsRow = document.createElement("div");
    iconsRow.id = "daily-solo-chests-icons";
    iconsRow.className = "daily-solo-chests-icons";

    const hint = document.createElement("p");
    hint.className = "daily-solo-chests-hint";
    hint.textContent = "¡Juega partidas individuales para reclamar!";

    widget.appendChild(iconsRow);
    widget.appendChild(hint);

    if (settingsBtn.nextSibling) {
      homeScreen.insertBefore(widget, settingsBtn.nextSibling);
    } else {
      homeScreen.appendChild(widget);
    }
  }

  const iconsRow = document.getElementById("daily-solo-chests-icons");
  if (!iconsRow) return;
  iconsRow.innerHTML = "";

  for (let i = 0; i < remaining; i++) {
    const img = document.createElement("img");
    img.alt = "Cofre básico diario";
    img.className = "daily-solo-chest-img";
    applyImageWithFallback(img, BASIC_CHEST_IMAGE_CANDIDATES);
    iconsRow.appendChild(img);
  }

  widget.classList.remove("hidden");
}

function createEmptyPendingMatchState() {
  return {
    active: false,
    mode: "solo",
    cycle: 1,
    gold: 0,
    caps: 0,
    answers: [],
    committed: false,
  };
}

function resetPendingMatchState(mode = "solo", cycle = 1) {
  pendingMatchState = {
    active: true,
    mode,
    cycle,
    gold: 0,
    caps: 0,
    answers: [],
    committed: false,
  };
  lastRewardsRenderedKey = null;
}

function discardPendingMatchState() {
  pendingMatchState = createEmptyPendingMatchState();
  lastRewardsRenderedKey = null;
}

function bufferAnswerReward(normDiff, normCat, isCorrect, mode = "solo") {
  if (!pendingMatchState.active || pendingMatchState.committed) {
    resetPendingMatchState(mode, Number(latestRoomSnapshot?.matchCycle) || 1);
  }

  const cfg = REWARD_CONFIG[mode] || REWARD_CONFIG.solo;
  const goldEarned = cfg.baseGold + (isCorrect ? cfg.bonusCorrectGold : 0);
  const capEarned = isCorrect && normDiff === "dificil" && Math.random() < REWARD_CONFIG.hardCapChance ? 1 : 0;

  pendingMatchState.gold += goldEarned;
  pendingMatchState.caps += capEarned;
  pendingMatchState.answers.push({ normDiff, normCat, isCorrect, mode });
}

function isSelfDuelRoom(room) {
  if (!room || !room.host?.uid || !room.guest?.uid) return false;
  return String(room.host.uid) === String(room.guest.uid);
}

function commitPendingMatchRewards(finalKey, wonDuel = false, duelMode = null) {
  if (lastRewardsRenderedKey === finalKey && pendingMatchState.committed) {
    return { gold: pendingMatchState.gold, caps: pendingMatchState.caps };
  }

  const mode = duelMode || pendingMatchState.mode || "solo";
  const cfg = REWARD_CONFIG[mode] || REWARD_CONFIG.solo;
  const isDuelSelfMatch = mode !== "solo" && isSelfDuelRoom(latestRoomSnapshot);

  if (!pendingMatchState.committed) {
    pendingMatchState.answers.forEach(a => {
      recordAnswer(a.normDiff, a.normCat, a.isCorrect, a.mode);
    });
    recordPlayedDayStreak();

    if (isDuelSelfMatch) {
      pendingMatchState.gold = 0;
      pendingMatchState.caps = 0;
    } else {
      if (wonDuel && cfg.winGold > 0) {
        pendingMatchState.gold += cfg.winGold;
      }

      if (pendingMatchState.gold > 0 || pendingMatchState.caps > 0) {
        grantCurrencyReward(pendingMatchState.gold, pendingMatchState.caps);
      }
    }

    pendingMatchState.committed = true;
    lastRewardsRenderedKey = finalKey;
  }

  return { gold: pendingMatchState.gold, caps: pendingMatchState.caps };
}

function renderMatchRewardsBox(gold, caps) {
  const resultsScreen = document.getElementById("screen-results");
  const resultsBox =
    (resultsScreen && resultsScreen.querySelector(".results-box")) ||
    document.querySelector(".results-box") ||
    resultsScreen;
  if (!resultsBox) return;

  let box = document.getElementById("match-rewards-box");
  if (!box) {
    box = document.createElement("div");
    box.id = "match-rewards-box";
    box.className = "match-rewards-box";

    const title = document.createElement("p");
    title.className = "match-rewards-title";
    title.textContent = "Recompensas";

    const list = document.createElement("div");
    list.id = "match-rewards-list";
    list.className = "match-rewards-list";

    box.appendChild(title);
    box.appendChild(list);
    resultsBox.appendChild(box);
  } else if (box.parentNode !== resultsBox) {
    resultsBox.appendChild(box);
  }

  box.classList.remove("hidden");

  const list = document.getElementById("match-rewards-list");
  if (!list) return;
  list.innerHTML = "";

  const goldItem = document.createElement("div");
  goldItem.className = "match-reward-item";
  const goldText = document.createElement("span");
  goldText.textContent = `x${formatNum(gold)}`;
  const goldIcon = document.createElement("img");
  goldIcon.src = "oro.png";
  goldIcon.alt = "oro";
  goldIcon.className = "match-reward-icon";
  goldItem.appendChild(goldText);
  goldItem.appendChild(goldIcon);

  const capsItem = document.createElement("div");
  capsItem.className = "match-reward-item";
  const capsText = document.createElement("span");
  capsText.textContent = `x${formatNum(caps)}`;
  const capsIcon = document.createElement("img");
  capsIcon.src = "gorras.png";
  capsIcon.alt = "gorras";
  capsIcon.className = "match-reward-icon";
  capsItem.appendChild(capsText);
  capsItem.appendChild(capsIcon);

  list.appendChild(goldItem);
  list.appendChild(capsItem);
}

// --- Modal de advertencia al salir ---
let exitConfirmModalEl = null;
function ensureExitConfirmModal() {
  if (exitConfirmModalEl) return exitConfirmModalEl;

  let existing = document.getElementById("modal-exit-confirm");
  if (existing) {
    exitConfirmModalEl = existing;
    return existing;
  }

  const overlay = document.createElement("div");
  overlay.id = "modal-exit-confirm";
  overlay.className = "modal-overlay hidden";

  const box = document.createElement("div");
  box.className = "modal-box";

  const title = document.createElement("h3");
  title.textContent = "Salir de la partida";

  const desc = document.createElement("p");
  desc.className = "modal-description";
  desc.textContent = "¿Estás seguro de que quieres salir? Si sales, perderás todas tus recompensas.";

  const actions = document.createElement("div");
  actions.className = "modal-actions";

  const btnCancel = document.createElement("button");
  btnCancel.type = "button";
  btnCancel.id = "btn-cancel-exit-confirm";
  btnCancel.textContent = "Cancelar";
  btnCancel.onclick = () => {
    pendingExitAction = null;
    overlay.classList.add("hidden");
  };

  const btnConfirm = document.createElement("button");
  btnConfirm.type = "button";
  btnConfirm.id = "btn-confirm-exit-confirm";
  btnConfirm.className = "btn-danger";
  btnConfirm.textContent = "Salir";
  btnConfirm.onclick = () => {
    const action = pendingExitAction;
    pendingExitAction = null;
    overlay.classList.add("hidden");
    discardPendingMatchState();
    if (typeof action === "function") action();
  };

  actions.appendChild(btnCancel);
  actions.appendChild(btnConfirm);
  box.appendChild(title);
  box.appendChild(desc);
  box.appendChild(actions);
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  exitConfirmModalEl = overlay;
  return overlay;
}

function openExitConfirmModal(onConfirm) {
  pendingExitAction = onConfirm;
  const modal = ensureExitConfirmModal();
  modal.classList.remove("hidden");
}

const CHEST_CATALOG = [
  {
    id: "basico",
    name: "Recompensa diaria",
    image: "cofrbasico.png",
    bgImage: "fondo_cofre_basico.jpeg",
    freeDaily: true,
    goldPrice: null,
    infoSections: [
      {
        label: "100% Oro + Gorras",
        items: [
          "Oro: 6 000 (35%), 9 000 (30%), 18 000 (20%), 45 000 (10%), 120 000 (5%)",
          "Gorras: 0 (10%), 1 (30%), 2 (35%), 3 (20%), 4 (5%)",
        ],
      },
      {
        label: "15% Carta extra",
        items: [
          "<81 media: 80%",
          "82-84 media: 12%",
          "85-86 media: 6%",
          "+87 media: 2%",
        ],
      },
    ],
  },
  {
    id: "dorado",
    name: "Cofre dorado",
    image: "cofrdor.jpeg",
    bgImage: "fondo_cofre_dorado.jpeg",
    sundayFree: true,
    goldPrice: null,
    infoSections: [
      {
        label: "100% Oro + Gorras",
        items: [
          "Oro: 8 000 (25%), 12 000 (25%), 18 000 (22%), 35 000 (18%), 80 000 (7%), 200 000 (3%)",
          "Gorras: 2 (15%), 3 (25%), 4 (25%), 5 (25%), 10 (7%), 15 (3%)",
        ],
      },
      {
        label: "50% Carta extra",
        items: [
          "<82: 60%",
          "83-84: 24%",
          "85-86: 10%",
          "87-88: 5%",
          "+89: 1%",
        ],
      },
    ],
  },
  {
    id: "esmeralda",
    name: "Cofre de esmeralda",
    image: "cofresm.jpeg",
    bgImage: "fondo_cofre_esmeralda.jpeg",
    goldPrice: 170000,
    infoSections: [
      {
        label: "100% Gorras",
        items: [
          "4-5 (15%), 6 (50%), 7-9 (20%), 10-13 (10%), 20 (5%)",
        ],
      },
      {
        label: "100% Carta",
        items: [
          "83-84: 80%",
          "85-86: 14%",
          "87-89: 5%",
          "+90: 1%",
        ],
      },
    ],
  },
  {
    id: "platino",
    name: "Cofre de platino",
    image: "cofreplat.jpeg",
    bgImage: "fondo_cofre_platino.jpeg",
    goldPrice: 320000,
    infoSections: [
      {
        label: "100% Gorras",
        items: [
          "8-9 (15%), 10 (50%), 11-14 (20%), 15-17 (10%), 25 (5%)",
        ],
      },
      {
        label: "100% Carta",
        items: [
          "85-86: 75%",
          "87-88: 13%",
          "89-90: 8%",
          "91+: 4%",
        ],
      },
    ],
  },
  {
    id: "rubi",
    name: "Cofre de rubí",
    image: "cofre_rubi.png",
    bgImage: "fondo_cofre_rubi.jpeg",
    goldPrice: 600000,
    infoSections: [
      {
        label: "100% Gorras",
        items: [
          "15-17 (15%), 18-22 (50%), 23-27 (20%), 27-30 (10%), 40 (5%)",
        ],
      },
      {
        label: "100% Carta",
        items: [
          "87-88: 45%",
          "89-90: 40%",
          "91+: 15%",
        ],
      },
    ],
  },
  {
    id: "diamante",
    name: "Cofre de diamante",
    image: "cofrediam.jpeg",
    bgImage: "fondo_cofre_diamante.jpeg",
    goldPrice: 1000000,
    infoSections: [
      {
        label: "100% Gorras",
        items: [
          "100 gorras (100%)",
        ],
      },
      {
        label: "100% Carta",
        items: [
          "90+: 100%",
        ],
      },
    ],
  },
];

let currenciesCache = { coins: 0, caps: 0 };
let chestsCache = {};
let cardsCache = [];
let pendingBuyChest = null;
let openChestInfoId = null;

// Estado pantalla apertura de cofre (3 toques)
let activeOpeningChest = null;
let chestTapCount = 0;
let chestOpeningStageState = "tapping";
let pendingChestReward = null;
let chestOpenTimers = [];
let chestIdleHintTimer = null;

const DISCONNECT_GRACE_MS = 12000;
const INTRO_AUTO_START_MS = 3000;
const FLASH_INTRO_TOTAL_MS = 4000;
const FLASH_TIME_LABEL_MS = 500;
const REMATCH_ACCEPTED_MS = 1200;
const FEEDBACK_DELAY_MS = 1200;
const SUDDEN_DEATH_BANNER_MS = 2600;
const CHEST_IDLE_HINT_DELAY_MS = 5000;

const USERNAME_STORAGE_KEY = "freestyle_king_username_v1";
const STATS_STORAGE_KEY = "freestyle_king_stats_v1";
const DUEL_SESSION_KEY = "freestyle_king_duel_session_v1";
const QUESTION_TIMER_KEY = "freestyle_king_qtimer_v1";
const AUTH_SESSION_KEY = "freestyle_king_auth_session_v1";
const MEDALS_STORAGE_KEY = "freestyle_king_medals_v1";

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

const DUEL_MODE_LABELS = {
  clasico: "Clásico",
  flash: "Flash",
  tanda: "Tanda",
};

// ===== SISTEMA DE MEDALLAS (12 niveles + 8 categorías desde umbrales_medallas.XLSX) =====
const MEDAL_TIERS = [
  { key: "cobre", label: "Cobre", image: "medalla_cobre.png" },
  { key: "cuarzo", label: "Cuarzo", image: "medalla_cuarzo.png" },
  { key: "bronce", label: "Bronce", image: "medalla_bronce.png" },
  { key: "plata", label: "Plata", image: "medalla_plata.png" },
  { key: "oro", label: "Oro", image: "medalla_oro.png" },
  { key: "obsidiana", label: "Obsidiana", image: "medalla_obsidiana.png" },
  { key: "esmeralda", label: "Esmeralda", image: "medalla_esmeralda.png" },
  { key: "amatista", label: "Amatista", image: "medalla_amatista.png" },
  { key: "platino", label: "Platino", image: "medalla_platino.png" },
  { key: "rubi", label: "Rubí", image: "medalla_rubi.png" },
  { key: "zafiro", label: "Zafiro", image: "medalla_zafiro.png" },
  { key: "diamante", label: "Diamante", image: "medalla_diamante.png" },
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

function syncMedalsFromProgress(session = loadAuthSession(), options = {}) {
  const { queueUnlocks = false } = options;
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
      for (let t = safePrevTierIndex + 1; t <= prog.tierIndex; t++) {
        const tier = MEDAL_TIERS[t];
        if (tier) {
          newlyUnlocked.push({
            categoryKey: cat.key,
            categoryTitle: cat.title,
            tierIndex: t,
            tier,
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
    pendingMedalUnlockQueue.push(...newlyUnlocked);
  }

  return nextState;
}

function startNextMedalUnlockFromQueue() {
  if (!Array.isArray(pendingMedalUnlockQueue) || pendingMedalUnlockQueue.length === 0) {
    activeMedalUnlockEntry = null;
    return false;
  }

  const nextEntry = pendingMedalUnlockQueue.shift();
  activeMedalUnlockEntry = nextEntry;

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
    hintEl.textContent = pendingMedalUnlockQueue.length > 0
      ? "Toca la pantalla para ver la siguiente medalla"
      : "Toca la pantalla para continuar";
  }

  showScreen("medalUnlock");
  return true;
}

function handleMedalUnlockTap(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  if (startNextMedalUnlockFromQueue()) return;
  activeMedalUnlockEntry = null;
  showScreen("home");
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

const screens = {
  onboarding: document.getElementById("screen-onboarding"),
  home: document.getElementById("screen-home"),
  medals: document.getElementById("screen-medals"),
  rapperPass: document.getElementById("screen-rapper-pass"),
  shop: document.getElementById("screen-shop"),
  chestOpening: document.getElementById("screen-chest-opening"),
  medalUnlock: document.getElementById("screen-medal-unlock"),
  profile: document.getElementById("screen-profile"),
  friends: document.getElementById("screen-friends"),
  duelLobby: document.getElementById("screen-1v1"),
  stats: document.getElementById("screen-stats"),
  settings: document.getElementById("screen-settings"),
  setup: document.getElementById("screen-setup"),
  clasicoIntro: document.getElementById("screen-clasico-intro"),
  flashIntro: document.getElementById("screen-flash-intro"),
  tandaIntro: document.getElementById("screen-tanda-intro"),
  game: document.getElementById("screen-game"),
  roundSummary: document.getElementById("screen-round-summary"),
  results: document.getElementById("screen-results"),
};

const stageShellEl = document.querySelector(".stage-shell");
const countButtons = document.querySelectorAll(".count-btn");
const startBtn = document.getElementById("btn-start");
const diffInputs = document.querySelectorAll('#fieldset-difficulty input[type="checkbox"]');
const catInputs = document.querySelectorAll('#fieldset-categories input[type="checkbox"]');

// Barra de divisas y Tienda
const currencyBarEl = document.getElementById("currency-bar");
const currencyGoldValueEl = document.getElementById("currency-gold-value");
const currencyCapsValueEl = document.getElementById("currency-caps-value");
const shopChestsGridEl = document.getElementById("shop-chests-grid");
const shopFeedbackEl = document.getElementById("shop-feedback");

// Apertura de cofre y medallas
const chestOpeningSceneEl = document.getElementById("chest-opening-scene");
const chestOpeningBgEl = document.getElementById("chest-opening-bg");
const chestOpeningParticlesEl = document.getElementById("chest-opening-particles");
const chestOpeningImgEl = document.getElementById("chest-opening-img");
const chestIdleHintEl = document.getElementById("chest-idle-hint");
const chestRewardDisplayEl = document.getElementById("chest-reward-display");
const chestCardClaimHitEl = document.getElementById("chest-card-claim-hit");
const medalUnlockSceneEl = document.getElementById("medal-unlock-scene");

const modalBuyChestEl = document.getElementById("modal-buy-chest");
const buyChestTitleEl = document.getElementById("buy-chest-title");
const buyChestMessageEl = document.getElementById("buy-chest-message");
const buyChestOptionsEl = document.getElementById("buy-chest-options");
const buyChestErrorEl = document.getElementById("buy-chest-error");
const btnCancelBuyChestEl = document.getElementById("btn-cancel-buy-chest");

// Elementos de auth, perfil, amigos, configuración, Duelo y juego
const authTitleEl = document.getElementById("auth-title");
const inputAuthUsername = document.getElementById("input-auth-username");
const inputAuthPassword = document.getElementById("input-auth-password");
const authErrorTextEl = document.getElementById("auth-error-text");
const btnAuthRegisterMode = document.getElementById("btn-auth-register-mode");
const btnAuthGuestMode = document.getElementById("btn-auth-guest-mode");
const btnAuthSubmit = document.getElementById("btn-auth-submit");
const registerBoxEl = document.getElementById("register-box");
const btnRegisterConfirm = document.getElementById("btn-register-confirm");
const btnAuthBackToLogin = document.getElementById("btn-auth-back-to-login");
const guestBoxEl = document.getElementById("guest-box");
const inputInitialUsername = document.getElementById("input-initial-username");
const btnConfirmInitialUsername = document.getElementById("btn-confirm-initial-username");
const btnGuestBackToLogin = document.getElementById("btn-guest-back-to-login");

const homeUsernameEl = document.getElementById("home-username");
const profileDropdownEl = document.getElementById("profile-dropdown");
const btnMenuProfileEl = document.getElementById("btn-menu-profile");
const btnMenuFriendsEl = document.getElementById("btn-menu-friends");
const dropdownRequestsContainerEl = document.getElementById("dropdown-requests-container");

const profileUsernameEl = document.getElementById("profile-username");
const profileUidEl = document.getElementById("profile-uid");
const profileJoinedEl = document.getElementById("profile-joined");
const profileMedalsListEl = document.getElementById("profile-medals-list");

const friendsListEl = document.getElementById("friends-list");
const btnToggleAddFriendEl = document.getElementById("btn-toggle-add-friend");
const addFriendPanelEl = document.getElementById("add-friend-panel");
const inputAddFriendIdEl = document.getElementById("input-add-friend-id");
const btnSendFriendRequestEl = document.getElementById("btn-send-friend-request");
const addFriendFeedbackEl = document.getElementById("add-friend-feedback");

const homeNoticeEl = document.getElementById("home-notice");
const statsContentEl = document.getElementById("stats-content");
const qTimerEl = document.getElementById("q-timer");
const btnQuitEl = document.getElementById("btn-quit");

const duelModeInputs = document.querySelectorAll('input[name="duel-mode"]');
const duelModeOptions = document.querySelectorAll(".duel-mode-option");
const flashCountBox = document.getElementById("flash-count-box");
const flashCountButtons = document.querySelectorAll(".flash-count-btn");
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

function formatNum(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  const sign = num < 0 ? "-" : "";
  const abs = Math.trunc(Math.abs(num));
  if (abs < 1000) return `${sign}${abs}`;
  return `${sign}${String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`;
}

let suddenDeathBannerEl = null;
function ensureSuddenDeathBanner() {
  if (suddenDeathBannerEl) return suddenDeathBannerEl;
  const gameScreen = screens.game;
  if (!gameScreen) return null;
  const el = document.createElement("p");
  el.id = "sudden-death-banner";
  el.className = "sudden-death-banner hidden";
  el.textContent = "¡MUERTE SÚBITA! Un fallo decide el duelo.";
  const optionsEl = document.getElementById("q-options");
  if (optionsEl && optionsEl.parentNode === gameScreen) {
    gameScreen.insertBefore(el, optionsEl);
  } else {
    gameScreen.appendChild(el);
  }
  suddenDeathBannerEl = el;
  return el;
}

function showSuddenDeathNotice(cycleKey) {
  const el = ensureSuddenDeathBanner();
  if (!el) return;
  if (shownSuddenDeathCycle === cycleKey) return;
  shownSuddenDeathCycle = cycleKey;

  el.classList.remove("hidden");
  if (suddenDeathBannerTimeout !== null) {
    clearTimeout(suddenDeathBannerTimeout);
  }
  suddenDeathBannerTimeout = window.setTimeout(() => {
    suddenDeathBannerTimeout = null;
    if (suddenDeathBannerEl) suddenDeathBannerEl.classList.add("hidden");
  }, SUDDEN_DEATH_BANNER_MS);
}

function hideSuddenDeathNotice() {
  if (suddenDeathBannerTimeout !== null) {
    clearTimeout(suddenDeathBannerTimeout);
    suddenDeathBannerTimeout = null;
  }
  if (suddenDeathBannerEl) {
    suddenDeathBannerEl.classList.add("hidden");
  }
}

const clasicoIntroMatchupEl = document.getElementById("clasico-intro-matchup");
const flashIntroMatchupEl = document.getElementById("flash-intro-matchup");
const flashIntroCountdownEl = document.getElementById("flash-intro-countdown");
const tandaIntroMatchupEl = document.getElementById("tanda-intro-matchup");
const tandaIntroCountdownEl = document.getElementById("tanda-intro-countdown");

const roundMatchScoreEl = document.getElementById("round-match-score");
const roundWinnerTextEl = document.getElementById("round-winner-text");
const roundDetailScoreEl = document.getElementById("round-detail-score");
const btnRoundHomeEl = document.getElementById("btn-round-home");
const btnRoundContinueEl = document.getElementById("btn-round-continue");
const roundWaitingTextEl = document.getElementById("round-waiting-text");

const soloResultsActionsEl = document.getElementById("solo-results-actions");
const duelResultsActionsEl = document.getElementById("duel-results-actions");
const btnDuelHomeEl = document.getElementById("btn-duel-home");
const btnDuelAddFriendEl = document.getElementById("btn-duel-add-friend");
const btnDuelRematchEl = document.getElementById("btn-duel-rematch");
const duelRematchStatusEl = document.getElementById("duel-rematch-status");

const modalChangeName = document.getElementById("modal-change-name");
const inputNewUsername = document.getElementById("input-new-username");
const btnCancelChangeName = document.getElementById("btn-cancel-change-name");
const btnConfirmChangeName = document.getElementById("btn-confirm-change-name");

const modalDeleteAccount = document.getElementById("modal-delete-account");
const btnCancelDeleteAccount = document.getElementById("btn-cancel-delete-account");
const btnConfirmDeleteAccount = document.getElementById("btn-confirm-delete-account");

let authMode = "login";

function normalizeUsernameKey(username) {
  return String(username || "")
    .trim()
    .toLowerCase()
    .replace(/[.#$/[\]]/g, "_");
}

function normalizeUserId(uid) {
  return String(uid || "").trim().toUpperCase();
}

function generateImmutableUserId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let id = "FK-";
  for (let i = 0; i < 8; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

async function hashPassword(password) {
  const text = String(password || "");
  if (window.crypto && window.crypto.subtle) {
    const enc = new TextEncoder().encode(text);
    const buf = await window.crypto.subtle.digest("SHA-256", enc);
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function saveAuthSession(session) {
  try {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {}
}

function loadAuthSession() {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.username) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearAuthSession() {
  try {
    localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {}
}

function getStatsStorageKeyForSession(session = loadAuthSession()) {
  if (session && !session.guest && session.uid) {
    return `${STATS_STORAGE_KEY}_${session.uid}`;
  }
  return `${STATS_STORAGE_KEY}_guest`;
}

function getCurrenciesStorageKeyForSession(session = loadAuthSession()) {
  if (session && !session.guest && session.uid) {
    return `${CURRENCIES_STORAGE_KEY}_${session.uid}`;
  }
  return `${CURRENCIES_STORAGE_KEY}_guest`;
}

function getChestsStorageKeyForSession(session = loadAuthSession()) {
  if (session && !session.guest && session.uid) {
    return `${CHESTS_STORAGE_KEY}_${session.uid}`;
  }
  return `${CHESTS_STORAGE_KEY}_guest`;
}

function getCardsStorageKeyForSession(session = loadAuthSession()) {
  if (session && !session.guest && session.uid) {
    return `${CARDS_STORAGE_KEY}_${session.uid}`;
  }
  return `${CARDS_STORAGE_KEY}_guest`;
}

function getSeedFlagKey(session = loadAuthSession()) {
  const suffix = session && !session.guest && session.uid ? session.uid : "guest";
  return `${TEST_GOLD_SEED_FLAG_PREFIX}${suffix}`;
}

function renderCurrencyBar() {
  if (currencyGoldValueEl) currencyGoldValueEl.textContent = formatNum(currenciesCache.coins);
  if (currencyCapsValueEl) currencyCapsValueEl.textContent = formatNum(currenciesCache.caps);
}

function syncCurrencyBarVisibility(screenName) {
  if (!currencyBarEl) return;
  const show = screenName === "home" || screenName === "shop";
  currencyBarEl.classList.toggle("hidden", !show);
}

function loadLocalCurrencies(session = loadAuthSession()) {
  try {
    const raw = localStorage.getItem(getCurrenciesStorageKeyForSession(session));
    if (!raw) return { coins: 0, caps: 0 };
    const parsed = JSON.parse(raw);
    return {
      coins: Math.max(0, Number(parsed?.coins) || 0),
      caps: Math.max(0, Number(parsed?.caps) || 0),
    };
  } catch {
    return { coins: 0, caps: 0 };
  }
}

function loadLocalChests(session = loadAuthSession()) {
  try {
    const raw = localStorage.getItem(getChestsStorageKeyForSession(session));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function loadLocalCards(session = loadAuthSession()) {
  try {
    const raw = localStorage.getItem(getCardsStorageKeyForSession(session));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCurrencies(nextCurrencies, session = loadAuthSession()) {
  currenciesCache = {
    coins: Math.max(0, Number(nextCurrencies?.coins) || 0),
    caps: Math.max(0, Number(nextCurrencies?.caps) || 0),
  };
  try {
    localStorage.setItem(getCurrenciesStorageKeyForSession(session), JSON.stringify(currenciesCache));
  } catch {}
  renderCurrencyBar();
  if (db && session && !session.guest && session.uid) {
    db.ref(`users/${session.uid}/currencies`).set(currenciesCache).catch(() => {});
  }
}

function applyTestGoldSeedOnce(session = loadAuthSession()) {
  const flagKey = getSeedFlagKey(session);
  try {
    if (localStorage.getItem(flagKey)) return;
    localStorage.setItem(flagKey, "1");
  } catch {}

  const next = {
    coins: (Number(currenciesCache.coins) || 0) + TEST_GOLD_SEED_AMOUNT,
    caps: Number(currenciesCache.caps) || 0,
  };
  saveCurrencies(next, session);
}

function grantCurrencyReward(goldDelta = 0, capsDelta = 0) {
  saveCurrencies({
    coins: (Number(currenciesCache.coins) || 0) + (Number(goldDelta) || 0),
    caps: (Number(currenciesCache.caps) || 0) + (Number(capsDelta) || 0),
  });
}

function incrementChestsOpenedStat(delta = 1) {
  const stats = loadStats();
  stats.chestsOpened = (Number(stats.chestsOpened) || 0) + (Number(delta) || 0);
  saveStats(stats);
}

function syncCardsCountStat(session = loadAuthSession()) {
  const stats = loadStats(session);
  const count = Array.isArray(cardsCache) ? cardsCache.length : 0;
  stats.cardsCollected = Math.max(Number(stats.cardsCollected) || 0, count);
  saveStats(stats);
}

function addChestToInventory(chestId) {
  const session = loadAuthSession();
  chestsCache[chestId] = (Number(chestsCache[chestId]) || 0) + 1;
  try {
    localStorage.setItem(getChestsStorageKeyForSession(session), JSON.stringify(chestsCache));
  } catch {}
  if (db && session && !session.guest && session.uid) {
    db.ref(`users/${session.uid}/chests/${chestId}`).set(chestsCache[chestId]).catch(() => {});
  }
  syncMedalsFromProgress(session);
}

function addCardToInventory(cardEntry) {
  const session = loadAuthSession();
  cardsCache.push(cardEntry);
  try {
    localStorage.setItem(getCardsStorageKeyForSession(session), JSON.stringify(cardsCache));
  } catch {}
  if (db && session && !session.guest && session.uid) {
    db.ref(`users/${session.uid}/cards`).set(cardsCache).catch(() => {});
  }
  syncCardsCountStat(session);
}

function createPriceButtonContent(amount, currencyType = "coins") {
  const fragment = document.createDocumentFragment();
  const img = document.createElement("img");
  img.src = currencyType === "caps" ? "gorras.png" : "oro.png";
  img.alt = "";
  img.className = "price-icon";

  const span = document.createElement("span");
  span.textContent = formatNum(amount);

  fragment.appendChild(span);
  fragment.appendChild(img);
  return fragment;
}

function createChestInfoPopover(chest) {
  const box = document.createElement("div");
  box.className = `chest-info-popover ${openChestInfoId === chest.id ? "" : "hidden"}`;

  const heading = document.createElement("p");
  heading.className = "chest-info-title";
  heading.textContent = "Probabilidades";
  box.appendChild(heading);

  (chest.infoSections || []).forEach(sec => {
    const secTitle = document.createElement("p");
    secTitle.className = "chest-info-section";
    secTitle.textContent = sec.label;
    box.appendChild(secTitle);

    const ul = document.createElement("ul");
    ul.className = "chest-info-list";
    (sec.items || []).forEach(item => {
      const li = document.createElement("li");
      li.textContent = item;
      ul.appendChild(li);
    });
    box.appendChild(ul);
  });

  return box;
}

async function claimDailyShopFreeBasicChest(chest) {
  const session = loadAuthSession();
  const today = getLocalDayKey();
  const currentLocal = loadDailyChestState(session);
  if (currentLocal.shopFreeClaimed) return;

  if (db && session && !session.guest && session.uid) {
    const ref = db.ref(`users/${session.uid}/dailyChests`);
    let claimed = false;
    await ref.transaction(curr => {
      const base = normalizeDailyChestState(curr, today);
      if (base.shopFreeClaimed) return base;
      claimed = true;
      return { ...base, shopFreeClaimed: true };
    });
    if (!claimed) {
      saveDailyChestState({ ...currentLocal, shopFreeClaimed: true }, session, false);
      renderShop();
      return;
    }
  }

  saveDailyChestState({ ...currentLocal, shopFreeClaimed: true }, session, false);
  addChestToInventory(chest.id);
  startChestOpeningScreen(chest, "shop");
}

async function claimSundayGoldChest(chest) {
  if (!isSundayLocal()) return;
  const session = loadAuthSession();
  const today = getLocalDayKey();
  const currentLocal = loadDailyChestState(session);
  if (currentLocal.sundayGoldClaimed) return;

  if (db && session && !session.guest && session.uid) {
    const ref = db.ref(`users/${session.uid}/dailyChests`);
    let claimed = false;
    await ref.transaction(curr => {
      const base = normalizeDailyChestState(curr, today);
      if (base.sundayGoldClaimed) return base;
      claimed = true;
      return { ...base, sundayGoldClaimed: true };
    });
    if (!claimed) {
      saveDailyChestState({ ...currentLocal, sundayGoldClaimed: true }, session, false);
      renderShop();
      return;
    }
  }

  saveDailyChestState({ ...currentLocal, sundayGoldClaimed: true }, session, false);
  addChestToInventory(chest.id);
  startChestOpeningScreen(chest, "shop");
}

function renderShop() {
  if (!shopChestsGridEl) return;
  shopChestsGridEl.innerHTML = "";
  const dailyState = loadDailyChestState();
  const isSunday = isSundayLocal();

  CHEST_CATALOG.forEach(chest => {
    const card = document.createElement("div");
    card.className = "chest-card";

    const imgWrap = document.createElement("div");
    imgWrap.className = "chest-image-wrap";

    const img = document.createElement("img");
    img.alt = chest.name;
    img.className = "chest-image";
    if (chest.id === "basico") {
      applyImageWithFallback(img, BASIC_CHEST_IMAGE_CANDIDATES);
    } else {
      img.src = chest.image;
    }

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = `chest-info-btn ${openChestInfoId === chest.id ? "is-open" : ""}`;
    infoBtn.textContent = "i";
    infoBtn.setAttribute("aria-label", `Ver probabilidades de ${chest.name}`);
    infoBtn.setAttribute("aria-expanded", String(openChestInfoId === chest.id));
    infoBtn.onclick = e => {
      e.stopPropagation();
      openChestInfoId = openChestInfoId === chest.id ? null : chest.id;
      renderShop();
    };

    imgWrap.appendChild(img);
    imgWrap.appendChild(infoBtn);

    const title = document.createElement("p");
    title.className = "chest-name";
    title.textContent = chest.name;

    const infoPopover = createChestInfoPopover(chest);

    const buttonsWrap = document.createElement("div");
    buttonsWrap.className = "chest-price-buttons";

    if (chest.freeDaily) {
      const freeBtn = document.createElement("button");
      freeBtn.type = "button";
      freeBtn.className = `btn-buy-green btn-claim-free ${dailyState.shopFreeClaimed ? "is-claimed" : ""}`;
      freeBtn.disabled = dailyState.shopFreeClaimed;
      freeBtn.textContent = dailyState.shopFreeClaimed ? "Reclamado" : "Reclamar";
      freeBtn.onclick = () => claimDailyShopFreeBasicChest(chest);
      buttonsWrap.appendChild(freeBtn);
    } else if (chest.sundayFree) {
      const sundayBtn = document.createElement("button");
      sundayBtn.type = "button";
      if (!isSunday) {
        sundayBtn.className = "btn-claim-grey";
        sundayBtn.disabled = true;
        sundayBtn.textContent = "¡Vuelve el domingo!";
      } else if (dailyState.sundayGoldClaimed) {
        sundayBtn.className = "btn-claim-free is-claimed";
        sundayBtn.disabled = true;
        sundayBtn.textContent = "Reclamado";
      } else {
        sundayBtn.className = "btn-buy-green btn-claim-free";
        sundayBtn.textContent = "Reclamar";
        sundayBtn.onclick = () => claimSundayGoldChest(chest);
      }
      buttonsWrap.appendChild(sundayBtn);
    } else if (chest.goldPrice !== null) {
      const goldBtn = document.createElement("button");
      goldBtn.type = "button";
      goldBtn.className = "btn-buy-green";
      goldBtn.appendChild(createPriceButtonContent(chest.goldPrice, "coins"));
      goldBtn.onclick = () => openBuyChestModal(chest);
      buttonsWrap.appendChild(goldBtn);
    }

    card.appendChild(imgWrap);
    card.appendChild(title);
    card.appendChild(infoPopover);
    card.appendChild(buttonsWrap);
    shopChestsGridEl.appendChild(card);
  });
}

function openBuyChestModal(chest) {
  if (!modalBuyChestEl || !buyChestOptionsEl || !buyChestErrorEl) return;
  pendingBuyChest = chest;
  buyChestErrorEl.classList.add("hidden");
  buyChestErrorEl.textContent = "";
  buyChestOptionsEl.innerHTML = "";

  buyChestTitleEl.textContent = chest.name;
  buyChestMessageEl.textContent = `Va a comprar el ${chest.name} ¿Confirma la compra?`;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-buy-green";
  btn.appendChild(createPriceButtonContent(chest.goldPrice, "coins"));
  btn.onclick = () => executeChestPurchase(chest);
  buyChestOptionsEl.appendChild(btn);

  modalBuyChestEl.classList.remove("hidden");
}

function pickWeighted(entries) {
  const r = Math.random() * 100;
  let acc = 0;
  for (const [value, weight] of entries) {
    acc += weight;
    if (r < acc) return value;
  }
  return entries[entries.length - 1][0];
}

function rollCardForChest(chestId) {
  const tables = {
    basico: [["<81", 80], ["82-84", 12], ["85-86", 6], ["+87", 2]],
    dorado: [["<82", 60], ["83-84", 24], ["85-86", 10], ["87-88", 5], ["+89", 1]],
    esmeralda: [["83-84", 80], ["85-86", 14], ["87-89", 5], ["+90", 1]],
    platino: [["85-86", 75], ["87-88", 13], ["89-90", 8], ["91+", 4]],
    rubi: [["87-88", 45], ["89-90", 40], ["91+", 15]],
    diamante: [["90+", 100]],
  };
  const rating = pickWeighted(tables[chestId] || [["<81", 100]]);
  return { type: "card", chestId, rating, obtainedAt: Date.now() };
}

function rollChestReward(chestId) {
  if (chestId === "basico") {
    const gold = pickWeighted([
      [6000, 35], [9000, 30], [18000, 20], [45000, 10], [120000, 5],
    ]);
    const caps = pickWeighted([
      [0, 10], [1, 30], [2, 35], [3, 20], [4, 5],
    ]);
    const bonusCard = Math.random() < 0.15 ? rollCardForChest("basico") : null;
    return { type: "resources", gold, caps, bonusCard };
  }

  if (chestId === "dorado") {
    const gold = pickWeighted([
      [8000, 25], [12000, 25], [18000, 22], [35000, 18], [80000, 7], [200000, 3],
    ]);
    const caps = pickWeighted([
      [2, 15], [3, 25], [4, 25], [5, 25], [10, 7], [15, 3],
    ]);
    const bonusCard = Math.random() < 0.5 ? rollCardForChest("dorado") : null;
    return { type: "resources", gold, caps, bonusCard };
  }

  const capsTables = {
    esmeralda: [[4.5, 15], [6, 50], [8, 20], [11.5, 10], [20, 5]],
    platino: [[8.5, 15], [10, 50], [12.5, 20], [16, 10], [25, 5]],
    rubi: [[16, 15], [20, 50], [25, 20], [28.5, 10], [40, 5]],
    diamante: [[100, 100]],
  };
  const caps = pickWeighted(capsTables[chestId] || [[0, 100]]);
  const card = rollCardForChest(chestId);
  return { type: "caps_and_card", gold: 0, caps, card };
}

function clearChestOpenTimers() {
  chestOpenTimers.forEach(id => clearTimeout(id));
  chestOpenTimers = [];
  if (chestIdleHintTimer !== null) {
    clearTimeout(chestIdleHintTimer);
    chestIdleHintTimer = null;
  }
}

function hideChestIdleHint() {
  if (chestIdleHintTimer !== null) {
    clearTimeout(chestIdleHintTimer);
    chestIdleHintTimer = null;
  }
  if (chestIdleHintEl) {
    chestIdleHintEl.classList.add("hidden");
  }
}

function spawnOpeningParticles(count = 24) {
  if (!chestOpeningParticlesEl) return;
  chestOpeningParticlesEl.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const dist = 60 + Math.random() * 75;
    const p = document.createElement("span");
    p.className = "chest-particle";
    p.style.setProperty("--tx", `${Math.cos(angle) * dist}px`);
    p.style.setProperty("--ty", `${Math.sin(angle) * dist}px`);
    chestOpeningParticlesEl.appendChild(p);
  }
}

function renderVisualResourceReward(reward) {
  if (!chestRewardDisplayEl) return;
  chestRewardDisplayEl.innerHTML = "";

  if (reward.gold > 0) {
    const goldRow = document.createElement("div");
    goldRow.className = "chest-reward-row";
    const goldText = document.createElement("span");
    goldText.textContent = `x${formatNum(reward.gold)}`;
    const goldIcon = document.createElement("img");
    goldIcon.src = "oro.png";
    goldIcon.alt = "oro";
    goldIcon.className = "chest-reward-icon";
    goldRow.appendChild(goldText);
    goldRow.appendChild(goldIcon);
    chestRewardDisplayEl.appendChild(goldRow);
  }

  if (reward.caps > 0) {
    const capsRow = document.createElement("div");
    capsRow.className = "chest-reward-row";
    const capsText = document.createElement("span");
    capsText.textContent = `x${formatNum(reward.caps)}`;
    const capsIcon = document.createElement("img");
    capsIcon.src = "gorras.png";
    capsIcon.alt = "gorras";
    capsIcon.className = "chest-reward-icon";
    capsRow.appendChild(capsText);
    capsRow.appendChild(capsIcon);
    chestRewardDisplayEl.appendChild(capsRow);
  }

  chestRewardDisplayEl.classList.remove("hidden");
}

function startChestOpeningScreen(chest, returnScreen = "shop") {
  clearChestOpenTimers();
  returnScreenAfterChest = returnScreen;
  activeOpeningChest = chest;
  chestTapCount = 0;
  chestOpeningStageState = "tapping";
  pendingChestReward = rollChestReward(chest.id);

  chestOpeningSceneEl.dataset.chest = chest.id;
  chestOpeningSceneEl.dataset.tap = "0";
  chestOpeningSceneEl.classList.remove("is-opened", "is-card-only");

  if (chestOpeningBgEl) chestOpeningBgEl.src = chest.bgImage || "fondo_cofre_basico.jpeg";
  if (chest.id === "basico") {
    applyImageWithFallback(chestOpeningImgEl, BASIC_CHEST_IMAGE_CANDIDATES);
  } else {
    chestOpeningImgEl.src = chest.image;
  }
  chestOpeningImgEl.alt = chest.name;
  chestOpeningImgEl.style.animation = "";
  chestOpeningParticlesEl.innerHTML = "";

  if (chestIdleHintEl) chestIdleHintEl.classList.add("hidden");
  if (chestRewardDisplayEl) {
    chestRewardDisplayEl.innerHTML = "";
    chestRewardDisplayEl.classList.add("hidden");
  }
  chestCardClaimHitEl.classList.add("hidden");

  showScreen("chestOpening");

  chestIdleHintTimer = window.setTimeout(() => {
    chestIdleHintTimer = null;
    if (
      activeOpeningChest &&
      chestOpeningStageState === "tapping" &&
      chestTapCount === 0 &&
      chestIdleHintEl
    ) {
      chestIdleHintEl.classList.remove("hidden");
    }
  }, CHEST_IDLE_HINT_DELAY_MS);
}

function claimChestRewardAndReturn() {
  clearChestOpenTimers();
  const targetScreen = returnScreenAfterChest || "shop";
  returnScreenAfterChest = "shop";

  if (!pendingChestReward) {
    activeOpeningChest = null;
    showScreen(targetScreen);
    return;
  }

  incrementChestsOpenedStat(1);

  if (pendingChestReward.type === "resources") {
    grantCurrencyReward(pendingChestReward.gold, pendingChestReward.caps);
    if (pendingChestReward.bonusCard) {
      addCardToInventory(pendingChestReward.bonusCard);
    }
  } else if (pendingChestReward.type === "caps_and_card") {
    grantCurrencyReward(0, pendingChestReward.caps);
    if (pendingChestReward.card) {
      addCardToInventory(pendingChestReward.card);
    }
  } else {
    addCardToInventory(pendingChestReward);
  }

  if (shopFeedbackEl) {
    shopFeedbackEl.textContent = "";
    shopFeedbackEl.classList.add("hidden");
  }

  pendingChestReward = null;
  activeOpeningChest = null;
  chestOpeningStageState = "tapping";
  showScreen(targetScreen);
}

function handleChestOpeningTap(e) {
  if (!activeOpeningChest) return;

  if (chestOpeningStageState === "claim_resources") {
    if (e && e.stopPropagation) e.stopPropagation();
    if (pendingChestReward && pendingChestReward.bonusCard) {
      chestRewardDisplayEl.innerHTML = "";
      chestRewardDisplayEl.classList.add("hidden");
      chestOpeningSceneEl.classList.add("is-card-only");
      chestCardClaimHitEl.classList.remove("hidden");
      chestOpeningStageState = "claim_card";
      return;
    }
    claimChestRewardAndReturn();
    return;
  }

  if (chestOpeningStageState === "claim_card") {
    if (e && e.stopPropagation) e.stopPropagation();
    claimChestRewardAndReturn();
    return;
  }

  if (chestOpeningStageState !== "tapping") return;

  hideChestIdleHint();
  chestTapCount += 1;
  chestOpeningSceneEl.dataset.tap = String(chestTapCount);

  chestOpeningImgEl.style.animation = "none";
  void chestOpeningImgEl.offsetWidth;
  chestOpeningImgEl.style.animation = "";

  if (chestTapCount < 3) {
    return;
  }

  chestOpeningStageState = "animating";
  chestOpeningSceneEl.classList.add("is-opened");
  spawnOpeningParticles(26);

  chestOpenTimers.push(
    window.setTimeout(() => {
      if (!pendingChestReward) return;

      if (pendingChestReward.type === "resources") {
        renderVisualResourceReward(pendingChestReward);
        chestOpeningStageState = "claim_resources";
      } else if (pendingChestReward.type === "caps_and_card") {
        renderVisualResourceReward(pendingChestReward);
        chestOpeningStageState = "claim_resources";
      } else {
        chestOpeningSceneEl.classList.add("is-card-only");
        chestCardClaimHitEl.classList.remove("hidden");
        chestOpeningStageState = "claim_card";
      }
    }, 520)
  );
}

if (chestOpeningSceneEl) {
  chestOpeningSceneEl.addEventListener("click", handleChestOpeningTap);
}

if (medalUnlockSceneEl) {
  medalUnlockSceneEl.addEventListener("click", handleMedalUnlockTap);
}

if (chestRewardDisplayEl) {
  chestRewardDisplayEl.addEventListener("click", e => {
    e.stopPropagation();
    if (chestOpeningStageState === "claim_resources") {
      handleChestOpeningTap(e);
    }
  });
}

if (chestCardClaimHitEl) {
  chestCardClaimHitEl.addEventListener("click", e => {
    e.stopPropagation();
    if (chestOpeningStageState === "claim_card") {
      claimChestRewardAndReturn();
    }
  });
}

function executeChestPurchase(chest) {
  const price = chest.goldPrice;
  const currentBalance = Number(currenciesCache.coins) || 0;

  if (currentBalance < price) {
    buyChestErrorEl.textContent = "No tienes suficiente oro para este cofre.";
    buyChestErrorEl.classList.remove("hidden");
    return;
  }

  saveCurrencies({
    coins: currentBalance - price,
    caps: Number(currenciesCache.caps) || 0,
  });
  addChestToInventory(chest.id);
  modalBuyChestEl.classList.add("hidden");
  pendingBuyChest = null;

  startChestOpeningScreen(chest, "shop");
}

if (btnCancelBuyChestEl) {
  btnCancelBuyChestEl.onclick = () => {
    modalBuyChestEl.classList.add("hidden");
    pendingBuyChest = null;
  };
}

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
  syncMedalsFromProgress(session, medalOptions);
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
  saveStats(stats);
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

  saveStats(stats);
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

  saveStats(stats);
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

function getPendingIncomingChallenges() {
  return Object.entries(duelChallengesCache || {}).filter(
    ([, ch]) => ch && !ch.accepted && !ch.roomCode
  );
}

function fitHomeUsernameFontSize() {
  if (!homeUsernameEl) return;
  const maxSize = 15;
  const minSize = 9;
  homeUsernameEl.style.fontSize = `${maxSize}px`;

  if (homeUsernameEl.clientWidth <= 0) return;

  let current = maxSize;
  while (current > minSize && homeUsernameEl.scrollWidth > homeUsernameEl.clientWidth) {
    current -= 0.5;
    homeUsernameEl.style.fontSize = `${current}px`;
  }
}

function updateUsernameUI() {
  const session = loadAuthSession();
  const name = getSavedUsername();
  if (!name) {
    homeUsernameEl.textContent = "";
    return;
  }
  const pendingCount =
    Object.keys(friendRequestsCache || {}).length +
    getPendingIncomingChallenges().length;
  const label = session?.guest ? `${name} (Invitado)` : name;
  homeUsernameEl.textContent = pendingCount > 0 ? `${label} · ${formatNum(pendingCount)}` : label;
  requestAnimationFrame(fitHomeUsernameFontSize);
}

window.addEventListener("resize", fitHomeUsernameFontSize);

// --- Sistema social y sincronización ---
function cleanupSocialSubscriptions() {
  if (friendsRef && friendsListener) friendsRef.off("value", friendsListener);
  if (friendRequestsRef && friendRequestsListener) friendRequestsRef.off("value", friendRequestsListener);
  if (duelChallengesRef && duelChallengesListener) duelChallengesRef.off("value", duelChallengesListener);
  if (currenciesRef && currenciesListener) currenciesRef.off("value", currenciesListener);
  if (statsRef && statsListener) statsRef.off("value", statsListener);
  if (dailyChestsRef && dailyChestsListener) dailyChestsRef.off("value", dailyChestsListener);
  if (rapperPassRef && rapperPassListener) rapperPassRef.off("value", rapperPassListener);
  if (medalsRef && medalsListener) medalsRef.off("value", medalsListener);
  friendsRef = null;
  friendsListener = null;
  friendRequestsRef = null;
  friendRequestsListener = null;
  duelChallengesRef = null;
  duelChallengesListener = null;
  currenciesRef = null;
  currenciesListener = null;
  statsRef = null;
  statsListener = null;
  dailyChestsRef = null;
  dailyChestsListener = null;
  rapperPassRef = null;
  rapperPassListener = null;
  medalsRef = null;
  medalsListener = null;
  socialUid = null;
  friendsCache = {};
  friendRequestsCache = {};
  duelChallengesCache = {};
  dailyChestsCache = { date: "", soloUnlocked: 0, shopFreeClaimed: false, sundayGoldClaimed: false };
  medalsCache = createEmptyMedalsState();
  openFriendMenuUid = null;
  openFriendFlashMenuUid = null;
  renderDropdownRequests();
  updateUsernameUI();
}

function setupSocialSubscriptions(session = loadAuthSession()) {
  currenciesCache = loadLocalCurrencies(session);
  chestsCache = loadLocalChests(session);
  cardsCache = loadLocalCards(session);
  medalsCache = loadLocalMedalsState(session);
  applyTestGoldSeedOnce(session);
  syncCardsCountStat(session);
  renderCurrencyBar();
  renderRapperPassWidget();

  if (!db || !session || session.guest || !session.uid) {
    cleanupSocialSubscriptions();
    return;
  }
  if (socialUid === session.uid && friendsRef) return;

  cleanupSocialSubscriptions();
  socialUid = session.uid;

  currenciesRef = db.ref(`users/${socialUid}/currencies`);
  currenciesListener = snap => {
    const val = snap.val();
    if (val && typeof val === "object") {
      currenciesCache = {
        coins: Math.max(0, Number(val.coins) || 0),
        caps: Math.max(0, Number(val.caps) || 0),
      };
      try {
        localStorage.setItem(getCurrenciesStorageKeyForSession(session), JSON.stringify(currenciesCache));
      } catch {}
      renderCurrencyBar();
    } else {
      db.ref(`users/${socialUid}/currencies`).set(currenciesCache).catch(() => {});
    }
  };
  currenciesRef.on("value", currenciesListener);

  statsRef = db.ref(`users/${socialUid}/stats`);
  statsListener = snap => {
    const cloudStats = snap.val();
    const localStats = loadStats(session);
    const merged = cloudStats ? mergeStats(localStats, cloudStats) : localStats;
    merged.cardsCollected = Math.max(merged.cardsCollected, Array.isArray(cardsCache) ? cardsCache.length : 0);
    merged.rapperPassCompleted = Math.max(merged.rapperPassCompleted, getRapperPassCompletedCount(session));
    try {
      localStorage.setItem(getStatsStorageKeyForSession(session), JSON.stringify(merged));
    } catch {}
    if (!cloudStats || JSON.stringify(cloudStats) !== JSON.stringify(merged)) {
      db.ref(`users/${socialUid}/stats`).set(merged).catch(() => {});
    }
    syncMedalsFromProgress(session);
    if (screens.stats && !screens.stats.classList.contains("hidden")) {
      renderStats();
    }
    if (screens.medals && !screens.medals.classList.contains("hidden")) {
      renderMedalsScreen();
    }
    if (screens.profile && !screens.profile.classList.contains("hidden")) {
      renderProfileScreen();
    }
  };
  statsRef.on("value", statsListener);

  rapperPassRef = db.ref(`users/${socialUid}/rapperPass`);
  rapperPassListener = snap => {
    const currentMonth = getLocalMonthKey();
    const cloudPass = snap.val();
    const localPass = loadRapperPassState(session);
    const merged = cloudPass
      ? mergeRapperPassStates(localPass, cloudPass, currentMonth)
      : normalizeRapperPassState(localPass, currentMonth);
    try {
      localStorage.setItem(getPassStorageKey(session), JSON.stringify(merged));
    } catch {}
    if (!cloudPass || cloudPass.month !== currentMonth || JSON.stringify(cloudPass) !== JSON.stringify(merged)) {
      db.ref(`users/${socialUid}/rapperPass`).set(merged).catch(() => {});
    }
    syncMedalsFromProgress(session);
    renderRapperPassWidget();
    if (screens.rapperPass && !screens.rapperPass.classList.contains("hidden")) {
      renderRapperPassScreen();
    }
  };
  rapperPassRef.on("value", rapperPassListener);

  medalsRef = db.ref(`users/${socialUid}/medals`);
  medalsListener = () => {
    if (screens.profile && !screens.profile.classList.contains("hidden")) {
      renderProfileScreen();
    }
  };
  medalsRef.on("value", medalsListener);

  dailyChestsRef = db.ref(`users/${socialUid}/dailyChests`);
  dailyChestsListener = snap => {
    const today = getLocalDayKey();
    const cloudVal = snap.val();
    const localVal = loadDailyChestState(session);
    const merged = cloudVal ? normalizeDailyChestState(cloudVal, today) : localVal;
    dailyChestsCache = merged;
    try {
      localStorage.setItem(getDailyChestsStorageKey(session), JSON.stringify(merged));
    } catch {}
    if (!cloudVal || cloudVal.date !== today) {
      db.ref(`users/${socialUid}/dailyChests`).set(merged).catch(() => {});
    }
    if (screens.home && !screens.home.classList.contains("hidden")) {
      renderDailySoloChestsWidget();
    }
    if (screens.shop && !screens.shop.classList.contains("hidden")) {
      renderShop();
    }
  };
  dailyChestsRef.on("value", dailyChestsListener);

  friendsRef = db.ref(`users/${socialUid}/friends`);
  friendsListener = snap => {
    friendsCache = snap.val() || {};
    if (!screens.friends.classList.contains("hidden")) {
      renderFriendsList();
    }
  };
  friendsRef.on("value", friendsListener);

  friendRequestsRef = db.ref(`users/${socialUid}/friendRequests`);
  friendRequestsListener = snap => {
    friendRequestsCache = snap.val() || {};
    renderDropdownRequests();
    updateUsernameUI();
  };
  friendRequestsRef.on("value", friendRequestsListener);

  duelChallengesRef = db.ref(`users/${socialUid}/duelChallenges`);
  duelChallengesListener = snap => {
    const raw = snap.val() || {};
    duelChallengesCache = raw;

    Object.entries(raw).forEach(([challengeId, ch]) => {
      if (!ch || !ch.accepted || !ch.roomCode) return;
      if (handledAcceptedChallenges.has(challengeId)) return;
      handledAcceptedChallenges.add(challengeId);

      clearHomeNotice();
      closeProfileDropdown();
      duelRole = "host";
      duelResultRecordedForMatch = false;
      discardPendingMatchState();
      clearPersistedQuestionTimer();
      subscribeToRoom(ch.roomCode);

      db.ref(`users/${socialUid}/duelChallenges/${challengeId}`).remove().catch(() => {});
    });

    renderDropdownRequests();
    updateUsernameUI();
  };
  duelChallengesRef.on("value", duelChallengesListener);
}

function renderDropdownRequests() {
  if (!dropdownRequestsContainerEl) return;
  dropdownRequestsContainerEl.innerHTML = "";

  const reqEntries = Object.entries(friendRequestsCache || {});
  const challengeEntries = getPendingIncomingChallenges();

  if (reqEntries.length === 0 && challengeEntries.length === 0) {
    return;
  }

  reqEntries.forEach(([fromUid, req]) => {
    const fromName = req?.fromUsername || fromUid;
    const item = document.createElement("div");
    item.className = "dropdown-request-item";

    const msg = document.createElement("p");
    msg.className = "dropdown-request-msg";
    msg.textContent = `¡${fromName} ha solicitado ser tu amigo!`;

    const actions = document.createElement("div");
    actions.className = "dropdown-request-actions";

    const btnReject = document.createElement("button");
    btnReject.type = "button";
    btnReject.className = "btn-mini-reject";
    btnReject.textContent = "Rechazar";
    btnReject.onclick = () => rejectFriendRequest(fromUid);

    const btnAccept = document.createElement("button");
    btnAccept.type = "button";
    btnAccept.className = "btn-mini-accept";
    btnAccept.textContent = "Aceptar";
    btnAccept.onclick = () => acceptFriendRequest(fromUid, fromName);

    actions.appendChild(btnReject);
    actions.appendChild(btnAccept);
    item.appendChild(msg);
    item.appendChild(actions);
    dropdownRequestsContainerEl.appendChild(item);
  });

  challengeEntries.forEach(([challengeId, ch]) => {
    const fromName = ch?.fromUsername || ch?.fromUid || "Un amigo";
    const modeLabel = DUEL_MODE_LABELS[ch?.mode] || ch?.mode || "Clásico";
    const countSuffix = ch?.mode === "flash" && ch?.questionsCount ? ` · ${formatNum(ch.questionsCount)}` : "";
    const item = document.createElement("div");
    item.className = "dropdown-request-item";

    const msg = document.createElement("p");
    msg.className = "dropdown-request-msg";
    msg.textContent = `¡${fromName} te ha retado a un duelo (${modeLabel}${countSuffix})!`;

    const actions = document.createElement("div");
    actions.className = "dropdown-request-actions";

    const btnReject = document.createElement("button");
    btnReject.type = "button";
    btnReject.className = "btn-mini-reject";
    btnReject.textContent = "Rechazar";
    btnReject.onclick = () => rejectDuelChallenge(challengeId);

    const btnAccept = document.createElement("button");
    btnAccept.type = "button";
    btnAccept.className = "btn-mini-accept";
    btnAccept.textContent = "Aceptar";
    btnAccept.onclick = () => acceptDuelChallenge(challengeId, ch);

    actions.appendChild(btnReject);
    actions.appendChild(btnAccept);
    item.appendChild(msg);
    item.appendChild(actions);
    dropdownRequestsContainerEl.appendChild(item);
  });
}

async function sendFriendRequestByUid(targetUidRaw, feedbackTargetEl = addFriendFeedbackEl) {
  const session = loadAuthSession();
  if (!db || !session || session.guest || !session.uid) {
    if (feedbackTargetEl) {
      feedbackTargetEl.textContent = "Inicia sesión con cuenta para usar amigos.";
      feedbackTargetEl.classList.remove("hidden");
    }
    return false;
  }

  const targetUid = normalizeUserId(targetUidRaw);
  if (!targetUid) return false;
  if (targetUid === session.uid) {
    if (feedbackTargetEl) {
      feedbackTargetEl.textContent = "No puedes enviarte solicitud a ti mismo.";
      feedbackTargetEl.classList.remove("hidden");
    }
    return false;
  }

  if (friendsCache && friendsCache[targetUid]) {
    if (feedbackTargetEl) {
      feedbackTargetEl.textContent = "Ya es tu amigo.";
      feedbackTargetEl.classList.remove("hidden");
    }
    return false;
  }

  const targetSnap = await db.ref(`users/${targetUid}`).once("value");
  if (!targetSnap.exists()) {
    if (feedbackTargetEl) {
      feedbackTargetEl.textContent = "No existe ningún jugador con ese ID.";
      feedbackTargetEl.classList.remove("hidden");
    }
    return false;
  }

  await db.ref(`users/${targetUid}/friendRequests/${session.uid}`).set({
    fromUid: session.uid,
    fromUsername: session.username,
    createdAt: Date.now(),
  });

  if (feedbackTargetEl) {
    feedbackTargetEl.textContent = "Solicitud de amistad enviada.";
    feedbackTargetEl.classList.remove("hidden");
  }
  return true;
}

async function acceptFriendRequest(fromUid, fromUsername) {
  const session = loadAuthSession();
  if (!db || !session || session.guest || !session.uid) return;
  const myUid = session.uid;
  const myUsername = session.username;

  await db.ref(`users/${myUid}/friends/${fromUid}`).set({
    uid: fromUid,
    username: fromUsername,
    since: Date.now(),
  });
  await db.ref(`users/${fromUid}/friends/${myUid}`).set({
    uid: myUid,
    username: myUsername,
    since: Date.now(),
  });
  await db.ref(`users/${myUid}/friendRequests/${fromUid}`).remove();
}

async function rejectFriendRequest(fromUid) {
  const session = loadAuthSession();
  if (!db || !session || session.guest || !session.uid) return;
  await db.ref(`users/${session.uid}/friendRequests/${fromUid}`).remove();
}

async function removeFriend(friendUid) {
  const session = loadAuthSession();
  if (!db || !session || session.guest || !session.uid) return;
  await db.ref(`users/${session.uid}/friends/${friendUid}`).remove();
  await db.ref(`users/${friendUid}/friends/${session.uid}`).remove();
  openFriendMenuUid = null;
  openFriendFlashMenuUid = null;
}

async function sendDuelChallenge(friendUid, mode, questionsCount = flashQuestionCount) {
  const session = loadAuthSession();
  if (!db || !session || session.guest || !session.uid) return;
  const challengeId = `${session.uid}_${Date.now()}`;
  const countToSend = mode === "flash" ? (Number(questionsCount) || 5) : null;

  await db.ref(`users/${friendUid}/duelChallenges/${challengeId}`).set({
    fromUid: session.uid,
    fromUsername: session.username,
    mode,
    questionsCount: countToSend,
    roomCode: null,
    accepted: false,
    createdAt: Date.now(),
  });

  openFriendMenuUid = null;
  openFriendFlashMenuUid = null;
  renderFriendsList();
  const suffix = countToSend ? ` (${formatNum(countToSend)} preguntas)` : "";
  showHomeNotice(`Reto (${DUEL_MODE_LABELS[mode] || mode}${suffix}) enviado.`);
}

async function acceptDuelChallenge(challengeId, challenge) {
  const session = loadAuthSession();
  if (!db || !session || session.guest || !session.uid || !challenge) return;
  if (challenge.fromUid && String(challenge.fromUid) === String(session.uid)) {
    await db.ref(`users/${session.uid}/duelChallenges/${challengeId}`).remove().catch(() => {});
    showHomeNotice("No puedes aceptar un reto de tu propia cuenta.");
    return;
  }

  const mode = challenge.mode || "clasico";
  const qCount = Number(challenge.questionsCount) || flashQuestionCount || 5;
  const code = generateRoomCode(6);

  const roomData = buildInitialRoomPayload(mode, challenge.fromUsername || "Rival", qCount);
  roomData.host.uid = challenge.fromUid || null;
  roomData.status = getIntroStatusForMode(mode);
  roomData.guest = { name: session.username, uid: session.uid, score: 0 };
  roomData.presence.host = { online: true, disconnectedAt: null, left: false };
  roomData.presence.guest = { online: true, disconnectedAt: null, left: false };

  await db.ref(`rooms/${code}`).set(roomData);
  await db.ref(`users/${session.uid}/duelChallenges/${challengeId}`).remove();

  if (challenge.fromUid) {
    await db.ref(`users/${challenge.fromUid}/duelChallenges/${challengeId}`).set({
      fromUid: session.uid,
      fromUsername: session.username,
      mode,
      questionsCount: qCount,
      roomCode: code,
      accepted: true,
      createdAt: Date.now(),
    });
  }

  clearHomeNotice();
  closeProfileDropdown();
  duelRole = "guest";
  duelResultRecordedForMatch = false;
  discardPendingMatchState();
  clearPersistedQuestionTimer();
  subscribeToRoom(code);
}

async function rejectDuelChallenge(challengeId) {
  const session = loadAuthSession();
  if (!db || !session || session.guest || !session.uid) return;
  await db.ref(`users/${session.uid}/duelChallenges/${challengeId}`).remove();
}

function renderFriendsList() {
  if (!friendsListEl) return;
  friendsListEl.innerHTML = "";

  const session = loadAuthSession();
  if (!session || session.guest || !session.uid) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Inicia sesión con cuenta para gestionar tus amigos.";
    friendsListEl.appendChild(empty);
    return;
  }

  const entries = Object.entries(friendsCache || {});
  if (entries.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Aún no tienes amigos añadidos.";
    friendsListEl.appendChild(empty);
    return;
  }

  entries.forEach(([uid, friend]) => {
    const row = document.createElement("div");
    row.className = "friend-row";

    const main = document.createElement("div");
    main.className = "friend-row-main";

    const nameEl = document.createElement("span");
    nameEl.className = "friend-name";
    nameEl.textContent = friend?.username || uid;

    const btnDots = document.createElement("button");
    btnDots.type = "button";
    btnDots.className = "friend-dots-btn";
    btnDots.textContent = "⋮";
    btnDots.setAttribute("aria-label", "Opciones de amigo");

    const menu = document.createElement("div");
    menu.className = `friend-menu ${openFriendMenuUid === uid ? "" : "hidden"}`;

    const btnDuel = document.createElement("button");
    btnDuel.type = "button";
    btnDuel.className = "friend-menu-item";
    btnDuel.textContent = "Retar a un duelo";

    const subMenu = document.createElement("div");
    subMenu.className = "friend-duel-submenu hidden";

    const flashCountSubMenu = document.createElement("div");
    flashCountSubMenu.className = `friend-flash-submenu ${openFriendFlashMenuUid === uid ? "" : "hidden"}`;

    [5, 10, 15].forEach(count => {
      const btnCount = document.createElement("button");
      btnCount.type = "button";
      btnCount.className = "friend-menu-subitem";
      btnCount.textContent = `${formatNum(count)} preg.`;
      btnCount.onclick = () => {
        flashQuestionCount = count;
        sendDuelChallenge(uid, "flash", count);
      };
      flashCountSubMenu.appendChild(btnCount);
    });

    [
      ["clasico", "Clásico"],
      ["flash", "Flash"],
      ["tanda", "Tanda"],
    ].forEach(([modeKey, modeLabel]) => {
      const btnMode = document.createElement("button");
      btnMode.type = "button";
      btnMode.className = "friend-menu-subitem";
      btnMode.textContent = modeLabel;
      btnMode.onclick = () => {
        if (modeKey === "flash") {
          openFriendFlashMenuUid = openFriendFlashMenuUid === uid ? null : uid;
          flashCountSubMenu.classList.toggle("hidden", openFriendFlashMenuUid !== uid);
          return;
        }
        openFriendFlashMenuUid = null;
        flashCountSubMenu.classList.add("hidden");
        sendDuelChallenge(uid, modeKey);
      };
      subMenu.appendChild(btnMode);
    });

    btnDuel.onclick = () => {
      const willOpen = subMenu.classList.contains("hidden");
      subMenu.classList.toggle("hidden", !willOpen);
      if (!willOpen) {
        openFriendFlashMenuUid = null;
        flashCountSubMenu.classList.add("hidden");
      }
    };

    const btnRemove = document.createElement("button");
    btnRemove.type = "button";
    btnRemove.className = "friend-menu-item danger";
    btnRemove.textContent = "Eliminar amigo";
    btnRemove.onclick = () => removeFriend(uid);

    menu.appendChild(btnDuel);
    menu.appendChild(subMenu);
    menu.appendChild(flashCountSubMenu);
    menu.appendChild(btnRemove);

    btnDots.onclick = () => {
      const isSame = openFriendMenuUid === uid;
      openFriendMenuUid = isSame ? null : uid;
      if (isSame) openFriendFlashMenuUid = null;
      renderFriendsList();
    };

    main.appendChild(nameEl);
    main.appendChild(btnDots);
    row.appendChild(main);
    row.appendChild(menu);
    friendsListEl.appendChild(row);
  });
}

function renderProfileMedalsGrid(session = loadAuthSession()) {
  if (!profileMedalsListEl) return;
  profileMedalsListEl.innerHTML = "";

  const stats = loadStats(session);
  const metrics = getMedalMetricValues(stats, session);
  const unlockedItems = [];

  MEDAL_CATEGORIES.forEach(cat => {
    const prog = computeMedalProgressForCategory(cat.key, metrics[cat.key] || 0);
    if (prog.currentTier) {
      unlockedItems.push({ cat, tier: prog.currentTier });
    }
  });

  if (unlockedItems.length === 0) {
    profileMedalsListEl.innerHTML = '<p class="muted">Aún no tienes medallas.</p>';
    return;
  }

  unlockedItems.forEach(({ cat, tier }) => {
    const item = document.createElement("div");
    item.className = "profile-medal-item";

    const img = document.createElement("img");
    img.src = tier.image;
    img.alt = `Medalla ${tier.label} · ${cat.title}`;
    img.className = "profile-medal-img";

    const label = document.createElement("span");
    label.className = "profile-medal-label";
    label.textContent = cat.title;

    item.append(img, label);
    profileMedalsListEl.appendChild(item);
  });
}

async function renderProfileScreen() {
  const session = loadAuthSession();
  const name = getSavedUsername() || "Usuario";
  profileUsernameEl.textContent = name;

  if (!session || session.guest || !session.uid) {
    profileUidEl.textContent = "ID: Invitado";
    profileJoinedEl.textContent = "Sesión local sin fecha de registro";
    renderProfileMedalsGrid(session);
    return;
  }

  profileUidEl.textContent = `ID: ${session.uid}`;
  profileJoinedEl.textContent = "Se unió el --/--/----";
  renderProfileMedalsGrid(session);

  if (db) {
    try {
      const snap = await db.ref(`users/${session.uid}`).once("value");
      const data = snap.val() || {};
      if (data.username) profileUsernameEl.textContent = data.username;
      profileJoinedEl.textContent = `Se unió el ${formatDateEs(data.createdAt)}`;
      renderProfileMedalsGrid(session);
    } catch {
      renderProfileMedalsGrid(session);
    }
  }
}

function closeModals() {
  modalChangeName.classList.add("hidden");
  modalDeleteAccount.classList.add("hidden");
  if (modalBuyChestEl) modalBuyChestEl.classList.add("hidden");
  if (exitConfirmModalEl) exitConfirmModalEl.classList.add("hidden");
  pendingExitAction = null;
  pendingBuyChest = null;
  closeProfileDropdown();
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
  tandaAdvancingShot = null;
}

function clearIntroTimer() {
  if (introAutoStartTimeout !== null) {
    clearTimeout(introAutoStartTimeout);
    introAutoStartTimeout = null;
  }
  if (flashCountdownTimers.length > 0) {
    flashCountdownTimers.forEach(id => clearTimeout(id));
    flashCountdownTimers = [];
  }
}

function clearRematchTimer() {
  if (rematchAcceptedTimeout !== null) {
    clearTimeout(rematchAcceptedTimeout);
    rematchAcceptedTimeout = null;
  }
}

function clearQuestionTimer() {
  if (questionTimerInterval !== null) {
    window.clearInterval(questionTimerInterval);
    questionTimerInterval = null;
  }
}

function startQuestionTimer(normDiff, onExpire, persistKey = null) {
  clearQuestionTimer();

  const initialSeconds = DIFFICULTY_TIME_LIMITS[normDiff] ?? 20;
  let deadlineMs = persistKey ? loadPersistedQuestionTimer(persistKey) : null;

  if (!deadlineMs) {
    deadlineMs = Date.now() + initialSeconds * 1000;
    if (persistKey) savePersistedQuestionTimer(persistKey, deadlineMs);
  }

  const updateTick = () => {
    const remainingMs = deadlineMs - Date.now();
    const timeLeft = Math.ceil(remainingMs / 1000);

    if (timeLeft <= 0) {
      clearQuestionTimer();
      qTimerEl.textContent = "¡Se acabó el tiempo!";
      qTimerEl.classList.add("time-up");
      onExpire();
      return false;
    }

    qTimerEl.classList.remove("time-up");
    qTimerEl.textContent = formatNum(timeLeft);
    return true;
  };

  if (!updateTick()) return;
  questionTimerInterval = window.setInterval(updateTick, 250);
}

function cleanupDuelSubscription() {
  clearIntroTimer();
  clearRematchTimer();
  hideSuddenDeathNotice();
  if (roomRef && roomListener) {
    roomRef.off("value", roomListener);
  }
  if (connectedRef && connectedListener) {
    connectedRef.off("value", connectedListener);
  }
  if (offsetRef && offsetListener) {
    offsetRef.off("value", offsetListener);
  }
  if (disconnectCheckInterval !== null) {
    clearInterval(disconnectCheckInterval);
    disconnectCheckInterval = null;
  }
  roomRef = null;
  roomListener = null;
  connectedRef = null;
  connectedListener = null;
  offsetRef = null;
  offsetListener = null;
  lastRenderedDuelKey = null;
  pendingClasicoKey = null;
  flashIntroStartedKey = null;
  rematchAcceptedKey = null;
  latestRoomSnapshot = null;
  duelResultRecordedForMatch = false;
  roundTransitionKey = null;
  rematchInProgress = false;
  shownSuddenDeathCycle = null;
  tandaAdvancingShot = null;
}

function resetDuelSession(clearStorage = true) {
  isIntentionalDuelExit = true;
  const activeRoomRef = roomRef;
  const activeRole = duelRole;
  const wasFinished = latestRoomSnapshot?.status === "finished";

  if (activeRoomRef && activeRole && clearStorage) {
    const updates = {
      [`presence/${activeRole}`]: {
        online: false,
        disconnectedAt: getEstimatedServerNow(),
        left: true,
      },
    };
    if (wasFinished) {
      updates.rematchDeclinedBy = activeRole;
    }
    activeRoomRef.update(updates).catch(() => {});
  }

  cleanupDuelSubscription();
  if (clearStorage) clearDuelSession();
  duelRole = null;
  currentRoomCode = null;
  duelScoreboardEl.classList.add("hidden");
  duelRoundInfoEl.classList.add("hidden");
  roomWaitingBox.classList.add("hidden");
  btnQuitEl.classList.remove("hidden");
}

function showScreen(name) {
  clearNextTimer();
  clearQuestionTimer();
  closeModals();
  if (stageShellEl) {
    stageShellEl.classList.toggle("is-chest-fullscreen", name === "chestOpening" || name === "medalUnlock");
  }
  Object.values(screens).forEach(el => {
    if (el) el.classList.add("hidden");
  });
  if (screens[name]) screens[name].classList.remove("hidden");
  syncCurrencyBarVisibility(name);

  if (name === "home") {
    updateUsernameUI();
    renderDailySoloChestsWidget();
    renderRapperPassWidget();
    if (startNextMedalUnlockFromQueue()) {
      return;
    }
    if (autoOpenBasicChestOnHome) {
      autoOpenBasicChestOnHome = false;
      const basicChest = CHEST_CATALOG.find(c => c.id === "basico");
      if (basicChest) {
        startChestOpeningScreen(basicChest, "home");
        return;
      }
    }
  }

  if (name === "medals") {
    syncMedalsFromProgress();
    renderMedalsScreen();
  }

  if (name === "rapperPass") {
    renderRapperPassScreen();
  }

  if (name === "onboarding") {
    syncAuthUI("login");
  }

  if (name === "shop") {
    openChestInfoId = null;
    if (shopFeedbackEl) {
      shopFeedbackEl.textContent = "";
      shopFeedbackEl.classList.add("hidden");
    }
    renderCurrencyBar();
    renderShop();
  }

  if (name === "profile") {
    renderProfileScreen();
  }

  if (name === "friends") {
    openFriendMenuUid = null;
    openFriendFlashMenuUid = null;
    addFriendPanelEl.classList.add("hidden");
    addFriendFeedbackEl.classList.add("hidden");
    inputAddFriendIdEl.value = "";
    btnSendFriendRequestEl.disabled = true;
    renderFriendsList();
  }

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

async function showResults() {
  const total = sessionQuestions.length;
  const percent = total > 0 ? (correctCount / total) * 100 : 0;

  soloResultsActionsEl.classList.remove("hidden");
  duelResultsActionsEl.classList.add("hidden");
  btnQuitEl.classList.remove("hidden");

  document.getElementById("result-message").textContent = getResultMessage(percent);
  document.getElementById("result-score").textContent = `Respuestas correctas: ${formatNum(correctCount)}/${formatNum(total)}`;

  const session = loadAuthSession();
  syncMedalsFromProgress(session, { queueUnlocks: false });
  const rewards = commitPendingMatchRewards(`solo-${Date.now()}-${total}-${correctCount}`, false, "solo");
  syncMedalsFromProgress(session, { queueUnlocks: true });

  // Recompensa diaria sincronizada: 1 cofre básico por partida individual completada (hasta 4/día)
  const today = getLocalDayKey();
  const currentLocal = loadDailyChestState(session);
  let unlockedNow = false;

  if (db && session && !session.guest && session.uid) {
    const ref = db.ref(`users/${session.uid}/dailyChests`);
    let finalState = currentLocal;
    await ref.transaction(curr => {
      const base = normalizeDailyChestState(curr, today);
      if (base.soloUnlocked < DAILY_SOLO_CHEST_LIMIT) {
        unlockedNow = true;
        finalState = { ...base, soloUnlocked: base.soloUnlocked + 1 };
        return finalState;
      }
      finalState = base;
      return base;
    });
    saveDailyChestState(finalState, session, false);
  } else if (currentLocal.soloUnlocked < DAILY_SOLO_CHEST_LIMIT) {
    unlockedNow = true;
    saveDailyChestState({ ...currentLocal, soloUnlocked: currentLocal.soloUnlocked + 1 }, session, false);
  }

  if (unlockedNow) {
    addChestToInventory("basico");
    autoOpenBasicChestOnHome = true;
  }

  showScreen("results");
  renderMatchRewardsBox(rewards.gold, rewards.caps);
}

function bootApp() {
  validateSetup();
  updateUsernameUI();

  const session = loadAuthSession();
  if (!session || !session.username) {
    syncCurrencyBarVisibility("onboarding");
    showScreen("onboarding");
    return;
  }

  setupSocialSubscriptions(session);

  const savedDuel = loadDuelSession();
  if (savedDuel && db) {
    duelRole = savedDuel.role;
    subscribeToRoom(savedDuel.code, true);
  } else {
    showScreen("home");
  }
}

fetch("preguntas.json")
  .then(r => r.json())
  .then(data => { allQuestions = Array.isArray(data) ? data : []; })
  .catch(() => { allQuestions = []; })
  .finally(() => { bootApp(); });

// --- Menú desplegable de perfil en Inicio ---
homeUsernameEl.onclick = e => {
  e.stopPropagation();
  toggleProfileDropdown();
};

document.addEventListener("click", e => {
  if (
    profileDropdownEl &&
    !profileDropdownEl.classList.contains("hidden") &&
    !profileDropdownEl.contains(e.target) &&
    e.target !== homeUsernameEl
  ) {
    closeProfileDropdown();
  }
  if (openChestInfoId && !e.target.closest(".chest-card")) {
    openChestInfoId = null;
    if (screens.shop && !screens.shop.classList.contains("hidden")) {
      renderShop();
    }
  }
});

btnMenuProfileEl.onclick = () => {
  closeProfileDropdown();
  showScreen("profile");
};

btnMenuFriendsEl.onclick = () => {
  closeProfileDropdown();
  showScreen("friends");
};

document.getElementById("btn-profile-back").onclick = () => showScreen("home");
document.getElementById("btn-friends-back").onclick = () => showScreen("home");

btnToggleAddFriendEl.onclick = () => {
  addFriendPanelEl.classList.toggle("hidden");
  addFriendFeedbackEl.classList.add("hidden");
  if (!addFriendPanelEl.classList.contains("hidden")) {
    inputAddFriendIdEl.focus();
  }
};

inputAddFriendIdEl.addEventListener("input", () => {
  const cleaned = normalizeUserId(inputAddFriendIdEl.value);
  inputAddFriendIdEl.value = cleaned;
  btnSendFriendRequestEl.disabled = cleaned.length < 4;
  addFriendFeedbackEl.classList.add("hidden");
});

btnSendFriendRequestEl.onclick = async () => {
  const targetUid = normalizeUserId(inputAddFriendIdEl.value);
  if (!targetUid) return;
  btnSendFriendRequestEl.disabled = true;
  const ok = await sendFriendRequestByUid(targetUid, addFriendFeedbackEl);
  if (ok) inputAddFriendIdEl.value = "";
  btnSendFriendRequestEl.disabled = normalizeUserId(inputAddFriendIdEl.value).length < 4;
};

// --- Auth ---
inputAuthUsername.addEventListener("input", () => {
  const u = inputAuthUsername.value.trim();
  const p = inputAuthPassword.value;
  const ok = u.length >= 4 && p.length >= 4;
  btnAuthSubmit.disabled = !ok;
  btnRegisterConfirm.disabled = !ok;
  setAuthError("");
});

inputAuthPassword.addEventListener("input", () => {
  const u = inputAuthUsername.value.trim();
  const p = inputAuthPassword.value;
  const ok = u.length >= 4 && p.length >= 4;
  btnAuthSubmit.disabled = !ok;
  btnRegisterConfirm.disabled = !ok;
  setAuthError("");
});

btnAuthRegisterMode.onclick = () => syncAuthUI("register");
btnAuthBackToLogin.onclick = () => syncAuthUI("login");
btnAuthGuestMode.onclick = () => {
  inputInitialUsername.value = localStorage.getItem(USERNAME_STORAGE_KEY) || "";
  syncAuthUI("guest");
};
btnGuestBackToLogin.onclick = () => syncAuthUI("login");

inputInitialUsername.addEventListener("input", () => {
  btnConfirmInitialUsername.disabled = inputInitialUsername.value.trim().length === 0;
});

btnConfirmInitialUsername.onclick = () => {
  const name = inputInitialUsername.value.trim();
  if (!name) return;
  const guestSession = { uid: null, username: name, guest: true };
  saveAuthSession(guestSession);
  localStorage.setItem(USERNAME_STORAGE_KEY, name);
  const guestKey = getStatsStorageKeyForSession(guestSession);
  if (!localStorage.getItem(guestKey)) {
    localStorage.setItem(guestKey, JSON.stringify(createEmptyStats()));
  }
  cleanupSocialSubscriptions();
  currenciesCache = loadLocalCurrencies(guestSession);
  chestsCache = loadLocalChests(guestSession);
  cardsCache = loadLocalCards(guestSession);
  medalsCache = loadLocalMedalsState(guestSession);
  applyTestGoldSeedOnce(guestSession);
  syncCardsCountStat(guestSession);
  renderCurrencyBar();
  renderRapperPassWidget();
  inputInitialUsername.value = "";
  updateUsernameUI();
  showScreen("home");
};

btnAuthSubmit.onclick = async () => {
  if (!db) {
    setAuthError("Firebase no está inicializado.");
    return;
  }
  const username = inputAuthUsername.value.trim();
  const password = inputAuthPassword.value;
  if (username.length < 4 || password.length < 4) {
    setAuthError("Usuario y contraseña deben tener al menos 4 caracteres.");
    return;
  }

  btnAuthSubmit.disabled = true;
  setAuthError("");

  try {
    const key = normalizeUsernameKey(username);
    const snap = await db.ref(`accounts/${key}`).once("value");
    const account = snap.val();
    if (!account || !account.uid) {
      setAuthError("No existe ninguna cuenta con ese usuario.");
      btnAuthSubmit.disabled = false;
      return;
    }

    const hash = await hashPassword(password);
    if (account.passwordHash !== hash) {
      setAuthError("Contraseña incorrecta.");
      btnAuthSubmit.disabled = false;
      return;
    }

    const userSnap = await db.ref(`users/${account.uid}`).once("value");
    const userData = userSnap.val() || {};
    const displayUsername = userData.username || username;

    const userSession = { uid: account.uid, username: displayUsername, guest: false };
    saveAuthSession(userSession);
    localStorage.setItem(USERNAME_STORAGE_KEY, displayUsername);

    if (Array.isArray(userData.cards)) {
      cardsCache = userData.cards;
      localStorage.setItem(getCardsStorageKeyForSession(userSession), JSON.stringify(cardsCache));
    }

    const currentMonth = getLocalMonthKey();
    const localPass = loadRapperPassState(userSession);
    const mergedPass = userData.rapperPass
      ? mergeRapperPassStates(localPass, userData.rapperPass, currentMonth)
      : normalizeRapperPassState(localPass, currentMonth);
    localStorage.setItem(getPassStorageKey(userSession), JSON.stringify(mergedPass));
    db.ref(`users/${account.uid}/rapperPass`).set(mergedPass).catch(() => {});

    const localStats = loadStats(userSession);
    const mergedStats = userData.stats ? mergeStats(localStats, userData.stats) : localStats;
    mergedStats.cardsCollected = Math.max(mergedStats.cardsCollected, cardsCache.length);
    mergedStats.rapperPassCompleted = Math.max(mergedStats.rapperPassCompleted, getRapperPassCompletedCount(userSession));
    localStorage.setItem(getStatsStorageKeyForSession(userSession), JSON.stringify(mergedStats));
    db.ref(`users/${account.uid}/stats`).set(mergedStats).catch(() => {});

    const today = getLocalDayKey();
    const localDaily = loadDailyChestState(userSession);
    const mergedDaily = userData.dailyChests
      ? mergeDailyChestStates(localDaily, userData.dailyChests, today)
      : localDaily;
    dailyChestsCache = mergedDaily;
    localStorage.setItem(getDailyChestsStorageKey(userSession), JSON.stringify(mergedDaily));
    db.ref(`users/${account.uid}/dailyChests`).set(mergedDaily).catch(() => {});

    if (userData.currencies && typeof userData.currencies === "object") {
      currenciesCache = {
        coins: Math.max(0, Number(userData.currencies.coins) || 0),
        caps: Math.max(0, Number(userData.currencies.caps) || 0),
      };
      localStorage.setItem(getCurrenciesStorageKeyForSession(userSession), JSON.stringify(currenciesCache));
    }

    if (userData.chests && typeof userData.chests === "object") {
      chestsCache = userData.chests;
      localStorage.setItem(getChestsStorageKeyForSession(userSession), JSON.stringify(chestsCache));
    }

    syncMedalsFromProgress(userSession);
    setupSocialSubscriptions(userSession);
    inputAuthPassword.value = "";
    updateUsernameUI();
    showScreen("home");
  } catch {
    setAuthError("Error al iniciar sesión. Revisa tu conexión.");
    btnAuthSubmit.disabled = false;
  }
};

btnRegisterConfirm.onclick = async () => {
  if (!db) {
    setAuthError("Firebase no está inicializado.");
    return;
  }
  const username = inputAuthUsername.value.trim();
  const password = inputAuthPassword.value;
  if (username.length < 4 || password.length < 4) {
    setAuthError("Usuario y contraseña deben tener al menos 4 caracteres.");
    return;
  }

  btnRegisterConfirm.disabled = true;
  setAuthError("");

  try {
    const key = normalizeUsernameKey(username);
    const accRef = db.ref(`accounts/${key}`);
    const existing = await accRef.once("value");
    if (existing.exists()) {
      setAuthError("Ese nombre de usuario ya está en uso.");
      btnRegisterConfirm.disabled = false;
      return;
    }

    const uid = generateImmutableUserId();
    const passwordHash = await hashPassword(password);
    const freshStats = createEmptyStats();
    const freshPass = { month: getLocalMonthKey(), answered: 0, claimedLevels: [], completedMonths: [] };
    const freshCurrencies = { coins: TEST_GOLD_SEED_AMOUNT, caps: 0 };
    const freshDaily = { date: getLocalDayKey(), soloUnlocked: 0, shopFreeClaimed: false, sundayGoldClaimed: false };

    await accRef.set({
      uid,
      username,
      passwordHash,
      createdAt: Date.now(),
    });

    await db.ref(`users/${uid}`).set({
      uid,
      username,
      createdAt: Date.now(),
      stats: freshStats,
      rapperPass: freshPass,
      dailyChests: freshDaily,
      currencies: freshCurrencies,
      chests: {},
      cards: [],
      medals: [],
    });

    const userSession = { uid, username, guest: false };
    saveAuthSession(userSession);
    localStorage.setItem(USERNAME_STORAGE_KEY, username);
    localStorage.setItem(getStatsStorageKeyForSession(userSession), JSON.stringify(freshStats));
    localStorage.setItem(getPassStorageKey(userSession), JSON.stringify(freshPass));
    localStorage.setItem(getDailyChestsStorageKey(userSession), JSON.stringify(freshDaily));
    localStorage.setItem(getCurrenciesStorageKeyForSession(userSession), JSON.stringify(freshCurrencies));
    try {
      localStorage.setItem(getSeedFlagKey(userSession), "1");
    } catch {}
    dailyChestsCache = freshDaily;
    currenciesCache = freshCurrencies;
    chestsCache = {};
    cardsCache = [];
    medalsCache = createEmptyMedalsState();
    setupSocialSubscriptions(userSession);
    inputAuthPassword.value = "";
    updateUsernameUI();
    showScreen("home");
  } catch {
    setAuthError("No se pudo crear la cuenta. Revisa tu conexión.");
    btnRegisterConfirm.disabled = false;
  }
};

// Navegación principal
document.getElementById("btn-go-setup").onclick = () => { clearHomeNotice(); showScreen("setup"); };
document.getElementById("btn-go-1v1").onclick = () => {
  clearHomeNotice();
  joinErrorText.classList.add("hidden");
  inputJoinCode.value = "";
  btnJoinRoom.disabled = true;
  showScreen("duelLobby");
};
document.getElementById("btn-1v1-back").onclick = () => {
  discardPendingMatchState();
  resetDuelSession(true);
  showScreen("home");
};
document.getElementById("btn-go-medals")?.addEventListener("click", () => {
  clearHomeNotice();
  showScreen("medals");
});
document.getElementById("btn-medals-back")?.addEventListener("click", () => showScreen("home"));
document.getElementById("btn-go-stats").onclick = () => { clearHomeNotice(); showScreen("stats"); };
document.getElementById("btn-stats-back").onclick = () => showScreen("home");
document.getElementById("btn-go-shop").onclick = () => {
  clearHomeNotice();
  if (shopFeedbackEl) shopFeedbackEl.classList.add("hidden");
  showScreen("shop");
};
document.getElementById("btn-shop-back").onclick = () => showScreen("home");
document.getElementById("btn-go-settings").onclick = () => { clearHomeNotice(); showScreen("settings"); };
document.getElementById("btn-settings-back").onclick = () => showScreen("home");
document.getElementById("btn-back-home").onclick = () => showScreen("home");

btnQuitEl.onclick = () => {
  const isInActiveSoloGame = !duelRole && screens.game && !screens.game.classList.contains("hidden");
  if (isInActiveSoloGame && pendingMatchState.active && !pendingMatchState.committed) {
    openExitConfirmModal(() => {
      resetDuelSession(true);
      showScreen("home");
    });
    return;
  }
  discardPendingMatchState();
  resetDuelSession(true);
  showScreen("home");
};

document.getElementById("btn-results-home").onclick = () => {
  discardPendingMatchState();
  resetDuelSession(true);
  showScreen("home");
};

if (btnRoundHomeEl) {
  btnRoundHomeEl.onclick = () => {
    openExitConfirmModal(() => {
      resetDuelSession(true);
      showScreen("home");
    });
  };
}

btnDuelHomeEl.onclick = () => {
  discardPendingMatchState();
  resetDuelSession(true);
  showScreen("home");
};

btnDuelAddFriendEl.onclick = async () => {
  if (!latestRoomSnapshot || !duelRole) return;
  const rivalRole = duelRole === "host" ? "guest" : "host";
  const rivalUid = latestRoomSnapshot[rivalRole]?.uid;
  if (!rivalUid) {
    if (duelRematchStatusEl) {
      duelRematchStatusEl.textContent = "El rival es invitado o no tiene ID de cuenta.";
      duelRematchStatusEl.classList.remove("hidden");
    }
    return;
  }
  btnDuelAddFriendEl.disabled = true;
  await sendFriendRequestByUid(rivalUid, duelRematchStatusEl);
  btnDuelAddFriendEl.disabled = false;
};

btnDuelRematchEl.onclick = () => {
  if (!roomRef || !duelRole || !latestRoomSnapshot || rematchInProgress) return;
  if (latestRoomSnapshot.rematchDeclinedBy) return;

  rematchInProgress = true;
  btnDuelRematchEl.disabled = true;
  if (duelRematchStatusEl) {
    duelRematchStatusEl.textContent = "Esperando al otro jugador...";
    duelRematchStatusEl.classList.remove("hidden");
  }

  roomRef.child(`rematchReady/${duelRole}`).set(true).catch(() => {
    rematchInProgress = false;
    btnDuelRematchEl.disabled = false;
  });
};

// Configuración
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

document.getElementById("btn-logout").onclick = () => {
  const session = loadAuthSession();
  discardPendingMatchState();
  resetDuelSession(true);
  cleanupSocialSubscriptions();
  localStorage.removeItem(getStatsStorageKeyForSession(session));
  localStorage.removeItem(getPassStorageKey(session));
  localStorage.removeItem(getMedalsStorageKey(session));
  localStorage.removeItem(STATS_STORAGE_KEY);
  localStorage.removeItem(USERNAME_STORAGE_KEY);
  clearAuthSession();
  inputAuthUsername.value = "";
  inputAuthPassword.value = "";
  updateUsernameUI();
  renderRapperPassWidget();
  showScreen("onboarding");
};

document.getElementById("btn-open-delete-account").onclick = () => {
  modalDeleteAccount.classList.remove("hidden");
};

btnCancelDeleteAccount.onclick = () => {
  modalDeleteAccount.classList.add("hidden");
};

btnConfirmDeleteAccount.onclick = () => {
  deleteAccountData();
  discardPendingMatchState();
  resetDuelSession(true);
  inputAuthUsername.value = "";
  inputAuthPassword.value = "";
  inputInitialUsername.value = "";
  showScreen("onboarding");
};

// --- Selector de modos de Duelo ---
function syncDuelModeUI() {
  duelModeOptions.forEach(opt => {
    const input = opt.querySelector('input[name="duel-mode"]');
    const isSelected = input && input.value === selectedDuelMode;
    opt.classList.toggle("is-selected", Boolean(isSelected));
    if (input) input.checked = Boolean(isSelected);
  });
  flashCountBox.classList.toggle("hidden", selectedDuelMode !== "flash");
}

duelModeInputs.forEach(input => {
  input.onchange = () => {
    selectedDuelMode = input.value;
    syncDuelModeUI();
  };
});

flashCountButtons.forEach(btn => {
  btn.onclick = () => {
    flashCountButtons.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    flashQuestionCount = Number(btn.dataset.count) || 5;
  };
});

syncDuelModeUI();

// --- Lógica Duelo con Firebase Realtime Database ---
function generateRoomCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function pickRandomQuestionIds(count) {
  const pool = shuffleArray(allQuestions);
  return pool.slice(0, Math.min(count, pool.length)).map(q => q.id);
}

function pickDisjointQuestionIdPairs(count) {
  const pool = shuffleArray(allQuestions);
  const half = Math.floor(pool.length / 2);
  const take = Math.min(count, half);
  const hostIds = pool.slice(0, take).map(q => q.id);
  const guestIds = pool.slice(take, take * 2).map(q => q.id);
  return { hostIds, guestIds };
}

function getIntroStatusForMode(mode) {
  if (mode === "clasico") return "intro";
  if (mode === "tanda") return "tanda_intro";
  return "flash_intro";
}

function buildInitialRoomPayload(mode, hostName, flashCount) {
  const session = loadAuthSession();
  const hostUid = session?.uid || null;

  const base = {
    mode,
    status: "waiting",
    createdAt: Date.now(),
    matchCycle: 1,
    questionsCount: flashCount,
    host: { name: hostName, uid: hostUid, score: 0 },
    guest: null,
    presence: {
      host: { online: true, disconnectedAt: null, left: false },
      guest: { online: false, disconnectedAt: null, left: false },
    },
    rematchReady: { host: false, guest: false },
    rematchDeclinedBy: null,
  };

  if (mode === "clasico") {
    return {
      ...base,
      roundIndex: 0,
      questionsPerRound: 10,
      winsToWin: 3,
      roundWins: { host: 0, guest: 0 },
      roundQuestionIds: pickRandomQuestionIds(10),
      playerProgress: {
        host: { qIndex: 0, correct: 0, finished: false },
        guest: { qIndex: 0, correct: 0, finished: false },
      },
      roundSummary: null,
      continueReady: { host: false, guest: false },
      roundScored: false,
    };
  }

  if (mode === "tanda") {
    const pairs = pickDisjointQuestionIdPairs(Math.max(15, Math.floor(allQuestions.length / 2)));
    return {
      ...base,
      hostQuestionIds: pairs.hostIds,
      guestQuestionIds: pairs.guestIds,
      shotIndex: 0,
      maxShots: 5,
      suddenDeath: false,
      suddenDeathBannerShown: false,
      shots: {},
      shotResolved: false,
      shotWinner: null,
    };
  }

  return {
    ...base,
    questionIds: pickRandomQuestionIds(flashCount),
    currentIndex: 0,
    roundState: {
      attempts: {},
      winner: null,
      resolved: false,
    },
  };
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

function setupPresenceHandlers(code, role) {
  offsetRef = db.ref(".info/serverTimeOffset");
  offsetListener = snap => {
    const val = Number(snap.val());
    if (Number.isFinite(val)) serverTimeOffset = val;
  };
  offsetRef.on("value", offsetListener);

  connectedRef = db.ref(".info/connected");
  const myPresenceRef = db.ref(`rooms/${code}/presence/${role}`);

  connectedListener = snap => {
    const isConnected = Boolean(snap.val());
    if (!isConnected || isIntentionalDuelExit) return;

    myPresenceRef.onDisconnect().set({
      online: false,
      disconnectedAt: firebase.database.ServerValue.TIMESTAMP,
      left: false,
    });
    myPresenceRef.set({
      online: true,
      disconnectedAt: null,
      left: false,
    });
  };
  connectedRef.on("value", connectedListener);

  disconnectCheckInterval = window.setInterval(() => {
    const room = latestRoomSnapshot;
    if (!room || !roomRef) return;
    if (room.status === "waiting" || room.status === "finished" || room.status === "disconnected") return;

    const rivalRole = role === "host" ? "guest" : "host";
    const rivalPresence = room.presence?.[rivalRole];
    if (!rivalPresence) return;

    if (rivalPresence.left) {
      roomRef.child("status").transaction(curr => {
        if (curr === "finished" || curr === "disconnected") return curr;
        return "disconnected";
      });
      roomRef.child("disconnectedBy").transaction(curr => curr || rivalRole);
      return;
    }

    if (rivalPresence.online === false && rivalPresence.disconnectedAt) {
      const elapsed = getEstimatedServerNow() - Number(rivalPresence.disconnectedAt);
      if (elapsed >= DISCONNECT_GRACE_MS) {
        roomRef.child("status").transaction(curr => {
          if (curr === "finished" || curr === "disconnected") return curr;
          return "disconnected";
        });
        roomRef.child("disconnectedBy").transaction(curr => curr || rivalRole);
      }
    }
  }, 1500);
}

function handleDuelFinishedRoom(room) {
  const mode = room.mode || "flash";
  const cycle = Number(room.matchCycle) || 1;
  const rivalRole = duelRole === "host" ? "guest" : "host";
  const rivalName = room[rivalRole]?.name || "Rival";
  const myName = room[duelRole]?.name || "Tú";

  let myVal = 0;
  let rivalVal = 0;
  let label = "Marcador final";
  let msg = "Empate";
  let won = false;

  if (mode === "clasico") {
    myVal = Number(room.roundWins?.[duelRole]) || 0;
    rivalVal = Number(room.roundWins?.[rivalRole]) || 0;
    label = "Rondas ganadas";
  } else {
    myVal = Number(room[duelRole]?.score) || 0;
    rivalVal = Number(room[rivalRole]?.score) || 0;
  }

  if (myVal > rivalVal) {
    msg = `¡${myName} se lleva la partida!`;
    won = true;
  } else if (rivalVal > myVal) {
    msg = `¡${rivalName} se lleva la partida!`;
  }

  recordDuelMatchResult(mode, won);

  const session = loadAuthSession();
  syncMedalsFromProgress(session, { queueUnlocks: false });
  const rewards = commitPendingMatchRewards(`duel-${currentRoomCode}-${cycle}`, won, mode);
  syncMedalsFromProgress(session, { queueUnlocks: true });

  soloResultsActionsEl.classList.add("hidden");
  duelResultsActionsEl.classList.remove("hidden");
  btnQuitEl.classList.remove("hidden");

  document.getElementById("result-message").textContent = msg;
  document.getElementById("result-score").textContent = `${label}: ${formatNum(myVal)} - ${formatNum(rivalVal)}`;

  const rivalUid = room[rivalRole]?.uid;
  const alreadyFriend = Boolean(rivalUid && friendsCache && friendsCache[rivalUid]);
  btnDuelAddFriendEl.disabled = !rivalUid || alreadyFriend;
  btnDuelAddFriendEl.textContent = alreadyFriend ? "Ya es tu amigo" : "Añadir a amigos";

  const declinedBy = room.rematchDeclinedBy || (room.presence?.[rivalRole]?.left ? rivalRole : null);
  const ready = room.rematchReady || {};
  const iAmReady = Boolean(ready[duelRole]);
  const rivalWantsRematch = Boolean(ready[rivalRole]);
  const bothReady = Boolean(ready.host && ready.guest);

  if (declinedBy && declinedBy !== duelRole) {
    clearRematchTimer();
    rematchInProgress = false;
    btnDuelRematchEl.disabled = true;
    if (duelRematchStatusEl) {
      duelRematchStatusEl.textContent = `${rivalName} ha abandonado la sala`;
      duelRematchStatusEl.classList.remove("hidden");
    }
  } else if (bothReady) {
    btnDuelRematchEl.disabled = true;
    if (duelRematchStatusEl) {
      duelRematchStatusEl.textContent = "¡Duelo aceptado!";
      duelRematchStatusEl.classList.remove("hidden");
    }

    const acceptKey = `rematch-${cycle}`;
    if (rematchAcceptedKey !== acceptKey) {
      rematchAcceptedKey = acceptKey;
      clearRematchTimer();
      rematchAcceptedTimeout = window.setTimeout(() => {
        rematchAcceptedTimeout = null;
        rematchInProgress = false;
        duelResultRecordedForMatch = false;
        lastRenderedDuelKey = null;
        pendingClasicoKey = null;
        flashIntroStartedKey = null;
        roundTransitionKey = null;
        shownSuddenDeathCycle = null;
        tandaAdvancingShot = null;
        resetPendingMatchState(mode, cycle + 1);
        clearPersistedQuestionTimer();

        if (duelRole === "host" && roomRef) {
          const hostName = room.host?.name || "Host";
          const hostUid = room.host?.uid || null;
          const guestName = room.guest?.name || "Invitado";
          const guestUid = room.guest?.uid || null;
          const qCount = Number(room.questionsCount) || flashQuestionCount || 5;
          const freshRoom = buildInitialRoomPayload(mode, hostName, qCount);
          freshRoom.matchCycle = cycle + 1;
          freshRoom.host = { name: hostName, uid: hostUid, score: 0 };
          freshRoom.guest = { name: guestName, uid: guestUid, score: 0 };
          freshRoom.status = getIntroStatusForMode(mode);
          freshRoom.presence = {
            host: { online: true, disconnectedAt: null, left: false },
            guest: { online: true, disconnectedAt: null, left: false },
          };
          roomRef.set(freshRoom).catch(() => {});
        }
      }, REMATCH_ACCEPTED_MS);
    }
  } else if (rivalWantsRematch && !iAmReady) {
    btnDuelRematchEl.disabled = rematchInProgress;
    if (duelRematchStatusEl) {
      duelRematchStatusEl.textContent = `¡${rivalName} quiere la revancha!`;
      duelRematchStatusEl.classList.remove("hidden");
    }
  } else if (iAmReady) {
    btnDuelRematchEl.disabled = true;
    if (duelRematchStatusEl) {
      duelRematchStatusEl.textContent = "Esperando al otro jugador...";
      duelRematchStatusEl.classList.remove("hidden");
    }
  } else {
    btnDuelRematchEl.disabled = rematchInProgress;
    if (duelRematchStatusEl) {
      duelRematchStatusEl.textContent = "";
      duelRematchStatusEl.classList.add("hidden");
    }
  }

  if (screens.results && screens.results.classList.contains("hidden")) {
    showScreen("results");
  }
  renderMatchRewardsBox(rewards.gold, rewards.caps);
}

function subscribeToRoom(code, isReconnecting = false) {
  cleanupDuelSubscription();
  isIntentionalDuelExit = false;
  currentRoomCode = code;
  saveDuelSession(code, duelRole);
  roomRef = db.ref(`rooms/${code}`);
  setupPresenceHandlers(code, duelRole);

  roomListener = snapshot => {
    const room = snapshot.val();
    if (!room) {
      if (isReconnecting) {
        discardPendingMatchState();
        resetDuelSession(true);
        showHomeNotice("Has perdido la conexión de la partida");
        showScreen("home");
      }
      return;
    }
    latestRoomSnapshot = room;

    const rivalRole = duelRole === "host" ? "guest" : "host";
    const rivalLeftOnResults =
      room.status === "finished" &&
      (room.rematchDeclinedBy === rivalRole || room.presence?.[rivalRole]?.left);

    if (room.status === "disconnected" && !rivalLeftOnResults) {
      const disconnectedBy = room.disconnectedBy;
      const iDisconnected = disconnectedBy === duelRole;
      discardPendingMatchState();
      resetDuelSession(true);
      showHomeNotice(
        iDisconnected
          ? "Has perdido la conexión de la partida"
          : "Se ha perdido la conexión con el rival"
      );
      showScreen("home");
      return;
    }

    const mode = room.mode || "flash";
    const cycle = Number(room.matchCycle) || 1;
    if (!pendingMatchState.active || pendingMatchState.mode !== mode || pendingMatchState.cycle !== cycle) {
      resetPendingMatchState(mode, cycle);
    }

    const hostName = room.host?.name || "Host";
    const guestName = room.guest?.name || "Esperando...";

    if (mode === "clasico") {
      const hostWins = Number(room.roundWins?.host) || 0;
      const guestWins = Number(room.roundWins?.guest) || 0;
      duelP1El.textContent = `${hostName}: ${formatNum(hostWins)}R`;
      duelP2El.textContent = `${guestName}: ${formatNum(guestWins)}R`;
    } else {
      const hostScore = Number(room.host?.score) || 0;
      const guestScore = Number(room.guest?.score) || 0;
      duelP1El.textContent = `${hostName}: ${formatNum(hostScore)}`;
      duelP2El.textContent = `${guestName}: ${formatNum(guestScore)}`;
    }
    duelRoomTagEl.textContent = `${mode.toUpperCase()} · ${code}`;

    if (room.status === "waiting") {
      clearIntroTimer();
      roomWaitingBox.classList.remove("hidden");
      roomCodeDisplay.textContent = code;
      roomStatusText.textContent = "Esperando a que se una el rival...";
      showScreen("duelLobby");
      return;
    }

    if (room.status === "intro") {
      roundTransitionKey = null;
      renderClasicoIntro(room);
      return;
    }

    if (room.status === "flash_intro") {
      roundTransitionKey = null;
      renderFlashIntro(room);
      return;
    }

    if (room.status === "tanda_intro") {
      roundTransitionKey = null;
      renderTandaIntro(room);
      return;
    }

    if (room.status === "round_summary") {
      clearIntroTimer();
      clearQuestionTimer();
      clearNextTimer();
      renderClasicoRoundSummary(room);
      return;
    }

    if (room.status === "playing") {
      clearIntroTimer();
      roundTransitionKey = null;
      duelScoreboardEl.classList.remove("hidden");
      btnQuitEl.classList.add("hidden");
      if (screens.game.classList.contains("hidden")) {
        showScreen("game");
      }

      if (mode === "clasico") {
        hideSuddenDeathNotice();
        handleClasicoRoomUpdate(room);
      } else if (mode === "tanda") {
        handleTandaRoomUpdate(room);
      } else {
        hideSuddenDeathNotice();
        handleFlashRoomUpdate(room);
      }
      return;
    }

    if (room.status === "finished" || rivalLeftOnResults) {
      clearIntroTimer();
      clearQuestionTimer();
      clearNextTimer();
      clearPersistedQuestionTimer();
      handleDuelFinishedRoom(room);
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
  const code = generateRoomCode(6);
  duelRole = "host";
  duelResultRecordedForMatch = false;
  resetPendingMatchState(selectedDuelMode, 1);
  clearPersistedQuestionTimer();

  const roomData = buildInitialRoomPayload(selectedDuelMode, username, flashQuestionCount);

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
  const session = loadAuthSession();
  const guestUid = session?.uid || null;
  const targetRef = db.ref(`rooms/${code}`);

  targetRef.once("value").then(snapshot => {
    const room = snapshot.val();
    if (!room) {
      showJoinError("No existe ninguna sala con ese código.");
      return;
    }
    if (guestUid && room.host?.uid && String(room.host.uid) === String(guestUid)) {
      showJoinError("No puedes unirte a una sala creada por tu propia cuenta.");
      return;
    }
    if (room.status === "finished" || room.status === "disconnected") {
      showJoinError("Esa partida ya terminó.");
      return;
    }
    if (room.guest && room.guest.name) {
      showJoinError("La sala ya está completa.");
      return;
    }

    duelRole = "guest";
    duelResultRecordedForMatch = false;
    resetPendingMatchState(room.mode || "clasico", Number(room.matchCycle) || 1);
    clearPersistedQuestionTimer();
    const nextStatus = getIntroStatusForMode(room.mode);

    targetRef.update({
      guest: { name: username, uid: guestUid, score: 0 },
      "presence/guest": { online: true, disconnectedAt: null, left: false },
      status: nextStatus,
    }).then(() => {
      subscribeToRoom(code);
    });
  });
};

// --- Intros ---
function renderClasicoIntro(room) {
  const hostName = room.host?.name || "Host";
  const guestName = room.guest?.name || "Invitado";
  if (clasicoIntroMatchupEl) {
    clasicoIntroMatchupEl.textContent = `${hostName} 0-0 ${guestName}`;
  }

  if (screens.clasicoIntro && screens.clasicoIntro.classList.contains("hidden")) {
    showScreen("clasicoIntro");
  }

  if (duelRole === "host" && introAutoStartTimeout === null) {
    introAutoStartTimeout = window.setTimeout(() => {
      introAutoStartTimeout = null;
      if (!roomRef) return;
      lastRenderedDuelKey = null;
      pendingClasicoKey = null;
      roomRef.update({ status: "playing" });
    }, INTRO_AUTO_START_MS);
  }
}

function renderFlashIntro(room) {
  const hostName = room.host?.name || "Host";
  const guestName = room.guest?.name || "Invitado";
  if (flashIntroMatchupEl) {
    flashIntroMatchupEl.textContent = `${hostName} vs ${guestName}`;
  }

  if (screens.flashIntro && screens.flashIntro.classList.contains("hidden")) {
    showScreen("flashIntro");
  }

  const cycle = Number(room.matchCycle) || 1;
  const introKey = `flash-intro-${cycle}`;
  if (flashIntroStartedKey === introKey) return;
  flashIntroStartedKey = introKey;

  clearIntroTimer();
  const countdownDuration = Math.max(1000, FLASH_INTRO_TOTAL_MS - FLASH_TIME_LABEL_MS);
  const stepMs = countdownDuration / 3;

  if (flashIntroCountdownEl) flashIntroCountdownEl.textContent = "3";

  flashCountdownTimers.push(
    window.setTimeout(() => {
      if (flashIntroCountdownEl) flashIntroCountdownEl.textContent = "2";
    }, stepMs),
    window.setTimeout(() => {
      if (flashIntroCountdownEl) flashIntroCountdownEl.textContent = "1";
    }, stepMs * 2),
    window.setTimeout(() => {
      if (flashIntroCountdownEl) flashIntroCountdownEl.textContent = "¡Tiempo!";
    }, countdownDuration)
  );

  if (duelRole === "host") {
    introAutoStartTimeout = window.setTimeout(() => {
      introAutoStartTimeout = null;
      if (!roomRef) return;
      lastRenderedDuelKey = null;
      roomRef.update({ status: "playing" });
    }, FLASH_INTRO_TOTAL_MS);
  }
}

function renderTandaIntro(room) {
  const hostName = room.host?.name || "Host";
  const guestName = room.guest?.name || "Invitado";
  if (tandaIntroMatchupEl) {
    tandaIntroMatchupEl.textContent = `${hostName} vs ${guestName}`;
  }

  if (screens.tandaIntro && screens.tandaIntro.classList.contains("hidden")) {
    showScreen("tandaIntro");
  }

  const cycle = Number(room.matchCycle) || 1;
  const introKey = `tanda-intro-${cycle}`;
  if (flashIntroStartedKey === introKey) return;
  flashIntroStartedKey = introKey;

  clearIntroTimer();
  const countdownDuration = Math.max(1000, FLASH_INTRO_TOTAL_MS - FLASH_TIME_LABEL_MS);
  const stepMs = countdownDuration / 3;

  if (tandaIntroCountdownEl) tandaIntroCountdownEl.textContent = "3";

  flashCountdownTimers.push(
    window.setTimeout(() => {
      if (tandaIntroCountdownEl) tandaIntroCountdownEl.textContent = "2";
    }, stepMs),
    window.setTimeout(() => {
      if (tandaIntroCountdownEl) tandaIntroCountdownEl.textContent = "1";
    }, stepMs * 2),
    window.setTimeout(() => {
      if (tandaIntroCountdownEl) tandaIntroCountdownEl.textContent = "¡Tiempo!";
    }, countdownDuration)
  );

  if (duelRole === "host") {
    introAutoStartTimeout = window.setTimeout(() => {
      introAutoStartTimeout = null;
      if (!roomRef) return;
      lastRenderedDuelKey = null;
      roomRef.update({ status: "playing" });
    }, FLASH_INTRO_TOTAL_MS);
  }
}

// --- Modo Clásico ---
function handleClasicoRoomUpdate(room) {
  const roundIndex = Number(room.roundIndex) || 0;
  const questionsPerRound = Number(room.questionsPerRound) || 10;
  const winsToWin = Number(room.winsToWin) || 3;
  const ids = Array.isArray(room.roundQuestionIds) ? room.roundQuestionIds : [];
  sessionQuestions = ids.map(id => allQuestions.find(q => q.id === id)).filter(Boolean);

  const myProg = room.playerProgress?.[duelRole] || { qIndex: 0, correct: 0, finished: false };
  const hostProg = room.playerProgress?.host || { qIndex: 0, correct: 0, finished: false };
  const guestProg = room.playerProgress?.guest || { qIndex: 0, correct: 0, finished: false };

  if (hostProg.finished && guestProg.finished && !room.roundScored && duelRole === "host") {
    roomRef.child("roundScored").transaction(scored => {
      if (scored) return scored;
      return true;
    }, (err, committed) => {
      if (err || !committed) return;

      const hWins = Number(room.roundWins?.host) || 0;
      const gWins = Number(room.roundWins?.guest) || 0;
      const hCorrect = Number(hostProg.correct) || 0;
      const gCorrect = Number(guestProg.correct) || 0;

      let nextHWins = hWins;
      let nextGWins = gWins;
      let roundWinnerRole = null;

      if (hCorrect > gCorrect) {
        nextHWins += 1;
        roundWinnerRole = "host";
      } else if (gCorrect > hCorrect) {
        nextGWins += 1;
        roundWinnerRole = "guest";
      } else {
        nextHWins += 1;
        nextGWins += 1;
      }

      const isMatchOver = nextHWins >= winsToWin || nextGWins >= winsToWin;

      roomRef.update({
        roundWins: { host: nextHWins, guest: nextGWins },
        roundSummary: {
          roundNumber: roundIndex + 1,
          winnerRole: roundWinnerRole,
          hostCorrect: hCorrect,
          guestCorrect: gCorrect,
          hostWins: nextHWins,
          guestWins: nextGWins,
          isMatchOver,
        },
        continueReady: { host: false, guest: false },
        status: "round_summary",
      });
    });
  }

  if (myProg.finished) {
    pendingClasicoKey = null;
    clearQuestionTimer();
    clearPersistedQuestionTimer();
    duelRoundInfoEl.textContent = `Ronda ${formatNum(roundIndex + 1)}: ${formatNum(myProg.correct)}/${formatNum(questionsPerRound)} aciertos. Esperando al rival...`;
    duelRoundInfoEl.classList.remove("hidden");
    document.getElementById("q-options").innerHTML = "";
    return;
  }

  const key = `clasico-${roundIndex}-${myProg.qIndex}`;

  if (pendingClasicoKey === key) return;
  if (pendingClasicoKey && pendingClasicoKey !== key) pendingClasicoKey = null;

  if (key !== lastRenderedDuelKey || questionTimerInterval === null) {
    lastRenderedDuelKey = key;
    index = Number(myProg.qIndex) || 0;
    renderClasicoQuestion(room, myProg, key);
  }
}

function renderClasicoRoundSummary(room) {
  const summary = room.roundSummary || {};
  const hostName = room.host?.name || "Host";
  const guestName = room.guest?.name || "Guest";
  const rivalRole = duelRole === "host" ? "guest" : "host";
  const rivalName = rivalRole === "host" ? hostName : guestName;
  const myName = room[duelRole]?.name || "Tú";

  const myWins = Number(room.roundWins?.[duelRole]) || 0;
  const rivalWins = Number(room.roundWins?.[rivalRole]) || 0;

  const myCorrect = duelRole === "host"
    ? Number(summary.hostCorrect) || 0
    : Number(summary.guestCorrect) || 0;
  const rivalCorrect = duelRole === "host"
    ? Number(summary.guestCorrect) || 0
    : Number(summary.hostCorrect) || 0;

  const roundNum = Number(summary.roundNumber) || (Number(room.roundIndex) || 0) + 1;

  roundMatchScoreEl.textContent = `${myName} ${formatNum(myWins)}-${formatNum(rivalWins)} ${rivalName}`;

  if (summary.winnerRole === duelRole) {
    roundWinnerTextEl.textContent = `¡${myName} se lleva la ronda ${formatNum(roundNum)}!`;
  } else if (summary.winnerRole === rivalRole) {
    roundWinnerTextEl.textContent = `¡${rivalName} se lleva la ronda ${formatNum(roundNum)}!`;
  } else {
    roundWinnerTextEl.textContent = `¡Empate en la ronda ${formatNum(roundNum)}! Ambos suman 1`;
  }

  roundDetailScoreEl.textContent = `Resultado de la ronda: ${formatNum(myCorrect)}-${formatNum(rivalCorrect)}`;

  const ready = room.continueReady || {};
  const iAmReady = Boolean(ready[duelRole]);
  const bothReady = Boolean(ready.host && ready.guest);

  btnRoundContinueEl.disabled = iAmReady;
  roundWaitingTextEl.classList.toggle("hidden", !iAmReady);

  const transitionKey = `round-${roundNum}-${summary.isMatchOver ? "end" : "next"}`;
  if (bothReady && duelRole === "host" && roundTransitionKey !== transitionKey) {
    roundTransitionKey = transitionKey;
    const questionsPerRound = Number(room.questionsPerRound) || 10;
    const nextRoundIndex = (Number(room.roundIndex) || 0) + 1;

    if (summary.isMatchOver) {
      roomRef.update({ status: "finished" }).catch(() => {
        roundTransitionKey = null;
      });
    } else {
      lastRenderedDuelKey = null;
      pendingClasicoKey = null;
      clearPersistedQuestionTimer();
      roomRef.update({
        roundIndex: nextRoundIndex,
        roundQuestionIds: pickRandomQuestionIds(questionsPerRound),
        playerProgress: {
          host: { qIndex: 0, correct: 0, finished: false },
          guest: { qIndex: 0, correct: 0, finished: false },
        },
        roundSummary: null,
        continueReady: { host: false, guest: false },
        roundScored: false,
        status: "playing",
      }).catch(() => {
        roundTransitionKey = null;
      });
    }
  }

  if (screens.roundSummary && screens.roundSummary.classList.contains("hidden")) {
    showScreen("roundSummary");
  }
}

btnRoundContinueEl.onclick = () => {
  if (!roomRef || !duelRole) return;
  btnRoundContinueEl.disabled = true;
  roundWaitingTextEl.classList.remove("hidden");
  roomRef.child(`continueReady/${duelRole}`).set(true);
};

function renderClasicoQuestion(room, myProg, persistKey) {
  clearNextTimer();
  clearQuestionTimer();

  const q = sessionQuestions[index];
  if (!q) return;

  const roundIndex = Number(room.roundIndex) || 0;
  const questionsPerRound = Number(room.questionsPerRound) || 10;
  const normCat = normalizeText(q.category);
  const normDiff = normalizeText(q.difficulty);

  document.getElementById("progress").textContent = `R${formatNum(roundIndex + 1)} · ${formatNum(index + 1)}/${formatNum(sessionQuestions.length)}`;
  document.getElementById("q-category").textContent = CATEGORY_LABELS[normCat] || q.category;

  const diffEl = document.getElementById("q-difficulty");
  diffEl.textContent = DIFFICULTY_LABELS[normDiff] || q.difficulty || "";
  diffEl.classList.remove("diff-facil", "diff-medio", "diff-dificil");
  if (normDiff === "facil" || normDiff === "medio" || normDiff === "dificil") {
    diffEl.classList.add(`diff-${normDiff}`);
  }

  document.getElementById("q-text").textContent = q.question;
  duelRoundInfoEl.textContent = `Ronda ${formatNum(roundIndex + 1)} (a 3 victorias) · Aciertos ronda: ${formatNum(myProg.correct)}/${formatNum(questionsPerRound)}`;
  duelRoundInfoEl.classList.remove("hidden");

  const box = document.getElementById("q-options");
  box.innerHTML = "";
  const optionButtons = [];
  const shuffledOptions = buildShuffledOptions(q);
  let resolved = false;

  const finishQuestion = isCorrect => {
    if (resolved) return;
    resolved = true;
    pendingClasicoKey = persistKey;
    clearQuestionTimer();
    clearPersistedQuestionTimer();
    optionButtons.forEach(b => { b.disabled = true; });
    bufferAnswerReward(normDiff, normCat, isCorrect, "clasico");

    const nextQIndex = index + 1;
    const nextCorrect = (Number(myProg.correct) || 0) + (isCorrect ? 1 : 0);
    const isFinished = nextQIndex >= sessionQuestions.length;

    nextQuestionTimeout = setTimeout(() => {
      if (!roomRef || !duelRole) return;
      roomRef.child(`playerProgress/${duelRole}`).set({
        qIndex: nextQIndex,
        correct: nextCorrect,
        finished: isFinished,
      }).catch(() => {
        pendingClasicoKey = null;
      });
    }, FEEDBACK_DELAY_MS);
  };

  shuffledOptions.forEach(entry => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = entry.text;
    btn.dataset.correct = entry.isCorrect ? "1" : "0";
    btn.onclick = () => {
      if (resolved) return;
      const isCorrect = entry.isCorrect;
      if (isCorrect) {
        btn.classList.add("is-correct");
      } else {
        btn.classList.add("is-wrong");
        const correctBtn = optionButtons.find(b => b.dataset.correct === "1");
        if (correctBtn) correctBtn.classList.add("is-correct");
      }
      finishQuestion(isCorrect);
    };
    optionButtons.push(btn);
    box.appendChild(btn);
  });

  startQuestionTimer(normDiff, () => {
    const correctBtn = optionButtons.find(b => b.dataset.correct === "1");
    if (correctBtn) correctBtn.classList.add("is-correct");
    finishQuestion(false);
  }, persistKey);
}

// --- Modo Flash ---
function handleFlashRoomUpdate(room) {
  const ids = Array.isArray(room.questionIds) ? room.questionIds : [];
  sessionQuestions = ids.map(id => allQuestions.find(q => q.id === id)).filter(Boolean);
  if (sessionQuestions.length === 0) sessionQuestions = [...allQuestions].slice(0, 5);

  const currentIdx = Number(room.currentIndex) || 0;
  if (currentIdx >= sessionQuestions.length) {
    if (duelRole === "host") roomRef.child("status").set("finished");
    return;
  }

  const key = `flash-${currentIdx}`;
  if (key !== lastRenderedDuelKey || questionTimerInterval === null) {
    lastRenderedDuelKey = key;
    index = currentIdx;
    renderFlashQuestion(room, key);
  } else {
    updateFlashRoundUI(room);
  }
}

function updateFlashRoundUI(room) {
  const q = sessionQuestions[index];
  if (!q || !room) return;
  const round = room.roundState || {};
  const optionButtons = document.querySelectorAll("#q-options button");

  if (round.resolved) {
    clearQuestionTimer();
    clearPersistedQuestionTimer();
    optionButtons.forEach(btn => {
      btn.disabled = true;
      btn.classList.remove("is-correct", "is-wrong");
      if (btn.dataset.correct === "1") btn.classList.add("is-correct");
    });

    if (round.winner === "host") duelRoundInfoEl.textContent = `Punto para ${room.host?.name || "Host"}`;
    else if (round.winner === "guest") duelRoundInfoEl.textContent = `Punto para ${room.guest?.name || "Guest"}`;
    else duelRoundInfoEl.textContent = "Ronda sin puntos";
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
            roundState: { attempts: {}, winner: null, resolved: false },
          });
        }
      }, FEEDBACK_DELAY_MS);
    }
  } else {
    duelRoundInfoEl.textContent = "Flash: si fallas, el rival gana el punto.";
    duelRoundInfoEl.classList.remove("hidden");
  }
}

function renderFlashQuestion(room, persistKey) {
  clearNextTimer();
  clearQuestionTimer();

  const q = sessionQuestions[index];
  if (!q) return;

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
  const shuffledOptions = buildShuffledOptions(q);
  const rivalRole = duelRole === "host" ? "guest" : "host";

  shuffledOptions.forEach(entry => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = entry.text;
    btn.dataset.correct = entry.isCorrect ? "1" : "0";
    btn.onclick = () => {
      if (!roomRef || !duelRole) return;
      const isCorrect = entry.isCorrect;
      bufferAnswerReward(normDiff, normCat, isCorrect, "flash");
      clearPersistedQuestionTimer();

      roomRef.child("roundState").transaction(current => {
        const state = current || { attempts: {}, winner: null, resolved: false };
        if (state.resolved) return state;

        state.attempts = state.attempts || {};
        state.attempts[duelRole] = { option: entry.originalIndex, correct: isCorrect };
        state.resolved = true;
        state.winner = isCorrect ? duelRole : rivalRole;
        return state;
      }, (error, committed, snap) => {
        if (error || !committed) return;
        const finalState = snap.val();
        if (finalState && finalState.resolved && finalState.winner) {
          roomRef.child(`${finalState.winner}/score`).transaction(s => (Number(s) || 0) + 1);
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
  }, persistKey);

  updateFlashRoundUI(room);
}

// --- Modo Tanda ---
function getTandaQuestionForRole(room, role, shotIndex) {
  const ownIds = role === "host" ? room.hostQuestionIds : room.guestQuestionIds;
  const fallbackIds = role === "host" ? room.guestQuestionIds : room.hostQuestionIds;
  const ids = Array.isArray(ownIds) && ownIds.length > 0
    ? ownIds
    : (Array.isArray(fallbackIds) ? fallbackIds : []);

  const pool = ids.map(id => allQuestions.find(q => q.id === id)).filter(Boolean);
  if (pool.length === 0) {
    return allQuestions[shotIndex % Math.max(1, allQuestions.length)] || null;
  }
  return pool[shotIndex % pool.length];
}

function handleTandaRoomUpdate(room) {
  const shotIndex = Number(room.shotIndex) || 0;
  const maxShots = Number(room.maxShots) || 5;
  const isSuddenDeath = Boolean(room.suddenDeath) || shotIndex >= maxShots;
  const cycle = Number(room.matchCycle) || 1;

  if (isSuddenDeath) {
    showSuddenDeathNotice(`sd-${cycle}`);
  } else {
    hideSuddenDeathNotice();
  }

  const shots = room.shots?.[shotIndex] || {};
  const hostShot = shots.host;
  const guestShot = shots.guest;
  const bothAnswered = Boolean(hostShot && guestShot);

  const key = `tanda-${cycle}-${shotIndex}`;
  if (key !== lastRenderedDuelKey || (!bothAnswered && !shots[duelRole] && questionTimerInterval === null)) {
    lastRenderedDuelKey = key;
    renderTandaQuestion(room, shotIndex, maxShots, isSuddenDeath, key);
  } else if (bothAnswered) {
    clearQuestionTimer();
    clearPersistedQuestionTimer();
    const optionButtons = document.querySelectorAll("#q-options button");
    optionButtons.forEach(btn => {
      btn.disabled = true;
      if (btn.dataset.correct === "1") btn.classList.add("is-correct");
    });

    const hostCorrect = Boolean(hostShot.correct);
    const guestCorrect = Boolean(guestShot.correct);

    if (isSuddenDeath && hostCorrect !== guestCorrect) {
      duelRoundInfoEl.textContent = hostCorrect
        ? `¡${room.host?.name || "Host"} gana en muerte súbita!`
        : `¡${room.guest?.name || "Guest"} gana en muerte súbita!`;
    } else {
      duelRoundInfoEl.textContent = `Tiro ${formatNum(shotIndex + 1)} resuelto`;
    }
    duelRoundInfoEl.classList.remove("hidden");

    const advanceKey = `${cycle}-${shotIndex}`;
    if (duelRole === "host" && duelAdvanceTimeout === null && tandaAdvancingShot !== advanceKey) {
      tandaAdvancingShot = advanceKey;
      duelAdvanceTimeout = window.setTimeout(async () => {
        duelAdvanceTimeout = null;
        if (!roomRef) return;

        try {
          const freshSnap = await roomRef.once("value");
          const freshRoom = freshSnap.val();
          if (!freshRoom || freshRoom.status !== "playing") return;

          const currentShotIdx = Number(freshRoom.shotIndex) || 0;
          if (currentShotIdx !== shotIndex) return;

          const currentMax = Number(freshRoom.maxShots) || 5;
          const freshShots = freshRoom.shots?.[currentShotIdx] || {};
          if (!freshShots.host || !freshShots.guest) return;

          const hCorrect = Boolean(freshShots.host.correct);
          const gCorrect = Boolean(freshShots.guest.correct);
          const hScore = Number(freshRoom.host?.score) || 0;
          const gScore = Number(freshRoom.guest?.score) || 0;
          const inSD = Boolean(freshRoom.suddenDeath) || currentShotIdx >= currentMax;
          const completedShots = currentShotIdx + 1;

          if (!inSD) {
            if (completedShots >= currentMax) {
              if (hScore !== gScore) {
                await roomRef.update({ status: "finished" });
              } else {
                await roomRef.update({
                  shotIndex: completedShots,
                  suddenDeath: true,
                  suddenDeathBannerShown: true,
                });
              }
            } else {
              await roomRef.update({ shotIndex: completedShots });
            }
          } else {
            if (hCorrect !== gCorrect) {
              await roomRef.update({ status: "finished" });
            } else {
              await roomRef.update({
                shotIndex: completedShots,
                suddenDeath: true,
              });
            }
          }
        } catch {
          tandaAdvancingShot = null;
        }
      }, FEEDBACK_DELAY_MS);
    }
  } else if (shots[duelRole]) {
    clearQuestionTimer();
    clearPersistedQuestionTimer();
    document.querySelectorAll("#q-options button").forEach(b => { b.disabled = true; });
    duelRoundInfoEl.textContent = "Esperando el tiro del rival...";
    duelRoundInfoEl.classList.remove("hidden");
  }
}

function renderTandaQuestion(room, shotIndex, maxShots, isSuddenDeath, persistKey) {
  clearNextTimer();
  clearQuestionTimer();

  const q = getTandaQuestionForRole(room, duelRole, shotIndex);
  if (!q) return;

  const normCat = normalizeText(q.category);
  const normDiff = normalizeText(q.difficulty);

  document.getElementById("progress").textContent = isSuddenDeath
    ? `Muerte súbita · Tiro ${formatNum(shotIndex + 1)}`
    : `Tiro ${formatNum(shotIndex + 1)}/${formatNum(maxShots)}`;
  document.getElementById("q-category").textContent = CATEGORY_LABELS[normCat] || q.category;

  const diffEl = document.getElementById("q-difficulty");
  diffEl.textContent = DIFFICULTY_LABELS[normDiff] || q.difficulty || "";
  diffEl.classList.remove("diff-facil", "diff-medio", "diff-dificil");
  if (normDiff === "facil" || normDiff === "medio" || normDiff === "dificil") {
    diffEl.classList.add(`diff-${normDiff}`);
  }

  document.getElementById("q-text").textContent = q.question;
  duelRoundInfoEl.textContent = isSuddenDeath
    ? "¡Muerte súbita! Si aciertas y el rival falla (o viceversa), ganas."
    : "Tanda de penaltis: preguntas distintas para cada jugador.";
  duelRoundInfoEl.classList.remove("hidden");

  const box = document.getElementById("q-options");
  box.innerHTML = "";
  const optionButtons = [];
  const shuffledOptions = buildShuffledOptions(q);
  let shotSubmitted = false;

  const submitShot = async isCorrect => {
    if (shotSubmitted || !roomRef || !duelRole) return;
    shotSubmitted = true;
    clearQuestionTimer();
    clearPersistedQuestionTimer();
    optionButtons.forEach(b => { b.disabled = true; });
    bufferAnswerReward(normDiff, normCat, isCorrect, "tanda");

    if (isCorrect) {
      await roomRef.child(`${duelRole}/score`).transaction(s => (Number(s) || 0) + 1);
    }
    await roomRef.child(`shots/${shotIndex}/${duelRole}`).set({ correct: isCorrect });
  };

  shuffledOptions.forEach(entry => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = entry.text;
    btn.dataset.correct = entry.isCorrect ? "1" : "0";
    btn.onclick = () => {
      if (shotSubmitted) return;
      const isCorrect = entry.isCorrect;
      if (isCorrect) {
        btn.classList.add("is-correct");
      } else {
        btn.classList.add("is-wrong");
        const correctBtn = optionButtons.find(b => b.dataset.correct === "1");
        if (correctBtn) correctBtn.classList.add("is-correct");
      }
      submitShot(isCorrect);
    };
    optionButtons.push(btn);
    box.appendChild(btn);
  });

  startQuestionTimer(normDiff, () => {
    const correctBtn = optionButtons.find(b => b.dataset.correct === "1");
    if (correctBtn) correctBtn.classList.add("is-correct");
    submitShot(false);
  }, persistKey);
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
  resetDuelSession(true);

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

  sessionQuestions = shuffleArray(pool).slice(0, selectedCount);
  index = 0;
  correctCount = 0;
  resetPendingMatchState("solo", 1);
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

// ===== RAPPER PASS (50 niveles, 20 preguntas por nivel, reinicio mensual el día 1 a las 0:00) =====
const RAPPER_PASS_MAX_LEVEL = 50;
const RAPPER_PASS_QUESTIONS_PER_LEVEL = 20;
const RAPPER_PASS_STORAGE_KEY = "freestyle_king_rapper_pass_v1";

const RAPPER_PASS_REWARDS = [
  { level: 1, kind: "chest", chestId: "basico" },
  { level: 2, kind: "coins", amount: 2000 },
  { level: 3, kind: "caps", amount: 1 },
  { level: 4, kind: "empty" },
  { level: 5, kind: "chest", chestId: "basico" },
  { level: 6, kind: "chest", chestId: "basico" },
  { level: 7, kind: "caps", amount: 2 },
  { level: 8, kind: "coins", amount: 2500 },
  { level: 9, kind: "chest", chestId: "dorado" },
  { level: 10, kind: "empty" },
  { level: 11, kind: "chest", chestId: "basico" },
  { level: 12, kind: "coins", amount: 2000 },
  { level: 13, kind: "caps", amount: 2 },
  { level: 14, kind: "chest", chestId: "basico" },
  { level: 15, kind: "coins", amount: 2500 },
  { level: 16, kind: "chest", chestId: "basico" },
  { level: 17, kind: "chest", chestId: "basico" },
  { level: 18, kind: "empty" },
  { level: 19, kind: "chest", chestId: "basico" },
  { level: 20, kind: "chest", chestId: "dorado" },
  { level: 21, kind: "caps", amount: 1 },
  { level: 22, kind: "chest", chestId: "esmeralda" },
  { level: 23, kind: "chest", chestId: "basico" },
  { level: 24, kind: "coins", amount: 2000 },
  { level: 25, kind: "chest", chestId: "basico" },
  { level: 26, kind: "coins", amount: 2500 },
  { level: 27, kind: "caps", amount: 2 },
  { level: 28, kind: "chest", chestId: "basico" },
  { level: 29, kind: "empty" },
  { level: 30, kind: "chest", chestId: "basico" },
  { level: 31, kind: "caps", amount: 1 },
  { level: 32, kind: "chest", chestId: "dorado" },
  { level: 33, kind: "chest", chestId: "basico" },
  { level: 34, kind: "empty" },
  { level: 35, kind: "coins", amount: 2000 },
  { level: 36, kind: "caps", amount: 3 },
  { level: 37, kind: "chest", chestId: "basico" },
  { level: 38, kind: "chest", chestId: "basico" },
  { level: 39, kind: "caps", amount: 1 },
  { level: 40, kind: "coins", amount: 3000 },
  { level: 41, kind: "chest", chestId: "basico" },
  { level: 42, kind: "chest", chestId: "dorado" },
  { level: 43, kind: "coins", amount: 3500 },
  { level: 44, kind: "caps", amount: 2 },
  { level: 45, kind: "chest", chestId: "esmeralda" },
  { level: 46, kind: "caps", amount: 3 },
  { level: 47, kind: "empty" },
  { level: 48, kind: "chest", chestId: "basico" },
  { level: 49, kind: "coins", amount: 4000 },
  { level: 50, kind: "chest", chestId: "platino" },
];

function getPassStorageKey(session = loadAuthSession()) {
  if (session && !session.guest && session.uid) {
    return `${RAPPER_PASS_STORAGE_KEY}_${session.uid}`;
  }
  return `${RAPPER_PASS_STORAGE_KEY}_guest`;
}

function normalizeRapperPassState(parsed, currentMonth = getLocalMonthKey()) {
  const baseCompleted = Array.isArray(parsed?.completedMonths)
    ? [...new Set(parsed.completedMonths.filter(Boolean))]
    : [];
  if (!parsed || parsed.month !== currentMonth) {
    return { month: currentMonth, answered: 0, claimedLevels: [], completedMonths: baseCompleted };
  }
  const maxAnswered = RAPPER_PASS_MAX_LEVEL * RAPPER_PASS_QUESTIONS_PER_LEVEL;
  const answered = Math.max(0, Math.min(maxAnswered, Number(parsed?.answered) || 0));
  if (answered >= maxAnswered && !baseCompleted.includes(currentMonth)) {
    baseCompleted.push(currentMonth);
  }
  return {
    month: currentMonth,
    answered,
    claimedLevels: [...new Set((Array.isArray(parsed?.claimedLevels) ? parsed.claimedLevels : []).map(Number).filter(n => Number.isFinite(n) && n >= 1 && n <= RAPPER_PASS_MAX_LEVEL))],
    completedMonths: baseCompleted,
  };
}

function mergeRapperPassStates(a, b, currentMonth = getLocalMonthKey()) {
  const na = normalizeRapperPassState(a, currentMonth);
  const nb = normalizeRapperPassState(b, currentMonth);
  return {
    month: currentMonth,
    answered: Math.max(na.answered, nb.answered),
    claimedLevels: [...new Set([...na.claimedLevels, ...nb.claimedLevels])],
    completedMonths: [...new Set([...(na.completedMonths || []), ...(nb.completedMonths || [])])],
  };
}

function loadRapperPassState(session = loadAuthSession()) {
  const currentMonth = getLocalMonthKey();
  const fallback = { month: currentMonth, answered: 0, claimedLevels: [], completedMonths: [] };
  try {
    const raw = localStorage.getItem(getPassStorageKey(session));
    if (!raw) return fallback;
    return normalizeRapperPassState(JSON.parse(raw), currentMonth);
  } catch {
    return fallback;
  }
}

function saveRapperPassState(state, session = loadAuthSession()) {
  const normalized = normalizeRapperPassState(state, getLocalMonthKey());
  try {
    localStorage.setItem(getPassStorageKey(session), JSON.stringify(normalized));
  } catch {}
  if (db && session && !session.guest && session.uid) {
    db.ref(`users/${session.uid}/rapperPass`).set(normalized).catch(() => {});
  }
  const stats = loadStats(session);
  const completedCount = getRapperPassCompletedCount(session);
  if (completedCount > (Number(stats.rapperPassCompleted) || 0)) {
    stats.rapperPassCompleted = completedCount;
    saveStats(stats);
  } else {
    syncMedalsFromProgress(session);
  }
  return normalized;
}

function addRapperPassQuestionProgress(delta = 1) {
  const state = loadRapperPassState();
  state.answered += Number(delta) || 0;
  saveRapperPassState(state);
  renderRapperPassWidget();
}

function getPassUnlockedLevel(answered) {
  return Math.min(RAPPER_PASS_MAX_LEVEL, Math.floor((Number(answered) || 0) / RAPPER_PASS_QUESTIONS_PER_LEVEL));
}

function getClaimablePassRewards(state = loadRapperPassState()) {
  const unlockedLevel = getPassUnlockedLevel(state.answered);
  const claimedSet = new Set(state.claimedLevels || []);
  return RAPPER_PASS_REWARDS.filter(
    r => r.level <= unlockedLevel && r.kind !== "empty" && !claimedSet.has(r.level)
  );
}

function grantPassReward(reward) {
  if (reward.kind === "coins") {
    grantCurrencyReward(reward.amount, 0);
  } else if (reward.kind === "caps") {
    grantCurrencyReward(0, reward.amount);
  } else if (reward.kind === "chest") {
    addChestToInventory(reward.chestId);
    const chestObj = CHEST_CATALOG.find(c => c.id === reward.chestId);
    if (chestObj) return chestObj;
  }
  return null;
}

function buildPassRewardNode(reward) {
  const wrap = document.createElement("div");
  wrap.className = "pass-col-right";

  if (reward.kind === "empty") return wrap;

  if (reward.kind === "chest") {
    const chestObj = CHEST_CATALOG.find(c => c.id === reward.chestId);
    const img = document.createElement("img");
    img.className = "pass-reward-chest-img";
    img.alt = chestObj ? chestObj.name : reward.chestId;
    if (reward.chestId === "basico") {
      applyImageWithFallback(img, BASIC_CHEST_IMAGE_CANDIDATES);
    } else if (chestObj) {
      img.src = chestObj.image;
    }
    wrap.appendChild(img);
    return wrap;
  }

  const cur = document.createElement("div");
  cur.className = "pass-reward-currency";
  const txt = document.createElement("span");
  txt.textContent = `x${formatNum(reward.amount)}`;
  const icon = document.createElement("img");
  icon.className = "pass-reward-currency-icon";
  icon.src = reward.kind === "caps" ? "gorras.png" : "oro.png";
  icon.alt = reward.kind === "caps" ? "gorras" : "oro";
  cur.append(txt, icon);
  wrap.appendChild(cur);
  return wrap;
}

function renderRapperPassWidget() {
  const state = loadRapperPassState();
  const unlockedLevel = getPassUnlockedLevel(state.answered);
  const claimable = getClaimablePassRewards(state);
  const percent = (unlockedLevel / RAPPER_PASS_MAX_LEVEL) * 100;

  const levelEl = document.getElementById("pass-level-text");
  const fillEl = document.getElementById("pass-progress-fill");
  const badgeEl = document.getElementById("pass-claim-badge");

  if (levelEl) levelEl.textContent = `${formatNum(unlockedLevel)}/${RAPPER_PASS_MAX_LEVEL}`;
  if (fillEl) fillEl.style.width = `${percent}%`;
  if (badgeEl) {
    if (claimable.length > 0) {
      badgeEl.textContent = claimable.length > 99 ? "99+" : formatNum(claimable.length);
      badgeEl.classList.remove("hidden");
    } else {
      badgeEl.classList.add("hidden");
    }
  }
}

function renderRapperPassScreen() {
  const state = loadRapperPassState();
  const unlockedLevel = getPassUnlockedLevel(state.answered);
  const currentLevel = Math.min(RAPPER_PASS_MAX_LEVEL, unlockedLevel + 1);
  const progressInCurrent = unlockedLevel >= RAPPER_PASS_MAX_LEVEL
    ? RAPPER_PASS_QUESTIONS_PER_LEVEL
    : state.answered % RAPPER_PASS_QUESTIONS_PER_LEVEL;

  const claimedSet = new Set(state.claimedLevels || []);
  const claimable = getClaimablePassRewards(state);

  const modalLevelEl = document.getElementById("pass-modal-level");
  const modalFillEl = document.getElementById("pass-modal-fill");
  const claimAllBtn = document.getElementById("btn-pass-claim-all");
  const listEl = document.getElementById("pass-levels-list");
  if (!listEl) return;

  if (modalLevelEl) modalLevelEl.textContent = `${formatNum(unlockedLevel)}/${RAPPER_PASS_MAX_LEVEL}`;
  if (modalFillEl) modalFillEl.style.width = `${(unlockedLevel / RAPPER_PASS_MAX_LEVEL) * 100}%`;
  if (claimAllBtn) claimAllBtn.disabled = claimable.length === 0;

  listEl.innerHTML = "";
  let scrollTarget = null;

  RAPPER_PASS_REWARDS.forEach(reward => {
    const isUnlocked = reward.level <= unlockedLevel;
    const isClaimed = claimedSet.has(reward.level) || (isUnlocked && reward.kind === "empty");
    const isClaimable = isUnlocked && reward.kind !== "empty" && !claimedSet.has(reward.level);
    const isCurrent = !isUnlocked && reward.level === currentLevel;

    const row = document.createElement("div");
    row.className = "pass-level-row";
    if (isClaimable) row.classList.add("is-claimable");
    else if (isCurrent) row.classList.add("is-current");
    else if (isClaimed) row.classList.add("is-claimed");

    const leftCol = document.createElement("div");
    leftCol.className = "pass-col-left";

    const numEl = document.createElement("span");
    numEl.className = "pass-level-num";
    numEl.textContent = String(reward.level);

    const statusEl = document.createElement("div");
    statusEl.className = "pass-status-cell";

    if (isClaimable) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pass-claim-btn";
      btn.textContent = "Reclamar";
      btn.onclick = () => {
        const current = loadRapperPassState();
        if (current.claimedLevels.includes(reward.level)) return;
        const chestToOpen = grantPassReward(reward);
        current.claimedLevels.push(reward.level);
        saveRapperPassState(current);
        renderRapperPassWidget();
        renderCurrencyBar();
        if (chestToOpen) {
          startChestOpeningScreen(chestToOpen, "rapperPass");
        } else {
          renderRapperPassScreen();
        }
      };
      statusEl.appendChild(btn);
    } else if (isClaimed) {
      const done = document.createElement("span");
      done.className = "pass-claimed-text";
      done.textContent = "¡Reclamado!";
      statusEl.appendChild(done);
    } else if (isCurrent) {
      const progTxt = document.createElement("span");
      progTxt.textContent = `${progressInCurrent}/${RAPPER_PASS_QUESTIONS_PER_LEVEL}`;
      const track = document.createElement("div");
      track.className = "pass-progress-track";
      const fill = document.createElement("div");
      fill.className = "pass-progress-fill";
      fill.style.width = `${(progressInCurrent / RAPPER_PASS_QUESTIONS_PER_LEVEL) * 100}%`;
      track.appendChild(fill);
      statusEl.append(progTxt, track);
    } else {
      const lock = document.createElement("span");
      lock.className = "pass-lock-icon";
      lock.textContent = "🔒";
      lock.setAttribute("aria-label", "Bloqueado");
      statusEl.appendChild(lock);
    }

    leftCol.append(numEl, statusEl);
    row.append(leftCol, buildPassRewardNode(reward));
    listEl.appendChild(row);

    if (!scrollTarget && (isClaimable || isCurrent)) {
      scrollTarget = row;
    }
  });

  if (scrollTarget) {
    requestAnimationFrame(() => scrollTarget.scrollIntoView({ block: "center" }));
  }
}

document.getElementById("btn-go-rapper-pass")?.addEventListener("click", () => {
  clearHomeNotice();
  showScreen("rapperPass");
});

document.getElementById("btn-pass-back")?.addEventListener("click", () => showScreen("home"));

document.getElementById("btn-pass-claim-all")?.addEventListener("click", () => {
  const current = loadRapperPassState();
  const claimable = getClaimablePassRewards(current);
  if (claimable.length === 0) return;

  claimable.forEach(r => {
    grantPassReward(r);
    current.claimedLevels.push(r.level);
  });
  saveRapperPassState(current);
  renderRapperPassWidget();
  renderCurrencyBar();
  renderRapperPassScreen();
});