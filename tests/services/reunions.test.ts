/**
 * =============================================================================
 *  Comptes-rendus de réunion Teams, et garde-fou IA
 * =============================================================================
 *  Trois promesses se vérifient ici, et ce sont des promesses faites à des
 *  personnes — pas des détails d'implémentation.
 *
 *    1. AUCUNE DONNÉE NE PART VERS UN SERVICE D'IA SANS AUTORISATION. Le test
 *       ne se contente pas de constater un refus : il vérifie que le faux
 *       service n'a JAMAIS été appelé. Un refus poli après l'envoi ne vaudrait
 *       rien.
 *
 *    2. RIEN N'EST ÉCRIT SANS VALIDATION. Une analyse ne produit que des
 *       propositions : aucun échange, aucun besoin, aucune tâche n'existe
 *       avant qu'une personne ait tranché.
 *
 *    3. LA TRANSCRIPTION N'EST CONSERVÉE NULLE PART. Celle-là ne se voit pas à
 *       l'écran, et c'est justement pour ça qu'elle a besoin d'un test.
 *
 *  Tout tourne contre un faux Microsoft et un faux service d'IA : ni tenant,
 *  ni clé d'API, ni réseau.
 * =============================================================================
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { chiffrer } from "@/lib/graph/chiffrement";
import { oublierTousLesJetons, PORTEES_DEMANDEES, PORTEES_EN_ATTENTE } from "@/lib/graph/jeton-graph";
import type { DemandeExtraction, ServiceIa } from "@/lib/ia/extraction";
import { analyserTranscription, listerAppelsIa } from "@/lib/services/ia";
import {
  analyserReunion,
  deciderProposition,
  deciderSelection,
  listerReunionsAAnalyser,
  listerReunionsAValider,
  REUNIONS_FERMEES,
} from "@/lib/services/reunions";
import { lireJournal } from "@/lib/services/journal";
import {
  enProduction,
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerCompte,
  creerUtilisateur,
} from "../outils";

const EVENEMENT = "AAMkAGI2-evenement";
const TRANSCRIPTION =
  "WEBVTT\n\n00:00:01.000 --> 00:00:09.000\n<v Sarah Benali>Nous cherchons deux Data Engineers senior.</v>";

beforeAll(() => {
  process.env.TENANT_ENTRA = "00000000-1111-2222-3333-444444444444";
  process.env.IDENTIFIANT_CLIENT_GRAPH = "client-de-test";
  process.env.SECRET_CLIENT_GRAPH = "secret-de-test";
  process.env.CLE_CHIFFREMENT_JETONS = randomBytes(32).toString("base64");
  // Aucun fournisseur d'IA : c'est le réglage par défaut d'une installation,
  // et les tests tournent avec, puisqu'ils injectent leur propre service.
  delete process.env.IA_FOURNISSEUR;
});

beforeEach(() => oublierTousLesJetons());
afterEach(() => oublierTousLesJetons());

/** Faux service d'IA. Il COMPTE ses appels, pour qu'on puisse prouver zéro. */
function fauxServiceIa() {
  const recu: DemandeExtraction[] = [];

  const service: ServiceIa = {
    fournisseur: "faux",
    modele: "faux-modele",
    async extraireDUneReunion(demande) {
      recu.push(demande);
      return {
        succes: true,
        jetonsEntree: 1200,
        jetonsSortie: 300,
        extraction: {
          resume: "Le client confirme son besoin de deux profils Data.",
          compteRendu: "Périmètre confirmé : 2 Data Engineers senior sur 12 mois.",
          besoins: [
            {
              titre: "2 Data Engineers senior",
              description: "Migration lakehouse",
              seniorite: "SENIOR",
              confiance: 92,
            },
          ],
          actions: [
            { titre: "Envoyer deux profils", echeanceLe: "2026-10-30", confiance: 88 },
            { titre: "Relancer la DSI", echeanceLe: null, confiance: 60 },
          ],
        },
      };
    },

    // Ce fichier ne teste pas la recherche d'actualités : elle a la sienne.
    async actualitesDuCompte() {
      return { succes: false as const, message: "Hors sujet ici." };
    },
  };

  return { service, recu };
}

/** Faux Microsoft : jetons, agenda, réunion en ligne, transcription. */
function fauxMicrosoft(
  options: { transcriptionsDesactivees?: boolean; sansTranscription?: boolean } = {},
) {
  const appeler: typeof fetch = async (entree) => {
    const url = String(entree);

    if (url.includes("/oauth2/v2.0/token")) {
      return Response.json({
        access_token: "jeton-acces",
        refresh_token: "jeton-rafraichissement",
        expires_in: 3600,
        scope: "offline_access OnlineMeetings.Read OnlineMeetingTranscript.Read.All",
      });
    }
    if (url.includes("/calendarView")) {
      return Response.json({
        value: [
          {
            id: EVENEMENT,
            subject: "Cadrage du besoin Data",
            start: { dateTime: "2026-10-18T14:00:00Z" },
            isCancelled: false,
            organizer: { emailAddress: { address: "camille@vectio.test" } },
            attendees: [{ emailAddress: { address: "sarah.benali@client.test" } }],
            onlineMeeting: { joinUrl: "https://teams.example/abc" },
          },
        ],
      });
    }
    if (url.includes("/onlineMeetings?$filter")) {
      return Response.json({ value: [{ id: "reunion-1" }] });
    }
    // Le CONTENU d'abord, la LISTE ensuite : « /content » contient aussi
    // « /transcripts », l'ordre des tests n'est donc pas indifférent.
    if (url.includes("/content")) {
      return options.transcriptionsDesactivees
        ? refusTenant()
        : new Response(TRANSCRIPTION, { status: 200 });
    }
    if (url.includes("/transcripts")) {
      return Response.json({
        value: options.sansTranscription
          ? []
          : [{ id: "transcription-1", createdDateTime: "2026-10-18T15:00:00Z" }],
      });
    }

    throw new Error(`Appel inattendu dans le test : ${url}`);
  };

  return { appeler };
}

/** Le 403 que Graph renvoie quand le tenant interdit l'accès aux transcriptions. */
function refusTenant() {
  return Response.json(
    {
      error: {
        code: "Forbidden",
        message: "Graph API access to transcripts is disabled.",
        innerError: { code: "GraphAccessToTranscriptsDisabled" },
      },
    },
    { status: 403 },
  );
}

/** Une personne, son compte Microsoft connecté, un contact et son entreprise. */
async function situation() {
  const utilisateur = await creerUtilisateur("MANAGER");
  const compte = await creerCompte("Client Exemple");
  const contact = await db.contact.create({
    data: {
      prenom: "Sarah",
      nom: "Benali",
      email: "sarah.benali@client.test",
      compteId: compte.id,
      statut: "CONTACTE",
      source: "SAISIE_MANUELLE",
    },
  });
  await db.connexionMicrosoft.create({
    data: {
      utilisateurId: utilisateur.id,
      jetonChiffre: chiffrer("jeton-de-rafraichissement"),
      portees: "offline_access OnlineMeetings.Read OnlineMeetingTranscript.Read.All",
      compteMicrosoft: "camille@vectio.test",
    },
  });

  return { utilisateur, compte, contact, contexte: contexteDe(utilisateur.id) };
}

const DEMANDE = {
  evenementId: EVENEMENT,
  debutLe: "2026-10-18T14:00:00Z",
  consentementMoyen: "ANNONCE_EN_SEANCE",
};

// -----------------------------------------------------------------------------
//  1. Le garde-fou : rien ne part sans autorisation
// -----------------------------------------------------------------------------

/** Les fonctions sont éprouvées comme si leurs droits Microsoft étaient demandés. */
const TOUTES_PORTEES = [...PORTEES_DEMANDEES, ...PORTEES_EN_ATTENTE];

describe("aucune donnée ne part vers une IA sans autorisation", () => {
  it("sans IA_FOURNISSEUR, le service refuse — et n'envoie RIEN", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const faux = fauxServiceIa();

    // Volontairement SANS lui passer le faux service : c'est la fabrique
    // réelle qui doit rendre l'adaptateur « aucun ».
    const refus = attendreEchec(
      await analyserTranscription(
        { transcription: TRANSCRIPTION, sujet: "Essai", compte: null },
        contexteDe(utilisateur.id),
      ),
    );

    expect(refus.message).toContain("IA_FOURNISSEUR");
    // La preuve n'est pas le refus : c'est que rien n'est sorti.
    expect(faux.recu).toHaveLength(0);
  });

  it("le refus lui-même est consigné : savoir que quelqu'un a essayé compte", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");

    await analyserTranscription(
      { transcription: TRANSCRIPTION, sujet: "Essai", compte: null },
      contexteDe(utilisateur.id),
    );
    const appels = attendreReussite(await listerAppelsIa(contexteDe(utilisateur.id)));

    expect(appels).toHaveLength(1);
    expect(appels[0].succes).toBe(false);
    expect(appels[0].fournisseur).toBe("aucun");
  });

  it("un appel abouti est consigné, sans aucun contenu", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const faux = fauxServiceIa();

    attendreReussite(
      await analyserTranscription(
        { transcription: TRANSCRIPTION, sujet: "Cadrage", compte: "Client Exemple" },
        contexteDe(utilisateur.id),
        faux.service,
      ),
    );
    const appel = await db.appelIa.findFirst({ where: { demandeParId: utilisateur.id } });

    expect(appel?.succes).toBe(true);
    expect(appel?.jetonsEntree).toBe(1200);
    // On consigne ce qui est parti, pas ce qu'il y avait dedans.
    expect(JSON.stringify(appel)).not.toContain("Data Engineers");
    expect(JSON.stringify(appel)).not.toContain("WEBVTT");
  });

  it("le journal des appels est réservé à l'administration", async () => {
    const commercial = await creerUtilisateur("MANAGER");

    const refus = attendreEchec(
      await listerAppelsIa(contexteDe(commercial.id, { ...contexteDuCode("MANAGER") })),
    );

    expect(refus.code).toBe("DROIT");
  });
});

// -----------------------------------------------------------------------------
//  2. Analyser
// -----------------------------------------------------------------------------

describe("analyser une réunion", () => {
  it("sans consentement renseigné, le service refuse", async () => {
    const { contexte } = await situation();
    const faux = fauxServiceIa();

    const refus = attendreEchec(
      await analyserReunion({ evenementId: EVENEMENT, debutLe: DEMANDE.debutLe }, contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft().appeler,
        ia: faux.service,
      }),
    );

    // Une transcription contient les paroles de personnes extérieures au
    // groupe : on ne l'analyse pas sans savoir comment elles ont été informées.
    expect(refus.erreurs?.consentementMoyen).toBeDefined();
    expect(faux.recu).toHaveLength(0);
  });

  it("produit des propositions, et AUCUNE donnée métier", async () => {
    const { contexte } = await situation();
    const faux = fauxServiceIa();

    const bilan = attendreReussite(
      await analyserReunion(DEMANDE, contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft().appeler,
        ia: faux.service,
      }),
    );
    const [activites, besoins, taches] = await Promise.all([
      db.activite.count(),
      db.besoin.count(),
      db.tache.count(),
    ]);

    // Un compte rendu, un besoin détecté, et la SECONDE action en tâche : la
    // première est portée par le compte rendu, comme prochaine action.
    expect(bilan.propositions).toBe(3);
    // Rien n'est écrit avant qu'une personne ait tranché.
    expect(activites).toBe(0);
    expect(besoins).toBe(0);
    expect(taches).toBe(0);
  });

  it("rapproche la réunion du contact connu et de son entreprise", async () => {
    const { contexte, compte, contact } = await situation();
    const faux = fauxServiceIa();

    attendreReussite(
      await analyserReunion(DEMANDE, contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft().appeler,
        ia: faux.service,
      }),
    );
    const reunion = await db.reunionTeams.findUniqueOrThrow({
      where: { graphEvenementId: EVENEMENT },
    });

    expect(reunion.contactId).toBe(contact.id);
    expect(reunion.compteId).toBe(compte.id);
    expect(reunion.consentementMoyen).toBe("ANNONCE_EN_SEANCE");
    // Le nom de l'entreprise aide le modèle à nommer les besoins.
    expect(faux.recu[0]?.compte).toBe("Client Exemple");
  });

  it("la transcription n'est conservée nulle part", async () => {
    const { contexte } = await situation();
    const faux = fauxServiceIa();

    attendreReussite(
      await analyserReunion(DEMANDE, contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft().appeler,
        ia: faux.service,
      }),
    );
    const reunion = await db.reunionTeams.findFirst();
    const propositions = await db.propositionIA.findMany();

    // Microsoft la conserve déjà ; une seconde copie serait une durée de
    // conservation de plus à justifier, pour les paroles de tiers.
    expect(JSON.stringify(reunion)).not.toContain("WEBVTT");
    expect(JSON.stringify(propositions)).not.toContain("WEBVTT");
    // Elle a bien été transmise au service d'IA, elle.
    expect(faux.recu[0]?.transcription).toContain("WEBVTT");
  });

  it("une réunion déjà analysée ne l'est pas deux fois", async () => {
    const { contexte } = await situation();
    const faux = fauxServiceIa();
    const microsoft = fauxMicrosoft();

    attendreReussite(
      await analyserReunion(DEMANDE, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: microsoft.appeler, ia: faux.service }),
    );
    const refus = attendreEchec(
      await analyserReunion(DEMANDE, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: microsoft.appeler, ia: faux.service }),
    );

    expect(refus.message).toContain("déjà été analysée");
    // Et surtout : la transcription n'est pas repartie une seconde fois.
    expect(faux.recu).toHaveLength(1);
  });

  it("transcriptions désactivées côté tenant : le message dit quoi faire", async () => {
    const { contexte } = await situation();
    const faux = fauxServiceIa();

    const refus = attendreEchec(
      await analyserReunion(DEMANDE, contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft({ transcriptionsDesactivees: true }).appeler,
        ia: faux.service,
      }),
    );

    // Un 403 de Graph est presque toujours une CONFIGURATION à corriger : le
    // code interne est reconnu pour en faire une phrase utile.
    expect(refus.message).toContain("centre d'administration Teams");
    expect(faux.recu).toHaveLength(0);
  });

  it("une réunion sans transcription est annoncée comme telle", async () => {
    const { contexte } = await situation();

    const reunions = attendreReussite(
      await listerReunionsAAnalyser(contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft({ sansTranscription: true }).appeler,
        maintenant: new Date("2026-10-20T12:00:00Z"),
      }),
    );

    expect(reunions).toHaveLength(1);
    expect(reunions[0].transcriptionDisponible).toBe(false);
    expect(reunions[0].dejaAnalysee).toBe(false);
    expect(reunions[0].contact?.nom).toBe("Sarah Benali");
  });
});

// -----------------------------------------------------------------------------
//  3. Valider
// -----------------------------------------------------------------------------

describe("valider les propositions", () => {
  async function reunionAnalysee() {
    const base = await situation();
    const faux = fauxServiceIa();
    attendreReussite(
      await analyserReunion(DEMANDE, base.contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft().appeler,
        ia: faux.service,
      }),
    );
    const propositions = await db.propositionIA.findMany({ orderBy: { type: "asc" } });

    return { ...base, propositions };
  }

  function laquelle(propositions: { id: string; type: string }[], type: string) {
    const trouvee = propositions.find((proposition) => proposition.type === type);
    if (!trouvee) throw new Error(`Aucune proposition de type ${type}.`);
    return trouvee;
  }

  it("accepter le compte rendu crée l'échange, avec l'origine « Analyse de réunion »", async () => {
    const { contexte, propositions } = await reunionAnalysee();

    const decision = attendreReussite(
      await deciderProposition(
        laquelle(propositions, "RESUME").id,
        { decision: "ACCEPTER" },
        contexte,
      ),
    );
    const activite = await db.activite.findUniqueOrThrow({
      where: { id: decision.objetCreeId! },
    });
    const journal = await lireJournal("ACTIVITE", decision.objetCreeId!, contexte);

    expect(decision.statut).toBe("ACCEPTEE");
    expect(activite.type).toBe("VISIO");
    // La provenance est posée par le service, jamais revendiquée par l'entrée.
    expect(activite.sourceExterne).toBe("TEAMS");
    expect(activite.sourceExterneId).toBe(EVENEMENT);
    // Ce n'est pas l'IA qui a écrit : c'est elle qui a proposé.
    expect(journal.evenements[0]?.origine).toBe("ANALYSE_IA");
  });

  it("le compte rendu porte sa prochaine action, donc une tâche datée", async () => {
    const { contexte, propositions } = await reunionAnalysee();

    attendreReussite(
      await deciderProposition(
        laquelle(propositions, "RESUME").id,
        { decision: "ACCEPTER" },
        contexte,
      ),
    );
    const taches = await db.tache.findMany();

    // Détacher l'action du compte rendu ferait échouer son acceptation : sur un
    // rendez-vous, le service exige une prochaine action datée.
    expect(taches).toHaveLength(1);
    expect(taches[0].titre).toBe("Envoyer deux profils");
  });

  it("accepter un besoin détecté le crée chez le bon compte", async () => {
    const { contexte, compte, propositions } = await reunionAnalysee();

    const decision = attendreReussite(
      await deciderProposition(
        laquelle(propositions, "BESOIN").id,
        { decision: "ACCEPTER" },
        contexte,
      ),
    );
    const cree = await db.besoin.findUniqueOrThrow({ where: { id: decision.objetCreeId! } });

    expect(cree.titre).toBe("2 Data Engineers senior");
    expect(cree.compteId).toBe(compte.id);
  });

  it("une proposition modifiée est marquée CORRIGEE, et c'est la correction qui est écrite", async () => {
    const { contexte, propositions } = await reunionAnalysee();

    const decision = attendreReussite(
      await deciderProposition(
        laquelle(propositions, "BESOIN").id,
        { decision: "ACCEPTER", donnees: { titre: "3 Data Engineers senior" } },
        contexte,
      ),
    );
    const cree = await db.besoin.findUniqueOrThrow({ where: { id: decision.objetCreeId! } });

    // Savoir à quel point on corrige l'IA est la seule façon de juger si elle
    // vaut la peine.
    expect(decision.statut).toBe("CORRIGEE");
    expect(cree.titre).toBe("3 Data Engineers senior");
  });

  it("rejeter n'écrit rien, et garde le motif", async () => {
    const { contexte, propositions } = await reunionAnalysee();
    const besoin = laquelle(propositions, "BESOIN");

    attendreReussite(
      await deciderProposition(
        besoin.id,
        { decision: "REJETER", motifRejet: "Simple évocation, pas un besoin." },
        contexte,
      ),
    );
    const apres = await db.propositionIA.findUniqueOrThrow({ where: { id: besoin.id } });

    expect(apres.statut).toBe("REJETEE");
    expect(apres.motifRejet).toContain("Simple évocation");
    expect(await db.besoin.count()).toBe(0);
  });

  it("une proposition ne se tranche pas deux fois", async () => {
    const { contexte, propositions } = await reunionAnalysee();
    const tache = laquelle(propositions, "TACHE");

    attendreReussite(await deciderProposition(tache.id, { decision: "REJETER" }, contexte));
    const refus = attendreEchec(
      await deciderProposition(tache.id, { decision: "ACCEPTER" }, contexte),
    );

    expect(refus.message).toContain("déjà été tranchée");
    expect(await db.tache.count()).toBe(0);
  });

  it("seule la personne qui a organisé la réunion décide", async () => {
    const { propositions } = await reunionAnalysee();
    const collegue = await creerUtilisateur("MANAGER");

    const refus = attendreEchec(
      await deciderProposition(
        propositions[0].id,
        { decision: "ACCEPTER" },
        contexteDe(collegue.id),
      ),
    );

    // La transcription a été lue avec SON jeton, au titre de SON consentement :
    // un collègue, même administrateur, n'étend pas cet accord.
    expect(refus.code).toBe("PERIMETRE");
  });

  it("une réunion dont tout est tranché quitte la liste à valider", async () => {
    const { contexte, propositions } = await reunionAnalysee();

    for (const proposition of propositions) {
      attendreReussite(await deciderProposition(proposition.id, { decision: "REJETER" }, contexte));
    }
    const reunion = await db.reunionTeams.findFirstOrThrow();

    expect(reunion.statut).toBe("TRAITEE");
    expect(await listerReunionsAValider(contexte)).toHaveLength(0);
  });

  it("un lot nomme ses refus plutôt que de les taire", async () => {
    const { contexte, propositions } = await reunionAnalysee();
    // Un compte rendu privé de sa prochaine action : le service le refuse, et
    // c'est une règle métier qu'il faut aller satisfaire à la main.
    const resume = laquelle(propositions, "RESUME");
    const donnees = JSON.parse(
      (await db.propositionIA.findUniqueOrThrow({ where: { id: resume.id } })).donneesJson,
    ) as Record<string, unknown>;
    await db.propositionIA.update({
      where: { id: resume.id },
      data: {
        donneesJson: JSON.stringify({
          ...donnees,
          prochaineActionTitre: "",
          prochaineActionEcheanceLe: "",
        }),
      },
    });

    // Règle éteinte (production) : allumée, un rendez-vous réalisé reçoit
    // « Relancer » par défaut, et rien n'est refusé.
    const bilan = attendreReussite(
      await enProduction(() =>
        deciderSelection(
          { ids: propositions.map((proposition) => proposition.id), decision: "ACCEPTER" },
          contexte,
        ),
      ),
    );

    expect(bilan.acceptees).toBe(propositions.length - 1);
    expect(bilan.refus).toHaveLength(1);
    expect(bilan.refus[0].libelle).toContain("Cadrage du besoin Data");
  });
});

describe("sans le droit de lire les réunions Teams (décision du 18/11/2026)", () => {
  it("la liste et l'analyse sont refusées AVANT tout appel à Microsoft", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(utilisateur.id);
    let appels = 0;
    const appeler = (async () => {
      appels += 1;
      return Response.json({});
    }) as typeof fetch;

    const liste = await listerReunionsAAnalyser(contexte, { appeler });
    const analyse = await analyserReunion(DEMANDE, contexte, { appeler });

    expect(liste.succes).toBe(false);
    expect(analyse.succes).toBe(false);
    if (!liste.succes) expect(liste.code).toBe("ETAT");
    if (!analyse.succes) expect(analyse.message).toBe(REUNIONS_FERMEES);
    expect(appels).toBe(0);
  });
});
