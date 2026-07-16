/**
 * Role display nouns. API / account_type stay "Trainer" | "Trainee".
 *
 * English product language: Expert / Enthusiast.
 * Other locales may override via `terminology.*` i18n keys.
 *
 * Live lesson + notifications: prefer the person's name when known.
 */

import i18n from "i18next";

type TerminologyKey = "trainer" | "trainerPlural" | "trainee" | "traineePlural";

const FALLBACKS: Record<string, Record<TerminologyKey, string>> = {
  en: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
  fr: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
  es: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
  ar: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
  ja: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
  zh: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
  ko: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
  de: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
  ru: {
    trainer: "Expert",
    trainerPlural: "Experts",
    trainee: "Enthusiast",
    traineePlural: "Enthusiasts",
  },
};

/**
 * Resolve a role term for the current i18n language.
 * Lookup: i18n `terminology.{key}` → language table → English.
 */
export function getRoleTerm(key: TerminologyKey): string {
  const i18nKey = `terminology.${key}`;
  const fromI18n = i18n.t(i18nKey, { defaultValue: "" });
  if (typeof fromI18n === "string" && fromI18n && fromI18n !== i18nKey) {
    return fromI18n;
  }
  const lang = (i18n.language ?? "en").split("-")[0];
  return FALLBACKS[lang]?.[key] ?? FALLBACKS.en[key];
}

export const ROLE_LABEL = {
  get expert() {
    return getRoleTerm("trainer");
  },
  get enthusiast() {
    return getRoleTerm("trainee");
  },
} as const;

export function roleNoun(isTrainer: boolean): string {
  return isTrainer ? getRoleTerm("trainer") : getRoleTerm("trainee");
}

export function roleNounFromAccountType(
  accountType: string | null | undefined
): string {
  const t = String(accountType ?? "").toLowerCase();
  if (t === "trainer" || t === "coach" || t === "expert") return getRoleTerm("trainer");
  return getRoleTerm("trainee");
}

/** Prefer a person's name; otherwise Expert / Enthusiast. */
export function displayNameOrRole(
  name: string | null | undefined,
  role: "expert" | "enthusiast" | "trainer" | "trainee"
): string {
  const n = String(name ?? "").trim();
  if (n) return n;
  if (role === "expert" || role === "trainer") return getRoleTerm("trainer");
  return getRoleTerm("trainee");
}

/** Possessive partner phrase when no name is available ("your Expert"). */
export function yourPartnerRole(isLocalTrainer: boolean): string {
  return isLocalTrainer
    ? `your ${getRoleTerm("trainee")}`
    : `your ${getRoleTerm("trainer")}`;
}

const LEGACY_ROLE_REPLACEMENTS: Array<[RegExp, TerminologyKey]> = [
  [/\bTrainers\b/g, "trainerPlural"],
  [/\bTrainees\b/g, "traineePlural"],
  [/\bTrainer\b/g, "trainer"],
  [/\bTrainee\b/g, "trainee"],
  [/\btrainers\b/g, "trainerPlural"],
  [/\btrainees\b/g, "traineePlural"],
  [/\btrainer\b/g, "trainer"],
  [/\btrainee\b/g, "trainee"],
  [/\bCoaches\b/g, "trainerPlural"],
  [/\bCoach\b/g, "trainer"],
  [/\bcoaches\b/g, "trainerPlural"],
  [/\bcoach\b/g, "trainer"],
];

/**
 * Rewrite legacy API / push strings that still say Trainer, Trainee, or coach.
 * ponytail: regex sweep — add new patterns here instead of one-off UI fixes.
 */
export function replaceLegacyRoleTerms(text: string): string {
  if (!text) return text;
  let out = text;
  for (const [pattern, key] of LEGACY_ROLE_REPLACEMENTS) {
    const term = getRoleTerm(key);
    out = out.replace(pattern, (match) => {
      if (match[0] === match[0].toUpperCase()) {
        return term.charAt(0).toUpperCase() + term.slice(1);
      }
      return term;
    });
  }
  return out;
}
