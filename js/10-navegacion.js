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
    if (startNextMedalUnlockFromQueue({ targetScreen: "home", returnScreen: "home" })) {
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
    if (startNextMedalUnlockFromQueue({ targetScreen: "rapperPass", returnScreen: "rapperPass" })) {
      return;
    }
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
    if (startNextMedalUnlockFromQueue({ targetScreen: "shop", returnScreen: "shop" })) {
      return;
    }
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
  syncMedalsFromProgress(session, { queueUnlocks: true, context: "match" });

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