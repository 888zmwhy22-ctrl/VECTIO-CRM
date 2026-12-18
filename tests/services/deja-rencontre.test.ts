/**
 * « Déjà rencontré » (décision de Louis du 11/12/2026, revue le 18/12/2026) :
 * un P+ AJOUTE le contact à la liste « Déjà rencontré » de l'auteur, dans la
 * transaction du P+, SANS le retirer de ses autres listes. Trois portes : mode
 * appel, fiche, confirmation d'un RDV Flunter. Éprouvé dans les deux sens :
 * un appel sans rendez-vous ne déplace rien.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { creerActivite } from "@/lib/services/activites";
import { enregistrerResultatAppel } from "@/lib/services/appels";
import { confirmerRdvFlunter } from "@/lib/services/rdv-flunter";
import { SOURCE_FLUNTER } from "@/lib/services/flunter";
import { GENRE_ISSUE } from "@/lib/services/flunter-referentiels";
import { envoyerListeAFlunter } from "@/lib/services/flunter-envoi";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const unique = () => Math.random().toString(36).slice(2, 10);
const unNumero = () => `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0").replace(/(\d\d)(?=\d)/g, "$1 ")}`;
const demain = () => {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  d.setHours(10, 0, 0, 0);
  return d;
};
const enTexte = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T10:00`;

afterEach(() => vi.unstubAllEnvs());

/** Un prospect dans deux listes : l'une à moi, l'autre à un collègue. */
async function prospectEnListes(moi: { id: string }) {
  const collegue = await creerUtilisateur("MANAGER");
  const compte = await creerCompte(`Prospect ${unique()}`);
  const contact = await creerContact({ nom: `Lead ${unique()}`, mobile: unNumero(), compteId: compte.id, proprietaireId: moi.id });
  const mienne = await db.liste.create({ data: { nom: `Ma campagne ${unique()}`, creeParId: moi.id } });
  const sienne = await db.liste.create({ data: { nom: `Sa campagne ${unique()}`, creeParId: collegue.id } });
  for (const liste of [mienne, sienne]) await db.contactDansListe.create({ data: { contactId: contact.id, listeId: liste.id } });
  return { contact, compte, mienne, sienne, collegue };
}

async function listesDe(contactId: string) {
  return db.contactDansListe.findMany({ where: { contactId }, select: { liste: { select: { role: true, creeParId: true, nom: true } } } });
}

describe("un P+ range le contact dans « Déjà rencontré »", () => {
  it("depuis le mode appel : entré dans celle de l'auteur, GARDÉ dans ses autres listes, journalisé", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const { contact, mienne, sienne } = await prospectEnListes(moi);

    attendreReussite(await enregistrerResultatAppel({ contactId: contact.id, issue: "RDV_PRIS", rdvLe: enTexte(demain()) }, contexteDUn(moi)));

    const listes = await listesDe(contact.id);
    expect(listes).toHaveLength(3);
    expect(listes.map((l) => l.liste.nom).sort()).toEqual(["Déjà rencontré", mienne.nom, sienne.nom].sort());
    expect(listes.find((l) => l.liste.role)?.liste).toMatchObject({ role: ROLE_DEJA_RENCONTRE, creeParId: moi.id });
    const journal = await db.journalModification.findMany({ where: { objet: "CONTACT", objetId: contact.id, champ: "listes" } });
    expect(journal.at(-1)?.nouvelleValeur?.split(", ").sort()).toEqual(["Déjà rencontré", mienne.nom, sienne.nom].sort());
  });

  it("depuis la fiche : même effet, et un second P+ ne recrée ni liste ni ligne (idempotent)", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const { contact, compte } = await prospectEnListes(moi);
    const rdv = () =>
      creerActivite({ type: "RDV", sens: "SORTANT", sujet: "Rendez-vous", dateActivite: enTexte(demain()), contactId: contact.id, compteId: compte.id }, contexteDUn(moi));

    attendreReussite(await rdv());
    attendreReussite(await rdv());

    expect(await db.liste.count({ where: { creeParId: moi.id, role: ROLE_DEJA_RENCONTRE } })).toBe(1);
    const listes = await listesDe(contact.id);
    expect(listes.map((l) => l.liste.role).filter(Boolean)).toEqual([ROLE_DEJA_RENCONTRE]);
    expect(listes).toHaveLength(3);
    expect(await db.journalModification.count({ where: { objet: "CONTACT", objetId: contact.id, champ: "listes" } })).toBe(1);
  });

  it("depuis la confirmation d'un RDV Flunter", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const { contact, compte } = await prospectEnListes(moi);
    const maintenant = new Date(2026, 11, 10, 10, 0);
    const valeur = 100_000 + Math.floor(Math.random() * 800_000);
    await db.referentielFlunter.create({ data: { genre: GENRE_ISSUE, cle: String(valeur), libelle: "outcome.meeting_booked", luLe: maintenant } });
    await db.contactFlunter.create({
      data: { contactId: contact.id, flunterUuid: `fc-${unique()}`, issueFlunter: valeur, appelsFlunter: 1, dernierAppelFlunterLe: new Date(2026, 11, 9, 15), reluLe: maintenant },
    });
    await db.activite.create({
      data: { type: "APPEL", sens: "SORTANT", sujet: "Appel Flunter", dateActivite: new Date(2026, 11, 9, 15), contactId: contact.id, compteId: compte.id, auteurId: moi.id, sourceExterne: SOURCE_FLUNTER, sourceExterneId: `flunter:${unique()}` },
    });

    attendreReussite(await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: "2027-01-12T10:00" }, contexteDUn(moi), maintenant));

    const listes = await listesDe(contact.id);
    expect(listes.filter((l) => l.liste.role).map((l) => [l.liste.role, l.liste.creeParId])).toEqual([[ROLE_DEJA_RENCONTRE, moi.id]]);
    expect(listes).toHaveLength(3);
  });

  it("dans l'autre sens : un appel sans rendez-vous ne déplace rien", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const { contact } = await prospectEnListes(moi);
    attendreReussite(await enregistrerResultatAppel({ contactId: contact.id, issue: "NRP" }, contexteDUn(moi)));
    expect((await listesDe(contact.id)).map((l) => l.liste.role)).toEqual([null, null]);
  });

  it("la réservation d'un collègue ou ce RDV lui-même n'empêche pas l'entrée ; un opposé n'entre pas", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const { contact, compte, collegue } = await prospectEnListes(moi);
    // Un vrai échange récent d'un collègue : le contact est « suivi par » lui (règle 54).
    await db.activite.create({
      data: { type: "APPEL", sens: "SORTANT", issueAppel: "RAPPELER", sujet: "Appel", dateActivite: new Date(), contactId: contact.id, compteId: compte.id, auteurId: collegue.id },
    });
    attendreReussite(
      await creerActivite({ type: "RDV", sens: "SORTANT", sujet: "Rendez-vous", dateActivite: enTexte(demain()), contactId: contact.id, compteId: compte.id }, contexteDUn(moi)),
    );
    expect((await listesDe(contact.id)).map((l) => l.liste.role).filter(Boolean)).toEqual([ROLE_DEJA_RENCONTRE]);

    const { contact: oppose, compte: compteOppose } = await prospectEnListes(moi);
    await db.contact.update({ where: { id: oppose.id }, data: { optOut: true } });
    attendreReussite(
      await creerActivite({ type: "RDV", sens: "SORTANT", sujet: "Rendez-vous", dateActivite: enTexte(demain()), contactId: oppose.id, compteId: compteOppose.id }, contexteDUn(moi)),
    );
    expect((await listesDe(oppose.id)).map((l) => l.liste.role)).toEqual([null, null]);
  });

  it("la liste « Déjà rencontré » s'envoie à Flunter comme une autre", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const { contact } = await prospectEnListes(moi);
    attendreReussite(await enregistrerResultatAppel({ contactId: contact.id, issue: "RDV_PRIS", rdvLe: enTexte(demain()) }, contexteDUn(moi)));
    const liste = await db.liste.findFirstOrThrow({ where: { creeParId: moi.id, role: ROLE_DEJA_RENCONTRE } });

    let contactsCrees = 0;
    const lire: LecteurFlunter = async (adresse, init) => {
      const chemin = new URL(adresse).pathname;
      const methode = init.method ?? "GET";
      const json = async () => {
        if (chemin.endsWith("/users")) return { data: [{ uuid: "u-1", email: moi.email }], errors: [] };
        if (methode === "POST" && chemin.endsWith("/campaigns")) return { data: { campaign: { uuid: "c-1" }, importSummary: { createdCount: 0 } }, errors: [] };
        if (methode === "POST" && chemin.endsWith("/contacts")) return { data: { uuid: `fc-${++contactsCrees}` }, errors: [] };
        if (methode === "GET" && chemin.endsWith("/calls")) return { data: { results: [], totalPages: 1, currentPage: 1 }, errors: [] };
        return { data: [], errors: [] };
      };
      return { ok: true, status: 200, json };
    };
    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire, pause: 0 }));
    expect(bilan.ajoutes).toBe(1);
  });
});
