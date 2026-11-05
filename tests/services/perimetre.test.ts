/**
 * =============================================================================
 *  Périmètre — qui voit quoi (règle 17)
 * =============================================================================
 *  LA RÈGLE QUI CHANGE AU LOT 5 : besoins et positionnements ne sont plus
 *  lisibles par tout le monde, mais par le périmètre — soi, plus toute son
 *  équipe, à n'importe quelle profondeur.
 *
 *  CES TESTS PASSENT PAR LES SERVICES, jamais par les fonctions pures de
 *  `src/lib/perimetre.ts`. C'est le service qui doit refuser, puisque c'est
 *  lui que l'API et l'assistant IA appelleront au lot 6 : vérifier le calcul
 *  sans vérifier son branchement laisserait passer exactement l'erreur qu'on
 *  craint — un écran cloisonné et une API ouverte.
 *
 *  La pyramide montée par `organisationDeTest` a TROIS niveaux sous la
 *  direction, parce que deux ne prouveraient rien : un périmètre qui
 *  s'arrêterait au niveau immédiat passerait un test à deux niveaux.
 *
 *    direction                      (aucun responsable)
 *     └─ responsableAgence
 *         ├─ ingenieur              ← et sous lui :
 *         │   └─ junior
 *         └─ collegue               (même agence, autre branche)
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { PERIMETRE_VIDE } from "@/lib/perimetre";
import * as besoins from "@/lib/services/besoins";
import * as positionnements from "@/lib/services/positionnements";
import * as agences from "@/lib/services/agences";
import {
  descendanceDe,
  perimetreDe,
  reattribuerPortefeuille,
  verifierResponsable,
} from "@/lib/services/perimetre";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  contexteDUn,
  creerAgenceEnBase,
  creerBesoinEnBase,
  creerCompte,
  creerUtilisateur,
} from "../outils";

/**
 * Monte l'organisation décrite en tête de fichier, et un besoin par personne
 * pour que chaque assertion ait quelque chose à voir — ou à ne pas voir.
 */
async function organisationDeTest() {
  const direction = await creerUtilisateur("DIRECTEUR", { prenom: "Dominique" });
  const responsableAgence = await creerUtilisateur("RESPONSABLE", {
    responsableId: direction.id,
    prenom: "Rachid",
  });
  const ingenieur = await creerUtilisateur("MANAGER", {
    responsableId: responsableAgence.id,
    prenom: "Inès",
  });
  const junior = await creerUtilisateur("MANAGER", {
    responsableId: ingenieur.id,
    prenom: "Jules",
  });
  const collegue = await creerUtilisateur("MANAGER", {
    responsableId: responsableAgence.id,
    prenom: "Clara",
  });

  const agence = await creerAgenceEnBase({ responsableId: responsableAgence.id });
  await db.utilisateur.updateMany({
    where: { id: { in: [responsableAgence.id, ingenieur.id, junior.id, collegue.id] } },
    data: { agenceId: agence.id },
  });

  const compte = await creerCompte();
  const [besoinIngenieur, besoinJunior, besoinCollegue, besoinOrphelin] = await Promise.all([
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: ingenieur.id, titre: "Besoin Inès" }),
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: junior.id, titre: "Besoin Jules" }),
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: collegue.id, titre: "Besoin Clara" }),
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: null, titre: "Besoin sans porteur" }),
  ]);

  return {
    direction,
    responsableAgence,
    ingenieur,
    junior,
    collegue,
    agence,
    compte,
    besoinIngenieur,
    besoinJunior,
    besoinCollegue,
    besoinOrphelin,
  };
}

/** Contexte d'un collaborateur, avec SON rôle — jamais celui par défaut. */

const titres = (liste: { titre: string }[]) => liste.map((besoin) => besoin.titre).sort();

// -----------------------------------------------------------------------------
//  Le calcul de la pyramide
// -----------------------------------------------------------------------------

describe("la descendance se calcule à n'importe quelle profondeur", () => {
  it("un responsable englobe les trois niveaux sous lui", async () => {
    const org = await organisationDeTest();

    const sousLeResponsable = await descendanceDe(org.responsableAgence.id);

    // Lui-même, son ingénieur, le junior sous cet ingénieur, et le collègue.
    expect(sousLeResponsable.sort()).toEqual(
      [org.responsableAgence.id, org.ingenieur.id, org.junior.id, org.collegue.id].sort(),
    );
  });

  it("un ingénieur d'affaires englobe les personnes qu'il encadre, et personne d'autre", async () => {
    const org = await organisationDeTest();

    const sousLIngenieur = await descendanceDe(org.ingenieur.id);

    expect(sousLIngenieur.sort()).toEqual([org.ingenieur.id, org.junior.id].sort());
  });

  it("la direction a un périmètre total, sans descendre la pyramide", async () => {
    const org = await organisationDeTest();

    const perimetre = await perimetreDe(contexteDUn(org.direction));

    expect(perimetre.total).toBe(true);
  });

  it("sans identité, le périmètre est vide — on ne montre rien", async () => {
    const perimetre = await perimetreDe(contexteDe(null, { ...contexteDuCode("MANAGER") }));

    expect(perimetre).toEqual(PERIMETRE_VIDE);
  });
});

// -----------------------------------------------------------------------------
//  Lecture des besoins
// -----------------------------------------------------------------------------

describe("lecture des besoins : cloisonnée par périmètre", () => {
  it("un ingénieur d'affaires ne voit PAS le besoin d'un collègue de sa propre agence", async () => {
    const org = await organisationDeTest();

    const vus = await besoins.listerBesoins({ portee: "mistral" }, contexteDUn(org.ingenieur));

    // Le sien, et celui du junior qu'il encadre. Pas celui de Clara, qui est
    // pourtant dans la même agence et sous le même responsable.
    expect(titres(vus)).toEqual(["Besoin Inès", "Besoin Jules"]);
  });

  it("un responsable voit les besoins de toute son équipe, sur trois niveaux", async () => {
    const org = await organisationDeTest();

    const vus = await besoins.listerBesoins(
      { portee: "mistral" },
      contexteDUn(org.responsableAgence),
    );

    expect(titres(vus)).toEqual(["Besoin Clara", "Besoin Inès", "Besoin Jules"]);
  });

  it("la direction voit tout, y compris les fiches sans porteur", async () => {
    const org = await organisationDeTest();

    const vus = await besoins.listerBesoins({ portee: "mistral" }, contexteDUn(org.direction));

    expect(titres(vus)).toEqual([
      "Besoin Clara",
      "Besoin Inès",
      "Besoin Jules",
      "Besoin sans porteur",
    ]);
  });

  it("une fiche sans porteur n'entre dans aucun périmètre restreint", async () => {
    const org = await organisationDeTest();

    const vus = await besoins.listerBesoins(
      { portee: "mistral" },
      contexteDUn(org.responsableAgence),
    );

    // Elle n'est pas « à tout le monde » : elle est à la direction, qui peut
    // la réattribuer. La laisser visible de tous serait une fuite.
    expect(titres(vus)).not.toContain("Besoin sans porteur");
  });

  it("le compteur d'indicateurs suit le même périmètre que la liste", async () => {
    const org = await organisationDeTest();

    const [pourLIngenieur, pourLeResponsable] = await Promise.all([
      besoins.compterBesoinsActifs({ portee: "mistral" }, contexteDUn(org.ingenieur)),
      besoins.compterBesoinsActifs({ portee: "mistral" }, contexteDUn(org.responsableAgence)),
    ]);

    // Un tableau de bord qui compterait hors périmètre trahirait l'activité
    // des autres équipes, même sans montrer une seule fiche.
    expect(pourLIngenieur).toBe(2);
    expect(pourLeResponsable).toBe(3);
  });
});

describe("lecture d'une fiche désignée par son identifiant", () => {
  it("le SERVICE refuse un besoin hors périmètre, pas seulement l'écran", async () => {
    const org = await organisationDeTest();

    const refus = attendreEchec(
      await besoins.lireFicheBesoin(org.besoinCollegue.id, {}, contexteDUn(org.ingenieur)),
    );

    expect(refus.message).toContain("périmètre");
  });

  it("le même appel réussit pour le responsable de l'équipe", async () => {
    const org = await organisationDeTest();

    const fiche = attendreReussite(
      await besoins.lireFicheBesoin(
        org.besoinCollegue.id,
        {},
        contexteDUn(org.responsableAgence),
      ),
    );

    expect(fiche.titre).toBe("Besoin Clara");
  });

  it("l'écran de modification refuse aussi : cacher un bouton ne protège rien", async () => {
    const org = await organisationDeTest();

    const refus = attendreEchec(
      await besoins.lireBesoinAModifier(org.besoinCollegue.id, contexteDUn(org.ingenieur)),
    );

    expect(refus.message).toContain("périmètre");
  });

  it("même le titre d'un besoin hors périmètre reste caché", async () => {
    const org = await organisationDeTest();

    // Le titre d'un besoin en dit déjà long sur l'affaire d'un collègue :
    // « Architecte Cloud — Groupe Méridien » suffit à savoir qui est démarché.
    attendreEchec(await besoins.lireBesoin(org.besoinCollegue.id, contexteDUn(org.ingenieur)));
  });

  it("les suggestions de candidats refusent un besoin hors périmètre", async () => {
    const org = await organisationDeTest();

    attendreEchec(
      await positionnements.suggererCandidats(org.besoinCollegue.id, contexteDUn(org.ingenieur)),
    );
  });
});

// -----------------------------------------------------------------------------
//  Écriture
// -----------------------------------------------------------------------------

describe("écriture des besoins : le périmètre vaut aussi pour écrire", () => {
  // Entrée MINIMALE, comme l'enverra l'API : les champs facultatifs sont
  // absents, pas vides (voir le préambule de `src/lib/validations.ts`).
  const modification = {
    titre: "Titre corrigé",
    compteId: "",
    statut: "QUALIFIE",
    priorite: "NORMALE",
  };

  it("un ingénieur d'affaires ne modifie pas le besoin d'un collègue", async () => {
    const org = await organisationDeTest();

    const refus = attendreEchec(
      await besoins.modifierBesoin(
        org.besoinCollegue.id,
        { ...modification, compteId: org.compte.id },
        contexteDUn(org.ingenieur),
      ),
    );

    expect(refus.message).toContain("périmètre");
  });

  it("il modifie en revanche le besoin de quelqu'un qu'il encadre", async () => {
    const org = await organisationDeTest();

    const modifie = attendreReussite(
      await besoins.modifierBesoin(
        org.besoinJunior.id,
        { ...modification, compteId: org.compte.id },
        contexteDUn(org.ingenieur),
      ),
    );

    expect(modifie.titre).toBe("Titre corrigé");
  });

  it("un responsable modifie le besoin de toute son équipe", async () => {
    const org = await organisationDeTest();

    const modifie = attendreReussite(
      await besoins.modifierBesoin(
        org.besoinCollegue.id,
        { ...modification, compteId: org.compte.id },
        contexteDUn(org.responsableAgence),
      ),
    );

    expect(modifie.titre).toBe("Titre corrigé");
  });

  it("archiver un besoin hors périmètre est refusé", async () => {
    const org = await organisationDeTest();

    // L'archivage passe par un mécanisme commun à tous les objets : il doit
    // consulter le périmètre comme n'importe quelle autre modification.
    attendreEchec(
      await besoins.archiverBesoin(org.besoinCollegue.id, contexteDUn(org.ingenieur)),
    );
  });

  it("changer le statut d'un besoin hors périmètre est refusé", async () => {
    const org = await organisationDeTest();

    attendreEchec(
      await besoins.changerStatutBesoin(
        org.besoinCollegue.id,
        { statut: "GAGNE" },
        contexteDUn(org.ingenieur),
      ),
    );
  });
});

// -----------------------------------------------------------------------------
//  Positionnements : deux porteurs, deux chemins d'accès
// -----------------------------------------------------------------------------

describe("positionnements : visibles par leur suiveur ET par le responsable du besoin", () => {
  it("le responsable du besoin voit le RT posé par un recruteur", async () => {
    const org = await organisationDeTest();
    const recruteur = await creerUtilisateur("RECRUTEUR", { prenom: "Rémi" });

    // Le recruteur n'est PAS dans le périmètre de l'ingénieur ; c'est le
    // besoin qui fait le lien.
    await db.positionnement.create({
      data: {
        besoinId: org.besoinIngenieur.id,
        candidatId: (
          await db.candidat.create({ data: { prenom: "Hugo", nom: "Lemoine", cleNom: "hugo-lemoine" } })
        ).id,
        proprietaireId: recruteur.id,
      },
    });

    const vus = await positionnements.listerPositionnements(
      { portee: "mistral", toutLePerimetre: true },
      contexteDUn(org.ingenieur),
    );

    expect(vus).toHaveLength(1);
    expect(vus[0].besoin.titre).toBe("Besoin Inès");
  });

  it("un collègue hors périmètre ne voit pas ce même RT", async () => {
    const org = await organisationDeTest();
    await db.positionnement.create({
      data: {
        besoinId: org.besoinIngenieur.id,
        candidatId: (
          await db.candidat.create({ data: { prenom: "Hugo", nom: "Lemoine", cleNom: "hugo-lemoine" } })
        ).id,
        proprietaireId: org.ingenieur.id,
      },
    });

    const vus = await positionnements.listerPositionnements(
      { portee: "mistral", toutLePerimetre: true },
      contexteDUn(org.collegue),
    );

    expect(vus).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
//  L'organigramme lui-même
// -----------------------------------------------------------------------------

describe("l'organigramme refuse de se refermer sur lui-même", () => {
  it("personne ne peut être son propre responsable", async () => {
    const org = await organisationDeTest();

    const refus = await verifierResponsable(org.ingenieur.id, org.ingenieur.id);

    expect(refus?.message).toContain("son propre responsable");
  });

  it("un cycle à deux est refusé (A sous B, B sous A)", async () => {
    const org = await organisationDeTest();

    // Le junior est déjà sous l'ingénieur : faire de l'ingénieur un
    // subordonné du junior fermerait la boucle, et donnerait à chacun le
    // périmètre de l'autre.
    const refus = await verifierResponsable(org.ingenieur.id, org.junior.id);

    expect(refus?.message).toContain("boucle");
  });

  it("un cycle à trois est refusé lui aussi", async () => {
    const org = await organisationDeTest();

    const refus = await verifierResponsable(org.responsableAgence.id, org.junior.id);

    expect(refus?.message).toContain("boucle");
  });

  it("le service de rattachement applique ce refus", async () => {
    const org = await organisationDeTest();

    attendreEchec(
      await agences.rattacherUtilisateur(
        org.ingenieur.id,
        { responsableId: org.junior.id },
        contexteDe(org.direction.id, { ...contexteDuCode("COSMIC_FOUNDER") }),
      ),
    );
  });

  it("un rattachement légitime est accepté et journalisé", async () => {
    const org = await organisationDeTest();

    attendreReussite(
      await agences.rattacherUtilisateur(
        org.collegue.id,
        { responsableId: org.ingenieur.id, agenceId: org.agence.id },
        contexteDe(org.direction.id, { ...contexteDuCode("COSMIC_FOUNDER") }),
      ),
    );

    const lignes = await db.journalModification.findMany({
      where: { objet: "UTILISATEUR", objetId: org.collegue.id, champ: "responsableId" },
    });
    expect(lignes).toHaveLength(1);
    expect(lignes[0].nouvelleValeur).toBe(org.ingenieur.id);

    // Et le périmètre a suivi : Clara est maintenant sous Inès.
    const vus = await besoins.listerBesoins({ portee: "mistral" }, contexteDUn(org.ingenieur));
    expect(titres(vus)).toEqual(["Besoin Clara", "Besoin Inès", "Besoin Jules"]);
  });

  it("un ingénieur d'affaires ne redessine pas l'organigramme", async () => {
    const org = await organisationDeTest();

    const refus = attendreEchec(
      await agences.rattacherUtilisateur(
        org.junior.id,
        { responsableId: org.collegue.id },
        contexteDUn(org.ingenieur),
      ),
    );

    expect(refus.message).toContain("habilitation");
  });
});

describe("les agences", () => {
  it("deux agences de même nom dans la même entité sont refusées", async () => {
    const contexteAdmin = contexteDe((await creerUtilisateur("COSMIC_FOUNDER")).id, { ...contexteDuCode("COSMIC_FOUNDER") });
    const agence = { nom: "Lyon", entite: "consulting", actif: true };

    attendreReussite(await agences.creerAgence(agence, contexteAdmin));
    const refus = attendreEchec(await agences.creerAgence(agence, contexteAdmin));

    expect(refus.erreurs?.nom).toBeDefined();
  });

  it("le même nom dans l'autre entité reste permis", async () => {
    const contexteAdmin = contexteDe((await creerUtilisateur("COSMIC_FOUNDER")).id, { ...contexteDuCode("COSMIC_FOUNDER") });

    attendreReussite(
      await agences.creerAgence({ nom: "Lyon", entite: "consulting", actif: true }, contexteAdmin),
    );
    // « Lyon » existe chez MISTRAL comme chez CONSULTING : ce sont deux
    // équipes différentes, qui facturent sous deux marques différentes.
    attendreReussite(
      await agences.creerAgence({ nom: "Lyon", entite: "mistral", actif: true }, contexteAdmin),
    );
  });

  it("une agence qui héberge encore du monde ne se ferme pas", async () => {
    const org = await organisationDeTest();

    const refus = attendreEchec(
      await agences.modifierAgence(
        org.agence.id,
        { nom: org.agence.nom, entite: org.agence.entite, actif: false },
        contexteDe(org.direction.id, { ...contexteDuCode("COSMIC_FOUNDER") }),
      ),
    );

    expect(refus.message).toContain("rattachés");
  });
});

// -----------------------------------------------------------------------------
//  Réattribution
// -----------------------------------------------------------------------------

describe("réattribuer un portefeuille", () => {
  it("transfère les fiches et journalise chacune d'elles", async () => {
    const org = await organisationDeTest();

    const compte = attendreReussite(
      await reattribuerPortefeuille(
        { deId: org.collegue.id, versId: org.ingenieur.id },
        contexteDUn(org.responsableAgence),
      ),
    );

    expect(compte.BESOIN).toBe(1);

    // UNE LIGNE PAR FICHE, et non une seule ligne « 1 portefeuille
    // transféré » : trois mois plus tard, on doit pouvoir dire qui suivait ce
    // besoin le jour où il a été gagné.
    const lignes = await db.journalModification.findMany({
      where: { objet: "BESOIN", objetId: org.besoinCollegue.id, champ: "proprietaireId" },
    });
    expect(lignes).toHaveLength(1);
    expect(lignes[0].ancienneValeur).toBe(org.collegue.id);
    expect(lignes[0].nouvelleValeur).toBe(org.ingenieur.id);
  });

  it("refuse un transfert vers quelqu'un hors du périmètre", async () => {
    const org = await organisationDeTest();
    const etranger = await creerUtilisateur("MANAGER", { prenom: "Étranger" });

    const refus = attendreEchec(
      await reattribuerPortefeuille(
        { deId: org.collegue.id, versId: etranger.id },
        contexteDUn(org.responsableAgence),
      ),
    );

    expect(refus.message).toContain("périmètre");
  });

  it("refuse une habilitation qui ne porte pas ce droit", async () => {
    const org = await organisationDeTest();

    const refus = attendreEchec(
      await reattribuerPortefeuille(
        { deId: org.junior.id, versId: org.ingenieur.id },
        contexteDUn(org.ingenieur),
      ),
    );

    expect(refus.message).toContain("habilitation");
  });

  it("refuse un transfert vers un collaborateur désactivé", async () => {
    const org = await organisationDeTest();
    await db.utilisateur.update({ where: { id: org.ingenieur.id }, data: { actif: false } });

    const refus = attendreEchec(
      await reattribuerPortefeuille(
        { deId: org.collegue.id, versId: org.ingenieur.id },
        contexteDUn(org.responsableAgence),
      ),
    );

    expect(refus.message).toContain("désactivé");
  });
});
