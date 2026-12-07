import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { Permission, Portee } from "@/lib/permissions";
import type { Contexte } from "@/lib/services/contexte";
import {
  changerArchivageHabilitation,
  creerHabilitation,
  dupliquerHabilitation,
  listerHabilitations,
  modifierHabilitation,
} from "@/lib/services/habilitations";
import { attendreEchec, attendreReussite, contexteDe, contexteDUn, creerUtilisateur } from "../outils";

/**
 * =============================================================================
 *  Les garde-fous de l'écran des habilitations (lot 8)
 * =============================================================================
 *  POURQUOI DES CONTEXTES FABRIQUÉS À LA MAIN ICI. Dans la grille livrée, une
 *  seule habilitation porte « gérer les habilitations » : COSMIC FOUNDER, qui
 *  porte aussi tout le reste. Le garde-fou « on ne donne pas ce qu'on n'a
 *  pas » ne pourrait donc jamais se déclencher avec les sept habilitations de
 *  départ — et c'est précisément le cas qu'il faut couvrir : le jour où le
 *  propriétaire du CRM délègue la gestion des accès à quelqu'un qui n'a pas
 *  tous les droits, ce qui est l'intérêt même de ce lot.
 * =============================================================================
 */

function contexteAvec(
  utilisateurId: string,
  permissions: Permission[],
  portee: Portee = "EQUIPE",
): Contexte {
  return contexteDe(utilisateurId, {
    habilitation: {
      id: "hab_delegue",
      nom: "Gestionnaire des accès",
      permissions: new Set(permissions),
      portee,
    },
  });
}

let compteur = 0;
function minimal(surcharge: Partial<Record<string, unknown>> = {}) {
  compteur += 1;
  return {
    nom: `Habilitation d'essai ${compteur}`,
    description: "Pour les tests.",
    portee: "SOI",
    accueil: "jour",
    vuePilotage: "affaires",
    permissions: ["PROSPECTION_VOIR"],
    ...surcharge,
  };
}

describe("composer une habilitation", () => {
  it("exige la permission de gérer les habilitations", async () => {
    const responsable = await creerUtilisateur("RESPONSABLE");

    const refus = attendreEchec(
      await creerHabilitation(minimal(), contexteDUn(responsable)),
    );
    expect(refus.code).toBe("DROIT");

    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const creee = attendreReussite(await creerHabilitation(minimal(), contexteDUn(patron)));

    expect(creee.permissions).toEqual(["PROSPECTION_VOIR"]);
    // Aucun code : il ne désigne que les habilitations livrées avec le produit.
    expect(creee.code).toBeNull();
    expect(creee.verrouillee).toBe(false);
  });

  it("refuse d'accorder une permission qu'on ne porte pas soi-même", async () => {
    const delegue = await creerUtilisateur("RESPONSABLE");
    const contexte = contexteAvec(delegue.id, [
      "GERER_HABILITATIONS",
      "PROSPECTION_VOIR",
    ]);

    const refus = attendreEchec(
      await creerHabilitation(
        minimal({ permissions: ["PROSPECTION_VOIR", "FINANCE_VOIR_COUTS"] }),
        contexte,
      ),
    );
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain("rémunérations");

    // La même demande, sans la permission qu'il n'a pas : acceptée.
    attendreReussite(
      await creerHabilitation(minimal({ permissions: ["PROSPECTION_VOIR"] }), contexte),
    );
  });

  it("refuse une portée plus large que la sienne", async () => {
    const delegue = await creerUtilisateur("RESPONSABLE");
    const contexte = contexteAvec(delegue.id, ["GERER_HABILITATIONS"], "EQUIPE");

    const refus = attendreEchec(
      await creerHabilitation(minimal({ permissions: [], portee: "GROUPE" }), contexte),
    );
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain("portée");

    attendreReussite(
      await creerHabilitation(minimal({ permissions: [], portee: "EQUIPE" }), contexte),
    );
  });

  it("refuse deux habilitations de même nom, à la casse près", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDUn(patron);
    const premiere = attendreReussite(await creerHabilitation(minimal(), contexte));

    // « RECRUTEUR » et « Recruteur » seraient deux lignes distinctes pour
    // PostgreSQL et la même pour un lecteur : un piège, pas une liberté.
    const refus = attendreEchec(
      await creerHabilitation(minimal({ nom: premiere.nom.toUpperCase() }), contexte),
    );
    expect(refus.code).toBe("ETAT");
  });

  it("refuse une permission inconnue du catalogue plutôt que de l'ignorer", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");

    const refus = attendreEchec(
      await creerHabilitation(
        minimal({ permissions: ["PROSPECTION_VOIR", "TOUT_POUVOIR"] }),
        contexteDUn(patron),
      ),
    );
    expect(refus.code).toBe("VALIDATION");
  });
});

describe("l'habilitation verrouillée ne se touche pas", () => {
  it("ne se modifie ni ne s'archive, même par son porteur", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDUn(patron);
    const verrouillee = await db.habilitation.findFirstOrThrow({
      where: { verrouillee: true },
    });

    const refusModification = attendreEchec(
      await modifierHabilitation(verrouillee.id, minimal(), contexte),
    );
    expect(refusModification.code).toBe("ETAT");

    const refusArchivage = attendreEchec(
      await changerArchivageHabilitation(verrouillee.id, "archiver", contexte),
    );
    expect(refusArchivage.code).toBe("ETAT");

    // En revanche elle se DUPLIQUE : c'est le chemin prévu pour en composer
    // une variante sans toucher à celle qui garantit l'accès.
    const copie = attendreReussite(await dupliquerHabilitation(verrouillee.id, contexte));
    expect(copie.verrouillee).toBe(false);
    expect(copie.nom).toContain("(copie)");
  });

  it("une copie porte exactement les mêmes permissions que l'originale", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDUn(patron);
    const source = attendreReussite(
      await creerHabilitation(
        minimal({ permissions: ["PROSPECTION_VOIR", "RECRUTEMENT_VOIR"], portee: "EQUIPE" }),
        contexte,
      ),
    );

    const copie = attendreReussite(await dupliquerHabilitation(source.id, contexte));

    expect([...copie.permissions].sort()).toEqual([...source.permissions].sort());
    expect(copie.portee).toBe(source.portee);
    expect(copie.code).toBeNull();
  });

  it("dupliquer ne contourne pas le garde-fou des permissions", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const large = attendreReussite(
      await creerHabilitation(
        minimal({ permissions: ["PROSPECTION_VOIR", "FINANCE_VOIR_COUTS"] }),
        contexteDUn(patron),
      ),
    );

    const delegue = await creerUtilisateur("RESPONSABLE");
    const refus = attendreEchec(
      await dupliquerHabilitation(
        large.id,
        contexteAvec(delegue.id, ["GERER_HABILITATIONS", "PROSPECTION_VOIR"]),
      ),
    );

    expect(refus.code).toBe("DROIT");
  });
});

describe("modifier une habilitation", () => {
  it("écrit la différence de permissions au journal, pas la liste entière", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDUn(patron);
    const habilitation = attendreReussite(
      await creerHabilitation(
        minimal({ permissions: ["PROSPECTION_VOIR", "RECRUTEMENT_VOIR"] }),
        contexte,
      ),
    );

    const modifiee = attendreReussite(
      await modifierHabilitation(
        habilitation.id,
        minimal({
          nom: habilitation.nom,
          permissions: ["PROSPECTION_VOIR", "FINANCE_EXPLORER"],
        }),
        contexte,
      ),
    );
    expect([...modifiee.permissions].sort()).toEqual([
      "FINANCE_EXPLORER",
      "PROSPECTION_VOIR",
    ]);

    const lignes = await db.journalModification.findMany({
      where: { objet: "HABILITATION", objetId: habilitation.id, action: "MODIFICATION" },
    });
    const ajoutees = lignes.find((ligne) => ligne.champ === "permissionsAjoutees");
    const retirees = lignes.find((ligne) => ligne.champ === "permissionsRetirees");

    expect(ajoutees?.nouvelleValeur).toContain("explorateur");
    expect(retirees?.nouvelleValeur).toContain("candidats");
    // Les permissions INCHANGÉES ne laissent aucune trace : c'est tout
    // l'intérêt d'une différence, et ce qui rend la ligne lisible.
    expect(ajoutees?.nouvelleValeur).not.toContain("comptes, contacts et besoins");
    expect(retirees?.nouvelleValeur).not.toContain("comptes, contacts et besoins");
  });

  it("ne retire pas davantage que ce qu'on pourrait accorder", async () => {
    // L'IMAGE EN MIROIR DE L'ÉLÉVATION DE DROITS : vider une habilitation
    // qu'on ne pourrait pas composer de zéro couperait l'accès de ses
    // porteurs. Le refus est le même.
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const large = attendreReussite(
      await creerHabilitation(
        minimal({ permissions: ["PROSPECTION_VOIR", "FINANCE_VOIR_COUTS"] }),
        contexteDUn(patron),
      ),
    );

    const delegue = await creerUtilisateur("RESPONSABLE");
    const refus = attendreEchec(
      await modifierHabilitation(
        large.id,
        minimal({ nom: large.nom, permissions: ["PROSPECTION_VOIR"] }),
        contexteAvec(delegue.id, ["GERER_HABILITATIONS", "PROSPECTION_VOIR"]),
      ),
    );

    expect(refus.code).toBe("DROIT");
  });
});

describe("archiver une habilitation", () => {
  it("refuse tant que quelqu'un la porte, accepte après réaffectation", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDUn(patron);
    const habilitation = attendreReussite(await creerHabilitation(minimal(), contexte));

    const porteur = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({
      where: { id: porteur.id },
      data: { habilitationId: habilitation.id },
    });

    const refus = attendreEchec(
      await changerArchivageHabilitation(habilitation.id, "archiver", contexte),
    );
    expect(refus.code).toBe("ETAT");
    expect(refus.message).toContain("1 utilisateur");

    // Réaffectation, puis archivage : rien n'est supprimé (règle 8).
    await db.utilisateur.update({
      where: { id: porteur.id },
      data: { habilitationId: null },
    });
    const archivee = attendreReussite(
      await changerArchivageHabilitation(habilitation.id, "archiver", contexte),
    );
    expect(archivee.archiveLe).not.toBeNull();
    expect(await db.habilitation.count({ where: { id: habilitation.id } })).toBe(1);

    // Une archivée ne se modifie plus, et ne s'attribue plus.
    expect(
      attendreEchec(await modifierHabilitation(habilitation.id, minimal(), contexte)).code,
    ).toBe("ETAT");
    expect(archivee.attribuable).toBe(false);

    // Elle se restaure, et redevient attribuable.
    const restauree = attendreReussite(
      await changerArchivageHabilitation(habilitation.id, "restaurer", contexte),
    );
    expect(restauree.archiveLe).toBeNull();
    expect(restauree.attribuable).toBe(true);
  });

  it("archiver deux fois ne laisse qu'une trace", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDUn(patron);
    const habilitation = attendreReussite(await creerHabilitation(minimal(), contexte));

    await changerArchivageHabilitation(habilitation.id, "archiver", contexte);
    await changerArchivageHabilitation(habilitation.id, "archiver", contexte);

    const traces = await db.journalModification.count({
      where: { objet: "HABILITATION", objetId: habilitation.id, action: "ARCHIVAGE" },
    });
    expect(traces).toBe(1);
  });
});

describe("lire les habilitations", () => {
  it("s'ouvre à qui attribue comme à qui compose, se refuse aux autres", async () => {
    const manager = await creerUtilisateur("MANAGER");
    expect(attendreEchec(await listerHabilitations(contexteDUn(manager))).code).toBe(
      "DROIT",
    );

    // Celui qui invite doit lire ce qu'il attribue, sans forcément composer.
    const recruteur = await creerUtilisateur("RECRUTEUR");
    attendreReussite(
      await listerHabilitations(contexteAvec(recruteur.id, ["GERER_UTILISATEURS"])),
    );
  });

  it("dit, pour chacune, si celui qui regarde peut l'attribuer", async () => {
    // Business Manager : la liste ne montre que les habilitations actives.
    const delegue = await creerUtilisateur("MANAGER");
    const liste = attendreReussite(
      await listerHabilitations(
        contexteAvec(delegue.id, ["GERER_UTILISATEURS", "PROSPECTION_VOIR"], "EQUIPE"),
      ),
    );

    const cosmic = liste.find((habilitation) => habilitation.code === "COSMIC_FOUNDER");
    expect(cosmic?.attribuable).toBe(false);

    // Et la liste nomme ses porteurs : c'est ce qu'il faut réaffecter avant
    // d'archiver, et l'écran l'affiche sous chaque habilitation.
    const porteurs = liste.flatMap((habilitation) => habilitation.utilisateurs);
    expect(porteurs.some((porteur) => porteur.id === delegue.id)).toBe(true);
  });
});
