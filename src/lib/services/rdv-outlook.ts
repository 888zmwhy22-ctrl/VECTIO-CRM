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
import type { Activite } from "@/generated/prisma/client";

/** La fenêtre relue : deux semaines en arrière (à conclure), un mois devant (pris). */
export const JOURS_AVANT = 14;
export const JOURS_APRES = 30;
/** Au-delà, l'écran dit combien il en reste : jamais tronqué en silence. */
export const LIGNES_RDV_OUTLOOK_MAX = 20;

export type RdvOutlookAConfirmer = {
  /** Identifiant de l'occurrence chez Microsoft : la clé d'idempotence. */
  sourceId: string;
  sujet: string;
  date: Date;
  enLigne: boolean;
  contact: { id: string; nom: string; intitulePoste: string | null; compte: { id: string; nom: string } | null };
};

export type RdvOutlookInconnu = { sourceId: string; sujet: string; date: Date };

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

function domaineDe(adresse: string | null | undefined): string | null {
  const arobase = adresse?.lastIndexOf("@") ?? -1;
  return adresse && arobase > 0 ? adresse.slice(arobase + 1).toLowerCase() : null;
}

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

type Candidats =
  | Exclude<LectureRdvOutlook, { etat: "ok" }>
  | { etat: "ok"; lignes: RdvOutlookAConfirmer[]; inconnus: RdvOutlookInconnu[] };

async function candidatsDe(contexte: Contexte, options: Options): Promise<Candidats> {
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

  // Un rendez-vous consigné disparaît : son identifiant est en base.
  const consignes = await identifiantsDejaConsignes(lus.donnees.map((rdv) => rdv.id));
  const aExaminer = lus.donnees.filter((rdv) => !consignes.has(rdv.id));
  if (aExaminer.length === 0) return { etat: "ok", lignes: [], inconnus: [] };

  // Les participants INTERNES ne comptent pas : même domaine que le compte
  // Microsoft connecté, ou adresse d'un collaborateur du CRM.
  const monDomaine = domaineDe(connexion.compteMicrosoft);
  const adressesCandidates = [...new Set(aExaminer.flatMap((rdv) => rdv.adresses))];
  const collegues = new Set(
    (
      await db.utilisateur.findMany({
        where: { email: { in: adressesCandidates, mode: "insensitive" } },
        select: { email: true },
      })
    ).map((u) => u.email.toLowerCase()),
  );
  const externes = (rdv: RendezVousOutlook) =>
    rdv.adresses.filter((adresse) => domaineDe(adresse) !== monDomaine && !collegues.has(adresse));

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
      inconnus.push({ sourceId: rdv.id, sujet: rdv.sujet, date: rdv.date });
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
    });
  }

  // Le plus proche d'aujourd'hui d'abord : c'est celui qu'on a en tête.
  const ecart = (date: Date) => Math.abs(date.getTime() - maintenant.getTime());
  lignes.sort((a, b) => ecart(a.date) - ecart(b.date));
  inconnus.sort((a, b) => ecart(a.date) - ecart(b.date));
  return { etat: "ok", lignes, inconnus };
}

const schemaConfirmation = z.object({
  sourceId: z.string().trim().min(1, "Ce rendez-vous n'a pas d'identifiant Outlook."),
  compteRendu: z.string().trim().max(5000).optional(),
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
 * ordinaire. Objet, date, contact et compte sont RELUS chez Microsoft et dans
 * le CRM — jamais pris dans la demande : seuls le compte rendu et la
 * prochaine action viennent de l'écran. Refusé si le rendez-vous n'est plus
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

  const { compteRendu, prochaineActionTitre, prochaineActionEcheanceLe } = analyse.data;
  return creerActivite(
    {
      type: "RDV",
      sens: "SORTANT",
      sujet: rdv.sujet.slice(0, 200),
      dateActivite: rdv.date.toISOString(),
      contactId: rdv.contact.id,
      compteId: rdv.contact.compte?.id ?? "",
      ...(compteRendu ? { compteRendu } : {}),
      ...(prochaineActionTitre ? { prochaineActionTitre } : {}),
      ...(prochaineActionEcheanceLe ? { prochaineActionEcheanceLe } : {}),
    },
    contexte,
    { source: "OUTLOOK_RDV", sourceId: rdv.sourceId },
    options.maintenant ?? new Date(),
  );
}
