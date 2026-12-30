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

// true si el cofre que se está abriendo viene de la cola del Rapper Pass.
let openingQueuedPassChest = false;

function startChestOpeningScreen(chest, returnScreen = "shop") {
  clearChestOpenTimers();
  openingQueuedPassChest = false;
  returnScreenAfterChest = returnScreen;
  activeOpeningChest = chest;
  chestTapCount = 0;
  chestOpeningStageState = "tapping";
  pendingChestReward = rollChestReward(chest.id);

  chestOpeningSceneEl.dataset.chest = chest.id;
  chestOpeningSceneEl.dataset.tap = "0";
  chestOpeningSceneEl.classList.remove("is-opened", "is-card-only");

  if (chestOpeningBgEl) chestOpeningBgEl.src = chest.bgImage || "fondos/fondo_cofre_basico.jpeg";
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
  const session = loadAuthSession();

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

  syncMedalsFromProgress(session, { queueUnlocks: true, context: "reward" });

  if (shopFeedbackEl) {
    shopFeedbackEl.textContent = "";
    shopFeedbackEl.classList.add("hidden");
  }

  pendingChestReward = null;
  activeOpeningChest = null;
  chestOpeningStageState = "tapping";

  // Siguiente cofre de la cola sin pasar por el menú: las medallas esperan al final.
  if (openingQueuedPassChest) {
    openingQueuedPassChest = false;
    savePassChestQueue(loadPassChestQueue().slice(1));
    if (openNextQueuedPassChest()) return;
  }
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