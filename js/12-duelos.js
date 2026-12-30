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

