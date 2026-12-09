"use client";

/**
 * La protection du compte créateur (09/12/2026, passation 5.4.1). Ne s'affiche
 * que sur le profil du créateur, ou d'un COSMIC FOUNDER qui l'a levée.
 *
 * LEVER se confirme en retapant son nom, comparé par le SERVICE ; le motif est
 * facultatif (règle 62). Rien n'est envoyé d'autre : aucun identifiant, la
 * fiche visée est celle du contexte.
 */

import { useActionState } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { leverMaProtection, remettreMaProtection } from "./actions";

export function ProtectionCreateur({ protege, nom }: { protege: boolean; nom: string }) {
  const [etatLever, lever, leverEnCours] = useActionState(leverMaProtection, null);
  const [etatRemettre, remettre, remettreEnCours] = useActionState(remettreMaProtection, null);
  const etat = protege ? etatLever : etatRemettre;
  const erreur = etat && !etat.succes ? etat.message : null;

  if (!protege) {
    return (
      <form action={remettre} className="flex flex-col gap-2 px-5 py-4" data-protection-createur="levee">
        <p className="flex items-center gap-1.5 text-sm font-medium text-texte">
          <ShieldOff className="size-3.5 text-texte-faible" />
          Protection de créateur levée
        </p>
        <p className="text-xs text-texte-doux">
          Un autre administrateur peut aujourd&apos;hui modifier votre compte. Vous pouvez remettre la protection.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Champ name="motif" placeholder="Motif (facultatif)" className="max-w-72" />
          <Bouton type="submit" taille="sm" variante="secondaire" disabled={remettreEnCours}>
            Remettre la protection
          </Bouton>
        </div>
        {erreur ? <p className="text-xs text-danger">{erreur}</p> : null}
      </form>
    );
  }

  return (
    <form action={lever} className="flex flex-col gap-2 px-5 py-4" data-protection-createur="active">
      <p className="flex items-center gap-1.5 text-sm font-medium text-texte">
        <ShieldCheck className="size-3.5 text-texte-faible" />
        Compte créateur protégé
      </p>
      <p className="text-xs text-texte-doux">
        Personne d&apos;autre que vous ne peut changer votre habilitation, vous désactiver, organiser votre départ,
        changer vos sociétés ou votre responsable. Pour lever cette protection, retapez « {nom} ».
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Champ name="confirmation" placeholder={nom} className="max-w-56" aria-label="Retapez votre nom" />
        <Champ name="motif" placeholder="Motif (facultatif)" className="max-w-56" aria-label="Motif" />
        <Bouton type="submit" taille="sm" variante="secondaire" disabled={leverEnCours}>
          Lever la protection de créateur
        </Bouton>
      </div>
      {erreur ? <p className="text-xs text-danger">{erreur}</p> : null}
    </form>
  );
}
