"use client";

/**
 * Les VUES PARTAGÉES de l'onglet Contacts (décision de Louis du 14/12/2026).
 * Tout le monde les voit et les ouvre d'un clic : ouvrir une vue ne fait que
 * remplir l'adresse, et la liste reste celle que `listerContacts` calcule avec
 * le périmètre et les sociétés de qui regarde. Qui porte « Gérer les vues
 * partagées » les crée depuis les filtres en cours, les renomme et les
 * archive ; c'est le service qui décide, l'écran n'ouvre que ce qu'il permet.
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import { Archive, Bookmark, Loader2, Pencil, RotateCcw } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { archiverVueContacts, creerVueContacts, renommerVueContacts, restaurerVueContacts } from "./actions";

type Vue = { id: string; nom: string; href: string; active: boolean };

const CHAMP =
  "h-9 rounded-lg border border-bordure bg-surface-basse px-3 text-sm font-normal text-texte placeholder:text-texte-faible focus:border-marque focus:outline-none";

export function VuesContacts({
  vues,
  archivees,
  peutGerer,
  parametresCourants,
}: {
  vues: Vue[];
  archivees: { id: string; nom: string }[];
  peutGerer: boolean;
  /** Les filtres en cours, déjà ramenés à ceux d'une vue ; vide = aucun filtre. */
  parametresCourants: string;
}) {
  const [creation, setCreation] = useState(false);
  const [gestion, setGestion] = useState(false);
  const [nom, setNom] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  if (vues.length === 0 && !peutGerer) return null;

  const agir = (action: () => Promise<{ succes: boolean; message?: string }>, apres?: () => void) =>
    demarrer(async () => {
      const reponse = await action();
      setMessage(reponse.succes ? null : (reponse.message ?? "L'action a échoué."));
      if (reponse.succes) apres?.();
    });

  return (
    <div className="mt-3 flex flex-col gap-2" data-vues-contacts="">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-texte-doux">Vues partagées</span>
        {vues.length === 0 ? <span className="text-xs text-texte-faible">Aucune vue pour l&apos;instant.</span> : null}
        {vues.map((vue) => (
          <Link
            key={vue.id}
            href={vue.href}
            data-vue-contacts={vue.id}
            aria-current={vue.active ? "true" : undefined}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium",
              vue.active ? "border-marque bg-marque text-sur-marque" : "border-bordure bg-surface text-texte hover:border-marque",
            )}
          >
            <Bookmark aria-hidden className="size-3.5" />
            {vue.nom}
          </Link>
        ))}
        {peutGerer && !creation ? (
          <>
            <Bouton
              type="button"
              variante="fantome"
              taille="sm"
              disabled={parametresCourants === ""}
              title={parametresCourants === "" ? "Choisissez d'abord des filtres." : undefined}
              onClick={() => {
                setMessage(null);
                setCreation(true);
              }}
              data-creer-vue-contacts=""
            >
              Enregistrer ces filtres comme vue
            </Bouton>
            {vues.length + archivees.length > 0 ? (
              <Bouton type="button" variante="fantome" taille="sm" onClick={() => setGestion(!gestion)} aria-expanded={gestion}>
                {gestion ? "Fermer" : "Gérer les vues"}
              </Bouton>
            ) : null}
          </>
        ) : null}
      </div>

      {creation ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(evenement) => {
            evenement.preventDefault();
            if (!enCours)
              agir(
                () => creerVueContacts(nom, parametresCourants),
                () => {
                  setCreation(false);
                  setNom("");
                },
              );
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Nom de la vue, visible de tous
            <input
              value={nom}
              onChange={(evenement) => setNom(evenement.target.value)}
              required
              autoFocus
              maxLength={80}
              placeholder="DSI · Île-de-France"
              className={cn(CHAMP, "w-[16rem]")}
            />
          </label>
          <Bouton type="submit" variante="principal" taille="sm" className="h-9" disabled={enCours || nom.trim() === ""} aria-busy={enCours}>
            {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {enCours ? "Enregistrement…" : "Enregistrer la vue"}
          </Bouton>
          <Bouton type="button" variante="fantome" taille="sm" className="h-9" disabled={enCours} onClick={() => setCreation(false)}>
            Annuler
          </Bouton>
        </form>
      ) : null}

      {gestion && peutGerer ? (
        <ul className="flex flex-col gap-2 rounded-lg border border-bordure bg-surface-basse px-4 py-3">
          {vues.map((vue) => (
            <LigneGestion key={vue.id} vue={vue} enCours={enCours} agir={agir} />
          ))}
          {archivees.map((vue) => (
            <li key={vue.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-texte-doux">
              <span>
                {vue.nom} <span className="text-xs text-texte-faible">· archivée</span>
              </span>
              <Bouton type="button" variante="fantome" taille="sm" disabled={enCours} onClick={() => agir(() => restaurerVueContacts(vue.id))}>
                <RotateCcw aria-hidden className="size-4" />
                Restaurer
              </Bouton>
            </li>
          ))}
        </ul>
      ) : null}

      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}

function LigneGestion({
  vue,
  enCours,
  agir,
}: {
  vue: Vue;
  enCours: boolean;
  agir: (action: () => Promise<{ succes: boolean; message?: string }>, apres?: () => void) => void;
}) {
  const [renommage, setRenommage] = useState(false);
  const [nom, setNom] = useState(vue.nom);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 text-sm">
      {renommage ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(evenement) => {
            evenement.preventDefault();
            if (!enCours) agir(() => renommerVueContacts(vue.id, nom), () => setRenommage(false));
          }}
        >
          <input
            value={nom}
            onChange={(evenement) => setNom(evenement.target.value)}
            required
            autoFocus
            maxLength={80}
            aria-label={`Nouveau nom de la vue ${vue.nom}`}
            className={cn(CHAMP, "w-[14rem]")}
          />
          <Bouton type="submit" variante="principal" taille="sm" disabled={enCours || nom.trim() === ""}>
            Renommer
          </Bouton>
          <Bouton type="button" variante="fantome" taille="sm" onClick={() => setRenommage(false)}>
            Annuler
          </Bouton>
        </form>
      ) : (
        <span className="font-medium text-texte">{vue.nom}</span>
      )}
      {renommage ? null : (
        <span className="flex gap-1">
          <Bouton type="button" variante="fantome" taille="sm" disabled={enCours} onClick={() => setRenommage(true)}>
            <Pencil aria-hidden className="size-4" />
            Renommer
          </Bouton>
          <Bouton type="button" variante="fantome" taille="sm" disabled={enCours} onClick={() => agir(() => archiverVueContacts(vue.id))}>
            <Archive aria-hidden className="size-4" />
            Archiver
          </Bouton>
        </span>
      )}
    </li>
  );
}
