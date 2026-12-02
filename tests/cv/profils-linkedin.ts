/**
 * Des exports LinkedIn FICTIFS (lot « Pré-remplissage »). Leur FORME est celle
 * de deux exports réels — le profil de Louis, en français puis en anglais,
 * lus le 02/12/2026 et jamais versés au dépôt — : colonne de coordonnées avec
 * une adresse coupée, compétences, nom, titre, lieu, résumé avec « &amp; »,
 * pieds de page, et trois postes regroupés sous une même entreprise. Les
 * personnes, entreprises et adresses n'existent pas (domaine `exemple.test`).
 */

export const EXPORT_LINKEDIN_FR = [
  "Coordonnées",
  "camille.renard-lefort@exemple-conseil",
  ".test",
  "www.linkedin.com/in/camille-renard-lefort-7b2c91",
  "(LinkedIn)",
  "www.exemple-conseil.test/",
  "(Company)",
  "Principales compétences",
  "Data Engineering",
  "Apache Spark",
  "Python",
  "Languages",
  "Anglais (Professional Working Proficiency)",
  "Camille Renard-Lefort",
  "Lead Data Engineer chez Orbis Énergie | Spark, Azure,",
  "Python",
  "Lyon, Auvergne-Rhône-Alpes, France",
  "Résumé",
  "Dix ans de data, du cadrage à la production. Data &amp; IA, Cloud &amp;",
  "Infra.",
  "Expérience",
  "Orbis Énergie",
  "Lead Data Engineer",
  "mars 2024 - Present (2 ans 10 mois)",
  "Lyon, Auvergne-Rhône-Alpes, France",
  "Pilotage d'une équipe de 5 personnes. Migration vers Azure Databricks.",
  "Page 1 of 2",
  "Banque Méridienne",
  "3 ans 4 mois",
  "Data Engineer Senior",
  "janvier 2023 - février 2024 (1 an 2 mois)",
  "Paris, Île-de-France, France",
  "→ Pipelines Spark",
  "Data Engineer",
  "avril 2021 - décembre 2022 (1 an 9 mois)",
  "Paris, Île-de-France, France",
  "→ Entrepôt de données",
  "Data Engineer Junior",
  "novembre 2020 - mars 2021 (5 mois)",
  "Paris",
  "Atelier Numérique",
  "Développeuse Python (stage)",
  "février 2016 - juillet 2016 (6 mois)",
  "Grenoble",
  "Formation",
  "École d'ingénieurs fictive",
  "Diplôme d'ingénieur, Informatique · (2013 - 2016)",
  "Page 2 of 2",
];

/** Le même profil, LinkedIn réglé en anglais. */
export const EXPORT_LINKEDIN_EN = EXPORT_LINKEDIN_FR.map((ligne) =>
  ({
    "Coordonnées": "Contact",
    "Principales compétences": "Top Skills",
    "Résumé": "Summary",
    "Expérience": "Experience",
    "Formation": "Education",
    "mars 2024 - Present (2 ans 10 mois)": "March 2024 - Present (2 years 10 months)",
    "3 ans 4 mois": "3 years 4 months",
    "janvier 2023 - février 2024 (1 an 2 mois)": "January 2023 - February 2024 (1 year 2 months)",
    "avril 2021 - décembre 2022 (1 an 9 mois)": "April 2021 - December 2022 (1 year 9 months)",
    "novembre 2020 - mars 2021 (5 mois)": "November 2020 - March 2021 (5 months)",
    "février 2016 - juillet 2016 (6 mois)": "February 2016 - July 2016 (6 months)",
  })[ligne] ?? ligne,
);

/** Un CV classique, mis en page librement. */
export const CV_CLASSIQUE = [
  "Julien MARCHETTI",
  "Chef de projet SI",
  "julien.marchetti@exemple.test · 06 98 12 34 56",
  "69003 Lyon",
  "EXPÉRIENCES PROFESSIONNELLES",
  "Chef de projet MOA – Assurances du Rhône",
  "03/2021 - aujourd'hui",
  "• Pilotage du programme de refonte des contrats.",
  "Consultant fonctionnel | Cabinet Alpin Conseil | 2017 - 2021",
  "• Missions chez des mutuelles.",
  "FORMATION",
  "Master Systèmes d'information – Université fictive – 2015 - 2017",
  "COMPÉTENCES",
  "SQL, Jira, Scrum",
];
