/**
 * =============================================================================
 *  Liste Candidats : le filtre « Mobilité » (22/12/2026, partie C)
 * =============================================================================
 *  Une clause DE PLUS (`clauseCandidats`), sous le vivier (règle 17) : elle
 *  ne rend que les candidats de cette mobilité, et ne fait jamais voir un
 *  consultant suivi ailleurs. Sans filtre, la liste ne change pas.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { schemaFiltresCandidats } from "@/lib/filtres";
import { listerCandidats } from "@/lib/services/candidats";
import { contexteDUn, creerCandidatEnBase, creerUtilisateur, unique } from "../outils";

const ids = (lignes: { id: string }[]) => lignes.map((l) => l.id);

describe("le filtre « Mobilité » de la liste Candidats", () => {
  it("ne rend que les candidats de cette mobilité ; sans filtre, tous", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const marque = `Mob${unique()}`;
    const [nationale, ville, sansMobilite] = await Promise.all([
      creerCandidatEnBase({ nom: `${marque}A`, proprietaireId: moi.id }),
      creerCandidatEnBase({ nom: `${marque}B`, proprietaireId: moi.id }),
      creerCandidatEnBase({ nom: `${marque}C`, proprietaireId: moi.id }),
    ]);
    await db.candidat.update({ where: { id: nationale.id }, data: { mobilite: "NATIONALE" } });
    await db.candidat.update({ where: { id: ville.id }, data: { mobilite: "VILLE" } });
    const ctx = contexteDUn(moi);

    const filtre = ids((await listerCandidats({ recherche: marque, mobilite: "NATIONALE" }, ctx)).lignes);
    expect(filtre).toEqual([nationale.id]);

    const tous = ids((await listerCandidats({ recherche: marque }, ctx)).lignes);
    expect(tous).toEqual(expect.arrayContaining([nationale.id, ville.id, sansMobilite.id]));
    expect(tous).toHaveLength(3);

    expect(ids((await listerCandidats({ recherche: marque, mobilite: "INTERNATIONALE" }, ctx)).lignes)).toEqual([]);
  });

  it("n'élargit jamais le vivier : un consultant en mission suivi ailleurs reste caché", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const marque = `Viv${unique()}`;
    const enMissionAilleurs = await creerCandidatEnBase({ nom: marque, proprietaireId: autre.id, statut: "CONSULTANT" });
    await db.candidat.update({ where: { id: enMissionAilleurs.id }, data: { mobilite: "NATIONALE" } });
    // Visible du porteur, filtre compris…
    expect(ids((await listerCandidats({ recherche: marque, statut: "CONSULTANT", mobilite: "NATIONALE" }, contexteDUn(autre))).lignes)).toContain(
      enMissionAilleurs.id,
    );
    // …et le filtre ne change rien pour qui ne le voyait pas sans lui.
    const sansFiltre = ids((await listerCandidats({ recherche: marque, statut: "CONSULTANT" }, contexteDUn(moi))).lignes);
    const avecFiltre = ids((await listerCandidats({ recherche: marque, statut: "CONSULTANT", mobilite: "NATIONALE" }, contexteDUn(moi))).lignes);
    expect(avecFiltre.every((id) => sansFiltre.includes(id))).toBe(true);
  });

  it("l'API accepte une mobilité connue et refuse une valeur inventée", () => {
    expect(schemaFiltresCandidats.safeParse({ mobilite: "REGIONS" }).success).toBe(true);
    expect(schemaFiltresCandidats.safeParse({ mobilite: "LUNE" }).success).toBe(false);
  });
});
