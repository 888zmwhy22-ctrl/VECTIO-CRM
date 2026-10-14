import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resoudreUtilisateur, verifierChoixUtilisateur } from "@/lib/services/utilisateurs";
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

describe("qui est l'utilisateur courant ?", () => {
  it("celui qui s'est déclaré, s'il est actif", async () => {
    await creerUtilisateur("ADMIN");
    const commercial = await creerUtilisateur("COMMERCIAL");

    expect((await resoudreUtilisateur(commercial.id))?.id).toBe(commercial.id);
  });

  it("l'administrateur, si le déclaré a été désactivé depuis", async () => {
    const administrateur = await creerUtilisateur("ADMIN");
    const parti = await creerUtilisateur("COMMERCIAL");
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });

    expect((await resoudreUtilisateur(parti.id))?.id).toBe(administrateur.id);
  });

  it("l'administrateur, si le cookie contient n'importe quoi", async () => {
    const administrateur = await creerUtilisateur("ADMIN");

    expect((await resoudreUtilisateur("valeur-forgée"))?.id).toBe(administrateur.id);
    expect((await resoudreUtilisateur(undefined))?.id).toBe(administrateur.id);
  });

  it("le premier utilisateur actif, s'il n'y a aucun administrateur", async () => {
    const premier = await creerUtilisateur("COMMERCIAL");
    await creerUtilisateur("RECRUTEUR");
    // Dates fixées : deux créations dans la même milliseconde rendraient
    // « le premier » ambigu, et le test instable.
    await db.utilisateur.update({
      where: { id: premier.id },
      data: { creeLe: new Date("2026-01-01T00:00:00Z") },
    });

    expect((await resoudreUtilisateur(undefined))?.id).toBe(premier.id);
  });

  it("personne, sur une base sans utilisateur actif", async () => {
    expect(await resoudreUtilisateur(undefined)).toBeNull();
  });

  it("refuse de mémoriser un utilisateur inactif ou inconnu", async () => {
    const parti = await creerUtilisateur();
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });

    attendreEchec(await verifierChoixUtilisateur({ utilisateurId: parti.id }));
    attendreEchec(await verifierChoixUtilisateur({ utilisateurId: "inconnu" }));
    attendreEchec(await verifierChoixUtilisateur({}));
  });
});

describe("toute création renseigne propriétaire ou auteur", () => {
  it("un compte, un contact, un besoin appartiennent à qui les crée", async () => {
    const moi = await creerUtilisateur();
    const contexte = contexteDe(moi.id);

    const compte = attendreReussite(
      await comptes.creerCompte(
        { nom: "Banque Exemple", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" },
        contexte,
      ),
    );
    const contact = attendreReussite(
      await contacts.creerContact(
        { prenom: "Léa", nom: "Fontaine", statut: "A_CONTACTER", source: "SAISIE_MANUELLE" },
        contexte,
      ),
    );
    const besoin = attendreReussite(
      await besoins.creerBesoin(
        { titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" },
        contexte,
      ),
    );

    expect([compte.proprietaireId, contact.proprietaireId, besoin.proprietaireId]).toEqual([
      moi.id,
      moi.id,
      moi.id,
    ]);
  });

  it("un propriétaire choisi explicitement est respecté", async () => {
    const [moi, collegue] = await Promise.all([creerUtilisateur(), creerUtilisateur()]);

    const compte = attendreReussite(
      await comptes.creerCompte(
        {
          nom: "Banque Exemple",
          statut: "PROSPECT",
          typeCompte: "CLIENT_FINAL",
          proprietaireId: collegue.id,
        },
        contexteDe(moi.id),
      ),
    );

    expect(compte.proprietaireId).toBe(collegue.id);
  });

  it("un échange a pour auteur qui le consigne, une tâche est assignée à qui la crée", async () => {
    const moi = await creerUtilisateur();
    const contact = await creerContact();

    const activite = attendreReussite(
      await activites.creerActivite(
        { type: "APPEL", sujet: "Appel", dateActivite: "2026-10-14T10:00", contactId: contact.id },
        contexteDe(moi.id),
      ),
    );
    const tache = attendreReussite(
      await taches.creerTache(
        {
          titre: "Relancer",
          echeanceLe: "2026-10-20T09:00",
          statut: "A_FAIRE",
          priorite: "NORMALE",
          contactId: contact.id,
        },
        contexteDe(moi.id),
      ),
    );

    expect(activite.auteurId).toBe(moi.id);
    expect(tache.assigneAId).toBe(moi.id);
  });

  it("une liste garde trace de qui l'a créée", async () => {
    const moi = await creerUtilisateur();

    const liste = attendreReussite(
      await listes.creerListe({ nom: "Salon Big Data", couleur: "#1E5EFF" }, contexteDe(moi.id)),
    );

    expect(liste.creeParId).toBe(moi.id);
  });

  it("l'import attribue à qui importe, sauf colonne BM ou choix dans l'assistant", async () => {
    const [moi, bm] = await Promise.all([creerUtilisateur(), creerUtilisateur()]);
    await db.utilisateur.update({ where: { id: bm.id }, data: { prenom: "Inès", nom: "Garnier" } });
    const batch = await db.importBatch.create({ data: { nomFichier: "essai.xlsx", tailleOctets: 1 } });

    await executerImport({
      batchId: batch.id,
      lignes: [
        ["Léa", "Fontaine", "lea@exemple.test", "Nova Retail", ""],
        ["Hugo", "Lemoine", "hugo@exemple.test", "Nova Retail", "Inès Garnier"],
      ],
      correspondance: { 0: "prenom", 1: "nom", 2: "email", 3: "compte.nom", 4: "proprietaire" },
      contexte: contexteDe(moi.id, { origine: "IMPORT" }),
    });

    const [lea, hugo, compte] = await Promise.all([
      db.contact.findUniqueOrThrow({ where: { email: "lea@exemple.test" } }),
      db.contact.findUniqueOrThrow({ where: { email: "hugo@exemple.test" } }),
      db.compte.findFirstOrThrow({ where: { nom: "Nova Retail" } }),
    ]);
    expect(lea.proprietaireId).toBe(moi.id);
    expect(hugo.proprietaireId).toBe(bm.id);
    expect(compte.proprietaireId).toBe(moi.id);
  });

  it("le journal porte le nom de l'utilisateur courant", async () => {
    const moi = await creerUtilisateur();
    const compte = await creerCompte();

    await comptes.archiverCompte(compte.id, contexteDe(moi.id));

    const ligne = await db.journalModification.findFirstOrThrow({ where: { objetId: compte.id } });
    expect(ligne.auteurId).toBe(moi.id);
  });
});
