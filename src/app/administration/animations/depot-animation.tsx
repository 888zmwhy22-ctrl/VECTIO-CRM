"use client";

/**
 * Créer une animation (lots G et I) : l'événement (parmi ceux qui n'en ont
 * pas encore), un titre, puis le fichier — avec un APERÇU avant d'enregistrer
 * (demande de Louis) : le fichier choisi s'affiche tel qu'il apparaîtra, avec
 * son poids, et rien ne part avant « Créer l'animation ».
 *
 * L'aperçu lit le fichier dans le navigateur (`URL.createObjectURL`) : il ne
 * va nulle part. Le contrôle qui fait foi est celui du serveur (taille,
 * format, signature — `verifierMediaAnimation`, règle 3).
 */

import { useActionState, useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix } from "@/components/ui/liste-choix";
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
      Créer l&apos;animation
    </Bouton>
  );
}

/** Le type d'un fichier choisi, d'après son extension (celle que le serveur contrôlera). */
function typeDuFichier(fichier: File): string | null {
  const point = fichier.name.lastIndexOf(".");
  return FORMATS_ANIMATION[point >= 0 ? fichier.name.slice(point).toLowerCase() : ""]?.mime ?? null;
}

export function NouvelleAnimation({ evenements }: { evenements: { valeur: string; libelle: string }[] }) {
  const [ouvert, setOuvert] = useState(false);
  if (evenements.length === 0) {
    return (
      <p className="text-sm text-texte-doux" data-nouvelle-animation-impossible>
        Chaque événement a déjà son animation : supprimez-en une pour la remplacer.
      </p>
    );
  }
  if (!ouvert) {
    return (
      <Bouton type="button" variante="principal" taille="lg" onClick={() => setOuvert(true)} data-nouvelle-animation>
        <Plus className="size-4" />
        Nouvelle animation
      </Bouton>
    );
  }
  return <FormulaireAnimation evenements={evenements} surFermer={() => setOuvert(false)} />;
}

function FormulaireAnimation({
  evenements,
  surFermer,
}: {
  evenements: { valeur: string; libelle: string }[];
  surFermer: () => void;
}) {
  const [etat, envoyer] = useActionState(deposer, null);
  const [evenement, setEvenement] = useState(evenements[0]?.valeur ?? "");
  const [titre, setTitre] = useState("");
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
    surFermer();
  }

  const type = fichier ? typeDuFichier(fichier) : null;
  const tropLourd = fichier ? fichier.size > TAILLE_MAX_ANIMATION : false;
  const erreurFichier = etat && !etat.succes ? (etat.erreurs?.fichier?.[0] ?? etat.message) : null;

  return (
    <form action={envoyer} className="space-y-3 rounded-xl border border-bordure bg-surface-haute p-5" data-depot-animation>
      <div className="grid gap-3 sm:grid-cols-2">
        <ChampFormulaire id="evenement-animation" libelle="Événement" erreurs={etat && !etat.succes ? etat.erreurs?.evenement : undefined}>
          <ListeChoix name="evenement" aria-label="Événement" options={evenements} valeur={evenement} surChangement={setEvenement} />
        </ChampFormulaire>
        <ChampFormulaire id="titre-animation" libelle="Titre" erreurs={etat && !etat.succes ? etat.erreurs?.titre : undefined}>
          <Champ id="titre-animation" name="titre" value={titre} maxLength={80} onChange={(e) => setTitre(e.target.value)} placeholder="Billet de 100" />
        </ChampFormulaire>
      </div>
      <ZoneDepot
        name="fichier"
        fichier={fichier}
        formats={FORMATS}
        surChoix={choisir}
        texte="Glisse l'image, le GIF ou la vidéo ici ou clique pour la choisir"
        aria-label="Fichier de l'animation"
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
        <Enregistrer pret={Boolean(evenement && titre.trim() && fichier && type && !tropLourd)} />
        <Bouton type="button" variante="fantome" taille="sm" onClick={surFermer}>
          Annuler
        </Bouton>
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

/** « Supprimer », avec confirmation : l'événement ne montre plus rien (l'animation est retirée, jamais effacée). */
export function BoutonSupprimer({ id, libelle }: { id: string; libelle: string }) {
  const [enCours, demarrer] = useTransition();
  const [confirmer, setConfirmer] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  if (!confirmer) {
    return (
      <Bouton type="button" variante="danger" taille="sm" onClick={() => setConfirmer(true)} data-supprimer-animation>
        <Trash2 className="size-3.5" />
        Supprimer
      </Bouton>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-confirmer-suppression>
      <span className="text-xs text-texte">Plus rien ne s&apos;affichera au {libelle}. Supprimer ?</span>
      <Bouton
        type="button"
        variante="danger"
        taille="sm"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const resultat = await retirer(id);
            setErreur(resultat.succes ? null : resultat.message);
            if (resultat.succes) setConfirmer(false);
          })
        }
      >
        {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
        Oui, supprimer
      </Bouton>
      <Bouton type="button" variante="fantome" taille="sm" onClick={() => setConfirmer(false)}>
        Non
      </Bouton>
      {erreur ? (
        <span role="alert" className="text-xs text-danger">
          {erreur}
        </span>
      ) : null}
    </span>
  );
}
