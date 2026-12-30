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

// --- Cola de cofres de "Reclamar todo": se abren uno detrás de otro ---
const PASS_CHEST_QUEUE_KEY = "freestyle_king_pass_chest_queue_v1";

function getPassChestQueueKey(session = loadAuthSession()) {
  const suffix = session && !session.guest && session.uid ? session.uid : "guest";
  return `${PASS_CHEST_QUEUE_KEY}_${suffix}`;
}

// Se guarda en el dispositivo para no perder cofres si se recarga a mitad.
function loadPassChestQueue() {
  try {
    const parsed = JSON.parse(localStorage.getItem(getPassChestQueueKey()));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePassChestQueue(queue) {
  try {
    localStorage.setItem(getPassChestQueueKey(), JSON.stringify(queue));
  } catch {}
}

function openNextQueuedPassChest() {
  const chest = CHEST_CATALOG.find(c => c.id === loadPassChestQueue()[0]);
  if (!chest) return false;
  startChestOpeningScreen(chest, "rapperPass");
  openingQueuedPassChest = true;
  return true;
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
          syncMedalsFromProgress(loadAuthSession(), { queueUnlocks: true, context: "reward" });
          if (!startNextMedalUnlockFromQueue({ targetScreen: "rapperPass", returnScreen: "rapperPass" })) {
            renderRapperPassScreen();
          }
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
  // Si quedaron cofres sin abrir, se retoman antes de entrar.
  if (openNextQueuedPassChest()) return;
  showScreen("rapperPass");
});

document.getElementById("btn-pass-back")?.addEventListener("click", () => showScreen("home"));

document.getElementById("btn-pass-claim-all")?.addEventListener("click", () => {
  const current = loadRapperPassState();
  const claimable = getClaimablePassRewards(current);
  if (claimable.length === 0) return;

  const chestQueue = loadPassChestQueue();
  claimable.forEach(r => {
    const chestObj = grantPassReward(r);
    if (chestObj) chestQueue.push(chestObj.id);
    current.claimedLevels.push(r.level);
  });
  savePassChestQueue(chestQueue);
  saveRapperPassState(current);
  renderRapperPassWidget();
  renderCurrencyBar();
  if (openNextQueuedPassChest()) return;
  syncMedalsFromProgress(loadAuthSession(), { queueUnlocks: true, context: "reward" });
  if (!startNextMedalUnlockFromQueue({ targetScreen: "rapperPass", returnScreen: "rapperPass" })) {
    renderRapperPassScreen();
  }
});