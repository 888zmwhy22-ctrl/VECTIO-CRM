"use client";

/**
 * =============================================================================
 *  Le parcours lu dans un fichier, à garder ou non (lot « Pré-remplissage »)
 * =============================================================================
 *  Chaque expérience lue dans le CV ou l'export LinkedIn arrive COCHÉE et
 *  MODIFIABLE ; celles d'un CV classique portent « à vérifier » (décision de
 *  Louis du 02/12/2026). Le formulaire n'envoie que les lignes cochées, en
 *  JSON dans un champ caché, et le service revalide chacune.
 *
 *  Le compte n'est qu'ANNONCÉ ici : le rattachement se décide au serveur,
 *  comme pour une saisie — d'office si c'est la même entreprise, jamais une
 *  création de compte.
 * =============================================================================
 */

import { Badge } from "@/components/ui/badge";
import { Champ } from "@/components/ui/primitives";

export type PropositionCompteAffichee =
  | { genre: "RETENU"; compteId: string; nom: string; esnConcurrente: boolean; secteurPublic: boolean }
  | { genre: "AILLEURS"; phrase: string }
  | { genre: "VOISINS"; comptes: { id: string; nom: string }[] }
  | { genre: "AUCUN" };

export type LigneParcours = {
  garder: boolean;
  entreprise: string;
  role: string;
  debut: string;
  fin: string;
  aVerifier: boolean;
  compte: PropositionCompteAffichee;
};

/** Ce qui part au serveur : les lignes cochées, sans ce qui ne s'enregistre pas. */
export function parcoursAEnvoyer(lignes: readonly LigneParcours[]): string {
  return JSON.stringify(
    lignes
      .filter((ligne) => ligne.garder && ligne.entreprise.trim() !== "")
      .map((ligne) => ({
        entreprise: ligne.entreprise.trim(),
        role: ligne.role.trim(),
        debut: ligne.debut.trim(),
        fin: ligne.fin.trim(),
      })),
  );
}

function phraseCompte(compte: PropositionCompteAffichee): string {
  switch (compte.genre) {
    case "RETENU":
      return `Rattachée au compte « ${compte.nom} ».`;
    case "AILLEURS":
      return compte.phrase;
    case "VOISINS":
      return `Noms voisins : ${compte.comptes.map((c) => `« ${c.nom} »`).join(", ")} — à rattacher depuis la fiche.`;
    case "AUCUN":
      return "Aucun compte dans le CRM.";
  }
}

export function ParcoursPropose({
  lignes,
  surChangement,
}: {
  lignes: LigneParcours[];
  surChangement: (lignes: LigneParcours[]) => void;
}) {
  function modifier(index: number, changement: Partial<LigneParcours>) {
    surChangement(lignes.map((ligne, i) => (i === index ? { ...ligne, ...changement } : ligne)));
  }

  return (
    <ul className="space-y-3 sm:col-span-2">
      {lignes.map((ligne, index) => (
        <li
          key={index}
          className={`rounded-lg border border-bordure p-3 ${ligne.garder ? "bg-surface" : "bg-surface-basse opacity-70"}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-texte">
              <input
                type="checkbox"
                checked={ligne.garder}
                onChange={(evenement) => modifier(index, { garder: evenement.target.checked })}
                className="size-4 accent-marque"
              />
              Garder
            </label>
            {ligne.aVerifier ? (
              <Badge ton="attention" petit title="Lue dans un CV à la mise en page libre : relisez-la.">
                à vérifier
              </Badge>
            ) : null}
            <span className="text-xs text-texte-doux">{phraseCompte(ligne.compte)}</span>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-[2fr_2fr_1fr_1fr]">
            <Champ
              aria-label={`Entreprise de l'expérience ${index + 1}`}
              value={ligne.entreprise}
              onChange={(evenement) => modifier(index, { entreprise: evenement.target.value })}
              disabled={!ligne.garder}
              placeholder="Entreprise"
            />
            <Champ
              aria-label={`Poste de l'expérience ${index + 1}`}
              value={ligne.role}
              onChange={(evenement) => modifier(index, { role: evenement.target.value })}
              disabled={!ligne.garder}
              placeholder="Poste"
            />
            <Champ
              aria-label={`Début de l'expérience ${index + 1} (AAAA-MM)`}
              value={ligne.debut}
              onChange={(evenement) => modifier(index, { debut: evenement.target.value })}
              disabled={!ligne.garder}
              placeholder="AAAA-MM"
              pattern="\d{4}-\d{2}"
            />
            <Champ
              aria-label={`Fin de l'expérience ${index + 1} (AAAA-MM, vide si en cours)`}
              value={ligne.fin}
              onChange={(evenement) => modifier(index, { fin: evenement.target.value })}
              disabled={!ligne.garder}
              placeholder="en cours"
              pattern="\d{4}-\d{2}"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
