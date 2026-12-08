"use client";

/**
 * Déposer l'animation d'un événement (lot G) — avec un APERÇU avant
 * d'enregistrer (demande de Louis) : le fichier choisi s'affiche tel qu'il
 * apparaîtra, avec son poids, et rien ne part avant « Enregistrer ».
 *
 * L'aperçu lit le fichier dans le navigateur (`URL.createObjectURL`) : il ne
 * va nulle part. Le contrôle qui fait foi est celui du serveur (taille,
 * format, signature — `verifierMediaAnimation`, règle 3).
 */

import { useActionState, useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, Trash2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { MediaAnimation } from "@/components/layout/media-animation";
import { ACCEPTE_ANIMATION, formaterPoids, FORMATS_ANIMATION, TAILLE_MAX_ANIMATION, typeAnime } from "@/lib/animations";
import { deposer, retirer } from "@/app/administration/animations/actions";

const FORMATS = { accept: ACCEPTE_ANIMATION, libelle: `PNG, JPEG, GIF, WebP ou MP4 · ${formaterPoids(TAILLE_MAX_ANIMATION)} au plus` };

function Enregistrer({ pret }: { pret: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" disabled={!pret || pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      Enregistrer l&apos;animation
    </Bouton>
  );
}

/** Le type d'un fichier choisi, d'après son extension (celle que le serveur contrôlera). */
function typeDuFichier(fichier: File): string | null {
  const point = fichier.name.lastIndexOf(".");
  return FORMATS_ANIMATION[point >= 0 ? fichier.name.slice(point).toLowerCase() : ""]?.mime ?? null;
}

export function DepotAnimation({ evenement, libelle }: { evenement: string; libelle: string }) {
  const [etat, envoyer] = useActionState(deposer.bind(null, evenement), null);
  // Le fichier et l'adresse de son aperçu naissent ENSEMBLE, au choix : rien
  // n'est recalculé dans un effet.
  const [choix, setChoix] = useState<{ fichier: File; apercu: string } | null>(null);
  const fichier = choix?.fichier ?? null;
  const apercu = choix?.apercu ?? null;
  const choisir = (nouveau: File | null) =>
    setChoix(nouveau ? { fichier: nouveau, apercu: URL.createObjectURL(nouveau) } : null);

  // L'adresse d'un aperçu abandonné est rendue au navigateur.
  useEffect(() => (apercu ? () => URL.revokeObjectURL(apercu) : undefined), [apercu]);

  // Un enregistrement réussi vide la zone : la carte montre déjà l'animation active.
  const [dernierSucces, setDernierSucces] = useState<typeof etat>(null);
  if (etat?.succes && etat !== dernierSucces) {
    setDernierSucces(etat);
    setChoix(null);
  }

  const type = fichier ? typeDuFichier(fichier) : null;
  const tropLourd = fichier ? fichier.size > TAILLE_MAX_ANIMATION : false;
  const erreurFichier = etat && !etat.succes ? (etat.erreurs?.fichier?.[0] ?? etat.message) : null;

  return (
    <form action={envoyer} className="space-y-3" data-depot-animation={evenement}>
      <ZoneDepot
        name="fichier"
        fichier={fichier}
        formats={FORMATS}
        surChoix={choisir}
        texte={`Glisse l'animation du ${libelle} ici ou clique pour la choisir`}
        aria-label={`Animation : ${libelle}`}
      />
      {fichier ? (
        <div className="rounded-lg border border-bordure bg-surface-basse p-3" data-apercu-animation>
          <p className="mb-2 text-xs font-semibold text-texte-doux">
            Aperçu — {fichier.name} · <span data-poids-animation>{formaterPoids(fichier.size)}</span>
          </p>
          {tropLourd ? (
            <p role="alert" className="text-xs text-danger">
              Ce fichier pèse {formaterPoids(fichier.size)} : une animation ne dépasse pas {formaterPoids(TAILLE_MAX_ANIMATION)}.
            </p>
          ) : !type ? (
            <p role="alert" className="text-xs text-danger">Format non accepté : PNG, JPEG, GIF, WebP ou MP4.</p>
          ) : apercu ? (
            <>
              <MediaAnimation src={apercu} typeMime={type} className="max-h-48" />
              {typeAnime(type) ? (
                <p className="mt-2 text-xs text-texte-faible">
                  Ce média bouge : il ne s&apos;affiche pas pour qui a demandé moins d&apos;animations.
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Enregistrer pret={Boolean(fichier && type && !tropLourd)} />
        {fichier ? (
          <Bouton type="button" variante="fantome" taille="sm" onClick={() => choisir(null)}>
            Annuler
          </Bouton>
        ) : null}
        {etat?.succes ? (
          <p role="status" className="text-xs text-succes">
            {etat.message}
          </p>
        ) : erreurFichier ? (
          <p role="alert" className="text-xs text-danger">
            {erreurFichier}
          </p>
        ) : null}
      </div>
    </form>
  );
}

export function BoutonRetirer({ id }: { id: string }) {
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Bouton
        type="button"
        variante="danger"
        taille="sm"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const resultat = await retirer(id);
            setErreur(resultat.succes ? null : resultat.message);
          })
        }
      >
        {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
        Retirer
      </Bouton>
      {erreur ? (
        <span role="alert" className="text-xs text-danger">
          {erreur}
        </span>
      ) : null}
    </span>
  );
}
