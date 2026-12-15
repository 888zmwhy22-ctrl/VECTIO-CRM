/**
 * La transcription d'un appel Flunter, gardée sur l'échange (15/12/2026,
 * décision de Louis qui revient sur « ni transcription, ni résumé » de la
 * règle 25). Ce sont les paroles d'un tiers : elles suivent le sort de
 * l'échange qui les porte — VIDÉES à l'anonymisation d'un contact comme d'un
 * candidat (règle 16), RENDUES par l'export RGPD d'une personne (droit
 * d'accès). Qu'elles ne partent jamais chez Claude est éprouvé dans
 * `ia-claude.test.ts` ; leur import, dans `flunter-enrichi.test.ts`.
 */

import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { exporterDonneesPersonne } from "@/lib/services/export-personne";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import { anonymiserContact } from "@/lib/services/rgpd-contacts";
import { attendreReussite, contexteDe, contexteDuCode, creerCandidatEnBase, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 15, 10, 0);
const ADMIN = contexteDe(null, { ...contexteDuCode("COSMIC_FOUNDER") });
const CLE_D_ORIGINE = process.env.CLE_EMPREINTES_OPPOSITION;

beforeEach(() => {
  process.env.CLE_EMPREINTES_OPPOSITION = randomBytes(32).toString("base64");
});
afterEach(() => {
  if (CLE_D_ORIGINE === undefined) delete process.env.CLE_EMPREINTES_OPPOSITION;
  else process.env.CLE_EMPREINTES_OPPOSITION = CLE_D_ORIGINE;
});

const unique = () => Math.random().toString(36).slice(2, 10);

/** Un appel Flunter importé, avec sa transcription et son résumé. */
async function appelTranscrit(fiche: { contactId?: string; candidatId?: string; compteId?: string }) {
  return db.activite.create({
    data: {
      type: "APPEL",
      sens: "SORTANT",
      sujet: "Appel Flunter (4 min)",
      dateActivite: new Date(2026, 11, 1, 9, 0),
      ...fiche,
      sourceExterne: "FLUNTER_APPEL",
      sourceExterneId: `flunter:${unique()}`,
      transcriptFlunter: "Bonjour, ici Jeanne Leroy, je vous rappelle au 06 11 22 33 44.",
      resumeTranscriptFlunter: "Jeanne Leroy accepte un rendez-vous mardi.",
    },
  });
}

describe("la transcription d'un appel Flunter suit le sort de son échange", () => {
  it("l'anonymisation d'un contact la vide, résumé compris", async () => {
    const compte = await creerCompte(`Atlas ${unique()}`);
    const contact = await creerContact({ prenom: "Jeanne", nom: `Leroy${unique()}`, compteId: compte.id });
    const appel = await appelTranscrit({ contactId: contact.id, compteId: compte.id });

    attendreReussite(await anonymiserContact(contact.id, {}, ADMIN, MAINTENANT));

    expect(await db.activite.findUniqueOrThrow({ where: { id: appel.id } })).toMatchObject({
      transcriptFlunter: null,
      resumeTranscriptFlunter: null,
    });
  });

  it("l'anonymisation d'un candidat la vide aussi", async () => {
    const candidat = await creerCandidatEnBase({ prenom: "Jeanne", nom: `Leroy${unique()}` });
    const appel = await appelTranscrit({ candidatId: candidat.id });

    attendreReussite(await anonymiserCandidat(candidat.id, ADMIN, MAINTENANT));

    expect(await db.activite.findUniqueOrThrow({ where: { id: appel.id } })).toMatchObject({
      transcriptFlunter: null,
      resumeTranscriptFlunter: null,
    });
  });

  it("l'export RGPD d'un contact la rend, avec son résumé", async () => {
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await creerCompte(`Atlas ${unique()}`);
    const contact = await creerContact({ prenom: "Jeanne", nom: `Leroy${unique()}`, compteId: compte.id });
    await appelTranscrit({ contactId: contact.id, compteId: compte.id });

    const donnees = attendreReussite(await exporterDonneesPersonne({ genre: "CONTACT", id: contact.id }, contexteDe(admin.id, contexteDuCode("COSMIC_FOUNDER"))));
    const [ligne] = donnees.sections.find((s) => s.cle === "echanges")!.lignes;
    expect(ligne).toMatchObject({
      "Transcription Flunter": "Bonjour, ici Jeanne Leroy, je vous rappelle au 06 11 22 33 44.",
      "Résumé de la transcription": "Jeanne Leroy accepte un rendez-vous mardi.",
    });
  });
});
