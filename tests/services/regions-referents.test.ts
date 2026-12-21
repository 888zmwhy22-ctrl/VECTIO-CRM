/**
 * Régions et référents (19/12/2026, retours de Sophie) : le filtre « Région »
 * du Mode appel restreint ; la région et son référent ne ferment RIEN ; sans
 * code postal, le prospect reste à tous. Le filtre SQL et la règle en
 * mémoire disent la même chose.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT, lireFiltresBase, versRequete, type FiltresBase } from "@/lib/filtres-prospection";
import { clauseRegions, regionDuCompte, REGIONS } from "@/lib/regions";
import * as prospection from "@/lib/services/prospection";
import { fixerReferentsRegion, lireReferentsRegions, etiquetteRegion } from "@/lib/services/referents-regions";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur, unique } from "../outils";

const filtres = (surcharge: Partial<FiltresBase> = {}): FiltresBase => ({ ...FILTRES_PAR_DEFAUT, ...surcharge });

async function compteA(codePostal: string | null, ville: string | null = null) {
  const compte = await creerCompte(`Région ${unique()}`);
  return db.compte.update({ where: { id: compte.id }, data: { codePostal, ville } });
}

describe("le filtre Région du Mode appel", () => {
  it("se lit et s'écrit dans l'adresse", () => {
    const lus = lireFiltresBase({ region: ["BFC", "OCC", "INVENTE"] });
    expect(lus.regions).toEqual(["BFC", "OCC"]);
    expect(versRequete(lus)).toBe("region=BFC&region=OCC");
  });

  it("restreint la sélection, sans rien fermer ailleurs", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const marque = `Reg${unique()}`;
    const doubs = await creerContact({ nom: marque, telephone: "0601020304", proprietaireId: bm.id, compteId: (await compteA("25000")).id });
    const toulouse = await creerContact({ nom: marque, telephone: "0601020305", proprietaireId: bm.id, compteId: (await compteA(null, "Toulouse")).id });
    const sansAdresse = await creerContact({ nom: marque, telephone: "0601020306", proprietaireId: bm.id, compteId: (await compteA(null)).id });
    const ctx = contexteDUn(bm);
    const ordre = async (regions: FiltresBase["regions"]) =>
      (await prospection.selectionnerProspects(filtres({ recherche: marque, regions }), ctx)).ordre;

    expect(await ordre(["BFC"])).toEqual([doubs.id]);
    expect(await ordre(["OCC"])).toEqual([toulouse.id]);
    // Sans région choisie, tout le monde — le sans-adresse compris (libre pour tous).
    expect(new Set(await ordre([]))).toEqual(new Set([doubs.id, toulouse.id, sansAdresse.id]));
  });

  it("le filtre SQL et la règle en mémoire disent la même chose", async () => {
    const cas: [string | null, string | null][] = [
      ["25000", null], ["21000", "Paris"], [null, "Besançon"], [null, "BESANCON"], [null, "Saint-Denis"], ["97400", null], [null, null], ["31500", null],
    ];
    const comptes = await Promise.all(cas.map(([cp, ville]) => compteA(cp, ville)));
    for (const region of REGIONS.map((r) => r.valeur)) {
      const parSql = new Set(
        (await db.compte.findMany({ where: { id: { in: comptes.map((c) => c.id) }, ...clauseRegions([region]) }, select: { id: true } })).map((c) => c.id),
      );
      const enMemoire = new Set(comptes.filter((c) => regionDuCompte(c) === region).map((c) => c.id));
      expect([region, parSql]).toEqual([region, enMemoire]);
    }
  });
});

describe("les référents de région", () => {
  it("un compte du Doubs dit « Bourgogne-Franche-Comté » et son référent", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const victor = await creerUtilisateur("MANAGER", { prenom: "Victor" });
    attendreReussite(await fixerReferentsRegion({ region: "BFC", utilisateurIds: [victor.id, founder.id] }, contexteDUn(founder)));
    const etiquette = etiquetteRegion(null, { codePostal: "25000" }, await lireReferentsRegions());
    expect(etiquette?.libelle).toBe("Bourgogne-Franche-Comté");
    expect(etiquette?.referents.join(" ")).toContain("Victor");
    expect(etiquette?.referents.join(" ")).toContain("Louis");
    expect(etiquetteRegion(null, { codePostal: null, ville: null }, await lireReferentsRegions())).toBeNull();

    const trace = await db.journalModification.findFirst({ where: { objet: "REFERENT_REGION", objetId: "BFC" }, orderBy: { creeLe: "desc" } });
    expect(trace?.nouvelleValeur).toContain("Victor");

    // Retirer garde la ligne (rien ne se supprime) ; remettre la réutilise.
    attendreReussite(await fixerReferentsRegion({ region: "BFC", utilisateurIds: [founder.id] }, contexteDUn(founder)));
    expect((await lireReferentsRegions()).get("BFC")?.map((r) => r.id)).not.toContain(victor.id);
    expect(await db.referentRegion.count({ where: { region: "BFC", utilisateurId: victor.id } })).toBe(1);
  });

  it("le référent n'est pas un accès : le prospect reste dans le Mode appel d'un autre BM", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const alexis = await creerUtilisateur("MANAGER", { prenom: "Alexis" });
    const autre = await creerUtilisateur("MANAGER");
    attendreReussite(await fixerReferentsRegion({ region: "OCC", utilisateurIds: [alexis.id] }, contexteDUn(founder)));
    const marque = `Occ${unique()}`;
    const contact = await creerContact({ nom: marque, telephone: "0601020307", compteId: (await compteA("31000")).id });
    const selection = await prospection.selectionnerProspects(filtres({ recherche: marque, porteurId: null }), contexteDUn(autre));
    expect(selection.ordre).toContain(contact.id);
  });

  it("se règle par les Founders seulement, jamais en « voir comme »", async () => {
    const bm = await creerUtilisateur("MANAGER");
    attendreEchec(await fixerReferentsRegion({ region: "NOR", utilisateurIds: [bm.id] }, contexteDUn(bm)));
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const observe = contexteDUn(founder, { observateur: { utilisateurId: bm.id, prenom: "B", nom: "M", depuisLe: new Date() } });
    attendreEchec(await fixerReferentsRegion({ region: "NOR", utilisateurIds: [bm.id] }, observe));
    attendreEchec(await fixerReferentsRegion({ region: "XXX", utilisateurIds: [] }, contexteDUn(founder)));
  });
});
