"use client";

/**
 * =============================================================================
 *  Cocher plusieurs contacts → « Ajouter à une liste » (audit « moins de
 *  clics », 10/12/2026)
 * =============================================================================
 *  Même mécanique que la sélection des comptes (`selection.tsx`) : un
 *  fournisseur client autour d'un tableau rendu par le SERVEUR, des feuilles
 *  client (la case, la barre). La sélection ne survit pas à un changement de
 *  page, et se vide après un ajout réussi.
 *
 *  Le service décide de tout (`ajouterContactsAListe`) : un contact opposé,
 *  chez un client ou suivi par un collègue est ÉCARTÉ, et le bilan le NOMME.
 * =============================================================================
 */

import { createContext, useCallback, useContext, useMemo, useState, useTransition, type ReactNode } from "react";
import { ArrowRightLeft, ListMinus, ListPlus, X } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ajouterContactsAListeEnMasse, sortirContactsDeListeEnMasse } from "@/app/listes/actions";
import { FILTRES_COMPOSITION_PAR_DEFAUT } from "@/lib/filtres-composition";
import type { EcarteDeComposition } from "@/lib/services/listes-selection";
import { BilanComposition, CasesComposition } from "@/app/prospection/composition-liste";

type Selection = {
  choisis: ReadonlySet<string>;
  basculer: (id: string) => void;
  tout: (ids: readonly string[], coche: boolean) => void;
  vider: () => void;
};

const ContexteSelection = createContext<Selection | null>(null);

function useSelection(): Selection {
  const valeur = useContext(ContexteSelection);
  if (!valeur) throw new Error("Composant de sélection utilisé hors de son fournisseur.");
  return valeur;
}

export function FournisseurSelectionContacts({ children }: { children: ReactNode }) {
  const [choisis, setChoisis] = useState<ReadonlySet<string>>(new Set());
  const basculer = useCallback((id: string) => {
    setChoisis((actuels) => {
      const suivants = new Set(actuels);
      if (suivants.has(id)) suivants.delete(id);
      else suivants.add(id);
      return suivants;
    });
  }, []);
  const tout = useCallback((ids: readonly string[], coche: boolean) => {
    setChoisis((actuels) => {
      const suivants = new Set(actuels);
      for (const id of ids) {
        if (coche) suivants.add(id);
        else suivants.delete(id);
      }
      return suivants;
    });
  }, []);
  const vider = useCallback(() => setChoisis(new Set()), []);
  const valeur = useMemo(() => ({ choisis, basculer, tout, vider }), [choisis, basculer, tout, vider]);
  return <ContexteSelection.Provider value={valeur}>{children}</ContexteSelection.Provider>;
}

/** La case d'une ligne. */
export function CaseContact({ id, nom }: { id: string; nom: string }) {
  const { choisis, basculer } = useSelection();
  return (
    <input
      type="checkbox"
      checked={choisis.has(id)}
      onChange={() => basculer(id)}
      aria-label={`Sélectionner ${nom}`}
      data-case-contact={id}
      className="size-4 accent-marque"
    />
  );
}

/** La case de l'en-tête : toute la page d'un coup. */
export function CaseToutLaPage({ ids }: { ids: readonly string[] }) {
  const { choisis, tout } = useSelection();
  const tousCoches = ids.length > 0 && ids.every((id) => choisis.has(id));
  return (
    <input
      type="checkbox"
      checked={tousCoches}
      onChange={() => tout(ids, !tousCoches)}
      aria-label="Sélectionner tous les contacts de la page"
      className="size-4 accent-marque"
    />
  );
}

type Bilan = { ajoutes: number; ecartes: EcarteDeComposition[] };

/** La barre collée en bas dès qu'un contact est coché. */
export function BarreSelectionContacts({ listes }: { listes: readonly { id: string; nom: string }[] }) {
  const { choisis, vider } = useSelection();
  const [listeId, setListeId] = useState("");
  const [enCours, demarrer] = useTransition();
  const [retour, setRetour] = useState<{ listeId: string; bilan: Bilan } | { erreur: string } | null>(null);
  // 18/12/2026 : les cases de la porte d'une liste, comme à la composition.
  const [filtres, setFiltres] = useState(FILTRES_COMPOSITION_PAR_DEFAUT);
  const nombre = choisis.size;

  function ajouter() {
    if (!listeId) return;
    const ids = [...choisis];
    demarrer(async () => {
      const resultat = await ajouterContactsAListeEnMasse(listeId, ids, filtres);
      if (!resultat.succes) {
        setRetour({ erreur: resultat.message });
        return;
      }
      setRetour({ listeId, bilan: resultat.bilan });
      vider();
    });
  }

  if (nombre === 0 && !retour) return null;

  return (
    // FIXÉE en bas de l'écran, pas « sticky » : la carte du tableau porte
    // `overflow-hidden`, qui rognerait la barre au bas de la liste.
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4" data-barre-selection-contacts="">
      <div className="pointer-events-auto flex max-w-3xl flex-col items-center gap-2">
        {retour ? (
          <div
            role={"erreur" in retour ? "alert" : "status"}
            className="flex max-w-full items-start gap-3 rounded-xl border border-bordure bg-surface-haute px-4 py-3 text-sm shadow-lg"
          >
            {"erreur" in retour ? (
              <p className="text-danger">{retour.erreur}</p>
            ) : (
              <div className="flex flex-col gap-1" data-bilan-ajout={retour.bilan.ajoutes}>
                <BilanComposition
                  liste={{ id: retour.listeId, nom: listes.find((l) => l.id === retour.listeId)?.nom ?? "la liste" }}
                  ajoutes={retour.bilan.ajoutes}
                  ecartes={retour.bilan.ecartes}
                  entete="Ajout terminé"
                />
              </div>
            )}
            <button type="button" onClick={() => setRetour(null)} aria-label="Fermer le compte rendu" className="rounded p-1 text-texte-faible hover:text-texte">
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}

        {nombre > 0 ? (
          <details className="rounded-xl border border-bordure bg-surface-haute px-3 py-2 text-xs shadow-lg" data-filtres-ajout-masse="">
            <summary className="cursor-pointer font-semibold text-texte-doux">Ce que la liste écarte</summary>
            <div className="mt-2">
              <CasesComposition filtres={filtres} changer={setFiltres} desactive={enCours} />
            </div>
          </details>
        ) : null}

        {nombre > 0 ? (
          <div className="flex flex-wrap items-center gap-3 rounded-full border border-bordure bg-surface-haute px-4 py-2 shadow-lg">
            <span className="text-xs font-medium text-texte">
              {nombre} contact{nombre > 1 ? "s" : ""} sélectionné{nombre > 1 ? "s" : ""}
            </span>
            <ListeChoix
              aria-label="Liste de destination"
              options={listes.map((liste) => ({ valeur: liste.id, libelle: liste.nom }))}
              valeur={listeId}
              surChangement={setListeId}
              placeholder="Choisir une liste…"
              messageVide="Aucune liste : créez-en une depuis « Nouvelle liste »."
              className="min-w-52"
            />
            <Bouton type="button" variante="principal" taille="sm" onClick={ajouter} disabled={!listeId || enCours}>
              <ListPlus className="size-3.5" />
              {enCours ? "Ajout…" : "Ajouter à la liste"}
            </Bouton>
            <button type="button" onClick={vider} aria-label="Vider la sélection" className="rounded p-1 text-texte-faible transition-colors hover:text-texte">
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

type BilanSortie = { traites: number; ecartes: { contactId: string; nom: string; raison: string }[] };

/**
 * DANS UNE LISTE (audit « moins de clics », ligne 13) : les contacts cochés
 * se RETIRENT, ou se DÉPLACENT vers une autre liste. Le service nomme ceux
 * qui restent (un opposé n'entre dans aucune liste) ; la page se rafraîchit.
 */
export function BarreSelectionDansListe({
  listeId,
  autresListes,
}: {
  listeId: string;
  autresListes: readonly { id: string; nom: string }[];
}) {
  const { choisis, vider } = useSelection();
  const [versId, setVersId] = useState("");
  const [enCours, demarrer] = useTransition();
  const [retour, setRetour] = useState<{ deplace: boolean; bilan: BilanSortie } | { erreur: string } | null>(null);
  const nombre = choisis.size;

  function sortir(vers: string | null) {
    const ids = [...choisis];
    demarrer(async () => {
      const resultat = await sortirContactsDeListeEnMasse(listeId, vers, ids);
      if (!resultat.succes) {
        setRetour({ erreur: resultat.message });
        return;
      }
      setRetour({ deplace: vers !== null, bilan: resultat.bilan });
      vider();
    });
  }

  if (nombre === 0 && !retour) return null;
  const s = (n: number) => (n > 1 ? "s" : "");

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4" data-barre-selection-liste="">
      <div className="pointer-events-auto flex max-w-3xl flex-col items-center gap-2">
        {retour ? (
          <div
            role={"erreur" in retour ? "alert" : "status"}
            className="flex max-w-full items-start gap-3 rounded-xl border border-bordure bg-surface-haute px-4 py-3 text-sm shadow-lg"
          >
            {"erreur" in retour ? (
              <p className="text-danger">{retour.erreur}</p>
            ) : (
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-texte" data-bilan-sortie={retour.bilan.traites}>
                  {retour.bilan.traites} contact{s(retour.bilan.traites)} {retour.deplace ? "déplacé" : "retiré"}
                  {s(retour.bilan.traites)}.
                </p>
                {retour.bilan.ecartes.length > 0 ? (
                  <ul className="list-disc pl-5 text-xs text-texte-doux" data-contacts-ecartes={retour.bilan.ecartes.length}>
                    {retour.bilan.ecartes.map((ecarte) => (
                      <li key={ecarte.contactId}>
                        <span className="font-semibold text-texte">{ecarte.nom}</span> reste dans la liste : {ecarte.raison}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
            <button type="button" onClick={() => setRetour(null)} aria-label="Fermer le compte rendu" className="rounded p-1 text-texte-faible hover:text-texte">
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}

        {nombre > 0 ? (
          <div className="flex flex-wrap items-center gap-3 rounded-full border border-bordure bg-surface-haute px-4 py-2 shadow-lg">
            <span className="text-xs font-medium text-texte">
              {nombre} contact{s(nombre)} sélectionné{s(nombre)}
            </span>
            <Bouton type="button" taille="sm" onClick={() => sortir(null)} disabled={enCours} data-retirer-selection="">
              <ListMinus className="size-3.5" />
              Retirer de la liste
            </Bouton>
            <ListeChoix
              aria-label="Liste d'arrivée"
              options={autresListes.map((liste) => ({ valeur: liste.id, libelle: liste.nom }))}
              valeur={versId}
              surChangement={setVersId}
              placeholder="Déplacer vers…"
              messageVide="Aucune autre liste que vous puissiez modifier."
              className="min-w-48"
            />
            <Bouton type="button" variante="principal" taille="sm" onClick={() => sortir(versId)} disabled={!versId || enCours}>
              <ArrowRightLeft className="size-3.5" />
              {enCours ? "En cours…" : "Déplacer"}
            </Bouton>
            <button type="button" onClick={vider} aria-label="Vider la sélection" className="rounded p-1 text-texte-faible transition-colors hover:text-texte">
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
