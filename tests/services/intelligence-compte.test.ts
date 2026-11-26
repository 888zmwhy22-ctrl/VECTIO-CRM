/**
 * =============================================================================
 *  Lot « Intelligence de compte »
 * =============================================================================
 *  IC1 — la clé d'entreprise, le dédoublonnage à la création (refus sur la
 *  même clé, avertissement sur un nom voisin), les cases « marchés publics »
 *  et la place d'un contact dans la chaîne d'influence.
 * =============================================================================
 */

import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { INTERRUPTEURS } from "@/lib/interrupteurs";
import * as comptes from "@/lib/services/comptes";
import * as contacts from "@/lib/services/contacts";
import { cleEntreprise, comptesRessemblants, rattachementCertain } from "@/lib/entreprises";
import { attendreEchec, attendreReussite, contexteDe, creerCompte, creerContact } from "../outils";

const contexte = contexteDe(null);
const ENVIRONNEMENT_INITIAL = process.env.ENVIRONNEMENT;

afterEach(() => {
  if (ENVIRONNEMENT_INITIAL === undefined) delete process.env.ENVIRONNEMENT;
  else process.env.ENVIRONNEMENT = ENVIRONNEMENT_INITIAL;
});

describe("la clé d'une entreprise", () => {
  it("oublie accents, casse, forme juridique, ponctuation et « groupe »", () => {
    const cle = cleEntreprise("Groupe Méridien");
    expect(cleEntreprise("GROUPE MERIDIEN SAS")).toBe(cle);
    expect(cleEntreprise("Méridien S.A.S.")).toBe(cle);
    expect(cleEntreprise("  meridien  ")).toBe(cle);
    expect(cleEntreprise("Saint-Gobain")).toBe(cleEntreprise("SAINT GOBAIN SA"));
  });

  it("ne vide jamais un nom qui ne serait que « Groupe »", () => {
    expect(cleEntreprise("Groupe")).toBe("groupe");
  });
});

describe("les comptes qui ressemblent à un nom cité", () => {
  const comptesConnus = [
    { id: "meridien", nom: "Groupe Méridien", compteParentId: null },
    { id: "meridien-tech", nom: "Méridien Tech", compteParentId: "meridien" },
    { id: "praxair", nom: "Praxair", compteParentId: null },
  ];

  it("rattache malgré une orthographe différente", () => {
    const ressemblances = comptesRessemblants({ nom: "MERIDIEN SAS" }, comptesConnus);
    expect(ressemblances[0]).toMatchObject({ motif: "MEME_NOM", compte: { id: "meridien" } });
    expect(rattachementCertain(ressemblances)?.id).toBe("meridien");
  });

  it("préfère la filiale connue quand l'entité citée la nomme", () => {
    const ressemblances = comptesRessemblants({ nom: "Groupe Meridien", entite: "Meridien Tech" }, comptesConnus);
    expect(rattachementCertain(ressemblances)?.id).toBe("meridien-tech");
  });

  it("ne fait qu'avertir sur un nom contenu dans l'autre, mot pour mot", () => {
    const ressemblances = comptesRessemblants({ nom: "Méridien Conseil" }, comptesConnus);
    expect(ressemblances.map((r) => r.motif)).toEqual(["NOM_CONTENU"]);
    expect(rattachementCertain(ressemblances)).toBeNull();
  });

  it("ne confond pas un mot avec une sous-chaîne (« Axa » n'est pas « Praxair »)", () => {
    expect(comptesRessemblants({ nom: "Axa" }, comptesConnus)).toEqual([]);
  });

  it("ne choisit pas entre deux comptes de même nom", () => {
    const doublons = [
      { id: "a", nom: "Atos", compteParentId: null },
      { id: "b", nom: "ATOS SE", compteParentId: null },
    ];
    expect(rattachementCertain(comptesRessemblants({ nom: "Atos" }, doublons))).toBeNull();
  });
});

describe("la création d'un compte face à un nom existant", () => {
  const base = { statut: "PROSPECT", typeCompte: "CLIENT_FINAL" };

  it("refuse la même clé, et propose d'ouvrir la fiche existante", async () => {
    await creerCompte("Groupe Méridien");
    const echec = attendreEchec(await comptes.creerCompte({ ...base, nom: "MERIDIEN S.A.S." }, contexte));
    expect(echec.erreurs?.nom).toBeDefined();
    expect(echec.manques?.[0]?.code).toBe("COMPTE_EXISTANT");
  });

  it("avertit sur un nom voisin sans créer, puis crée une entité distincte et le journalise", async () => {
    await creerCompte("Méridien");
    const avant = await db.compte.count();

    const avertissement = attendreEchec(await comptes.creerCompte({ ...base, nom: "Méridien Tech" }, contexte));
    expect(avertissement.code).toBe("ETAT");
    expect(avertissement.ressemblances?.map((r) => r.nom)).toEqual(["Méridien"]);
    expect(await db.compte.count()).toBe(avant);

    const cree = attendreReussite(
      await comptes.creerCompte({ ...base, nom: "Méridien Tech", decisionRessemblance: "DISTINCTE" }, contexte),
    );
    expect(cree.compteParentId).toBeNull();
    const decision = await db.journalModification.findFirst({ where: { objetId: cree.id, action: "DECISION" } });
    expect(decision?.nouvelleValeur).toMatch(/Entité distincte de « Méridien »/);
  });

  it("rattache comme filiale du compte choisi", async () => {
    const mere = await creerCompte("Vauban");
    const cree = attendreReussite(
      await comptes.creerCompte(
        { ...base, nom: "Vauban Ingénierie", decisionRessemblance: `FILIALE:${mere.id}` },
        contexte,
      ),
    );
    expect(cree.compteParentId).toBe(mere.id);
    const decision = await db.journalModification.findFirst({ where: { objetId: cree.id, action: "DECISION" } });
    expect(decision?.nouvelleValeur).toBe("Filiale de « Vauban »");
  });

  it("refuse une maison-mère qui n'est pas parmi les comptes proposés", async () => {
    await creerCompte("Hélios");
    const autre = await creerCompte("Banque Sans Rapport");
    const echec = attendreEchec(
      await comptes.creerCompte({ ...base, nom: "Hélios Énergie", decisionRessemblance: `FILIALE:${autre.id}` }, contexte),
    );
    expect(echec.ressemblances?.length).toBe(1);
  });
});

describe("secteur public ou marchés publics", () => {
  it("se coche, se journalise, et une case absente ne change pas", async () => {
    const compte = await creerCompte("Ville de Lyon");
    attendreReussite(await comptes.changerMarchesPublics(compte.id, { marchesPublics: true }, contexte));
    const apres = attendreReussite(
      await comptes.changerMarchesPublics(compte.id, { exceptionMarchesPublics: "on" }, contexte),
    );
    expect(apres).toMatchObject({ marchesPublics: true, exceptionMarchesPublics: true });

    const lignes = await db.journalModification.findMany({ where: { objetId: compte.id, action: "MODIFICATION" } });
    expect(lignes.map((l) => l.champ).sort()).toEqual(["exceptionMarchesPublics", "marchesPublics"]);
  });

  // Allumé en production depuis le 26/11/2026 : pour éprouver le
  // comportement ÉTEINT, on l'éteint le temps du test, puis on le remet.
  it("est fermé quand la fonction est éteinte (production)", async () => {
    const compte = await creerCompte("Région Exemple");
    process.env.ENVIRONNEMENT = "prod";
    const interrupteur: { production: boolean } = INTERRUPTEURS.INTELLIGENCE_COMPTE;
    const avant = interrupteur.production;
    interrupteur.production = false;
    try {
      const echec = attendreEchec(await comptes.changerMarchesPublics(compte.id, { marchesPublics: true }, contexte));
      expect(echec.code).toBe("INTROUVABLE");
    } finally {
      interrupteur.production = avant;
    }
  });

  it("allumé en production depuis le 26/11/2026", () => {
    expect(INTERRUPTEURS.INTELLIGENCE_COMPTE).toMatchObject({ recette: true, production: true });
  });
});

describe("la place d'un contact dans la chaîne d'influence", () => {
  it("change un champ sans toucher aux autres, et le journalise", async () => {
    const contact = await creerContact();
    attendreReussite(
      await contacts.changerInfluenceContact(contact.id, { roleInfluence: "DECIDEUR", familleDirection: "DSI" }, contexte),
    );
    const apres = attendreReussite(
      await contacts.changerInfluenceContact(contact.id, { relationDeclaree: "EN_CONFIANCE" }, contexte),
    );
    expect(apres).toMatchObject({ roleInfluence: "DECIDEUR", familleDirection: "DSI", relationDeclaree: "EN_CONFIANCE" });
    const champs = await db.journalModification.findMany({ where: { objetId: contact.id, action: "MODIFICATION" } });
    expect(champs.map((l) => l.champ).sort()).toEqual(["familleDirection", "relationDeclaree", "roleInfluence"]);
  });

  it("ne laisse déclarer que la confiance : les autres niveaux se calculent", async () => {
    const contact = await creerContact();
    const echec = attendreEchec(await contacts.changerInfluenceContact(contact.id, { relationDeclaree: "RENCONTRE" }, contexte));
    expect(echec.code).toBe("VALIDATION");
  });
});
