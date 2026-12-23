/**
 * =============================================================================
 *  Service — Recrutement chez un client (chasse de tête, 23/12/2026)
 * =============================================================================
 *  Un client recrute EN INTERNE un candidat que nous lui présentons. C'est un
 *  objet À PART, décidé par Louis : jamais un besoin, jamais un positionnement.
 *
 *  ZÉRO STATISTIQUE, PAR CONSTRUCTION : aucun compteur (entonnoir,
 *  recrutement, objectifs, point hebdo, grille) ne lit `recrutements_clients`
 *  — `tests/architecture.test.ts` nomme les seuls fichiers qui le lisent.
 *  La victoire ne crée AUCUNE mission (règle 18 : une mission naît d'un R+).
 *
 *  LA VICTOIRE : le candidat passe « Recruté chez le client » (jamais
 *  consultant, freelance ni porté), on saisit le salaire d'embauche et le
 *  pourcentage de fees. Le fee (`feeDuRecrutement`, pur) est un CA DISTINCT,
 *  « CA recrutement », attribué au PORTEUR et compté par
 *  `lireChiffresFinanciers` à la date du recrutement — en une fois.
 *
 *  CE QU'ON VOIT : la pyramide du porteur et sa société
 *  (`filtreRecrutementsClients`), jamais un accès partagé — un recrutement
 *  porte un salaire. Écrire : `exigerDroitSurFiche(…, "RECRUTEMENT_CLIENT")`,
 *  donc rien en « voir comme ». Tout se journalise (règle 9), tout s'archive
 *  (règle 8).
 *
 *  LE VARIABLE N'EN SAIT RIEN (décision de Louis) : rien n'est calculé ni
 *  branché. Le recrutement reste identifiable — porteur, date, statut — pour
 *  une future prime forfaitaire.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtreContacts, filtreRecrutementsClients, filtreVivier } from "@/lib/perimetre";
import { feeDuRecrutement } from "@/lib/recrutements-clients";
import {
  schemaAbandonRecrutementClient,
  schemaConclusionRecrutementClient,
  schemaCorrectionRecrutementClient,
  schemaRecrutementClient,
} from "@/lib/validations";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { perimetreDe } from "@/lib/services/perimetre";
import { estDansPerimetre } from "@/lib/perimetre";
import { verifierReferencesActives } from "@/lib/services/archivage";
import { choisirSocietePorteuse, exigerAccesAuCompte } from "@/lib/services/societes";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne } from "@/lib/services/visibilite";
import { journaliserArchivage, journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { contientTexte, nomComplet, rechercheMultiMots } from "@/lib/utils";

const SELECTION_LISTE = {
  id: true,
  poste: true,
  statut: true,
  etape: true,
  fourchetteMinCentimes: true,
  fourchetteMaxCentimes: true,
  salaireRecruteCentimes: true,
  pourcentageFeesCentiemes: true,
  recruteLe: true,
  motifAbandon: true,
  notes: true,
  entite: true,
  creeLe: true,
  archiveLe: true,
  compteId: true,
  contactId: true,
  candidatId: true,
  proprietaireId: true,
  compte: { select: { id: true, nom: true } },
  contact: { select: { id: true, prenom: true, nom: true } },
  candidat: { select: { id: true, prenom: true, nom: true } },
  proprietaire: { select: { id: true, prenom: true, nom: true } },
} as const;

/** Les candidats visibles parmi ceux-ci (règle du vivier) : on ne nomme pas les autres. */
async function candidatsVisibles(ids: readonly string[], contexte: Contexte): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const perimetre = await perimetreDe(contexte);
  const visibles = await db.candidat.findMany({
    where: { id: { in: [...ids] }, ...filtreVivier(perimetre) },
    select: { id: true },
  });
  return new Set(visibles.map((candidat) => candidat.id));
}

type LigneBrute = Awaited<ReturnType<typeof lireLignes>>[number];

async function lireLignes(where: object) {
  return db.recrutementClient.findMany({
    where,
    orderBy: [{ creeLe: "desc" }, { id: "asc" }],
    select: SELECTION_LISTE,
  });
}

/** Une ligne pour l'écran : le fee calculé, le candidat nommé seulement si on le voit. */
function presenter(ligne: LigneBrute, visibles: Set<string>) {
  const candidatVisible = ligne.candidat !== null && visibles.has(ligne.candidat.id);
  return {
    ...ligne,
    candidat: candidatVisible ? ligne.candidat : null,
    candidatMasque: ligne.candidat !== null && !candidatVisible,
    feeCentimes: ligne.statut === "RECRUTE" ? feeDuRecrutement(ligne.salaireRecruteCentimes, ligne.pourcentageFeesCentiemes) : null,
  };
}

export type RecrutementClientAffiche = ReturnType<typeof presenter>;

/** La liste de l'onglet « Recrutement » de Besoins & RT. */
export async function listerRecrutementsClients(
  filtres: { statut?: string | null; recherche?: string | null; archives?: boolean },
  contexte: Contexte,
): Promise<RecrutementClientAffiche[]> {
  if (!contexte.utilisateurId) return [];
  const perimetre = await perimetreDe(contexte, { partages: false });
  // Le filtre de périmètre porte son propre `AND` : la recherche se pose à côté.
  const lignes = await lireLignes({
    AND: [
      filtres.archives ? { archiveLe: { not: null } } : ACTIF,
      filtres.statut ? { statut: filtres.statut } : {},
      filtreRecrutementsClients(perimetre),
      rechercheMultiMots(filtres.recherche, (mot) => [
        { poste: contientTexte(mot) },
        { compte: { nom: contientTexte(mot) } },
      ]),
    ],
  });
  const visibles = await candidatsVisibles(lignes.flatMap((l) => (l.candidatId ? [l.candidatId] : [])), contexte);
  return lignes.map((ligne) => presenter(ligne, visibles));
}

/** Un recrutement, lu comme sa liste ; `null` pour qui ne le voit pas. */
export async function lireRecrutementClient(id: string, contexte: Contexte): Promise<ResultatService<RecrutementClientAffiche>> {
  if (!contexte.utilisateurId) return echecIntrouvable("Ce recrutement est introuvable.");
  const perimetre = await perimetreDe(contexte, { partages: false });
  const [ligne] = await lireLignes({ id, ...filtreRecrutementsClients(perimetre) });
  if (!ligne) return echecIntrouvable("Ce recrutement est introuvable.");
  const visibles = await candidatsVisibles(ligne.candidatId ? [ligne.candidatId] : [], contexte);
  return reussite(presenter(ligne, visibles));
}

/**
 * LES MENTIONS d'un client ou d'un candidat : « Recrutement — X recruté par
 * Y ». Ni salaire, ni fee, ni mission — juste le fait.
 */
export async function lireMentionsRecrutement(
  cible: { compteId: string } | { candidatId: string },
  contexte: Contexte,
) {
  if (!contexte.utilisateurId) return [];
  const perimetre = await perimetreDe(contexte, { partages: false });
  const lignes = await db.recrutementClient.findMany({
    where: { ...ACTIF, ...cible, ...filtreRecrutementsClients(perimetre) },
    orderBy: [{ creeLe: "desc" }, { id: "asc" }],
    select: {
      id: true,
      poste: true,
      statut: true,
      recruteLe: true,
      candidatId: true,
      compte: { select: { id: true, nom: true } },
      contact: { select: { prenom: true, nom: true } },
      candidat: { select: { prenom: true, nom: true } },
    },
  });
  const visibles = await candidatsVisibles(lignes.flatMap((l) => (l.candidatId ? [l.candidatId] : [])), contexte);
  return lignes.map((ligne) => ({
    id: ligne.id,
    poste: ligne.poste,
    statut: ligne.statut,
    recruteLe: ligne.recruteLe,
    compte: ligne.compte,
    candidat: ligne.candidat && ligne.candidatId && visibles.has(ligne.candidatId) ? nomComplet(ligne.candidat.prenom, ligne.candidat.nom) : ligne.candidat ? "un candidat" : null,
    recrutePar: ligne.contact ? nomComplet(ligne.contact.prenom, ligne.contact.nom) : null,
  }));
}

/** Le contact doit être du même client, et visible. */
async function verifierContact(contactId: string | null, compteId: string, contexte: Contexte) {
  if (!contactId) return null;
  const perimetre = await perimetreDe(contexte);
  const contact = await db.contact.findFirst({
    where: { id: contactId, ...ACTIF, ...filtreContacts(perimetre) },
    select: { compteId: true },
  });
  if (!contact) return echec("Ce contact est introuvable.", { contactId: ["Contact introuvable."] });
  if (contact.compteId !== compteId) return echec("Ce contact n'est pas chez ce client.", { contactId: ["Choisissez un contact du client."] });
  return null;
}

/** Le candidat doit être actif et visible : on ne présente pas ce qu'on ne voit pas. */
async function verifierCandidat(candidatId: string | null, contexte: Contexte) {
  if (!candidatId) return null;
  const candidat = await db.candidat.findUnique({
    where: { id: candidatId },
    select: { archiveLe: true, anonymiseLe: true, supprimeLe: true, statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT },
  });
  if (!candidat || candidat.supprimeLe) return echec("Ce candidat est introuvable.", { candidatId: ["Candidat introuvable."] });
  const refus = refusSurPersonne(contexte, await perimetreDe(contexte), candidat);
  if (refus) return refus;
  if (candidat.archiveLe || candidat.anonymiseLe) return echecEtat("Ce candidat est archivé ou anonymisé : il ne se présente plus.");
  return null;
}

/** Le porteur : soi par défaut ; un autre, seulement actif et de son périmètre. */
async function porteurDuRecrutement(demande: string | null, contexte: Contexte) {
  if (!demande || demande === contexte.utilisateurId) return reussite(contexte.utilisateurId);
  const perimetre = await perimetreDe(contexte, { partages: false });
  const personne = await db.utilisateur.findUnique({ where: { id: demande }, select: { actif: true } });
  if (!personne?.actif || !estDansPerimetre(perimetre, demande)) {
    return echec("Ce porteur n'est pas dans votre équipe.", { proprietaireId: ["Choisissez quelqu'un de votre équipe."] });
  }
  return reussite<string | null>(demande);
}

export async function creerRecrutementClient(entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaRecrutementClient.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refusDroit = exigerDroit(contexte, "creer", "RECRUTEMENT_CLIENT");
  if (refusDroit) return refusDroit;
  const donnees = analyse.data;

  const refusReferences = await verifierReferencesActives({ compteId: donnees.compteId, contactId: donnees.contactId });
  if (refusReferences) return refusReferences;
  const refusCompte = await exigerAccesAuCompte(donnees.compteId, contexte, { ecriture: true });
  if (refusCompte) return refusCompte;
  const refusContact = await verifierContact(donnees.contactId, donnees.compteId, contexte);
  if (refusContact) return refusContact;
  const refusCandidat = await verifierCandidat(donnees.candidatId, contexte);
  if (refusCandidat) return refusCandidat;
  const porteur = await porteurDuRecrutement(donnees.proprietaireId, contexte);
  if (!porteur.succes) return porteur;
  const societe = await choisirSocietePorteuse(null, contexte);
  if (!societe.succes) return societe;

  const cree = await db.$transaction(async (transaction) => {
    const recrutement = await transaction.recrutementClient.create({
      data: {
        compteId: donnees.compteId,
        contactId: donnees.contactId,
        poste: donnees.poste,
        fourchetteMinCentimes: donnees.fourchetteMinCentimes,
        fourchetteMaxCentimes: donnees.fourchetteMaxCentimes,
        candidatId: donnees.candidatId,
        notes: donnees.notes,
        proprietaireId: porteur.donnees,
        entite: societe.donnees,
        creeParId: contexte.utilisateurId,
      },
      select: { id: true },
    });
    await journaliserCreation(transaction, "RECRUTEMENT_CLIENT", recrutement.id, contexte);
    return recrutement;
  });
  return reussite(cree);
}

/** La fiche COMPLÈTE, que le journal compare (règle 9), et les droits sur elle. */
async function relirePourEcrire(id: string, contexte: Contexte) {
  const actuel = await db.recrutementClient.findUnique({ where: { id } });
  if (!actuel) return { ok: false, refus: echecIntrouvable("Ce recrutement est introuvable.") } as const;
  const refus = await exigerDroitSurFiche(contexte, "modifier", "RECRUTEMENT_CLIENT", actuel);
  if (refus) return { ok: false, refus } as const;
  return { ok: true, actuel } as const;
}

export async function modifierRecrutementClient(id: string, entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaCorrectionRecrutementClient.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const lu = await relirePourEcrire(id, contexte);
  if (!lu.ok) return lu.refus;
  const { actuel } = lu;
  if (actuel.archiveLe) return echecEtat("Ce recrutement est archivé : restaurez-le pour le corriger.");
  if (actuel.statut !== "EN_COURS") return echecEtat("Ce recrutement est conclu : il ne se corrige plus.");

  const donnees = analyse.data;
  if (donnees.contactId !== undefined) {
    const refus = (await verifierReferencesActives({ contactId: donnees.contactId }, { contactId: actuel.contactId })) ?? (donnees.contactId !== actuel.contactId ? await verifierContact(donnees.contactId, actuel.compteId, contexte) : null);
    if (refus) return refus;
  }
  if (donnees.candidatId !== undefined && donnees.candidatId !== actuel.candidatId) {
    const refus = await verifierCandidat(donnees.candidatId, contexte);
    if (refus) return refus;
  }
  const min = donnees.fourchetteMinCentimes !== undefined ? donnees.fourchetteMinCentimes : actuel.fourchetteMinCentimes;
  const max = donnees.fourchetteMaxCentimes !== undefined ? donnees.fourchetteMaxCentimes : actuel.fourchetteMaxCentimes;
  if (min !== null && max !== null && min > max) return echec("La fourchette basse dépasse la haute.", { fourchetteMaxCentimes: ["Plus basse que la fourchette basse."] });

  await db.$transaction(async (transaction) => {
    const modifie = await transaction.recrutementClient.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "RECRUTEMENT_CLIENT", id, actuel, modifie, contexte);
  });
  return reussite({ id });
}

/**
 * LA VICTOIRE : recruté chez le client. Salaire et pourcentage saisis, le
 * candidat passe « Recruté chez le client » dans la même transaction — une
 * conséquence, comme l'attribution d'un compte au D+ : elle ne demande pas le
 * droit sur la fiche du candidat. Aucune mission n'est créée.
 */
export async function conclureRecrutementClient(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; feeCentimes: number }>> {
  const analyse = schemaConclusionRecrutementClient.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const lu = await relirePourEcrire(id, contexte);
  if (!lu.ok) return lu.refus;
  const { actuel } = lu;
  if (actuel.archiveLe) return echecEtat("Ce recrutement est archivé : restaurez-le d'abord.");
  if (actuel.statut !== "EN_COURS") return echecEtat("Ce recrutement est déjà conclu.");
  if (!actuel.candidatId) return echec("Choisissez d'abord le candidat recruté.", { candidatId: ["Le candidat recruté manque."] });

  const recruteLe = analyse.data.recruteLe ?? maintenant;
  if (recruteLe > maintenant) return echec("La date de recrutement ne peut pas être dans le futur.", { recruteLe: ["Date future."] });

  const candidat = await db.candidat.findUnique({
    where: { id: actuel.candidatId },
    include: { missions: { where: { ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS"] } }, select: { id: true } } },
  });
  if (!candidat || candidat.anonymiseLe || candidat.archiveLe) return echecEtat("Ce candidat est archivé ou anonymisé.");
  if (candidat.missions.length > 0) return echecEtat("Ce candidat est en mission chez nous : terminez sa mission avant de conclure.");

  const fee = feeDuRecrutement(analyse.data.salaireRecruteCentimes, analyse.data.pourcentageFeesCentiemes);
  if (fee === null) return echec("Le salaire et le pourcentage doivent être positifs.");

  await db.$transaction(async (transaction) => {
    const modifie = await transaction.recrutementClient.update({
      where: { id },
      data: {
        statut: "RECRUTE",
        salaireRecruteCentimes: analyse.data.salaireRecruteCentimes,
        pourcentageFeesCentiemes: analyse.data.pourcentageFeesCentiemes,
        recruteLe,
      },
    });
    await journaliserModification(transaction, "RECRUTEMENT_CLIENT", id, actuel, modifie, contexte);
    if (candidat.statut !== "RECRUTE_CLIENT") {
      const { missions: _missions, ...avant } = candidat;
      const apres = await transaction.candidat.update({ where: { id: candidat.id }, data: { statut: "RECRUTE_CLIENT" } });
      await journaliserModification(transaction, "CANDIDAT", candidat.id, avant, apres, contexte);
    }
  });
  return reussite({ id, feeCentimes: fee });
}

export async function abandonnerRecrutementClient(id: string, entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaAbandonRecrutementClient.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const lu = await relirePourEcrire(id, contexte);
  if (!lu.ok) return lu.refus;
  const { actuel } = lu;
  if (actuel.archiveLe) return echecEtat("Ce recrutement est archivé.");
  if (actuel.statut !== "EN_COURS") return echecEtat("Ce recrutement est déjà conclu.");
  await db.$transaction(async (transaction) => {
    const modifie = await transaction.recrutementClient.update({
      where: { id },
      data: { statut: "ABANDONNE", motifAbandon: analyse.data.motif },
    });
    await journaliserModification(transaction, "RECRUTEMENT_CLIENT", id, actuel, modifie, contexte);
  });
  return reussite({ id });
}

async function changerArchivage(id: string, action: "ARCHIVAGE" | "RESTAURATION", contexte: Contexte, maintenant: Date) {
  const lu = await relirePourEcrire(id, contexte);
  if (!lu.ok) return lu.refus;
  const { actuel } = lu;
  if (action === "ARCHIVAGE" && actuel.archiveLe) return echecEtat("Ce recrutement est déjà archivé.");
  if (action === "RESTAURATION" && !actuel.archiveLe) return echecEtat("Ce recrutement n'est pas archivé.");
  await db.$transaction(async (transaction) => {
    await transaction.recrutementClient.update({
      where: { id },
      data: action === "ARCHIVAGE" ? { archiveLe: maintenant, archiveParId: contexte.utilisateurId } : { archiveLe: null, archiveParId: null },
    });
    await journaliserArchivage(transaction, "RECRUTEMENT_CLIENT", id, action, contexte);
  });
  return reussite({ id });
}

export async function archiverRecrutementClient(id: string, contexte: Contexte, maintenant = new Date()) {
  return changerArchivage(id, "ARCHIVAGE", contexte, maintenant);
}

export async function restaurerRecrutementClient(id: string, contexte: Contexte, maintenant = new Date()) {
  return changerArchivage(id, "RESTAURATION", contexte, maintenant);
}

/**
 * Les candidats qu'on peut présenter : actifs, non anonymisés, qu'on VOIT
 * (règle du vivier), pas déjà recrutés chez un client. Pour la liste à choix.
 */
export async function listerCandidatsPresentables(contexte: Contexte) {
  if (!contexte.utilisateurId) return [];
  const perimetre = await perimetreDe(contexte);
  const candidats = await db.candidat.findMany({
    where: { AND: [ACTIF, { anonymiseLe: null, statut: { not: "RECRUTE_CLIENT" } }, filtreVivier(perimetre)] },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }, { id: "asc" }],
    take: 2_000,
    select: { id: true, prenom: true, nom: true, titre: true },
  });
  return candidats.map((c) => ({ id: c.id, libelle: `${nomComplet(c.prenom, c.nom)}${c.titre ? ` — ${c.titre}` : ""}` }));
}
