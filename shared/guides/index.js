// Aggregator, validator and lookup helpers for Lodalite's per-game guide data.
//
// The four group files are authored independently. This module never throws
// for placeholder or partially authored group files: it validates each entry,
// keeps only valid entries, and records validation problems for tests/tools.

import classic from "./classic.js";
import strategy from "./strategy.js";
import cards from "./cards.js";
import wordSolo from "./word-solo.js";
import expansion from "./expansion.js";

export const FAMILIES = [
  "Classic",
  "Strategy",
  "Cards & Dice",
  "Word & Hidden",
  "Solo",
];

export const MODES = ["two-seat", "euchre", "local-four", "solo"];

export const GROUP_DEFINITIONS = [
  {
    key: "classic",
    label: "Classic",
    ids: [
      "tic-tac-toe",
      "checkers",
      "chess",
      "gem-miner",
      "xiangqi",
      "siziqi",
      "reversi",
      "nine-mens-morris",
      "dots-and-boxes",
      "gomoku",
    ],
  },
  {
    key: "strategy",
    label: "Strategy",
    ids: [
      "backgammon",
      "go",
      "pentago",
      "quoridor",
      "quarto",
      "set",
      "mancala",
      "chinese-checkers",
      "hive",
      "ludo",
    ],
  },
  {
    key: "cards",
    label: "Cards & Dice",
    ids: [
      "solitaire",
      "euchre",
      "hearts",
      "gin-rummy",
      "crazy-eights",
      "spades",
      "cribbage",
      "dominoes",
      "yacht",
    ],
  },
  {
    key: "word-solo",
    label: "Word & Solo",
    ids: [
      "battleship",
      "liars-dice",
      "word-hunt",
      "mastermind",
      "mahjong-solitaire",
      "peg-solitaire",
      "sudoku",
      "word-duel",
      "coup",
    ],
  },
  {
    key: "expansion",
    label: "Expansion",
    ids: [
      "hex",
      "onitama",
      "abalone",
      "blokus",
      "tsuro",
      "love-letter",
      "skull",
      "farkle",
      "freecell",
      "2048",
      "kenken",
      "spelling-bee",
    ],
  },
];

export const EXPECTED_GAME_IDS = GROUP_DEFINITIONS.flatMap(
  (group) => group.ids,
);

export const REQUIRED_MODES = Object.freeze({
  "tic-tac-toe": "two-seat",
  checkers: "two-seat",
  chess: "two-seat",
  "gem-miner": "two-seat",
  xiangqi: "two-seat",
  siziqi: "two-seat",
  "gin-rummy": "two-seat",
  backgammon: "two-seat",
  reversi: "two-seat",
  "nine-mens-morris": "two-seat",
  "dots-and-boxes": "two-seat",
  battleship: "two-seat",
  "word-hunt": "two-seat",
  cribbage: "two-seat",
  dominoes: "two-seat",
  yacht: "two-seat",
  gomoku: "two-seat",
  quarto: "two-seat",
  mancala: "two-seat",
  "chinese-checkers": "two-seat",
  go: "two-seat",
  pentago: "two-seat",
  quoridor: "two-seat",
  set: "two-seat",
  hive: "two-seat",
  "word-duel": "two-seat",
  euchre: "euchre",
  hearts: "local-four",
  "crazy-eights": "local-four",
  "liars-dice": "local-four",
  spades: "local-four",
  ludo: "local-four",
  coup: "local-four",
  solitaire: "solo",
  mastermind: "solo",
  "mahjong-solitaire": "solo",
  "peg-solitaire": "solo",
  sudoku: "solo",
  hex: "two-seat",
  onitama: "two-seat",
  abalone: "two-seat",
  blokus: "two-seat",
  tsuro: "two-seat",
  "love-letter": "local-four",
  skull: "local-four",
  farkle: "two-seat",
  freecell: "solo",
  "2048": "solo",
  kenken: "solo",
  "spelling-bee": "solo",
});

export const CHAR_LIMITS = Object.freeze({
  name: 80,
  summary: 180,
  rule: 190,
  control: 180,
  advice: 190,
  alias: 120,
});

export const LIST_COUNTS = Object.freeze({
  rules: [4, 7],
  controls: [3, 7],
  advice: [3, 5],
});

const RAW_SOURCES = {
  classic,
  strategy,
  cards,
  "word-solo": wordSolo,
  expansion,
};

function plainTextCheck(value, label, max, errors) {
  if (typeof value !== "string") {
    errors.push(`${label} must be a string`);
    return "";
  }
  const trimmed = value.trim();
  if (!trimmed) {
    errors.push(`${label} must be non-empty`);
    return "";
  }
  if (trimmed.length > max) {
    errors.push(`${label} is ${trimmed.length} chars (max ${max})`);
  }
  if (/<[^>]*>/.test(trimmed)) {
    errors.push(`${label} must be plain text (no HTML)`);
  }
  if (
    trimmed.includes("NaN") ||
    trimmed.includes("undefined") ||
    /\[object\s+Object\]/.test(trimmed)
  ) {
    errors.push(`${label} contains an invalid value`);
  }
  if (/[\r\n\t]/.test(trimmed)) {
    errors.push(`${label} must be a single line`);
  }
  return trimmed;
}

function textListCheck(value, label, max, counts, errors) {
  if (!Array.isArray(value)) {
    errors.push(`${label} must be an array`);
    return [];
  }
  if (counts) {
    const [min, maxCount] = counts;
    if (value.length < min || value.length > maxCount) {
      errors.push(
        `${label} must have ${min}-${maxCount} items (got ${value.length})`,
      );
    }
  }
  const out = [];
  value.forEach((item, index) => {
    const checked = plainTextCheck(
      item,
      `${label}[${index}]`,
      max,
      errors,
    );
    if (checked) out.push(checked);
  });
  return out;
}

/**
 * Validate one guide entry against the contract schema.
 * Returns { errors, value }; value is a sanitized copy when valid, else null.
 */
export function validateGuideEntry(id, entry) {
  const errors = [];
  if (!EXPECTED_GAME_IDS.includes(id)) {
    errors.push(`unexpected game id "${String(id)}"`);
  }
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    errors.push("entry must be an object");
    return { errors, value: null };
  }

  const name = plainTextCheck(
    entry.name,
    "name",
    CHAR_LIMITS.name,
    errors,
  );
  const family = typeof entry.family === "string" ? entry.family.trim() : "";
  if (!FAMILIES.includes(family)) {
    errors.push(`family "${family}" is not allowed`);
  }
  const mode = typeof entry.mode === "string" ? entry.mode.trim() : "";
  if (!MODES.includes(mode)) {
    errors.push(`mode "${mode}" is not allowed`);
  } else if (REQUIRED_MODES[id] && mode !== REQUIRED_MODES[id]) {
    errors.push(
      `mode "${mode}" does not match required mode "${REQUIRED_MODES[id]}"`,
    );
  }

  let aliases = [];
  if (!Array.isArray(entry.aliases)) {
    errors.push("aliases must be an array");
  } else {
    entry.aliases.forEach((alias, index) => {
      const checked = plainTextCheck(
        alias,
        `aliases[${index}]`,
        CHAR_LIMITS.alias,
        errors,
      );
      if (checked && !aliases.includes(checked)) aliases.push(checked);
    });
  }

  const summary = plainTextCheck(
    entry.summary,
    "summary",
    CHAR_LIMITS.summary,
    errors,
  );
  const rules = textListCheck(
    entry.rules,
    "rules",
    CHAR_LIMITS.rule,
    LIST_COUNTS.rules,
    errors,
  );
  const controls = textListCheck(
    entry.controls,
    "controls",
    CHAR_LIMITS.control,
    LIST_COUNTS.controls,
    errors,
  );
  const advice = textListCheck(
    entry.advice,
    "advice",
    CHAR_LIMITS.advice,
    LIST_COUNTS.advice,
    errors,
  );

  if (id === "gem-miner") {
    if (entry.alsoSolo !== true) {
      errors.push("gem-miner must set alsoSolo: true");
    }
  } else if (entry.alsoSolo === true) {
    errors.push("only gem-miner may set alsoSolo");
  }

  if (errors.length) {
    return { errors, value: null };
  }

  const value = {
    id,
    name,
    family,
    mode,
    aliases,
    summary,
    rules,
    controls,
    advice,
  };
  if (id === "gem-miner") value.alsoSolo = true;
  return { errors, value };
}

/**
 * Build the canonical guide map from group source objects.
 * Accepts either the default group modules or synthetic fixtures for tests.
 */
export function buildGuides(sources = RAW_SOURCES) {
  const source =
    sources && typeof sources === "object" ? sources : RAW_SOURCES;
  const guides = Object.create(null);
  const errors = [];
  const missing = [];
  const groups = {};

  for (const definition of GROUP_DEFINITIONS) {
    const raw = source[definition.key];
    const entries =
      raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    if (
      raw !== undefined &&
      (raw === null || typeof raw !== "object" || Array.isArray(raw))
    ) {
      errors.push({
        group: definition.key,
        id: null,
        errors: ["group module must export a plain object"],
      });
    }
    let count = 0;
    for (const id of definition.ids) {
      if (!Object.prototype.hasOwnProperty.call(entries, id)) {
        missing.push(id);
        continue;
      }
      const result = validateGuideEntry(id, entries[id]);
      if (result.errors.length || !result.value) {
        errors.push({
          group: definition.key,
          id,
          errors: result.errors.length
            ? result.errors
            : ["entry was invalid"],
        });
        continue;
      }
      guides[id] = result.value;
      count += 1;
    }
    groups[definition.key] = {
      key: definition.key,
      label: definition.label,
      expected: definition.ids.length,
      present: count,
    };
  }

  const list = EXPECTED_GAME_IDS.filter((id) => Boolean(guides[id])).map(
    (id) => guides[id],
  );
  return {
    guides,
    list,
    errors,
    missing,
    groups,
    complete:
      list.length === EXPECTED_GAME_IDS.length &&
      errors.length === 0 &&
      missing.length === 0,
  };
}

const BUILT = buildGuides();

export const GUIDES = BUILT.guides;
export const GUIDE_LIST = BUILT.list;
export const GUIDE_ERRORS = BUILT.errors;
export const MISSING_GAME_IDS = BUILT.missing;
export const GROUPS = BUILT.groups;
export const IS_COMPLETE = BUILT.complete;

export function getGuide(id) {
  const key = typeof id === "string" ? id.trim() : "";
  if (!key) return null;
  return Object.prototype.hasOwnProperty.call(GUIDES, key)
    ? GUIDES[key]
    : null;
}

export function hasGuide(id) {
  return Boolean(getGuide(id));
}

export function findFamily(value) {
  const wanted = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  if (!wanted) return null;
  return (
    FAMILIES.find((family) => family.toLowerCase() === wanted) || null
  );
}

export function guidesForFamily(family) {
  const canonical = findFamily(family);
  if (!canonical) return [];
  return GUIDE_LIST.filter((guide) => guide.family === canonical);
}

export default GUIDES;
