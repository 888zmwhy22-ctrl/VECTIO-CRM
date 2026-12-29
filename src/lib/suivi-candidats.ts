/**
 * Le suivi des candidats (19/12/2026) : d'une ligne du service à une ligne
 * affichée — libellés de l'étape, de la source et de l'issue. Pur : le
 * tableau de bord et la page « Suivi des candidats » le partagent.
 */

import { disponibiliteDe } from "@/lib/disponibilite";
import {
  libelleEtapeRecrutement,
  lireReferentiel,
  remunerationDe,
  statutPersonneDe,
  ETAPES_RECRUTEMENT,
  type StatutPersonne,
  type TonBadge,
} from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";

export const ISSUES_SUIVI = {
  RECRUTE: { libelle: "Recruté", ton: "succes" },
  NO_GO: { libelle: "No go", ton: "danger" },
  DESISTE: { libelle: "Désisté", ton: "attention" },
} as const satisfies Record<string, { libelle: string; ton: TonBadge }>;

/** L'étiquette courte du contrat recherché, dans la colonne « Prétention » (21/12/2026). */
const ETIQUETTES_CONTRAT: Record<StatutPersonne, string | null> = {
  SALARIE_CDI: "CDI",
  SALARIE_CDD: "CDD",
  FREELANCE: "Freelance",
  PORTAGE: "Porté",
  EXTERNE: "Externe",
  LES_DEUX: null,
};

/** « 45 k€/an » : un brut annuel en centimes (règle 27), compact. */
function salaireCourt(centimes: number): string {
  const milliers = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(centimes / 100_000);
  return `${milliers} k€/an`;
}

/** « 550 €/j » : un TJM en euros entiers. */
function tjmCourt(euros: number): string {
  return `${new Intl.NumberFormat("fr-FR").format(euros)} €/j`;
}

export type PretentionSuivi =
  | { etat: "RESERVEE"; etiquette: string | null }
  | { etat: "ABSENTE"; etiquette: string | null }
  | { etat: "VISIBLE"; etiquette: string | null; texte: string };

/**
 * LA PRÉTENTION D'UNE LIGNE DU SUIVI (21/12/2026). Le MASQUE n'est pas décidé
 * ici : le service a déjà vidé la prétention de qui ne la voit pas (règle 55,
 * `masquerRemunerationRecrutement`) et le dit (`remunerationRecrutementVisible`).
 * Ce calcul ne fait que choisir quoi montrer : le salaire ou le TJM selon le
 * contrat (`remunerationDe`, règle 35), les deux pour « ouvert aux deux ».
 */
export function pretentionDeSuivi(ligne: {
  remunerationRecrutementVisible: boolean;
  typeContrat: string | null;
  propositionContrat: string | null;
  contratTravail: string | null;
  pretentionSalaireCentimes: number | null;
  pretentionTjm: number | null;
}): PretentionSuivi {
  const statut = statutPersonneDe({
    propositionContrat: null,
    typeContrat: ligne.typeContrat,
    contratTravail: ligne.contratTravail,
  });
  const etiquette = statut ? ETIQUETTES_CONTRAT[statut] : null;
  if (!ligne.remunerationRecrutementVisible) return { etat: "RESERVEE", etiquette };
  const salaire = ligne.pretentionSalaireCentimes !== null ? salaireCourt(ligne.pretentionSalaireCentimes) : null;
  const tjm = ligne.pretentionTjm !== null ? tjmCourt(ligne.pretentionTjm) : null;
  const mode = remunerationDe(ligne.typeContrat);
  const texte = mode === "SALAIRE" ? salaire : mode === "TJM" ? tjm : [salaire, tjm].filter(Boolean).join(" · ") || null;
  return texte ? { etat: "VISIBLE", etiquette, texte } : { etat: "ABSENTE", etiquette };
}

export function ligneDeSuivi(
  ligne: {
    id: string;
    prenom: string;
    nom: string;
    etape: string;
    propositionContrat: string | null;
    typeContrat: string | null;
    source: string;
    disponibleLe: Date | null;
    delaiDisponibilite: string | null;
    delaiDisponibilitePoseLe: Date | null;
    suiviPar: string | null;
    dernierEntretien: { le: Date; niveau: number; par: string | null; parId?: string | null } | null;
    issue: keyof typeof ISSUES_SUIVI | null;
    titre: string | null;
    contratTravail: string | null;
    pretentionSalaireCentimes: number | null;
    pretentionTjm: number | null;
    remunerationRecrutementVisible: boolean;
  },
  libelleSource: (code: string) => string,
) {
  return {
    id: ligne.id,
    nom: nomComplet(ligne.prenom, ligne.nom),
    etape: {
      libelle: libelleEtapeRecrutement(ligne.etape, ligne.propositionContrat ?? ligne.typeContrat),
      ton: lireReferentiel(ETAPES_RECRUTEMENT, ligne.etape).ton,
    },
    dernierEntretien: ligne.dernierEntretien
      ? { le: ligne.dernierEntretien.le, niveau: ligne.dernierEntretien.niveau, par: ligne.dernierEntretien.par }
      : null,
    suiviPar: ligne.suiviPar,
    source: libelleSource(ligne.source),
    // 29/12/2026 : la date précise, sinon la date indicative du délai (≈).
    disponibleLe: disponibiliteDe(ligne).date,
    disponibiliteApproximative: disponibiliteDe(ligne).approximative,
    issue: ligne.issue ? ISSUES_SUIVI[ligne.issue] : null,
    poste: ligne.titre?.trim() || null,
    pretention: pretentionDeSuivi(ligne),
  };
}
