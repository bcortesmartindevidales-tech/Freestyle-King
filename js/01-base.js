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
const BASIC_CHEST_IMAGE_CANDIDATES = ["cofres/cofrbasico.png", "cofres/cofrebas.png"];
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

