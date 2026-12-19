/**
 * =============================================================================
 *  Le placement éclair (19/12/2026) : une mission de bout en bout en un geste
 * =============================================================================
 *  Compte → besoin → positionnement → R+ → RH+ → D+, en UNE transaction, par
 *  les mêmes règles que le parcours ordinaire : le contrat signé et la
 *  vigilance bloquent, l'ordre de mission est un rappel, les dates passées
 *  ne gonflent pas le mois en cours.
 * =============================================================================
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { PERIMETRE_TOTAL } from "@/lib/perimetre";
import { cleJour } from "@/lib/periodes";
import { lireEvenementsActivite, lireEvenementsRecrutement } from "@/lib/services/indicateurs";
import { rPlusDepuisLe } from "@/lib/services/annonces-rplus";
import { deposerVersionModele, genererDocumentMission } from "@/lib/services/documents-mission";
import { lireDocumentsDuPlacement, placerEnMission } from "@/lib/services/placement-eclair";
import { attendreEchec, attendreReussite, candidatPretPourEc1, contexteDUn, creerCompte, creerUtilisateur } from "../outils";

const panne = vi.hoisted(() => ({ active: false }));
vi.mock("@/lib/services/missions", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/services/missions")>();
  return {
    ...original,
    ecrireDPlus: async (...args: Parameters<typeof original.ecrireDPlus>) => {
      if (panne.active) throw new Error("Panne simulée au milieu du D+");
      return original.ecrireDPlus(...args);
    },
  };
});

// Les annonces en direct (règle 30) : on compte ce qui part sur le bus.
const diffusees = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/annonces", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/annonces")>();
  return {
    ...original,
    diffuserAnnonce: (...args: Parameters<typeof original.diffuserAnnonce>) => {
      diffusees.push(args[0]);
      return original.diffuserAnnonce(...args);
    },
  };
});

const PDF = new TextEncoder().encode("%PDF-1.4 pièce de test");
const fichierPdf = (nom: string) => ({ nom, tailleOctets: PDF.byteLength, contenu: PDF });
const MAINTENANT = new Date();
const ilYA = (jours: number) => cleJour(new Date(MAINTENANT.getTime() - jours * 86_400_000));

async function situation() {
  const diane = await creerUtilisateur("FOUNDER", { prenom: "Diane" });
  const bruno = await creerUtilisateur("MANAGER", { prenom: "Bruno", responsableId: diane.id });
  const candidat = await candidatPretPourEc1({ proprietaireId: bruno.id, etape: "SOURCING", statut: "EN_PROCESS" });
  return { diane, bruno, candidat, contexteBruno: contexteDUn(bruno) };
}

const SALARIE = { poste: "Data Engineer", tjmVendu: 650, contrat: "SALARIE", salaireCentimes: 5_000_000, demarrer: true };

describe("la chaîne naît en un geste", () => {
  it("crée compte, besoin, positionnement au R+, mission démarrée et candidat au RH+", async () => {
    const { bruno, candidat, contexteBruno } = await situation();

    const place = attendreReussite(
      await placerEnMission(
        { ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Client Éclair" },
        { contrat: fichierPdf("contrat.pdf") },
        contexteBruno,
        MAINTENANT,
      ),
    );

    const mission = await db.mission.findUniqueOrThrow({ where: { id: place.missionId } });
    expect(mission.statut).toBe("EN_COURS");
    expect(mission.tjmVendu).toBe(650);
    expect(mission.porteurAuDPlusId).toBe(bruno.id);
    const compte = await db.compte.findUniqueOrThrow({ where: { id: place.compteId } });
    expect(compte.nom).toBe("Client Éclair");
    expect(compte.statut).toBe("CLIENT");
    const positionnement = await db.positionnement.findUniqueOrThrow({ where: { id: mission.positionnementId! } });
    expect(positionnement.etape).toBe("R_PLUS");
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.etape).toBe("RH_PLUS");
    expect(relu.statut).toBe("CONSULTANT");
    // L'ordre de mission manque : un rappel, jamais un refus (règle 63).
    expect(place.rappels.join(" ")).toMatch(/ordre de mission/i);
  });

  it("compte le R+ et le D+ comme un parcours ordinaire, sans entretien fictif", async () => {
    const { bruno, candidat, contexteBruno } = await situation();
    const compte = await creerCompte("Client Connu");
    attendreReussite(
      await placerEnMission({ ...SALARIE, candidatId: candidat.id, compteId: compte.id }, { contrat: fichierPdf("c.pdf") }, contexteBruno, MAINTENANT),
    );

    const evenements = await lireEvenementsActivite(PERIMETRE_TOTAL, {
      debut: new Date("2020-01-01T00:00:00"),
      fin: new Date("2030-01-01T00:00:00"),
      portee: "groupe",
    });
    const deBruno = (indicateur: string) => evenements.filter((e) => e.indicateur === indicateur && e.personneId === bruno.id).length;
    expect(deBruno("R_PLUS")).toBe(1);
    expect(deBruno("D_PLUS")).toBe(1);
    expect(deBruno("BESOIN")).toBe(1);
    // Les EC sautés ne créent aucun entretien : les taux de « go » ne bougent pas.
    expect(await db.entretien.count({ where: { candidatId: candidat.id } })).toBe(0);
    const sautees = await db.journalModification.findFirst({ where: { objetId: candidat.id, champ: "etapesSautees" } });
    expect(sautees?.nouvelleValeur).toMatch(/EC1/);
  });

  it("place depuis un besoin existant, sans en créer un second", async () => {
    const { bruno, candidat, contexteBruno } = await situation();
    const compte = await creerCompte("Client du besoin");
    const besoin = await db.besoin.create({
      data: { titre: "Architecte", compteId: compte.id, proprietaireId: bruno.id, statut: "OUVERT", entite: "mistral" },
    });
    const place = attendreReussite(
      await placerEnMission(
        { candidatId: candidat.id, besoinId: besoin.id, tjmVendu: 700, contrat: "SALARIE", demarrer: false },
        {},
        contexteBruno,
        MAINTENANT,
      ),
    );
    expect(place.besoinId).toBe(besoin.id);
    expect(await db.besoin.count({ where: { compteId: compte.id } })).toBe(1);
    const mission = await db.mission.findUniqueOrThrow({ where: { id: place.missionId } });
    // Sans D+, la mission attend son démarrage ordinaire ; le contrat n'est pas encore exigé.
    expect(mission.statut).toBe("A_DEMARRER");
  });
});

describe("les dates de chaque étape", () => {
  it("une reprise datée dans le passé ne gonfle pas le mois en cours", async () => {
    const { bruno, candidat, contexteBruno } = await situation();
    const dateRPlus = ilYA(120);
    const dateDemarrage = ilYA(100);
    attendreReussite(
      await placerEnMission(
        { ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Client Ancien", dateRPlus, dateRhPlus: ilYA(110), dateDemarrage },
        { contrat: fichierPdf("c.pdf") },
        contexteBruno,
        MAINTENANT,
      ),
    );

    const business = ["BESOIN", "SHOOTE", "RT", "R_PLUS", "D_PLUS", "OUVERTURE"];
    const recrutementSuivi = ["CV_ENVOYE", "RT", "R_PLUS", "RH_PLUS"];
    // La fin des fenêtres est DEMAIN : une écriture faite après le début du
    // test doit être vue, sinon le contrôle ne prouve rien.
    const fin = new Date(Date.now() + 86_400_000);
    const faits = async (debut: Date) => [
      ...(await lireEvenementsActivite(PERIMETRE_TOTAL, { debut, fin, portee: "groupe" })).filter(
        (e) => e.personneId === bruno.id && business.includes(e.indicateur),
      ),
      ...(await lireEvenementsRecrutement(PERIMETRE_TOTAL, { debut, fin, portee: "groupe" })).filter(
        (e) => e.personneId === bruno.id && recrutementSuivi.includes(e.indicateur),
      ),
    ];
    // Le contrôle positif d'abord : sur l'année, les faits existent bien…
    expect((await faits(new Date("2020-01-01T00:00:00"))).length).toBe(10);
    // …mais aucun ne tombe dans le mois en cours.
    expect(await faits(new Date(MAINTENANT.getFullYear(), MAINTENANT.getMonth(), 1))).toEqual([]);

    const mission = await db.mission.findFirstOrThrow({ where: { candidatId: candidat.id } });
    expect(cleJour(mission.demarrageReelLe!)).toBe(dateDemarrage);
    const positionnement = await db.positionnement.findUniqueOrThrow({ where: { id: mission.positionnementId! } });
    expect(cleJour(positionnement.rPlusLe!)).toBe(dateRPlus);
    const ouverture = await db.ouvertureDeCompte.findUniqueOrThrow({ where: { compteId: mission.compteId } });
    expect(cleJour(ouverture.ouvertLe)).toBe(dateDemarrage);
  });

  it("refuse une étape datée dans le futur", async () => {
    const { candidat, contexteBruno } = await situation();
    const demain = cleJour(new Date(MAINTENANT.getTime() + 2 * 86_400_000));
    const refus = attendreEchec(
      await placerEnMission({ ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Futur", dateDemarrage: demain }, { contrat: fichierPdf("c.pdf") }, contexteBruno, MAINTENANT),
    );
    expect(refus.message).toMatch(/futur/);
    expect(await db.compte.count({ where: { nom: "Futur" } })).toBe(0);
  });
});

describe("ce qui bloque et ce qui rappelle", () => {
  it("le contrat signé est exigé au D+", async () => {
    const { candidat, contexteBruno } = await situation();
    const refus = attendreEchec(
      await placerEnMission({ ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Sans Contrat" }, {}, contexteBruno, MAINTENANT),
    );
    expect(refus.message).toMatch(/contrat/i);
    expect(await db.compte.count({ where: { nom: "Sans Contrat" } })).toBe(0);
  });

  it("un freelance sans pièces de vigilance ne démarre pas ; avec, il démarre", async () => {
    const { candidat, contexteBruno } = await situation();
    const entree = { poste: "Dev", tjmVendu: 600, contrat: "FREELANCE", tjmPropose: 450, demarrer: true, candidatId: candidat.id, nouveauCompteNom: "Client Freelance" };
    const refus = attendreEchec(await placerEnMission(entree, { contrat: fichierPdf("c.pdf") }, contexteBruno, MAINTENANT));
    expect(refus.message).toMatch(/vigilance|URSSAF/i);
    expect(await db.mission.count({ where: { candidatId: candidat.id } })).toBe(0);

    const date = ilYA(5);
    attendreReussite(
      await placerEnMission(
        { ...entree, datesPieces: { attestationVigilance: date, immatriculation: date, attestationFiscale: date, attestationRcPro: date } },
        {
          contrat: fichierPdf("c.pdf"),
          attestationVigilance: fichierPdf("urssaf.pdf"),
          immatriculation: fichierPdf("kbis.pdf"),
          attestationFiscale: fichierPdf("fiscal.pdf"),
          attestationRcPro: fichierPdf("rc.pdf"),
        },
        contexteBruno,
        MAINTENANT,
      ),
    );
    const mission = await db.mission.findFirstOrThrow({ where: { candidatId: candidat.id } });
    expect(mission.statut).toBe("EN_COURS");
    expect(await db.document.count({ where: { missionId: mission.id, type: "ATTESTATION_VIGILANCE" } })).toBe(1);
  });

  it("une autorisation de travail « Non » bloque le RH+", async () => {
    const { candidat, contexteBruno } = await situation();
    await db.candidat.update({ where: { id: candidat.id }, data: { autorisationTravail: "NON" } });
    const refus = attendreEchec(
      await placerEnMission({ ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Sans Autorisation" }, { contrat: fichierPdf("c.pdf") }, contexteBruno, MAINTENANT),
    );
    expect(refus.message).toMatch(/autorisation/i);
  });
});

describe("tout ou rien, et personne d'autre", () => {
  it("une panne au D+ ne laisse ni compte, ni besoin, ni mission", async () => {
    const { candidat, contexteBruno } = await situation();
    panne.active = true;
    try {
      await expect(
        placerEnMission({ ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Client Panne" }, { contrat: fichierPdf("c.pdf") }, contexteBruno, MAINTENANT),
      ).rejects.toThrow(/Panne/);
    } finally {
      panne.active = false;
    }
    expect(await db.compte.count({ where: { nom: "Client Panne" } })).toBe(0);
    expect(await db.mission.count({ where: { candidatId: candidat.id } })).toBe(0);
    expect(await db.document.count({ where: { candidatId: candidat.id, type: "CONTRAT" } })).toBe(0);
  });

  it("un collègue hors de la ligne ne place pas le candidat d'un autre", async () => {
    const { diane, candidat } = await situation();
    const pair = await creerUtilisateur("MANAGER", { prenom: "Pair", responsableId: diane.id });
    attendreEchec(await placerEnMission({ ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Chez Pair" }, { contrat: fichierPdf("c.pdf") }, contexteDUn(pair), MAINTENANT));
    expect(await db.compte.count({ where: { nom: "Chez Pair" } })).toBe(0);
    // Sa direction, elle, le peut.
    attendreReussite(await placerEnMission({ ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Chez Diane" }, { contrat: fichierPdf("c.pdf") }, contexteDUn(diane), MAINTENANT));
  });

  it("rien en « voir comme »", async () => {
    const { diane, bruno, candidat } = await situation();
    const observe = contexteDUn(bruno, { observateur: { utilisateurId: diane.id, prenom: "Diane", nom: "D", depuisLe: MAINTENANT } });
    attendreEchec(await placerEnMission({ ...SALARIE, candidatId: candidat.id, nouveauCompteNom: "Vu Comme" }, { contrat: fichierPdf("c.pdf") }, observe, MAINTENANT));
    expect(await db.compte.count({ where: { nom: "Vu Comme" } })).toBe(0);
  });
});

describe("les documents proposés après le placement", () => {
  async function placeDansUneSocieteNeuve() {
    const { diane, bruno, candidat, contexteBruno } = await situation();
    const code = `p${Date.now().toString().slice(-9)}`;
    await db.societe.create({ data: { code, nom: `VECTIO ${code}`, representantNom: "Jeanne LEGALE", representantQualite: "Présidente" } });
    await db.utilisateurSociete.create({ data: { utilisateurId: bruno.id, societeCode: code } });
    const place = attendreReussite(
      await placerEnMission(
        { ...SALARIE, candidatId: candidat.id, nouveauCompteNom: `Client ${code}`, entite: code },
        { contrat: fichierPdf("c.pdf") },
        contexteBruno,
        MAINTENANT,
      ),
    );
    return { diane, code, place, contexteBruno };
  }

  it("sans modèle déposé, l'écran le dit, et rien ne bloque", async () => {
    const { place, contexteBruno } = await placeDansUneSocieteNeuve();
    const lus = attendreReussite(await lireDocumentsDuPlacement(place.missionId, contexteBruno));
    expect(lus.statut).toBe("EN_COURS");
    expect(lus.documents.map((d) => d.type)).toEqual(["PTC", "ORDRE_MISSION"]);
    for (const document of lus.documents) {
      expect(document.modeleDepose).toBe(false);
      expect(document.message).toMatch(/Aucun modèle déposé/);
    }
  });

  it("avec un modèle, l'ordre de mission se génère en BROUILLON pré-rempli, sans changer la mission", async () => {
    const { place, code, contexteBruno } = await placeDansUneSocieteNeuve();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const contenu = new Uint8Array(readFileSync(path.join(process.cwd(), "modeles", "documents-mission", "mistral-ordre-mission.docx")));
    attendreReussite(await deposerVersionModele({ type: "ORDRE_MISSION", entite: code }, { nom: "m.docx", tailleOctets: contenu.byteLength, contenu }, contexteDUn(fondateur)));

    const lus = attendreReussite(await lireDocumentsDuPlacement(place.missionId, contexteBruno));
    expect(lus.documents.find((d) => d.type === "ORDRE_MISSION")?.modeleDepose).toBe(true);
    const { document } = attendreReussite(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: place.missionId }, contexteBruno));
    expect(document.modeleVersionId).not.toBeNull();
    expect(document.statut).toBe("BROUILLON");
    expect(document.missionId).toBe(place.missionId);
    expect((await db.mission.findUniqueOrThrow({ where: { id: place.missionId } })).statut).toBe("EN_COURS");
  });

  it("un freelance n'a pas d'ordre de mission proposé", async () => {
    const { candidat, contexteBruno } = await situation();
    const date = ilYA(5);
    const place = attendreReussite(
      await placerEnMission(
        { poste: "Dev", tjmVendu: 600, contrat: "FREELANCE", demarrer: false, candidatId: candidat.id, nouveauCompteNom: `Freelance ${date}-${Date.now()}` },
        {},
        contexteBruno,
        MAINTENANT,
      ),
    );
    const lus = attendreReussite(await lireDocumentsDuPlacement(place.missionId, contexteBruno));
    expect(lus.documents.map((d) => d.type)).toEqual(["PTC"]);
  });
});

describe("une reprise est silencieuse (règles 29, 30, 69)", () => {
  it("datée dans le passé : rien ne part en direct, et le rattrapage après une veille ne la rejoue pas", async () => {
    const { diane, candidat, contexteBruno } = await situation();
    diffusees.length = 0;
    const place = attendreReussite(
      await placerEnMission(
        { ...SALARIE, candidatId: candidat.id, nouveauCompteNom: `Reprise ${Date.now()}`, dateRPlus: ilYA(1), dateRhPlus: ilYA(1), dateDemarrage: ilYA(1) },
        { contrat: fichierPdf("c.pdf") },
        contexteBruno,
        MAINTENANT,
      ),
    );
    expect(diffusees).toEqual([]);

    // Un écran endormi depuis trois jours se reconnecte : son rattrapage ne
    // doit pas célébrer un R+ repris après coup.
    const mission = await db.mission.findUniqueOrThrow({ where: { id: place.missionId } });
    const rattrapees = await rPlusDepuisLe(new Date(MAINTENANT.getTime() - 3 * 86_400_000), contexteDUn(diane), 500);
    expect(rattrapees.map((r) => r.annonce.positionnementId)).not.toContain(mission.positionnementId);
  });

  it("daté aujourd'hui : le R+ s'annonce comme tout R+, et le rattrapage le connaît", async () => {
    const { diane, candidat, contexteBruno } = await situation();
    diffusees.length = 0;
    const place = attendreReussite(
      await placerEnMission({ ...SALARIE, candidatId: candidat.id, nouveauCompteNom: `Du jour ${Date.now()}` }, { contrat: fichierPdf("c.pdf") }, contexteBruno, MAINTENANT),
    );
    const mission = await db.mission.findUniqueOrThrow({ where: { id: place.missionId } });
    expect(diffusees).toEqual([{ positionnementId: mission.positionnementId }]);
    const rattrapees = await rPlusDepuisLe(new Date(MAINTENANT.getTime() - 3 * 86_400_000), contexteDUn(diane), 500);
    expect(rattrapees.map((r) => r.annonce.positionnementId)).toContain(mission.positionnementId);
  });
});
