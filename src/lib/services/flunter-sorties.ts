/**
 * =============================================================================
 *  Service — Un contact qui SORT d'une liste sort de sa campagne Flunter
 * =============================================================================
 *  Lot « Listes par BM », lot 2 (décisions de Louis du 16/12/2026). Toute
 *  sortie de liste — retirer, déplacer, P+ (qui sort de toutes les listes),
 *  « Terminer la liste », supprimer la liste — retire le contact de la
 *  campagne Flunter de CETTE liste, tout de suite. Si Flunter refuse (panne,
 *  limite d'appels), c'est « à faire » : refait au prochain passage.
 *
 *  ON RATTRAPE L'ÉTAT, pas les portes (même raisonnement que les opposés,
 *  `signalerOppositionsAFlunter`) : un membre ENCORE ACTIF d'une campagne
 *  (`membres_campagnes_flunter.retireLe` vide) doit en sortir quand
 *    · le contact n'est plus dans la liste de la campagne ;
 *    · la liste est terminée ;
 *    · la campagne a été remplacée par celle du BM de la liste ;
 *    · le contact est DÉJÀ RENCONTRÉ (liste de rôle `DEJA_RENCONTRE`) et la
 *      campagne est FROIDE — celle d'une liste ordinaire (règle 94, 21/12/2026).
 *      Il reste dans la liste du CRM (règle 79) ; seule la campagne le rend,
 *      pour que Flunter ne le rappelle pas à froid.
 *  Ce qui est « à faire » se lit donc toujours en base, sans file d'attente
 *  à tenir : la porte oubliée n'existe pas.
 *
 *  Sans `ENVOI_FLUNTER` ou sans clé : rien ne part chez Flunter. (L'ancien
 *  interrupteur `LISTES_PAR_BM` a été retiré le 18/12/2026 : la règle vaut
 *  partout.)
 *
 *  Une PROTECTION, sans droit à vérifier (comme le rattrapage des opposés) :
 *  elle ne touche que des campagnes et la colonne technique `retireLe`.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { estBloquant, PAUSE_ENTRE_ECRITURES, retirerDeLaCampagne } from "@/lib/flunter/ecriture";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { contactsDejaRencontres } from "@/lib/services/reservations";

/** Juste après un geste : peu de retraits, pour que l'écran réponde vite. */
export const RETRAITS_IMMEDIATS = 20;
/** Au plus tant de retraits par passage (limite horaire de Flunter). */
export const RETRAITS_PAR_PASSAGE = 100;
const BUDGET_MS = 60_000;

export type OptionsSorties = {
  lire?: LecteurFlunter;
  maintenant?: Date;
  pause?: number;
  /** Seulement les campagnes de cette liste. */
  listeId?: string;
  /** Seulement ces contacts. */
  contactIds?: readonly string[];
  /** TOUS les membres des campagnes de `listeId` (la liste va être supprimée). */
  toutDeLaListe?: boolean;
  /** Au plus tant de retraits. */
  max?: number;
  chrono?: () => number;
};

export type BilanSorties = {
  retires: number;
  /** Ce qui reste à retirer (dans le périmètre demandé). */
  restants: number;
  /** Pourquoi Flunter a arrêté, s'il l'a fait. */
  arret: string | null;
};

const attendre = (ms: number) => (ms > 0 ? new Promise<void>((fin) => setTimeout(fin, ms)) : Promise.resolve());

function lotActif(): boolean {
  return !refusFonctionEteinte("ENVOI_FLUNTER") && !!secretDeLEnvironnement("FLUNTER_CLE_API");
}

type MembreASortir = { campagneId: string; contactId: string; campagneUuid: string; flunterUuid: string | null };

/** Les membres actifs qui doivent sortir de leur campagne — calculés, jamais stockés. */
export async function membresASortir(
  filtre: { listeId?: string; contactIds?: readonly string[]; toutDeLaListe?: boolean } = {},
): Promise<MembreASortir[]> {
  const membres = await db.membreCampagneFlunter.findMany({
    where: {
      retireLe: null,
      ...(filtre.contactIds ? { contactId: { in: [...filtre.contactIds] } } : {}),
      ...(filtre.listeId ? { campagne: { is: { listeId: filtre.listeId } } } : {}),
    },
    orderBy: [{ ajouteLe: "asc" }, { contactId: "asc" }],
    select: {
      campagneId: true,
      contactId: true,
      campagne: { select: { campagneUuid: true, listeId: true, remplaceeLe: true, liste: { select: { termineeLe: true, role: true } } } },
      contact: { select: { contactFlunter: { select: { flunterUuid: true } } } },
    },
  });
  if (membres.length === 0) return [];
  const versSortie = (m: (typeof membres)[number]): MembreASortir => ({
    campagneId: m.campagneId,
    contactId: m.contactId,
    campagneUuid: m.campagne.campagneUuid,
    flunterUuid: m.contact.contactFlunter?.flunterUuid ?? null,
  });
  if (filtre.toutDeLaListe && filtre.listeId) return membres.map(versSortie);
  const dansLaListe = new Set(
    (
      await db.contactDansListe.findMany({
        where: { contactId: { in: [...new Set(membres.map((m) => m.contactId))] }, listeId: { in: [...new Set(membres.map((m) => m.campagne.listeId))] } },
        select: { contactId: true, listeId: true },
      })
    ).map((l) => `${l.listeId}|${l.contactId}`),
  );
  const dejaRencontres = await contactsDejaRencontres(
    membres.filter((m) => m.campagne.liste.role !== ROLE_DEJA_RENCONTRE).map((m) => m.contactId),
  );
  return membres
    .filter(
      (m) =>
        m.campagne.remplaceeLe !== null ||
        m.campagne.liste.termineeLe !== null ||
        !dansLaListe.has(`${m.campagne.listeId}|${m.contactId}`) ||
        (m.campagne.liste.role !== ROLE_DEJA_RENCONTRE && dejaRencontres.has(m.contactId)),
    )
    .map(versSortie);
}

/** Combien de contacts d'une liste attendent encore leur retrait de Flunter (0 interrupteur éteint). */
export async function compterSortiesAFaire(listeId: string): Promise<number> {
  return (await membresASortir({ listeId })).length;
}

/**
 * Retire de leur campagne les membres qui doivent en sortir. Ne LÈVE jamais :
 * une panne laisse le reste « à faire », relu au prochain passage.
 */
export async function retirerLesSortisDesCampagnes(options: OptionsSorties = {}): Promise<BilanSorties> {
  const bilan: BilanSorties = { retires: 0, restants: 0, arret: null };
  if (!lotActif()) return bilan;
  const cle = secretDeLEnvironnement("FLUNTER_CLE_API") as string;
  const lire = options.lire ?? (fetch as unknown as LecteurFlunter);
  const maintenant = options.maintenant ?? new Date();
  const pause = options.pause ?? PAUSE_ENTRE_ECRITURES;
  const chrono = options.chrono ?? (() => Date.now());
  const debut = chrono();
  const max = options.max ?? RETRAITS_PAR_PASSAGE;
  try {
    const aSortir = await membresASortir({ listeId: options.listeId, contactIds: options.contactIds, toutDeLaListe: options.toutDeLaListe });
    let traites = 0;
    for (const membre of aSortir) {
      if (traites >= max || chrono() - debut > BUDGET_MS) break;
      traites += 1;
      if (membre.flunterUuid) {
        const retrait = await retirerDeLaCampagne(lire, cle, membre.campagneUuid, membre.flunterUuid);
        await attendre(pause);
        if (!retrait.succes) {
          if (estBloquant(retrait)) {
            bilan.arret = retrait.message;
            break;
          }
          continue;
        }
      }
      // Sans identifiant Flunter, il n'a jamais pu y être : on le note sorti.
      const fait = await db.membreCampagneFlunter.updateMany({
        where: { campagneId: membre.campagneId, contactId: membre.contactId, retireLe: null },
        data: { retireLe: maintenant },
      });
      bilan.retires += fait.count;
    }
    bilan.restants = Math.max(0, aSortir.length - bilan.retires);
  } catch (erreur) {
    console.error("[flunter] retrait des contacts sortis en échec :", erreur);
  }
  return bilan;
}

/**
 * Juste après un geste qui sort des contacts d'une liste : une poignée de
 * retraits tout de suite, le reste au prochain passage. Ne lève jamais, ne
 * fait rien interrupteur éteint.
 */
export async function retirerDeFlunterApresSortie(contactIds: readonly string[], options: OptionsSorties = {}): Promise<BilanSorties> {
  if (contactIds.length === 0 || !lotActif()) return { retires: 0, restants: 0, arret: null };
  return retirerLesSortisDesCampagnes({ ...options, contactIds, max: options.max ?? RETRAITS_IMMEDIATS });
}

/**
 * Avant de SUPPRIMER une liste (ses campagnes partent avec elle, en cascade) :
 * tous ses contacts quittent ses campagnes. Rend le nombre qui n'a pas pu
 * sortir — la suppression est alors refusée, pour ne pas perdre leur trace.
 * 0 interrupteur éteint, ou sans clé (rien n'a pu partir chez Flunter).
 */
export async function viderLesCampagnesDeLaListe(listeId: string, options: OptionsSorties = {}): Promise<number> {
  if (!lotActif()) return 0;
  const avant = await membresASortir({ listeId, toutDeLaListe: true });
  if (avant.length === 0) return 0;
  const bilan = await retirerLesSortisDesCampagnes({ ...options, listeId, toutDeLaListe: true, max: Number.MAX_SAFE_INTEGER });
  return Math.max(0, avant.length - bilan.retires);
}
