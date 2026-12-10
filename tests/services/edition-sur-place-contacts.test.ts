/**
 * Édition sur place dans les listes (décision de Louis du 10/12/2026) :
 * téléphone, mobile, email, poste et information d'un contact se modifient
 * dans la case, par `modifierChampContact`. Chaque garde-fou est éprouvé dans
 * les deux sens : ce qui passe, et ce qui est refusé.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { modifierChampContact } from "@/lib/services/contacts";
import { attendreEchec, attendreReussite, contexteDUn, creerContact, creerUtilisateur } from "../outils";

let n = 0;
const unique = () => `${Date.now()}-${++n}`;

describe("modifier un champ d'un contact sur place", () => {
  it("écrit le seul champ demandé et le journalise comme une modification", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Sur place ${unique()}`, intitulePoste: "DSI", notes: "Note gardée", proprietaireId: moi.id });

    const apres = attendreReussite(await modifierChampContact(contact.id, { champ: "intitulePoste", valeur: "Directeur des achats" }, contexteDUn(moi)));
    expect(apres).toMatchObject({ intitulePoste: "Directeur des achats", notes: "Note gardée" });
    const journal = await db.journalModification.findMany({ where: { objet: "CONTACT", objetId: contact.id, action: "MODIFICATION" } });
    expect(journal.map((l) => [l.champ, l.ancienneValeur, l.nouvelleValeur])).toEqual([["intitulePoste", "DSI", "Directeur des achats"]]);

    // Vider un champ est permis ; une valeur inchangée n'écrit rien au journal.
    attendreReussite(await modifierChampContact(contact.id, { champ: "notes", valeur: "" }, contexteDUn(moi)));
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).notes).toBeNull();
    const avant = await db.journalModification.count({ where: { objetId: contact.id } });
    attendreReussite(await modifierChampContact(contact.id, { champ: "intitulePoste", valeur: "Directeur des achats" }, contexteDUn(moi)));
    expect(await db.journalModification.count({ where: { objetId: contact.id } })).toBe(avant);
  });

  it("un numéro lisible passe ; un numéro illisible est refusé avec un message court, rien n'est écrit", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Tel ${unique()}`, proprietaireId: moi.id });

    attendreReussite(await modifierChampContact(contact.id, { champ: "mobile", valeur: "06 12 34 56 78" }, contexteDUn(moi)));
    attendreReussite(await modifierChampContact(contact.id, { champ: "telephone", valeur: "+33 1 23 45 67 89" }, contexteDUn(moi)));
    const refus = attendreEchec(await modifierChampContact(contact.id, { champ: "telephone", valeur: "12 34" }, contexteDUn(moi)));
    expect(refus.message).toMatch(/Numéro invalide/);
    const fiche = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(fiche).toMatchObject({ mobile: "06 12 34 56 78", telephone: "+33 1 23 45 67 89" });
  });

  it("un email mal formé ou déjà porté par un autre contact est refusé", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const pris = `pris-${unique()}@exemple.fr`;
    await creerContact({ nom: `Autre ${unique()}`, email: pris, proprietaireId: moi.id });
    const contact = await creerContact({ nom: `Mail ${unique()}`, proprietaireId: moi.id });

    attendreEchec(await modifierChampContact(contact.id, { champ: "email", valeur: "pas-un-email" }, contexteDUn(moi)));
    attendreEchec(await modifierChampContact(contact.id, { champ: "email", valeur: pris }, contexteDUn(moi)));
    const libre = `libre-${unique()}@exemple.fr`;
    expect(attendreReussite(await modifierChampContact(contact.id, { champ: "email", valeur: libre }, contexteDUn(moi))).email).toBe(libre);
  });

  it("un champ hors de la liste ne se modifie pas sur place", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Hors liste ${unique()}`, proprietaireId: moi.id });
    attendreEchec(await modifierChampContact(contact.id, { champ: "optOut", valeur: "true" }, contexteDUn(moi)));
    attendreEchec(await modifierChampContact(contact.id, { champ: "proprietaireId", valeur: moi.id }, contexteDUn(moi)));
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).optOut).toBe(false);
  });

  it("refusé en « voir comme », hors périmètre et sur une fiche archivée ; permis à son porteur", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const chezMoi = await creerContact({ nom: `Chez moi ${unique()}`, proprietaireId: moi.id });
    const chezLui = await creerContact({ nom: `Chez lui ${unique()}`, proprietaireId: collegue.id });
    const archive = await creerContact({ nom: `Archivé ${unique()}`, proprietaireId: moi.id, archiveLe: new Date() });

    const regarde = contexteDUn(moi, { observateur: { utilisateurId: collegue.id, prenom: "C", nom: "D", depuisLe: new Date() } });
    attendreEchec(await modifierChampContact(chezMoi.id, { champ: "intitulePoste", valeur: "Vu comme" }, regarde));
    attendreEchec(await modifierChampContact(chezLui.id, { champ: "intitulePoste", valeur: "Pas à moi" }, contexteDUn(moi)));
    attendreEchec(await modifierChampContact(archive.id, { champ: "intitulePoste", valeur: "Archivé" }, contexteDUn(moi)));
    expect((await db.contact.findUniqueOrThrow({ where: { id: chezLui.id } })).intitulePoste).toBeNull();

    // Dans l'autre sens : le porteur écrit.
    attendreReussite(await modifierChampContact(chezLui.id, { champ: "intitulePoste", valeur: "Par son porteur" }, contexteDUn(collegue)));
  });
});
