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
 *  - DEPUIS LE MODE APPEL, LA PORTE D'ENTRÉE D'UNE LISTE NE CHANGE PAS : `refusDEntreeEnMasse`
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
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserCreation, journaliserModificationsEnMasse } from "@/lib/services/journal";
import { CHAMPS_DROITS, refusDEntreeEnMasse, type BilanAjoutEnMasse } from "@/lib/services/listes";
import { bmDeLaListe, refusDeListeActive } from "@/lib/services/listes-actives";
import { selectionnerProspects } from "@/lib/services/prospection";
import { idsDesContacts } from "@/lib/services/contacts";
import { brutDeLaRequete, filtresContactsDeLAdresse } from "@/lib/filtres-contacts";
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
  /** Déjà dans la liste : ni dupliqués ni journalisés, comptés à part (toujours 0 à la création). */
  dejaPresents: number;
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
  if (ids.length > LISTE_DEPUIS_SELECTION_MAX) return tropDeContacts(ids.length);
  const refus = await refusDEntreeEnMasse(ids, contexte, maintenant);
  return ecrireDansLaListe({ creer: donneesListe }, ids, refus, contexte);
}

/**
 * Comptes & contacts (11/12/2026, demande de Louis) : les filtres de l'onglet
 * Contacts — recherche, statut, séniorité, source, entreprise — deviennent
 * une liste. Les contacts sont TOUS ceux que la vue MONTRE (`idsDesContacts`,
 * même clause, périmètre et sociétés que `listerContacts`), lus par le même
 * lecteur d'adresse que la page et l'export. Ni `selectionnerProspects` ni
 * les blocages du Mode appel : seuls les opposés et les archivés sont écartés
 * et nommés (`refusOpposesEtArchives`).
 */
export async function creerListeDepuisContacts(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<BilanListeDepuisSelection>> {
  const analyse = schemaListeDepuisSelection.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { requete, ...donneesListe } = analyse.data;

  const refusDroit = exigerDroit(contexte, "creer", "LISTE");
  if (refusDroit) return refusDroit;

  // La vue elle-même : ses filtres, son périmètre et ses sociétés (règles
  // 17, 32), archives comprises si on les affiche — pour les NOMMER.
  const filtres = filtresContactsDeLAdresse(brutDeLaRequete(requete));
  const { ids, total } = await idsDesContacts(filtres, contexte, LISTE_DEPUIS_SELECTION_MAX);
  if (total > LISTE_DEPUIS_SELECTION_MAX) return tropDeContacts(total);
  if (ids.length === 0) return echec("Aucun contact ne correspond à ces filtres : la liste n'a pas été créée.");
  return ecrireDansLaListe({ creer: donneesListe }, ids, await refusOpposesEtArchives(ids), contexte);
}

const schemaAjoutDepuisContacts = z.object({
  listeId: z.string().min(1),
  requete: z.string().max(4_000).default(""),
});

/**
 * « Ajouter depuis la base » (décision de Louis du 11/12/2026) : le pendant de
 * `creerListeDepuisContacts` vers une liste EXISTANTE. Même sélection (les
 * filtres de l'onglet Contacts, `idsDesContacts`), même porte (opposés et
 * archivés seuls écartés, nommés), même plafond, même journal. Le droit est
 * celui de MODIFIER la liste visée (`exigerDroitSurFiche`, donc rien en « voir
 * comme ») ; un contact déjà présent n'est ni dupliqué ni journalisé, il est
 * compté à part.
 */
export async function ajouterALaListeDepuisContacts(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<BilanListeDepuisSelection>> {
  const analyse = schemaAjoutDepuisContacts.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { listeId, requete } = analyse.data;

  // La liste d'abord : sans le droit de l'écrire, on ne lit aucun contact.
  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { nom: true, ...CHAMPS_DROITS } });
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
  if (refusDroit) return refusDroit;

  const filtres = filtresContactsDeLAdresse(brutDeLaRequete(requete));
  const { ids, total } = await idsDesContacts(filtres, contexte, LISTE_DEPUIS_SELECTION_MAX);
  if (total > LISTE_DEPUIS_SELECTION_MAX) return tropDeContacts(total);
  if (ids.length === 0) return echec("Aucun contact ne correspond à ces filtres : rien n'a été ajouté.");
  return ecrireDansLaListe({ liste: { id: liste.id, nom: liste.nom } }, ids, await refusOpposesEtArchives(ids), contexte);
}

/**
 * La porte de Comptes & contacts (décision de Louis du 11/12/2026) : SEULS
 * l'opposition au démarchage (règle 4) et l'archive écartent. Un client, un
 * contact suivi par un collègue entrent — la liste dit qui l'on suit, pas qui
 * l'on appelle ; le Mode appel garde ses blocages (règle 54) au moment
 * d'appeler.
 */
async function refusOpposesEtArchives(ids: string[]): Promise<Map<string, { message: string }>> {
  const refus = new Map<string, { message: string }>();
  for (let debut = 0; debut < ids.length; debut += 2_000) {
    const contacts = await db.contact.findMany({
      where: { id: { in: ids.slice(debut, debut + 2_000) }, OR: [{ optOut: true }, { archiveLe: { not: null } }] },
      select: { id: true, optOut: true },
    });
    for (const contact of contacts) {
      refus.set(
        contact.id,
        contact.optOut
          ? { message: "Ce contact s'est opposé au démarchage : il ne peut pas être ajouté à une liste." }
          : { message: "Ce contact est archivé : il ne peut pas être ajouté à une liste." },
      );
    }
  }
  return refus;
}

function tropDeContacts(nombre: number): ResultatService<never> {
  return echec(
    `${nombre.toLocaleString("fr-FR")} contacts correspondent : c'est plus que les ${LISTE_DEPUIS_SELECTION_MAX.toLocaleString("fr-FR")} ` +
      "qu'une liste peut recevoir d'un coup. Resserrez les critères — la liste n'est jamais coupée en silence.",
  );
}

/**
 * LE CŒUR COMMUN, écrit une fois : chaque écarté nommé, puis la liste et ses rattachements journalisés dans UNE
 * transaction. Le droit et la porte d'entrée sont ceux de l'appelant.
 */
async function ecrireDansLaListe(
  /** Une liste à créer, ou une liste existante (droit déjà vérifié par l'appelant). */
  cible: { creer: Omit<z.infer<typeof schemaListeDepuisSelection>, "requete"> } | { liste: { id: string; nom: string } },
  ids: string[],
  /** Les écartés de la porte de l'appelant, avec leur raison. */
  refus: Map<string, { message: string }>,
  contexte: Contexte,
): Promise<ResultatService<BilanListeDepuisSelection>> {
  // Lot « Listes par BM » : une seule liste active par contact, un compte chez
  // un seul BM — la même porte que la case et l'ajout en masse. Une liste à
  // créer a pour BM qui la crée.
  const listeVisee =
    "liste" in cible
      ? (await bmDeLaListe(cible.liste.id)) ?? { listeId: cible.liste.id, bmId: null }
      : { listeId: null, bmId: contexte.utilisateurId };
  for (const [contactId, message] of await refusDeListeActive(ids.filter((id) => !refus.has(id)), listeVisee)) {
    refus.set(contactId, { message });
  }
  const contacts = await db.contact.findMany({
    where: { id: { in: ids } },
    select: { id: true, prenom: true, nom: true, listes: { select: { liste: { select: { id: true, nom: true } } } } },
  });
  const parId = new Map(contacts.map((contact) => [contact.id, contact]));

  // Une liste existante : qui y est déjà n'entre pas une seconde fois.
  const visee = "liste" in cible ? cible.liste.id : null;
  const dejaLa = (id: string) => !!visee && (parId.get(id)?.listes ?? []).some(({ liste: l }) => l.id === visee);
  const candidats = ids.filter((id) => !refus.has(id) && parId.has(id));
  const entrants = candidats.filter((id) => !dejaLa(id));
  const dejaPresents = candidats.length - entrants.length;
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
      let creee: { id: string; nom: string };
      if ("creer" in cible) {
        creee = await transaction.liste.create({
          data: { ...cible.creer, creeParId: contexte.utilisateurId, proprietaireId: contexte.utilisateurId },
          select: { id: true, nom: true },
        });
        await journaliserCreation(transaction, "LISTE", creee.id, contexte);
      } else {
        creee = cible.liste;
      }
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

  return reussite({ liste, ajoutes: entrants.length, ecartes, dejaPresents });
}
