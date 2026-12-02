/**
 * Blocages d'administration (lot du 03/12/2026, DECISIONS § 4) : chaque
 * refus nomme ce qui le lève — un écran à ouvrir, un geste sur place, ou la
 * personne à qui le demander — et la résolution dépend de QUI regarde.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleFacture } from "@/lib/finance/source";
import { MOTIFS_ANNULATION_MISSION, MOTIFS_FIN_MISSION } from "@/lib/referentiels";
import { accorderAcces } from "@/lib/services/acces-comptes";
import { attribuerComptes } from "@/lib/services/comptes";
import { organiserDepart } from "@/lib/services/depart-utilisateur";
import { changerArchivageHabilitation } from "@/lib/services/habilitations";
import { resoudreManques } from "@/lib/services/manques";
import { annulerMission, terminerMission } from "@/lib/services/missions";
import * as points from "@/lib/services/points-hebdo";
import { changerArchivagePoste } from "@/lib/services/postes";
import { affecterMissionAFacture } from "@/lib/services/rapprochements";
import { anonymiserUtilisateur } from "@/lib/services/rgpd-utilisateurs";
import { manque } from "@/lib/manques";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  rattacherA,
} from "../outils";

async function uneMission(statut: string) {
  const porteur = await creerUtilisateur("COSMIC_FOUNDER");
  const compte = await creerCompte(`Client ${statut}`);
  const candidat = await creerCandidatEnBase();
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    statut,
  });
  return { porteur, mission };
}

describe("le cycle d'une mission mène au bon geste", () => {
  it("annuler une mission qui a démarré mène à « Terminer la mission »", async () => {
    const { porteur, mission } = await uneMission("EN_COURS");
    const refus = attendreEchec(
      await annulerMission(mission.id, { motifAnnulation: MOTIFS_ANNULATION_MISSION[0].valeur }, contexteDUn(porteur)),
    );
    expect(refus.manques?.[0]).toMatchObject({
      code: "MISSION_A_TERMINER",
      resolution: { mode: "OUVRIR", adresse: `/missions/${mission.id}#terminer-mission` },
    });
  });

  it("terminer une mission jamais démarrée mène à « Annuler la mission » ; une mission close est un refus", async () => {
    const aDemarrer = await uneMission("A_DEMARRER");
    const entree = { motifFin: MOTIFS_FIN_MISSION[0].valeur, finReelleLe: "2026-12-01" };
    const refus = attendreEchec(await terminerMission(aDemarrer.mission.id, entree, contexteDUn(aDemarrer.porteur)));
    expect(refus.manques?.[0]?.code).toBe("MISSION_A_ANNULER");

    const close = await uneMission("TERMINEE");
    const refusClose = attendreEchec(await terminerMission(close.mission.id, entree, contexteDUn(close.porteur)));
    expect(refusClose.manques?.[0]).toMatchObject({ code: "MISSION_CLOSE", nature: "REFUS", resolution: null });
  });
});

describe("attribuer un compte à quelqu'un d'une autre société", () => {
  it("propose un accès partagé sur place, que le geste ordinaire accorde", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const ailleurs = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Inès" });
    await rattacherA(ailleurs.id, "consulting");
    const compte = await creerCompte("Ipsen");
    await db.compte.update({ where: { id: compte.id }, data: { entite: "mistral", proprietaireId: founder.id } });

    const contexte = contexteDUn(founder);
    const refus = attendreEchec(
      await attribuerComptes({ compteIds: [compte.id], proprietaireId: ailleurs.id, avecContacts: true }, contexte),
    );
    expect(refus.manques?.[0]).toMatchObject({
      code: "COMPTE_AUTRE_SOCIETE",
      ficheId: compte.id,
      personneId: ailleurs.id,
      resolution: { mode: "SUR_PLACE", editeur: "ACCES_PARTAGE" },
    });

    // Le compte n'a pas bougé ; l'accès se donne par le service ordinaire.
    expect((await db.compte.findUniqueOrThrow({ where: { id: compte.id } })).proprietaireId).toBe(founder.id);
    attendreReussite(await accorderAcces({ compteId: compte.id, utilisateurId: ailleurs.id, niveau: "ECRITURE" }, contexte));
  });

  it("sans la permission d'accorder un accès, on dit à qui le demander", async () => {
    const manque_ = manque("COMPTE_AUTRE_SOCIETE", "un accès", { ficheId: "x", personneId: "y" });
    const directeur = await creerUtilisateur("DIRECTEUR");
    const base = contexteDuCode("DIRECTEUR").habilitation;
    const permissions = new Set(base.permissions);
    permissions.delete("ACCORDER_ACCES_COMPTES");
    const compte = await creerCompte("Sanofi");
    const [resolu] = await resoudreManques(
      [{ ...manque_, ficheId: compte.id }],
      contexteDe(directeur.id, { habilitation: { ...base, permissions } }),
    );
    expect(resolu.resolution?.mode).toBe("DEMANDER");
  });
});

describe("un point hebdo validé", () => {
  it("nomme qui l'a validé comme la personne à qui demander la réouverture", async () => {
    const maintenant = new Date(2026, 10, 12, 18, 0);
    const semaine = "2026-11-02";
    const manager = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const alternant = await creerUtilisateur("ALTERNANT", { responsableId: manager.id, prenom: "Antoine" });
    // Arrivés il y a un an : une fiche créée aujourd'hui ne doit rien pour novembre.
    await db.utilisateur.updateMany({ where: { id: { in: [manager.id, alternant.id] } }, data: { creeLe: new Date(2025, 10, 1) } });
    const textes = { semaine, reussites: "Deux RDV.", difficultes: "Rien.", priorites: "Relancer." };
    attendreReussite(await points.envoyerMonPoint(textes, contexteDUn(alternant), maintenant));
    attendreReussite(
      await points.validerPoint({ personneId: alternant.id, semaine, commentaire: "Bien." }, contexteDUn(manager), maintenant),
    );

    const refus = attendreEchec(await points.enregistrerMonPoint(textes, contexteDUn(alternant), maintenant));
    expect(refus.code).toBe("ETAT");
    expect(refus.manques?.[0]).toMatchObject({ code: "POINT_HEBDO_VALIDE", resolution: { mode: "DEMANDER" } });
    const resolution = refus.manques?.[0]?.resolution;
    expect(resolution?.mode === "DEMANDER" ? resolution.aQui : "").toContain("Camille");
  });
});

describe("l'administration ouvre l'écran qui règle le préalable", () => {
  it("un poste encore occupé mène aux postes des personnes", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const poste = await db.poste.create({ data: { code: `poste-${Date.now()}`, libelle: "Ingénieur d'affaires" } });
    await db.posteUtilisateur.create({ data: { utilisateurId: founder.id, posteId: poste.id, du: "2026-01-01" } });
    const refus = attendreEchec(await changerArchivagePoste(poste.id, true, contexteDUn(founder)));
    expect(refus.manques?.[0]).toMatchObject({
      code: "POSTE_OCCUPE",
      resolution: { mode: "OUVRIR", adresse: "/administration/variables#personnes-variable" },
    });
  });

  it("une habilitation encore portée mène aux utilisateurs", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    await creerUtilisateur("MANAGER");
    const manager = await db.habilitation.findUniqueOrThrow({ where: { code: "MANAGER" } });
    const refus = attendreEchec(await changerArchivageHabilitation(manager.id, "archiver", contexteDUn(founder)));
    expect(refus.manques?.[0]).toMatchObject({
      code: "HABILITATION_PORTEE",
      resolution: { mode: "OUVRIR", adresse: "/administration/utilisateurs" },
    });
  });

  it("le dernier COSMIC FOUNDER mène à en nommer un autre ; un actif, à organiser son départ", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const gestionnaire = await creerUtilisateur("DIRECTEUR");
    const repreneur = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(gestionnaire.id, {
      habilitation: {
        id: "hab_gestion",
        nom: "Gestion des accès",
        permissions: new Set(["GERER_UTILISATEURS", "PROSPECTION_VOIR"] as const),
        portee: "GROUPE",
      },
    });
    const nom = `${fondateur.prenom} ${fondateur.nom}`;
    const depart = attendreEchec(await organiserDepart(fondateur.id, { versId: repreneur.id, confirmation: nom }, contexte));
    expect(depart.manques?.[0]).toMatchObject({ code: "DERNIER_FONDATEUR", resolution: { mode: "OUVRIR" } });

    const actif = attendreEchec(
      await anonymiserUtilisateur(repreneur.id, { confirmation: `${repreneur.prenom} ${repreneur.nom}` }, contexteDUn(fondateur)),
    );
    expect(actif.manques?.[0]).toMatchObject({
      code: "UTILISATEUR_ACTIF",
      resolution: { mode: "OUVRIR", adresse: `/administration/utilisateurs/${repreneur.id}/depart` },
    });
  });

  it("une facture à référence mène au rapprochement par la référence", async () => {
    const { porteur, mission } = await uneMission("EN_COURS");
    const facture = await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: new Date(),
        sourceExterneId: cleFacture("QONTO", "F-BLOC-1"),
        numero: "F-BLOC-1",
        reference: "BC-2026-17",
        emiseLe: new Date("2026-10-01T00:00:00"),
        montantHtCentimes: 100_000,
        montantTtcCentimes: 120_000,
      },
    });
    const refus = attendreEchec(await affecterMissionAFacture(facture.id, mission.id, contexteDUn(porteur)));
    expect(refus.manques?.[0]).toMatchObject({
      code: "FACTURE_A_REFERENCE",
      resolution: { mode: "OUVRIR", adresse: "/pilotage/rapprochement#rapprochement-factures" },
    });
  });

  it("un coût manquant de la marge réelle mène à la fiche du consultant, ou dit à qui le demander", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const entree = [manque("MARGE_COUT_NON_RENSEIGNE", "le coût de Sam — mars 2026", { ficheId: "cand1" })];
    const [avec] = await resoudreManques(entree, contexteDUn(founder));
    expect(avec.resolution).toMatchObject({ mode: "OUVRIR", adresse: "/consultants/cand1#couts-saisis" });

    const base = contexteDuCode("COSMIC_FOUNDER").habilitation;
    const permissions = new Set(base.permissions);
    permissions.delete("FINANCE_MODIFIER_COUTS");
    const [sans] = await resoudreManques(entree, contexteDe(founder.id, { habilitation: { ...base, permissions } }));
    expect(sans.resolution).toMatchObject({ mode: "DEMANDER" });
  });
});
