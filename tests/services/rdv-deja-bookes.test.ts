/**
 * =============================================================================
 *  Les rendez-vous déjà bookés : jamais de doublon silencieux (19/12/2026)
 * =============================================================================
 *  Consigner un RDV Outlook ou un RDV pris via Flunter alors que le contact a
 *  déjà un P+ à un jour près — à la même heure, ou à quelques minutes — ne
 *  crée rien : le service demande une confirmation qui NOMME le rendez-vous
 *  existant. Après « consigner quand même », le second est créé. Les deux
 *  cartes de Ma journée montrent ce qui est déjà booké. Une seule détection
 *  (`services/rdv-deja-bookes.ts`), lue par les deux portes.
 * =============================================================================
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { db } from "@/lib/db";
import { chiffrer } from "@/lib/graph/chiffrement";
import { oublierTousLesJetons } from "@/lib/graph/jeton-graph";
import { confirmerRdvOutlook, lireRdvOutlookAConfirmer, type LectureRdvOutlook } from "@/lib/services/rdv-outlook";
import { lierRdvOutlook } from "@/lib/services/rdv-outlook-inconnus";
import { confirmerRdvFlunter, lireRdvFlunterAConfirmer } from "@/lib/services/rdv-flunter";
import { FENETRE_DEJA_CONSIGNE_MS, rdvProche } from "@/lib/services/rdv-deja-bookes";
import { SOURCE_FLUNTER } from "@/lib/services/flunter";
import { GENRE_ISSUE } from "@/lib/services/flunter-referentiels";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

beforeAll(() => {
  process.env.TENANT_ENTRA = "00000000-1111-2222-3333-444444444444";
  process.env.IDENTIFIANT_CLIENT_GRAPH = "client-de-test";
  process.env.SECRET_CLIENT_GRAPH = "secret-de-test";
  process.env.CLE_CHIFFREMENT_JETONS = randomBytes(32).toString("base64");
});
beforeEach(() => oublierTousLesJetons());
afterEach(() => oublierTousLesJetons());

const MAINTENANT = new Date("2026-12-18T09:00:00Z");
const DEBUT_AGENDA = new Date("2026-12-16T14:00:00Z");
const unique = () => Math.random().toString(36).slice(2, 10);

function fauxMicrosoft(evenements: { id: string; sujet: string; adresses: string[] }[]) {
  const appeler: typeof fetch = async (entree) => {
    const url = String(entree);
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
          start: { dateTime: DEBUT_AGENDA.toISOString() },
          isCancelled: false,
          organizer: { emailAddress: { address: "moi@vectio.test" } },
          attendees: e.adresses.map((address) => ({ emailAddress: { address } })),
        })),
      });
    }
    throw new Error(`Appel inattendu dans le test : ${url}`);
  };
  return { appeler, maintenant: MAINTENANT };
}

async function connecte() {
  const utilisateur = await creerUtilisateur("MANAGER", { prenom: "Camille" });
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

/** Un P+ déjà dans la fiche, saisi à la main, à `le`. */
async function pPlusExistant(contactId: string, compteId: string, auteurId: string, le: Date, creeLe?: Date) {
  return db.activite.create({
    data: {
      type: "RDV",
      sens: "SORTANT",
      sujet: "RDV saisi à la main",
      dateActivite: le,
      etapeBusiness: "P_PLUS",
      etatRendezVous: "PRIS",
      contactId,
      compteId,
      auteurId,
      ...(creeLe ? { creeLe } : {}),
    },
  });
}

function ok(lecture: LectureRdvOutlook) {
  if (lecture.etat !== "ok") throw new Error(`Lecture inattendue : ${JSON.stringify(lecture)}`);
  return lecture;
}

const pPlusDu = (contactId: string) => db.activite.count({ where: { contactId, etapeBusiness: "P_PLUS" } });

describe("RDV Outlook : un P+ proche demande une confirmation", () => {
  async function rdvAvecPPlus(decalageMs: number) {
    const moi = await connecte();
    const compte = await creerCompte(`Client ${unique()}`);
    const contact = await creerContact({ nom: `Connu ${unique()}`, email: `c-${unique()}@client.test`, compteId: compte.id, proprietaireId: moi.id });
    const existant = await pPlusExistant(contact.id, compte.id, moi.id, new Date(DEBUT_AGENDA.getTime() + decalageMs));
    const id = `evt-${unique()}`;
    return { moi, contact, existant, id, options: fauxMicrosoft([{ id, sujet: "Point client", adresses: [contact.email ?? ""] }]) };
  }

  it.each([
    ["à la même heure", 0],
    ["à quelques minutes", 7 * 60 * 1000],
  ])("%s : rien n'est créé, le RDV existant est nommé ; après confirmation, le second est créé", async (_cas, decalage) => {
    const { moi, contact, existant, id, options } = await rdvAvecPPlus(decalage);

    const refus = attendreEchec(await confirmerRdvOutlook({ sourceId: id }, contexteDUn(moi), options));
    expect(refus.rdvExistant).toMatchObject({ id: existant.id, sujet: "RDV saisi à la main" });
    expect(refus.message).toContain("consigner quand même");
    expect(refus.message).toContain("RDV saisi à la main");
    expect(await pPlusDu(contact.id)).toBe(1);

    attendreReussite(await confirmerRdvOutlook({ sourceId: id, confirmerDoublon: true }, contexteDUn(moi), options));
    expect(await pPlusDu(contact.id)).toBe(2);
  });

  it("la date CORRIGÉE à l'écran compte : un P+ proche d'elle demande aussi confirmation", async () => {
    const { moi, contact, id, options } = await rdvAvecPPlus(5 * 24 * 60 * 60 * 1000);
    const existant = await db.activite.findFirstOrThrow({ where: { contactId: contact.id } });
    const proche = existant.dateActivite;
    const saisie = `${proche.getFullYear()}-${String(proche.getMonth() + 1).padStart(2, "0")}-${String(proche.getDate()).padStart(2, "0")}T${String(proche.getHours()).padStart(2, "0")}:${String(proche.getMinutes()).padStart(2, "0")}`;
    expect(attendreEchec(await confirmerRdvOutlook({ sourceId: id, dateRendezVous: saisie }, contexteDUn(moi), options)).rdvExistant).toBeDefined();
    expect(await pPlusDu(contact.id)).toBe(1);
  });

  it("un P+ ANNULÉ n'est pas un doublon", async () => {
    const { moi, contact, existant, id, options } = await rdvAvecPPlus(0);
    await db.activite.update({ where: { id: existant.id }, data: { etatRendezVous: "ANNULE" } });
    attendreReussite(await confirmerRdvOutlook({ sourceId: id }, contexteDUn(moi), options));
    expect(await pPlusDu(contact.id)).toBe(2);
  });

  it("la carte montre le RDV déjà booké (date, qui le suit), mis en évidence", async () => {
    const { moi, existant, id, options } = await rdvAvecPPlus(0);
    const ligne = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options)).lignes.find((l) => l.sourceId === id);
    expect(ligne?.dejaBookes).toEqual([expect.objectContaining({ id: existant.id, proche: true, par: expect.stringContaining("Camille") })]);
    expect(ligne?.dejaBookes[0]?.le.getTime()).toBe(existant.dateActivite.getTime());
  });

  it("LIER un invité à une fiche qui a un P+ proche : rien n'est écrit — ni P+, ni adresse — avant la confirmation", async () => {
    const moi = await connecte();
    const compte = await creerCompte(`Client ${unique()}`);
    const fiche = await creerContact({ nom: `Sans email ${unique()}`, compteId: compte.id, proprietaireId: moi.id });
    await pPlusExistant(fiche.id, compte.id, moi.id, DEBUT_AGENDA);
    const id = `evt-${unique()}`;
    const adresse = `inconnu-${unique()}@client.test`;
    const options = fauxMicrosoft([{ id, sujet: "Découverte", adresses: [adresse] }]);

    const refus = attendreEchec(await lierRdvOutlook({ sourceId: id, adresse, contactId: fiche.id }, contexteDUn(moi), options));
    expect(refus.rdvExistant).toBeDefined();
    expect(await pPlusDu(fiche.id)).toBe(1);
    expect((await db.contact.findUniqueOrThrow({ where: { id: fiche.id } })).email).toBeNull();

    attendreReussite(await lierRdvOutlook({ sourceId: id, adresse, contactId: fiche.id, confirmerDoublon: true }, contexteDUn(moi), options));
    expect(await pPlusDu(fiche.id)).toBe(2);
  });
});

describe("RDV pris via Flunter : la même confirmation", () => {
  const MAINTENANT_FLUNTER = new Date(2026, 11, 10, 10, 0);
  const APPEL = new Date(2026, 11, 9, 15, 30);

  async function appelFlunter(auteurId: string) {
    const compte = await creerCompte(`Client ${unique()}`);
    const contact = await creerContact({ nom: `Lead ${unique()}`, compteId: compte.id, proprietaireId: auteurId });
    const valeur = 100_000 + Math.floor(Math.random() * 800_000);
    await db.referentielFlunter.create({ data: { genre: GENRE_ISSUE, cle: String(valeur), libelle: "outcome.meeting_booked", luLe: MAINTENANT_FLUNTER } });
    await db.contactFlunter.create({
      data: { contactId: contact.id, flunterUuid: `fc-${unique()}`, issueFlunter: valeur, appelsFlunter: 1, dernierAppelFlunterLe: APPEL, reluLe: MAINTENANT_FLUNTER },
    });
    await db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Appel Flunter (2 min)",
        dateActivite: APPEL,
        contactId: contact.id,
        compteId: compte.id,
        auteurId,
        sourceExterne: SOURCE_FLUNTER,
        sourceExterneId: `flunter:${unique()}`,
      },
    });
    return { contact, compte };
  }

  it.each([
    ["à la même heure", "2027-01-12T10:00"],
    ["à quelques minutes", "2027-01-12T10:05"],
  ])("%s : confirmation requise, puis création sur confirmation explicite", async (_cas, saisie) => {
    const auteur = await creerUtilisateur("MANAGER", { prenom: "Lou" });
    const { contact, compte } = await appelFlunter(auteur.id);
    // Planifié AVANT l'appel (créé la veille) : « aucun P+ depuis l'appel » ne le voit pas.
    const existant = await pPlusExistant(contact.id, compte.id, auteur.id, new Date(2027, 0, 12, 10, 0), new Date(2026, 11, 8, 9, 0));

    const refus = attendreEchec(
      await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: saisie }, contexteDUn(auteur), MAINTENANT_FLUNTER),
    );
    expect(refus.rdvExistant).toMatchObject({ id: existant.id });
    expect(refus.message).toContain("consigner quand même");
    expect(await pPlusDu(contact.id)).toBe(1);

    attendreReussite(
      await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: saisie, confirmerDoublon: true }, contexteDUn(auteur), MAINTENANT_FLUNTER),
    );
    expect(await pPlusDu(contact.id)).toBe(2);
  });

  it("la carte « RDV pris via Flunter » montre le RDV déjà planifié, mis en évidence", async () => {
    const auteur = await creerUtilisateur("MANAGER", { prenom: "Lou" });
    const { contact, compte } = await appelFlunter(auteur.id);
    const existant = await pPlusExistant(contact.id, compte.id, auteur.id, new Date(2027, 0, 12, 10, 0), new Date(2026, 11, 8, 9, 0));
    const ligne = (await lireRdvFlunterAConfirmer(contexteDUn(auteur), MAINTENANT_FLUNTER)).lignes.find((l) => l.contactId === contact.id);
    expect(ligne?.dejaBookes).toEqual([expect.objectContaining({ id: existant.id, proche: true, par: expect.stringContaining("Lou") })]);
  });

  it("sans RDV booké, rien de plus : la confirmation crée le P+ du premier coup", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const { contact } = await appelFlunter(auteur.id);
    expect((await lireRdvFlunterAConfirmer(contexteDUn(auteur), MAINTENANT_FLUNTER)).lignes.find((l) => l.contactId === contact.id)?.dejaBookes).toEqual([]);
    attendreReussite(await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: "2027-01-12T10:00" }, contexteDUn(auteur), MAINTENANT_FLUNTER));
  });
});

describe("une seule détection pour Outlook et Flunter (règle 21)", () => {
  it("à un jour près, le plus proche ; au-delà, rien", () => {
    const base = new Date(2027, 0, 12, 10, 0);
    const a = { le: new Date(base.getTime() + 3 * 60 * 1000) };
    const b = { le: new Date(base.getTime() - 60 * 60 * 1000) };
    expect(rdvProche([b, a], base)).toBe(a);
    expect(rdvProche([{ le: new Date(base.getTime() + FENETRE_DEJA_CONSIGNE_MS + 1) }], base)).toBeNull();
  });

  it("les deux services appellent `doublonAConfirmer` et ne jugent pas la fenêtre eux-mêmes", () => {
    for (const fichier of ["src/lib/services/rdv-outlook.ts", "src/lib/services/rdv-outlook-inconnus.ts", "src/lib/services/rdv-flunter.ts"]) {
      const code = readFileSync(fichier, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code, fichier).toContain("doublonAConfirmer(");
      expect(code, fichier).not.toMatch(/FENETRE_DEJA_CONSIGNE_MS\s*[;)]?\s*$|<=\s*FENETRE_DEJA_CONSIGNE_MS/m);
    }
  });
});
