/**
 * =============================================================================
 *  « Nouvelle liste depuis cette sélection » (décision de Louis du 11/12/2026)
 * =============================================================================
 *  Les critères du Mode appel (métier, secteur, séniorité, localisation,
 *  entreprise, recherche…) deviennent, d'un clic, une liste de prospection.
 *
 *  - LA SÉLECTION EST CELLE DU MODE APPEL : `selectionnerProspects`, la même
 *    que la session d'appels et que l'export (règle 21) — donc déjà dans le
 *    périmètre, la portée et les sociétés de qui demande (règles 17, 32).
 *    Aucune seconde requête.
 *  - LA PORTE D'ENTRÉE D'UNE LISTE NE CHANGE PAS : `refusDEntreeEnMasse`
 *    (`listes.ts`), la règle de `basculerContactDansListe` et
 *    d'`ajouterContactsAListe` — opposition (règle 4), archive, compte client
 *    (lot 9b), réservation d'un collègue (règle 54) —, lue en lot. Chaque
 *    écarté est NOMMÉ, avec sa raison.
 *  - UN INSTANTANÉ : la liste garde les contacts qui correspondent À CET
 *    INSTANT. Le « dynamique » reste le filtre enregistré (règle 74).
 *  - UN PLAFOND, JAMAIS UNE COUPE : au-delà de `LIGNES_EXPORT_MAX` (l'export,
 *    règle 52), REFUS avec le nombre — jamais une liste tronquée en silence.
 *  - TOUT OU RIEN, JOURNALISÉ (règle 9) : la liste (création, objet `LISTE`)
 *    et chaque rattachement (champ « Listes » du contact, avant / après) dans
 *    UNE transaction. Jamais en « voir comme » (`exigerDroit`).
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { brutDe, lireFiltresBase, resoudreMoi, type FiltresBase } from "@/lib/filtres-prospection";
import { schemaListe } from "@/lib/validations";
import { nomComplet } from "@/lib/utils";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserCreation, journaliserModificationsEnMasse } from "@/lib/services/journal";
import { refusDEntreeEnMasse, type BilanAjoutEnMasse } from "@/lib/services/listes";
import { selectionnerProspects } from "@/lib/services/prospection";
import { LIGNES_EXPORT_MAX } from "@/lib/services/exports-listes";

/** Le plafond de l'export (règle 52) : au-delà, on resserre les critères. */
export const LISTE_DEPUIS_SELECTION_MAX = LIGNES_EXPORT_MAX;

/** PostgreSQL plafonne les paramètres d'une requête : les rattachements partent par paquets. */
const TAILLE_PAQUET = 1_000;

const schemaListeDepuisSelection = schemaListe.extend({
  /** Les critères, tels que l'adresse du Mode appel les porte (`versRequete`). */
  requete: z.string().max(4_000).default(""),
});

export type BilanListeDepuisSelection = BilanAjoutEnMasse & {
  liste: { id: string; nom: string };
};

/** Les critères d'une adresse, lus comme la page du Mode appel les lit. */
async function filtresDeLaRequete(requete: string, contexte: Contexte): Promise<FiltresBase> {
  const lus = resoudreMoi(lireFiltresBase(brutDe(new URLSearchParams(requete))), contexte.utilisateurId);
  // Une liste qui n'existe plus ne filtre pas (même garde que la page).
  if (lus.listeId && !(await db.liste.findUnique({ where: { id: lus.listeId }, select: { id: true } }))) {
    return { ...lus, listeId: null };
  }
  return lus;
}

export async function creerListeDepuisSelection(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanListeDepuisSelection>> {
  const analyse = schemaListeDepuisSelection.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { requete, ...donneesListe } = analyse.data;

  // Le droit d'abord : sans lui (ou en « voir comme »), on ne lit rien.
  const refusDroit = exigerDroit(contexte, "creer", "LISTE");
  if (refusDroit) return refusDroit;

  const filtres = await filtresDeLaRequete(requete, contexte);
  const selection = await selectionnerProspects(filtres, contexte, { maintenant });

  // Tous les contacts que la sélection MONTRE : ceux qu'on appelle, dans
  // l'ordre d'appel, puis ceux qu'elle affiche avec leur motif (client,
  // réservé) — que la porte d'entrée écartera en les nommant.
  const affiches = selection.comptes.flatMap((compte) => compte.prospects.map((prospect) => prospect.id));
  const ids = [...new Set([...selection.ordre, ...affiches])];
  if (ids.length === 0) return echec("Aucun contact ne correspond à cette sélection : la liste n'a pas été créée.");
  if (ids.length > LISTE_DEPUIS_SELECTION_MAX) {
    return echec(
      `${ids.length.toLocaleString("fr-FR")} contacts correspondent : c'est plus que les ${LISTE_DEPUIS_SELECTION_MAX.toLocaleString("fr-FR")} ` +
        "qu'une liste peut recevoir d'un coup. Resserrez les critères — la liste n'est jamais coupée en silence.",
    );
  }

  const refus = await refusDEntreeEnMasse(ids, contexte, maintenant);
  const contacts = await db.contact.findMany({
    where: { id: { in: ids } },
    select: { id: true, prenom: true, nom: true, listes: { select: { liste: { select: { nom: true } } } } },
  });
  const parId = new Map(contacts.map((contact) => [contact.id, contact]));

  const entrants = ids.filter((id) => !refus.has(id) && parId.has(id));
  const ecartes = ids
    .filter((id) => refus.has(id) || !parId.has(id))
    .map((id) => {
      const contact = parId.get(id);
      return {
        contactId: id,
        nom: contact ? nomComplet(contact.prenom, contact.nom) : "Contact introuvable",
        raison: refus.get(id)?.message ?? "Ce contact n'existe plus.",
      };
    });

  const noms = (listes: string[]) => (listes.length > 0 ? [...listes].sort((a, b) => a.localeCompare(b, "fr")).join(", ") : null);

  const liste = await db.$transaction(
    async (transaction) => {
      const creee = await transaction.liste.create({
        data: { ...donneesListe, creeParId: contexte.utilisateurId },
        select: { id: true, nom: true },
      });
      await journaliserCreation(transaction, "LISTE", creee.id, contexte);
      for (let debut = 0; debut < entrants.length; debut += TAILLE_PAQUET) {
        await transaction.contactDansListe.createMany({
          data: entrants.slice(debut, debut + TAILLE_PAQUET).map((contactId) => ({ contactId, listeId: creee.id })),
          skipDuplicates: true,
        });
      }
      await journaliserModificationsEnMasse(
        transaction,
        "CONTACT",
        entrants.map((contactId) => {
          const avant = (parId.get(contactId)?.listes ?? []).map(({ liste: l }) => l.nom);
          return { objetId: contactId, avant: { listes: noms(avant) }, apres: { listes: noms([...avant, creee.nom]) } };
        }),
        contexte,
      );
      return creee;
    },
    // Des milliers de lignes d'un geste : la transaction a besoin de temps.
    { timeout: 120_000, maxWait: 10_000 },
  );

  return reussite({ liste, ajoutes: entrants.length, ecartes });
}
