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
import { lireFicheCandidat } from "@/lib/services/candidats";
import { tracerExportExplorateur } from "@/lib/services/journal";
import { celluleCsv, exporterTracesAcces, listerTracesAcces } from "@/lib/services/traces-acces";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerCandidatEnBase,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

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
    const candidat = await creerCandidatEnBase({ prenom: "Yanis", pretentionSalaireCentimes: 58123 });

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

describe("la consultation d'un salaire laisse une trace, une par jour", () => {
  it("le salaire affiché sur la fiche : une ligne par lecteur et par jour ; masqué ou vide, aucune", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const alternant = await creerUtilisateur("ALTERNANT");
    const paye = await creerCandidatEnBase({ prenom: "Salarié", proprietaireId: fondateur.id });
    await db.candidat.update({ where: { id: paye.id }, data: { salaireAnnuelCentimes: 52000 } });
    const sansSalaire = await creerCandidatEnBase({ prenom: "SansSalaire", proprietaireId: fondateur.id });

    for (let fois = 0; fois < 3; fois += 1) {
      attendreReussite(await lireFicheCandidat(paye.id, {}, contexteDUn(fondateur)));
    }
    attendreReussite(await lireFicheCandidat(sansSalaire.id, {}, contexteDUn(fondateur)));
    // L'Alternant voit la fiche (vivier commun), pas le salaire : rien n'est tracé.
    attendreReussite(await lireFicheCandidat(paye.id, {}, contexteDUn(alternant)));

    const lignes = await db.journalModification.findMany({
      where: { action: "CONSULTATION_SALAIRE", objetId: { in: [paye.id, sansSalaire.id] } },
    });
    expect(lignes.map((ligne) => [ligne.objetId, ligne.auteurId])).toEqual([[paye.id, fondateur.id]]);
  });
});

describe("Administration › Traces d'accès", () => {
  async function scene() {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const directrice = await creerUtilisateur("DIRECTEUR", { prenom: "Sabine" });
    const candidat = await creerCandidatEnBase({ prenom: "Tracé", nom: "Dupuis", proprietaireId: directrice.id });
    const titre = await joindreDocument(candidat.id, "TITRE_SEJOUR");
    const quand = new Date(2026, 10, 3, 14, 0);
    const ecrire = (action: string, objet: string, objetId: string, champs: Record<string, string> = {}) =>
      db.journalModification.createMany({
        data: (Object.keys(champs).length ? Object.entries(champs) : [[null, null]]).map(([champ, valeur]) => ({
          evenementId: `${action}-${objetId}-${directrice.id}`,
          objet,
          objetId,
          action,
          champ,
          nouvelleValeur: valeur,
          auteurId: directrice.id,
          origine: action === "LECTURE_API" ? "API" : "INTERFACE",
          creeLe: quand,
        })),
      });
    await ecrire("EXPORT", "EXPLORATEUR", "export", { filtres: '{"dimension":"COMPTE"}', lignes: "14" });
    await ecrire("LECTURE_API", "API", "lire_mission", { nature: "FINANCIERE", parametres: '{"id":"m1"}' });
    await ecrire("TELECHARGEMENT", "DOCUMENT", titre.id);
    await ecrire("CONSULTATION_SALAIRE", "CANDIDAT", candidat.id, { jourConsultationSalaire: "2026-11-03" });
    await ecrire("VOIR_COMME", "UTILISATEUR", fondateur.id, { motifVoirComme: "AIDE_UTILISATEUR" });
    // Une MODIFICATION n'est pas une trace d'accès.
    await ecrire("MODIFICATION", "CANDIDAT", candidat.id, { nom: "Dupuis" });
    return { fondateur, directrice };
  }

  it("une ligne par événement, décrite pour un humain, filtrable par personne, type et période", async () => {
    const { fondateur, directrice } = await scene();
    const lire = async (filtres: Record<string, string>) =>
      attendreReussite(await listerTracesAcces({ personneId: directrice.id, ...filtres }, contexteDUn(fondateur))).traces;

    const toutes = await lire({});
    expect(toutes.map((trace) => trace.type).sort()).toEqual(
      ["CONSULTATION", "DOCUMENT_SENSIBLE", "EXPORT", "LECTURE_API", "VOIR_COMME"].sort(),
    );
    const parType = Object.fromEntries(toutes.map((trace) => [trace.type, trace]));
    expect(parType.EXPORT.quoi).toBe("Export Excel de l'explorateur (14 lignes)");
    expect(parType.EXPORT.detail).toBe('{"dimension":"COMPTE"}');
    expect(parType.LECTURE_API.quoi).toBe("lire_mission — données financières");
    expect(parType.LECTURE_API.origine).toBe("API");
    expect(parType.DOCUMENT_SENSIBLE.quoi).toBe("Titre de séjour — Tracé Dupuis");
    expect(parType.CONSULTATION.quoi).toBe("Salaire de Tracé Dupuis");
    expect(parType.VOIR_COMME.quoi).toBe("Le CRM vu comme Louis Martin");
    expect(parType.VOIR_COMME.detail).toBe("Aide à un utilisateur");
    expect(toutes.every((trace) => trace.personne === "Sabine Martin")).toBe(true);

    expect((await lire({ type: "LECTURE_API" })).map((trace) => trace.type)).toEqual(["LECTURE_API"]);
    expect(await lire({ du: "2026-11-04" })).toEqual([]);
    expect(await lire({ au: "2026-11-02" })).toEqual([]);
    expect(await lire({ du: "2026-11-03", au: "2026-11-03" })).toHaveLength(5);
  });

  it("seule la permission dédiée ouvre l'écran et l'export", async () => {
    const { directrice } = await scene();
    expect(attendreEchec(await listerTracesAcces({}, contexteDUn(directrice))).code).toBe("DROIT");
    expect(attendreEchec(await exporterTracesAcces({}, contexteDUn(directrice))).code).toBe("DROIT");
  });

  it("l'export CSV reprend les filtres, désamorce les formules, et se trace lui-même", async () => {
    const { fondateur, directrice } = await scene();
    const exporte = attendreReussite(
      await exporterTracesAcces({ personneId: directrice.id, type: "EXPORT" }, contexteDUn(fondateur), new Date(2026, 10, 17)),
    );
    expect(exporte.nomFichier).toBe("vectio-traces-acces-2026-11-17.csv");
    expect(exporte.lignes).toBe(1);
    expect(exporte.contenu.split("\r\n")[0]).toBe("\uFEFFQuand;Qui;Type;Canal;Quoi;Détail");
    expect(exporte.contenu).toContain("Export Excel de l'explorateur (14 lignes)");

    const traceDeLExport = attendreReussite(
      await listerTracesAcces({ personneId: fondateur.id, type: "EXPORT" }, contexteDUn(fondateur)),
    ).traces;
    expect(traceDeLExport.map((trace) => trace.quoi)).toEqual(["Export des traces d'accès (1 ligne)"]);

    expect(celluleCsv("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(celluleCsv("a;b")).toBe('"a;b"');
    expect(celluleCsv('dit "oui"')).toBe('"dit ""oui"""');
  });

  it("un filtre mal formé est refusé, pas interprété", async () => {
    const { fondateur } = await scene();
    expect(attendreEchec(await listerTracesAcces({ du: "03/11/2026" }, contexteDUn(fondateur))).code).toBe("VALIDATION");
    expect(attendreEchec(await listerTracesAcces({ type: "TOUT" }, contexteDUn(fondateur))).code).toBe("VALIDATION");
  });
});
