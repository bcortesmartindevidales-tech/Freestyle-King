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

    // Nunca arrastrar las cartas de la sesión anterior a esta cuenta.
    cardsCache = Array.isArray(userData.cards) ? userData.cards : loadLocalCards(userSession);
    localStorage.setItem(getCardsStorageKeyForSession(userSession), JSON.stringify(cardsCache));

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

    if (userData.medalsSeen) mergeCloudSeenMedals(userData.medalsSeen, userSession);
    else if (!hasMedalRecord(userSession)) markAllMedalsSeen(userSession);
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
    saveSeenMedals(createEmptyMedalsState(), userSession);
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
