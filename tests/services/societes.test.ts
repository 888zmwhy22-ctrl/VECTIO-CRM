/**
 * =============================================================================
 *  Règle 32 — les sociétés du groupe, et les accès partagés
 * =============================================================================
 *  Les données appartiennent au groupe ; l'accès se règle par l'habilitation,
 *  le périmètre et les sociétés de chacun. Chaque test ci-dessous pose une
 *  frontière entre VECTIO MISTRAL et VECTIO CONSULTING et vérifie qu'elle tient
 *  — à l'écran, dans le journal, dans les chiffres et dans l'API —, puis
 *  qu'un accès partagé l'ouvre, sans ouvrir les chiffres, et la referme.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { operationParNom } from "@/lib/api/catalogue";
import { accesOuverts } from "@/lib/services/perimetre";
import { accorderAcces, demanderAcces, revoquerAcces } from "@/lib/services/acces-comptes";
import { creerBesoin } from "@/lib/services/besoins";
import { listerCandidats } from "@/lib/services/candidats";
import { creerCompte, listerComptes, lireFicheCompte } from "@/lib/services/comptes";
import { lireJournal } from "@/lib/services/journal";
import { lireFicheMission } from "@/lib/services/missions";
import { lireChiffresFinanciers } from "@/lib/services/pilotage";
import { rattacherAuxSocietes } from "@/lib/services/societes";
import { inviterUtilisateur, lireIdentite, modifierUtilisateur } from "@/lib/services/utilisateurs";
import type { Contexte } from "@/lib/services/contexte";
import { creerTache } from "@/lib/services/taches";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerMissionEnBase,
  creerUtilisateur,
  rattacherA,
  societesDe,
} from "../outils";

const ANNEE = { du: new Date("2026-01-01T00:00:00"), au: new Date("2026-12-31T23:59:59") };

/**
 * Le décor : un Founder au Groupe, référent de Consulting ; une Responsable
 * Consulting qui a ouvert le compte Atlas, avec un contact, un besoin et une
 * mission facturée ; et un Directeur rattaché à Mistral seulement.
 */
async function deuxSocietes() {
  const founder = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  const sofia = await creerUtilisateur("RESPONSABLE", { prenom: "Sofia" });
  await rattacherA(sofia.id, "consulting");
  const directeur = await creerUtilisateur("DIRECTEUR", { prenom: "Thomas" });
  await rattacherA(directeur.id, "mistral");
  await db.societeReferent.create({ data: { societeCode: "consulting", utilisateurId: founder.id } });

  const atlas = await db.compte.create({
    data: { nom: "Atlas Conseil", entite: "consulting", proprietaireId: sofia.id },
  });
  const contact = await db.contact.create({
    data: { prenom: "Olivier", nom: "Danet", compteId: atlas.id, entite: "consulting", proprietaireId: sofia.id, societes: { create: [{ societeCode: "consulting" }] } },
  });
  const besoin = await creerBesoinEnBase({ compteId: atlas.id, proprietaireId: sofia.id, entite: "consulting" });
  const consultant = await db.candidat.create({
    data: { prenom: "Awa", nom: "Diop", cleNom: "awa-diop", statut: "CONSULTANT", proprietaireId: sofia.id },
  });
  const mission = await creerMissionEnBase({
    candidatId: consultant.id,
    compteId: atlas.id,
    besoinId: besoin.id,
    proprietaireId: sofia.id,
    entite: "consulting",
    tjmVendu: 750,
    coutJournalier: 500,
  });
  await db.factureClient.create({
    data: {
      sourceExterne: "QONTO",
      sourceExterneId: `facture-${atlas.id}`,
      synchroniseLe: new Date(),
      numero: "F-9D",
      compteId: atlas.id,
      missionId: mission.id,
      emiseLe: new Date("2026-10-01T00:00:00"),
      montantHtCentimes: 1_500_000,
      montantTtcCentimes: 1_800_000,
    },
  });

  return {
    founder,
    sofia,
    directeur,
    atlas,
    contact,
    besoin,
    consultant,
    mission,
    contexteFounder: contexteDUn(founder),
    contexteSofia: contexteDUn(sofia, { societes: societesDe("consulting"), entite: "consulting" }),
    contexteDirecteur: contexteDUn(directeur, { societes: societesDe("mistral") }),
  };
}

describe("règle 32 — un compte d'une autre société", () => {
  it("un Directeur Mistral ne voit pas le détail d'un compte Consulting, mais il est prévenu qu'il est ouvert", async () => {
    const { atlas, contexteDirecteur } = await deuxSocietes();

    // LA LISTE ne le montre pas…
    const liste = await listerComptes({ recherche: "Atlas" }, contexteDirecteur);
    expect(liste.lignes.map((ligne) => ligne.id)).not.toContain(atlas.id);
    // … mais la RECHERCHE le signale, réduit à ce qu'on a le droit d'en dire.
    expect(liste.ailleurs).toHaveLength(1);
    expect(liste.ailleurs[0].phrase).toContain("VECTIO CONSULTING");
    expect(liste.ailleurs[0].phrase).toContain("Sofia Martin");
    expect(liste.ailleurs[0].phrase).toContain("Founder référent : Louis Martin");
    expect(liste.ailleurs[0].phrase).not.toContain("Olivier");

    // LA FICHE se refuse, avec de quoi demander l'accès.
    const refus = attendreEchec(await lireFicheCompte(atlas.id, {}, contexteDirecteur));
    expect(refus.code).toBe("PERIMETRE");
    expect(refus.compteDejaOuvert?.id).toBe(atlas.id);

    // LA CRÉATION d'un doublon aussi — c'est là qu'on l'aurait rouvert.
    const doublon = attendreEchec(await creerCompte({ nom: "ATLAS CONSEIL" }, contexteDirecteur));
    expect(doublon.compteDejaOuvert?.id).toBe(atlas.id);
    expect(await db.compte.count({ where: { nom: { contains: "tlas", mode: "insensitive" } } })).toBe(1);
  });

  it("après l'accord d'un Founder il y accède, sans les chiffres, puis plus du tout après révocation", async () => {
    const { founder, directeur, atlas, mission, contexteDirecteur, contexteFounder } = await deuxSocietes();

    // La demande, puis l'accord en LECTURE.
    attendreReussite(await demanderAcces({ compteId: atlas.id, niveau: "LECTURE" }, contexteDirecteur));
    const accord = attendreReussite(
      await accorderAcces({ compteId: atlas.id, utilisateurId: directeur.id, niveau: "LECTURE" }, contexteFounder),
    );
    // La même ligne : la demande est devenue un accord.
    expect(await db.accesCompte.count({ where: { compteId: atlas.id } })).toBe(1);

    const fiche = attendreReussite(await lireFicheCompte(atlas.id, {}, contexteDirecteur));
    expect(fiche.contacts.map((contact) => contact.nom)).toEqual(["Danet"]);
    expect(fiche.besoins).toHaveLength(1);

    // LA MISSION S'OUVRE, SES CHIFFRES NON.
    const vue = attendreReussite(await lireFicheMission(mission.id, contexteDirecteur));
    expect(vue.chiffresMasques).toBe(true);
    expect(vue.tjmVendu).toBeNull();
    expect(vue.marge).toBeNull();

    // EN LECTURE SEULE, on n'écrit pas sur le compte.
    attendreEchec(
      await creerTache(
        { titre: "Rappeler", echeanceLe: "2026-12-01T09:00", statut: "A_FAIRE", priorite: "NORMALE", compteId: atlas.id },
        contexteDirecteur,
      ),
    );

    // L'HISTORIQUE NON PLUS : un changement de TJM s'y lit « réservé ».
    await db.journalModification.create({
      data: {
        evenementId: "evt-tjm",
        objet: "MISSION",
        objetId: mission.id,
        action: "MODIFICATION",
        champ: "tjmVendu",
        ancienneValeur: "700",
        nouvelleValeur: "750",
      },
    });
    const historique = await lireJournal("MISSION", mission.id, contexteDirecteur);
    const changement = historique.evenements[0].changements[0];
    expect(changement.avant).not.toContain("700");
    expect(changement.apres).not.toContain("750");

    // Révocation : plus rien, à la requête suivante.
    attendreReussite(await revoquerAcces(accord.id, contexteDUn(founder)));
    attendreEchec(await lireFicheCompte(atlas.id, {}, contexteDirecteur));
    attendreEchec(await lireFicheMission(mission.id, contexteDirecteur));
  });

  it("un accès daté cesse tout seul à son échéance, sans minuteur", async () => {
    const { directeur, atlas, contexteDirecteur, contexteFounder } = await deuxSocietes();
    const accord = attendreReussite(
      await accorderAcces(
        { compteId: atlas.id, utilisateurId: directeur.id, niveau: "ECRITURE", expireLe: "2099-01-01" },
        contexteFounder,
      ),
    );
    attendreReussite(await lireFicheCompte(atlas.id, {}, contexteDirecteur));

    // Le lendemain de l'échéance, sans que personne n'ait rien lancé.
    await db.accesCompte.update({ where: { id: accord.id }, data: { expireLe: new Date("2020-01-01") } });
    expect(await accesOuverts(directeur.id)).toEqual([]);
    attendreEchec(await lireFicheCompte(atlas.id, {}, contexteDirecteur));
  });

  it("en écriture, on y crée un besoin de SA société — et jamais un besoin d'une autre, ni du Groupe", async () => {
    const { directeur, atlas, contexteDirecteur, contexteFounder } = await deuxSocietes();
    const entree = { titre: "Data Engineer", compteId: atlas.id, statut: "OUVERT", priorite: "NORMALE" };

    // Sans accès : refusé, et le refus nomme où demander.
    const sansAcces = attendreEchec(await creerBesoin({ ...entree, entite: "mistral" }, contexteDirecteur));
    expect(sansAcces.message).toContain("VECTIO CONSULTING");

    attendreReussite(
      await accorderAcces({ compteId: atlas.id, utilisateurId: directeur.id, niveau: "ECRITURE" }, contexteFounder),
    );
    attendreEchec(await creerBesoin({ ...entree, entite: "consulting" }, contexteDirecteur));
    attendreEchec(await creerBesoin({ ...entree, entite: "groupe" }, contexteDirecteur));
    const besoin = attendreReussite(await creerBesoin({ ...entree, entite: "mistral" }, contexteDirecteur));
    expect(besoin.entite).toBe("mistral");
  });

  it("on n'accorde pas ce qu'on n'a pas : ni sans la permission, ni à partir d'un accès prêté", async () => {
    const { sofia, atlas, contexteFounder } = await deuxSocietes();
    const manager = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    await rattacherA(manager.id, "mistral");

    // La Responsable Consulting n'a pas la permission d'accorder.
    attendreEchec(
      await accorderAcces(
        { compteId: atlas.id, utilisateurId: manager.id, niveau: "LECTURE" },
        contexteDUn(sofia, { societes: societesDe("consulting") }),
      ),
    );

    // Un Founder qui ne voit le compte que par un accès ne le reprête pas.
    const founderMistral = await creerUtilisateur("FOUNDER", { prenom: "Marie" });
    await rattacherA(founderMistral.id, "mistral");
    attendreReussite(
      await accorderAcces({ compteId: atlas.id, utilisateurId: founderMistral.id, niveau: "ECRITURE" }, contexteFounder),
    );
    const repret = attendreEchec(
      await accorderAcces(
        { compteId: atlas.id, utilisateurId: manager.id, niveau: "LECTURE" },
        contexteDUn(founderMistral, { societes: societesDe("mistral") }),
      ),
    );
    expect(repret.code).toBe("DROIT");
    expect(await accesOuverts(manager.id)).toEqual([]);
  });
});

describe("règle 32 — plusieurs sociétés, et le vivier commun", () => {
  it("un ingénieur d'affaires rattaché aux deux sociétés voit ses comptes des deux", async () => {
    const bm = await creerUtilisateur("MANAGER", { prenom: "Nour" });
    await rattacherA(bm.id, "mistral", "consulting");
    const [mistral, consulting] = await Promise.all([
      db.compte.create({ data: { nom: "Nova Retail", entite: "mistral", proprietaireId: bm.id } }),
      db.compte.create({ data: { nom: "Hélio Énergie", entite: "consulting", proprietaireId: bm.id } }),
    ]);

    const liste = await listerComptes({}, contexteDUn(bm, { societes: societesDe("mistral", "consulting") }));
    expect(liste.lignes.map((ligne) => ligne.id).sort()).toEqual([mistral.id, consulting.id].sort());

    // Et rattaché à Mistral seul, Consulting disparaît.
    const seul = await listerComptes({}, contexteDUn(bm, { societes: societesDe("mistral") }));
    expect(seul.lignes.map((ligne) => ligne.id)).toContain(mistral.id);
  });

  it("un consultant en intercontrat chez Consulting est visible d'un Manager Mistral, avec chez qui", async () => {
    const { consultant, mission } = await deuxSocietes();
    const manager = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    await rattacherA(manager.id, "mistral");
    const contexte = contexteDUn(manager, { societes: societesDe("mistral") });

    // EN MISSION chez Consulting : invisible d'un Manager Mistral.
    const enMission = await listerCandidats({}, contexte);
    expect(enMission.lignes.map((ligne) => ligne.id)).not.toContain(consultant.id);

    // La mission se termine : il revient au vivier du groupe.
    await db.mission.update({
      where: { id: mission.id },
      data: { statut: "TERMINEE", finReelleLe: new Date("2026-10-31T00:00:00") },
    });
    const libre = await listerCandidats({}, contexte);
    const ligne = libre.lignes.find((candidat) => candidat.id === consultant.id);
    expect(ligne?.intercontratChez).toEqual({ societe: "VECTIO CONSULTING", porteur: "Sofia Martin" });
    // Elle le SUIT ; « Sourcé par » (09/12/2026) est un autre fait, vide ici.
    expect(ligne?.suiviPar).toBe("Sofia Martin");
  });
});

describe("règle 32 — les mêmes frontières partout", () => {
  it("dans les chiffres (explorateur et exports passent par eux), le journal et l'API", async () => {
    const { directeur, atlas, contexteDirecteur, contexteFounder } = await deuxSocietes();

    // LES CHIFFRES : la facture d'une mission Consulting n'entre pas dans ceux
    // d'un Directeur Mistral — ni avant, ni APRÈS un accès partagé.
    const avant = await lireChiffresFinanciers({ portee: "groupe", ...ANNEE }, contexteDirecteur);
    expect(avant.caFactureHtCentimes).toBe(0);
    attendreReussite(
      await accorderAcces({ compteId: atlas.id, utilisateurId: directeur.id, niveau: "ECRITURE" }, contexteFounder),
    );
    const apres = await lireChiffresFinanciers({ portee: "groupe", ...ANNEE }, contexteDirecteur);
    expect(apres.caFactureHtCentimes).toBe(0);
    // Le Founder, lui, la compte.
    const groupe = await lireChiffresFinanciers({ portee: "groupe", ...ANNEE }, contexteFounder);
    expect(groupe.caFactureHtCentimes).toBe(1_500_000);

    // LE JOURNAL d'un compte qu'on ne voit pas revient vide.
    const ailleurs = await creerUtilisateur("MANAGER", { prenom: "Inès" });
    await rattacherA(ailleurs.id, "mistral");
    const contexteAilleurs = contexteDUn(ailleurs, { societes: societesDe("mistral") });
    await db.journalModification.create({
      data: { evenementId: "evt-atlas", objet: "COMPTE", objetId: atlas.id, action: "CREATION", auteurId: null },
    });
    expect((await lireJournal("COMPTE", atlas.id, contexteAilleurs)).total).toBe(0);
    expect((await lireJournal("COMPTE", atlas.id, contexteDirecteur)).total).toBe(1);

    // L'API appelle les mêmes services, et refuse pareil.
    const operation = operationParNom("lire_compte");
    if (!operation) throw new Error("Opération lire_compte absente du catalogue.");
    const viaApi = await operation.appeler({ id: atlas.id, entree: {} }, contexteAilleurs);
    expect(viaApi.succes).toBe(false);
  });
});

describe("règle 32 — les rattachements", () => {
  it("on ne rattache personne à une société où l'on n'est pas soi-même, ni au Groupe", async () => {
    const gestionnaire = await creerUtilisateur("DIRECTEUR");
    const recrue = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(gestionnaire.id, {
      habilitation: {
        id: "hab_gestion",
        nom: "Gestion des accès",
        permissions: new Set(["GERER_UTILISATEURS"] as const),
        portee: "GROUPE",
      },
      societes: societesDe("mistral"),
    });

    attendreEchec(await rattacherAuxSocietes(recrue.id, { codes: ["groupe"] }, contexte));
    attendreEchec(await rattacherAuxSocietes(recrue.id, { codes: ["consulting"] }, contexte));
    attendreReussite(await rattacherAuxSocietes(recrue.id, { codes: ["mistral"] }, contexte));

    // Et le changement se lit sur sa fiche.
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "UTILISATEUR", objetId: recrue.id, champ: "societes" },
    });
    expect(ligne.nouvelleValeur).toBe("mistral");
  });
});

// -----------------------------------------------------------------------------
//  Lot 10·0 — le fondateur au Groupe, et la création tout ou rien
// -----------------------------------------------------------------------------

/**
 * Le contexte qu'établirait la connexion : LU EN BASE, et non fabriqué à la
 * main. C'est tout le sujet — le fondateur doit être au Groupe par son
 * habilitation, même quand sa fiche n'est rattachée à rien.
 */
async function contexteConnecte(
  utilisateurId: string,
  /** Une permission de plus : seul COSMIC FOUNDER gère les utilisateurs dans la grille livrée. */
  enPlus?: "GERER_UTILISATEURS",
): Promise<Contexte> {
  const identite = await lireIdentite(utilisateurId);
  if (!identite) throw new Error("Cette fiche devrait pouvoir entrer.");
  const permissions = new Set(identite.habilitation.permissions);
  if (enPlus) permissions.add(enPlus);
  return {
    utilisateurId,
    habilitation: { ...identite.habilitation, permissions },
    societes: identite.societes,
    entite: "mistral",
    origine: "INTERFACE",
  };
}

describe("lot 10·0 — le COSMIC FOUNDER est toujours au Groupe", () => {
  it("rattaché à RIEN, il se rattache au Groupe, à Mistral et à Consulting", async () => {
    // L'état exact de la base réelle avant ce lot : un fondateur sans société,
    // à qui tout rattachement était refusé — même le sien.
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    await rattacherA(fondateur.id);

    const contexte = await contexteConnecte(fondateur.id);
    expect(contexte.societes.toutLeGroupe).toBe(true);

    attendreReussite(
      await rattacherAuxSocietes(fondateur.id, { codes: ["groupe", "mistral", "consulting"] }, contexte),
    );
    const siennes = await db.utilisateurSociete.findMany({ where: { utilisateurId: fondateur.id } });
    expect(siennes.map((ligne) => ligne.societeCode).sort()).toEqual(["consulting", "groupe", "mistral"]);
  });

  it("au Groupe, on rattache quelqu'un à n'importe quelle société", async () => {
    const directeur = await creerUtilisateur("DIRECTEUR");
    await rattacherA(directeur.id, "groupe");
    const recrue = await creerUtilisateur("MANAGER");

    const contexte = await contexteConnecte(directeur.id, "GERER_UTILISATEURS");
    attendreReussite(await rattacherAuxSocietes(recrue.id, { codes: ["consulting"] }, contexte));
    attendreReussite(await rattacherAuxSocietes(recrue.id, { codes: ["mistral", "groupe"] }, contexte));
  });

  it("personne d'autre ne change ses propres sociétés", async () => {
    const directeur = await creerUtilisateur("DIRECTEUR");
    await rattacherA(directeur.id, "groupe");

    const refus = attendreEchec(
      await rattacherAuxSocietes(
        directeur.id,
        { codes: ["mistral"] },
        await contexteConnecte(directeur.id, "GERER_UTILISATEURS"),
      ),
    );
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain("vos propres sociétés");
  });

  it("le fondateur change ses sociétés, mais toujours pas sa propre habilitation", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = await contexteConnecte(fondateur.id);
    const manager = await db.habilitation.findUniqueOrThrow({ where: { code: "MANAGER" } });

    attendreReussite(await rattacherAuxSocietes(fondateur.id, { codes: ["mistral"] }, contexte));
    attendreEchec(
      await modifierUtilisateur(
        fondateur.id,
        { prenom: fondateur.prenom, nom: fondateur.nom, habilitationId: manager.id, actif: true },
        contexte,
      ),
    );
  });
});

describe("lot 10·0 — créer un utilisateur, tout ou rien", () => {
  const INVITATION = { prenom: "Camille", nom: "Rivière" };

  it("crée la fiche ET ses sociétés en une fois", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    await rattacherA(fondateur.id);

    const creee = attendreReussite(
      await inviterUtilisateur(
        { ...INVITATION, email: "camille@vectio.test", societes: ["mistral"] },
        await contexteConnecte(fondateur.id),
      ),
    );

    expect(creee.societes.codes).toEqual(["mistral"]);
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "UTILISATEUR", objetId: creee.id, champ: "societes" },
    });
    expect(ligne.nouvelleValeur).toBe("mistral");
  });

  it("une création refusée ne laisse AUCUNE fiche, et nomme TOUS les blocages", async () => {
    const gestionnaire = await creerUtilisateur("DIRECTEUR");
    await rattacherA(gestionnaire.id, "mistral");
    const parti = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });
    const avant = await db.utilisateur.count();

    const refus = attendreEchec(
      await inviterUtilisateur(
        {
          ...INVITATION,
          email: "refusee@vectio.test",
          responsableId: parti.id,
          // Une société où le gestionnaire n'est pas : c'était le cas qui
          // laissait une fiche créée « mais pas ses sociétés ».
          societes: ["consulting"],
        },
        await contexteConnecte(gestionnaire.id, "GERER_UTILISATEURS"),
      ),
    );

    expect(refus.message).toContain("Rien n'a été créé");
    expect(refus.message).toContain("responsable");
    expect(refus.message).toMatch(/consulting/i);
    expect(Object.keys(refus.erreurs ?? {}).sort()).toEqual(["responsableId", "societes"]);
    expect(await db.utilisateur.count()).toBe(avant);
    expect(await db.utilisateur.findUnique({ where: { email: "refusee@vectio.test" } })).toBeNull();
  });

  it("exige une société, et le dit avant de rien créer", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const avant = await db.utilisateur.count();

    for (const societes of [undefined, []]) {
      const refus = attendreEchec(
        await inviterUtilisateur(
          { ...INVITATION, email: "sans-societe@vectio.test", societes },
          await contexteConnecte(fondateur.id),
        ),
      );
      expect(refus.message).toContain("société au moins");
    }
    expect(await db.utilisateur.count()).toBe(avant);
  });
});
