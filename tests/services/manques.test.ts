/**
 * Lot « Débloquer en un clic » : chaque blocage dit ce qui manque, comment le
 * lever — et le lever débloque l'action, sans jamais contourner la règle.
 *
 * Méthode : provoquer le refus, lire le manque rendu (code, résolution),
 * le lever par le chemin que l'écran proposerait, puis refaire l'action.
 */

import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { INTERRUPTEURS } from "@/lib/interrupteurs";
import * as recrutement from "@/lib/services/recrutement";
import * as candidats from "@/lib/services/candidats";
import * as positionnements from "@/lib/services/positionnements";
import * as missions from "@/lib/services/missions";
import { manqueLeve, resoudreManques } from "@/lib/services/manques";
import * as activites from "@/lib/services/activites";
import * as comptes from "@/lib/services/comptes";
import * as contacts from "@/lib/services/contacts";
import * as information from "@/lib/services/information-rgpd";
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
  creerContact,
  creerUtilisateur,
  joindreDocument,
  enProduction,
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
// Depuis le 07/12/2026, « business first » est allumé en production aussi :
// les tests qui éprouvent la règle éteinte l'éteignent eux-mêmes.
const rappels: { production: boolean } = INTERRUPTEURS.RAPPELS_PLUTOT_QUE_BLOCAGES;
function regleEteinte() {
  process.env.ENVIRONNEMENT = "prod";
  rappels.production = false;
}
afterEach(() => {
  rappels.production = true;
  if (environnementAvant === undefined) delete process.env.ENVIRONNEMENT;
  else process.env.ENVIRONNEMENT = environnementAvant;
});

describe("un manque résolu sur place débloque l'action", () => {
  it("la disponibilité complétée dans la fenêtre ouvre l'EC1 d'un clic", async () => {
    const candidat = await candidatPretPourEc1();
    await db.candidat.update({ where: { id: candidat.id }, data: { disponibleLe: null } });

    // Règle « business first » éteinte (production) : la disponibilité bloque.
    regleEteinte();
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

  it("règle éteinte : l'EC1 mené, enregistré dans la fenêtre, ouvre l'EC2 — jamais un EC daté dans le futur", () =>
    enProduction(async () => {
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
    }));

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
        observateur: { utilisateurId: "observateur", prenom: "Obs", nom: "Erveur", depuisLe: new Date() },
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
  // Allumé en production depuis le 25/11/2026 : pour éprouver le
  // comportement ÉTEINT, on l'éteint le temps du test, puis on le remet.
  it("éteint : les manques restent nommés, sans résolution, et les éditeurs refusent", async () => {
    process.env.ENVIRONNEMENT = "prod";
    const interrupteur: { production: boolean } = INTERRUPTEURS.DEBLOQUER_EN_UN_CLIC;
    const avant = interrupteur.production;
    interrupteur.production = false;
    try {
      const candidat = await candidatPretPourEc1({ statut: "EN_VEILLE" });

      const refus = attendreEchec(await passer(candidat.id, "EC1"));
      expect(leManque(refus.manques, "CANDIDAT_PAS_EN_PROCESS").resolution).toBeNull();
      expect(attendreEchec(await recrutement.remettreEnProcess(candidat.id, contexteDe(null))).code).toBe("INTROUVABLE");
      expect(
        attendreEchec(await candidats.completerCandidat(candidat.id, { localisation: "Nantes" }, contexteDe(null))).code,
      ).toBe("INTROUVABLE");
    } finally {
      interrupteur.production = avant;
    }
  });

  it("allumé en production depuis le 25/11/2026", () => {
    expect(INTERRUPTEURS.DEBLOQUER_EN_UN_CLIC).toMatchObject({ recette: true, production: true });
  });
});

describe("sous-lot 3 : rendez-vous, doublons, information RGPD", () => {
  it("un rendez-vous réalisé sans suite nomme ses champs, à saisir dans le formulaire même", async () => {
    // Règle « business first » éteinte (production) ; allumée, il passe.
    regleEteinte();
    const contact = await creerContact();
    const refus = attendreEchec(
      await activites.creerActivite(
        { type: "RDV", sens: "SORTANT", sujet: "Point d'étape", dateActivite: "2026-10-14T10:30", contactId: contact.id },
        contexteDe(null),
      ),
    );
    expect(refus.message).toContain("Pour un rendez-vous réalisé (RDV), il manque :");
    expect(refus.manques?.map((entree) => entree.code)).toEqual([
      "ACTIVITE_COMPTE_RENDU",
      "ACTIVITE_PROCHAINE_ACTION",
      "ACTIVITE_ECHEANCE_ACTION",
    ]);
    expect(refus.manques?.every((entree) => entree.resolution?.mode === "SUR_PLACE")).toBe(true);
  });

  it("un compte en double propose d'ouvrir la fiche existante", async () => {
    const existant = await creerCompte("Banque du Débloquage");
    const refus = attendreEchec(
      await comptes.creerCompte({ nom: "BANQUE DU DEBLOQUAGE", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" }, contexteDe(null)),
    );
    expect(leManque(refus.manques, "COMPTE_EXISTANT").resolution).toEqual({
      mode: "OUVRIR",
      adresse: `/comptes/${existant.id}`,
      libelleBouton: "Ouvrir la fiche existante",
    });
  });

  it("un contact en double s'ouvre pour qui le voit, se demande pour qui ne le voit pas", async () => {
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Sacha" });
    const existant = await creerContact({ email: "double@exemple.test", proprietaireId: porteur.id });
    const saisie = { prenom: "Léa", nom: "Double", statut: "A_CONTACTER", source: "SAISIE_MANUELLE", email: "double@exemple.test" };

    const pourLaDirection = attendreEchec(await contacts.creerContact(saisie, contexteDe(null)));
    expect(leManque(pourLaDirection.manques, "CONTACT_EXISTANT").resolution).toMatchObject({
      mode: "OUVRIR",
      adresse: `/contacts/${existant.id}`,
    });

    const etranger = await creerUtilisateur("ALTERNANT");
    const pourUnAutre = attendreEchec(await contacts.creerContact(saisie, contexteDUn(etranger)));
    const demande = leManque(pourUnAutre.manques, "CONTACT_EXISTANT").resolution;
    expect(demande?.mode).toBe("DEMANDER");
    expect(demande?.mode === "DEMANDER" && demande.aQui).toContain("Sacha");
  });

  it("l'email RGPD : l'adresse se complète sur place, le contact RGPD s'ouvre pour qui le gère", async () => {
    const candidat = await creerCandidatEnBase();
    await db.modeleInformationRgpd.deleteMany();

    const avant = attendreReussite(await information.lireApercuInformation(candidat.id, contexteDe(null)));
    expect(leManque(avant.manques, "CANDIDAT_EMAIL").resolution).toEqual({
      mode: "SUR_PLACE",
      editeur: "CHAMP_CANDIDAT",
      champ: "email",
    });
    expect(leManque(avant.manques, "RGPD_CONTACT_NON_RENSEIGNE").resolution).toEqual({
      mode: "OUVRIR",
      adresse: "/administration/rgpd#modele-information",
      libelleBouton: "Renseigner le contact RGPD",
    });

    const recruteur = await creerUtilisateur("RECRUTEUR");
    const pourLeRecruteur = attendreReussite(
      await information.lireApercuInformation(candidat.id, contexteDUn(recruteur, { societes: { codes: [], toutLeGroupe: true } })),
    );
    expect(leManque(pourLeRecruteur.manques, "RGPD_CONTACT_NON_RENSEIGNE").resolution?.mode).toBe("DEMANDER");

    attendreReussite(await candidats.completerCandidat(candidat.id, { email: "kevin.debloque@exemple.test" }, contexteDe(null)));
    const apres = attendreReussite(await information.lireApercuInformation(candidat.id, contexteDe(null)));
    expect(apres.destinataire).toBe("kevin.debloque@exemple.test");
    expect(apres.manques.some((entree) => entree.code === "CANDIDAT_EMAIL")).toBe(false);
  });

  it("une adresse complétée passe le dédoublonnage ordinaire", async () => {
    await creerCandidatEnBase({ email: "deja.pris@exemple.test" });
    const autre = await creerCandidatEnBase();
    const refus = attendreEchec(
      await candidats.completerCandidat(autre.id, { email: "deja.pris@exemple.test" }, contexteDe(null)),
    );
    expect(refus.message).toContain("existe déjà");
  });
});
