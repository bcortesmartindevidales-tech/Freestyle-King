const CHEST_CATALOG = [
  {
    id: "basico",
    name: "Recompensa diaria",
    image: "cofres/cofrbasico.png",
    bgImage: "fondos/fondo_cofre_basico.jpeg",
    freeDaily: true,
    goldPrice: null,
    infoSections: [
      {
        label: "100% Oro + Gorras",
        items: [
          "Oro: 6 000 (35%), 9 000 (30%), 18 000 (20%), 45 000 (10%), 120 000 (5%)",
          "Gorras: 0 (10%), 1 (30%), 2 (35%), 3 (20%), 4 (5%)",
        ],
      },
      {
        label: "15% Carta extra",
        items: [
          "<81 media: 80%",
          "82-84 media: 12%",
          "85-86 media: 6%",
          "+87 media: 2%",
        ],
      },
    ],
  },
  {
    id: "dorado",
    name: "Cofre dorado",
    image: "cofres/cofrdor.jpeg",
    bgImage: "fondos/fondo_cofre_dorado.jpeg",
    sundayFree: true,
    goldPrice: null,
    infoSections: [
      {
        label: "100% Oro + Gorras",
        items: [
          "Oro: 8 000 (25%), 12 000 (25%), 18 000 (22%), 35 000 (18%), 80 000 (7%), 200 000 (3%)",
          "Gorras: 2 (15%), 3 (25%), 4 (25%), 5 (25%), 10 (7%), 15 (3%)",
        ],
      },
      {
        label: "50% Carta extra",
        items: [
          "<82: 60%",
          "83-84: 24%",
          "85-86: 10%",
          "87-88: 5%",
          "+89: 1%",
        ],
      },
    ],
  },
  {
    id: "esmeralda",
    name: "Cofre de esmeralda",
    image: "cofres/cofresm.jpeg",
    bgImage: "fondos/fondo_cofre_esmeralda.jpeg",
    goldPrice: 170000,
    infoSections: [
      {
        label: "100% Gorras",
        items: [
          "4-5 (15%), 6 (50%), 7-9 (20%), 10-13 (10%), 20 (5%)",
        ],
      },
      {
        label: "100% Carta",
        items: [
          "83-84: 80%",
          "85-86: 14%",
          "87-89: 5%",
          "+90: 1%",
        ],
      },
    ],
  },
  {
    id: "platino",
    name: "Cofre de platino",
    image: "cofres/cofreplat.jpeg",
    bgImage: "fondos/fondo_cofre_platino.jpeg",
    goldPrice: 320000,
    infoSections: [
      {
        label: "100% Gorras",
        items: [
          "8-9 (15%), 10 (50%), 11-14 (20%), 15-17 (10%), 25 (5%)",
        ],
      },
      {
        label: "100% Carta",
        items: [
          "85-86: 75%",
          "87-88: 13%",
          "89-90: 8%",
          "91+: 4%",
        ],
      },
    ],
  },
  {
    id: "rubi",
    name: "Cofre de rubí",
    image: "cofres/cofre_rubi.png",
    bgImage: "fondos/fondo_cofre_rubi.jpeg",
    goldPrice: 600000,
    infoSections: [
      {
        label: "100% Gorras",
        items: [
          "15-17 (15%), 18-22 (50%), 23-27 (20%), 27-30 (10%), 40 (5%)",
        ],
      },
      {
        label: "100% Carta",
        items: [
          "87-88: 45%",
          "89-90: 40%",
          "91+: 15%",
        ],
      },
    ],
  },
  {
    id: "diamante",
    name: "Cofre de diamante",
    image: "cofres/cofrediam.jpeg",
    bgImage: "fondos/fondo_cofre_diamante.jpeg",
    goldPrice: 1000000,
    infoSections: [
      {
        label: "100% Gorras",
        items: [
          "100 gorras (100%)",
        ],
      },
      {
        label: "100% Carta",
        items: [
          "90+: 100%",
        ],
      },
    ],
  },
];

let currenciesCache = { coins: 0, caps: 0 };
let chestsCache = {};
let cardsCache = [];
let pendingBuyChest = null;
let openChestInfoId = null;

// Estado pantalla apertura de cofre (3 toques)
let activeOpeningChest = null;
let chestTapCount = 0;
let chestOpeningStageState = "tapping";
let pendingChestReward = null;
let chestOpenTimers = [];
let chestIdleHintTimer = null;

const DISCONNECT_GRACE_MS = 12000;
const INTRO_AUTO_START_MS = 3000;
const FLASH_INTRO_TOTAL_MS = 4000;
const FLASH_TIME_LABEL_MS = 500;
const REMATCH_ACCEPTED_MS = 1200;
const FEEDBACK_DELAY_MS = 1200;
const SUDDEN_DEATH_BANNER_MS = 2600;
const CHEST_IDLE_HINT_DELAY_MS = 5000;

const USERNAME_STORAGE_KEY = "freestyle_king_username_v1";
const STATS_STORAGE_KEY = "freestyle_king_stats_v1";
const DUEL_SESSION_KEY = "freestyle_king_duel_session_v1";
const QUESTION_TIMER_KEY = "freestyle_king_qtimer_v1";
const AUTH_SESSION_KEY = "freestyle_king_auth_session_v1";
const MEDALS_STORAGE_KEY = "freestyle_king_medals_v1";

const DIFFICULTY_TIME_LIMITS = {
  facil: 20,
  medio: 25,
  dificil: 30,
};

const CATEGORY_LABELS = {
  campeon_subcampeon: "Campeón/Subcampeón",
  completar_rima: "Completar la rima",
  quien_lo_dijo: "¿Quién lo dijo?",
  quien_lo_hizo: "¿Quién lo hizo?",
  curiosidades: "Curiosidades",
};

const DIFFICULTY_LABELS = {
  facil: "Fácil",
  medio: "Medio",
  dificil: "Difícil",
};

const DUEL_MODE_LABELS = {
  clasico: "Clásico",
  flash: "Flash",
  tanda: "Tanda",
};

