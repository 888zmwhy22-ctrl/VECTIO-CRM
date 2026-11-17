/**
 * Des accès sensibles laissent une trace — point I5 de l'audit du 16/11/2026.
 *
 *   - chaque export Excel de l'explorateur : qui, quand, quels filtres,
 *     combien de lignes ;
 *   - chaque lecture par l'API ou le serveur MCP d'une opération qui rend de
 *     l'argent ou des salaires : qui, quand, par quel canal, quels
 *     paramètres — jamais les valeurs rendues.
 *
 * Le téléchargement des contrats et titres de séjour (même point) est tenu
 * par `documents-visibilite.test.ts`.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerOperation, OPERATIONS, operationParNom } from "@/lib/api/catalogue";
import { tracerExportExplorateur } from "@/lib/services/journal";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

function operation(nom: string) {
  const trouvee = operationParNom(nom);
  if (!trouvee) throw new Error(`Opération inconnue : ${nom}`);
  return trouvee;
}

async function lignesDe(objetId: string, auteurId: string) {
  return db.journalModification.findMany({ where: { objet: "API", objetId, auteurId }, orderBy: { champ: "asc" } });
}

describe("I5 — l'export de l'explorateur", () => {
  it("une ligne par export : filtres et nombre de lignes, au nom de qui regarde vraiment", async () => {
    const directrice = await creerUtilisateur("DIRECTEUR", { prenom: "Sabine" });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const filtres = { du: "2026-01-01", au: "2026-10-31", dimension: "COMPTE", indicateurs: "CA_FACTURE,MARGE" };

    await tracerExportExplorateur(filtres, 14, contexteDUn(directrice));
    await tracerExportExplorateur(filtres, 14, contexteDUn(directrice));
    // En « voir comme » : la ligne porte le nom de l'observateur.
    await tracerExportExplorateur(
      filtres,
      3,
      contexteDUn(directrice, {
        observateur: { traceId: "t", utilisateurId: fondateur.id, prenom: "Louis", nom: "Martin", depuisLe: new Date() },
      }),
    );

    const lignes = await db.journalModification.findMany({
      where: { objet: "EXPLORATEUR", action: "EXPORT", auteurId: { in: [directrice.id, fondateur.id] } },
    });
    expect(new Set(lignes.map((ligne) => ligne.evenementId)).size).toBe(3);
    const deSabine = lignes.filter((ligne) => ligne.auteurId === directrice.id);
    expect(deSabine.filter((ligne) => ligne.champ === "lignes").map((ligne) => ligne.nouvelleValeur)).toEqual(["14", "14"]);
    expect(JSON.parse(deSabine.find((ligne) => ligne.champ === "filtres")!.nouvelleValeur!)).toEqual(filtres);
    expect(lignes.filter((ligne) => ligne.auteurId === fondateur.id).map((ligne) => ligne.nouvelleValeur)).toContain("3");
  });
});

describe("I5 — les lectures sensibles par l'API et le serveur MCP", () => {
  it("les opérations marquées sont celles qui rendent de l'argent ou des salaires", () => {
    const marquees = Object.fromEntries(
      OPERATIONS.filter((operation) => operation.trace).map((operation) => [operation.nom, operation.trace]),
    );
    expect(marquees).toEqual({
      chercher_missions: "FINANCIERE",
      lire_mission: "FINANCIERE",
      lire_chiffres_financiers: "FINANCIERE",
      lire_alertes_financieres: "FINANCIERE",
      explorer_indicateurs: "FINANCIERE",
      lire_detail_indicateur: "FINANCIERE",
      lister_a_rapprocher: "FINANCIERE",
      lire_objectifs: "FINANCIERE",
      lire_tableau_de_bord: "FINANCIERE",
      lire_consultant: "SALARIALE",
      lire_candidat: "SALARIALE",
      lire_variable: "SALARIALE",
      lire_variable_equipe: "SALARIALE",
    });
    // Une écriture ne se marque pas : elle a déjà son journal.
    expect(OPERATIONS.filter((operation) => operation.trace && operation.methode !== "GET")).toEqual([]);
  });

  it("une ligne par appel, avec les paramètres et le canal — jamais les valeurs", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const candidat = await creerCandidatEnBase({ prenom: "Yanis", pretentionSalaire: 58123 });

    for (const origine of ["API", "MCP"] as const) {
      attendreReussite(
        await executerOperation(
          operation("lire_candidat"),
          { id: candidat.id, entree: { archives: false } },
          contexteDUn(fondateur, { origine }),
        ),
      );
    }

    const lignes = await lignesDe("lire_candidat", fondateur.id);
    expect(lignes).toHaveLength(4);
    expect(lignes.map((ligne) => ligne.action)).toEqual(Array(4).fill("LECTURE_API"));
    expect(lignes.map((ligne) => ligne.origine).sort()).toEqual(["API", "API", "MCP", "MCP"]);
    expect(lignes.filter((ligne) => ligne.champ === "nature").map((ligne) => ligne.nouvelleValeur)).toEqual([
      "SALARIALE",
      "SALARIALE",
    ]);
    const parametres = lignes.find((ligne) => ligne.champ === "parametres")!.nouvelleValeur!;
    expect(JSON.parse(parametres)).toEqual({ id: candidat.id, archives: false });
    // La valeur lue ne voyage pas dans le journal.
    expect(lignes.some((ligne) => `${ligne.nouvelleValeur}${ligne.ancienneValeur}`.includes("58123"))).toBe(false);
  });

  it("un refus ne laisse rien, une lecture ordinaire non plus", async () => {
    const alternant = await creerUtilisateur("ALTERNANT");
    attendreEchec(
      await executerOperation(operation("explorer_indicateurs"), { id: "", entree: {} }, contexteDUn(alternant, { origine: "API" })),
    );
    attendreReussite(
      await executerOperation(operation("chercher_comptes"), { id: "", entree: {} }, contexteDUn(alternant, { origine: "API" })),
    );
    expect(await db.journalModification.count({ where: { objet: "API", auteurId: alternant.id } })).toBe(0);
  });
});
