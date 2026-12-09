/**
 * Règle 61 — les PERMISSIONS RÉSERVÉES (décision de Louis du 09/12/2026).
 *
 * La faille fermée : Admin CRM porte tout le catalogue, donc « on ne donne que
 * ce qu'on a » ne l'arrêtait pas ; il pouvait composer, sous un autre nom, une
 * habilitation aussi large que la sienne et l'attribuer. Ces tests vérifient
 * les deux sens : l'Admin CRM ne fabrique pas de super-administrateur, le
 * créateur le peut, et l'Admin CRM gère toujours Founder et Business Manager.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import {
  PERMISSIONS_RESERVEES,
  TOUTES_LES_PERMISSIONS,
  estPermission,
  type Permission,
} from "@/lib/permissions";
import {
  creerHabilitation,
  dupliquerHabilitation,
  listerHabilitations,
  modifierHabilitation,
  reserveesHorsSocle,
} from "@/lib/services/habilitations";
import { inviterUtilisateur, modifierUtilisateur } from "@/lib/services/utilisateurs";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerLeCreateurDuCrm,
  creerUtilisateur,
} from "../outils";

const REFUS = "permissions réservées";

beforeEach(async () => {
  await db.utilisateur.updateMany({ where: { createurDuCrm: true }, data: { createurDuCrm: false } });
});

async function livree(code: string) {
  const fiche = await db.habilitation.findUniqueOrThrow({
    where: { code },
    include: { permissions: true },
  });
  return {
    ...fiche,
    liste: fiche.permissions.map((ligne) => ligne.permission).filter(estPermission),
  };
}

/** Une habilitation « super-admin » renommée : tout le catalogue. */
function superAdminRenomme(nom = `Support ${Date.now()}`) {
  return {
    nom,
    portee: "GROUPE",
    accueil: "pilotage",
    vuePilotage: "direction",
    permissions: [...TOUTES_LES_PERMISSIONS],
  };
}

function formulaire(
  fiche: { nom: string; portee: string; accueil: string; vuePilotage: string },
  permissions: readonly Permission[],
) {
  return {
    nom: fiche.nom,
    portee: fiche.portee,
    accueil: fiche.accueil,
    vuePilotage: fiche.vuePilotage,
    permissions: [...permissions],
  };
}

describe("la liste des permissions réservées", () => {
  it("ne contient que des permissions du catalogue, sans doublon", () => {
    for (const permission of PERMISSIONS_RESERVEES) {
      expect(estPermission(permission)).toBe(true);
    }
    expect(new Set(PERMISSIONS_RESERVEES).size).toBe(PERMISSIONS_RESERVEES.length);
  });

  it("couvre ce que Louis a demandé au minimum", () => {
    for (const permission of [
      "VOIR_FINANCE",
      "SAISIR_FINANCE",
      "FINANCE_VOIR_COUTS",
      "VOIR_VARIABLES_DE_TOUS",
      "VOIR_JOURNAL",
      "CONSULTER_TRACES_ACCES",
      "SUPPRIMER_DEFINITIVEMENT",
      "EXPORTER_DONNEES",
      "ACTIVER_CLAUDE",
      "LIBERER_RESERVATIONS",
      "VOIR_CONSEILS_DIRECTION",
      "GERER_HABILITATIONS",
    ] as const) {
      expect(PERMISSIONS_RESERVEES).toContain(permission);
    }
  });

  it("le socle se lit dans le CODE : Founder et Business Manager livrés n'ont rien de trop", () => {
    for (const code of ["FOUNDER", "MANAGER"]) {
      const initiale = HABILITATIONS_INITIALES.find((h) => h.code === code)!;
      expect(reserveesHorsSocle(code, initiale.permissions)).toEqual([]);
    }
    // Sans code, pas de socle : la même liste que le Founder est de trop.
    const founder = HABILITATIONS_INITIALES.find((h) => h.code === "FOUNDER")!;
    expect(reserveesHorsSocle(null, founder.permissions).length).toBeGreaterThan(0);
    // Le Founder livré ne porte pas la main sur les droits.
    expect(reserveesHorsSocle("FOUNDER", ["GERER_HABILITATIONS", "VOIR_JOURNAL"])).toEqual([
      "GERER_HABILITATIONS",
      "VOIR_JOURNAL",
    ]);
  });
});

describe("un Admin CRM ne fabrique pas de super-administrateur", () => {
  it("ne compose pas une habilitation renommée qui porte tout le catalogue", async () => {
    await creerLeCreateurDuCrm();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const refus = attendreEchec(await creerHabilitation(superAdminRenomme(), contexteDUn(admin)));
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain(REFUS);
    // Le refus renvoie vers le créateur, par son nom.
    expect(refus.message).toContain("Demandez au créateur du CRM (Louis");
  });

  it("ne compose pas non plus une habilitation avec UNE seule permission réservée", async () => {
    const admin = await creerUtilisateur("ADMIN_CRM");
    const refus = attendreEchec(
      await creerHabilitation(
        formulaire(
          { nom: `Discret ${Date.now()}`, portee: "SOI", accueil: "jour", vuePilotage: "affaires" },
          ["PROSPECTION_VOIR", "VOIR_JOURNAL"],
        ),
        contexteDUn(admin),
      ),
    );
    expect(refus.message).toContain(REFUS);
    expect(refus.message).toContain("journal");
  });

  it("n'ajoute pas une permission réservée à une habilitation existante, Business Manager compris", async () => {
    const admin = await creerUtilisateur("ADMIN_CRM");
    const manager = await livree("MANAGER");
    const refus = attendreEchec(
      await modifierHabilitation(
        manager.id,
        formulaire(manager, [...manager.liste, "GERER_HABILITATIONS"]),
        contexteDUn(admin),
      ),
    );
    expect(refus.message).toContain(REFUS);
    const relue = await livree("MANAGER");
    expect(relue.liste).not.toContain("GERER_HABILITATIONS");
  });

  it("ne duplique ni le Founder, ni une habilitation réservée composée par le créateur", async () => {
    const louis = await creerLeCreateurDuCrm();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const founder = await livree("FOUNDER");
    expect(attendreEchec(await dupliquerHabilitation(founder.id, contexteDUn(admin))).message).toContain(
      REFUS,
    );

    const support = attendreReussite(await creerHabilitation(superAdminRenomme(), contexteDUn(louis)));
    expect(attendreEchec(await dupliquerHabilitation(support.id, contexteDUn(admin))).message).toContain(
      REFUS,
    );
  });

  it("ne modifie pas, même pour la vider, une habilitation réservée composée par le créateur", async () => {
    const louis = await creerLeCreateurDuCrm();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const support = attendreReussite(await creerHabilitation(superAdminRenomme(), contexteDUn(louis)));
    const refus = attendreEchec(
      await modifierHabilitation(support.id, formulaire(support, ["PROSPECTION_VOIR"]), contexteDUn(admin)),
    );
    expect(refus.message).toContain(REFUS);
  });

  it("n'attribue pas une habilitation réservée, ni à l'invitation ni sur une fiche", async () => {
    const louis = await creerLeCreateurDuCrm();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const support = attendreReussite(await creerHabilitation(superAdminRenomme(), contexteDUn(louis)));

    const invitation = attendreEchec(
      await inviterUtilisateur(
        {
          email: `support-${Date.now()}@vectio.test`,
          prenom: "Sam",
          nom: "Roux",
          habilitationId: support.id,
          societes: ["mistral"],
        },
        contexteDUn(admin),
      ),
    );
    expect(invitation.message).toContain(REFUS);

    const bm = await creerUtilisateur("MANAGER");
    const fiche = attendreEchec(
      await modifierUtilisateur(
        bm.id,
        { prenom: bm.prenom, nom: bm.nom, habilitationId: support.id, actif: true },
        contexteDUn(admin),
      ),
    );
    expect(fiche.message).toContain(REFUS);

    // L'écran le grise d'avance.
    const liste = attendreReussite(await listerHabilitations(contexteDUn(admin)));
    expect(liste.find((h) => h.id === support.id)?.attribuable).toBe(false);
  });

  it("un COSMIC FOUNDER qui n'est pas le créateur est refusé de même", async () => {
    await creerLeCreateurDuCrm();
    const autre = await creerUtilisateur("COSMIC_FOUNDER");
    expect(
      attendreEchec(await creerHabilitation(superAdminRenomme(), contexteDUn(autre))).message,
    ).toContain(REFUS);
  });
});

describe("le créateur, lui, le peut", () => {
  it("compose, modifie, duplique et attribue une habilitation réservée", async () => {
    const louis = await creerLeCreateurDuCrm();
    const support = attendreReussite(await creerHabilitation(superAdminRenomme(), contexteDUn(louis)));
    attendreReussite(
      await modifierHabilitation(
        support.id,
        formulaire(support, ["PROSPECTION_VOIR", "VOIR_JOURNAL"]),
        contexteDUn(louis),
      ),
    );
    attendreReussite(await dupliquerHabilitation(support.id, contexteDUn(louis)));

    const bm = await creerUtilisateur("MANAGER");
    attendreReussite(
      await modifierUtilisateur(
        bm.id,
        { prenom: bm.prenom, nom: bm.nom, habilitationId: support.id, actif: true },
        contexteDUn(louis),
      ),
    );
    const liste = attendreReussite(await listerHabilitations(contexteDUn(louis)));
    expect(liste.find((h) => h.id === support.id)?.attribuable).toBe(true);
  });

  it("ajoute au Founder livré une permission réservée hors de son socle — qui ne s'attribue alors plus que par lui", async () => {
    const louis = await creerLeCreateurDuCrm();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const founder = await livree("FOUNDER");
    try {
      attendreReussite(
        await modifierHabilitation(
          founder.id,
          formulaire(founder, [...founder.liste, "VOIR_JOURNAL"]),
          contexteDUn(louis),
        ),
      );
      const bm = await creerUtilisateur("MANAGER");
      expect(
        attendreEchec(
          await modifierUtilisateur(
            bm.id,
            { prenom: bm.prenom, nom: bm.nom, habilitationId: founder.id, actif: true },
            contexteDUn(admin),
          ),
        ).message,
      ).toContain(REFUS);
    } finally {
      // Le Founder livré est partagé par toute la suite : on le rend tel quel.
      await db.permissionHabilitation.deleteMany({
        where: { habilitationId: founder.id, permission: "VOIR_JOURNAL" },
      });
    }
  });
});

describe("un Admin CRM gère toujours Founder et Business Manager", () => {
  it("les attribue, et passe de l'un à l'autre", async () => {
    await creerLeCreateurDuCrm();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const founder = await livree("FOUNDER");
    const manager = await livree("MANAGER");
    const bm = await creerUtilisateur("MANAGER");
    attendreReussite(
      await modifierUtilisateur(
        bm.id,
        { prenom: bm.prenom, nom: bm.nom, habilitationId: founder.id, actif: true },
        contexteDUn(admin),
      ),
    );
    attendreReussite(
      await modifierUtilisateur(
        bm.id,
        { prenom: bm.prenom, nom: bm.nom, habilitationId: manager.id, actif: true },
        contexteDUn(admin),
      ),
    );
    attendreReussite(
      await inviterUtilisateur(
        {
          email: `bm-${Date.now()}@vectio.test`,
          prenom: "Léa",
          nom: "Petit",
          habilitationId: manager.id,
          societes: ["mistral"],
        },
        contexteDUn(admin),
      ),
    );
    const liste = attendreReussite(await listerHabilitations(contexteDUn(admin)));
    expect(liste.find((h) => h.code === "FOUNDER")?.attribuable).toBe(true);
    expect(liste.find((h) => h.code === "MANAGER")?.attribuable).toBe(true);
  });

  it("les modifie dans les limites de leur socle : retire puis remet une case réservée d'origine", async () => {
    const admin = await creerUtilisateur("ADMIN_CRM");
    const manager = await livree("MANAGER");
    const sans = manager.liste.filter((p) => p !== "VOIR_REMUNERATIONS_MISSIONS");
    attendreReussite(await modifierHabilitation(manager.id, formulaire(manager, sans), contexteDUn(admin)));
    attendreReussite(
      await modifierHabilitation(manager.id, formulaire(manager, manager.liste), contexteDUn(admin)),
    );
    expect((await livree("MANAGER")).liste.sort()).toEqual([...manager.liste].sort());
  });

  it("compose librement une habilitation sans permission réservée, et l'attribue", async () => {
    const admin = await creerUtilisateur("ADMIN_CRM");
    const metier = attendreReussite(
      await creerHabilitation(
        formulaire(
          { nom: `Chargé de recrutement ${Date.now()}`, portee: "EQUIPE", accueil: "jour", vuePilotage: "affaires" },
          ["RECRUTEMENT_VOIR", "RECRUTEMENT_MODIFIER", "PROSPECTION_VOIR", "SAISIR_SON_ACTIVITE"],
        ),
        contexteDUn(admin),
      ),
    );
    attendreReussite(await dupliquerHabilitation(metier.id, contexteDUn(admin)));
    const bm = await creerUtilisateur("MANAGER");
    attendreReussite(
      await modifierUtilisateur(
        bm.id,
        { prenom: bm.prenom, nom: bm.nom, habilitationId: metier.id, actif: true },
        contexteDUn(admin),
      ),
    );
  });
});

describe("« on ne donne que ce qu'on a » tient toujours", () => {
  it("un Business Manager qui gérerait les habilitations ne donne pas une case qu'il n'a pas", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const base = contexteDUn(bm);
    const contexte = contexteDUn(bm, {
      habilitation: {
        ...base.habilitation,
        permissions: new Set<Permission>([...base.habilitation.permissions, "GERER_HABILITATIONS"]),
      },
    });
    const refus = attendreEchec(
      await creerHabilitation(
        formulaire(
          { nom: `Large ${Date.now()}`, portee: "SOI", accueil: "jour", vuePilotage: "affaires" },
          ["GERER_CHALLENGES"],
        ),
        contexte,
      ),
    );
    expect(refus.message).toContain("votre propre habilitation ne la porte pas");
  });
});
