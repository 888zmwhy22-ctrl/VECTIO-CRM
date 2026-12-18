/**
 * Audit « moins de clics » (décision de Louis du 10/12/2026) : chaque geste
 * gagné est éprouvé dans les deux sens — ce qui passe, et ce qui est refusé
 * (validation, droits, « voir comme », fiche archivée ou close).
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { creerInterlocuteur, modifierChampContact } from "@/lib/services/contacts";
import { ajouterContactsAListe, listerListesModifiables } from "@/lib/services/listes";
import { relancerContact } from "@/lib/services/taches";
import { modifierChampCandidat } from "@/lib/services/candidats";
import { modifierChampBesoin } from "@/lib/services/besoins";
import { noterEchangeSourcing } from "@/lib/services/sourcing";
import { modifierChampCompte } from "@/lib/services/comptes";
import { fichesModifiables } from "@/lib/services/perimetre";
import { champsContexte, linkedinEnvoyable } from "@/lib/flunter/contexte";
import { CHAMPS_CRM, type CleChampCrm } from "@/lib/flunter/preferences";
import type { Contexte } from "@/lib/services/contexte";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

let n = 0;
const unique = () => `${Date.now()}-${++n}`;

/** Le contexte de quelqu'un, regardé en « voir comme » par un autre. */
function enVoirComme(moi: { id: string; code: string }, observateurId: string): Contexte {
  return contexteDUn(moi, { observateur: { utilisateurId: observateurId, prenom: "O", nom: "B", depuisLe: new Date() } });
}

describe("fiche contact : LinkedIn, département, séniorité sur place", () => {
  it("écrit chaque champ et le journalise ; refuse un profil déjà porté et une séniorité inconnue", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Qualif ${unique()}`, proprietaireId: moi.id });
    const profil = `https://www.linkedin.com/in/profil-${unique()}`;

    attendreReussite(await modifierChampContact(contact.id, { champ: "linkedinUrl", valeur: profil }, contexteDUn(moi)));
    attendreReussite(await modifierChampContact(contact.id, { champ: "departement", valeur: "Achats" }, contexteDUn(moi)));
    attendreReussite(await modifierChampContact(contact.id, { champ: "seniorite", valeur: "DIRECTEUR" }, contexteDUn(moi)));
    const fiche = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(fiche).toMatchObject({ linkedinUrl: profil, departement: "Achats", seniorite: "DIRECTEUR" });
    const champs = (await db.journalModification.findMany({ where: { objetId: contact.id } })).map((l) => l.champ);
    expect(champs).toEqual(expect.arrayContaining(["linkedinUrl", "departement", "seniorite"]));

    // Le même profil sur une seconde fiche : refusé, comme à la création.
    const autre = await creerContact({ nom: `Autre ${unique()}`, proprietaireId: moi.id });
    attendreEchec(await modifierChampContact(autre.id, { champ: "linkedinUrl", valeur: profil }, contexteDUn(moi)));
    attendreEchec(await modifierChampContact(autre.id, { champ: "seniorite", valeur: "PAS_UNE_SENIORITE" }, contexteDUn(moi)));
    attendreEchec(await modifierChampContact(autre.id, { champ: "linkedinUrl", valeur: "pas une adresse" }, contexteDUn(moi)));
  });

  it("refuse en « voir comme »", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `VC ${unique()}`, proprietaireId: moi.id });
    attendreEchec(await modifierChampContact(contact.id, { champ: "departement", valeur: "Vu" }, enVoirComme(moi, autre.id)));
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).departement).toBeNull();
  });
});

describe("Comptes & contacts : cocher plusieurs contacts, « Ajouter à une liste »", () => {
  it("ajoute les contacts permis et NOMME chaque écarté avec sa raison", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const liste = await db.liste.create({ data: { nom: `Campagne ${unique()}`, creeParId: moi.id } });
    const a = await creerContact({ nom: `Permis A ${unique()}`, proprietaireId: moi.id });
    const b = await creerContact({ nom: `Permis B ${unique()}`, proprietaireId: moi.id });
    const oppose = await creerContact({ nom: `Opposé ${unique()}`, proprietaireId: moi.id, optOut: true });

    const bilan = attendreReussite(await ajouterContactsAListe(liste.id, [a.id, b.id, oppose.id, a.id], contexteDUn(moi)));
    expect(bilan.ajoutes).toBe(2);
    expect(bilan.ecartes).toHaveLength(1);
    expect(bilan.ecartes[0].nom).toContain("Opposé");
    expect(bilan.ecartes[0].raison).toMatch(/opposé\(e\) au démarchage/i);
    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(2);
  });

  it("un contact hors périmètre n'entre pas et n'est pas nommé ; rien en « voir comme » ni sur la liste d'un autre", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const liste = await db.liste.create({ data: { nom: `Campagne ${unique()}`, creeParId: moi.id } });
    const sienne = await db.liste.create({ data: { nom: `La sienne ${unique()}`, creeParId: collegue.id } });
    const chezLui = await creerContact({ nom: `Secret ${unique()}`, proprietaireId: collegue.id });
    const chezMoi = await creerContact({ nom: `À moi ${unique()}`, proprietaireId: moi.id });

    const bilan = attendreReussite(await ajouterContactsAListe(liste.id, [chezLui.id], contexteDUn(moi)));
    expect(bilan.ajoutes).toBe(0);
    expect(bilan.ecartes[0].nom).not.toContain("Secret");

    attendreEchec(await ajouterContactsAListe(liste.id, [chezMoi.id], enVoirComme(moi, collegue.id)));
    attendreEchec(await ajouterContactsAListe(sienne.id, [chezMoi.id], contexteDUn(moi)));
    expect(await db.contactDansListe.count({ where: { contactId: chezMoi.id } })).toBe(0);

    // Le menu ne propose que les listes où l'on peut ajouter, aucune en « voir comme ».
    const mesListes = (await listerListesModifiables(contexteDUn(moi))).map((l) => l.id);
    expect(mesListes).toContain(liste.id);
    expect(mesListes).not.toContain(sienne.id);
    expect(await listerListesModifiables(enVoirComme(moi, collegue.id))).toEqual([]);
  });
});

describe("« Relancer » en un clic", () => {
  it("pose une relance à J+7 ouvrés, 9 h, et ne la double pas au second clic", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Relance ${unique()}`, proprietaireId: moi.id });
    const lundi = new Date(2026, 11, 7, 15, 0);

    const premiere = attendreReussite(await relancerContact(contact.id, contexteDUn(moi), lundi));
    expect(premiere.dejaPrevue).toBe(false);
    // Lundi 7 décembre + 7 jours ouvrés = mercredi 16 décembre, 9 h.
    expect(premiere.tache.echeanceLe).toEqual(new Date(2026, 11, 16, 9, 0));
    expect(premiere.tache).toMatchObject({ contactId: contact.id, assigneAId: moi.id, statut: "A_FAIRE" });

    const seconde = attendreReussite(await relancerContact(contact.id, contexteDUn(moi), lundi));
    expect(seconde).toMatchObject({ dejaPrevue: true, tache: { id: premiere.tache.id } });
    expect(await db.tache.count({ where: { contactId: contact.id } })).toBe(1);
  });

  it("refusé pour un contact opposé, en « voir comme », hors périmètre et sur une fiche archivée", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const oppose = await creerContact({ nom: `Opp ${unique()}`, proprietaireId: moi.id, optOut: true });
    const mien = await creerContact({ nom: `Mien ${unique()}`, proprietaireId: moi.id });
    const sien = await creerContact({ nom: `Sien ${unique()}`, proprietaireId: collegue.id });
    const archive = await creerContact({ nom: `Arch ${unique()}`, proprietaireId: moi.id, archiveLe: new Date() });

    expect(attendreEchec(await relancerContact(oppose.id, contexteDUn(moi))).message).toMatch(/opposé/);
    attendreEchec(await relancerContact(mien.id, enVoirComme(moi, collegue.id)));
    attendreEchec(await relancerContact(sien.id, contexteDUn(moi)));
    attendreEchec(await relancerContact(archive.id, contexteDUn(moi)));
    expect(await db.tache.count({ where: { contactId: { in: [oppose.id, mien.id, sien.id, archive.id] } } })).toBe(0);
  });
});

describe("mode appel : « + Interlocuteur »", () => {
  it("crée le contact sur le compte appelé, un portable rangé en mobile ; refuse un numéro illisible et le « voir comme »", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Standard ${unique()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: moi.id } });

    const cree = attendreReussite(
      await creerInterlocuteur(compte.id, { prenom: "Inès", nom: `Standard ${unique()}`, intitulePoste: "DAF", telephone: "06 11 22 33 44" }, contexteDUn(moi)),
    );
    expect(cree).toMatchObject({ compteId: compte.id, mobile: "06 11 22 33 44", telephone: null, intitulePoste: "DAF", optOut: false });

    const fixe = attendreReussite(
      await creerInterlocuteur(compte.id, { prenom: "Paul", nom: `Fixe ${unique()}`, telephone: "01 23 45 67 89" }, contexteDUn(moi)),
    );
    expect(fixe).toMatchObject({ telephone: "01 23 45 67 89", mobile: null });

    attendreEchec(await creerInterlocuteur(compte.id, { prenom: "Mal", nom: "Numéro", telephone: "12 34" }, contexteDUn(moi)));
    attendreEchec(await creerInterlocuteur(compte.id, { prenom: "", nom: "Sans prénom" }, contexteDUn(moi)));
    attendreEchec(await creerInterlocuteur(compte.id, { prenom: "Vu", nom: "Comme" }, enVoirComme(moi, autre.id)));
    expect(await db.contact.count({ where: { compteId: compte.id } })).toBe(2);
  });
});

describe("candidat : poste, disponibilité, localisation, prétention sur place", () => {
  it("écrit un champ à la fois, la prétention tapée en euros rangée en centimes, journalisé", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id, statut: "EN_PROCESS" });

    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "titre", valeur: "Data engineer" }, contexteDUn(moi)));
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "disponibleLe", valeur: "2027-01-04" }, contexteDUn(moi)));
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "localisation", valeur: "Lyon" }, contexteDUn(moi)));
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "pretentionSalaire", valeur: "45 000" }, contexteDUn(moi)));
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "pretentionTjm", valeur: "550" }, contexteDUn(moi)));

    const fiche = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(fiche).toMatchObject({ titre: "Data engineer", localisation: "Lyon", pretentionSalaireCentimes: 4_500_000, pretentionTjm: 550 });
    expect(fiche.disponibleLe).toEqual(new Date(2027, 0, 4));
    const champs = (await db.journalModification.findMany({ where: { objetId: candidat.id } })).map((l) => l.champ);
    expect(champs).toEqual(expect.arrayContaining(["titre", "disponibleLe", "localisation", "pretentionSalaireCentimes", "pretentionTjm"]));
  });

  it("refuse une date ou un montant illisible, un champ hors liste, le « voir comme » et une fiche archivée", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id, statut: "EN_PROCESS" });
    const archive = await creerCandidatEnBase({ proprietaireId: moi.id });
    await db.candidat.update({ where: { id: archive.id }, data: { archiveLe: new Date() } });

    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "disponibleLe", valeur: "n'importe quand" }, contexteDUn(moi)));
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "pretentionSalaire", valeur: "beaucoup" }, contexteDUn(moi)));
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "optOut", valeur: "true" }, contexteDUn(moi)));
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "proprietaireId", valeur: autre.id }, contexteDUn(moi)));
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "titre", valeur: "Vu comme" }, enVoirComme(moi, autre.id)));
    attendreEchec(await modifierChampCandidat(archive.id, { champ: "titre", valeur: "Archivé" }, contexteDUn(moi)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).titre).toBeNull();
  });

  it("la prétention ne s'écrit que par qui la voit (règle 55) ; la masquée reste intacte", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id, statut: "EN_PROCESS", pretentionSalaireCentimes: 5_000_000 });
    const base = contexteDUn(moi);
    const permissions = new Set(
      [...base.habilitation.permissions].filter(
        (p) => p !== "VOIR_REMUNERATIONS_RECRUTEMENT" && p !== "FINANCE_VOIR_COUTS" && p !== "VOIR_REMUNERATIONS_MISSIONS",
      ),
    );
    const sansRemunerations = contexteDUn(moi, { habilitation: { ...base.habilitation, permissions } });

    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "pretentionSalaire", valeur: "30000" }, sansRemunerations));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).pretentionSalaireCentimes).toBe(5_000_000);
    // Le reste de la fiche s'écrit toujours ; et qui la voit la modifie.
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "titre", valeur: "Architecte" }, sansRemunerations));
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "pretentionSalaire", valeur: "52000" }, base));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).pretentionSalaireCentimes).toBe(5_200_000);
  });
});

describe("liste des candidats : « Noter » un échange", () => {
  it("consigne l'appel sur le candidat ; refusé pour un opposé et en « voir comme »", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id, statut: "EN_PROCESS" });
    const oppose = await creerCandidatEnBase({ proprietaireId: moi.id, optOut: true });
    const quand = new Date(2026, 11, 10, 11, 30);

    attendreReussite(await noterEchangeSourcing(candidat.id, { typeEchange: "SMS", note: "Dispo en janvier" }, contexteDUn(moi), quand));
    const echange = await db.activite.findFirstOrThrow({ where: { candidatId: candidat.id } });
    expect(echange).toMatchObject({ type: "SMS", compteRendu: "Dispo en janvier", auteurId: moi.id });
    expect(echange.dateActivite).toEqual(quand);

    attendreEchec(await noterEchangeSourcing(oppose.id, { typeEchange: "APPEL" }, contexteDUn(moi), quand));
    attendreEchec(await noterEchangeSourcing(candidat.id, { typeEchange: "APPEL" }, enVoirComme(moi, autre.id), quand));
    expect(await db.activite.count({ where: { candidatId: { in: [candidat.id, oppose.id] } } })).toBe(1);
  });
});

describe("besoin : TJM, démarrage, durée, compétences sur place", () => {
  it("écrit et journalise ; refuse une fourchette inversée, le statut, un besoin clos, le « voir comme »", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Client ${unique()}`);
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: moi.id });
    const clos = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: moi.id, statut: "PERDU" });

    attendreReussite(await modifierChampBesoin(besoin.id, { champ: "tjmMin", valeur: "500" }, contexteDUn(moi)));
    attendreReussite(await modifierChampBesoin(besoin.id, { champ: "tjmMax", valeur: "650" }, contexteDUn(moi)));
    attendreReussite(await modifierChampBesoin(besoin.id, { champ: "dateDebut", valeur: "2027-02-01" }, contexteDUn(moi)));
    attendreReussite(await modifierChampBesoin(besoin.id, { champ: "dureeMois", valeur: "6" }, contexteDUn(moi)));
    attendreReussite(await modifierChampBesoin(besoin.id, { champ: "competences", valeur: "Spark, Kafka" }, contexteDUn(moi)));
    const fiche = await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } });
    expect(fiche).toMatchObject({ tjmMin: 500, tjmMax: 650, dureeMois: 6, competences: "Spark, Kafka", statut: "OUVERT" });
    expect(fiche.dateDebut).toEqual(new Date(2027, 1, 1));
    expect((await db.journalModification.findMany({ where: { objetId: besoin.id } })).map((l) => l.champ)).toEqual(
      expect.arrayContaining(["tjmMin", "tjmMax", "dateDebut", "dureeMois", "competences"]),
    );

    expect(attendreEchec(await modifierChampBesoin(besoin.id, { champ: "tjmMin", valeur: "800" }, contexteDUn(moi))).message).toMatch(/dépasse/);
    attendreEchec(await modifierChampBesoin(besoin.id, { champ: "statut", valeur: "R_PLUS" }, contexteDUn(moi)));
    attendreEchec(await modifierChampBesoin(besoin.id, { champ: "proprietaireId", valeur: autre.id }, contexteDUn(moi)));
    attendreEchec(await modifierChampBesoin(clos.id, { champ: "tjmMin", valeur: "400" }, contexteDUn(moi)));
    attendreEchec(await modifierChampBesoin(besoin.id, { champ: "dureeMois", valeur: "9" }, enVoirComme(moi, autre.id)));
    attendreEchec(await modifierChampBesoin(besoin.id, { champ: "dureeMois", valeur: "9" }, contexteDUn(autre)));
    expect((await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } })).dureeMois).toBe(6);
  });
});

describe("liste des comptes : statut, type, secteur dans la case", () => {
  it("passe par `modifierChampCompte` ; jamais le porteur ; rien en « voir comme »", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const cree = await creerCompte(`Prospect ${unique()}`);
    const compte = await db.compte.update({ where: { id: cree.id }, data: { proprietaireId: moi.id } });

    attendreReussite(await modifierChampCompte(compte.id, { champ: "secteur", valeur: "Banque" }, contexteDUn(moi)));
    attendreReussite(await modifierChampCompte(compte.id, { champ: "typeCompte", valeur: "ESN_CONCURRENT" }, contexteDUn(moi)));
    expect(await db.compte.findUniqueOrThrow({ where: { id: compte.id } })).toMatchObject({ secteur: "Banque", typeCompte: "ESN_CONCURRENT" });
    attendreEchec(await modifierChampCompte(compte.id, { champ: "proprietaireId", valeur: autre.id }, contexteDUn(moi)));
    attendreEchec(await modifierChampCompte(compte.id, { champ: "secteur", valeur: "Vu" }, enVoirComme(moi, autre.id)));

    // La décision d'écran est celle du service : modifiable par moi, pas en « voir comme ».
    expect((await fichesModifiables(contexteDUn(moi), "COMPTE", [compte])).has(compte.id)).toBe(true);
    expect((await fichesModifiables(enVoirComme(moi, autre.id), "COMPTE", [compte])).has(compte.id)).toBe(false);
  });
});

describe("Flunter : le profil LinkedIn part dans « LinkedIn (CRM) »", () => {
  const tous = new Set<CleChampCrm>(CHAMPS_CRM.map((c) => c.cle));
  const faits = { tentatives: { nombre: 0, derniereLe: null }, dernier: null, societe: null, accroche: null };

  it("le champ est au catalogue, rempli avec l'adresse entière quand elle existe, vide sinon", () => {
    expect(CHAMPS_CRM.find((c) => c.cle === "crmLinkedin")?.libelle).toBe("LinkedIn (CRM)");
    const url = "https://www.linkedin.com/in/camille-riviere-12345";
    expect(champsContexte({ ...faits, linkedin: url }, tous).crmLinkedin).toBe(url);
    expect(champsContexte({ ...faits, linkedin: null }, tous).crmLinkedin).toBe("");
    // Une adresse ne se coupe pas : trop longue ou qui n'en est pas une, elle part vide.
    expect(linkedinEnvoyable(`https://www.linkedin.com/in/${"x".repeat(600)}`)).toBe("");
    expect(linkedinEnvoyable("linkedin camille")).toBe("");
    // Un champ que Flunter n'a pas n'est jamais écrit.
    expect(champsContexte({ ...faits, linkedin: url }, new Set<CleChampCrm>(["crmContexte"]))).not.toHaveProperty("crmLinkedin");
  });
});
