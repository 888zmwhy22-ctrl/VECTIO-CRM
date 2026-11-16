"use client";

/**
 * =============================================================================
 *  Le poste de chacun, daté, et sa lettre d'objectifs (lot « Variable »)
 * =============================================================================
 *  Fixer un poste AJOUTE une ligne à son historique à partir d'un jour : les
 *  primes gagnées sous l'ancien poste restent dues. Redonner le même jour
 *  corrige la ligne.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { fixerLettre, fixerPoste } from "@/app/administration/variables/actions";
import type { PersonneVariable } from "@/lib/services/postes";
import { formaterDate } from "@/lib/utils";

export function SectionPersonnes({
  personnes,
  postes,
  annee,
  aujourdhui,
}: {
  personnes: PersonneVariable[];
  postes: { valeur: string; libelle: string }[];
  annee: number;
  aujourdhui: string;
}) {
  return (
    <Carte>
      <EnTeteCarte
        titre="Le poste de chacun"
        sousTitre={`Un poste vaut à partir d'un jour et s'empile : passer de Business Manager à BUM le 1er mars garde les primes de janvier et février. La lettre d'objectifs ${annee} n'est qu'une date, affichée dans « Mon variable ». Personne ne fixe son propre poste.`}
      />
      <ul className="divide-y divide-bordure">
        {personnes.map((personne) => (
          <LignePersonne key={personne.id} personne={personne} postes={postes} annee={annee} aujourdhui={aujourdhui} />
        ))}
      </ul>
    </Carte>
  );
}

function LignePersonne({
  personne,
  postes,
  annee,
  aujourdhui,
}: {
  personne: PersonneVariable;
  postes: { valeur: string; libelle: string }[];
  annee: number;
  aujourdhui: string;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  function executer(appel: () => Promise<{ succes: boolean; message?: string }>) {
    setMessage(null);
    demarrer(async () => {
      const resultat = await appel();
      setMessage({
        ton: resultat.succes ? "succes" : "danger",
        texte: resultat.message ?? (resultat.succes ? "Enregistré." : "L'opération a échoué."),
      });
      router.refresh();
    });
  }

  return (
    <li className="space-y-2 px-5 py-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-medium text-texte">
          {personne.prenom} {personne.nom}
        </span>
        <span className="text-xs text-texte-doux">{personne.habilitation ?? "Sans habilitation"}</span>
        <span className="text-xs text-texte-doux">
          Poste aujourd&apos;hui : <span className="text-texte">{personne.posteEnVigueur ?? "aucun"}</span>
        </span>
      </div>
      {personne.historique.length > 0 ? (
        <p className="text-xs text-texte-faible">
          {personne.historique
            .map((ligne) => `${ligne.libelle ?? "sans variable"} depuis le ${formaterDate(`${ligne.du}T12:00:00`)}`)
            .join(" · ")}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <form
          action={(donnees) => executer(() => fixerPoste(personne.id, donnees))}
          className="flex flex-wrap items-center gap-2"
        >
          <ListeChoix
            name="posteId"
            options={postes}
            libelleVide="Sans variable"
            valeurInitiale=""
            aria-label={`Poste de ${personne.prenom} ${personne.nom}`}
            className="w-64"
          />
          <Champ
            name="du"
            type="date"
            defaultValue={aujourdhui}
            aria-label="À partir du"
            className="h-8 w-40 text-xs"
            required
          />
          <Bouton type="submit" taille="sm" disabled={enCours}>
            Fixer le poste
          </Bouton>
        </form>
        <form
          action={(donnees) => executer(() => fixerLettre(personne.id, donnees))}
          className="flex flex-wrap items-center gap-2"
        >
          <input type="hidden" name="annee" value={annee} />
          <Champ
            name="signeeLe"
            type="date"
            defaultValue={personne.lettreSigneeLe ?? ""}
            aria-label={`Lettre d'objectifs ${annee} signée le`}
            className="h-8 w-40 text-xs"
          />
          <Bouton type="submit" taille="sm" variante="fantome" disabled={enCours}>
            Lettre {annee} signée
          </Bouton>
        </form>
      </div>
      {message ? (
        <p role={message.ton === "danger" ? "alert" : "status"} className={message.ton === "danger" ? "text-xs text-danger" : "text-xs text-succes"}>
          {message.texte}
        </p>
      ) : null}
    </li>
  );
}
