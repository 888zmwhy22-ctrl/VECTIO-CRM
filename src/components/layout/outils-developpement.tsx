/**
 * =============================================================================
 *  Outils de développement — la rubrique discrète de « Mon profil »
 * =============================================================================
 *  LE MENU « VOUS ÊTES » A QUITTÉ LA NAVIGATION (lot 9a). Il y occupait la
 *  place de l'identité, et disait au quotidien quelque chose de faux : que
 *  l'on CHOISIT qui l'on est. Depuis le lot 8, l'accès se donne sur
 *  invitation, et c'est Entra ID qui prouve l'identité.
 *
 *  L'outil reste utile — ouvrir le CRM comme un recruteur, vérifier qu'un
 *  écran se tait pour un alternant — mais il redevient ce qu'il est : un
 *  outil, rangé à part, et doublement fermé.
 *
 *    - EN LIGNE, IL N'EXISTE PAS. L'action serveur refuse de s'exécuter dès
 *      que la connexion Microsoft est active (`authentificationLocale`), et
 *      rien ici n'est même rendu.
 *    - EN LOCAL, IL EST RÉSERVÉ à qui porte tout le catalogue de permissions.
 *      Le service le revérifie (règle 15) : cacher la rubrique ne protège
 *      rien, une action de formulaire est une simple requête POST.
 *
 *  Pour voir ce que voit un collègue SANS devenir lui, il y a le mode « voir
 *  comme » (lot 8) : en lecture seule, avec un bandeau, et consigné.
 * =============================================================================
 */

import { FlaskConical } from "lucide-react";
import { ChoixIdentite } from "@/components/layout/choix-identite";
import type { OptionSimple } from "@/lib/options-formulaire";

export function OutilsDeveloppement({
  utilisateurs,
  utilisateurCourantId,
}: {
  utilisateurs: OptionSimple[];
  utilisateurCourantId: string | null;
}) {
  return (
    <div className="border-t border-bordure bg-surface-basse/60 px-4 py-3.5">
      <p className="label-vectio mb-2 flex items-center gap-1.5">
        <FlaskConical className="size-3" />
        Outils de développement
      </p>
      <ChoixIdentite
        utilisateurs={utilisateurs}
        utilisateurCourantId={utilisateurCourantId}
        libelleBouton="Endosser"
      />
      <p className="mt-2 text-[10px] leading-relaxed text-texte-faible">
        Travailler sous une autre fiche, en local uniquement. Pour voir ce que voit un collègue
        sans écrire sous son nom, utilisez « Voir comme ».
      </p>
    </div>
  );
}
