"use client";

/**
 * Libérer des comptes en masse (18/12/2026, décision de Louis) : un porteur
 * d'origine et une recherche — ou les fiches d'UN import —, l'APERÇU, puis
 * « Libérer ». Les fiches libérées n'ont plus de porteur : tout le groupe
 * les voit et les appelle (règle 17). Les clients ne sont jamais libérés en
 * masse (règle 29) : l'aperçu les nomme. L'exécution refait le calcul.
 */

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { apercuLiberationComptes, executerLiberationComptes } from "@/app/comptes/actions";
import type { ApercuLiberation, BilanLiberation } from "@/lib/services/reattribution-comptes";

type Option = { valeur: string; libelle: string };

export function FormulaireLiberation({ societe, porteurs, imports }: { societe: string; porteurs: Option[]; imports: Option[] }) {
  const [mode, setMode] = useState<"porteur" | "import">("porteur");
  const [depuis, setDepuis] = useState(porteurs.find((p) => p.valeur !== "sans")?.valeur ?? "");
  const [importId, setImportId] = useState(imports[0]?.valeur ?? "");
  const [recherche, setRecherche] = useState("");
  const [avecContacts, setAvecContacts] = useState(true);
  const [apercu, setApercu] = useState<ApercuLiberation | null>(null);
  const [bilan, setBilan] = useState<BilanLiberation | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const entree = () =>
    mode === "import"
      ? { societe, importId, avecContacts: true }
      : { societe, depuis, requete: recherche ? new URLSearchParams({ q: recherche }).toString() : "", avecContacts };
  const change = <T,>(poser: (valeur: T) => void) => (valeur: T) => {
    poser(valeur);
    setApercu(null);
  };
  function agir(ecrire: boolean) {
    setErreur(null);
    if (!ecrire) setBilan(null);
    demarrer(async () => {
      const resultat = ecrire ? await executerLiberationComptes(entree()) : await apercuLiberationComptes(entree());
      if (!resultat.succes) return setErreur(resultat.message);
      if (ecrire) {
        setBilan(resultat.donnees as BilanLiberation);
        setApercu(null);
      } else setApercu(resultat.donnees);
    });
  }

  return (
    <div className="space-y-5" data-formulaire-liberation>
      <div>
        <h2 className="text-sm font-semibold">Libérer (rendre non attribué)</h2>
        <p className="text-sm text-texte-doux">
          Les comptes et contacts libérés n&apos;ont plus de porteur : toute l&apos;équipe les voit et peut les appeler. Les clients gardent le leur.
        </p>
      </div>
      <div className="flex gap-2 text-sm">
        <Bouton variante={mode === "porteur" ? "principal" : "secondaire"} onClick={() => change(setMode)("porteur")}>
          Par porteur
        </Bouton>
        <Bouton variante={mode === "import" ? "principal" : "secondaire"} onClick={() => change(setMode)("import")} disabled={imports.length === 0}>
          Les fiches d&apos;un import
        </Bouton>
      </div>
      {mode === "porteur" ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1 text-sm">
            <label htmlFor="liberation-depuis" className="block font-medium">
              Comptes portés par
            </label>
            <ListeChoix
              id="liberation-depuis"
              options={[...porteurs.filter((p) => p.valeur !== "sans"), { valeur: "", libelle: "Tous les porteurs" }]}
              valeur={depuis}
              surChangement={change(setDepuis)}
            />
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
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" checked={avecContacts} onChange={(e) => change(setAvecContacts)(e.target.checked)} />
            Libérer aussi les contacts de ces comptes
          </label>
        </div>
      ) : (
        <div className="space-y-1 text-sm">
          <label htmlFor="liberation-import" className="block font-medium">
            Import
          </label>
          <ListeChoix id="liberation-import" options={imports} valeur={importId} surChangement={change(setImportId)} />
          <span className="block text-xs text-texte-faible">Les contacts de cet import et leurs comptes. Un autre contact de ces comptes garde son porteur.</span>
        </div>
      )}
      <div className="flex gap-2">
        <Bouton onClick={() => agir(false)} disabled={enCours} data-apercu-liberation>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
          Voir l&apos;aperçu
        </Bouton>
        {apercu && apercu.comptes + apercu.contacts > 0 ? (
          <Bouton variante="principal" onClick={() => agir(true)} disabled={enCours} data-liberer>
            Libérer {apercu.comptes} compte(s) et {apercu.contacts} contact(s)
          </Bouton>
        ) : null}
      </div>
      {erreur ? (
        <p role="alert" className="text-sm text-danger">
          {erreur}
        </p>
      ) : null}
      {apercu ? <Resume apercu={apercu} titre="Aperçu — rien n'est encore écrit" /> : null}
      {bilan ? (
        <div data-bilan-liberation>
          <Resume apercu={bilan} titre={`Libération faite : ${bilan.comptesLiberes} compte(s), ${bilan.contactsLiberes} contact(s)`} />
        </div>
      ) : null}
    </div>
  );
}

function Resume({ apercu, titre }: { apercu: ApercuLiberation; titre: string }) {
  return (
    <section className="space-y-2 rounded-xl border border-bordure bg-fond p-4 text-sm" data-apercu-liberation-resultat>
      <h3 className="font-semibold">{titre}</h3>
      <p className="text-texte-doux" data-liberation-chiffres={`${apercu.comptes}·${apercu.contacts}·${apercu.clients.length}`}>
        {apercu.comptes} compte(s) et {apercu.contacts} contact(s) à libérer · {apercu.dejaLibres} déjà libre(s) · {apercu.clients.length}{" "}
        client(s) exclu(s) · {apercu.horsEquipe} fiche(s) hors de votre équipe laissée(s) à leur porteur.
      </p>
      {apercu.exemples.length > 0 ? <p className="text-texte-doux">Par exemple : {apercu.exemples.join(", ")}.</p> : null}
      {apercu.clients.length > 0 ? (
        <details>
          <summary className="cursor-pointer">Clients, jamais libérés en masse ({apercu.clients.length})</summary>
          <ul className="mt-1 max-h-48 list-disc overflow-auto pl-5 text-texte-doux">
            {apercu.clients.map((c) => (
              <li key={c.compteId}>{c.nom}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
