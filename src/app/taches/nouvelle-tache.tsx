"use client";

/**
 * =============================================================================
 *  Poser une tâche depuis « À faire »
 * =============================================================================
 *  CE QUE CET ÉCRAN RÉPARE. « À faire » était une liste qu'on lisait et qu'on
 *  cochait, mais où l'on ne pouvait rien ajouter : les tâches n'y arrivaient
 *  que par les alertes de fin de mission, par la « prochaine action » d'un
 *  échange, ou par l'API. L'action serveur `creerTache` existait depuis le
 *  lot 2 sans aucun appelant — quatrième capacité de service sans porte.
 *
 *  POURQUOI SI PEU DE CHAMPS. Une tâche notée en passant doit coûter moins
 *  qu'un pense-bête sur un papier, sans quoi elle finira sur le papier. Le
 *  rattachement à un compte ou à un contact n'y est donc pas : une relance
 *  qui concerne quelqu'un se programme depuis sa fiche, en consignant
 *  l'échange qui la motive — et elle naît alors dans la MÊME transaction que
 *  cet échange, ce qu'un formulaire séparé ne saurait pas faire.
 *
 *  L'ASSIGNATION NON PLUS : une tâche posée ici est la vôtre. C'est le
 *  service qui le décide (`assigneAId ?? contexte.utilisateurId`), pas cet
 *  écran — déléguer se fait dans l'équipe, pas dans un champ.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, Plus } from "lucide-react";
import { Bouton, Champ, Selecteur, ZoneTexte } from "@/components/ui/primitives";
import { ChampFormulaire, AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { PRIORITE_PAR_DEFAUT, PRIORITES } from "@/lib/referentiels";
import { creerTache } from "@/app/activites/actions";

/**
 * Demain 9 h, au format d'un `<input type="datetime-local">`.
 *
 * POURQUOI PAS AUJOURD'HUI : une tâche proposée pour l'instant même
 * s'afficherait « en retard » à la minute où on l'enregistre, dans la carte
 * rouge, juste sous le formulaire qui vient de la créer. Et `toISOString()`
 * donnerait l'heure de Greenwich : on décale d'abord du fuseau local, comme
 * le fait la prochaine action d'un échange.
 */
function demainMatinPourChamp(): string {
  const cible = new Date();
  cible.setDate(cible.getDate() + 1);
  cible.setHours(9, 0, 0, 0);
  const local = new Date(cible.getTime() - cible.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function NouvelleTache() {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [etat, envoyer] = useActionState(creerTache, null);
  const [enAttente, demarrerTransition] = useTransition();

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const dejaTraitee = useRef<string | null>(null);

  useEffect(() => {
    if (!etat?.succes || !etat.id || dejaTraitee.current === etat.id) return;
    dejaTraitee.current = etat.id;

    demarrerTransition(() => {
      router.refresh();
      setOuvert(false);
    });
  }, [etat, router]);

  if (!ouvert) {
    return (
      <div className="flex justify-end">
        <Bouton type="button" variante="principal" onClick={() => setOuvert(true)}>
          <Plus className="size-4" />
          Nouvelle tâche
        </Bouton>
      </div>
    );
  }

  return (
    <form action={envoyer} className="rounded-xl border border-bordure bg-surface">
      {etat?.succes === false ? (
        <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} />
      ) : null}

      <div className="grid gap-x-4 gap-y-3.5 p-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <ChampFormulaire id="titre" libelle="À faire quoi" obligatoire erreurs={erreurs?.titre}>
            <Champ
              id="titre"
              name="titre"
              required
              autoFocus
              maxLength={200}
              placeholder="Rappeler Sarah Benali au sujet du renouvellement"
              aria-invalid={Boolean(erreurs?.titre)}
            />
          </ChampFormulaire>
        </div>

        <ChampFormulaire
          id="echeanceLe"
          libelle="Pour quand"
          obligatoire
          erreurs={erreurs?.echeanceLe}
        >
          <Champ
            id="echeanceLe"
            name="echeanceLe"
            // `datetime-local`, comme la prochaine action d'un échange : une
            // date nue serait relue à l'heure de Greenwich et la tâche
            // s'afficherait due à 1 h du matin.
            type="datetime-local"
            required
            defaultValue={demainMatinPourChamp()}
            aria-invalid={Boolean(erreurs?.echeanceLe)}
          />
        </ChampFormulaire>

        <ChampFormulaire id="priorite" libelle="Priorité" erreurs={erreurs?.priorite}>
          <Selecteur id="priorite" name="priorite" defaultValue={PRIORITE_PAR_DEFAUT}>
            {PRIORITES.map((entree) => (
              <option key={entree.valeur} value={entree.valeur}>
                {entree.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>

        <div className="sm:col-span-2">
          <ChampFormulaire id="description" libelle="Précision" erreurs={erreurs?.description}>
            <ZoneTexte id="description" name="description" rows={2} />
          </ChampFormulaire>
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-bordure px-5 py-3">
        <Bouton type="button" onClick={() => setOuvert(false)} disabled={enAttente}>
          Annuler
        </Bouton>
        <BoutonEnregistrer enAttente={enAttente} />
      </div>
    </form>
  );
}

/**
 * `useFormStatus` ne connaît l'envoi en cours que depuis un ENFANT du
 * formulaire : d'où ce petit composant, plutôt qu'un état de plus.
 */
function BoutonEnregistrer({ enAttente }: { enAttente: boolean }) {
  const { pending } = useFormStatus();
  const occupe = pending || enAttente;

  return (
    <Bouton type="submit" variante="principal" disabled={occupe}>
      {occupe ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
      Enregistrer
    </Bouton>
  );
}
