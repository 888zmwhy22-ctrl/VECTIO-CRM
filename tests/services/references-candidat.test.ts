/**
 * =============================================================================
 *  Références de candidats : la prise de référence (21/12/2026)
 * =============================================================================
 *  Une fiche légère par référence, au niveau du candidat. Aucun appel sans
 *  l'accord du candidat, jamais vers un opposé, rien en « voir comme ». Ma
 *  journée montre au PORTEUR celles qui attendent un appel, et elles
 *  disparaissent dès qu'elles sont prises. À la prise, le service SUGGÈRE un
 *  contact — jamais d'office — et aucune référence ne réserve un contact
 *  (règle 54).
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  ajouterReference,
  changerStatutReference,
  creerContactDepuisReference,
  lierReferenceAContact,
  lireReferencesAPrendre,
  listerReferencesDuCandidat,
  modifierReference,
} from "@/lib/services/references-candidat";
import { reservationsDesContacts } from "@/lib/services/reservations";
import { lireMaJournee } from "@/lib/services/ma-journee";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import { attendreEchec, attendreReussite, contexteDe, contexteDUn, creerCandidatEnBase, creerContact, creerUtilisateur, unique } from "../outils";

const MAINTENANT = new Date("2026-12-21T10:00:00");

async function unCandidat() {
  const porteur = await creerUtilisateur("MANAGER");
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, etape: "EC1", statut: "EN_PROCESS" });
  return { porteur, candidat, contexte: contexteDUn(porteur) };
}

const uneReference = (surcharge: Record<string, unknown> = {}) => ({
  nom: "Claire Martin",
  relation: "Ancienne manager chez Méridien",
  telephone: `06${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
  email: `claire.${unique()}@exemple.fr`,
  ...surcharge,
});

describe("références de candidats", () => {
  it("s'ajoute, se corrige et change de statut, tout au journal", async () => {
    const { candidat, contexte } = await unCandidat();
    const reference = attendreReussite(await ajouterReference(candidat.id, uneReference({ accordReference: "OUI" }), contexte, MAINTENANT));
    expect(reference.statut).toBe("A_PRENDRE");
    expect(reference.accordReferenceLe).toEqual(MAINTENANT);

    const corrigee = attendreReussite(await modifierReference(reference.id, { relation: "Directrice data" }, contexte));
    expect(corrigee.relation).toBe("Directrice data");

    const prise = attendreReussite(
      await changerStatutReference(reference.id, { statut: "PRISE", note: "Très bon retour" }, contexte, MAINTENANT),
    );
    expect(prise.reference.statut).toBe("PRISE");
    expect(prise.reference.prisLe).toEqual(MAINTENANT);
    expect(prise.reference.prisParId).toBe(contexte.utilisateurId);
    expect(prise.reference.note).toContain("Très bon retour");

    const journal = await db.journalModification.findMany({ where: { objet: "REFERENCE_CANDIDAT", objetId: reference.id } });
    expect(journal.map((ligne) => ligne.action)).toContain("CREATION");
    expect(journal.map((ligne) => ligne.champ)).toEqual(expect.arrayContaining(["relation", "statut", "prisLe"]));

    const liste = attendreReussite(await listerReferencesDuCandidat(candidat.id, contexte));
    expect(liste.map((r) => r.id)).toEqual([reference.id]);
  });

  it("sans l'accord du candidat, aucun appel ne se consigne", async () => {
    const { candidat, contexte } = await unCandidat();
    const reference = attendreReussite(await ajouterReference(candidat.id, uneReference(), contexte));
    expect(reference.accordReference).toBe("A_DEMANDER");
    for (const statut of ["PRISE", "PAS_DE_REPONSE", "A_RELANCER"]) {
      const refus = attendreEchec(await changerStatutReference(reference.id, { statut }, contexte));
      expect(refus.message).toMatch(/accord/);
    }
    expect((await db.referenceCandidat.findUniqueOrThrow({ where: { id: reference.id } })).statut).toBe("A_PRENDRE");
  });

  it("une personne opposée au démarchage ne s'ajoute pas comme référence", async () => {
    const { candidat, contexte } = await unCandidat();
    const email = `oppose.${unique()}@exemple.fr`;
    await creerContact({ email, optOut: true });
    const refus = attendreEchec(await ajouterReference(candidat.id, uneReference({ email }), contexte));
    expect(refus.message).toMatch(/oppos/);
    expect(await db.referenceCandidat.count({ where: { candidatId: candidat.id } })).toBe(0);
  });

  it("une référence devenue opposée ne se prend plus", async () => {
    const { candidat, contexte } = await unCandidat();
    const donnees = uneReference({ accordReference: "OUI" });
    const reference = attendreReussite(await ajouterReference(candidat.id, donnees, contexte));
    await creerContact({ telephone: donnees.telephone, optOut: true });
    attendreEchec(await changerStatutReference(reference.id, { statut: "PRISE" }, contexte));
  });

  it("rien en « voir comme », rien hors de son périmètre", async () => {
    const { porteur, candidat } = await unCandidat();
    const observateur = await creerUtilisateur("FOUNDER");
    const enObservation = contexteDUn(porteur, {
      observateur: { utilisateurId: observateur.id, prenom: observateur.prenom, nom: observateur.nom, depuisLe: MAINTENANT },
    });
    attendreEchec(await ajouterReference(candidat.id, uneReference(), enObservation));
    const etranger = await creerUtilisateur("MANAGER");
    attendreEchec(await ajouterReference(candidat.id, uneReference(), contexteDUn(etranger)));
    expect(await db.referenceCandidat.count({ where: { candidatId: candidat.id } })).toBe(0);
  });

  it("apparaît dans Ma journée du porteur, puis disparaît une fois prise", async () => {
    const { porteur, candidat, contexte } = await unCandidat();
    const reference = attendreReussite(await ajouterReference(candidat.id, uneReference({ accordReference: "OUI" }), contexte));

    const avant = await lireReferencesAPrendre(contexte);
    expect(avant.lignes.map((r) => r.id)).toContain(reference.id);
    const journee = attendreReussite(await lireMaJournee(contexteDUn(porteur), MAINTENANT))!;
    expect(journee.referencesAPrendre.lignes.map((r) => r.id)).toContain(reference.id);

    // Un collègue n'a pas les références des candidats des autres.
    const collegue = await creerUtilisateur("MANAGER");
    expect((await lireReferencesAPrendre(contexteDUn(collegue))).lignes.map((r) => r.id)).not.toContain(reference.id);

    attendreReussite(await changerStatutReference(reference.id, { statut: "A_RELANCER" }, contexte));
    expect((await lireReferencesAPrendre(contexte)).lignes.map((r) => r.id)).toContain(reference.id);

    attendreReussite(await changerStatutReference(reference.id, { statut: "PRISE" }, contexte));
    expect((await lireReferencesAPrendre(contexte)).lignes.map((r) => r.id)).not.toContain(reference.id);

    const autre = attendreReussite(await ajouterReference(candidat.id, uneReference({ accordReference: "OUI" }), contexte));
    attendreReussite(await changerStatutReference(autre.id, { statut: "PAS_DE_REPONSE" }, contexte));
    expect((await lireReferencesAPrendre(contexte)).lignes.map((r) => r.id)).not.toContain(autre.id);
  });

  it("à la prise, un contact est SUGGÉRÉ, jamais créé d'office ; il se crée ou se lie d'un geste", async () => {
    const { candidat, contexte } = await unCandidat();
    const donnees = uneReference({ accordReference: "OUI" });
    const reference = attendreReussite(await ajouterReference(candidat.id, donnees, contexte));
    const contactsAvant = await db.contact.count();

    const prise = attendreReussite(await changerStatutReference(reference.id, { statut: "PRISE" }, contexte));
    expect(prise.suggererContact).toBe(true);
    expect(prise.reference.contactId).toBeNull();
    expect(await db.contact.count()).toBe(contactsAvant);

    const convertie = attendreReussite(await creerContactDepuisReference(reference.id, contexte));
    expect(convertie.contactId).not.toBeNull();
    const contact = await db.contact.findUniqueOrThrow({ where: { id: convertie.contactId! } });
    expect(contact.email).toBe(donnees.email);
    expect(contact.nom).toBe("Martin");

    // Une seconde, liée à un contact existant ; jamais à un contact opposé.
    const seconde = attendreReussite(await ajouterReference(candidat.id, uneReference(), contexte));
    const existant = await creerContact({ proprietaireId: contexte.utilisateurId });
    const liee = attendreReussite(await lierReferenceAContact(seconde.id, existant.id, contexte));
    expect(liee.contactId).toBe(existant.id);
    const oppose = await creerContact({ proprietaireId: contexte.utilisateurId, optOut: true });
    attendreEchec(await lierReferenceAContact(seconde.id, oppose.id, contexte));
  });

  it("une référence ne réserve AUCUN contact et ne crée aucun échange", async () => {
    const { candidat, contexte } = await unCandidat();
    const existant = await creerContact({ proprietaireId: contexte.utilisateurId });
    const reference = attendreReussite(await ajouterReference(candidat.id, uneReference({ accordReference: "OUI" }), contexte));
    attendreReussite(await lierReferenceAContact(reference.id, existant.id, contexte));
    attendreReussite(await changerStatutReference(reference.id, { statut: "PRISE", note: "Appel fait" }, contexte, MAINTENANT));

    expect(await db.activite.count({ where: { contactId: existant.id } })).toBe(0);
    const reservations = await reservationsDesContacts([existant.id], MAINTENANT);
    expect(reservations.get(existant.id) ?? null).toBeNull();
  });

  it("l'anonymisation du candidat vide ses références, journal compris", async () => {
    const { candidat, contexte } = await unCandidat();
    const reference = attendreReussite(await ajouterReference(candidat.id, uneReference({ accordReference: "OUI", note: "Avis" }), contexte));
    attendreReussite(await anonymiserCandidat(candidat.id, contexteDe(null), MAINTENANT));
    const apres = await db.referenceCandidat.findUniqueOrThrow({ where: { id: reference.id } });
    expect(apres).toMatchObject({ nom: "Référence anonymisée", relation: null, telephone: null, email: null, note: null });
    const valeurs = await db.journalModification.findMany({ where: { objet: "REFERENCE_CANDIDAT", objetId: reference.id } });
    expect(valeurs.every((ligne) => ligne.nouvelleValeur === null && ligne.ancienneValeur === null)).toBe(true);
  });
});
