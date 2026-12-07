/**
 * =============================================================================
 *  Remontée Outlook
 * =============================================================================
 *  Le test le plus important de ce fichier n'est pas qu'un email se consigne,
 *  c'est qu'un RENDEZ-VOUS NE SE CONSIGNE PAS TOUT SEUL.
 *
 *  Un email est un fait : il ne porte aucune marche de l'entonnoir, rien
 *  n'est à décider. Une entrée d'agenda prouve qu'un rendez-vous a été
 *  planifié, pas qu'il a eu lieu ni ce qu'il en est sorti — l'écrire comme un
 *  P+ remplirait le pilotage de rendez-vous jamais tenus, et contournerait la
 *  règle qui exige sur ces marches un compte rendu et une prochaine action
 *  datée (section 3 bis de la vision).
 *
 *  Tout tourne contre un faux Microsoft : ni tenant, ni réseau.
 * =============================================================================
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { chiffrer } from "@/lib/graph/chiffrement";
import { oublierTousLesJetons, PORTEES_DEMANDEES, PORTEES_EN_ATTENTE } from "@/lib/graph/jeton-graph";
import {
  consignerRendezVous,
  JOURS_MAX,
  remonterEchanges,
} from "@/lib/services/outlook";
import { attendreEchec, attendreReussite, contexteDe, creerCompte, creerUtilisateur, enProduction } from "../outils";

beforeAll(() => {
  process.env.TENANT_ENTRA = "00000000-1111-2222-3333-444444444444";
  process.env.IDENTIFIANT_CLIENT_GRAPH = "client-de-test";
  process.env.SECRET_CLIENT_GRAPH = "secret-de-test";
  process.env.CLE_CHIFFREMENT_JETONS = randomBytes(32).toString("base64");
});

beforeEach(() => oublierTousLesJetons());
afterEach(() => oublierTousLesJetons());

const MAINTENANT = new Date("2026-10-20T12:00:00Z");

type Boite = {
  recus?: Record<string, unknown>[];
  envoyes?: Record<string, unknown>[];
  evenements?: Record<string, unknown>[];
};

/** Faux Microsoft : le point de terminaison des jetons, puis Graph. */
function fauxMicrosoft(boite: Boite = {}) {
  const urlsAppelees: string[] = [];

  const appeler: typeof fetch = async (entree) => {
    const url = String(entree);
    urlsAppelees.push(url);

    if (url.includes("/oauth2/v2.0/token")) {
      return Response.json({
        access_token: "jeton-acces",
        refresh_token: "jeton-rafraichissement",
        expires_in: 3600,
        scope: "offline_access User.Read Mail.Read Calendars.Read",
      });
    }
    if (url.includes("/mailFolders/inbox/messages")) {
      return Response.json({ value: boite.recus ?? [] });
    }
    if (url.includes("/mailFolders/sentitems/messages")) {
      return Response.json({ value: boite.envoyes ?? [] });
    }
    if (url.includes("/calendarView")) {
      return Response.json({ value: boite.evenements ?? [] });
    }

    throw new Error(`Appel inattendu dans le test : ${url}`);
  };

  return { appeler, urlsAppelees };
}

function message(donnees: {
  id: string;
  sujet: string;
  adresse: string;
  date?: string;
  recu?: boolean;
}) {
  const quand = donnees.date ?? "2026-10-19T09:00:00Z";
  return donnees.recu
    ? {
        id: donnees.id,
        subject: donnees.sujet,
        receivedDateTime: quand,
        from: { emailAddress: { address: donnees.adresse } },
        toRecipients: [{ emailAddress: { address: "camille@vectio.test" } }],
      }
    : {
        id: donnees.id,
        subject: donnees.sujet,
        sentDateTime: quand,
        from: { emailAddress: { address: "camille@vectio.test" } },
        toRecipients: [{ emailAddress: { address: donnees.adresse } }],
      };
}

function evenement(donnees: {
  id: string;
  sujet: string;
  adresse: string;
  annule?: boolean;
  enLigne?: boolean;
}) {
  return {
    id: donnees.id,
    subject: donnees.sujet,
    start: { dateTime: "2026-10-18T14:00:00Z" },
    isCancelled: donnees.annule ?? false,
    organizer: { emailAddress: { address: "camille@vectio.test" } },
    attendees: [{ emailAddress: { address: donnees.adresse } }],
    ...(donnees.enLigne ? { onlineMeeting: { joinUrl: "https://teams.example/abc" } } : {}),
  };
}

/** Une personne du CRM, son compte Microsoft connecté, et un contact connu. */
async function situation(adresseDuContact = "sarah.benali@client.test") {
  const utilisateur = await creerUtilisateur("MANAGER");
  const compte = await creerCompte("Client Exemple");
  const contact = await db.contact.create({
    data: {
      prenom: "Sarah",
      nom: "Benali",
      email: adresseDuContact,
      compteId: compte.id,
      statut: "CONTACTE",
      source: "SAISIE_MANUELLE",
    },
  });
  await db.connexionMicrosoft.create({
    data: {
      utilisateurId: utilisateur.id,
      jetonChiffre: chiffrer("jeton-de-rafraichissement"),
      portees: "offline_access User.Read Mail.Read Calendars.Read",
      compteMicrosoft: "camille@vectio.test",
    },
  });

  return { utilisateur, compte, contact, contexte: contexteDe(utilisateur.id) };
}

/** Les fonctions sont éprouvées comme si leurs droits Microsoft étaient demandés. */
const TOUTES_PORTEES = [...PORTEES_DEMANDEES, ...PORTEES_EN_ATTENTE];

describe("les emails se consignent tout seuls", () => {
  it("un email envoyé à un contact connu devient un échange SORTANT", async () => {
    const { contexte, contact, compte } = await situation();
    const faux = fauxMicrosoft({
      envoyes: [message({ id: "msg-1", sujet: "Envoi de deux profils", adresse: contact.email! })],
    });

    const bilan = attendreReussite(
      await remonterEchanges({}, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: faux.appeler, maintenant: MAINTENANT }),
    );
    const activites = await db.activite.findMany({ where: { contactId: contact.id } });

    expect(bilan.emailsConsignes).toBe(1);
    expect(activites).toHaveLength(1);
    expect(activites[0].type).toBe("EMAIL");
    expect(activites[0].sens).toBe("SORTANT");
    expect(activites[0].sujet).toBe("Envoi de deux profils");
    // L'entreprise du contact est reprise : l'échange compte pour le compte.
    expect(activites[0].compteId).toBe(compte.id);
    expect(activites[0].sourceExterne).toBe("OUTLOOK_EMAIL");
  });

  it("un email reçu devient un échange ENTRANT, et le sens ne se devine pas", async () => {
    const { contexte, contact } = await situation();
    const faux = fauxMicrosoft({
      recus: [
        message({ id: "msg-2", sujet: "Question", adresse: contact.email!, recu: true }),
      ],
    });

    attendreReussite(
      await remonterEchanges({}, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: faux.appeler, maintenant: MAINTENANT }),
    );
    const activite = await db.activite.findFirst({ where: { sourceExterneId: "msg-2" } });

    // Un signal entrant n'a pas la même valeur qu'un cold call sortant : il
    // vient des dossiers, jamais d'une comparaison d'adresses.
    expect(activite?.sens).toBe("ENTRANT");
  });

  it("LE CORPS DU MESSAGE N'EST JAMAIS DEMANDÉ", async () => {
    const { contexte, contact } = await situation();
    const faux = fauxMicrosoft({
      envoyes: [message({ id: "msg-3", sujet: "Objet", adresse: contact.email! })],
    });

    attendreReussite(
      await remonterEchanges({}, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: faux.appeler, maintenant: MAINTENANT }),
    );
    const activite = await db.activite.findFirst({ where: { sourceExterneId: "msg-3" } });

    // Ce qu'on ne demande pas ne peut ni traîner dans un journal de serveur,
    // ni partir par erreur vers un service d'IA.
    const appelsMessages = faux.urlsAppelees.filter((url) => url.includes("/messages"));
    for (const url of appelsMessages) {
      expect(url).toContain("$select=");
      expect(url).not.toContain("body");
    }
    expect(activite?.compteRendu).toBeNull();
  });

  it("relancer la remontée ne double pas l'historique", async () => {
    const { contexte, contact } = await situation();
    const boite = {
      envoyes: [message({ id: "msg-4", sujet: "Relance", adresse: contact.email! })],
    };

    const premier = attendreReussite(
      await remonterEchanges({}, contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft(boite).appeler,
        maintenant: MAINTENANT,
      }),
    );
    const second = attendreReussite(
      await remonterEchanges({}, contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft(boite).appeler,
        maintenant: MAINTENANT,
      }),
    );
    const activites = await db.activite.findMany({ where: { sourceExterneId: "msg-4" } });

    expect(premier.emailsConsignes).toBe(1);
    expect(second.emailsConsignes).toBe(0);
    expect(second.emailsDejaConnus).toBe(1);
    expect(activites).toHaveLength(1);
  });

  it("un interlocuteur inconnu est écarté, et annoncé", async () => {
    const { contexte } = await situation();
    const faux = fauxMicrosoft({
      envoyes: [message({ id: "msg-5", sujet: "Prospection", adresse: "inconnu@ailleurs.test" })],
    });

    const bilan = attendreReussite(
      await remonterEchanges({}, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: faux.appeler, maintenant: MAINTENANT }),
    );

    // Annoncé plutôt que passé sous silence : on peut créer le contact et
    // relancer.
    expect(bilan.emailsConsignes).toBe(0);
    expect(bilan.interlocuteursInconnus).toBe(1);
  });
});

describe("les rendez-vous NE se consignent PAS tout seuls", () => {
  it("un rendez-vous est proposé, pas écrit", async () => {
    const { contexte, contact } = await situation();
    const faux = fauxMicrosoft({
      evenements: [evenement({ id: "rdv-1", sujet: "Cadrage du besoin", adresse: contact.email! })],
    });

    const bilan = attendreReussite(
      await remonterEchanges({}, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: faux.appeler, maintenant: MAINTENANT }),
    );
    const activites = await db.activite.findMany({ where: { sourceExterneId: "rdv-1" } });

    expect(bilan.rendezVousAConsigner).toHaveLength(1);
    expect(bilan.rendezVousAConsigner[0].sujet).toBe("Cadrage du besoin");
    expect(bilan.rendezVousAConsigner[0].contact.nom).toBe("Sarah Benali");
    // RIEN n'est écrit : un agenda ne dit pas ce qui s'est dit.
    expect(activites).toHaveLength(0);
  });

  it("une réunion Teams est signalée comme telle", async () => {
    const { contexte, contact } = await situation();
    const faux = fauxMicrosoft({
      evenements: [
        evenement({ id: "rdv-2", sujet: "Point hebdo", adresse: contact.email!, enLigne: true }),
      ],
    });

    const bilan = attendreReussite(
      await remonterEchanges({}, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: faux.appeler, maintenant: MAINTENANT }),
    );

    expect(bilan.rendezVousAConsigner[0].enLigne).toBe(true);
  });

  it("un rendez-vous ANNULÉ n'a pas eu lieu : il n'est pas proposé", async () => {
    const { contexte, contact } = await situation();
    const faux = fauxMicrosoft({
      evenements: [
        evenement({ id: "rdv-3", sujet: "Annulé", adresse: contact.email!, annule: true }),
      ],
    });

    const bilan = attendreReussite(
      await remonterEchanges({}, contexte, { porteesDemandees: TOUTES_PORTEES, appeler: faux.appeler, maintenant: MAINTENANT }),
    );

    // Les compter ferait de l'entonnoir une liste d'intentions.
    expect(bilan.rendezVousAConsigner).toHaveLength(0);
  });
});

describe("consigner un rendez-vous complété", () => {
  it("écrit l'échange, sa marche d'entonnoir et sa prochaine action", async () => {
    const { contexte, contact, compte } = await situation();

    const resultat = attendreReussite(
      await consignerRendezVous(
        {
          sourceId: "rdv-10",
          sujet: "Cadrage du besoin",
          dateActivite: "2026-10-18T14:00",
          contactId: contact.id,
          compteId: compte.id,
          compteRendu: "Périmètre confirmé, budget validé.",
          prochaineActionTitre: "Envoyer deux profils",
          prochaineActionEcheanceLe: "2026-10-25T09:00",
        },
        contexte,
      ),
    );

    const activite = await db.activite.findUnique({ where: { id: resultat.id } });
    const taches = await db.tache.findMany({ where: { contactId: contact.id } });

    expect(activite?.sourceExterne).toBe("OUTLOOK_RDV");
    // Le compte est un PROSPECT : un rendez-vous y est un P+.
    expect(activite?.etapeBusiness).toBe("P_PLUS");
    // La prochaine action naît dans la même transaction que l'échange.
    expect(taches.map((tache) => tache.titre)).toContain("Envoyer deux profils");
  });

  it("sans compte rendu, la règle du projet refuse — la remontée ne la contourne pas", async () => {
    const { contexte, contact, compte } = await situation();

    // Règle éteinte (production) : allumée, le compte rendu est facultatif.
    const refus = attendreEchec(
      await enProduction(() => consignerRendezVous(
        {
          sourceId: "rdv-11",
          sujet: "Cadrage",
          dateActivite: "2026-10-18T14:00",
          contactId: contact.id,
          compteId: compte.id,
          prochaineActionTitre: "Envoyer deux profils",
          prochaineActionEcheanceLe: "2026-10-25T09:00",
        },
        contexte,
      )),
    );

    expect(refus.message).toContain("compte rendu");
    expect(refus.erreurs?.compteRendu).toBeDefined();
  });

  it("deux fois le même rendez-vous : le second est refusé", async () => {
    const { contexte, contact, compte } = await situation();
    const entree = {
      sourceId: "rdv-12",
      sujet: "Cadrage",
      dateActivite: "2026-10-18T14:00",
      contactId: contact.id,
      compteId: compte.id,
      compteRendu: "Court mais réel.",
      prochaineActionTitre: "Rappeler",
      prochaineActionEcheanceLe: "2026-10-25T09:00",
    };

    attendreReussite(await consignerRendezVous(entree, contexte));
    const refus = attendreEchec(await consignerRendezVous(entree, contexte));

    expect(refus.message).toContain("déjà consigné");
  });
});

describe("ce qu'il faut avant de remonter quoi que ce soit", () => {
  it("sans compte Microsoft connecté, le message dit quoi faire", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");

    const refus = attendreEchec(
      await remonterEchanges({}, contexteDe(utilisateur.id), {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft().appeler,
        maintenant: MAINTENANT,
      }),
    );

    expect(refus.message).toContain("Connectez votre compte Microsoft");
  });

  it("sans identité dans le CRM, on ne remonte rien", async () => {
    const refus = attendreEchec(
      await remonterEchanges({}, contexteDe(null), {
        porteesDemandees: TOUTES_PORTEES, appeler: fauxMicrosoft().appeler,
        maintenant: MAINTENANT,
      }),
    );

    expect(refus.code).toBe("DROIT");
  });

  it("la fenêtre demandée est bornée, quoi qu'on demande", async () => {
    const { contexte } = await situation();
    const faux = fauxMicrosoft();

    attendreReussite(
      await remonterEchanges({ jours: 10_000 }, contexte, {
        porteesDemandees: TOUTES_PORTEES, appeler: faux.appeler,
        maintenant: MAINTENANT,
      }),
    );

    // Sans cette borne, un premier usage lirait dix ans de boîte mail.
    const vue = faux.urlsAppelees.find((url) => url.includes("/calendarView")) ?? "";
    const debut = new Date(
      decodeURIComponent(vue.match(/startDateTime=([^&]+)/)?.[1] ?? ""),
    );
    const jours = Math.round((MAINTENANT.getTime() - debut.getTime()) / 86_400_000);

    expect(jours).toBe(JOURS_MAX);
  });
});

describe("sans le droit de lire les emails (décision du 18/11/2026)", () => {
  it("seuls les rendez-vous remontent, et AUCUN email n'est demandé à Microsoft", async () => {
    const { contexte, contact } = await situation();
    const faux = fauxMicrosoft({
      envoyes: [message({ id: "msg-ferme", sujet: "Ne doit pas remonter", adresse: contact.email! })],
      evenements: [evenement({ id: "rdv-ouvert", sujet: "Point d'étape", adresse: contact.email! })],
    });

    // Les portées par défaut : celles que le CRM demande réellement.
    const bilan = attendreReussite(
      await remonterEchanges({}, contexte, { appeler: faux.appeler, maintenant: MAINTENANT }),
    );

    expect(bilan.emailsFermes).toBe(true);
    expect(bilan.emailsConsignes).toBe(0);
    expect(bilan.rendezVousAConsigner.map((rdv) => rdv.sourceId)).toEqual(["rdv-ouvert"]);
    expect(faux.urlsAppelees.some((url) => url.includes("/messages"))).toBe(false);
    expect(await db.activite.count({ where: { sourceExterneId: "msg-ferme" } })).toBe(0);
  });
});
