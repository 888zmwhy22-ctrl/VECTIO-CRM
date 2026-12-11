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
import { cleTelephone } from "@/lib/dedoublonnage";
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
import { champsContexte } from "@/lib/flunter/contexte";
import { faitsContexteFlunter } from "@/lib/services/flunter-contexte";
import { importerAppelsFlunter } from "@/lib/services/flunter";
import { tracerEnvoiFlunter } from "@/lib/services/journal";
import { echec, echecDroit, echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";

/** Au plus 2 500 requêtes par heure : une liste de 500 en coûte au plus 1 000. */
export const CONTACTS_PAR_ENVOI_MAX = 500;
/** Le délai minimum entre deux relectures automatiques d'une même personne. */
export const DELAI_ENTRE_LECTURES_MINUTES = 5;
/** Ce qu'une relecture automatique reprend : hier et aujourd'hui. */
const JOURS_RELUS = 2;

type Options = {
  lire?: LecteurFlunter;
  maintenant?: Date;
  /** Millisecondes entre deux écritures ; 0 dans les tests. */
  pause?: number;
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
  /**
   * 10/12/2026 — le contexte CRM écrit sur les contacts (champs personnalisés).
   * `champsCrees` nomme ceux que cet envoi a créés chez Flunter ; `messageContexte`
   * dit pourquoi le contexte n'est pas parti, le cas échéant.
   */
  contextesEcrits: number;
  champsCrees: string[];
  messageContexte: string | null;
};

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
  const campagne = await db.campagneFlunter.findUnique({
    where: { listeId_utilisateurId: { listeId, utilisateurId: contexte.utilisateurId } },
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
    take: CONTACTS_PAR_ENVOI_MAX,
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
  return signales;
}

// -----------------------------------------------------------------------------
//  Envoyer une liste
// -----------------------------------------------------------------------------

export async function envoyerListeAFlunter(
  listeId: string,
  contexte: Contexte,
  options: Options = {},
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

  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { id: true, nom: true } });
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");

  const moi = await db.utilisateur.findUnique({ where: { id: contexte.utilisateurId }, select: { email: true } });
  if (!moi?.email) return echec("Votre fiche n'a pas d'adresse : impossible de vous retrouver dans Flunter.");

  const { lire, maintenant, pause } = ouvert(options);
  const appelant = await utilisateurFlunter(lire, cle, moi.email);
  if (!appelant.succes) return echec(appelant.message);
  if (!appelant.donnees) return echec(`Aucun compte Flunter à l'adresse ${moi.email} : la campagne n'aurait pas d'appelant.`);

  // D'abord la protection : un contact devenu opposé quitte les campagnes
  // AVANT qu'on en remplisse une.
  await signalerOppositionsAFlunter({ lire, maintenant, pause });

  const perimetre = await perimetreDe(contexte);
  const membres = await db.contactDansListe.findMany({
    where: { listeId, contact: { is: { ...ACTIF, ...filtreContacts(perimetre) } } },
    orderBy: { ajouteLe: "asc" },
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
    campagneCreee: false, ajoutes: 0, dejaPresents: 0, retires: 0, ecartes: [], interrompu: false,
    contextesEcrits: 0, champsCrees: [], messageContexte: null,
  };
  const contacts = membres.map((m) => m.contact);

  type Partant = (typeof contacts)[number] & { numero: string; repere: string };
  const partants: Partant[] = [];
  const nePartentPas = new Set<string>();
  for (const contact of contacts) {
    const repere = `${contact.prenom} ${contact.nom}`.trim() + (contact.compte ? ` (${contact.compte.nom})` : "");
    if (contact.optOut) {
      bilan.ecartes.push({ repere, motif: "Opposé(e) au démarchage." });
      nePartentPas.add(contact.id);
      continue;
    }
    const numero = [contact.mobile, contact.telephone, contact.mobilePerso].map(cleTelephone).find((n): n is string => n !== null);
    if (!numero) {
      bilan.ecartes.push({ repere, motif: "Aucun numéro de téléphone lisible." });
      nePartentPas.add(contact.id);
      continue;
    }
    partants.push({ ...contact, numero, repere });
  }
  if (partants.length > CONTACTS_PAR_ENVOI_MAX) {
    for (const contact of partants.slice(CONTACTS_PAR_ENVOI_MAX)) {
      bilan.ecartes.push({ repere: contact.repere, motif: `Au-delà de ${CONTACTS_PAR_ENVOI_MAX} contacts par envoi : renvoyez la liste pour la suite.` });
    }
    partants.length = CONTACTS_PAR_ENVOI_MAX;
  }

  // La trace AVANT que rien ne sorte : un envoi interrompu a quand même eu lieu.
  await tracerEnvoiFlunter(listeId, partants.length, contexte);

  // La campagne : la sienne pour cette liste, créée au premier envoi.
  let campagne = await db.campagneFlunter.findUnique({
    where: { listeId_utilisateurId: { listeId, utilisateurId: contexte.utilisateurId } },
    select: { id: true, campagneUuid: true },
  });
  if (!campagne) {
    const creee = await creerCampagneFlunter(lire, cle, `CRM · ${liste.nom}`, appelant.donnees);
    await attendre(pause);
    if (!creee.succes) return echec(creee.message);
    campagne = await db.campagneFlunter.create({
      data: { listeId, utilisateurId: contexte.utilisateurId, campagneUuid: creee.donnees, creeLe: maintenant, dernierEnvoiLe: maintenant },
      select: { id: true, campagneUuid: true },
    });
    bilan.campagneCreee = true;
  }

  const [connus, presents] = await Promise.all([
    db.contactFlunter.findMany({ where: { contactId: { in: partants.map((c) => c.id) } }, select: { contactId: true, flunterUuid: true } }),
    db.membreCampagneFlunter.findMany({ where: { campagneId: campagne.id }, select: { contactId: true, retireLe: true } }),
  ]);
  const uuidDe = new Map(connus.map((c) => [c.contactId, c.flunterUuid]));
  const dansLaCampagne = new Set(presents.filter((p) => p.retireLe === null).map((p) => p.contactId));

  // 10/12/2026 : les champs « Contexte CRM » — créés chez Flunter s'ils
  // manquent, une fois par envoi. S'ils ne peuvent l'être, la campagne part
  // quand même, sans contexte, et le bilan le dit.
  const champs = partants.length > 0 ? await assurerChampsCrm(lire, cle) : { disponibles: new Set<never>(), crees: [], message: null };
  if (partants.length > 0) await attendre(pause);
  bilan.champsCrees = champs.crees;
  bilan.messageContexte = champs.message;
  const contexteDe = async (contactId: string): Promise<Record<string, string>> => {
    if (champs.disponibles.size === 0) return {};
    const faits = await faitsContexteFlunter(contactId, contexte, maintenant);
    return faits ? champsContexte(faits, champs.disponibles) : {};
  };

  for (const contact of partants) {
    let uuid = uuidDe.get(contact.id);
    const valeurs = await contexteDe(contact.id);
    if (uuid && Object.keys(valeurs).length > 0) {
      // Déjà connu de Flunter : son contexte se rafraîchit à chaque envoi.
      const misAJour = await mettreAJourChampsFlunter(lire, cle, uuid, valeurs);
      await attendre(pause);
      if (misAJour.succes && misAJour.donnees) bilan.contextesEcrits += 1;
      if (!misAJour.succes && estBloquant(misAJour)) {
        return reussite({ ...bilan, interrompu: true, ecartes: [...bilan.ecartes, { repere: contact.repere, motif: misAJour.message }] });
      }
    }
    if (dansLaCampagne.has(contact.id)) {
      bilan.dejaPresents += 1;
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
        if (estBloquant(cree)) return reussite({ ...bilan, interrompu: true, ecartes: [...bilan.ecartes, { repere: contact.repere, motif: cree.message }] });
        bilan.ecartes.push({ repere: contact.repere, motif: cree.message });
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
      if (estBloquant(ajout)) return reussite({ ...bilan, interrompu: true, ecartes: [...bilan.ecartes, { repere: contact.repere, motif: ajout.message }] });
      bilan.ecartes.push({ repere: contact.repere, motif: ajout.message });
      continue;
    }
    await db.membreCampagneFlunter.upsert({
      where: { campagneId_contactId: { campagneId: campagne.id, contactId: contact.id } },
      create: { campagneId: campagne.id, contactId: contact.id, ajouteLe: maintenant },
      update: { ajouteLe: maintenant, retireLe: null },
    });
    bilan.ajoutes += 1;
  }

  // Ceux qui étaient dans la campagne et ne doivent plus l'être : sortis de
  // la liste, devenus opposés, ou qui n'ont plus de numéro lisible.
  const gardes = new Set(partants.map((c) => c.id));
  const aRetirer = [...dansLaCampagne].filter((id) => !gardes.has(id));
  if (aRetirer.length > 0) {
    const uuids = await db.contactFlunter.findMany({ where: { contactId: { in: aRetirer } }, select: { contactId: true, flunterUuid: true } });
    for (const { contactId, flunterUuid } of uuids) {
      const retrait = await retirerDeLaCampagne(lire, cle, campagne.campagneUuid, flunterUuid);
      await attendre(pause);
      if (!retrait.succes) {
        if (estBloquant(retrait)) return reussite({ ...bilan, interrompu: true });
        continue;
      }
      await db.membreCampagneFlunter.update({
        where: { campagneId_contactId: { campagneId: campagne.id, contactId } },
        data: { retireLe: maintenant },
      });
      bilan.retires += 1;
    }
  }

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
    if (creee.count === 0) {
      const prise = await db.lectureFlunter.updateMany({
        where: { utilisateurId: contexte.utilisateurId, luLe: { lt: seuil } },
        data: { luLe: maintenant },
      });
      if (prise.count === 0) return false;
    }

    await importerAppelsFlunter({ jours: JOURS_RELUS }, contexte, options);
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
