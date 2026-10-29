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
import { vuePilotageAutorisee } from "@/lib/services/droits";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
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
    const [moi, collegue] = await Promise.all([creerUtilisateur("MANAGER"), creerUtilisateur()]);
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
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const contexteMoi = contexteDe(moi.id, { ...contexteDuCode("MANAGER") });

    const mienne = attendreReussite(await comptes.creerCompte(compteMinimal, contexteMoi));
    const sienne = attendreReussite(
      await comptes.creerCompte(
        { ...compteMinimal, nom: "Autre Entreprise", proprietaireId: collegue.id },
        contexteDe(collegue.id, { ...contexteDuCode("MANAGER") }),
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
    const responsable = await creerUtilisateur("RESPONSABLE");
    const commercial = await creerUtilisateur("MANAGER", { responsableId: responsable.id });
    const sienne = attendreReussite(
      await comptes.creerCompte(compteMinimal, contexteDe(commercial.id, { ...contexteDuCode("MANAGER") })),
    );

    attendreReussite(
      await comptes.modifierCompte(
        sienne.id,
        { ...compteMinimal, nom: "Reprise par le responsable" },
        contexteDe(responsable.id, { ...contexteDuCode("RESPONSABLE") }),
      ),
    );
  });

  it("un responsable ne modifie pas la fiche d'une autre équipe", async () => {
    const [responsable, ailleurs] = await Promise.all([
      creerUtilisateur("RESPONSABLE"),
      creerUtilisateur("MANAGER"),
    ]);
    const sienne = attendreReussite(
      await comptes.creerCompte(compteMinimal, contexteDe(ailleurs.id, { ...contexteDuCode("MANAGER") })),
    );

    const refus = attendreEchec(
      await comptes.modifierCompte(
        sienne.id,
        { ...compteMinimal, nom: "Reprise indue" },
        contexteDe(responsable.id, { ...contexteDuCode("RESPONSABLE") }),
      ),
    );
    expect(refus.message).toContain("périmètre");
  });

  it("un commercial ne peut pas archiver la fiche d'un collègue", async () => {
    const [moi, collegue] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const sienne = attendreReussite(
      await comptes.creerCompte(compteMinimal, contexteDe(collegue.id, { ...contexteDuCode("MANAGER") })),
    );

    attendreEchec(
      await comptes.archiverCompte(sienne.id, contexteDe(moi.id, { ...contexteDuCode("MANAGER") })),
    );
  });
});

describe("l'accueil mène chacun là où il agit", () => {
  // Principe 4 de la vision. DEPUIS LE LOT 8, C'EST UN RÉGLAGE et non une
  // règle de code : « le recruteur arrive sur le pipeline » était vrai
  // jusqu'au jour où quelqu'un a voulu un recruteur qui démarre sur ses
  // tâches, et il fallait alors livrer une version. Ce test vérifie donc la
  // GRILLE LIVRÉE, qui est un point de départ modifiable à l'écran.
  const accueilDe = (code: string) =>
    HABILITATIONS_INITIALES.find((habilitation) => habilitation.code === code)?.accueil;

  it("envoie l'ingénieur d'affaires et l'alternant sur leur écran du jour", () => {
    expect(accueilDe("MANAGER")).toBe("jour");
    expect(accueilDe("ALTERNANT")).toBe("jour");
  });

  it("envoie le recruteur sur son pipeline", () => {
    expect(accueilDe("RECRUTEUR")).toBe("pipeline");
  });

  it("envoie la hiérarchie sur le tableau de bord", () => {
    for (const code of ["RESPONSABLE", "DIRECTEUR", "FOUNDER", "COSMIC_FOUNDER"]) {
      expect(accueilDe(code)).toBe("pilotage");
    }
  });
});

describe("rôles sans écriture", () => {
  it("l'alternant saisit, mais ne place ni ne chiffre", async () => {
    // CE QUI A CHANGÉ AU LOT 8 : il n'y a plus d'habilitation en lecture
    // seule. Une personne qui consulte sans jamais rien consigner n'existait
    // que pour la fonction support, supprimée ; l'alternant, lui, prospecte
    // et saisit — c'est ce qu'on attend de lui.
    const alternant = await creerUtilisateur("ALTERNANT");
    const contexte = contexteDe(alternant.id, { ...contexteDuCode("ALTERNANT") });
    const compte = await creerCompte();

    attendreReussite(await comptes.creerCompte(compteMinimal, contexte));

    // En revanche, aucun tarif et aucun coût : ce sont des permissions à
    // part, et son habilitation ne les porte pas.
    expect(contexte.habilitation.permissions.has("PLACEMENT_SAISIR_TJM_VENDU")).toBe(false);
    expect(contexte.habilitation.permissions.has("FINANCE_VOIR_COUTS")).toBe(false);
  });

  it("un recruteur ne prospecte pas : ni entreprise, ni contact, ni besoin", async () => {
    // LE DÉCOUPAGE DU LOT 8 est par DOMAINE : « prospection » tient les
    // comptes, les contacts ET les besoins, parce qu'on ne qualifie pas un
    // besoin sans parler au client. Le recruteur, lui, travaille le vivier.
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDe(recruteur.id, { ...contexteDuCode("RECRUTEUR") });
    const compte = await creerCompte();

    attendreEchec(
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
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const sienne = attendreReussite(
      await listes.creerListe(
        { nom: "Salon Big Data", couleur: "#1E5EFF" },
        contexteDe(collegue.id, { ...contexteDuCode("MANAGER") }),
      ),
    );
    const contexteMoi = contexteDe(moi.id, { ...contexteDuCode("MANAGER") });

    attendreEchec(await listes.modifierListe(sienne.id, { nom: "Détournée" }, contexteMoi));
    attendreEchec(await listes.supprimerListe(sienne.id, contexteMoi));
  });
});

describe("administration des utilisateurs", () => {
  it("seul un ADMIN liste et modifie les utilisateurs", async () => {
    const [admin, manager] = await Promise.all([
      creerUtilisateur("COSMIC_FOUNDER"),
      creerUtilisateur("RESPONSABLE"),
    ]);

    attendreReussite(await utilisateurs.listerUtilisateurs(contexteDe(admin.id)));
    attendreEchec(
      await utilisateurs.listerUtilisateurs(contexteDe(manager.id, { ...contexteDuCode("RESPONSABLE") })),
    );

    attendreReussite(
      await utilisateurs.modifierUtilisateur(
        manager.id,
        { prenom: "Alex", nom: "Martin", role: "RECRUTEUR", actif: true },
        contexteDe(admin.id),
      ),
    );
  });

  it("un changement d'habilitation est journalisé", async () => {
    const [admin, cible] = await Promise.all([
      creerUtilisateur("COSMIC_FOUNDER"),
      creerUtilisateur("MANAGER"),
    ]);
    const responsable = await db.habilitation.findUniqueOrThrow({
      where: { code: "RESPONSABLE" },
    });

    attendreReussite(
      await utilisateurs.modifierUtilisateur(
        cible.id,
        {
          prenom: cible.prenom,
          nom: cible.nom,
          habilitationId: responsable.id,
          actif: true,
        },
        contexteDe(admin.id),
      ),
    );

    // LE CHAMP LE PLUS SENSIBLE DU CRM : il décide de ce que la personne peut
    // faire. Le journal nomme les deux habilitations, et son auteur.
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "UTILISATEUR", objetId: cible.id, champ: "habilitationId" },
    });
    expect(ligne.auteurId).toBe(admin.id);
    expect(ligne.nouvelleValeur).toBe(responsable.id);
  });

  it("on ne se retire pas ses propres droits, et il reste toujours un ADMIN", async () => {
    const seul = await creerUtilisateur("COSMIC_FOUNDER");
    const autre = await creerUtilisateur("COSMIC_FOUNDER");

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
  // CE QUI A CHANGÉ AU LOT 8 : la vue par défaut n'est plus déduite d'un rôle
  // écrit dans le code, c'est un RÉGLAGE de l'habilitation — on le change
  // depuis un écran. Ce qui reste du code, et qui est testé ici, c'est la
  // seule règle de sûreté : on ne regarde pas plus loin que sa portée.
  it("chaque habilitation livrée propose la vue de son niveau", () => {
    const vueDe = (code: string) =>
      HABILITATIONS_INITIALES.find((habilitation) => habilitation.code === code)?.vuePilotage;

    expect(vueDe("DIRECTEUR")).toBe("direction");
    expect(vueDe("RESPONSABLE")).toBe("equipe");
    expect(vueDe("MANAGER")).toBe("affaires");
    expect(vueDe("RECRUTEUR")).toBe("affaires");
  });

  it("ramène « Direction » à ce que la portée permet", () => {
    // Retirer l'option du sélecteur ne suffit pas : l'adresse se tape, et un
    // lien se partage. Les chiffres restaient justes — le périmètre fait son
    // travail — mais l'écran annonçait la comparaison des agences à quelqu'un
    // qui ne voyait que son propre portefeuille.
    const vue = (code: string) =>
      vuePilotageAutorisee("direction", contexteDe(null, contexteDuCode(code)));

    expect(vue("DIRECTEUR")).toBe("direction");
    // PLUS STRICTE QU'AU LOT 5 : un responsable d'agence y avait accès, et le
    // titre « Direction » au-dessus de son seul périmètre promettait le
    // groupe. Comparer les agences suppose de les voir toutes.
    expect(vue("RESPONSABLE")).toBe("affaires");
    expect(vue("ALTERNANT")).toBe("affaires");
  });

  it("laisse passer les deux autres vues pour tout le monde", () => {
    // Elles se bornent au périmètre de qui regarde : un ingénieur d'affaires
    // qui ouvre « Mon équipe » voit la sienne, c'est-à-dire lui seul.
    for (const code of ["DIRECTEUR", "RESPONSABLE", "MANAGER", "RECRUTEUR", "ALTERNANT"]) {
      const contexte = contexteDe(null, contexteDuCode(code));
      expect(vuePilotageAutorisee("affaires", contexte)).toBe("affaires");
      expect(vuePilotageAutorisee("equipe", contexte)).toBe("equipe");
    }
  });
});
