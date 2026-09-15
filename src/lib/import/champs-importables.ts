/**
 * =============================================================================
 *  Champs importables et détection automatique des colonnes
 * =============================================================================
 *
 *  LE PROBLÈME À RÉSOUDRE
 *  ----------------------
 *  Evaboot, FullEnrich, Sales Navigator et une exportation manuelle ne nomment
 *  jamais leurs colonnes de la même façon : « First Name », « Prénom »,
 *  « firstname », « Contact First Name »… Demander à l'utilisateur de remettre
 *  ses fichiers en forme serait absurde.
 *
 *  LA SOLUTION
 *  -----------
 *  Chaque champ du CRM déclare ses synonymes connus. À l'import, on propose
 *  automatiquement une correspondance, que l'utilisateur peut corriger avant de
 *  valider. Rien n'est jamais écrit en base sans sa confirmation.
 *
 *  Rencontré un nouveau format de fichier ? Ajoutez ses intitulés dans la liste
 *  `alias` du champ concerné : il sera reconnu à tous les imports suivants.
 * =============================================================================
 */

import { normaliser } from "@/lib/utils";

/** Un champ du CRM que l'on peut alimenter depuis une colonne de fichier. */
export type ChampImportable = {
  /** Clé technique. Le préfixe « compte. » cible l'entreprise, pas la personne. */
  cle: string;
  libelle: string;
  /** Regroupement affiché dans le menu de correspondance. */
  groupe: "Contact" | "Entreprise";
  /** Intitulés de colonne reconnus automatiquement (comparés sans accent ni casse). */
  alias: string[];
  /** Champ sans lequel l'import n'a pas de sens. */
  requis?: boolean;
  aide?: string;
};

export const CHAMPS_IMPORTABLES: ChampImportable[] = [
  // ---------------------------------------------------------------------------
  //  Contact
  // ---------------------------------------------------------------------------
  {
    cle: "prenom",
    libelle: "Prénom",
    groupe: "Contact",
    requis: true,
    alias: ["prenom", "first name", "firstname", "first_name", "contact first name", "given name"],
  },
  {
    cle: "nom",
    libelle: "Nom",
    groupe: "Contact",
    requis: true,
    alias: ["nom", "last name", "lastname", "last_name", "contact last name", "surname", "family name"],
  },
  {
    cle: "email",
    libelle: "Email professionnel",
    groupe: "Contact",
    aide: "Sert de clé anti-doublon : une ligne dont l'email existe déjà met à jour la fiche au lieu d'en créer une seconde.",
    alias: [
      "email",
      "e-mail",
      "work email",
      "professional email",
      "business email",
      "email professionnel",
      "email pro",
      "email 1",
      "email_1",
      "verified email",
      "best email",
    ],
  },
  {
    cle: "emailPerso",
    libelle: "Email secondaire",
    groupe: "Contact",
    alias: ["personal email", "email perso", "email 2", "email_2", "other email", "autre email"],
  },
  {
    cle: "telephone",
    libelle: "Téléphone fixe",
    groupe: "Contact",
    alias: ["phone", "telephone", "tel", "direct phone", "work phone", "office phone", "phone number", "numero de telephone"],
  },
  {
    cle: "mobile",
    libelle: "Mobile",
    groupe: "Contact",
    alias: ["mobile", "mobile phone", "cell", "cell phone", "portable", "telephone mobile"],
  },
  {
    cle: "linkedinUrl",
    libelle: "Profil LinkedIn (personne)",
    groupe: "Contact",
    alias: [
      "linkedin url",
      "linkedin",
      "profile url",
      "linkedin profile",
      "lien linkedin",
      "person linkedin url",
      "contact linkedin",
      "profil linkedin",
    ],
  },
  {
    cle: "intitulePoste",
    libelle: "Intitulé de poste",
    groupe: "Contact",
    alias: ["title", "job title", "poste", "fonction", "intitule de poste", "position", "current title", "headline"],
  },
  {
    cle: "departement",
    libelle: "Département",
    groupe: "Contact",
    alias: ["department", "departement", "service", "function", "job function"],
  },
  {
    cle: "seniorite",
    libelle: "Séniorité",
    groupe: "Contact",
    aide: "Les valeurs libres (« VP », « Head of ») sont converties automatiquement vers le référentiel.",
    alias: ["seniority", "seniorite", "level", "niveau", "management level"],
  },

  // ---------------------------------------------------------------------------
  //  Entreprise
  // ---------------------------------------------------------------------------
  {
    cle: "compte.nom",
    libelle: "Nom de l'entreprise",
    groupe: "Entreprise",
    aide: "L'entreprise est créée automatiquement si elle n'existe pas encore dans le CRM.",
    alias: ["company", "company name", "entreprise", "societe", "organisation", "organization", "account", "current company", "employer"],
  },
  {
    cle: "compte.siteWeb",
    libelle: "Site web",
    groupe: "Entreprise",
    alias: ["website", "company website", "site web", "site internet", "domain", "company domain", "url"],
  },
  {
    cle: "compte.linkedinUrl",
    libelle: "Page LinkedIn (entreprise)",
    groupe: "Entreprise",
    alias: ["company linkedin url", "company linkedin", "linkedin company", "page linkedin", "organization linkedin"],
  },
  {
    cle: "compte.secteur",
    libelle: "Secteur d'activité",
    groupe: "Entreprise",
    alias: ["industry", "secteur", "secteur d activite", "company industry", "sector"],
  },
  {
    cle: "compte.effectif",
    libelle: "Effectif",
    groupe: "Entreprise",
    alias: ["company size", "employees", "headcount", "effectif", "taille", "employee count", "company headcount", "staff count"],
  },
  {
    cle: "compte.siren",
    libelle: "SIREN",
    groupe: "Entreprise",
    alias: ["siren", "siret", "numero siren"],
  },
  {
    cle: "compte.ville",
    libelle: "Ville",
    groupe: "Entreprise",
    alias: ["city", "ville", "company city", "location", "localisation", "company location"],
  },
  {
    cle: "compte.codePostal",
    libelle: "Code postal",
    groupe: "Entreprise",
    alias: ["postal code", "zip", "zip code", "code postal", "cp"],
  },
  {
    cle: "compte.pays",
    libelle: "Pays",
    groupe: "Entreprise",
    alias: ["country", "pays", "company country"],
  },
];

/** Valeur spéciale du menu de correspondance signifiant « ne pas importer ». */
export const COLONNE_IGNOREE = "";

/**
 * Propose une correspondance automatique entre les colonnes du fichier et les
 * champs du CRM.
 *
 * DEUX RÈGLES IMPORTANTES :
 *
 * 1. On retient l'alias le PLUS LONG qui correspond. Sans cela, la colonne
 *    « Company Linkedin Url » serait captée par l'alias court « linkedin » du
 *    profil personnel — et le lien de l'entreprise atterrirait sur la personne.
 *
 * 2. Un champ ne peut être affecté qu'une seule fois. Si deux colonnes
 *    prétendent au même champ, la mieux notée gagne et l'autre reste à
 *    « ne pas importer », charge à l'utilisateur de trancher.
 */
export function proposerCorrespondance(
  enTetes: string[],
): Record<number, string> {
  type Candidat = { indexColonne: number; cleChamp: string; score: number };
  const candidats: Candidat[] = [];

  enTetes.forEach((enTete, indexColonne) => {
    const enTeteNormalise = normaliser(enTete);
    if (!enTeteNormalise) return;

    for (const champ of CHAMPS_IMPORTABLES) {
      for (const alias of champ.alias) {
        const aliasNormalise = normaliser(alias);

        // Correspondance exacte : le meilleur score possible.
        if (enTeteNormalise === aliasNormalise) {
          candidats.push({
            indexColonne,
            cleChamp: champ.cle,
            score: 1000 + aliasNormalise.length,
          });
          continue;
        }

        // Correspondance partielle : l'intitulé CONTIENT l'alias. Le score suit
        // la longueur de l'alias, ce qui fait gagner le plus spécifique.
        if (enTeteNormalise.includes(aliasNormalise)) {
          candidats.push({
            indexColonne,
            cleChamp: champ.cle,
            score: aliasNormalise.length,
          });
        }
      }
    }
  });

  candidats.sort((a, b) => b.score - a.score);

  const correspondance: Record<number, string> = {};
  const champsDejaPris = new Set<string>();

  for (const candidat of candidats) {
    if (correspondance[candidat.indexColonne] !== undefined) continue;
    if (champsDejaPris.has(candidat.cleChamp)) continue;

    correspondance[candidat.indexColonne] = candidat.cleChamp;
    champsDejaPris.add(candidat.cleChamp);
  }

  return correspondance;
}

/**
 * Convertit une valeur libre de séniorité vers le référentiel interne.
 * Les fichiers contiennent « VP », « Head of Data », « C-Suite »… : cette
 * fonction ramène tout ça à nos six niveaux.
 */
export function devinerSeniorite(valeur: string | null): string | null {
  if (!valeur) return null;
  const v = normaliser(valeur);

  if (/\b(ceo|cto|cfo|cdo|cio|ciso|coo|cmo|chief|c-level|c level|c-suite|president|directeur general|dsi|founder|fondateur)\b/.test(v)) {
    return "C_LEVEL";
  }
  if (/\b(vp|vice president|director|directeur|directrice|head of|responsable de departement|partner|associe)\b/.test(v)) {
    return "DIRECTEUR";
  }
  if (/\b(manager|responsable|lead|team lead|chef de|supervisor)\b/.test(v)) {
    return "MANAGER";
  }
  if (/\b(senior|sr|principal|staff|expert)\b/.test(v)) {
    return "SENIOR";
  }
  if (/\b(junior|jr|intern|stagiaire|alternant|apprenti|graduate)\b/.test(v)) {
    return "JUNIOR";
  }
  if (/\b(engineer|developer|developpeur|analyst|analyste|consultant|specialist|charge de)\b/.test(v)) {
    return "CONFIRME";
  }
  return null;
}
