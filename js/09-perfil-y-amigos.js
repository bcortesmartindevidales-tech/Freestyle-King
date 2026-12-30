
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

  // Debe suscribirse ANTES que las estadísticas, para no dar por vistas medallas pendientes.
  medalsRef = db.ref(`users/${socialUid}/medalsSeen`);
  medalsListener = snap => {
    const cloudSeen = snap.val();
    if (cloudSeen) {
      mergeCloudSeenMedals(cloudSeen, session);
    } else if (hasMedalRecord(session)) {
      saveSeenMedals(loadLocalMedalsState(session), session);
    }
    window.setTimeout(showPendingMedalsIfIdle, 0);
  };
  medalsRef.on("value", medalsListener);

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
    if (!hasMedalRecord(session)) markAllMedalsSeen(session);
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

