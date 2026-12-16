"use client";

/**
 * Le formulaire de « Répartir » : les critères (recherche, société, statuts),
 * les BM, le mode (parts égales ou un nombre par BM), l'option de
 * redistribuer ceux déjà en liste — puis l'APERÇU, et seulement ensuite
 * « Répartir ». L'exécution refait le calcul côté serveur : ce qui s'écrit
 * est ce que l'aperçu a montré, sur les données du moment.
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { apercuRepartition, executerRepartition } from "@/app/listes/actions";
import type { ApercuRepartition, BilanRepartition } from "@/lib/services/repartition";

type Option = { valeur: string; libelle: string };
type Bm = { id: string; libelle: string };

const CHAMP = "w-full rounded-lg border border-bordure bg-surface px-3 py-2 text-sm";

export function FormulaireRepartition({
  recherche: rechercheInitiale,
  societe: societeInitiale,
  societes,
  statuts,
  statutsInitiaux,
  bmsProposes,
  tousLesBm,
}: {
  recherche: string;
  societe: string;
  societes: Option[];
  statuts: Option[];
  statutsInitiaux: string[];
  bmsProposes: Bm[];
  tousLesBm: Bm[];
}) {
  const moisEnCours = new Date().toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const [nom, setNom] = useState(`Prospection ${moisEnCours}`);
  const [recherche, setRecherche] = useState(rechercheInitiale);
  const [societe, setSociete] = useState(societeInitiale);
  const [choixStatuts, setChoixStatuts] = useState<string[]>(statutsInitiaux);
  const [bmIds, setBmIds] = useState<string[]>(bmsProposes.map((bm) => bm.id));
  const [mode, setMode] = useState<"EGAL" | "NOMBRE">("EGAL");
  const [parBm, setParBm] = useState<Record<string, string>>({});
  const [redistribuer, setRedistribuer] = useState(false);
  const [apercu, setApercu] = useState<ApercuRepartition | null>(null);
  const [bilan, setBilan] = useState<BilanRepartition | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const libelleDe = new Map(tousLesBm.map((bm) => [bm.id, bm.libelle]));
  const entree = () => ({
    nom,
    requete: new URLSearchParams({ societe, ...(recherche ? { q: recherche } : {}) }).toString(),
    statuts: choixStatuts,
    bmIds,
    mode,
    parBm: Object.fromEntries(Object.entries(parBm).filter(([id, n]) => bmIds.includes(id) && n !== "").map(([id, n]) => [id, Number(n)])),
    redistribuer,
  });
  // Changer un critère invalide l'aperçu : on ne répartit jamais ce qu'on n'a pas vu.
  const change = <T,>(poser: (valeur: T) => void) => (valeur: T) => {
    poser(valeur);
    setApercu(null);
    setBilan(null);
  };

  function voirApercu() {
    setErreur(null);
    setBilan(null);
    demarrer(async () => {
      const resultat = await apercuRepartition(entree());
      if (resultat.succes) setApercu(resultat.donnees);
      else setErreur(resultat.message);
    });
  }
  function repartir() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await executerRepartition(entree());
      if (resultat.succes) {
        setBilan(resultat.donnees);
        setApercu(null);
      } else setErreur(resultat.message);
    });
  }

  return (
    <div className="space-y-6" data-formulaire-repartition>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Nom de la répartition</span>
          <input className={CHAMP} value={nom} onChange={(e) => change(setNom)(e.target.value)} />
          <span className="block text-xs text-texte-faible">Chaque BM reçoit « {nom} – son nom ». Relancer le même nom COMPLÈTE ces listes.</span>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Recherche</span>
          <input className={CHAMP} value={recherche} onChange={(e) => change(setRecherche)(e.target.value)} placeholder="Nom, poste, entreprise, ville…" />
        </label>
        <div className="space-y-1 text-sm">
          <label htmlFor="repartition-societe" className="block font-medium">
            Société des contacts
          </label>
          <ListeChoix
            id="repartition-societe" options={societes} valeur={societe} surChangement={change(setSociete)} />
        </div>
        <div className="space-y-1 text-sm">
          <label htmlFor="repartition-statuts" className="block font-medium">
            Statuts
          </label>
          <ListeChoix
            id="repartition-statuts" multiple options={statuts} valeur={choixStatuts} surChangement={change(setChoixStatuts)} placeholder="Tous les statuts" />
        </div>
        <div className="space-y-1 text-sm md:col-span-2">
          <label htmlFor="repartition-bms" className="block font-medium">
            BM
          </label>
          <ListeChoix
            id="repartition-bms"
            multiple
            options={tousLesBm.map((bm) => ({ valeur: bm.id, libelle: bm.libelle }))}
            valeur={bmIds}
            surChangement={change(setBmIds)}
            placeholder="Choisissez les BM"
          />
          <span className="block text-xs text-texte-faible">Proposés : les personnes de la société choisie. Ajoutez ou retirez qui vous voulez.</span>
        </div>
      </div>

      <fieldset className="space-y-2 text-sm">
        <legend className="font-medium">Mode</legend>
        <label className="flex items-center gap-2">
          <input type="radio" checked={mode === "EGAL"} onChange={() => change(setMode)("EGAL")} /> Parts égales
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={mode === "NOMBRE"} onChange={() => change(setMode)("NOMBRE")} /> Un nombre de contacts par BM
        </label>
        {mode === "NOMBRE" ? (
          <div className="grid gap-2 pl-6 sm:grid-cols-2 lg:grid-cols-3">
            {bmIds.map((id) => (
              <label key={id} className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  className={`${CHAMP} w-24`}
                  value={parBm[id] ?? ""}
                  onChange={(e) => change(setParBm)({ ...parBm, [id]: e.target.value })}
                />
                <span>{libelleDe.get(id)}</span>
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={redistribuer} onChange={(e) => change(setRedistribuer)(e.target.checked)} />
        <span>
          Redistribuer aussi ceux déjà dans une liste active
          <span className="block text-xs text-texte-faible">
            Décoché : seuls les contacts hors de toute liste active sont répartis. Coché : ils sont déplacés, de préférence chez un autre BM.
          </span>
        </span>
      </label>

      <div className="flex gap-3">
        <Bouton onClick={voirApercu} disabled={enCours || bmIds.length === 0} data-voir-apercu>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
          Voir l&apos;aperçu
        </Bouton>
        {apercu ? (
          <Bouton variante="principal" onClick={repartir} disabled={enCours} data-repartir>
            Répartir
          </Bouton>
        ) : null}
      </div>

      {erreur ? (
        <p role="alert" className="text-sm text-danger">
          {erreur}
        </p>
      ) : null}

      {apercu ? <Plan plan={apercu} titre="Aperçu — rien n'est encore écrit" /> : null}
      {bilan ? (
        <div className="space-y-3" data-bilan-repartition>
          <Plan plan={bilan} titre="Répartition faite" />
          <ul className="list-disc pl-5 text-sm">
            {bilan.listes.map((liste) => (
              <li key={liste.listeId}>
                <Link href={`/listes/${liste.listeId}`} className="text-marque-texte hover:underline">
                  {liste.nom}
                </Link>{" "}
                — {liste.ajoutes} ajouté(s){liste.creee ? ", liste créée" : ", liste complétée"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function Plan({ plan, titre }: { plan: ApercuRepartition; titre: string }) {
  return (
    <section className="space-y-4 rounded-xl border border-bordure bg-fond p-4" data-plan-repartition>
      <h2 className="text-sm font-semibold">{titre}</h2>
      <p className="text-sm text-texte-doux">
        {plan.selectionnes} contact(s) retenu(s) par les filtres · {plan.dejaPresents} déjà en place · {plan.ecartes.length} écarté(s).
      </p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {plan.parBm.map(({ bm, comptes, contacts }) => (
          <div key={bm.id} className="rounded-lg border border-bordure bg-surface p-3" data-plan-bm={bm.id}>
            <p className="text-sm font-semibold">{bm.libelle}</p>
            <p className="text-sm text-texte-doux">
              <span data-plan-contacts>{contacts.length}</span> contact(s) · {comptes} compte(s)
              {plan.listesExistantes[bm.id] ? " · liste complétée" : " · nouvelle liste"}
            </p>
            {contacts.length > 0 ? (
              <details className="mt-2 text-xs text-texte-doux">
                <summary className="cursor-pointer">Voir les contacts</summary>
                <ul className="mt-1 max-h-48 overflow-auto">
                  {contacts.map((c) => (
                    <li key={c.contactId}>
                      {c.nom} — {c.compte}
                      {c.depuis ? ` (quitte « ${c.depuis.nom} »)` : ""}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ))}
      </div>
      {plan.ecartes.length > 0 ? (
        <ul className="space-y-1 text-sm" data-raisons-ecartes>
          {raisonsGroupees(plan.ecartes).map(([raison, nombre]) => (
            <li key={raison}>
              <span className="font-semibold tabular-nums">{nombre}</span> écarté(s) — {raison}
            </li>
          ))}
        </ul>
      ) : null}
      {plan.ecartes.length > 0 ? (
        <details className="text-sm" open={plan.ecartes.length <= 20}>
          <summary className="cursor-pointer font-medium">Écartés, et pourquoi ({plan.ecartes.length})</summary>
          <ul className="mt-2 max-h-72 list-disc overflow-auto pl-5 text-texte-doux" data-ecartes>
            {plan.ecartes.map((e) => (
              <li key={e.contactId}>
                {e.nom} ({e.compte}) — {e.raison}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

/** Les raisons d'écart, regroupées et comptées, la plus fréquente d'abord. */
function raisonsGroupees(ecartes: ApercuRepartition["ecartes"]): [string, number][] {
  const compte = new Map<string, number>();
  for (const { raison } of ecartes) compte.set(raison, (compte.get(raison) ?? 0) + 1);
  return [...compte].sort((a, b) => b[1] - a[1]);
}
