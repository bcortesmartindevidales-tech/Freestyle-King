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

