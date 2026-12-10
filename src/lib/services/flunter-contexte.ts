/**
 * =============================================================================
 *  Service — Le contexte CRM d'un contact envoyé à Flunter (10/12/2026)
 * =============================================================================
 *  LIT, n'écrit rien : il RAPPELLE les deux lectures qui font foi pour un
 *  appel — « Avant d'appeler » (`lireAvantAppel` : tentatives, derniers
 *  échanges, échange avec un autre contact du compte) et l'aide à l'appel
 *  (`lireAideAppel` : les phrases d'accroche) —, avec le contexte de qui
 *  envoie. Ce qu'une personne ne lit pas dans le CRM ne part donc pas chez
 *  Flunter : même périmètre, même interlocuteur anonymisé (« un autre
 *  interlocuteur »). Le tri de ce qui peut sortir est dans
 *  `src/lib/flunter/contexte.ts` (pur).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { accrocheSure, type FaitsContexteFlunter } from "@/lib/flunter/contexte";
import { lireAideAppel } from "@/lib/services/aide-appel";
import { lireAvantAppel } from "@/lib/services/avant-appel";
import type { Contexte } from "@/lib/services/contexte";

/** Les faits du contexte d'un contact ; `null` s'il n'est pas lisible par qui envoie. */
export async function faitsContexteFlunter(contactId: string, contexte: Contexte, maintenant: Date): Promise<FaitsContexteFlunter | null> {
  const avant = await lireAvantAppel(contactId, contexte, maintenant);
  if (!avant.succes) return null;
  // L'aide à l'appel a son interrupteur (AIDE_APPEL) : éteinte, pas d'accroche.
  const aide = await lireAideAppel(contactId, contexte, maintenant);
  const dernier = avant.donnees.echanges[0] ?? null;
  const surLeCompte = avant.donnees.compte;
  return {
    tentatives: avant.donnees.tentatives,
    dernier: dernier ? { le: dernier.le, resultat: dernier.resultat.libelle, qui: dernier.qui } : null,
    societe: surLeCompte
      ? {
          le: surLeCompte.echange.le,
          resultat: surLeCompte.echange.resultat.libelle,
          rendezVous: surLeCompte.echange.rendezVous,
          interlocuteur: surLeCompte.interlocuteur,
          par: surLeCompte.par,
        }
      : null,
    accroche: aide.succes && !aide.donnees.opposition?.contact ? accrocheSure(aide.donnees.phrases) : null,
    // 10/12/2026 : le profil LinkedIn de la fiche, déjà lisible (ci-dessus).
    linkedin: (await db.contact.findUnique({ where: { id: contactId }, select: { linkedinUrl: true } }))?.linkedinUrl ?? null,
  };
}
