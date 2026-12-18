/**
 * =============================================================================
 *  Qui voit quoi — section C du lot 8
 * =============================================================================
 *  Trois règles qui se tiennent, et qui ne valent QUE si elles tiennent
 *  ensemble :
 *
 *    1. LE VIVIER DES DISPONIBLES EST COMMUN ; une personne EN MISSION ne se
 *       voit que dans le périmètre de sa mission.
 *    2. LES CONTACTS SUIVENT LE PÉRIMÈTRE ; le COMPTE, lui, reste visible de
 *       tous, avec le nom de qui le suit.
 *    3. LE DÉDOUBLONNAGE CONTINUE DE CHERCHER PARTOUT. Sans lui, cloisonner la
 *       lecture serait le pire des deux mondes : on ne verrait pas la fiche, et
 *       on en créerait une seconde.
 *
 *  La troisième est la raison d'être des deux premières : c'est elle qui
 *  remplace la visibilité qu'on retire.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleNom } from "@/lib/dedoublonnage";
import { filtreVivier, perimetreDesUtilisateurs, PERIMETRE_TOTAL } from "@/lib/perimetre";
import { personneVisible } from "@/lib/services/visibilite";
import {
  lireCandidatAModifier,
  lireFicheCandidat,
  listerCandidats,
} from "@/lib/services/candidats";
import {
  creerCompte as creerFicheCompte,
  lireFicheCompte,
  listerComptes,
} from "@/lib/services/comptes";
import {
  creerContact as creerFicheContact,
  lireFicheContact,
  listerContacts,
} from "@/lib/services/contacts";
import { preparerRendezVous } from "@/lib/services/preparation";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const COMPTE_MINIMAL = {
  nom: "Banque Exemple",
  statut: "PROSPECT",
  typeCompte: "CLIENT_FINAL",
};

/**
 * Deux ingénieurs d'affaires qui ne se voient pas : chacun est à la tête de sa
 * propre branche, donc ni l'un ni l'autre n'est dans le périmètre de l'autre.
 */
async function deuxEquipes() {
  const moi = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  const autre = await creerUtilisateur("MANAGER", { prenom: "Yanis" });
  const direction = await creerUtilisateur("DIRECTEUR", { prenom: "Sabine" });
  return { moi, autre, direction };
}

/** Une personne en mission chez un client, portée par `porteurId`. */
async function mettreEnMission(candidatId: string, porteurId: string, statut = "EN_COURS") {
  const compte = await creerCompte(`Client ${candidatId.slice(-5)}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurId });
  return creerMissionEnBase({
    candidatId,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteurId,
    statut,
  });
}

async function creerPersonne(proprietaireId: string | null, nom = "Durand") {
  return db.candidat.create({
    data: {
      prenom: "Alex",
      nom,
      proprietaireId,
      source: "SAISIE_MANUELLE",
      // Clé de dédoublonnage, obligatoire en base : le service la calcule,
      // une écriture directe doit la poser elle-même.
      cleNom: cleNom("Alex", nom),
    },
  });
}

describe("le vivier des disponibles est commun", () => {
  it("une personne sans mission se voit de tous, même suivie par quelqu'un d'autre", async () => {
    const { moi, autre } = await deuxEquipes();
    const libre = await creerPersonne(autre.id);

    const vivier = await listerCandidats({}, contexteDUn(moi));
    expect(vivier.lignes.map((ligne) => ligne.id)).toContain(libre.id);

    const fiche = attendreReussite(await lireFicheCandidat(libre.id, {}, contexteDUn(moi)));
    expect(fiche.id).toBe(libre.id);
  });

  it("une personne EN MISSION ailleurs disparaît de la liste et sa fiche se refuse", async () => {
    const { moi, autre } = await deuxEquipes();
    const prise = await creerPersonne(autre.id);
    await mettreEnMission(prise.id, autre.id);

    const vivier = await listerCandidats({}, contexteDUn(moi));
    expect(vivier.lignes.map((ligne) => ligne.id)).not.toContain(prise.id);

    const refus = attendreEchec(await lireFicheCandidat(prise.id, {}, contexteDUn(moi)));
    expect(refus.code).toBe("PERIMETRE");
    // Le refus ne nomme ni le client, ni l'affaire : ce serait déjà
    // l'information commerciale qu'on cloisonne.
    expect(refus.message).not.toContain("Client");
  });

  it("le formulaire de modification se ferme comme la fiche", async () => {
    // Une liste filtrée ne protège rien quand les identifiants circulent dans
    // des liens : /candidats/<id>/modifier est une seconde porte sur la même
    // donnée.
    const { moi, autre } = await deuxEquipes();
    const prise = await creerPersonne(autre.id);
    await mettreEnMission(prise.id, autre.id);

    expect(attendreEchec(await lireCandidatAModifier(prise.id, contexteDUn(moi))).code).toBe(
      "PERIMETRE",
    );
  });

  it("mais reste visible de qui porte la mission, et de la direction", async () => {
    const { autre, direction } = await deuxEquipes();
    const prise = await creerPersonne(null);
    await mettreEnMission(prise.id, autre.id);

    const parLePorteur = await listerCandidats({}, contexteDUn(autre));
    expect(parLePorteur.lignes.map((ligne) => ligne.id)).toContain(prise.id);

    const parLaDirection = await listerCandidats({}, contexteDUn(direction));
    expect(parLaDirection.lignes.map((ligne) => ligne.id)).toContain(prise.id);
  });

  it("une mission TERMINÉE la rend au vivier commun", async () => {
    // C'est l'occupation qui cloisonne, pas l'historique : quelqu'un dont la
    // mission s'est achevée est de nouveau disponible, donc de nouveau visible
    // — sinon le vivier se viderait tout seul, mission après mission.
    const { moi, autre } = await deuxEquipes();
    const revenue = await creerPersonne(autre.id);
    await mettreEnMission(revenue.id, autre.id, "TERMINEE");

    const vivier = await listerCandidats({}, contexteDUn(moi));
    expect(vivier.lignes.map((ligne) => ligne.id)).toContain(revenue.id);
  });

  it("la clause SQL et le verdict en mémoire disent la même chose", async () => {
    // LES DEUX EXISTENT PARCE QU'UNE LISTE NE PEUT PAS CHARGER LES MISSIONS DE
    // DEUX CENTS CANDIDATS. Deux expressions d'une même règle finissent par
    // diverger : ce test est ce qui les tient ensemble.
    const { moi, autre } = await deuxEquipes();
    const libre = await creerPersonne(autre.id, "Libre");
    const sienne = await creerPersonne(moi.id, "Sienne");
    await mettreEnMission(sienne.id, moi.id);
    const prise = await creerPersonne(autre.id, "Prise");
    await mettreEnMission(prise.id, autre.id);

    const perimetre = perimetreDesUtilisateurs([moi.id]);
    const contexte = contexteDUn(moi);

    const parLaClause = await db.candidat.findMany({
      where: filtreVivier(perimetre),
      select: { id: true },
    });
    const vusParLaClause = new Set(parLaClause.map((ligne) => ligne.id));

    for (const personne of [libre, sienne, prise]) {
      const missions = await db.mission.findMany({
        where: { candidatId: personne.id, statut: { in: ["A_DEMARRER", "EN_COURS"] } },
        select: { proprietaireId: true, entite: true, compteId: true },
      });
      const enMemoire = personneVisible(contexte, perimetre, personne, missions);

      expect(enMemoire, personne.nom).toBe(vusParLaClause.has(personne.id));
    }

    // Et la clause ne borne rien quand le périmètre est total.
    expect(filtreVivier(PERIMETRE_TOTAL)).toEqual({});
  });
});

describe("les contacts suivent le périmètre, le compte reste partagé", () => {
  it("un contact suivi par quelqu'un d'autre est grisé dans la liste, sans coordonnées, et sa fiche se refuse", async () => {
    const { moi, autre } = await deuxEquipes();
    const compte = await creerCompte();
    const sien = await db.contact.create({
      data: {
        prenom: "Claire",
        nom: "Fontaine",
        compteId: compte.id,
        proprietaireId: autre.id,
        source: "SAISIE_MANUELLE",
        societes: { create: [{ societeCode: "mistral" }] },
      },
    });

    // 18/12/2026 (décision de Louis) : la liste le montre, grisé.
    const liste = await listerContacts({}, contexteDUn(moi));
    expect(liste.lignes.find((ligne) => ligne.id === sien.id)).toMatchObject({ grise: true, email: null, telephone: null });

    const refus = attendreEchec(await lireFicheContact(sien.id, {}, contexteDUn(moi)));
    expect(refus.code).toBe("PERIMETRE");
    expect(refus.message).toContain("transférer");
  });

  it("le compte d'un collègue est grisé dans la liste ; sa fiche ne dit que qui le suit", async () => {
    // Décision de Louis du 18/12/2026 (qui remplace celle du 08/12) : la liste
    // montre toute la société, le compte d'un collègue grisé ; sa fiche ne
    // s'ouvre pas, elle dit qui le suit et offre de demander l'accès.
    const { moi, autre } = await deuxEquipes();
    const compte = await db.compte.create({
      data: { nom: "Méridien Assurances", proprietaireId: autre.id },
    });

    const liste = await listerComptes({}, contexteDUn(moi));
    expect(liste.lignes.find((ligne) => ligne.id === compte.id)).toMatchObject({ grise: true, suiviPar: expect.stringContaining("Yanis") });

    const refus = await lireFicheCompte(compte.id, {}, contexteDUn(moi));
    expect(refus.succes).toBe(false);
    expect(!refus.succes && refus.compteDejaOuvert?.phrase).toContain("Yanis");
  });

  it("la fiche du compte ANNONCE les contacts qu'elle ne montre pas", async () => {
    // Un trou inexpliqué est pire qu'une ligne « 2 contacts hors de votre
    // périmètre » : sans le compte, on croit l'entreprise vierge.
    const { moi, autre } = await deuxEquipes();
    const compte = await creerCompte();
    for (const [prenom, nom, proprietaireId] of [
      ["A", "Un", autre.id],
      ["B", "Deux", autre.id],
      ["C", "Trois", moi.id],
    ]) {
      await db.contact.create({
        data: {
          prenom,
          nom,
          compteId: compte.id,
          proprietaireId,
          source: "SAISIE_MANUELLE",
          societes: { create: [{ societeCode: "mistral" }] },
        },
      });
    }

    const fiche = attendreReussite(await lireFicheCompte(compte.id, {}, contexteDUn(moi)));
    expect(fiche.contacts).toHaveLength(1);
    expect(fiche.contactsHorsPerimetre).toBe(2);

    // Et le compteur de la liste ne décrit pas ce qu'il refuse de montrer.
    const liste = await listerComptes({}, contexteDUn(moi));
    const ligne = liste.lignes.find((candidate) => candidate.id === compte.id);
    expect(ligne?._count.contacts).toBe(1);
  });

  it("UN INTERLOCUTEUR OPPOSÉ AU DÉMARCHAGE FAIT RECULER, même hors périmètre", async () => {
    // LE DÉFAUT QU'A RÉVÉLÉ LE CLOISONNEMENT, trouvé en le posant : taire une
    // opposition parce qu'elle est suivie par quelqu'un d'autre ferait appeler
    // une personne qui s'y est opposée (règle 4). Savoir qu'on ne doit PAS
    // appeler n'est pas une information commerciale, c'est une protection.
    const { moi, autre } = await deuxEquipes();
    const compte = await creerCompte();
    await db.contact.create({
      data: {
        prenom: "Sarah",
        nom: "Benali",
        compteId: compte.id,
        proprietaireId: autre.id,
        optOut: true,
        source: "SAISIE_MANUELLE",
        societes: { create: [{ societeCode: "mistral" }] },
      },
    });

    const fiche = attendreReussite(
      await preparerRendezVous({ compteId: compte.id }, contexteDUn(moi)),
    );

    expect(
      fiche.pointsDAttention.some((point) => point.libelle === "Opposition au démarchage"),
    ).toBe(true);
  });
});

describe("le dédoublonnage cherche dans toute la base", () => {
  it("une entreprise déjà enregistrée se refuse, et le message dit à qui la demander", async () => {
    const { moi, autre } = await deuxEquipes();
    await db.compte.create({ data: { nom: "Groupe Méridien", proprietaireId: autre.id } });

    const refus = attendreEchec(
      await creerFicheCompte(
        { ...COMPTE_MINIMAL, nom: "Groupe Méridien" },
        contexteDUn(moi),
      ),
    );

    expect(refus.message).toContain("existe déjà");
    expect(refus.message).toContain("Yanis Martin");
    expect(refus.message).toContain("transfert");
    expect(await db.compte.count()).toBe(1);
  });

  it("la casse et les accents ne fabriquent pas un doublon", async () => {
    // PostgreSQL tient compte de la casse là où le métier ne la voit pas :
    // « GROUPE MERIDIEN » et « Groupe Méridien » sont la même entreprise, et
    // la comparaison se fait donc en mémoire, sur la forme normalisée.
    const { moi } = await deuxEquipes();
    await db.compte.create({ data: { nom: "Groupe Méridien", proprietaireId: moi.id } });

    const refus = attendreEchec(
      await creerFicheCompte(
        { ...COMPTE_MINIMAL, nom: "GROUPE MERIDIEN" },
        contexteDUn(moi),
      ),
    );
    expect(refus.message).toContain("existe déjà");
  });

  it("le même SIREN sous un autre nom se refuse aussi", async () => {
    const { moi, autre } = await deuxEquipes();
    await db.compte.create({
      data: { nom: "Méridien Tech Services", siren: "552100554", proprietaireId: autre.id },
    });

    const refus = attendreEchec(
      await creerFicheCompte(
        { ...COMPTE_MINIMAL, nom: "Méridien Technologies", siren: "552100554" },
        contexteDUn(moi),
      ),
    );
    expect(refus.message).toContain("existe déjà");
  });

  it("une entreprise vraiment nouvelle passe", async () => {
    const { moi } = await deuxEquipes();
    await db.compte.create({ data: { nom: "Groupe Méridien", proprietaireId: moi.id } });

    const cree = attendreReussite(
      await creerFicheCompte({ ...COMPTE_MINIMAL, nom: "Nova Retail" }, contexteDUn(moi)),
    );
    expect(cree.nom).toBe("Nova Retail");
  });

  it("un contact invisible reste INTROUVABLE à la création, et le message dit qui le suit", async () => {
    // Sans ce garde-fou, cloisonner les contacts serait le pire des deux
    // mondes : on ne voit pas la fiche, et on en crée une seconde.
    const { moi, autre } = await deuxEquipes();
    const compte = await creerCompte();
    await db.contact.create({
      data: {
        prenom: "Claire",
        nom: "Fontaine",
        email: "claire.fontaine@exemple.fr",
        compteId: compte.id,
        proprietaireId: autre.id,
        source: "SAISIE_MANUELLE",
        societes: { create: [{ societeCode: "mistral" }] },
      },
    });

    const refus = attendreEchec(
      await creerFicheContact(
        {
          prenom: "Claire",
          nom: "Fontaine",
          email: "claire.fontaine@exemple.fr",
          compteId: compte.id,
          statut: "A_CONTACTER",
          source: "SAISIE_MANUELLE",
        },
        contexteDUn(moi),
      ),
    );

    expect(refus.message).toContain("Claire Fontaine");
    expect(refus.message).toContain("Yanis Martin");
    expect(refus.message).toContain("transfert");
  });
});
