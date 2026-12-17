/**
 * =============================================================================
 *  La société d'un candidat ou d'un consultant (décision de Louis du
 *  11/12/2026)
 * =============================================================================
 *  Dans les deux sens, chaque fois :
 *    - à l'écran (sourcing éclair), qui n'a qu'une société la reçoit d'office,
 *      qui en a plusieurs doit la CHOISIR ; jamais le Groupe ;
 *    - l'API et l'import ne l'exigent pas : société du contexte, ou celle
 *      choisie à l'import ;
 *    - elle se modifie sur la fiche, journalisée, jamais en « voir comme » ;
 *    - le filtre société des listes est FACULTATIF : sans lui, le vivier
 *      reste entier (règle 17).
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as candidats from "@/lib/services/candidats";
import * as sourcing from "@/lib/services/sourcing";
import { listerConsultants } from "@/lib/services/consultants";
import { executerImportCandidats } from "@/lib/import/moteur-import-candidats";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCandidatEnBase,
  creerUtilisateur,
  societesDe,
} from "../outils";

const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const IDENTITE = { prenom: "Inès", nom: "Garnier", email: "ines.garnier@exemple.test", source: "LINKEDIN" };

function sourcer(candidat: Record<string, unknown>, contexte: ReturnType<typeof contexteDUn>) {
  return sourcing.sourcerCandidat({ issue: "FICHE", candidat }, null, contexte, MAINTENANT);
}

describe("À la création : posée d'office ou choisie, jamais le Groupe", () => {
  it("une seule société : posée d'office, sans rien demander", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(bm, { societes: societesDe("consulting"), entite: "consulting" });
    const bilan = attendreReussite(await sourcer(IDENTITE, contexte))!;
    expect((await db.candidat.findUniqueOrThrow({ where: { id: bilan.candidatId } })).entite).toBe("consulting");
  });

  it("plusieurs sociétés : le sourcing éclair exige un choix, puis le garde", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const refus = attendreEchec(await sourcer(IDENTITE, contexteDUn(founder)));
    expect(refus.erreurs?.entite).toBeDefined();
    expect(await db.candidat.count()).toBe(0);

    const bilan = attendreReussite(await sourcer({ ...IDENTITE, entite: "consulting" }, contexteDUn(founder)))!;
    expect((await db.candidat.findUniqueOrThrow({ where: { id: bilan.candidatId } })).entite).toBe("consulting");
    const ligne = await db.journalModification.findFirst({ where: { objetId: bilan.candidatId, action: "CREATION" } });
    expect(ligne).not.toBeNull();
  });

  it("le Groupe et une société qui n'est pas la sienne sont refusés", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    attendreEchec(await sourcer({ ...IDENTITE, entite: "groupe" }, contexteDUn(founder)));
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(bm, { societes: societesDe("mistral"), entite: "mistral" });
    attendreEchec(await sourcer({ ...IDENTITE, entite: "consulting" }, contexte));
    expect(await db.candidat.count()).toBe(0);
  });

  it("l'API (creerCandidat sans exigence) prend la société du contexte", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const cree = attendreReussite(
      await candidats.creerCandidat({ prenom: "Paul", nom: "Roux" }, contexteDUn(founder, { entite: "consulting" })),
    )!;
    expect(cree.entite).toBe("consulting");
  });

  it("l'import pose la société choisie sur les fiches créées", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const lot = await db.importBatch.create({ data: { nomFichier: "suivi.xlsx", tailleOctets: 1, objet: "CANDIDAT" } });
    attendreReussite({
      succes: true,
      donnees: await executerImportCandidats({
        batchId: lot.id,
        entite: "consulting",
        lignes: [["Prénom", "Nom"], ["Zoé", "Leroy"]].slice(1),
        correspondance: { 0: "prenom", 1: "nom" },
        contexte: contexteDUn(founder),
        maintenant: MAINTENANT,
      }),
    });
    expect((await db.candidat.findFirstOrThrow({ where: { nom: "Leroy" } })).entite).toBe("consulting");
  });
});

describe("Sur la fiche : modifiable en un clic, journalisée, jamais en « voir comme »", () => {
  it("le porteur la change ; le journal garde avant / après", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id });
    expect(candidat.entite).toBe("mistral");
    attendreReussite(await candidats.modifierChampCandidat(candidat.id, { champ: "entite", valeur: "consulting" }, contexteDUn(bm)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).entite).toBe("consulting");
    const ligne = await db.journalModification.findFirst({ where: { objetId: candidat.id, champ: "entite" } });
    expect(ligne).toMatchObject({ ancienneValeur: "mistral", nouvelleValeur: "consulting" });
  });

  it("refuse le Groupe, une société inconnue, le vide et « voir comme »", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id });
    for (const valeur of ["groupe", "inconnue", ""]) {
      attendreEchec(await candidats.modifierChampCandidat(candidat.id, { champ: "entite", valeur }, contexteDUn(bm)));
    }
    const observe = contexteDUn(bm, {
      observateur: { utilisateurId: bm.id, prenom: "A", nom: "B", depuisLe: new Date() },
    });
    attendreEchec(await candidats.modifierChampCandidat(candidat.id, { champ: "entite", valeur: "consulting" }, observe));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).entite).toBe("mistral");
  });

  it("le formulaire complet garde la société quand il ne l'envoie pas", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id, entite: "consulting" });
    attendreReussite(
      await candidats.modifierCandidat(candidat.id, { prenom: candidat.prenom, nom: candidat.nom, proprietaireId: bm.id }, contexteDUn(bm)),
    );
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).entite).toBe("consulting");
  });
});

describe("Le filtre société est facultatif : le vivier reste ouvert", () => {
  it("sans filtre, tout le monde ; avec, la société seule — candidats et consultants", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(bm, { societes: societesDe("mistral"), entite: "mistral" });
    const chezMistral = await creerCandidatEnBase({ proprietaireId: bm.id, entite: "mistral", statut: "CONSULTANT" });
    const chezConsulting = await creerCandidatEnBase({ proprietaireId: bm.id, entite: "consulting", statut: "CONSULTANT" });

    const tous = await candidats.listerCandidats({ statut: null }, contexte, MAINTENANT);
    expect(tous.lignes.map((ligne) => ligne.id).sort()).toEqual([chezMistral.id, chezConsulting.id].sort());
    const filtres = await candidats.listerCandidats({ statut: null, societe: "consulting" }, contexte, MAINTENANT);
    expect(filtres.lignes.map((ligne) => ligne.id)).toEqual([chezConsulting.id]);
    // Défaut du 11/12/2026 : pour qui n'a pas le périmètre total, la clause du
    // vivier écrasait TOUS les filtres de la liste — le statut compris.
    expect((await candidats.listerCandidats({ statut: "EN_PROCESS" }, contexte, MAINTENANT)).lignes).toEqual([]);

    expect((await listerConsultants({}, contexteDe(null))).map((ligne) => ligne.id).sort()).toEqual([chezMistral.id, chezConsulting.id].sort());
    const consultants = await listerConsultants({ societe: "mistral" }, contexteDe(null));
    expect(consultants.map((ligne) => ligne.id)).toEqual([chezMistral.id]);
    expect(consultants[0].societe.nom).toBeTruthy();
  });
});
