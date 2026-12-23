/**
 * Objectifs : un Founder fixe SES objectifs dans toutes les périodes, et la
 * période se lit comme la somme de ses mois (correctif du 23/12/2026).
 *
 * Deux défauts, trouvés en démo le 23 décembre :
 *  1. Une part perso tapée AVANT le périmètre était enregistrée mais ne se
 *     relisait pas (la lecture sautait la colonne sans périmètre) ; et une
 *     valeur tapée au trimestre ou à l'année n'écrivait que dans les mois
 *     ouverts sa part de la division — le 23 décembre, « 24 » sur l'année
 *     devenait 2.
 *  2. Rien ne disait l'échelle affichée : une année qui n'a d'objectif qu'en
 *     décembre se lisait comme un mois.
 */
import { describe, expect, it } from "vitest";
import * as objectifs from "@/lib/services/objectifs";
import * as cascade from "@/lib/services/objectifs-cascade";
import { repartirLeReste } from "@/lib/periodes-objectifs";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur, rattacherA } from "../outils";

/** Le 23 décembre 2026 : seul décembre est encore ouvert en 2026. */
const LE_23_DECEMBRE = new Date(2026, 11, 23, 10);
/** Le 5 janvier 2026 : toute l'année est devant. */
const EN_JANVIER = new Date(2026, 0, 5, 10);

const PERIODES = [
  { periodicite: "MOIS", debut: "2026-12-01" },
  { periodicite: "TRIMESTRE", debut: "2026-10-01" },
  { periodicite: "ANNEE", debut: "2026-01-01" },
] as const;

/** Un COSMIC FOUNDER sans responsable, un Founder livré sous lui, un BM sous le Founder. */
async function pyramide() {
  const cosmic = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Cosmic" });
  const founder = await creerUtilisateur("FOUNDER", { responsableId: cosmic.id, prenom: "Founder" });
  const bm = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Bm" });
  for (const personne of [cosmic, founder, bm]) await rattacherA(personne.id, "mistral");
  return { cosmic, founder, bm };
}

type Ctx = ReturnType<typeof contexteDUn>;

const fixerPerimetre = (ctx: Ctx, utilisateurId: string, periodicite: string, debutPeriode: string, cible: string, maintenant = LE_23_DECEMBRE, jusquALaFinDeLAnnee = false) =>
  objectifs.fixerObjectif(
    { utilisateurId, periodicite, debutPeriode, indicateur: "R_PLUS", cible, prospectsSeulement: false, jusquALaFinDeLAnnee },
    ctx,
    maintenant,
  );
const fixerPerso = (ctx: Ctx, utilisateurId: string, periodicite: string, debutPeriode: string, cible: string) =>
  objectifs.fixerPartPerso({ utilisateurId, periodicite, debutPeriode, indicateur: "R_PLUS", cible }, ctx, LE_23_DECEMBRE);

async function lire(ctx: Ctx, periodicite: string, debutPeriode: string, maintenant = LE_23_DECEMBRE) {
  const resultat = await cascade.lireCascade({ periodicite, debutPeriode }, ctx, maintenant);
  if (!resultat.succes) throw new Error(resultat.message);
  return resultat.donnees as cascade.CascadeDeLaPeriode;
}

describe("le reste d'une période, réparti exactement", () => {
  it("retire ce que comptent les mois figés et partage le reste, l'unité de plus aux premiers", () => {
    expect(repartirLeReste(BigInt(24), BigInt(0), [12])).toEqual([{ mois: 12, valeur: BigInt(24) }]);
    expect(repartirLeReste(BigInt(10), BigInt(3), [10, 11, 12])).toEqual([
      { mois: 10, valeur: BigInt(3) },
      { mois: 11, valeur: BigInt(2) },
      { mois: 12, valeur: BigInt(2) },
    ]);
    expect(repartirLeReste(BigInt(2), BigInt(5), [12])).toEqual({ depasse: BigInt(5) });
    expect(repartirLeReste(BigInt(5), BigInt(5), [])).toBeNull();
  });
});

describe("un Founder fixe SES objectifs, dans chaque période", () => {
  for (const qui of ["cosmic", "founder"] as const) {
    for (const periode of PERIODES) {
      it(`${qui === "cosmic" ? "COSMIC FOUNDER sans responsable" : "Founder livré avec un responsable"} — ${periode.periodicite} : sa part perso se relit, son total est la somme`, async () => {
        const equipe = await pyramide();
        const moi = equipe[qui];
        const ctx = contexteDUn(moi);
        // La part perso, seule : elle se relit, et le total la vaut.
        attendreReussite(await fixerPerso(ctx, moi.id, periode.periodicite, periode.debut, "24"));
        let lu = await lire(ctx, periode.periodicite, periode.debut);
        expect(lu.tableau?.titulaire.id).toBe(moi.id);
        expect(lu.tableau?.perso?.R_PLUS).toMatchObject({ valeur: 24, proposee: false, modifiable: true });
        expect(lu.tableau?.perimetre.R_PLUS).toMatchObject({ valeur: 24, modifiable: false });
        // L'équipe reçoit 12 (le BM, une feuille) : le total remonte tout seul.
        attendreReussite(await fixerPerimetre(ctx, equipe.bm.id, periode.periodicite, periode.debut, "12"));
        lu = await lire(ctx, periode.periodicite, periode.debut);
        expect(lu.tableau?.perimetre.R_PLUS.valeur).toBe(36);
        expect(lu.tableau?.total?.R_PLUS).toEqual({ valeur: 36, somme: 36 });
        // Son propre total ne se tape plus (23/12/2026) : il serait une seconde vérité.
        expect(attendreEchec(await fixerPerimetre(ctx, moi.id, periode.periodicite, periode.debut, "48")).code).toBe("ETAT");
        // Changer sa part se relit, et le total suit.
        attendreReussite(await fixerPerso(ctx, moi.id, periode.periodicite, periode.debut, "30"));
        lu = await lire(ctx, periode.periodicite, periode.debut);
        expect(lu.tableau?.perso?.R_PLUS.valeur).toBe(30);
        expect(lu.tableau?.perimetre.R_PLUS.valeur).toBe(42);
      });
    }
  }

  it("un mois passé ne change pas : l'année le compte, et refuse de valoir moins", async () => {
    const { founder, bm } = await pyramide();
    // Novembre, posé quand il était ouvert.
    attendreReussite(await fixerPerimetre(contexteDUn(founder), bm.id, "MOIS", "2026-11-01", "5", new Date(2026, 10, 3, 10)));
    attendreReussite(await fixerPerimetre(contexteDUn(founder), bm.id, "ANNEE", "2026-01-01", "12"));
    const lu = await lire(contexteDUn(founder), "ANNEE", "2026-01-01");
    expect(lu.tableau?.n1[0].cases.R_PLUS.valeur).toBe(12);
    // Novembre garde 5 ; décembre reçoit le reste, 7.
    const decembre = await lire(contexteDUn(founder), "MOIS", "2026-12-01");
    expect(decembre.tableau?.n1[0].cases.R_PLUS.valeur).toBe(7);
    const novembre = await lire(contexteDUn(founder), "MOIS", "2026-11-01");
    expect(novembre.tableau?.n1[0].cases.R_PLUS.valeur).toBe(5);
    // Moins que les mois passés : refusé, en le disant.
    const refus = attendreEchec(await fixerPerimetre(contexteDUn(founder), bm.id, "ANNEE", "2026-01-01", "3"));
    expect(refus.message).toContain("comptent déjà 5");
  });

  it("les droits ne bougent pas : un BM avec un responsable ne fixe pas son périmètre", async () => {
    const { bm } = await pyramide();
    attendreEchec(await fixerPerimetre(contexteDUn(bm), bm.id, "ANNEE", "2026-01-01", "12"));
    const lu = await lire(contexteDUn(bm), "ANNEE", "2026-01-01");
    expect(lu.tableau?.perimetre.R_PLUS.modifiable).toBe(false);
  });
});

describe("la période se lit comme la somme de ses mois, au tableau comme au bandeau", () => {
  it("un objectif mensuel de N vaut 12 × N sur l'année, sans double compte", async () => {
    const { cosmic, founder, bm } = await pyramide();
    // 2 R+ par mois toute l'année, pour le BM et pour la société.
    attendreReussite(await fixerPerimetre(contexteDUn(founder), bm.id, "MOIS", "2026-01-01", "2", EN_JANVIER, true));
    attendreReussite(
      await cascade.fixerObjectifSociete(
        { societe: "mistral", periodicite: "MOIS", debutPeriode: "2026-01-01", indicateur: "R_PLUS", cible: "2", jusquALaFinDeLAnnee: true },
        contexteDUn(cosmic),
        EN_JANVIER,
      ),
    );
    for (const [periodicite, debut, attendu] of [
      ["MOIS", "2026-12-01", 2],
      ["TRIMESTRE", "2026-10-01", 6],
      ["ANNEE", "2026-01-01", 24],
    ] as const) {
      const lu = await lire(contexteDUn(founder), periodicite, debut);
      expect(lu.tableau?.n1[0].cases.R_PLUS.valeur).toBe(attendu);
      const bandeau = lu.bandeaux.find((b) => b.code === "mistral")!;
      expect(bandeau.etapes.find((e) => e.colonne === "R_PLUS")?.objectif).toBe(attendu);
    }
  });

  it("l'échelle affichée se dit : mensuels, trimestriels, annuels — et la somme des mois", async () => {
    const { founder } = await pyramide();
    const mois = await lire(contexteDUn(founder), "MOIS", "2026-12-01");
    expect(mois.echelle).toMatchObject({ periodicite: "MOIS", titre: "Objectifs mensuels", somme: null });
    const trimestre = await lire(contexteDUn(founder), "TRIMESTRE", "2026-10-01");
    expect(trimestre.echelle.titre).toBe("Objectifs trimestriels");
    expect(trimestre.echelle.somme).toBe("la somme des 3 mois, d'octobre 2026 à décembre 2026");
    const annee = await lire(contexteDUn(founder), "ANNEE", "2026-01-01");
    expect(annee.echelle.titre).toBe("Objectifs annuels");
    expect(annee.echelle.somme).toContain("12 mois");
  });
});
