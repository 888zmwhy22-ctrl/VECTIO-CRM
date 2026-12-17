/**
 * =============================================================================
 *  Pipeline des besoins (lot 10a)
 * =============================================================================
 *  Besoin ouvert → Shooté → RT → R+ → D+ se CALCULE ; Perdu et Abandonné se
 *  décident, avec un motif, jamais après le D+.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { statutBesoinCalcule } from "@/lib/business";
import * as besoins from "@/lib/services/besoins";
import * as positionnements from "@/lib/services/positionnements";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  contexteDUn,
  joindreDocument,
} from "../outils";

const contexte = contexteDe(null);

async function candidatAvecCv() {
  const candidat = await creerCandidatEnBase({});
  await joindreDocument(candidat.id, "CV");
  return candidat;
}

async function besoinNeuf() {
  const compte = await creerCompte();
  return creerBesoinEnBase({ compteId: compte.id });
}

const statutDe = async (id: string) => (await db.besoin.findUniqueOrThrow({ where: { id } })).statut;

describe("la règle, sans base", () => {
  const vide = { statut: "OUVERT", missionDemarree: false, positionnements: [] };
  const pos = (etape: string, extra: Partial<{ archiveLe: Date | null; missionAnnulee: boolean }> = {}) => ({
    etape,
    archiveLe: null,
    missionAnnulee: false,
    ...extra,
  });

  it("le plus avancé gagne", () => {
    expect(statutBesoinCalcule(vide)).toBe("OUVERT");
    expect(statutBesoinCalcule({ ...vide, positionnements: [pos("SHOOTE")] })).toBe("SHOOTE");
    expect(statutBesoinCalcule({ ...vide, positionnements: [pos("SHOOTE"), pos("RT")] })).toBe("RT");
    expect(statutBesoinCalcule({ ...vide, positionnements: [pos("RT"), pos("R_PLUS")] })).toBe("R_PLUS");
    expect(statutBesoinCalcule({ ...vide, missionDemarree: true })).toBe("D_PLUS");
  });

  it("un refus laisse le besoin « shooté » : le CV est bien parti", () => {
    expect(statutBesoinCalcule({ ...vide, positionnements: [pos("REFUSE")] })).toBe("SHOOTE");
  });

  it("un R+ dont la mission est annulée ne compte plus, un positionnement archivé non plus", () => {
    expect(statutBesoinCalcule({ ...vide, positionnements: [pos("R_PLUS", { missionAnnulee: true })] })).toBe("SHOOTE");
    expect(statutBesoinCalcule({ ...vide, positionnements: [pos("RT", { archiveLe: new Date() })] })).toBe("OUVERT");
  });

  it("une clôture tient, sauf devant un D+", () => {
    expect(statutBesoinCalcule({ ...vide, statut: "PERDU", positionnements: [pos("RT")] })).toBe("PERDU");
    expect(statutBesoinCalcule({ ...vide, statut: "ANNULE", missionDemarree: true })).toBe("D_PLUS");
  });
});

describe("le statut suit les positionnements", () => {
  it("CV envoyé → Shooté, puis RT, puis refus → Shooté", async () => {
    const [besoin, candidat] = await Promise.all([besoinNeuf(), candidatAvecCv()]);

    const positionnement = attendreReussite(
      await positionnements.positionnerCandidat(
        { besoinId: besoin.id, candidatId: candidat.id, etape: "SHOOTE" },
        contexte,
      ),
    );
    expect(await statutDe(besoin.id)).toBe("SHOOTE");
    expect(positionnement.rtLe).toBeNull();

    const enRt = attendreReussite(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "RT" }, contexte),
    );
    expect(await statutDe(besoin.id)).toBe("RT");
    expect(enRt.rtLe).not.toBeNull();

    attendreReussite(
      await positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "REFUSE", motifRefus: "TARIF" },
        contexte,
      ),
    );
    expect(await statutDe(besoin.id)).toBe("SHOOTE");

    // Le recalcul est journalisé : personne ne l'a saisi.
    const traces = await db.journalModification.findMany({
      where: { objet: "BESOIN", objetId: besoin.id, champ: "statut" },
      orderBy: { creeLe: "asc" },
    });
    expect(traces.map((ligne) => ligne.nouvelleValeur)).toEqual(["SHOOTE", "RT", "SHOOTE"]);
  });

  it("un RT revient au simple envoi de CV pour corriger une erreur (17/12/2026), pas un refus", async () => {
    const [besoin, candidat] = await Promise.all([besoinNeuf(), candidatAvecCv()]);
    const positionnement = attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id }, contexte),
    );

    attendreReussite(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "SHOOTE" }, contexte),
    );
    expect(await statutDe(besoin.id)).toBe("SHOOTE");

    attendreReussite(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "REFUSE", motifRefus: "TARIF" }, contexte),
    );
    attendreEchec(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "SHOOTE" }, contexte),
    );
  });
});

describe("lot I : chaque ligne dit quand et par qui son étape a été faite", () => {
  it("pose la date et l'auteur à chaque changement d'étape, jamais sans changement", async () => {
    const [besoin, candidat] = await Promise.all([besoinNeuf(), candidatAvecCv()]);
    const [awa, louis] = [await creerUtilisateur("COSMIC_FOUNDER"), await creerUtilisateur("COSMIC_FOUNDER")];

    const cree = attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id, etape: "SHOOTE" }, contexteDUn(awa)),
    );
    expect(cree).toMatchObject({ etapeParId: awa.id });
    expect(cree.etapeLe).toBeInstanceOf(Date);

    const enRt = attendreReussite(await positionnements.changerEtapePositionnement(cree.id, { etape: "RT" }, contexteDUn(louis)));
    expect(enRt.etapeParId).toBe(louis.id);

    // Un complément sur la même étape ne la redate pas, ni ne change son auteur.
    const meme = await positionnements.changerEtapePositionnement(cree.id, { etape: "RT" }, contexteDUn(awa));
    if (meme.succes) {
      expect(meme.donnees.etapeParId).toBe(louis.id);
      expect(meme.donnees.etapeLe?.getTime()).toBe(enRt.etapeLe?.getTime());
    }

    attendreReussite(
      await positionnements.changerEtapePositionnement(cree.id, { etape: "REFUSE", motifRefus: "TARIF", commentaireRefus: "trop cher" }, contexteDUn(awa)),
    );
    const fiche = attendreReussite(await besoins.lireFicheBesoin(besoin.id, {}, contexteDUn(louis)));
    expect(fiche.positionnements[0]).toMatchObject({
      etape: "REFUSE",
      motifRefus: "TARIF",
      commentaireRefus: "trop cher",
      etapePar: { prenom: awa.prenom, nom: awa.nom },
    });
    expect(fiche.positionnements[0].refuseLe).toBeInstanceOf(Date);
  });
});

describe("perdre, abandonner, rouvrir", () => {
  it("refuse de passer en Perdu sans motif, ou avec un motif d'abandon", async () => {
    const besoin = await besoinNeuf();

    const sansMotif = attendreEchec(await besoins.changerStatutBesoin(besoin.id, { statut: "PERDU" }, contexte));
    expect(sansMotif.erreurs?.motifCloture).toBeDefined();
    attendreEchec(
      await besoins.changerStatutBesoin(besoin.id, { statut: "PERDU", motifCloture: "BUDGET_COUPE" }, contexte),
    );
    expect(await statutDe(besoin.id)).toBe("OUVERT");
  });

  it("perd avec un motif, puis rouvre au statut que ses positionnements lui donnent", async () => {
    const [besoin, candidat] = await Promise.all([besoinNeuf(), candidatAvecCv()]);
    attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id }, contexte),
    );

    const perdu = attendreReussite(
      await besoins.changerStatutBesoin(
        besoin.id,
        { statut: "PERDU", motifCloture: "CANDIDAT_DESISTE", commentaireCloture: "Parti chez un concurrent." },
        contexte,
      ),
    );
    expect([perdu.statut, perdu.motifCloture]).toEqual(["PERDU", "CANDIDAT_DESISTE"]);
    expect(perdu.clotureLe).not.toBeNull();

    const rouvert = attendreReussite(await besoins.changerStatutBesoin(besoin.id, { statut: "OUVERT" }, contexte));
    expect([rouvert.statut, rouvert.motifCloture, rouvert.clotureLe]).toEqual(["RT", null, null]);
  });

  it("refuse de perdre un besoin après son D+", async () => {
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id, statut: "D_PLUS" });

    attendreEchec(
      await besoins.changerStatutBesoin(besoin.id, { statut: "PERDU", motifCloture: "PRIX" }, contexte),
    );
  });

  it("le formulaire complet ne change plus le statut", async () => {
    const besoin = await besoinNeuf();

    attendreReussite(
      await besoins.modifierBesoin(
        besoin.id,
        { titre: "Renommé", compteId: besoin.compteId, priorite: "HAUTE", statut: "PERDU" },
        contexte,
      ),
    );
    expect(await statutDe(besoin.id)).toBe("OUVERT");
  });
});
