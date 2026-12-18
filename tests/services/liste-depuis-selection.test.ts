/**
 * « Nouvelle liste depuis cette sélection » (décision de Louis du 11/12/2026) :
 * les critères du Mode appel deviennent une liste figée, avec les contacts de
 * `selectionnerProspects`. Depuis le 18/12/2026, le CRM ne refuse rien tout
 * seul : seul l'opposé est toujours exclu ; un client entre, un réservé par un
 * collègue est écarté PAR DÉFAUT (case décochable), nommé, et s'ajoute d'un
 * clic. Éprouvé dans les deux sens : hors critères, hors périmètre ou opposé,
 * il n'y entre pas.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT, versRequete, type FiltresBase } from "@/lib/filtres-prospection";
import { selectionnerProspects } from "@/lib/services/prospection";
import {
  ajouterEcartesALaListe,
  ajouterALaListeDepuisContacts,
  creerListeDepuisContacts,
  creerListeDepuisSelection,
  LISTE_DEPUIS_SELECTION_MAX,
} from "@/lib/services/listes-selection";
import { listerContacts } from "@/lib/services/contacts";
import { AUCUN_FILTRE_COMPOSITION } from "@/lib/filtres-composition";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const unique = () => Math.random().toString(36).slice(2, 10);
const unNumero = () => `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0").replace(/(\d\d)(?=\d)/g, "$1 ")}`;

/** Un secteur inventé pour le test, et le métier « Data & IA » : une sélection à nous seuls. */
async function unPanel() {
  const moi = await creerUtilisateur("MANAGER");
  const collegue = await creerUtilisateur("MANAGER");
  const secteur = `Secteur ${unique()}`;
  const prospect = await creerCompte(`Prospect ${unique()}`);
  const client = await creerCompte(`Client ${unique()}`);
  await db.compte.update({ where: { id: prospect.id }, data: { secteur, proprietaireId: moi.id } });
  await db.compte.update({ where: { id: client.id }, data: { secteur, proprietaireId: moi.id, dejaClientAvantCrm: true } });

  const data = (nom: string, compteId: string, autres: Parameters<typeof creerContact>[0] = {}) =>
    creerContact({ nom, intitulePoste: "Head of Data", mobile: unNumero(), compteId, proprietaireId: moi.id, ...autres });

  const a = await data(`Alpha ${unique()}`, prospect.id);
  const b = await data(`Bravo ${unique()}`, prospect.id);
  const reserve = await data(`Réservé ${unique()}`, prospect.id);
  const chezClient = await data(`Client ${unique()}`, client.id);
  const oppose = await data(`Opposé ${unique()}`, prospect.id, { optOut: true });
  // Hors critères : un autre métier, et un contact hors de mon périmètre.
  const horsMetier = await creerContact({ nom: `Compta ${unique()}`, intitulePoste: "Comptable", mobile: unNumero(), compteId: prospect.id, proprietaireId: moi.id });
  const autreCompte = await creerCompte(`Ailleurs ${unique()}`);
  await db.compte.update({ where: { id: autreCompte.id }, data: { secteur, proprietaireId: collegue.id } });
  const horsPerimetre = await data(`Ailleurs ${unique()}`, autreCompte.id, { proprietaireId: collegue.id });

  // Un vrai échange récent du collègue : le contact est « suivi par » lui (règle 54).
  await db.activite.create({
    data: { type: "APPEL", sens: "SORTANT", issueAppel: "RAPPELER", sujet: "Appel", dateActivite: new Date(), contactId: reserve.id, compteId: prospect.id, auteurId: collegue.id },
  });

  const filtres: FiltresBase = { ...FILTRES_PAR_DEFAUT, secteurs: [secteur], metiers: ["DATA_IA"] };
  return { moi, collegue, filtres, a, b, reserve, chezClient, oppose, horsMetier, horsPerimetre };
}

async function membres(listeId: string) {
  return (await db.contactDansListe.findMany({ where: { listeId }, select: { contactId: true } })).map((m) => m.contactId).sort();
}

describe("une liste naît d'une sélection du Mode appel", () => {
  it("avec les contacts de la sélection, client compris ; le réservé par un collègue est écarté par défaut et nommé", async () => {
    const p = await unPanel();
    const contexte = contexteDUn(p.moi);
    const selection = await selectionnerProspects(p.filtres, contexte);
    const affiches = new Set([...selection.ordre, ...selection.comptes.flatMap((c) => c.prospects.map((x) => x.id))]);

    const bilan = attendreReussite(await creerListeDepuisSelection({ nom: "Data · test", requete: versRequete(p.filtres) }, contexte));

    // La liste = la sélection, moins les écartés : rien de plus, rien de moins.
    const ecartes = new Set(bilan.ecartes.map((e) => e.contactId));
    expect(await membres(bilan.liste.id)).toEqual([...affiches].filter((id) => !ecartes.has(id)).sort());
    expect(await membres(bilan.liste.id)).toEqual([p.a.id, p.b.id, p.chezClient.id].sort());
    expect(bilan.ajoutes).toBe(3);

    // Le réservé était dans la sélection : écarté par la case cochée par défaut, NOMMÉ, avec la case.
    expect(bilan.ecartes.map((e) => e.contactId)).toEqual([p.reserve.id]);
    expect(bilan.ecartes[0].raison).toMatch(/^Réservé par .* jusqu'au \d{2}\/\d{2}/);
    expect(bilan.ecartes[0].filtre).toBe("exclureReservesCollegue");
    for (const e of bilan.ecartes) expect(e.nom).not.toBe("Contact introuvable");

    // Hors critères, hors périmètre, opposé : ni dans la sélection, ni dans la liste.
    for (const absent of [p.oppose, p.horsMetier, p.horsPerimetre]) {
      expect(affiches.has(absent.id)).toBe(false);
      expect(await membres(bilan.liste.id)).not.toContain(absent.id);
    }
  });

  it("journalise la création de la liste et chaque rattachement (champ « Listes »)", async () => {
    const p = await unPanel();
    const bilan = attendreReussite(await creerListeDepuisSelection({ nom: `Journal ${unique()}`, requete: versRequete(p.filtres) }, contexteDUn(p.moi)));

    expect(await db.journalModification.count({ where: { objet: "LISTE", objetId: bilan.liste.id, action: "CREATION", auteurId: p.moi.id } })).toBe(1);
    for (const contactId of [p.a.id, p.b.id]) {
      const ligne = await db.journalModification.findFirst({ where: { objet: "CONTACT", objetId: contactId, champ: "listes" } });
      expect(ligne?.nouvelleValeur).toBe(bilan.liste.nom);
    }
    // Un écarté ne laisse aucune ligne de rattachement.
    expect(await db.journalModification.count({ where: { objet: "CONTACT", objetId: p.reserve.id, champ: "listes" } })).toBe(0);
  });

  it("un instantané : un contact qui correspond APRÈS la création n'y entre pas", async () => {
    const p = await unPanel();
    const bilan = attendreReussite(await creerListeDepuisSelection({ nom: `Instantané ${unique()}`, requete: versRequete(p.filtres) }, contexteDUn(p.moi)));
    await creerContact({ nom: `Tardif ${unique()}`, intitulePoste: "Chief Data Officer", mobile: unNumero(), compteId: p.a.compteId, proprietaireId: p.moi.id });
    expect(await membres(bilan.liste.id)).toEqual([p.a.id, p.b.id, p.chezClient.id].sort());
  });

  it("refuse une sélection vide sans rien créer, et refuse en « voir comme »", async () => {
    const p = await unPanel();
    const avant = await db.liste.count();
    const vide = await creerListeDepuisSelection(
      { nom: "Vide", requete: versRequete({ ...p.filtres, recherche: `introuvable-${unique()}` }) },
      contexteDUn(p.moi),
    );
    expect(vide.succes).toBe(false);

    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerListeDepuisSelection(
      { nom: "Vu", requete: versRequete(p.filtres) },
      contexteDUn(p.moi, { observateur: { utilisateurId: observateur.id, prenom: "O", nom: "B", depuisLe: new Date() } }),
    );
    expect(vu.succes).toBe(false);
    expect(await db.liste.count()).toBe(avant);
  });

  it("le plafond est celui de l'export, et le nom est exigé", async () => {
    expect(LISTE_DEPUIS_SELECTION_MAX).toBe(20_000);
    const p = await unPanel();
    expect((await creerListeDepuisSelection({ nom: "  ", requete: versRequete(p.filtres) }, contexteDUn(p.moi))).succes).toBe(false);
  });
});

describe("une liste naît des filtres de l'onglet Contacts de Comptes & contacts", () => {
  /** Une recherche à nous seuls : le mot est dans le nom de chaque contact du panel. */
  async function unPanelContacts() {
    const p = await unPanel();
    const mot = `zz${unique()}`;
    for (const contact of [p.a, p.b, p.reserve, p.chezClient, p.oppose, p.horsMetier, p.horsPerimetre]) {
      await db.contact.update({ where: { id: contact.id }, data: { prenom: mot } });
    }
    const archive = await creerContact({ prenom: mot, nom: `Archivé ${unique()}`, compteId: p.a.compteId, proprietaireId: p.moi.id });
    await db.contact.update({ where: { id: archive.id }, data: { archiveLe: new Date() } });
    return { ...p, mot, archive };
  }

  it("TOUS les contacts que la vue montre, clients compris ; l'opposé et (par défaut) le réservé par un collègue sont nommés", async () => {
    const p = await unPanelContacts();
    const contexte = contexteDUn(p.moi);
    const requete = new URLSearchParams({ onglet: "contacts", q: p.mot }).toString();
    // Depuis le 18/12/2026, la vue montre aussi, GRISÉ, le contact d'un collègue
    // hors de son équipe : il n'entre pas dans une liste — on ne prospecte que
    // ce qu'on peut ouvrir.
    const lues = (await listerContacts({ recherche: p.mot, page: 1, parPage: 100 }, contexte)).lignes;
    expect(lues.find((c) => c.id === p.horsPerimetre.id)?.grise).toBe(true);
    const montres = lues.filter((c) => !c.grise).map((c) => c.id);

    const bilan = attendreReussite(await creerListeDepuisContacts({ nom: `Contacts ${unique()}`, requete }, contexte));

    // La liste = ce que l'écran montre, moins l'opposé et le réservé : rien de plus, rien de moins.
    expect(await membres(bilan.liste.id)).toEqual(montres.filter((id) => id !== p.oppose.id && id !== p.reserve.id).sort());
    // Le client ENTRE. Pas de filtre de métier : le comptable aussi.
    expect(await membres(bilan.liste.id)).toEqual([p.a.id, p.b.id, p.horsMetier.id, p.chezClient.id].sort());
    // L'opposé (règle 4, dur) et le réservé (case par défaut) : écartés et nommés.
    expect(bilan.ecartes.map((e) => e.contactId).sort()).toEqual([p.oppose.id, p.reserve.id].sort());
    expect(bilan.ecartes.find((e) => e.contactId === p.oppose.id)).toMatchObject({ raison: expect.stringMatching(/opposé/i), filtre: null });
    // Hors périmètre et archivé : ni montrés, ni dans la liste.
    for (const absent of [p.horsPerimetre, p.archive]) expect(await membres(bilan.liste.id)).not.toContain(absent.id);
  });

  it("une vue qui montre les archives : l'archivé est écarté et NOMMÉ", async () => {
    const p = await unPanelContacts();
    const requete = new URLSearchParams({ q: p.mot, archives: "tous" }).toString();
    const bilan = attendreReussite(await creerListeDepuisContacts({ nom: `Tous ${unique()}`, requete }, contexteDUn(p.moi)));
    expect(bilan.ecartes.map((e) => e.contactId).sort()).toEqual([p.oppose.id, p.archive.id, p.reserve.id].sort());
    expect(bilan.ecartes.find((e) => e.contactId === p.archive.id)?.raison).toMatch(/archivée/i);
    expect(await membres(bilan.liste.id)).not.toContain(p.archive.id);
  });

  it("suit chaque filtre de l'adresse (statut)", async () => {
    const p = await unPanelContacts();
    await db.contact.update({ where: { id: p.a.id }, data: { statut: "CONTACTE" } });
    const requete = new URLSearchParams({ q: p.mot, statut: "CONTACTE" }).toString();
    const bilan = attendreReussite(await creerListeDepuisContacts({ nom: `Statut ${unique()}`, requete }, contexteDUn(p.moi)));
    expect(await membres(bilan.liste.id)).toEqual([p.a.id]);
  });

  it("refuse sans correspondance, et en « voir comme », sans rien créer", async () => {
    const p = await unPanelContacts();
    const avant = await db.liste.count();
    expect((await creerListeDepuisContacts({ nom: "Vide", requete: `q=introuvable-${unique()}` }, contexteDUn(p.moi))).succes).toBe(false);

    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerListeDepuisContacts(
      { nom: "Vu", requete: `q=${p.mot}` },
      contexteDUn(p.moi, { observateur: { utilisateurId: observateur.id, prenom: "O", nom: "B", depuisLe: new Date() } }),
    );
    expect(vu.succes).toBe(false);
    expect(await db.liste.count()).toBe(avant);
  });
});

describe("« Ajouter depuis la base » remplit une liste EXISTANTE avec les filtres de l'onglet Contacts", () => {
  /** Le panel, un métier à nous seuls (le poste porte le mot), et une liste à moi qui contient déjà Alpha. */
  async function unPanelMetier() {
    const p = await unPanel();
    const metier = `Data ${unique()}`;
    for (const contact of [p.a, p.b, p.reserve, p.chezClient, p.oppose, p.horsPerimetre]) {
      await db.contact.update({ where: { id: contact.id }, data: { intitulePoste: `Head of ${metier}` } });
    }
    const archive = await creerContact({ nom: `Archivé ${unique()}`, intitulePoste: `Head of ${metier}`, compteId: p.a.compteId, proprietaireId: p.moi.id });
    await db.contact.update({ where: { id: archive.id }, data: { archiveLe: new Date() } });
    const liste = await db.liste.create({ data: { nom: `Existante ${unique()}`, creeParId: p.moi.id }, select: { id: true, nom: true } });
    await db.contactDansListe.create({ data: { listeId: liste.id, contactId: p.a.id } });
    return { ...p, metier, archive, liste };
  }

  it("ajoute EXACTEMENT la sélection ; opposés et archivés nommés, déjà présents comptés à part", async () => {
    const p = await unPanelMetier();
    const contexte = contexteDUn(p.moi);
    const requete = new URLSearchParams({ onglet: "contacts", q: p.metier, archives: "tous", ajouterA: p.liste.id }).toString();

    const bilan = attendreReussite(await ajouterALaListeDepuisContacts({ listeId: p.liste.id, requete }, contexte));

    expect(bilan.liste).toEqual(p.liste);
    // Le métier filtre : le comptable n'entre pas ; le client entre, le réservé est écarté par défaut.
    expect(await membres(p.liste.id)).toEqual([p.a.id, p.b.id, p.chezClient.id].sort());
    expect(await membres(p.liste.id)).not.toContain(p.horsMetier.id);
    expect(await membres(p.liste.id)).not.toContain(p.horsPerimetre.id);
    // Alpha y était : ni dupliqué, ni compté comme ajouté.
    expect(bilan.dejaPresents).toBe(1);
    expect(bilan.ajoutes).toBe(2);
    expect(await db.contactDansListe.count({ where: { listeId: p.liste.id, contactId: p.a.id } })).toBe(1);
    // Opposé, archivé et réservé : écartés et NOMMÉS.
    expect(bilan.ecartes.map((e) => e.contactId).sort()).toEqual([p.oppose.id, p.archive.id, p.reserve.id].sort());
    expect(bilan.ecartes.find((e) => e.contactId === p.oppose.id)?.raison).toMatch(/opposé/i);
    expect(bilan.ecartes.find((e) => e.contactId === p.archive.id)?.raison).toMatch(/archivée/i);
    // Chaque ajout est journalisé (champ « Listes »), pas le déjà présent.
    for (const id of [p.b.id, p.chezClient.id]) {
      expect(await db.journalModification.count({ where: { objet: "CONTACT", objetId: id, champ: "listes", auteurId: p.moi.id } })).toBe(1);
    }
    expect(await db.journalModification.count({ where: { objet: "CONTACT", objetId: p.a.id, champ: "listes" } })).toBe(0);
  });

  it("rejouer n'ajoute rien : tout est déjà présent", async () => {
    const p = await unPanelMetier();
    const requete = new URLSearchParams({ q: p.metier }).toString();
    attendreReussite(await ajouterALaListeDepuisContacts({ listeId: p.liste.id, requete }, contexteDUn(p.moi)));
    const avant = await membres(p.liste.id);
    const bis = attendreReussite(await ajouterALaListeDepuisContacts({ listeId: p.liste.id, requete }, contexteDUn(p.moi)));
    expect(bis.ajoutes).toBe(0);
    expect(bis.dejaPresents).toBe(avant.length);
    expect(await membres(p.liste.id)).toEqual(avant);
  });

  it("refuse en « voir comme », sur la liste d'un autre et sans correspondance, sans rien écrire", async () => {
    const p = await unPanelMetier();
    const requete = `q=${encodeURIComponent(p.metier)}`;
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await ajouterALaListeDepuisContacts(
      { listeId: p.liste.id, requete },
      contexteDUn(p.moi, { observateur: { utilisateurId: observateur.id, prenom: "O", nom: "B", depuisLe: new Date() } }),
    );
    expect(vu.succes).toBe(false);
    const autre = await ajouterALaListeDepuisContacts({ listeId: p.liste.id, requete }, contexteDUn(p.collegue));
    expect(autre.succes).toBe(false);
    expect((await ajouterALaListeDepuisContacts({ listeId: p.liste.id, requete: `q=introuvable-${unique()}` }, contexteDUn(p.moi))).succes).toBe(false);
    expect((await ajouterALaListeDepuisContacts({ listeId: "inconnue", requete }, contexteDUn(p.moi))).succes).toBe(false);
    expect(await membres(p.liste.id)).toEqual([p.a.id]);
  });
});

describe("le CRM ne refuse rien tout seul : des cases, l'opposition seule est dure (18/12/2026)", () => {
  /** Le panel, plus un contact avec un RDV à venir et un appelé hier (sans réservation : un collègue désactivé ne réserve rien). */
  async function unPanelComplet() {
    const p = await unPanel();
    const rdv = await creerContact({ nom: `Rdv ${unique()}`, intitulePoste: "Head of Data", mobile: unNumero(), compteId: p.a.compteId, proprietaireId: p.moi.id });
    const appele = await creerContact({ nom: `Appelé ${unique()}`, intitulePoste: "Head of Data", mobile: unNumero(), compteId: p.a.compteId, proprietaireId: p.moi.id });
    const demain = new Date(Date.now() + 86_400_000);
    await db.activite.create({
      data: { type: "RDV", etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", sujet: "RDV", dateActivite: demain, rendezVousPrisLe: new Date(), contactId: rdv.id, auteurId: p.moi.id },
    });
    await db.activite.create({
      data: { type: "APPEL", sens: "SORTANT", issueAppel: "REPONDEUR", sujet: "Appel", dateActivite: new Date(Date.now() - 86_400_000), contactId: appele.id, auteurId: p.moi.id },
    });
    return { ...p, rdv, appele };
  }

  it("rien coché : clients, RDV à venir, appelés récemment et réservés par un collègue entrent ; l'opposé reste dehors", async () => {
    const p = await unPanelComplet();
    const bilan = attendreReussite(
      await creerListeDepuisSelection({ nom: `Tout ${unique()}`, requete: versRequete(p.filtres), filtres: AUCUN_FILTRE_COMPOSITION }, contexteDUn(p.moi)),
    );
    const dedans = await membres(bilan.liste.id);
    for (const contact of [p.a, p.b, p.chezClient, p.reserve, p.rdv, p.appele]) expect(dedans).toContain(contact.id);
    expect(dedans).not.toContain(p.oppose.id);
    expect(bilan.ecartes).toEqual([]);
  });

  it("l'opposition reste exclue QUOI QU'ON COCHE, et elle est nommée", async () => {
    // Un panel par combinaison : un contact n'est que dans UNE liste active (règle 87).
    for (const filtres of [AUCUN_FILTRE_COMPOSITION, undefined]) {
      const p = await unPanel();
      const mot = `zz${unique()}`;
      for (const c of [p.a, p.oppose]) await db.contact.update({ where: { id: c.id }, data: { prenom: mot } });
      const bilan = attendreReussite(await creerListeDepuisContacts({ nom: `Opp ${unique()}`, requete: `q=${mot}`, filtres }, contexteDUn(p.moi)));
      expect(await membres(bilan.liste.id)).toEqual([p.a.id]);
      expect(bilan.ecartes).toEqual([{ contactId: p.oppose.id, nom: expect.any(String), raison: expect.stringMatching(/opposé/i), filtre: null }]);
    }
  });

  it("chaque case écarte ce qu'elle dit, et le NOMME avec sa raison", async () => {
    const p = await unPanelComplet();
    const toutes = { exclureClients: true, exclureRdvAVenir: true, exclureAppelesRecemment: true, exclureReservesCollegue: true };
    const bilan = attendreReussite(await creerListeDepuisSelection({ nom: `Cases ${unique()}`, requete: versRequete(p.filtres), filtres: toutes }, contexteDUn(p.moi)));
    const parId = new Map(bilan.ecartes.map((e) => [e.contactId, e]));
    expect(parId.get(p.chezClient.id)).toMatchObject({ filtre: "exclureClients", raison: expect.stringMatching(/^Client/) });
    expect(parId.get(p.rdv.id)).toMatchObject({ filtre: "exclureRdvAVenir", raison: expect.stringMatching(/Rendez-vous prévu le/) });
    expect(parId.get(p.appele.id)).toMatchObject({ filtre: "exclureAppelesRecemment", raison: expect.stringMatching(/Appelé le/) });
    expect(parId.get(p.reserve.id)).toMatchObject({ filtre: "exclureReservesCollegue", raison: expect.stringMatching(/Réservé par/) });
    expect(await membres(bilan.liste.id)).toEqual([p.a.id, p.b.id].sort());
  });

  it("un réservé par un collègue, écarté par défaut, s'ajoute d'un clic ; un opposé jamais", async () => {
    const p = await unPanel();
    const bilan = attendreReussite(await creerListeDepuisSelection({ nom: `Clic ${unique()}`, requete: versRequete(p.filtres) }, contexteDUn(p.moi)));
    expect(await membres(bilan.liste.id)).not.toContain(p.reserve.id);

    const clic = attendreReussite(
      await ajouterEcartesALaListe({ listeId: bilan.liste.id, contactIds: [p.reserve.id, p.oppose.id] }, contexteDUn(p.moi)),
    );
    expect(clic.ajoutes).toBe(1);
    expect(await membres(bilan.liste.id)).toContain(p.reserve.id);
    expect(await membres(bilan.liste.id)).not.toContain(p.oppose.id);
    expect(clic.ecartes).toEqual([{ contactId: p.oppose.id, nom: expect.any(String), raison: expect.stringMatching(/opposé/i), filtre: null }]);

    // Jamais en « voir comme », jamais sur la liste d'un autre, jamais un contact qu'on ne voit pas.
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await ajouterEcartesALaListe(
      { listeId: bilan.liste.id, contactIds: [p.b.id] },
      contexteDUn(p.moi, { observateur: { utilisateurId: observateur.id, prenom: "O", nom: "B", depuisLe: new Date() } }),
    );
    expect(vu.succes).toBe(false);
    expect((await ajouterEcartesALaListe({ listeId: bilan.liste.id, contactIds: [p.b.id] }, contexteDUn(p.collegue))).succes).toBe(false);
    const horsVue = attendreReussite(await ajouterEcartesALaListe({ listeId: bilan.liste.id, contactIds: [p.horsPerimetre.id] }, contexteDUn(p.moi)));
    expect(horsVue.ajoutes).toBe(0);
    expect(await membres(bilan.liste.id)).not.toContain(p.horsPerimetre.id);
  });
});
