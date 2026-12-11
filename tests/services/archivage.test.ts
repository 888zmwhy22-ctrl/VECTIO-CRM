import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { filtreArchives, lireVueArchives } from "@/lib/archivage";
import * as comptes from "@/lib/services/comptes";
import * as contacts from "@/lib/services/contacts";
import * as besoins from "@/lib/services/besoins";
import * as activites from "@/lib/services/activites";
import * as taches from "@/lib/services/taches";
import * as listes from "@/lib/services/listes";
import { executerImport } from "@/lib/import/moteur-import";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

const compteMinimal = { nom: "Banque Exemple", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" };
const contactMinimal = {
  prenom: "Léa",
  nom: "Fontaine",
  statut: "A_CONTACTER",
  source: "SAISIE_MANUELLE",
};

async function archiver(modele: "compte" | "contact", id: string) {
  const data = { archiveLe: new Date("2026-10-01T12:00:00") };
  return modele === "compte"
    ? db.compte.update({ where: { id }, data })
    : db.contact.update({ where: { id }, data });
}

describe("archiver et restaurer", () => {
  it("archive sans rien effacer, en notant la date et l'auteur", async () => {
    const auteur = await creerUtilisateur();
    const compte = await creerCompte();

    const archive = attendreReussite(
      await comptes.archiverCompte(compte.id, contexteDe(auteur.id)),
    );

    expect(archive.archiveLe).toBeInstanceOf(Date);
    expect(archive.archiveParId).toBe(auteur.id);
    expect(await db.compte.count()).toBe(1);
  });

  it("ne change ni la date ni l'auteur si l'on archive deux fois", async () => {
    const [premier, second] = await Promise.all([creerUtilisateur(), creerUtilisateur()]);
    const contact = await creerContact();

    const avant = attendreReussite(
      await contacts.archiverContact(contact.id, contexteDe(premier.id)),
    );
    const apres = attendreReussite(
      await contacts.archiverContact(contact.id, contexteDe(second.id)),
    );

    expect(apres.archiveLe).toEqual(avant.archiveLe);
    expect(apres.archiveParId).toBe(premier.id);
  });

  it("restaure une fiche en effaçant date et auteur d'archivage", async () => {
    const compte = await creerCompte();
    await archiver("compte", compte.id);

    const restaure = attendreReussite(
      await comptes.restaurerCompte(compte.id, contexteDe(null)),
    );

    expect(restaure.archiveLe).toBeNull();
    expect(restaure.archiveParId).toBeNull();
  });

  it("conserve l'opposition RGPD et sa date à la restauration d'un contact", async () => {
    const dateOpposition = new Date("2026-03-01T09:00:00");
    const contact = await db.contact.create({
      data: {
        prenom: "Paul",
        nom: "Roche",
        optOut: true,
        optOutLe: dateOpposition,
        archiveLe: new Date(),
        societes: { create: [{ societeCode: "mistral" }] },
      },
    });

    const restaure = attendreReussite(
      await contacts.restaurerContact(contact.id, contexteDe(null)),
    );

    expect(restaure.optOut).toBe(true);
    expect(restaure.optOutLe).toEqual(dateOpposition);
  });

  it("archive et restaure aussi les besoins, échanges et tâches", async () => {
    const compte = await creerCompte();
    const contexte = contexteDe(null);
    const besoin = await db.besoin.create({ data: { titre: "Data Engineer", compteId: compte.id } });
    const activite = await db.activite.create({
      data: { type: "APPEL", sujet: "Appel", compteId: compte.id },
    });
    const tache = await db.tache.create({
      data: { titre: "Relancer", echeanceLe: new Date(), compteId: compte.id },
    });

    attendreReussite(await besoins.archiverBesoin(besoin.id, contexte));
    attendreReussite(await activites.archiverActivite(activite.id, contexte));
    attendreReussite(await taches.archiverTache(tache.id, contexte));

    expect(await db.besoin.count({ where: { archiveLe: { not: null } } })).toBe(1);
    expect(await db.activite.count({ where: { archiveLe: { not: null } } })).toBe(1);
    expect(await db.tache.count({ where: { archiveLe: { not: null } } })).toBe(1);

    attendreReussite(await taches.restaurerTache(tache.id, contexte));
    expect(await db.tache.count({ where: { archiveLe: null } })).toBe(1);
  });
});

describe("une fiche archivée est en lecture seule", () => {
  it("refuse de modifier un compte archivé", async () => {
    const compte = await creerCompte();
    await archiver("compte", compte.id);

    const echec = attendreEchec(
      await comptes.modifierCompte(compte.id, compteMinimal, contexteDe(null)),
    );

    expect(echec.message).toMatch(/restaurez la fiche/);
  });

  it("refuse de changer le statut d'un contact archivé", async () => {
    const contact = await creerContact();
    await archiver("contact", contact.id);

    attendreEchec(
      await contacts.changerStatutContact(contact.id, { statut: "CONTACTE" }, contexteDe(null)),
    );
  });

  it("refuse de cocher une tâche archivée", async () => {
    const tache = await db.tache.create({
      data: { titre: "Relancer", echeanceLe: new Date(), archiveLe: new Date() },
    });

    attendreEchec(await taches.basculerTache(tache.id, { faite: true }, contexteDe(null)));
  });
});

describe("rien de nouveau ne se rattache à une fiche archivée", () => {
  it("refuse un besoin chez une entreprise archivée", async () => {
    const compte = await creerCompte();
    await archiver("compte", compte.id);

    const echec = attendreEchec(
      await besoins.creerBesoin(
        { titre: "Architecte cloud", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" },
        contexteDe(null),
      ),
    );

    expect(echec.erreurs?.compteId).toBeDefined();
    expect(await db.besoin.count()).toBe(0);
  });

  it("laisse corriger un contact dont l'entreprise a été archivée après coup", async () => {
    const compte = await creerCompte();
    const contact = await db.contact.create({
      data: { prenom: "Léa", nom: "Fontaine", compteId: compte.id, societes: { create: [{ societeCode: "mistral" }] } },
    });
    await archiver("compte", compte.id);

    const { contact: corrige } = attendreReussite(
      await contacts.modifierContact(
        contact.id,
        { ...contactMinimal, compteId: compte.id, intitulePoste: "CDO" },
        contexteDe(null),
      ),
    );

    expect(corrige.compteId).toBe(compte.id);
    expect(corrige.intitulePoste).toBe("CDO");
  });

  it("refuse de déplacer un contact vers une entreprise archivée", async () => {
    const [contact, cible] = await Promise.all([creerContact(), creerCompte("Ancien client")]);
    await archiver("compte", cible.id);

    const echec = attendreEchec(
      await contacts.modifierContact(
        contact.id,
        { ...contactMinimal, compteId: cible.id },
        contexteDe(null),
      ),
    );

    expect(echec.erreurs?.compteId).toBeDefined();
  });

  it("accepte un échange avec un contact actif dont l'entreprise est archivée", async () => {
    const compte = await creerCompte();
    const contact = await db.contact.create({
      data: { prenom: "Léa", nom: "Fontaine", compteId: compte.id, societes: { create: [{ societeCode: "mistral" }] } },
    });
    await archiver("compte", compte.id);

    attendreReussite(
      await activites.creerActivite(
        {
          type: "APPEL",
          sujet: "Point d'avancement",
          dateActivite: "2026-10-14T10:00",
          contactId: contact.id,
          compteId: compte.id,
        },
        contexteDe(null),
      ),
    );
  });

  it("refuse un échange rattaché à la seule entreprise archivée", async () => {
    const compte = await creerCompte();
    await archiver("compte", compte.id);

    attendreEchec(
      await activites.creerActivite(
        { type: "NOTE", sujet: "Note", dateActivite: "2026-10-14T10:00", compteId: compte.id },
        contexteDe(null),
      ),
    );
  });
});

describe("RGPD et contacts archivés", () => {
  it("n'ajoute jamais un contact archivé à une liste", async () => {
    const [contact, liste] = await Promise.all([
      creerContact(),
      db.liste.create({ data: { nom: "Salon Big Data" } }),
    ]);
    await archiver("contact", contact.id);

    const echec = attendreEchec(
      await listes.basculerContactDansListe(
        { contactId: contact.id, listeId: liste.id, present: true },
        contexteDe(null),
      ),
    );

    expect(echec.message).toMatch(/archivé/);
    expect(await db.contactDansListe.count()).toBe(0);
  });

  it("signale qu'un email appartient à un contact archivé, au lieu d'un doublon muet", async () => {
    const contact = await creerContact({ email: "lea@exemple.test" });
    await archiver("contact", contact.id);

    const echec = attendreEchec(
      await contacts.creerContact({ ...contactMinimal, email: "lea@exemple.test" }, contexteDe(null)),
    );

    expect(echec.message).toMatch(/archivée/);
  });
});

describe("la base elle-même protège l'historique", () => {
  it("refuse de supprimer une entreprise qui porte un besoin", async () => {
    const compte = await creerCompte();
    await db.besoin.create({ data: { titre: "Data Engineer", compteId: compte.id } });

    await expect(db.compte.delete({ where: { id: compte.id } })).rejects.toThrow();
    expect(await db.besoin.count()).toBe(1);
  });

  it("refuse de supprimer un contact qui porte un échange", async () => {
    const contact = await creerContact();
    await db.activite.create({ data: { type: "APPEL", sujet: "Appel", contactId: contact.id } });

    await expect(db.contact.delete({ where: { id: contact.id } })).rejects.toThrow();
    expect(await db.activite.count()).toBe(1);
  });
});

describe("l'import face aux fiches archivées", () => {
  // Colonnes : prénom, nom, email, entreprise, poste.
  const correspondance = { 0: "prenom", 1: "nom", 2: "email", 3: "compte.nom", 4: "intitulePoste" };

  async function importer(lignes: string[][]) {
    const batch = await db.importBatch.create({
      data: { nomFichier: "essai.xlsx", tailleOctets: 1 },
    });
    return executerImport({
      batchId: batch.id,
      lignes,
      correspondance,
      contexte: contexteDe(null, { origine: "IMPORT" }),
    });
  }

  it("restaure et complète un contact archivé présent dans le fichier", async () => {
    const contact = await creerContact({ email: "lea@exemple.test" });
    await archiver("contact", contact.id);

    const resultat = await importer([["Léa", "Fontaine", "lea@exemple.test", "", "CDO"]]);

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.archiveLe).toBeNull();
    expect(relu.intitulePoste).toBe("CDO");
    expect(resultat.avertissements.join(" ")).toMatch(/restauré/);
  });

  it("ne réactive jamais un contact archivé ET opposé au démarchage", async () => {
    const contact = await creerContact({ email: "paul@exemple.test", optOut: true });
    await archiver("contact", contact.id);

    const resultat = await importer([["Paul", "Roche", "paul@exemple.test", "", "DSI"]]);

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.archiveLe).not.toBeNull();
    expect(relu.intitulePoste).toBeNull();
    expect(resultat.lignesIgnorees).toBe(1);
  });

  it("restaure l'entreprise archivée plutôt que d'en créer un doublon", async () => {
    const compte = await creerCompte("Société Générale");
    await archiver("compte", compte.id);

    const resultat = await importer([
      ["Hugo", "Lemoine", "hugo@exemple.test", "SOCIETE GENERALE", "VP Engineering"],
    ]);

    expect(await db.compte.count()).toBe(1);
    const relu = await db.compte.findUniqueOrThrow({ where: { id: compte.id } });
    expect(relu.archiveLe).toBeNull();
    expect(resultat.comptesCrees).toBe(0);
    expect(resultat.avertissements.join(" ")).toMatch(/Société Générale/);
  });
});

describe("filtres de lecture", () => {
  it("ne montre que les fiches actives par défaut, même face à une valeur inconnue", () => {
    expect(lireVueArchives(undefined)).toBe("actifs");
    expect(lireVueArchives("n'importe quoi")).toBe("actifs");
    // Lot J : aucune vue ne montre une fiche supprimée définitivement.
    expect(filtreArchives("actifs")).toEqual({ archiveLe: null, supprimeLe: null });
  });

  it("propose les archives seules, ou tout", () => {
    expect(filtreArchives(lireVueArchives("archives"))).toEqual({ archiveLe: { not: null }, supprimeLe: null });
    expect(filtreArchives(lireVueArchives("tous"))).toEqual({ supprimeLe: null });
  });
});
