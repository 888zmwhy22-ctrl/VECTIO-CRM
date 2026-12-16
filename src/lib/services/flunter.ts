/**
 * =============================================================================
 *  Service — Importer ses appels Flunter (lot « Connexions API »)
 * =============================================================================
 *  D'UN BOUTON — ou, `FLUNTER_AUTO` allumé, à l'ouverture de Ma journée et
 *  du Mode appel (`flunter-envoi.ts`, décision du 08/12/2026) : chacun importe SES
 *  appels sortants — ceux que Flunter attribue à son adresse —, qui deviennent
 *  des échanges « Appel sortant » à son nom, donc des cold calls comptés par
 *  `indicateurs.ts` comme une saisie à la main (règle 21). Personne n'écrit
 *  au nom d'un autre.
 *
 *  SANS DOUBLON, PAR LA BASE : chaque appel porte `sourceExterne`
 *  FLUNTER_APPEL et `sourceExterneId` « flunter:<uuid> », UNIQUE en base.
 *  Réimporter la même semaine ne fait rien.
 *
 *  LE CONTACT SE RECONNAÎT par son email, sinon par le numéro appelé
 *  (`cleTelephone`). Un appel qu'on ne sait pas rattacher n'est pas consigné
 *  « dans le vide » : il est NOMMÉ dans le compte rendu (règle 26, esprit des
 *  lignes écartées). Un contact OPPOSÉ AU DÉMARCHAGE n'est pas consigné non
 *  plus : l'appel est signalé, pour qu'on comprenne pourquoi il a eu lieu
 *  (règle 4).
 *
 *  UNE CONNEXION EN PANNE NE BLOQUE RIEN : le refus dit ce qui se passe, et
 *  l'écran garde la date du dernier appel importé.
 *
 *  Interrupteur `CONNEXION_FLUNTER` (règle 40). Clé `FLUNTER_CLE_API`, posée
 *  au coffre (FLUNTER-CLE-API) ; absente, « non configuré ».
 * =============================================================================
 */

import { listesParBmActives } from "@/lib/services/listes-actives";
import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { blocagesDeDemarchage } from "@/lib/services/reservations";
import { cleTelephone } from "@/lib/dedoublonnage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import {
  lireAppels,
  lireContactFlunter,
  lireIssuesFlunter,
  utilisateurFlunter,
  type AppelFlunter,
  type ContactLuFlunter,
  type LecteurFlunter,
} from "@/lib/flunter/appels";
import { estIssueDeductible, issueDeLAppel } from "@/lib/flunter/issues";
import { creerActivite } from "@/lib/services/activites";
import { refleterEtatFlunter, type BilanRetourFlunter } from "@/lib/services/flunter-retour";
import { enregistrerReferentielsFlunter } from "@/lib/services/flunter-referentiels";
import { echec, echecDroit, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";

/** Ce qu'une personne voit avant d'importer : configuré ou non, et où elle en est. */
export type EtatFlunter = { configure: boolean; dernierAppelImporteLe: Date | null };

export type BilanFlunter = {
  consignes: number;
  dejaConnus: number;
  /**
   * 11/12/2026 : les appels DÉJÀ importés dont le résultat a été corrigé dans
   * Flunter depuis (« Ne répond pas » → « Rendez-vous pris »), reportés sur la
   * fiche. Comptés à part : ils ne sont pas dans `dejaConnus`.
   */
  resultatsMisAJour: number;
  /** Les appels non consignés, chacun avec sa raison. */
  ecartes: { repere: string; motif: string }[];
  /**
   * Lot 14 : les appels CONSIGNÉS sur un contact qu'un collègue suivait, ou
   * chez un client. L'appel a eu lieu, il s'écrit ; mais il le dit, pour que
   * le double appel se règle entre les deux personnes plutôt qu'au téléphone.
   */
  signales: { repere: string; motif: string }[];
  /** 10/12/2026 : le retour sur les fiches (statut du lead, issue, nombre d'appels). */
  retour: BilanRetourFlunter;
};

/** Statuts Flunter d'un appel encore en cours : 0 créé, 1 lancé, 2 sonne. */
export const EN_COURS = new Set([0, 1, 2]);

const schemaImport = z.object({
  jours: z.coerce.number().int().min(1).max(90).default(7),
});

export const SOURCE_FLUNTER = "FLUNTER_APPEL" as const;
export const cleAppel = (uuid: string) => `flunter:${uuid}`;

export async function lireEtatFlunter(contexte: Contexte): Promise<ResultatService<EtatFlunter>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous pour importer vos appels.");
  const dernier = await db.activite.findFirst({
    where: { sourceExterne: SOURCE_FLUNTER, auteurId: contexte.utilisateurId },
    orderBy: { dateActivite: "desc" },
    select: { dateActivite: true },
  });
  return reussite({ configure: secretDeLEnvironnement("FLUNTER_CLE_API") !== null, dernierAppelImporteLe: dernier?.dateActivite ?? null });
}

export type ContactAppele = { id: string; compteId: string | null; optOut: boolean; nom: string };

/** Les contacts actifs, par email et par numéro — un numéro partagé n'est pas une clé. */
export async function annuaire() {
  const contacts = await db.contact.findMany({
    where: { ...ACTIF },
    select: { id: true, compteId: true, optOut: true, prenom: true, nom: true, email: true, emailPerso: true, telephone: true, mobile: true, mobilePerso: true },
  });
  const parEmail = new Map<string, ContactAppele>();
  const parNumero = new Map<string, ContactAppele | "PLUSIEURS">();
  for (const c of contacts) {
    const fiche = { id: c.id, compteId: c.compteId, optOut: c.optOut, nom: `${c.prenom} ${c.nom}`.trim() };
    for (const adresse of [c.email, c.emailPerso]) if (adresse) parEmail.set(adresse.toLowerCase(), fiche);
    for (const numero of new Set([c.telephone, c.mobile, c.mobilePerso].map(cleTelephone).filter(Boolean) as string[])) {
      const deja = parNumero.get(numero);
      parNumero.set(numero, deja && deja !== "PLUSIEURS" && deja.id !== fiche.id ? "PLUSIEURS" : fiche);
    }
  }
  return { parEmail, parNumero };
}

export function duree(secondes: number): string {
  const minutes = Math.floor(secondes / 60);
  return minutes > 0 ? `${minutes} min ${String(secondes % 60).padStart(2, "0")} s` : `${secondes} s`;
}

/**
 * Les correspondances d'issues : celles RÉGLÉES dans Administration, et les
 * libellés de Flunter pour déduire les autres — lus une fois par import, et
 * seulement si un appel porte une issue qui n'est pas réglée. Une panne de
 * cette lecture n'arrête rien : l'issue reste alors vide, jamais inventée.
 */
export async function correspondancesIssues(appels: readonly AppelFlunter[], lire: LecteurFlunter, cle: string, maintenant: Date) {
  const reglees = new Map((await db.issueFlunter.findMany()).map((ligne) => [ligne.valeurFlunter, ligne.issueAppel]));
  const libelles = new Map<number, string>();
  if (appels.some((appel) => appel.issue !== null && !reglees.has(appel.issue))) {
    const lues = await lireIssuesFlunter(lire, cle);
    if (lues.succes) {
      for (const issue of lues.donnees) libelles.set(issue.valeur, issue.libelle);
      // Gardés pour l'affichage (« Pas de réponse », jamais « Issue n° 9 »).
      await enregistrerReferentielsFlunter({ issues: lues.donnees, statuts: [] }, maintenant);
    }
  }
  return { reglees, libelles };
}

/**
 * Un appel vers un contact inconnu : gardé pour qu'on décide (« Créer le
 * contact » ou « Ignorer », Mes connexions). Une fois par appel, garanti par
 * la base (`appelUuid` unique) ; le contact Flunter n'est lu que pour un
 * appel encore jamais gardé.
 */
export async function garderAppelInconnu(
  appel: AppelFlunter,
  issue: string | null,
  utilisateurId: string,
  lire: LecteurFlunter,
  cle: string,
  dejaGardes: ReadonlySet<string>,
): Promise<void> {
  if (dejaGardes.has(appel.uuid)) return;
  const lu: ContactLuFlunter | null = appel.contactUuid ? await lireContactFlunter(lire, cle, appel.contactUuid) : null;
  const [prenomAppel, ...resteAppel] = (appel.contactNom ?? "").split(/\s+/).filter(Boolean);
  await db.appelFlunterInconnu.createMany({
    data: [
      {
        appelUuid: appel.uuid,
        utilisateurId,
        le: appel.le,
        dureeSecondes: appel.dureeSecondes,
        issueAppel: issue,
        flunterContactUuid: appel.contactUuid,
        prenom: lu?.prenom ?? (resteAppel.length > 0 ? prenomAppel : null),
        nom: lu?.nom ?? (resteAppel.length > 0 ? resteAppel.join(" ") : (prenomAppel ?? null)),
        email: lu?.email ?? appel.contactEmail,
        telephone: appel.numero ?? lu?.telephones[0] ?? null,
        entreprise: lu?.entreprise ?? null,
        poste: lu?.poste ?? null,
      },
    ],
    skipDuplicates: true,
  });
}

/**
 * Le contact du CRM qu'un appel a joint : par son email, sinon par le numéro
 * appelé (ou ceux du contact Flunter). « PLUSIEURS » quand ce numéro est
 * partagé — on ne choisit pas. Écrit une fois, pour l'import de ses appels et
 * la relecture de l'équipe (lot « Listes par BM » 3).
 */
export async function contactDeLAppel(
  appel: AppelFlunter,
  { parEmail, parNumero }: Awaited<ReturnType<typeof annuaire>>,
  lire: LecteurFlunter,
  cle: string,
): Promise<ContactAppele | "PLUSIEURS" | null> {
  let contact: ContactAppele | "PLUSIEURS" | null = appel.contactEmail ? (parEmail.get(appel.contactEmail.toLowerCase()) ?? null) : null;
  if (!contact) {
    const numeros = appel.numero
      ? [appel.numero]
      : appel.contactUuid
        ? ((await lireContactFlunter(lire, cle, appel.contactUuid))?.telephones ?? [])
        : [];
    for (const numero of numeros) {
      const cleNumero = cleTelephone(numero);
      const trouve = cleNumero ? parNumero.get(cleNumero) : undefined;
      if (trouve) {
        contact = trouve;
        break;
      }
    }
  }
  return contact;
}

/** Ce qu'il faut savoir d'un appel déjà importé pour juger si son résultat a changé. */
const CHAMPS_APPEL_CONNU = {
  id: true,
  sourceExterneId: true,
  contactId: true,
  auteurId: true,
  issueAppel: true,
  dateActivite: true,
  archiveLe: true,
  supprimeLe: true,
} as const;
type AppelConnu = {
  id: string;
  sourceExterneId: string | null;
  contactId: string | null;
  auteurId: string | null;
  issueAppel: string | null;
  dateActivite: Date;
  archiveLe: Date | null;
  supprimeLe: Date | null;
};

/**
 * Les appels DÉJÀ importés dont le résultat a CHANGÉ dans Flunter (décision
 * de Louis du 11/12/2026) — sinon une correction faite dans Flunter après
 * l'import (« Ne répond pas » → « Rendez-vous pris ») se perdait, et l'alerte
 * « RDV pris via Flunter à confirmer » ne se déclenchait jamais.
 *
 * Seulement : une ligne ACTIVE, à MON nom (l'import ne touche que mes appels),
 * sur un contact ni opposé (règle 4) ni archivé, et le DERNIER appel Flunter
 * de ce contact — en base comme dans ce qui s'importe à l'instant. Le résultat
 * a changé quand il diffère du miroir (`contacts_flunter.issueFlunter`) ou
 * quand il donne une issue déductible autre que celle de la ligne. Un appel
 * inchangé n'est ni relu ni réécrit (règle 26) : il reste « déjà connu ».
 */
async function resultatsChanges(
  dejaImportes: readonly { appel: AppelFlunter; activite: AppelConnu }[],
  aConsigner: readonly { appel: AppelFlunter; contact: ContactAppele }[],
  issueDe: (appel: AppelFlunter) => string | null,
  contexte: Contexte,
): Promise<{ appel: AppelFlunter; activite: AppelConnu }[]> {
  const candidats = dejaImportes.filter(
    ({ activite }) =>
      activite.contactId !== null &&
      activite.archiveLe === null &&
      activite.supprimeLe === null &&
      activite.auteurId === contexte.utilisateurId,
  );
  if (candidats.length === 0) return [];
  const ids = [...new Set(candidats.map(({ activite }) => activite.contactId as string))];
  const [contacts, appels, miroirs] = await Promise.all([
    db.contact.findMany({
      where: { id: { in: ids }, optOut: false, archiveLe: null, supprimeLe: null },
      select: { id: true },
    }),
    db.activite.findMany({
      where: { contactId: { in: ids }, sourceExterne: SOURCE_FLUNTER, archiveLe: null, supprimeLe: null },
      orderBy: [{ dateActivite: "desc" }, { id: "desc" }],
      select: { id: true, contactId: true },
    }),
    db.contactFlunter.findMany({
      where: { contactId: { in: ids } },
      select: { contactId: true, issueFlunter: true, dernierAppelFlunterLe: true },
    }),
  ]);
  const travailles = new Set(contacts.map((c) => c.id));
  const dernierEnBase = new Map<string, string>();
  for (const a of appels) if (a.contactId && !dernierEnBase.has(a.contactId)) dernierEnBase.set(a.contactId, a.id);
  const miroirParContact = new Map(miroirs.map((m) => [m.contactId, m]));

  return candidats.filter(({ appel, activite }) => {
    const contactId = activite.contactId as string;
    if (!travailles.has(contactId) || dernierEnBase.get(contactId) !== activite.id) return false;
    // Un appel plus récent s'importe à l'instant sur ce contact : c'est lui le dernier.
    if (aConsigner.some((a) => a.contact.id === contactId && a.appel.le > appel.le)) return false;
    const miroir = miroirParContact.get(contactId);
    // Le miroir connaît un appel plus récent (d'un collègue) : ce n'est plus le dernier.
    if (miroir?.dernierAppelFlunterLe && miroir.dernierAppelFlunterLe > appel.le) return false;
    const nouvelle = issueDe(appel);
    return (miroir !== undefined && miroir.issueFlunter !== appel.issue) || (nouvelle !== null && nouvelle !== activite.issueAppel);
  });
}

/**
 * L'issue de l'APPEL lui-même ne suit que si le nouveau résultat en donne
 * une DÉDUCTIBLE (répondeur, NRP, pas intéressé, rappeler) et qu'elle a
 * changé. « Rendez-vous pris » n'en fabrique aucune (règle 25) : la ligne
 * garde la sienne, et c'est le miroir qui porte le rendez-vous. Droit de
 * modifier l'échange (règle 15), journalisé dans la même transaction (règle
 * 9) ; la date de l'appel ne bouge jamais.
 */
async function reporterIssueChangee(activite: AppelConnu, nouvelle: string | null, contexte: Contexte): Promise<void> {
  if (!estIssueDeductible(nouvelle) || nouvelle === activite.issueAppel) return;
  const fiche = await db.activite.findUnique({ where: { id: activite.id } });
  if (!fiche) return;
  if (await exigerDroitSurFiche(contexte, "modifier", "ACTIVITE", fiche)) return;
  await db.$transaction(async (transaction) => {
    const avant = await transaction.activite.findUniqueOrThrow({ where: { id: activite.id } });
    if (avant.issueAppel === nouvelle || avant.archiveLe || avant.supprimeLe) return;
    const apres = await transaction.activite.update({ where: { id: activite.id }, data: { issueAppel: nouvelle } });
    await journaliserModification(transaction, "ACTIVITE", activite.id, avant, apres, contexte);
  });
}

export async function importerAppelsFlunter(
  entree: unknown,
  contexte: Contexte,
  options: { lire?: LecteurFlunter; maintenant?: Date; pause?: number } = {},
): Promise<ResultatService<BilanFlunter>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  const analyse = schemaImport.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous pour importer vos appels.");
  const refus = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refus) return refus;

  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  if (!cle) return echec("Flunter n'est pas configuré : la clé FLUNTER-CLE-API n'est pas au coffre.");

  const moi = await db.utilisateur.findUnique({ where: { id: contexte.utilisateurId }, select: { email: true } });
  if (!moi?.email) return echec("Votre fiche n'a pas d'adresse : impossible de retrouver vos appels dans Flunter.");

  const lire = options.lire ?? (fetch as unknown as LecteurFlunter);
  const maintenant = options.maintenant ?? new Date();
  const du = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - (analyse.data.jours - 1));

  const uuid = await utilisateurFlunter(lire, cle, moi.email);
  if (!uuid.succes) return echec(uuid.message);
  if (!uuid.donnees) return echec(`Aucun compte Flunter à l'adresse ${moi.email} : vos appels ne peuvent pas être retrouvés.`);

  const lus = await lireAppels(lire, cle, uuid.donnees, du, maintenant);
  if (!lus.succes) return echec(lus.message);

  const bilan: BilanFlunter = {
    consignes: 0, dejaConnus: 0, resultatsMisAJour: 0, ecartes: [], signales: [],
    retour: { contactsRelus: 0, statutsMisAJour: 0, statutsRefuses: 0 },
  };
  if (lus.donnees.illisibles > 0) {
    bilan.ecartes.push({ repere: `${lus.donnees.illisibles} appel(s)`, motif: "Réponse de Flunter incomplète (identifiant ou date absents)." });
  }
  const sortants = lus.donnees.appels.filter((appel) => !appel.entrant);
  // Toutes les lignes, archivées comprises : c'est l'idempotence (une ligne
  // archivée n'est jamais recréée). La mise à jour d'un résultat, elle, ne
  // regarde que les lignes actives (`resultatsChanges`).
  const connus = new Map(
    (
      await db.activite.findMany({
        where: { sourceExterneId: { in: sortants.map((a) => cleAppel(a.uuid)) } },
        select: CHAMPS_APPEL_CONNU,
      })
    ).map((a) => [a.sourceExterneId, a]),
  );
  const { parEmail, parNumero } = await annuaire();
  const issues = await correspondancesIssues(sortants, lire, cle, maintenant);
  const { reglees, libelles } = issues;
  const issueDe = (appel: AppelFlunter) => issueDeLAppel(appel, reglees, libelles);
  const dejaGardes = new Set(
    (
      await db.appelFlunterInconnu.findMany({
        where: { appelUuid: { in: sortants.map((a) => a.uuid) } },
        select: { appelUuid: true },
      })
    ).map((a) => a.appelUuid),
  );
  const aConsigner: { appel: AppelFlunter; repere: string; contact: ContactAppele }[] = [];
  const dejaImportes: { appel: AppelFlunter; activite: AppelConnu }[] = [];

  for (const appel of sortants) {
    const repere = `${appel.contactNom ?? appel.numero ?? "Appel"} — ${appel.le.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`;
    const connu = connus.get(cleAppel(appel.uuid));
    if (connu) {
      dejaImportes.push({ appel, activite: connu });
      continue;
    }
    if (EN_COURS.has(appel.statut)) {
      bilan.ecartes.push({ repere, motif: "Appel pas encore terminé dans Flunter : il sera repris au prochain import." });
      continue;
    }

    const contact = await contactDeLAppel(appel, { parEmail, parNumero }, lire, cle);
    if (contact === "PLUSIEURS") {
      bilan.ecartes.push({ repere, motif: "Ce numéro appartient à plusieurs contacts du CRM : à consigner à la main sur le bon." });
      continue;
    }
    if (!contact) {
      await garderAppelInconnu(appel, issueDe(appel), contexte.utilisateurId, lire, cle, dejaGardes);
      bilan.ecartes.push({ repere, motif: "Contact inconnu du CRM : à créer ou ignorer dans « Appels vers des contacts inconnus »." });
      continue;
    }
    if (contact.optOut) {
      bilan.ecartes.push({ repere, motif: `${contact.nom} est opposé(e) au démarchage : l'appel n'est pas consigné, à vérifier.` });
      continue;
    }
    aConsigner.push({ appel, repere, contact });
  }

  // Lot 14 : qui suivait ces contacts AVANT ces appels — lu une fois, avant
  // d'écrire, sinon l'appel répondu se serait déjà réservé à soi.
  const blocages = await blocagesDeDemarchage(
    [...new Set(aConsigner.map((a) => a.contact.id))],
    contexte,
    maintenant,
  );

  const appelsParContact = new Map<string, AppelFlunter[]>();

  // 11/12/2026 : un appel déjà importé dont le résultat a CHANGÉ dans Flunter.
  // Il ne se recrée pas (la clé reste unique) ; il rejoint le reflet du
  // miroir, comme un appel neuf, avec son résultat frais.
  const changes = await resultatsChanges(dejaImportes, aConsigner, issueDe, contexte);
  bilan.dejaConnus = dejaImportes.length - changes.length;
  for (const { appel, activite } of changes) {
    await reporterIssueChangee(activite, issueDe(appel), contexte);
    bilan.resultatsMisAJour += 1;
    appelsParContact.set(activite.contactId!, [...(appelsParContact.get(activite.contactId!) ?? []), appel]);
  }

  for (const { appel, repere, contact } of aConsigner) {
    const resultat = await creerActivite(
      {
        type: "APPEL",
        sens: "SORTANT",
        sujet: `Appel Flunter (${duree(appel.dureeSecondes)})`,
        dateActivite: appel.le.toISOString(),
        contactId: contact.id,
        compteId: contact.compteId,
        issueAppel: issueDe(appel),
      },
      contexte,
      // La transcription et son résumé (15/12/2026, règle 25), écrits dans la
      // transaction de l'échange. Un appel DÉJÀ connu ne passe pas ici : ils
      // ne sont jamais réécrits.
      {
        source: SOURCE_FLUNTER,
        sourceId: cleAppel(appel.uuid),
        transcription: appel.transcription,
        resumeTranscription: appel.resumeTranscription,
      },
    );
    if (resultat.succes) {
      // Lot « Listes par BM » 3 : la liste et son BM au moment de l'appel.
      // Rien interrupteur éteint : l'import reste celui d'avant le lot.
      if (listesParBmActives() && appel.campagneUuid) await noterProvenanceFlunter(resultat.donnees.id, appel.campagneUuid);
      bilan.consignes += 1;
      appelsParContact.set(contact.id, [...(appelsParContact.get(contact.id) ?? []), appel]);
      const blocage = blocages.get(contact.id);
      if (blocage) bilan.signales.push({ repere, motif: `${blocage.libelle} : consigné, à voir avec la personne qui le suit.` });
    } else bilan.ecartes.push({ repere, motif: resultat.message });
  }

  // Le retour sur les fiches : seulement les contacts qui viennent de
  // recevoir un appel, ou dont le dernier résultat a changé, pour rester
  // sous les limites de Flunter.
  bilan.retour = await refleterEtatFlunter(appelsParContact, issues, contexte, {
    lire,
    cle,
    maintenant,
    pause: options.pause ?? 120,
    source: SOURCE_FLUNTER,
  });
  return reussite(bilan);
}

/**
 * Lot « Listes par BM » 3 : d'où vient un appel importé — la campagne, sa
 * liste et le BM de la liste À CET INSTANT. Une ligne technique, jamais
 * réécrite (l'histoire de la liste ne la change pas).
 */
export async function noterProvenanceFlunter(activiteId: string, campagneUuid: string): Promise<void> {
  const campagne = await db.campagneFlunter.findFirst({
    where: { campagneUuid },
    select: { listeId: true, liste: { select: { nom: true, proprietaireId: true, creeParId: true } } },
  });
  await db.provenanceAppelFlunter.createMany({
    data: [
      {
        activiteId,
        campagneUuid,
        listeId: campagne?.listeId ?? null,
        listeNom: campagne?.liste.nom ?? null,
        bmId: campagne ? (campagne.liste.proprietaireId ?? campagne.liste.creeParId ?? null) : null,
      },
    ],
    skipDuplicates: true,
  });
}
