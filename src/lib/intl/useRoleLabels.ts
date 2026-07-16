import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  getRoleTerm,
  roleNoun,
  roleNounFromAccountType,
  yourPartnerRole,
} from "./terminology";

/** Reactive role nouns — re-resolves when the app language changes. */
export function useRoleLabels() {
  const { i18n } = useTranslation();
  const lang = i18n.language;

  return useMemo(
    () => ({
      expert: getRoleTerm("trainer"),
      expertPlural: getRoleTerm("trainerPlural"),
      enthusiast: getRoleTerm("trainee"),
      enthusiastPlural: getRoleTerm("traineePlural"),
      roleNoun,
      roleNounFromAccountType,
      yourPartnerRole,
    }),
    [lang]
  );
}
