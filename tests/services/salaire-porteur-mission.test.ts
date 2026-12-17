/**
 * Corrections terrain V1, point 5 : le salaire d'un consultant se voit de qui
 * le suit et de sa ligne, ET de qui porte sa mission et de sa ligne — avec la
 * permission « voir les salaires » dans les deux cas (règle 19).
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as consultants from "@/lib/services/consultants";
import * as recrutement from "@/lib/services/recrutement";
import { lireJournal } from "@/lib/services/journal";
import {
  attendreReussite,
  contexteDe,
  contexteDUn,
  contexteDuCodeAvec,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

async function situation(statutMission = "EN_COURS") {
  const recruteur = await creerUtilisateur("MANAGER", { prenom: "Recruteur" });
  const responsable = await creerUtilisateur("RESPONSABLE", { prenom: "Responsable" });
  const porteur = await creerUtilisateur("MANAGER", { prenom: "Porteur", responsableId: responsable.id });
  const voisin = await creerUtilisateur("MANAGER", { prenom: "Voisin" });

  const compte = await creerCompte();
  const candidat = await creerCandidatEnBase({ statut: "CONSULTANT" });
  await db.candidat.update({
    where: { id: candidat.id },
    data: { proprietaireId: recruteur.id, salaireAnnuelCentimes: 4_800_000 },
  });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  await db.mission.create({
    data: {
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteur.id,
      tjmVendu: 600,
      demarragePrevuLe: new Date("2026-01-05T00:00:00"),
      demarrageReelLe: statutMission === "EN_COURS" ? new Date("2026-01-05T00:00:00") : null,
      statut: statutMission,
    },
  });
  return { candidat, recruteur, responsable, porteur, voisin };
}

const voit = async (candidatId: string, qui: { id: string; code: string }) =>
  attendreReussite(await consultants.lireFicheConsultant(candidatId, contexteDUn(qui))).consultant.salaireAnnuelCentimes;

describe("le salaire se voit par la mission", () => {
  it("le porteur de la mission et sa ligne le voient ; qui suit le consultant seulement avec « toutes les rémunérations » ; un voisin non", async () => {
    const { candidat, recruteur, responsable, porteur, voisin } = await situation();
    expect(await voit(candidat.id, porteur)).toBe(4_800_000);
    expect(await voit(candidat.id, responsable)).toBe(4_800_000);
    // Depuis le 07/12/2026, Business Manager ne porte plus FINANCE_VOIR_COUTS :
    // suivre la fiche d'un consultant n'ouvre plus son salaire, porter sa
    // mission si (VOIR_REMUNERATIONS_MISSIONS).
    expect(await voit(candidat.id, recruteur)).toBeNull();
    const avecToutes = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(recruteur, contexteDuCodeAvec("MANAGER", "FINANCE_VOIR_COUTS"))),
    ).consultant.salaireAnnuelCentimes;
    expect(avecToutes).toBe(4_800_000);
    // Depuis le 17/12/2026, un voisin n'ouvre même plus la fiche d'un
    // consultant en mission qu'il ne suit pas (règle 17) : ni salaire, ni rien.
    const refus = await consultants.lireFicheConsultant(candidat.id, contexteDUn(voisin));
    expect(refus.succes ? "ouverte" : refus.code).toBe("PERIMETRE");
  });

  it("le porteur le voit, sans pouvoir le saisir (décision du 02/12/2026)", async () => {
    const { candidat, porteur } = await situation();
    const fiche = attendreReussite(await consultants.lireFicheConsultant(candidat.id, contexteDUn(porteur)));
    expect([fiche.salaireVisible, fiche.peutSaisirSalaire]).toEqual([true, false]);
    const refus = await consultants.renseignerSalaire(candidat.id, { salaireAnnuelCentimes: 5_000_000 }, contexteDUn(porteur));
    expect(refus.succes).toBe(false);
  });

  it("une mission terminée ne l'ouvre plus", async () => {
    const { candidat, porteur } = await situation("TERMINEE");
    expect(await voit(candidat.id, porteur)).toBeNull();
  });

  it("le journal suit la même règle", async () => {
    const { candidat, porteur, voisin } = await situation();
    await db.journalModification.create({
      data: {
        evenementId: "evt-test-salaire",
        objet: "CANDIDAT",
        objetId: candidat.id,
        action: "MODIFICATION",
        champ: "salaireAnnuelCentimes",
        nouvelleValeur: "4800000",
      },
    });
    const ligne = async (qui: { id: string; code: string }) =>
      (await lireJournal("CANDIDAT", candidat.id, contexteDUn(qui))).evenements
        .flatMap((evenement) => evenement.changements)
        .find((changement) => changement.champ === "salaireAnnuelCentimes")?.apres;
    expect(await ligne(porteur)).toMatch(/48\s000\s€/u);
    expect(await ligne(voisin)).not.toMatch(/48/);
  });
});

describe("le RH+ reprend le salaire de la Propal", () => {
  it("si la rémunération est vide, jamais par-dessus", async () => {
    const candidat = await creerCandidatEnBase({ etape: "PROPAL", autorisationTravail: "UE" });
    await db.candidat.update({
      where: { id: candidat.id },
      data: { propositionContrat: "SALARIE", propositionSalaireCentimes: 5_100_000 },
    });
    await joindreDocument(candidat.id, "CONTRAT");
    const signe = attendreReussite(await recrutement.changerEtapeCandidat(candidat.id, { etape: "RH_PLUS" }, contexteDe(null)));
    expect(signe.salaireAnnuelCentimes).toBe(5_100_000);

    const autre = await creerCandidatEnBase({ etape: "PROPAL", autorisationTravail: "UE" });
    await db.candidat.update({
      where: { id: autre.id },
      data: { propositionContrat: "SALARIE", propositionSalaireCentimes: 5_100_000, salaireAnnuelCentimes: 5_300_000 },
    });
    await joindreDocument(autre.id, "CONTRAT");
    const garde = attendreReussite(await recrutement.changerEtapeCandidat(autre.id, { etape: "RH_PLUS" }, contexteDe(null)));
    expect(garde.salaireAnnuelCentimes).toBe(5_300_000);
  });
});
