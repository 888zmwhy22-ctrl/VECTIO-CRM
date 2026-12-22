/**
 * =============================================================================
 *  RDV Outlook : la fenêtre de dates est TENUE, et rien de proche ne se perd
 * =============================================================================
 *  Correctif du 21/12/2026. Ma journée montrait des rendez-vous de septembre
 *  2027 et en ratait de janvier : la lecture triait l'agenda du plus LOINTAIN
 *  au plus proche, puis s'arrêtait à 250 événements. Un agenda chargé de
 *  réunions internes ne laissait donc remonter que l'avenir lointain.
 *
 *  Trois garanties éprouvées contre un faux Microsoft QUI PAGINE et TRIE comme
 *  Graph (`$orderby`, `$top`, `@odata.nextLink`) :
 *    - la requête partante porte les dates de la fenêtre, encodées ;
 *    - un événement HORS fenêtre, même renvoyé par Graph, n'est jamais montré,
 *      et aucun de ceux de la fenêtre n'est perdu ;
 *    - un agenda plein d'internes ne sacrifie pas les RDV externes proches.
 * =============================================================================
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { chiffrer } from "@/lib/graph/chiffrement";
import { oublierTousLesJetons } from "@/lib/graph/jeton-graph";
import { JOURS_APRES, JOURS_AVANT, lireRdvOutlookAConfirmer, type LectureRdvOutlook } from "@/lib/services/rdv-outlook";
import { ecarterRdvOutlook } from "@/lib/services/rdv-outlook-inconnus";
import { contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

beforeAll(() => {
  process.env.TENANT_ENTRA = "00000000-1111-2222-3333-444444444444";
  process.env.IDENTIFIANT_CLIENT_GRAPH = "client-de-test";
  process.env.SECRET_CLIENT_GRAPH = "secret-de-test";
  process.env.CLE_CHIFFREMENT_JETONS = randomBytes(32).toString("base64");
});
beforeEach(() => oublierTousLesJetons());
afterEach(() => oublierTousLesJetons());

const MAINTENANT = new Date("2026-12-18T09:00:00Z");
const JOUR_MS = 24 * 60 * 60 * 1000;
const unique = () => Math.random().toString(36).slice(2, 10);
const dansNJours = (n: number, heure = 10) => new Date(MAINTENANT.getTime() + n * JOUR_MS + (heure - 9) * 3600 * 1000);

type Evenement = { id: string; debut: Date; adresses: string[] };

/**
 * Faux Microsoft fidèle à ce qui compte ici : il IGNORE la fenêtre demandée
 * (c'est le défaut constaté), trie selon `$orderby`, coupe en pages de `$top`
 * et rend un `@odata.nextLink` par `$skip`, comme Graph pour `calendarView`.
 */
function fauxMicrosoft(evenements: Evenement[]) {
  const urlsAgenda: string[] = [];
  const appeler: typeof fetch = async (entree) => {
    const brute = String(entree);
    if (brute.includes("/oauth2/v2.0/token")) {
      return Response.json({
        access_token: "jeton-acces",
        refresh_token: "jeton-rafraichissement",
        expires_in: 3600,
        scope: "offline_access User.Read Calendars.Read Mail.Send",
      });
    }
    if (!brute.includes("/calendarView")) throw new Error(`Appel inattendu dans le test : ${brute}`);
    urlsAgenda.push(brute);

    const url = new URL(brute);
    const ordre = url.searchParams.get("$orderby") ?? "";
    const top = Number(url.searchParams.get("$top") ?? 10);
    const skip = Number(url.searchParams.get("$skip") ?? 0);
    const tries = [...evenements].sort((a, b) => a.debut.getTime() - b.debut.getTime());
    if (ordre.includes("desc")) tries.reverse();
    const page = tries.slice(skip, skip + top);

    let suivant: string | undefined;
    if (skip + top < tries.length) {
      url.searchParams.set("$skip", String(skip + top));
      suivant = url.toString();
    }
    return Response.json({
      value: page.map((e) => ({
        id: e.id,
        subject: `RDV ${e.id}`,
        start: { dateTime: e.debut.toISOString().replace("Z", "0000") },
        isCancelled: false,
        organizer: { emailAddress: { address: "moi@vectio.test" } },
        attendees: e.adresses.map((address) => ({ emailAddress: { address } })),
      })),
      ...(suivant ? { "@odata.nextLink": suivant } : {}),
    });
  };
  return { appeler, urlsAgenda };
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

async function contactConnu(porteurId: string) {
  const compte = await creerCompte(`Client ${unique()}`);
  await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: porteurId } });
  return creerContact({
    nom: `Interlocuteur ${unique()}`,
    email: `contact-${unique()}@client.test`,
    compteId: compte.id,
    proprietaireId: porteurId,
  });
}

function ok(lecture: LectureRdvOutlook) {
  if (lecture.etat !== "ok") throw new Error(`Lecture inattendue : ${JSON.stringify(lecture)}`);
  return lecture;
}

describe("RDV Outlook : la fenêtre de dates", () => {
  it("la fenêtre va de 14 jours avant à un an après", () => {
    expect(JOURS_AVANT).toBe(14);
    expect(JOURS_APRES).toBe(365);
  });

  it("la requête calendarView partante porte les dates de la fenêtre, encodées", async () => {
    const moi = await connecte();
    const faux = fauxMicrosoft([]);
    ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));

    const depuis = new Date(MAINTENANT);
    depuis.setDate(depuis.getDate() - JOURS_AVANT);
    const jusquA = new Date(MAINTENANT);
    jusquA.setDate(jusquA.getDate() + JOURS_APRES);

    expect(faux.urlsAgenda).toHaveLength(1);
    const partante = faux.urlsAgenda[0];
    expect(partante).toContain(`startDateTime=${encodeURIComponent(depuis.toISOString())}`);
    expect(partante).toContain(`endDateTime=${encodeURIComponent(jusquA.toISOString())}`);
    // Aucun blanc brut : toute la chaîne de requête est encodée.
    expect(partante).not.toMatch(/\s/);
    // Relue par un analyseur d'adresse, elle redonne exactement les dates.
    const relue = new URL(partante).searchParams;
    expect(relue.get("startDateTime")).toBe(depuis.toISOString());
    expect(relue.get("endDateTime")).toBe(jusquA.toISOString());
  });

  it("un RDV hors fenêtre renvoyé par Graph est écarté ; ceux de la fenêtre remontent tous", async () => {
    const moi = await connecte();
    const contact = await contactConnu(moi.id);
    const faux = fauxMicrosoft([
      { id: `j5-${unique()}`, debut: dansNJours(5), adresses: [contact.email!] },
      { id: `j45-${unique()}`, debut: dansNJours(45), adresses: [contact.email!] },
      { id: `j75-${unique()}`, debut: dansNJours(75), adresses: [contact.email!] },
      { id: `j400-${unique()}`, debut: dansNJours(400), adresses: [contact.email!] },
      { id: `jm30-${unique()}`, debut: dansNJours(-30), adresses: [contact.email!] },
    ]);

    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    const vus = lecture.lignes.map((ligne) => ligne.sourceId.split("-")[0]).sort();
    expect(vus).toEqual(["j45", "j5", "j75"]);
  });

  it("un agenda plein de réunions internes ne fait perdre aucun RDV externe proche", async () => {
    const moi = await connecte();
    const contact = await contactConnu(moi.id);
    // Quatre réunions internes par jour sur toute la fenêtre : plus de 400
    // occurrences, bien au-delà de l'ancien plafond de 250.
    const internes: Evenement[] = [];
    for (let jour = -JOURS_AVANT + 1; jour < 90; jour += 1) {
      for (const heure of [9, 11, 14, 16]) {
        internes.push({ id: `int-${jour}-${heure}`, debut: dansNJours(jour, heure), adresses: ["collegue@vectio.test"] });
      }
    }
    const externes: Evenement[] = [
      { id: `ext1-${unique()}`, debut: dansNJours(1, 15), adresses: [contact.email!] },
      { id: `ext3-${unique()}`, debut: dansNJours(3, 10), adresses: [contact.email!] },
      { id: `extm2-${unique()}`, debut: dansNJours(-2, 10), adresses: [contact.email!] },
    ];
    const faux = fauxMicrosoft([...internes, ...externes]);

    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    const vus = lecture.lignes.map((ligne) => ligne.sourceId.split("-")[0]).sort();
    expect(vus).toEqual(["ext1", "ext3", "extm2"]);
    // Et la lecture part bien du DÉBUT de la fenêtre.
    expect(new URL(faux.urlsAgenda[0]).searchParams.get("$orderby")).toBe("start/dateTime asc");
  });
});

/** Dans N mois CIVILS, à 10 h : la fenêtre se compte en jours civils. */
function dansNMois(n: number) {
  const date = new Date(MAINTENANT);
  date.setMonth(date.getMonth() + n);
  return date;
}

describe("RDV Outlook : l'horizon d'un an (22/12/2026)", () => {
  it("un RDV à +4 mois et un à +11 mois remontent d'eux-mêmes ; un à +13 mois non", async () => {
    const moi = await connecte();
    const contact = await contactConnu(moi.id);
    const faux = fauxMicrosoft([
      { id: `m4-${unique()}`, debut: dansNMois(4), adresses: [contact.email!] },
      { id: `m11-${unique()}`, debut: dansNMois(11), adresses: [contact.email!] },
      { id: `m13-${unique()}`, debut: dansNMois(13), adresses: [contact.email!] },
    ]);

    // Aucun geste : la simple lecture de Ma journée les rend (règle 20).
    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), { appeler: faux.appeler, maintenant: MAINTENANT }));
    const vus = lecture.lignes.map((ligne) => ligne.sourceId.split("-")[0]).sort();
    expect(vus).toEqual(["m11", "m4"]);
    expect(lecture.total).toBe(2);
    // Un seul appel à l'agenda, qui demande bien l'année entière.
    expect(faux.urlsAgenda).toHaveLength(1);
    const fin = new Date(new URL(faux.urlsAgenda[0]).searchParams.get("endDateTime")!);
    expect(fin.getTime()).toBeGreaterThan(dansNMois(11).getTime());
    expect(fin.getTime()).toBeLessThan(dansNMois(13).getTime());
  });

  it("les RDV à interlocuteur inconnu suivent le même horizon, à la lecture comme au geste", async () => {
    const moi = await connecte();
    const m11 = `inc11-${unique()}`;
    const m13 = `inc13-${unique()}`;
    const faux = fauxMicrosoft([
      { id: m11, debut: dansNMois(11), adresses: [`prospect-${unique()}@inconnu-entreprise.test`] },
      { id: m13, debut: dansNMois(13), adresses: [`prospect-${unique()}@inconnu-entreprise.test`] },
    ]);
    const options = { appeler: faux.appeler, maintenant: MAINTENANT };

    const lecture = ok(await lireRdvOutlookAConfirmer(contexteDUn(moi), options));
    expect(lecture.inconnus.map((rdv) => rdv.sourceId)).toEqual([m11]);

    // Le geste RELIT l'agenda par la même fenêtre : +11 mois s'écarte, +13 mois n'existe pas.
    const ecarte = await ecarterRdvOutlook({ sourceId: m11, issue: "IGNORE" }, contexteDUn(moi), options);
    expect(ecarte.succes).toBe(true);
    const hors = await ecarterRdvOutlook({ sourceId: m13, issue: "IGNORE" }, contexteDUn(moi), options);
    expect(hors.succes).toBe(false);
    expect(await db.rdvOutlookTraite.count({ where: { sourceExterneId: m13 } })).toBe(0);
  });
});
