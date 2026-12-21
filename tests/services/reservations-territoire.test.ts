/**
 * =============================================================================
 *  La réservation territoriale (21/12/2026, lot « Territoires », partie B)
 * =============================================================================
 *  Dans une société, un département réservé à Alexis sort de la prospection
 *  froide de Mathys — écarté et NOMMÉ —, jamais de celle d'Alexis. Une
 *  attribution l'emporte sur la zone ; un contact sans département ou d'un
 *  département libre n'est jamais capté ; une fiche ou un doublon (aucune
 *  destination) ne sont jamais arrêtés. Le réglage est aux Founders, journalisé.
 *
 *  Une société de test À PART, recréée avant chaque test (la base de test est
 *  vidée entre deux) : les zones réservées ici ne touchent aucun autre test.
 * =============================================================================
 */

import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_COMPOSITION_PAR_DEFAUT } from "@/lib/filtres-composition";
import { FILTRES_PAR_DEFAUT, type FiltresBase } from "@/lib/filtres-prospection";
import { refusDeComposition } from "@/lib/services/porte-des-listes";
import * as prospection from "@/lib/services/prospection";
import { blocagesDeDemarchage } from "@/lib/services/reservations";
import { fixerTerritoireDuBm, lireReglageTerritoires, lireTerritoireDuContact } from "@/lib/services/reservations-territoire";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur, rattacherA, societesDe, unique } from "../outils";

const SOCIETE = `terr${unique().toLowerCase().replace(/[^a-z0-9]/g, "")}`.slice(0, 20);
const marque = `Terr${unique()}`;
type Personne = Awaited<ReturnType<typeof creerUtilisateur>>;
let founder: Personne;
let alexis: Personne;
let mathys: Personne;
let manager: Personne;

const ctx = (personne: Personne) => contexteDUn(personne, { societes: societesDe(SOCIETE), entite: SOCIETE as never });
const filtres = (): FiltresBase => ({ ...FILTRES_PAR_DEFAUT, recherche: marque, societe: "toutes" });

async function compteA(codePostal: string | null, proprietaireId: string | null = null) {
  return db.compte.create({ data: { nom: `${marque} ${unique()}`, entite: SOCIETE, codePostal, proprietaireId } });
}
async function contactA(prenom: string, compteId: string, codePostal: string | null = null, proprietaireId: string | null = null) {
  return db.contact.create({
    data: { prenom, nom: marque, compteId, codePostal, proprietaireId, entite: SOCIETE, telephone: `06${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, societes: { create: [{ societeCode: SOCIETE }] } },
  });
}

beforeEach(async () => {
  await db.societe.upsert({ where: { code: SOCIETE }, create: { code: SOCIETE, nom: `Société ${SOCIETE}` }, update: {} });
  founder = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  alexis = await creerUtilisateur("MANAGER", { prenom: "Alexis" });
  mathys = await creerUtilisateur("MANAGER", { prenom: "Mathys" });
  manager = await creerUtilisateur("MANAGER", { prenom: "Autre" });
  for (const personne of [alexis, mathys, manager]) await rattacherA(personne.id, SOCIETE);
  // Le décor commun : la Lozère et l'Aveyron réservés à Alexis.
  attendreReussite(await fixerTerritoireDuBm({ societe: SOCIETE, utilisateurId: alexis.id, departements: ["48", "12"] }, contexteDUn(founder)));
});

describe("le réglage des zones", () => {
  it("un Founder réserve des départements à un BM, journalisé ; la zone se nomme", async () => {
    const trace = await db.journalModification.findFirst({ where: { objet: "RESERVATION_TERRITOIRE", objetId: `${SOCIETE}|${alexis.id}` } });
    expect(trace?.nouvelleValeur).toContain("48 — Lozère");
    const reglage = attendreReussite(await lireReglageTerritoires(contexteDUn(founder)));
    const bm = reglage.societes.find((s) => s.code === SOCIETE)?.bms.find((b) => b.id === alexis.id);
    expect(bm?.departements.sort()).toEqual(["12", "48"]);
  });

  it("refuse un département déjà réservé à un autre BM, et le nomme", async () => {
    const refus = attendreEchec(await fixerTerritoireDuBm({ societe: SOCIETE, utilisateurId: mathys.id, departements: ["48"] }, contexteDUn(founder)));
    expect(refus.message).toContain("Alexis");
    expect(await db.reservationTerritoire.count({ where: { societeCode: SOCIETE, departement: "48", retireLe: null } })).toBe(1);
  });

  it("refuse sans la permission de répartir, et au Groupe", async () => {
    attendreEchec(await fixerTerritoireDuBm({ societe: SOCIETE, utilisateurId: mathys.id, departements: ["81"] }, contexteDUn(manager)));
    attendreEchec(await fixerTerritoireDuBm({ societe: "groupe", utilisateurId: mathys.id, departements: ["81"] }, contexteDUn(founder)));
    attendreEchec(await lireReglageTerritoires(contexteDUn(manager)));
  });

  it("retirer garde la ligne (rien ne se supprime) et libère le département", async () => {
    attendreReussite(await fixerTerritoireDuBm({ societe: SOCIETE, utilisateurId: alexis.id, departements: ["48"] }, contexteDUn(founder)));
    const aveyron = await db.reservationTerritoire.findMany({ where: { societeCode: SOCIETE, departement: "12" } });
    expect(aveyron).toHaveLength(1);
    expect(aveyron[0]?.retireLe).not.toBeNull();
    attendreReussite(await fixerTerritoireDuBm({ societe: SOCIETE, utilisateurId: mathys.id, departements: ["12"] }, contexteDUn(founder)));
    attendreReussite(await fixerTerritoireDuBm({ societe: SOCIETE, utilisateurId: mathys.id, departements: [] }, contexteDUn(founder)));
  });
});

describe("la porte du démarchage", () => {
  it("écarte et NOMME le prospect de la zone d'Alexis pour Mathys, jamais pour Alexis", async () => {
    const lozere = await contactA("Lozere", (await compteA("48000")).id);
    const propreCp = await contactA("Propre", (await compteA("75008")).id, "48100");
    const libreAilleurs = await contactA("Paris", (await compteA("75008")).id);
    const inconnu = await contactA("Inconnu", (await compteA(null)).id);

    const pourMathys = await prospection.selectionnerProspects(filtres(), ctx(mathys));
    expect(pourMathys.ordre).not.toContain(lozere.id);
    expect(pourMathys.ordre).not.toContain(propreCp.id);
    expect(pourMathys.ordre).toEqual(expect.arrayContaining([libreAilleurs.id, inconnu.id]));
    const territoires = pourMathys.exclus.territoires;
    expect(territoires.map((t) => t.nom).join(" ")).toContain("Alexis");
    expect(territoires.reduce((n, t) => n + t.nombre, 0)).toBe(2);
    const ligne = pourMathys.comptes.flatMap((c) => c.prospects).find((p) => p.id === lozere.id);
    expect(ligne?.blocage).toBe("Réservé à Alexis Martin — 48 — Lozère");

    const pourAlexis = await prospection.selectionnerProspects(filtres(), ctx(alexis));
    expect(pourAlexis.ordre).toEqual(expect.arrayContaining([lozere.id, propreCp.id, libreAilleurs.id, inconnu.id]));

    // Une fiche, un doublon (aucune destination) : jamais arrêtés par la zone.
    expect((await blocagesDeDemarchage([lozere.id], ctx(mathys), new Date())).get(lozere.id)).toBeUndefined();
    // Le badge de la fiche le dit, pour tous.
    expect(await lireTerritoireDuContact(lozere.id)).toEqual([{ parNom: "Alexis Martin", zone: "48 — Lozère" }]);
    expect(await lireTerritoireDuContact(inconnu.id)).toEqual([]);
  });

  it("un compte attribué à Mathys l'emporte sur la zone d'Alexis", async () => {
    // Attribuer un compte attribue ses contacts (cascade, règle 29).
    const sien = await contactA("Sien", (await compteA("48000", mathys.id)).id, null, mathys.id);
    const pourMathys = await prospection.selectionnerProspects(filtres(), ctx(mathys));
    expect(pourMathys.ordre).toContain(sien.id);
  });

  it("à la composition d'une liste : une case cochée par défaut, qui se décoche", async () => {
    const lozere = await contactA("Liste", (await compteA("48000")).id);
    const pourMathys = await refusDeComposition([lozere.id], FILTRES_COMPOSITION_PAR_DEFAUT, mathys.id, new Date());
    expect(pourMathys.get(lozere.id)).toEqual({ raison: expect.stringContaining("Réservé à Alexis Martin"), filtre: "exclureTerritoiresAutres" });
    expect((await refusDeComposition([lozere.id], FILTRES_COMPOSITION_PAR_DEFAUT, alexis.id, new Date())).get(lozere.id)).toBeUndefined();
    const decochee = { ...FILTRES_COMPOSITION_PAR_DEFAUT, exclureTerritoiresAutres: false };
    expect((await refusDeComposition([lozere.id], decochee, mathys.id, new Date())).get(lozere.id)).toBeUndefined();
  });
});
