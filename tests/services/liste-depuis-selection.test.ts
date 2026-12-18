/**
 * « Nouvelle liste depuis cette sélection » (décision de Louis du 11/12/2026) :
 * les critères du Mode appel deviennent une liste figée, avec EXACTEMENT les
 * contacts de `selectionnerProspects` qui peuvent entrer dans une liste ; les
 * autres (client, suivi par un collègue) sont NOMMÉS. Éprouvé dans les deux
 * sens : un contact hors critères, hors périmètre ou opposé n'y entre pas.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT, versRequete, type FiltresBase } from "@/lib/filtres-prospection";
import { selectionnerProspects } from "@/lib/services/prospection";
import {
  ajouterALaListeDepuisContacts,
  creerListeDepuisContacts,
  creerListeDepuisSelection,
  LISTE_DEPUIS_SELECTION_MAX,
} from "@/lib/services/listes-selection";
import { listerContacts } from "@/lib/services/contacts";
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
  it("avec EXACTEMENT les contacts de la sélection qui peuvent entrer ; les autres sont nommés", async () => {
    const p = await unPanel();
    const contexte = contexteDUn(p.moi);
    const selection = await selectionnerProspects(p.filtres, contexte);
    const affiches = new Set([...selection.ordre, ...selection.comptes.flatMap((c) => c.prospects.map((x) => x.id))]);

    const bilan = attendreReussite(await creerListeDepuisSelection({ nom: "Data · test", requete: versRequete(p.filtres) }, contexte));

    // La liste = la sélection, moins les écartés : rien de plus, rien de moins.
    const ecartes = new Set(bilan.ecartes.map((e) => e.contactId));
    expect(await membres(bilan.liste.id)).toEqual([...affiches].filter((id) => !ecartes.has(id)).sort());
    expect(await membres(bilan.liste.id)).toEqual([p.a.id, p.b.id].sort());
    expect(bilan.ajoutes).toBe(2);

    // Le réservé et le client étaient dans la sélection : ils sont NOMMÉS, avec leur raison.
    expect(bilan.ecartes.map((e) => e.contactId).sort()).toEqual([p.reserve.id, p.chezClient.id].sort());
    expect(bilan.ecartes.find((e) => e.contactId === p.reserve.id)?.raison).toMatch(/suivi/i);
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
    expect(await membres(bilan.liste.id)).toEqual([p.a.id, p.b.id].sort());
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

  it("TOUS les contacts que la vue montre, clients et suivis par un collègue compris ; seul l'opposé est nommé", async () => {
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

    // La liste = ce que l'écran montre, moins l'opposé : rien de plus, rien de moins.
    expect(await membres(bilan.liste.id)).toEqual(montres.filter((id) => id !== p.oppose.id).sort());
    // Le client et le contact suivi par un collègue (règle 54) ENTRENT : pas de
    // blocage du Mode appel ici. Pas de filtre de métier : le comptable aussi.
    expect(await membres(bilan.liste.id)).toEqual([p.a.id, p.b.id, p.horsMetier.id, p.reserve.id, p.chezClient.id].sort());
    // Seul l'opposé (règle 4) est écarté, et nommé.
    expect(bilan.ecartes.map((e) => e.contactId)).toEqual([p.oppose.id]);
    expect(bilan.ecartes[0].raison).toMatch(/opposé/i);
    // Hors périmètre et archivé : ni montrés, ni dans la liste.
    for (const absent of [p.horsPerimetre, p.archive]) expect(await membres(bilan.liste.id)).not.toContain(absent.id);
  });

  it("une vue qui montre les archives : l'archivé est écarté et NOMMÉ", async () => {
    const p = await unPanelContacts();
    const requete = new URLSearchParams({ q: p.mot, archives: "tous" }).toString();
    const bilan = attendreReussite(await creerListeDepuisContacts({ nom: `Tous ${unique()}`, requete }, contexteDUn(p.moi)));
    expect(bilan.ecartes.map((e) => e.contactId).sort()).toEqual([p.oppose.id, p.archive.id].sort());
    expect(bilan.ecartes.find((e) => e.contactId === p.archive.id)?.raison).toMatch(/archivé/i);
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
    // Le métier filtre : le comptable n'entre pas ; client et suivi par un collègue entrent.
    expect(await membres(p.liste.id)).toEqual([p.a.id, p.b.id, p.reserve.id, p.chezClient.id].sort());
    expect(await membres(p.liste.id)).not.toContain(p.horsMetier.id);
    expect(await membres(p.liste.id)).not.toContain(p.horsPerimetre.id);
    // Alpha y était : ni dupliqué, ni compté comme ajouté.
    expect(bilan.dejaPresents).toBe(1);
    expect(bilan.ajoutes).toBe(3);
    expect(await db.contactDansListe.count({ where: { listeId: p.liste.id, contactId: p.a.id } })).toBe(1);
    // Opposé et archivé : écartés et NOMMÉS.
    expect(bilan.ecartes.map((e) => e.contactId).sort()).toEqual([p.oppose.id, p.archive.id].sort());
    expect(bilan.ecartes.find((e) => e.contactId === p.oppose.id)?.raison).toMatch(/opposé/i);
    expect(bilan.ecartes.find((e) => e.contactId === p.archive.id)?.raison).toMatch(/archivé/i);
    // Chaque ajout est journalisé (champ « Listes »), pas le déjà présent.
    for (const id of [p.b.id, p.reserve.id, p.chezClient.id]) {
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
