/**
 * =============================================================================
 *  Suivi de mission et satisfaction (lot « Qualité ISO 9001 », sous-lot Q2)
 * =============================================================================
 *  Ce qui compte ici : un point de suivi est enregistré sur la MISSION et suit
 *  la PERSONNE ; qui voit le consultant sans voir la mission lit le point
 *  SANS le client. Les échéances se calculent, rien n'est posé en tâche.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { enqueteAttendue, prochainPoint, RYTHMES_QUALITE_PAR_DEFAUT } from "@/lib/suivi";
import * as suivi from "@/lib/services/suivi-mission";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn as contexteDUnSansQualite,
  contexteDuCodeAvec,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

/**
 * Lot 15 : la qualité est au COSMIC FOUNDER seul (`QUALITE_PILOTER`). Ces
 * tests éprouvent les règles INTERNES du registre — pilote, périmètre,
 * actions — pour qui y a accès : chacun reçoit donc la case. Le refus à qui
 * ne l'a pas est éprouvé dans `visibilite-lot15.test.ts`.
 */
const contexteDUn: typeof contexteDUnSansQualite = (utilisateur, surcharge = {}) =>
  contexteDUnSansQualite(utilisateur, { ...contexteDuCodeAvec(utilisateur.code, "QUALITE_PILOTER"), ...surcharge });

const MAINTENANT = new Date("2026-11-19T10:00:00");

async function missionEnCours(options: { statut?: string; demarrageReelLe?: Date | null; finReelleLe?: Date | null } = {}) {
  const porteur = await creerUtilisateur("MANAGER");
  const compte = await creerCompte("Méridien Tech");
  const contact = await db.contact.create({ data: { prenom: "Claire", nom: "Durand", compteId: compte.id, societes: { create: [{ societeCode: "mistral" }] } } });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "CONSULTANT" });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    statut: options.statut ?? "EN_COURS",
  });
  await db.mission.update({
    where: { id: mission.id },
    data: {
      demarrageReelLe: options.demarrageReelLe === undefined ? new Date("2026-09-01T00:00:00") : options.demarrageReelLe,
      finReelleLe: options.finReelleLe ?? null,
    },
  });
  return { porteur, compte, contact, candidat, mission };
}

describe("les échéances, sans base", () => {
  const rythmes = RYTHMES_QUALITE_PAR_DEFAUT;
  const enCours = { statut: "EN_COURS", demarrageReelLe: new Date("2026-09-01T00:00:00"), finReelleLe: null };

  it("le premier point tombe N jours après le D+, les suivants une période après le dernier", () => {
    expect(prochainPoint(enCours, null, "CONSULTANT", rythmes, MAINTENANT)).toEqual({
      dueLe: new Date("2026-10-01T00:00:00"),
      enRetard: true,
    });
    expect(prochainPoint(enCours, new Date("2026-11-10T00:00:00"), "CLIENT", rythmes, MAINTENANT)?.enRetard).toBe(false);
    expect(prochainPoint({ ...enCours, statut: "A_DEMARRER" }, null, "CLIENT", rythmes, MAINTENANT)).toBeNull();
  });

  it("« Suivi qualité à partir du » : rien de ce qui précède n'est réclamé", () => {
    const apartir = { ...rythmes, suiviAPartirDu: new Date("2026-11-15T00:00:00") };
    // D+ en septembre : le premier point compte à partir du 15 novembre, pas du D+.
    expect(prochainPoint(enCours, null, "CONSULTANT", apartir, MAINTENANT)).toEqual({ dueLe: new Date("2026-12-15T00:00:00"), enRetard: false });
    // Une mission finie avant le début du suivi n'attend pas d'enquête.
    const finie = { statut: "TERMINEE", demarrageReelLe: new Date("2026-01-05"), finReelleLe: new Date("2026-11-01T00:00:00") };
    expect(enqueteAttendue(finie, [], apartir, MAINTENANT)).toBeNull();
  });

  it("une enquête est attendue à la fin (récente) et tous les six mois en cours", () => {
    const finie = { statut: "TERMINEE", demarrageReelLe: new Date("2026-01-05"), finReelleLe: new Date("2026-11-01T00:00:00") };
    expect(enqueteAttendue(finie, [], rythmes, MAINTENANT)?.motif).toBe("FIN_MISSION");
    expect(enqueteAttendue(finie, [{ motif: "FIN_MISSION", reponduLe: new Date("2026-11-10") }], rythmes, MAINTENANT)).toBeNull();
    // Finie il y a longtemps : on n'interroge plus.
    expect(enqueteAttendue({ ...finie, finReelleLe: new Date("2026-06-01") }, [], rythmes, MAINTENANT)).toBeNull();
    // En cours depuis moins de six mois : rien encore.
    expect(enqueteAttendue(enCours, [], rythmes, MAINTENANT)).toBeNull();
    // Le délai est un réglage : à 15 jours, une fin du 1er novembre n'est plus attendue le 19.
    expect(enqueteAttendue(finie, [], { ...rythmes, delaiEnqueteFinJours: 15 }, MAINTENANT)).toBeNull();
    expect(enqueteAttendue({ ...enCours, demarrageReelLe: new Date("2026-04-01T00:00:00") }, [], rythmes, MAINTENANT)?.motif).toBe(
      "PERIODIQUE",
    );
  });
});

describe("points de suivi", () => {
  it("enregistre un point avec le client sur la mission, au journal, et propose une réclamation sur un problème", async () => {
    const { porteur, candidat, mission, contact } = await missionEnCours();
    const resultat = attendreReussite(
      await suivi.enregistrerPointSuivi(
        {
          candidatId: candidat.id,
          missionId: mission.id,
          avecQui: "CLIENT",
          contactId: contact.id,
          faitLe: "2026-11-18",
          signal: "PROBLEME",
          compteRenduMission: "Le client trouve les livraisons en retard.",
          // Un texte « consultant » sur un point CLIENT n'a pas sa place : il est écarté.
          compteRenduPersonne: "Ne doit pas être gardé.",
        },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
    expect(resultat.proposerReclamation).toBe(true);
    const point = await db.pointSuivi.findUniqueOrThrow({ where: { id: resultat.id } });
    expect(point.compteRenduPersonne).toBeNull();
    expect(point.meneParId).toBe(porteur.id);
    expect(await db.journalModification.count({ where: { objet: "POINT_SUIVI", objetId: resultat.id } })).toBe(1);
    // Aucune tâche posée (règle 20).
    expect(await db.tache.count({ where: { missionId: mission.id } })).toBe(0);
  });

  it("refuse un point client sans mission, une date future, une mission pas démarrée, un étranger", async () => {
    const { porteur, candidat, mission } = await missionEnCours();
    const base = { candidatId: candidat.id, avecQui: "CLIENT", faitLe: "2026-11-18", signal: "BON", compteRenduMission: "RAS." };
    attendreEchec(await suivi.enregistrerPointSuivi(base, contexteDUn(porteur), MAINTENANT));
    attendreEchec(
      await suivi.enregistrerPointSuivi({ ...base, missionId: mission.id, faitLe: "2026-12-01" }, contexteDUn(porteur), MAINTENANT),
    );
    const etranger = await creerUtilisateur("MANAGER");
    expect(
      attendreEchec(await suivi.enregistrerPointSuivi({ ...base, missionId: mission.id }, contexteDUn(etranger), MAINTENANT)).code,
    ).toBe("PERIMETRE");

    const { porteur: autre, candidat: c2, mission: aDemarrer } = await missionEnCours({ statut: "A_DEMARRER", demarrageReelLe: null });
    expect(
      attendreEchec(
        await suivi.enregistrerPointSuivi({ ...base, candidatId: c2.id, missionId: aDemarrer.id }, contexteDUn(autre), MAINTENANT),
      ).message,
    ).toMatch(/D\+/);
  });

  it("l'historique du consultant suit la personne, et masque le client à qui ne voit pas la mission", async () => {
    const { porteur, candidat, mission } = await missionEnCours({ statut: "TERMINEE", finReelleLe: new Date("2026-11-01") });
    attendreReussite(
      await suivi.enregistrerPointSuivi(
        {
          candidatId: candidat.id,
          missionId: mission.id,
          avecQui: "CONSULTANT",
          faitLe: "2026-10-15",
          signal: "A_SURVEILLER",
          compteRenduMission: "Tensions avec l'équipe de Méridien.",
          compteRenduPersonne: "Souhaite évoluer vers l'architecture.",
        },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
    // Revenu au vivier : sa fiche est visible de tous, la mission non.
    await db.candidat.update({ where: { id: candidat.id }, data: { statut: "DISPONIBLE" } });

    const etranger = await creerUtilisateur("MANAGER");
    const vuDeLoin = attendreReussite(await suivi.lireSuiviConsultant(candidat.id, contexteDUn(etranger)));
    expect(vuDeLoin.points).toHaveLength(1);
    expect(vuDeLoin.points[0].mission).toBe("MASQUEE");
    expect(vuDeLoin.points[0].compteRenduMission).toBeNull();
    expect(vuDeLoin.points[0].compteRenduPersonne).toBe("Souhaite évoluer vers l'architecture.");
    expect(JSON.stringify(vuDeLoin)).not.toContain("Méridien");

    const vuDePres = attendreReussite(await suivi.lireSuiviConsultant(candidat.id, contexteDUn(porteur)));
    expect(vuDePres.points[0].mission).toMatchObject({ id: mission.id });
    expect(vuDePres.points[0].compteRenduMission).toContain("Méridien");
  });

  it("un point d'intercontrat se saisit sans mission, sur la personne", async () => {
    const recruteur = await creerUtilisateur("RESPONSABLE");
    const candidat = await creerCandidatEnBase({ proprietaireId: recruteur.id, statut: "DISPONIBLE" });
    attendreReussite(
      await suivi.enregistrerPointSuivi(
        { candidatId: candidat.id, avecQui: "CONSULTANT", faitLe: "2026-11-18", signal: "BON", compteRenduPersonne: "Disponible, motivé." },
        contexteDUn(recruteur),
        MAINTENANT,
      ),
    );
    const historique = attendreReussite(await suivi.lireSuiviConsultant(candidat.id, contexteDUn(recruteur)));
    expect(historique.points[0].mission).toBeNull();
  });
});

describe("enquêtes de satisfaction", () => {
  it("une note basse propose une réclamation, et la moyenne du compte ne compte que les missions visibles", async () => {
    const { porteur, mission, compte } = await missionEnCours();
    const resultat = attendreReussite(
      await suivi.enregistrerEnquete(
        { missionId: mission.id, motif: "PERIODIQUE", moyen: "TELEPHONE", reponduLe: "2026-11-15", note: "2", commentaire: "Délais." },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
    expect(resultat.proposerReclamation).toBe(true);
    attendreReussite(
      await suivi.enregistrerEnquete(
        { missionId: mission.id, motif: "PERIODIQUE", moyen: "EMAIL", reponduLe: "2026-11-16", note: "5" },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
    const satisfaction = attendreReussite(await suivi.lireSatisfactionCompte(compte.id, contexteDUn(porteur)));
    expect(satisfaction).toMatchObject({ moyenne: 3.5, nombre: 2 });

    // Un Manager d'une autre équipe voit le compte, pas la mission : aucune note.
    const etranger = await creerUtilisateur("MANAGER");
    expect(attendreReussite(await suivi.lireSatisfactionCompte(compte.id, contexteDUn(etranger)))).toMatchObject({ nombre: 0, moyenne: null });
  });

  it("refuse une note hors de 1 à 5", async () => {
    const { porteur, mission } = await missionEnCours();
    attendreEchec(
      await suivi.enregistrerEnquete(
        { missionId: mission.id, motif: "PERIODIQUE", moyen: "EMAIL", reponduLe: "2026-11-15", note: "6" },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
  });
});

describe("Ma journée, réglages et anonymisation", () => {
  it("rappelle au porteur les points dus et l'enquête de fin, et suit les réglages", async () => {
    const { porteur, mission } = await missionEnCours();
    let relances = await suivi.lireRelancesSuivi(contexteDUn(porteur), MAINTENANT);
    expect(relances.filter((r) => r.missionId === mission.id).map((r) => r.quoi).sort()).toEqual(["POINT_CLIENT", "POINT_CONSULTANT"]);

    // Réglé à 120 jours, le premier point n'est plus dû avant fin décembre.
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(
      await suivi.modifierParametresQualite(
        {
          premierPointSuiviJours: "120",
          periodicitePointConsultantJours: "90",
          periodicitePointClientJours: "90",
          periodiciteEnqueteMois: "6",
          seuilNoteReclamation: "2",
          delaiEnqueteFinJours: "60",
        },
        contexteDUn(fondateur),
      ),
    );
    relances = await suivi.lireRelancesSuivi(contexteDUn(porteur), MAINTENANT);
    expect(relances.filter((r) => r.missionId === mission.id)).toHaveLength(0);
  });

  it("seul qui pilote la qualité règle les rythmes", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const echec = attendreEchec(
      await suivi.modifierParametresQualite(
        { premierPointSuiviJours: 30, periodicitePointConsultantJours: 90, periodicitePointClientJours: 90, periodiciteEnqueteMois: 6, seuilNoteReclamation: 2, delaiEnqueteFinJours: 60 },
        contexteDUnSansQualite(manager),
      ),
    );
    // Lot 15 : sans la case, la qualité n'existe pas pour lui.
    expect(echec.code).toBe("INTROUVABLE");
  });

  it("anonymiser le consultant vide les comptes rendus et les commentaires du client", async () => {
    const { porteur, candidat, mission } = await missionEnCours({ statut: "TERMINEE", finReelleLe: new Date("2026-11-01") });
    const { id } = attendreReussite(
      await suivi.enregistrerPointSuivi(
        { candidatId: candidat.id, missionId: mission.id, avecQui: "CONSULTANT", faitLe: "2026-10-15", signal: "BON", compteRenduPersonne: "Texte." },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
    await db.candidat.update({ where: { id: candidat.id }, data: { statut: "NON_RETENU" } });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(await anonymiserCandidat(candidat.id, contexteDUn(fondateur)));
    const point = await db.pointSuivi.findUniqueOrThrow({ where: { id } });
    expect(point.compteRenduPersonne).toBeNull();
    expect(point.signal).toBe("BON");
  });
});
