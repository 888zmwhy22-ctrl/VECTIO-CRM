/**
 * =============================================================================
 *  Ouvrir le premier accès — la porte d'entrée d'une base neuve
 * =============================================================================
 *  Chaque test part d'une base SANS AUCUN UTILISATEUR (voir
 *  `tests/preparation.ts`), c'est-à-dire exactement l'état que cette commande
 *  existe pour défaire. Les sept habilitations, elles, sont posées par la
 *  migration : c'est aussi le cas sur une base de production fraîchement
 *  déployée.
 *
 *  Ce qui est vérifié ici n'est pas « la commande écrit une fiche » — c'est
 *  qu'elle REFUSE dans tous les cas où elle deviendrait une porte dérobée, et
 *  qu'elle ne fait rien du tout quand on la relance par doute.
 * =============================================================================
 */

import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { decoderPrincipal, encoderPrincipal } from "@/lib/principal-client";
import { ouvrirLePremierAcces } from "@/lib/services/premier-acces";
import { resoudreUtilisateurConnecte } from "@/lib/services/utilisateurs";
import { attendreEchec, attendreReussite } from "../outils";

const LOUIS = {
  email: "louis.dubarry@vectio-consulting.com",
  prenom: "Louis",
  nom: "Dubarry",
};

/**
 * `tests/preparation.ts` ne vide que les utilisateurs : les sept habilitations
 * viennent de la migration et SURVIVENT d'un test à l'autre. Un test qui en
 * modifie une doit la remettre — sans quoi il fait échouer tous les suivants,
 * ce qui est précisément arrivé en écrivant ce fichier.
 */
afterEach(async () => {
  await db.habilitation.update({
    where: { code: "COSMIC_FOUNDER" },
    data: { archiveLe: null },
  });
});

/** Les lignes de journal portant sur les utilisateurs, dans l'ordre d'écriture. */
function journal() {
  return db.journalModification.findMany({
    where: { objet: "UTILISATEUR" },
    orderBy: { creeLe: "asc" },
  });
}

/** Identité telle qu'App Service la transmettrait au premier passage. */
function identiteDe(email: string) {
  return decoderPrincipal(
    encoderPrincipal({ oid: `oid-${email}`, email, prenom: "Louis", nom: "Dubarry" }),
  );
}

describe("créer le premier accès", () => {
  it("crée une fiche active, fondatrice, et le journalise comme une installation", async () => {
    const ouverture = attendreReussite(await ouvrirLePremierAcces(LOUIS));

    expect(ouverture.operation).toBe("CREATION");
    expect(ouverture.habilitation).toBe("COSMIC FOUNDER");

    const fiche = await db.utilisateur.findUniqueOrThrow({
      where: { email: LOUIS.email },
      include: { habilitation: true },
    });
    expect(fiche.actif).toBe(true);
    expect(fiche.habilitation?.code).toBe("COSMIC_FOUNDER");
    // L'identifiant Microsoft reste vide : il se pose à la première connexion.
    expect(fiche.entraOid).toBeNull();

    const lignes = await journal();
    expect(lignes.map((ligne) => ligne.action)).toEqual(["CREATION", "MODIFICATION"]);
    // L'origine dit que l'écriture vient d'un terminal, et l'auteur est la
    // personne elle-même : il n'y avait personne d'autre pour en répondre.
    expect(lignes.every((ligne) => ligne.origine === "INSTALLATION")).toBe(true);
    expect(lignes.every((ligne) => ligne.auteurId === fiche.id)).toBe(true);
    // Lot 10·0 : rattachée au Groupe, et le journal le dit.
    expect(lignes[1].champ).toBe("societes");
    expect(lignes[1].nouvelleValeur).toBe("groupe");
    expect(ouverture.changements).toBe(2);
  });

  it("rattache le fondateur au Groupe : il voit tout, et peut rattacher n'importe qui", async () => {
    await ouvrirLePremierAcces(LOUIS);

    const connecte = attendreReussite(
      await resoudreUtilisateurConnecte(identiteDe(LOUIS.email)),
    );
    expect(connecte.societes.codes).toEqual(["groupe"]);
    expect(connecte.societes.toutLeGroupe).toBe(true);
  });

  it("une fiche fondatrice d'avant le lot 10·0 reçoit le Groupe, sans --rouvrir, une seule fois", async () => {
    // C'est la réparation de la base réelle : un fondateur actif, créé par
    // l'ancienne commande, rattaché à aucune société.
    const fondatrice = await db.habilitation.findUniqueOrThrow({ where: { code: "COSMIC_FOUNDER" } });
    const fiche = await db.utilisateur.create({
      data: { ...LOUIS, habilitationId: fondatrice.id },
    });

    const reparation = attendreReussite(await ouvrirLePremierAcces({ email: LOUIS.email }));
    expect(reparation.operation).toBe("RATTACHEMENT_GROUPE");
    expect(reparation.changements).toBe(1);
    expect(
      await db.utilisateurSociete.count({ where: { utilisateurId: fiche.id, societeCode: "groupe" } }),
    ).toBe(1);

    const relance = attendreReussite(await ouvrirLePremierAcces({ email: LOUIS.email }));
    expect(relance.operation).toBe("DEJA_FAIT");
    expect(relance.changements).toBe(0);
  });

  it("la personne créée peut effectivement entrer, et administrer", async () => {
    // LE SEUL TEST QUI PROUVE QUE LA COMMANDE SERT À QUELQUE CHOSE : le reste
    // vérifie des refus. Celui-ci parcourt le chemin complet — commande, puis
    // connexion Microsoft — et c'est ce chemin qui était cassé avant.
    await ouvrirLePremierAcces(LOUIS);

    const connecte = attendreReussite(
      await resoudreUtilisateurConnecte(identiteDe(LOUIS.email)),
    );

    expect(connecte.habilitation.permissions.has("GERER_UTILISATEURS")).toBe(true);
    expect(connecte.habilitation.permissions.has("GERER_HABILITATIONS")).toBe(true);
    expect(connecte.habilitation.portee).toBe("GROUPE");
  });

  it("relancée à l'identique, elle ne touche à rien", async () => {
    await ouvrirLePremierAcces(LOUIS);
    const avant = await journal();

    const relance = attendreReussite(await ouvrirLePremierAcces(LOUIS));

    expect(relance.operation).toBe("DEJA_FAIT");
    expect(relance.changements).toBe(0);
    // Une commande d'installation se relance par doute : le doute ne doit pas
    // produire une ligne de journal de plus.
    expect(await journal()).toHaveLength(avant.length);
  });

  it("refuse dès qu'un fondateur actif existe, et le nomme", async () => {
    await ouvrirLePremierAcces(LOUIS);

    const refus = attendreEchec(
      await ouvrirLePremierAcces({
        email: "complaisant@vectio.test",
        prenom: "Alex",
        nom: "Martin",
      }),
    );

    expect(refus.code).toBe("ETAT");
    // Le message nomme qui peut inviter : sans cela, celui qui lance la
    // commande ne saurait pas à qui s'adresser.
    expect(refus.message).toContain("Louis Dubarry");
    expect(refus.message).toContain("Utilisateurs");
    expect(await db.utilisateur.count()).toBe(1);
  });

  it("un fondateur DÉSACTIVÉ ne bloque pas : c'est précisément l'enfermement", async () => {
    await ouvrirLePremierAcces(LOUIS);
    await db.utilisateur.update({
      where: { email: LOUIS.email },
      data: { actif: false },
    });

    const secours = attendreReussite(
      await ouvrirLePremierAcces({
        email: "secours@vectio.test",
        prenom: "Camille",
        nom: "Rivière",
      }),
    );

    expect(secours.operation).toBe("CREATION");
  });

  it("refuse de créer sans prénom ni nom, plutôt que d'inventer un « ? »", async () => {
    const refus = attendreEchec(await ouvrirLePremierAcces({ email: LOUIS.email }));

    expect(refus.message).toContain("prénom");
    expect(await db.utilisateur.count()).toBe(0);
  });

  it("refuse une adresse qui n'en est pas une", async () => {
    const refus = attendreEchec(
      await ouvrirLePremierAcces({ ...LOUIS, email: "louis@" }),
    );

    expect(refus.code).toBe("VALIDATION");
  });

  it("refuse si l'habilitation fondatrice manque, au lieu de créer une fiche sans accès", async () => {
    // Impossible depuis l'écran — elle est verrouillée (lot 8) — mais une base
    // dont les migrations ne sont pas toutes passées ressemble à ça, et créer
    // une fiche sans habilitation laisserait croire au succès.
    await db.habilitation.update({
      where: { code: "COSMIC_FOUNDER" },
      data: { archiveLe: new Date() },
    });

    const refus = attendreEchec(await ouvrirLePremierAcces(LOUIS));

    expect(refus.code).toBe("ETAT");
    expect(await db.utilisateur.count()).toBe(0);
  });
});

describe("rouvrir un accès perdu", () => {
  it("refuse d'écrire sur une fiche existante sans qu'on le demande, et dit ce qui cloche", async () => {
    await db.utilisateur.create({
      data: {
        email: LOUIS.email,
        prenom: LOUIS.prenom,
        nom: LOUIS.nom,
        actif: false,
        habilitation: { connect: { code: "MANAGER" } },
      },
    });

    const refus = attendreEchec(await ouvrirLePremierAcces(LOUIS));

    expect(refus.code).toBe("ETAT");
    // Réactiver en silence un compte qu'on avait désactivé pour de bonnes
    // raisons est exactement ce qu'on ne veut pas.
    expect(refus.message).toContain("DÉSACTIVÉE");
    expect((await db.utilisateur.findUniqueOrThrow({ where: { email: LOUIS.email } })).actif).toBe(
      false,
    );
  });

  it("réactive la fiche, lui redonne l'habilitation, et journalise la différence", async () => {
    const fiche = await db.utilisateur.create({
      data: { email: LOUIS.email, prenom: LOUIS.prenom, nom: LOUIS.nom, actif: false },
    });

    const rouverte = attendreReussite(
      await ouvrirLePremierAcces({ email: LOUIS.email, rouvrir: true }),
    );

    expect(rouverte.operation).toBe("REOUVERTURE");
    expect(rouverte.utilisateur.id).toBe(fiche.id);

    const apres = await db.utilisateur.findUniqueOrThrow({
      where: { id: fiche.id },
      include: { habilitation: true },
    });
    expect(apres.actif).toBe(true);
    expect(apres.habilitation?.code).toBe("COSMIC_FOUNDER");

    const champs = (await journal()).map((ligne) => ligne.champ);
    expect(champs).toContain("societes");
    expect(champs).toContain("actif");
    expect(champs).toContain("habilitationId");
    // Le nom n'a pas bougé : un terminal est le plus mauvais endroit pour
    // corriger l'orthographe d'un patronyme.
    expect(champs).not.toContain("nom");
  });

  it("corrige l'adresse quand c'est elle qui enferme", async () => {
    // L'adresse Microsoft du dernier fondateur a changé : sa fiche est active
    // et fondatrice, mais plus personne ne se reconnaît dedans, et l'e-mail
    // n'est pas modifiable après l'invitation. C'est le seul enfermement que
    // l'écran ne sait pas défaire.
    await ouvrirLePremierAcces(LOUIS);

    const corrigee = attendreReussite(
      await ouvrirLePremierAcces({
        email: "louis.dubarry@vectio.fr",
        rouvrir: true,
        ancienneAdresse: LOUIS.email,
      }),
    );

    expect(corrigee.operation).toBe("REOUVERTURE");
    expect(corrigee.utilisateur.email).toBe("louis.dubarry@vectio.fr");
    // Une seule fiche : on a corrigé la sienne, pas fabriqué un second accès.
    expect(await db.utilisateur.count()).toBe(1);
    expect((await journal()).some((ligne) => ligne.champ === "email")).toBe(true);
  });

  it("refuse une ancienne adresse qui ne désigne personne", async () => {
    const refus = attendreEchec(
      await ouvrirLePremierAcces({
        email: LOUIS.email,
        rouvrir: true,
        ancienneAdresse: "jamais.vu@vectio.test",
      }),
    );

    expect(refus.code).toBe("INTROUVABLE");
  });

  it("refuse de renommer vers une adresse déjà prise", async () => {
    await ouvrirLePremierAcces(LOUIS);
    await db.utilisateur.create({
      data: { email: "occupee@vectio.test", prenom: "Camille", nom: "Rivière" },
    });

    const refus = attendreEchec(
      await ouvrirLePremierAcces({
        email: "occupee@vectio.test",
        rouvrir: true,
        ancienneAdresse: LOUIS.email,
      }),
    );

    expect(refus.code).toBe("ETAT");
    expect(refus.message).toContain("Camille Rivière");
  });
});
