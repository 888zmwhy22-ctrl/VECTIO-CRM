"use client";

/**
 * =============================================================================
 *  Mes préférences
 * =============================================================================
 *  Quatre réglages, et aucun n'ouvre de droit — c'est pourquoi ils sont ici et
 *  non à l'administration : chacun règle les siens, sans demander à personne.
 * =============================================================================
 */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ACCUEILS } from "@/lib/permissions";
import { TAILLES_TEXTE, THEMES } from "@/lib/referentiels";
import { enregistrerPreferences } from "@/app/mon-profil/actions";

export function PreferencesProfil({
  accueil,
  accueilDeLHabilitation,
  animationsReduites,
  sonAnimations,
  tailleTexte,
  theme,
}: {
  /** Vide : on suit l'habilitation. */
  accueil: string | null;
  /** Le libellé de ce que fait le réglage « aucun » : on le dit, plutôt que
   *  de laisser deviner où l'on atterrira. */
  accueilDeLHabilitation: string;
  animationsReduites: boolean;
  /** Lot K : le son des célébrations, coupé par défaut. */
  sonAnimations: boolean;
  /** Lot 10h : « normale » ou « grande ». */
  tailleTexte: string;
  /** Lot 11a : « clair », « sombre » ou « systeme ». */
  theme: string;
}) {
  const [resultat, agir] = useActionState(enregistrerPreferences, null);

  return (
    <form action={agir} className="space-y-5 px-6 py-5">
      <ChampFormulaire
        id="accueil"
        libelle="Ma page d'accueil"
        aide={`L'écran qui s'ouvre quand on clique « Accueil ». Sans choix, c'est celui de votre habilitation : ${accueilDeLHabilitation}.`}
        erreurs={resultat?.succes === false ? resultat.erreurs?.accueil : undefined}
      >
        <ListeChoix
          id="accueil"
          name="accueil"
          options={ACCUEILS}
          valeurInitiale={accueil ?? ""}
          libelleVide={`Selon mon habilitation (${accueilDeLHabilitation})`}
        />
      </ChampFormulaire>

      <ChampFormulaire
        id="theme"
        libelle="Thème"
        aide="« Comme mon ordinateur » suit le réglage clair ou sombre de votre système, et le suit encore s'il change dans la journée."
        erreurs={resultat?.succes === false ? resultat.erreurs?.theme : undefined}
      >
        <ListeChoix id="theme" name="theme" options={THEMES} valeurInitiale={theme} />
      </ChampFormulaire>

      <ChampFormulaire
        id="tailleTexte"
        libelle="Taille du texte"
        aide="« Grande » agrandit tout le CRM d'un cran : textes, chiffres et espacements, sur chaque écran."
        erreurs={resultat?.succes === false ? resultat.erreurs?.tailleTexte : undefined}
      >
        <ListeChoix id="tailleTexte" name="tailleTexte" options={TAILLES_TEXTE} valeurInitiale={tailleTexte} />
      </ChampFormulaire>

      {/* Une case à cocher, et non une liste : c'est oui ou non. Le libellé
          porte la case pour que le texte entier soit cliquable — une cible de
          16 pixels se manque au pouce. */}
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-bordure bg-surface-basse p-4 transition-colors hover:border-bordure-forte">
        <input
          type="checkbox"
          name="animationsReduites"
          defaultChecked={animationsReduites}
          className="mt-0.5 size-4 shrink-0 accent-marque"
        />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-texte">Réduire les animations</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-texte-doux">
            Coupe les apparitions et les transitions dans toute l&apos;application. Si votre
            système demande déjà moins d&apos;animations, c&apos;est respecté sans rien cocher
            ici.
          </span>
        </span>
      </label>

      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-bordure bg-surface-basse p-4 transition-colors hover:border-bordure-forte">
        <input
          type="checkbox"
          name="sonAnimations"
          data-preference-son
          defaultChecked={sonAnimations}
          className="mt-0.5 size-4 shrink-0 accent-marque"
        />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-texte">Jouer le son des célébrations</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-texte-doux">
            Un R+, une ouverture de compte… peuvent avoir un son court, choisi dans l&apos;administration.
            Coupé par défaut, pour l&apos;open space : cochez pour l&apos;entendre, décochez pour le couper.
          </span>
        </span>
      </label>

      {resultat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {resultat.message}
        </p>
      ) : null}
      {resultat?.succes ? (
        <p className="flex items-center gap-1.5 text-xs text-succes">
          <Check className="size-3.5" />
          Préférences enregistrées.
        </p>
      ) : null}

      <BoutonEnregistrer />
    </form>
  );
}

function BoutonEnregistrer() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {pending ? "Enregistrement…" : "Enregistrer mes préférences"}
    </Bouton>
  );
}
