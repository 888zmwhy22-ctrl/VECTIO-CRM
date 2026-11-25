/**
 * =============================================================================
 *  Lot « Intelligence de compte » — IC5 : l'assistant de compte, branché sur
 *  rien
 * =============================================================================
 *  Éteint en recette et en production ; sans adaptateur qui sache répondre,
 *  il refuse et le refus est consigné ; et ce qui partirait ne porte AUCUN
 *  nom de personne ni aucune donnée de candidat ou de consultant.
 * =============================================================================
 */

import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleNom } from "@/lib/dedoublonnage";
import { assisterSurUnCompte } from "@/lib/services/ia";
import type { ServiceIa } from "@/lib/ia/extraction";
import type { DemandeAssistant } from "@/lib/ia/assistant-compte";
import { attendreEchec, attendreReussite, contexteDe, creerUtilisateur } from "../outils";

const ENVIRONNEMENT_INITIAL = process.env.ENVIRONNEMENT;
afterEach(() => {
  if (ENVIRONNEMENT_INITIAL === undefined) delete process.env.ENVIRONNEMENT;
  else process.env.ENVIRONNEMENT = ENVIRONNEMENT_INITIAL;
});

const refus = async () => ({ succes: false as const, message: "non" });

async function compteAvecSesGens() {
  const compte = await db.compte.create({ data: { nom: "Orion Industrie", secteur: "Industrie" } });
  await db.contact.create({
    data: { prenom: "Hélène", nom: "Decideuse", compteId: compte.id, roleInfluence: "DECIDEUR", intitulePoste: "DSI" },
  });
  const candidat = await db.candidat.create({
    data: { prenom: "Bastien", nom: "Candidat", source: "SAISIE_MANUELLE", cleNom: cleNom("Bastien", "Candidat") },
  });
  await db.experienceCandidat.create({
    data: { candidatId: candidat.id, entreprise: "Orion Industrie", compteId: compte.id, interlocuteurNom: "Paul Manager" },
  });
  return compte;
}

describe("l'assistant de compte", () => {
  it("est éteint en recette comme en production", async () => {
    const compte = await compteAvecSesGens();
    process.env.ENVIRONNEMENT = "recette";
    const echec = attendreEchec(await assisterSurUnCompte(compte.id, { question: "RESUME" }, contexteDe(null)));
    expect(echec.code).toBe("INTROUVABLE");
  });

  it("refuse sans adaptateur qui sache répondre, et le refus est consigné", async () => {
    const compte = await compteAvecSesGens();
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const sansAssistant: ServiceIa = {
      fournisseur: "faux",
      modele: "faux",
      extraireDUneReunion: refus,
      actualitesDuCompte: refus,
    };
    attendreEchec(await assisterSurUnCompte(compte.id, { question: "RESUME" }, contexteDe(moi.id), sansAssistant));
    const appel = await db.appelIa.findFirstOrThrow({ where: { objetId: compte.id } });
    expect(appel).toMatchObject({ sujet: "Assistant de compte", succes: false });
  });

  it("n'envoie aucun nom de personne, aucune donnée de candidat", async () => {
    const compte = await compteAvecSesGens();
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const recu: DemandeAssistant[] = [];
    const espion: ServiceIa = {
      fournisseur: "faux",
      modele: "faux",
      extraireDUneReunion: refus,
      actualitesDuCompte: refus,
      async assisterSurUnCompte(demande) {
        recu.push(demande);
        return { succes: true, texte: "Résumé.", jetonsEntree: 10, jetonsSortie: 5 };
      },
    };
    const reponse = attendreReussite(
      await assisterSurUnCompte(compte.id, { question: "SUGGESTIONS" }, contexteDe(moi.id), espion),
    );
    expect(reponse.texte).toBe("Résumé.");
    const envoye = JSON.stringify(recu);
    expect(envoye).toContain("Orion Industrie");
    for (const nom of ["Hélène", "Decideuse", "Bastien", "Candidat", "Paul Manager"]) expect(envoye).not.toContain(nom);
    expect(recu[0].places).toEqual([{ familleDirection: "DSI", roleInfluence: "DECIDEUR", niveau: "IDENTIFIE" }]);
  });
});
