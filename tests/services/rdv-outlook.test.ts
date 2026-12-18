/**
 * =============================================================================
 *  Rendez-vous de l'agenda Outlook, à confirmer en P+ dans Ma journée
 * =============================================================================
 *  Le jumeau de `rdv-flunter.test.ts`. Ce qu'on éprouve, dans les deux sens :
 *    - un RDV avec un contact connu apparaît chez CELUI dont c'est l'agenda ;
 *    - « Consigner » crée le P+ à son nom, compte rendu et prochaine action
 *      compris, et le RDV ne réapparaît plus (idempotence par la base) ;
 *    - RIEN n'est écrit sans confirmation ;
 *    - un contact opposé ou hors de vue n'est jamais nommé ;
 *    - coupe-circuit éteint : la lecture ne rend rien, la confirmation est
 *      « introuvable ».
 *  Tout tourne contre un faux Microsoft : ni tenant, ni réseau.
 * =============================================================================
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { chiffrer } from "@/lib/graph/chiffrement";
import { oublierTousLesJetons } from "@/lib/graph/jeton-graph";
import { INTERRUPTEURS } from "@/lib/interrupteurs";
import { confirmerRdvOutlook, lireRdvOutlookAConfirmer, type LectureRdvOutlook } from "@/lib/services/rdv-outlook";
import { consignerRendezVous, remonterEchanges } from "@/lib/services/outlook";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur, enProduction } from "../outils";

beforeAll(() => {
  process.env.TENANT_ENTRA = "00000000-1111-2222-3333-444444444444";
  process.env.IDENTIFIANT_CLIENT_GRAPH = "client-de-test";
  process.env.SECRET_CLIENT_GRAPH = "secret-de-test";
  process.env.CLE_CHIFFREMENT_JETONS = randomBytes(32).toString("base64");
});
beforeEach(() => oublierTousLesJetons());
afterEach(() => oublierTousLesJetons());

const MAINTENANT = new Date("2026-12-18T09:00:00Z");
const unique = () => Math.random().toString(36).slice(2, 10);

type Evenement = { id: string; sujet: string; adresses: string[]; debut?: string; annule?: boolean };

/** Faux Microsoft : le point de terminaison des jetons, puis l'agenda. */
function fauxMicrosoft(evenements: Evenement[] = []) {
  const urlsAppelees: string[] = [];
  const appeler: typeof fetch = async (entree) => {
    const url = String(entree);
    urlsAppelees.push(url);
    if (url.includes("/oauth2/v2.0/token")) {
      return Response.json({
        access_token: "jeton-acces",
        refresh_token: "jeton-rafraichissement",
        expires_in: 3600,
        scope: "offline_access User.Read Calendars.Read Mail.Send",
      });
    }
    if (url.includes("/calendarView")) {
      return Response.json({
        value: evenements.map((e) => ({
          id: e.id,
          subject: e.sujet,
          start: { dateTime: e.debut ?? "2026-12-16T14:00:00Z" },
          isCancelled: e.annule ?? false,
          organizer: { emailAddress: { address: "moi@vectio.test" } },
          attendees: e.adresses.map((address) => ({ emailAddress: { address } })),
        })),
      });
    }
    throw new Error(`Appel inattendu dans le test : ${url}`);
  };
  return { appeler, urlsAppelees };
}

/** Une personne du CRM dont le compte Microsoft est connecté. */
async function connecte(prenom = "Camille") {
  const utilisateur = await creerUtilisateur("MANAGER", { prenom });
  await db.connexionMicrosoft.create({
    data: {
      utilisateurId: utilisateur.id,
      jetonChiffre: chiffrer("jeton-de-rafraichissement"),
      portees: "offline_access User.Read Calendars.Read Mail.Send",
      compteMicrosoft: "moi@vectio.test",
    },
  });
  return utilisateur;
}

/** Un contact du CRM, suivi par `porteurId`, avec son adresse. */
async function contactConnu(porteurId: string | null, options: { optOut?: boolean } = {}) {
  const compte = await creerCompte(`Client ${unique()}`);
  if (porteurId) await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: porteurId } });
  const contact = await creerContact({
    nom: `Interlocuteur ${unique()}`,
    email: `contact-${unique()}@client.test`,
    compteId: compte.id,
    proprietaireId: porteurId,
    optOut: options.optOut ?? false,
  });
  return { contact, compte };
}

function ok(lecture: LectureRdvOutlook) {
  if (lecture.etat !== "ok") throw new Error(`Lecture inattendue : ${JSON.stringify(lecture)}`);
  return lecture;
}

describe("RDV Outlook à confirmer : qui le voit", () => {
  it("un RDV avec un contact connu apparaît dans la Ma journée de celui dont c'est l'agenda, pas chez un collègue", async () => {
    const moi = await connecte();
    const collegue = await connecte("Chloé");
    const { contact, compte } = await contactConnu(moi.id);
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Point découverte", adresses: [contact.email!, "moi@vectio.test"] }]);

    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    expect(lecture.total).toBe(1);
    expect(lecture.lignes[0]).toMatchObject({
      sourceId: id,
      sujet: "Point découverte",
      contact: { id: contact.id, compte: { id: compte.id } },
    });

    // L'agenda du collègue est le sien : il ne contient pas ce rendez-vous.
    const chezLui = ok(await lireRdvOutlookAConfirmer(contexteDUn(collegue), { appeler: fauxMicrosoft([]).appeler, maintenant: MAINTENANT }));
    expect(chezLui.total).toBe(0);
  });

  it("ne demande à Microsoft ni la description ni le lieu (règle 25)", async () => {
    const moi = await connecte();
    const faux = fauxMicrosoft([]);
    await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT });
    const agenda = faux.urlsAppelees.find((url) => url.includes("/calendarView"));
    expect(agenda).toContain("$select=");
    expect(agenda).not.toMatch(/body|location|attachments/i);
  });

  it("une réunion interne ne compte pas ; un externe inconnu est listé à part, sans être consignable", async () => {
    const moi = await connecte();
    const faux = fauxMicrosoft([
      { id: `interne-${unique()}`, sujet: "Point d'équipe", adresses: ["collegue@vectio.test"] },
      { id: `inconnu-${unique()}`, sujet: "Café prospect", adresses: ["inconnu@ailleurs.test"] },
    ]);
    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    expect(lecture.total).toBe(0);
    expect(lecture.totalInconnus).toBe(1);
    expect(lecture.inconnus[0].sujet).toBe("Café prospect");

    const refus = attendreEchec(
      await confirmerRdvOutlook({ sourceId: lecture.inconnus[0].sourceId }, contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }),
    );
    expect(refus.message).toContain("pas un contact du CRM");
  });

  it("un contact opposé n'est jamais proposé, ni comme inconnu (règle 4)", async () => {
    const moi = await connecte();
    const { contact } = await contactConnu(moi.id, { optOut: true });
    const faux = fauxMicrosoft([{ id: `evt-${unique()}`, sujet: "RDV", adresses: [contact.email!] }]);
    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    expect(lecture.total).toBe(0);
    expect(lecture.totalInconnus).toBe(0);
  });

  it("un contact hors de vue n'est pas nommé : le RDV se lit comme celui d'un inconnu (règle 17)", async () => {
    const moi = await connecte();
    const autre = await creerUtilisateur("MANAGER", { prenom: "Autre" });
    const { contact } = await contactConnu(autre.id);
    const faux = fauxMicrosoft([{ id: `evt-${unique()}`, sujet: "RDV", adresses: [contact.email!] }]);
    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    expect(lecture.total).toBe(0);
    expect(JSON.stringify(lecture)).not.toContain(contact.nom);
  });

  it("sans compte Microsoft connecté : « non connecté », et rien n'est demandé à Microsoft", async () => {
    const sans = await creerUtilisateur("MANAGER");
    const faux = fauxMicrosoft([]);
    const lecture = await lireRdvOutlookAConfirmer(contexteDUn(sans), { appeler: faux.appeler, maintenant: MAINTENANT });
    expect(lecture.etat).toBe("non-connecte");
    expect(faux.urlsAppelees).toHaveLength(0);
  });

  it("en « voir comme » : rien n'est lu, l'agenda de l'autre reste fermé", async () => {
    const moi = await connecte();
    const observe = {
      ...contexteDUn(moi),
      observateur: { utilisateurId: "quelquun", prenom: "Chloé", nom: "Martin", depuisLe: MAINTENANT },
    };
    const faux = fauxMicrosoft([]);
    expect((await lireRdvOutlookAConfirmer(observe, { appeler: faux.appeler, maintenant: MAINTENANT })).etat).toBe("ferme");
    expect(faux.urlsAppelees).toHaveLength(0);
  });
});

describe("RDV Outlook à confirmer : rien n'est écrit sans confirmation", () => {
  it("lire l'agenda n'écrit ni échange, ni tâche", async () => {
    const moi = await connecte();
    const { contact } = await contactConnu(moi.id);
    const faux = fauxMicrosoft([{ id: `evt-${unique()}`, sujet: "RDV", adresses: [contact.email!] }]);
    const avant = { activites: await db.activite.count(), taches: await db.tache.count() };
    ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    expect({ activites: await db.activite.count(), taches: await db.tache.count() }).toEqual(avant);
  });
});

describe("RDV Outlook à confirmer : « Consigner le P+ »", () => {
  it("crée le P+ à son nom, avec compte rendu et prochaine action ; le RDV ne réapparaît plus", async () => {
    const moi = await connecte();
    const { contact, compte } = await contactConnu(moi.id);
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Point découverte", adresses: [contact.email!] }]);
    const options = { appeler: faux.appeler, maintenant: MAINTENANT };

    const rdv = attendreReussite(
      await confirmerRdvOutlook(
        {
          sourceId: id,
          compteRendu: "Deux besoins Java en janvier",
          prochaineActionTitre: "Envoyer deux profils",
          prochaineActionEcheanceLe: "2026-12-22",
        },
        contexteDUn(moi),
        options,
      ),
    );
    expect(rdv).toMatchObject({
      type: "RDV",
      etapeBusiness: "P_PLUS",
      etatRendezVous: "REALISE",
      auteurId: moi.id,
      contactId: contact.id,
      compteId: compte.id,
      sujet: "Point découverte",
      compteRendu: "Deux besoins Java en janvier",
      sourceExterne: "OUTLOOK_RDV",
      sourceExterneId: id,
    });
    // Date, objet et contact viennent d'Outlook, pas de la demande.
    expect(rdv.dateActivite.toISOString()).toBe("2026-12-16T14:00:00.000Z");
    const action = await db.tache.findFirst({ where: { contactId: contact.id, titre: "Envoyer deux profils" } });
    expect(action?.assigneAId).toBe(moi.id);

    // Consigné : il disparaît, et le rejouer ne double rien.
    expect(ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options)).total).toBe(0);
    attendreEchec(await confirmerRdvOutlook({ sourceId: id }, contexteDUn(moi), options));
    expect(await db.activite.count({ where: { sourceExterneId: id } })).toBe(1);
  });

  it("un RDV à venir se consigne en P+ « pris », sans rien exiger", async () => {
    const moi = await connecte();
    const { contact } = await contactConnu(moi.id);
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Déjeuner", adresses: [contact.email!], debut: "2026-12-23T11:00:00Z" }]);
    const rdv = attendreReussite(await confirmerRdvOutlook({ sourceId: id }, contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    expect(rdv).toMatchObject({ etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", auteurId: moi.id });
  });

  it("refusée en « voir comme », et à qui n'a pas ce RDV dans son agenda", async () => {
    const moi = await connecte();
    const collegue = await connecte("Chloé");
    const { contact } = await contactConnu(null);
    const id = `evt-${unique()}`;
    const avecLeRdv = fauxMicrosoft([{ id, sujet: "RDV", adresses: [contact.email!] }]);

    attendreEchec(await confirmerRdvOutlook({ sourceId: id }, contexteDUn(collegue), { appeler: fauxMicrosoft([]).appeler, maintenant: MAINTENANT }));
    const observe = {
      ...contexteDUn(moi),
      observateur: { utilisateurId: collegue.id, prenom: "Chloé", nom: "Martin", depuisLe: MAINTENANT },
    };
    const refus = attendreEchec(await confirmerRdvOutlook({ sourceId: id }, observe, { appeler: avecLeRdv.appeler, maintenant: MAINTENANT }));
    expect(refus.message).toContain("voir comme");
    expect(await db.activite.count({ where: { sourceExterneId: id } })).toBe(0);
  });
});

describe("RDV Outlook : le coupe-circuit AGENDA_OUTLOOK", () => {
  it("allumé en recette comme en production depuis le 18/12/2026 (décision de Louis)", () => {
    expect(INTERRUPTEURS.AGENDA_OUTLOOK).toMatchObject({ recette: true, production: true });
  });

  it("éteint : la lecture ne rend rien, la confirmation et Mes échanges sont « introuvables »", async () => {
    const moi = await connecte();
    const { contact } = await contactConnu(moi.id);
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "RDV", adresses: [contact.email!] }]);
    const options = { appeler: faux.appeler, maintenant: MAINTENANT };

    // Allumé en production depuis le 18/12/2026 : on l'éteint le temps du
    // geste, pour éprouver qu'éteint, il ne lit ni n'écrit rien.
    const interrupteur = INTERRUPTEURS.AGENDA_OUTLOOK as { production: boolean };
    const avant = interrupteur.production;
    interrupteur.production = false;
    try {
      await enProduction(async () => {
        expect((await lireRdvOutlookAConfirmer(contexteDUn(moi), options)).etat).toBe("ferme");
        const refus = attendreEchec(await confirmerRdvOutlook({ sourceId: id }, contexteDUn(moi), options));
        expect(refus.code).toBe("INTROUVABLE");
        expect(attendreEchec(await remonterEchanges({}, contexteDUn(moi), options)).code).toBe("INTROUVABLE");
        expect(
          attendreEchec(
            await consignerRendezVous(
              { sourceId: id, sujet: "RDV", dateActivite: "2026-12-16T14:00", contactId: contact.id },
              contexteDUn(moi),
            ),
          ).code,
        ).toBe("INTROUVABLE");
      });
    } finally {
      interrupteur.production = avant;
    }
    expect(faux.urlsAppelees).toHaveLength(0);
    expect(await db.activite.count({ where: { sourceExterneId: id } })).toBe(0);
  });
});
