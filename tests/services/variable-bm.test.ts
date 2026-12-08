/**
 * LOT B — le variable du Business Manager (décisions de Louis du 08/12/2026) :
 * une prime de 1 000 € par D+ dont la mission dure trois mois, 1 500 € à
 * l'ouverture d'un compte, 1 500 € à chaque palier de cinq consultants en
 * mission simultanément, payées le mois qui suit le trimestre d'acquisition.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { lireVersionsDeBaremes, listerBaremes } from "@/lib/services/baremes";
import { apercevoirValidation } from "@/lib/services/paie-variable";
import { calculerVariable } from "@/lib/services/variables";
import {
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";
import { etatApresDuree, jourPlusMois, moisDePaiement, premiersPaliers, type MissionDuVariable } from "@/lib/variable";

const mission = (surcharge: Partial<MissionDuVariable> = {}): MissionDuVariable => ({
  id: "m",
  compteId: "c",
  candidatId: "k",
  porteurAuDPlusId: "bm",
  statut: "EN_COURS",
  motifFin: null,
  demarrageReelLe: new Date(2026, 2, 1),
  finReelleLe: null,
  tauxOccupation: null,
  tjmVendu: 500,
  renouvellements: [],
  compteDejaClientAvantCrm: false,
  ouvreLeCompte: true,
  ...surcharge,
});

describe("la prime à trois mois", () => {
  it("l'exemple de Louis : D+ le 1er mars, trois mois le 1er juin, payée en juillet", () => {
    expect(jourPlusMois("2026-03-01", 3)).toBe("2026-06-01");
    expect(moisDePaiement("2026-06-01")).toBe("2026-07");
    const etat = etatApresDuree({ mission: mission(), moisAcquisition: 3, aujourdhui: "2026-06-01" });
    expect([etat.statut, etat.acquisLe, etat.acquisLeJour]).toEqual(["ACQUISE", "2026-06", "2026-06-01"]);
  });

  it("le trimestre suivant passe l'année : acquise en novembre, payée en janvier", () => {
    expect(moisDePaiement("2026-11-15")).toBe("2027-01");
    expect(moisDePaiement("2026-01-01")).toBe("2026-04");
  });

  it("en attente avant l'échéance, avec sa date ; perdue si la mission s'arrête avant", () => {
    const attente = etatApresDuree({ mission: mission(), moisAcquisition: 3, aujourdhui: "2026-05-31" });
    expect([attente.statut, attente.prevueLe]).toEqual(["EN_ATTENTE", "2026-06-01"]);
    const arretee = etatApresDuree({
      mission: mission({ statut: "TERMINEE", finReelleLe: new Date(2026, 4, 31) }),
      moisAcquisition: 3,
      aujourdhui: "2026-12-01",
    });
    expect([arretee.statut, arretee.motif]).toEqual(["PERDUE", "Mission arrêtée avant 3 mois"]);
    // Terminée LE jour des trois mois : elle les a faits.
    const juste = etatApresDuree({
      mission: mission({ statut: "TERMINEE", finReelleLe: new Date(2026, 5, 1) }),
      moisAcquisition: 3,
      aujourdhui: "2026-12-01",
    });
    expect(juste.statut).toBe("ACQUISE");
  });
});

describe("les paliers de consultants en mission", () => {
  const m = (candidatId: string, debut: string, fin: string | null = null) => ({ candidatId, debut, fin });

  it("chaque multiple de cinq, la première fois seulement", () => {
    const missions = [
      m("a", "2026-01-05"),
      m("b", "2026-01-05"),
      m("c", "2026-02-01"),
      m("d", "2026-02-01", "2026-03-31"),
      m("e", "2026-03-02"),
      // Retombe à 4 le 1er avril, remonte à 5 le 4 mai : pas de seconde prime.
      m("f", "2026-05-04"),
    ];
    expect(premiersPaliers({ missions, pas: 5, aujourdhui: "2026-12-01" })).toEqual([{ seuil: 5, jour: "2026-03-02", nombre: 5 }]);
  });

  it("un consultant à deux missions qui se chevauchent compte une fois", () => {
    const missions = [m("a", "2026-01-01"), m("a", "2026-02-01"), m("b", "2026-01-01"), m("c", "2026-01-01"), m("d", "2026-01-01")];
    expect(premiersPaliers({ missions, pas: 5, aujourdhui: "2026-12-01" })).toEqual([]);
  });

  it("deux paliers franchis le même jour donnent deux lignes ; rien après aujourd'hui", () => {
    const dix = Array.from({ length: 10 }, (_, n) => m(`k${n}`, "2026-04-01"));
    expect(premiersPaliers({ missions: dix, pas: 5, aujourdhui: "2026-12-01" }).map((p) => p.seuil)).toEqual([5, 10]);
    expect(premiersPaliers({ missions: dix, pas: 5, aujourdhui: "2026-03-31" })).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
//  En base : le barème du Business Manager tel que la migration le pose
// -----------------------------------------------------------------------------

const jour = (texte: string) => new Date(`${texte}T00:00:00`);

async function situationBm(nombreDeMissions: number, debut = "2026-03-01") {
  const louis = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  const bruno = await creerUtilisateur("MANAGER", { prenom: "Bruno", responsableId: louis.id });
  const poste = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_MANAGER" } });
  await db.bareme.create({
    data: {
      posteId: poste.id,
      dateEffet: "2026-01-01",
      composantes: {
        create: [
          { type: "PRIME_DEMARRAGE", active: true, montantCentimes: 100_000, moisAcquisition: 3 },
          { type: "PRIME_OUVERTURE", active: true, montantCentimes: 150_000 },
          { type: "PALIER_CONSULTANTS", active: true, montantCentimes: 150_000, pasConsultants: 5 },
        ],
      },
    },
  });
  await db.posteUtilisateur.create({ data: { utilisateurId: bruno.id, posteId: poste.id, du: "2026-01-01" } });
  const compte = await db.compte.create({ data: { nom: "Méridien" } });
  const missions = [];
  for (let n = 0; n < nombreDeMissions; n += 1) {
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bruno.id });
    const consultant = await creerCandidatEnBase({ proprietaireId: bruno.id });
    const mission = await creerMissionEnBase({
      candidatId: consultant.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: bruno.id,
      demarragePrevuLe: jour(debut),
    });
    await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: jour(debut), porteurAuDPlusId: bruno.id } });
    missions.push(mission);
  }
  return { louis, bruno, poste, missions, contexte: contexteDUn(louis) };
}

describe("le variable du Business Manager, en base", () => {
  it("une prime de D+ acquise au bout de trois mois se paie le mois qui suit le trimestre", async () => {
    const { bruno, contexte } = await situationBm(1);
    const calcul = await calculerVariable(bruno.id, 2026, new Date("2026-08-05T10:00:00"));
    const dPlus = calcul.lignes.find((ligne) => ligne.type === "PRIME_DEMARRAGE");
    expect(dPlus).toMatchObject({ statut: "ACQUISE", acquisLe: "2026-06", payableLe: "2026-07", montantCentimes: 100_000 });

    const juin = attendreReussite(await apercevoirValidation({ mois: "2026-06" }, contexte, new Date("2026-07-02T10:00:00")));
    expect(juin.lignes.filter((ligne) => ligne.type === "PRIME_DEMARRAGE")).toEqual([]);
    const juillet = attendreReussite(await apercevoirValidation({ mois: "2026-07" }, contexte, new Date("2026-08-02T10:00:00")));
    expect(juillet.lignes.filter((ligne) => ligne.type === "PRIME_DEMARRAGE").map((ligne) => ligne.montantCentimes)).toEqual([100_000]);
  });

  it("une mission arrêtée avant trois mois ne paie rien", async () => {
    const { bruno, missions } = await situationBm(1);
    await db.mission.update({ where: { id: missions[0].id }, data: { finReelleLe: jour("2026-05-20"), statut: "TERMINEE" } });
    const calcul = await calculerVariable(bruno.id, 2026, new Date("2026-08-05T10:00:00"));
    expect(calcul.lignes.find((ligne) => ligne.type === "PRIME_DEMARRAGE")?.statut).toBe("PERDUE");
  });

  it("cinq consultants en mission en même temps : un palier, payé une fois", async () => {
    const { bruno } = await situationBm(5);
    const calcul = await calculerVariable(bruno.id, 2026, new Date("2026-08-05T10:00:00"));
    const paliers = calcul.lignes.filter((ligne) => ligne.type === "PALIER_CONSULTANTS");
    expect(paliers.map((ligne) => [ligne.cle, ligne.acquisLe, ligne.payableLe, ligne.montantCentimes])).toEqual([
      [`PALIER:${bruno.id}:5`, "2026-03", "2026-04", 150_000],
    ]);
  });

  it("le barème d'un poste archivé ne paie plus et quitte la liste", async () => {
    const { contexte } = await situationBm(0);
    const bum = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_UNIT_MANAGER" } });
    await db.bareme.create({ data: { posteId: bum.id, dateEffet: "2026-01-01" } });
    expect((await lireVersionsDeBaremes([bum.id])).get(bum.id)).toHaveLength(1);
    await db.poste.update({ where: { id: bum.id }, data: { archiveLe: new Date() } });
    expect((await lireVersionsDeBaremes([bum.id])).get(bum.id)).toBeUndefined();
    const liste = attendreReussite(await listerBaremes(contexte));
    expect(liste.map((poste) => poste.code)).not.toContain("BUSINESS_UNIT_MANAGER");
  });
});
