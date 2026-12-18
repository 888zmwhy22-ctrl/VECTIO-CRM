"use client";

/**
 * « + Interlocuteur » (audit « moins de clics », 10/12/2026) : le standard
 * donne un autre nom, on le crée sur le compte appelé sans quitter la carte.
 * Le service fait tous les contrôles (`creerInterlocuteur`).
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { UserPlus, X } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ajouterInterlocuteur } from "@/app/contacts/actions";

const CHAMP =
  "h-9 min-w-0 rounded-lg border border-bordure bg-surface-basse px-2.5 text-sm text-texte placeholder:text-texte-faible focus:border-marque focus:outline-none";

export function InterlocuteurRapide({
  compteId,
  compteNom,
  libelle,
}: {
  compteId: string;
  compteNom: string;
  /** Le texte du bouton ; par défaut « Interlocuteur chez … ». */
  libelle?: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [cree, setCree] = useState<{ id: string; nom: string } | null>(null);
  const [champs, setChamps] = useState({ prenom: "", nom: "", intitulePoste: "", telephone: "", email: "" });
  const maj = (cle: keyof typeof champs) => (evenement: React.ChangeEvent<HTMLInputElement>) =>
    setChamps((actuels) => ({ ...actuels, [cle]: evenement.target.value }));

  function enregistrer(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    demarrer(async () => {
      const resultat = await ajouterInterlocuteur(compteId, champs);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setCree({ id: resultat.id, nom: `${champs.prenom} ${champs.nom}`.trim() });
      setChamps({ prenom: "", nom: "", intitulePoste: "", telephone: "", email: "" });
      setOuvert(false);
    });
  }

  if (!ouvert) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOuvert(true)}
          data-ajouter-interlocuteur=""
          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-bordure-forte px-2.5 py-1 text-xs font-semibold text-texte-doux hover:text-texte"
        >
          <UserPlus className="size-3.5" aria-hidden />
          {libelle ?? `Interlocuteur chez ${compteNom}`}
        </button>
        {cree ? (
          <span role="status" className="text-xs text-succes">
            {cree.nom} créé ·{" "}
            <Link href={`/contacts/${cree.id}`} className="font-semibold text-marque-texte">
              ouvrir sa fiche
            </Link>
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <form onSubmit={enregistrer} className="flex flex-col gap-2 rounded-xl border border-bordure bg-surface p-3" data-formulaire-interlocuteur="">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold tracking-wider text-texte-doux uppercase">Nouvel interlocuteur chez {compteNom}</p>
        <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer" className="rounded p-1 text-texte-faible hover:text-texte">
          <X className="size-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <input aria-label="Prénom" placeholder="Prénom" required value={champs.prenom} onChange={maj("prenom")} className={CHAMP} />
        <input aria-label="Nom" placeholder="Nom" required value={champs.nom} onChange={maj("nom")} className={CHAMP} />
        <input aria-label="Poste" placeholder="Poste" value={champs.intitulePoste} onChange={maj("intitulePoste")} className={CHAMP} />
        <input aria-label="Téléphone" type="tel" placeholder="Téléphone" value={champs.telephone} onChange={maj("telephone")} className={CHAMP} />
        <input aria-label="Email" type="email" placeholder="Email" value={champs.email} onChange={maj("email")} className={CHAMP} />
      </div>
      <div className="flex items-center gap-2">
        <Bouton type="submit" variante="principal" taille="sm" disabled={enCours}>
          {enCours ? "Création…" : "Créer l'interlocuteur"}
        </Bouton>
        {erreur ? (
          <p role="alert" className="text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
    </form>
  );
}
