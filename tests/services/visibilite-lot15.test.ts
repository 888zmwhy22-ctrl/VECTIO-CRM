/**
 * Lot 15 — la visibilité (décisions de Louis du 07/12/2026).
 *
 * Chaque règle est éprouvée DANS LES DEUX SENS : avec la case, on voit ; sans
 * elle, on ne voit pas. Un test qui ne sait que dire « oui » ne prouve rien.
 *
 *   1. la qualité au COSMIC FOUNDER seul, le signalement gardé à tous ;
 *   2. « rémunérations en recrutement » et « rémunérations de mes missions » ;
 *   3. le variable de toute sa descendance, celui de tous avec sa case ;
 *   4. la finance derrière `VOIR_FINANCE`.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import * as candidats from "@/lib/services/candidats";
import { lireFicheMission } from "@/lib/services/missions";
import { lireTopClients } from "@/lib/services/pilotage";
import { explorerIndicateurs } from "@/lib/services/explorateur";
import * as reclamations from "@/lib/services/reclamations";
import { peutVoirLeVariable } from "@/lib/services/variables";
import { lireJournal } from "@/lib/services/journal";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  contexteDuCodeAvec,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  porteToutLeCatalogue,
} from "../outils";
import { refusQualite } from "@/lib/services/droits";

const NOUVELLES = [
  "VOIR_FINANCE",
  "VOIR_REMUNERATIONS_RECRUTEMENT",
  "VOIR_REMUNERATIONS_MISSIONS",
  "VOIR_VARIABLES_DE_TOUS",
] as const;

/** Les deux cases que Business Manager porte depuis le 07/12/2026. */
const REMUNERATIONS_BM: readonly (typeof NOUVELLES)[number][] = ["VOIR_REMUNERATIONS_RECRUTEMENT", "VOIR_REMUNERATIONS_MISSIONS"];

/** Un Business Manager tel que Louis le composera : un Manager, et les cases qu'on lui coche. */
function bm(utilisateur: { id: string; code: string }, ...cases: Parameters<typeof contexteDuCodeAvec>[1][]) {
  return contexteDUn(utilisateur, contexteDuCodeAvec(utilisateur.code, ...cases));
}

describe("la qualité : COSMIC FOUNDER et Admin CRM, jamais Founder ni Business Manager", () => {
  it("refusQualite, dans les deux sens", () => {
    expect(refusQualite(contexteDUn({ id: "x", code: "COSMIC_FOUNDER" }))).toBeNull();
    expect(refusQualite(contexteDUn({ id: "x", code: "ADMIN_CRM" }))).toBeNull();
    expect(refusQualite(contexteDUn({ id: "x", code: "FOUNDER" }))).not.toBeNull();
    expect(refusQualite(contexteDUn({ id: "x", code: "MANAGER" }))).not.toBeNull();
  });
});

describe("les nouvelles cases ne sont posées que sur les deux Founders", () => {
  it("COSMIC FOUNDER et Founder les portent ; Business Manager les deux cases de rémunération seulement", () => {
    for (const habilitation of HABILITATIONS_INITIALES) {
      for (const permission of NOUVELLES) {
        const attendu =
          porteToutLeCatalogue(habilitation) ||
          habilitation.code === "FOUNDER" ||
          // Bascule à trois habilitations (07/12/2026) : décision de Louis.
          (habilitation.code === "MANAGER" && REMUNERATIONS_BM.includes(permission));
        expect(habilitation.permissions.includes(permission), `${habilitation.code} · ${permission}`).toBe(attendu);
      }
    }
  });

  it("la migration les a posées en base sur les mêmes, et sur aucune autre", async () => {
    // Seules les habilitations LIVRÉES comptent : un autre fichier de tests
    // compose les siennes, avec les permissions qu'il veut éprouver.
    const lignes = await db.permissionHabilitation.findMany({
      where: {
        permission: { in: [...NOUVELLES] },
        habilitation: { code: { in: HABILITATIONS_INITIALES.map((h) => h.code) } },
      },
      select: { permission: true, habilitation: { select: { code: true, verrouillee: true } } },
    });
    for (const ligne of lignes) {
      expect(
        porteToutLeCatalogue(ligne.habilitation) ||
          ligne.habilitation.code === "FOUNDER" ||
          (ligne.habilitation.code === "MANAGER" && REMUNERATIONS_BM.includes(ligne.permission as (typeof NOUVELLES)[number])),
      ).toBe(true);
    }
  });
});

// -----------------------------------------------------------------------------
//  1. La qualité
// -----------------------------------------------------------------------------

describe("la qualité est au COSMIC FOUNDER seul", () => {
  it("un BM signale une réclamation, elle part chez qui pilote, et il n'en voit ni le registre ni la suite", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");
    const manager = await creerUtilisateur("MANAGER");
    const signalee = attendreReussite(
      await reclamations.declarerReclamation(
        {
          type: "RECLAMATION",
          origine: "INTERNE",
          gravite: "MINEURE",
          titre: "Badge d'accès",
          description: "Le badge du consultant ne fonctionne plus.",
          constateeLe: "2026-11-17",
        },
        contexteDUn(manager),
        new Date("2026-11-19T10:00:00"),
      ),
    );
    expect(signalee.suiviVisible).toBe(false);

    const enregistree = await db.reclamation.findUniqueOrThrow({
      where: { id: signalee.id },
      select: { declareeParId: true, pilote: { select: { habilitation: { select: { permissions: true } } } } },
    });
    expect(enregistree.declareeParId).toBe(manager.id);
    // Le pilote est quelqu'un qui pilote la qualité — jamais le BM.
    expect(enregistree.pilote?.habilitation?.permissions.map((p) => p.permission)).toContain("QUALITE_PILOTER");

    expect(attendreEchec(await reclamations.listerReclamations(contexteDUn(manager))).code).toBe("INTROUVABLE");
    expect(attendreEchec(await reclamations.lireReclamation(signalee.id, contexteDUn(manager))).code).toBe("INTROUVABLE");
    expect(await reclamations.lireRelancesQualite(contexteDUn(manager))).toEqual([]);

    // Et le COSMIC FOUNDER la lit.
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(await reclamations.lireReclamation(signalee.id, contexteDUn(fondateur)));
  });

  it("le Founder non plus ne voit pas la qualité : la case est `QUALITE_PILOTER`", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    expect(attendreEchec(await reclamations.listerReclamations(contexteDUn(founder))).code).toBe("INTROUVABLE");
  });
});

// -----------------------------------------------------------------------------
//  2. Les rémunérations
// -----------------------------------------------------------------------------

async function uneMissionDe(porteurId: string) {
  const compte = await creerCompte("Client lot 15");
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurId });
  const consultant = await creerCandidatEnBase({ proprietaireId: porteurId, statut: "CONSULTANT" });
  await db.candidat.update({ where: { id: consultant.id }, data: { salaireAnnuelCentimes: 5_200_000 } });
  const mission = await creerMissionEnBase({
    candidatId: consultant.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteurId,
    tjmVendu: 650,
    coutJournalier: 420,
  });
  return { consultant, mission };
}

describe("« Voir les rémunérations de mes missions »", () => {
  it("ouvre le salaire et le TJM vendu d'une mission de son périmètre (la marge aux Founders), et rien sans la case", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const { consultant, mission } = await uneMissionDe(moi.id);

    // Business Manager livré porte la case ; on la retire pour voir le masque.
    const sans = attendreReussite(await lireFicheMission(mission.id, bm(moi)));
    const sansCase = contexteDUn(moi, {
      habilitation: {
        ...bm(moi).habilitation,
        permissions: new Set([...bm(moi).habilitation.permissions].filter((p) => p !== "FINANCE_VOIR_COUTS" && p !== "VOIR_REMUNERATIONS_MISSIONS")),
      },
    });
    const masquee = attendreReussite(await lireFicheMission(mission.id, sansCase));
    expect(masquee.chiffresMasques).toBe(true);
    expect(masquee.tjmVendu).toBeNull();
    expect(masquee.marge).toBeNull();
    expect(sans.chiffresMasques).toBe(false);

    const avecCase = contexteDUn(moi, {
      habilitation: { ...sansCase.habilitation, permissions: new Set([...sansCase.habilitation.permissions, "VOIR_REMUNERATIONS_MISSIONS"]) },
    });
    const ouverte = attendreReussite(await lireFicheMission(mission.id, avecCase));
    expect(ouverte.tjmVendu).toBe(650);
    // Depuis le 08/12/2026, coût et marge sont aux Founders (`VOIR_DIRECTION`).
    expect(ouverte.marge).toBeNull();
    expect(ouverte.financeMasquee).toBe(true);
    const enFounder = contexteDUn(moi, {
      habilitation: { ...avecCase.habilitation, permissions: new Set([...avecCase.habilitation.permissions, "VOIR_DIRECTION"]) },
    });
    expect(attendreReussite(await lireFicheMission(mission.id, enFounder)).marge).not.toBeNull();

    // Le salaire du consultant en mission : ouvert avec la case, fermé sans.
    expect(attendreReussite(await candidats.lireFicheCandidat(consultant.id, {}, avecCase)).salaireAnnuelCentimes).toBe(5_200_000);
    expect(attendreReussite(await candidats.lireFicheCandidat(consultant.id, {}, sansCase)).salaireAnnuelCentimes).toBeNull();
  });

  it("ne dit rien d'un consultant en intercontrat, même suivi par soi", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const consultant = await creerCandidatEnBase({ proprietaireId: moi.id, statut: "CONSULTANT" });
    await db.candidat.update({ where: { id: consultant.id }, data: { salaireAnnuelCentimes: 4_800_000 } });
    const seulementMissions = contexteDUn(moi, {
      habilitation: {
        id: "hab_bm",
        nom: "BUSINESS MANAGER",
        portee: "EQUIPE",
        permissions: new Set(["PLACEMENT_VOIR", "RECRUTEMENT_VOIR", "VOIR_REMUNERATIONS_MISSIONS"] as const),
      },
    });
    expect(attendreReussite(await candidats.lireFicheCandidat(consultant.id, {}, seulementMissions)).salaireAnnuelCentimes).toBeNull();
  });
});

describe("« Voir les rémunérations en recrutement »", () => {
  const BM_RECRUTEMENT = {
    id: "hab_bm",
    nom: "BUSINESS MANAGER",
    portee: "EQUIPE" as const,
    permissions: new Set(["RECRUTEMENT_VOIR", "RECRUTEMENT_MODIFIER", "VOIR_REMUNERATIONS_RECRUTEMENT"] as const),
  };
  const BM_SANS = { ...BM_RECRUTEMENT, permissions: new Set(["RECRUTEMENT_VOIR", "RECRUTEMENT_MODIFIER"] as const) };

  it("montre prétention et Propal d'un candidat en process de TOUT le groupe, et rien sans la case", async () => {
    const autre = await creerUtilisateur("MANAGER", { prenom: "Autre" });
    const moi = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({
      proprietaireId: autre.id,
      statut: "EN_PROCESS",
      typeContrat: "SALARIE",
      pretentionSalaireCentimes: 4_500_000,
    });
    await db.candidat.update({ where: { id: candidat.id }, data: { propositionSalaireCentimes: 4_700_000 } });

    const vu = attendreReussite(await candidats.lireFicheCandidat(candidat.id, {}, contexteDUn(moi, { habilitation: BM_RECRUTEMENT })));
    expect(vu.pretentionSalaireCentimes).toBe(4_500_000);
    expect(vu.propositionSalaireCentimes).toBe(4_700_000);

    const cache = attendreReussite(await candidats.lireFicheCandidat(candidat.id, {}, contexteDUn(moi, { habilitation: BM_SANS })));
    expect(cache.pretentionSalaireCentimes).toBeNull();
    expect(cache.propositionSalaireCentimes).toBeNull();
    expect(cache.remunerationRecrutementVisible).toBe(false);

    const liste = await candidats.listerCandidats({}, contexteDUn(moi, { habilitation: BM_SANS }));
    const ligne = liste.lignes.find((l) => l.id === candidat.id);
    expect(ligne?.pretentionSalaireCentimes ?? null).toBeNull();
  });

  it("ne montre plus la prétention d'un consultant déjà recruté", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const consultant = await creerCandidatEnBase({ proprietaireId: moi.id, statut: "CONSULTANT", pretentionSalaireCentimes: 4_000_000 });
    const fiche = attendreReussite(await candidats.lireFicheCandidat(consultant.id, {}, contexteDUn(moi, { habilitation: BM_RECRUTEMENT })));
    expect(fiche.pretentionSalaireCentimes).toBeNull();
  });

  it("on n'efface pas ce qu'on ne voit pas : modifier la fiche garde la prétention, et le journal la masque", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({
      proprietaireId: moi.id,
      statut: "EN_PROCESS",
      typeContrat: "SALARIE",
      pretentionSalaireCentimes: 4_500_000,
    });
    const contexteSans = contexteDUn(moi, {
      habilitation: { ...BM_SANS, permissions: new Set([...BM_SANS.permissions]) },
    });
    attendreReussite(
      await candidats.modifierCandidat(
        candidat.id,
        { prenom: candidat.prenom, nom: candidat.nom, typeContrat: "SALARIE", leviers: [] },
        contexteSans,
      ),
    );
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).pretentionSalaireCentimes).toBe(4_500_000);

    // Un Founder la change ; le journal la montre à qui la voit, pas aux autres.
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(
      await candidats.modifierCandidat(
        candidat.id,
        { prenom: candidat.prenom, nom: candidat.nom, typeContrat: "SALARIE", pretentionSalaireCentimes: "4800000", leviers: [] },
        contexteDUn(fondateur),
      ),
    );
    const valeurs = (journal: Awaited<ReturnType<typeof lireJournal>>) =>
      journal.evenements.flatMap((e) => e.changements).filter((c) => c.champ === "pretentionSalaireCentimes").map((c) => c.apres);
    expect(valeurs(await lireJournal("CANDIDAT", candidat.id, contexteSans)).every((v) => v === "— réservé")).toBe(true);
    expect(valeurs(await lireJournal("CANDIDAT", candidat.id, contexteDUn(fondateur))).some((v) => v !== "— réservé")).toBe(true);
  });
});

// -----------------------------------------------------------------------------
//  3. Le variable
// -----------------------------------------------------------------------------

describe("le variable", () => {
  it("chacun voit sa descendance, pas un pair ; « le variable de tous » ouvre tout le monde", async () => {
    const chef = await creerUtilisateur("RESPONSABLE");
    const n1 = await creerUtilisateur("MANAGER", { responsableId: chef.id });
    const n2 = await creerUtilisateur("MANAGER", { responsableId: n1.id });
    const pair = await creerUtilisateur("MANAGER");

    expect(await peutVoirLeVariable(contexteDUn(chef), n2.id)).toBe(true);
    expect(await peutVoirLeVariable(contexteDUn(n1), pair.id)).toBe(false);
    expect(await peutVoirLeVariable(bm(n1, "VOIR_VARIABLES_DE_TOUS"), pair.id)).toBe(true);

    const founder = await creerUtilisateur("FOUNDER");
    expect(await peutVoirLeVariable(contexteDUn(founder), pair.id)).toBe(true);
  });
});

// -----------------------------------------------------------------------------
//  4. La finance
// -----------------------------------------------------------------------------

describe("la finance derrière `VOIR_FINANCE`", () => {
  const ANNEE = { du: "2026-01-01", au: "2026-12-31", portee: "mistral" };

  it("un Directeur sans la case n'explore rien et ne lit aucun tableau financier ; un Founder si", async () => {
    const directeur = await creerUtilisateur("DIRECTEUR");
    const sans = contexteDUn(directeur);
    expect(
      attendreEchec(await explorerIndicateurs({ ...ANNEE, indicateurs: "CA_FACTURE", dimension: "CLIENT" }, sans)).code,
    ).toBe("INTROUVABLE");
    expect(await lireTopClients({ du: new Date("2026-01-01"), au: new Date("2026-12-31"), portee: "mistral" }, sans)).toEqual([]);

    const founder = await creerUtilisateur("FOUNDER");
    attendreReussite(await explorerIndicateurs({ ...ANNEE, indicateurs: "CA_FACTURE", dimension: "CLIENT" }, contexteDUn(founder)));
  });
});
