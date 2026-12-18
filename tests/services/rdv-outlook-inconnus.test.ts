/**
 * =============================================================================
 *  RDV Outlook : invités inconnus actionnables, RDV reconnus à écarter
 * =============================================================================
 *  Lot « Outlook : alerte offline_access + RDV inconnus actionnables »
 *  (18/12/2026). Ce qu'on éprouve, dans les deux sens :
 *    - un RDV à email inconnu porte ses invités externes, à lier ou créer ;
 *      un collègue d'une société du groupe n'est jamais un « inconnu » ;
 *    - LIER à une fiche sans email écrit l'email (et le refuse s'il est déjà
 *      à un autre contact) ; une fiche qui a un email le garde ;
 *    - CRÉER propose l'entreprise d'après le domaine, jamais pour un gmail,
 *      passe par le dédoublonnage et l'opposition, puis consigne le P+ ;
 *    - IGNORER fait disparaître la ligne pour toujours ;
 *    - un RDV RECONNU dont le P+ est déjà dans la fiche est pré-marqué
 *      « déjà consigné », se retire d'un clic, et ne se recrée jamais.
 *  Tout tourne contre un faux Microsoft : ni tenant, ni réseau.
 * =============================================================================
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { chiffrer } from "@/lib/graph/chiffrement";
import { oublierTousLesJetons } from "@/lib/graph/jeton-graph";
import { confirmerRdvOutlook, lireRdvOutlookAConfirmer, type LectureRdvOutlook } from "@/lib/services/rdv-outlook";
import {
  chercherContactsALier,
  creerContactDepuisRdvOutlook,
  ecarterRdvOutlook,
  lierRdvOutlook,
  lireRdvOutlookPourContact,
} from "@/lib/services/rdv-outlook-inconnus";
import { remonterEchanges } from "@/lib/services/outlook";
import { anonymiserContact } from "@/lib/services/rgpd-contacts";
import { MESSAGE_PERSONNE_OPPOSEE } from "@/lib/services/oppositions";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

const CLE_D_ORIGINE = process.env.CLE_EMPREINTES_OPPOSITION;
afterAll(() => {
  if (CLE_D_ORIGINE === undefined) delete process.env.CLE_EMPREINTES_OPPOSITION;
  else process.env.CLE_EMPREINTES_OPPOSITION = CLE_D_ORIGINE;
});
beforeAll(() => {
  process.env.TENANT_ENTRA = "00000000-1111-2222-3333-444444444444";
  process.env.IDENTIFIANT_CLIENT_GRAPH = "client-de-test";
  process.env.SECRET_CLIENT_GRAPH = "secret-de-test";
  process.env.CLE_CHIFFREMENT_JETONS = randomBytes(32).toString("base64");
  process.env.CLE_EMPREINTES_OPPOSITION = randomBytes(32).toString("base64");
});
beforeEach(() => oublierTousLesJetons());
afterEach(() => oublierTousLesJetons());

const MAINTENANT = new Date("2026-12-18T09:00:00Z");
const DEBUT = "2026-12-16T14:00:00Z";
const unique = () => Math.random().toString(36).slice(2, 10);

type Invite = { adresse: string; nom?: string };
type Evenement = { id: string; sujet: string; invites: Invite[] };

/** Faux Microsoft : le point de terminaison des jetons, puis l'agenda. */
function fauxMicrosoft(evenements: Evenement[]) {
  const appeler: typeof fetch = async (entree) => {
    const url = String(entree);
    if (url.includes("/oauth2/v2.0/token")) {
      return Response.json({
        access_token: "jeton-acces",
        refresh_token: "jeton-rafraichissement",
        expires_in: 3600,
        // La réponse RÉELLE de Microsoft : pas d'offline_access dans `scope`.
        scope: "User.Read Calendars.Read Mail.Send",
      });
    }
    if (url.includes("/calendarView")) {
      return Response.json({
        value: evenements.map((e) => ({
          id: e.id,
          subject: e.sujet,
          start: { dateTime: DEBUT },
          isCancelled: false,
          organizer: { emailAddress: { address: "moi@vectio.test", name: "Moi" } },
          attendees: e.invites.map((i) => ({ emailAddress: { address: i.adresse, name: i.nom ?? i.adresse } })),
        })),
      });
    }
    throw new Error(`Appel inattendu dans le test : ${url}`);
  };
  return { appeler };
}

async function connecte(prenom = "Camille") {
  const utilisateur = await creerUtilisateur("MANAGER", { prenom });
  await db.connexionMicrosoft.create({
    data: {
      utilisateurId: utilisateur.id,
      jetonChiffre: chiffrer("jeton-de-rafraichissement"),
      portees: "User.Read Calendars.Read Mail.Send",
      compteMicrosoft: "moi@vectio.test",
    },
  });
  return utilisateur;
}

function ok(lecture: LectureRdvOutlook) {
  if (lecture.etat !== "ok") throw new Error(`Lecture inattendue : ${JSON.stringify(lecture)}`);
  return lecture;
}

const options = (faux: { appeler: typeof fetch }) => ({ appeler: faux.appeler, maintenant: MAINTENANT });

describe("un RDV dont l'invité est inconnu devient actionnable", () => {
  it("il porte ses invités externes ; un collègue d'une société du groupe n'en est jamais un", async () => {
    const moi = await connecte();
    // Un collaborateur de l'AUTRE société : son domaine est celui du groupe.
    const domaineGroupe = `groupe-${unique()}.test`;
    await db.utilisateur.update({ where: { id: (await creerUtilisateur("MANAGER")).id }, data: { email: `chef@${domaineGroupe}` } });
    const externe = `jean.dupont@acme-${unique()}.test`;
    const faux = fauxMicrosoft([
      { id: `interne-${unique()}`, sujet: "Point inter-sociétés", invites: [{ adresse: `autre@${domaineGroupe}` }] },
      {
        id: `mixte-${unique()}`,
        sujet: "Découverte",
        invites: [{ adresse: externe, nom: "Jean Dupont" }, { adresse: `deux@ailleurs-${unique()}.test` }, { adresse: `x@${domaineGroupe}` }],
      },
    ]);

    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options(faux)));
    expect(lecture.totalInconnus).toBe(1);
    const [rdv] = lecture.inconnus;
    expect(rdv?.sujet).toBe("Découverte");
    // Les deux externes, choisissables ; le collègue n'y est pas.
    expect(rdv?.invites.map((i) => i.adresse)).toEqual([externe, expect.stringMatching(/^deux@/)]);
    expect(rdv?.invites[0]?.nom).toBe("Jean Dupont");
  });

  it("LIER à une fiche sans email : P+ consigné, adresse écrite — le RDV suivant est reconnu tout seul", async () => {
    const moi = await connecte();
    const fiche = await creerContact({ prenom: "Jean", nom: `Dupont ${unique()}`, proprietaireId: moi.id });
    const adresse = `jean-${unique()}@acme.test`;
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Déjeuner", invites: [{ adresse }] }]);

    // La recherche propose la fiche, qu'on voit et qu'on peut modifier.
    const proposes = await chercherContactsALier(fiche.nom, contexteDUn(moi));
    expect(proposes.map((c) => c.id)).toContain(fiche.id);

    const lien = attendreReussite(await lierRdvOutlook({ sourceId: id, adresse, contactId: fiche.id }, contexteDUn(moi), options(faux)));
    expect(lien.email).toBe("ECRIT");
    expect((await db.contact.findUniqueOrThrow({ where: { id: fiche.id } })).email).toBe(adresse);
    const pPlus = await db.activite.findMany({ where: { sourceExterneId: id } });
    expect(pPlus.map((a) => [a.contactId, a.etapeBusiness, a.auteurId])).toEqual([[fiche.id, "P_PLUS", moi.id]]);
    // Le changement d'email est journalisé (règle 9).
    expect(await db.journalModification.count({ where: { objetId: fiche.id, champ: "email" } })).toBe(1);

    // Ce RDV a disparu ; un AUTRE RDV avec la même adresse est reconnu.
    const autre = `evt-${unique()}`;
    const ensuite = ok(
      await lireRdvOutlookAConfirmer(
        contexteDUn(moi),
        options(fauxMicrosoft([{ id, sujet: "Déjeuner", invites: [{ adresse }] }, { id: autre, sujet: "Suite", invites: [{ adresse }] }])),
      ),
    );
    expect(ensuite.inconnus).toEqual([]);
    expect(ensuite.lignes.map((l) => [l.sourceId, l.contact.id])).toEqual([[autre, fiche.id]]);
  });

  it("LIER refuse une adresse déjà portée par un AUTRE contact, et garde l'email d'une fiche qui en a un", async () => {
    const moi = await connecte();
    const adresse = `pris-${unique()}@acme.test`;
    // Une fiche ARCHIVÉE porte l'adresse : l'invité reste inconnu, mais l'adresse n'est pas libre.
    await creerContact({ nom: `Ancienne ${unique()}`, email: adresse, archiveLe: new Date("2026-01-01") });
    const sansEmail = await creerContact({ nom: `Sans ${unique()}`, proprietaireId: moi.id });
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Visite", invites: [{ adresse }] }]);

    const refus = attendreEchec(await lierRdvOutlook({ sourceId: id, adresse, contactId: sansEmail.id }, contexteDUn(moi), options(faux)));
    expect(refus.message).toMatch(/appartient/);
    expect((await db.contact.findUniqueOrThrow({ where: { id: sansEmail.id } })).email).toBeNull();
    expect(await db.activite.count({ where: { sourceExterneId: id } })).toBe(0);

    // Une fiche qui a déjà un email : il est conservé (règle 5), le P+ est consigné.
    const avecEmail = await creerContact({ nom: `Avec ${unique()}`, email: `deja-${unique()}@acme.test`, proprietaireId: moi.id });
    const lien = attendreReussite(await lierRdvOutlook({ sourceId: id, adresse, contactId: avecEmail.id }, contexteDUn(moi), options(faux)));
    expect(lien.email).toBe("CONSERVE");
    expect((await db.contact.findUniqueOrThrow({ where: { id: avecEmail.id } })).email).toBe(avecEmail.email);
    expect(await db.activite.count({ where: { sourceExterneId: id } })).toBe(1);
  });

  it("LIER et IGNORER ne s'ouvrent pas en « voir comme »", async () => {
    const moi = await connecte();
    const fiche = await creerContact({ nom: `Fiche ${unique()}`, proprietaireId: moi.id });
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "RDV", invites: [{ adresse: `x-${unique()}@acme.test` }] }]);
    const observe = contexteDUn(moi, { observateur: { id: "quelqu-un", nom: "Observateur" } as never });
    attendreEchec(await lierRdvOutlook({ sourceId: id, adresse: "x@acme.test", contactId: fiche.id }, observe, options(faux)));
    attendreEchec(await ecarterRdvOutlook({ sourceId: id, issue: "IGNORE" }, observe, options(faux)));
    expect(await db.rdvOutlookTraite.count({ where: { sourceExterneId: id } })).toBe(0);
  });

  it("CRÉER : entreprise proposée d'après le domaine, aucune pour un gmail ; puis contact et P+", async () => {
    const moi = await connecte();
    const pro = `jean.dupont@acme-industrie-${unique()}.test`;
    const perso = `paul.martin.${unique()}@gmail.com`;
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Découverte", invites: [{ adresse: pro, nom: "Jean Dupont" }, { adresse: perso }] }]);

    const lectureGmail = attendreReussite(await lireRdvOutlookPourContact(id, 1, contexteDUn(moi), options(faux)));
    expect(lectureGmail.lecture.champs.entreprise).toBeNull();
    expect(lectureGmail.lecture.compte.genre).toBe("AUCUN");
    expect([lectureGmail.lecture.champs.prenom, lectureGmail.lecture.champs.email]).toEqual(["Paul", perso]);

    const lecturePro = attendreReussite(await lireRdvOutlookPourContact(id, 0, contexteDUn(moi), options(faux)));
    expect(lecturePro.lecture.champs).toMatchObject({ prenom: "Jean", nom: "Dupont", email: pro });
    expect(lecturePro.lecture.champs.entreprise).toMatch(/^Acme Industrie/);
    expect(lecturePro.adresse).toBe(pro);

    const cree = attendreReussite(
      await creerContactDepuisRdvOutlook(id, pro, { prenom: "Jean", nom: "Dupont", email: pro, source: "RDV_OUTLOOK" }, null, contexteDUn(moi), options(faux)),
    );
    expect(cree.email).toBe(pro);
    expect((await db.activite.findMany({ where: { sourceExterneId: id } })).map((a) => a.contactId)).toEqual([cree.id]);
    // Consigné : le RDV ne revient pas.
    expect(ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options(faux))).totalInconnus).toBe(0);
  });

  it("CRÉER passe par le dédoublonnage et l'opposition au démarchage (règle 4)", async () => {
    const moi = await connecte();
    // Une personne opposée puis effacée : son adresse ne revient pas par un RDV.
    const opposee = `oppose-${unique()}@acme.test`;
    const ancien = await creerContact({ prenom: "Léa", nom: `Opposée ${unique()}`, email: opposee, optOut: true });
    attendreReussite(await anonymiserContact(ancien.id, {}, contexteDe(null)));
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Relance", invites: [{ adresse: opposee }] }]);

    const lecture = attendreReussite(await lireRdvOutlookPourContact(id, 0, contexteDUn(moi), options(faux)));
    expect(lecture.lecture.opposition).toBe(MESSAGE_PERSONNE_OPPOSEE);
    const refus = attendreEchec(
      await creerContactDepuisRdvOutlook(id, opposee, { prenom: "Léa", nom: "Opposée", email: opposee }, null, contexteDUn(moi), options(faux)),
    );
    expect(refus.message).toBe(MESSAGE_PERSONNE_OPPOSEE);
    expect(await db.activite.count({ where: { sourceExterneId: id } })).toBe(0);

    // Dédoublonnage : l'adresse SAISIE dans le formulaire est déjà celle d'un contact.
    const existant = await creerContact({ nom: `Existant ${unique()}`, email: `existant-${unique()}@acme.test` });
    const id2 = `evt-${unique()}`;
    const faux2 = fauxMicrosoft([{ id: id2, sujet: "Autre", invites: [{ adresse: `neuf-${unique()}@acme.test` }] }]);
    const lu = attendreReussite(await lireRdvOutlookPourContact(id2, 0, contexteDUn(moi), options(faux2)));
    attendreEchec(
      await creerContactDepuisRdvOutlook(id2, lu.adresse, { prenom: "Neuf", nom: "Doublon", email: existant.email }, null, contexteDUn(moi), options(faux2)),
    );
    expect(await db.activite.count({ where: { sourceExterneId: id2 } })).toBe(0);
  });

  it("IGNORER : la ligne disparaît pour toujours, sans identité gardée, idempotent", async () => {
    const moi = await connecte();
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Salon", invites: [{ adresse: `visiteur-${unique()}@salon.test` }] }]);
    expect(ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options(faux))).totalInconnus).toBe(1);

    attendreReussite(await ecarterRdvOutlook({ sourceId: id, issue: "IGNORE" }, contexteDUn(moi), options(faux)));
    attendreReussite(await ecarterRdvOutlook({ sourceId: id, issue: "IGNORE" }, contexteDUn(moi), options(faux)));
    expect(await db.rdvOutlookTraite.findMany({ where: { sourceExterneId: id }, select: { issue: true, utilisateurId: true } })).toEqual([
      { issue: "IGNORE", utilisateurId: moi.id },
    ]);
    // Relu (re-synchronisation) : il ne revient pas, ni dans la remontée.
    expect(ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options(faux))).totalInconnus).toBe(0);
    const bilan = attendreReussite(await remonterEchanges({ jours: 7 }, contexteDUn(moi), options(faux)));
    expect(bilan.interlocuteursInconnus).toBe(0);
    expect(await db.activite.count({ where: { sourceExterneId: id } })).toBe(0);
  });

  it("un RDV qui n'est pas dans SON agenda ne s'écarte pas", async () => {
    const moi = await connecte();
    const refus = attendreEchec(await ecarterRdvOutlook({ sourceId: "pas-a-moi", issue: "IGNORE" }, contexteDUn(moi), options(fauxMicrosoft([]))));
    expect(refus.message).toMatch(/plus à traiter/);
    expect(await db.rdvOutlookTraite.count({ where: { sourceExterneId: "pas-a-moi" } })).toBe(0);
  });
});

describe("un RDV reconnu déjà consigné se retire, sans doublon", () => {
  async function rdvReconnu() {
    const moi = await connecte();
    const compte = await creerCompte(`Client ${unique()}`);
    const contact = await creerContact({ nom: `Connu ${unique()}`, email: `connu-${unique()}@client.test`, compteId: compte.id, proprietaireId: moi.id });
    const id = `evt-${unique()}`;
    const faux = fauxMicrosoft([{ id, sujet: "Point client", invites: [{ adresse: contact.email ?? "" }] }]);
    return { moi, contact, compte, id, faux };
  }

  it("un P+ déjà saisi à la même date pré-marque la ligne ; « Consigner » refuse ; « Déjà consigné » la retire pour toujours", async () => {
    const { moi, contact, compte, id, faux } = await rdvReconnu();
    // Le P+ saisi à la main, deux heures plus tard que dans l'agenda.
    await db.activite.create({
      data: {
        type: "RDV",
        sens: "SORTANT",
        sujet: "RDV saisi à la main",
        dateActivite: new Date("2026-12-16T16:00:00Z"),
        etapeBusiness: "P_PLUS",
        etatRendezVous: "REALISE",
        contactId: contact.id,
        compteId: compte.id,
        auteurId: moi.id,
      },
    });

    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options(faux)));
    expect(lecture.lignes.map((l) => [l.sourceId, l.dejaConsigne !== null])).toEqual([[id, true]]);

    // Jamais de doublon : la confirmation refuse.
    attendreEchec(await confirmerRdvOutlook({ sourceId: id }, contexteDUn(moi), options(faux)));
    attendreReussite(await ecarterRdvOutlook({ sourceId: id, issue: "DEJA_CONSIGNE" }, contexteDUn(moi), options(faux)));

    expect(ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options(faux))).total).toBe(0);
    expect(await db.activite.count({ where: { contactId: contact.id, etapeBusiness: "P_PLUS" } })).toBe(1);
    expect((await db.rdvOutlookTraite.findUniqueOrThrow({ where: { sourceExterneId: id } })).issue).toBe("DEJA_CONSIGNE");
  });

  it("sans P+ proche, la ligne n'est pas pré-marquée ; « Déjà consigné » reste possible à la main", async () => {
    const { moi, contact, compte, id, faux } = await rdvReconnu();
    // Un P+ trois jours plus tôt : un autre rendez-vous.
    await db.activite.create({
      data: {
        type: "RDV",
        sens: "SORTANT",
        sujet: "Ancien RDV",
        dateActivite: new Date("2026-12-13T10:00:00Z"),
        etapeBusiness: "P_PLUS",
        contactId: contact.id,
        compteId: compte.id,
        auteurId: moi.id,
      },
    });
    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options(faux)));
    expect(lecture.lignes[0]?.dejaConsigne).toBeNull();

    attendreReussite(await ecarterRdvOutlook({ sourceId: id, issue: "DEJA_CONSIGNE" }, contexteDUn(moi), options(faux)));
    expect(ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options(faux))).total).toBe(0);
    expect(await db.activite.count({ where: { contactId: contact.id, etapeBusiness: "P_PLUS" } })).toBe(1);
  });
});
