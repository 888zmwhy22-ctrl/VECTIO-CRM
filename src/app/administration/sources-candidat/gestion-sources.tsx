"use client";

/**
 * La liste des sources, modifiable sur place : renommer, monter ou
 * descendre, archiver ou réactiver, ajouter. Chaque geste repasse par son
 * service (`GERER_SOURCING`, journal).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ajouterSource, archiverSource, deplacerSource, renommerSource } from "@/app/administration/sources-candidat/actions";

type Source = { code: string; libelle: string; ordre: number; archivee: boolean; candidats: number };

export function GestionSources({ sources }: { sources: Source[] }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [nouvelle, setNouvelle] = useState("");
  const [libelles, setLibelles] = useState<Record<string, string>>({});
  const actives = sources.filter((source) => !source.archivee);
  const archivees = sources.filter((source) => source.archivee);

  const geste = (action: () => Promise<{ succes: true } | { succes: false; message: string }>) =>
    demarrer(async () => {
      setMessage(null);
      const resultat = await action();
      if (!resultat.succes) setMessage(resultat.message);
      else router.refresh();
    });

  // Échanger l'ordre avec la voisine : deux écritures, chacune journalisée.
  const echanger = (index: number, sens: -1 | 1) => {
    const a = actives[index];
    const b = actives[index + sens];
    if (!a || !b) return;
    geste(async () => {
      const ordreA = a.ordre === b.ordre ? b.ordre + sens : b.ordre;
      const premier = await deplacerSource(a.code, ordreA);
      if (!premier.succes) return premier;
      return deplacerSource(b.code, a.ordre);
    });
  };

  const ligne = (source: Source, index: number) => {
    const saisi = libelles[source.code] ?? source.libelle;
    return (
      <li key={source.code} data-source={source.code} className="flex flex-wrap items-center gap-2 px-5 py-2.5">
        <input
          aria-label={`Libellé de ${source.libelle}`}
          value={saisi}
          disabled={source.archivee || enCours}
          onChange={(evenement) => setLibelles((actuels) => ({ ...actuels, [source.code]: evenement.target.value }))}
          className="h-9 min-w-48 flex-1 rounded-lg border border-bordure bg-surface px-3 text-sm text-texte disabled:text-texte-doux"
        />
        <span className="w-28 text-xs text-texte-doux tabular-nums">{source.candidats} candidat(s)</span>
        {saisi.trim() !== source.libelle ? (
          <Bouton taille="sm" disabled={enCours} onClick={() => geste(() => renommerSource(source.code, saisi.trim()))}>
            Renommer
          </Bouton>
        ) : null}
        {!source.archivee ? (
          <>
            <Bouton taille="sm" variante="fantome" aria-label="Monter" disabled={enCours || index === 0} onClick={() => echanger(index, -1)}>
              <ArrowUp className="size-4" aria-hidden />
            </Bouton>
            <Bouton
              taille="sm"
              variante="fantome"
              aria-label="Descendre"
              disabled={enCours || index === actives.length - 1}
              onClick={() => echanger(index, 1)}
            >
              <ArrowDown className="size-4" aria-hidden />
            </Bouton>
          </>
        ) : null}
        <Bouton
          taille="sm"
          variante="secondaire"
          data-archiver-source={source.code}
          disabled={enCours}
          onClick={() => geste(() => archiverSource(source.code, !source.archivee))}
        >
          {source.archivee ? "Réactiver" : "Archiver"}
        </Bouton>
      </li>
    );
  };

  return (
    <div>
      {message ? (
        <p role="alert" className="mx-5 mt-3 rounded-lg border border-danger/30 bg-danger-doux px-3 py-2 text-sm text-texte">
          {message}
        </p>
      ) : null}
      <ul className="divide-y divide-bordure">{actives.map(ligne)}</ul>
      <form
        className="flex flex-wrap items-center gap-2 border-t border-bordure px-5 py-3"
        onSubmit={(evenement) => {
          evenement.preventDefault();
          if (!nouvelle.trim()) return;
          geste(async () => {
            const resultat = await ajouterSource(nouvelle.trim());
            if (resultat.succes) setNouvelle("");
            return resultat;
          });
        }}
      >
        <input
          aria-label="Nouvelle source"
          value={nouvelle}
          onChange={(evenement) => setNouvelle(evenement.target.value)}
          placeholder="Nouvel outil (ex. Talent.io)"
          maxLength={60}
          className="h-9 min-w-48 flex-1 rounded-lg border border-bordure bg-surface px-3 text-sm text-texte"
        />
        <Bouton type="submit" taille="sm" disabled={enCours || !nouvelle.trim()} data-ajouter-source>
          Ajouter la source
        </Bouton>
      </form>
      {archivees.length > 0 ? (
        <details className="border-t border-bordure">
          <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-texte-doux">
            Archivées ({archivees.length}) — gardées sur les fiches qui les portent
          </summary>
          <ul className="divide-y divide-bordure">{archivees.map(ligne)}</ul>
        </details>
      ) : null}
    </div>
  );
}
