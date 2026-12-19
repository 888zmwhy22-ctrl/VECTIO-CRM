/**
 * =============================================================================
 *  « Consigner le P+ » d'un RDV Outlook : le bon formulaire, la date de
 *  l'agenda pré-remplie (19/12/2026)
 * =============================================================================
 *  Ces rendez-vous sont le plus souvent PLANIFIÉS : on ne peut pas en écrire
 *  le compte rendu ni la suite. Le formulaire est celui du RDV Flunter —
 *  date (pré-remplie depuis l'agenda, modifiable) et note facultative —,
 *  jamais un formulaire de conclusion. Le P+ passe par le service ordinaire :
 *  futur, il est « pris » ; passé, « réalisé ».
 * =============================================================================
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormulairePPlus } from "@/components/journee/formulaire-p-plus";
import { db } from "@/lib/db";
import { versValeurDateHeure } from "@/lib/date-heure-saisie";
import { chiffrer } from "@/lib/graph/chiffrement";
import { oublierTousLesJetons } from "@/lib/graph/jeton-graph";
import { confirmerRdvOutlook } from "@/lib/services/rdv-outlook";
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
/** Le 7 janvier 2027 à 10 h 30, heure de Paris. */
const LE_7_JANVIER = "2027-01-07T09:30:00Z";
const unique = () => Math.random().toString(36).slice(2, 10);

function fauxMicrosoft(evenement: { id: string; adresse: string; debut: string }) {
  const appeler: typeof fetch = async (entree) => {
    const url = String(entree);
    if (url.includes("/oauth2/v2.0/token")) {
      return Response.json({ access_token: "jeton", refresh_token: "rafraichi", expires_in: 3600, scope: "User.Read Calendars.Read Mail.Send" });
    }
    if (url.includes("/calendarView")) {
      return Response.json({
        value: [
          {
            id: evenement.id,
            subject: "Point découverte",
            start: { dateTime: evenement.debut },
            isCancelled: false,
            organizer: { emailAddress: { address: "moi@vectio.test" } },
            attendees: [{ emailAddress: { address: evenement.adresse } }],
          },
        ],
      });
    }
    throw new Error(`Appel inattendu dans le test : ${url}`);
  };
  return appeler;
}

async function decor() {
  const moi = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  await db.connexionMicrosoft.create({
    data: { utilisateurId: moi.id, jetonChiffre: chiffrer("jeton"), portees: "offline_access User.Read Calendars.Read Mail.Send", compteMicrosoft: "moi@vectio.test" },
  });
  const compte = await creerCompte(`Client ${unique()}`);
  await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: moi.id } });
  const contact = await creerContact({ nom: `Interlocuteur ${unique()}`, email: `c-${unique()}@client.test`, compteId: compte.id, proprietaireId: moi.id });
  const id = `evt-${unique()}`;
  const options = { appeler: fauxMicrosoft({ id, adresse: contact.email!, debut: LE_7_JANVIER }), maintenant: MAINTENANT };
  return { moi, compte, contact, id, options };
}

describe("le formulaire", () => {
  it("la date de l'agenda se lit en heure locale, au format du champ", () => {
    expect(versValeurDateHeure(LE_7_JANVIER)).toBe("2027-01-07T10:30");
    expect(versValeurDateHeure(new Date("2026-07-01T08:05:00Z"))).toBe("2026-07-01T10:05");
  });

  it("pré-remplit la date du rendez-vous, et n'a que la date et une note", () => {
    const html = renderToStaticMarkup(
      createElement(FormulairePPlus, {
        nom: "Jeanne",
        dateInitiale: versValeurDateHeure(LE_7_JANVIER),
        enCours: false,
        erreur: null,
        onEnregistrer: () => {},
        onAnnuler: () => {},
      }),
    );
    expect(html).toMatch(/type="datetime-local"[^>]*value="2027-01-07T10:30"/);
    expect(html).toContain("Note (facultatif)");
    expect(html).not.toMatch(/Prochaine action|Pour le|Ce qui s.est dit/);
    expect(html.match(/<input/g)).toHaveLength(2);
  });
});

describe("le service", () => {
  it("sans date demandée, le P+ prend celle de l'agenda : planifié le 07/01 à 10 h 30 sur le bon contact", async () => {
    const { moi, compte, contact, id, options } = await decor();
    const rdv = attendreReussite(await confirmerRdvOutlook({ sourceId: id, compteRendu: "Présenter l'offre" }, contexteDUn(moi), options));
    expect(rdv).toMatchObject({ etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", contactId: contact.id, compteId: compte.id, compteRendu: "Présenter l'offre" });
    expect(rdv.dateActivite.toISOString()).toBe("2027-01-07T09:30:00.000Z");
    expect(await db.tache.count({ where: { contactId: contact.id } })).toBe(0);
  });

  it("la date se corrige : le P+ suit la date saisie, et son état aussi", async () => {
    const { moi, id, options } = await decor();
    const rdv = attendreReussite(await confirmerRdvOutlook({ sourceId: id, dateRendezVous: "2026-12-17T15:00" }, contexteDUn(moi), options));
    expect(rdv.dateActivite.getTime()).toBe(new Date("2026-12-17T15:00").getTime());
    expect(rdv.etatRendezVous).toBe("REALISE");
  });

  it("une date illisible est refusée, et rien en « voir comme »", async () => {
    const { moi, id, options } = await decor();
    attendreEchec(await confirmerRdvOutlook({ sourceId: id, dateRendezVous: "07/01/2027" }, contexteDUn(moi), options));
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreEchec(await confirmerRdvOutlook({ sourceId: id }, contexteDUn(moi, { observateur: { utilisateurId: observateur.id, prenom: "O", nom: "B", depuisLe: MAINTENANT } }), options));
    expect(await db.activite.count({ where: { sourceExterneId: id } })).toBe(0);
  });
});
