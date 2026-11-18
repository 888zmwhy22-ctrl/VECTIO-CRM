/**
 * Lot « Débloquer en un clic » : chaque blocage dit ce qui manque, comment le
 * lever — et le lever débloque l'action, sans jamais contourner la règle.
 *
 * Méthode : provoquer le refus, lire le manque rendu (code, résolution),
 * le lever par le chemin que l'écran proposerait, puis refaire l'action.
 */

import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as recrutement from "@/lib/services/recrutement";
import * as candidats from "@/lib/services/candidats";
import * as positionnements from "@/lib/services/positionnements";
import * as missions from "@/lib/services/missions";
import { manqueLeve, resoudreManques } from "@/lib/services/manques";
import { manque, type ManqueAffiche } from "@/lib/manques";
import {
  attendreEchec,
  attendreReussite,
  candidatPretPourEc1,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

const passer = (id: string, etape: string, extra: Record<string, unknown> = {}) =>
  recrutement.changerEtapeCandidat(id, { etape, ...extra }, contexteDe(null));

function leManque(manques: ManqueAffiche[] | undefined, code: string): ManqueAffiche {
  const trouve = manques?.find((entree) => entree.code === code);
  expect(trouve, `le manque ${code} est rendu`).toBeDefined();
  return trouve!;
}

async function entretienMene(candidatId: string, niveau: number, avis: "GO" | "NO_GO", date = "2026-10-20T10:00") {
  const intervieweur = await creerUtilisateur();
  return recrutement.enregistrerEntretien(
    candidatId,
    {
      niveau,
      dateEntretien: date,
      intervieweurId: intervieweur.id,
      compteRendu: "Échange approfondi sur les projets récents.",
      avis,
      motifNoGo: avis === "NO_GO" ? "TECHNIQUE" : undefined,
    },
    contexteDe(null),
  );
}

const environnementAvant = process.env.ENVIRONNEMENT;
afterEach(() => {
  if (environnementAvant === undefined) delete process.env.ENVIRONNEMENT;
  else process.env.ENVIRONNEMENT = environnementAvant;
});

describe("un manque résolu sur place débloque l'action", () => {
  it("la disponibilité complétée dans la fenêtre ouvre l'EC1 d'un clic", async () => {
    const candidat = await candidatPretPourEc1();
    await db.candidat.update({ where: { id: candidat.id }, data: { disponibleLe: null } });

    const refus = attendreEchec(await passer(candidat.id, "EC1"));
    // Le message ne change pas : l'API et les écrans d'avant le lisent.
    expect(refus.message).toBe("Pour passer en EC1, il manque : la date de disponibilité.");
    const disponibilite = leManque(refus.manques, "CANDIDAT_DISPONIBILITE");
    expect(disponibilite.ficheId).toBe(candidat.id);
    expect(disponibilite.resolution).toEqual({ mode: "SUR_PLACE", editeur: "CHAMP_CANDIDAT", champ: "disponibleLe" });

    attendreReussite(await candidats.completerCandidat(candidat.id, { disponibleLe: "2026-12-01" }, contexteDe(null)));
    expect(attendreReussite(await passer(candidat.id, "EC1")).etape).toBe("EC1");
  });

  it("compléter n'efface rien, ajoute les leviers, et laisse une trace au journal", async () => {
    const candidat = await candidatPretPourEc1({ localisation: "Lyon" });

    attendreReussite(
      await candidats.completerCandidat(candidat.id, { localisation: "", leviers: ["SALAIRE"] }, contexteDe(null)),
    );

    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id }, include: { leviers: true } });
    expect(relu.localisation).toBe("Lyon");
    expect(relu.leviers.map((ligne) => ligne.levier).sort()).toEqual(["PROJET", "SALAIRE"]);
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "CANDIDAT", objetId: candidat.id, champ: "leviers" },
    });
    expect(ligne.nouvelleValeur).toContain("Salaire");
  });

  it("refuse une autorisation « titre de séjour » sans échéance, comme le formulaire", async () => {
    const candidat = await candidatPretPourEc1();
    const refus = attendreEchec(
      await candidats.completerCandidat(candidat.id, { autorisationTravail: "TITRE_SEJOUR" }, contexteDe(null)),
    );
    expect(refus.erreurs?.titreSejourJusquau).toBeDefined();
  });

  it("le CV déposé dans la fenêtre « Envoyer le CV » permet l'envoi", async () => {
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id });
    const candidat = await creerCandidatEnBase();
    const envoyer = () =>
      positionnements.positionnerCandidat(
        { besoinId: besoin.id, candidatId: candidat.id, etape: "SHOOTE" },
        contexteDe(null),
      );

    const refus = attendreEchec(await envoyer());
    expect(refus.message).toContain("Pour envoyer le CV, il manque : le CV du candidat.");
    expect(leManque(refus.manques, "CANDIDAT_CV").resolution).toEqual({
      mode: "SUR_PLACE",
      editeur: "DEPOT_DOCUMENT",
      typeDocument: "CV",
    });

    await joindreDocument(candidat.id, "CV");
    expect(attendreReussite(await envoyer()).etape).toBe("SHOOTE");
  });

  it("l'EC1 mené, enregistré dans la fenêtre, ouvre l'EC2 — jamais un EC daté dans le futur", async () => {
    const candidat = await candidatPretPourEc1();
    attendreReussite(await passer(candidat.id, "EC1"));

    const refus = attendreEchec(await passer(candidat.id, "EC2"));
    const ec1 = leManque(refus.manques, "CANDIDAT_ENTRETIEN");
    expect(ec1.niveau).toBe(1);
    expect(ec1.resolution).toEqual({ mode: "SUR_PLACE", editeur: "ENTRETIEN" });

    const futur = attendreEchec(await entretienMene(candidat.id, 1, "GO", "2099-01-01T10:00"));
    expect(futur.erreurs?.dateEntretien).toBeDefined();

    attendreReussite(await entretienMene(candidat.id, 1, "GO"));
    expect(attendreReussite(await passer(candidat.id, "EC2")).etape).toBe("EC2");
  });

  it("la remise en process, confirmée, est journalisée et débloque le passage", async () => {
    const candidat = await candidatPretPourEc1({ statut: "EN_VEILLE" });

    const refus = attendreEchec(await passer(candidat.id, "EC1"));
    expect(refus.message).toContain("plus en process");
    expect(leManque(refus.manques, "CANDIDAT_PAS_EN_PROCESS").resolution).toEqual({
      mode: "SUR_PLACE",
      editeur: "REMETTRE_EN_PROCESS",
    });

    attendreReussite(await recrutement.remettreEnProcess(candidat.id, contexteDe(null)));
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "CANDIDAT", objetId: candidat.id, champ: "statut" },
    });
    expect(ligne.nouvelleValeur).toBe("EN_PROCESS");
    attendreReussite(await passer(candidat.id, "EC1"));
  });
});

describe("on aide à satisfaire la règle, on ne la contourne jamais", () => {
  it("un « no go » est un refus, pas un manque : rien ne le lève", async () => {
    const candidat = await candidatPretPourEc1();
    attendreReussite(await passer(candidat.id, "EC1"));
    attendreReussite(await entretienMene(candidat.id, 1, "NO_GO"));

    const refus = attendreEchec(await passer(candidat.id, "EC2"));
    const noGo = leManque(refus.manques, "CANDIDAT_AVIS_NO_GO");
    expect(noGo.nature).toBe("REFUS");
    expect(noGo.resolution).toBeNull();

    expect(attendreEchec(await recrutement.remettreEnProcess(candidat.id, contexteDe(null))).message).toContain("no go");
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).statut).toBe("ECARTE");
  });

  it("une opposition au démarchage n'offre aucune remise en process", async () => {
    const candidat = await candidatPretPourEc1({ statut: "EN_VEILLE", optOut: true });

    const refus = attendreEchec(await passer(candidat.id, "EC1"));
    expect(leManque(refus.manques, "CANDIDAT_OPPOSE_DEMARCHAGE").resolution).toBeNull();
    expect(refus.manques?.some((entree) => entree.code === "CANDIDAT_PAS_EN_PROCESS")).toBe(false);
    attendreEchec(await recrutement.remettreEnProcess(candidat.id, contexteDe(null)));
  });
});

describe("les droits restent vérifiés à chaque étape", () => {
  it("sans droit sur la fiche, ni éditeur ni « aller à » : à qui demander", async () => {
    const porteur = await creerUtilisateur("RECRUTEUR", { prenom: "Inès" });
    const autre = await creerUtilisateur("RECRUTEUR");
    const candidat = await candidatPretPourEc1({ proprietaireId: porteur.id, statut: "EN_VEILLE" });
    const contexte = contexteDUn(autre);

    const [manqueResolu] = await resoudreManques(
      [manque("CANDIDAT_PAS_EN_PROCESS", "un candidat « en process »", { ficheId: candidat.id })],
      contexte,
    );
    expect(manqueResolu.resolution?.mode).toBe("DEMANDER");
    expect(manqueResolu.resolution?.mode === "DEMANDER" && manqueResolu.resolution.aQui).toContain("Inès Martin");

    // Et le service le refuse, quoi que montre l'écran.
    attendreEchec(await recrutement.remettreEnProcess(candidat.id, contexte));
    attendreEchec(await candidats.completerCandidat(candidat.id, { localisation: "Nantes" }, contexte));
  });

  it("en mode « voir comme », l'observateur ne peut rien lever", async () => {
    const candidat = await candidatPretPourEc1({ statut: "EN_VEILLE" });
    const [manqueResolu] = await resoudreManques(
      [manque("CANDIDAT_PAS_EN_PROCESS", "un candidat « en process »", { ficheId: candidat.id })],
      contexteDe(null, {
        observateur: { traceId: "trace", utilisateurId: "observateur", prenom: "Obs", nom: "Erveur", depuisLe: new Date() },
      }),
    );
    expect(manqueResolu.resolution?.mode).toBe("DEMANDER");
  });
});

describe("« aller à » : l'écran exact, et le retour quand c'est levé", () => {
  async function rPlusAvecMission() {
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Léa" });
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
    const candidat = await creerCandidatEnBase();
    await joindreDocument(candidat.id, "CV");
    const positionnement = attendreReussite(
      await positionnements.positionnerCandidat(
        { besoinId: besoin.id, candidatId: candidat.id, etape: "RT", proprietaireId: porteur.id },
        contexteDe(null),
      ),
    );
    attendreReussite(
      await positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "R_PLUS", tjmVendu: "650", demarragePrevuLe: "2026-12-01" },
        contexteDe(porteur.id),
      ),
    );
    const mission = await db.mission.findUniqueOrThrow({ where: { positionnementId: positionnement.id } });
    return { porteur, positionnement, mission };
  }

  it("quitter un R+ dont la mission existe mène à l'annulation, puis se refait", async () => {
    const { positionnement, mission } = await rPlusAvecMission();

    const refus = attendreEchec(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "RT" }, contexteDe(null)),
    );
    const aAnnuler = leManque(refus.manques, "POSITIONNEMENT_MISSION_A_ANNULER");
    expect(aAnnuler.resolution?.mode).toBe("ALLER_A");
    const adresse = aAnnuler.resolution?.mode === "ALLER_A" ? aAnnuler.resolution.adresse : "";
    expect(adresse.startsWith(`/missions/${mission.id}?`)).toBe(true);
    expect(adresse).toContain("surligner=motifAnnulation");
    expect(adresse.endsWith("#annuler-mission")).toBe(true);

    expect(attendreReussite(await manqueLeve(aAnnuler.code, mission.id, contexteDe(null)))).toBe(false);
    attendreReussite(await missions.annulerMission(mission.id, { motifAnnulation: "PROJET_GELE" }, contexteDe(null)));
    expect(attendreReussite(await manqueLeve(aAnnuler.code, mission.id, contexteDe(null)))).toBe(true);
    // Un code inconnu, ou qui n'est pas un « aller à », ne ramène jamais.
    expect(attendreReussite(await manqueLeve("CANDIDAT_CV", mission.id, contexteDe(null)))).toBe(false);
    expect(attendreReussite(await manqueLeve("N_EXISTE_PAS", mission.id, contexteDe(null)))).toBe(false);

    attendreReussite(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "RT" }, contexteDe(null)),
    );
  });

  it("sans droit sur la mission visée, pas de bouton « aller à »", async () => {
    const { mission } = await rPlusAvecMission();
    const etranger = await creerUtilisateur("RECRUTEUR");

    const [manqueResolu] = await resoudreManques(
      [manque("POSITIONNEMENT_MISSION_A_ANNULER", "l'annulation de la mission", { ficheId: mission.id })],
      contexteDUn(etranger),
    );
    expect(manqueResolu.resolution?.mode).toBe("DEMANDER");
  });

  it("une fiche qu'on ne lit pas ne ramène personne", async () => {
    const { mission } = await rPlusAvecMission();
    await db.mission.update({ where: { id: mission.id }, data: { statut: "ANNULEE_AVANT_DEMARRAGE" } });
    const etranger = await creerUtilisateur("ALTERNANT");
    expect(
      attendreReussite(await manqueLeve("POSITIONNEMENT_MISSION_A_ANNULER", mission.id, contexteDUn(etranger))),
    ).toBe(false);
  });
});

describe("l'interrupteur « Débloquer en un clic »", () => {
  it("éteint : les manques restent nommés, sans résolution, et les éditeurs refusent", async () => {
    process.env.ENVIRONNEMENT = "prod";
    const candidat = await candidatPretPourEc1({ statut: "EN_VEILLE" });

    const refus = attendreEchec(await passer(candidat.id, "EC1"));
    expect(leManque(refus.manques, "CANDIDAT_PAS_EN_PROCESS").resolution).toBeNull();
    expect(attendreEchec(await recrutement.remettreEnProcess(candidat.id, contexteDe(null))).code).toBe("INTROUVABLE");
    expect(
      attendreEchec(await candidats.completerCandidat(candidat.id, { localisation: "Nantes" }, contexteDe(null))).code,
    ).toBe("INTROUVABLE");
  });
});
