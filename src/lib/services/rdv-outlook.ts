/**
 * =============================================================================
 *  Service — Les rendez-vous de l'agenda Outlook, à confirmer en P+ (18/12/2026)
 * =============================================================================
 *  Le jumeau de `rdv-flunter.ts`, pour l'agenda : un rendez-vous planifié dans
 *  Outlook avec un contact connu du CRM apparaît dans la Ma journée de CELUI
 *  dont c'est l'agenda, « à confirmer ». Un clic ouvre le P+ prérempli (objet,
 *  date, contact, compte, venus d'Outlook) ; la personne n'ajoute que ce
 *  qu'elle seule sait — le compte rendu et la prochaine action — et le P+
 *  passe par le service ordinaire des échanges (`creerActivite`), à son nom.
 *
 *  POURQUOI JAMAIS ÉCRIT TOUT SEUL (même raisonnement que `outlook.ts`) : une
 *  entrée d'agenda prouve qu'un rendez-vous a été PLANIFIÉ, pas qu'il a eu
 *  lieu. L'écrire d'office remplirait l'entonnoir d'invitations.
 *
 *  RIEN N'EST STOCKÉ (règle 20) : la liste est relue chez Microsoft à chaque
 *  affichage de Ma journée (APRÈS l'affichage, comme la relecture Flunter), et
 *  un rendez-vous consigné en disparaît parce que son identifiant Outlook est
 *  désormais en base (`sourceExterneId` UNIQUE — idempotence par la base,
 *  règle 25). Aucun minuteur, aucune table de propositions.
 *
 *  CE QUI EST LU (règle 25) : objet, début, participants, annulation, réunion
 *  en ligne — `listerRendezVous`, `$select` explicite. Jamais la description,
 *  jamais le lieu, jamais une pièce jointe. Rien n'est écrit chez Microsoft.
 *
 *  QUI VOIT QUOI (règles 4 et 17) : un contact OPPOSÉ n'est jamais proposé, ni
 *  ne fait apparaître le rendez-vous comme « interlocuteur inconnu ». Un
 *  contact HORS DE VUE n'est pas nommé : le rendez-vous se lit alors comme
 *  celui d'un inconnu — l'agenda est celui de la personne, le CRM n'y ajoute
 *  rien. Les participants internes (même domaine que le compte Microsoft
 *  connecté, collaborateurs du CRM) ne comptent pas : une réunion d'équipe
 *  n'est pas un rendez-vous client.
 *
 *  COUPE-CIRCUIT `AGENDA_OUTLOOK` (règle 40) : éteint, la lecture ne rend rien
 *  et la confirmation est « introuvable ».
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { fonctionActive, refusFonctionEteinte } from "@/lib/interrupteurs";
import { listerRendezVous, type RendezVousOutlook } from "@/lib/graph/outlook";
import { domaineDeLAdresse, estDomaineGrandPublic } from "@/lib/domaines-email";
import { porteeOuverte, porteesManquantes } from "@/lib/graph/jeton-graph";
import { contactVisible, estConnecte, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { nomComplet } from "@/lib/utils";
import { creerActivite } from "@/lib/services/activites";
import { jetonDAccesDe } from "@/lib/services/connexions";
import { estContactLibre } from "@/lib/services/contacts";
import {
  echec,
  echecValidation,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerEcriture } from "@/lib/services/droits";
import { identifiantsDejaConsignes, messageGraph } from "@/lib/services/outlook";
import { perimetreDe } from "@/lib/services/perimetre";
import {
  bookesAffiches,
  dateSaisie,
  doublonAConfirmer,
  FENETRE_DEJA_CONSIGNE_MS,
  rdvBookesDesContacts,
  rdvProche,
  type RdvBooke,
} from "@/lib/services/rdv-deja-bookes";
import type { Activite } from "@/generated/prisma/client";

/**
 * La fenêtre relue. En arrière, deux semaines : un rendez-vous passé à
 * confirmer. Devant, UN AN (22/12/2026 ; trois mois le 21/12, 30 jours avant) :
 * un rendez-vous pris en décembre pour avril n'entrait pas, et un RDV qu'on ne
 * voit pas ne se consigne jamais. La lecture va du plus proche au plus
 * lointain, sous `PAGES_MAX_AGENDA` (`graph/outlook.ts`) : un agenda chargé
 * fait attendre le lointain, jamais le proche. Seule cette fonction de fenêtre
 * existe — les gestes sur les RDV inconnus (`rdv-outlook-inconnus.ts`)
 * relisent par `candidatsDe`, donc la même ; la remontée des échanges (« Mes
 * échanges ») a la sienne.
 */
export const JOURS_AVANT = 14;
export const JOURS_APRES = 365;
// La détection partagée avec Flunter (19/12/2026) vit dans `rdv-deja-bookes.ts`.
export { doublonAConfirmer, FENETRE_DEJA_CONSIGNE_MS, rdvBookesDesContacts, rdvProche, type RdvBooke };
/** Au-delà, l'écran dit combien il en reste : jamais tronqué en silence. */
export const LIGNES_RDV_OUTLOOK_MAX = 20;

export type RdvOutlookAConfirmer = {
  /** Identifiant de l'occurrence chez Microsoft : la clé d'idempotence. */
  sourceId: string;
  sujet: string;
  date: Date;
  enLigne: boolean;
  contact: { id: string; nom: string; intitulePoste: string | null; compte: { id: string; nom: string } | null };
  /**
   * 18/12/2026 : le contact a DÉJÀ un P+ à cette date (à un jour près) —
   * saisi à la main, venu de Flunter ou d'ailleurs. Calculé à l'affichage
   * (règle 20) : la ligne est pré-marquée « déjà consigné » et se retire d'un
   * clic, sans jamais créer un second P+.
   */
  dejaConsigne: { le: Date } | null;
  /**
   * 19/12/2026 : les rendez-vous DÉJÀ planifiés ou consignés du contact (P+
   * non annulés), les plus proches de celui-ci d'abord, pour que le doublon
   * saute aux yeux sur la carte. Lus à l'affichage (règle 20), sur un contact
   * qu'on voit — donc ses échanges (règle 17).
   */
  dejaBookes: RdvBooke[];
  /** Combien d'autres, au-delà de `dejaBookes`. */
  autresBookes: number;
};

export type InviteInconnu = { adresse: string; nom: string | null };

export type RdvOutlookInconnu = {
  sourceId: string;
  sujet: string;
  date: Date;
  enLigne: boolean;
  /**
   * Les invités à LIER ou à CRÉER (18/12/2026). Vide quand le seul externe est
   * un contact qu'on ne voit pas : il n'est ni nommé, ni recréable — on ne
   * peut alors qu'« Ignorer ».
   */
  invites: InviteInconnu[];
};

export type LectureRdvOutlook =
  /** Coupe-circuit éteint, personne de connecté, ou « voir comme » : rien à montrer. */
  | { etat: "ferme" }
  /** Aucun compte Microsoft connecté : l'écran propose de le connecter. */
  | { etat: "non-connecte" }
  /** Microsoft a refusé (jeton expiré, droit retiré) : le message dit quoi faire. */
  | { etat: "erreur"; message: string }
  | {
      etat: "ok";
      lignes: RdvOutlookAConfirmer[];
      total: number;
      inconnus: RdvOutlookInconnu[];
      totalInconnus: number;
    };

type Options = { appeler?: typeof fetch; maintenant?: Date };

/** La lecture n'a de sens que pour soi, sur un poste où la fonction est ouverte. */
export function agendaOutlookPossible(contexte: Contexte): boolean {
  return fonctionActive("AGENDA_OUTLOOK") && !!contexte.utilisateurId && !contexte.observateur;
}

function fenetreAutourDe(maintenant: Date) {
  const depuis = new Date(maintenant);
  depuis.setDate(depuis.getDate() - JOURS_AVANT);
  const jusquA = new Date(maintenant);
  jusquA.setDate(jusquA.getDate() + JOURS_APRES);
  return { depuis, jusquA };
}

const domaineDe = domaineDeLAdresse;

/**
 * Les rendez-vous Outlook que J'AI à confirmer. Ne lève jamais : une panne de
 * Microsoft devient un état que l'écran affiche, pas une page cassée.
 */
export async function lireRdvOutlookAConfirmer(contexte: Contexte, options: Options = {}): Promise<LectureRdvOutlook> {
  if (!agendaOutlookPossible(contexte) || !contexte.utilisateurId) return { etat: "ferme" };
  const lecture = await candidatsDe(contexte, options);
  if (lecture.etat !== "ok") return lecture;
  return {
    etat: "ok",
    lignes: lecture.lignes.slice(0, LIGNES_RDV_OUTLOOK_MAX),
    total: lecture.lignes.length,
    inconnus: lecture.inconnus.slice(0, LIGNES_RDV_OUTLOOK_MAX),
    totalInconnus: lecture.inconnus.length,
  };
}

export type Candidats =
  | Exclude<LectureRdvOutlook, { etat: "ok" }>
  | { etat: "ok"; lignes: RdvOutlookAConfirmer[]; inconnus: RdvOutlookInconnu[] };

/**
 * Les rendez-vous de SON agenda, relus chez Microsoft, rangés en « à
 * confirmer » et « inconnus ». Exporté pour `rdv-outlook-inconnus.ts`, dont
 * les gestes RELISENT l'agenda : rien ne vient de la demande que l'identifiant.
 */
export async function candidatsDe(contexte: Contexte, options: Options): Promise<Candidats> {
  const utilisateurId = contexte.utilisateurId;
  if (!utilisateurId) return { etat: "ferme" };
  const appeler = options.appeler ?? fetch;
  // L'heure se transmet (pièges connus) : la fenêtre et l'état du P+ la partagent.
  const maintenant = options.maintenant ?? new Date();

  const connexion = await db.connexionMicrosoft.findUnique({
    where: { utilisateurId },
    select: { revoqueeLe: true, jetonChiffre: true, portees: true, compteMicrosoft: true },
  });
  if (!connexion || connexion.revoqueeLe || !connexion.jetonChiffre) return { etat: "non-connecte" };
  if (!porteeOuverte("Calendars.Read") || porteesManquantes(connexion.portees).includes("Calendars.Read")) {
    return {
      etat: "erreur",
      message: "Votre connexion Microsoft ne donne pas encore accès à votre agenda : reconnectez votre compte depuis vos connexions.",
    };
  }

  const jeton = await jetonDAccesDe(contexte, appeler);
  if (!jeton.succes) return { etat: "erreur", message: jeton.message };

  const lus = await listerRendezVous(fenetreAutourDe(maintenant), { jeton: jeton.donnees, appeler });
  if (!lus.succes) return { etat: "erreur", message: messageGraph(lus.echec) };

  // Un rendez-vous consigné disparaît : son identifiant est en base. Un
  // rendez-vous ÉCARTÉ (« Ignorer », 18/12/2026) aussi : sa ligne technique.
  const identifiants = lus.donnees.map((rdv) => rdv.id);
  const [consignes, ecartes] = await Promise.all([
    identifiantsDejaConsignes(identifiants),
    identifiantsEcartes(identifiants),
  ]);
  const aExaminer = lus.donnees.filter((rdv) => !consignes.has(rdv.id) && !ecartes.has(rdv.id));
  if (aExaminer.length === 0) return { etat: "ok", lignes: [], inconnus: [] };

  // Les participants INTERNES ne comptent pas : même domaine que le compte
  // Microsoft connecté, adresse d'un collaborateur du CRM, ou — 18/12/2026 —
  // DOMAINE D'UNE SOCIÉTÉ DU GROUPE, lu sur les adresses des collaborateurs :
  // un collègue de l'autre société n'est jamais un « inconnu » à créer.
  const monDomaine = domaineDe(connexion.compteMicrosoft);
  const { collegues, domainesDuGroupe } = await internesDuGroupe();
  const externes = (rdv: RendezVousOutlook) =>
    rdv.adresses.filter((adresse) => {
      const domaine = domaineDe(adresse);
      return domaine !== monDomaine && !collegues.has(adresse) && !(domaine && domainesDuGroupe.has(domaine));
    });

  const toutesExternes = [...new Set(aExaminer.flatMap(externes))];
  const contacts = toutesExternes.length
    ? await db.contact.findMany({
        where: {
          archiveLe: null,
          supprimeLe: null,
          OR: [{ email: { in: toutesExternes, mode: "insensitive" } }, { emailPerso: { in: toutesExternes, mode: "insensitive" } }],
        },
        select: {
          id: true,
          prenom: true,
          nom: true,
          intitulePoste: true,
          email: true,
          emailPerso: true,
          optOut: true,
          proprietaireId: true,
          compteId: true,
          ...SOCIETES_DU_CONTACT,
          compte: { select: { id: true, nom: true } },
        },
      })
    : [];
  const parAdresse = new Map<string, (typeof contacts)[number][]>();
  for (const contact of contacts) {
    for (const adresse of [contact.email, contact.emailPerso]) {
      if (!adresse) continue;
      const cle = adresse.toLowerCase();
      parAdresse.set(cle, [...(parAdresse.get(cle) ?? []), contact]);
    }
  }

  const perimetre = await perimetreDe(contexte);
  const visibilite = new Map<string, boolean>();
  async function visible(contact: (typeof contacts)[number]): Promise<boolean> {
    const deja = visibilite.get(contact.id);
    if (deja !== undefined) return deja;
    // Règle 17 : le contact se lit comme sa fiche (les libres, par tous).
    const vu = contactVisible(perimetre, contact) || (estConnecte(perimetre) && (await estContactLibre(contact)));
    visibilite.set(contact.id, vu);
    return vu;
  }

  const lignes: RdvOutlookAConfirmer[] = [];
  const inconnus: RdvOutlookInconnu[] = [];
  for (const rdv of aExaminer) {
    const adresses = externes(rdv);
    if (adresses.length === 0) continue; // réunion interne
    const connus = adresses.flatMap((adresse) => parAdresse.get(adresse) ?? []);
    // Règle 4 : un contact opposé fait taire le rendez-vous entier.
    if (connus.some((contact) => contact.optOut)) continue;
    let retenu: (typeof contacts)[number] | null = null;
    for (const contact of connus) {
      if (await visible(contact)) {
        retenu = contact;
        break;
      }
    }
    if (!retenu) {
      // Seuls les invités qu'AUCUN contact ne porte se lient ou se créent : un
      // contact hors de vue n'est ni nommé, ni recréé (règle 17).
      const noms = new Map(rdv.participants.map((p) => [p.adresse, p.nom]));
      const invites = adresses
        .filter((adresse) => !parAdresse.has(adresse))
        .map((adresse) => ({ adresse, nom: noms.get(adresse) ?? null }));
      inconnus.push({ sourceId: rdv.id, sujet: rdv.sujet, date: rdv.date, enLigne: rdv.enLigne, invites });
      continue;
    }
    lignes.push({
      sourceId: rdv.id,
      sujet: rdv.sujet,
      date: rdv.date,
      enLigne: rdv.enLigne,
      contact: {
        id: retenu.id,
        nom: nomComplet(retenu.prenom, retenu.nom),
        intitulePoste: retenu.intitulePoste,
        compte: retenu.compte,
      },
      dejaConsigne: null,
      dejaBookes: [],
      autresBookes: 0,
    });
  }

  // Un P+ déjà dans la fiche à la même date (à un jour près) pré-marque la
  // ligne : même esprit que « aucun P+ depuis l'appel » de `rdv-flunter.ts`.
  // La MÊME détection que la consignation (`rdvProche`), 19/12/2026.
  if (lignes.length > 0) {
    const bookes = await rdvBookesDesContacts(lignes.map((ligne) => ligne.contact.id));
    for (const ligne of lignes) {
      const duContact = bookes.get(ligne.contact.id) ?? [];
      const proche = rdvProche(duContact, ligne.date);
      if (proche) ligne.dejaConsigne = { le: proche.le };
      const affiches = bookesAffiches(duContact, { autour: ligne.date });
      ligne.dejaBookes = affiches.bookes;
      ligne.autresBookes = affiches.autres;
    }
  }

  // Le plus proche d'aujourd'hui d'abord : c'est celui qu'on a en tête.
  const ecart = (date: Date) => Math.abs(date.getTime() - maintenant.getTime());
  lignes.sort((a, b) => ecart(a.date) - ecart(b.date));
  inconnus.sort((a, b) => ecart(a.date) - ecart(b.date));
  return { etat: "ok", lignes, inconnus };
}

/** Les rendez-vous qu'on a écartés (« Ignorer ») : ils ne reviennent jamais. */
export async function identifiantsEcartes(sourceIds: string[]): Promise<Set<string>> {
  if (sourceIds.length === 0) return new Set();
  const lignes = await db.rdvOutlookTraite.findMany({
    where: { sourceExterne: SOURCE_RDV_OUTLOOK, sourceExterneId: { in: sourceIds } },
    select: { sourceExterneId: true },
  });
  return new Set(lignes.map((ligne) => ligne.sourceExterneId));
}

/** La source des P+ consignés depuis l'agenda, et des rendez-vous écartés. */
export const SOURCE_RDV_OUTLOOK = "OUTLOOK_RDV";

/**
 * Qui est « de la maison » : les adresses des collaborateurs, et les domaines
 * qu'elles portent — sauf une messagerie grand public, qui ne dit rien.
 */
async function internesDuGroupe(): Promise<{ collegues: Set<string>; domainesDuGroupe: Set<string> }> {
  const utilisateurs = await db.utilisateur.findMany({ select: { email: true }, orderBy: { id: "asc" } });
  const collegues = new Set(utilisateurs.map((u) => u.email.toLowerCase()));
  const domainesDuGroupe = new Set(
    [...collegues].map(domaineDe).filter((d): d is string => !!d && !estDomaineGrandPublic(d)),
  );
  return { collegues, domainesDuGroupe };
}

export const schemaConfirmation = z.object({
  sourceId: z.string().trim().min(1, "Ce rendez-vous n'a pas d'identifiant Outlook."),
  /**
   * La date du P+ (19/12/2026), « AAAA-MM-JJTHH:mm » en heure locale : l'écran
   * la pré-remplit avec celle de l'agenda, et on peut la corriger. Absente, le
   * P+ prend celle de l'agenda, relue chez Microsoft.
   */
  dateRendezVous: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/, "Date du rendez-vous invalide.")
    .optional(),
  compteRendu: z.string().trim().max(5000).optional(),
  /**
   * 19/12/2026 : « consigner quand même ». Sans elle, un P+ du même contact à
   * un jour près fait demander une confirmation, jamais un doublon silencieux.
   */
  confirmerDoublon: z.boolean().optional(),
  prochaineActionTitre: z.string().trim().max(200).optional(),
  /** « AAAA-MM-JJ » ou « AAAA-MM-JJTHH:mm », heure locale : le format des échanges. */
  prochaineActionEcheanceLe: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?)?$/, "Date de prochaine action invalide.")
    .optional(),
});

/**
 * CONFIRMER : le P+ prérempli, au nom de qui confirme, par le service
 * ordinaire. Objet, contact et compte sont RELUS chez Microsoft et dans le
 * CRM — jamais pris dans la demande. La DATE est celle de l'agenda, que
 * l'écran pré-remplit et que l'on peut corriger (19/12/2026) ; la note vient
 * de l'écran. Refusé si le rendez-vous n'est plus
 * à confirmer pour lui (déjà consigné, interlocuteur inconnu, hors de vue,
 * opposé) ; jamais en « voir comme ».
 */
export async function confirmerRdvOutlook(
  entree: unknown,
  contexte: Contexte,
  options: Options = {},
): Promise<ResultatService<Activite>> {
  const eteinte = refusFonctionEteinte("AGENDA_OUTLOOK");
  if (eteinte) return eteinte;
  const lecture = exigerEcriture(contexte);
  if (lecture) return lecture;
  const analyse = schemaConfirmation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const candidats = await candidatsDe(contexte, options);
  if (candidats.etat === "non-connecte") return echec("Connectez votre compte Microsoft pour utiliser cette fonction.");
  if (candidats.etat === "erreur") return echec(candidats.message);
  if (candidats.etat !== "ok") return echec("Ce rendez-vous n'est plus à confirmer.");

  const rdv = candidats.lignes.find((ligne) => ligne.sourceId === analyse.data.sourceId);
  if (!rdv) {
    const inconnu = candidats.inconnus.some((ligne) => ligne.sourceId === analyse.data.sourceId);
    return echec(
      inconnu
        ? "L'interlocuteur de ce rendez-vous n'est pas un contact du CRM : créez d'abord sa fiche."
        : "Ce rendez-vous n'est plus à confirmer : il a déjà été consigné, ou il ne vous revient pas.",
    );
  }

  // JAMAIS DE DOUBLON SILENCIEUX (19/12/2026) : `consignerLeRdv` relit les
  // P+ du contact et demande une confirmation s'il en a un à un jour près.
  return consignerLeRdv(rdv, { id: rdv.contact.id, compteId: rdv.contact.compte?.id ?? null }, analyse.data, contexte, options.maintenant);
}

/** Ce que la personne ajoute au P+ : le reste vient d'Outlook. */
export type ComplementPPlus = {
  dateRendezVous?: string;
  compteRendu?: string;
  prochaineActionTitre?: string;
  prochaineActionEcheanceLe?: string;
  /** « Consigner quand même » un second rendez-vous à un jour près. */
  confirmerDoublon?: boolean;
};


/** La date que portera le P+ : celle choisie à l'écran, sinon celle de l'agenda. */
export function dateRetenue(complement: ComplementPPlus, dateAgenda: Date): Date {
  return complement.dateRendezVous ? dateSaisie(complement.dateRendezVous) : dateAgenda;
}

/**
 * LE P+ D'UN RENDEZ-VOUS OUTLOOK, écrit une fois pour les trois chemins —
 * contact reconnu, invité lié à une fiche, contact créé (18/12/2026) — par
 * le service ordinaire des échanges, avec l'identifiant Outlook pour clé :
 * le même rendez-vous ne fait jamais deux P+ (règle 25).
 */
export async function consignerLeRdv(
  rdv: { sourceId: string; sujet: string; date: Date },
  contact: { id: string; compteId: string | null },
  complement: ComplementPPlus,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Activite>> {
  const { dateRendezVous, compteRendu, prochaineActionTitre, prochaineActionEcheanceLe, confirmerDoublon } = complement;
  // LE DOUBLON SE DÉCIDE ICI, DANS LE SERVICE (19/12/2026, règle 15) : un P+
  // du même contact à un jour près de la date retenue — saisi à la main,
  // venu de Flunter, d'un autre rendez-vous — n'est jamais recréé en silence.
  // On le NOMME, et l'écran demande « consigner quand même ? » : deux vrais
  // rendez-vous le même jour restent possibles, sur confirmation explicite.
  const doublon = await doublonAConfirmer(contact.id, dateRetenue(complement, rdv.date), confirmerDoublon);
  if (doublon) return doublon;
  return creerActivite(
    {
      type: "RDV",
      sens: "SORTANT",
      sujet: rdv.sujet.slice(0, 200),
      // L'état suit la date (`etatInitialRendezVous`) : à venir, « pris » ;
      // passée, « réalisé ».
      dateActivite: dateRendezVous || rdv.date.toISOString(),
      contactId: contact.id,
      compteId: contact.compteId ?? "",
      ...(compteRendu ? { compteRendu } : {}),
      ...(prochaineActionTitre ? { prochaineActionTitre } : {}),
      ...(prochaineActionEcheanceLe ? { prochaineActionEcheanceLe } : {}),
    },
    contexte,
    { source: SOURCE_RDV_OUTLOOK, sourceId: rdv.sourceId },
    maintenant,
  );
}
