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

