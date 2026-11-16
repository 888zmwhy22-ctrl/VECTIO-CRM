/**
 * =============================================================================
 *  Lot « Variable » — les barèmes versionnés
 * =============================================================================
 *  Tout est donnée, rien n'est rétroactif : une version vaut à partir de sa
 *  date d'effet, une composante trimestrielle suit la version du PREMIER jour
 *  du trimestre, et seul le palier le plus haut atteint est payé.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  baremeDuTrimestre,
  baremeEnVigueur,
  decrireBareme,
  palierAtteint,
  palierSuivant,
  premierJourDuTrimestre,
  type BaremeLu,
} from "@/lib/baremes";
import { enregistrerBareme, fixerLettreObjectifs, lireReglesDuVariable, lireVersionsDeBaremes } from "@/lib/services/baremes";
import { fixerPosteUtilisateur } from "@/lib/services/postes";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

const PALIERS = [
  { seuil: 2, montantCentimes: 100_000, tauxCentiemes: null },
  { seuil: 4, montantCentimes: 250_000, tauxCentiemes: null },
];

describe("quelle version vaut quand", () => {
  const versions = [{ dateEffet: "2026-01-01" }, { dateEffet: "2026-05-15" }];

  it("la plus récente dont la date d'effet est passée", () => {
    expect(baremeEnVigueur(versions, "2025-12-31")).toBeNull();
    expect(baremeEnVigueur(versions, "2026-05-14")?.dateEffet).toBe("2026-01-01");
    expect(baremeEnVigueur(versions, "2026-05-15")?.dateEffet).toBe("2026-05-15");
  });

  it("une version créée en cours de trimestre ne vaut qu'au trimestre suivant", () => {
    expect(premierJourDuTrimestre("2026-05-20")).toBe("2026-04-01");
    // Le 20 mai, le D+ suit la version du 15 mai…
    expect(baremeEnVigueur(versions, "2026-05-20")?.dateEffet).toBe("2026-05-15");
    // … mais le bonus du 2e trimestre reste sur celle du 1er avril.
    expect(baremeDuTrimestre(versions, "2026-05-20")?.dateEffet).toBe("2026-01-01");
    expect(baremeDuTrimestre(versions, "2026-07-01")?.dateEffet).toBe("2026-05-15");
  });

  it("seul le palier le plus haut atteint est payé", () => {
    expect(palierAtteint(PALIERS, 1)).toBeNull();
    expect(palierAtteint(PALIERS, 3)?.montantCentimes).toBe(100_000);
    expect(palierAtteint(PALIERS, 5)?.montantCentimes).toBe(250_000);
    expect(palierSuivant(PALIERS, 3)?.seuil).toBe(4);
    expect(palierSuivant(PALIERS, 4)).toBeNull();
  });

  it("le pourcentage de marge ne s'applique qu'à la part qui dépasse le seuil, et la page le dit", () => {
    const marge: BaremeLu = {
      id: "m",
      posteId: "p",
      dateEffet: "2026-01-01",
      composantes: [
        { type: "MARGE_PERIMETRE", active: true, montantCentimes: null, tauxCentiemes: 500, seuilCentimes: 2_000_000, joursAcquisition: null, delaiMois: null, seuilJours: null, paliers: [] },
      ],
    };
    expect(decrireBareme(marge)[0].phrases[0].replace(/\s/g, " ")).toBe(
      "5 % de la seule part de la marge du trimestre qui dépasse 20 000 € — rien en dessous.",
    );
  });

  it("le barème se dit en français, sans les composantes désactivées", () => {
    const bareme: BaremeLu = {
      id: "b",
      posteId: "p",
      dateEffet: "2026-01-01",
      composantes: [
        { type: "PRIME_DEMARRAGE", active: true, montantCentimes: 100_000, tauxCentiemes: null, seuilCentimes: null, joursAcquisition: 60, delaiMois: null, seuilJours: null, paliers: [] },
        { type: "BONUS_TRIMESTRIEL", active: true, montantCentimes: null, tauxCentiemes: null, seuilCentimes: null, joursAcquisition: null, delaiMois: null, seuilJours: null, paliers: PALIERS },
        { type: "TAUX_MARGE_MINIMAL", active: false, montantCentimes: null, tauxCentiemes: 2000, seuilCentimes: null, joursAcquisition: null, delaiMois: null, seuilJours: null, paliers: [] },
      ],
    };
    const texte = decrireBareme(bareme);
    expect(texte.map((ligne) => ligne.type)).toEqual(["PRIME_DEMARRAGE", "BONUS_TRIMESTRIEL"]);
    expect(texte[0].phrases[0].replace(/\s/g, " ")).toBe("1 000 € par D+, acquis à 60 jours travaillés.");
    expect(texte[1].phrases.map((phrase) => phrase.replace(/\s/g, " "))).toEqual([
      "2 D+ acquis dans le trimestre → 1 000 €",
      "4 D+ acquis dans le trimestre → 2 500 €",
    ]);
  });
});

/** Le barème d'un BM tel que l'écran l'envoie : des euros, des textes. */
const BAREME_BM = {
  dateEffet: "2026-01-01",
  composantes: [
    { type: "PRIME_DEMARRAGE", active: true, montant: "1 000", joursAcquisition: "60" },
    { type: "PRIME_OUVERTURE", active: true, montant: "1500" },
    { type: "PRIME_CONFIRMATION", active: true, montant: "500", delaiMois: "12" },
    {
      type: "BONUS_TRIMESTRIEL",
      active: true,
      paliers: [
        { seuil: "2", montant: "1000" },
        { seuil: "4", montant: "2500" },
        { seuil: "", montant: "" },
      ],
    },
  ],
};

async function situation() {
  const louis = await creerUtilisateur("COSMIC_FOUNDER");
  const poste = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_MANAGER" } });
  return { louis, poste, contexte: contexteDUn(louis) };
}

describe("enregistrer un barème", () => {
  it("convertit les euros en centimes et garde les paliers saisis", async () => {
    const { poste, contexte } = await situation();
    attendreReussite(await enregistrerBareme(poste.id, BAREME_BM, contexte));

    const [version] = (await lireVersionsDeBaremes([poste.id])).get(poste.id) ?? [];
    const demarrage = version.composantes.find((composante) => composante.type === "PRIME_DEMARRAGE");
    expect(demarrage?.montantCentimes).toBe(100_000);
    expect(demarrage?.joursAcquisition).toBe(60);
    const bonus = version.composantes.find((composante) => composante.type === "BONUS_TRIMESTRIEL");
    expect(bonus?.paliers.map((palier) => [palier.seuil, palier.montantCentimes])).toEqual([
      [2, 100_000],
      [4, 250_000],
    ]);
  });

  it("une nouvelle date crée une version ; la même date corrige, au journal", async () => {
    const { poste, contexte } = await situation();
    attendreReussite(await enregistrerBareme(poste.id, BAREME_BM, contexte));
    attendreReussite(await enregistrerBareme(poste.id, { ...BAREME_BM, dateEffet: "2027-01-01" }, contexte));
    expect((await lireVersionsDeBaremes([poste.id])).get(poste.id)).toHaveLength(2);

    const corrige = {
      ...BAREME_BM,
      composantes: [{ type: "PRIME_DEMARRAGE", active: true, montant: "1200", joursAcquisition: "60" }],
    };
    const { id } = attendreReussite(await enregistrerBareme(poste.id, corrige, contexte));
    expect((await lireVersionsDeBaremes([poste.id])).get(poste.id)).toHaveLength(2);

    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "BAREME", objetId: id, champ: "contenu", action: "MODIFICATION", ancienneValeur: { not: null } },
    });
    expect(ligne.ancienneValeur).toContain("1");
    expect(ligne.nouvelleValeur?.replace(/\s/g, " ")).toContain("1 200 € par D+");
  });

  it("refuse un montant illisible plutôt que de recoller des chiffres", async () => {
    const { poste, contexte } = await situation();
    const refus = attendreEchec(
      await enregistrerBareme(
        poste.id,
        { dateEffet: "2026-01-01", composantes: [{ type: "PRIME_DEMARRAGE", active: true, montant: "12,3,4" }] },
        contexte,
      ),
    );
    expect(refus.code).toBe("VALIDATION");
  });

  it("refuse une composante active qui ne dit pas ce qu'elle paie", async () => {
    const { poste, contexte } = await situation();
    const refus = attendreEchec(
      await enregistrerBareme(
        poste.id,
        { dateEffet: "2026-01-01", composantes: [{ type: "PRIME_OUVERTURE", active: true, montant: "" }] },
        contexte,
      ),
    );
    expect(refus.code).toBe("VALIDATION");
  });

  it("refuse un palier qui paie à la fois un montant et un pourcentage", async () => {
    const { poste, contexte } = await situation();
    const refus = attendreEchec(
      await enregistrerBareme(
        poste.id,
        {
          dateEffet: "2026-01-01",
          composantes: [{ type: "CROISSANCE_ORGANIQUE", active: true, paliers: [{ seuil: "100", montant: "500", taux: "1" }] }],
        },
        contexte,
      ),
    );
    expect(refus.code).toBe("VALIDATION");
  });

  it("est refusé à qui ne gère pas les variables", async () => {
    const { poste } = await situation();
    const bm = await creerUtilisateur("MANAGER");
    expect(attendreEchec(await enregistrerBareme(poste.id, BAREME_BM, contexteDUn(bm))).code).toBe("DROIT");
  });
});

describe("la page des règles", () => {
  it("dit les règles de SON poste, et refuse celles d'un autre poste", async () => {
    const { louis, poste, contexte } = await situation();
    attendreReussite(await enregistrerBareme(poste.id, BAREME_BM, contexte));
    const bm = await creerUtilisateur("MANAGER", { responsableId: louis.id });
    attendreReussite(await fixerPosteUtilisateur(bm.id, { posteId: poste.id, du: "2026-01-01" }, contexte));

    const regles = attendreReussite(await lireReglesDuVariable(contexteDUn(bm)));
    expect(regles.poste?.libelle).toBe("Business Manager");
    expect(regles.enVigueur?.composantes.map((ligne) => ligne.type)).toEqual([
      "PRIME_DEMARRAGE",
      "PRIME_OUVERTURE",
      "PRIME_CONFIRMATION",
      "BONUS_TRIMESTRIEL",
    ]);

    const directeur = await db.poste.findUniqueOrThrow({ where: { code: "DIRECTEUR" } });
    expect(attendreEchec(await lireReglesDuVariable(contexteDUn(bm), directeur.id)).code).toBe("DROIT");
    // Qui gère les barèmes lit tous les postes.
    expect(attendreReussite(await lireReglesDuVariable(contexte, directeur.id)).enVigueur).toBeNull();
  });
});

describe("la lettre d'objectifs", () => {
  it("n'est qu'une date, qui se corrige au journal", async () => {
    const { louis, contexte } = await situation();
    const bm = await creerUtilisateur("MANAGER", { responsableId: louis.id });
    const { id } = attendreReussite(await fixerLettreObjectifs(bm.id, { annee: 2026, signeeLe: "2026-01-15" }, contexte));
    attendreReussite(await fixerLettreObjectifs(bm.id, { annee: "2026", signeeLe: "2026-01-20" }, contexte));
    expect((await db.lettreObjectifs.findUniqueOrThrow({ where: { id } })).signeeLe).toBe("2026-01-20");
    expect(
      await db.journalModification.count({ where: { objet: "LETTRE_OBJECTIFS", objetId: id, champ: "signeeLe" } }),
    ).toBe(2);
  });
});
