"use client";

/**
 * « + NOUVEAU COMPTE » DANS LE FORMULAIRE D'UN BESOIN (19/12/2026, retours de
 * Sophie). Un mini-formulaire EN LIGNE — jamais une autre page — : le nom
 * seul, et la société quand on en a plusieurs. Le compte créé (ou celui de
 * même clé, proposé à la place) est sélectionné aussitôt, sans perdre la
 * saisie du besoin.
 *
 * Il vit DANS le `<form>` du besoin : aucun champ n'a de `name` (rien ne
 * part avec le besoin), aucun bouton ne soumet, et Entrée crée le compte au
 * lieu d'envoyer le besoin. Le service (`creerCompteRapide`) décide de tout.
 */

import { useState, useTransition } from "react";
import { Loader2, Plus } from "lucide-react";
import { creerCompteDepuisBesoin } from "@/app/besoins/actions";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Bouton, Champ } from "@/components/ui/primitives";

export function NouveauCompteEnLigne({
  societes,
  societeParDefaut,
  surCompte,
}: {
  societes: { valeur: string; libelle: string }[];
  societeParDefaut: string;
  surCompte: (compte: { id: string; nom: string }, existant: boolean) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [societe, setSociete] = useState(
    societes.some((s) => s.valeur === societeParDefaut) ? societeParDefaut : (societes[0]?.valeur ?? ""),
  );
  const [erreur, setErreur] = useState<string | null>(null);
  const [voisins, setVoisins] = useState<{ id: string; nom: string }[]>([]);
  const [enCours, demarrer] = useTransition();

  function creer(decisionRessemblance?: string) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await creerCompteDepuisBesoin({
        nom,
        ...(societes.length > 1 ? { entite: societe } : {}),
        ...(decisionRessemblance ? { decisionRessemblance } : {}),
      });
      if (!resultat.succes) {
        setErreur(resultat.message);
        setVoisins(resultat.ressemblances ?? []);
        return;
      }
      surCompte({ id: resultat.id, nom: resultat.nom }, resultat.existant);
      setNom("");
      setVoisins([]);
      setOuvert(false);
    });
  }

  if (!ouvert) {
    return (
      <Bouton type="button" taille="sm" variante="fantome" onClick={() => setOuvert(true)} data-nouveau-compte-en-ligne="">
        <Plus aria-hidden className="mr-1 size-3.5" />
        Nouveau compte
      </Bouton>
    );
  }

  return (
    <div className="mt-2 space-y-2 rounded-md border border-bordure p-3" data-mini-formulaire-compte="">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-texte-doux">
          Nom de l&apos;entreprise
          <Champ
            value={nom}
            onChange={(evenement) => setNom(evenement.target.value)}
            onKeyDown={(evenement) => {
              if (evenement.key === "Enter") {
                evenement.preventDefault();
                if (nom.trim()) creer();
              }
            }}
            placeholder="AVL, Ipsen…"
            autoFocus
          />
        </label>
        {societes.length > 1 ? (
          <label className="flex min-w-44 flex-col gap-1 text-xs text-texte-doux">
            Société
            <ListeChoix options={societes} valeur={societe} surChangement={setSociete} />
          </label>
        ) : null}
        <Bouton type="button" taille="sm" variante="principal" onClick={() => creer()} disabled={enCours || !nom.trim()}>
          {enCours ? <Loader2 aria-hidden className="mr-1 size-3.5 animate-spin" /> : null}
          Créer le compte
        </Bouton>
        <Bouton type="button" taille="sm" onClick={() => setOuvert(false)} disabled={enCours}>
          Annuler
        </Bouton>
      </div>
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
      {voisins.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {voisins.map((voisin) => (
            <Bouton key={voisin.id} type="button" taille="sm" onClick={() => surCompte(voisin, true)} disabled={enCours}>
              Choisir « {voisin.nom} »
            </Bouton>
          ))}
          <Bouton type="button" taille="sm" onClick={() => creer("DISTINCTE")} disabled={enCours}>
            Créer quand même (entité distincte)
          </Bouton>
        </div>
      ) : null}
    </div>
  );
}
