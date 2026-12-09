/**
 * Lot 12 — les exports réservés : seuls les Founders exportent, chaque export
 * laisse sa ligne (qui, quoi, combien de lignes) avant le fichier, une
 * opposition au démarchage se voit dans le fichier, et rien ne s'exporte en
 * « voir comme ». Plus les règles pures : lire un nombre affiché, ranger une
 * page en feuilles, désamorcer une formule.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { texteSur } from "@/lib/export-excel";
import { feuillesDeLaCapture, lignesDeLaCapture, lireNombreAffiche } from "@/lib/export-page";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import { exporterExploration } from "@/lib/services/explorateur";
import { exporterPageAffichee, tracerImpressionPage } from "@/lib/services/exports-analyses";
import { exporterContacts, exporterProspection } from "@/lib/services/exports-listes";
import { lireFiltresBase } from "@/lib/filtres-prospection";
import { listerTracesAcces } from "@/lib/services/traces-acces";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur, rattacherA, societesDe } from "../outils";

async function founder(code: "FOUNDER" | "COSMIC_FOUNDER" = "FOUNDER") {
  const utilisateur = await creerUtilisateur(code);
  await rattacherA(utilisateur.id, "mistral");
  return { utilisateur, contexte: contexteDUn(utilisateur, { societes: societesDe("mistral") }) };
}

function tracesDe(auteurId: string) {
  return db.journalModification.findMany({ where: { auteurId, action: "EXPORT" }, orderBy: { champ: "asc" } });
}

const CAPTURE = {
  titre: "Tableau de bord — Finance",
  chiffres: [
    { libelle: "CA du mois", valeur: "12710", unite: "€", precision: "réalisé" },
    { libelle: "Marge réelle", valeur: "", unite: "€", precision: "réservé" },
  ],
  tableaux: [{ titre: "Par agence", lignes: [["Agence", "CA"], ["Lyon", "12 710 €"], ["Paris", "−1 200,50 €"]] }],
};

describe("seuls les Founders exportent", () => {
  it("les habilitations livrées : EXPORTER_DONNEES et le droit d'accès RGPD au COSMIC FOUNDER et au Founder, à eux seuls", () => {
    for (const habilitation of HABILITATIONS_INITIALES) {
      // Et Admin CRM, qui porte tout le catalogue (règle 61).
      const founder = ["COSMIC_FOUNDER", "ADMIN_CRM", "FOUNDER"].includes(habilitation.code);
      expect(habilitation.permissions.includes("EXPORTER_DONNEES"), habilitation.code).toBe(founder);
      expect(habilitation.permissions.includes("EXPORTER_DONNEES_PERSONNE"), habilitation.code).toBe(founder);
    }
  });

  it("en base aussi, après la migration : parmi les habilitations livrées, seules celles des Founders portent EXPORTER_DONNEES", async () => {
    // Les seules livrées : d'autres tests composent des habilitations à leur guise.
    const codes = HABILITATIONS_INITIALES.map((habilitation) => habilitation.code);
    const porteuses = await db.permissionHabilitation.findMany({
      where: { permission: "EXPORTER_DONNEES", habilitation: { code: { in: codes } } },
      select: { habilitation: { select: { code: true, verrouillee: true } } },
    });
    expect(porteuses.map((ligne) => ligne.habilitation.code).sort()).toEqual(["ADMIN_CRM", "COSMIC_FOUNDER", "FOUNDER"]);
  });

  it("un Directeur voit l'explorateur mais ne l'exporte plus ; un Manager n'exporte pas une liste", async () => {
    const directeur = contexteDUn(await creerUtilisateur("DIRECTEUR"));
    expect(attendreEchec(await exporterExploration({}, directeur)).code).toBe("DROIT");
    const manager = contexteDUn(await creerUtilisateur("MANAGER"));
    expect(attendreEchec(await exporterContacts({}, manager)).code).toBe("DROIT");
    expect(attendreEchec(await exporterProspection(lireFiltresBase({}), manager)).code).toBe("DROIT");
    expect(attendreEchec(await exporterPageAffichee({ quoi: "TABLEAU_FINANCE", filtres: {}, capture: CAPTURE }, manager)).code).toBe("DROIT");
  });

  it("rien ne s'exporte en « voir comme », même par un Founder", async () => {
    const { utilisateur, contexte } = await founder();
    const observe = { ...contexte, observateur: { utilisateurId: utilisateur.id, prenom: "A", nom: "B", depuisLe: new Date() } };
    attendreEchec(await exporterContacts({}, observe));
    attendreEchec(await tracerImpressionPage({ quoi: "TABLEAU_FINANCE", filtres: {} }, observe));
    expect(await tracesDe(utilisateur.id)).toHaveLength(0);
  });
});

describe("la liste des contacts", () => {
  it("part entière, l'opposition au démarchage en colonne et sans coordonnées ; la trace dit qui, quoi, combien", async () => {
    const { utilisateur, contexte } = await founder();
    const compte = await creerCompte(`Export ${Date.now()}`);
    await db.compte.update({ where: { id: compte.id }, data: { entite: "mistral", proprietaireId: utilisateur.id } });
    await creerContact({ compteId: compte.id, proprietaireId: utilisateur.id, nom: "Ouvert", email: "ouvert@exemple.fr" });
    await creerContact({ compteId: compte.id, proprietaireId: utilisateur.id, nom: "Oppose", email: "oppose@exemple.fr", optOut: true });

    const tableau = attendreReussite(await exporterContacts({ compteId: compte.id }, contexte));
    expect(tableau.lignes).toHaveLength(2);
    const oppose = tableau.lignes.find((ligne) => ligne[0] === "OUI")!;
    expect(oppose[1]).toContain("Oppose");
    expect(oppose[6]).toBeNull();
    expect(tableau.lignes.find((ligne) => ligne[0] === "non")![6]).toBe("ouvert@exemple.fr");

    const traces = await tracesDe(utilisateur.id);
    expect(traces.map((t) => [t.objet, t.objetId, t.champ, t.nouvelleValeur])).toEqual(
      expect.arrayContaining([
        ["EXPORT_DONNEES", "CONTACTS", "format", "EXCEL"],
        ["EXPORT_DONNEES", "CONTACTS", "lignes", "2"],
      ]),
    );

    // Et Traces d'accès la montre, nommée.
    const cosmic = await founder("COSMIC_FOUNDER");
    const lues = attendreReussite(await listerTracesAcces({ type: "EXPORT" }, cosmic.contexte));
    expect(lues.traces.some((trace) => trace.quoi === "Export Excel — Liste des contacts (2 lignes)")).toBe(true);
  });
});

describe("une page d'analyse, telle qu'affichée", () => {
  it("Excel : un classeur, une ligne au journal avec le nombre de lignes ; PDF : la trace seule", async () => {
    const { utilisateur, contexte } = await founder();
    const fichier = attendreReussite(await exporterPageAffichee({ quoi: "TABLEAU_FINANCE", filtres: { vue: "affaires" }, capture: CAPTURE }, contexte));
    expect(fichier.nomFichier).toMatch(/^vectio-tableau-finance-.*\.xlsx$/);
    expect(Buffer.from(fichier.contenuBase64, "base64").subarray(0, 2).toString()).toBe("PK");

    attendreReussite(await tracerImpressionPage({ quoi: "TABLEAU_FINANCE", filtres: {} }, contexte));
    const traces = await tracesDe(utilisateur.id);
    expect(traces.filter((t) => t.champ === "format").map((t) => t.nouvelleValeur).sort()).toEqual(["EXCEL", "PDF"]);
    expect(traces.find((t) => t.champ === "lignes")?.nouvelleValeur).toBe("4");
  });

  it("la revue de direction reste au COSMIC FOUNDER (lot 11c)", async () => {
    const { contexte } = await founder();
    expect(attendreEchec(await tracerImpressionPage({ quoi: "REVUE_DIRECTION", filtres: {} }, contexte)).code).toBe("DROIT");
    const cosmic = await founder("COSMIC_FOUNDER");
    attendreReussite(await tracerImpressionPage({ quoi: "REVUE_DIRECTION", filtres: {} }, cosmic.contexte));
  });

  it("une page qu'on ne connaît pas est refusée", async () => {
    const { contexte } = await founder();
    expect(attendreEchec(await exporterPageAffichee({ quoi: "BASE_ENTIERE", filtres: {}, capture: CAPTURE }, contexte)).code).toBe("VALIDATION");
  });
});

describe("règles pures", () => {
  it("lit un nombre affiché en français, jamais des chiffres pris dans une phrase", () => {
    expect(lireNombreAffiche("12 710 €")).toEqual({ valeur: 12710, unite: "EUROS" });
    expect(lireNombreAffiche("−1 200,50 €")).toEqual({ valeur: -1200.5, unite: "EUROS" });
    expect(lireNombreAffiche("30,5 %")).toEqual({ valeur: 30.5, unite: "POURCENT" });
    expect(lireNombreAffiche("12 710")).toEqual({ valeur: 12710, unite: "NOMBRE" });
    expect(lireNombreAffiche("3 RDV sur 5")).toBeNull();
    expect(lireNombreAffiche("12,3,4")).toBeNull();
    expect(lireNombreAffiche("—")).toBeNull();
  });

  it("range la page : chiffres clés, un tableau par feuille ; une valeur inconnue reste vide", () => {
    const feuilles = feuillesDeLaCapture(CAPTURE, ["Exporté"]);
    expect(feuilles.map((f) => f.feuille)).toEqual(["Chiffres clés", "Par agence"]);
    expect(feuilles[0].lignes[1][1]).toBeNull();
    expect(feuilles[1].lignes).toEqual([["Lyon", 12710], ["Paris", -1200.5]]);
    expect(lignesDeLaCapture(CAPTURE)).toBe(4);
  });

  it("désamorce une formule dans un texte", () => {
    expect(texteSur("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    expect(texteSur("+33 6 12")).toBe("'+33 6 12");
    expect(texteSur("Camille")).toBe("Camille");
  });
});
