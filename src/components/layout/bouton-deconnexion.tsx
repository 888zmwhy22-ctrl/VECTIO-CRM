"use client";

/**
 * =============================================================================
 *  Se déconnecter
 * =============================================================================
 *  DEUX CHEMINS, parce que ce n'est pas la même porte qu'on referme :
 *
 *    - EN LIGNE, la session appartient à la plate-forme : c'est `/.auth/logout`
 *      d'App Service qui la ferme, et l'application n'a rien à y faire. Un
 *      lien, donc, et pas une action serveur — effacer un cookie de notre côté
 *      laisserait la session Microsoft ouverte, et le retour sur l'accueil
 *      rouvrirait tout sans rien demander.
 *    - EN LOCAL, l'identité n'est qu'un cookie fabriqué par l'écran de choix :
 *      on l'efface et l'on retourne à cet écran.
 *
 *  Dans les deux cas, on ne demande pas confirmation : se déconnecter ne perd
 *  rien, et se reconnecter coûte un clic.
 * =============================================================================
 */

import { useTransition } from "react";
import { Loader2, LogOut } from "lucide-react";
import { seDeconnecter } from "@/app/utilisateur/actions";

const CLASSES =
  "flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-texte-doux transition-colors hover:bg-danger-doux hover:text-danger pointer-coarse:h-11";

export function BoutonDeconnexion({ connexionLocale }: { connexionLocale: boolean }) {
  const [enCours, demarrerTransition] = useTransition();

  if (!connexionLocale) {
    return (
      <a href="/.auth/logout?post_logout_redirect_uri=/" role="menuitem" className={CLASSES}>
        <LogOut className="size-4" />
        Se déconnecter
      </a>
    );
  }

  return (
    <button
      type="button"
      role="menuitem"
      disabled={enCours}
      onClick={() => demarrerTransition(async () => void (await seDeconnecter()))}
      className={CLASSES}
    >
      {enCours ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
      {enCours ? "Déconnexion…" : "Se déconnecter"}
    </button>
  );
}
