"use client";

/**
 * =============================================================================
 *  Choix de l'utilisateur courant
 * =============================================================================
 *  En attendant la connexion Microsoft Entra ID (lot 3), chacun indique qui il
 *  est. C'est ce choix qui renseigne l'auteur de chaque modification au
 *  journal, et le propriétaire de chaque fiche créée.
 *
 *  Le menu le dit sans détour : ce n'est pas une connexion. Laisser croire le
 *  contraire donnerait au journal une valeur de preuve qu'il n'a pas encore.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserRound } from "lucide-react";
import { Selecteur } from "@/components/ui/primitives";
import { choisirUtilisateur } from "@/app/utilisateur/actions";
import type { OptionSimple } from "@/lib/options-formulaire";

export function SelecteurUtilisateur({
  utilisateurs,
  utilisateurCourantId,
}: {
  utilisateurs: OptionSimple[];
  utilisateurCourantId: string | null;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [selection, setSelection] = useState(utilisateurCourantId ?? "");
  const [erreur, setErreur] = useState<string | null>(null);

  function changer(utilisateurId: string) {
    const precedent = selection;
    setSelection(utilisateurId);
    setErreur(null);

    demarrerTransition(async () => {
      const resultat = await choisirUtilisateur(utilisateurId);
      if (!resultat.succes) {
        setSelection(precedent); // L'écran ne doit pas afficher un choix refusé.
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  if (utilisateurs.length === 0) {
    return (
      <p className="text-[11px] text-texte-faible">
        Aucun utilisateur actif : les fiches sont créées sans auteur.
      </p>
    );
  }

  return (
    <div>
      <label
        htmlFor="utilisateur-courant"
        className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-texte-doux"
      >
        {enCours ? (
          <Loader2 className="size-3 animate-spin" />
        ) : (
          <UserRound className="size-3" />
        )}
        Vous êtes
      </label>
      <Selecteur
        id="utilisateur-courant"
        value={selection}
        disabled={enCours}
        onChange={(evenement) => changer(evenement.target.value)}
        className="h-8 text-xs"
      >
        {utilisateurs.map((utilisateur) => (
          <option key={utilisateur.id} value={utilisateur.id}>
            {utilisateur.libelle}
          </option>
        ))}
      </Selecteur>
      <p className="mt-1.5 text-[10px] leading-relaxed text-texte-faible">
        Simple déclaration, sans mot de passe, jusqu&apos;à la connexion Microsoft.
      </p>
      {erreur ? (
        <p role="alert" className="mt-1.5 text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
