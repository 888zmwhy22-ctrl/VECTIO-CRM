/**
 * =============================================================================
 *  Droits — ce que chaque rôle peut faire
 * =============================================================================
 *  Ces tests passent par les SERVICES, pas par la fonction `peut` : c'est le
 *  service qui doit refuser, puisque c'est lui que l'API et l'assistant IA
 *  appelleront au lot 6. Vérifier la matrice sans vérifier son branchement
 *  laisserait passer exactement l'erreur qu'on craint.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as comptes from "@/lib/services/comptes";
import * as contacts from "@/lib/services/contacts";
import * as besoins from "@/lib/services/besoins";
import * as listes from "@/lib/services/listes";
import * as utilisateurs from "@/lib/services/utilisateurs";
import {
  accueilDuRole,
  vuePilotageAutorisee,
  vuePilotageParDefaut,
} from "@/lib/services/droits";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  creerCompte,
  creerUtilisateur,
} from "../outils";

const compteMinimal = { nom: "Banque Exemple", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" };

describe("lecture des objets PARTAGÉS : personne n'est cloisonné", () => {
  // Comptes, contacts et candidats restent lisibles par tous, même après le
  // cloisonnement du lot 5 : sans cela, le dédoublonnage et l'alerte
  // « déjà contacté par un collègue » ne pourraient plus rien signaler
  // (principe 6 de la vision). Le cloisonnement des besoins, des
  // positionnements et des missions est testé dans `perimetre.test.ts`.
  it("un commercial voit les fiches d'un collègue", async () => {
    const [moi, collegue] = await Promise.all([creerUtilisateur("COMMERCIAL"), creerUtilisateur()]);
    const compte = attendreReussite(
      await comptes.creerCompte(
        { ...compteMinimal, proprietaireId: collegue.id },
        contexteDe(collegue.id),
      ),
    );

    // La lecture n'est pas filtrée par propriétaire : c'est ce qui permet au
    // dédoublonnage de signaler « déjà contacté par un collègue ».
    const vu = await db.compte.findUnique({ where: { id: compte.id } });
    expect(vu?.id).toBe(compte.id);
    expect(moi.id).not.toBe(collegue.id);
  });
});

describe("écriture : chacun sur ses fiches", () => {
  it("un commercial modifie sa fiche, pas celle d'un collègue", async () => {
    const [moi, collegue] = await Promise.all([
      creerUtilisateur("COMMERCIAL"),
      creerUtilisateur("COMMERCIAL"),
    ]);
    const contexteMoi = contexteDe(moi.id, { role: "COMMERCIAL" });

    const mienne = attendreReussite(await comptes.creerCompte(compteMinimal, contexteMoi));
    const sienne = attendreReussite(
      await comptes.creerCompte(
        { ...compteMinimal, nom: "Autre Entreprise", proprietaireId: collegue.id },
        contexteDe(collegue.id, { role: "COMMERCIAL" }),
      ),
    );

    attendreReussite(
      await comptes.modifierCompte(mienne.id, { ...compteMinimal, nom: "Renommée" }, contexteMoi),
    );
    const refus = attendreEchec(
      await comptes.modifierCompte(
        sienne.id,
        { ...compteMinimal, nom: "Détournée" },
        contexteMoi,
      ),
    );
    expect(refus.message).toContain("n'est pas dans votre périmètre");
  });

  // CE QUI A CHANGÉ AU LOT 5 : un responsable d'agence écrivait partout ; il
  // écrit maintenant dans son périmètre — son équipe, pas le groupe. Le détail
  // du calcul du périmètre est testé dans `perimetre.test.ts` ; ici, on
  // vérifie seulement que les droits en tiennent compte.
  it("un responsable modifie la fiche de quelqu'un de son équipe", async () => {
    const responsable = await creerUtilisateur("MANAGER");
    const commercial = await creerUtilisateur("COMMERCIAL", { responsableId: responsable.id });
    const sienne = attendreReussite(
      await comptes.creerCompte(compteMinimal, contexteDe(commercial.id, { role: "COMMERCIAL" })),
    );

    attendreReussite(
      await comptes.modifierCompte(
        sienne.id,
        { ...compteMinimal, nom: "Reprise par le responsable" },
        contexteDe(responsable.id, { role: "MANAGER" }),
      ),
    );
  });

  it("un responsable ne modifie pas la fiche d'une autre équipe", async () => {
    const [responsable, ailleurs] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("COMMERCIAL"),
    ]);
    const sienne = attendreReussite(
      await comptes.creerCompte(compteMinimal, contexteDe(ailleurs.id, { role: "COMMERCIAL" })),
    );

    const refus = attendreEchec(
      await comptes.modifierCompte(
        sienne.id,
        { ...compteMinimal, nom: "Reprise indue" },
        contexteDe(responsable.id, { role: "MANAGER" }),
      ),
    );
    expect(refus.message).toContain("périmètre");
  });

  it("un commercial ne peut pas archiver la fiche d'un collègue", async () => {
    const [moi, collegue] = await Promise.all([
      creerUtilisateur("COMMERCIAL"),
      creerUtilisateur("COMMERCIAL"),
    ]);
    const sienne = attendreReussite(
      await comptes.creerCompte(compteMinimal, contexteDe(collegue.id, { role: "COMMERCIAL" })),
    );

    attendreEchec(
      await comptes.archiverCompte(sienne.id, contexteDe(moi.id, { role: "COMMERCIAL" })),
    );
  });
});

describe("l'accueil mène chacun là où il agit", () => {
  // Principe 4 de la vision. La règle vit dans `droits.ts` et nulle part
  // ailleurs : l'accueil s'en sert pour orienter, le pilotage pour choisir sa
  // vue par défaut. Deux listes de rôles finiraient par diverger, et
  // quelqu'un arriverait sur un écran vide.
  it("envoie l'ingénieur d'affaires et le recruteur sur leur écran du jour", () => {
    expect(accueilDuRole("COMMERCIAL")).toBe("jour");
    expect(accueilDuRole("RECRUTEUR")).toBe("jour");
  });

  it("envoie la hiérarchie et le support sur le pilotage", () => {
    for (const role of ["MANAGER", "DIRECTION", "ADMIN", "SUPPORT"] as const) {
      expect(accueilDuRole(role)).toBe("pilotage");
    }
  });

  it("choisit la vue de pilotage qui correspond au rôle", () => {
    expect(vuePilotageParDefaut("COMMERCIAL")).toBe("affaires");
    expect(vuePilotageParDefaut("MANAGER")).toBe("equipe");
    expect(vuePilotageParDefaut("DIRECTION")).toBe("direction");
    expect(vuePilotageParDefaut("SUPPORT")).toBe("direction");
  });

  it("sans rôle connu, on ne montre que ses propres affaires", () => {
    // En cas de doute, le moins doté : un rôle inconnu ne doit pas ouvrir la
    // vue du groupe.
    expect(accueilDuRole(undefined)).toBe("jour");
    expect(vuePilotageParDefaut("INCONNU")).toBe("affaires");
  });
});

describe("rôles sans écriture", () => {
  it("la fonction support ne crée rien, et ne modifie rien", async () => {
    const support = await creerUtilisateur("SUPPORT");
    const contexte = contexteDe(support.id, { role: "SUPPORT" });
    const compte = await creerCompte();

    const refus = attendreEchec(await comptes.creerCompte(compteMinimal, contexte));
    expect(refus.message).toContain("Fonction support");

    attendreEchec(
      await contacts.creerContact(
        { prenom: "Léa", nom: "Fontaine", statut: "A_CONTACTER", source: "SAISIE_MANUELLE" },
        contexte,
      ),
    );
    attendreEchec(await comptes.archiverCompte(compte.id, contexte));
  });

  it("un recruteur crée un besoin mais pas une entreprise", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDe(recruteur.id, { role: "RECRUTEUR" });
    const compte = await creerCompte();

    attendreReussite(
      await besoins.creerBesoin(
        { titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" },
        contexte,
      ),
    );
    attendreEchec(await comptes.creerCompte(compteMinimal, contexte));
    attendreEchec(
      await contacts.creerContact(
        { prenom: "Léa", nom: "Fontaine", statut: "A_CONTACTER", source: "SAISIE_MANUELLE" },
        contexte,
      ),
    );
  });

  it("une liste ne se modifie ni ne se supprime par un autre commercial", async () => {
    const [moi, collegue] = await Promise.all([
      creerUtilisateur("COMMERCIAL"),
      creerUtilisateur("COMMERCIAL"),
    ]);
    const sienne = attendreReussite(
      await listes.creerListe(
        { nom: "Salon Big Data", couleur: "#1E5EFF" },
        contexteDe(collegue.id, { role: "COMMERCIAL" }),
      ),
    );
    const contexteMoi = contexteDe(moi.id, { role: "COMMERCIAL" });

    attendreEchec(await listes.modifierListe(sienne.id, { nom: "Détournée" }, contexteMoi));
    attendreEchec(await listes.supprimerListe(sienne.id, contexteMoi));
  });
});

describe("administration des utilisateurs", () => {
  it("seul un ADMIN liste et modifie les utilisateurs", async () => {
    const [admin, manager] = await Promise.all([
      creerUtilisateur("ADMIN"),
      creerUtilisateur("MANAGER"),
    ]);

    attendreReussite(await utilisateurs.listerUtilisateurs(contexteDe(admin.id)));
    attendreEchec(
      await utilisateurs.listerUtilisateurs(contexteDe(manager.id, { role: "MANAGER" })),
    );

    attendreReussite(
      await utilisateurs.modifierUtilisateur(
        manager.id,
        { prenom: "Alex", nom: "Martin", role: "RECRUTEUR", actif: true },
        contexteDe(admin.id),
      ),
    );
  });

  it("un changement de rôle est journalisé", async () => {
    const [admin, cible] = await Promise.all([
      creerUtilisateur("ADMIN"),
      creerUtilisateur("COMMERCIAL"),
    ]);

    attendreReussite(
      await utilisateurs.modifierUtilisateur(
        cible.id,
        { prenom: cible.prenom, nom: cible.nom, role: "MANAGER", actif: true },
        contexteDe(admin.id),
      ),
    );

    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "UTILISATEUR", objetId: cible.id, champ: "role" },
    });
    expect([ligne.ancienneValeur, ligne.nouvelleValeur, ligne.auteurId]).toEqual([
      "COMMERCIAL",
      "MANAGER",
      admin.id,
    ]);
  });

  it("on ne se retire pas ses propres droits, et il reste toujours un ADMIN", async () => {
    const seul = await creerUtilisateur("ADMIN");
    const autre = await creerUtilisateur("ADMIN");

    // Se dégrader soi-même : refusé, quitte à demander à un collègue.
    attendreEchec(
      await utilisateurs.modifierUtilisateur(
        seul.id,
        { prenom: "Alex", nom: "Martin", role: "COMMERCIAL", actif: true },
        contexteDe(seul.id),
      ),
    );

    // Dégrader le dernier autre administrateur est possible…
    attendreReussite(
      await utilisateurs.modifierUtilisateur(
        autre.id,
        { prenom: "Alex", nom: "Martin", role: "COMMERCIAL", actif: true },
        contexteDe(seul.id),
      ),
    );

    // …mais plus personne ne peut alors retirer le dernier.
    attendreEchec(
      await utilisateurs.modifierUtilisateur(
        seul.id,
        { prenom: "Alex", nom: "Martin", role: "COMMERCIAL", actif: true },
        contexteDe(autre.id),
      ),
    );
  });
});

describe("quelle vue de pilotage s'affiche", () => {
  it("propose par défaut la vue qui correspond au rôle", () => {
    expect(vuePilotageParDefaut("DIRECTION")).toBe("direction");
    expect(vuePilotageParDefaut("SUPPORT")).toBe("direction");
    expect(vuePilotageParDefaut("MANAGER")).toBe("equipe");
    expect(vuePilotageParDefaut("COMMERCIAL")).toBe("affaires");
    expect(vuePilotageParDefaut("RECRUTEUR")).toBe("affaires");
  });

  it("ramène « Direction » à ce que le rôle permet", () => {
    // Retirer l'option du sélecteur ne suffit pas : l'adresse se tape, et un
    // lien se partage. Les chiffres restaient justes — le périmètre fait son
    // travail — mais l'écran annonçait la comparaison des agences à quelqu'un
    // qui ne voyait que son propre portefeuille.
    expect(vuePilotageAutorisee("direction", "DIRECTION")).toBe("direction");
    expect(vuePilotageAutorisee("direction", "MANAGER")).toBe("direction");
    expect(vuePilotageAutorisee("direction", "SUPPORT")).toBe("direction");
    expect(vuePilotageAutorisee("direction", "COMMERCIAL")).toBe("affaires");
    expect(vuePilotageAutorisee("direction", "RECRUTEUR")).toBe("affaires");
  });

  it("laisse passer les deux autres vues pour tout le monde", () => {
    // Elles se bornent au périmètre de qui regarde : un ingénieur d'affaires
    // qui ouvre « Mon équipe » voit la sienne, c'est-à-dire lui seul.
    for (const role of ["DIRECTION", "MANAGER", "COMMERCIAL", "RECRUTEUR", "SUPPORT"] as const) {
      expect(vuePilotageAutorisee("affaires", role)).toBe("affaires");
      expect(vuePilotageAutorisee("equipe", role)).toBe("equipe");
    }
  });
});
