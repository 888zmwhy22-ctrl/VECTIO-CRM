/**
 * La fiche mission réorganisée (10/12/2026) nomme l'INTERLOCUTEUR CLIENT : le
 * demandeur du besoin d'origine. Il se lit comme sa fiche (règle 17) : hors
 * de vue, la fiche montre le compte sans nommer la personne — et la réponse
 * du service (donc l'API) ne le nomme nulle part.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { lireFicheMission } from "@/lib/services/missions";
import {
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

async function missionAvecDemandeur(porteurDuContactId: string | null, porteurMissionId: string) {
  const compte = await creerCompte(`Client ${Math.random()}`);
  await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: porteurDuContactId ?? porteurMissionId } });
  const contact = await creerContact({
    prenom: "Sarah",
    nom: "Benali",
    intitulePoste: "Directrice Data",
    compteId: compte.id,
    proprietaireId: porteurDuContactId ?? porteurMissionId,
  });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurMissionId });
  await db.besoin.update({ where: { id: besoin.id }, data: { contactId: contact.id } });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteurMissionId });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteurMissionId,
    statut: "EN_COURS",
  });
  await db.mission.update({ where: { id: mission.id }, data: { contactId: contact.id } });
  return { mission, contact };
}

describe("fiche mission : l'interlocuteur client", () => {
  it("nomme le demandeur du besoin, avec sa fonction, à qui voit sa fiche", async () => {
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    const { mission, contact } = await missionAvecDemandeur(null, porteur.id);

    const fiche = attendreReussite(await lireFicheMission(mission.id, contexteDUn(porteur)));

    expect(fiche.interlocuteur).toEqual({
      visible: true,
      id: contact.id,
      prenom: "Sarah",
      nom: "Benali",
      intitulePoste: "Directrice Data",
    });
  });

  it("hors de vue : la fiche dit qu'il existe, sans le nommer, et la réponse ne le nomme nulle part", async () => {
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Chloé" });
    const { mission } = await missionAvecDemandeur(collegue.id, porteur.id);

    const fiche = attendreReussite(await lireFicheMission(mission.id, contexteDUn(porteur)));

    expect(fiche.interlocuteur).toEqual({ visible: false });
    expect(fiche.contact).toBeNull();
    expect(JSON.stringify(fiche)).not.toContain("Benali");
  });

  it("sans demandeur ni contact : aucun interlocuteur", async () => {
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    const compte = await creerCompte(`Client ${Math.random()}`);
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id });
    const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: porteur.id, statut: "EN_COURS" });

    const fiche = attendreReussite(await lireFicheMission(mission.id, contexteDUn(porteur)));
    expect(fiche.interlocuteur).toBeNull();
  });
});
