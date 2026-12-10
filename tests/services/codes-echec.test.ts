/**
 * =============================================================================
 *  Nature des refus — le `code` d'un échec de service
 * =============================================================================
 *  L'interface n'a besoin que du message : elle l'affiche, et c'est tout.
 *  L'API du lot 6, elle, doit répondre 403 à un refus de droit et 404 à une
 *  fiche disparue. Sans ce code, elle devrait deviner d'après le texte du
 *  message — et se casserait au premier mot reformulé.
 *
 *  Ces tests passent donc par les SERVICES, comme `droits.test.ts` : ils
 *  vérifient que le code est posé là où les refus naissent vraiment, pas que
 *  les fabriques de `contexte.ts` savent construire un objet.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import * as besoins from "@/lib/services/besoins";
import * as comptes from "@/lib/services/comptes";
import * as contacts from "@/lib/services/contacts";
import * as missions from "@/lib/services/missions";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const compteMinimal = { nom: "Banque Exemple", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" };
const contactMinimal = {
  prenom: "Léa",
  nom: "Fontaine",
  statut: "A_CONTACTER",
  source: "SAISIE_MANUELLE",
};

/**
 * Les entrées de ces tests sont COMPLÈTES, pas minimales, et c'est le sujet :
 * un service valide avant de lire la base. Une entrée incomplète donnerait
 * VALIDATION et masquerait le refus que l'on cherche à vérifier.
 */
function besoinMinimal(compteId: string) {
  return { titre: "2 Data Engineers senior", compteId, statut: "OUVERT", priorite: "NORMALE" };
}

describe("chaque refus dit de quelle nature il est", () => {
  it("une saisie invalide : VALIDATION, avec le détail par champ", async () => {
    const refus = attendreEchec(
      await comptes.creerCompte({ nom: "" }, contexteDe(null)),
    );

    expect(refus.code).toBe("VALIDATION");
    expect(refus.erreurs?.nom).toBeDefined();
  });

  it("un rôle qui ne permet pas l'action : DROIT", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");

    // Un recruteur n'a pas l'objet COMPTE dans ses pouvoirs.
    const refus = attendreEchec(
      await comptes.creerCompte(compteMinimal, contexteDe(recruteur.id, { ...contexteDuCode("RECRUTEUR") })),
    );

    expect(refus.code).toBe("DROIT");
  });

  it("une fiche hors du périmètre : PERIMETRE, en écriture comme en lecture", async () => {
    const [moi, autreEquipe] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({
      compteId: compte.id,
      proprietaireId: autreEquipe.id,
    });
    const contexte = contexteDe(moi.id, { ...contexteDuCode("MANAGER") });

    const refusLecture = attendreEchec(await besoins.lireBesoin(besoin.id, contexte));
    const refusEcriture = attendreEchec(
      await besoins.changerStatutBesoin(besoin.id, { statut: "PERDU", motifCloture: "PRIX" }, contexte),
    );

    expect(refusLecture.code).toBe("PERIMETRE");
    expect(refusEcriture.code).toBe("PERIMETRE");
  });

  it("une fiche qui n'existe pas : INTROUVABLE", async () => {
    const refus = attendreEchec(
      await contacts.modifierContact("identifiant-inconnu", contactMinimal, contexteDe(null)),
    );

    expect(refus.code).toBe("INTROUVABLE");
  });

  it("une fiche archivée : ETAT, en modification comme en rattachement", async () => {
    const administrateur = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDe(administrateur.id);
    const compte = attendreReussite(await comptes.creerCompte(compteMinimal, contexte));
    attendreReussite(await comptes.archiverCompte(compte.id, contexte));

    const refusModification = attendreEchec(
      await comptes.modifierCompte(compte.id, { ...compteMinimal, nom: "Autre nom" }, contexte),
    );
    // Rien de nouveau ne se rattache à une fiche archivée (règle 8).
    const refusRattachement = attendreEchec(
      await besoins.creerBesoin(besoinMinimal(compte.id), contexte),
    );

    expect(refusModification.code).toBe("ETAT");
    expect(refusRattachement.code).toBe("ETAT");
  });

  it("une règle métier non respectée : aucun code, et c'est le défaut voulu", async () => {
    const administrateur = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id, statut: "R_PLUS" });
    const candidat = await creerCandidatEnBase();
    const mission = await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: administrateur.id,
      statut: "A_DEMARRER",
    });

    // Pas de D+ sans contrat signé : c'est une condition métier, pas un droit
    // ni une saisie fautive (règle 63 : elle reste bloquante).
    const refus = attendreEchec(
      await missions.demarrerMission(mission.id, { demarrageReelLe: "2026-11-02" }, contexteDe(administrateur.id)),
    );

    expect(refus.code).toBeUndefined();
    expect(refus.message.length).toBeGreaterThan(0);
  });
});
