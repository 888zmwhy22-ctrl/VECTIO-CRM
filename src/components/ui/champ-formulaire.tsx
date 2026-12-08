/**
 * =============================================================================
 *  Champ de formulaire
 * =============================================================================
 *  Regroupe le libellé, le champ, l'aide et le message d'erreur dans un bloc
 *  cohérent, correctement relié pour les lecteurs d'écran (`aria-describedby`,
 *  `aria-invalid`).
 *
 *  Les composants de saisie sont passés en enfants plutôt qu'imposés : un champ
 *  peut ainsi contenir un `<input>`, une `<ListeChoix>` ou n'importe quoi d'autre.
 * =============================================================================
 */

import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { libelleDuChamp } from "@/lib/libelles-champs";
import { DefilerVersAlerte, DefilerVersErreur } from "@/components/ui/defiler-vers-erreur";

export function ChampFormulaire({
  id,
  libelle,
  obligatoire,
  aide,
  erreurs,
  children,
  className,
}: {
  id: string;
  libelle: string;
  obligatoire?: boolean;
  /** Précision affichée sous le champ, pour guider la saisie. */
  aide?: string;
  /** Messages d'erreur renvoyés par la validation serveur. */
  erreurs?: string[];
  children: ReactNode;
  className?: string;
}) {
  const enErreur = Boolean(erreurs?.length);
  const idAide = aide ? `${id}-aide` : undefined;
  const idErreur = enErreur ? `${id}-erreur` : undefined;

  return (
    <div className={cn("min-w-0", className)}>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-texte-doux"
      >
        {libelle}
        {obligatoire ? <span className="ml-0.5 text-danger">*</span> : null}
      </label>

      {/* `aria-describedby` et `aria-invalid` sont posés sur l'enfant via ce
          conteneur : on utilise la délégation d'attributs plutôt que de forcer
          chaque appelant à les répéter. */}
      {/* En erreur, le champ est entouré de rouge SANS dépendre de l'appelant
          (correctif du 08/12/2026) : avant, seul un enfant qui posait lui-même
          `aria-invalid` rougissait, et presque aucun ne le faisait. */}
      <div
        data-erreur={enErreur ? "" : undefined}
        className={cn(
          "[&>*]:aria-invalid:border-danger",
          enErreur && "rounded-lg [&>*]:border-danger [&>*]:ring-1 [&>*]:ring-danger",
        )}
      >
        {children}
        {enErreur ? <DefilerVersErreur cle={erreurs!.join("|")} /> : null}
      </div>

      {aide && !enErreur ? (
        <p id={idAide} className="mt-1.5 text-xs leading-relaxed text-texte-faible">
          {aide}
        </p>
      ) : null}

      {enErreur ? (
        <p
          id={idErreur}
          role="alert"
          className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-danger"
        >
          <AlertCircle className="mt-px size-3 shrink-0" />
          <span>{erreurs!.join(" ")}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Titre de section à l'intérieur d'un formulaire long. */
export function SectionFormulaire({
  titre,
  description,
  children,
}: {
  titre: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-bordure px-6 py-6 last:border-b-0">
      <div className="mb-5">
        <h3 className="text-sm font-semibold text-texte">{titre}</h3>
        {description ? (
          <p className="mt-1 text-xs text-texte-doux">{description}</p>
        ) : null}
      </div>
      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/**
 * Bandeau d'erreur en tête de formulaire.
 *
 * Il récapitule TOUS les messages de validation, y compris ceux qui portent sur
 * un champ caché ou situé hors de l'écran. Sans ce récapitulatif, une erreur sur
 * un champ invisible laisse l'utilisateur devant un « certains champs sont
 * invalides » sans aucun moyen de savoir lequel — exactement le genre de blocage
 * qui fait abandonner un outil.
 */
export function AlerteFormulaire({
  message,
  erreurs,
}: {
  message: string;
  erreurs?: Record<string, string[]>;
}) {
  const details = erreurs
    ? Object.entries(erreurs).flatMap(([champ, messages]) =>
        messages.map((texte) => ({ champ, texte })),
      )
    : [];

  return (
    <div
      role="alert"
      className="mx-6 mt-6 rounded-lg border border-danger/30 bg-danger-doux px-4 py-3 text-sm text-danger"
    >
      <p className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        {/* Le message nomme déjà les champs (`messageDeValidation`) ; quand
            le détail est listé dessous, le titre n'a pas à le répéter. */}
        <span>{details.length > 0 && message.startsWith("Certains champs sont invalides") ? "Certains champs sont invalides." : message}</span>
      </p>

      {details.length > 0 ? (
        <ul className="mt-2 ml-6.5 space-y-0.5">
          {details.map(({ champ, texte }, index) => (
            <li key={`${champ}-${index}`} className="text-xs">
              <span className="opacity-70">{libelleDuChamp(champ)} :</span>{" "}
              {texte}
            </li>
          ))}
        </ul>
      ) : null}
      <DefilerVersAlerte cle={`${message}|${details.map((d) => d.champ).join(",")}`} />
    </div>
  );
}
