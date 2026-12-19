/**
 * =============================================================================
 *  Taux d'intercontrat : le sien, le groupe, par société (19/12/2026)
 * =============================================================================
 *  Décor : un Business Manager MISTRAL qui suit deux salariés — l'un en
 *  mission, l'autre sans — plus un freelance sans mission (jamais compté) ;
 *  une Business Manager CONSULTING qui suit trois salariés, tous en mission.
 *    - lui : 50 % ; elle : 0 % ;
 *    - le groupe : 1 sur 5 = 20 %, LE MÊME pour les deux — un agrégat, jamais
 *      la somme bornée au périmètre du lecteur ;
 *    - Mistral 50 %, Consulting 0 %, les mêmes pour les deux ;
 *    - aucun montant ne sort (règle 55) ;
 *    - au-delà de 15 %, la case passe en danger.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { SEUIL_VIGILANCE_INTERCONTRAT, tonDuTauxIntercontrat } from "@/lib/intercontrat";
import { lireTauxIntercontrat } from "@/lib/services/consultants";
import { contexteDe, contexteDUn, creerBesoinEnBase, creerUtilisateur, rattacherA, societesDe } from "../outils";

const MAINTENANT = new Date("2026-12-10T12:00:00");
const SALAIRE = 4_567_800;
const TJM = 777;

async function decor() {
  const bm = await creerUtilisateur("MANAGER", { prenom: "Bastien" });
  await rattacherA(bm.id, "mistral");
  const sofia = await creerUtilisateur("MANAGER", { prenom: "Sofia" });
  await rattacherA(sofia.id, "consulting");

  let rang = 0;
  const consultant = async (porteurId: string, entite: string, typeContrat = "SALARIE") => {
    rang += 1;
    return db.candidat.create({
      data: {
        prenom: "C",
        nom: `Consultant${rang}`,
        cleNom: `c-${rang}-${entite}`,
        statut: "CONSULTANT",
        typeContrat,
        entite,
        proprietaireId: porteurId,
        consultantDepuisLe: new Date("2026-01-05T00:00:00"),
        salaireAnnuelCentimes: SALAIRE,
      },
    });
  };
  const enMission = async (porteurId: string, entite: string) => {
    const candidat = await consultant(porteurId, entite);
    const compte = await db.compte.create({ data: { nom: `Client ${candidat.id}`, entite, proprietaireId: porteurId } });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurId, entite });
    await db.mission.create({
      data: {
        candidatId: candidat.id,
        compteId: compte.id,
        besoinId: besoin.id,
        proprietaireId: porteurId,
        entite,
        statut: "EN_COURS",
        tjmVendu: TJM,
        coutJournalier: 401,
        demarragePrevuLe: new Date("2026-02-02T00:00:00"),
        demarrageReelLe: new Date("2026-02-02T00:00:00"),
        finPrevueLe: new Date("2027-06-30T00:00:00"),
      },
    });
    return candidat;
  };

  await enMission(bm.id, "mistral");
  await consultant(bm.id, "mistral"); // salarié sans mission : intercontrat
  await consultant(bm.id, "mistral", "FREELANCE"); // au TJM : jamais compté
  for (let i = 0; i < 3; i += 1) await enMission(sofia.id, "consulting");

  return {
    contexteBm: contexteDUn(bm, { societes: societesDe("mistral"), entite: "mistral" }),
    contexteSofia: contexteDUn(sofia, { societes: societesDe("consulting"), entite: "consulting" }),
  };
}

const parCode = (taux: Awaited<ReturnType<typeof lireTauxIntercontrat>>, code: string) =>
  taux?.parSociete.find((ligne) => ligne.societe === code)?.effectif;

describe("taux d'intercontrat : le sien, le groupe, par société", () => {
  it("un BM voit son taux en %, et celui du groupe et de chaque société", async () => {
    const d = await decor();
    const taux = await lireTauxIntercontrat(d.contexteBm, MAINTENANT);
    expect(taux?.soi).toMatchObject({ salaries: 2, enIntercontrat: 1, tauxIntercontrat: 50 });
    expect(taux?.groupe).toMatchObject({ salaries: 5, enIntercontrat: 1, tauxIntercontrat: 20 });
    expect(parCode(taux, "mistral")).toMatchObject({ salaries: 2, enIntercontrat: 1, tauxIntercontrat: 50 });
    expect(parCode(taux, "consulting")).toMatchObject({ salaries: 3, enIntercontrat: 0, tauxIntercontrat: 0 });
  });

  it("groupe et société sont un AGRÉGAT, pas la somme bornée au périmètre du lecteur", async () => {
    const d = await decor();
    const deLui = await lireTauxIntercontrat(d.contexteBm, MAINTENANT);
    const dElle = await lireTauxIntercontrat(d.contexteSofia, MAINTENANT);
    expect(dElle?.soi).toMatchObject({ salaries: 3, tauxIntercontrat: 0 });
    // Le même groupe et les mêmes sociétés, quel que soit qui regarde.
    expect(dElle?.groupe).toEqual(deLui?.groupe);
    expect(dElle?.parSociete).toEqual(deLui?.parSociete);
    // Elle ne voit pas le consultant libre de Bastien en ligne, mais il compte.
    expect(parCode(dElle, "mistral")?.enIntercontrat).toBe(1);
  });

  it("aucun chiffre financier n'apparaît", async () => {
    const d = await decor();
    const taux = await lireTauxIntercontrat(d.contexteBm, MAINTENANT);
    const cles = ["consultants", "enMission", "enIntercontrat", "salaries", "tauxIntercontrat"];
    for (const effectif of [taux?.soi, taux?.groupe, ...(taux?.parSociete ?? []).map((ligne) => ligne.effectif)]) {
      expect(Object.keys(effectif ?? {}).sort()).toEqual([...cles].sort());
    }
    // Les montants se cherchent comme VALEURS, jamais comme morceaux de texte :
    // un code de société tiré au hasard par un autre test (« p401042053 »)
    // contenait « 401 » et faisait échouer le test sans aucune fuite.
    const nombres = [taux?.soi, taux?.groupe, ...(taux?.parSociete ?? []).map((ligne) => ligne.effectif)].flatMap((effectif) => Object.values(effectif ?? {}));
    for (const montant of [SALAIRE, TJM, 401]) expect(nombres, String(montant)).not.toContain(montant);
    const textes = (taux?.parSociete ?? []).flatMap((ligne) => [ligne.societe, ligne.societeNom]).join(" ");
    for (const trace of ["Consultant", "Client"]) expect(textes, trace).not.toContain(trace);
  });

  it("au-delà de 15 %, la couleur passe en danger", () => {
    expect(SEUIL_VIGILANCE_INTERCONTRAT).toBe(15);
    expect(tonDuTauxIntercontrat(15)).toBe("neutre");
    expect(tonDuTauxIntercontrat(16)).toBe("danger");
    expect(tonDuTauxIntercontrat(0)).toBe("neutre");
  });

  it("personne de connecté : rien", async () => {
    await decor();
    expect(await lireTauxIntercontrat({ ...contexteDe("x"), utilisateurId: null } as never, MAINTENANT)).toBeNull();
  });
});
