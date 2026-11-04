import { describe, expect, it } from "vitest";
import * as comptes from "@/lib/services/comptes";
import { db } from "@/lib/db";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

const contexte = contexteDe(null);

const compteMinimal = {
  nom: "Société Générale",
  statut: "PROSPECT",
  typeCompte: "CLIENT_FINAL",
};

describe("service des comptes", () => {
  it("crée un compte à partir des seuls champs obligatoires", async () => {
    const compte = attendreReussite(await comptes.creerCompte(compteMinimal, contexte));

    expect(compte.nom).toBe("Société Générale");
    expect(compte.siren).toBeNull();
  });

  it("refuse un compte sans nom, avec un message sur le champ", async () => {
    const echec = attendreEchec(
      await comptes.creerCompte({ ...compteMinimal, nom: "  " }, contexte),
    );

    expect(echec.erreurs?.nom).toBeDefined();
  });

  it("accepte un SIREN saisi avec des espaces et le stocke sans", async () => {
    const compte = attendreReussite(
      await comptes.creerCompte({ ...compteMinimal, siren: "552 120 222" }, contexte),
    );

    expect(compte.siren).toBe("552120222");
  });

  it("refuse qu'un compte soit sa propre maison-mère", async () => {
    const compte = await creerCompte();

    const echec = attendreEchec(
      await comptes.modifierCompte(
        compte.id,
        { ...compteMinimal, compteParentId: compte.id },
        contexte,
      ),
    );

    expect(echec.erreurs?.compteParentId).toBeDefined();
  });

  it("signale clairement un compte qui n'existe plus", async () => {
    const echec = attendreEchec(
      await comptes.modifierCompte("identifiant-inconnu", compteMinimal, contexte),
    );

    expect(echec.message).toMatch(/n'existe plus/);
  });
});

/**
 * =============================================================================
 *  L'attribution en cascade (lot 9b)
 * =============================================================================
 *  LA CASCADE N'EST PAS CODÉE, elle tombe du périmètre : « la personne qui
 *  reprend est dans mon périmètre ». Ces tests vérifient la chaîne sur trois
 *  niveaux — un Responsable attribue à son Manager, un Manager n'attribue
 *  rien, et personne n'envoie un portefeuille hors de sa vue.
 * =============================================================================
 */

describe("attribution en cascade des comptes", () => {
  /** Trois niveaux : direction → responsable → manager, plus un étranger. */
  async function pyramide() {
    const founder = await creerUtilisateur("FOUNDER");
    const responsable = await creerUtilisateur("RESPONSABLE", { responsableId: founder.id });
    const manager = await creerUtilisateur("MANAGER", {
      responsableId: responsable.id,
      prenom: "Manon",
    });
    // Rattaché au founder, donc HORS du périmètre du responsable.
    const voisin = await creerUtilisateur("MANAGER", {
      responsableId: founder.id,
      prenom: "Victor",
    });
    return { founder, responsable, manager, voisin };
  }

  it("un Responsable attribue un compte et ses contacts à son Manager", async () => {
    const { responsable, manager } = await pyramide();
    const compte = await creerCompte(`Méridien-${Date.now()}`);
    await db.compte.update({
      where: { id: compte.id },
      data: { proprietaireId: responsable.id },
    });
    const contact = await creerContact({
      nom: "Vasseur",
      compteId: compte.id,
      proprietaireId: responsable.id,
    });

    const resultat = attendreReussite(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: manager.id },
        contexteDUn(responsable),
      ),
    );

    expect(resultat.comptes).toBe(1);
    expect(resultat.contacts).toBe(1);

    const [compteRelu, contactRelu] = await Promise.all([
      db.compte.findUniqueOrThrow({ where: { id: compte.id } }),
      db.contact.findUniqueOrThrow({ where: { id: contact.id } }),
    ]);
    // LA CASCADE : un compte dont les interlocuteurs restent chez quelqu'un
    // d'autre n'est pas attribué, il est coupé en deux.
    expect(compteRelu.proprietaireId).toBe(manager.id);
    expect(contactRelu.proprietaireId).toBe(manager.id);
  });

  it("un Manager ne peut pas attribuer : il n'a pas la permission", async () => {
    const { responsable, manager } = await pyramide();
    const compte = await creerCompte(`Atlas-${Date.now()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: manager.id } });

    const echec = attendreEchec(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: responsable.id },
        contexteDUn(manager),
      ),
    );

    expect(echec.message).toMatch(/Répartir ses comptes/i);
    const relu = await db.compte.findUniqueOrThrow({ where: { id: compte.id } });
    expect(relu.proprietaireId).toBe(manager.id);
  });

  it("on n'attribue pas à quelqu'un hors de son périmètre", async () => {
    const { responsable, voisin } = await pyramide();
    const compte = await creerCompte(`Nova-${Date.now()}`);
    await db.compte.update({
      where: { id: compte.id },
      data: { proprietaireId: responsable.id },
    });

    const echec = attendreEchec(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: voisin.id },
        contexteDUn(responsable),
      ),
    );

    // Sans cela, on enverrait un portefeuille là où on ne pourrait plus le
    // reprendre.
    expect(echec.erreurs?.proprietaireId).toBeDefined();
  });

  it("on ne se sert pas dans le portefeuille du voisin", async () => {
    const { responsable, manager, voisin } = await pyramide();
    const compte = await creerCompte(`Orion-${Date.now()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: voisin.id } });

    const echec = attendreEchec(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: manager.id },
        contexteDUn(responsable),
      ),
    );

    expect(echec.code).toBe("PERIMETRE");
  });

  it("laisse où ils sont les contacts hors périmètre, et les annonce", async () => {
    const { founder, responsable, manager, voisin } = await pyramide();
    const compte = await creerCompte(`Partage-${Date.now()}`);
    await db.compte.update({
      where: { id: compte.id },
      data: { proprietaireId: responsable.id },
    });
    const [sien, ailleurs] = await Promise.all([
      creerContact({ nom: "Sien", compteId: compte.id, proprietaireId: responsable.id }),
      creerContact({ nom: "Ailleurs", compteId: compte.id, proprietaireId: voisin.id }),
    ]);

    const resultat = attendreReussite(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: manager.id },
        contexteDUn(responsable),
      ),
    );

    expect(resultat.contacts).toBe(1);
    // ON NE RETIRE PAS UNE RELATION QU'ON NE VOIT PAS : la cascade s'arrête à
    // son périmètre, et le dit.
    expect(resultat.contactsHorsPerimetre).toBe(1);
    const relu = await db.contact.findUniqueOrThrow({ where: { id: ailleurs.id } });
    expect(relu.proprietaireId).toBe(voisin.id);

    // Le founder, lui, voit tout : il déplacerait les deux.
    const total = attendreReussite(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: manager.id },
        contexteDUn(founder),
      ),
    );
    expect(total.contacts).toBe(1);
    expect(total.contactsHorsPerimetre).toBe(0);
    expect(
      (await db.contact.findUniqueOrThrow({ where: { id: sien.id } })).proprietaireId,
    ).toBe(manager.id);
  });

  it("laisse les contacts tranquilles quand on décoche la cascade", async () => {
    const { responsable, manager } = await pyramide();
    const compte = await creerCompte(`SansCascade-${Date.now()}`);
    await db.compte.update({
      where: { id: compte.id },
      data: { proprietaireId: responsable.id },
    });
    const contact = await creerContact({
      nom: "Historique",
      compteId: compte.id,
      proprietaireId: responsable.id,
    });

    attendreReussite(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: manager.id, avecContacts: false },
        contexteDUn(responsable),
      ),
    );

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.proprietaireId).toBe(responsable.id);
  });

  it("journalise chaque fiche séparément", async () => {
    const { responsable, manager } = await pyramide();
    const compte = await creerCompte(`Journal-${Date.now()}`);
    await db.compte.update({
      where: { id: compte.id },
      data: { proprietaireId: responsable.id },
    });
    await creerContact({
      nom: "Trace",
      compteId: compte.id,
      proprietaireId: responsable.id,
    });

    attendreReussite(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: manager.id },
        contexteDUn(responsable),
      ),
    );

    // Une ligne « 2 fiches attribuées » ne dirait pas, six mois plus tard, qui
    // suivait tel compte le jour où il a été perdu.
    const traces = await db.journalModification.findMany({
      where: { objetId: compte.id, champ: "proprietaireId" },
    });
    expect(traces).toHaveLength(1);
    expect(traces[0].nouvelleValeur).toBe(manager.id);
  });

  it("refuse d'attribuer un compte archivé", async () => {
    const { responsable, manager } = await pyramide();
    const compte = await creerCompte(`Archive-${Date.now()}`);
    await db.compte.update({
      where: { id: compte.id },
      data: { proprietaireId: responsable.id, archiveLe: new Date() },
    });

    const echec = attendreEchec(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: manager.id },
        contexteDUn(responsable),
      ),
    );

    expect(echec.message).toMatch(/archiv/i);
  });

  it("refuse une liste de comptes vide", async () => {
    const { responsable, manager } = await pyramide();

    const echec = attendreEchec(
      await comptes.attribuerComptes(
        { compteIds: [], proprietaireId: manager.id },
        contexteDUn(responsable),
      ),
    );

    expect(echec.code).toBe("VALIDATION");
  });

  it("refuse d'attribuer à quelqu'un qui n'est plus en poste", async () => {
    const { responsable, manager } = await pyramide();
    await db.utilisateur.update({ where: { id: manager.id }, data: { actif: false } });
    const compte = await creerCompte(`Parti-${Date.now()}`);
    await db.compte.update({
      where: { id: compte.id },
      data: { proprietaireId: responsable.id },
    });

    const echec = attendreEchec(
      await comptes.attribuerComptes(
        { compteIds: [compte.id], proprietaireId: manager.id },
        contexteDUn(responsable),
      ),
    );

    expect(echec.message).toMatch(/désactivé/);
  });
});
