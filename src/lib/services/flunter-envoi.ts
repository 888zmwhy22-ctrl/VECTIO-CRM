/**
 * =============================================================================
 *  Service — Ce que le CRM écrit chez Flunter, et la relecture automatique
 * =============================================================================
 *  Décisions de Louis du 08/12/2026, qui ouvrent l'écriture vers Flunter —
 *  jusque-là le CRM ne faisait que LIRE (règle 25) :
 *
 *  1. UNE LISTE DE PROSPECTION DEVIENT UNE CAMPAGNE D'APPEL (interrupteur
 *     `ENVOI_FLUNTER`), d'un bouton, au nom de qui l'envoie. Une liste
 *     s'envoie EN ENTIER (décision de Louis du 10/12/2026) : tout contact
 *     visible (règle 17) qui a un numéro lisible et n'est pas opposé au
 *     démarchage (règle 4) part, prospect ou chez un client, suivi par un
 *     collègue ou non. « Client » dit seulement que la SOCIÉTÉ est ouverte :
 *     ce décideur-là n'a peut-être jamais été appelé. Le tri des contacts
 *     déjà travaillés se fait en COMPOSANT la liste (le Mode appel applique la
 *     règle 54), pas à l'envoi. Les deux seuls écartés sont NOMMÉS avec leur
 *     raison (règle 26), jamais écartés en silence.
 *     Renvoyer la liste n'ajoute que les nouveaux et RETIRE de la campagne
 *     ceux qui ne doivent plus être appelés. Des coordonnées sortent du CRM :
 *     l'envoi laisse sa ligne au journal (action `EXPORT`, objet `FLUNTER`),
 *     lue dans les traces d'accès.
 *
 *  2. « NE PAS APPELER » : un contact opposé au démarchage que Flunter connaît
 *     y reçoit `doNotCall` et quitte les campagnes du CRM. Plutôt que de
 *     guetter chacune des portes qui posent une opposition (fiche, import,
 *     panel, RGPD…) — la première oubliée laisserait appeler —, on rattrape
 *     L'ÉTAT : tout contact `optOut` connu de Flunter et pas encore signalé.
 *     Rattrapé avant chaque envoi et à chaque relecture automatique, donc en
 *     quelques minutes de journée de travail. Idempotent par la base
 *     (`nePasAppelerLe` posé sous condition).
 *
 *  3. LA RELECTURE AUTOMATIQUE (interrupteur `FLUNTER_AUTO`) : à l'ouverture
 *     de Ma journée et du Mode appel, les appels des deux derniers jours sont
 *     relus — pas plus d'une fois par `DELAI_ENTRE_LECTURES` et par personne,
 *     garanti par la base (mise à jour conditionnelle de `lectures_flunter`).
 *     Aucun minuteur (règle 20) : c'est une écriture déclenchée par une
 *     LECTURE, le troisième mécanisme de la règle 20 — mais au nom de la
 *     personne qui ouvre son écran, jamais en « voir comme » (on n'importe
 *     pas les appels de quelqu'un d'autre en le regardant). Une panne de
 *     Flunter ne casse jamais l'écran : elle se tait, le bouton « Importer »
 *     reste là pour la voir.
 *
 *  4. LE CONTEXTE CRM (10/12/2026) : chaque contact envoyé porte, dans quatre
 *     champs personnalisés que le CRM crée chez Flunter s'ils manquent
 *     (`assurerChampsCrm`), son dernier échange, l'échange avec un autre
 *     contact de sa société, ses tentatives et une accroche — rafraîchis à
 *     chaque envoi. Rien de sensible (`src/lib/flunter/contexte.ts`).
 *
 *  Sans clé (`FLUNTER_CLE_API`), rien ne part et rien ne se relit.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtreContacts } from "@/lib/perimetre";
import { fonctionActive, refusFonctionEteinte } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import { utilisateurFlunter, type LecteurFlunter } from "@/lib/flunter/appels";
import {
  ajouterALaCampagne,
  creerCampagneFlunter,
  creerContactFlunter,
  estBloquant,
  mettreAJourChampsFlunter,
  PAUSE_ENTRE_ECRITURES,
  poserNePasAppeler,
  retirerDeLaCampagne,
} from "@/lib/flunter/ecriture";
import { assurerChampsCrm } from "@/lib/flunter/preferences";
import { numeroPourFlunter } from "@/lib/flunter/numero";
import { champsContexte } from "@/lib/flunter/contexte";
import { faitsContexteFlunter } from "@/lib/services/flunter-contexte";
import { importerAppelsFlunter } from "@/lib/services/flunter";
import { tracerEnvoiFlunter } from "@/lib/services/journal";
import { echec, echecDroit, echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";
import { blocagesDeDemarchage, reservationsDesContacts } from "@/lib/services/reservations";
import { reserveAUnAutre } from "@/lib/reservation-contact";
import { bmDe } from "@/lib/services/listes-actives";
import { alignerCampagneSurLeBm, type EtatCampagneDuBm } from "@/lib/services/flunter-campagne-bm";
import { retirerLesSortisDesCampagnes } from "@/lib/services/flunter-sorties";

/**
 * L'ENVOI PAR LOTS (correctif du 14/12/2026, incident WJ4N3DHG). Envoyer une
 * liste entière en UNE requête durait environ 0,47 s par contact : vers 490
 * contacts, le frontal d'Azure coupait la requête (≈ 230 s) et l'écran
 * affichait une erreur. Chaque lot est désormais sa propre requête : au plus
 * `CONTACTS_PAR_LOT` contacts ET au plus `BUDGET_LOT_MS` de travail, bien
 * sous la coupure. L'écran enchaîne les lots jusqu'au bout de la liste — il
 * n'y a plus de plafond par envoi. Une coupure ne perd que le lot en cours :
 * ce qui est parti est en base (`contacts_flunter`, `membres_campagnes_flunter`),
 * et le renvoi le compte « déjà présent ».
 */
export const CONTACTS_PAR_LOT = 100;
export const BUDGET_LOT_MS = 60_000;
/** Le délai minimum entre deux relectures automatiques d'une même personne. */
export const DELAI_ENTRE_LECTURES_MINUTES = 5;
/** Ce qu'une relecture automatique reprend : hier et aujourd'hui. */
const JOURS_RELUS = 2;
/**
 * LA TOUTE PREMIÈRE LECTURE remonte 90 jours (18/12/2026, décision de Louis) :
 * une personne qui ouvre Ma journée pour la première fois retrouve ses appels
 * des trois derniers mois, puis la relecture ordinaire reprend à 2 jours.
 * « Première » = aucune ligne `lectures_flunter` pour elle — la ligne naît
 * une fois (clé primaire), donc la reprise ne se joue jamais deux fois.
 */
const JOURS_PREMIERE_LECTURE = 90;

type Options = {
  lire?: LecteurFlunter;
  maintenant?: Date;
  /** Millisecondes entre deux écritures ; 0 dans les tests. */
  pause?: number;
};

type OptionsEnvoi = Options & {
  /** Le rang du premier contact de ce lot dans la liste à envoyer (0 au premier lot). */
  depuis?: number;
  /** Au plus tant de contacts dans ce lot. */
  taille?: number;
  /** Le chronomètre du lot (millisecondes) ; remplacé dans les tests. */
  chrono?: () => number;
};

export type BilanEnvoiFlunter = {
  campagneCreee: boolean;
  ajoutes: number;
  dejaPresents: number;
  retires: number;
  /** Les contacts qui ne partent pas, chacun avec sa raison. */
  ecartes: { repere: string; motif: string }[];
  /** Vrai quand une panne de Flunter a arrêté l'envoi en route : le renvoyer reprend. */
  interrompu: boolean;
  /** Pourquoi Flunter a arrêté l'envoi (clé refusée, limite horaire…), quand `interrompu`. */
  arret: string | null;
  /** Le nombre de contacts à envoyer dans TOUTE la liste (les écartés non compris). */
  total: number;
  /** Le rang où reprendre au lot suivant ; `null` quand l'envoi est fini. */
  suivant: number | null;
  /**
   * 10/12/2026 — le contexte CRM écrit sur les contacts (champs personnalisés).
   * `champsCrees` nomme ceux que cet envoi a créés chez Flunter ; `messageContexte`
   * dit pourquoi le contexte n'est pas parti, le cas échéant.
   */
  contextesEcrits: number;
  champsCrees: string[];
  messageContexte: string | null;
  /**
   * Lot « Listes par BM » 2 : la campagne appartient au BM de la liste — son
   * nom, et la consigne à suivre si Flunter n'a pas confirmé le propriétaire.
   * ABSENT interrupteur éteint.
   */
  campagneDuBm?: { bm: string; consigne: string | null };
};

/**
 * Pourquoi un contact réservé par un collègue ne part pas (14/12/2026,
 * règle 54 étendue à Flunter) : qui, et jusqu'à quand.
 */
export function motifReserveParUnCollegue(parNom: string | null, jusquAu: Date | null): string {
  const qui = parNom ?? "un collègue";
  if (!jusquAu) return `Réservé par ${qui}.`;
  const date = jusquAu.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });
  return `Réservé par ${qui} jusqu'au ${date}.`;
}

const attendre = (ms: number) => (ms > 0 ? new Promise<void>((fin) => setTimeout(fin, ms)) : Promise.resolve());

function ouvert(options: Options) {
  return {
    lire: options.lire ?? (fetch as unknown as LecteurFlunter),
    maintenant: options.maintenant ?? new Date(),
    pause: options.pause ?? PAUSE_ENTRE_ECRITURES,
  };
}

/** L'état que l'écran d'une liste montre : le bouton existe-t-il, et où en est-on. */
export async function lireEnvoiFlunter(
  listeId: string,
  contexte: Contexte,
): Promise<{ possible: boolean; dernierEnvoiLe: Date | null }> {
  if (refusFonctionEteinte("ENVOI_FLUNTER") || !contexte.utilisateurId || contexte.observateur || !secretDeLEnvironnement("FLUNTER_CLE_API")) {
    return { possible: false, dernierEnvoiLe: null };
  }
  // Lot « Listes par BM » 2 : la campagne de la liste est celle de son BM.
  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { proprietaireId: true, creeParId: true } });
  const proprietaireId = (liste && bmDe(liste)) || contexte.utilisateurId;
  const campagne = await db.campagneFlunter.findUnique({
    where: { listeId_utilisateurId: { listeId, utilisateurId: proprietaireId } },
    select: { dernierEnvoiLe: true },
  });
  return { possible: true, dernierEnvoiLe: campagne?.dernierEnvoiLe ?? null };
}

// -----------------------------------------------------------------------------
//  « Ne pas appeler »
// -----------------------------------------------------------------------------

/**
 * Pose « ne pas appeler » chez Flunter sur chaque contact opposé qu'il connaît
 * et qui ne l'a pas encore, et le retire des campagnes du CRM. Rend le nombre
 * de contacts signalés. Pas de droit à vérifier : c'est une PROTECTION, qui
 * vaut quel que soit qui la déclenche (règle 17, l'opposition se compte
 * partout) — et elle n'écrit rien dans le CRM qu'une date technique.
 */
export async function signalerOppositionsAFlunter(options: Options = {}): Promise<number> {
  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  if (!cle || refusFonctionEteinte("ENVOI_FLUNTER")) return 0;
  const { lire, maintenant, pause } = ouvert(options);

  const aSignaler = await db.contactFlunter.findMany({
    where: { nePasAppelerLe: null, contact: { is: { optOut: true } } },
    select: { contactId: true, flunterUuid: true },
    // Un lot à la fois, comme l'envoi : le reste part au passage suivant
    // (prochain envoi ou relecture, quelques minutes plus tard).
    take: CONTACTS_PAR_LOT,
  });
  let signales = 0;
  for (const { contactId, flunterUuid } of aSignaler) {
    const pose = await poserNePasAppeler(lire, cle, flunterUuid);
    await attendre(pause);
    if (!pose.succes && pose.statut !== 404) {
      if (estBloquant(pose)) break;
      continue;
    }
    const membres = await db.membreCampagneFlunter.findMany({
      where: { contactId, retireLe: null },
      select: { campagneId: true, campagne: { select: { campagneUuid: true } } },
    });
    for (const membre of membres) {
      const retrait = await retirerDeLaCampagne(lire, cle, membre.campagne.campagneUuid, flunterUuid);
      await attendre(pause);
      if (retrait.succes) {
        await db.membreCampagneFlunter.updateMany({
          where: { campagneId: membre.campagneId, contactId, retireLe: null },
          data: { retireLe: maintenant },
        });
      }
    }
    // Sous condition : deux rattrapages concurrents ne comptent qu'une fois.
    const pose2 = await db.contactFlunter.updateMany({ where: { contactId, nePasAppelerLe: null }, data: { nePasAppelerLe: maintenant } });
    signales += pose2.count;
  }
  // 14/12/2026 : le même rattrapage, PAR CAMPAGNE, pour la réservation.
  await retirerLesReservesDesCampagnes({ lire, maintenant, pause });
  // Lot « Listes par BM » 2 : les contacts sortis d'une liste quittent sa
  // campagne. Ne fait RIEN interrupteur éteint.
  await retirerLesSortisDesCampagnes({ lire, maintenant, pause });
  return signales;
}

/**
 * LA SYNCHRO VIVANTE DE LA RÉSERVATION (décision de Louis du 14/12/2026,
 * règle 54 étendue à Flunter). Un contact travaillé APRÈS l'envoi d'une liste
 * est réservé à qui l'a travaillé : il SORT de la campagne de chacun des
 * autres, et RESTE dans celle de qui l'a réservé. Par campagne
 * (`DELETE /campaigns/{campagne}/contacts/{contact}`), jamais un « ne pas
 * appeler » global, qui l'aurait retiré à tout le monde.
 *
 * Même place que les opposés : avant chaque envoi et à chaque relecture
 * FLUNTER_AUTO — une action humaine, aucun minuteur (règle 20). Une
 * PROTECTION, sans droit à vérifier : elle ne touche que des campagnes, et le
 * miroir technique `membres_campagnes_flunter` (`retireLe`). Un lot par
 * passage (limite horaire de Flunter) ; le reste part au suivant. La
 * réservation est celle du mode appel (`reservationsDesContacts`,
 * `reserveAUnAutre`), jugée du point de vue du PROPRIÉTAIRE de chaque
 * campagne. Rien ne revient tout seul : une réservation tombée, le contact
 * rentre au prochain envoi de la liste. Rend le nombre de retraits faits.
 */
export async function retirerLesReservesDesCampagnes(options: Options = {}): Promise<number> {
  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  if (!cle || refusFonctionEteinte("ENVOI_FLUNTER")) return 0;
  const { lire, maintenant, pause } = ouvert(options);

  const membres = await db.membreCampagneFlunter.findMany({
    where: { retireLe: null, contact: { is: { optOut: false, contactFlunter: { isNot: null } } } },
    orderBy: [{ ajouteLe: "asc" }, { contactId: "asc" }],
    select: {
      campagneId: true,
      contactId: true,
      campagne: { select: { campagneUuid: true, utilisateurId: true } },
      contact: { select: { contactFlunter: { select: { flunterUuid: true } } } },
    },
  });
  if (membres.length === 0) return 0;
  const reservations = await reservationsDesContacts([...new Set(membres.map((m) => m.contactId))], maintenant);
  const aRetirer = membres
    .filter((m) => reserveAUnAutre(reservations.get(m.contactId) ?? null, m.campagne.utilisateurId))
    .slice(0, CONTACTS_PAR_LOT);

  let retires = 0;
  for (const membre of aRetirer) {
    const uuid = membre.contact.contactFlunter?.flunterUuid;
    if (!uuid) continue;
    const retrait = await retirerDeLaCampagne(lire, cle, membre.campagne.campagneUuid, uuid);
    await attendre(pause);
    if (!retrait.succes) {
      if (estBloquant(retrait)) break;
      continue;
    }
    const fait = await db.membreCampagneFlunter.updateMany({
      where: { campagneId: membre.campagneId, contactId: membre.contactId, retireLe: null },
      data: { retireLe: maintenant },
    });
    retires += fait.count;
  }
  return retires;
}

// -----------------------------------------------------------------------------
//  Envoyer une liste
// -----------------------------------------------------------------------------

export async function envoyerListeAFlunter(
  listeId: string,
  contexte: Contexte,
  options: OptionsEnvoi = {},
): Promise<ResultatService<BilanEnvoiFlunter>> {
  const eteinte = refusFonctionEteinte("ENVOI_FLUNTER");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous pour envoyer une liste à Flunter.");
  // Appeler, c'est consigner des échanges : le même droit que pour importer
  // ses appels. Et `exigerDroit` refuse le mode « voir comme » (règle 15).
  const refus = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refus) return refus;

  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  if (!cle) return echec("Flunter n'est pas configuré : la clé FLUNTER-CLE-API n'est pas au coffre.");

  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { id: true, nom: true, proprietaireId: true, creeParId: true } });
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");

  // Lot « Listes par BM » 2 : interrupteur allumé, la campagne appartient au
  // BM de la liste, quelle que soit la personne qui envoie. Éteint : à qui
  // envoie, comme avant.
  const proprietaireId = bmDe(liste) || contexte.utilisateurId;
  const moi = await db.utilisateur.findUnique({ where: { id: proprietaireId }, select: { email: true } });
  if (!moi?.email) {
    return echec(
      proprietaireId === contexte.utilisateurId
        ? "Votre fiche n'a pas d'adresse : impossible de vous retrouver dans Flunter."
        : "La fiche du BM de la liste n'a pas d'adresse : impossible de le retrouver dans Flunter.",
    );
  }

  const { lire, maintenant, pause } = ouvert(options);
  const depuis = Math.max(0, Math.floor(options.depuis ?? 0));
  const taille = Math.max(1, Math.floor(options.taille ?? CONTACTS_PAR_LOT));
  const chrono = options.chrono ?? (() => Date.now());
  const debutDuLot = chrono();
  const premierLot = depuis === 0;

  const appelant = await utilisateurFlunter(lire, cle, moi.email);
  if (!appelant.succes) return echec(appelant.message);
  if (!appelant.donnees) return echec(`Aucun compte Flunter à l'adresse ${moi.email} : la campagne n'aurait pas d'appelant.`);

  // D'abord la protection : un contact devenu opposé quitte les campagnes
  // AVANT qu'on en remplisse une. Une fois par envoi, au premier lot.
  if (premierLot) await signalerOppositionsAFlunter({ lire, maintenant, pause });
  // Lot « Listes par BM » 2 : les campagnes de la liste se rangent autour de
  // celle du BM, confiée à lui chez Flunter (une fois par envoi).
  let etatBm: EtatCampagneDuBm | null = null;
  if (premierLot) etatBm = await alignerCampagneSurLeBm(listeId, { lire, maintenant, pause });

  // La liste à envoyer se relit à CHAQUE lot, dans un ordre STABLE (date
  // d'entrée, puis identifiant) : le rang `depuis` désigne le même contact
  // d'un lot à l'autre. Un contact ajouté entre deux lots se range en fin.
  const perimetre = await perimetreDe(contexte);
  const membres = await db.contactDansListe.findMany({
    where: { listeId, contact: { is: { ...ACTIF, ...filtreContacts(perimetre) } } },
    orderBy: [{ ajouteLe: "asc" }, { contactId: "asc" }],
    select: {
      contact: {
        select: {
          id: true, prenom: true, nom: true, email: true, intitulePoste: true, optOut: true,
          telephone: true, mobile: true, mobilePerso: true,
          compte: { select: { nom: true } },
        },
      },
    },
  });

  const bilan: BilanEnvoiFlunter = {
    campagneCreee: false, ajoutes: 0, dejaPresents: 0, retires: 0, ecartes: [], interrompu: false, arret: null,
    total: 0, suivant: null, contextesEcrits: 0, champsCrees: [], messageContexte: null,
  };
  const contacts = membres.map((m) => m.contact);

  type Partant = (typeof contacts)[number] & { numero: string; repere: string };
  const partants: Partant[] = [];
  for (const contact of contacts) {
    const repere = `${contact.prenom} ${contact.nom}`.trim() + (contact.compte ? ` (${contact.compte.nom})` : "");
    // Les écartés se NOMMENT une fois par envoi, au premier lot : l'écran
    // cumule les comptes rendus des lots, il ne doit pas les compter deux fois.
    if (contact.optOut) {
      if (premierLot) bilan.ecartes.push({ repere, motif: "Opposé(e) au démarchage." });
      continue;
    }
    // Seul un numéro FRANÇAIS part ; un numéro étranger ou illisible reste sur
    // la fiche, et le contact est nommé (`numeroPourFlunter`).
    const numero = numeroPourFlunter(contact);
    if ("motif" in numero) {
      if (premierLot) bilan.ecartes.push({ repere, motif: numero.motif });
      continue;
    }
    partants.push({ ...contact, numero: numero.numero, repere });
  }
  bilan.total = partants.length;

  // La trace AVANT que rien ne sorte : un envoi interrompu a quand même eu
  // lieu. Une ligne par envoi (au premier lot), avec TOUTE la liste.
  if (premierLot) await tracerEnvoiFlunter(listeId, partants.length, contexte);

  // La campagne : la sienne pour cette liste, créée au premier envoi.
  let campagne = await db.campagneFlunter.findUnique({
    where: { listeId_utilisateurId: { listeId, utilisateurId: proprietaireId } },
    select: { id: true, campagneUuid: true },
  });
  if (!campagne) {
    const creee = await creerCampagneFlunter(lire, cle, `CRM · ${liste.nom}`, appelant.donnees);
    await attendre(pause);
    if (!creee.succes) return echec(creee.message);
    campagne = await db.campagneFlunter.create({
      data: { listeId, utilisateurId: proprietaireId, campagneUuid: creee.donnees, creeLe: maintenant, dernierEnvoiLe: maintenant },
      select: { id: true, campagneUuid: true },
    });
    bilan.campagneCreee = true;
    // Créée au nom du BM : on vérifie que Flunter l'a bien prise.
    etatBm = await alignerCampagneSurLeBm(listeId, { lire, maintenant, pause });
  }
  if (etatBm) bilan.campagneDuBm = { bm: etatBm.bm, consigne: etatBm.consigne };

  // Interrompre garde le rang : le renvoi (ou « Reprendre ») repart de là.
  const interrompre = (rang: number, arret: string) => reussite({ ...bilan, interrompu: true, arret, suivant: rang });

  const lot = partants.slice(depuis, depuis + taille);
  const [connus, presents] = await Promise.all([
    db.contactFlunter.findMany({ where: { contactId: { in: lot.map((c) => c.id) } }, select: { contactId: true, flunterUuid: true } }),
    db.membreCampagneFlunter.findMany({ where: { campagneId: campagne.id }, select: { contactId: true, retireLe: true } }),
  ]);
  const uuidDe = new Map(connus.map((c) => [c.contactId, c.flunterUuid]));
  const dansLaCampagne = new Set(presents.filter((p) => p.retireLe === null).map((p) => p.contactId));

  // 10/12/2026 : les champs « Contexte CRM » — créés chez Flunter s'ils
  // manquent, une fois par lot. S'ils ne peuvent l'être, la campagne part
  // quand même, sans contexte, et le bilan le dit.
  const champs = lot.length > 0 ? await assurerChampsCrm(lire, cle) : { disponibles: new Set<never>(), crees: [], message: null };
  if (lot.length > 0) await attendre(pause);
  bilan.champsCrees = champs.crees;
  bilan.messageContexte = champs.message;
  const contexteDe = async (contactId: string): Promise<Record<string, string>> => {
    if (champs.disponibles.size === 0) return {};
    const faits = await faitsContexteFlunter(contactId, contexte, maintenant);
    return faits ? champsContexte(faits, champs.disponibles) : {};
  };

  // PAS DE DOUBLE APPEL PAR FLUNTER (14/12/2026, règle 54) : un contact
  // réservé par un COLLÈGUE ne part pas — jamais par soi-même. Jugé ICI, au
  // moment d'envoyer, quelle que soit la façon dont la liste a été composée.
  // Il garde son RANG (il est sauté, pas retiré de `partants`) : une
  // réservation posée entre deux lots ne décale pas la reprise. Les clients
  // restent appelables (`clientsAppelables`) : seule la réservation écarte.
  // Lot « Listes par BM » 2 : la réservation se juge du point de vue du
  // PROPRIÉTAIRE de la campagne (le BM) — comme la synchro vivante. Éteint :
  // celui de qui envoie, comme avant (c'est le même).
  const pointDeVue = proprietaireId === contexte.utilisateurId ? contexte : { ...contexte, utilisateurId: proprietaireId };
  const reservesDuLot = await blocagesDeDemarchage(
    lot.map((c) => c.id),
    pointDeVue,
    maintenant,
    { clientsAppelables: true },
  );

  let rang = depuis;
  for (const contact of lot) {
    // Le budget du lot : on s'arrête ENTRE deux contacts, jamais au milieu.
    if (rang > depuis && chrono() - debutDuLot > BUDGET_LOT_MS) break;
    const reserve = reservesDuLot.get(contact.id);
    if (reserve?.type === "RESERVE") {
      // Nommé ici, une fois : chaque rang n'est traité que par un lot.
      bilan.ecartes.push({ repere: contact.repere, motif: motifReserveParUnCollegue(reserve.parNom, reserve.jusquAu) });
      rang += 1;
      continue;
    }
    let uuid = uuidDe.get(contact.id);
    const valeurs = await contexteDe(contact.id);
    if (uuid && Object.keys(valeurs).length > 0) {
      // Déjà connu de Flunter : son contexte se rafraîchit à chaque envoi.
      const misAJour = await mettreAJourChampsFlunter(lire, cle, uuid, valeurs);
      await attendre(pause);
      if (misAJour.succes && misAJour.donnees) bilan.contextesEcrits += 1;
      if (!misAJour.succes && estBloquant(misAJour)) return interrompre(rang, misAJour.message);
    }
    if (dansLaCampagne.has(contact.id)) {
      bilan.dejaPresents += 1;
      rang += 1;
      continue;
    }
    if (!uuid) {
      const cree = await creerContactFlunter(lire, cle, {
        prenom: contact.prenom,
        nom: contact.nom,
        telephone: contact.numero,
        email: contact.email,
        societe: contact.compte?.nom ?? null,
        poste: contact.intitulePoste,
        champs: valeurs,
      });
      await attendre(pause);
      if (!cree.succes) {
        if (estBloquant(cree)) return interrompre(rang, cree.message);
        // UN REFUS NE COÛTE QUE CE CONTACT (règle 26) : il est nommé, l'envoi continue.
        bilan.ecartes.push({ repere: contact.repere, motif: cree.message });
        rang += 1;
        continue;
      }
      uuid = cree.donnees;
      if (Object.keys(valeurs).length > 0) bilan.contextesEcrits += 1;
      await db.contactFlunter.upsert({
        where: { contactId: contact.id },
        create: { contactId: contact.id, flunterUuid: uuid, creeLe: maintenant },
        update: { flunterUuid: uuid },
      });
    }
    const ajout = await ajouterALaCampagne(lire, cle, campagne.campagneUuid, uuid);
    await attendre(pause);
    if (!ajout.succes) {
      if (estBloquant(ajout)) return interrompre(rang, ajout.message);
      bilan.ecartes.push({ repere: contact.repere, motif: ajout.message });
      rang += 1;
      continue;
    }
    await db.membreCampagneFlunter.upsert({
      where: { campagneId_contactId: { campagneId: campagne.id, contactId: contact.id } },
      create: { campagneId: campagne.id, contactId: contact.id, ajouteLe: maintenant },
      update: { ajouteLe: maintenant, retireLe: null },
    });
    bilan.ajoutes += 1;
    rang += 1;
  }

  // Il reste des contacts : l'écran demande le lot suivant.
  if (rang < partants.length) return reussite({ ...bilan, suivant: rang });

  // Le dernier lot retire de la campagne ceux qui ne doivent plus y être :
  // sortis de la liste, devenus opposés, ou sans numéro français. Sous le
  // même budget : s'il est dépassé, le lot suivant reprend les retraits —
  // chacun est écrit en base dès qu'il est fait, rien ne se refait.
  // Un contact déjà dans ma campagne et réservé depuis par un collègue en sort
  // aussi : il reste dans la campagne de qui l'a réservé.
  const gardes = new Set(partants.map((c) => c.id));
  const reservesPresents = await blocagesDeDemarchage(
    [...dansLaCampagne].filter((id) => gardes.has(id)),
    pointDeVue,
    maintenant,
    { clientsAppelables: true },
  );
  const aRetirer = [...dansLaCampagne].filter((id) => !gardes.has(id) || reservesPresents.get(id)?.type === "RESERVE");
  if (aRetirer.length > 0) {
    const uuids = await db.contactFlunter.findMany({ where: { contactId: { in: aRetirer } }, select: { contactId: true, flunterUuid: true } });
    for (const { contactId, flunterUuid } of uuids) {
      if (chrono() - debutDuLot > BUDGET_LOT_MS) return reussite({ ...bilan, suivant: partants.length });
      const retrait = await retirerDeLaCampagne(lire, cle, campagne.campagneUuid, flunterUuid);
      await attendre(pause);
      if (!retrait.succes) {
        if (estBloquant(retrait)) return interrompre(partants.length, retrait.message);
        continue;
      }
      await db.membreCampagneFlunter.update({
        where: { campagneId_contactId: { campagneId: campagne.id, contactId } },
        data: { retireLe: maintenant },
      });
      bilan.retires += 1;
    }
  }

  // Lot « Listes par BM » 2 : les campagnes remplacées de la liste rendent
  // leurs contacts (rien d'autre n'y est touché chez Flunter).
  await retirerLesSortisDesCampagnes({ lire, maintenant, pause, listeId });

  await db.campagneFlunter.update({ where: { id: campagne.id }, data: { dernierEnvoiLe: maintenant } });
  return reussite(bilan);
}

// -----------------------------------------------------------------------------
//  La relecture automatique
// -----------------------------------------------------------------------------

/**
 * Relit ses appels si la dernière lecture a plus de `DELAI_ENTRE_LECTURES_MINUTES`.
 * Ne LÈVE jamais et ne refuse rien : c'est un geste de fond, pas une action
 * demandée. Rend vrai quand une lecture a eu lieu.
 */
export async function relireAppelsFlunterSiDu(contexte: Contexte, options: Options = {}): Promise<boolean> {
  try {
    if (!fonctionActive("FLUNTER_AUTO") || !fonctionActive("CONNEXION_FLUNTER")) return false;
    if (!contexte.utilisateurId || contexte.observateur) return false;
    if (!secretDeLEnvironnement("FLUNTER_CLE_API")) return false;
    const { maintenant } = ouvert(options);
    const seuil = new Date(maintenant.getTime() - DELAI_ENTRE_LECTURES_MINUTES * 60_000);

    // Le tour se prend PAR LA BASE : la ligne naît une fois (clé primaire),
    // puis ne se met à jour que si la précédente lecture est assez ancienne.
    const creee = await db.lectureFlunter.createMany({
      data: [{ utilisateurId: contexte.utilisateurId, luLe: maintenant }],
      skipDuplicates: true,
    });
    const premiere = creee.count === 1;
    if (!premiere) {
      const prise = await db.lectureFlunter.updateMany({
        where: { utilisateurId: contexte.utilisateurId, luLe: { lt: seuil } },
        data: { luLe: maintenant },
      });
      if (prise.count === 0) return false;
    }

    // L'idempotence de l'import (`sourceExterneId` unique) rend la reprise sans
    // risque : un appel déjà connu n'est pas recréé.
    let lu = false;
    try {
      const resultat = await importerAppelsFlunter({ jours: premiere ? JOURS_PREMIERE_LECTURE : JOURS_RELUS }, contexte, options);
      lu = resultat.succes;
    } finally {
      // Une PREMIÈRE lecture qui échoue (Flunter en panne) rend la main : la
      // ligne retirée, la prochaine ouverture refait la reprise sur 90 jours
      // au lieu de la perdre. Une ligne technique, ni archivée ni journalisée.
      if (premiere && !lu) {
        await db.lectureFlunter.deleteMany({ where: { utilisateurId: contexte.utilisateurId, luLe: maintenant } });
      }
    }
    await signalerOppositionsAFlunter(options);
    return true;
  } catch (erreur) {
    console.error("[flunter] relecture automatique en échec :", erreur);
    return false;
  }
}

/**
 * Vrai quand une relecture PEUT avoir lieu — les mêmes vérifications, sans
 * base, que le début de `relireAppelsFlunterSiDu`. Depuis le 11/12/2026, Ma
 * journée et le Mode appel s'affichent SANS attendre Flunter : un composant
 * client (`RelectureFlunter`) demande la relecture après l'affichage, par une
 * action serveur, puis rafraîchit la page si des appels ont été lus. Ce test
 * évite seulement d'envoyer l'action pour rien ; le service revérifie tout,
 * et la base tient toujours le délai de cinq minutes.
 */
export function relectureFlunterPossible(contexte: Contexte): boolean {
  return (
    fonctionActive("FLUNTER_AUTO") &&
    fonctionActive("CONNEXION_FLUNTER") &&
    !!contexte.utilisateurId &&
    !contexte.observateur &&
    !!secretDeLEnvironnement("FLUNTER_CLE_API")
  );
}
