/**
 * =============================================================================
 *  Identité connectée
 * =============================================================================
 *  Remplace le menu « Vous êtes » dès que la connexion Microsoft est active :
 *  on ne choisit plus qui on est, on l'est. Le rôle est affiché parce qu'il
 *  explique ce que l'écran autorise ou refuse — un commercial qui ne peut pas
 *  modifier la fiche d'un collègue doit comprendre pourquoi.
 *
 *  Le lien de déconnexion est celui d'App Service (`/.auth/logout`), servi par
 *  la plate-forme et non par l'application.
 * =============================================================================
 */

import { LogOut, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { lireReferentiel, ROLES } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import type { UtilisateurCourant } from "@/lib/utilisateur-courant";

export function IdentiteConnectee({ utilisateur }: { utilisateur: UtilisateurCourant }) {
  const role = lireReferentiel(ROLES, utilisateur.role);

  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-texte-doux">
        <UserRound className="size-3" />
        Connecté
      </p>
      <p className="truncate text-sm font-medium" title={utilisateur.email}>
        {nomComplet(utilisateur.prenom, utilisateur.nom)}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <Badge ton={role.ton} petit title={role.aide}>
          {role.libelle}
        </Badge>
        <a
          href="/.auth/logout?post_logout_redirect_uri=/"
          className="inline-flex items-center gap-1 text-[11px] text-texte-faible transition-colors hover:text-texte"
        >
          <LogOut className="size-3" />
          Se déconnecter
        </a>
      </div>
    </div>
  );
}
