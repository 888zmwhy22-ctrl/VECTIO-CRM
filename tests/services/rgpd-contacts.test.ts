/**
 * RGPD des CONTACTS (lot I6), à la main : la règle de conservation en base
 * confrontée aux fonctions pures, l'écran de conservation, la durée réglable,
 * la prolongation, l'anonymisation et la liste d'opposition qui lui survit.
 */

import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addMonths } from "date-fns";
import { db } from "@/lib/db";
import {
  clauseEchangeEmane,
  echangeEmaneDuContact,
  filtreEcheanceContactAvant,
  finDeConservationContact,
  type EchangePourConservation,
} from "@/lib/conservation-contacts";
import * as rgpd from "@/lib/services/rgpd-contacts";
import { restaurerContact } from "@/lib/services/contacts";
import { chargerListeOpposition, MESSAGE_CLE_ABSENTE, MESSAGE_CLE_CHANGEE } from "@/lib/services/oppositions";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  porteLeNombre,
} from "../outils";

const MAINTENANT = new Date("2026-11-26T10:00:00");
const ilYA = (mois: number) => addMonths(MAINTENANT, -mois);
const ADMIN = contexteDe(null, { ...contexteDuCode("COSMIC_FOUNDER") });

const echange = (champs: Partial<EchangePourConservation>): EchangePourConservation => ({
  type: "APPEL",
  sens: "SORTANT",
  issueAppel: null,
  etatRendezVous: null,
  dateActivite: ilYA(1),
  archiveLe: null,
  ...champs,
});

// La clé des empreintes, propre à ces tests ; remise dans son état ensuite.
const CLE_D_ORIGINE = process.env.CLE_EMPREINTES_OPPOSITION;
beforeEach(() => {
  process.env.CLE_EMPREINTES_OPPOSITION = randomBytes(32).toString("base64");
});
afterEach(() => {
  if (CLE_D_ORIGINE === undefined) delete process.env.CLE_EMPREINTES_OPPOSITION;
  else process.env.CLE_EMPREINTES_OPPOSITION = CLE_D_ORIGINE;
});

/** Un contact collecté il y a `mois` mois, jamais répondu. */
async function contactCollecte(mois: number, donnees: Parameters<typeof creerContact>[0] = {}) {
  const contact = await creerContact(donnees);
  return db.contact.update({ where: { id: contact.id }, data: { dateCollecte: ilYA(mois) } });
}

describe("la clause en base dit la même chose que les fonctions pures", () => {
  it("sur un jeu de situations variées, à plusieurs dates", async () => {
    const compte = await creerCompte();
    const candidat = await creerCandidatEnBase();
    const besoin = await creerBesoinEnBase({ compteId: compte.id });

    const situations: { collecte: number; echanges?: Partial<EchangePourConservation>[]; mission?: object }[] = [
      { collecte: 40 },
      { collecte: 34 },
      { collecte: 2 },
      { collecte: 40, echanges: [{ sens: "ENTRANT", type: "EMAIL", dateActivite: ilYA(5) }] },
      { collecte: 40, echanges: [{ issueAppel: "NRP", dateActivite: ilYA(1) }] },
      { collecte: 40, echanges: [{ issueAppel: "BESOIN", dateActivite: ilYA(37) }] },
      { collecte: 40, echanges: [{ type: "RDV", etatRendezVous: "ANNULE", dateActivite: ilYA(3) }] },
      { collecte: 40, echanges: [{ type: "RDV", etatRendezVous: "REALISE", dateActivite: ilYA(34) }] },
      { collecte: 40, echanges: [{ sens: "ENTRANT", dateActivite: ilYA(2), archiveLe: ilYA(1) }] },
      { collecte: 40, echanges: [{ type: "NOTE", sens: "ENTRANT", dateActivite: ilYA(1) }] },
      { collecte: 40, mission: { statut: "EN_COURS" } },
      { collecte: 40, mission: { statut: "TERMINEE", finReelleLe: ilYA(35) } },
      { collecte: 40, mission: { statut: "TERMINEE", finReelleLe: ilYA(38) } },
      { collecte: 40, mission: { statut: "TERMINEE", finReelleLe: null, finPrevueLe: ilYA(30) } },
      { collecte: 40, mission: { statut: "ANNULEE_AVANT_DEMARRAGE", annuleeLe: ilYA(12) } },
      { collecte: 40, mission: { statut: "EN_COURS", archiveLe: ilYA(1) } },
      // Annulée avant le lot I6 : pas de date d'annulation, la dernière
      // modification en tient lieu (posée par Prisma à l'écriture : maintenant).
      { collecte: 40, mission: { statut: "ANNULEE_AVANT_DEMARRAGE", annuleeLe: null } },
    ];

    const ids: string[] = [];
    for (const situation of situations) {
      const contact = await creerContact({ compteId: compte.id });
      await db.contact.update({ where: { id: contact.id }, data: { dateCollecte: ilYA(situation.collecte) } });
      for (const champs of situation.echanges ?? []) {
        await db.activite.create({
          data: { sujet: "Échange", contactId: contact.id, ...echange(champs) },
        });
      }
      if (situation.mission) {
        const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id });
        await db.mission.update({ where: { id: mission.id }, data: { contactId: contact.id, ...situation.mission } });
      }
      ids.push(contact.id);
    }
    // Une prolongation : au-delà d'une des dates de contrôle, pas de l'autre.
    await db.contact.update({ where: { id: ids[0] }, data: { conservationJusquau: addMonths(MAINTENANT, 1) } });

    const contacts = await db.contact.findMany({
      where: { id: { in: ids } },
      include: {
        activites: true,
        missionsSuivies: {
          select: { statut: true, finReelleLe: true, finPrevueLe: true, annuleeLe: true, modifieLe: true, archiveLe: true },
        },
      },
    });

    for (const date of [MAINTENANT, addMonths(MAINTENANT, 2), addMonths(MAINTENANT, 30)]) {
      const attendus = contacts
        .filter((contact) => {
          const emanes = contact.activites
            .filter((activite) => echangeEmaneDuContact(activite, MAINTENANT))
            .map((activite) => activite.dateActivite.getTime());
          const fin = finDeConservationContact({
            ...contact,
            dernierEchangeEmaneLe: emanes.length ? new Date(Math.max(...emanes)) : null,
            missions: contact.missionsSuivies,
          });
          return fin !== null && fin <= date;
        })
        .map((contact) => contact.id)
        .sort();

      const enBase = (
        await db.contact.findMany({
          where: { AND: [{ id: { in: ids } }, filtreEcheanceContactAvant(date, MAINTENANT)] },
          select: { id: true },
        })
      )
        .map((contact) => contact.id)
        .sort();

      expect(enBase).toEqual(attendus);
      expect(attendus.length).toBeGreaterThan(0);
    }

    // Et la clause des échanges seule, ligne à ligne.
    const activites = await db.activite.findMany({ where: { contactId: { in: ids } } });
    const parClause = new Set(
      (await db.activite.findMany({ where: { contactId: { in: ids }, ...clauseEchangeEmane(MAINTENANT) } })).map(
        (activite) => activite.id,
      ),
    );
    for (const activite of activites) {
      expect(parClause.has(activite.id)).toBe(echangeEmaneDuContact(activite, MAINTENANT));
    }
  });
});


describe("l'écran de conservation", () => {
  it("liste les échus et les échéances proches, pour GERER_RGPD seulement", async () => {
    const echu = await contactCollecte(40);
    const bientot = await contactCollecte(35);
    const recent = await contactCollecte(2);
    const repondu = await contactCollecte(40);
    await db.activite.create({
      data: { sujet: "Il rappelle", contactId: repondu.id, ...echange({ sens: "ENTRANT", dateActivite: ilYA(3) }) },
    });

    const listes = attendreReussite(await rgpd.listerConservationContacts(ADMIN, MAINTENANT));
    expect(listes.echus.map((ligne) => ligne.id)).toEqual([echu.id]);
    expect(listes.bientot.map((ligne) => ligne.id)).toEqual([bientot.id]);
    expect(listes.echus[0].depart).toEqual({ nature: "COLLECTE", le: ilYA(40) });
    const tous = [...listes.echus, ...listes.bientot].map((ligne) => ligne.id);
    expect(tous).not.toContain(recent.id);
    expect(tous).not.toContain(repondu.id);

    for (const code of ["FOUNDER", "DIRECTEUR", "MANAGER", "RECRUTEUR"]) {
      attendreEchec(await rgpd.listerConservationContacts(contexteDe(null, contexteDuCode(code)), MAINTENANT));
    }
  });

  it("suit la durée réglée, qui se journalise et reste dans ses bornes", async () => {
    const contact = await contactCollecte(14);
    let listes = attendreReussite(await rgpd.listerConservationContacts(ADMIN, MAINTENANT));
    expect(listes.echus).toHaveLength(0);

    attendreEchec(await rgpd.modifierDureeConservationContacts({ dureeConservationContactsMois: 48 }, ADMIN));
    attendreEchec(await rgpd.modifierDureeConservationContacts({ dureeConservationContactsMois: 3 }, ADMIN));
    attendreEchec(
      await rgpd.modifierDureeConservationContacts(
        { dureeConservationContactsMois: 12 },
        contexteDe(null, contexteDuCode("DIRECTEUR")),
      ),
    );
    attendreReussite(await rgpd.modifierDureeConservationContacts({ dureeConservationContactsMois: "12" }, ADMIN));

    listes = attendreReussite(await rgpd.listerConservationContacts(ADMIN, MAINTENANT));
    expect(listes.dureeMois).toBe(12);
    expect(listes.echus.map((ligne) => ligne.id)).toEqual([contact.id]);
    expect(
      await db.journalModification.count({ where: { objet: "PARAMETRES_RGPD", champ: "dureeConservationContactsMois" } }),
    ).toBe(1);
  });
});

describe("prolonger", () => {
  it("au-delà de l'échéance seulement, avec un motif, et en sélection", async () => {
    const a = await contactCollecte(40);
    const b = await contactCollecte(40);
    const motif = "Litige en cours avec ce prospect, à garder.";

    attendreEchec(
      await rgpd.prolongerConservationContact(a.id, { conservationJusquau: "2026-01-01", conservationMotif: motif }, ADMIN, MAINTENANT),
    );
    attendreEchec(
      await rgpd.prolongerConservationContact(a.id, { conservationJusquau: "2027-06-01", conservationMotif: "court" }, ADMIN, MAINTENANT),
    );
    // Garder au-delà de l'échéance est une décision RGPD : GERER_RGPD seulement.
    for (const code of ["FOUNDER", "DIRECTEUR", "MANAGER"]) {
      const autre = contexteDe(null, contexteDuCode(code));
      attendreEchec(
        await rgpd.prolongerConservationContact(a.id, { conservationJusquau: "2027-06-01", conservationMotif: motif }, autre, MAINTENANT),
      );
      attendreEchec(
        await rgpd.prolongerSelectionContacts({ ids: [a.id], conservationJusquau: "2027-06-01", conservationMotif: motif }, autre),
      );
      attendreEchec(await rgpd.lireConservationDuContact(a.id, autre, MAINTENANT));
    }
    const bilan = attendreReussite(
      await rgpd.prolongerSelectionContacts({ ids: [a.id, b.id], conservationJusquau: "2027-06-01", conservationMotif: motif }, ADMIN),
    );
    expect(bilan.refus).toEqual([]);
    expect(bilan.traites).toBe(2);

    const listes = attendreReussite(await rgpd.listerConservationContacts(ADMIN, MAINTENANT));
    expect(listes.echus).toHaveLength(0);
    expect(await db.journalModification.count({ where: { objet: "CONTACT", champ: "conservationMotif" } })).toBe(2);
  });
});

describe("anonymiser", () => {
  async function situation() {
    const compte = await creerCompte("Banque Exemple");
    const contact = await contactCollecte(40, {
      compteId: compte.id,
      prenom: "Jeanne",
      nom: "Martin",
      email: "jeanne.martin@banque.test",
      telephone: "06 12 34 56 78",
      intitulePoste: "DSI",
      notes: "Préfère être appelée le matin",
      statut: "INTERESSE",
    });
    await db.contact.update({ where: { id: contact.id }, data: { linkedinUrl: "https://www.linkedin.com/in/jeanne-martin?trk=x" } });
    const appel = await db.activite.create({
      data: {
        sujet: "Appel avec Jeanne",
        compteRendu: "Jeanne cherche un architecte",
        contactId: contact.id,
        compteId: compte.id,
        etapeBusiness: "COLD_CALL",
        ...echange({ issueAppel: "BESOIN", dateActivite: ilYA(38) }),
      },
    });
    const tache = await db.tache.create({
      data: { titre: "Rappeler Jeanne", description: "Sur son portable", echeanceLe: ilYA(37), contactId: contact.id },
    });
    const candidat = await creerCandidatEnBase();
    const experience = await db.experienceCandidat.create({
      data: {
        candidatId: candidat.id,
        entreprise: "Banque Exemple",
        interlocuteurNom: "Jeanne Martin",
        interlocuteurFonction: "DSI",
        interlocuteurContactId: contact.id,
      },
    });
    const liste = await db.liste.create({ data: { nom: "Campagne" } });
    await db.contactDansListe.create({ data: { contactId: contact.id, listeId: liste.id } });
    await db.journalModification.create({
      data: { evenementId: "e1", objet: "CONTACT", objetId: contact.id, action: "MODIFICATION", champ: "email", ancienneValeur: "ancienne@banque.test", nouvelleValeur: "jeanne.martin@banque.test" },
    });
    return { compte, contact, appel, tache, experience };
  }

  it("efface l'identité et les textes, garde les chiffres, archive et sort des listes", async () => {
    const { compte, contact, appel, tache, experience } = await situation();

    attendreEchec(await rgpd.anonymiserContact(contact.id, {}, contexteDe(null, contexteDuCode("DIRECTEUR")), MAINTENANT));
    expect(attendreReussite(await rgpd.anonymiserContact(contact.id, {}, ADMIN, MAINTENANT)).dejaAnonymise).toBe(false);

    const apres = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(apres).toMatchObject({
      prenom: rgpd.PRENOM_ANONYME,
      nom: rgpd.NOM_ANONYME,
      email: null,
      telephone: null,
      linkedinUrl: null,
      intitulePoste: null,
      notes: null,
      compteId: compte.id,
      statut: "INTERESSE",
      source: contact.source,
      optOut: false,
    });
    expect(apres.dateCollecte).toEqual(contact.dateCollecte);
    expect(apres.anonymiseLe).toEqual(MAINTENANT);
    expect(apres.archiveLe).toEqual(MAINTENANT);

    expect(await db.activite.findUniqueOrThrow({ where: { id: appel.id } })).toMatchObject({
      sujet: "Échange anonymisé",
      compteRendu: null,
      etapeBusiness: "COLD_CALL",
      issueAppel: "BESOIN",
    });
    expect(await db.tache.findUniqueOrThrow({ where: { id: tache.id } })).toMatchObject({
      titre: "Relance anonymisée",
      description: null,
    });
    expect(await db.experienceCandidat.findUniqueOrThrow({ where: { id: experience.id } })).toMatchObject({
      entreprise: "Banque Exemple",
      interlocuteurNom: null,
      interlocuteurFonction: null,
    });
    expect(await db.contactDansListe.count({ where: { contactId: contact.id } })).toBe(0);
    const journal = await db.journalModification.findMany({ where: { objet: "CONTACT", objetId: contact.id } });
    expect(journal.some((ligne) => ligne.ancienneValeur || ligne.nouvelleValeur)).toBe(false);
    expect(journal.map((ligne) => ligne.action)).toEqual(expect.arrayContaining(["ANONYMISATION", "ARCHIVAGE"]));
    // Pas d'opposition : rien n'est retenu.
    expect(await db.oppositionDemarchage.count()).toBe(0);

    // Idempotent ; et la fiche ne se restaure pas.
    expect(attendreReussite(await rgpd.anonymiserContact(contact.id, {}, ADMIN, MAINTENANT)).dejaAnonymise).toBe(true);
    attendreEchec(await restaurerContact(contact.id, ADMIN));

    const listes = attendreReussite(await rgpd.listerConservationContacts(ADMIN, MAINTENANT));
    expect(listes.echus).toHaveLength(0);
    expect(listes.anonymises.map((ligne) => ligne.id)).toEqual([contact.id]);
  });

  it("refuse pendant une mission dont il est l'interlocuteur", async () => {
    const { compte, contact } = await situation();
    const candidat = await creerCandidatEnBase();
    const besoin = await creerBesoinEnBase({ compteId: compte.id });
    const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id });
    await db.mission.update({ where: { id: mission.id }, data: { contactId: contact.id } });

    attendreEchec(await rgpd.anonymiserContact(contact.id, {}, ADMIN, MAINTENANT));
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).anonymiseLe).toBeNull();
  });

  it("garde l'opposition en empreintes HMAC, reconnues malgré une écriture différente", async () => {
    const { contact } = await situation();
    attendreReussite(await rgpd.anonymiserContact(contact.id, { opposition: true }, ADMIN, MAINTENANT));

    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).optOut).toBe(true);
    const empreintes = await db.oppositionDemarchage.findMany();
    expect(empreintes.map((ligne) => ligne.nature).sort()).toEqual(["EMAIL", "LINKEDIN", "NOM_COMPTE", "TELEPHONE"]);
    // Rien de lisible : ni l'adresse, ni le numéro.
    const brut = JSON.stringify(empreintes);
    expect(brut).not.toMatch(/jeanne|banque/i);
    // Une empreinte est de l'hexadécimal : le numéro s'y chercherait par hasard.
    expect(porteLeNombre(empreintes, 612345678)).toBe(false);

    const liste = attendreReussite(await chargerListeOpposition());
    expect(liste.estOpposee({ email: " Jeanne.Martin@BANQUE.test " })).toBe(true);
    expect(liste.estOpposee({ mobile: "+33 6 12 34 56 78" })).toBe(true);
    expect(liste.estOpposee({ linkedinUrl: "linkedin.com/in/Jeanne-Martin/" })).toBe(true);
    expect(liste.estOpposee({ email: "quelquun@autre.test", telephone: "0699999999" })).toBe(false);
  });

  it("sans la clé, ou avec une autre clé, refuse — et n'efface rien", async () => {
    const premier = await situation();
    await db.contact.update({ where: { id: premier.contact.id }, data: { optOut: true } });

    delete process.env.CLE_EMPREINTES_OPPOSITION;
    expect(attendreEchec(await rgpd.anonymiserContact(premier.contact.id, {}, ADMIN, MAINTENANT)).message).toBe(
      MESSAGE_CLE_ABSENTE,
    );
    expect((await db.contact.findUniqueOrThrow({ where: { id: premier.contact.id } })).nom).toBe("Martin");

    process.env.CLE_EMPREINTES_OPPOSITION = randomBytes(32).toString("base64");
    attendreReussite(await rgpd.anonymiserContact(premier.contact.id, {}, ADMIN, MAINTENANT));

    // La liste existe : une clé absente ou changée la rendrait muette, on refuse.
    delete process.env.CLE_EMPREINTES_OPPOSITION;
    expect(attendreEchec(await chargerListeOpposition()).message).toBe(MESSAGE_CLE_ABSENTE);
    process.env.CLE_EMPREINTES_OPPOSITION = randomBytes(32).toString("base64");
    expect(attendreEchec(await chargerListeOpposition()).message).toBe(MESSAGE_CLE_CHANGEE);
  });

  it("anonymise une sélection, et dit pourquoi un contact ne l'a pas été", async () => {
    const a = await contactCollecte(40, { email: "a@exemple.test" });
    const b = await contactCollecte(40, { email: "b@exemple.test" });
    const bilan = attendreReussite(await rgpd.anonymiserSelectionContacts({ ids: [a.id, b.id, "inconnu"] }, ADMIN));
    expect(bilan.traites).toBe(2);
    expect(bilan.refus.map((ligne) => ligne.id)).toEqual(["inconnu"]);
  });
});
