"use client";

/**
 * Réattribuer des comptes en masse (16/12/2026) : un porteur d'origine, une
 * recherche facultative, des BM — l'APERÇU, puis « Réattribuer ». Les
 * clients ne sont jamais réattribués en masse (règle 29) : l'aperçu les
 * nomme. L'exécution refait le calcul côté serveur.
 */

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { apercuReattributionComptes, executerReattributionComptes } from "@/app/comptes/actions";
import type { ApercuReattribution, BilanReattribution } from "@/lib/services/reattribution-comptes";

type Option = { valeur: string; libelle: string };

export function FormulaireReattribution({ societe, porteurs, bms }: { societe: string; porteurs: Option[]; bms: { id: string; libelle: string }[] }) {
  const [depuis, setDepuis] = useState(porteurs[0]?.valeur ?? "");
  const [recherche, setRecherche] = useState("");
  const [bmIds, setBmIds] = useState<string[]>([]);
  const [avecContacts, setAvecContacts] = useState(true);
  const [apercu, setApercu] = useState<ApercuReattribution | null>(null);
  const [bilan, setBilan] = useState<BilanReattribution | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const libelleDe = new Map(bms.map((bm) => [bm.id, bm.libelle]));

  const entree = () => ({
    requete: recherche ? new URLSearchParams({ q: recherche }).toString() : "",
    societe,
    depuis,
    bmIds,
    avecContacts,
  });
  const change = <T,>(poser: (valeur: T) => void) => (valeur: T) => {
    poser(valeur);
    setApercu(null);
  };
  function agir(ecrire: boolean) {
    setErreur(null);
    if (!ecrire) setBilan(null);
    demarrer(async () => {
      const resultat = ecrire ? await executerReattributionComptes(entree()) : await apercuReattributionComptes(entree());
      if (!resultat.succes) return setErreur(resultat.message);
      if (ecrire) {
        setBilan(resultat.donnees as BilanReattribution);
        setApercu(null);
      } else setApercu(resultat.donnees);
    });
  }

  return (
    <div className="space-y-5" data-formulaire-reattribution>
      <h2 className="text-sm font-semibold">Réattribuer des comptes en masse</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1 text-sm">
          <label htmlFor="reattribution-depuis" className="block font-medium">
            Comptes portés par
          </label>
          <ListeChoix id="reattribution-depuis" options={[...porteurs, { valeur: "", libelle: "Tous les porteurs" }]} valeur={depuis} surChangement={change(setDepuis)} />
        </div>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Recherche (facultative)</span>
          <input
            className="w-full rounded-lg border border-bordure bg-surface px-3 py-2 text-sm"
            value={recherche}
            onChange={(e) => change(setRecherche)(e.target.value)}
            placeholder="Nom, secteur, ville, SIREN…"
          />
        </label>
        <div className="space-y-1 text-sm md:col-span-2">
          <label htmlFor="reattribution-bms" className="block font-medium">
            Les répartir entre
          </label>
          <ListeChoix
            id="reattribution-bms"
            multiple
            options={bms.map((bm) => ({ valeur: bm.id, libelle: bm.libelle }))}
            valeur={bmIds}
            surChangement={change(setBmIds)}
            placeholder="Choisissez les BM"
          />
          <span className="block text-xs text-texte-faible">
            Chaque compte va à un BM de sa société, au moins chargé en contacts. Un compte déjà chez un BM choisi ne bouge pas.
          </span>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={avecContacts} onChange={(e) => change(setAvecContacts)(e.target.checked)} />
        Les contacts des comptes suivent leur compte
      </label>
      <div className="flex gap-2">
        <Bouton onClick={() => agir(false)} disabled={enCours || bmIds.length === 0} data-apercu-reattribution>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
          Voir l&apos;aperçu
        </Bouton>
        {apercu ? (
          <Bouton variante="principal" onClick={() => agir(true)} disabled={enCours} data-reattribuer>
            Réattribuer
          </Bouton>
        ) : null}
      </div>
      {erreur ? (
        <p role="alert" className="text-sm text-danger">
          {erreur}
        </p>
      ) : null}
      {apercu ? <Plan plan={apercu} titre="Aperçu — rien n'est encore écrit" libelleDe={libelleDe} /> : null}
      {bilan ? (
        <div className="space-y-2" data-bilan-reattribution>
          <Plan plan={bilan} titre="Réattribution faite" libelleDe={libelleDe} />
          <ul className="list-disc pl-5 text-sm">
            {bilan.faits.map((f) => (
              <li key={f.bmId}>
                {libelleDe.get(f.bmId)} : {f.comptes} compte(s), {f.contacts} contact(s) réattribués
                {f.contactsHorsPerimetre > 0 ? `, ${f.contactsHorsPerimetre} hors de votre périmètre laissés à leur porteur` : ""}
              </li>
            ))}
            {bilan.refus.map((r, i) => (
              <li key={i} className="text-danger">
                {libelleDe.get(r.bmId)} : refusé — {r.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function Plan({ plan, titre, libelleDe }: { plan: ApercuReattribution; titre: string; libelleDe: Map<string, string> }) {
  return (
    <section className="space-y-3 rounded-xl border border-bordure bg-fond p-4 text-sm" data-plan-reattribution>
      <h3 className="font-semibold">{titre}</h3>
      <p className="text-texte-doux">
        {plan.selectionnes} compte(s) retenu(s) · {plan.dejaChezUnBmChoisi} déjà chez un BM choisi · {plan.clients.length} client(s) laissé(s) à leur
        porteur · {plan.ecartes.length} écarté(s).
      </p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {plan.parBm.map(({ bm, comptes }) => (
          <div key={bm.id} className="rounded-lg border border-bordure bg-surface p-3" data-plan-reattribution-bm={bm.id}>
            <p className="font-semibold">{libelleDe.get(bm.id) ?? bm.libelle}</p>
            <p className="text-texte-doux">
              {comptes.length} compte(s) · {comptes.reduce((s, c) => s + c.contacts, 0)} contact(s)
            </p>
            {comptes.length > 0 ? (
              <details className="mt-1 text-xs text-texte-doux">
                <summary className="cursor-pointer">Voir les comptes</summary>
                <ul className="mt-1 max-h-48 overflow-auto">
                  {comptes.map((c) => (
                    <li key={c.id}>
                      {c.nom} ({c.contacts})
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ))}
      </div>
      {plan.clients.length > 0 ? (
        <details>
          <summary className="cursor-pointer">Clients, jamais réattribués en masse ({plan.clients.length}) — un par un, depuis leur fiche</summary>
          <ul className="mt-1 max-h-48 list-disc overflow-auto pl-5 text-texte-doux">
            {plan.clients.map((c) => (
              <li key={c.compteId}>{c.nom}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {plan.ecartes.length > 0 ? (
        <ul className="list-disc pl-5 text-texte-doux">
          {plan.ecartes.map((e) => (
            <li key={e.compteId}>
              {e.nom} — {e.raison}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
