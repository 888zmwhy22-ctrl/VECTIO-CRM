/**
 * =============================================================================
 *  Le profil lu dans un fichier — UNE lecture pour tout le CRM (lot « Pré-remplissage »)
 * =============================================================================
 *  Le sourcing éclair, la création d'un candidat et celle d'un contact lisent
 *  le même fichier de la même façon : c'est ici. Un export LinkedIn se
 *  reconnaît et se lit par sa forme fixe (`linkedin.ts`) ; tout autre CV par
 *  les règles du lot 10e (`extraction.ts`) et la recherche des périodes
 *  (`experiences.ts`).
 *
 *  FONCTION PURE, sans IA ni réseau (règle 23) : rien n'est écrit, tout est
 *  PROPOSÉ et se corrige à l'écran.
 * =============================================================================
 */

import { analyserTexteCv, ajouterCompetences, type ChampsLusDansLeCv } from "@/lib/cv/extraction";
import { analyserExportLinkedin, estExportLinkedin, premierMois, type ExperienceLue } from "@/lib/cv/linkedin";
import { experiencesDuCv } from "@/lib/cv/experiences";
import { anneesDepuis } from "@/lib/cv/periodes-cv";

export type OrigineProfil = "LINKEDIN" | "CV";

export type ProfilLu = {
  origine: OrigineProfil;
  champs: ChampsLusDansLeCv;
  experiences: ExperienceLue[];
  /** Le poste occupé aujourd'hui : la première expérience en cours. */
  posteActuel: { entreprise: string; role: string | null } | null;
};

/** La ville d'un lieu LinkedIn : « Lyon, Auvergne-Rhône-Alpes, France » → « Lyon ». */
export function villeDuLieu(lieu: string | null): string | null {
  const premier = lieu?.split(",")[0]?.trim();
  return premier || null;
}

export function lireProfil(texte: string, maintenant: Date): ProfilLu {
  const regles = analyserTexteCv(texte);

  if (!estExportLinkedin(texte)) {
    const experiences = experiencesDuCv(texte);
    const enCours = experiences.find((experience) => experience.enCours);
    return {
      origine: "CV",
      champs: regles,
      experiences,
      posteActuel: enCours ? { entreprise: enCours.entreprise, role: enCours.role } : null,
    };
  }

  const linkedin = analyserExportLinkedin(texte, maintenant);
  const debut = premierMois(linkedin.experiences);
  const enCours = linkedin.experiences.find((experience) => experience.enCours);

  // Les compétences DÉCLARÉES d'abord, telles qu'écrites ; puis celles du
  // référentiel trouvées dans le texte, sans doublon (`ajouterCompetences`).
  const competences = ajouterCompetences(linkedin.competences.join(", "), regles.competences);

  return {
    origine: "LINKEDIN",
    champs: {
      // Ce que l'export dit en propre l'emporte : sa forme est fixe, celle
      // des règles d'un CV est devinée — et ces dernières prennent la
      // rubrique « Principales compétences » pour un nom.
      prenom: linkedin.prenom ?? regles.prenom,
      nom: linkedin.nom ?? regles.nom,
      email: linkedin.email ?? regles.email,
      telephone: linkedin.telephone ?? regles.telephone,
      linkedinUrl: linkedin.linkedinUrl ?? regles.linkedinUrl,
      titre: linkedin.titre ?? enCours?.role ?? regles.titre,
      localisation: villeDuLieu(linkedin.localisation) ?? regles.localisation,
      anneesExperience: regles.anneesExperience ?? (debut ? anneesDepuis(debut, maintenant) || null : null),
      competences: competences ? competences.split(", ").filter(Boolean) : [],
    },
    experiences: linkedin.experiences,
    posteActuel: enCours ? { entreprise: enCours.entreprise, role: enCours.role } : null,
  };
}

/**
 * Sous quel type ranger le fichier déposé pour un candidat (décision de Louis
 * du 02/12/2026) : un export LinkedIn devient son CV s'il n'en a pas encore,
 * sinon une pièce « Profil LinkedIn » à côté — il ne remplace jamais un CV.
 */
export function typePieceDuProfil(origine: OrigineProfil, aDejaUnCv: boolean): "CV" | "PROFIL_LINKEDIN" {
  return origine === "LINKEDIN" && aDejaUnCv ? "PROFIL_LINKEDIN" : "CV";
}
