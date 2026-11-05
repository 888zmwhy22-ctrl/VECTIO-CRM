/**
 * =============================================================================
 *  Sur quelle base l'application est-elle branchée ?
 * =============================================================================
 *  Réponse du bandeau « Base réelle » / « Base démo » (`layout.tsx`). Elle ne
 *  vient PAS du `.env` : après `npm run base:reelle`, le `.env` désigne la
 *  nouvelle base alors que l'application, tant qu'on ne l'a pas relancée,
 *  écrit encore dans l'ancienne (`src/lib/db.ts` garde sa connexion). Un
 *  bandeau qui lirait le `.env` mentirait précisément au moment où l'on s'en
 *  sert. On demande donc au serveur, par la connexion même que l'application
 *  utilise.
 *
 *  Une requête par démarrage, pas par page : la connexion ne change pas sans
 *  redémarrage, la réponse non plus.
 *
 *  En ligne, rien : la question « démo ou réelle ? » n'a de sens que sur un
 *  poste, et le code n'a pas à savoir où il tourne (règle 13) — c'est
 *  `estBaseLocale` qui le sait, à sa place.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { estBaseLocale } from "@/lib/garde-base-locale";
import { lireIdentiteDeLaBase, type IdentiteDeBase } from "@/lib/garde-base-reelle";

const memoire = globalThis as unknown as {
  baseActive: { client: typeof db; identite: Promise<IdentiteDeBase | null> } | undefined;
};

export function lireBaseActive(): Promise<IdentiteDeBase | null> {
  if (!estBaseLocale()) return Promise.resolve(null);
  if (memoire.baseActive?.client !== db) {
    memoire.baseActive = {
      client: db,
      // Une base injoignable ne doit pas faire tomber chaque page : le reste
      // du gabarit le dira bien assez.
      identite: lireIdentiteDeLaBase(db).catch(() => null),
    };
  }
  return memoire.baseActive.identite;
}
