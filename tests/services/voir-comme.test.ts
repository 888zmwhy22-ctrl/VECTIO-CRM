/**
 * =============================================================================
 *  Le mode « voir comme »
 * =============================================================================
 *  Deux garanties à vérifier, et la seconde est la vraie — plus, depuis le
 *  lot 10·0, la trace : une ligne « Voir comme » au journal général, qui
 *  remplace la table `voir_comme` et son écran.
 *
 *    1. le mode N'ÉCRIT RIEN — c'est l'exigence explicite du lot 8 ;
 *    2. on ne regarde pas plus loin que soi, sans quoi « voir comme » serait
 *       la seule permission à obtenir pour tout lire.
 *
 *  Les contextes sont fabriqués à la main parce que, dans la grille livrée,
 *  seule COSMIC FOUNDER porte la permission : exercer le garde-fou 2 demande
 *  une habilitation intermédiaire, qui n'existe que si on la compose.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { Permission, Portee } from "@/lib/permissions";
import type { Contexte } from "@/lib/services/contexte";
import {
  commencerConsultation,
  lireConsultationEnCours,
  listerObservables,
} from "@/lib/services/voir-comme";
import { creerCompte as creerFicheCompte, modifierCompte } from "@/lib/services/comptes";
import { creerTache } from "@/lib/services/taches";
import { jetonDAccesDe, revoquerConnexion } from "@/lib/services/connexions";
import { listerBesoins } from "@/lib/services/besoins";
import { lireJournal } from "@/lib/services/journal";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCompte,
  creerUtilisateur,
} from "../outils";

/** Le minimum qu'exige le schéma d'une entreprise, comme dans les autres tests. */
const COMPTE_MINIMAL = {
  nom: "Banque Exemple",
  statut: "PROSPECT",
  typeCompte: "CLIENT_FINAL",
};

/** Un contexte dont l'habilitation est composée pour le test. */
function contexteAvec(
  utilisateurId: string,
  permissions: Permission[],
  portee: Portee = "GROUPE",
): Contexte {
  return {
    utilisateurId,
    habilitation: {
      id: "hab_test",
      nom: "Habilitation de test",
      permissions: new Set(permissions),
      portee,
    },
    societes: { codes: [], toutLeGroupe: true },
    entite: "mistral",
    origine: "INTERFACE",
  };
}

/**
 * L'observateur tel que `utilisateur-courant.ts` le passe : sa fiche, et son
 * habilitation — revérifiée à chaque requête contre celle de la personne vue.
 */
function observateurDe(fiche: { id: string; prenom: string; nom: string }, contexte: Contexte) {
  return { ...fiche, habilitation: contexte.habilitation };
}

/** Les lignes « Voir comme » du journal. */
function traces() {
  return db.journalModification.findMany({ where: { action: "VOIR_COMME" } });
}

/**
 * Entre réellement dans le mode, et rend le contexte que l'application
 * fabriquerait ensuite : on passe par `commencerConsultation` PUIS par
 * `lireConsultationEnCours`, c'est-à-dire par le chemin complet, cookie
 * compris (celui-ci ne porte que l'identifiant rendu ici).
 */
async function enModeVoirComme(
  observateur: { id: string; prenom: string; nom: string },
  vuId: string,
  contexteObservateur: Contexte,
): Promise<Contexte> {
  const ouverture = attendreReussite(
    await commencerConsultation(
      { utilisateurId: vuId, motif: "AIDE_UTILISATEUR" },
      contexteObservateur,
    ),
  );

  const consultation = await lireConsultationEnCours(
    ouverture.traceId,
    observateurDe(observateur, contexteObservateur),
  );
  if (!consultation) throw new Error("La consultation devrait être lisible.");

  return {
    utilisateurId: consultation.vu.id,
    habilitation: consultation.vu.habilitation,
    societes: consultation.vu.societes,
    entite: "mistral",
    origine: "INTERFACE",
    observateur: consultation.observateur,
  };
}

describe("entrer dans le mode", () => {
  it("laisse une ligne au journal : qui, sur qui, quand et pourquoi", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const alternant = await creerUtilisateur("ALTERNANT");

    const ouverture = attendreReussite(
      await commencerConsultation(
        { utilisateurId: alternant.id, motif: "VERIFICATION_DROITS" },
        contexteDUn(fondateur),
      ),
    );

    expect(ouverture.vu.id).toBe(alternant.id);

    const trace = await db.journalModification.findUniqueOrThrow({
      where: { id: ouverture.traceId },
    });
    // Sur la fiche REGARDÉE, écrite par qui regarde.
    expect(trace.objet).toBe("UTILISATEUR");
    expect(trace.objetId).toBe(alternant.id);
    expect(trace.auteurId).toBe(fondateur.id);
    expect(trace.action).toBe("VOIR_COMME");
    expect(trace.champ).toBe("motifVoirComme");
    expect(trace.nouvelleValeur).toBe("VERIFICATION_DROITS");
  });

  it("la ligne se lit dans l'historique de la fiche regardée, avec le libellé du motif", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const alternant = await creerUtilisateur("ALTERNANT");

    await commencerConsultation(
      { utilisateurId: alternant.id, motif: "DEMONSTRATION" },
      contexteDUn(fondateur),
    );

    const { evenements } = await lireJournal("UTILISATEUR", alternant.id, contexteDUn(fondateur));
    const voirComme = evenements.find((evenement) => evenement.action === "VOIR_COMME");
    expect(voirComme?.auteur).toContain(fondateur.nom);
    expect(voirComme?.changements[0].apres).toBe("Démonstration");
  });

  it("refuse sans la permission", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const alternant = await creerUtilisateur("ALTERNANT");

    const refus = attendreEchec(
      await commencerConsultation(
        { utilisateurId: alternant.id, motif: "AUTRE" },
        contexteDUn(manager),
      ),
    );

    expect(refus.code).toBe("DROIT");
    expect(await traces()).toHaveLength(0);
  });

  it("exige un motif DE LA LISTE : ni vide, ni texte libre", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const alternant = await creerUtilisateur("ALTERNANT");

    for (const motif of [undefined, "", "Curiosité"]) {
      const refus = attendreEchec(
        await commencerConsultation({ utilisateurId: alternant.id, motif }, contexteDUn(fondateur)),
      );
      expect(refus.code).toBe("VALIDATION");
    }
    expect(await traces()).toHaveLength(0);
  });

  it("refuse de s'observer soi-même", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");

    const refus = attendreEchec(
      await commencerConsultation(
        { utilisateurId: fondateur.id, motif: "AUTRE" },
        contexteDUn(fondateur),
      ),
    );

    expect(refus.code).toBe("ETAT");
  });

  it("refuse une personne qui n'entre pas elle-même dans le CRM", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const partie = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: partie.id }, data: { actif: false } });

    const refus = attendreEchec(
      await commencerConsultation(
        { utilisateurId: partie.id, motif: "VERIFICATION_DROITS" },
        contexteDUn(fondateur),
      ),
    );

    expect(refus.code).toBe("INTROUVABLE");
  });

  it("REFUSE D'EMPRUNTER DES YEUX QUI VOIENT PLUS LOIN QUE LES SIENS", async () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE. Sans ce garde-fou, « voir comme » serait
    // la seule permission à obtenir : il suffirait d'emprunter les yeux du
    // COSMIC FOUNDER pour lire tout le CRM, salaires compris.
    const delegue = await creerUtilisateur("MANAGER");
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const alternant = await creerUtilisateur("ALTERNANT");

    const contexte = contexteAvec(delegue.id, [
      "VOIR_COMME",
      "PROSPECTION_VOIR",
      "RECRUTEMENT_VOIR",
      "PLACEMENT_VOIR",
      "SAISIR_SON_ACTIVITE",
      // Lot 10f : le socle de toutes les habilitations, Alternant compris.
      "POINT_HEBDO_REMPLIR",
      // Lot « Qualité ISO 9001 » : déclarer une réclamation est du socle.
      "QUALITE_DECLARER",
      "PROSPECTION_MODIFIER",
      "RECRUTEMENT_MODIFIER",
    ]);

    const refus = attendreEchec(
      await commencerConsultation(
        { utilisateurId: fondateur.id, motif: "AIDE_UTILISATEUR" },
        contexte,
      ),
    );
    expect(refus.code).toBe("DROIT");

    // La même personne peut observer quelqu'un de moins doté qu'elle.
    const permise = attendreReussite(
      await commencerConsultation(
        { utilisateurId: alternant.id, motif: "AIDE_UTILISATEUR" },
        contexte,
      ),
    );
    expect(permise.vu.id).toBe(alternant.id);
  });

  it("refuse une portée plus large que la sienne, à permissions égales", async () => {
    // La portée n'est pas un pouvoir de plus : c'est l'étendue de tous les
    // autres. L'oublier rouvrirait par la fenêtre ce que le test précédent
    // ferme à la porte.
    const delegue = await creerUtilisateur("MANAGER");
    const directeur = await creerUtilisateur("DIRECTEUR");

    const contexte = contexteAvec(
      delegue.id,
      // Toutes les permissions du Directeur, mais la portée d'une équipe.
      [
        "VOIR_COMME",
        "PROSPECTION_VOIR",
        "PROSPECTION_MODIFIER",
        "PROSPECTION_IMPORTER",
        "RECRUTEMENT_VOIR",
        "RECRUTEMENT_MODIFIER",
        "RECRUTEMENT_IMPORTER",
        "PLACEMENT_VOIR",
        "PLACEMENT_MODIFIER",
        "PLACEMENT_SAISIR_TJM_VENDU",
        "SAISIR_SON_ACTIVITE",
        "FINANCE_VOIR_COUTS",
        "FINANCE_MODIFIER_COUTS",
        "FINANCE_EXPLORER",
        "FINANCE_RAPPROCHER",
        "FINANCE_SYNCHRONISER",
        "REPARTIR_SES_COMPTES",
        "EXPORTER_DONNEES",
        "JOURNAL_COMPLET",
        "GERER_ORGANIGRAMME",
      ],
      "EQUIPE",
    );

    const refus = attendreEchec(
      await commencerConsultation(
        { utilisateurId: directeur.id, motif: "AIDE_UTILISATEUR" },
        contexte,
      ),
    );

    expect(refus.code).toBe("DROIT");
  });

  it("chaque entrée laisse sa ligne : rien ne s'efface ni ne se fusionne", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const premier = await creerUtilisateur("ALTERNANT");
    const second = await creerUtilisateur("RECRUTEUR");

    await commencerConsultation(
      { utilisateurId: premier.id, motif: "AIDE_UTILISATEUR" },
      contexteDUn(fondateur),
    );
    await commencerConsultation(
      { utilisateurId: second.id, motif: "DEMONSTRATION" },
      contexteDUn(fondateur),
    );

    const lignes = await traces();
    expect(lignes.map((ligne) => ligne.objetId).sort()).toEqual([premier.id, second.id].sort());
    expect(lignes.every((ligne) => ligne.auteurId === fondateur.id)).toBe(true);
  });
});

describe("le mode n'écrit rien", () => {
  it("refuse de créer, de modifier et de saisir, pendant toute la consultation", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    // La personne regardée porte, elle, tous les droits d'écriture : si le
    // refus venait de SON habilitation et non du mode, ce test passerait pour
    // la mauvaise raison.
    const vu = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await creerCompte();

    const contexte = await enModeVoirComme(fondateur, vu.id, contexteDUn(fondateur));

    const creation = attendreEchec(
      await creerFicheCompte({ ...COMPTE_MINIMAL, nom: "Entreprise Fantôme" }, contexte),
    );
    expect(creation.code).toBe("DROIT");
    expect(creation.message).toContain("voir comme");

    const modification = attendreEchec(
      await modifierCompte(
        compte.id,
        { ...COMPTE_MINIMAL, nom: "Renommée en douce" },
        contexte,
      ),
    );
    expect(modification.code).toBe("DROIT");

    const tache = attendreEchec(
      await creerTache({ titre: "Rappeler le client", echeanceLe: "2026-12-01" }, contexte),
    );
    expect(tache.code).toBe("DROIT");

    // Et rien n'a bougé en base : le refus n'est pas qu'un message.
    expect(await db.compte.count()).toBe(1);
    expect(await db.tache.count()).toBe(0);
    expect(
      (await db.compte.findUniqueOrThrow({ where: { id: compte.id } })).nom,
    ).toBe(compte.nom);
  });

  it("refuse aussi les droits qui ne portent sur aucune fiche", async () => {
    // `exigerPermission` est l'autre porte d'une écriture de service
    // (synchroniser, rapprocher) : la garder aussi est ce qui rend la garantie
    // mécanique plutôt qu'attentive.
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerUtilisateur("COSMIC_FOUNDER");

    const contexte = await enModeVoirComme(fondateur, vu.id, contexteDUn(fondateur));

    const refus = attendreEchec(await revoquerConnexion(contexte));
    expect(refus.code).toBe("DROIT");
  });

  it("n'ouvre pas la messagerie de la personne observée", async () => {
    // LE REFUS LE PLUS IMPORTANT DU MODE, et ce n'est pas une écriture : avec
    // le jeton Microsoft de l'autre, on lirait ses emails et ses réunions, là
    // où le CRM ne doit voir que ce qu'elle a elle-même remonté (règle 25).
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerUtilisateur("COSMIC_FOUNDER");

    const contexte = await enModeVoirComme(fondateur, vu.id, contexteDUn(fondateur));

    const refus = attendreEchec(await jetonDAccesDe(contexte));
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain("messagerie");
  });

  it("laisse LIRE, et AVEC LE PÉRIMÈTRE DE L'AUTRE : c'est tout l'intérêt", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    // Portée « son équipe » : ce que cette personne voit, et elle seule.
    const vu = await creerUtilisateur("MANAGER");
    const compte = await creerCompte();
    await creerBesoinEnBase({ compteId: compte.id, proprietaireId: vu.id });
    await creerBesoinEnBase({ compteId: compte.id, proprietaireId: fondateur.id });

    const contexte = await enModeVoirComme(fondateur, vu.id, contexteDUn(fondateur));

    // Le mode ne ferme que l'écriture : la lecture passe, et elle passe par le
    // périmètre de la personne REGARDÉE — un besoin porté par l'observateur
    // lui-même n'apparaît donc pas. Si le contexte restait celui de
    // l'observateur, ce test verrait deux besoins, et le mode ne servirait
    // à rien : on regarderait ses propres écrans sous un autre nom.
    const besoins = await listerBesoins({ portee: "mistral" }, contexte);
    expect(besoins).toHaveLength(1);
    expect(besoins[0].proprietaireId).toBe(vu.id);
  });
});

describe("en sortir, et la relire", () => {
  it("une ligne de journal qui n'est pas une entrée « voir comme » n'ouvre rien", async () => {
    // Le cookie désigne une ligne du journal : n'importe quelle autre ligne
    // écrite par la même personne ne doit pas faire l'affaire.
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerUtilisateur("ALTERNANT");
    const autreLigne = await db.journalModification.create({
      data: {
        evenementId: "evt_test",
        objet: "UTILISATEUR",
        objetId: vu.id,
        action: "MODIFICATION",
        auteurId: fondateur.id,
      },
    });

    expect(
      await lireConsultationEnCours(autreLigne.id, observateurDe(fondateur, contexteDUn(fondateur))),
    ).toBeNull();
  });

  it("une consultation ne vaut que pour celui qui l'a ouverte", async () => {
    // Un cookie recopié d'un navigateur à l'autre ne donne donc rien.
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const autre = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerUtilisateur("ALTERNANT");

    const ouverture = attendreReussite(
      await commencerConsultation(
        { utilisateurId: vu.id, motif: "AIDE_UTILISATEUR" },
        contexteDUn(fondateur),
      ),
    );

    expect(
      await lireConsultationEnCours(ouverture.traceId, observateurDe(autre, contexteDUn(autre))),
    ).toBeNull();
    expect(
      await lireConsultationEnCours(
        "identifiant-inventé",
        observateurDe(fondateur, contexteDUn(fondateur)),
      ),
    ).toBeNull();
  });

  it("cesse de valoir dès que la personne observée perd son accès", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerUtilisateur("MANAGER");

    const ouverture = attendreReussite(
      await commencerConsultation(
        { utilisateurId: vu.id, motif: "AIDE_UTILISATEUR" },
        contexteDUn(fondateur),
      ),
    );
    await db.utilisateur.update({ where: { id: vu.id }, data: { actif: false } });

    // Tout est revérifié à CHAQUE requête, et non une fois à l'entrée :
    // désactiver quelqu'un coupe aussi les yeux qu'on avait empruntés.
    expect(
      await lireConsultationEnCours(ouverture.traceId, observateurDe(fondateur, contexteDUn(fondateur))),
    ).toBeNull();
  });

  it("cesse de valoir dès que l'observateur ne voit plus aussi loin", async () => {
    // L'habilitation de qui regarde a pu être réduite depuis l'entrée : la
    // vérification de l'entrée est REFAITE à chaque requête.
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerUtilisateur("DIRECTEUR");

    const ouverture = attendreReussite(
      await commencerConsultation(
        { utilisateurId: vu.id, motif: "AIDE_UTILISATEUR" },
        contexteDUn(fondateur),
      ),
    );

    const reduit = contexteAvec(fondateur.id, ["VOIR_COMME"], "SOI");
    expect(await lireConsultationEnCours(ouverture.traceId, observateurDe(fondateur, reduit))).toBeNull();
  });
});

describe("qui l'on peut observer", () => {
  it("ne propose à observer que ce que le service accepterait", async () => {
    const delegue = await creerUtilisateur("MANAGER");
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const alternant = await creerUtilisateur("ALTERNANT");
    const sansAcces = await creerUtilisateur("RECRUTEUR");
    await db.utilisateur.update({
      where: { id: sansAcces.id },
      data: { habilitationId: null },
    });

    const observables = attendreReussite(
      await listerObservables(
        contexteAvec(delegue.id, [
          "VOIR_COMME",
          "PROSPECTION_VOIR",
          "RECRUTEMENT_VOIR",
          "PLACEMENT_VOIR",
          "SAISIR_SON_ACTIVITE",
          "POINT_HEBDO_REMPLIR",
          "QUALITE_DECLARER",
          "PROSPECTION_MODIFIER",
          "RECRUTEMENT_MODIFIER",
        ]),
      ),
    );

    const identifiants = observables.map((personne) => personne.id);
    expect(identifiants).toContain(alternant.id);
    // Ni soi-même, ni plus doté que soi, ni une fiche sans habilitation.
    expect(identifiants).not.toContain(delegue.id);
    expect(identifiants).not.toContain(fondateur.id);
    expect(identifiants).not.toContain(sansAcces.id);
  });

  it("refuse la liste à qui n'a pas la permission d'observer", async () => {
    const manager = await creerUtilisateur("MANAGER");

    expect(attendreEchec(await listerObservables(contexteDe(manager.id, contexteDUn(manager)))).code).toBe(
      "DROIT",
    );
  });
});
