/**
 * =============================================================================
 *  Le départ d'un utilisateur : supprimer, réattribuer, anonymiser
 * =============================================================================
 *  Le défaut le plus coûteux que ce service puisse produire ne se verrait
 *  nulle part : presque toutes les tables désignent un utilisateur en
 *  `onDelete: SetNull`, donc une suppression mal gardée ne serait PAS refusée
 *  par la base — elle effacerait l'auteur de chaque geste, sans un message.
 *  D'où le premier test, qui confronte le contrôle au schéma lui-même.
 * =============================================================================
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  lireDepart,
  organiserDepart,
  REFERENCES_A_UN_UTILISATEUR,
  supprimerUtilisateur,
} from "@/lib/services/depart-utilisateur";
import { anonymiserUtilisateur } from "@/lib/services/rgpd-utilisateurs";
import {
  listerUtilisateurs,
  modifierUtilisateur,
  resoudreUtilisateurConnecte,
} from "@/lib/services/utilisateurs";
import { listerCollaborateursAQuiAttribuer, listerPerimetre } from "@/lib/services/perimetre";
import { lireJournal } from "@/lib/services/journal";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { preparerResolutionResponsable } from "@/lib/import/noyau-import";
import { decoderPrincipal, encoderPrincipal } from "@/lib/principal-client";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerAgenceEnBase,
  creerBesoinEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const nom = (fiche: { prenom: string; nom: string }) => `${fiche.prenom} ${fiche.nom}`;

/** Une personne qui porte un peu de tout, et ce qui doit rester à elle. */
async function portefeuilleComplet(partant: { id: string }) {
  const compte = await db.compte.create({ data: { nom: "Méridien", proprietaireId: partant.id } });
  const contact = await creerContact({ proprietaireId: partant.id });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: partant.id });
  const candidat = await db.candidat.create({
    data: { prenom: "Hugo", nom: "Lemoine", cleNom: "hugo-lemoine", proprietaireId: partant.id },
  });
  const positionnement = await db.positionnement.create({
    data: { besoinId: besoin.id, candidatId: candidat.id, proprietaireId: partant.id },
  });
  const enCours = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: partant.id,
    statut: "EN_COURS",
  });
  const terminee = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: partant.id,
    statut: "TERMINEE",
  });
  const aFaire = await db.tache.create({
    data: { titre: "Relancer", echeanceLe: new Date(), assigneAId: partant.id },
  });
  const faite = await db.tache.create({
    data: { titre: "Appelé", echeanceLe: new Date(), assigneAId: partant.id, statut: "FAITE" },
  });
  const agence = await creerAgenceEnBase({ responsableId: partant.id });
  return { compte, contact, besoin, candidat, positionnement, enCours, terminee, aFaire, faite, agence };
}

// -----------------------------------------------------------------------------
//  Le contrôle d'historique couvre tout le schéma
// -----------------------------------------------------------------------------

describe("ce qui fait un historique", () => {
  it("chaque colonne du schéma qui désigne un utilisateur est comptée", () => {
    // Lu dans le fichier, comme `tests/architecture.test.ts` lit le code : une
    // relation ajoutée demain sans figurer au contrôle rouvrirait
    // l'effacement silencieux, et ce test devient rouge ce jour-là.
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const dansLeSchema = new Set<string>();
    let modele = "";
    for (const ligne of schema.split("\n")) {
      const debut = /^model (\w+) /.exec(ligne);
      if (debut) modele = debut[1];
      const relation = /^\s+\w+\s+Utilisateur\??\s+@relation\(.*fields: \[(\w+)\]/.exec(ligne);
      if (relation) dansLeSchema.add(`${modele}.${relation[1]}`);
    }

    const comptees = new Set(
      REFERENCES_A_UN_UTILISATEUR.map((reference) => `${reference.modele}.${reference.colonne}`),
    );

    expect(dansLeSchema.size).toBeGreaterThan(30);
    expect([...dansLeSchema].filter((cle) => !comptees.has(cle))).toEqual([]);
    expect([...comptees].filter((cle) => !dansLeSchema.has(cle))).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
//  Supprimer
// -----------------------------------------------------------------------------

describe("supprimer définitivement", () => {
  it("supprime une fiche sans aucune trace, et le consigne avec son nom", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const erreur = await creerUtilisateur("MANAGER", { prenom: "Erreur" });

    attendreReussite(
      await supprimerUtilisateur(erreur.id, { confirmation: nom(erreur) }, contexteDUn(patron)),
    );

    expect(await db.utilisateur.findUnique({ where: { id: erreur.id } })).toBeNull();
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "UTILISATEUR", objetId: erreur.id, action: "SUPPRESSION" },
    });
    expect(ligne.auteurId).toBe(patron.id);
    expect(ligne.ancienneValeur).toContain("Erreur Martin");
  });

  it("refuse dès qu'une seule trace existe, et la nomme", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const porteur = await creerUtilisateur("MANAGER");
    await db.activite.create({ data: { type: "APPEL", sujet: "Premier appel", auteurId: porteur.id } });

    const refus = attendreEchec(
      await supprimerUtilisateur(porteur.id, { confirmation: nom(porteur) }, contexteDUn(patron)),
    );

    expect(refus.code).toBe("ETAT");
    expect(refus.message).toContain("échange(s) saisi(s)");
    expect(await db.utilisateur.findUnique({ where: { id: porteur.id } })).not.toBeNull();
  });

  it("compte aussi une simple mention au journal — un ancien propriétaire", async () => {
    // Plus aucune fiche, mais le journal dit « Propriétaire : lui → un autre ».
    // Le supprimer ferait afficher un identifiant à la place de son nom.
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const ancien = await creerUtilisateur("MANAGER");
    const compte = await creerCompte();
    await db.journalModification.create({
      data: {
        evenementId: "evt-mention",
        objet: "COMPTE",
        objetId: compte.id,
        action: "MODIFICATION",
        champ: "proprietaireId",
        ancienneValeur: ancien.id,
        nouvelleValeur: patron.id,
        auteurId: patron.id,
      },
    });

    const refus = attendreEchec(
      await supprimerUtilisateur(ancien.id, { confirmation: nom(ancien) }, contexteDUn(patron)),
    );
    expect(refus.message).toContain("mention(s) au journal");
  });

  it("une première connexion n'est pas un historique", async () => {
    // Se connecter écrit une ligne sur SA fiche (le rattachement Microsoft),
    // dont la personne est l'auteur. Cela ne dit rien de ce qu'elle a fait.
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const invitee = await creerUtilisateur("MANAGER");
    attendreReussite(
      await resoudreUtilisateurConnecte(
        decoderPrincipal(
          encoderPrincipal({ oid: "oid-invitee", email: invitee.email, prenom: "Alex", nom: "Martin" }),
        ),
      ),
    );

    attendreReussite(
      await supprimerUtilisateur(invitee.id, { confirmation: nom(invitee) }, contexteDUn(patron)),
    );
  });

  it("exige le nom retapé, comparé sans majuscules ni accents", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const erreur = await creerUtilisateur("MANAGER", { prenom: "Élodie" });

    const refus = attendreEchec(
      await supprimerUtilisateur(erreur.id, { confirmation: "Élodie Durand" }, contexteDUn(patron)),
    );
    expect(refus.erreurs?.confirmation).toBeDefined();

    attendreReussite(
      await supprimerUtilisateur(erreur.id, { confirmation: "  elodie   MARTIN " }, contexteDUn(patron)),
    );
  });
});

// -----------------------------------------------------------------------------
//  Organiser un départ
// -----------------------------------------------------------------------------

describe("organiser un départ", () => {
  it("réattribue tout ce qui vit, puis désactive — dans cet ordre et d'un bloc", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const partant = await creerUtilisateur("RESPONSABLE", { responsableId: patron.id });
    const repreneur = await creerUtilisateur("RESPONSABLE", { responsableId: partant.id });
    const n1 = await creerUtilisateur("MANAGER", { responsableId: partant.id });
    const fiches = await portefeuilleComplet(partant);

    const bilan = attendreReussite(
      await organiserDepart(
        partant.id,
        { versId: repreneur.id, confirmation: nom(partant) },
        contexteDUn(patron),
      ),
    );

    expect(bilan).toEqual({
      COMPTE: 1,
      CONTACT: 1,
      BESOIN: 1,
      CANDIDAT: 1,
      POSITIONNEMENT: 1,
      MISSION: 1,
      TACHE: 1,
      EQUIPE: 2,
      AGENCE: 1,
      RECLAMATION: 0,
      ACTION_QUALITE: 0,
    });

    const relire = {
      compte: await db.compte.findUniqueOrThrow({ where: { id: fiches.compte.id } }),
      contact: await db.contact.findUniqueOrThrow({ where: { id: fiches.contact.id } }),
      besoin: await db.besoin.findUniqueOrThrow({ where: { id: fiches.besoin.id } }),
      candidat: await db.candidat.findUniqueOrThrow({ where: { id: fiches.candidat.id } }),
      positionnement: await db.positionnement.findUniqueOrThrow({ where: { id: fiches.positionnement.id } }),
      enCours: await db.mission.findUniqueOrThrow({ where: { id: fiches.enCours.id } }),
      terminee: await db.mission.findUniqueOrThrow({ where: { id: fiches.terminee.id } }),
      aFaire: await db.tache.findUniqueOrThrow({ where: { id: fiches.aFaire.id } }),
      faite: await db.tache.findUniqueOrThrow({ where: { id: fiches.faite.id } }),
      agence: await db.agence.findUniqueOrThrow({ where: { id: fiches.agence.id } }),
    };

    for (const fiche of [relire.compte, relire.contact, relire.besoin, relire.candidat, relire.positionnement, relire.enCours]) {
      expect(fiche.proprietaireId).toBe(repreneur.id);
    }
    expect(relire.aFaire.assigneAId).toBe(repreneur.id);
    expect(relire.agence.responsableId).toBe(repreneur.id);

    // L'HISTOIRE GARDE SON AUTEUR : une mission close et une tâche faite.
    expect(relire.terminee.proprietaireId).toBe(partant.id);
    expect(relire.faite.assigneAId).toBe(partant.id);

    // L'équipe passe sous le repreneur ; le repreneur, qui en faisait
    // partie, prend la place du partant dans la pyramide.
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: n1.id } })).responsableId).toBe(repreneur.id);
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: repreneur.id } })).responsableId).toBe(patron.id);

    const apres = await db.utilisateur.findUniqueOrThrow({ where: { id: partant.id } });
    expect(apres.actif).toBe(false);

    // Chaque fiche a sa ligne : trois mois plus tard, on doit savoir qui
    // suivait tel compte le jour du départ.
    expect(
      await db.journalModification.count({
        where: { objet: "COMPTE", objetId: fiches.compte.id, champ: "proprietaireId" },
      }),
    ).toBe(1);
    expect(
      await db.journalModification.count({
        where: { objet: "UTILISATEUR", objetId: partant.id, champ: "actif" },
      }),
    ).toBe(1);
  });

  it("ne laisse rien à moitié fait quand le repreneur est refusé", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const partant = await creerUtilisateur("MANAGER");
    const parti = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });
    const compte = await db.compte.create({ data: { nom: "Nova", proprietaireId: partant.id } });

    attendreEchec(
      await organiserDepart(partant.id, { versId: parti.id, confirmation: nom(partant) }, contexteDUn(patron)),
    );

    expect((await db.compte.findUniqueOrThrow({ where: { id: compte.id } })).proprietaireId).toBe(partant.id);
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: partant.id } })).actif).toBe(true);
  });

  it("refuse un repreneur placé sous l'un des n-1 : ce serait une boucle", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const partant = await creerUtilisateur("RESPONSABLE");
    const n1 = await creerUtilisateur("MANAGER", { responsableId: partant.id });
    const n2 = await creerUtilisateur("MANAGER", { responsableId: n1.id });

    const refus = attendreEchec(
      await organiserDepart(partant.id, { versId: n2.id, confirmation: nom(partant) }, contexteDUn(patron)),
    );
    expect(refus.message).toContain("dépend de");
  });
});

// -----------------------------------------------------------------------------
//  Une personne partie
// -----------------------------------------------------------------------------

describe("une personne désactivée", () => {
  it("ne peut plus se connecter, et quitte les sélecteurs, les filtres et les imports", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const partant = await creerUtilisateur("MANAGER", { prenom: "Partant", responsableId: patron.id });
    const repreneur = await creerUtilisateur("MANAGER", { responsableId: patron.id });
    await db.activite.create({ data: { type: "APPEL", sujet: "Trace", auteurId: partant.id } });

    attendreReussite(
      await organiserDepart(partant.id, { versId: repreneur.id, confirmation: nom(partant) }, contexteDUn(patron)),
    );

    const refus = attendreEchec(
      await resoudreUtilisateurConnecte(
        decoderPrincipal(
          encoderPrincipal({ oid: "oid-partant", email: partant.email, prenom: "Partant", nom: "Martin" }),
        ),
      ),
    );
    expect(refus.code).toBe("DROIT");

    const absent = (liste: { id: string }[]) => !liste.some((entree) => entree.id === partant.id);
    expect(absent(await listerOptionsUtilisateurs())).toBe(true);
    expect(absent(await listerPerimetre(contexteDUn(patron)))).toBe(true);
    expect(absent(await listerCollaborateursAQuiAttribuer(contexteDUn(patron)))).toBe(true);
    expect(absent(attendreReussite(await listerUtilisateurs(contexteDUn(patron))))).toBe(true);
    // Mais on le retrouve en un clic, pour l'anonymiser.
    expect(
      absent(attendreReussite(await listerUtilisateurs(contexteDUn(patron), { etat: "desactives" }))),
    ).toBe(false);

    // Un fichier qui le nomme ne lui rend rien : son nom n'est plus reconnu.
    const resolution = await preparerResolutionResponsable(patron.id);
    expect(resolution.resoudre("Partant Martin")).toBe(patron.id);
    expect(resolution.inconnus.has("Partant Martin")).toBe(true);
  });
});

// -----------------------------------------------------------------------------
//  Anonymiser
// -----------------------------------------------------------------------------

describe("anonymiser", () => {
  it("efface l'identité et garde un historique qui se lit encore", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const partant = await creerUtilisateur("MANAGER", { prenom: "Claire", responsableId: patron.id });
    const repreneur = await creerUtilisateur("MANAGER", { responsableId: patron.id });
    const compte = await creerCompte();
    await db.utilisateur.update({ where: { id: partant.id }, data: { entraOid: "oid-claire", intitulePoste: "IA senior" } });

    // Un geste à son nom, et une ligne qui retrace un changement de SA fiche.
    await db.journalModification.createMany({
      data: [
        { evenementId: "e1", objet: "COMPTE", objetId: compte.id, action: "CREATION", auteurId: partant.id },
        {
          evenementId: "e2",
          objet: "UTILISATEUR",
          objetId: partant.id,
          action: "MODIFICATION",
          champ: "email",
          ancienneValeur: "claire.ancienne@vectio.fr",
          nouvelleValeur: partant.email,
          auteurId: patron.id,
        },
      ],
    });

    attendreReussite(
      await organiserDepart(partant.id, { versId: repreneur.id, confirmation: nom(partant) }, contexteDUn(patron)),
    );
    const resultat = attendreReussite(
      await anonymiserUtilisateur(partant.id, { confirmation: "Claire Martin" }, contexteDUn(patron)),
    );
    expect(resultat.numero).toBe(1);

    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: partant.id } });
    expect(nom(fiche)).toBe("Ancien utilisateur n°1");
    expect(fiche.email).not.toContain("claire");
    expect(fiche.entraOid).toBeNull();
    expect(fiche.intitulePoste).toBeNull();
    expect(fiche.anonymiseParId).toBe(patron.id);

    // L'HISTORIQUE TIENT : le geste a toujours son auteur, qui s'affiche sous
    // son nouveau nom, et rien n'a été effacé.
    const journal = await lireJournal("COMPTE", compte.id, contexteDUn(patron));
    expect(journal.evenements[0].auteur).toBe("Ancien utilisateur n°1");

    // Mais l'ancienne adresse ne traîne plus dans les valeurs de sa fiche.
    const ligne = await db.journalModification.findFirstOrThrow({ where: { evenementId: "e2" } });
    expect(ligne.ancienneValeur).toBeNull();
    expect(ligne.nouvelleValeur).toBeNull();
    expect(
      await db.journalModification.count({
        where: { objet: "UTILISATEUR", objetId: partant.id, action: "ANONYMISATION" },
      }),
    ).toBe(1);

    // Une fiche anonymisée est figée : on ne la réactive pas.
    const refus = attendreEchec(
      await modifierUtilisateur(
        partant.id,
        { prenom: "Claire", nom: "Martin", actif: true, habilitationId: fiche.habilitationId },
        contexteDUn(patron),
      ),
    );
    expect(refus.code).toBe("ETAT");
  });

  it("refuse une personne encore en poste, et numérote sans doublon", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const enPoste = await creerUtilisateur("MANAGER", { prenom: "Paul" });
    const refus = attendreEchec(
      await anonymiserUtilisateur(enPoste.id, { confirmation: nom(enPoste) }, contexteDUn(patron)),
    );
    expect(refus.code).toBe("ETAT");

    const premier = await creerUtilisateur("MANAGER", { prenom: "Anne" });
    const second = await creerUtilisateur("MANAGER", { prenom: "Bruno" });
    await db.utilisateur.updateMany({ where: { id: { in: [premier.id, second.id] } }, data: { actif: false } });

    const n1 = attendreReussite(await anonymiserUtilisateur(premier.id, { confirmation: nom(premier) }, contexteDUn(patron)));
    const n2 = attendreReussite(await anonymiserUtilisateur(second.id, { confirmation: nom(second) }, contexteDUn(patron)));
    expect([n1.numero, n2.numero]).toEqual([1, 2]);

    // Idempotente : la seconde fois ne change rien.
    const encore = attendreReussite(
      await anonymiserUtilisateur(premier.id, { confirmation: "Ancien utilisateur n°1" }, contexteDUn(patron)),
    );
    expect(encore).toMatchObject({ numero: 1, dejaAnonymise: true });
  });
});

// -----------------------------------------------------------------------------
//  Les garde-fous
// -----------------------------------------------------------------------------

describe("les garde-fous", () => {
  it("personne ne se supprime, ne s'organise un départ ni ne s'anonymise", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    await creerUtilisateur("COSMIC_FOUNDER");
    const autre = await creerUtilisateur("MANAGER");
    const moi = contexteDUn(patron);

    attendreEchec(await supprimerUtilisateur(patron.id, { confirmation: nom(patron) }, moi));
    attendreEchec(await organiserDepart(patron.id, { versId: autre.id, confirmation: nom(patron) }, moi));
    attendreEchec(await anonymiserUtilisateur(patron.id, { confirmation: nom(patron) }, moi));
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: patron.id } })).actif).toBe(true);
  });

  it("le dernier COSMIC FOUNDER actif ne part pas", async () => {
    // Celle qui agit gère les utilisateurs, avec une portée groupe, sans être
    // fondatrice : c'est le seul cas où le dernier fondateur est atteignable.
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

    const depart = attendreEchec(
      await organiserDepart(fondateur.id, { versId: repreneur.id, confirmation: nom(fondateur) }, contexte),
    );
    expect(depart.message).toContain("COSMIC FOUNDER");
    attendreEchec(await supprimerUtilisateur(fondateur.id, { confirmation: nom(fondateur) }, contexte));

    // Avec un second fondateur, la porte s'ouvre.
    await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(
      await supprimerUtilisateur(fondateur.id, { confirmation: nom(fondateur) }, contexte),
    );
  });

  it("un Founder n'a aucun de ces gestes, et pas même l'écran", async () => {
    // Founder ne porte pas « gérer les utilisateurs » : la page répond 404,
    // et le service refuserait de toute façon une requête envoyée sans elle.
    const founder = await creerUtilisateur("FOUNDER");
    const cible = await creerUtilisateur("MANAGER");
    const repreneur = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(founder);

    expect(attendreEchec(await listerUtilisateurs(contexte)).code).toBe("DROIT");
    expect(attendreEchec(await lireDepart(cible.id, contexte)).code).toBe("DROIT");
    expect(attendreEchec(await supprimerUtilisateur(cible.id, { confirmation: nom(cible) }, contexte)).code).toBe("DROIT");
    expect(
      attendreEchec(await organiserDepart(cible.id, { versId: repreneur.id, confirmation: nom(cible) }, contexte)).code,
    ).toBe("DROIT");
    await db.utilisateur.update({ where: { id: cible.id }, data: { actif: false } });
    expect(attendreEchec(await anonymiserUtilisateur(cible.id, { confirmation: nom(cible) }, contexte)).code).toBe("DROIT");
  });
});
