/**
 * =============================================================================
 *  Service — Journal des modifications
 * =============================================================================
 *  Qui a fait quoi, quand, par quel canal, et pour une modification l'ancienne
 *  et la nouvelle valeur de chaque champ.
 *
 *  RÈGLE D'ÉCRITURE : les fonctions `journaliser…` reçoivent le client de la
 *  TRANSACTION dans laquelle la fiche est écrite. Si l'écriture du journal
 *  échoue, la modification est annulée avec elle. Une modification sans trace
 *  serait pire qu'une modification refusée : personne ne saurait qu'elle a eu
 *  lieu.
 *
 *  Seule la couche de services écrit ici. Une page qui écrirait elle-même en
 *  base contournerait le journal — c'est l'une des raisons de la règle 7
 *  d'AGENTS.md.
 * =============================================================================
 */

import { peutVoirLeDossierRh } from "@/lib/services/competences";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import {
  CHAMPS_SUIVIS,
  decrireChamp,
  formaterValeurJournal,
  SEPARER_LIENS,
  serialiserValeur,
  tronquer,
  type CibleLien,
} from "@/lib/journal";
import type { ActionJournal, ObjetJournalise } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { aLaPermission, estChampSensible, estDansSonPerimetre, exigerLecture, VALEUR_MASQUEE } from "@/lib/services/droits";
import {
  MISSIONS_QUI_OCCUPENT,
  RELECTURE_RECLAMATION,
  refusSurPersonne,
  refusSurReclamation,
  visibiliteFinanciereDe,
  ficheFinanciereDe,
  vueDuPointDeSuivi,
  chiffresDeMissionVisibles,
  financeDeMissionVisible,
  CHAMPS_REMUNERATION_RECRUTEMENT,
  remunerationRecrutementVisible,
} from "@/lib/services/visibilite";
// Import circulaire assumé : `perimetre.ts` journalise ses réattributions.
// Les deux ne s'appellent qu'à l'exécution, jamais au chargement du module.
import { perimetreDe } from "@/lib/services/perimetre";
import { compteVisible, contactVisible, ficheVisible, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import type { Prisma } from "@/generated/prisma/client";
import { nomComplet } from "@/lib/utils";

/** Client Prisma d'une transaction en cours. */
export type ClientTransaction = Prisma.TransactionClient;

// -----------------------------------------------------------------------------
//  Écriture
// -----------------------------------------------------------------------------

function ligneEvenement(
  evenementId: string,
  objet: ObjetJournalise,
  objetId: string,
  action: ActionJournal,
  contexte: Contexte,
) {
  return {
    evenementId,
    objet,
    objetId,
    action,
    origine: contexte.origine,
    auteurId: contexte.utilisateurId,
  };
}

/** Une fiche vient d'être créée : une ligne, sans détail de champ. */
export async function journaliserCreation(
  client: ClientTransaction,
  objet: ObjetJournalise,
  objetId: string,
  contexte: Contexte,
): Promise<void> {
  await client.journalModification.create({
    data: ligneEvenement(randomUUID(), objet, objetId, "CREATION", contexte),
  });
}

/** Une fiche vient d'être archivée ou restaurée : une ligne, sans détail. */
export async function journaliserArchivage(
  client: ClientTransaction,
  objet: ObjetJournalise,
  objetId: string,
  action: "ARCHIVAGE" | "RESTAURATION",
  contexte: Contexte,
): Promise<void> {
  await client.journalModification.create({
    data: ligneEvenement(randomUUID(), objet, objetId, action, contexte),
  });
}

/**
 * Une fiche vient d'être anonymisée : une ligne, VOLONTAIREMENT sans détail.
 * Consigner les champs effacés recopierait au journal les données
 * personnelles que l'anonymisation fait disparaître.
 */
export async function journaliserAnonymisation(
  client: ClientTransaction,
  objet: ObjetJournalise,
  objetId: string,
  contexte: Contexte,
): Promise<void> {
  await client.journalModification.create({
    data: ligneEvenement(randomUUID(), objet, objetId, "ANONYMISATION", contexte),
  });
}

/**
 * Un utilisateur sans aucune trace vient d'être supprimé : une ligne, qui
 * garde son nom. C'est la seule suppression du CRM (`depart-utilisateur.ts`),
 * et sans ce nom elle ne se relirait pas — la fiche n'existe plus pour le
 * fournir à l'affichage.
 */
export async function journaliserSuppression(
  client: ClientTransaction,
  objet: "UTILISATEUR",
  objetId: string,
  libelle: string,
  contexte: Contexte,
): Promise<void> {
  await client.journalModification.create({
    data: {
      ...ligneEvenement(randomUUID(), objet, objetId, "SUPPRESSION", contexte),
      ancienneValeur: tronquer(libelle),
    },
  });
}

/**
 * Une fiche vient d'être SUPPRIMÉE DÉFINITIVEMENT (lot J,
 * `services/suppression.ts`) : une ligne, avec ce qu'on a supprimé en clair —
 * la fiche n'apparaissant plus nulle part, rien d'autre ne le dirait.
 */
export async function journaliserSuppressionDefinitive(
  client: ClientTransaction,
  objet: ObjetJournalise,
  objetId: string,
  libelle: string,
  contexte: Contexte,
): Promise<void> {
  await client.journalModification.create({
    data: {
      ...ligneEvenement(randomUUID(), objet, objetId, "SUPPRESSION", contexte),
      ancienneValeur: tronquer(libelle),
    },
  });
}

/**
 * Une personne vient de TRANCHER une ressemblance que le CRM lui signalait
 * (lot « Intelligence de compte ») : « C'est une entité distincte de
 * Méridien ». Une ligne, sur la fiche concernée ; le choix est la nouvelle
 * valeur, en clair. Sans elle, deux comptes au nom voisin coexisteraient sans
 * que rien dise que quelqu'un a regardé.
 */
export async function journaliserDecision(
  client: ClientTransaction,
  objet: ObjetJournalise,
  objetId: string,
  champ: string,
  decision: string,
  contexte: Contexte,
): Promise<void> {
  await client.journalModification.create({
    data: {
      ...ligneEvenement(randomUUID(), objet, objetId, "DECISION", contexte),
      champ,
      nouvelleValeur: tronquer(decision),
    },
  });
}

/**
 * Un fichier vient de sortir du CRM (lot « Variable » : l'export de paie d'un
 * mois validé). Une ligne, sans détail : qui l'a téléchargé, et quand.
 */
export async function journaliserExport(
  client: ClientTransaction,
  objet: ObjetJournalise,
  objetId: string,
  contexte: Contexte,
  /** Le nombre de lignes du fichier (lot 12), quand l'export en a. */
  lignes?: number,
): Promise<void> {
  const ligne = ligneEvenement(randomUUID(), objet, objetId, "EXPORT", contexte);
  await client.journalModification.create({
    data: lignes === undefined ? ligne : { ...ligne, champ: "lignes", nouvelleValeur: String(lignes) },
  });
}

/**
 * Quelqu'un vient de consulter le variable d'une AUTRE personne (lot
 * « Variable ») : une ligne sur la fiche de la personne regardée, dont
 * l'auteur est celui qui regarde VRAIMENT — l'observateur en mode « voir
 * comme ». UNE PAR JOUR : l'index unique partiel de la migration rejette la
 * seconde, et `skipDuplicates` la fait passer en silence. Rafraîchir l'écran
 * dix fois n'écrit pas dix lignes.
 *
 * C'est une TRACE, pas une écriture métier : elle s'écrit même en « voir
 * comme », comme la clôture d'un challenge (règle 20) — sans quoi regarder
 * le variable de quelqu'un avec ses yeux ne laisserait rien.
 */
export async function tracerConsultationVariable(
  personneId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<void> {
  const lecteur = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  if (!lecteur || lecteur === personneId) return;
  await db.journalModification.createMany({
    data: [
      {
        evenementId: randomUUID(),
        objet: "UTILISATEUR",
        objetId: personneId,
        action: "CONSULTATION_VARIABLE",
        origine: contexte.origine,
        auteurId: lecteur,
        champ: "jourConsultationVariable",
        nouvelleValeur: cleJourLocal(maintenant),
      },
    ],
    skipDuplicates: true,
  });
}

/**
 * Q3b — quelqu'un d'autre que la personne a ouvert ses bilans, entretiens et
 * formations. UNE ligne par lecteur, personne et jour (index unique partiel
 * de la migration), au nom de qui regarde VRAIMENT — l'observateur en « voir
 * comme ». Même mécanique que le variable : c'est une trace, pas une écriture
 * métier, elle s'écrit donc même en lecture seule.
 */
export async function tracerConsultationBilan(
  personne: { genre: "UTILISATEUR" | "CANDIDAT"; id: string },
  contexte: Contexte,
  maintenant = new Date(),
): Promise<void> {
  const lecteur = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  if (!lecteur || (personne.genre === "UTILISATEUR" && lecteur === personne.id)) return;
  await db.journalModification.createMany({
    data: [
      {
        evenementId: randomUUID(),
        objet: personne.genre,
        objetId: personne.id,
        action: "CONSULTATION_BILAN",
        origine: contexte.origine,
        auteurId: lecteur,
        champ: "jourConsultationBilan",
        nouvelleValeur: cleJourLocal(maintenant),
      },
    ],
    skipDuplicates: true,
  });
}

/**
 * Une pièce sensible vient d'être téléchargée (contrat, titre de séjour —
 * `TYPES_TELECHARGEMENT_TRACE`, audit du 16/11/2026). Une ligne PAR
 * TÉLÉCHARGEMENT, sur le document : qui, quand, rien d'autre. C'est la seule
 * façon de répondre, après coup, à « qui a eu ce titre de séjour entre les
 * mains ? ».
 *
 * Comme la consultation du variable, c'est une TRACE et non une écriture
 * métier : elle s'écrit même en « voir comme », au nom de celui qui regarde
 * vraiment.
 */
export async function tracerTelechargement(documentId: string, contexte: Contexte): Promise<void> {
  const lecteur = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  await db.journalModification.create({
    data: {
      evenementId: randomUUID(),
      objet: "DOCUMENT",
      objetId: documentId,
      action: "TELECHARGEMENT",
      origine: contexte.origine,
      auteurId: lecteur,
    },
  });
}

/**
 * L'explorateur vient d'être exporté en Excel (audit du 16/11/2026, I5) : le
 * fichier qui circule ensuite porte le CA et les marges de tout ce que voit
 * la personne. Une ligne PAR EXPORT : qui, quand, avec quels filtres, et
 * combien de lignes — de quoi répondre à « qui a sorti ces chiffres ? ».
 *
 * Une TRACE, pas une écriture métier : elle s'écrit même en « voir comme »,
 * au nom de celui qui regarde vraiment.
 */
export async function tracerExportExplorateur(
  filtres: Record<string, string>,
  lignes: number,
  contexte: Contexte,
): Promise<void> {
  const evenementId = randomUUID();
  const auteurId = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  const base = { evenementId, objet: "EXPLORATEUR", objetId: "export", action: "EXPORT", origine: contexte.origine, auteurId };
  await db.journalModification.createMany({
    data: [
      { ...base, champ: "filtres", nouvelleValeur: tronquer(JSON.stringify(filtres)) },
      { ...base, champ: "lignes", nouvelleValeur: String(lignes) },
    ],
  });
}

/**
 * Une liste ou une analyse vient de sortir du CRM (lot 12) : une ligne PAR
 * EXPORT, écrite AVANT le fichier — qui, quoi, quel format, quels filtres,
 * combien de lignes. Au nom de qui regarde vraiment ; mais `refusExport`
 * refuse déjà tout export en « voir comme ».
 */
export async function tracerExport(
  quoi: string,
  format: "EXCEL" | "PDF",
  filtres: Record<string, unknown>,
  lignes: number | null,
  contexte: Contexte,
): Promise<void> {
  const evenementId = randomUUID();
  const auteurId = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  const base = { evenementId, objet: "EXPORT_DONNEES", objetId: quoi, action: "EXPORT", origine: contexte.origine, auteurId };
  await db.journalModification.createMany({
    data: [
      { ...base, champ: "format", nouvelleValeur: format },
      { ...base, champ: "filtres", nouvelleValeur: tronquer(JSON.stringify(filtres)) },
      ...(lignes === null ? [] : [{ ...base, champ: "lignes", nouvelleValeur: String(lignes) }]),
    ],
  });
}

/**
 * Une liste de prospection vient de partir chez Flunter (décisions de Louis
 * du 08/12/2026) : des noms et des numéros sortent du CRM, c'est un export.
 * Une ligne par envoi, AVANT que rien ne parte : quelle liste, combien de
 * contacts. Lue dans les traces d'accès, avec les autres exports.
 */
export async function tracerEnvoiFlunter(listeId: string, lignes: number, contexte: Contexte): Promise<void> {
  const evenementId = randomUUID();
  const auteurId = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  const base = { evenementId, objet: "FLUNTER", objetId: listeId, action: "EXPORT", origine: contexte.origine, auteurId };
  await db.journalModification.createMany({
    data: [
      { ...base, champ: "format", nouvelleValeur: "CAMPAGNE_FLUNTER" },
      { ...base, champ: "lignes", nouvelleValeur: String(lignes) },
    ],
  });
}

/** Ce que rend une opération d'API sensible : de l'argent du groupe, ou la paie d'une personne. */
export type NatureLectureSensible = "FINANCIERE" | "SALARIALE";

/**
 * Une opération d'API ou un outil MCP vient de rendre des chiffres ou des
 * salaires (audit I5). Une ligne PAR APPEL réussi, sur l'opération : qui,
 * quand, par quel canal (`origine`), et avec quels paramètres — JAMAIS les
 * valeurs rendues, qui feraient du journal une seconde copie de ce qu'on
 * protège. Un refus ne laisse rien : rien n'est sorti.
 */
export async function tracerLectureApi(
  operation: string,
  nature: NatureLectureSensible,
  parametres: unknown,
  contexte: Contexte,
): Promise<void> {
  const evenementId = randomUUID();
  const auteurId = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  const base = { evenementId, objet: "API", objetId: operation, action: "LECTURE_API", origine: contexte.origine, auteurId };
  await db.journalModification.createMany({
    data: [
      { ...base, champ: "nature", nouvelleValeur: nature },
      { ...base, champ: "parametres", nouvelleValeur: tronquer(JSON.stringify(parametres ?? {})) },
    ],
  });
}

/**
 * Le salaire d'un candidat ou d'un consultant vient d'être affiché sur sa
 * fiche (17/11/2026). Même mécanique que la consultation du variable : UNE
 * ligne par lecteur, fiche et JOUR (index unique partiel, `skipDuplicates`),
 * au nom de qui regarde vraiment, même en « voir comme ».
 */
export async function tracerConsultationSalaire(
  candidatId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<void> {
  const lecteur = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  if (!lecteur) return;
  await db.journalModification.createMany({
    data: [
      {
        evenementId: randomUUID(),
        objet: "CANDIDAT",
        objetId: candidatId,
        action: "CONSULTATION_SALAIRE",
        origine: contexte.origine,
        auteurId: lecteur,
        champ: "jourConsultationSalaire",
        nouvelleValeur: cleJourLocal(maintenant),
      },
    ],
    skipDuplicates: true,
  });
}

/**
 * La liste des traces d'accès vient d'être exportée (17/11/2026) : elle dit
 * qui a vu quoi, c'est donc elle aussi une sortie à tracer.
 */
export async function tracerExportTracesAcces(
  filtres: Record<string, string>,
  lignes: number,
  contexte: Contexte,
): Promise<void> {
  const evenementId = randomUUID();
  const auteurId = contexte.observateur?.utilisateurId ?? contexte.utilisateurId;
  const base = { evenementId, objet: "TRACES_ACCES", objetId: "export", action: "EXPORT", origine: contexte.origine, auteurId };
  await db.journalModification.createMany({
    data: [
      { ...base, champ: "filtres", nouvelleValeur: tronquer(JSON.stringify(filtres)) },
      { ...base, champ: "lignes", nouvelleValeur: String(lignes) },
    ],
  });
}

function cleJourLocal(date: Date): string {
  const deuxChiffres = (valeur: number) => String(valeur).padStart(2, "0");
  return `${date.getFullYear()}-${deuxChiffres(date.getMonth() + 1)}-${deuxChiffres(date.getDate())}`;
}

/**
 * Compare la fiche avant et après écriture, et consigne une ligne par champ
 * suivi dont la valeur a réellement changé. Renvoie le nombre de champs
 * modifiés : 0 si la sauvegarde n'a rien changé, auquel cas rien n'est écrit
 * — un « Louis a modifié 0 champ » ne ferait que noyer l'historique utile.
 */
export async function journaliserModification(
  client: ClientTransaction,
  objet: ObjetJournalise,
  objetId: string,
  avant: Record<string, unknown>,
  apres: Record<string, unknown>,
  contexte: Contexte,
): Promise<number> {
  const lignes = lignesDeModification(objet, objetId, avant, apres, contexte);
  if (lignes.length > 0) {
    await client.journalModification.createMany({ data: lignes });
  }
  return lignes.length;
}

/**
 * La MÊME écriture que `journaliserModification`, pour des centaines de fiches
 * d'un geste (une liste créée depuis une sélection, 11/12/2026) : un
 * événement par fiche, les lignes écrites par paquets. Une ligne par fiche
 * écrite une à une coûterait un aller-retour chacune.
 */
export async function journaliserModificationsEnMasse(
  client: ClientTransaction,
  objet: ObjetJournalise,
  entrees: readonly { objetId: string; avant: Record<string, unknown>; apres: Record<string, unknown> }[],
  contexte: Contexte,
): Promise<number> {
  const lignes = entrees.flatMap(({ objetId, avant, apres }) => lignesDeModification(objet, objetId, avant, apres, contexte));
  for (let debut = 0; debut < lignes.length; debut += TAILLE_PAQUET_JOURNAL) {
    await client.journalModification.createMany({ data: lignes.slice(debut, debut + TAILLE_PAQUET_JOURNAL) });
  }
  return lignes.length;
}

/** PostgreSQL plafonne les paramètres d'une requête : on écrit par paquets. */
const TAILLE_PAQUET_JOURNAL = 1_000;

function lignesDeModification(
  objet: ObjetJournalise,
  objetId: string,
  avant: Record<string, unknown>,
  apres: Record<string, unknown>,
  contexte: Contexte,
) {
  const evenementId = randomUUID();
  const lignes = [];

  for (const champ of Object.keys(CHAMPS_SUIVIS[objet])) {
    // La comparaison se fait sur les valeurs COMPLÈTES : deux comptes rendus
    // qui ne diffèrent qu'après le 500e caractère sont bien deux versions.
    const ancienne = serialiserValeur(avant[champ]);
    const nouvelle = serialiserValeur(apres[champ]);
    if (ancienne === nouvelle) continue;

    lignes.push({
      ...ligneEvenement(evenementId, objet, objetId, "MODIFICATION", contexte),
      champ,
      ancienneValeur: tronquer(ancienne),
      nouvelleValeur: tronquer(nouvelle),
    });
  }
  return lignes;
}

// -----------------------------------------------------------------------------
//  Lecture, pour l'affichage en bas de fiche
// -----------------------------------------------------------------------------

export type ChangementAffiche = {
  champ: string;
  libelle: string;
  avant: string;
  apres: string;
};

export type EvenementAffiche = {
  evenementId: string;
  action: string;
  origine: string;
  date: Date;
  auteur: string | null;
  changements: ChangementAffiche[];
};

/**
 * Derniers événements d'une fiche, du plus récent au plus ancien, avec des
 * valeurs prêtes à afficher (libellés de référentiel, noms des fiches liées).
 *
 * Les noms des fiches liées sont ceux d'AUJOURD'HUI : si l'entreprise
 * « Méridien » a été renommée depuis, l'historique affiche son nom actuel.
 * C'est ce qui permet de reconnaître la fiche ; l'identifiant, lui, ne change
 * jamais.
 */
/**
 * Qui porte la fiche dont on lit l'historique.
 *
 * SERT UNIQUEMENT AU MASQUE FINANCIER : sans porteur, aucun montant ne
 * s'affiche hors du groupe, ce qui est le bon défaut. Les objets sans porteur
 * — un utilisateur, une agence — n'ont pas non plus de montants.
 */
async function porteurDe(objet: ObjetJournalise, objetId: string) {
  // Une personne : qui la suit, ET les porteurs de ses missions en cours
  // (corrections terrain V1, point 5) — la même règle que sa fiche.
  if (objet === "CANDIDAT") {
    const candidat = await db.candidat.findUnique({ where: { id: objetId }, select: { id: true, proprietaireId: true } });
    return candidat ? ficheFinanciereDe(candidat) : undefined;
  }
  if (objet === "MISSION") {
    return (
      (await db.mission.findUnique({
        where: { id: objetId },
        select: { proprietaireId: true },
      })) ?? undefined
    );
  }
  // Lot « Variable » : un coût saisi se juge comme le salaire de son
  // consultant — même permission, même périmètre.
  if (objet === "COUT_SAISI") {
    const cout = await db.coutSaisi.findUnique({
      where: { id: objetId },
      select: { candidat: { select: { id: true, proprietaireId: true } } },
    });
    return cout ? ficheFinanciereDe(cout.candidat) : undefined;
  }
  return undefined;
}

/**
 * LOT 13 — LE JOURNAL DES MODIFICATIONS EST RÉSERVÉ AU COSMIC FOUNDER.
 *
 * Savoir qui a changé quoi, et quand, sur chaque fiche, c'est surveiller le
 * travail de chacun : Louis l'a réservé à la direction. La règle vit ICI, une
 * fois, et la carte « Journal des modifications » de chaque fiche, le journal
 * d'une réclamation et les traces d'accès la suivent.
 *
 * C'est une LECTURE : on teste la permission avec `aLaPermission`, pas avec
 * `exigerPermission` (qui refuse tout en « voir comme »). En « voir comme »,
 * le contexte est celui de la personne REGARDÉE : elle n'a pas la permission,
 * donc l'observateur ne voit pas le journal — ce qui est exactement ce qu'elle
 * verrait.
 */
export function voitLeJournal(contexte: Contexte | undefined): boolean {
  return contexte !== undefined && aLaPermission(contexte, "VOIR_JOURNAL");
}

/**
 * La porte des ÉCRANS vers le journal d'une fiche : `null` quand le lecteur
 * n'a pas à le voir — l'écran n'affiche alors pas la carte du tout, plutôt
 * qu'une carte vide qui laisserait croire qu'il ne s'est rien passé.
 * `tests/architecture.test.ts` refuse un appel direct à `lireJournal` dans
 * `src/app`.
 */
export async function lireJournalReserve(
  objet: ObjetJournalise,
  objetId: string,
  contexte: Contexte,
  limite = 20,
): Promise<{ evenements: EvenementAffiche[]; total: number } | null> {
  if (!voitLeJournal(contexte)) return null;
  return lireJournal(objet, objetId, contexte, limite);
}

export async function lireJournal(
  objet: ObjetJournalise,
  objetId: string,
  /**
   * Qui demande. Nécessaire parce que certains champs sont SENSIBLES : sans
   * ce contrôle, il suffirait d'ouvrir l'historique d'un consultant pour y
   * lire « Salaire annuel : 48 → 52 », et le masque posé sur la fiche ne
   * protégerait plus rien.
   *
   * Facultatif pour les objets qui n'ont aucun champ sensible : l'absence de
   * contexte masque alors par défaut, puisqu'en cas de doute on n'accorde rien.
   */
  contexte?: Contexte,
  limite = 20,
): Promise<{ evenements: EvenementAffiche[]; total: number }> {
  // LE PÉRIMÈTRE VAUT ICI AUSSI (lot 8), et c'est le piège le plus discret :
  // masquer un salaire sur la fiche ne sert à rien si l'historique affiche
  // « Rémunération : 48 → 52 ». La permission ne suffit donc pas — il faut
  // que la fiche concernée soit dans le périmètre de qui lit.
  // LA FICHE ELLE-MÊME DOIT ÊTRE VISIBLE (lot 9d, règle 32). Un compte, un
  // contact, un besoin ou une mission d'une autre société ne livre pas son
  // historique : un écran le refuse déjà avant de l'afficher, mais l'API, elle,
  // n'a pas d'écran — c'est donc ici que la règle tient.
  const visibilite = await ficheDuJournalVisible(objet, objetId, contexte);
  if (!visibilite.visible) return { evenements: [], total: 0 };

  const visibiliteMontants = contexte ? await visibiliteFinanciereDe(contexte) : null;
  const porteur = await porteurDe(objet, objetId);
  const salaireVisible = visibiliteMontants ? visibiliteMontants.pour(porteur) : false;
  // Lot 15 : prétention et Propal d'un candidat suivent leur propre case.
  const candidatJournal =
    objet === "CANDIDAT" ? await db.candidat.findUnique({ where: { id: objetId }, select: { statut: true } }) : null;
  const recrutementVisible =
    contexte && visibiliteMontants && candidatJournal
      ? remunerationRecrutementVisible(contexte, visibiliteMontants, candidatJournal, porteur)
      : objet !== "CANDIDAT";
  const filtre = { objet, objetId };

  const [groupes, recents] = await Promise.all([
    db.journalModification.groupBy({ by: ["evenementId"], where: filtre }),
    db.journalModification.groupBy({
      by: ["evenementId"],
      where: filtre,
      _max: { creeLe: true },
      orderBy: { _max: { creeLe: "desc" } },
      take: limite,
    }),
  ]);

  const lignes = await db.journalModification.findMany({
    where: { evenementId: { in: recents.map((groupe) => groupe.evenementId) } },
    orderBy: [{ creeLe: "desc" }, { champ: "asc" }],
    include: { auteur: { select: { prenom: true, nom: true } } },
  });

  const noms = await resoudreNoms(objet, lignes);

  const parEvenement = new Map<string, EvenementAffiche>();
  for (const ligne of lignes) {
    let evenement = parEvenement.get(ligne.evenementId);
    if (!evenement) {
      evenement = {
        evenementId: ligne.evenementId,
        action: ligne.action,
        origine: ligne.origine,
        date: ligne.creeLe,
        auteur: ligne.auteur ? nomComplet(ligne.auteur.prenom, ligne.auteur.nom) : null,
        changements: [],
      };
      parEvenement.set(ligne.evenementId, evenement);
    }

    if (ligne.champ) {
      const description = decrireChamp(objet, ligne.champ);
      // Le CHANGEMENT reste visible — savoir qu'un salaire a été modifié, par
      // qui et quand, relève de la traçabilité — mais pas les MONTANTS.
      // Et une fiche vue par un ACCÈS PARTAGÉ ne livre pas ses chiffres dans
      // son historique, pas plus que sur sa fiche (règle 32).
      const masquer =
        (estChampSensible(ligne.champ) && !salaireVisible) ||
        (!recrutementVisible && (CHAMPS_REMUNERATION_RECRUTEMENT as readonly string[]).includes(ligne.champ)) ||
        (visibilite.chiffresMasques && CHAMPS_CHIFFRES_D_AFFAIRE.includes(ligne.champ)) ||
        (visibilite.financeMasquee === true && CHAMPS_FINANCE_D_AFFAIRE.includes(ligne.champ));
      evenement.changements.push({
        champ: ligne.champ,
        libelle: description.libelle,
        avant: masquer ? VALEUR_MASQUEE : formaterValeurJournal(description, ligne.ancienneValeur, noms),
        apres: masquer ? VALEUR_MASQUEE : formaterValeurJournal(description, ligne.nouvelleValeur, noms),
      });
    }
  }

  return { evenements: [...parEvenement.values()], total: groupes.length };
}

/**
 * Traduit en noms tous les identifiants de fiches liées présents dans les
 * lignes, en une requête par type de fiche plutôt qu'une par valeur.
 */
async function resoudreNoms(
  objet: ObjetJournalise,
  lignes: { champ: string | null; ancienneValeur: string | null; nouvelleValeur: string | null }[],
): Promise<Map<string, string>> {
  const aResoudre: Record<CibleLien, Set<string>> = {
    compte: new Set(),
    contact: new Set(),
    besoin: new Set(),
    utilisateur: new Set(),
    candidat: new Set(),
    agence: new Set(),
    mission: new Set(),
    habilitation: new Set(),
    societe: new Set(),
    poste: new Set(),
  };

  for (const ligne of lignes) {
    if (!ligne.champ) continue;
    const description = decrireChamp(objet, ligne.champ);
    if (description.genre !== "lien") continue;
    for (const valeur of [ligne.ancienneValeur, ligne.nouvelleValeur]) {
      if (!valeur) continue;
      for (const id of description.multiple ? SEPARER_LIENS(valeur) : [valeur]) aResoudre[description.vers].add(id);
    }
  }

  const ids = (cible: CibleLien) => ({ id: { in: [...aResoudre[cible]] } });
  const [comptes, contacts, besoins, utilisateurs, candidats, agences, missions, habilitations, societes, postes] =
    await Promise.all([
    db.compte.findMany({ where: ids("compte"), select: { id: true, nom: true } }),
    db.contact.findMany({ where: ids("contact"), select: { id: true, prenom: true, nom: true } }),
    db.besoin.findMany({ where: ids("besoin"), select: { id: true, titre: true } }),
    db.utilisateur.findMany({
      where: ids("utilisateur"),
      select: { id: true, prenom: true, nom: true },
    }),
    // Un candidat anonymisé s'affiche « Candidat anonymisé » : son nom est
    // résolu à la lecture, il n'a donc jamais été recopié dans le journal.
    db.candidat.findMany({ where: ids("candidat"), select: { id: true, prenom: true, nom: true } }),
    db.agence.findMany({ where: ids("agence"), select: { id: true, nom: true } }),
    // Une mission se nomme par son consultant et son client : « Hugo Lemoine
    // chez Méridien » se reconnaît, un identifiant non.
    db.mission.findMany({
      where: ids("mission"),
      select: {
        id: true,
        candidat: { select: { prenom: true, nom: true } },
        compte: { select: { nom: true } },
      },
    }),
    // Une habilitation se nomme : « Responsable », et non un identifiant.
    db.habilitation.findMany({ where: ids("habilitation"), select: { id: true, nom: true } }),
    // Une société se désigne par son CODE, qui ne change jamais : c'est son
    // nom, lu ici, qui suit un renommage.
    db.societe.findMany({
      where: { code: { in: [...aResoudre.societe] } },
      select: { code: true, nom: true },
    }),
    db.poste.findMany({ where: ids("poste"), select: { id: true, libelle: true } }),
  ]);

  return new Map<string, string>([
    ...comptes.map((c) => [c.id, c.nom] as const),
    ...contacts.map((c) => [c.id, nomComplet(c.prenom, c.nom)] as const),
    ...besoins.map((b) => [b.id, b.titre] as const),
    ...utilisateurs.map((u) => [u.id, nomComplet(u.prenom, u.nom)] as const),
    ...candidats.map((c) => [c.id, nomComplet(c.prenom, c.nom)] as const),
    ...agences.map((a) => [a.id, a.nom] as const),
    ...missions.map(
      (m) => [m.id, `${nomComplet(m.candidat.prenom, m.candidat.nom)} chez ${m.compte.nom}`] as const,
    ),
    ...habilitations.map((h) => [h.id, h.nom] as const),
    ...societes.map((societe) => [societe.code, societe.nom] as const),
    ...postes.map((poste) => [poste.id, poste.libelle] as const),
  ]);
}

/**
 * Vrai si qui lit voit la fiche dont on demande l'historique. Les objets qui
 * portent une société sont jugés comme leurs listes ; les autres gardent leur
 * règle d'avant — le masque des montants, juste au-dessus. Sans contexte, on
 * n'accorde rien sur un objet cloisonné.
 */
/** Les montants d'une affaire, qu'un accès partagé ne montre jamais (règle 32). */
const CHAMPS_CHIFFRES_D_AFFAIRE = ["tjmVendu", "coutJournalier"];
/** Coût et HNO : la finance d'une mission, aux Founders (08/12/2026). */
const CHAMPS_FINANCE_D_AFFAIRE = ["coutJournalier", "hnoDuMois"];

async function ficheDuJournalVisible(
  objet: ObjetJournalise,
  objetId: string,
  contexte: Contexte | undefined,
): Promise<{ visible: boolean; chiffresMasques: boolean; financeMasquee?: boolean }> {
  const SELECTION = { id: true, proprietaireId: true, entite: true, compteId: true } as const;
  const lire = {
    COMPTE: () => db.compte.findUnique({ where: { id: objetId }, select: { id: true, proprietaireId: true, entite: true } }),
    CONTACT: () =>
      db.contact.findUnique({
        where: { id: objetId },
        select: { id: true, proprietaireId: true, compteId: true, ...SOCIETES_DU_CONTACT },
      }),
    BESOIN: () => db.besoin.findUnique({ where: { id: objetId }, select: SELECTION }),
    MISSION: () => db.mission.findUnique({ where: { id: objetId }, select: SELECTION }),
  } as const;
  const OUVERTE = { visible: true, chiffresMasques: false };
  // 23/12/2026 : un recrutement chez un client se lit comme sa liste — la
  // pyramide de son porteur et sa société, sans accès partagé (il porte un
  // salaire et un pourcentage de fees).
  if (objet === "RECRUTEMENT_CLIENT") {
    if (!contexte) return { visible: false, chiffresMasques: true };
    const recrutement = await db.recrutementClient.findUnique({
      where: { id: objetId },
      select: { id: true, proprietaireId: true, entite: true, compteId: true },
    });
    if (!recrutement) return OUVERTE;
    const perimetre = await perimetreDe(contexte, { partages: false });
    return { visible: estDansSonPerimetre(perimetre, recrutement, "RECRUTEMENT_CLIENT"), chiffresMasques: false };
  }
  // Lot « Qualité ISO 9001 » : une réclamation et ses actions se lisent comme
  // la réclamation, qui se lit comme sa fiche rattachée (`refusSurReclamation`).
  if (objet === "RECLAMATION" || objet === "ACTION_QUALITE") {
    if (!contexte) return { visible: false, chiffresMasques: true };
    const reclamationId =
      objet === "RECLAMATION"
        ? objetId
        : (await db.actionQualite.findUnique({ where: { id: objetId }, select: { reclamationId: true } }))?.reclamationId;
    const reclamation = reclamationId
      ? await db.reclamation.findUnique({ where: { id: reclamationId }, include: RELECTURE_RECLAMATION })
      : null;
    if (!reclamation) return OUVERTE;
    const refus = refusSurReclamation(contexte, await perimetreDe(contexte), reclamation);
    return { visible: refus === null, chiffresMasques: false };
  }
  // Q2 : un point de suivi livre son historique à qui voit TOUT le point (son
  // journal recopie le compte rendu « mission ») ; une enquête, à qui voit la mission.
  // Q3a : une évaluation de fin de mission se lit comme un point de suivi (son
  // commentaire parle de la mission) ; une évaluation annuelle, comme la personne.
  // Q3b : un bilan, une rubrique, un entretien, une formation se lisent comme
  // le dossier RH de la personne — sa ligne, les RH —, jamais par la portée.
  if (objet === "BILAN_ANNUEL" || objet === "REPONSE_BILAN" || objet === "ENTRETIEN_PARCOURS" || objet === "FORMATION") {
    if (!contexte) return { visible: false, chiffresMasques: true };
    const personne = await personneDuDossierRh(objet, objetId);
    if (!personne) return OUVERTE;
    return { visible: await peutVoirLeDossierRh(personne, contexte), chiffresMasques: false };
  }
  if (objet === "EVALUATION_PRESTATAIRE") {
    if (!contexte) return { visible: false, chiffresMasques: true };
    const evaluation = await db.evaluationPrestataire.findUnique({
      where: { id: objetId },
      select: {
        mission: { select: { proprietaireId: true, entite: true, compteId: true } },
        candidat: { select: { statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } },
      },
    });
    if (!evaluation) return OUVERTE;
    return { visible: vueDuPointDeSuivi(contexte, await perimetreDe(contexte), evaluation) === "COMPLETE", chiffresMasques: false };
  }
  // Lot « Intelligence de compte » : une expérience se lit comme le candidat
  // qui l'a citée — la règle du vivier, jamais le compte où elle se passe.
  // 21/12/2026 : une référence se lit comme son candidat, comme une expérience.
  if (objet === "REFERENCE_CANDIDAT") {
    if (!contexte) return { visible: false, chiffresMasques: true };
    const reference = await db.referenceCandidat.findUnique({
      where: { id: objetId },
      select: { candidat: { select: { statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } } },
    });
    if (!reference) return OUVERTE;
    return { visible: refusSurPersonne(contexte, await perimetreDe(contexte), reference.candidat) === null, chiffresMasques: false };
  }
  // 22/12/2026 : un diplôme se lit comme son candidat (règle du vivier),
  // jamais comme le dossier RH — ce sont deux natures de la même table.
  if (objet === "DIPLOME") {
    if (!contexte) return { visible: false, chiffresMasques: true };
    const diplome = await db.formation.findUnique({
      where: { id: objetId },
      select: { candidat: { select: { statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } } },
    });
    if (!diplome?.candidat) return OUVERTE;
    return { visible: refusSurPersonne(contexte, await perimetreDe(contexte), diplome.candidat) === null, chiffresMasques: false };
  }
  if (objet === "EXPERIENCE") {
    if (!contexte) return { visible: false, chiffresMasques: true };
    const experience = await db.experienceCandidat.findUnique({
      where: { id: objetId },
      select: { candidat: { select: { statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } } },
    });
    if (!experience) return OUVERTE;
    return { visible: refusSurPersonne(contexte, await perimetreDe(contexte), experience.candidat) === null, chiffresMasques: false };
  }
  if (objet === "POINT_SUIVI" || objet === "ENQUETE_SATISFACTION") {
    if (!contexte) return { visible: false, chiffresMasques: true };
    const perimetre = await perimetreDe(contexte);
    const MISSION = { select: { proprietaireId: true, entite: true, compteId: true } } as const;
    if (objet === "ENQUETE_SATISFACTION") {
      const enquete = await db.enqueteSatisfaction.findUnique({ where: { id: objetId }, select: { mission: MISSION } });
      if (!enquete) return OUVERTE;
      return { visible: exigerLecture(contexte, "MISSION", enquete.mission, perimetre) === null, chiffresMasques: false };
    }
    const point = await db.pointSuivi.findUnique({
      where: { id: objetId },
      select: { mission: MISSION, candidat: { select: { statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } } },
    });
    if (!point) return OUVERTE;
    return { visible: vueDuPointDeSuivi(contexte, perimetre, point) === "COMPLETE", chiffresMasques: false };
  }
  if (!(objet in lire)) return OUVERTE;
  if (!contexte) return { visible: false, chiffresMasques: true };

  const fiche = await lire[objet as keyof typeof lire]();
  if (!fiche) return OUVERTE; // une fiche disparue n'a plus rien à cacher
  const perimetre = await perimetreDe(contexte);
  if (objet === "COMPTE") {
    const visible = compteVisible(perimetre, fiche as { id: string; entite: string; proprietaireId: string | null });
    return { visible, chiffresMasques: false };
  }
  if (objet === "CONTACT") {
    // Un contact se juge sur SES SOCIÉTÉS (11/12/2026), jamais sur `entite`.
    const contact = fiche as { proprietaireId: string | null; compteId: string | null; societes: { societeCode: string }[] };
    // Un contact ne porte aucun chiffre : rien à démasquer.
    return { visible: contactVisible(perimetre, contact), chiffresMasques: true, financeMasquee: true };
  }
  const affaire = fiche as { proprietaireId: string | null; entite: string; compteId: string | null };
  return {
    visible: ficheVisible(perimetre, affaire),
    chiffresMasques: !chiffresDeMissionVisibles(contexte, perimetre, affaire),
    financeMasquee: !financeDeMissionVisible(contexte, perimetre, affaire),
  };
}

/** La personne dont un objet RH fait partie du dossier (Q3b). */
async function personneDuDossierRh(
  objet: "BILAN_ANNUEL" | "REPONSE_BILAN" | "ENTRETIEN_PARCOURS" | "FORMATION",
  objetId: string,
): Promise<{ genre: "UTILISATEUR" | "CANDIDAT"; id: string } | null> {
  const PERSONNE = { select: { utilisateurId: true, candidatId: true } } as const;
  const ligne =
    objet === "BILAN_ANNUEL"
      ? await db.bilanAnnuel.findUnique({ where: { id: objetId }, ...PERSONNE })
      : objet === "REPONSE_BILAN"
        ? (await db.reponseBilan.findUnique({ where: { id: objetId }, select: { bilan: PERSONNE } }))?.bilan
        : objet === "ENTRETIEN_PARCOURS"
          ? await db.entretienParcours.findUnique({ where: { id: objetId }, ...PERSONNE })
          : await db.formation.findFirst({ where: { id: objetId, nature: "FORMATION" }, ...PERSONNE });
  if (!ligne) return null;
  return ligne.utilisateurId ? { genre: "UTILISATEUR", id: ligne.utilisateurId } : { genre: "CANDIDAT", id: ligne.candidatId! };
}
