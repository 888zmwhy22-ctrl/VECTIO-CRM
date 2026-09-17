/**
 * =============================================================================
 *  Marque VECTIO
 * =============================================================================
 *  Ce composant n'invente rien : il affiche le LOGO OFFICIEL, découpé depuis le
 *  fichier fourni par la direction et conservé dans `ressources-marque/`.
 *
 *  Les trois visuels servis ici sont produits par `npm run marque` :
 *    · /marque/empreinte-mistral.png     l'empreinte bleue
 *    · /marque/empreinte-consulting.png  la même, virée au vert de la charte
 *    · /marque/mot-vectio.png            le mot « VECTIO »
 *
 *  Pour mettre le logo à jour : remplacer le fichier source, relancer
 *  `npm run marque`. Rien d'autre à toucher.
 *
 *  POURQUOI DES IMAGES PLUTÔT QU'UN TRACÉ SVG
 *  Une reconstitution vectorielle, aussi soignée soit-elle, reste une
 *  approximation : les proportions des capsules diagonales et l'ouverture de
 *  l'empreinte ne se devinent pas. Le fichier officiel est exact par
 *  construction. Le jour où le SVG d'origine sera disponible, il prendra sa
 *  place ici et apportera en prime une netteté parfaite à toute taille.
 * =============================================================================
 */

import Image from "next/image";
import { cn } from "@/lib/utils";
import { infosEntite, type Entite } from "@/lib/entite";

/** Dimensions réelles des fichiers produits, pour éviter tout décalage de mise en page. */
const EMPREINTE = { largeur: 872, hauteur: 798 };
const MOT = { largeur: 902, hauteur: 144 };

const FICHIER_EMPREINTE: Record<Entite, string> = {
  mistral: "/marque/empreinte-mistral.png",
  consulting: "/marque/empreinte-consulting.png",
};

/** Le symbole seul (l'empreinte), aux couleurs de l'entité active. */
export function MarqueVectio({
  entite,
  className,
}: {
  entite: Entite;
  className?: string;
}) {
  return (
    <Image
      src={FICHIER_EMPREINTE[entite]}
      alt=""
      aria-hidden="true"
      width={EMPREINTE.largeur}
      height={EMPREINTE.hauteur}
      // Le logo appartient au premier écran : il ne doit pas surgir après coup.
      priority
      className={cn("h-10 w-auto", className)}
    />
  );
}

/** Le symbole, le mot-symbole et la baseline de l'entité active. */
export function LogoVectio({
  entite,
  className,
  avecBaseline = true,
}: {
  entite: Entite;
  className?: string;
  avecBaseline?: boolean;
}) {
  const infos = infosEntite(entite);

  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <MarqueVectio entite={entite} className="h-10 w-auto shrink-0" />

      <span className="flex min-w-0 flex-col">
        {/* Le mot-symbole est produit en blanc : il se pose tel quel sur le fond
            sombre de l'application, sans retouche ni filtre CSS. */}
        <Image
          src="/marque/mot-vectio.png"
          alt="VECTIO"
          width={MOT.largeur}
          height={MOT.hauteur}
          priority
          className="h-[15px] w-auto"
        />
        {avecBaseline ? (
          <span className="mt-1.5 text-[9px] leading-none font-bold tracking-[0.3em] text-marque-300">
            {infos.baseline}
          </span>
        ) : null}
      </span>
    </span>
  );
}
