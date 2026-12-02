"use client";

/**
 * =============================================================================
 *  « Compléter depuis l'Annuaire » (corrections terrain V1, point 10)
 * =============================================================================
 *  Un clic consulte l'Annuaire des entreprises avec le SIRET (ou le SIREN) du
 *  compte, et rien d'autre. La réponse est une PROPOSITION : chaque champ vide
 *  peut être coché, un champ déjà rempli ne l'est jamais (règle 5). Une
 *  société ou un établissement fermé se signale en rouge, avant tout choix.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { appliquerAnnuaire, consulterAnnuaire } from "@/app/comptes/actions";
import type { PropositionAnnuaire } from "@/lib/services/annuaire";

const LIBELLES: Record<string, string> = { adresse: "Adresse", codePostal: "Code postal", ville: "Ville", siren: "SIREN", codeNaf: "Code NAF" };

export function AnnuaireCompte({ compteId }: { compteId: string }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [proposition, setProposition] = useState<PropositionAnnuaire | null>(null);
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);

  function consulter() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await consulterAnnuaire(compteId);
      if (!resultat.succes) {
        setMessage(resultat.message);
        return;
      }
      setProposition(resultat.donnees);
      setCoches(new Set(resultat.donnees.champs.filter((champ) => champ.remplissable).map((champ) => champ.champ)));
    });
  }

  function appliquer() {
    if (!proposition) return;
    const valeurs = Object.fromEntries(
      proposition.champs.filter((champ) => coches.has(champ.champ) && champ.propose).map((champ) => [champ.champ, champ.propose!]),
    );
    demarrer(async () => {
      const resultat = await appliquerAnnuaire(compteId, valeurs);
      if (!resultat.succes) {
        setMessage(resultat.message);
        return;
      }
      setProposition(null);
      setMessage("Compte complété depuis l'Annuaire.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3 rounded-lg border border-bordure bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-texte">
          <span className="font-semibold">Annuaire des entreprises</span>
          <span className="text-texte-doux"> — seul le SIRET (ou le SIREN) est envoyé.</span>
        </p>
        <Bouton type="button" taille="sm" disabled={enCours} onClick={consulter}>
          {enCours && !proposition ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Building className="mr-1.5 size-3.5" />}
          Compléter depuis l&apos;Annuaire
        </Bouton>
      </div>

      {proposition ? (
        <div className="space-y-3">
          {proposition.fiche.societeFermee || proposition.fiche.etablissementFerme ? (
            <p role="alert" className="rounded-lg border border-danger bg-danger-doux px-3 py-2 text-sm text-texte">
              {proposition.fiche.societeFermee
                ? "L'Annuaire indique cette SOCIÉTÉ comme cessée."
                : "L'Annuaire indique cet ÉTABLISSEMENT comme fermé."}{" "}
              Vérifiez avant de facturer : le SIRET est peut-être celui d&apos;un ancien établissement.
            </p>
          ) : null}
          <p className="text-sm text-texte-doux">
            Raison sociale : <span className="font-semibold text-texte">{proposition.fiche.raisonSociale ?? "—"}</span>
          </p>
          <ul className="space-y-1.5">
            {proposition.champs.map((champ) => (
              <li key={champ.champ} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  disabled={!champ.remplissable}
                  checked={coches.has(champ.champ)}
                  onChange={(evenement) => {
                    const suivantes = new Set(coches);
                    if (evenement.target.checked) suivantes.add(champ.champ);
                    else suivantes.delete(champ.champ);
                    setCoches(suivantes);
                  }}
                  aria-label={LIBELLES[champ.champ]}
                />
                <span>
                  <span className="font-medium text-texte">{LIBELLES[champ.champ]}</span> : {champ.propose ?? "—"}
                  {champ.actuel ? (
                    <span className="block text-xs text-texte-faible">Déjà renseigné (« {champ.actuel} ») : on n&apos;y touche pas.</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Bouton type="button" taille="sm" variante="principal" disabled={enCours || coches.size === 0} onClick={appliquer}>
              Reporter les champs cochés
            </Bouton>
            <Bouton type="button" taille="sm" onClick={() => setProposition(null)}>
              Ignorer
            </Bouton>
          </div>
        </div>
      ) : null}
      {message ? <p className="text-xs text-texte-doux">{message}</p> : null}
    </div>
  );
}
