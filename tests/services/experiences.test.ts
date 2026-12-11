/**
 * =============================================================================
 *  Lot « Intelligence de compte » — IC2 : le parcours passé des candidats
 * =============================================================================
 *  Une expérience citée se rattache au bon compte malgré l'orthographe ; un
 *  compte inexistant est PROPOSÉ, jamais créé d'office ; un interlocuteur
 *  cité devient un contact « cité par un candidat » ; pas de référence sans
 *  accord ; l'anonymisation du candidat vide ce qui concerne le tiers.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as experiences from "@/lib/services/experiences";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const contexte = contexteDe(null);

describe("une expérience citée", () => {
  it("se rattache d'office au bon compte malgré une orthographe différente", async () => {
    const compte = await creerCompte("Groupe Méridien");
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(
      await experiences.creerExperience(candidat.id, { entreprise: "MERIDIEN S.A.S." }, contexte),
    );
    expect(experience.compteId).toBe(compte.id);
    expect(await db.journalModification.count({ where: { objet: "EXPERIENCE", objetId: experience.id } })).toBe(1);
  });

  it("préfère la filiale connue quand l'entité citée la nomme", async () => {
    const groupe = await creerCompte("Banque Atlantique");
    const filiale = await db.compte.create({ data: { nom: "Atlantique Leasing", compteParentId: groupe.id } });
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(
      await experiences.creerExperience(
        candidat.id,
        { entreprise: "BANQUE ATLANTIQUE", entiteCitee: "Atlantique Leasing SAS" },
        contexte,
      ),
    );
    expect(experience.compteId).toBe(filiale.id);
  });

  it("propose un compte voisin sans rattacher, et ne crée aucun compte inexistant", async () => {
    await creerCompte("Orion");
    const candidat = await creerCandidatEnBase();
    const avant = await db.compte.count();

    const voisine = attendreReussite(await experiences.creerExperience(candidat.id, { entreprise: "Orion Digital" }, contexte));
    const inconnue = attendreReussite(await experiences.creerExperience(candidat.id, { entreprise: "Zéphyr Analytics" }, contexte));

    expect(voisine.compteId).toBeNull();
    expect(inconnue.compteId).toBeNull();
    expect(await db.compte.count()).toBe(avant);

    const liste = attendreReussite(await experiences.listerExperiences(candidat.id, contexte));
    const proposee = liste.find((e) => e.id === voisine.id);
    expect(proposee?.propositions.map((p) => p.nom)).toEqual(["Orion"]);
    expect(liste.find((e) => e.id === inconnue.id)?.propositions).toEqual([]);
  });

  it("crée le compte prospect à la demande, et le rattache dans la même écriture", async () => {
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(await experiences.creerExperience(candidat.id, { entreprise: "Nébuleuse SAS" }, contexte));
    const rattachee = attendreReussite(await experiences.creerCompteDepuisExperience(experience.id, {}, contexte));
    const compte = await db.compte.findUniqueOrThrow({ where: { id: rattachee.compteId! } });
    expect(compte).toMatchObject({ nom: "Nébuleuse SAS", statut: "PROSPECT" });
  });

  it("refuse une fin avant le début", async () => {
    const candidat = await creerCandidatEnBase();
    const echec = attendreEchec(
      await experiences.creerExperience(candidat.id, { entreprise: "Exemple", debut: "2024-05", fin: "2023-01" }, contexte),
    );
    expect(echec.erreurs?.fin).toBeDefined();
  });
});

describe("l'interlocuteur cité", () => {
  it("devient un contact du compte, source « cité par un candidat »", async () => {
    const compte = await creerCompte("Vega Industries");
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(
      await experiences.creerExperience(
        candidat.id,
        { entreprise: "Vega Industries", interlocuteurNom: "Claire Martin", interlocuteurFonction: "DSI", familleDirection: "DSI" },
        contexte,
      ),
    );
    const apres = attendreReussite(
      await experiences.creerContactDepuisInterlocuteur(experience.id, { prenom: "Claire", nom: "Martin" }, contexte),
    );
    const contact = await db.contact.findUniqueOrThrow({ where: { id: apres.interlocuteurContactId! } });
    expect(contact).toMatchObject({
      compteId: compte.id,
      source: "CITE_PAR_CANDIDAT",
      intitulePoste: "DSI",
      familleDirection: "DSI",
    });
  });

  it("ne se rattache qu'à un contact du compte où le candidat a travaillé", async () => {
    await creerCompte("Sirius");
    const ailleurs = await creerContact();
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(await experiences.creerExperience(candidat.id, { entreprise: "Sirius" }, contexte));
    const echec = attendreEchec(await experiences.rattacherInterlocuteur(experience.id, { contactId: ailleurs.id }, contexte));
    expect(echec.code).toBe("ETAT");
  });
});

describe("la prise de référence", () => {
  async function experienceAvecInterlocuteur(accord: string) {
    const compte = await creerCompte(`Altaïr ${accord}`);
    const contact = await db.contact.create({ data: { prenom: "Paul", nom: "Durand", compteId: compte.id, societes: { create: [{ societeCode: "mistral" }] } } });
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(
      await experiences.creerExperience(candidat.id, { entreprise: compte.nom, accordReference: accord }, contexte),
    );
    attendreReussite(await experiences.rattacherInterlocuteur(experience.id, { contactId: contact.id }, contexte));
    return { experience, contact, candidat };
  }

  it("est refusée sans l'accord du candidat", async () => {
    const { experience } = await experienceAvecInterlocuteur("A_DEMANDER");
    const echec = attendreEchec(await experiences.consignerPriseDeReference(experience.id, {}, contexte));
    expect(echec.message).toMatch(/accord/);
    expect(await db.activite.count({ where: { sujet: { contains: "référence" } } })).toBe(0);
  });

  it("avec l'accord, laisse une trace sur le candidat et une sur le contact, sans nommer le candidat", async () => {
    const { experience, contact, candidat } = await experienceAvecInterlocuteur("OUI");
    attendreReussite(await experiences.consignerPriseDeReference(experience.id, {}, contexte));
    const surCandidat = await db.activite.findFirstOrThrow({ where: { candidatId: candidat.id } });
    const surContact = await db.activite.findFirstOrThrow({ where: { contactId: contact.id } });
    expect(surCandidat.sujet).toMatch(/Paul Durand/);
    expect(surContact.candidatId).toBeNull();
    expect(surContact.sujet).not.toMatch(candidat.nom);
  });

  it("est refusée si le contact s'est opposé au démarchage", async () => {
    const { experience, contact } = await experienceAvecInterlocuteur("OUI");
    await db.contact.update({ where: { id: contact.id }, data: { optOut: true } });
    const echec = attendreEchec(await experiences.consignerPriseDeReference(experience.id, {}, contexte));
    expect(echec.message).toMatch(/opposé/);
  });

  it("date l'accord quand il est donné", async () => {
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(await experiences.creerExperience(candidat.id, { entreprise: "Deneb" }, contexte));
    expect(experience.accordReferenceLe).toBeNull();
    const maintenant = new Date("2026-11-25T10:00:00");
    const apres = attendreReussite(
      await experiences.changerAccordReference(experience.id, { accordReference: "OUI" }, contexte, maintenant),
    );
    expect(apres.accordReferenceLe).toEqual(maintenant);
  });
});

describe("l'anonymisation du candidat", () => {
  it("vide ce qui concerne le tiers cité, dans la fiche et dans le journal", async () => {
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(
      await experiences.creerExperience(
        candidat.id,
        { entreprise: "Rigel", interlocuteurNom: "Anne Leroy", interlocuteurFonction: "CTO", role: "Architecte" },
        contexte,
      ),
    );
    attendreReussite(await experiences.changerAccordReference(experience.id, { accordReference: "OUI", accordReferenceMoyen: "EC1" }, contexte));
    attendreReussite(await anonymiserCandidat(candidat.id, contexte));

    const apres = await db.experienceCandidat.findUniqueOrThrow({ where: { id: experience.id } });
    expect(apres).toMatchObject({ interlocuteurNom: null, interlocuteurFonction: null, role: null, accordReferenceMoyen: null });
    const valeurs = await db.journalModification.findMany({ where: { objet: "EXPERIENCE", objetId: experience.id } });
    expect(valeurs.every((ligne) => ligne.nouvelleValeur === null && ligne.ancienneValeur === null)).toBe(true);
  });
});

describe("les droits sur le parcours d'un candidat", () => {
  it("refusent d'écrire, et de lire, le parcours d'une personne en mission hors périmètre", async () => {
    const moi = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const autre = await creerUtilisateur("MANAGER", { prenom: "Yanis" });
    const candidat = await creerCandidatEnBase({ proprietaireId: autre.id });
    const client = await creerCompte("Client de Yanis");
    const besoin = await creerBesoinEnBase({ compteId: client.id, proprietaireId: autre.id });
    await creerMissionEnBase({ candidatId: candidat.id, compteId: client.id, besoinId: besoin.id, proprietaireId: autre.id });

    const ecriture = attendreEchec(await experiences.creerExperience(candidat.id, { entreprise: "Exemple" }, contexteDUn(moi)));
    expect(ecriture.code).toBe("PERIMETRE");
    const lecture = attendreEchec(await experiences.listerExperiences(candidat.id, contexteDUn(moi)));
    expect(lecture.code).toBe("PERIMETRE");
    expect(await db.experienceCandidat.count()).toBe(0);

    // Le porteur de la mission, lui, écrit.
    attendreReussite(await experiences.creerExperience(candidat.id, { entreprise: "Exemple" }, contexteDUn(autre)));
  });
});
