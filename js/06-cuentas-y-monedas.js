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
  saveStats(stats, { syncMedals: false });
}

function syncCardsCountStat(session = loadAuthSession(), options = {}) {
  const stats = loadStats(session);
  const count = Array.isArray(cardsCache) ? cardsCache.length : 0;
  // Sin cartas nuevas no se guarda: así no se pisa la nube con datos antiguos al arrancar.
  if (count <= (Number(stats.cardsCollected) || 0)) return;
  stats.cardsCollected = count;
  saveStats(stats, options);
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
  syncCardsCountStat(session, { syncMedals: false });
}