import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { LONGUEUR_MAX_VALEUR } from "@/lib/journal";
import * as comptes from "@/lib/services/comptes";
import * as contacts from "@/lib/services/contacts";
import * as activites from "@/lib/services/activites";
import * as taches from "@/lib/services/taches";
import { lireJournal } from "@/lib/services/journal";
import { executerImport } from "@/lib/import/moteur-import";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

// Le formulaire renvoie TOUTE la fiche : on reproduit ici la valeur par défaut
// de la base (« France »), sinon chaque sauvegarde viderait réellement le pays.
const compteMinimal = {
  nom: "Banque Exemple",
  statut: "PROSPECT",
  typeCompte: "CLIENT_FINAL",
  pays: "France",
};
const contactMinimal = {
  prenom: "Léa",
  nom: "Fontaine",
  statut: "A_CONTACTER",
  source: "SAISIE_MANUELLE",
};

function lignesDe(objetId: string) {
  return db.journalModification.findMany({
    where: { objetId },
    orderBy: [{ creeLe: "asc" }, { champ: "asc" }],
  });
}

describe("ce que le journal consigne", () => {
  it("une création : une ligne, avec l'auteur et le canal", async () => {
    const auteur = await creerUtilisateur();

    const compte = attendreReussite(
      await comptes.creerCompte(compteMinimal, contexteDe(auteur.id)),
    );

    const lignes = await lignesDe(compte.id);
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({
      objet: "COMPTE",
      action: "CREATION",
      champ: null,
      auteurId: auteur.id,
      origine: "INTERFACE",
    });
  });

  it("une modification : une ligne par champ réellement changé, avant et après", async () => {
    const compte = await db.compte.create({ data: { nom: "Banque Exemple", ville: "Paris" } });

    attendreReussite(
      await comptes.modifierCompte(
        compte.id,
        { ...compteMinimal, statut: "CLIENT", ville: "Lyon" },
        contexteDe(null),
      ),
    );

    const lignes = await lignesDe(compte.id);
    expect(lignes.map((l) => [l.champ, l.ancienneValeur, l.nouvelleValeur])).toEqual([
      ["statut", "PROSPECT", "CLIENT"],
      ["ville", "Paris", "Lyon"],
    ]);
    // Les deux lignes appartiennent au même événement : une seule sauvegarde.
    expect(new Set(lignes.map((l) => l.evenementId)).size).toBe(1);
  });

  it("rien, quand une sauvegarde ne change rien", async () => {
    const compte = await db.compte.create({ data: { nom: "Banque Exemple" } });

    attendreReussite(await comptes.modifierCompte(compte.id, compteMinimal, contexteDe(null)));

    expect(await lignesDe(compte.id)).toHaveLength(0);
  });

  it("rien, quand l'écriture est refusée", async () => {
    const compte = await db.compte.create({ data: { nom: "Banque Exemple" } });

    attendreEchec(
      await comptes.modifierCompte(compte.id, { ...compteMinimal, nom: "" }, contexteDe(null)),
    );

    expect(await lignesDe(compte.id)).toHaveLength(0);
  });

  it("l'archivage et la restauration, une seule fois malgré un double clic", async () => {
    const auteur = await creerUtilisateur();
    const contact = await creerContact();
    const contexte = contexteDe(auteur.id);

    await contacts.archiverContact(contact.id, contexte);
    await contacts.archiverContact(contact.id, contexte);
    await contacts.restaurerContact(contact.id, contexte);

    const lignes = await lignesDe(contact.id);
    expect(lignes.map((l) => l.action)).toEqual(["ARCHIVAGE", "RESTAURATION"]);
    expect(lignes.every((l) => l.auteurId === auteur.id)).toBe(true);
  });

  it("la levée d'une opposition RGPD, avec la date qu'elle efface", async () => {
    const dateOpposition = new Date("2026-03-01T09:00:00Z");
    const contact = await db.contact.create({
      data: { prenom: "Léa", nom: "Fontaine", optOut: true, optOutLe: dateOpposition, societes: { create: [{ societeCode: "mistral" }] } },
    });

    attendreReussite(
      await contacts.modifierContact(contact.id, { ...contactMinimal, optOut: false }, contexteDe(null)),
    );

    const lignes = await lignesDe(contact.id);
    expect(lignes.map((l) => [l.champ, l.ancienneValeur, l.nouvelleValeur])).toEqual([
      ["optOut", "true", "false"],
      ["optOutLe", dateOpposition.toISOString(), null],
    ]);
  });

  it("le changement de statut automatique d'un contact après un appel", async () => {
    const contact = await creerContact();

    const activite = attendreReussite(
      await activites.creerActivite(
        { type: "APPEL", sujet: "Premier appel", dateActivite: "2026-10-14T10:00", contactId: contact.id },
        contexteDe(null),
      ),
    );

    expect((await lignesDe(activite.id)).map((l) => l.action)).toEqual(["CREATION"]);
    const lignesContact = await lignesDe(contact.id);
    expect(lignesContact.map((l) => [l.champ, l.ancienneValeur, l.nouvelleValeur])).toEqual([
      ["statut", "A_CONTACTER", "CONTACTE"],
    ]);
  });

  it("la date de réalisation d'une tâche cochée", async () => {
    const tache = attendreReussite(
      await taches.creerTache(
        { titre: "Relancer", echeanceLe: "2026-10-20T09:00", statut: "A_FAIRE", priorite: "NORMALE" },
        contexteDe(null),
      ),
    );

    attendreReussite(await taches.basculerTache(tache.id, { faite: true }, contexteDe(null)));

    const champs = (await lignesDe(tache.id)).filter((l) => l.champ).map((l) => l.champ);
    expect(champs).toEqual(["statut", "termineeLe"]);
  });

  it("un texte long, tronqué pour ne pas transformer le journal en dépôt de texte", async () => {
    const compte = await db.compte.create({ data: { nom: "Banque Exemple" } });
    const notes = "Compte rendu très détaillé. ".repeat(40);

    attendreReussite(
      await comptes.modifierCompte(compte.id, { ...compteMinimal, notes }, contexteDe(null)),
    );

    const [ligne] = await lignesDe(compte.id);
    expect(ligne.nouvelleValeur?.length).toBe(LONGUEUR_MAX_VALEUR + 1);
    expect(ligne.nouvelleValeur?.endsWith("…")).toBe(true);
  });
});

describe("l'import passe par le journal", () => {
  it("consigne les créations et les compléments avec l'origine « Import »", async () => {
    const existant = await creerContact({ email: "lea@exemple.test" });
    const batch = await db.importBatch.create({ data: { nomFichier: "essai.xlsx", tailleOctets: 1 } });

    await executerImport({
      batchId: batch.id,
      lignes: [
        ["Léa", "Fontaine", "lea@exemple.test", "", "CDO"],
        ["Hugo", "Lemoine", "hugo@exemple.test", "Société Générale", "VP Engineering"],
      ],
      correspondance: { 0: "prenom", 1: "nom", 2: "email", 3: "compte.nom", 4: "intitulePoste" },
      contexte: contexteDe(null, { origine: "IMPORT" }),
    });

    const toutes = await db.journalModification.findMany();
    expect(toutes.every((l) => l.origine === "IMPORT")).toBe(true);

    // Le contact existant n'a reçu que le champ qui lui manquait.
    const complements = await lignesDe(existant.id);
    expect(complements.map((l) => [l.champ, l.nouvelleValeur])).toEqual([
      ["intitulePoste", "CDO"],
      ["seniorite", "C_LEVEL"],
    ]);

    // Une entreprise et un contact créés : deux créations.
    expect(toutes.filter((l) => l.action === "CREATION").map((l) => l.objet).sort()).toEqual([
      "COMPTE",
      "CONTACT",
    ]);
  });
});

describe("une modification sans trace est impossible", () => {
  it("annule l'écriture si le journal ne peut pas être écrit", async () => {
    // Un auteur inexistant fait échouer l'écriture du journal (clé étrangère).
    // La transaction doit alors annuler la création du compte elle-même.
    await expect(
      comptes.creerCompte(compteMinimal, contexteDe("utilisateur-inexistant")),
    ).rejects.toThrow();

    expect(await db.compte.count()).toBe(0);
  });
});

describe("lecture du journal pour la fiche", () => {
  it("regroupe par événement, du plus récent au plus ancien, avec des libellés lisibles", async () => {
    const auteur = await creerUtilisateur();
    const contexte = contexteDe(auteur.id);
    const [compte, maisonMere] = await Promise.all([creerCompte(), creerCompte("Groupe Méridien")]);

    attendreReussite(
      await comptes.modifierCompte(
        compte.id,
        { ...compteMinimal, statut: "CLIENT", compteParentId: maisonMere.id },
        contexte,
      ),
    );
    await comptes.archiverCompte(compte.id, contexte);

    // Avec qui lit : depuis le lot 9d, le journal d'un compte ne se livre qu'à
    // qui voit le compte (règle 32).
    const { evenements, total } = await lireJournal("COMPTE", compte.id, contexte);

    expect(total).toBe(2);
    expect(evenements.map((e) => e.action)).toEqual(["ARCHIVAGE", "MODIFICATION"]);
    expect(evenements[0].auteur).toBe("Alex Martin");
    expect(evenements[1].changements).toEqual([
      { champ: "compteParentId", libelle: "Maison-mère", avant: "vide", apres: "Groupe Méridien" },
      { champ: "statut", libelle: "Statut", avant: "Prospect", apres: "Client" },
    ]);
  });

  it("n'affiche que les derniers événements, mais compte tous les autres", async () => {
    const compte = await creerCompte();
    for (const ville of ["Paris", "Lyon", "Lille"]) {
      attendreReussite(
        await comptes.modifierCompte(compte.id, { ...compteMinimal, ville }, contexteDe(null)),
      );
    }

    const { evenements, total } = await lireJournal("COMPTE", compte.id, contexteDe(null), 2);

    expect(total).toBe(3);
    expect(evenements).toHaveLength(2);
    expect(evenements[0].changements[0].apres).toBe("Lille");
  });
});
