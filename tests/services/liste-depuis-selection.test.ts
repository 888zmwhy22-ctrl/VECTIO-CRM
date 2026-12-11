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
import { creerListeDepuisSelection, LISTE_DEPUIS_SELECTION_MAX } from "@/lib/services/listes-selection";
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
