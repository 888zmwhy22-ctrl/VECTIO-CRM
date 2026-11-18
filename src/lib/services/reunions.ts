/**
 * =============================================================================
 *  Service — Comptes-rendus de réunion Teams
 * =============================================================================
 *  RIEN N'EST ÉCRIT SANS VALIDATION. C'est l'exigence de l'objectif 3 du lot,
 *  et elle est tenue par construction : une analyse ne produit que des
 *  PROPOSITIONS, et accepter une proposition appelle le service ordinaire —
 *  `creerActivite`, `creerBesoin`, `creerTache` — avec ses validations, ses
 *  droits et son journal. L'IA n'a aucun chemin d'écriture à elle.
 *
 *  LA TRANSCRIPTION N'EST JAMAIS STOCKÉE. Elle est lue chez Microsoft,
 *  envoyée au service d'IA, et jetée. Le CRM garde le résumé et les
 *  propositions — le travail, pas la matière première. Microsoft conserve
 *  déjà la transcription ; en faire une seconde copie ajouterait une durée de
 *  conservation à justifier pour les paroles de personnes extérieures au
 *  groupe, sans rien apporter.
 *
 *  PAS D'ANALYSE SANS CONSENTEMENT ENREGISTRÉ. Le service refuse si l'on ne
 *  dit pas comment les participants ont été informés. Ce n'est pas une
 *  formalité : une transcription contient les paroles de gens qui ne sont pas
 *  nos salariés.
 *
 *  RIEN NE SE DÉCLENCHE TOUT SEUL (règle 20) : on analyse quand on le
 *  demande, et on valide quand on le décide.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { lireTranscription, listerReunions, TRANSCRIPTIONS_DESACTIVEES } from "@/lib/graph/teams";
import type { EchecGraph } from "@/lib/graph/appel";
import { porteeOuverte } from "@/lib/graph/jeton-graph";
import type { Extraction, ServiceIa } from "@/lib/ia/extraction";
import { creerActivite } from "@/lib/services/activites";
import { creerBesoin } from "@/lib/services/besoins";
import { jetonDAccesDe } from "@/lib/services/connexions";
import { contactsParAdresse, interlocuteur, type ContactConnu } from "@/lib/services/outlook";
import { analyserTranscription } from "@/lib/services/ia";
import { creerTache } from "@/lib/services/taches";
import { exigerDroit } from "@/lib/services/droits";
import {
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { schemaAnalyseReunion, schemaDecisionProposition } from "@/lib/validations";

/** Fenêtre de recherche des réunions : le dernier mois par défaut. */
export const JOURS_REUNIONS = 30;
/** Au-delà, la liste coûte deux appels Graph de plus par réunion. */
export const REUNIONS_MAX = 10;

export type ReunionACandidater = {
  evenementId: string;
  sujet: string;
  debutLe: Date;
  transcriptionDisponible: boolean;
  dejaAnalysee: boolean;
  contact: { id: string; nom: string } | null;
};

function fenetre(maintenant: Date) {
  const depuis = new Date(maintenant);
  depuis.setDate(depuis.getDate() - JOURS_REUNIONS);
  return { depuis, jusquA: maintenant };
}

/** Message lisible pour un refus de Graph, selon ce qu'il faut aller corriger. */
function messageGraph(echecGraph: EchecGraph): string {
  if (echecGraph.code === TRANSCRIPTIONS_DESACTIVEES) {
    return "L'accès aux transcriptions est désactivé pour votre organisation. Un administrateur doit l'activer dans le centre d'administration Teams — voir docs/EXPLOITATION.md, section 2 bis, étape C.";
  }
  if (echecGraph.statut === 403) {
    return "Microsoft refuse l'accès à cette transcription. En accès délégué, seules les réunions que vous avez organisées sont lisibles.";
  }
  if (echecGraph.statut === 404) {
    return "Cette transcription n'existe plus chez Microsoft.";
  }
  console.error("Graph — lecture Teams refusée", echecGraph);
  return "La lecture de la réunion a échoué. L'incident est enregistré.";
}

/**
 * Le refus tant que le CRM ne demande pas le droit de lire les réunions
 * Teams et leurs transcriptions (décision du 18/11/2026, en attente du point
 * I2 de l'audit). On ne le demande pas à Microsoft pour essuyer un refus :
 * on le dit, avant tout appel.
 */
export const REUNIONS_FERMEES =
  "L'analyse de réunion n'est pas encore ouverte : le CRM ne demande pas le droit de lire vos réunions Teams. Elle le sera sur décision de la direction.";

function refusReunionsFermees(porteesDemandees?: readonly string[]) {
  const ouvertes =
    porteeOuverte("OnlineMeetings.Read", porteesDemandees) &&
    porteeOuverte("OnlineMeetingTranscript.Read.All", porteesDemandees);
  return ouvertes ? null : echecEtat(REUNIONS_FERMEES);
}

/** Les réunions Teams récentes, et lesquelles ont déjà été analysées. */
export async function listerReunionsAAnalyser(
  contexte: Contexte,
  // `porteesDemandees` ne sert qu'aux tests : éprouver la fonction comme si
  // ses droits Microsoft étaient demandés.
  options: { appeler?: typeof fetch; maintenant?: Date; porteesDemandees?: readonly string[] } = {},
): Promise<ResultatService<ReunionACandidater[]>> {
  if (!contexte.utilisateurId) {
    return echecDroit("Déclarez qui vous êtes avant de lire vos réunions.");
  }
  const fermees = refusReunionsFermees(options.porteesDemandees);
  if (fermees) return fermees;

  const appeler = options.appeler ?? fetch;
  const jeton = await jetonDAccesDe(contexte, appeler);
  if (!jeton.succes) return jeton;

  const reunions = await listerReunions(
    fenetre(options.maintenant ?? new Date()),
    { jeton: jeton.donnees, appeler },
    REUNIONS_MAX,
  );
  if (!reunions.succes) return echec(messageGraph(reunions.echec));

  const [table, analysees] = await Promise.all([
    contactsParAdresse(reunions.donnees.flatMap((reunion) => reunion.adresses)),
    db.reunionTeams.findMany({
      where: { graphEvenementId: { in: reunions.donnees.map((r) => r.evenementId) } },
      select: { graphEvenementId: true },
    }),
  ]);
  const dejaVues = new Set(analysees.map((reunion) => reunion.graphEvenementId));

  return reussite(
    reunions.donnees.map((reunion) => {
      const contact = interlocuteur(reunion.adresses, table);
      return {
        evenementId: reunion.evenementId,
        sujet: reunion.sujet,
        debutLe: reunion.debutLe,
        transcriptionDisponible: Boolean(reunion.reunionId && reunion.transcriptionId),
        dejaAnalysee: dejaVues.has(reunion.evenementId),
        contact: contact ? { id: contact.id, nom: `${contact.prenom} ${contact.nom}`.trim() } : null,
      };
    }),
  );
}

/**
 * Analyse la transcription d'une réunion et en tire des propositions.
 *
 * N'ÉCRIT AUCUNE DONNÉE MÉTIER : ni échange, ni besoin, ni tâche. Seulement
 * la réunion et ses propositions, qui attendent une décision.
 */
export async function analyserReunion(
  entree: unknown,
  contexte: Contexte,
  // `appeler` et `ia` ne servent qu'aux tests : ils font tourner l'analyse
  // sans réseau, ni jeton Microsoft, ni clé d'API. Par défaut, c'est la
  // configuration de l'installation qui décide — et donc, par défaut, le
  // refus.
  options: { appeler?: typeof fetch; ia?: ServiceIa; porteesDemandees?: readonly string[] } = {},
): Promise<ResultatService<{ reunionId: string; propositions: number }>> {
  const fermees = refusReunionsFermees(options.porteesDemandees);
  if (fermees) return fermees;

  const analyse = schemaAnalyseReunion.safeParse(entree);
  if (!analyse.success) {
    return echec("Indiquez comment les participants ont été informés avant d'analyser.", {
      consentementMoyen: ["Obligatoire : une transcription contient les paroles de tiers."],
    });
  }

  // Analyser une réunion aboutit à consigner un échange : c'est ce droit-là
  // qui commande, et il est vérifié avant le moindre appel sortant.
  const refusDroit = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refusDroit) return refusDroit;
  if (!contexte.utilisateurId) return echecDroit("Aucune identité : analyse impossible.");

  const deja = await db.reunionTeams.findUnique({
    where: { graphEvenementId: analyse.data.evenementId },
  });
  if (deja) return echec("Cette réunion a déjà été analysée.");

  const appeler = options.appeler ?? fetch;
  const jeton = await jetonDAccesDe(contexte, appeler);
  if (!jeton.succes) return jeton;

  const acces = { jeton: jeton.donnees, appeler };
  const reunions = await listerReunions(
    fenetre(new Date(analyse.data.debutLe)),
    acces,
    REUNIONS_MAX,
  );
  if (!reunions.succes) return echec(messageGraph(reunions.echec));

  const reunion = reunions.donnees.find(
    (candidate) => candidate.evenementId === analyse.data.evenementId,
  );
  if (!reunion) return echecIntrouvable("Cette réunion n'est plus dans votre agenda.");
  if (!reunion.reunionId || !reunion.transcriptionId) {
    return echec(
      "Cette réunion n'a pas de transcription. Activez la transcription pendant l'appel pour qu'un compte rendu puisse en être tiré.",
    );
  }

  const transcription = await lireTranscription(
    reunion.reunionId,
    reunion.transcriptionId,
    acces,
  );
  if (!transcription.succes) return echec(messageGraph(transcription.echec));

  const table = await contactsParAdresse(reunion.adresses);
  const contact = interlocuteur(reunion.adresses, table);
  const nomDuCompte = contact?.compteId
    ? ((await db.compte.findUnique({ where: { id: contact.compteId }, select: { nom: true } }))
        ?.nom ?? null)
    : null;

  const extraction = await analyserTranscription(
    {
      transcription: transcription.donnees,
      sujet: reunion.sujet,
      compte: nomDuCompte,
      objet: "REUNION",
      objetId: analyse.data.evenementId,
    },
    contexte,
    options.ia,
  );
  if (!extraction.succes) return extraction;

  // La transcription s'arrête ici : elle n'est ni écrite, ni renvoyée.
  const enregistree = await enregistrerPropositions(
    {
      evenementId: reunion.evenementId,
      transcriptionId: reunion.transcriptionId,
      sujet: reunion.sujet,
      debutLe: reunion.debutLe,
      consentementMoyen: analyse.data.consentementMoyen,
      contact,
    },
    extraction.donnees,
    contexte,
  );

  return reussite(enregistree);
}

/** Écrit la réunion et ses propositions, en une transaction. */
/**
 * L'échéance d'une action proposée, au format attendu par les formulaires.
 *
 * Quand aucune date n'a été dite — le cas le plus fréquent —, on en propose
 * une à une semaine de la réunion plutôt que de laisser le champ vide : une
 * tâche sans échéance est refusée par le service (elle ne remonterait jamais),
 * et la proposition serait alors IMPOSSIBLE à accepter sans ressaisie. La date
 * est affichée et modifiable dans l'écran de validation : on propose un
 * horizon, on n'invente pas un engagement.
 */
function echeanceProposee(echeanceLe: string | null, debutLe: Date): string {
  if (echeanceLe) return `${echeanceLe}T09:00`;

  const defaut = new Date(debutLe);
  defaut.setDate(defaut.getDate() + 7);
  return `${defaut.getFullYear()}-${String(defaut.getMonth() + 1).padStart(2, "0")}-${String(
    defaut.getDate(),
  ).padStart(2, "0")}T09:00`;
}

async function enregistrerPropositions(
  reunion: {
    evenementId: string;
    transcriptionId: string;
    sujet: string;
    debutLe: Date;
    consentementMoyen: string;
    contact: ContactConnu | null;
  },
  extraction: Extraction,
  contexte: Contexte,
): Promise<{ reunionId: string; propositions: number }> {
  const [premiereAction, ...autresActions] = extraction.actions;

  return db.$transaction(async (transaction) => {
    const creee = await transaction.reunionTeams.create({
      data: {
        graphEvenementId: reunion.evenementId,
        graphTranscriptionId: reunion.transcriptionId,
        sujet: reunion.sujet,
        debutLe: reunion.debutLe,
        organisateurId: contexte.utilisateurId!,
        compteId: reunion.contact?.compteId ?? null,
        contactId: reunion.contact?.id ?? null,
        consentementLe: new Date(),
        consentementMoyen: reunion.consentementMoyen,
        resume: extraction.resume,
      },
    });

    const propositions: {
      type: string;
      libelle: string;
      donneesJson: string;
      confiance: number | null;
    }[] = [];

    // 1. L'échange lui-même. La PREMIÈRE action proposée devient sa prochaine
    //    action : sur un rendez-vous, le service l'exige (section 3 bis de la
    //    vision), et la détacher dans une proposition à part ferait échouer
    //    l'acceptation de celle-ci.
    propositions.push({
      type: "RESUME",
      libelle: `Consigner l'échange « ${reunion.sujet} »`,
      confiance: null,
      donneesJson: JSON.stringify({
        type: "VISIO",
        sens: "SORTANT",
        sujet: reunion.sujet.slice(0, 200),
        dateActivite: reunion.debutLe.toISOString(),
        contactId: reunion.contact?.id ?? null,
        compteId: reunion.contact?.compteId ?? null,
        compteRendu: extraction.compteRendu,
        prochaineActionTitre: premiereAction?.titre ?? "",
        prochaineActionEcheanceLe: premiereAction
          ? echeanceProposee(premiereAction.echeanceLe, reunion.debutLe)
          : "",
      }),
    });

    for (const besoin of extraction.besoins) {
      propositions.push({
        type: "BESOIN",
        libelle: besoin.titre,
        confiance: besoin.confiance,
        donneesJson: JSON.stringify({
          titre: besoin.titre.slice(0, 200),
          description: besoin.description ?? "",
          seniorite: besoin.seniorite ?? "",
          compteId: reunion.contact?.compteId ?? "",
          contactId: reunion.contact?.id ?? "",
          statut: "OUVERT",
          priorite: "NORMALE",
        }),
      });
    }

    for (const action of autresActions) {
      propositions.push({
        type: "TACHE",
        libelle: action.titre,
        confiance: action.confiance,
        donneesJson: JSON.stringify({
          titre: action.titre.slice(0, 200),
          echeanceLe: echeanceProposee(action.echeanceLe, reunion.debutLe),
          statut: "A_FAIRE",
          priorite: "NORMALE",
          contactId: reunion.contact?.id ?? "",
          compteId: reunion.contact?.compteId ?? "",
        }),
      });
    }

    await transaction.propositionIA.createMany({
      data: propositions.map((proposition) => ({ ...proposition, reunionId: creee.id })),
    });

    return { reunionId: creee.id, propositions: propositions.length };
  });
}

// -----------------------------------------------------------------------------
//  Décider
// -----------------------------------------------------------------------------

export type FicheReunion = Awaited<ReturnType<typeof lireReunion>>;

/** Une réunion analysée et ses propositions. */
export async function lireReunion(id: string, contexte: Contexte) {
  const reunion = await db.reunionTeams.findUnique({
    where: { id },
    include: {
      contact: { select: { id: true, prenom: true, nom: true } },
      compte: { select: { id: true, nom: true } },
      propositions: { orderBy: [{ type: "asc" }, { creeLe: "asc" }] },
    },
  });
  if (!reunion) return echecIntrouvable("Cette réunion n'existe plus.");

  const refus = refusSiPasLOrganisateur(reunion.organisateurId, contexte);
  if (refus) return refus;

  return reussite(reunion);
}

/** Les réunions dont il reste des propositions à trancher. */
export async function listerReunionsAValider(contexte: Contexte) {
  if (!contexte.utilisateurId) return [];

  return db.reunionTeams.findMany({
    where: {
      organisateurId: contexte.utilisateurId,
      propositions: { some: { statut: "EN_ATTENTE" } },
    },
    orderBy: { debutLe: "desc" },
    include: {
      contact: { select: { id: true, prenom: true, nom: true } },
      compte: { select: { id: true, nom: true } },
      propositions: { orderBy: [{ type: "asc" }, { creeLe: "asc" }] },
    },
  });
}

/**
 * Seul l'ORGANISATEUR décide du sort des propositions de sa réunion.
 *
 * Ce n'est pas le périmètre du lot 5 : c'est plus simple et plus strict. La
 * transcription a été lue avec SON jeton, au titre de SON consentement ;
 * laisser un collègue trancher à sa place reviendrait à étendre cet accord à
 * quelqu'un qui ne l'a pas donné.
 */
function refusSiPasLOrganisateur(organisateurId: string, contexte: Contexte) {
  if (contexte.utilisateurId === organisateurId) return null;

  return echecDroit(
    "Cette réunion a été analysée par quelqu'un d'autre : seule la personne qui l'a organisée peut valider ses propositions.",
    "PERIMETRE",
  );
}

/** Contexte des écritures acceptées : une proposition validée par un humain. */
function contexteDAcceptation(contexte: Contexte): Contexte {
  return { ...contexte, origine: "ANALYSE_IA" };
}

export type BilanDecisions = {
  acceptees: number;
  rejetees: number;
  refus: { libelle: string; motif: string }[];
};

/**
 * Accepte ou rejette UNE proposition.
 *
 * `donnees` porte les corrections de l'écran. Une proposition acceptée telle
 * quelle est marquée ACCEPTEE ; modifiée, elle est marquée CORRIGEE — savoir
 * ce que l'IA avait réellement proposé, et à quel point on la corrige, est la
 * seule façon de juger si elle vaut la peine.
 */
export async function deciderProposition(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ statut: string; objetCreeId: string | null }>> {
  const analyse = schemaDecisionProposition.safeParse(entree);
  if (!analyse.success) return echec("Décision incomplète.");

  const proposition = await db.propositionIA.findUnique({
    where: { id },
    include: { reunion: { select: { organisateurId: true, graphEvenementId: true } } },
  });
  if (!proposition) return echecIntrouvable("Cette proposition n'existe plus.");

  const refus = refusSiPasLOrganisateur(proposition.reunion.organisateurId, contexte);
  if (refus) return refus;
  if (proposition.statut !== "EN_ATTENTE") {
    return echec("Cette proposition a déjà été tranchée.");
  }

  if (analyse.data.decision === "REJETER") {
    await db.propositionIA.update({
      where: { id },
      data: {
        statut: "REJETEE",
        motifRejet: analyse.data.motifRejet || null,
        decideParId: contexte.utilisateurId,
        decideLe: new Date(),
      },
    });
    await cloreSiTermine(proposition.reunionId);

    return reussite({ statut: "REJETEE", objetCreeId: null });
  }

  const origine = JSON.parse(proposition.donneesJson) as Record<string, unknown>;
  const corrections = analyse.data.donnees ?? {};
  const donnees = { ...origine, ...corrections };
  const corrigee = Object.entries(corrections).some(
    ([champ, valeur]) => String(origine[champ] ?? "") !== String(valeur ?? ""),
  );

  const ecriture = await ecrire(
    proposition.type,
    donnees,
    contexteDAcceptation(contexte),
    proposition.reunion.graphEvenementId,
  );
  if (!ecriture.succes) return ecriture;

  await db.propositionIA.update({
    where: { id },
    data: {
      statut: corrigee ? "CORRIGEE" : "ACCEPTEE",
      decideParId: contexte.utilisateurId,
      decideLe: new Date(),
      objetCree: ecriture.donnees.objet,
      objetCreeId: ecriture.donnees.id,
      // La correction remplace la proposition d'origine : c'est ce qui a été
      // écrit qui fait foi.
      donneesJson: JSON.stringify(donnees),
    },
  });

  await cloreSiTermine(proposition.reunionId);

  return reussite({
    statut: corrigee ? "CORRIGEE" : "ACCEPTEE",
    objetCreeId: ecriture.donnees.id,
  });
}

/** Appelle le service correspondant au type de proposition. */
async function ecrire(
  type: string,
  donnees: Record<string, unknown>,
  contexte: Contexte,
  evenementId: string,
): Promise<ResultatService<{ objet: string; id: string }>> {
  if (type === "RESUME") {
    // La PROVENANCE est posée ici, et pas dans les données de la proposition :
    // hors du schéma Zod, elle ne peut pas être revendiquée par un appelant
    // (voir `creerActivite`). L'échange porte donc « Réunion Teams » et
    // l'identifiant de l'événement, ce qui le rend reconnaissable et
    // dédoublonnable comme un email remonté d'Outlook.
    const resultat = await creerActivite(donnees, contexte, {
      source: "TEAMS",
      sourceId: evenementId,
    });
    return resultat.succes
      ? reussite({ objet: "ACTIVITE", id: resultat.donnees.id })
      : resultat;
  }
  if (type === "BESOIN") {
    const resultat = await creerBesoin(donnees, contexte);
    return resultat.succes ? reussite({ objet: "BESOIN", id: resultat.donnees.id }) : resultat;
  }
  if (type === "TACHE") {
    const resultat = await creerTache(donnees, contexte);
    return resultat.succes ? reussite({ objet: "TACHE", id: resultat.donnees.id }) : resultat;
  }

  return echec(`Type de proposition inconnu : ${type}.`);
}

/** Une réunion dont plus rien n'attend est close. */
async function cloreSiTermine(reunionId: string): Promise<void> {
  const restantes = await db.propositionIA.count({
    where: { reunionId, statut: "EN_ATTENTE" },
  });
  if (restantes === 0) {
    await db.reunionTeams.update({ where: { id: reunionId }, data: { statut: "TRAITEE" } });
  }
}

/**
 * Tranche plusieurs propositions d'un coup.
 *
 * IDEMPOTENT, et le bilan NOMME les refus : c'est le patron
 * d'`anonymiserSelection` (`rgpd-candidats.ts`). Une proposition refusée au
 * milieu d'un lot ne doit pas disparaître en silence — surtout quand le refus
 * vient d'une règle métier qu'il faut aller satisfaire.
 */
export async function deciderSelection(
  entree: { ids: string[]; decision: "ACCEPTER" | "REJETER" },
  contexte: Contexte,
): Promise<ResultatService<BilanDecisions>> {
  const bilan: BilanDecisions = { acceptees: 0, rejetees: 0, refus: [] };

  for (const id of new Set(entree.ids)) {
    const proposition = await db.propositionIA.findUnique({
      where: { id },
      select: { libelle: true },
    });
    const resultat = await deciderProposition(id, { decision: entree.decision }, contexte);

    if (!resultat.succes) {
      bilan.refus.push({ libelle: proposition?.libelle ?? id, motif: resultat.message });
      continue;
    }
    if (resultat.donnees.statut === "REJETEE") bilan.rejetees += 1;
    else bilan.acceptees += 1;
  }

  return reussite(bilan);
}
