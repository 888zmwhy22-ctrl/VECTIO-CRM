"use client";

/**
 * =============================================================================
 *  Choisir sous quelle identité travailler — EN LOCAL UNIQUEMENT
 * =============================================================================
 *  ⚠️ CE N'EST PAS UNE AUTHENTIFICATION. Aucun mot de passe, rien à prouver :
 *  l'écran fabrique l'en-tête qu'Azure App Service poserait, et le middleware
 *  le replace dans la requête. C'est ce détour qui fait que le code de
 *  connexion exercé tous les jours en développement est EXACTEMENT celui qui
 *  tournera en ligne (`src/lib/utilisateur-courant.ts`).
 *
 *  En ligne, cet écran n'existe pas : Microsoft Entra ID a déjà tranché avant
 *  que la première page ne s'affiche, et l'action serveur refuse de s'exécuter.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogIn } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { choisirUtilisateur } from "@/app/utilisateur/actions";
import type { OptionSimple } from "@/lib/options-formulaire";

export function ChoixIdentite({
  utilisateurs,
  utilisateurCourantId,
  /** Où aller une fois entré. L'accueil renvoie chacun sur son écran. */
  destination = "/",
  libelleBouton = "Entrer",
}: {
  utilisateurs: OptionSimple[];
  utilisateurCourantId?: string | null;
  destination?: string;
  libelleBouton?: string;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [selection, setSelection] = useState(utilisateurCourantId ?? "");
  const [erreur, setErreur] = useState<string | null>(null);

  function entrer() {
    if (!selection) {
      setErreur("Choisissez une fiche pour continuer.");
      return;
    }
    setErreur(null);

    demarrerTransition(async () => {
      const resultat = await choisirUtilisateur(selection);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.push(destination);
      // TOUT dépend de l'identité : la navigation, les droits affichés, les
      // chiffres. `push` seul réafficherait la page depuis le cache du routeur.
      router.refresh();
    });
  }

  if (utilisateurs.length === 0) {
    return (
      <p className="text-sm text-texte-doux">
        Aucun utilisateur actif en base. Créez le premier accès avec{" "}
        <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs">
          npm run creer-fondateur
        </code>
        , ou chargez le jeu de démonstration avec{" "}
        <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs">npm run db:seed</code>.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ListeChoix
          aria-label="Choisir une identité de test"
          options={optionsDeFiches(utilisateurs)}
          valeur={selection}
          surChangement={setSelection}
          desactive={enCours}
          placeholder="Choisir une fiche…"
          className="min-w-[14rem] flex-1"
        />
        <Bouton type="button" variante="principal" onClick={entrer} disabled={enCours}>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
          {libelleBouton}
        </Bouton>
      </div>
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
