/**
 * =============================================================================
 *  Service — le dossier de compétences (lot « Dossier de compétences »)
 * =============================================================================
 *  Le CV du candidat, mis en forme VECTIO et anonymisé, généré depuis sa
 *  fiche. Deux temps, comme le guide que Louis suivait hors du CRM :
 *
 *    1. PRÉPARER : le CV déposé sur la fiche est lu SUR PLACE (règle 23 :
 *       ni IA, ni réseau — même vérification que `src/lib/cv/`), et le CRM
 *       en tire un brouillon, orienté s'il le faut vers un besoin où le
 *       candidat est positionné. Rien n'est écrit.
 *    2. GÉNÉRER : le brouillon CORRIGÉ par le BM revient, est revalidé
 *       (règle 3), et le .docx naît du modèle de la société, rangé dans le
 *       dossier du candidat comme toute pièce. Le trigramme est recalculé
 *       ICI, jamais repris de l'écran ; un nom, un email ou un téléphone du
 *       candidat resté dans le texte fait refuser (délit de marchandage).
 *
 *  LE DROIT est de voir le candidat (règle du vivier, `refusSurPersonne`) et
 *  de créer un document : un BM d'une autre équipe envoie le dossier d'un
 *  candidat disponible pour son besoin, sans porter la fiche.
 * =============================================================================
 */

import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { dossierCompetencesOuvert } from "@/lib/services/activation-claude";
import { lireTexteCv } from "@/lib/cv/lecture";
import { ModeleIllisible } from "@/lib/documents/docx";
import { construireDossier } from "@/lib/documents/dossier-docx";
import { trigramme } from "@/lib/documents-mission";
import {
  ajusterAuxLimites,
  brouillonDuDossier,
  canevasPitch,
  CE_QUE_LE_CRM_NE_FAIT_PAS,
  fuitesDIdentite,
  LIMITES_DOSSIER,
  nomFichierDossier,
  orienterVersBesoin,
  pointsAVerifier,
  type Dossier,
} from "@/lib/dossier-competences";
import { filtreBesoins } from "@/lib/perimetre";
import { STATUTS_BESOIN_ACTIFS } from "@/lib/referentiels";
import { echec, echecEtat, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne } from "@/lib/services/visibilite";
import {
  ecrireDocument,
  lireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  retirerFichierOrphelin,
  verifierFichierDocument,
} from "@/lib/services/documents";
import { modeleEnVigueur } from "@/lib/services/documents-mission";
import type { Document } from "@/generated/prisma/client";

const INTROUVABLE = "Ce candidat est introuvable.";
/** Ce que le CRM lit pour un dossier : le CV, sinon l'export LinkedIn. */
const TYPES_SOURCE = ["CV", "PROFIL_LINKEDIN"] as const;

type BesoinPropose = { id: string; libelle: string; titre: string; entite: string; positionne: boolean };

/** Le candidat, s'il est visible ; un refus sinon (le même « introuvable » qu'ailleurs). */
async function lireCandidat(candidatId: string, contexte: Contexte) {
  const [candidat, perimetre] = await Promise.all([
    db.candidat.findUnique({
      where: { id: candidatId },
      select: {
        id: true,
        prenom: true,
        nom: true,
        email: true,
        telephone: true,
        titre: true,
        competences: true,
        anneesExperience: true,
        statut: true,
        proprietaireId: true,
        anonymiseLe: true,
        archiveLe: true,
        missions: MISSIONS_QUI_OCCUPENT,
      },
    }),
    perimetreDe(contexte),
  ]);
  if (!candidat) return { refus: echecIntrouvable(INTROUVABLE), candidat: null, perimetre };
  const refus = refusSurPersonne(contexte, perimetre, candidat);
  if (refus) return { refus: echecIntrouvable(INTROUVABLE), candidat: null, perimetre };
  if (candidat.anonymiseLe) return { refus: echecEtat("Ce candidat a été anonymisé : aucun dossier ne se génère."), candidat: null, perimetre };
  return { refus: null, candidat, perimetre };
}

/**
 * Les besoins vers lesquels on peut orienter le dossier : ceux où le candidat
 * est positionné d'abord, puis les besoins ACTIFS du périmètre (recette du
 * 04/12/2026) — un dossier se prépare souvent AVANT le positionnement, et une
 * liste limitée aux positionnements restait vide, donc l'orientation
 * paraissait introuvable. Les besoins clos n'y figurent pas : on n'y envoie
 * plus de CV.
 */
const BESOINS_PROPOSES_MAX = 200;
async function besoinsDuCandidat(candidatId: string, perimetre: Awaited<ReturnType<typeof perimetreDe>>) {
  const choix = { id: true, numero: true, titre: true, description: true, competences: true, entite: true, compte: { select: { nom: true } } } as const;
  const [positionnements, actifs] = await Promise.all([
    db.positionnement.findMany({
      where: { candidatId, ...ACTIF, besoin: { ...ACTIF, ...filtreBesoins(perimetre) } },
      select: { besoin: { select: choix } },
      orderBy: { creeLe: "desc" },
    }),
    db.besoin.findMany({
      where: { ...ACTIF, statut: { in: STATUTS_BESOIN_ACTIFS }, ...filtreBesoins(perimetre) },
      select: choix,
      orderBy: { creeLe: "desc" },
      take: BESOINS_PROPOSES_MAX,
    }),
  ]);
  const positionnes = positionnements.map((p) => ({ ...p.besoin, positionne: true }));
  const vus = new Set(positionnes.map((b) => b.id));
  return [...positionnes, ...actifs.filter((b) => !vus.has(b.id)).map((b) => ({ ...b, positionne: false }))];
}

/** Le texte du CV le plus récent de la fiche, ou un refus qui dit quoi faire. */
async function texteDuCv(candidatId: string, contexte: Contexte) {
  const source = await db.document.findFirst({
    where: { candidatId, type: { in: [...TYPES_SOURCE] }, ...ACTIF, fichierEffaceLe: null },
    orderBy: [{ type: "asc" }, { creeLe: "desc" }],
    select: { id: true, nomFichier: true },
  });
  if (!source) return { refus: echecEtat("Aucun CV sur la fiche : déposez-le d'abord, le dossier se lit dedans."), texte: "", nomFichier: null, id: null };
  const fichier = await lireDocument(source.id, contexte);
  if (!fichier.succes) return { refus: fichier, texte: "", nomFichier: null, id: null };
  const extension = /\.[a-z0-9]+$/i.exec(source.nomFichier)?.[0].toLowerCase() ?? "";
  const { issue, texte } = await lireTexteCv(fichier.donnees.contenu, extension);
  if (issue === "SCANNE") {
    return { refus: echec(`« ${source.nomFichier} » est une image (PDF scanné) : le CRM n'y lit aucun texte, donc aucune expérience. Déposez sur la fiche le CV en Word, ou un PDF enregistré depuis Word (son texte se sélectionne), puis rouvrez le dossier.`), texte: "", nomFichier: null, id: null };
  }
  if (issue !== "LU") return { refus: echec(`« ${source.nomFichier} » ne se lit pas : un PDF ou un Word (.docx) est attendu.`), texte: "", nomFichier: null, id: null };
  return { refus: null, texte, nomFichier: source.nomFichier, id: source.id };
}

function texteDuBesoin(besoin: { titre: string; description: string | null; competences: string | null }): string {
  return [besoin.titre, besoin.description ?? "", besoin.competences ?? ""].join("\n");
}

async function societesAvecModele() {
  const modeles = await db.modeleDocument.findMany({
    where: { type: "DOSSIER_COMPETENCES", supprimeLe: null, versions: { some: {} } },
    select: { entite: true, societe: { select: { nom: true, ordre: true } } },
  });
  return modeles
    .sort((a, b) => a.societe.ordre - b.societe.ordre)
    .map((m) => ({ code: m.entite, nom: m.societe.nom }));
}

// -----------------------------------------------------------------------------
//  Préparer
// -----------------------------------------------------------------------------

const schemaPreparation = z.object({
  candidatId: z.string().trim().min(1),
  besoinId: z
    .string()
    .trim()
    .optional()
    .transform((valeur) => valeur || null),
});

export type PreparationDossier = {
  dossier: Dossier;
  /** Ce que le BM doit regarder avant d'envoyer. */
  aVerifier: string[];
  ceQueLeCrmNeFaitPas: typeof CE_QUE_LE_CRM_NE_FAIT_PAS;
  pitch: string;
  /** L'intitulé du fichier : le besoin choisi, sinon le poste. */
  intitule: string;
  cv: string;
  besoins: BesoinPropose[];
  besoinId: string | null;
  societes: { code: string; nom: string }[];
  societeParDefaut: string | null;
  /** Le téléphone du BM en charge manque dans son « Mon profil » : le pied de page serait incomplet. */
  telephoneManquant: boolean;
  /**
   * Lot I : la rédaction de Claude GARDÉE pour ce CV et ce besoin, ou `null`.
   * L'écran l'ouvre directement : Claude n'est pas rappelé.
   */
  redigeParClaude: (DossierRedigeGarde & { creeLe: Date }) | null;
};

/** Ce qu'une rédaction de Claude garde : le brouillon tel que l'écran le reçoit. */
export type DossierRedigeGarde = { dossier: Dossier; pitch: string; intitule: string; aVerifier: string[] };

const schemaRedigeGarde = z.object({
  dossier: z.object({
    poste: z.string(),
    anneesExperience: z.string().nullable(),
    competences: z.array(z.string()),
    langues: z.array(z.object({ langue: z.string(), niveau: z.string().nullable() })),
    formations: z.array(z.object({ annee: z.string().nullable(), diplome: z.string(), etablissement: z.string().nullable() })),
    experiences: z.array(
      z.object({
        periode: z.string(),
        entreprise: z.string(),
        titre: z.string(),
        contexte: z.string().nullable(),
        missions: z.array(z.string()),
        environnement: z.string().nullable(),
      }),
    ),
  }),
  pitch: z.string(),
  intitule: z.string(),
  aVerifier: z.array(z.string()),
});

/**
 * LA RÉDACTION DE CLAUDE GARDÉE (lot I, décision de Louis du 08/12/2026) :
 * une par CV et par besoin (ou sans besoin). Relue par un schéma (règle 3 :
 * le texte en base n'est pas une garantie) ; le trigramme est RECALCULÉ, et un
 * contenu illisible vaut « rien de gardé » — Claude sera rappelé.
 */
export async function lireDossierRedigeGarde(
  candidat: { id: string; prenom: string; nom: string },
  cvDocumentId: string,
  besoinId: string | null,
): Promise<(DossierRedigeGarde & { creeLe: Date }) | null> {
  const garde = await db.dossierCompetencesIa.findFirst({
    where: { candidatId: candidat.id, cvDocumentId, besoinId },
    select: { contenu: true, creeLe: true },
  });
  if (!garde) return null;
  let brut: unknown;
  try {
    brut = JSON.parse(garde.contenu);
  } catch {
    return null;
  }
  const lu = schemaRedigeGarde.safeParse(brut);
  if (!lu.success) return null;
  return { ...lu.data, dossier: { ...lu.data.dossier, trigramme: trigramme(candidat.prenom, candidat.nom) }, creeLe: garde.creeLe };
}

/** Garde la rédaction de Claude. Deux rédactions simultanées : la première gardée fait foi. */
export async function garderDossierRedige(
  p: { candidatId: string; cvDocumentId: string; besoinId: string | null; redige: DossierRedigeGarde; creeParId: string | null },
): Promise<void> {
  try {
    await db.dossierCompetencesIa.create({
      data: {
        candidatId: p.candidatId,
        cvDocumentId: p.cvDocumentId,
        besoinId: p.besoinId,
        contenu: JSON.stringify(p.redige),
        creeParId: p.creeParId,
      },
    });
  } catch (erreur) {
    if (!(erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === "P2002")) throw erreur;
  }
}

type CandidatLu = NonNullable<Awaited<ReturnType<typeof lireCandidat>>["candidat"]>;
type BesoinLu = Awaited<ReturnType<typeof besoinsDuCandidat>>[number];

export type SourcesDuDossier = {
  candidat: CandidatLu;
  besoins: BesoinLu[];
  besoin: BesoinLu | null;
  /** Le texte du besoin choisi (titre, description, compétences), ou `null`. */
  texteBesoin: string | null;
  texteCv: string;
  nomFichierCv: string;
  /** Lot I : le CV lu — une rédaction de Claude se garde pour CE CV. */
  cvDocumentId: string;
};

/**
 * Ce qu'un dossier lit : le candidat (s'il est visible), les besoins vers
 * lesquels l'orienter, le besoin choisi et le texte du CV. Écrit une fois :
 * la lecture par les règles et la rédaction par Claude (lot 20,
 * `services/ia.ts`) partent des MÊMES sources, avec les mêmes refus.
 */
export async function lireSourcesDuDossier(entree: unknown, contexte: Contexte): Promise<ResultatService<SourcesDuDossier>> {
  // Lot 20 : ouvert par son interrupteur, ou par « Activer Claude ».
  if (!(await dossierCompetencesOuvert())) return refusFonctionEteinte("DOSSIER_COMPETENCES")!;
  const analyse = schemaPreparation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lu = await lireCandidat(analyse.data.candidatId, contexte);
  if (lu.refus) return lu.refus;
  const candidat = lu.candidat!;

  const besoins = await besoinsDuCandidat(candidat.id, lu.perimetre);
  const besoin = analyse.data.besoinId ? (besoins.find((b) => b.id === analyse.data.besoinId) ?? null) : null;
  if (analyse.data.besoinId && !besoin) return echecIntrouvable("Ce besoin est introuvable, clos, ou hors de votre périmètre.");

  const cv = await texteDuCv(candidat.id, contexte);
  if (cv.refus) return cv.refus;
  return reussite({
    candidat,
    besoins,
    besoin,
    texteBesoin: besoin ? texteDuBesoin(besoin) : null,
    texteCv: cv.texte,
    nomFichierCv: cv.nomFichier!,
    cvDocumentId: cv.id!,
  });
}

export async function preparerDossierCompetences(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<PreparationDossier>> {
  const sources = await lireSourcesDuDossier(entree, contexte);
  if (!sources.succes) return sources;
  const { candidat, besoins, besoin } = sources.donnees;
  const cv = { texte: sources.donnees.texteCv, nomFichier: sources.donnees.nomFichierCv };

  let brouillon = brouillonDuDossier(cv.texte, candidat, maintenant);
  if (besoin) brouillon = orienterVersBesoin(brouillon, texteDuBesoin(besoin));
  // Ce que l'écran propose passe TOUJOURS la génération (correctif du 08/12/2026).
  const { dossier, coupes } = ajusterAuxLimites(brouillon);

  const fuites = fuitesDIdentite(dossier, candidat);
  const [societes, bm] = await Promise.all([societesAvecModele(), bmEnCharge(candidat.id, besoin?.id ?? null)]);
  const preferee = besoin?.entite ?? contexte.entite;
  const redigeParClaude = await lireDossierRedigeGarde(candidat, sources.donnees.cvDocumentId, besoin?.id ?? null);
  return reussite({
    redigeParClaude,
    dossier,
    aVerifier: [
      ...fuites.map((ou) => `Le nom ou les coordonnées du candidat apparaissent dans ${ou} : à retirer, sinon le dossier est refusé.`),
      ...pointsAVerifier(dossier),
      ...coupes,
    ],
    ceQueLeCrmNeFaitPas: CE_QUE_LE_CRM_NE_FAIT_PAS,
    pitch: canevasPitch(dossier),
    intitule: (besoin?.titre ?? dossier.poste).slice(0, LIMITES_DOSSIER.intitule),
    cv: cv.nomFichier!,
    besoins: besoins.map((b) => ({
      id: b.id,
      libelle: `B-${String(b.numero).padStart(4, "0")} · ${b.titre}${b.positionne ? " · positionné" : ""}`,
      titre: b.titre,
      entite: b.entite,
      positionne: b.positionne,
    })),
    besoinId: besoin?.id ?? null,
    societes,
    societeParDefaut: societes.find((s) => s.code === preferee)?.code ?? societes[0]?.code ?? null,
    telephoneManquant: !bm?.telephone,
  });
}

// -----------------------------------------------------------------------------
//  Générer
// -----------------------------------------------------------------------------

// Les limites sont celles de `LIMITES_DOSSIER`, auxquelles le brouillon a été
// ramené avant l'écran : un refus ne peut plus venir que d'une saisie du BM,
// et son message dit la limite (le champ est nommé par l'écran).
const L = LIMITES_DOSSIER;
const auPlus = (max: number) => `${max} caractères au plus.`;
const texte = (max: number) => z.string().trim().max(max, auPlus(max));
const facultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max, auPlus(max))
    .nullish()
    .transform((valeur) => valeur || null);
const lignes = (max: number) =>
  z
    .array(texte(max))
    .max(L.lignes, `${L.lignes} lignes au plus.`)
    .transform((liste) => liste.filter(Boolean));

const schemaDossier = z.object({
  poste: texte(L.poste),
  anneesExperience: facultatif(L.anneesExperience),
  competences: lignes(L.ligneCompetences),
  langues: z
    .array(z.object({ langue: texte(L.langue).min(1, "La langue est vide."), niveau: facultatif(L.niveau) }))
    .max(L.langues, `${L.langues} langues au plus.`),
  formations: z
    .array(
      z.object({
        annee: facultatif(L.annee),
        diplome: texte(L.diplome).min(1, "Le diplôme est vide."),
        etablissement: facultatif(L.etablissement),
      }),
    )
    .max(L.formations, `${L.formations} formations au plus.`),
  experiences: z
    .array(
      z.object({
        periode: texte(L.periode),
        entreprise: texte(L.entreprise),
        titre: texte(L.titre),
        contexte: facultatif(L.contexte),
        missions: lignes(L.mission),
        environnement: facultatif(L.environnement),
      }),
    )
    .max(L.experiences, `${L.experiences} expériences au plus.`),
});

/** Exporté pour la preuve que ce que Claude rend passe toujours (test). */
export const schemaGeneration = z.object({
  candidatId: z.string().trim().min(1),
  besoinId: z
    .string()
    .trim()
    .optional()
    .transform((valeur) => valeur || null),
  entite: z.string().trim().min(1, "Choisissez le modèle de la société."),
  /** Gardé pour les appels d'avant le lot I : le nom du fichier vient du besoin (`nomFichierDossier`). */
  intitule: texte(L.intitule).optional(),
  dossier: schemaDossier,
});

export type DossierGenere = { document: Document };

/** Le BM en charge d'un dossier : le porteur du besoin, sinon celui qui suit le candidat. */
async function bmEnCharge(candidatId: string, besoinId: string | null) {
  const coordonnees = { select: { prenom: true, nom: true, email: true, telephone: true } } as const;
  if (besoinId) {
    const besoin = await db.besoin.findUnique({ where: { id: besoinId }, select: { proprietaire: coordonnees } });
    if (besoin?.proprietaire) return besoin.proprietaire;
  }
  const candidat = await db.candidat.findUnique({ where: { id: candidatId }, select: { proprietaire: coordonnees } });
  return candidat?.proprietaire ?? null;
}

export async function genererDossierCompetences(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<DossierGenere>> {
  // Lot 20 : ouvert par son interrupteur, ou par « Activer Claude ».
  if (!(await dossierCompetencesOuvert())) return refusFonctionEteinte("DOSSIER_COMPETENCES")!;
  const analyse = schemaGeneration.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refusDocument = exigerDroit(contexte, "creer", "DOCUMENT");
  if (refusDocument) return refusDocument;

  const lu = await lireCandidat(analyse.data.candidatId, contexte);
  if (lu.refus) return lu.refus;
  const candidat = lu.candidat!;
  if (candidat.archiveLe) return echecEtat("Cette fiche est archivée : rien ne s'y rattache.");

  let titreBesoin: string | null = null;
  if (analyse.data.besoinId) {
    const besoins = await besoinsDuCandidat(candidat.id, lu.perimetre);
    const besoin = besoins.find((b) => b.id === analyse.data.besoinId);
    if (!besoin) return echecIntrouvable("Ce besoin est introuvable, clos, ou hors de votre périmètre.");
    titreBesoin = besoin.titre;
  }

  // Le trigramme se recalcule ici : l'écran ne décide pas de l'anonymat.
  const code = trigramme(candidat.prenom, candidat.nom);
  const dossier: Dossier = { ...analyse.data.dossier, trigramme: code };
  const fuites = fuitesDIdentite(dossier, candidat);
  if (fuites.length > 0) {
    return echec(`Le nom ou les coordonnées du candidat apparaissent dans ${fuites.join(", ")} : retirez-les, le dossier part chez le client sous son trigramme.`);
  }

  const version = await modeleEnVigueur("DOSSIER_COMPETENCES", analyse.data.entite);
  if (!version) return echecEtat("Aucun modèle de dossier de compétences n'est déposé pour cette société : Administration › Modèles de documents.");

  // LE PIED DE PAGE NOMME LE BM EN CHARGE (décision de Louis du 09/12/2026),
  // plus qui clique : le porteur du besoin choisi, sinon celui qui suit le
  // candidat — jamais un nom écrit dans le modèle.
  const bm = await bmEnCharge(candidat.id, analyse.data.besoinId);
  // Une coordonnée absente du BM reste vide plutôt que « [à compléter] » :
  // le dossier part chez le client, et l'écran l'a signalée avant.
  const pied = {
    bm_nom: bm ? `${bm.prenom} ${bm.nom}` : "",
    bm_telephone: bm?.telephone ?? "",
    bm_email: bm?.email ?? "",
  };

  let contenu: Uint8Array;
  try {
    contenu = construireDossier(new Uint8Array(version.contenu), dossier, pied);
  } catch (erreur) {
    if (erreur instanceof ModeleIllisible) return echec(erreur.message);
    throw erreur;
  }
  const nomFichier = nomFichierDossier(code, titreBesoin);
  const verifie = verifierFichierDocument({ nom: nomFichier, tailleOctets: contenu.byteLength, contenu });
  if (!verifie.succes) return verifie;

  const documentId = nouvelIdentifiantDocument();
  const range = await rangerFichierCandidat(
    candidat,
    documentId,
    verifie.donnees,
    { type: "DOSSIER_COMPETENCES", besoinId: analyse.data.besoinId },
    contexte,
  );
  try {
    const document = await db.$transaction((transaction) =>
      ecrireDocument(
        transaction,
        {
          documentId,
          candidatId: candidat.id,
          missionId: null,
          besoinId: analyse.data.besoinId,
          modeleVersionId: version.id,
          type: "DOSSIER_COMPETENCES",
          fichier: verifie.donnees,
          range,
        },
        contexte,
      ),
    );
    return reussite({ document });
  } catch (erreur) {
    await retirerFichierOrphelin(range.cle);
    throw erreur;
  }
}
