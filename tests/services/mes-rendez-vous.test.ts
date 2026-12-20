/**
 * « MES RDV » (Tableau de bord, décision de Louis du 16/12/2026, partie B).
 *   · « Moi » : mes rendez-vous ; « Mon équipe » : les miens et ceux de ma
 *     descendance — jamais d'un pair ni d'un supérieur ;
 *   · un rendez-vous se lit comme son contact : hors périmètre, il est absent ;
 *   · chaque état a son libellé — Prévu, Effectué, No-show, Annulé — et le
 *     filtre par état ne garde que lui ;
 *   · l'ordre : les « Prévu » à venir, le plus proche d'abord, puis le passé,
 *     le plus récent d'abord ; la prochaine action est la relance ouverte.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ETATS_MES_RENDEZ_VOUS, libelle } from "@/lib/referentiels";
import { lireMesRendezVous } from "@/lib/services/mes-rendez-vous";
import { contexteDe, contexteDuCode, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 16, 10, 0);

async function rdv(
  auteurId: string,
  contact: { id: string; compteId: string | null },
  jour: string,
  etatRendezVous: "PRIS" | "REALISE" | "ANNULE" | "NON_HONORE",
  compteRendu: string | null = null,
) {
  return db.activite.create({
    data: {
      type: "RDV",
      sujet: `RDV ${jour}`,
      dateActivite: new Date(`${jour}T10:00:00`),
      contactId: contact.id,
      compteId: contact.compteId,
      auteurId,
      etapeBusiness: "P_PLUS",
      etatRendezVous,
      compteRendu,
    },
  });
}

const contexteManager = (id: string) => contexteDe(id, contexteDuCode("MANAGER"));

describe("« Moi » et « Mon équipe »", () => {
  it("Moi = mes RDV ; Mon équipe = les miens et ceux de ma descendance, jamais d'un pair", async () => {
    const chef = await creerUtilisateur("MANAGER", { prenom: "Chef" });
    const membre = await creerUtilisateur("MANAGER", { responsableId: chef.id, prenom: "Membre" });
    const pair = await creerUtilisateur("MANAGER", { prenom: "Pair" });
    const compte = await creerCompte("Mes RDV Atlas");
    const deChef = await creerContact({ compteId: compte.id, proprietaireId: chef.id });
    const deMembre = await creerContact({ compteId: compte.id, proprietaireId: membre.id });
    const duPair = await creerContact({ compteId: compte.id, proprietaireId: pair.id });

    const a = await rdv(chef.id, deChef, "2026-12-18", "PRIS");
    const b = await rdv(membre.id, deMembre, "2026-12-19", "PRIS");
    const c = await rdv(pair.id, duPair, "2026-12-20", "PRIS");

    const moi = await lireMesRendezVous(contexteManager(chef.id), { portee: "moi" }, MAINTENANT);
    expect(moi.lignes.map((l) => l.id)).toEqual([a.id]);

    const equipe = await lireMesRendezVous(contexteManager(chef.id), { portee: "equipe" }, MAINTENANT);
    expect(equipe.lignes.map((l) => l.id).sort()).toEqual([a.id, b.id].sort());
    expect(equipe.lignes.map((l) => l.id)).not.toContain(c.id);

    // Le membre ne voit pas son chef, même en « Mon équipe ».
    const duMembre = await lireMesRendezVous(contexteManager(membre.id), { portee: "equipe" }, MAINTENANT);
    expect(duMembre.lignes.map((l) => l.id)).toEqual([b.id]);
  });

  it("par défaut, « Moi »", async () => {
    const seul = await creerUtilisateur("MANAGER");
    expect((await lireMesRendezVous(contexteManager(seul.id), {}, MAINTENANT)).portee).toBe("moi");
    expect((await lireMesRendezVous(contexteManager(seul.id), { portee: "n-importe" }, MAINTENANT)).portee).toBe("moi");
  });
});

describe("un rendez-vous se lit comme son contact", () => {
  it("mon RDV chez un contact hors de mon périmètre est absent", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const compteAutre = await creerCompte("Mes RDV Hors champ");
    await db.compte.update({ where: { id: compteAutre.id }, data: { proprietaireId: autre.id } });
    const horsChamp = await creerContact({ compteId: compteAutre.id, proprietaireId: autre.id });
    const compte = await creerCompte("Mes RDV Visible");
    const visible = await creerContact({ compteId: compte.id, proprietaireId: moi.id });

    const cache = await rdv(moi.id, horsChamp, "2026-12-18", "PRIS");
    const vu = await rdv(moi.id, visible, "2026-12-18", "PRIS");

    const lu = await lireMesRendezVous(contexteManager(moi.id), {}, MAINTENANT);
    expect(lu.lignes.map((l) => l.id)).toContain(vu.id);
    expect(lu.lignes.map((l) => l.id)).not.toContain(cache.id);
    expect(lu.total).toBe(1);
  });
});

describe("les états, l'ordre, le filtre et ce que dit chaque ligne", () => {
  it("Prévu, Effectué, No-show, Annulé ; les Prévu à venir d'abord, puis le passé du plus récent au plus ancien", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const maisonMere = await creerCompte("Mes RDV Groupe Vega");
    const compte = await creerCompte("Mes RDV Vega France");
    await db.compte.update({ where: { id: compte.id }, data: { compteParentId: maisonMere.id } });
    const contact = await creerContact({ compteId: compte.id, proprietaireId: moi.id, prenom: "Iris", nom: "Valmont" });
    await db.contact.update({ where: { id: contact.id }, data: { intitulePoste: "DSI" } });
    await db.tache.create({
      data: { titre: "Relancer Iris", echeanceLe: new Date(2026, 11, 23, 9), statut: "A_FAIRE", priorite: "NORMALE", contactId: contact.id, assigneAId: moi.id },
    });

    const loin = await rdv(moi.id, contact, "2026-12-30", "PRIS");
    const proche = await rdv(moi.id, contact, "2026-12-17", "PRIS");
    const aConclure = await rdv(moi.id, contact, "2026-12-15", "PRIS");
    const fait = await rdv(moi.id, contact, "2026-12-10", "REALISE", "Bonne écoute, besoin data en 2027");
    const absent = await rdv(moi.id, contact, "2026-12-08", "NON_HONORE");
    const annule = await rdv(moi.id, contact, "2026-12-05", "ANNULE");

    const lu = await lireMesRendezVous(contexteManager(moi.id), {}, MAINTENANT);
    expect(lu.lignes.map((l) => l.id)).toEqual([proche.id, loin.id, aConclure.id, fait.id, absent.id, annule.id]);
    expect(lu.lignes.map((l) => libelle(ETATS_MES_RENDEZ_VOUS, l.etat))).toEqual([
      "Prévu", "Prévu", "Prévu", "Effectué", "No-show", "Annulé",
    ]);
    expect(lu.lignes.map((l) => l.aVenir)).toEqual([true, true, false, false, false, false]);
    expect(ETATS_MES_RENDEZ_VOUS.map((e) => [e.valeur, e.ton])).toEqual([
      ["PRIS", "neutre"], ["REALISE", "succes"], ["NON_HONORE", "danger"], ["ANNULE", "danger"],
    ]);

    const ligne = lu.lignes.find((l) => l.id === fait.id)!;
    expect(ligne.compte).toMatchObject({ nom: "Mes RDV Vega France", maisonMere: { nom: "Mes RDV Groupe Vega" } });
    expect(ligne.contact).toMatchObject({ id: contact.id, nom: "Iris Valmont", fonction: "DSI" });
    expect(ligne.information).toBe("Bonne écoute, besoin data en 2027");
    expect(ligne.action).toMatchObject({ titre: "Relancer Iris" });
    // Aucun chiffre financier dans une ligne.
    expect(Object.keys(ligne).filter((cle) => /tjm|marge|montant|ca\b|cout/i.test(cle))).toEqual([]);

    const noShow = await lireMesRendezVous(contexteManager(moi.id), { statut: "NON_HONORE" }, MAINTENANT);
    expect(noShow.lignes.map((l) => l.id)).toEqual([absent.id]);
    const prevus = await lireMesRendezVous(contexteManager(moi.id), { statut: "PRIS" }, MAINTENANT);
    expect(prevus.lignes.map((l) => l.id)).toEqual([proche.id, loin.id, aConclure.id]);
  });

  it("au-delà du nombre demandé, la liste s'arrête et le total dit le reste", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte("Mes RDV Borne");
    const contact = await creerContact({ compteId: compte.id, proprietaireId: moi.id });
    for (const jour of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-20"]) await rdv(moi.id, contact, jour, "REALISE");
    const lu = await lireMesRendezVous(contexteManager(moi.id), { nombre: 2 }, MAINTENANT);
    expect(lu.lignes).toHaveLength(2);
    expect(lu.total).toBe(4);
  });
});

describe("la colonne Client : le compte du RDV, sinon celui du contact (correctif du 20/12/2026)", () => {
  it("un RDV consigné sans compte montre le compte ACTUEL du contact, sans rien écrire", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const maisonMere = await creerCompte("Mes RDV Groupe Orion");
    const compte = await creerCompte("Mes RDV Orion Lyon");
    await db.compte.update({ where: { id: compte.id }, data: { compteParentId: maisonMere.id } });
    // Le contact n'avait pas de compte quand le RDV a été consigné…
    const contact = await creerContact({ compteId: null, proprietaireId: moi.id });
    const sansCompte = await rdv(moi.id, contact, "2026-12-18", "PRIS");
    // … puis on l'y a rattaché.
    await db.contact.update({ where: { id: contact.id }, data: { compteId: compte.id } });

    const lu = await lireMesRendezVous(contexteManager(moi.id), {}, MAINTENANT);
    const ligne = lu.lignes.find((l) => l.id === sansCompte.id)!;
    expect(ligne.compte).toMatchObject({ id: compte.id, nom: "Mes RDV Orion Lyon", maisonMere: { nom: "Mes RDV Groupe Orion" } });
    // Affichage seul : le compte propre du RDV (périmètre, entonnoir) ne bouge pas.
    const relu = await db.activite.findUniqueOrThrow({ where: { id: sansCompte.id }, select: { compteId: true } });
    expect(relu.compteId).toBeNull();
  });

  it("le compte propre du RDV prime sur celui du contact", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const ancien = await creerCompte("Mes RDV Ancien employeur");
    const nouveau = await creerCompte("Mes RDV Nouvel employeur");
    const contact = await creerContact({ compteId: ancien.id, proprietaireId: moi.id });
    const pris = await rdv(moi.id, contact, "2026-12-18", "PRIS");
    await db.contact.update({ where: { id: contact.id }, data: { compteId: nouveau.id } });

    const lu = await lireMesRendezVous(contexteManager(moi.id), {}, MAINTENANT);
    expect(lu.lignes.find((l) => l.id === pris.id)!.compte).toMatchObject({ id: ancien.id });
  });

  it("ni le RDV ni le contact n'ont de compte : « — » (null) ; un compte supprimé n'est pas montré", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ compteId: null, proprietaireId: moi.id });
    const sans = await rdv(moi.id, contact, "2026-12-18", "PRIS");
    const autre = await creerContact({ compteId: null, proprietaireId: moi.id });
    const supprime = await rdv(moi.id, autre, "2026-12-19", "PRIS");
    const cache = await creerCompte("Mes RDV Supprimé");
    await db.compte.update({ where: { id: cache.id }, data: { archiveLe: new Date(), supprimeLe: new Date() } });
    await db.contact.update({ where: { id: autre.id }, data: { compteId: cache.id } });

    const lu = await lireMesRendezVous(contexteManager(moi.id), {}, MAINTENANT);
    expect(lu.lignes.find((l) => l.id === sans.id)!.compte).toBeNull();
    expect(lu.lignes.find((l) => l.id === supprime.id)!.compte).toBeNull();
  });
});
