/**
 * =============================================================================
 *  Tests d'architecture
 * =============================================================================
 *  Ces tests ne vérifient pas un comportement mais une RÈGLE DE CONSTRUCTION
 *  d'AGENTS.md. Ils échouent dès qu'un ajout de code la contourne — y compris
 *  un ajout fait des mois plus tard par quelqu'un qui ne la connaît pas.
 *
 *  Ils lisent le code source comme du texte : c'est rudimentaire, mais suffit
 *  à attraper l'erreur la plus probable, un `db.contact.update(...)` écrit
 *  directement dans une page.
 * =============================================================================
 */

import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { CHAMPS_SUIVIS } from "@/lib/journal";
import type { DefinitionManque } from "@/lib/manques";

/** Tous les fichiers .ts/.tsx d'un dossier, récursivement. */
function fichiersSource(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return fichiersSource(chemin);
    return /\.tsx?$/.test(nom) ? [chemin] : [];
  });
}

/**
 * Le code d'un fichier, SANS ses commentaires.
 *
 * POURQUOI : ces tests cherchent des mots dans du texte, et un mot écrit dans
 * un commentaire les satisfait aussi bien qu'un appel réel. Le piège s'est
 * refermé pour de vrai au lot 6 — un service dont le commentaire mentionnait
 * « exigerDroit » passait le test de la règle 15 sans jamais l'appeler. Un
 * faux succès est bien pire qu'un faux échec : il endort.
 */
function codeSansCommentaires(chemin: string): string {
  return readFileSync(chemin, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

/** Lignes d'un ensemble de fichiers qui correspondent à un motif. */
function occurrences(fichiers: string[], motif: RegExp): string[] {
  return fichiers.flatMap((fichier) =>
    readFileSync(fichier, "utf8")
      .split("\n")
      .map((ligne, index) => ({ ligne, index }))
      .filter(({ ligne }) => motif.test(ligne))
      .map(({ ligne, index }) => `${path.relative(".", fichier)}:${index + 1} ${ligne.trim()}`),
  );
}

const INTERFACE = [...fichiersSource("src/app"), ...fichiersSource("src/components")];
const BIBLIOTHEQUE = fichiersSource("src/lib");

describe("règle 7 — les écritures passent par la couche de services", () => {
  it("aucune page ni aucun composant n'écrit directement en base", () => {
    // Une écriture dans une page échapperait aux validations, aux garde-fous
    // RGPD et au journal des modifications.
    const ecritures = occurrences(
      INTERFACE,
      /\b(db|transaction)\.\w+\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(|\$transaction/,
    );

    expect(ecritures).toEqual([]);
  });
});

describe("règle 8 — aucune suppression des données métier", () => {
  it("aucun code applicatif ne supprime une fiche métier", () => {
    const suppressions = occurrences(
      [...BIBLIOTHEQUE, ...INTERFACE],
      /\.(compte|contact|besoin|activite|tache|candidat|positionnement|document|entretien|mission|renouvellement)\.(delete|deleteMany)\(/,
    );

    expect(suppressions).toEqual([]);
  });
});

describe("règle 16 — aucune anonymisation ni suppression automatique", () => {
  const RGPD = path.join("src", "lib", "services", "rgpd-candidats.ts");
  // Le second, et le dernier : un collaborateur parti s'anonymise comme un
  // candidat, sur décision humaine, et nulle part ailleurs.
  const RGPD_UTILISATEURS = path.join("src", "lib", "services", "rgpd-utilisateurs.ts");
  // Le troisième (lot I6) : un contact s'anonymise à son échéance ou à sa
  // demande, sur décision d'un administrateur, et nulle part ailleurs.
  const RGPD_CONTACTS = path.join("src", "lib", "services", "rgpd-contacts.ts");

  it("seule l'anonymisation manuelle anonymise une fiche", () => {
    const anonymisations = occurrences(
      [...BIBLIOTHEQUE, ...INTERFACE],
      // Une affectation (`anonymiseLe: maintenant`), pas un filtre ni un type.
      /anonymiseLe:\s*(?!(null|true|Date)\b)\w/,
    ).filter(
      (ligne) =>
        !ligne.startsWith(RGPD) && !ligne.startsWith(RGPD_UTILISATEURS) && !ligne.startsWith(RGPD_CONTACTS),
    );

    expect(anonymisations).toEqual([]);
  });

  it("seule l'anonymisation manuelle efface un fichier de document", () => {
    // Exception unique : `documents.ts` retire le fichier qu'il vient de
    // déposer quand l'écriture en base échoue — un fichier orphelin, que
    // personne n'a jamais vu, et non une donnée effacée.
    const DEPOT = path.join("src", "lib", "services", "documents.ts");
    // Lot J : la suppression définitive, décidée d'un clic par un Founder sur
    // une fiche ARCHIVÉE, après confirmation — jamais automatique. Elle
    // n'efface que les fichiers que le CRM a lus ou produits (CV, dossiers,
    // profils, documents générés), jamais une pièce que la loi fait garder.
    const SUPPRESSION = path.join("src", "lib", "services", "suppression.ts");
    const effacements = occurrences([...BIBLIOTHEQUE, ...INTERFACE], /\.effacer(Dossier)?\(/).filter(
      (ligne) => !ligne.startsWith(RGPD) && !ligne.startsWith(DEPOT) && !ligne.startsWith(SUPPRESSION),
    );

    expect(effacements).toEqual([]);
  });

  it("aucune tâche planifiée ne tourne dans l'application", () => {
    // Un minuteur ou une tâche planifiée serait la porte d'entrée d'un
    // traitement automatique : le propriétaire a choisi de garder la main.
    const minuteries = occurrences([...BIBLIOTHEQUE, ...INTERFACE], /\bsetInterval\(|\bcron\b|node-schedule/i);

    expect(minuteries).toEqual([]);
  });
});

describe("règle 17 — la lecture des objets cloisonnés passe par les services", () => {
  it("aucune page ni aucun composant ne lit un objet cloisonné en base", () => {
    // Un `db.besoin.findMany` écrit dans une page échapperait au périmètre :
    // l'écran montrerait les affaires des autres équipes. Et au lot 6, l'API
    // et l'assistant IA n'ayant pas d'écran, la règle doit vivre dans les
    // services pour valoir pour eux aussi.
    //
    // Comptes, contacts et candidats ne sont PAS dans cette liste : ils sont
    // partagés en lecture par tout le monde, et c'est voulu (principe 6).
    const lectures = occurrences(
      INTERFACE,
      /\bdb\.(besoin|positionnement|mission|renouvellement)\./,
    );

    expect(lectures).toEqual([]);
  });

  it("aucune page n'appelle contexteCourant, qui lève sans identité", () => {
    // `contexteCourant()` lève quand personne n'est connecté : c'est la bonne
    // réponse pour une ÉCRITURE, que l'action serveur transforme en message
    // lisible. Dans une PAGE, cela produit une erreur 500 au lieu de l'écran
    // « non connecté ». Les pages utilisent `contexteLecture()`, qui renvoie
    // un périmètre vide — donc aucune affaire visible.
    // `path.join` produit des antislashs sous Windows : les deux séparateurs
    // doivent être acceptés, sinon le test ne trouve aucune page et passe
    // sans rien vérifier.
    const pages = fichiersSource("src/app").filter((fichier) =>
      /[\\/]page\.tsx$/.test(fichier),
    );
    expect(pages.length).toBeGreaterThan(10);
    const appels = occurrences(pages, /\bcontexteCourant\(/);

    expect(appels).toEqual([]);
  });

  it("le filtre de périmètre ne s'écrit jamais avec une négation", () => {
    // `NOT (proprietaireId IN …)` vaut NULL — donc faux — sur une fiche sans
    // propriétaire : les fiches orphelines disparaîtraient au lieu d'être
    // exclues proprement. On construit TOUJOURS l'ensemble à inclure.
    const negations = occurrences(
      [...BIBLIOTHEQUE, ...INTERFACE],
      /\bnotIn:\s*(\[\.\.\.)?perimetre|NOT:.*proprietaireId/,
    );

    expect(negations).toEqual([]);
  });
});

describe("règle 15 — les droits sont vérifiés dans la couche de services", () => {
  /**
   * Fichiers de `src/lib/services/` qui écrivent sans vérifier de droit, pour
   * une raison précise :
   *   - `droits.ts` EST la vérification ;
   *   - `journal.ts` n'écrit que des traces, toujours dans la transaction d'une
   *     écriture déjà autorisée ;
   *   - `contexte.ts` ne contient aucune requête.
   * `archivage.ts` et `utilisateurs.ts`, eux, appellent bien `exigerDroit` :
   * le premier pour les cinq objets archivables, le second pour
   * l'administration — sa seule écriture non contrôlée est la création de
   * fiche à la première connexion, qu'Entra ID a déjà autorisée.
   */
  const SANS_DROITS = new Set([
    "droits.ts",
    "journal.ts",
    "contexte.ts",
    // Connecter SON PROPRE compte Microsoft n'est pas une action sur une fiche
    // du CRM : il n'y a pas de rôle à consulter, et aucune fonction de ce
    // service ne permet de désigner la connexion de quelqu'un d'autre — le
    // contexte dit qui agit, et c'est la seule connexion atteignable.
    "connexions.ts",
    // Ouvre le premier accès d'une base qui n'a AUCUN utilisateur (lot 8) :
    // il n'y a personne à qui demander ses droits, et c'est tout le problème
    // qu'elle résout. Son autorisation est de détenir les clés de la base, et
    // elle refuse dès qu'un accès fondateur fonctionne. L'autre moitié du
    // garde-fou est plus bas : ce fichier reste HORS du catalogue d'API.
    "premier-acces.ts",
    // Initialise la production VIDE, une seule fois (25/11/2026) : refuse dès
    // qu'un utilisateur existe, ne fait que LIRE les données de départ, et
    // n'écrit que par `ouvrirLePremierAcces`. Même raison, même garde-fou :
    // hors du catalogue d'API.
    "initialisation-production.ts",
    // Le serveur consigne SA PROPRE panne (audit I13), depuis
    // `onRequestError` : personne n'agit, il n'y a pas de droit à consulter.
    // Sa lecture, elle, exige `CONSULTER_ERREURS`. Le fichier reste hors du
    // catalogue d'API (`consignerErreurServeur` dans `SANS_CONTEXTE`).
    "erreurs-serveur.ts",
    // Lot J : aligne le poste (le variable) sur l'habilitation. N'exporte
    // qu'une étape appelée DANS la transaction d'`inviterUtilisateur` et de
    // `modifierUtilisateur`, qui ont déjà vérifié le droit de gérer les
    // utilisateurs ; hors du catalogue d'API (elle ne reçoit qu'un client).
    "poste-habilitation.ts",
    // 10/12/2026 : le cache des libellés Flunter (`referentiels_flunter`),
    // copie TECHNIQUE comme les miroirs financiers (règle 26) : il n'écrit
    // aucune fiche, seulement ce que Flunter dit de ses propres libellés.
    // Hors du catalogue d'API (aucune fonction ne reçoit de contexte).
    "flunter-referentiels.ts",
    // Lot « Listes par BM » 2 (16/12/2026) : des PROTECTIONS, comme le
    // rattrapage des opposés — un contact sorti d'une liste sort de sa
    // campagne Flunter, une campagne suit le BM de sa liste. Elles n'écrivent
    // que des colonnes techniques des campagnes (`retireLe`, `remplaceeLe`,
    // propriétaire), et ne sont appelées que par des gestes qui ont déjà
    // vérifié leur droit. Hors du catalogue d'API (aucun contexte reçu).
    "flunter-sorties.ts",
    "flunter-campagne-bm.ts",
    // 21/12/2026 (règle 94) : la place d'un contact dans UNE campagne Flunter.
    // Une étape de `envoyerListeAFlunter`, qui a déjà vérifié son droit
    // (`exigerDroit`, jamais en « voir comme ») ; elle n'écrit que la ligne
    // technique `membres_campagnes_flunter`. Hors du catalogue d'API.
    "campagnes-exclusives.ts",
  ]);

  const SERVICES = fichiersSource("src/lib/services");

  for (const fichier of SERVICES) {
    const nom = path.basename(fichier);
    if (SANS_DROITS.has(nom)) continue;

    it(`${nom} : vérifie un droit avant d'écrire`, () => {
      // Sans les commentaires : une mention ne vaut pas un appel.
      const contenu = codeSansCommentaires(fichier);

      // Un service qui n'écrit rien n'a pas de droit à vérifier.
      const ecrit = /\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/.test(
        contenu,
      );
      if (!ecrit) return;

      // Volontairement grossier : on vérifie la PRÉSENCE du garde-fou dans le
      // fichier, pas sa place exacte. C'est ce qui attrape l'erreur la plus
      // probable — un nouveau service écrit sans penser aux droits.
      //
      // DEUX GARDES DEPUIS LE LOT 8 : `exigerDroit` quand un objet et son
      // périmètre sont en jeu, `exigerPermission` pour un droit qui ne porte
      // sur aucune fiche — explorer, rapprocher, synchroniser.
      expect(
        contenu.includes("exigerDroit") || contenu.includes("exigerPermission"),
        fichier,
      ).toBe(true);
    });
  }
});

describe("règle 9 — tout champ d'un objet journalisé est suivi par le journal", () => {
  /**
   * Champs volontairement absents du journal : identifiant, dates techniques,
   * archivage (qui a ses propres actions ARCHIVAGE / RESTAURATION) et
   * provenance d'import (fixée à la création, jamais modifiée).
   */
  const TECHNIQUES = new Set([
    "id",
    "creeLe",
    "modifieLe",
    "archiveLe",
    "archiveParId",
    "importBatchId",
    // Palier d'alerte d'une tâche de renouvellement (90, 60, 30) : il
    // IDENTIFIE la tâche, il ne se modifie jamais. Le journaliser reviendrait
    // à tracer un identifiant.
    "alerteJours",
    // Horodatage de connexion : il change tout seul, sans que personne ne
    // décide rien. Le journaliser remplirait l'historique de bruit.
    "derniereConnexionLe",
    // Clés de dédoublonnage : recalculées depuis l'email, le téléphone et le
    // nom, déjà journalisés eux-mêmes.
    "cleTelephone",
    "cleLinkedin",
    "cleNom",
    // Recherche sans accents (18/12/2026) : colonnes GÉNÉRÉES par PostgreSQL
    // depuis le nom, le prénom, l'email… eux-mêmes journalisés. Le code ne
    // les écrit jamais — la base refuserait.
    "nomSansAccents",
    "rechercheSansAccents",
    // Date du dernier échange : mise à jour par chaque échange consigné,
    // lui-même journalisé. La recopier ferait une ligne de plus par appel.
    "dernierContactLe",
    // Anonymisation : elle a sa propre action au journal (ANONYMISATION).
    "anonymiseLe",
    "anonymiseParId",
    // Le numéro d'un utilisateur anonymisé, posé une fois avec son nom
    // « Ancien utilisateur n°X » : la ligne ANONYMISATION en dit déjà tout.
    "numeroAnonyme",
    "fichierEffaceLe",
    // Lot « Recherche de profils par l'IA » : le texte LU dans un CV, dérivé
    // du fichier, jamais saisi — une donnée technique, comme une clé externe.
    "texteCv",
    // Import CV robuste (18/12/2026) : l'empreinte SHA-256 du fichier,
    // calculée au dépôt, jamais saisie — pour retrouver un CV ré-importé.
    "empreinteContenu",
    // Horodatages d'étape : posés automatiquement au changement d'étape, que
    // le journal trace déjà.
    "propositionLe",
    "rhPlusLe",
    "rPlusLe",
    "refuseLe",
    // Lot 10a : la date du RT, celle de la prise d'un rendez-vous et celle
    // d'une clôture de besoin — posées au passage d'étape, que le journal
    // trace déjà (étape, état du rendez-vous, statut).
    "rtLe",
    // Lot I : quand et par qui l'étape d'un positionnement a changé — posés
    // au changement d'étape, que le journal trace déjà, auteur compris.
    "etapeLe",
    "etapeParId",
    // Lot J : la suppression définitive a sa ligne `SUPPRESSION` au journal.
    "supprimeLe",
    "rendezVousPrisLe",
    "clotureLe",
    // Identifiant interne du fichier dans le stockage : jamais montré.
    "cleStockage",
    // D'où vient un échange remonté d'Outlook, et son identifiant chez
    // l'émetteur. Clés EXTERNES, posées une fois à la création et jamais
    // modifiées — comme `importBatchId`, qui documente déjà la provenance
    // d'un contact sans passer par le journal. Les suivre produirait une
    // ligne d'historique qui ne dit rien de plus que « cet échange vient
    // d'Outlook », déjà visible sur la fiche.
    "sourceExterne",
    "sourceExterneId",
    // 15/12/2026 (décision de Louis) : la transcription d'un appel Flunter et
    // son résumé. CONTENU d'un échange remonté, écrit une fois à l'import et
    // jamais modifié, comme son sujet : le recopier au journal dupliquerait
    // les paroles d'un tiers dans une seconde table, qu'il faudrait vider à
    // son tour. L'anonymisation et l'export RGPD les portent (règle 16).
    "transcriptFlunter",
    "resumeTranscriptFlunter",
    // Lot 7, rapprochement financier : le type, la clé extérieure et la source
    // IDENTIFIENT la règle et ne changent jamais — les journaliser
    // reviendrait à tracer un identifiant. Le libellé extérieur est recopié de
    // l'outil à chaque lecture. Qui a confirmé et quand, le journal
    // l'enregistre déjà pour chaque événement.
    "typeRapprochement",
    "cleExterne",
    "libelleExterne",
    "confirmeParId",
    "confirmeLe",
    // Lot 8 : le code d'une habilitation livrée avec le produit. Posé à
    // l'installation, jamais réécrit — aucune fonction de service ne l'écrit,
    // et le journaliser reviendrait à tracer un identifiant.
    "code",
    // Lot 9a : les deux réglages personnels de « Mon profil ». Ce ne sont pas
    // des droits — ils n'ouvrent rien —, et SEULE la personne concernée les
    // modifie, pour elle-même : aucun service ne permet de régler le profil
    // de quelqu'un d'autre. Il n'y a donc aucune question à laquelle le
    // journal répondrait, et « page d'accueil : vide → À faire » noierait,
    // sur la fiche d'un utilisateur, les lignes qui comptent vraiment —
    // celles qui disent qui a changé une habilitation.
    "accueilPrefere",
    "animationsReduites",
    // Lot 10h : deux réglages de plus, de même nature — le dernier onglet
    // ouvert du tableau de bord (écrit à l'affichage, il remplirait le
    // journal à chaque clic) et la taille du texte.
    "ongletTableauDeBord",
    "tailleTexte",
    // Lot 11a : le thème, même nature que la taille du texte.
    "theme",
    // Lot K : le son des célébrations, même nature.
    "sonAnimations",
    // Lot 3b : la dernière bannière « Nouveautés » fermée. Un réglage
    // d'affichage écrit d'un clic, sans rien décider.
    "nouveautesVues",
    // Lot « Qualité ISO 9001 » : le numéro d'une réclamation (« R-0042 »),
    // posé par la base à la création et jamais réécrit — un identifiant.
    "numero",
  ]);

  const CHAMPS_DU_SCHEMA = {
    COMPTE: Prisma.CompteScalarFieldEnum,
    CONTACT: Prisma.ContactScalarFieldEnum,
    BESOIN: Prisma.BesoinScalarFieldEnum,
    ACTIVITE: Prisma.ActiviteScalarFieldEnum,
    TACHE: Prisma.TacheScalarFieldEnum,
    UTILISATEUR: Prisma.UtilisateurScalarFieldEnum,
    // Les droits sont une donnée (lot 8) : cocher une case ici change ce que
    // font tous les porteurs de l'habilitation. Un champ oublié au journal
    // serait un droit modifiable sans trace.
    HABILITATION: Prisma.HabilitationScalarFieldEnum,
    AGENCE: Prisma.AgenceScalarFieldEnum,
    CANDIDAT: Prisma.CandidatScalarFieldEnum,
    POSITIONNEMENT: Prisma.PositionnementScalarFieldEnum,
    DOCUMENT: Prisma.DocumentScalarFieldEnum,
    ENTRETIEN: Prisma.EntretienScalarFieldEnum,
    RAPPROCHEMENT: Prisma.RapprochementFinancierScalarFieldEnum,
    // Lot 10a : l'historique des objectifs EST le journal ; un champ oublié
    // y serait une cible changée sans trace.
    OBJECTIF: Prisma.ObjectifScalarFieldEnum,
    PARAMETRES_PILOTAGE: Prisma.ParametresPilotageScalarFieldEnum,
    // Lot « Objectifs : cohérence » : l'objectif annuel, ses versions et le
    // calendrier — un rythme ou un férié changé sans trace changerait le
    // variable de quelqu'un.
    OBJECTIF_ANNUEL: Prisma.ObjectifAnnuelScalarFieldEnum,
    OBJECTIF_RYTHME: Prisma.RythmeObjectifScalarFieldEnum,
    CALENDRIER: Prisma.CalendrierAnneeScalarFieldEnum,
    // Lot 10f : la trace ISO 9001 du point hebdo.
    POINT_HEBDO: Prisma.PointHebdoScalarFieldEnum,
    // Lot 10g : qui a créé, modifié, rendu public ou archivé un challenge.
    CHALLENGE: Prisma.ChallengeScalarFieldEnum,
    // Lot « Qualité ISO 9001 » : le registre est une preuve d'audit ; un champ
    // oublié serait une décision qualité prise sans trace.
    RECLAMATION: Prisma.ReclamationScalarFieldEnum,
    ACTION_QUALITE: Prisma.ActionQualiteScalarFieldEnum,
    POINT_SUIVI: Prisma.PointSuiviScalarFieldEnum,
    ENQUETE_SATISFACTION: Prisma.EnqueteSatisfactionScalarFieldEnum,
    PARAMETRES_QUALITE: Prisma.ParametresQualiteScalarFieldEnum,
    EVALUATION_PRESTATAIRE: Prisma.EvaluationPrestataireScalarFieldEnum,
    GRILLE_EVALUATION: Prisma.GrilleEvaluationScalarFieldEnum,
    BILAN_ANNUEL: Prisma.BilanAnnuelScalarFieldEnum,
    REPONSE_BILAN: Prisma.ReponseBilanScalarFieldEnum,
    ENTRETIEN_PARCOURS: Prisma.EntretienParcoursScalarFieldEnum,
    FORMATION: Prisma.FormationScalarFieldEnum,
    MODELE_BILAN: Prisma.ModeleBilanScalarFieldEnum,
    PIECE_DOSSIER_ISO: Prisma.PieceDossierIsoScalarFieldEnum,
    // Lot « Intelligence de compte » : le parcours passé d'un candidat, et
    // l'accord qu'il donne pour une prise de référence.
    EXPERIENCE: Prisma.ExperienceCandidatScalarFieldEnum,
  } as const;

  for (const [objet, champs] of Object.entries(CHAMPS_DU_SCHEMA)) {
    it(`${objet} : chaque champ du schéma figure dans CHAMPS_SUIVIS`, () => {
      const suivis = new Set(Object.keys(CHAMPS_SUIVIS[objet as keyof typeof CHAMPS_DU_SCHEMA]));
      const oublies = Object.values(champs).filter(
        (champ) => !TECHNIQUES.has(champ) && !suivis.has(champ),
      );

      // Un champ oublié ici serait modifiable sans laisser aucune trace.
      expect(oublies).toEqual([]);
    });
  }
});

describe("l'heure réelle ne se lit qu'aux points d'entrée des services", () => {
  /**
   * POURQUOI (défaut trouvé le 17/11/2026 à 10 h) : le résultat d'un appel
   * jugeait un rendez-vous « à venir » avec SON heure, puis le service des
   * échanges relisait l'horloge et le jugeait « réalisé ». En test, l'heure
   * était figée d'un côté et réelle de l'autre : le test a viré au rouge le
   * jour où l'heure réelle a dépassé celle du rendez-vous.
   *
   * LA RÈGLE : un service qui a besoin de l'heure la reçoit en paramètre —
   * `maintenant = new Date()` comme valeur par défaut, ou `options.maintenant
   * ?? new Date()` —, et la TRANSMET à ce qu'il appelle. Toute autre lecture
   * de l'horloge (`new Date()` sans argument, `Date.now()`) est comptée ici,
   * fichier par fichier, avec sa raison. Un nombre qui monte fait échouer le
   * test : on transmet l'heure, ou on ajoute la lecture ici en disant
   * pourquoi. Un nombre qui baisse aussi : la liste doit rester exacte.
   *
   * Trois raisons seulement sont admises :
   *   - HORODATAGE : l'instant d'un geste, consigné quand il a lieu
   *     (archiveLe, decideLe, optOutLe…) par une fonction que personne ne
   *     date ;
   *   - CHRONOMÈTRE : une durée, ou la fin d'une opération longue ;
   *   - POINT D'ENTRÉE : la fonction fixe l'heure de toute l'opération, une
   *     fois, et la transmet ensuite.
   */
  const HEURE_REELLE_PERMISE: Record<string, { nombre: number; raison: string }> = {
    "archivage.ts": { nombre: 1, raison: "HORODATAGE — archiveLe." },
    "baremes.ts": { nombre: 2, raison: "POINT D'ENTRÉE — le barème en vigueur aujourd'hui, pour deux lectures d'écran." },
    "besoins.ts": { nombre: 1, raison: "HORODATAGE — clotureLe d'un besoin perdu ou abandonné." },
    "candidats.ts": { nombre: 1, raison: "HORODATAGE — optOutLe à la création." },
    "challenges.ts": { nombre: 1, raison: "HORODATAGE — archiveLe." },
    "flunter-envoi.ts": {
      nombre: 1,
      raison: "CHRONOMÈTRE — un lot d'envoi à Flunter s'arrête après BUDGET_LOT_MS, bien sous la coupure d'Azure (14/12/2026).",
    },
    "flunter-sorties.ts": {
      nombre: 1,
      raison: "CHRONOMÈTRE — un passage de retraits Flunter s'arrête après son budget, bien sous la coupure d'Azure (lot « Listes par BM » 2).",
    },
    "connexions.ts": { nombre: 2, raison: "HORODATAGE — connecteLe, revoqueeLe d'une connexion Microsoft." },
    "contacts.ts": { nombre: 1, raison: "HORODATAGE — optOutLe à la création." },
    "demarrage.ts": {
      nombre: 1,
      raison: "HORODATAGE — decideLe d'un accord. (lireDemarrage reçoit l'heure en paramètre depuis le lot 11b.)",
    },
    "finance-synchro.ts": {
      nombre: 4,
      raison: "POINT D'ENTRÉE — synchroniserFinance fixe l'heure et la transmet ; CHRONOMÈTRE — finLe des trois issues.",
    },
    "habilitations.ts": { nombre: 1, raison: "HORODATAGE — archiveLe." },
    "ia.ts": { nombre: 4, raison: "CHRONOMÈTRE — durée des appels au service d’IA (dossier, profils, PTF et ordre de mission)." },
    "missions.ts": {
      nombre: 4,
      raison:
        "POINT D'ENTRÉE — annuler, terminer, redater posent les alertes de fin à l'heure du geste (modifier la reçoit en paramètre depuis les corrections terrain V1) ; HORODATAGE — accueilClientConfirmeLe.",
    },
    "origines-besoin.ts": { nombre: 1, raison: "HORODATAGE — archiveLe d'une origine ou d'une plateforme retirée." },
    "positionnements.ts": {
      nombre: 2,
      raison: "HORODATAGE — rtLe ; POINT D'ENTRÉE — changerEtapePositionnement (les correspondances reçoivent l'heure depuis le lot 19).",
    },
    "postes.ts": { nombre: 4, raison: "POINT D'ENTRÉE — le poste occupé aujourd'hui, pour trois lectures ; HORODATAGE — archiveLe." },
    "preparation.ts": { nombre: 1, raison: "POINT D'ENTRÉE — preparerRendezVous." },
    "rapprochements.ts": { nombre: 1, raison: "HORODATAGE — confirmeLe." },
    "sources-candidat.ts": { nombre: 1, raison: "HORODATAGE — archiveLe d'une source des candidats." },
    "referents-regions.ts": { nombre: 1, raison: "HORODATAGE — retireLe d'un référent de région retiré." },
    "recrutement.ts": { nombre: 1, raison: "POINT D'ENTRÉE — changerEtapeCandidat." },
    "utilisateurs.ts": { nombre: 2, raison: "HORODATAGE et CHRONOMÈTRE — derniereConnexionLe, au plus une écriture par intervalle." },
  };

  /** Les lectures de l'horloge d'un fichier, hors points d'injection. */
  function lecturesDeLHorloge(fichier: string): number {
    const code = codeSansCommentaires(fichier)
      .replace(/\/\/[^\n"'`]*$/gm, "")
      .replace(/\w+(\??:\s*[A-Za-z<>| ]+)?\s*=\s*new Date\(\)(?=\s*[,)])/g, "")
      .replace(/\?\?\s*new Date\(\)/g, "");
    return (code.match(/new Date\(\)|Date\.now\(\)/g) ?? []).length;
  }

  it("chaque lecture de l'heure réelle dans src/lib/services/ est déclarée, avec sa raison", () => {
    const constate: Record<string, number> = {};
    for (const fichier of fichiersSource(path.join("src", "lib", "services"))) {
      const nombre = lecturesDeLHorloge(fichier);
      if (nombre > 0) constate[path.basename(fichier)] = nombre;
    }
    const declare = Object.fromEntries(
      Object.entries(HEURE_REELLE_PERMISE).map(([fichier, { nombre }]) => [fichier, nombre]),
    );
    expect(constate).toEqual(declare);
  });

  it("le point d'injection reste permis, et une lecture dans le corps ne l'est pas", () => {
    const exemple = path.join("tests", "services", ".horloge-exemple.ts");
    writeFileSync(
      exemple,
      "export function a(x: number, maintenant = new Date()) { return maintenant; }\n" +
        "export function b(o: { maintenant?: Date }) { return o.maintenant ?? new Date(); }\n" +
        "export function c() { return new Date().getTime() + Date.now(); }\n",
    );
    try {
      expect(lecturesDeLHorloge(exemple)).toBe(2);
    } finally {
      rmSync(exemple);
    }
  });
});

describe("I5 — une lecture sensible par l'API laisse une trace, quelle que soit la porte", () => {
  it("aucune porte n'appelle une opération sans passer par `executerOperation`", () => {
    // Un appel direct à `operation.appeler` sauterait la trace : il ne doit
    // exister que dans le catalogue, qui l'enveloppe.
    const appelsDirects = [...BIBLIOTHEQUE, ...INTERFACE]
      .filter((fichier) => !fichier.endsWith(path.join("api", "catalogue.ts")))
      .filter((fichier) => /\boperation\.appeler\(/.test(codeSansCommentaires(fichier)))
      .map((fichier) => path.relative(".", fichier));
    expect(appelsDirects).toEqual([]);
  });

  it("l'export de l'explorateur écrit sa ligne avant de rendre le fichier", () => {
    // Lot 12 : la trace est écrite par le SERVICE, après le droit d'exporter,
    // avant de rendre les données ; la route ne passe que par lui.
    const route = codeSansCommentaires(path.join("src", "app", "pilotage", "explorateur", "export", "route.ts"));
    expect(route).toContain("await exporterExploration(");
    expect(route).not.toContain("explorerIndicateurs(");
    const service = codeSansCommentaires(path.join("src", "lib", "services", "explorateur.ts"));
    const corps = service.slice(service.indexOf("export async function exporterExploration("));
    expect(corps.indexOf("refusExport(contexte)")).toBeGreaterThan(-1);
    expect(corps.indexOf("refusExport(contexte)")).toBeLessThan(corps.indexOf("await tracerExportExplorateur("));
    expect(corps.indexOf("await tracerExportExplorateur(")).toBeLessThan(corps.lastIndexOf("return resultat;"));
  });

  it("lot 12 : chaque export réservé passe par la porte commune (droit, puis trace)", () => {
    for (const fichier of ["exports-listes.ts", "exports-analyses.ts"]) {
      const code = codeSansCommentaires(path.join("src", "lib", "services", fichier));
      const fonctions = code.split(/export async function /).slice(1);
      expect(fonctions.length).toBeGreaterThan(0);
      for (const fonction of fonctions) {
        const nom = fonction.slice(0, fonction.indexOf("("));
        // Le droit d'abord, la trace ensuite (autoriserExport l'écrit), et rien ne part sans elle.
        expect(fonction, `${fichier} › ${nom}`).toContain("refusExport(contexte)");
        expect(fonction, `${fichier} › ${nom}`).toContain("autoriserExport(");
        if (fonction.includes("return reussite(")) {
          expect(fonction.indexOf("autoriserExport("), `${fichier} › ${nom}`).toBeLessThan(fonction.lastIndexOf("return reussite("));
        }
      }
    }
  });
});

describe("règle 15 bis — le catalogue n'expose que des fonctions qui vérifient un droit", () => {
  const CATALOGUE = path.join("src", "lib", "api", "catalogue.ts");

  /**
   * Fonctions de service qui NE REÇOIVENT PAS de contexte, donc ne vérifient
   * aucun droit et n'appliquent aucun périmètre. Elles existent pour des
   * usages internes — un écran qui a déjà vérifié, un calcul partagé — et
   * les exposer brutes ouvrirait tout le CRM à qui possède un jeton.
   *
   * Le test est volontairement grossier : il cherche leur nom dans le
   * catalogue. Si l'une devient nécessaire à l'API, on l'enveloppe dans une
   * fonction qui vérifie le droit, on donne un autre nom à l'enveloppe, et ce
   * test reste vrai. Le relâcher serait prendre le problème à l'envers.
   */
  const SANS_CONTEXTE = [
    "consignerErreurServeur",
    "listerConsultants",
    "lireTableauRecrutement",
    "lireEtatRecrutement",
    "verifierPassage",
    "descendanceDe",
    "compterPortefeuille",
    "listerAgences",
    // Applique les rapprochements déjà confirmés à toutes les lignes de
    // miroir, sans vérifier aucun droit : c'est une mécanique interne de la
    // synchronisation, pas une opération qu'on offre à qui détient un jeton.
    "appliquerRapprochements",
    // Ouvre le premier accès d'une base qui n'a aucun utilisateur (lot 8).
    // Elle ne PEUT pas recevoir de contexte — il n'y a personne à qui demander
    // ses droits — et son autorisation est de détenir les clés de la base.
    // Derrière un jeton, elle fabriquerait des fondateurs à la demande.
    "ouvrirLePremierAcces",
    // L'initialisation de la production l'appelle, et vérifie avant les
    // données posées par les migrations. Même raison : derrière un jeton, elle
    // ouvrirait une base neuve à n'importe qui.
    "initialiserLaProduction",
    "verifierLesDonneesDeDepart",
    // Les deux fonctions qui ÉTABLISSENT une identité au lieu d'en consulter
    // une (mode « voir comme », lot 8) : elles servent à fabriquer un contexte,
    // donc n'en reçoivent pas. Exposées derrière un jeton, elles rendraient
    // l'habilitation de n'importe qui, et permettraient d'emprunter la sienne.
    "lireIdentite",
    "lireConsultationEnCours",
    // Compte ce qui désigne un utilisateur, partout dans la base : le
    // contrôle qui décide si une suppression est possible. Derrière un jeton,
    // il dirait qui a fait quoi sans aucun droit vérifié.
    "lireTraces",
  ];

  for (const fonction of SANS_CONTEXTE) {
    it(`${fonction} reste hors du catalogue`, () => {
      const contenu = readFileSync(CATALOGUE, "utf8");

      expect(contenu).not.toContain(`${fonction}(`);
    });
  }

  it("aucune suppression n'est exposée", () => {
    // Pendant du test de la règle 8, côté API : les données métier
    // s'archivent, et le catalogue ne doit offrir aucun autre chemin.
    const suppressions = occurrences(
      [CATALOGUE],
      /\.(delete|deleteMany)\(|supprimer[A-Z]/,
    );

    expect(suppressions).toEqual([]);
  });

  it("le catalogue n'écrit pas en base lui-même", () => {
    // Il aiguille, il ne fait rien d'autre. Une requête Prisma écrite ici
    // échapperait aux droits comme au journal.
    const requetes = occurrences([CATALOGUE], /\bdb\.\w+\./);

    expect(requetes).toEqual([]);
  });
});

describe("règle 23 — rien ne part vers un service d'IA par un chemin détourné", () => {
  const DOSSIER_IA = path.join("src", "lib", "ia");

  it("le SDK d'IA n'est importé que dans src/lib/ia/", () => {
    // Une seule porte, donc un seul endroit où vérifier que l'autorisation a
    // été donnée et que l'appel a laissé une trace. Un import ailleurs
    // rouvrirait un chemin que `services/ia.ts` ne verrait pas passer.
    const imports = occurrences(
      [...BIBLIOTHEQUE, ...INTERFACE],
      /from "@anthropic-ai\/sdk/,
    ).filter((ligne) => !ligne.startsWith(DOSSIER_IA));

    expect(imports).toEqual([]);
  });

  it("un CV se lit sur place : la lecture ne parle ni à l'IA ni au réseau (lot 10e)", () => {
    // Un CV porte l'identité et le parcours d'une personne qui n'a encore rien
    // accepté. La lecture, et le service qui l'appelle, n'ont aucun chemin
    // vers un service d'IA ni vers l'extérieur : ni import, ni appel réseau.
    const lecture = [
      ...fichiersSource(path.join("src", "lib", "cv")),
      path.join("src", "lib", "services", "sourcing.ts"),
      // Lot « Pré-remplissage » : la même lecture, pour un candidat ou un contact.
      path.join("src", "lib", "services", "pre-remplissage.ts"),
      // Lot « Aide à l'appel » : des faits du CRM seulement, aucune IA, aucun réseau.
      path.join("src", "lib", "aide-appel.ts"),
      path.join("src", "lib", "services", "aide-appel.ts"),
      // Lot « Dossier de compétences » : le CV mis en forme sans IA.
      path.join("src", "lib", "dossier-competences.ts"),
      path.join("src", "lib", "services", "dossier-competences.ts"),
    ];
    const sorties = lecture.flatMap((fichier) =>
      codeSansCommentaires(fichier)
        .split("\n")
        .filter((ligne) => /@\/lib\/ia|@\/lib\/services\/ia|@\/lib\/graph|@anthropic-ai|\bfetch\(|https?:\/\/[\w-]+\./.test(ligne))
        .map((ligne) => `${fichier} ${ligne.trim()}`),
    );

    expect(lecture.length).toBeGreaterThan(2);
    expect(sorties).toEqual([]);
  });

  it("l'adaptateur par défaut refuse, et il est le défaut", () => {
    // Le test lit le code plutôt que d'appeler la fabrique : c'est la valeur
    // écrite dans le fichier qui décide, et une inversion de cette condition
    // ferait partir des données sans que rien ne proteste.
    const fabrique = codeSansCommentaires(path.join(DOSSIER_IA, "extraction.ts"));

    expect(fabrique).toContain('process.env.IA_FOURNISSEUR === "claude"');
    expect(fabrique).toContain("serviceIaAucun");
  });

  it("aucun appel d'IA ne contourne le journal des appels", () => {
    // `services/ia.ts` est le seul à appeler un adaptateur : c'est lui qui
    // écrit dans `appels_ia`. Un appel direct à `serviceIa()` ailleurs
    // n'y laisserait aucune trace.
    const appels = occurrences([...BIBLIOTHEQUE, ...INTERFACE], /\bserviceIa\(\)/).filter(
      (ligne) =>
        !ligne.startsWith(DOSSIER_IA) &&
        !ligne.startsWith(path.join("src", "lib", "services", "ia.ts")),
    );

    expect(appels).toEqual([]);
  });

  it("aucune écriture métier ne contourne les services ordinaires", () => {
    // Ce que Claude propose passe par les services ordinaires : leurs
    // validations, leurs droits, leur journal. Un `db.besoin.create` écrit
    // dans le service d'IA lui donnerait un chemin d'écriture à lui. (Lot 0
    // bis : l'analyse de réunion, qui vivait dans `reunions.ts`, est
    // supprimée ; le service d'IA reste la seule porte.)
    const ecritures = occurrences(
      [path.join("src", "lib", "services", "ia.ts")],
      /db\.(activite|besoin|tache|contact|compte)\.(create|update|upsert)/,
    );

    expect(ecritures).toEqual([]);
  });

  it("la transcription n'a de colonne que pour un appel Flunter, et l'audio aucune", () => {
    // Une réunion Teams : la transcription est lue chez Microsoft, envoyée au
    // service d'IA, et jetée — aucune colonne pour « garder la source ».
    // 15/12/2026, DÉCISION DE LOUIS (règle 25) : la transcription d'un appel
    // FLUNTER et son résumé sont gardés sur l'échange (`transcriptFlunter`,
    // `resumeTranscriptFlunter`), vidés à l'anonymisation, rendus par l'export
    // RGPD, jamais envoyés à Claude. Ce sont les deux SEULES colonnes permises.
    // L'AUDIO (enregistrement, message de messagerie) n'en a aucune, nulle part.
    const PERMISES = new Set(["graphTranscriptionId", "transcriptFlunter", "resumeTranscriptFlunter"]);
    const tousLesChamps = Object.entries(Prisma)
      .filter(([nom, valeur]) => nom.endsWith("ScalarFieldEnum") && valeur && typeof valeur === "object")
      .flatMap(([nom, valeur]) => Object.values(valeur as Record<string, string>).map((champ) => `${nom}.${champ}`));
    expect(tousLesChamps.length).toBeGreaterThan(100);

    const transcriptions = tousLesChamps.filter((c) => /transcript/i.test(c.split(".")[1]) && !PERMISES.has(c.split(".")[1]));
    expect(transcriptions).toEqual([]);
    const audio = tousLesChamps.filter((c) => /recording|voiceMail|enregistrementAudio|messagerieVocale/i.test(c.split(".")[1]));
    expect(audio).toEqual([]);
    // Les deux colonnes permises sont bien sur l'échange, et seulement là.
    expect(tousLesChamps.filter((c) => /TranscriptFlunter|transcriptFlunter/.test(c))).toEqual([
      "ActiviteScalarFieldEnum.transcriptFlunter",
      "ActiviteScalarFieldEnum.resumeTranscriptFlunter",
    ]);
  });
});

describe("règle 25 — l'extérieur passe par une seule porte, et ne remonte qu'une fois", () => {
  const DOSSIERS_AUTORISES = [
    path.join("src", "lib", "graph"),
    // Le stockage SharePoint du lot 4 appelle Graph lui aussi, et il est
    // antérieur : même discipline, un seul dossier qui sait appeler.
    path.join("src", "lib", "documents"),
  ];

  it("Microsoft Graph n'est appelé que depuis src/lib/graph/ et src/lib/documents/", () => {
    // Ailleurs, un appel échapperait au jeton délégué, à son chiffrement et à
    // la traduction des refus de Graph en phrases utiles.
    const appels = occurrences(
      [...BIBLIOTHEQUE, ...INTERFACE],
      /graph\.microsoft\.com/,
    ).filter((ligne) => !DOSSIERS_AUTORISES.some((dossier) => ligne.startsWith(dossier)));

    expect(appels).toEqual([]);
  });

  it("une clé de source externe est UNIQUE en base, partout où elle existe", () => {
    // C'est elle qui rend une remontée idempotente, et l'unicité doit être
    // une garantie de la BASE : « À faire » rempli de doublons ne se répare
    // pas, il se vide.
    const schema = readFileSync(path.join("prisma", "schema.prisma"), "utf8");
    const declarations = schema
      .split("\n")
      .filter((ligne) => /^\s*sourceExterneId\s/.test(ligne));

    expect(declarations.length).toBeGreaterThan(0);
    for (const ligne of declarations) {
      expect(ligne).toContain("@unique");
    }
  });

  it("aucun jeton Microsoft n'a de colonne où dormir en clair", () => {
    // Un jeton de rafraîchissement vaut un mot de passe : il rouvre l'accès à
    // une boîte mail sans rien redemander (règle 12). Le nom de la colonne
    // porte la contrainte — une sauvegarde de base égarée ne doit pas être
    // une sauvegarde des boîtes mail de l'équipe.
    const champs = Object.values(Prisma.ConnexionMicrosoftScalarFieldEnum) as string[];
    const enClair = champs.filter(
      (champ) => /jeton/i.test(champ) && !/chiffre/i.test(champ),
    );

    expect(enClair).toEqual([]);
  });

  it("le chiffrement des jetons est le seul chemin d'écriture", () => {
    // Le service des connexions écrit `jetonChiffre` : la valeur qu'il y met
    // vient toujours de `chiffrer()`. Un jour où quelqu'un y écrirait la
    // valeur brute, cette ligne le dirait.
    const service = codeSansCommentaires(
      path.join("src", "lib", "services", "connexions.ts"),
    );
    const ecritures = service.match(/jetonChiffre:\s*[^,\n]+/g) ?? [];

    // Deux écritures légitimes, et deux seulement : chiffrer la valeur, ou
    // l'effacer — c'est ce que fait la révocation.
    const enClair = ecritures.filter(
      (ecriture) => !ecriture.includes("chiffrer(") && !/jetonChiffre:\s*""/.test(ecriture),
    );

    expect(ecritures.length).toBeGreaterThan(0);
    expect(enClair).toEqual([]);
  });
});

describe("règle 26 — vers les outils financiers, on ne fait que lire", () => {
  const DOSSIER_FINANCE = path.join("src", "lib", "finance");

  it("aucun connecteur n'émet d'écriture", () => {
    // Le CRM lit Payfit et Qonto, il ne leur écrit jamais (principe 9 de la
    // vision). Deux vérités sur un même montant, et c'est la comptabilité qui
    // tranche contre nous — une correction se fait dans l'outil source.
    const ecritures = occurrences(
      fichiersSource(DOSSIER_FINANCE),
      /method:\s*["'](POST|PUT|PATCH|DELETE)["']/i,
    );

    expect(ecritures).toEqual([]);
  });

  it("aucun connecteur ne touche à la base", () => {
    // Un connecteur transporte, il n'enregistre pas : l'écriture des tables
    // miroir appartient au service de synchronisation, qui vérifie un droit
    // et garde la trace de ce qui est entré (règles 7 et 15).
    const requetes = occurrences(fichiersSource(DOSSIER_FINANCE), /\bdb\.\w+\./);

    expect(requetes).toEqual([]);
  });

  it("l'adaptateur qui refuse est le défaut, et il l'est dans le code", () => {
    // Même garde-fou que pour le service d'IA (règle 23) : c'est la valeur
    // écrite dans le fichier qui décide. Une inversion de cette condition
    // ferait afficher un chiffre d'affaires de zéro euro au lieu de dire
    // qu'on ne sait pas — et un zéro, dans un tableau de bord, on le croit.
    const fabrique = codeSansCommentaires(path.join(DOSSIER_FINANCE, "source.ts"));

    expect(fabrique).toContain("process.env.FINANCE_PAIE");
    expect(fabrique).toContain("process.env.FINANCE_FACTURATION");
    expect(fabrique).toContain("sourcePaieAucune");
    expect(fabrique).toContain("sourceFacturationAucune");
  });
});

describe("règle 26 bis — les tables miroir ne se modifient ni ne se suppriment", () => {
  /** Les modèles Prisma qui copient ce qu'un outil extérieur sait. */
  const MIROIRS = [
    "craMensuel",
    "coutConsultant",
    "factureClient",
    "ligneFactureClient",
    "paiement",
  ] as const;

  it("rien dans l'application ne supprime une ligne de miroir", () => {
    // Une facture retirée chez le fournisseur est marquée `absenteDepuisLe`,
    // jamais supprimée : effacer la ligne ferait changer un chiffre d'affaires
    // passé sans que rien ne l'explique. Seul `npm run db:vider`, outil
    // d'administration hors de `src/`, les efface.
    const motif = new RegExp(`\\.(${MIROIRS.join("|")})\\.(delete|deleteMany)\\(`);
    const suppressions = occurrences([...BIBLIOTHEQUE, ...INTERFACE], motif);

    expect(suppressions).toEqual([]);
  });

  it("aucune page ne lit un miroir financier en base", () => {
    // Même raison que pour les objets cloisonnés (règle 17) : une facture
    // porte du chiffre d'affaires, et le périmètre comme le masque du coût
    // employeur vivent dans les services. Au lot 6, l'API et le serveur MCP
    // n'ont pas d'écran — un filtre posé dans une page ne vaudrait que pour
    // cette page.
    const motif = new RegExp(
      `\\bdb\\.(${[...MIROIRS, "rapprochementFinancier", "synchroFinanciere"].join("|")})\\.`,
    );
    const lectures = occurrences(INTERFACE, motif);

    expect(lectures).toEqual([]);
  });

  it("une facture et une ligne peuvent être écartées sans être effacées", () => {
    // La colonne porte la règle : sans elle, la seule façon de retirer une
    // facture supprimée chez le fournisseur serait de la supprimer ici aussi.
    expect(Object.values(Prisma.FactureClientScalarFieldEnum)).toContain("absenteDepuisLe");
    expect(Object.values(Prisma.LigneFactureClientScalarFieldEnum)).toContain(
      "absenteDepuisLe",
    );
  });

  it("aucun miroir n'est archivable ni journalisé", () => {
    // Ce sont des copies : on ne range pas une copie, on la resynchronise. Et
    // les journaliser remplirait l'historique du bruit d'une synchronisation
    // — « jours travaillés : 20 → 20,5 », écrit par personne.
    const champs = [
      ...Object.values(Prisma.CraMensuelScalarFieldEnum),
      ...Object.values(Prisma.CoutConsultantScalarFieldEnum),
      ...Object.values(Prisma.FactureClientScalarFieldEnum),
      ...Object.values(Prisma.LigneFactureClientScalarFieldEnum),
      ...Object.values(Prisma.PaiementScalarFieldEnum),
    ] as string[];

    expect(champs.filter((champ) => champ.startsWith("archive"))).toEqual([]);
    expect(Object.keys(CHAMPS_SUIVIS)).not.toContain("FACTURE");
  });
});

describe("règle 21 bis — un chiffre financier ne se calcule qu'à un endroit", () => {
  it("aucune page n'importe les calculs financiers", () => {
    // `src/lib/finance.ts` est appelé par `services/pilotage.ts`, et par lui
    // seul. Une page qui l'importerait referait un total — et trois écrans qui
    // recalculent leur CA finissent par en afficher trois différents. Les
    // écrans reçoivent des nombres déjà calculés.
    //
    // À ne pas confondre avec `@/lib/finance/…`, le dossier des connecteurs :
    // une page a le droit d'y lire un libellé de motif de rapprochement.
    const imports = occurrences(INTERFACE, /from "@\/lib\/finance"/);

    expect(imports).toEqual([]);
  });

  it("les chiffres financiers sortent du service de pilotage", () => {
    // Pendant positif du test précédent : la fonction existe, au seul endroit
    // qui ait le droit de l'exposer.
    const pilotage = codeSansCommentaires(
      path.join("src", "lib", "services", "pilotage.ts"),
    );

    expect(pilotage).toContain("lireChiffresFinanciers");
    // Et elle masque ce qui est réservé (règle 19).
    expect(pilotage).toContain("peutVoirCouts");
  });
});

describe("règle 27 — un montant est un entier de centimes", () => {
  it("aucune colonne financière n'est flottante", () => {
    // `Float` et `Decimal` sont les deux façons de contourner la règle sans
    // s'en apercevoir. Les noms des colonnes portent déjà la contrainte
    // (`…Centimes`, `…Centiemes`) ; ce test vérifie le type sous le nom.
    const schema = readFileSync(path.join("prisma", "schema.prisma"), "utf8");
    const tablesFinancieres = schema.slice(schema.indexOf("model CraMensuel"));
    const flottants = tablesFinancieres
      .split("\n")
      .filter((ligne) => /^\s+\w+\s+(Float|Decimal)\b/.test(ligne));

    expect(flottants).toEqual([]);
  });

  it("aucun flottant ne traverse la couche financière", () => {
    // Un chiffre que l'on additionne mille fois ne doit pas dépendre d'un
    // arrondi binaire : 0,1 + 0,2 ne fait pas 0,3 en flottant. Les noms
    // portent la contrainte — `…Centimes`, `…Centiemes` — et un `parseFloat`
    // ou un `Float` de schéma la contournerait en silence.
    const flottants = occurrences(
      fichiersSource(path.join("src", "lib", "finance")),
      /\bparseFloat\(|\bNumber\.parseFloat\(/,
    );

    expect(flottants).toEqual([]);
  });
});

describe("lot 7 — un export déposé a une porte dans l'interface", () => {
  const ACTION_DEPOT = path.join(
    "src",
    "app",
    "pilotage",
    "synchronisations",
    "actions.ts",
  );

  it("un écran passe bien un fichier à la synchronisation financière", () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR. `synchroniserFinance` accepte
    // un troisième argument — un export en octets — qui n'avait aucun appelant
    // hors des tests : les lecteurs de `src/lib/finance/fichier-*.ts` étaient
    // écrits, testés, et inatteignables depuis l'application. Seul le jeu de
    // démonstration remplissait les miroirs.
    //
    // Or le mode « fichier » n'est pas un pis-aller : c'est le SEUL chemin
    // pour la paie, Payfit n'acceptant plus de nouvelles demandes
    // d'intégration par API. La suite verte disait que le code faisait ce
    // qu'on lui avait demandé ; elle ne disait pas qu'un humain pouvait s'en
    // servir.
    const action = codeSansCommentaires(ACTION_DEPOT);

    expect(action).toContain("synchroniserFinance");
    expect(action).toMatch(/contenu:\s*await\s+fichier\.arrayBuffer\(\)/);
  });

  it("le fichier arrive en octets, jamais en chemin", () => {
    // Règle 26 : un chemin accepté de l'appelant serait une lecture
    // arbitraire du disque. Le nom du fichier déposé ne sert qu'à contrôler
    // l'extension — c'est le service qui reconstruit le chemin depuis
    // l'identifiant de la synchronisation, de sorte qu'un « ../ » glissé dans
    // un nom reste sans effet.
    const action = codeSansCommentaires(ACTION_DEPOT);

    expect(action).not.toMatch(/node:fs|readFile|process\.cwd/);
  });
});

describe("transverse — l'application tient sur un téléphone", () => {
  // CE QUE CES TESTS GARDENT. Les 240 px de la navigation ne laissaient que
  // 135 px au contenu sur un écran de 375 : le titre s'affichait « À fa… » et
  // les phrases se coupaient à un mot par ligne. Rien ne le signalait, parce
  // que rien ne débordait — et `test:ecrans` ne mesure qu'une seule largeur.
  // Ces trois assertions tiennent donc les trois décisions qui, retirées,
  // ramèneraient l'écran de téléphone à son état d'avant sans bruit.
  const navigation = () =>
    codeSansCommentaires(path.join("src", "components", "layout", "navigation.tsx"));

  /**
   * Les listes qu'on consulte en déplacement, et elles seules. Depuis le lot
   * 10h, les contacts et « Mes RT » sont des affichages d'une autre page : on
   * nomme le FICHIER qui porte le tableau.
   */
  const LISTES_PRINCIPALES = [
    "comptes/page.tsx",
    "comptes/liste-contacts.tsx",
    "candidats/page.tsx",
    "missions/page.tsx",
    "besoins/mes-rt.tsx",
    "consultants/page.tsx",
  ];

  it("la barre latérale sort du flux sous `lg`, et le reprend au-dessus", () => {
    const code = navigation();

    expect(code).toContain("-translate-x-full");
    expect(code).toContain("lg:static");
    expect(code).toContain('aria-label="Ouvrir le menu"');
  });

  it("le contenu dégage la barre haute, qui est fixe", () => {
    // La barre est fixe pour rester atteignable après un défilement ; sans le
    // dégagement, elle recouvrirait le titre de chaque écran.
    const layout = codeSansCommentaires(path.join("src", "app", "layout.tsx"));

    expect(layout).toContain("pt-14");
    expect(layout).toContain("lg:pt-0");
  });

  it("les listes principales s'empilent en cartes sous `sm`", () => {
    // Un tableau de comptes fait 1 028 px : sur un téléphone, il défile
    // latéralement et l'on lit une colonne à la fois, sans jamais voir la
    // ligne entière. En cartes, chaque ligne devient un bloc — à condition
    // que chaque cellule porte le nom de sa colonne, sans quoi on empile des
    // valeurs anonymes.
    for (const ecran of LISTES_PRINCIPALES) {
      const code = codeSansCommentaires(path.join("src", "app", ecran));

      expect(code, ecran).toContain("<Tableau enCartes");
      expect(code, ecran).toContain('libelle="');
    }
  });

  it("le mécanisme des cartes ne vit qu'à un endroit", () => {
    // Tout tient dans `tableau.tsx`, par des sélecteurs de descendance : un
    // écran qui refabriquerait ses propres règles `max-sm:` finirait par
    // diverger du voisin, et l'on ne saurait plus où corriger.
    const tableau = codeSansCommentaires(path.join("src", "components", "ui", "tableau.tsx"));
    expect(tableau).toContain("[&_tr]:max-sm:block");

    for (const ecran of LISTES_PRINCIPALES) {
      const code = codeSansCommentaires(path.join("src", "app", ecran));
      expect(code, ecran).not.toContain("max-sm:");
    }
  });

  it("les cibles grandissent sur un pointeur grossier", () => {
    // `pointer-coarse` et non une largeur d'écran : une tablette de 1 280 px
    // se touche, et une fenêtre étroite sur un portable se clique.
    const primitives = codeSansCommentaires(
      path.join("src", "components", "ui", "primitives.tsx"),
    );

    // CHAQUE ENDROIT, et non « le mot apparaît quelque part » : une première
    // version de ce test cherchait `pointer-coarse:h-11` dans le fichier, et
    // restait verte quand deux des trois tailles sur trois le perdaient.
    expect(primitives).toContain('sm: "h-8 pointer-coarse:h-10');
    expect(primitives).toContain('md: "h-9 pointer-coarse:h-11');
    // DEUX FOIS 36 px qui deviennent 44 : le bouton moyen et le champ de
    // saisie. Un champ se vise au pouce autant qu'un bouton, et c'est là qu'on
    // tape. La troisième cible était le menu déroulant ; depuis le lot 9a elle
    // vit dans la liste à choix, qui a remplacé le `<select>` (voir juste
    // après) — en MINIMUM et non en hauteur fixe, parce qu'une liste à choix
    // multiple grandit avec ses étiquettes.
    expect(primitives.match(/h-9 pointer-coarse:h-11/g)).toHaveLength(2);

    const listeChoix = codeSansCommentaires(
      path.join("src", "components", "ui", "liste-choix.tsx"),
    );
    // Le bouton de la liste, et chacune de ses lignes : choisir au pouce dans
    // un menu de 32 px de haut, c'est se tromper de ligne.
    expect(listeChoix.match(/min-h-9 pointer-coarse:min-h-11/g)).toHaveLength(2);
  });
});

describe("lot 2 — une tâche peut être posée depuis l'interface", () => {
  it("l'écran « À faire » appelle bien `creerTache`", () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR, et c'est le quatrième du
    // genre. L'action serveur `creerTache` existait sans aucun appelant :
    // « À faire » était une liste qu'on lisait et qu'on cochait, mais où l'on
    // ne pouvait rien ajouter. Les tâches n'y arrivaient que des alertes de
    // fin de mission, de la prochaine action d'un échange, ou de l'API — et
    // ce qu'on a en tête en ouvrant l'écran du matin n'avait nulle part où
    // aller.
    const formulaire = codeSansCommentaires(
      path.join("src", "app", "taches", "nouvelle-tache.tsx"),
    );
    const page = codeSansCommentaires(path.join("src", "app", "taches", "page.tsx"));

    expect(formulaire).toContain("creerTache");
    // Une action serveur qu'aucun écran n'affiche ne vaut pas mieux qu'une
    // fonction de service sans action.
    expect(page).toContain("<NouvelleTache");
  });

  it("l'échéance se saisit avec son heure", () => {
    // `schemaTache` relit l'échéance par un `new Date(valeur)` nu. Une date
    // seule — « 2026-11-10 » — y est comprise à l'heure de Greenwich : la
    // tâche s'afficherait due à 1 h du matin, et serait « en retard » une
    // minute plus tard. Avec l'heure, la chaîne est relue en heure locale.
    // C'est le même choix que la prochaine action d'un échange ; les tâches
    // posées par l'API, elles, portent encore la marque du contraire.
    const formulaire = codeSansCommentaires(
      path.join("src", "app", "taches", "nouvelle-tache.tsx"),
    );

    expect(formulaire).toContain('type="datetime-local"');
  });

  it("la liste corrige une tâche sans la remplacer", () => {
    // `modifierTache` remplace la fiche entière : employée depuis cette liste,
    // elle détacherait la tâche de son contact et de la personne assignée, que
    // les sept écrans concernés ne chargent pas tous. La liste appelle donc
    // `corrigerTache`, dont la charge ne contient pas ces champs.
    const liste = codeSansCommentaires(
      path.join("src", "components", "activite", "liste-taches.tsx"),
    );

    expect(liste).toContain("corrigerTache");
    expect(liste).not.toContain("modifierTache");
  });
});

describe("lot 6 — l'identité locale ne se fabrique qu'à un endroit", () => {
  it("les deux portes passent par `oidLocal`, et personne ne la réécrit", () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR. En développement, deux portes
    // nomment la même personne : le menu « Vous êtes » et le jeton d'API. Elles
    // fabriquaient chacune leur identifiant — `local-<identifiant de fiche>`
    // d'un côté, `local-<adresse>` de l'autre. Chaque alternance réécrivait
    // `entraOid` et journalisait un changement d'identité que personne n'avait
    // fait. EN LIGNE le défaut n'existe pas, Entra ID donnant le même
    // identifiant aux deux : c'est donc un écart que seul le développement
    // montre, et que seul un test mécanique empêche de rouvrir.
    const menu = codeSansCommentaires(path.join("src", "app", "utilisateur", "actions.ts"));
    const jeton = codeSansCommentaires(path.join("src", "lib", "api", "jeton.ts"));

    expect(menu).toContain("oidLocal(");
    expect(jeton).toContain("oidLocal(");

    // L'ASSERTION QUI COMPTE VRAIMENT : plus personne ne compose un
    // identifiant local à la main. Appeler `oidLocal` ET garder son propre
    // gabarit à côté laisserait le défaut entier.
    for (const code of [menu, jeton]) {
      expect(code).not.toMatch(/`local-\$\{/);
    }
  });
});

describe("lot 5 — un avenant peut être signé depuis l'interface", () => {
  it("un écran appelle bien les trois fonctions d'avenant", () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR, et il était silencieux lui
    // aussi. `modifierRenouvellement`, `archiverRenouvellement` et
    // `restaurerRenouvellement` existaient sans AUCUN appelant hors des
    // tests : la liste des avenants de la fiche mission était en lecture
    // seule. Un avenant saisi « non signé » le restait donc pour toujours, et
    // comme seul un avenant SIGNÉ repousse l'échéance (`finQuiFaitFoi`), la
    // mission n'enregistrait jamais son renouvellement.
    const action = codeSansCommentaires(path.join("src", "app", "missions", "actions.ts"));

    for (const service of [
      "modifierRenouvellement",
      "archiverRenouvellement",
      "restaurerRenouvellement",
    ]) {
      // L'ASSERTION PORTE SUR L'APPEL : le nom seul figure déjà dans l'import.
      expect(action).toContain(`${service}(`);
    }

    // Une action serveur qu'aucun écran n'appelle ne vaut pas mieux qu'une
    // fonction de service sans action : c'est exactement de cette façon que
    // le trou précédent était passé inaperçu.
    const fiche = codeSansCommentaires(
      path.join("src", "app", "missions", "[id]", "page.tsx"),
    );
    expect(fiche).toContain("<AvenantsMission");
  });

  it("corriger un avenant redate les alertes de fin", () => {
    // La signature après coup déplace la fin qui fait foi exactement comme la
    // création d'un avenant. Sans ce recalcul, la fiche afficherait la
    // nouvelle échéance pendant que « À faire » annoncerait l'ancienne.
    const service = codeSansCommentaires(path.join("src", "lib", "services", "missions.ts"));
    const debut = service.indexOf("export async function modifierRenouvellement(");
    expect(debut).toBeGreaterThan(-1);
    const corps = service.slice(debut, service.indexOf("export ", debut + 10));

    expect(corps).toContain("redaterLesAlertesDeFin");
  });
});

describe("lot 5 — l'ordre de mission a une porte dans l'interface", () => {
  it("un écran attache bien un document à une MISSION", () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR, et il était silencieux.
    // `manquesPourLeDPlus` exige un ORDRE_MISSION portant le `missionId`.
    // `deposerDocument` sait poser ce lien — il vérifie même que la mission
    // concerne le bon consultant — mais AUCUN écran ne le lui demandait : le
    // formulaire de la fiche candidat n'envoie qu'un `candidatId`.
    //
    // Pire, la fiche mission renvoyait l'utilisateur « déposer l'ordre de
    // mission depuis la fiche du consultant », où le dépôt ne pouvait PAS
    // satisfaire le contrôle. Le D+ était donc inatteignable, et avec lui tout
    // le cycle de vie : « en cours », les trois alertes de fin, la clôture.
    //
    // Les tests de service ne pouvaient rien dire : ils appellent
    // `joindreDocument(candidat.id, "ORDRE_MISSION", mission.id)` et passent
    // le `missionId` directement, ce qu'aucun écran ne savait faire.
    const action = codeSansCommentaires(path.join("src", "app", "missions", "actions.ts"));

    // L'ASSERTION PORTE SUR L'APPEL, pas sur la présence du mot : `missionId`
    // figure aussi comme paramètre de la fonction et dans le rafraîchissement.
    // Une première version de ce test cherchait le mot n'importe où dans le
    // fichier — elle restait verte quand on retirait l'argument, c'est-à-dire
    // exactement quand le défaut revenait.
    expect(action).toMatch(/deposerDocument\w*\(\s*\{[^}]*missionId/);
  });
});

describe("règle 64 — un état vide dit quoi faire", () => {
  it("chaque <EtatVide> offre un bouton, ou déclare qu'il n'y a rien à faire", () => {
    /**
     * Décision de Louis du 08/12/2026 : un écran vide dit quoi faire et offre
     * le gros bouton qui le fait (`action`, un `ActionEtatVide`). Quand il n'y
     * a vraiment rien à faire — une bonne nouvelle, un écran réservé —,
     * `rienAFaire` le dit dans le code. Un nouvel état vide qui n'a ni l'un ni
     * l'autre est un oubli : ce test le nomme.
     *
     * Le bloc d'un `<EtatVide` se lit jusqu'à sa fermeture `/>` hors des
     * accolades : une action est elle-même du JSX qui contient des `/>`.
     */
    const blocs = (code: string): string[] =>
      [...code.matchAll(/<EtatVide\b/g)].map((debut) => {
        let profondeur = 0;
        for (let i = debut.index; i < code.length; i++) {
          if (code[i] === "{") profondeur++;
          else if (code[i] === "}") profondeur--;
          else if (profondeur === 0 && code.startsWith("/>", i)) return code.slice(debut.index, i + 2);
        }
        return code.slice(debut.index);
      });
    const sansConsigne = INTERFACE.filter((fichier) => !fichier.endsWith("primitives.tsx")).flatMap((fichier) =>
      blocs(codeSansCommentaires(fichier))
        .filter((bloc) => !/\baction=|\brienAFaire\b/.test(bloc))
        .map((bloc) => `${path.relative(".", fichier)} : ${bloc.slice(0, 80)}`),
    );
    expect(sansConsigne).toEqual([]);
  });
});

describe("lot 9a — une seule liste à choix, et aucune liste native", () => {
  it("aucun écran ne repose un <select> du navigateur", () => {
    /**
     * CE QUE CE TEST EMPÊCHE DE REVENIR. Le `<select>` natif ne montre pas ce
     * qu'on a choisi sans se dérouler, et sa version multiple affiche deux
     * lignes et demie d'une liste de quinze : le reste se devine en faisant
     * défiler. Le lot 9a les a tous remplacés par `ListeChoix`, qui pose les
     * choix en étiquettes lisibles.
     *
     * Rien n'empêcherait d'en écrire un nouveau — c'est une balise de dix
     * caractères, et c'est le réflexe de n'importe qui. D'où ce test, qui est
     * la seule façon de tenir la règle sans y penser.
     *
     * Volontairement grossier : il cherche `<select` et `<optgroup` dans le
     * code de l'interface, commentaires retirés. Un commentaire qui en parle
     * (il y en a) ne le fait donc pas échouer.
     */
    const natives = INTERFACE.flatMap((fichier) => {
      const code = codeSansCommentaires(fichier);
      return /<select\b|<optgroup\b/.test(code) ? [path.relative(".", fichier)] : [];
    });

    expect(natives).toEqual([]);
  });

  it("un menu flottant s'ouvre dans le portail partagé, jamais en absolute dans son conteneur", () => {
    /**
     * LE DÉFAUT DU 13/11/2026. Les listes à choix de l'en-tête de page
     * s'ouvraient en `absolute` dans un conteneur `overflow-hidden` (celui du
     * motif de fond) : elles étaient rognées, sans la moindre erreur. Le
     * remède est un seul composant, `Flottant`, qui rend le panneau dans
     * `<body>` et le place d'après son bouton.
     *
     * Deux signes, volontairement grossiers :
     *   · un panneau posé SOUS ou SUR son bouton (`top-full`, `bottom-full`)
     *     est un menu flottant écrit à la main ;
     *   · `createPortal` n'existe qu'à un endroit — un second portail serait
     *     un second positionnement, qui finirait par ne plus se comporter
     *     pareil (la pile des panneaux imbriqués, Échap, le clic ailleurs).
     */
    const fautifs = INTERFACE.flatMap((fichier) => {
      const code = codeSansCommentaires(fichier);
      const enAbsolu = /\b(top-full|bottom-full)\b/.test(code);
      const portail = /createPortal/.test(code) && !fichier.endsWith(path.join("ui", "flottant.tsx"));
      return enAbsolu || portail ? [path.relative(".", fichier)] : [];
    });

    expect(fautifs).toEqual([]);
  });

  it("la liste à choix écrit bien un champ caché, sinon aucun formulaire n'enverrait rien", () => {
    // `ListeChoix` n'est pas un `<select>` : c'est un conteneur
    // `role="combobox"`. Ce qui fait qu'un formulaire continue de fonctionner,
    // c'est le champ CACHÉ qui porte chaque valeur retenue. Sans lui, tous les
    // formulaires du CRM enverraient leurs listes vides — une panne générale
    // et parfaitement silencieuse, qu'aucun typecheck ne verrait.
    const composant = codeSansCommentaires(
      path.join("src", "components", "ui", "liste-choix.tsx"),
    );

    expect(composant).toMatch(/type="hidden"[\s\S]{0,80}name=\{name\}/);
    // Et le motif ARIA, qui est tout ce qu'un lecteur d'écran a pour
    // comprendre que ce div est une liste de choix.
    for (const attribut of [
      'role="combobox"',
      'role="listbox"',
      'role="option"',
      "aria-expanded",
      "aria-activedescendant",
      "aria-selected",
    ]) {
      expect(composant).toContain(attribut);
    }
  });
});

describe("lot 9a — « Vous êtes » est redevenu un outil, et rien d'autre", () => {
  it("il est impossible en ligne, et le garde-fou est dans l'action", () => {
    /**
     * LE SEUL ENDROIT QUI PEUT LE DIRE. `authentificationLocale()` lit la
     * variable posée par l'infrastructure (`infra/main.bicep`) : en ligne,
     * l'identité vient d'Entra ID après MFA, et fabriquer soi-même l'en-tête
     * reviendrait à se déclarer n'importe qui.
     *
     * Le test porte sur l'ACTION et non sur l'écran : cacher un menu ne
     * protège rien, une action de formulaire est une simple requête POST.
     */
    const action = codeSansCommentaires(
      path.join("src", "app", "utilisateur", "actions.ts"),
    );

    expect(action).toContain("authentificationLocale()");
    // Les deux actions qui fabriquent ou effacent une identité locale.
    expect(action).toMatch(/choisirUtilisateur[\s\S]{0,400}!authentificationLocale\(\)/);
    expect(action).toMatch(/seDeconnecter[\s\S]{0,400}!authentificationLocale\(\)/);
  });

  it("changer d'identité demande TOUTES les permissions, pas un nom d'habilitation", () => {
    // Règle 15 : les droits sont une donnée. Un service qui comparerait au
    // nom « COSMIC FOUNDER » cesserait de fonctionner le jour où on la
    // renomme — ou en composerait une huitième aussi complète sans qu'elle
    // ouvre l'outil.
    const service = codeSansCommentaires(
      path.join("src", "lib", "services", "utilisateurs.ts"),
    );
    const debut = service.indexOf("export async function verifierChoixUtilisateur(");
    expect(debut).toBeGreaterThan(-1);
    const corps = service.slice(debut, service.indexOf("export ", debut + 10));

    expect(corps).toContain("porteToutesLesPermissions(contexte)");
    expect(corps).not.toContain("COSMIC");
  });

  it("le menu a bien quitté la navigation", () => {
    // Il y occupait la place de l'identité et disait quelque chose de faux :
    // que l'on CHOISIT qui l'on est. Depuis le lot 8, l'accès se donne sur
    // invitation.
    const navigation = codeSansCommentaires(
      path.join("src", "components", "layout", "navigation.tsx"),
    );

    expect(navigation).not.toContain("ChoixIdentite");
    expect(navigation).not.toContain("Vous êtes");
  });
});

describe("le départ d'un utilisateur reste hors de l'API", () => {
  // Supprimer, organiser un départ, anonymiser : trois gestes qu'on ne défait
  // pas, confirmés à l'écran en retapant un nom. Exposés derrière un jeton, ils
  // se feraient en une requête, sans personne pour lire ce qu'ils touchent.
  const CATALOGUE = path.join("src", "lib", "api", "catalogue.ts");

  for (const fonction of ["supprimerUtilisateur", "organiserDepart", "anonymiserUtilisateur"]) {
    it(`${fonction} n'est pas au catalogue`, () => {
      expect(codeSansCommentaires(CATALOGUE)).not.toContain(fonction);
    });
  }

  // CORRIGER L'ADRESSE E-MAIL (15/12/2026) : l'adresse décide à qui la fiche
  // s'ouvre à la connexion Microsoft. Derrière un jeton, une requête suffirait
  // à détourner un compte vers une boîte tierce — un changement d'identité
  // sensible, qui se fait à l'écran, comme les trois gestes de départ.
  it("corrigerAdresseUtilisateur n'est pas au catalogue", () => {
    expect(codeSansCommentaires(CATALOGUE)).not.toContain("corrigerAdresseUtilisateur");
  });
});

describe("changer l'auteur d'un échange reste hors de l'API (23/12/2026)", () => {
  // Recréditer un rendez-vous déplace des chiffres d'une personne à une autre
  // (P+, RDV, réservation, « Déjà rencontré », porteur). Réservé aux Founders,
  // il se fait à l'écran, sur la ligne de l'historique : derrière un jeton, il
  // se ferait en masse sans personne pour relire ce qu'il déplace.
  const CATALOGUE = path.join("src", "lib", "api", "catalogue.ts");

  for (const fonction of ["reassignerAuteurActivite", "auteursPossibles"]) {
    it(`${fonction} n'est pas au catalogue`, () => {
      expect(codeSansCommentaires(CATALOGUE)).not.toContain(fonction);
    });
  }
});

describe("la validation du variable reste hors de l'API (lot « Variable »)", () => {
  // Un mois validé est figé pour la paie et ne se rouvre jamais. Derrière un
  // jeton, il se validerait en une requête, sans personne pour relire les
  // montants. Les calculs SANS contexte du variable (`calculer…`) restent
  // dehors eux aussi : ils ne vérifient pas qui regarde qui.
  const CATALOGUE = path.join("src", "lib", "api", "catalogue.ts");

  for (const fonction of [
    "validerVariablesDuMois",
    "apercevoirValidation",
    "deciderPrimeNonDue",
    "reprisesEnCours",
    "exporterValidationCsv",
    "calculerVariable",
    "calculerPrimesDeDemarrage",
    "calculerMargeReelle",
  ]) {
    it(`${fonction} n'est pas au catalogue`, () => {
      expect(codeSansCommentaires(CATALOGUE)).not.toContain(fonction);
    });
  }
});

describe("l'envoi des documents vers SharePoint reste hors de l'API", () => {
  // Le geste du jour J (lot 3b) : il réécrit l'emplacement de TOUS les
  // documents de la base, et se surveille à l'écran, contrôle avant et après
  // sous les yeux. Derrière un jeton, il partirait sans personne pour lire les
  // lignes en rouge.
  const CATALOGUE = path.join("src", "lib", "api", "catalogue.ts");

  for (const fonction of ["envoyerDocumentsVersSharePoint", "controlerAvantEnvoi", "controlerApresEnvoi"]) {
    it(`${fonction} n'est pas au catalogue`, () => {
      expect(codeSansCommentaires(CATALOGUE)).not.toContain(fonction);
    });
  }
});

describe("règle 34 — lisible d'abord : aucun texte sous 12 px", () => {
  const css = readFileSync(path.join("src", "app", "globals.css"), "utf8");

  /** Une taille CSS en pixels (base 16), ou `null` si ce n'est pas une longueur fixe. */
  function enPixels(valeur: string): number | null {
    const lu = /^(\d*\.?\d+)(px|rem|em)$/.exec(valeur.trim());
    if (!lu) return null;
    return lu[2] === "px" ? Number(lu[1]) : Number(lu[1]) * 16;
  }

  it("aucun composant n'écrit sa propre taille de texte", () => {
    // La taille se règle par les jetons de `globals.css`, jamais écran par
    // écran : un `text-[11px]` échappe au réglage suivant, et au plancher.
    const ecrites = [
      ...occurrences(INTERFACE, /text-\[\d*\.?\d+(px|rem|em)\]/),
      ...occurrences([...INTERFACE, ...BIBLIOTHEQUE], /fontSize\s*[:=]/),
    ];
    expect(ecrites).toEqual([]);
  });

  it("aucun jeton de taille ni aucune règle de la charte ne descend sous 12 px", () => {
    const tailles = [
      ...[...css.matchAll(/--text-[a-z0-9-]+(?<!line-height):\s*([^;]+);/g)].map((m) => m[1]),
      ...[...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]),
    ];
    expect(tailles.length).toBeGreaterThan(3);
    const tropPetites = tailles.filter((valeur) => {
      const px = enPixels(valeur);
      return px !== null && px < 12;
    });
    expect(tropPetites).toEqual([]);
    // Le plancher lui-même : `text-xs` vaut 12 px, et le texte courant 15.
    expect(css).toMatch(/--text-xs:\s*0\.75rem;/);
    expect(css).toMatch(/--text-sm:\s*0\.9375rem;/);
  });

});

// =============================================================================
//  Lot 11a — thème clair, thème sombre, deux sociétés : quatre combinaisons
// =============================================================================

describe("lot 11a — aucune couleur hors de globals.css, et l'AA dans les quatre combinaisons", () => {
  const css = readFileSync(path.join("src", "app", "globals.css"), "utf8");

  /** Le contenu d'un bloc CSS, de son sélecteur à l'accolade fermante. */
  function bloc(selecteur: string): string {
    const debut = css.indexOf(selecteur);
    expect(debut, `bloc ${selecteur}`).toBeGreaterThanOrEqual(0);
    return css.slice(debut, css.indexOf("\n}", debut));
  }
  const primitives = bloc(":root {");
  const parDefaut = bloc("@theme {");
  const consulting = bloc(':root[data-societe="consulting"] {');

  type Theme = "clair" | "sombre";
  type Societe = "mistral" | "consulting";
  const COMBINAISONS: [Theme, Societe][] = [
    ["clair", "mistral"],
    ["clair", "consulting"],
    ["sombre", "mistral"],
    ["sombre", "consulting"],
  ];

  function declaration(texte: string, nom: string): string | null {
    const lu = new RegExp(`(?:^|\\s)${nom.replace(/[-]/g, "\\-")}:\\s*([^;]+);`, "m").exec(texte);
    return lu ? lu[1].trim() : null;
  }

  /** Coupe « a, b » au premier niveau de parenthèses. */
  function arguments2(texte: string): string[] {
    let profondeur = 0;
    for (let i = 0; i < texte.length; i++) {
      if (texte[i] === "(") profondeur++;
      else if (texte[i] === ")") profondeur--;
      else if (texte[i] === "," && profondeur === 0) return [texte.slice(0, i).trim(), texte.slice(i + 1).trim()];
    }
    return [texte.trim()];
  }

  /**
   * La valeur hexadécimale qu'un jeton prend dans une combinaison, comme le
   * navigateur la calcule : le bloc Consulting l'emporte sur le défaut, et
   * `light-dark()` rend sa moitié claire ou sombre. `null` pour un mélange
   * (`color-mix`) ou une transparence, qu'on ne sait pas mesurer ici.
   */
  function valeur(jeton: string, theme: Theme, societe: Societe): string | null {
    const brute =
      (societe === "consulting" ? declaration(consulting, `--color-${jeton}`) : null) ??
      declaration(parDefaut, `--color-${jeton}`);
    expect(brute, `jeton --color-${jeton}`).not.toBeNull();
    return resoudre(brute!, theme, societe);
  }

  function resoudre(texte: string, theme: Theme, societe: Societe): string | null {
    const ld = /^light-dark\(([\s\S]*)\)$/.exec(texte);
    if (ld) {
      const [clair, sombre] = arguments2(ld[1]);
      return resoudre(theme === "clair" ? clair : sombre, theme, societe);
    }
    const primitive = /^var\((--clair-[a-z-]+)\)$/.exec(texte);
    if (primitive) return resoudre(declaration(primitives, primitive[1])!, theme, societe);
    const jeton = /^var\(--color-([a-z-]+)\)$/.exec(texte);
    if (jeton) return valeur(jeton[1], theme, societe);
    const hex = /^#([0-9a-fA-F]{6})$/.exec(texte);
    return hex ? `#${hex[1].toLowerCase()}` : null;
  }

  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const contraste = (a: string, b: string) => {
    const [clair, sombre] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (clair + 0.05) / (sombre + 0.05);
  };

  /**
   * Chaque couple TEXTE / FOND que l'interface pose réellement. Un jeton
   * nouveau qui porte du texte s'ajoute ici : c'est ce qui empêche un
   * « joli » gris de passer sous l'AA sans que personne s'en aperçoive.
   */
  const SURFACES = ["fond", "surface-basse", "surface", "surface-haute", "menu"];
  const COUPLES: [string, string][] = [
    ...["texte", "texte-doux", "texte-faible"].flatMap((t) => SURFACES.map((f): [string, string] => [t, f])),
    ["titre-menu", "menu"],
    // Lot K : la salle de marché, noir et or, et le « € » d'un billet.
    ["or", "nuit"],
    ["or", "nuit-carte"],
    ["sur-nuit", "nuit-carte"],
    ["sur-nuit-doux", "nuit-carte"],
    ["nuit", "or"],
    ["billet-texte", "billet"],
    ["sur-marque", "marque"],
    ["sur-marque", "marque-survol"],
    ...["fond", "surface", "surface-basse", "marque-doux"].map((f): [string, string] => ["marque-texte", f]),
    ["marque-texte-fort", "surface"],
    ...["succes", "attention", "danger", "accent-profond", "accent-vif", "focus"].flatMap((s): [string, string][] => [
      [s, `${s}-doux`],
      [s, "surface"],
    ]),
    // `text-fond` sur un fond plein de statut : le texte « inversé ».
    ["fond", "succes"],
    ["fond", "danger"],
    ["fond", "focus"],
    // « Mes RDV » (16/12/2026) : une ligne teintée par son état garde son texte
    // et ses liens lisibles.
    ...["succes-doux", "danger-doux"].flatMap((f): [string, string][] => [
      ["texte", f],
      ["texte-doux", f],
      ["marque-texte", f],
    ]),
    // Les jauges du Cockpit (23/12/2026) : badges posés sur la carte
    // (`surface-basse`), badge « +X » sur son fond doré, légende « clients »,
    // et le taux réel sous la flèche de l'onglet Objectifs (sur `fond`).
    ...["dore-texte", "equilibre", "danger", "marque-texte"].map((t): [string, string] => [t, "surface-basse"]),
    ["dore-texte", "dore-doux"],
    ["equilibre", "fond"],
    ["danger", "fond"],
    // Les cases de la grille d'activité et du point hebdo.
    ["texte", "case-atteint"],
    ["texte", "case-presque"],
    ["texte", "case-mi-chemin"],
    ["texte", "case-en-retard"],
    ["texte", "case-tres-en-retard"],
  ];

  for (const [theme, societe] of COMBINAISONS) {
    it(`contraste AA du texte — ${theme} · ${societe}`, () => {
      const sousLAA = COUPLES.flatMap(([texte, fond]) => {
        const t = valeur(texte, theme, societe);
        const f = valeur(fond, theme, societe);
        expect(t, `${texte} (${theme}, ${societe}) doit être une couleur pleine`).not.toBeNull();
        expect(f, `${fond} (${theme}, ${societe}) doit être une couleur pleine`).not.toBeNull();
        const ratio = contraste(t!, f!);
        return ratio < 4.5 ? [`${texte} sur ${fond} : ${ratio.toFixed(2)}:1 (${t} / ${f})`] : [];
      });
      expect(sousLAA).toEqual([]);
    });
  }

  it("le thème se choisit par color-scheme, clair par défaut", () => {
    expect(css).toMatch(/html \{\s*color-scheme: light;/);
    expect(css).toMatch(/html\[data-theme="sombre"\] \{\s*color-scheme: dark;/);
    expect(css).toMatch(/html\[data-theme="systeme"\] \{\s*color-scheme: light dark;/);
  });

  it("la barre du navigateur recopie le fond de chaque combinaison", async () => {
    const { FOND_CLAIR, FOND_SOMBRE } = await import("@/lib/couleur-barre-navigateur");
    expect(FOND_CLAIR).toBe(valeur("fond", "clair", "mistral"));
    expect(FOND_CLAIR).toBe(valeur("fond", "clair", "consulting"));
    expect(FOND_SOMBRE.mistral).toBe(valeur("fond", "sombre", "mistral"));
    expect(FOND_SOMBRE.consulting).toBe(valeur("fond", "sombre", "consulting"));
  });

  /**
   * AUCUNE COULEUR ÉCRITE EN DUR (règle 1, rendue mécanique au lot 11a). Une
   * couleur écrite dans un composant ignore le thème : blanche, elle disparaît
   * sur le fond clair ; noire, sur le sombre. Les seules exceptions sont
   * NOMMÉES, chacune avec sa raison.
   */
  const EXCEPTIONS_COULEUR: Record<string, string> = {
    // La balise <meta name="theme-color"> attend une valeur littérale.
    "src/lib/couleur-barre-navigateur.ts": "lue par le navigateur avant toute feuille de style",
    // Règle 1 : les couleurs CHOISIES par l'utilisateur pour une liste.
    "src/app/listes/formulaire-liste.tsx": "la palette proposée à l'utilisateur pour ses listes",
    "src/lib/validations.ts": "la couleur par défaut d'une liste, et son format",
  };

  it("aucune couleur écrite en dur dans src/ hors de globals.css", () => {
    const tous = [
      ...fichiersSource("src/app"),
      ...fichiersSource("src/components"),
      ...fichiersSource("src/lib"),
    ].filter((f) => !Object.keys(EXCEPTIONS_COULEUR).includes(path.relative(".", f)));
    const fautifs = tous.flatMap((fichier) =>
      codeSansCommentaires(fichier)
        .split("\n")
        .filter((ligne) => /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?\b|\b(?:rgba?|hsla?|oklch|oklab)\(/.test(ligne))
        // Une ancre de lien (`href="#fiche"`) n'est pas une couleur.
        .filter((ligne) => !/["'`]#[a-z-]+["'`]/.test(ligne) || /#[0-9a-fA-F]{6}\b/.test(ligne))
        .map((ligne) => `${path.relative(".", fichier)} : ${ligne.trim()}`),
    );
    expect(fautifs).toEqual([]);
  });

  it("aucune classe de la palette brute de Tailwind (blanc, noir, red-500…)", () => {
    const PALETTE =
      /\b(?:bg|text|border|ring|fill|stroke|from|via|to|shadow|outline|decoration|divide|accent|caret|placeholder)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)\b/;
    const fautifs = [...INTERFACE, ...BIBLIOTHEQUE].flatMap((fichier) =>
      codeSansCommentaires(fichier)
        .split("\n")
        .filter((ligne) => PALETTE.test(ligne))
        .map((ligne) => `${path.relative(".", fichier)} : ${ligne.trim()}`),
    );
    expect(fautifs).toEqual([]);
  });

  it("un texte d'accent s'écrit `text-marque-texte`, jamais avec la couleur d'un bouton", () => {
    // `marque` est un FOND (bouton plein) : en sombre, le bleu des boutons
    // posé comme texte sur une surface tombe à 3:1. Trouvé à l'écran.
    expect(occurrences(INTERFACE, /\btext-marque(?![-\w])/)).toEqual([]);
  });

  it("la gamme numérotée de la marque a disparu au profit des jetons par rôle", () => {
    expect(css).not.toMatch(/--color-marque-\d{2,3}:/);
    expect(occurrences([...INTERFACE, ...BIBLIOTHEQUE], /\bmarque-\d{2,3}\b/)).toEqual([]);
  });

  it("chaque jeton de couleur utilisé par une classe existe dans globals.css", () => {
    // Les jetons de couleur, et ceux de taille qui partagent le préfixe
    // `text-` (`text-titre`, `text-chiffre`).
    const definis = new Set([...css.matchAll(/--(?:color|text)-([a-z0-9-]+):/g)].map((m) => m[1]));
    const UTILITAIRES = "bg|text|border|ring|fill|stroke|from|via|to|shadow|outline|decoration|divide|accent|caret";
    const motif = new RegExp(`\\b(?:${UTILITAIRES})-((?:fond|menu|surface|survol|voile|ombre|bordure|piste|texte|titre|marque|sur|accent|succes|attention|danger|atteint|equilibre|focus|case|logo)[a-z-]*)`, "g");
    const inconnus = new Set<string>();
    for (const fichier of INTERFACE) {
      for (const m of codeSansCommentaires(fichier).matchAll(motif)) {
        const nom = m[1].replace(/-$/, "");
        if (!definis.has(nom)) inconnus.add(`${path.relative(".", fichier)} : ${m[0]}`);
      }
    }
    expect([...inconnus]).toEqual([]);
  });
});

describe("lot « Débloquer en un clic » — chaque manque déclaré se lève, ou se dit refus", () => {
  // Lu SANS la base : le catalogue et le plan du site sont des fichiers purs.
  const lire = (chemin: string) => codeSansCommentaires(chemin);

  it("chaque manque a une résolution que l'écran sait rendre et que le service sait autoriser", async () => {
    const { CATALOGUE_MANQUES, EDITEURS_SUR_PLACE } = await import("@/lib/manques");
    const editeurs = lire("src/components/manques/editeurs.tsx");
    const service = lire("src/lib/services/manques.ts");

    // Chaque éditeur du catalogue a son composant ET sa ligne de droit.
    for (const editeur of EDITEURS_SUR_PLACE) {
      expect(editeurs, `éditeur ${editeur} sans composant`).toMatch(new RegExp(`\\b${editeur}:\\s*Editeur`));
      expect(service, `éditeur ${editeur} sans contrôle de droit`).toMatch(new RegExp(`case "${editeur}"`));
    }

    for (const [code, brute] of Object.entries(CATALOGUE_MANQUES)) {
      const definition: DefinitionManque = brute;
      if (definition.nature === "REFUS") {
        expect(definition.pourquoi.length, `${code} : un refus dit pourquoi`).toBeGreaterThan(20);
        continue;
      }
      if (definition.resolution === "SUR_PLACE") {
        expect(EDITEURS_SUR_PLACE, code).toContain(definition.editeur);
        if (definition.editeur === "DEPOT_DOCUMENT") expect(definition.typeDocument, code).toBeTruthy();
        continue;
      }
      if (definition.resolution === "DEMANDER") {
        // UN « DEMANDER » dit au moins à qui, quand le service ne le nomme pas.
        expect(definition.parDefaut.length, `${code} : à qui demander`).toBeGreaterThan(5);
        continue;
      }
      if (definition.resolution === "OUVRIR") {
        // UN « OUVRIR » mène à une page déclarée, à une ancre qui existe.
        const { ROUTES } = await import("@/lib/plan-du-site");
        expect(Object.keys(ROUTES), `${code} : route non déclarée`).toContain(definition.route);
        if (definition.ancre) {
          const interfaceComplete = INTERFACE.map((fichier) => readFileSync(fichier, "utf8")).join("\n");
          expect(interfaceComplete, `${code} : aucune ancre « ${definition.ancre} »`).toContain(`id="${definition.ancre}"`);
        }
        continue;
      }
      // UN « ALLER À » doit mener à une page déclarée, qui sait ramener.
      expect(definition.resolution, code).toBe("ALLER_A");
    }
  });

  it("chaque « aller à » vise une page du plan du site qui porte le bandeau de retour", async () => {
    const { CATALOGUE_MANQUES } = await import("@/lib/manques");
    const { ROUTES } = await import("@/lib/plan-du-site");
    const service = lire("src/lib/services/manques.ts");

    for (const [code, definition] of Object.entries(CATALOGUE_MANQUES)) {
      if (definition.nature !== "MANQUE" || definition.resolution !== "ALLER_A") continue;
      expect(Object.keys(ROUTES), `${code} : route non déclarée`).toContain(definition.route);
      const page = path.join("src", "app", ...definition.route.split("/").filter(Boolean), "page.tsx");
      expect(lire(page), `${code} : ${page} ne ramène pas l'utilisateur`).toContain("<RepriseEnCours");
      // Le champ à mettre en évidence existe vraiment quelque part à l'écran.
      if (definition.champ) {
        const interfaceComplete = INTERFACE.map((fichier) => readFileSync(fichier, "utf8")).join("\n");
        expect(interfaceComplete, `${code} : aucun data-champ="${definition.champ}"`).toContain(
          `data-champ="${definition.champ}"`,
        );
      }
      expect(service, `${code} : aucune vérification de retour`).toMatch(new RegExp(`\\b${code}:\\s*async`));
    }
  });

  /**
   * UN MANQUE NE S'ÉCRIT PLUS EN PHRASE. « il manque : … » fabriqué à la main
   * dans un service ne dit à l'écran ni quoi compléter ni où : on passe par
   * `manque(code, …)` et `messageManques`. Tous les services sont convertis
   * depuis le sous-lot 3 : la règle vaut pour tous, sans exception.
   */
  it("aucun service n'écrit « il manque » à la main", () => {
    const fautifs = fichiersSource(path.join("src", "lib", "services"))
      .filter((fichier) => /il manque/i.test(codeSansCommentaires(fichier)))
      .map((fichier) => path.relative(".", fichier));
    expect(fautifs).toEqual([]);
  });
});

describe("règle 53 — le journal des modifications passe par sa porte réservée", () => {
  /**
   * Lot 13 : un écran qui appellerait `lireJournal` directement afficherait
   * l'historique à tout le monde, et la réservation au COSMIC FOUNDER ne
   * vaudrait que pour les écrans qui y pensent. Les pages passent par
   * `lireJournalReserve`, qui rend `null` à qui n'a pas `VOIR_JOURNAL`.
   */
  it("aucun écran n'appelle lireJournal sans passer par lireJournalReserve", () => {
    const fautifs = INTERFACE.filter((fichier) => /\blireJournal\s*\(/.test(codeSansCommentaires(fichier))).map(
      (fichier) => path.relative(".", fichier),
    );
    expect(fautifs).toEqual([]);
  });
});

describe("règle 94 — un contact, une seule campagne Flunter", () => {
  it("seul campagnes-exclusives.ts fait ENTRER un contact dans une campagne (création ou remise en campagne)", () => {
    // Le verrou par contact ne protège que les écritures qui passent par lui :
    // une seconde porte d'entrée rouvrirait la course entre deux envois. Les
    // autres fichiers ne font que RETIRER (`retireLe` posé).
    const fautifs = fichiersSource("src")
      .filter((fichier) => !fichier.endsWith(path.join("services", "campagnes-exclusives.ts")))
      .filter((fichier) => {
        const code = codeSansCommentaires(fichier);
        if (!code.includes("membreCampagneFlunter")) return false;
        return /membreCampagneFlunter\.(create|createMany|upsert)\b/.test(code) || /data:\s*\{[^}]*retireLe:\s*null/.test(code);
      });
    expect(fautifs).toEqual([]);
  });
});
