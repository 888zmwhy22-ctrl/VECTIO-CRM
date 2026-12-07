/**
 * Positionnements : RT, R+ ou refus, avec les règles de passage de
 * docs/VISION.md, section 3 bis ; droits ; suggestion de candidats.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as positionnements from "@/lib/services/positionnements";
import {
  attendreEchec,
  enProduction,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

async function creerBesoin(
  donnees: { proprietaireId?: string; competences?: string; statut?: string } = {},
) {
  const compte = await creerCompte();
  return db.besoin.create({
    data: { titre: "Data Engineer senior", compteId: compte.id, ...donnees },
  });
}

/** Candidat dont la fiche est validée : son CV est joint. */
async function candidatAvecCv(donnees: Parameters<typeof creerCandidatEnBase>[0] = {}) {
  const candidat = await creerCandidatEnBase(donnees);
  await joindreDocument(candidat.id, "CV");
  return candidat;
}

async function rt() {
  const [besoin, candidat] = await Promise.all([creerBesoin(), candidatAvecCv()]);
  return attendreReussite(
    await positionnements.positionnerCandidat(
      { besoinId: besoin.id, candidatId: candidat.id },
      contexteDe(null),
    ),
  );
}

describe("RT", () => {
  it("présente un candidat dont la fiche est validée", async () => {
    const positionnement = await rt();

    expect(positionnement.etape).toBe("RT");
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "POSITIONNEMENT", objetId: positionnement.id },
    });
    expect(ligne.action).toBe("CREATION");
  });

  it("refuse un candidat sans CV : sa fiche n'est pas validée", async () => {
    const [besoin, sansCv] = await Promise.all([creerBesoin(), creerCandidatEnBase()]);

    const refus = attendreEchec(
      await positionnements.positionnerCandidat(
        { besoinId: besoin.id, candidatId: sansCv.id },
        contexteDe(null),
      ),
    );
    expect(refus.message).toContain("Pour le RT, il manque : le CV du candidat");
  });

  it("refuse un besoin qui n'est plus actif, et un candidat opposé au démarchage", async () => {
    const [actif, gagne, oppose, candidat] = await Promise.all([
      creerBesoin(),
      creerBesoin({ statut: "D_PLUS" }),
      candidatAvecCv({ optOut: true }),
      candidatAvecCv(),
    ]);

    attendreEchec(
      await positionnements.positionnerCandidat(
        { besoinId: actif.id, candidatId: oppose.id },
        contexteDe(null),
      ),
    );
    attendreEchec(
      await positionnements.positionnerCandidat(
        { besoinId: gagne.id, candidatId: candidat.id },
        contexteDe(null),
      ),
    );
  });

  it("un candidat n'est présenté qu'une fois sur un même besoin", async () => {
    const [besoin, candidat] = await Promise.all([creerBesoin(), candidatAvecCv()]);
    const entree = { besoinId: besoin.id, candidatId: candidat.id };

    attendreReussite(await positionnements.positionnerCandidat(entree, contexteDe(null)));
    expect(
      attendreEchec(await positionnements.positionnerCandidat(entree, contexteDe(null))).message,
    ).toContain("déjà présenté");
  });
});

describe("R+ et refus", () => {
  const changer = (id: string, entree: Record<string, unknown>) =>
    positionnements.changerEtapePositionnement(id, entree, contexteDe(null));

  it("le R+ exige le TJM vendu et la date de démarrage prévue (règle éteinte, production)", async () => {
    const positionnement = await rt();

    expect(attendreEchec(await enProduction(() => changer(positionnement.id, { etape: "R_PLUS" }))).message).toBe(
      "Pour le R+, il manque : le TJM vendu ; la date de démarrage prévue.",
    );
    expect(
      attendreEchec(await enProduction(() => changer(positionnement.id, { etape: "R_PLUS", tjmVendu: 650 }))).message,
    ).toBe("Pour le R+, il manque : la date de démarrage prévue.");

    const retenu = attendreReussite(
      await changer(positionnement.id, {
        etape: "R_PLUS",
        tjmVendu: 650,
        demarragePrevuLe: "2026-12-01",
      }),
    );
    expect([retenu.etape, retenu.tjmVendu]).toEqual(["R_PLUS", 650]);
    expect(retenu.rPlusLe).not.toBeNull();
  });

  it("lot S3 : le R+ reprend le tarif du besoin et la disponibilité du candidat", async () => {
    const positionnement = await rt();
    const besoin = await db.besoin.update({ where: { id: positionnement.besoinId }, data: { tjmMin: 550, tjmMax: 620 } });
    const dispo = new Date();
    dispo.setDate(dispo.getDate() + 20);
    dispo.setHours(0, 0, 0, 0);
    await db.candidat.update({ where: { id: positionnement.candidatId }, data: { disponibleLe: dispo } });

    const retenu = attendreReussite(await changer(positionnement.id, { etape: "R_PLUS" }));
    expect([retenu.tjmVendu, retenu.demarragePrevuLe?.getTime()]).toEqual([besoin.tjmMax, dispo.getTime()]);
  });

  it("lot S3 : sans tarif sur le besoin, le TJM vendu reste exigé (une mission naît avec son TJM)", async () => {
    const positionnement = await rt();
    await db.besoin.update({ where: { id: positionnement.besoinId }, data: { tjmMin: null, tjmMax: null } });
    expect(attendreEchec(await changer(positionnement.id, { etape: "R_PLUS" })).message).toBe(
      "Pour le R+, il manque : le TJM vendu.",
    );
  });

  it("un refus exige un motif", async () => {
    const positionnement = await rt();

    const refus = attendreEchec(await changer(positionnement.id, { etape: "REFUSE" }));
    expect(refus.erreurs?.motifRefus).toBeDefined();

    const refuse = attendreReussite(
      await changer(positionnement.id, { etape: "REFUSE", motifRefus: "TARIF" }),
    );
    expect(refuse.refuseLe).not.toBeNull();
  });

  it("revenir au RT efface le motif mais garde la date du refus", async () => {
    const positionnement = await rt();
    attendreReussite(await changer(positionnement.id, { etape: "REFUSE", motifRefus: "TARIF" }));

    const rouvert = attendreReussite(await changer(positionnement.id, { etape: "RT" }));

    expect(rouvert.motifRefus).toBeNull();
    expect(rouvert.refuseLe).not.toBeNull();
  });
});

describe("droits", () => {
  it("le responsable du besoin obtient le R+ d'un RT fait par un recruteur ; un autre commercial non ; l'alternant jamais", async () => {
    const [recruteur, responsableBesoin, autreCommercial, alternant] = await Promise.all([
      creerUtilisateur("RECRUTEUR"),
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
      creerUtilisateur("ALTERNANT"),
    ]);
    const besoin = await creerBesoin({ proprietaireId: responsableBesoin.id });
    const candidat = await candidatAvecCv();

    const positionnement = attendreReussite(
      await positionnements.positionnerCandidat(
        { besoinId: besoin.id, candidatId: candidat.id },
        contexteDe(recruteur.id, { ...contexteDuCode("RECRUTEUR") }),
      ),
    );
    const refuser = (utilisateurId: string, code: string) =>
      positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "REFUSE", motifRefus: "TARIF" },
        contexteDe(utilisateurId, contexteDuCode(code)),
      );

    attendreEchec(await refuser(autreCommercial.id, "MANAGER"));
    attendreEchec(await refuser(alternant.id, "ALTERNANT"));
    attendreReussite(await refuser(responsableBesoin.id, "MANAGER"));
  });
});

describe("suggestion de candidats", () => {
  it("classe par compétences trouvées, et écarte opposés, écartés et déjà présentés", async () => {
    const besoin = await creerBesoin({ competences: "Spark, Python, Azure Data Factory" });
    const [complet, partiel, , oppose, ecarte, dejaPresente] = await Promise.all([
      candidatAvecCv({ competences: "Python, Spark, Azure Data Factory, SQL" }),
      creerCandidatEnBase({ competences: "Python, Django" }),
      creerCandidatEnBase({ competences: "Java, Spring" }),
      creerCandidatEnBase({ competences: "Spark, Python", optOut: true }),
      creerCandidatEnBase({ competences: "Spark, Python", statut: "ECARTE" }),
      candidatAvecCv({ competences: "Spark, Python, Azure Data Factory" }),
    ]);
    attendreReussite(
      await positionnements.positionnerCandidat(
        { besoinId: besoin.id, candidatId: dejaPresente.id },
        contexteDe(null),
      ),
    );

    const suggestions = attendreReussite(await positionnements.suggererCandidats(besoin.id, contexteDe(null)));
    const ids = suggestions.map((suggestion) => suggestion.candidat.id);

    expect(ids[0]).toBe(complet.id);
    expect(ids).toContain(partiel.id);
    expect(ids).not.toContain(oppose.id);
    expect(ids).not.toContain(ecarte.id);
    expect(ids).not.toContain(dejaPresente.id);
    expect(suggestions[0].raisons[0]).toBe("3 compétences sur 3");

    // Le candidat sans CV est suggéré, mais l'écran est prévenu.
    const sansCv = suggestions.find((suggestion) => suggestion.candidat.id === partiel.id);
    expect(sansCv?.aUnCv).toBe(false);
    expect(sansCv?.raisons).toContain("CV à joindre avant le RT");
  });

  it("découpe les compétences en mots-clés utiles", () => {
    expect(positionnements.motsCles("Spark, Python ; Azure Data Factory")).toEqual([
      "spark",
      "python",
      "azure data factory",
    ]);
    expect(positionnements.motsCles("Bonne connaissance de Kafka et de Flink")).toEqual([
      "kafka",
      "flink",
    ]);
  });
});
