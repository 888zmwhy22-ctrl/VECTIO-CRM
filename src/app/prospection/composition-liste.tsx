"use client";

/**
 * Composer une liste (décision de Louis du 18/12/2026) : le CRM ne refuse rien
 * tout seul. Les CASES disent ce qu'on écarte — seule la réservation d'un
 * collègue est cochée par défaut —, et le BILAN nomme chaque écarté avec sa
 * raison. Un contact écarté par une case entre d'un clic (« Ajouter quand
 * même ») ; l'opposition au démarchage, elle, ne se décoche jamais. C'est le
 * service qui décide, jamais l'écran.
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import { Handshake, Loader2, ShieldAlert } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { CASES_COMPOSITION, type FiltresComposition } from "@/lib/filtres-composition";
import type { EcarteDeComposition } from "@/lib/services/listes-selection";
import { ajouterEcartesALaListe } from "./actions";

/** Les cases de la composition, et les deux lignes fixes : l'opposition et les déjà rencontrés (21/12/2026). */
export function CasesComposition({
  filtres,
  changer,
  desactive,
}: {
  filtres: FiltresComposition;
  changer: (filtres: FiltresComposition) => void;
  desactive?: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5 rounded-lg border border-bordure bg-surface-basse px-3 py-2" data-cases-composition="">
      <legend className="px-1 text-xs font-semibold text-texte-doux">Ce que la liste écarte</legend>
      <p className="flex items-center gap-2 text-xs text-texte-doux" data-opposition-toujours="">
        <ShieldAlert aria-hidden className="size-4 shrink-0" />
        Les contacts opposés au démarchage sont toujours exclus (RGPD).
      </p>
      <p className="flex items-center gap-2 text-xs text-texte-doux" data-deja-rencontres-toujours="">
        <Handshake aria-hidden className="size-4 shrink-0" />
        Déjà rencontrés — toujours exclus (ils se relancent depuis la liste « Déjà rencontré »).
      </p>
      {CASES_COMPOSITION.map(({ cle, libelle }) => (
        <label key={cle} className="flex items-center gap-2 text-xs text-texte">
          <input
            type="checkbox"
            className="size-4"
            name={cle}
            checked={filtres[cle]}
            disabled={desactive}
            onChange={(evenement) => changer({ ...filtres, [cle]: evenement.target.checked })}
          />
          {libelle}
        </label>
      ))}
      <p className="text-xs text-texte-faible">Rien de coché : tous les contacts entrent, sauf les opposés et les déjà rencontrés.</p>
    </fieldset>
  );
}

/** Le bilan : combien sont entrés, chaque écarté nommé, et « Ajouter quand même » pour ceux qu'une case a écartés. */
export function BilanComposition({
  liste,
  ajoutes,
  ecartes,
  entete,
  dejaPresents,
}: {
  liste: { id: string; nom: string };
  ajoutes: number;
  ecartes: EcarteDeComposition[];
  entete: string;
  /** Une liste existante : ceux qui y étaient déjà, comptés à part. */
  dejaPresents?: number;
}) {
  const [restants, setRestants] = useState(ecartes);
  const [ajoutesEnPlus, setAjoutesEnPlus] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const inclusibles = restants.filter((ecarte) => ecarte.filtre !== null);
  const inclure = (ids: string[]) =>
    demarrer(async () => {
      const reponse = await ajouterEcartesALaListe(liste.id, ids);
      if (!reponse.succes) {
        setMessage(reponse.message);
        return;
      }
      setMessage(null);
      setAjoutesEnPlus((n) => n + reponse.bilan.ajoutes);
      const toujoursDehors = new Map(reponse.bilan.ecartes.map((e) => [e.contactId, e]));
      setRestants((avant) =>
        avant.flatMap((e) => (!ids.includes(e.contactId) ? [e] : toujoursDehors.has(e.contactId) ? [toujoursDehors.get(e.contactId) as EcarteDeComposition] : [])),
      );
    });

  return (
    <div role="status" className="space-y-2 text-sm text-texte-doux" data-bilan-composition={ajoutes + ajoutesEnPlus}>
      <p>
        {entete}
        {" · "}
        <strong className="text-texte">{ajoutes + ajoutesEnPlus}</strong> contact(s) ajouté(s) à{" "}
        <Link href={`/listes/${liste.id}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
          « {liste.nom} »
        </Link>
        {dejaPresents !== undefined ? ` · ${dejaPresents} déjà présent(s)` : null}
        {restants.length > 0 ? ` · ${restants.length} écarté(s) :` : "."}
      </p>
      {restants.length > 0 ? (
        <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-bordure bg-surface-basse px-4 py-3">
          {restants.slice(0, 50).map((ecarte) => (
            <li key={ecarte.contactId} className="flex flex-wrap items-center gap-x-2 text-xs leading-relaxed" data-ecarte-composition={ecarte.filtre ?? "dur"}>
              <span>
                <span className="font-semibold text-texte">{ecarte.nom}</span> — {ecarte.raison}
              </span>
              {ecarte.filtre ? (
                <button
                  type="button"
                  className="font-semibold text-marque-texte hover:text-marque-texte-fort disabled:opacity-60"
                  disabled={enCours}
                  onClick={() => inclure([ecarte.contactId])}
                  data-inclure-ecarte={ecarte.contactId}
                >
                  Ajouter quand même
                </button>
              ) : null}
            </li>
          ))}
          {restants.length > 50 ? <li className="text-xs text-texte-faible">… et {restants.length - 50} autre(s).</li> : null}
        </ul>
      ) : null}
      {inclusibles.length > 1 ? (
        <Bouton type="button" variante="secondaire" taille="sm" disabled={enCours} aria-busy={enCours} onClick={() => inclure(inclusibles.map((e) => e.contactId))}>
          {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          {`Ajouter quand même les ${inclusibles.length} écartés par un filtre`}
        </Bouton>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
