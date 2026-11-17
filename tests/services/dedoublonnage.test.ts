/**
 * Les clés de rapprochement : la même personne doit être reconnue sous toutes
 * les écritures qu'on trouve réellement dans les fichiers et les saisies.
 */

import { describe, expect, it } from "vitest";
import {
  cleLinkedin,
  cleNom,
  cleTelephone,
  phraseDernierContact,
  type CorrespondanceVisible,
} from "@/lib/dedoublonnage";

describe("clé de téléphone", () => {
  it("ramène toutes les écritures d'un portable français au même numéro", () => {
    const ecritures = [
      "06 12 34 56 78",
      "06.12.34.56.78",
      "0612345678",
      "+33 6 12 34 56 78",
      "+33 (0)6 12 34 56 78",
      "0033 6 12 34 56 78",
      // Excel a mangé le zéro initial : le cas le plus fréquent à l'import.
      "612345678",
    ];

    for (const ecriture of ecritures) {
      expect(cleTelephone(ecriture), ecriture).toBe("+33612345678");
    }
  });

  it("garde un numéro étranger écrit en international", () => {
    expect(cleTelephone("+44 20 7946 0958")).toBe("+442079460958");
    expect(cleTelephone("0044 20 7946 0958")).toBe("+442079460958");
  });

  it("ne fabrique pas de clé à partir d'un numéro trop court pour être fiable", () => {
    expect(cleTelephone("")).toBeNull();
    expect(cleTelephone(null)).toBeNull();
    expect(cleTelephone("3615")).toBeNull();
    expect(cleTelephone("poste 412")).toBeNull();
  });
});

describe("clé de profil LinkedIn", () => {
  it("reconnaît le même profil derrière des adresses différentes", () => {
    const adresses = [
      "https://www.linkedin.com/in/jean-dupont-1a2b3c/",
      "linkedin.com/in/jean-dupont-1a2b3c",
      "https://fr.linkedin.com/in/Jean-Dupont-1a2b3c?trk=public_profile",
      "http://www.linkedin.com/in/jean-dupont-1a2b3c#experience",
    ];

    for (const adresse of adresses) {
      expect(cleLinkedin(adresse), adresse).toBe("jean-dupont-1a2b3c");
    }
  });

  it("décode les caractères accentués encodés dans l'adresse", () => {
    expect(cleLinkedin("https://www.linkedin.com/in/%C3%A9lodie-martin")).toBe("élodie-martin");
  });

  it("refuse ce qui ne désigne pas une personne de façon stable", () => {
    // Une page d'entreprise.
    expect(cleLinkedin("https://www.linkedin.com/company/vectio")).toBeNull();
    // Un lien Sales Navigator : propre à la session de celui qui l'a copié.
    expect(cleLinkedin("https://www.linkedin.com/sales/lead/ACwAAA123,NAME_SEARCH")).toBeNull();
    expect(cleLinkedin("")).toBeNull();
  });
});

describe("clé de nom", () => {
  it("ignore accents, majuscules, ponctuation et ordre des mots", () => {
    const attendue = cleNom("Élodie", "Martin");

    expect(cleNom("ELODIE", "MARTIN")).toBe(attendue);
    expect(cleNom("Martin", "Élodie")).toBe(attendue);
    expect(cleNom("Martin,", "Elodie")).toBe(attendue);
  });

  it("ne distingue pas « Jean-Pierre » de « Jean Pierre »", () => {
    expect(cleNom("Jean-Pierre", "Durand")).toBe(cleNom("Jean Pierre", "Durand"));
  });

  it("distingue deux personnes différentes", () => {
    expect(cleNom("Élodie", "Martin")).not.toBe(cleNom("Élodie", "Martinez"));
  });
});

describe("ce qu'on dit d'une fiche qui ressemble", () => {
  const fiche: CorrespondanceVisible = {
    visible: true,
    id: "c1",
    prenom: "Léa",
    nom: "Fontaine",
    motifs: ["EMAIL"],
    bloquant: true,
    archive: false,
    optOut: false,
    dernierEchange: null,
    dernierContactLe: null,
    creeLe: new Date(2026, 9, 1),
    responsable: "Inès Garnier",
  };

  it("nomme le dernier échange et son auteur", () => {
    expect(
      phraseDernierContact({ ...fiche, dernierEchange: { le: new Date(2026, 8, 12), par: "Camille Moreau" } }),
    ).toBe("déjà contacté le 12/09/2026 par Camille Moreau");
  });

  it("ne dit pas « jamais contacté » d'un candidat repris d'un fichier avec sa date de contact", () => {
    expect(phraseDernierContact({ ...fiche, dernierContactLe: new Date(2025, 8, 2) })).toBe(
      "déjà contacté le 02/09/2025, suivi par Inès Garnier",
    );
  });

  it("dit « jamais contacté » quand c'est vrai", () => {
    expect(phraseDernierContact(fiche)).toBe(
      "fiche créée le 01/10/2026, suivie par Inès Garnier, jamais contacté",
    );
  });
});
