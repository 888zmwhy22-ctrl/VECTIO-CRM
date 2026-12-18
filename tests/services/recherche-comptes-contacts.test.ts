/**
 * LA RECHERCHE DE « COMPTES & CONTACTS » (décision de Louis du 16/12/2026).
 *   A · la saisie se découpe en MOTS : chaque mot doit se trouver dans au moins
 *       un champ — « Jean Dupont » et « Dupont Jean » trouvent Jean Dupont ;
 *       un mot seul, un email, un nom d'entreprise marchent toujours ; un
 *       contact hors périmètre reste invisible ;
 *   B · une seule recherche ramène les comptes ET les contacts, par les deux
 *       services de liste, sans jamais montrer ce qui est hors de vue ; une
 *       saisie vide ne cherche rien (l'écran garde ses onglets).
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clausesRechercheMots, motsDeRecherche } from "@/lib/utils";
import { listerComptes } from "@/lib/services/comptes";
import { listerContacts } from "@/lib/services/contacts";
import { rechercherComptesEtContacts } from "@/lib/services/recherche-comptes-contacts";
import { contexteDe, contexteDuCode, creerCompte, creerContact, creerUtilisateur } from "../outils";

const contexteManager = (id: string) => contexteDe(id, contexteDuCode("MANAGER"));
const suffixe = () => Math.random().toString(36).slice(2, 8);

async function preparer() {
  const moi = await creerUtilisateur("MANAGER");
  const autre = await creerUtilisateur("MANAGER");
  const marque = `Zephyr${suffixe()}`;
  const compte = await creerCompte(`${marque} Industries`);
  await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: moi.id } });
  const jean = await creerContact({ compteId: compte.id, proprietaireId: moi.id, prenom: "Jean", nom: `Dupont${marque}` });
  await db.contact.update({ where: { id: jean.id }, data: { email: `jean.${marque.toLowerCase()}@exemple.fr` } });
  const compteAutre = await creerCompte(`Autre ${marque}`);
  await db.compte.update({ where: { id: compteAutre.id }, data: { proprietaireId: autre.id } });
  const cache = await creerContact({ compteId: compteAutre.id, proprietaireId: autre.id, prenom: "Jean", nom: `Dupont${marque}` });
  return { moi, marque, compte, jean, cache, compteAutre, contexte: contexteManager(moi.id) };
}

const ids = (lignes: { id: string }[]) => lignes.map((l) => l.id);

describe("A · la recherche se fait par mots", () => {
  it("découpe la saisie en mots, sans vides", () => {
    expect(motsDeRecherche("  Jean   Dupont ")).toEqual(["Jean", "Dupont"]);
    expect(motsDeRecherche("   ")).toEqual([]);
    expect(motsDeRecherche(null)).toEqual([]);
    expect(clausesRechercheMots("Jean Dupont", (mot) => [{ prenom: mot }, { nom: mot }])).toEqual([
      { OR: [{ prenom: "Jean" }, { nom: "Jean" }] },
      { OR: [{ prenom: "Dupont" }, { nom: "Dupont" }] },
    ]);
  });

  it("« prénom nom » et « nom prénom » trouvent le contact ; un mot seul, l'email, l'entreprise aussi", async () => {
    const { marque, jean, contexte } = await preparer();
    for (const saisie of [`Jean Dupont${marque}`, `Dupont${marque} Jean`, `dupont${marque}`, `jean.${marque.toLowerCase()}@`, `${marque} industries`]) {
      const { lignes } = await listerContacts({ recherche: saisie, societe: "toutes" }, contexte);
      expect(ids(lignes), saisie).toContain(jean.id);
    }
    // Un mot qui ne se trouve nulle part écarte le contact : c'est un ET.
    const { lignes } = await listerContacts({ recherche: `Jean Dupont${marque} Inexistant`, societe: "toutes" }, contexte);
    expect(ids(lignes)).not.toContain(jean.id);
  });

  it("un contact hors périmètre se trouve par « prénom nom », grisé et sans coordonnées (18/12/2026)", async () => {
    const { marque, jean, cache, contexte } = await preparer();
    const { lignes } = await listerContacts({ recherche: `Jean Dupont${marque}`, societe: "toutes" }, contexte);
    expect(ids(lignes)).toContain(jean.id);
    expect(lignes.find((l) => l.id === cache.id)).toMatchObject({ grise: true, email: null, telephone: null });
  });

  it("les comptes aussi se cherchent par plusieurs mots, dans n'importe quel ordre", async () => {
    const { marque, compte, contexte } = await preparer();
    for (const saisie of [`${marque} Industries`, `industries ${marque}`]) {
      const { lignes } = await listerComptes({ recherche: saisie }, contexte);
      expect(ids(lignes), saisie).toContain(compte.id);
    }
  });
});

describe("B · une seule recherche pour les comptes et les contacts", () => {
  it("une saisie qui correspond à un compte ET à un contact ramène les deux", async () => {
    const { marque, compte, jean, contexte } = await preparer();
    const resultat = await rechercherComptesEtContacts(marque, contexte);
    expect(resultat).not.toBeNull();
    expect(ids(resultat!.comptes.lignes)).toContain(compte.id);
    expect(ids(resultat!.contacts.lignes)).toContain(jean.id);
  });

  it("le compte d'un collègue et son contact reviennent GRISÉS (18/12/2026)", async () => {
    const { marque, cache, compteAutre, contexte } = await preparer();
    const resultat = await rechercherComptesEtContacts(marque, contexte);
    expect(resultat!.comptes.lignes.find((l) => l.id === compteAutre.id)?.grise).toBe(true);
    expect(resultat!.contacts.lignes.find((l) => l.id === cache.id)).toMatchObject({ grise: true, email: null });
    // Et les totaux comptent ce que la liste montre.
    expect(resultat!.comptes.total).toBe(resultat!.comptes.lignes.length);
    expect(resultat!.contacts.total).toBe(resultat!.contacts.lignes.length);
  });

  it("une saisie vide ne cherche rien : l'écran garde ses onglets", async () => {
    const { contexte } = await preparer();
    expect(await rechercherComptesEtContacts("", contexte)).toBeNull();
    expect(await rechercherComptesEtContacts("   ", contexte)).toBeNull();
    expect(await rechercherComptesEtContacts(undefined, contexte)).toBeNull();
  });
});
