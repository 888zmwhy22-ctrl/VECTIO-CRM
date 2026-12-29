/**
 * =============================================================================
 *  Moteur d'import — candidats
 * =============================================================================
 *  Reprend un fichier de suivi du recrutement dans le vivier.
 *
 *  RAPPROCHEMENT D'UNE LIGNE AVEC UNE FICHE EXISTANTE, dans cet ordre :
 *    1. l'email ;
 *    2. le profil LinkedIn (quelle que soit la forme de l'adresse) ;
 *    3. le téléphone (quelle que soit l'écriture : 06…, +33 6…).
 *  Ces trois clés n'appartiennent qu'à une personne. Le NOM SEUL NE FUSIONNE
 *  JAMAIS : deux homonymes sont deux personnes. La ligne crée une fiche, et le
 *  bilan signale l'homonyme possible pour qu'un humain tranche.
 *
 *  UNE EXCEPTION, OPT-IN ET BORNÉE (« Rapprocher par nom », 20/12/2026,
 *  décision de Louis) : pour reprendre un fichier historique sans email,
 *  LinkedIn ni téléphone. Cochée, et SEULEMENT après l'échec des trois clés,
 *  la ligne cherche les fiches ACTIVES (ni archivées, ni supprimées, ni
 *  anonymisées) de même `cleNom` — la normalisation de la détection
 *  d'homonyme. UNE seule : elle est COMPLÉTÉE, champs vides seulement, sans
 *  toucher porteur, statut, étape ni une valeur présente. Plusieurs : rien
 *  n'est touché, les noms sont listés (un humain tranche). Aucune : RIEN N'EST
 *  CRÉÉ, le nom est listé. Décochée (par défaut), rien ne change.
 *
 *  MISE À JOUR NON DESTRUCTIVE (règle 5) : une fiche retrouvée n'est que
 *  COMPLÉTÉE — seuls ses champs vides reçoivent la valeur du fichier. Rien de
 *  ce qui a été saisi à la main n'est écrasé.
 *
 *  RGPD (règle 4) : un candidat archivé ET opposé au démarchage n'est jamais
 *  réactivé. Un import peut POSER une opposition (colonne « opposition »),
 *  jamais la lever.
 *
 *  ÉTAPES : un candidat importé entre en Sourcing / Préqual, quelle que soit
 *  l'étape écrite dans le fichier. Les règles de passage (CV, disponibilité,
 *  autorisation de travail…) ne se contournent pas par un import ; l'étape du
 *  fichier est recopiée dans les notes pour ne rien perdre.
 * =============================================================================
 */

import { categorieDeNationalite } from "@/lib/nationalite";
import { db } from "@/lib/db";
import { normaliser } from "@/lib/utils";
import { cleLinkedin, cleNom, cleTelephone, clesDeDedoublonnage } from "@/lib/dedoublonnage";
import { devinerSeniorite } from "@/lib/import/champs-importables";
import {
  champsACompleter,
  emailPlausible,
  lireDate,
  lireNombre,
  lireSalaireAnnuelCentimes,
  lireReferentielLibre,
  normaliserUrl,
  preparerResolutionResponsable,
  valeurChamp,
  numeroImporte,
  type Correspondance,
  type LigneEnErreur,
} from "@/lib/import/noyau-import";
import {
  AUTORISATIONS_TRAVAIL,
  DELAIS_DISPONIBILITE,
  type DelaiDisponibilite,
  LEVIERS,
  SOURCES_CANDIDAT,
  STATUTS_CANDIDAT,
  TYPES_ACQUISITION,
  TYPES_CONTRAT,
  type Levier,
} from "@/lib/referentiels";
import { texteLeviers } from "@/lib/services/candidats";
import type { Contexte } from "@/lib/services/contexte";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
} from "@/lib/services/journal";
import { Prisma } from "@/generated/prisma/client";

export type ResultatImportCandidats = {
  lignesTotal: number;
  candidatsCrees: number;
  /** Fiches retrouvées (email, LinkedIn, téléphone, ou le nom en mode opt-in) et complétées. */
  candidatsCompletes: number;
  /** « Rapprocher par nom » : fiches complétées par le nom seul (comptées aussi ci-dessus). */
  completesParNom: number;
  /** « Rapprocher par nom » : lignes dont le nom désigne PLUSIEURS fiches actives, non touchées. */
  homonymesNonTouches: string[];
  /** « Rapprocher par nom » : lignes dont le nom ne désigne aucune fiche active, non créées. */
  nonTrouves: string[];
  lignesIgnorees: number;
  erreurs: LigneEnErreur[];
  avertissements: string[];
};

// -----------------------------------------------------------------------------
//  Lecture des valeurs libres d'un fichier de suivi
// -----------------------------------------------------------------------------

/** « Salarié / Freelance », « CDI ou freelance » : ouvert aux deux. */
export function lireTypeContrat(valeur: string | null): string | null {
  if (!valeur) return null;
  const exact = lireReferentielLibre(valeur, TYPES_CONTRAT);
  if (exact) return exact;

  const texte = normaliser(valeur);
  const salarie = /salari|cdi|cdd|interne/.test(texte);
  const freelance = /free|independant|portage|auto.?entrepreneur|sasu|eurl/.test(texte);
  // Le portage est un contrat à part (lot 10e) : « portage salarial » ne doit
  // pas devenir « ouvert aux deux » parce qu'il contient « salari ». Il n'est
  // reconnu seul que s'il n'est accompagné d'aucune autre option.
  if (/portage/.test(texte) && !/cdi|cdd|free|independant|deux|ouvert|ou\b/.test(texte)) return "PORTAGE";
  if ((salarie && freelance) || /deux|indifferent|ouvert/.test(texte)) return "LES_DEUX";
  if (salarie) return "SALARIE";
  if (freelance) return "FREELANCE";
  return null;
}

/**
 * Le type d'acquisition (21/12/2026) : « Annonce », « réponse à annonce »,
 * « candidature » → ANNONCE ; « Sourcing », « chasse », « approche directe »
 * → SOURCING. Rien d'autre n'est deviné : la case reste « Non précisé ».
 */
export function lireTypeAcquisition(valeur: string | null): string | null {
  if (!valeur) return null;
  const exact = lireReferentielLibre(valeur, TYPES_ACQUISITION);
  if (exact && exact !== "NON_PRECISE") return exact;
  const texte = normaliser(valeur);
  if (/annonce|candidature|postul|offre/.test(texte)) return "ANNONCE";
  if (/sourc|chass|approch|hunt/.test(texte)) return "SOURCING";
  return null;
}

/**
 * Autorisation de travail. Une valeur non reconnue devient « À vérifier » :
 * c'est exactement ce qu'elle est. Le texte du fichier n'est jamais recopié :
 * une nationalité (« Française ») n'est pas une autorisation de travail. Elle
 * a sa propre colonne depuis le 18/12/2026, rangée en CHOIX depuis le
 * 29/12/2026 (`nationaliteCategorie`) — et elle ne remplit jamais celle-ci.
 */
export function lireAutorisationTravail(valeur: string | null): string | null {
  if (!valeur) return null;
  const exact = lireReferentielLibre(valeur, AUTORISATIONS_TRAVAIL);
  if (exact) return exact;

  const texte = normaliser(valeur);
  if (/sejour|titre|visa|permis|passeport talent|carte/.test(texte)) return "TITRE_SEJOUR";
  if (/\b(ue|eee|europe|europeen|europeenne|suisse)\b/.test(texte)) return "UE";
  return "A_VERIFIER";
}

/**
 * LA DISPONIBILITÉ D'UN FICHIER (29/12/2026) : un DÉLAI (« Immédiate »,
 * « ASAP », « sous 3 mois », « 6 mois ») ou une date. Un délai devient le
 * délai de la fiche — jamais une date inventée ; une date reste une date
 * précise. Ce qui n'est ni l'un ni l'autre est signalé, et rien n'est écrit.
 */
export function lireDisponibilite(valeur: string | null): { date: Date | null; delai: DelaiDisponibilite | null } {
  const rien = { date: null, delai: null };
  if (!valeur) return rien;
  const exact = lireReferentielLibre(valeur, DELAIS_DISPONIBILITE);
  if (exact) return { date: null, delai: exact as DelaiDisponibilite };
  const texte = normaliser(valeur);
  if (/^(imm|asap|tout de suite|des que possible|dispo)/.test(texte)) return { date: null, delai: "IMMEDIATE" };
  if (/(au[ -]?dela|plus) de 6 mois|> ?6 mois/.test(texte)) return { date: null, delai: "AU_DELA_6_MOIS" };
  const mois = /^(sous |dans |d ici |preavis (de )?)?(1|un|3|trois|6|six) mois/.exec(texte);
  if (mois) {
    const nombre = mois[3];
    if (nombre === "1" || nombre === "un") return { date: null, delai: "SOUS_1_MOIS" };
    if (nombre === "3" || nombre === "trois") return { date: null, delai: "SOUS_3_MOIS" };
    return { date: null, delai: "SOUS_6_MOIS" };
  }
  return { date: lireDate(valeur), delai: null };
}

const SYNONYMES_LEVIERS: Record<string, Levier> = {
  remuneration: "SALAIRE",
  argent: "SALAIRE",
  package: "SALAIRE",
  techn: "PROJET",
  mission: "PROJET",
  challenge: "PROJET",
  equipe: "HUMAIN",
  management: "HUMAIN",
  ambiance: "HUMAIN",
  humain: "HUMAIN",
  remote: "TELETRAVAIL",
  distance: "TELETRAVAIL",
  trajet: "LOCALISATION",
  proximite: "LOCALISATION",
  geograph: "LOCALISATION",
  carriere: "EVOLUTION",
  progression: "EVOLUTION",
  securite: "STABILITE",
};

/**
 * « Salaire, télétravail ; ambiance » → [SALAIRE, TELETRAVAIL, HUMAIN]. Ce qui
 * n'est pas reconnu n'est pas perdu : il part dans le commentaire.
 */
export function lireLeviers(valeur: string | null): { leviers: Levier[]; nonReconnus: string[] } {
  const leviers = new Set<Levier>();
  const nonReconnus: string[] = [];
  if (!valeur) return { leviers: [], nonReconnus };

  for (const morceau of valeur.split(/[,;/+\n|]|\bet\b/i)) {
    const texte = morceau.trim();
    if (!texte) continue;
    const levier = lireReferentielLibre(texte, LEVIERS, SYNONYMES_LEVIERS);
    if (levier) leviers.add(levier);
    else nonReconnus.push(texte);
  }
  return { leviers: [...leviers], nonReconnus };
}

/** Un import ne fait jamais entrer un candidat comme consultant : c'est le lot 5. */
const STATUTS_IMPORTABLES = STATUTS_CANDIDAT.filter((statut) => statut.valeur !== "CONSULTANT");

const SYNONYMES_STATUTS: Record<string, string> = {
  process: "EN_PROCESS",
  "en cours": "EN_PROCESS",
  actif: "EN_PROCESS",
  veille: "EN_VEILLE",
  vivier: "EN_VEILLE",
  "plus tard": "EN_VEILLE",
  ecart: "ECARTE",
  "no go": "ECARTE",
  refus: "ECARTE",
  ko: "ECARTE",
  desist: "DESISTE",
  abandon: "DESISTE",
  "pas interesse": "DESISTE",
};

// 09/12/2026 : les outils ont chacun leur source ; « Job board » n'est plus
// reconnu que s'il est écrit tel quel (une ancienne colonne), et il est archivé.
const SYNONYMES_SOURCES: Record<string, string> = {
  linkedin: "LINKEDIN",
  welcome: "WTTJ",
  wttj: "WTTJ",
  indeed: "INDEED",
  malt: "MALT",
  apec: "APEC",
  hellowork: "HELLOWORK",
  "hello work": "HELLOWORK",
  collective: "COLLECTIVE",
  "free-work": "FREE_WORK",
  freework: "FREE_WORK",
  "free work": "FREE_WORK",
  "job board": "JOBBOARD",
  jobboard: "JOBBOARD",
  coopt: "COOPTATION",
  recommand: "COOPTATION",
  spontan: "CANDIDATURE",
  candidature: "CANDIDATURE",
  reseau: "RESEAU",
  salon: "SALON",
  ecole: "SALON",
  forum: "SALON",
  vivier: "VIVIER_INTERNE",
};

/** « Oui », « X », « 1 », « vrai » : l'opposition est exprimée. */
function lireOui(valeur: string | null): boolean {
  if (!valeur) return false;
  return /^(oui|o|x|1|yes|y|true|vrai|opt.?out|oppose)/.test(normaliser(valeur));
}

/** Les étapes d'un fichier qui ne disent rien de plus que « au début ». */
function estDebutDeProcess(etape: string): boolean {
  return /^(sourc|preq|qualif|a qualifier|identifi|nouveau|a contacter)/.test(normaliser(etape));
}

// -----------------------------------------------------------------------------
//  Moteur
// -----------------------------------------------------------------------------

export async function executerImportCandidats({
  batchId,
  lignes,
  correspondance,
  proprietaireId,
  entite,
  contexte,
  maintenant = new Date(),
  rapprocherParNom = false,
}: {
  batchId: string;
  lignes: string[][];
  correspondance: Correspondance;
  /** Recruteur à qui attribuer les fiches créées, sauf colonne du fichier. */
  proprietaireId?: string | null;
  /** 11/12/2026 : la société des fiches CRÉÉES ; une fiche connue garde la sienne. */
  entite: string;
  /** Qui lance l'import : chaque écriture est journalisée en son nom. */
  contexte: Contexte;
  maintenant?: Date;
  /** Mode OPT-IN « Rapprocher par nom » (voir l'en-tête). Désactivé par défaut. */
  rapprocherParNom?: boolean;
}): Promise<ResultatImportCandidats> {
  const resultat: ResultatImportCandidats = {
    lignesTotal: lignes.length,
    candidatsCrees: 0,
    candidatsCompletes: 0,
    completesParNom: 0,
    homonymesNonTouches: [],
    nonTrouves: [],
    lignesIgnorees: 0,
    erreurs: [],
    avertissements: [],
  };

  const responsables = await preparerResolutionResponsable(proprietaireId ?? contexte.utilisateurId);
  // Les sources de la table (une source ajoutée à l'écran se reconnaît par son
  // libellé), puis le catalogue du code pour les anciennes.
  const sourcesConnues = [
    ...(await db.sourceCandidat.findMany({ orderBy: { ordre: "asc" }, select: { code: true, libelle: true } })).map((source) => ({
      valeur: source.code,
      libelle: source.libelle,
    })),
    ...SOURCES_CANDIDAT,
  ];

  /** Valeurs lues mais non comprises, par colonne : signalées, jamais inventées. */
  const incomprises = new Map<string, { nombre: number; exemple: string }>();
  function signalerIncomprise(champ: string, valeur: string) {
    const deja = incomprises.get(champ);
    if (deja) deja.nombre++;
    else incomprises.set(champ, { nombre: 1, exemple: valeur.slice(0, 40) });
  }

  /** Lit une colonne de référentiel ; une valeur non reconnue est signalée. */
  function referentielOuSignale(
    libelleChamp: string,
    valeur: string | null,
    lire: (valeur: string | null) => string | null,
  ): string | null {
    if (!valeur) return null;
    const lu = lire(valeur);
    if (!lu) signalerIncomprise(libelleChamp, valeur);
    return lu;
  }

  /** Une date passée ou du jour, jamais future : on ne collecte pas demain. */
  function datePasseeOuSignale(libelleChamp: string, valeur: string | null): Date | null {
    if (!valeur) return null;
    const date = lireDate(valeur);
    if (!date || date > maintenant) {
      signalerIncomprise(libelleChamp, valeur);
      return null;
    }
    return date;
  }

  const homonymes: string[] = [];
  const etapesAvancees = new Set<string>();
  let lignesEtapeAvancee = 0;
  let candidatsRestaures = 0;
  const clesEnConflit: string[] = [];

  for (const [index, ligne] of lignes.entries()) {
    const numeroLigne = index + 2;
    const champ = (cle: string) => valeurChamp(ligne, correspondance, cle);

    try {
      const prenom = champ("prenom");
      const nom = champ("nom");
      if (!prenom && !nom) {
        resultat.lignesIgnorees++;
        resultat.erreurs.push({ ligne: numeroLigne, motif: "Ni prénom ni nom : ligne ignorée." });
        continue;
      }

      // --- Lecture de la ligne -------------------------------------------------
      const email = emailPlausible(champ("email"));
      if (champ("email") && !email) signalerIncomprise("Email", champ("email") ?? "");

      const titre = champ("titre");
      const { leviers, nonReconnus } = lireLeviers(champ("leviers"));
      const commentaireLeviers = [
        champ("levierCommentaire"),
        nonReconnus.length > 0 ? `Leviers notés dans le fichier : ${nonReconnus.join(", ")}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      const etapeFichier = champ("etapeFichier");
      if (etapeFichier && !estDebutDeProcess(etapeFichier)) {
        lignesEtapeAvancee++;
        etapesAvancees.add(etapeFichier);
      }
      const notes = [
        champ("notes"),
        etapeFichier ? `Étape dans le fichier de suivi : ${etapeFichier}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      const titreSejourJusquau = lireDate(champ("titreSejourJusquau"));
      if (champ("titreSejourJusquau") && !titreSejourJusquau) {
        signalerIncomprise("Titre de séjour valide jusqu'au", champ("titreSejourJusquau") ?? "");
      }

      const disponibilite = lireDisponibilite(champ("disponibleLe"));
      const disponibleLe = disponibilite.date;
      if (champ("disponibleLe") && !disponibleLe && !disponibilite.delai) {
        signalerIncomprise("Disponible le", champ("disponibleLe") ?? "");
      }

      const donnees = {
        email,
        telephone: numeroImporte(champ("telephone")),
        linkedinUrl: normaliserUrl(champ("linkedinUrl")),
        titre,
        competences: champ("competences"),
        seniorite: devinerSeniorite(champ("seniorite")) ?? devinerSeniorite(titre),
        anneesExperience: lireNombre(champ("anneesExperience")),
        disponibleLe,
        delaiDisponibilite: disponibilite.delai,
        // Une date de fin de titre suffit à dire de quelle autorisation il s'agit.
        autorisationTravail:
          lireAutorisationTravail(champ("autorisationTravail")) ??
          (titreSejourJusquau ? "TITRE_SEJOUR" : null),
        titreSejourJusquau,
        typeContrat: referentielOuSignale("Statut (salarié / freelance)", champ("typeContrat"), lireTypeContrat),
        pretentionSalaireCentimes: lireSalaireAnnuelCentimes(champ("pretentionSalaire")),
        pretentionTjm: lireNombre(champ("pretentionTjm")),
        levierCommentaire: commentaireLeviers || null,
        localisation: champ("localisation"),
        // 29/12/2026 : la nationalité se range en choix (Française, UE, Hors
        // UE, sinon « À préciser ») ; le texte du fichier est gardé tel quel
        // à côté, comme pour les anciennes fiches — rien n'est perdu.
        nationalite: champ("nationalite"),
        nationaliteCategorie: categorieDeNationalite(champ("nationalite")),
        mobiliteDetail: champ("mobiliteDetail"),
        notes: notes || null,
      };

      const statut =
        referentielOuSignale("Statut du candidat", champ("statutCandidat"), (valeur) =>
          lireReferentielLibre(valeur, STATUTS_IMPORTABLES, SYNONYMES_STATUTS),
        ) ?? "EN_VEILLE";
      const source =
        referentielOuSignale("Source", champ("source"), (valeur) =>
          lireReferentielLibre<string>(valeur, sourcesConnues, SYNONYMES_SOURCES),
        ) ?? "IMPORT_EXCEL";
      const dateCollecte = datePasseeOuSignale("Date de collecte", champ("dateCollecte"));
      const dernierContactLe = datePasseeOuSignale("Dernier contact", champ("dernierContactLe"));
      const opposition = lireOui(champ("optOut"));
      const typeAcquisition = referentielOuSignale("Type d'acquisition", champ("typeAcquisition"), lireTypeAcquisition);
      const responsable = responsables.resoudre(champ("proprietaire"));

      const cles = {
        cleTelephone: cleTelephone(donnees.telephone),
        cleLinkedin: cleLinkedin(donnees.linkedinUrl),
      };

      // --- Rapprochement : email, puis LinkedIn, puis téléphone ---------------
      const select = { id: true } as const;
      const existant =
        (email ? await db.candidat.findUnique({ where: { email }, select }) : null) ??
        (cles.cleLinkedin
          ? await db.candidat.findUnique({ where: { cleLinkedin: cles.cleLinkedin }, select })
          : null) ??
        (cles.cleTelephone
          ? await db.candidat.findUnique({ where: { cleTelephone: cles.cleTelephone }, select })
          : null);

      // --- « Rapprocher par nom » : seulement après l'échec des trois clés ----
      let cible = existant;
      let parLeNom = false;
      if (!cible && rapprocherParNom) {
        const libelleNom = `${prenom ?? ""} ${nom ?? ""}`.trim();
        const memeNom = await db.candidat.findMany({
          where: { cleNom: cleNom(prenom ?? "", nom ?? ""), archiveLe: null, supprimeLe: null, anonymiseLe: null },
          select,
          take: 2,
        });
        if (memeNom.length !== 1) {
          // Plusieurs : un humain tranche. Aucune : ce mode ne crée jamais.
          (memeNom.length > 1 ? resultat.homonymesNonTouches : resultat.nonTrouves).push(libelleNom);
          resultat.lignesIgnorees++;
          continue;
        }
        cible = memeNom[0];
        parLeNom = true;
      }

      if (cible) {
        const lu = await db.candidat.findUniqueOrThrow({
          where: { id: cible.id },
          include: { leviers: { select: { levier: true } } },
        });
        const { leviers: leviersActuels, ...actuel } = lu;

        if (actuel.anonymiseLe) {
          // Impossible en principe : l'anonymisation efface les clés. Garde-fou.
          resultat.lignesIgnorees++;
          resultat.erreurs.push({ ligne: numeroLigne, motif: "Fiche anonymisée : elle n'est pas complétée." });
          continue;
        }
        if (actuel.archiveLe && actuel.optOut) {
          resultat.lignesIgnorees++;
          resultat.erreurs.push({
            ligne: numeroLigne,
            motif: "Candidat archivé et opposé au démarchage : il n'est pas réactivé par l'import.",
          });
          continue;
        }

        const aCompleter = champsACompleter(actuel, {
          ...donnees,
          // Le responsable ne se complète que s'il n'y en a aucun — jamais par
          // le nom seul, qui ne prouve pas assez pour attribuer une fiche.
          ...(parLeNom ? {} : { proprietaireId: responsable }),
        });

        // Une clé unique ne se recopie que si personne d'autre ne la porte :
        // sinon, deux fiches de la base désignent la même personne, et c'est
        // à un humain de les rapprocher.
        for (const [champCle, cleCalculee, cleBase] of [
          ["email", email, "email"],
          ["telephone", cles.cleTelephone, "cleTelephone"],
          ["linkedinUrl", cles.cleLinkedin, "cleLinkedin"],
        ] as const) {
          if (!(champCle in aCompleter) || !cleCalculee) continue;
          const autre = await db.candidat.findFirst({
            where: { [cleBase]: cleCalculee, id: { not: actuel.id } },
            select: { prenom: true, nom: true },
          });
          if (autre) {
            delete aCompleter[champCle];
            clesEnConflit.push(`ligne ${numeroLigne} (${autre.prenom} ${autre.nom})`);
          } else if (cleBase !== "email") {
            aCompleter[cleBase] = cleCalculee;
          }
        }

        // Le dernier contact suit le plus récent : c'est un fait, pas une saisie.
        // Par le nom seul, il ne se pose que s'il est vide (non destructif).
        if (
          dernierContactLe &&
          (!actuel.dernierContactLe || (!parLeNom && dernierContactLe > actuel.dernierContactLe))
        ) {
          aCompleter.dernierContactLe = dernierContactLe;
        }
        // Le type d'acquisition (21/12/2026) : « Non précisé » est sa case
        // VIDE (règle 5) — une valeur choisie ne se remplace jamais.
        if (typeAcquisition && actuel.typeAcquisition === "NON_PRECISE") {
          aCompleter.typeAcquisition = typeAcquisition;
        }
        // « À préciser » est la case VIDE de la nationalité choisie (règle 5) :
        // un fichier qui la range sûrement la remplit, une valeur choisie reste.
        if (
          donnees.nationaliteCategorie &&
          donnees.nationaliteCategorie !== "A_PRECISER" &&
          actuel.nationaliteCategorie === "A_PRECISER"
        ) {
          aCompleter.nationaliteCategorie = donnees.nationaliteCategorie;
        }
        // Un délai complété part du jour de l'import.
        if ("delaiDisponibilite" in aCompleter) aCompleter.delaiDisponibilitePoseLe = maintenant;
        // Une opposition se pose, ne se lève jamais par un import.
        if (opposition && !actuel.optOut) {
          aCompleter.optOut = true;
          aCompleter.optOutLe = maintenant;
        }
        const leviersAjoutes = leviersActuels.length === 0 && leviers.length > 0;
        const restaure = actuel.archiveLe !== null;
        if (restaure) {
          aCompleter.archiveLe = null;
          aCompleter.archiveParId = null;
        }

        if (Object.keys(aCompleter).length > 0 || leviersAjoutes) {
          const avantLeviers = texteLeviers(leviersActuels.map((ligneLevier) => ligneLevier.levier));
          await db.$transaction(async (transaction) => {
            const complete = await transaction.candidat.update({
              where: { id: actuel.id },
              data: aCompleter,
            });
            if (leviersAjoutes) {
              await transaction.levierCandidat.createMany({
                data: leviers.map((levier) => ({ candidatId: actuel.id, levier })),
              });
            }
            if (restaure) {
              await journaliserArchivage(transaction, "CANDIDAT", actuel.id, "RESTAURATION", contexte);
            }
            await journaliserModification(
              transaction,
              "CANDIDAT",
              actuel.id,
              { ...actuel, leviers: avantLeviers },
              { ...complete, leviers: leviersAjoutes ? texteLeviers(leviers) : avantLeviers },
              contexte,
            );
          });
          if (restaure) candidatsRestaures++;
        }
        resultat.candidatsCompletes++;
        if (parLeNom) resultat.completesParNom++;
        continue;
      }

      // --- Création ---------------------------------------------------------
      const prenomFiche = prenom ?? "";
      const nomFiche = nom ?? "";

      // Le nom seul ne fusionne jamais, mais il se signale : un humain tranche.
      const memeNom = await db.candidat.findFirst({
        where: { cleNom: cleNom(prenomFiche, nomFiche), anonymiseLe: null },
        select: { id: true },
      });
      if (memeNom) homonymes.push(`${prenomFiche} ${nomFiche}`.trim());

      await db.$transaction(async (transaction) => {
        const cree = await transaction.candidat.create({
          data: {
            prenom: prenomFiche,
            nom: nomFiche,
            ...donnees,
            ...clesDeDedoublonnage({ prenom: prenomFiche, nom: nomFiche, ...donnees }),
            leviers: { create: leviers.map((levier) => ({ levier })) },
            etape: "SOURCING",
            statut,
            source,
            ...(typeAcquisition ? { typeAcquisition } : {}),
            entite,
            proprietaireId: responsable,
            // 09/12/2026 : qui importe a sourcé (le porteur peut être un autre).
            sourceParId: contexte.utilisateurId,
            dateCollecte: dateCollecte ?? maintenant,
            dernierContactLe,
            delaiDisponibilitePoseLe: donnees.delaiDisponibilite ? maintenant : null,
            optOut: opposition,
            optOutLe: opposition ? maintenant : null,
            importBatchId: batchId,
          },
          select: { id: true },
        });
        await journaliserCreation(transaction, "CANDIDAT", cree.id, contexte);
      });
      resultat.candidatsCrees++;
    } catch (erreur) {
      // Une ligne fautive n'interrompt jamais l'import des autres.
      resultat.lignesIgnorees++;
      resultat.erreurs.push({
        ligne: numeroLigne,
        motif:
          erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === "P2002"
            ? "Un autre candidat porte déjà cet email, ce profil LinkedIn ou ce téléphone."
            : erreur instanceof Error
              ? erreur.message
              : "Erreur inconnue.",
      });
    }
  }

  // --- Bilan : tout ce que l'import a décidé seul se lit ici -----------------
  if (lignesEtapeAvancee > 0) {
    resultat.avertissements.push(
      `${lignesEtapeAvancee} candidat(s) étaient plus avancés dans le fichier (${[...etapesAvancees]
        .slice(0, 6)
        .join(", ")}). Ils entrent en Sourcing / Préqual : les règles de passage exigent notamment un CV, ` +
        "qu'un import n'apporte pas. L'étape du fichier est recopiée dans leurs notes.",
    );
  }
  if (homonymes.length > 0) {
    resultat.avertissements.push(
      `Homonyme(s) possible(s), créés quand même car le nom seul ne prouve rien : ${homonymes
        .slice(0, 10)
        .join(", ")}${homonymes.length > 10 ? ` et ${homonymes.length - 10} autre(s)` : ""}. Vérifiez qu'il ne s'agit pas des mêmes personnes.`,
    );
  }
  if (rapprocherParNom) {
    const liste = (noms: string[]) =>
      `${noms.slice(0, 20).join(", ")}${noms.length > 20 ? ` et ${noms.length - 20} autre(s)` : ""}`;
    resultat.avertissements.push(
      `Rapprocher par nom : ${resultat.completesParNom} fiche(s) complétée(s) par le nom (champs vides seulement).`,
    );
    if (resultat.homonymesNonTouches.length > 0) {
      resultat.avertissements.push(
        `${resultat.homonymesNonTouches.length} ligne(s) désignent plusieurs fiches du même nom (homonymes), non touchées — à trancher à la main : ${liste(resultat.homonymesNonTouches)}.`,
      );
    }
    if (resultat.nonTrouves.length > 0) {
      resultat.avertissements.push(
        `${resultat.nonTrouves.length} ligne(s) non trouvée(s), aucune fiche créée dans ce mode : ${liste(resultat.nonTrouves)}.`,
      );
    }
  }
  if (clesEnConflit.length > 0) {
    resultat.avertissements.push(
      `Email, téléphone ou LinkedIn non recopiés car déjà portés par une autre fiche : ${clesEnConflit
        .slice(0, 10)
        .join(", ")}. Deux fiches désignent peut-être la même personne.`,
    );
  }
  if (candidatsRestaures > 0) {
    resultat.avertissements.push(
      `${candidatsRestaures} candidat(s) archivé(s) restauré(s) parce qu'ils figurent dans le fichier.`,
    );
  }
  for (const [champ, { nombre, exemple }] of incomprises) {
    resultat.avertissements.push(
      `${champ} : ${nombre} valeur(s) non reconnue(s), par exemple « ${exemple} ». Laissées vides.`,
    );
  }
  if (responsables.inconnus.size > 0) {
    resultat.avertissements.push(
      `Recruteur(s) non reconnu(s) : ${[...responsables.inconnus].join(", ")}. ` +
        "Les fiches concernées ont été attribuées par défaut.",
    );
  }

  return resultat;
}
