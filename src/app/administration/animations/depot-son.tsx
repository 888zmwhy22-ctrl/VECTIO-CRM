"use client";

/**
 * Le son d'un événement (lot K) : un MP3 de cinq secondes au plus, écouté
 * AVANT d'enregistrer. La durée affichée ici n'est qu'une aide : celle qui
 * fait foi est mesurée par le serveur sur les trames du fichier
 * (`verifierSonAnimation`, règle 3). Le son reste coupé pour chacun tant
 * qu'il ne l'a pas allumé dans « Mon profil » (open space).
 */

import { useActionState, useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, Trash2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { ACCEPTE_SON, TAILLE_MAX_SON } from "@/lib/sons";
import { formaterPoids } from "@/lib/animations";
import { deposerSonAction, retirerSonAction } from "@/app/administration/animations/actions";

const FORMATS = { accept: ACCEPTE_SON, libelle: `MP3 · 5 secondes et ${formaterPoids(TAILLE_MAX_SON)} au plus` };

function Enregistrer({ pret }: { pret: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="secondaire" disabled={!pret || pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      Enregistrer le son
    </Bouton>
  );
}

export function NouveauSon({ evenements }: { evenements: { valeur: string; libelle: string }[] }) {
  const [etat, envoyer] = useActionState(deposerSonAction, null);
  const [evenement, setEvenement] = useState(evenements[0]?.valeur ?? "");
  const [choix, setChoix] = useState<{ fichier: File; apercu: string } | null>(null);
  const choisir = (nouveau: File | null) => setChoix(nouveau ? { fichier: nouveau, apercu: URL.createObjectURL(nouveau) } : null);
  const apercu = choix?.apercu ?? null;
  useEffect(() => (apercu ? () => URL.revokeObjectURL(apercu) : undefined), [apercu]);

  const [dernierSucces, setDernierSucces] = useState<typeof etat>(null);
  if (etat?.succes && etat !== dernierSucces) {
    setDernierSucces(etat);
    setChoix(null);
  }

  if (evenements.length === 0) {
    return (
      <p className="text-sm text-texte-doux" data-nouveau-son-impossible>
        Chaque événement a déjà son son : supprimez-en un pour le remplacer.
      </p>
    );
  }

  const fichier = choix?.fichier ?? null;
  const tropLourd = fichier ? fichier.size > TAILLE_MAX_SON : false;
  const erreurFichier = etat && !etat.succes ? (etat.erreurs?.fichier?.[0] ?? etat.message) : null;

  return (
    <form action={envoyer} className="space-y-3" data-depot-son>
      <ChampFormulaire id="evenement-son" libelle="Événement" erreurs={etat && !etat.succes ? etat.erreurs?.evenement : undefined}>
        <ListeChoix name="evenement" aria-label="Événement du son" options={evenements} valeur={evenement} surChangement={setEvenement} />
      </ChampFormulaire>
      <ZoneDepot name="fichier" fichier={fichier} formats={FORMATS} surChoix={choisir} texte="Glisse le MP3 ici ou clique pour le choisir" aria-label="Fichier du son" />
      {fichier && apercu ? (
        <div className="space-y-2 rounded-lg border border-bordure bg-surface-basse p-3" data-apercu-son>
          <p className="text-xs font-semibold text-texte-doux">
            Écouter avant d&apos;enregistrer — {fichier.name} · {formaterPoids(fichier.size)}
          </p>
          {tropLourd ? (
            <p role="alert" className="text-xs text-danger">
              Ce fichier pèse {formaterPoids(fichier.size)} : un son ne dépasse pas {formaterPoids(TAILLE_MAX_SON)}.
            </p>
          ) : (
            <audio controls src={apercu} className="w-full" />
          )}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Enregistrer pret={Boolean(evenement && fichier && !tropLourd)} />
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

export function BoutonSupprimerSon({ id, libelle }: { id: string; libelle: string }) {
  const [enCours, demarrer] = useTransition();
  const [confirmer, setConfirmer] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  if (!confirmer) {
    return (
      <Bouton type="button" variante="danger" taille="sm" onClick={() => setConfirmer(true)} data-supprimer-son>
        <Trash2 className="size-3.5" />
        Supprimer
      </Bouton>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-xs text-texte">Plus aucun son au {libelle}. Supprimer ?</span>
      <Bouton
        type="button"
        variante="danger"
        taille="sm"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const resultat = await retirerSonAction(id);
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
