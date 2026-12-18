/**
 * =============================================================================
 *  Lot 14 — Pas de double appel
 * =============================================================================
 *  Un contact avec qui un BM a eu un vrai échange sort du mode appel des
 *  AUTRES, reste dans le sien ; un contact client n'est dans le mode appel de
 *  personne ; la fiche dit qui suit ; la libération se décide par qui suit, sa
 *  ligne ou le COSMIC FOUNDER ; la règle traverse les sociétés par le numéro.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT, type FiltresBase } from "@/lib/filtres-prospection";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import { CLAUSE_COMPTE_CLIENT } from "@/lib/prospection";
import { compteClientPourLeDemarchage } from "@/lib/reservation-contact";
import * as listes from "@/lib/services/listes";
import * as prospection from "@/lib/services/prospection";
import * as reservations from "@/lib/services/reservations";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerCandidatEnBase,
  creerBesoinEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
  porteToutLeCatalogue,
} from "../outils";
import { exigerPermission } from "@/lib/services/droits";

const MAINTENANT = new Date();
const ilYa = (jours: number) => new Date(MAINTENANT.getTime() - jours * 86_400_000);
const tous = (surcharge: Partial<FiltresBase> = {}): FiltresBase => ({ ...FILTRES_PAR_DEFAUT, statut: "TOUS", ...surcharge });

/** Directeur → deux managers ; un collègue dans une autre branche. */
async function equipe() {
  const directeur = await creerUtilisateur("DIRECTEUR", { prenom: "Dora" });
  const appelant = await creerUtilisateur("MANAGER", { responsableId: directeur.id, prenom: "Aline" });
  const voisin = await creerUtilisateur("MANAGER", { responsableId: directeur.id, prenom: "Basile" });
  const autreDirecteur = await creerUtilisateur("DIRECTEUR", { prenom: "Didier" });
  const collegue = await creerUtilisateur("MANAGER", { responsableId: autreDirecteur.id, prenom: "Hugo" });
  return { directeur, appelant, voisin, collegue };
}

async function appel(contactId: string, auteurId: string, jours: number, issueAppel: string | null = "PAS_INTERESSE") {
  return db.activite.create({
    data: { type: "APPEL", sens: "SORTANT", sujet: "Appel", contactId, auteurId, issueAppel, dateActivite: ilYa(jours) },
  });
}

async function ordreDe(utilisateur: { id: string; code: string }, filtres = tous()) {
  return (await prospection.selectionnerProspects(filtres, contexteDUn(utilisateur), { maintenant: MAINTENANT })).ordre;
}

describe("un contact appelé par A ne sort pas dans le mode appel de B, mais reste dans celui de A", () => {
  it("le directeur voit le contact de son manager, appelé par lui : hors de son mode appel, affiché avec qui suit", async () => {
    const { directeur, appelant } = await equipe();
    const compte = await creerCompte("Atlas Conseil");
    const contact = await creerContact({ compteId: compte.id, proprietaireId: appelant.id, nom: "Suivi" });
    const libre = await creerContact({ compteId: compte.id, proprietaireId: appelant.id, nom: "Libre" });
    await appel(contact.id, appelant.id, 10);

    expect(await ordreDe(appelant)).toContain(contact.id);
    const chezLeDirecteur = await prospection.selectionnerProspects(tous(), contexteDUn(directeur), { maintenant: MAINTENANT });
    expect(chezLeDirecteur.ordre).not.toContain(contact.id);
    expect(chezLeDirecteur.ordre).toContain(libre.id);
    const affiche = chezLeDirecteur.comptes.flatMap((c) => c.prospects).find((p) => p.id === contact.id);
    expect(affiche?.blocage).toMatch(/^Suivi par Aline Martin jusqu'au \d{2}\/\d{2}$/);

    // La session d'appels suit la sélection.
    const session = await prospection.lireSessionAppel(tous(), { debut: new Date() }, contexteDUn(directeur));
    expect(session.restants).not.toContain(contact.id);
  });

  it("un appel sans réponse réserve 14 jours, puis le contact revient", async () => {
    const { directeur, appelant } = await equipe();
    const contact = await creerContact({ proprietaireId: appelant.id, nom: "Nrp" });
    const nrp = await appel(contact.id, appelant.id, 10, "NRP");
    expect(await ordreDe(directeur)).not.toContain(contact.id);
    await db.activite.update({ where: { id: nrp.id }, data: { dateActivite: ilYa(20) } });
    expect(await ordreDe(directeur)).toContain(contact.id);
  });

  it("un email envoyé sans réponse réserve 14 jours ; reçu, 90", async () => {
    const { directeur, appelant } = await equipe();
    const contact = await creerContact({ proprietaireId: appelant.id, nom: "Mail" });
    const envoi = await db.activite.create({
      data: { type: "EMAIL", sens: "SORTANT", sujet: "Bonjour", contactId: contact.id, auteurId: appelant.id, dateActivite: ilYa(20) },
    });
    expect(await ordreDe(directeur)).toContain(contact.id);
    await db.activite.update({ where: { id: envoi.id }, data: { sens: "ENTRANT" } });
    expect(await ordreDe(directeur)).not.toContain(contact.id);
  });

  it("un délai réglé change la réservation", async () => {
    const { directeur, appelant } = await equipe();
    const contact = await creerContact({ proprietaireId: appelant.id, nom: "Regle" });
    await appel(contact.id, appelant.id, 40);
    expect(await ordreDe(directeur)).not.toContain(contact.id);
    const avant = await db.parametresPilotage.upsert({ where: { id: "GENERAL" }, create: { id: "GENERAL" }, update: {} });
    try {
      await db.parametresPilotage.update({ where: { id: "GENERAL" }, data: { joursReservationEchange: 30 } });
      expect(await ordreDe(directeur)).toContain(contact.id);
    } finally {
      await db.parametresPilotage.update({ where: { id: "GENERAL" }, data: { joursReservationEchange: avant.joursReservationEchange } });
    }
  });

  it("un RDV pris attribue le contact à son BM pendant la durée réglée : hors de la prospection des autres", async () => {
    const { directeur, appelant } = await equipe();
    const contact = await creerContact({ proprietaireId: appelant.id, nom: "Rdv" });
    const rdv = await db.activite.create({
      data: {
        type: "RDV",
        sujet: "RDV pris",
        contactId: contact.id,
        auteurId: appelant.id,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "PRIS",
        rendezVousPrisLe: ilYa(10),
        dateActivite: ilYa(10),
      },
    });
    expect(await ordreDe(appelant)).toContain(contact.id);
    expect(await ordreDe(directeur)).not.toContain(contact.id);
    // Passé la durée réglée (90 jours), il revient.
    await db.activite.update({ where: { id: rdv.id }, data: { dateActivite: ilYa(100), rendezVousPrisLe: ilYa(100) } });
    expect(await ordreDe(directeur)).toContain(contact.id);
  });

  it("un BM désactivé libère ses réservations", async () => {
    const { directeur, appelant } = await equipe();
    const contact = await creerContact({ proprietaireId: appelant.id, nom: "Parti" });
    await appel(contact.id, appelant.id, 5);
    expect(await ordreDe(directeur)).not.toContain(contact.id);
    await db.utilisateur.update({ where: { id: appelant.id }, data: { actif: false } });
    expect(await ordreDe(directeur)).toContain(contact.id);
  });
});

describe("entre sociétés : la fiche, et les fiches au même numéro — jamais un nom seul", () => {
  it("le même numéro, écrit autrement sur une autre fiche, partage la réservation", async () => {
    const { directeur, appelant, voisin } = await equipe();
    const appele = await creerContact({ proprietaireId: appelant.id, nom: "Durand", telephone: "06 12 34 56 78" });
    const jumeau = await creerContact({ proprietaireId: voisin.id, nom: "Durand", mobile: "+33 6 12 34 56 78" });
    const homonyme = await creerContact({ proprietaireId: voisin.id, nom: "Durand", telephone: "01 99 99 99 99" });
    await appel(appele.id, appelant.id, 3);

    const ordre = await ordreDe(directeur);
    expect(ordre).not.toContain(jumeau.id);
    expect(ordre).toContain(homonyme.id);
  });
});

describe("un contact client n'est dans le mode appel de personne (décision 4)", () => {
  it("D+, déjà client, mission non annulée ou statut client : hors du mode appel, porteur compris", async () => {
    const { appelant } = await equipe();
    const candidat = await creerCandidatEnBase();
    const parMission = await creerCompte("Par mission");
    const besoin = await creerBesoinEnBase({ compteId: parMission.id });
    await creerMissionEnBase({ candidatId: candidat.id, compteId: parMission.id, besoinId: besoin.id, statut: "TERMINEE" });
    const annulee = await creerCompte("Mission annulée");
    const besoin2 = await creerBesoinEnBase({ compteId: annulee.id });
    await creerMissionEnBase({ candidatId: candidat.id, compteId: annulee.id, besoinId: besoin2.id, statut: "ANNULEE_AVANT_DEMARRAGE" });
    const parStatut = await db.compte.create({ data: { nom: "Par statut", statut: "CLIENT_INACTIF", proprietaireId: appelant.id } });
    const historique = await db.compte.create({ data: { nom: "Historique", dejaClientAvantCrm: true } });

    const ids = {
      mission: (await creerContact({ compteId: parMission.id, proprietaireId: appelant.id })).id,
      annulee: (await creerContact({ compteId: annulee.id, proprietaireId: appelant.id })).id,
      statut: (await creerContact({ compteId: parStatut.id, proprietaireId: appelant.id })).id,
      historique: (await creerContact({ compteId: historique.id, proprietaireId: appelant.id })).id,
    };
    const selection = await prospection.selectionnerProspects(tous(), contexteDUn(appelant), { maintenant: MAINTENANT });
    expect(selection.ordre).toEqual([ids.annulee]);
    const statut = selection.comptes.flatMap((c) => c.prospects).find((p) => p.id === ids.statut);
    expect(statut?.blocage).toBe("Client — contact géré par Aline Martin");
  });

  it("« Clients seulement » choisi : ses contacts clients s'appellent ; sans ce filtre, non (08/12/2026)", async () => {
    const { appelant, voisin } = await equipe();
    const client = await db.compte.create({ data: { nom: "Client choisi", dejaClientAvantCrm: true, proprietaireId: appelant.id } });
    const prospect = await creerCompte("Prospect à côté");
    const chezLeClient = await creerContact({ compteId: client.id, proprietaireId: appelant.id, nom: "Client" });
    const reserveParUnCollegue = await creerContact({ compteId: client.id, proprietaireId: appelant.id, nom: "Reserve" });
    const chezLeProspect = await creerContact({ compteId: prospect.id, proprietaireId: appelant.id, nom: "Prospect" });
    await appel(reserveParUnCollegue.id, voisin.id, 5);

    // Par défaut : le client sort du mode appel, le prospect y reste.
    const parDefaut = await ordreDe(appelant);
    expect(parDefaut).not.toContain(chezLeClient.id);
    expect(parDefaut).toContain(chezLeProspect.id);

    // « Clients seulement » : le client s'appelle ; la réservation d'un
    // collègue, elle, vaut toujours.
    const clients = await ordreDe(appelant, tous({ comptes: "CLIENTS" }));
    expect(clients).toContain(chezLeClient.id);
    expect(clients).not.toContain(reserveParUnCollegue.id);
    expect(clients).not.toContain(chezLeProspect.id);

    // Même avec le statut par défaut (« à appeler et à rappeler ») : un client
    // jamais contacté depuis trente jours est « à appeler ».
    const parStatut = await ordreDe(appelant, { ...FILTRES_PAR_DEFAUT, comptes: "CLIENTS" });
    expect(parStatut).toContain(chezLeClient.id);
  });

  it("une filiale cliente ne rend pas client tout le groupe", async () => {
    const { appelant } = await equipe();
    const maison = await creerCompte("Maison-mère");
    const filiale = await db.compte.create({ data: { nom: "Filiale", dejaClientAvantCrm: true, compteParentId: maison.id } });
    const chezLaMere = await creerContact({ compteId: maison.id, proprietaireId: appelant.id });
    await creerContact({ compteId: filiale.id, proprietaireId: appelant.id });
    expect(await ordreDe(appelant)).toEqual([chezLaMere.id]);
  });

  it("la clause SQL et la fonction en mémoire disent la même chose", async () => {
    const candidat = await creerCandidatEnBase();
    const comptes = [
      await creerCompte("Rien"),
      await db.compte.create({ data: { nom: "Statut", statut: "CLIENT" } }),
      await db.compte.create({ data: { nom: "Ancien", dejaClientAvantCrm: true } }),
    ];
    const avecMission = await creerCompte("Mission");
    const besoin = await creerBesoinEnBase({ compteId: avecMission.id });
    await creerMissionEnBase({ candidatId: candidat.id, compteId: avecMission.id, besoinId: besoin.id, statut: "A_DEMARRER" });
    comptes.push(avecMission);

    const ids = comptes.map((c) => c.id);
    const parSql = new Set(
      (await db.compte.findMany({ where: { id: { in: ids }, ...CLAUSE_COMPTE_CLIENT }, select: { id: true } })).map((c) => c.id),
    );
    const lus = await db.compte.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        statut: true,
        dejaClientAvantCrm: true,
        ouverture: { select: { id: true } },
        _count: { select: { missions: { where: { archiveLe: null, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } } } } },
      },
    });
    for (const compte of lus) {
      const enMemoire = compteClientPourLeDemarchage({
        ouvert: !!compte.ouverture,
        dejaClientAvantCrm: compte.dejaClientAvantCrm,
        statut: compte.statut,
        missionsNonAnnulees: compte._count.missions,
      });
      expect(enMemoire, compte.id).toBe(parSql.has(compte.id));
    }
    expect(parSql.size).toBe(3);
  });

  it("le porteur du compte retrouve ses clients silencieux dans « Ma journée », lui seul", async () => {
    const { appelant, voisin } = await equipe();
    const client = await db.compte.create({ data: { nom: "Client fidèle", dejaClientAvantCrm: true, proprietaireId: appelant.id } });
    const silencieux = await creerContact({ compteId: client.id, proprietaireId: voisin.id, nom: "Silence", dernierContactLe: ilYa(45) });
    await creerContact({ compteId: client.id, proprietaireId: appelant.id, nom: "Recent", dernierContactLe: ilYa(5) });
    await creerContact({ compteId: client.id, proprietaireId: appelant.id, nom: "Non", statut: "PAS_INTERESSE", dernierContactLe: ilYa(45) });

    const chezLePorteur = await prospection.listerClientsSansNouvelles(contexteDUn(appelant), MAINTENANT);
    expect(chezLePorteur?.lignes.map((l) => l.id)).toEqual([silencieux.id]);
    expect((await prospection.listerClientsSansNouvelles(contexteDUn(voisin), MAINTENANT))?.total).toBe(0);
  });
});

describe("la fiche n'est pas bloquée : elle dit qui suit, et qui peut libérer", () => {
  it("lit la réservation ; celui qui suit et sa ligne peuvent libérer, un collègue d'une autre branche non", async () => {
    const { directeur, appelant, voisin, collegue } = await equipe();
    const contact = await creerContact({ proprietaireId: appelant.id, nom: "Fiche" });
    await appel(contact.id, appelant.id, 2);

    const vueDuVoisin = await reservations.lireReservationDuContact(contact.id, contexteDUn(voisin));
    expect(vueDuVoisin).toMatchObject({ client: false, parMoi: false, peutLiberer: false });
    expect(vueDuVoisin?.libelle).toMatch(/^Suivi par Aline Martin/);
    expect((await reservations.lireReservationDuContact(contact.id, contexteDUn(appelant)))?.parMoi).toBe(true);
    expect((await reservations.lireReservationDuContact(contact.id, contexteDUn(directeur)))?.peutLiberer).toBe(true);

    attendreEchec(await reservations.libererReservation(contact.id, contexteDUn(collegue)));
    attendreEchec(await reservations.libererReservation(contact.id, contexteDUn(voisin)));
    expect(attendreReussite(await reservations.libererReservation(contact.id, contexteDUn(directeur))).liberees).toBe(1);

    expect(await ordreDe(directeur)).toContain(contact.id);
    const trace = await db.journalModification.findFirst({ where: { objet: "CONTACT", objetId: contact.id, action: "DECISION" } });
    expect(trace?.champ).toBe("Réservation");
    expect(trace?.auteurId).toBe(directeur.id);

    // Plus rien à libérer.
    attendreEchec(await reservations.libererReservation(contact.id, contexteDUn(directeur)));
    // Un nouvel échange réserve de nouveau.
    await appel(contact.id, appelant.id, 0);
    expect(await ordreDe(directeur)).not.toContain(contact.id);
  });

  it("le COSMIC FOUNDER libère n'importe quelle réservation ; jamais en « voir comme »", async () => {
    const { appelant, collegue } = await equipe();
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const contact = await creerContact({ proprietaireId: appelant.id, nom: "Partout", telephone: "07 11 22 33 44" });
    const jumeau = await creerContact({ proprietaireId: collegue.id, nom: "Partout", telephone: "0711223344" });
    await appel(contact.id, appelant.id, 2);

    const regarde = contexteDUn(cosmic, {
      observateur: { utilisateurId: collegue.id, prenom: "H", nom: "M", depuisLe: new Date() },
    });
    attendreEchec(await reservations.libererReservation(contact.id, regarde));
    // La libération vaut pour les fiches au même numéro.
    expect(attendreReussite(await reservations.libererReservation(contact.id, contexteDUn(cosmic))).liberees).toBe(2);
    expect(await db.liberationReservation.count({ where: { contactId: jumeau.id } })).toBe(1);
  });
});

describe("les listes de prospection", () => {
  it("un contact suivi par un collègue n'entre pas dans sa liste", async () => {
    const { directeur, appelant } = await equipe();
    const contact = await creerContact({ proprietaireId: appelant.id, nom: "Liste" });
    await appel(contact.id, appelant.id, 2);
    const liste = await db.liste.create({ data: { nom: "Campagne", creeParId: directeur.id } });
    const refus = attendreEchec(
      await listes.basculerContactDansListe({ contactId: contact.id, listeId: liste.id, present: true }, contexteDUn(directeur)),
    );
    // 18/12/2026 : la case « réservés par un collègue », cochée par défaut.
    expect(refus.message).toMatch(/Réservé par Aline Martin/);
  });

  // 18/12/2026 (règle 80) : « client » est une CASE de la porte, décochée par
  // défaut ; cochée, un compte client par sa seule mission est écarté.
  it("un compte client — même par sa seule mission — est écarté par la case « clients »", async () => {
    const { directeur } = await equipe();
    const candidat = await creerCandidatEnBase();
    const compte = await creerCompte("Client par mission");
    const besoin = await creerBesoinEnBase({ compteId: compte.id });
    await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id });
    const contact = await creerContact({ compteId: compte.id, proprietaireId: directeur.id });
    const liste = await db.liste.create({ data: { nom: "Campagne 2", creeParId: directeur.id } });
    const refus = attendreEchec(
      await listes.basculerContactDansListe(
        { contactId: contact.id, listeId: liste.id, present: true, filtres: { exclureClients: true, exclureRdvAVenir: false, exclureAppelesRecemment: false, exclureReservesCollegue: true } },
        contexteDUn(directeur),
      ),
    );
    expect("filtre" in refus ? refus.filtre : null).toBe("exclureClients");
    // Case décochée (le défaut) : il entre.
    attendreReussite(await listes.basculerContactDansListe({ contactId: contact.id, listeId: liste.id, present: true }, contexteDUn(directeur)));
  });
});

describe("LIBERER_RESERVATIONS n'est porté que par le COSMIC FOUNDER et Admin CRM", () => {
  it("dans les habilitations livrées", () => {
    for (const habilitation of HABILITATIONS_INITIALES) {
      expect(habilitation.permissions.includes("LIBERER_RESERVATIONS"), habilitation.code).toBe(porteToutLeCatalogue(habilitation));
    }
    // Les deux sens, par la porte des services.
    expect(exigerPermission(contexteDUn({ id: "x", code: "ADMIN_CRM" }), "LIBERER_RESERVATIONS")).toBeNull();
    expect(exigerPermission(contexteDUn({ id: "x", code: "FOUNDER" }), "LIBERER_RESERVATIONS")).not.toBeNull();
    expect(exigerPermission(contexteDUn({ id: "x", code: "MANAGER" }), "LIBERER_RESERVATIONS")).not.toBeNull();
  });

  it("dans la base, après la migration", async () => {
    const lignes = await db.permissionHabilitation.findMany({
      where: { permission: "LIBERER_RESERVATIONS", habilitation: { code: { not: null } } },
      select: { habilitation: { select: { verrouillee: true, code: true } } },
    });
    expect(lignes.length).toBeGreaterThan(0);
    expect(lignes.every((ligne) => porteToutLeCatalogue(ligne.habilitation))).toBe(true);
  });
});
