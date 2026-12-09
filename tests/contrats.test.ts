/**
 * Lot 11b — les règles pures des contrats : quel modèle à quelle étape, la
 * vigilance d'un sous-traitant, l'échéance d'un contrat client. Sans base.
 */

import { describe, expect, it } from "vitest";
import {
  CHAMPS_JAMAIS_REMPLIS,
  champsAcompleter,
  champsDeLEtape,
  champsInconnusPourEtape,
  etatContratClient,
  etatVigilance,
  manquesVigilanceAuDPlus,
  montantPrevu,
  decrireModeleManquant,
  proposerModeles,
  vigilanceExigee,
} from "@/lib/contrats";

const modele = (id: string, etape: string | null, conditions: Partial<Record<"conditionStatut" | "conditionCadre" | "conditionContrat", string>> = {}) => ({
  id,
  etape,
  conditionStatut: conditions.conditionStatut ?? null,
  conditionCadre: conditions.conditionCadre ?? null,
  conditionContrat: conditions.conditionContrat ?? null,
});

describe("decrireModeleManquant", () => {
  it("dit le modèle qui manque avec les faits de la fiche, sans rien inventer", () => {
    expect(decrireModeleManquant("RH_PLUS", { statut: "SALARIE", contrat: "CDI", cadre: "CADRE" })).toEqual({
      constat: "Aucun modèle de contrat CDI cadre déposé",
      conditions: ["Salarié", "CDI", "Cadre"],
    });
    expect(decrireModeleManquant("RH_PLUS", { statut: "FREELANCE", contrat: null, cadre: null }).constat).toBe("Aucun modèle de contrat freelance déposé");
    // Un bon de matériel ne dépend ni du contrat ni du statut cadre.
    expect(decrireModeleManquant("PRET_MATERIEL", { statut: "SALARIE", contrat: "CDI", cadre: "CADRE" })).toEqual({
      constat: "Aucun modèle de bon de prêt de matériel déposé",
      conditions: [],
    });
    expect(decrireModeleManquant("PROPAL", { statut: null, contrat: null, cadre: null })).toEqual({
      constat: "Aucun modèle de promesse d'embauche déposé",
      conditions: [],
    });
    // Audit Business first : « de avenant » se lisait à l'écran.
    expect(decrireModeleManquant("RENOUVELLEMENT", { statut: null, contrat: null, cadre: null }).constat).toBe(
      "Aucun modèle d'avenant de renouvellement déposé",
    );
    expect(decrireModeleManquant("VARIABLE", { statut: null, contrat: null, cadre: null }).constat).toBe(
      "Aucun modèle d'annexe variable déposé",
    );
  });
});

describe("proposerModeles", () => {
  const modeles = [
    modele("cdi-cadre", "RH_PLUS", { conditionContrat: "CDI", conditionCadre: "CADRE" }),
    modele("cdd", "RH_PLUS", { conditionContrat: "CDD" }),
    modele("tous", "RH_PLUS"),
    modele("promesse", "PROPAL"),
    modele("sans-etape", null),
  ];

  it("ne retient que les modèles de l'étape dont les conditions sont tenues", () => {
    const { retenus, aRenseigner } = proposerModeles(modeles, "RH_PLUS", { statut: "SALARIE", cadre: "CADRE", contrat: "CDI" });
    expect(retenus.map((m) => m.id)).toEqual(["cdi-cadre", "tous"]);
    expect(aRenseigner).toEqual([]);
  });

  it("une condition inconnue de la fiche écarte le modèle ET se nomme", () => {
    const { retenus, aRenseigner } = proposerModeles(modeles, "RH_PLUS", { statut: "SALARIE", cadre: null, contrat: null });
    expect(retenus.map((m) => m.id)).toEqual(["tous"]);
    expect(aRenseigner).toEqual(expect.arrayContaining(["cadre ou non cadre", "CDI ou CDD"]));
  });

  it("un modèle sans étape ne se propose nulle part", () => {
    expect(proposerModeles(modeles, "D_PLUS", { statut: "FREELANCE", cadre: null, contrat: null }).retenus).toEqual([]);
  });
});

describe("champs d'un modèle", () => {
  it("naissance et sécurité sociale sont connus, mais jamais remplis (D3)", () => {
    const noms = CHAMPS_JAMAIS_REMPLIS.map((c) => c.nom);
    expect(noms).toEqual(expect.arrayContaining(["date_naissance", "lieu_naissance", "numero_securite_sociale"]));
    for (const etape of ["PROPAL", "RH_PLUS", "D_PLUS"] as const) {
      expect(champsInconnusPourEtape(noms, etape)).toEqual([]);
    }
    const aCompleter = champsAcompleter({ date_naissance: null }, ["date_naissance"], "RH_PLUS");
    expect(aCompleter).toHaveLength(1);
  });

  it("un champ hors du catalogue de l'étape est nommé", () => {
    expect(champsInconnusPourEtape(["champ_invente"], "RH_PLUS")).toEqual(["champ_invente"]);
    expect(champsDeLEtape("RH_PLUS").length).toBeGreaterThan(0);
  });
});

describe("vigilance d'un sous-traitant", () => {
  it("montant prévu = TJM d'achat × jours × occupation, en centimes", () => {
    expect(montantPrevu(500, 20, null)).toEqual({ connu: true, centimes: 1_000_000, jours: 20 });
    expect(montantPrevu(500, 20, 50)).toEqual({ connu: true, centimes: 500_000, jours: 10 });
    expect(montantPrevu(null, 20, null)).toEqual({ connu: false, raison: "TJM_ACHAT_INCONNU" });
    expect(montantPrevu(500, null, null)).toEqual({ connu: false, raison: "FIN_INCONNUE" });
  });

  it("exigée dès 5 000 € HT pour un freelance ou un porté, jamais pour un salarié", () => {
    expect(vigilanceExigee("FREELANCE", montantPrevu(499, 10, null))).toBe(false);
    expect(vigilanceExigee("FREELANCE", montantPrevu(500, 10, null))).toBe(true);
    expect(vigilanceExigee("PORTAGE", montantPrevu(500, 10, null))).toBe(true);
    expect(vigilanceExigee("SALARIE", montantPrevu(5000, 200, null))).toBe(false);
  });

  it("un montant inconnu l'exige aussi", () => {
    expect(vigilanceExigee("FREELANCE", montantPrevu(null, 200, null))).toBe(true);
  });

  it("une pièce vaut six mois depuis SA date, prévient trente jours avant", () => {
    const aujourdhui = "2026-12-03";
    const etats = etatVigilance(
      [
        { type: "ATTESTATION_VIGILANCE", datePiece: new Date("2026-06-20T12:00:00") },
        { type: "IMMATRICULATION", datePiece: new Date("2026-05-01T12:00:00") },
      ],
      { portage: false, aujourdhui },
    );
    const parType = Object.fromEntries(etats.map((e) => [e.type, e]));
    expect(parType.ATTESTATION_VIGILANCE.valableJusquau).toBe("2026-12-20");
    expect(parType.ATTESTATION_VIGILANCE.etat).toBe("A_RENOUVELER");
    expect(parType.IMMATRICULATION.etat).toBe("ECHUE");
    expect(parType.ATTESTATION_RC_PRO).toMatchObject({ etat: "MANQUANTE", obligatoire: true });
    expect(parType.ATTESTATION_FISCALE).toMatchObject({ etat: "MANQUANTE", obligatoire: true });
    expect(parType.LISTE_SALARIES_ETRANGERS).toBeUndefined();
  });

  it("le portage exige la liste des salariés étrangers", () => {
    const etats = etatVigilance([], { portage: true, aujourdhui: "2026-12-03" });
    expect(etats.find((e) => e.type === "LISTE_SALARIES_ETRANGERS")).toMatchObject({ obligatoire: true, etat: "MANQUANTE" });
  });

  it("le D+ attend une attestation valide et un Kbis de moins de trois mois", () => {
    const aujourdhui = "2026-12-03";
    const complet = etatVigilance(
      [
        { type: "ATTESTATION_VIGILANCE", datePiece: new Date("2026-11-01T12:00:00") },
        { type: "IMMATRICULATION", datePiece: new Date("2026-10-01T12:00:00") },
        { type: "ATTESTATION_FISCALE", datePiece: new Date("2026-11-01T12:00:00") },
        { type: "ATTESTATION_RC_PRO", datePiece: new Date("2026-11-01T12:00:00") },
      ],
      { portage: false, aujourdhui },
    );
    expect(manquesVigilanceAuDPlus(complet, aujourdhui)).toEqual([]);
    // 09/12/2026 : sans attestation fiscale ni RC Pro, deux manques de plus.
    const sansFiscaleNiRc = etatVigilance(
      [
        { type: "ATTESTATION_VIGILANCE", datePiece: new Date("2026-11-01T12:00:00") },
        { type: "IMMATRICULATION", datePiece: new Date("2026-10-01T12:00:00") },
      ],
      { portage: false, aujourdhui },
    );
    expect(manquesVigilanceAuDPlus(sansFiscaleNiRc, aujourdhui)).toHaveLength(2);

    const vieuxKbis = etatVigilance(
      [
        { type: "ATTESTATION_VIGILANCE", datePiece: new Date("2026-11-01T12:00:00") },
        { type: "IMMATRICULATION", datePiece: new Date("2026-08-01T12:00:00") },
        { type: "ATTESTATION_FISCALE", datePiece: new Date("2026-11-01T12:00:00") },
        { type: "ATTESTATION_RC_PRO", datePiece: new Date("2026-11-01T12:00:00") },
      ],
      { portage: false, aujourdhui },
    );
    expect(manquesVigilanceAuDPlus(vieuxKbis, aujourdhui)).toHaveLength(1);
    expect(manquesVigilanceAuDPlus(etatVigilance([], { portage: true, aujourdhui }), aujourdhui, true)).toHaveLength(5);
  });

  it("un micro-entrepreneur prouve son immatriculation sans Kbis ; un porté, par le Kbis de sa société de portage", () => {
    const aujourdhui = "2026-12-03";
    const [independant] = manquesVigilanceAuDPlus(etatVigilance([], { portage: false, aujourdhui }), aujourdhui, false).filter((m) => m.includes("immatriculation"));
    expect(independant).toContain("avis de situation INSEE (SIRENE)");
    expect(independant).toContain("carte d'artisan");
    const [porte] = manquesVigilanceAuDPlus(etatVigilance([], { portage: true, aujourdhui }), aujourdhui, true).filter((m) => m.includes("immatriculation"));
    expect(porte).toContain("Kbis de la société de portage");
  });
});

describe("contrat client", () => {
  it("rappel deux mois avant l'échéance, échu après", () => {
    expect(etatContratClient(null, "2026-12-03").etat).toBe("SANS_ECHEANCE");
    expect(etatContratClient(new Date("2027-06-30T12:00:00"), "2026-12-03")).toMatchObject({ etat: "EN_COURS", rappelDes: "2027-04-30" });
    expect(etatContratClient(new Date("2027-01-31T12:00:00"), "2026-12-03")).toMatchObject({ etat: "A_RENOUVELER", rappelDes: "2026-11-30" });
    expect(etatContratClient(new Date("2026-12-02T12:00:00"), "2026-12-03").etat).toBe("ECHU");
  });
});
