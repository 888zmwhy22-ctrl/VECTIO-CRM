/**
 * Processus de recrutement : chaque règle de passage de docs/VISION.md,
 * section 3 bis, et la façon dont le refus dit ce qui manque.
 *
 * Méthode : partir d'un candidat qui remplit TOUTES les conditions, retirer
 * UNE condition, et vérifier que le passage est refusé en la nommant.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as recrutement from "@/lib/services/recrutement";
import { ETAPES_RECRUTEMENT, NIVEAUX_ENTRETIEN, libelle, type EtapeRecrutement } from "@/lib/referentiels";
import { messageManques } from "@/lib/manques";
import {
  attendreEchec,
  attendreReussite,
  candidatPretPourEc1,
  contexteDe,
  creerCandidatEnBase,
  creerUtilisateur,
  joindreDocument,
  enProduction,
} from "../outils";

const passer = (id: string, etape: string, extra: Record<string, unknown> = {}) =>
  recrutement.changerEtapeCandidat(id, { etape, ...extra }, contexteDe(null));

/**
 * LA RÈGLE QUAND « BUSINESS FIRST » EST ÉTEINT (production, avant la recette
 * du lot S3) : tout manque bloque. Sur le poste, l'interrupteur est allumé ;
 * la fonction pure, elle, se juge dans les deux sens.
 */
async function regleEteinte(id: string, etape: EtapeRecrutement): Promise<{ message: string }> {
  const etat = await recrutement.lireEtatRecrutement(id);
  const manques = recrutement.manquesPourEtape(etat!, etape, new Date(), { rappels: false });
  expect(manques.length).toBeGreaterThan(0);
  return { message: messageManques(`Pour passer en ${libelle(ETAPES_RECRUTEMENT, etape)}`, manques) };
}

async function entretien(candidatId: string, niveau: number, avis: "GO" | "NO_GO") {
  const intervieweur = await creerUtilisateur();
  return recrutement.enregistrerEntretien(
    candidatId,
    {
      niveau,
      dateEntretien: "2026-10-20T10:00",
      intervieweurId: intervieweur.id,
      compteRendu: "Échange approfondi sur les projets récents.",
      avis,
      motifNoGo: avis === "NO_GO" ? "TECHNIQUE" : undefined,
    },
    contexteDe(null),
  );
}

describe("passage en EC1", () => {
  it("lot S3 : une fiche vide passe en EC1 — chaque manque devient un rappel, nommé", async () => {
    const candidat = await creerCandidatEnBase();

    const annonce = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));
    expect(annonce.manques.length).toBeGreaterThan(0);
    expect(annonce.manques.every((manque) => manque.rappel)).toBe(true);

    expect(attendreReussite(await passer(candidat.id, "EC1")).etape).toBe("EC1");
  });

  it("est permis quand tout est réuni, et journalisé", async () => {
    const candidat = await candidatPretPourEc1();

    const avance = attendreReussite(await passer(candidat.id, "EC1"));

    expect(avance.etape).toBe("EC1");
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "CANDIDAT", objetId: candidat.id, champ: "etape" },
    });
    expect([ligne.ancienneValeur, ligne.nouvelleValeur]).toEqual(["SOURCING", "EC1"]);
  });

  it("énumère TOUT ce qui manque sur une fiche vide", async () => {
    const candidat = await creerCandidatEnBase();

    const refus = (await regleEteinte(candidat.id, "EC1"));

    for (const manque of [
      "le CV en pièce jointe",
      "la date de disponibilité",
      "l'autorisation de travail en France",
      "le statut recherché",
      "au moins un levier",
      "la localisation",
    ]) {
      expect(refus.message).toContain(manque);
    }
  });

  it("exige le CV", async () => {
    const candidat = await candidatPretPourEc1();
    await db.document.updateMany({ where: { candidatId: candidat.id }, data: { archiveLe: new Date() } });

    const refus = (await regleEteinte(candidat.id, "EC1"));
    expect(refus.message).toBe("Pour passer en EC1, il manque : le CV en pièce jointe.");
  });

  it("exige la disponibilité", async () => {
    const candidat = await candidatPretPourEc1();
    await db.candidat.update({ where: { id: candidat.id }, data: { disponibleLe: null } });

    expect((await regleEteinte(candidat.id, "EC1")).message).toContain("la date de disponibilité");
  });

  it("refuse une autorisation de travail encore « à vérifier »", async () => {
    const candidat = await candidatPretPourEc1({ autorisationTravail: "A_VERIFIER" });

    expect((await regleEteinte(candidat.id, "EC1")).message).toContain("encore « à vérifier »");
  });

  it("refuse un titre de séjour expiré", async () => {
    const candidat = await candidatPretPourEc1({
      autorisationTravail: "TITRE_SEJOUR",
      titreSejourJusquau: new Date("2020-01-01T00:00:00"),
    });

    expect((await regleEteinte(candidat.id, "EC1")).message).toContain("a expiré le");
  });

  it("accepte un titre de séjour en cours de validité", async () => {
    const candidat = await candidatPretPourEc1({
      autorisationTravail: "TITRE_SEJOUR",
      titreSejourJusquau: new Date("2030-01-01T00:00:00"),
    });

    attendreReussite(await passer(candidat.id, "EC1"));
  });

  it("exige la prétention qui correspond au statut recherché", async () => {
    const salarie = await candidatPretPourEc1({ typeContrat: "SALARIE", pretentionSalaireCentimes: undefined });
    await db.candidat.update({ where: { id: salarie.id }, data: { pretentionSalaireCentimes: null, pretentionTjm: 600 } });
    // Un TJM ne remplace pas une prétention salariale pour un salarié.
    expect((await regleEteinte(salarie.id, "EC1")).message).toContain("la prétention salariale");

    const freelance = await candidatPretPourEc1({ typeContrat: "FREELANCE" });
    expect((await regleEteinte(freelance.id, "EC1")).message).toContain("la prétention en TJM");

    // Ouvert aux deux : l'une ou l'autre suffit.
    const ouvert = await candidatPretPourEc1({ typeContrat: "LES_DEUX" });
    attendreReussite(await passer(ouvert.id, "EC1"));
  });

  it("exige au moins un levier", async () => {
    const candidat = await candidatPretPourEc1();
    await db.levierCandidat.deleteMany({ where: { candidatId: candidat.id } });

    expect((await regleEteinte(candidat.id, "EC1")).message).toContain("au moins un levier");
  });

  it("exige la localisation", async () => {
    const candidat = await candidatPretPourEc1();
    await db.candidat.update({ where: { id: candidat.id }, data: { localisation: null } });

    expect((await regleEteinte(candidat.id, "EC1")).message).toContain("la localisation");
  });
});

describe("ordre des étapes", () => {
  it("on avance d'une étape à la fois", async () => {
    const candidat = await candidatPretPourEc1();

    const refus = attendreEchec(await passer(candidat.id, "EC2"));
    expect(refus.message).toContain("une étape à la fois");
  });

  it("revenir en arrière est permis, sans condition", async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC2" });

    expect(attendreReussite(await passer(candidat.id, "SOURCING")).etape).toBe("SOURCING");
  });

  it(`EC3 n'existe pas tant que le processus compte ${NIVEAUX_ENTRETIEN} niveaux`, async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC2" });
    await entretien(candidat.id, 2, "GO");

    expect(attendreEchec(await passer(candidat.id, "EC3")).message).toContain("n'est pas utilisée");
  });

  it("un candidat opposé au démarchage n'avance plus", async () => {
    const candidat = await candidatPretPourEc1({ optOut: true });

    expect(attendreEchec(await passer(candidat.id, "EC1")).message).toContain("opposé au démarchage");
  });
});

describe("entretiens et passage à l'EC suivant", () => {
  it("règle éteinte : l'EC suivant exige un « go » à l'EC précédent", () =>
    enProduction(async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1" });

    // Sans entretien enregistré.
    expect(attendreEchec(await passer(candidat.id, "EC2")).message).toContain("l'EC1");

    attendreReussite(await entretien(candidat.id, 1, "GO"));
    expect(attendreReussite(await passer(candidat.id, "EC2")).etape).toBe("EC2");
    }));

  it("un no go écarte le candidat, à l'étape de l'entretien, et bloque la suite", async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1" });

    attendreReussite(await entretien(candidat.id, 1, "NO_GO"));

    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect([relu.etape, relu.statut]).toEqual(["EC1", "ECARTE"]);
    expect(attendreEchec(await passer(candidat.id, "EC2")).message).toContain("plus en process");
  });

  it("un no go sans motif est refusé", async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1" });
    const intervieweur = await creerUtilisateur();

    const refus = attendreEchec(
      await recrutement.enregistrerEntretien(
        candidat.id,
        {
          niveau: 1,
          dateEntretien: "2026-10-20T10:00",
          intervieweurId: intervieweur.id,
          compteRendu: "Pas convaincant.",
          avis: "NO_GO",
        },
        contexteDe(null),
      ),
    );
    expect(refus.erreurs?.motifNoGo).toBeDefined();
  });

  it("on ne note pas l'EC2 d'un candidat qui n'est pas encore en EC2", async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1" });

    expect(attendreEchec(await entretien(candidat.id, 2, "GO")).message).toContain("Passez d'abord le candidat en EC2");
  });

  it("un entretien compte comme un contact pour la conservation RGPD", async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1" });

    attendreReussite(await entretien(candidat.id, 1, "GO"));

    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.dernierContactLe?.toISOString()).toBe(new Date("2026-10-20T10:00").toISOString());
  });
});

describe("Propal et RH+", () => {
  async function candidatEnDernierEc() {
    const candidat = await creerCandidatEnBase({ etape: `EC${NIVEAUX_ENTRETIEN}` });
    attendreReussite(await entretien(candidat.id, NIVEAUX_ENTRETIEN, "GO"));
    return candidat;
  }

  it("la Propal exige le statut et le montant proposés", async () => {
    const candidat = await candidatEnDernierEc();

    const refus = await regleEteinte(candidat.id, "PROPAL");
    expect(refus.message).toContain("le statut proposé");
    expect(refus.message).toContain("le montant proposé");

    const propal = attendreReussite(
      await passer(candidat.id, "PROPAL", { propositionContrat: "SALARIE", propositionSalaireCentimes: 5_800_000 }),
    );
    expect([propal.etape, propal.propositionSalaireCentimes]).toEqual(["PROPAL", 5_800_000]);
    expect(propal.propositionLe).not.toBeNull();
  });

  it("règle éteinte : la Propal exige un « go » au dernier entretien MENÉ, l'EC1 au moins", () =>
    enProduction(async () => {
    const candidat = await creerCandidatEnBase({ etape: `EC${NIVEAUX_ENTRETIEN}` });
    const propal = { propositionContrat: "FREELANCE", propositionTjm: 600 };

    // Aucun entretien : c'est l'EC1 qui manque, jamais l'EC2 facultatif.
    expect(attendreEchec(await passer(candidat.id, "PROPAL", propal)).message).toContain("l'EC1");

    attendreReussite(await entretien(candidat.id, 1, "GO"));
    attendreReussite(await entretien(candidat.id, 2, "NO_GO"));
    await db.candidat.update({ where: { id: candidat.id }, data: { statut: "EN_PROCESS" } });
    // Un EC2 mené compte : son « no go » ferme la Propal.
    expect(attendreEchec(await passer(candidat.id, "PROPAL", propal)).message).toContain("l'EC2");
    }));

  it("règle éteinte : passe d'EC1 directement en Propal : l'EC2 est facultatif", () =>
    enProduction(async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1" });
    const propal = { propositionContrat: "SALARIE", propositionSalaireCentimes: 5_200_000 };

    expect(attendreEchec(await passer(candidat.id, "PROPAL", propal)).message).toContain("l'EC1");

    attendreReussite(await entretien(candidat.id, 1, "GO"));
    const verification = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));
    expect(verification.etapeSuivante).toBe("EC2");
    // Ne restent que les champs de la Propal elle-même, saisis au passage.
    expect(verification.propalDirecte?.manques.map((manque) => manque.code).sort()).toEqual([
      "CANDIDAT_PROPOSITION_CONTRAT",
      "CANDIDAT_PROPOSITION_MONTANT",
    ]);

    expect(attendreReussite(await passer(candidat.id, "PROPAL", propal)).etape).toBe("PROPAL");
    }));

  it("règle éteinte : aucun autre saut : ni du Sourcing en Propal, ni de la Propal au-delà du RH+", () =>
    enProduction(async () => {
    const candidat = await creerCandidatEnBase({ etape: "SOURCING" });
    expect(attendreEchec(await passer(candidat.id, "PROPAL")).message).toContain("une étape à la fois");
    expect(recrutement.sautPermis("EC1", "RH_PLUS")).toBe(false);
    }));

  it("déjà en Propal : aucun « aller en Propal », mais la Propal se modifie (recette du 04/12/2026)", async () => {
    // Le raccourci n'avance jamais vers l'étape où l'on est, ni en arrière.
    expect(recrutement.sautPermis("PROPAL", "PROPAL")).toBe(false);
    expect(recrutement.sautPermis("RH_PLUS", "PROPAL")).toBe(false);
    const candidat = await creerCandidatEnBase({ etape: "PROPAL" });
    await db.candidat.update({ where: { id: candidat.id }, data: { propositionContrat: "SALARIE", propositionSalaireCentimes: 5_000_000 } });
    expect(attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null))).propalDirecte).toBeNull();

    // Passer en freelance vide le salaire proposé, et le journal garde l'ancien.
    const modifie = attendreReussite(
      await recrutement.modifierPropal(candidat.id, { propositionContrat: "FREELANCE", propositionTjm: "650" }, contexteDe(null)),
    );
    expect([modifie.propositionContrat, modifie.propositionTjm, modifie.propositionSalaireCentimes]).toEqual(["FREELANCE", 650, null]);
    const journal = await db.journalModification.findMany({ where: { objet: "CANDIDAT", objetId: candidat.id, champ: "propositionTjm" } });
    expect(journal.map((ligne) => ligne.nouvelleValeur)).toEqual(["650"]);

    // Un montant manquant se nomme ; après le RH+, la Propal ne se modifie plus.
    expect(attendreEchec(await recrutement.modifierPropal(candidat.id, { propositionContrat: "SALARIE" }, contexteDe(null))).message).toContain("le montant proposé");
    const signe = await creerCandidatEnBase({ etape: "RH_PLUS" });
    expect(attendreEchec(await recrutement.modifierPropal(signe.id, { propositionContrat: "SALARIE", propositionSalaireCentimes: "4000000" }, contexteDe(null))).message).toContain("fiche du consultant");
  });

  it("RH+ exige le contrat signé", async () => {
    const candidat = await creerCandidatEnBase({ etape: "PROPAL", autorisationTravail: "UE" });

    expect((await regleEteinte(candidat.id, "RH_PLUS")).message).toBe(
      "Pour passer en RH+, il manque : le contrat signé en pièce jointe.",
    );

    await joindreDocument(candidat.id, "CONTRAT");
    const signe = attendreReussite(await passer(candidat.id, "RH_PLUS"));
    expect(signe.rhPlusLe).not.toBeNull();
  });

  it("lot S3 : la Propal prend le statut recherché, le RH+ passe sans contrat (rappel, exigé au D+)", async () => {
    const candidat = await candidatEnDernierEc();
    await db.candidat.update({ where: { id: candidat.id }, data: { typeContrat: "FREELANCE", autorisationTravail: "UE" } });

    const propal = attendreReussite(await passer(candidat.id, "PROPAL"));
    expect([propal.etape, propal.propositionContrat, propal.propositionTjm]).toEqual(["PROPAL", "FREELANCE", null]);

    const signe = attendreReussite(await passer(candidat.id, "RH_PLUS"));
    expect([signe.etape, signe.statut]).toEqual(["RH_PLUS", "CONSULTANT"]);
  });

  it("lot S3 : l'autorisation de travail, rappel à l'EC1, BLOQUE le RH+ (L5221-8)", async () => {
    const candidat = await creerCandidatEnBase({ etape: "PROPAL", autorisationTravail: "A_VERIFIER" });
    await joindreDocument(candidat.id, "CONTRAT");
    expect(attendreEchec(await passer(candidat.id, "RH_PLUS")).message).toContain("encore « à vérifier »");

    await db.candidat.update({
      where: { id: candidat.id },
      data: { autorisationTravail: "TITRE_SEJOUR", titreSejourJusquau: new Date("2020-01-01T00:00:00") },
    });
    await joindreDocument(candidat.id, "TITRE_SEJOUR");
    expect(attendreEchec(await passer(candidat.id, "RH_PLUS")).message).toContain("a expiré le");
  });

  it("le RH+ fait le consultant, et revenir avant le défait tant qu'aucune mission n'a démarré", async () => {
    const candidat = await creerCandidatEnBase({ etape: "PROPAL", autorisationTravail: "UE" });
    await joindreDocument(candidat.id, "CONTRAT");

    const signe = attendreReussite(await passer(candidat.id, "RH_PLUS"));
    expect(signe.statut).toBe("CONSULTANT");
    expect(signe.consultantDepuisLe).not.toBeNull();

    const corrige = attendreReussite(await passer(candidat.id, "PROPAL"));
    expect([corrige.statut, corrige.consultantDepuisLe]).toEqual(["EN_PROCESS", null]);
  });

  it("RH+ exige aussi la copie du titre de séjour quand l'autorisation en dépend", async () => {
    const candidat = await creerCandidatEnBase({
      etape: "PROPAL",
      autorisationTravail: "TITRE_SEJOUR",
      titreSejourJusquau: new Date("2030-01-01T00:00:00"),
    });
    await joindreDocument(candidat.id, "CONTRAT");

    expect(attendreEchec(await passer(candidat.id, "RH_PLUS")).message).toContain(
      "la copie du titre de séjour",
    );

    await joindreDocument(candidat.id, "TITRE_SEJOUR");
    attendreReussite(await passer(candidat.id, "RH_PLUS"));
  });
});

describe("ce que l'écran annonce avant de cliquer", () => {
  it("dit l'étape suivante et ce qui manque, sans rien écrire", async () => {
    const candidat = await creerCandidatEnBase();

    const resultat = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));

    expect(resultat.etapeSuivante).toBe("EC1");
    expect(resultat.manques.map((manque) => manque.libelle)).toContain("le CV en pièce jointe");
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.etape).toBe("SOURCING");
  });
});
