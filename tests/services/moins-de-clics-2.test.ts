/**
 * Audit « moins de clics », lignes 11 à 15 (décision de Louis du 10/12/2026) :
 * chaque geste est éprouvé dans les deux sens — ce qui passe, et ce qui est
 * refusé (validation, droits, « voir comme », fiche close).
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as objectifs from "@/lib/services/objectifs";
import { modifierChampMission } from "@/lib/services/missions";
import { sortirContactsDeListe } from "@/lib/services/listes";
import { inviterCommeCollegue } from "@/lib/services/utilisateurs";
import { deposerDocument } from "@/lib/services/documents";
import { listerConsultants } from "@/lib/services/consultants";
import { fichesModifiables } from "@/lib/services/perimetre";
import type { Contexte } from "@/lib/services/contexte";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerAgenceEnBase,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerLeCreateurDuCrm,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

let n = 0;
const unique = () => `${Date.now()}-${++n}`;

function enVoirComme(moi: { id: string; code: string }, observateurId: string): Contexte {
  return contexteDUn(moi, { observateur: { utilisateurId: observateurId, prenom: "O", nom: "B", depuisLe: new Date() } });
}

// -----------------------------------------------------------------------------
//  11. Reconduire le mois précédent
// -----------------------------------------------------------------------------

describe("objectifs : reconduire le mois précédent", () => {
  const LE_10_DECEMBRE = new Date(2026, 11, 10, 10);
  const fixer = (ctx: Contexte, utilisateurId: string, debutPeriode: string, cible: string, indicateur = "RT") =>
    objectifs.fixerObjectif({ utilisateurId, periodicite: "MOIS", debutPeriode, indicateur, cible }, ctx, LE_10_DECEMBRE);
  const valeurDuMois = async (utilisateurId: string, indicateur: string, annee: number, mois: number) =>
    (
      await db.objectifMensuel.findFirst({
        where: { mois, objectif: { utilisateurId, indicateur, annee } },
        select: { valeur: true },
      })
    )?.valeur ?? null;

  it("recopie décembre sur janvier, sans remplacer un mois déjà fixé, journalisé", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const a = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    const b = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    const ctx = contexteDUn(founder);
    attendreReussite(await fixer(ctx, a.id, "2026-12-01", "4"));
    attendreReussite(await fixer(ctx, a.id, "2026-12-01", "20", "COLD_CALL"));
    attendreReussite(await fixer(ctx, b.id, "2026-12-01", "3"));
    attendreReussite(await fixer(ctx, b.id, "2027-01-01", "9"));

    const bilan = attendreReussite(
      await objectifs.reconduireObjectifsMoisPrecedent({ debutPeriode: "2027-01-01" }, ctx, LE_10_DECEMBRE),
    );
    expect(bilan.reconduits).toBeGreaterThanOrEqual(2);
    expect(bilan.dejaFixes).toBeGreaterThanOrEqual(1);
    expect(await valeurDuMois(a.id, "RT", 2027, 1)).toBe(BigInt(4));
    expect(await valeurDuMois(a.id, "COLD_CALL", 2027, 1)).toBe(BigInt(20));
    expect(await valeurDuMois(b.id, "RT", 2027, 1)).toBe(BigInt(9));
    expect(await db.journalModification.count({ where: { objet: "OBJECTIF_MENSUEL", auteurId: founder.id } })).toBeGreaterThan(0);

    // Relancé, il ne refait rien.
    const encore = attendreReussite(
      await objectifs.reconduireObjectifsMoisPrecedent({ debutPeriode: "2027-01-01" }, ctx, LE_10_DECEMBRE),
    );
    expect(await valeurDuMois(a.id, "RT", 2027, 1)).toBe(BigInt(4));
    expect(encore.dejaFixes).toBeGreaterThanOrEqual(3);
  });

  it("refuse un mois passé, une date qui n'est pas un début de mois, et rien en « voir comme »", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const autre = await creerUtilisateur("FOUNDER");
    const a = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    attendreReussite(await fixer(contexteDUn(founder), a.id, "2026-12-01", "5"));

    attendreEchec(await objectifs.reconduireObjectifsMoisPrecedent({ debutPeriode: "2026-11-01" }, contexteDUn(founder), LE_10_DECEMBRE));
    attendreEchec(await objectifs.reconduireObjectifsMoisPrecedent({ debutPeriode: "2027-01-15" }, contexteDUn(founder), LE_10_DECEMBRE));
    attendreEchec(
      await objectifs.reconduireObjectifsMoisPrecedent({ debutPeriode: "2027-01-01" }, enVoirComme(founder, autre.id), LE_10_DECEMBRE),
    );
    expect(await valeurDuMois(a.id, "RT", 2027, 1)).toBeNull();
  });

  it("un Business Manager ne reconduit pas l'objectif d'un pair", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    const pair = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    attendreReussite(await fixer(contexteDUn(founder), pair.id, "2026-12-01", "6"));
    const bilan = await objectifs.reconduireObjectifsMoisPrecedent({ debutPeriode: "2027-01-01" }, contexteDUn(bm), LE_10_DECEMBRE);
    if (bilan.succes) expect(bilan.donnees.reconduits).toBe(0);
    expect(await valeurDuMois(pair.id, "RT", 2027, 1)).toBeNull();
  });
});

// -----------------------------------------------------------------------------
//  12. Corriger une mission sur place
// -----------------------------------------------------------------------------

async function uneMission(proprietaireId: string, statut = "A_DEMARRER") {
  const compte = await creerCompte(`Client ${unique()}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId });
  const candidat = await creerCandidatEnBase({ proprietaireId });
  return creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId,
    statut,
    demarragePrevuLe: new Date(2027, 0, 4),
    finPrevueLe: new Date(2027, 11, 31),
  });
}

describe("mission : démarrage, fin, lieu, télétravail sur place", () => {
  it("écrit chaque champ par modifierMission, journalisé, sans toucher aux chiffres", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const mission = await uneMission(bm.id);
    const ctx = contexteDUn(bm);

    attendreReussite(await modifierChampMission(mission.id, { champ: "lieu", valeur: "Lyon, site client" }, ctx));
    attendreReussite(await modifierChampMission(mission.id, { champ: "teletravail", valeur: "HYBRIDE" }, ctx));
    attendreReussite(await modifierChampMission(mission.id, { champ: "demarragePrevuLe", valeur: "2027-01-11" }, ctx));
    attendreReussite(await modifierChampMission(mission.id, { champ: "finPrevueLe", valeur: "2027-06-30" }, ctx));

    const apres = await db.mission.findUniqueOrThrow({ where: { id: mission.id } });
    expect(apres).toMatchObject({ lieu: "Lyon, site client", teletravail: "HYBRIDE", tjmVendu: mission.tjmVendu, coutJournalier: mission.coutJournalier });
    expect(apres.demarragePrevuLe).toEqual(new Date(2027, 0, 11));
    expect(apres.finPrevueLe).toEqual(new Date(2027, 5, 30));
    const champs = (await db.journalModification.findMany({ where: { objet: "MISSION", objetId: mission.id } })).map((l) => l.champ);
    expect(champs).toEqual(expect.arrayContaining(["lieu", "teletravail", "demarragePrevuLe", "finPrevueLe"]));
    expect(champs).not.toContain("tjmVendu");
  });

  it("refuse un chiffre, un statut, un télétravail inconnu, une fin avant le démarrage, un D+ par la date réelle", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const mission = await uneMission(bm.id);
    const ctx = contexteDUn(bm);
    for (const entree of [
      { champ: "tjmVendu", valeur: "900" },
      { champ: "coutJournalier", valeur: "100" },
      { champ: "statut", valeur: "TERMINEE" },
      { champ: "candidatId", valeur: "autre" },
      { champ: "teletravail", valeur: "TOUJOURS" },
      { champ: "finPrevueLe", valeur: "2026-01-01" },
      { champ: "demarrageReelLe", valeur: "2026-12-01" },
    ]) {
      attendreEchec(await modifierChampMission(mission.id, entree, ctx));
    }
    const inchangee = await db.mission.findUniqueOrThrow({ where: { id: mission.id } });
    expect(inchangee).toMatchObject({ tjmVendu: mission.tjmVendu, statut: "A_DEMARRER", demarrageReelLe: null });
  });

  it("refusé en « voir comme », à un collègue hors périmètre et sur une mission terminée ; l'écran le sait", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const mission = await uneMission(bm.id);
    const terminee = await uneMission(bm.id, "TERMINEE");

    attendreEchec(await modifierChampMission(mission.id, { champ: "lieu", valeur: "Paris" }, enVoirComme(bm, collegue.id)));
    attendreEchec(await modifierChampMission(mission.id, { champ: "lieu", valeur: "Paris" }, contexteDUn(collegue)));
    attendreEchec(await modifierChampMission(terminee.id, { champ: "lieu", valeur: "Paris" }, contexteDUn(bm)));
    expect((await db.mission.findUniqueOrThrow({ where: { id: mission.id } })).lieu).toBeNull();

    expect((await fichesModifiables(contexteDUn(bm), "MISSION", [mission])).has(mission.id)).toBe(true);
    expect((await fichesModifiables(contexteDUn(collegue), "MISSION", [mission])).size).toBe(0);
    expect((await fichesModifiables(enVoirComme(bm, collegue.id), "MISSION", [mission])).size).toBe(0);
  });
});

// -----------------------------------------------------------------------------
//  13. Retirer ou déplacer plusieurs contacts d'une liste
// -----------------------------------------------------------------------------

describe("liste : retirer ou déplacer plusieurs contacts", () => {
  it("retire, déplace, et laisse en place en le nommant un contact qui ne peut pas entrer ; journalisé", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const depuis = await db.liste.create({ data: { nom: `Départ ${unique()}`, creeParId: moi.id } });
    const vers = await db.liste.create({ data: { nom: `Arrivée ${unique()}`, creeParId: moi.id } });
    const [a, b, c] = await Promise.all([1, 2, 3].map((i) => creerContact({ nom: `Membre${i} ${unique()}`, proprietaireId: moi.id })));
    const oppose = await creerContact({ nom: `Opposé ${unique()}`, proprietaireId: moi.id });
    await db.contactDansListe.createMany({ data: [a, b, c, oppose].map((x) => ({ contactId: x.id, listeId: depuis.id })) });
    await db.contact.update({ where: { id: oppose.id }, data: { optOut: true } });

    const retrait = attendreReussite(await sortirContactsDeListe({ depuisListeId: depuis.id, contactIds: [a.id] }, contexteDUn(moi)));
    expect(retrait).toEqual({ traites: 1, ecartes: [] });

    const deplacement = attendreReussite(
      await sortirContactsDeListe({ depuisListeId: depuis.id, versListeId: vers.id, contactIds: [b.id, oppose.id, a.id] }, contexteDUn(moi)),
    );
    expect(deplacement.traites).toBe(1);
    expect(deplacement.ecartes.map((e) => e.nom).join(" ")).toMatch(/Opposé/);
    expect(deplacement.ecartes.map((e) => e.nom)).toContain("Contact introuvable");

    const dans = async (listeId: string) =>
      (await db.contactDansListe.findMany({ where: { listeId }, select: { contactId: true } })).map((l) => l.contactId).sort();
    expect(await dans(depuis.id)).toEqual([c.id, oppose.id].sort());
    expect(await dans(vers.id)).toEqual([b.id]);
    const trace = await db.journalModification.findFirst({ where: { objet: "CONTACT", objetId: b.id, champ: "listes" } });
    expect(trace?.nouvelleValeur).toContain(vers.nom);
  });

  it("rien en « voir comme », ni sur la liste d'un autre, ni vers la même liste", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const mienne = await db.liste.create({ data: { nom: `Mienne ${unique()}`, creeParId: moi.id } });
    const sienne = await db.liste.create({ data: { nom: `Sienne ${unique()}`, creeParId: collegue.id } });
    const contact = await creerContact({ nom: `Gardé ${unique()}`, proprietaireId: moi.id });
    await db.contactDansListe.create({ data: { contactId: contact.id, listeId: mienne.id } });

    attendreEchec(await sortirContactsDeListe({ depuisListeId: mienne.id, contactIds: [contact.id] }, enVoirComme(moi, collegue.id)));
    attendreEchec(await sortirContactsDeListe({ depuisListeId: mienne.id, contactIds: [contact.id] }, contexteDUn(collegue)));
    attendreEchec(
      await sortirContactsDeListe({ depuisListeId: mienne.id, versListeId: sienne.id, contactIds: [contact.id] }, contexteDUn(moi)),
    );
    attendreEchec(
      await sortirContactsDeListe({ depuisListeId: mienne.id, versListeId: mienne.id, contactIds: [contact.id] }, contexteDUn(moi)),
    );
    attendreEchec(await sortirContactsDeListe({ depuisListeId: mienne.id, contactIds: [] }, contexteDUn(moi)));
    expect(await db.contactDansListe.count({ where: { listeId: mienne.id } })).toBe(1);
  });
});

// -----------------------------------------------------------------------------
//  14. Inviter comme un collègue
// -----------------------------------------------------------------------------

describe("utilisateurs : inviter comme un collègue", () => {
  it("recopie responsable, agence et sociétés ; l'habilitation du collègue, ou celle choisie", async () => {
    const createur = await creerLeCreateurDuCrm();
    const chef = await creerUtilisateur("FOUNDER");
    const agence = await creerAgenceEnBase({ nom: `Lyon ${unique()}` });
    const modele = await creerUtilisateur("MANAGER", { responsableId: chef.id, agenceId: agence.id });
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: modele.id } });
    await db.utilisateurSociete.create({ data: { utilisateurId: modele.id, societeCode: "mistral" } });

    const email = `nouvelle-${unique()}@vectio.test`;
    const invitee = attendreReussite(await inviterCommeCollegue(modele.id, { prenom: "Nora", nom: "Petit", email }, contexteDUn(createur)));
    const fiche = await db.utilisateur.findUniqueOrThrow({
      where: { id: invitee.id },
      include: { societes: true },
    });
    expect(fiche).toMatchObject({ email, responsableId: chef.id, agenceId: agence.id, habilitationId: modele.habilitationId });
    expect(fiche.societes.map((s) => s.societeCode)).toEqual(["mistral"]);
    expect(await db.journalModification.count({ where: { objet: "UTILISATEUR", objetId: invitee.id } })).toBeGreaterThan(0);

    const founder = await db.habilitation.findUniqueOrThrow({ where: { code: "FOUNDER" } });
    const autre = attendreReussite(
      await inviterCommeCollegue(modele.id, { prenom: "Yanis", nom: "Roux", email: `y-${unique()}@vectio.test`, habilitationId: founder.id }, contexteDUn(createur)),
    );
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: autre.id } })).habilitationId).toBe(founder.id);
  });

  it("refuse COSMIC FOUNDER, Admin CRM hors créateur, sans permission, en « voir comme », et une adresse déjà prise", async () => {
    const createur = await creerLeCreateurDuCrm();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const bm = await creerUtilisateur("MANAGER");
    const modele = await creerUtilisateur("MANAGER");
    const [cosmic, adminCrm] = await Promise.all([
      db.habilitation.findUniqueOrThrow({ where: { code: "COSMIC_FOUNDER" } }),
      db.habilitation.findUniqueOrThrow({ where: { code: "ADMIN_CRM" } }),
    ]);
    const saisie = (habilitationId?: string) => ({ prenom: "Zoé", nom: "Blanc", email: `z-${unique()}@vectio.test`, habilitationId });

    attendreEchec(await inviterCommeCollegue(modele.id, saisie(cosmic.id), contexteDUn(createur)));
    attendreEchec(await inviterCommeCollegue(modele.id, saisie(adminCrm.id), contexteDUn(admin)));
    attendreEchec(await inviterCommeCollegue(modele.id, saisie(), contexteDUn(bm)));
    attendreEchec(await inviterCommeCollegue(modele.id, saisie(), enVoirComme(createur, admin.id)));
    attendreEchec(await inviterCommeCollegue(modele.id, { ...saisie(), email: modele.email }, contexteDUn(createur)));
    expect(await db.utilisateur.count({ where: { prenom: "Zoé", nom: "Blanc" } })).toBe(0);

    // Le créateur, lui, donne Admin CRM.
    attendreReussite(await inviterCommeCollegue(modele.id, saisie(adminCrm.id), contexteDUn(createur)));
  });
});

// -----------------------------------------------------------------------------
//  15. Déposer une pièce depuis la liste des consultants
// -----------------------------------------------------------------------------

describe("consultants : déposer une pièce depuis la ligne", () => {
  it("la ligne s'ouvre pour qui suit le consultant, jamais en « voir comme » ; le dépôt ordinaire range la pièce", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const consultant = await creerCandidatEnBase({ proprietaireId: bm.id, statut: "CONSULTANT" });

    const lus = await listerConsultants({}, contexteDe(null));
    const ligne = lus.find((c) => c.id === consultant.id);
    expect(ligne?.proprietaireId).toBe(bm.id);
    expect((await fichesModifiables(contexteDUn(bm), "CANDIDAT", [ligne!])).has(consultant.id)).toBe(true);
    expect((await fichesModifiables(enVoirComme(bm, collegue.id), "CANDIDAT", [ligne!])).size).toBe(0);

    const pdf = new TextEncoder().encode("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");
    const fichier = { nom: "dossier.pdf", tailleOctets: pdf.byteLength, contenu: pdf.buffer };
    attendreReussite(await deposerDocument({ candidatId: consultant.id, type: "DOSSIER_COMPETENCES" }, fichier, contexteDUn(bm)));
    attendreEchec(
      await deposerDocument({ candidatId: consultant.id, type: "DOSSIER_COMPETENCES" }, fichier, enVoirComme(bm, collegue.id)),
    );
    expect(await db.document.count({ where: { candidatId: consultant.id, type: "DOSSIER_COMPETENCES" } })).toBe(1);
  });
});
