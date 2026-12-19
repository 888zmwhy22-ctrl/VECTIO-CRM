/**
 * Le suivi des candidats (19/12/2026) : d'une ligne du service à une ligne
 * affichée — libellés de l'étape, de la source et de l'issue. Pur : le
 * tableau de bord et la page « Suivi des candidats » le partagent.
 */

import { libelleEtapeRecrutement, lireReferentiel, ETAPES_RECRUTEMENT, type TonBadge } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";

export const ISSUES_SUIVI = {
  RECRUTE: { libelle: "Recruté", ton: "succes" },
  NO_GO: { libelle: "No go", ton: "danger" },
  DESISTE: { libelle: "Désisté", ton: "attention" },
} as const satisfies Record<string, { libelle: string; ton: TonBadge }>;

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
    suiviPar: string | null;
    dernierEntretien: { le: Date; niveau: number; par: string | null; parId?: string | null } | null;
    issue: keyof typeof ISSUES_SUIVI | null;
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
    disponibleLe: ligne.disponibleLe,
    issue: ligne.issue ? ISSUES_SUIVI[ligne.issue] : null,
  };
}
