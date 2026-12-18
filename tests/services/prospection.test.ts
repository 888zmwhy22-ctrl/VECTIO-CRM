/**
 * =============================================================================
 *  Base de prospection et mode appel (lot 10c)
 * =============================================================================
 *  Les quatre promesses du lot :
 *    · la sélection filtrée est EXACTEMENT celle que le mode appel parcourt ;
 *    · « RDV pris » crée un P+ (un rendez-vous à venir, état PRIS) ;
 *    · aucun détail d'un contact hors droits — en « Toute la base », un
 *      nombre et le nom de qui suit, jamais une personne ;
 *    · un opposé au démarchage n'apparaît nulle part et ne s'appelle pas.
 *  Et ce qui les tient : la définition de « à appeler », l'atomicité d'un
 *  résultat d'appel, les filtres enregistrés relus avec le périmètre de qui
 *  les ouvre.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { suggererAccroche } from "@/lib/accroche";
import {
  brutDe,
  FILTRES_PAR_DEFAUT,
  lireFiltresBase,
  metiersDuPoste,
  versRequete,
  type FiltresBase,
} from "@/lib/filtres-prospection";
import * as appels from "@/lib/services/appels";
import * as comptes from "@/lib/services/comptes";
import * as filtresEnregistres from "@/lib/services/filtres-prospection";
import * as prospection from "@/lib/services/prospection";
import * as recherche from "@/lib/services/recherche";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerCompte,
  creerContact,
  creerUtilisateur,
  rattacherA,
  societesDe,
} from "../outils";

const MAINTENANT = new Date(2026, 10, 12, 10, 0);

function filtres(surcharge: Partial<FiltresBase> = {}): FiltresBase {
  return { ...FILTRES_PAR_DEFAUT, ...surcharge };
}

/** Directeur → Manager ; un collègue dans une autre branche. */
async function equipe() {
  const directeur = await creerUtilisateur("DIRECTEUR", { prenom: "Dora" });
  const manager = await creerUtilisateur("MANAGER", { responsableId: directeur.id, prenom: "Camille" });
  const autreDirecteur = await creerUtilisateur("DIRECTEUR", { prenom: "Didier" });
  const collegue = await creerUtilisateur("MANAGER", { responsableId: autreDirecteur.id, prenom: "Hugo" });
  return { directeur, manager, collegue };
}

async function client(nom: string) {
  return db.compte.create({ data: { nom, dejaClientAvantCrm: true } });
}

describe("les critères voyagent dans l'adresse", () => {
  it("se relisent à l'identique, sans les valeurs par défaut", () => {
    const criteres = filtres({ metiers: ["DATA_IA", "CYBER"], seniorites: ["C_LEVEL"], localisation: "Lyon", comptes: "PROSPECTS" });
    const requete = versRequete(criteres);
    expect(lireFiltresBase(brutDe(new URLSearchParams(requete)))).toEqual(criteres);
    expect(versRequete(FILTRES_PAR_DEFAUT)).toBe("");
  });

  it("ignore une valeur inventée", () => {
    const lus = lireFiltresBase({ metier: ["DATA_IA", "PIRATE"], statut: "N_IMPORTE_QUOI" });
    expect(lus.metiers).toEqual(["DATA_IA"]);
    expect(lus.statut).toBe(FILTRES_PAR_DEFAUT.statut);
  });
});

describe("le métier se déduit du poste", () => {
  it("par début de mot, sans accents ni casse", () => {
    expect(metiersDuPoste("Directrice Data & IA", null)).toContain("DATA_IA");
    expect(metiersDuPoste("Acheteuse IT", null)).toEqual(expect.arrayContaining(["ACHATS", "DSI"]));
    expect(metiersDuPoste("Responsable Sécurité", null)).toContain("CYBER");
    expect(metiersDuPoste(null, "Ressources humaines")).toContain("RH");
  });

  it("un mot court doit être entier", () => {
    // « it » ne doit pas attraper « Itinéraires », ni « ia » « Social ».
    expect(metiersDuPoste("Responsable Itinéraires", null)).not.toContain("DSI");
    expect(metiersDuPoste("Chargée de relations sociales", null)).not.toContain("DATA_IA");
  });
});

describe("l'accroche ne s'invente pas", () => {
  it("s'appuie sur le fait le plus fort, et dit quand elle n'en a pas", () => {
    expect(suggererAccroche({ client: true, consultant: { prenom: "Nathan", poste: "Data Engineer" }, information: "x" }).appui).toBe("CONSULTANT");
    expect(suggererAccroche({ client: false, information: "Budget 2027 en cours. Rappeler après le comité." })).toEqual({
      appui: "INFORMATION",
      texte: "À reprendre : Budget 2027 en cours.",
    });
    expect(suggererAccroche({ client: false }).appui).toBe("GENERIQUE");
  });
});

describe("« à appeler » et « à rappeler »", () => {
  it("chez un prospect le statut ; un client n'est jamais dans le mode appel (lot 14) ; une relance future attend son jour", async () => {
    const { manager } = await equipe();
    const prospect = await creerCompte("Atlas Conseil");
    const unClient = await client("Méridien Tech");
    await db.compte.update({ where: { id: unClient.id }, data: { proprietaireId: manager.id } });
    const ids = {
      aContacter: (await creerContact({ compteId: prospect.id, proprietaireId: manager.id, nom: "Neuf" })).id,
      contacte: (await creerContact({ compteId: prospect.id, proprietaireId: manager.id, nom: "Vu", statut: "CONTACTE" })).id,
      clientSilencieux: (await creerContact({ compteId: unClient.id, proprietaireId: manager.id, nom: "Silence", statut: "INTERESSE", dernierContactLe: new Date(2026, 8, 1) })).id,
      clientRecent: (await creerContact({ compteId: unClient.id, proprietaireId: manager.id, nom: "Recent", dernierContactLe: new Date(2026, 10, 10) })).id,
      relanceDue: (await creerContact({ compteId: prospect.id, proprietaireId: manager.id, nom: "Due", statut: "CONTACTE" })).id,
      relanceFuture: (await creerContact({ compteId: prospect.id, proprietaireId: manager.id, nom: "Futur", statut: "NRP" })).id,
      oppose: (await creerContact({ compteId: prospect.id, proprietaireId: manager.id, nom: "Oppose", optOut: true })).id,
    };
    await db.tache.create({ data: { titre: "Rappeler", echeanceLe: new Date(2026, 10, 12, 9), contactId: ids.relanceDue } });
    await db.tache.create({ data: { titre: "Rappeler", echeanceLe: new Date(2026, 10, 20, 9), contactId: ids.relanceFuture } });

    const ctx = contexteDUn(manager);
    const lire = async (statut: FiltresBase["statut"]) =>
      (await prospection.selectionnerProspects(filtres({ statut }), ctx, { maintenant: MAINTENANT })).ordre;

    // « Aujourd'hui » : la relance du jour D'ABORD, puis le jamais appelé (09/12/2026).
    expect(await lire("AUJOURDHUI")).toEqual([ids.relanceDue, ids.aContacter]);
    // « À relancer » : ceux qu'on a déjà essayés, relance future comprise.
    expect(new Set(await lire("A_RELANCER"))).toEqual(new Set([ids.contacte, ids.relanceDue, ids.relanceFuture]));
    const tout = await lire("TOUS");
    expect(tout).not.toContain(ids.oppose);
    // Les deux contacts du client restent AFFICHÉS, jamais dans l'ordre d'appel.
    expect(tout).toHaveLength(4);
    const affiches = (await prospection.selectionnerProspects(filtres({ statut: "TOUS" }), ctx, { maintenant: MAINTENANT })).comptes
      .flatMap((c) => c.prospects)
      .filter((p) => p.blocage);
    expect(new Set(affiches.map((p) => p.id))).toEqual(new Set([ids.clientSilencieux, ids.clientRecent]));

    // Le client silencieux depuis trente jours : dans « Ma journée » de qui porte le compte.
    const silencieux = await prospection.listerClientsSansNouvelles(ctx, MAINTENANT);
    expect(silencieux?.lignes.map((l) => l.id)).toEqual([ids.clientSilencieux]);
  });
});

describe("une ESN concurrente ne se prospecte pas (26/11/2026)", () => {
  it("ses contacts sortent de la base et du mode appel ; un contact sans entreprise reste", async () => {
    const { manager } = await equipe();
    const prospect = await creerCompte("Atlas Conseil");
    const esn = await db.compte.create({ data: { nom: "Capgemini", typeCompte: "ESN_CONCURRENT" } });
    const garde = (await creerContact({ compteId: prospect.id, proprietaireId: manager.id, nom: "Garde" })).id;
    const sansCompte = (await creerContact({ proprietaireId: manager.id, nom: "Libre" })).id;
    const chezEsn = (await creerContact({ compteId: esn.id, proprietaireId: manager.id, nom: "Esn" })).id;

    const ctx = contexteDUn(manager);
    const { ordre } = await prospection.selectionnerProspects(filtres({ statut: "TOUS" }), ctx, { maintenant: MAINTENANT });
    expect(new Set(ordre)).toEqual(new Set([garde, sansCompte]));
    expect(ordre).not.toContain(chezEsn);
    const session = await prospection.lireSessionAppel(filtres({ statut: "TOUS" }), { debut: new Date() }, ctx);
    // Sans numéro, ils sont « à enrichir » (lot E) : comptés à part, jamais l'ESN.
    expect(session.total + session.aEnrichir.length).toBe(2);
    expect(session.aEnrichir.map((c) => c.id)).not.toContain(chezEsn);
  });
});

describe("la sélection est celle du mode appel", () => {
  it("même nombre, même ordre, et le filtre métier tient dans les deux", async () => {
    const { manager } = await equipe();
    const compte = await creerCompte("Nova Retail");
    const autre = await client("Hélio Énergie");
    await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Data", intitulePoste: "Head of Data", mobile: "06 11 22 33 44" });
    await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Achats", intitulePoste: "Acheteuse" });
    await creerContact({ compteId: autre.id, proprietaireId: manager.id, nom: "Cdo", intitulePoste: "Chief Data Officer" });
    // Même métier, mais déjà contacté : hors de la sélection « à appeler ».
    // C'est lui qui distingue la sélection de la session si elles divergent.
    await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Deja", intitulePoste: "Data Analyst", statut: "CONTACTE" });

    const ctx = contexteDUn(manager);
    const criteres = filtres({ metiers: ["DATA_IA"], statut: "AUJOURDHUI" });
    const base = attendreReussite(await prospection.lireBaseProspection(criteres, { page: 1 }, ctx));
    const session = await prospection.lireSessionAppel(criteres, { debut: new Date() }, ctx);

    // « Cdo » est chez un client : plus jamais « à appeler » (lot 14).
    expect(base.stats.contacts).toBe(1);
    expect(session.total).toBe(base.stats.contacts);
    expect(session.restants).toEqual(base.ordre);
    expect(session.courant?.id).toBe(base.ordre[0]);
  });

  it("lot E : un contact sans numéro sort de la file, « à enrichir » ; « Suivant » renvoie en fin de file", async () => {
    const { manager } = await equipe();
    const compte = await creerCompte("Véga");
    const a = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Aa", telephone: "01 40 00 00 01" });
    const b = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Bb", telephone: "01 40 00 00 02" });
    const sansNumero = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Cc" });
    const ctx = contexteDUn(manager);

    const session = await prospection.lireSessionAppel(filtres(), { debut: new Date() }, ctx);
    expect(session.aEnrichir.map((c) => c.id)).toEqual([sansNumero.id]);
    expect(session.restants).not.toContain(sansNumero.id);
    // « À enrichir » est compté à part : la session est de ceux qu'on peut appeler.
    expect(session.total).toBe(2);

    const premier = session.restants[0];
    const passe = await prospection.lireSessionAppel(filtres(), { debut: new Date(), passes: [premier] }, ctx);
    expect(passe.restants).toEqual([...session.restants.filter((id) => id !== premier), premier]);
    expect(passe.courant?.id).not.toBe(premier);
    expect(new Set(passe.restants)).toEqual(new Set([a.id, b.id]));
  });

  it("un contact appelé reste dans la session, compté comme traité", async () => {
    const { manager } = await equipe();
    const compte = await creerCompte("Orion");
    const a = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Alpha", telephone: "01" });
    const b = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Beta", telephone: "02" });
    const ctx = contexteDUn(manager);
    const debut = new Date(Date.now() - 1000);

    attendreReussite(await appels.enregistrerResultatAppel({ contactId: a.id, issue: "NRP" }, ctx));
    attendreReussite(await appels.enregistrerResultatAppel({ contactId: b.id, issue: "PAS_INTERESSE" }, ctx));

    const session = await prospection.lireSessionAppel(filtres(), { debut }, ctx);
    // Beta n'est plus « à appeler » (pas intéressé), Alpha l'est encore (NRP)
    // mais déjà traité : la session les compte tous deux, n'en propose aucun.
    expect(session.total).toBe(2);
    expect(session.traites).toBe(2);
    expect(session.restants).toEqual([]);
    expect(session.compteurs).toEqual({ appels: 2, decroches: 1, rdv: 0 });
  });
});

describe("« RDV pris » crée un P+", () => {
  it("l'appel, le rendez-vous à venir et le statut, dans une transaction", async () => {
    const { manager } = await equipe();
    const compte = await creerCompte("Banque Lumen");
    const contact = await creerContact({ compteId: compte.id, proprietaireId: manager.id, notes: "Ancienne note" });
    const ctx = contexteDUn(manager);

    const resultat = attendreReussite(
      await appels.enregistrerResultatAppel(
        { contactId: contact.id, issue: "RDV_PRIS", rdvLe: "2026-11-17T10:00", lieu: "Visio Teams", information: "Chantier IA en 2027" },
        ctx,
        MAINTENANT,
      ),
    );

    const rdv = await db.activite.findUniqueOrThrow({ where: { id: resultat.rendezVousId! } });
    expect(rdv).toMatchObject({ type: "RDV", etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", natureCompte: "PROSPECT", lieu: "Visio Teams" });
    const appel = await db.activite.findUniqueOrThrow({ where: { id: resultat.appelId } });
    expect(appel).toMatchObject({ type: "APPEL", etapeBusiness: "COLD_CALL", issueAppel: "RDV_PRIS", compteId: compte.id });

    const apres = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    // 16/12/2026 : un RDV PRIS laisse « Contacté » ; « Rencontré » attend le RDV réalisé.
    expect(apres.statut).toBe("CONTACTE");
    expect(apres.notes).toBe("Chantier IA en 2027");
    const journal = await db.journalModification.findMany({ where: { objetId: contact.id } });
    expect(journal.some((ligne) => ligne.champ === "notes")).toBe(true);
  });

  it("un rendez-vous daté du passé est refusé, et rien n'est écrit", async () => {
    const { manager } = await equipe();
    const contact = await creerContact({ compteId: (await creerCompte("Hier")).id, proprietaireId: manager.id });
    const avant = await db.activite.count();
    attendreEchec(
      await appels.enregistrerResultatAppel({ contactId: contact.id, issue: "RDV_PRIS", rdvLe: "2026-11-01T10:00" }, contexteDUn(manager), MAINTENANT),
    );
    expect(await db.activite.count()).toBe(avant);
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("A_CONTACTER");
  });

  it("« Besoin détecté » n'est plus accepté (rien n'est écrit), « Rappeler le… » pose une relance", async () => {
    const { manager } = await equipe();
    const compte = await creerCompte("Méridien Assurances");
    const contact = await creerContact({ compteId: compte.id, proprietaireId: manager.id });
    const ctx = contexteDUn(manager);

    // 14/12/2026 : un besoin ne naît plus d'un appel — il se crée depuis un
    // rendez-vous ou sur le compte. L'issue est refusée, et rien n'est écrit.
    const activites = await db.activite.count();
    const besoins = await db.besoin.count();
    attendreEchec(
      await appels.enregistrerResultatAppel(
        { contactId: contact.id, issue: "BESOIN", besoinTitre: "Data Engineer senior", besoinTjm: "650", besoinDebut: "2026-12-01" },
        ctx,
        MAINTENANT,
      ),
    );
    expect(await db.activite.count()).toBe(activites);
    expect(await db.besoin.count()).toBe(besoins);

    const rappel = attendreReussite(
      await appels.enregistrerResultatAppel({ contactId: contact.id, issue: "RAPPELER", rappelLe: "2026-11-13T09:30" }, ctx, MAINTENANT),
    );
    expect(await db.tache.findUniqueOrThrow({ where: { id: rappel.relanceId! } })).toMatchObject({
      contactId: contact.id,
      assigneAId: manager.id,
      statut: "A_FAIRE",
    });
  });
});

describe("aucun détail hors droits", () => {
  it("on n'appelle ni un opposé ni le contact d'une autre équipe", async () => {
    const { manager, collegue } = await equipe();
    const compte = await creerCompte("Interdit");
    const oppose = await creerContact({ compteId: compte.id, proprietaireId: manager.id, optOut: true });
    const autre = await creerContact({ compteId: compte.id, proprietaireId: collegue.id });
    const avant = await db.activite.count();

    attendreEchec(await appels.enregistrerResultatAppel({ contactId: oppose.id, issue: "NRP" }, contexteDUn(manager)));
    attendreEchec(await appels.enregistrerResultatAppel({ contactId: autre.id, issue: "NRP" }, contexteDUn(manager)));
    expect(await db.activite.count()).toBe(avant);
    expect(await prospection.lireProspect(autre.id, contexteDUn(manager))).toBeNull();
  });

  it("« Toute la base » annonce un nombre et qui suit, jamais une personne", async () => {
    const { manager, collegue } = await equipe();
    const compte = await db.compte.create({ data: { nom: "Banque Lumen", proprietaireId: collegue.id } });
    const caches = [
      await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "Cache1" }),
      await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "Cache2" }),
    ];
    const ctx = contexteDUn(manager);

    const perimetre = await prospection.selectionnerProspects(filtres(), ctx);
    expect(perimetre.suivisAilleurs).toEqual([]);

    const base = await prospection.selectionnerProspects(filtres({ portee: "BASE" }), ctx);
    expect(base.ordre).not.toEqual(expect.arrayContaining([caches[0].id]));
    expect(base.suivisAilleurs).toEqual([
      expect.objectContaining({ id: compte.id, nom: "Banque Lumen", prospects: 2, suiviPar: "Hugo Martin" }),
    ]);
    expect(JSON.stringify(base)).not.toContain("Cache1");
    expect(base.stats.horsPerimetre).toBe(2);
  });

  it("un compte où l'on voit quelqu'un n'apparaît qu'une fois, avec le nombre des autres", async () => {
    const { manager, collegue } = await equipe();
    const compte = await creerCompte("Méridien Tech");
    const mien = await creerContact({ compteId: compte.id, proprietaireId: manager.id });
    await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "CacheA" });
    await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "CacheB" });

    const base = await prospection.selectionnerProspects(filtres({ portee: "BASE" }), contexteDUn(manager));
    expect(base.ordre).toEqual([mien.id]);
    expect(base.comptes).toEqual([expect.objectContaining({ id: compte.id, suivisAilleurs: 2 })]);
    expect(base.suivisAilleurs).toEqual([]);
  });

  it("un compte d'une autre société n'apparaît que sur une recherche, réduit à sa description", async () => {
    const { manager, collegue } = await equipe();
    await rattacherA(collegue.id, "consulting");
    const compte = await db.compte.create({ data: { nom: "Orion Mobilités", entite: "consulting", proprietaireId: collegue.id } });
    await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "Secret" });
    const ctx = contexteDUn(manager, { societes: societesDe("mistral") });

    const sansRecherche = await prospection.selectionnerProspects(filtres({ portee: "BASE" }), ctx);
    expect(sansRecherche.suivisAilleurs).toEqual([]);
    expect(sansRecherche.ailleurs).toEqual([]);

    const avecRecherche = await prospection.selectionnerProspects(filtres({ portee: "BASE", recherche: "Orion" }), ctx);
    expect(avecRecherche.ailleurs.map((c) => c.id)).toEqual([compte.id]);
    expect(JSON.stringify(avecRecherche)).not.toContain("Secret");
  });
});

describe("les filtres enregistrés", () => {
  it("partagent des critères, relus avec le périmètre de qui les ouvre", async () => {
    const { directeur, manager, collegue } = await equipe();
    const compte = await creerCompte("Partagé");
    await creerContact({ compteId: compte.id, proprietaireId: manager.id, intitulePoste: "DSI" });
    await creerContact({ compteId: compte.id, proprietaireId: collegue.id, intitulePoste: "DSI adjoint" });

    const cree = attendreReussite(
      await filtresEnregistres.enregistrerFiltreProspection(
        { nom: "DSI", parametres: "metier=DSI&metier=INVENTE&statut=TOUS", partage: "SOCIETES" },
        contexteDUn(directeur),
      ),
    );
    const vus = await filtresEnregistres.listerFiltresProspection(contexteDUn(collegue));
    const filtre = vus.find((f) => f.id === cree.id)!;
    // Relu puis réécrit : la valeur inventée n'est pas arrivée en base.
    // « Tous » est le défaut depuis le 09/12/2026 : il ne s'écrit plus.
    expect(filtre.parametres).toBe("metier=DSI");
    expect(filtre.estAMoi).toBe(false);

    const criteres = lireFiltresBase(brutDe(new URLSearchParams(filtre.parametres)));
    // Chacun ne retrouve que SON contact, bien que le Directeur qui partage
    // en voie davantage.
    const pourLeCollegue = await prospection.selectionnerProspects(criteres, contexteDUn(collegue));
    const pourLeManager = await prospection.selectionnerProspects(criteres, contexteDUn(manager));
    expect(pourLeCollegue.stats.contacts).toBe(1);
    expect(pourLeManager.stats.contacts).toBe(1);
    expect(pourLeCollegue.ordre).not.toEqual(pourLeManager.ordre);

    attendreEchec(await filtresEnregistres.supprimerFiltreProspection(cree.id, contexteDUn(collegue)));
    attendreReussite(await filtresEnregistres.supprimerFiltreProspection(cree.id, contexteDUn(directeur)));
  });

  it("un filtre privé ne se voit pas d'un autre", async () => {
    const { manager, collegue } = await equipe();
    attendreReussite(
      await filtresEnregistres.enregistrerFiltreProspection({ nom: "Le mien", parametres: "" }, contexteDUn(manager)),
    );
    expect(await filtresEnregistres.listerFiltresProspection(contexteDUn(collegue))).toEqual([]);
  });
});

describe("la recherche ⌘K et la bulle d'actions", () => {
  it("ne trouvent que ce que les listes montrent — le contact d'un collègue, grisé, dit qui le suit", async () => {
    const { manager, collegue } = await equipe();
    const compte = await creerCompte("Zephyr Industrie");
    const visible = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Zephyrin" });
    const grise = await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "Zephyrine" });
    const oppose = await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "Zephyrette", optOut: true });
    const ctx = contexteDUn(manager);

    // 18/12/2026 : la liste montre le contact d'un collègue, grisé ; ⌘K aussi,
    // et le dit. L'opposé d'un collègue reste caché.
    const trouves = attendreReussite(await recherche.rechercherPartout({ q: "zephyr" }, ctx));
    const ids = trouves.resultats.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining([compte.id, visible.id, grise.id]));
    expect(trouves.resultats.find((r) => r.id === grise.id)?.detail).toMatch(/Suivi par/);
    expect(ids).not.toContain(oppose.id);
    attendreEchec(await recherche.rechercherPartout({ q: "z" }, ctx));
  });

  it("la bulle reconnaît le compte de la page, jamais une fiche hors périmètre", async () => {
    const { manager, collegue } = await equipe();
    const compte = await creerCompte("Hélio Énergie");
    const mien = await creerContact({ compteId: compte.id, proprietaireId: manager.id });
    const sien = await creerContact({ compteId: compte.id, proprietaireId: collegue.id });
    const ctx = contexteDUn(manager);

    expect((await recherche.lireContexteBulle({ type: "COMPTE", id: compte.id }, ctx))?.compte).toEqual({ id: compte.id, nom: "Hélio Énergie" });
    expect((await recherche.lireContexteBulle({ type: "CONTACT", id: mien.id }, ctx))?.compte?.id).toBe(compte.id);
    expect(await recherche.lireContexteBulle({ type: "CONTACT", id: sien.id }, ctx)).toBeNull();
  });
});

describe("le résumé de la fiche compte", () => {
  it("dernier contact, prochaine action et missions, dans le périmètre", async () => {
    const { manager, collegue } = await equipe();
    const compte = await client("Nova Retail");
    const mien = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Mien" });
    const sien = await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "Sien" });
    await db.activite.create({ data: { type: "APPEL", sujet: "Appel récent du collègue", dateActivite: new Date(2026, 10, 11), contactId: sien.id } });
    await db.activite.create({ data: { type: "APPEL", sujet: "Mon appel", dateActivite: new Date(2026, 10, 5), contactId: mien.id } });
    await db.tache.create({ data: { titre: "Relancer", echeanceLe: new Date(2026, 10, 14), contactId: mien.id } });

    const resume = await comptes.lireResumeCompte(compte.id, contexteDUn(manager), MAINTENANT);
    expect(resume?.client).toBe(true);
    // Le contact du collègue est hors périmètre : son appel, plus récent, ne s'affiche pas.
    expect(resume?.dernierContact?.sujet).toBe("Mon appel");
    expect(resume?.prochaineAction?.titre).toBe("Relancer");
    expect(resume?.contactAppelable?.id).toBe(mien.id);
    expect(resume?.missions).toEqual([]);

    // Une relance plus proche sur le contact du collègue : elle reste la
    // prochaine action (les tâches sont partagées), mais on ne propose pas
    // d'appeler quelqu'un qu'on ne voit pas.
    await db.tache.create({ data: { titre: "Relance du collègue", echeanceLe: new Date(2026, 10, 13), compteId: compte.id, contactId: sien.id } });
    const apres = await comptes.lireResumeCompte(compte.id, contexteDUn(manager), MAINTENANT);
    expect(apres?.prochaineAction?.titre).toBe("Relance du collègue");
    expect(apres?.contactAppelable).toBeNull();
  });
});
