/**
 * =============================================================================
 *  Écran de connexion — EN LOCAL UNIQUEMENT
 * =============================================================================
 *  C'est ici qu'on atterrit après une déconnexion, et ici qu'on commence une
 *  session de développement. EN LIGNE, L'ADRESSE N'EXISTE PAS : App Service a
 *  déjà authentifié la personne auprès d'Entra ID avant que Next ne voie la
 *  requête, et la page renvoie sur l'accueil plutôt que de laisser croire
 *  qu'on pourrait se déclarer quelqu'un d'autre.
 * =============================================================================
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KeyRound, ShieldAlert } from "lucide-react";
import { Carte } from "@/components/ui/primitives";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { authentificationLocale, utilisateurCourant } from "@/lib/utilisateur-courant";
import { ChoixIdentite } from "@/components/layout/choix-identite";

export const metadata: Metadata = { title: "Connexion" };
export const dynamic = "force-dynamic";

export default async function PageConnexion() {
  if (!authentificationLocale()) redirect("/");

  const [utilisateurs, moi] = await Promise.all([
    listerOptionsUtilisateurs(),
    utilisateurCourant(),
  ]);

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Carte className="w-full max-w-lg">
        <div className="border-b border-bordure px-6 py-5">
          <p className="label-vectio mb-2 flex items-center gap-2">
            <KeyRound className="size-3.5" />
            Développement local
          </p>
          <h1 className="text-xl font-bold tracking-tight text-texte">
            Qui êtes-vous&nbsp;?
          </h1>
          <p className="mt-1.5 text-sm text-texte-doux">
            Choisissez la fiche sous laquelle travailler. C&apos;est elle qui décide de ce que
            vous voyez&nbsp;: son habilitation, son périmètre, ses affaires.
          </p>
        </div>

        <div className="px-6 py-5">
          <ChoixIdentite
            utilisateurs={utilisateurs}
            utilisateurCourantId={moi?.id ?? null}
          />
        </div>

        <div className="flex items-start gap-2.5 border-t border-bordure px-6 py-4 text-xs leading-relaxed text-texte-faible">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-attention" />
          <p>
            Ce n&apos;est pas une authentification&nbsp;: aucun mot de passe n&apos;est demandé,
            et rien n&apos;empêche de se déclarer comme un collègue. En ligne, c&apos;est
            Microsoft Entra ID qui prouve qui vous êtes, et cet écran n&apos;existe pas.
          </p>
        </div>
      </Carte>
    </div>
  );
}
