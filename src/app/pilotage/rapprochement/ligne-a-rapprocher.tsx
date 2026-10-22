"use client";

/**
 * =============================================================================
 *  Une ligne à rapprocher
 * =============================================================================
 *  Deux chemins, et c'est tout le propos de l'écran :
 *
 *    · LA PROPOSITION, en un clic. C'est le cas courant, et il doit coûter un
 *      geste — sinon personne ne rapproche, et tout finit en « Non affecté ».
 *    · LE CHOIX À LA MAIN, quand il n'y a pas de proposition ou qu'aucune ne
 *      convient. Il ne doit jamais être caché : une proposition absente est
 *      précisément le cas où quelqu'un doit décider.
 *
 *  LE MOTIF EST AFFICHÉ SUR CHAQUE PROPOSITION, et ce n'est pas décoratif : on
 *  ne confirme pas de la même façon « même SIREN » et « nom approchant ». Le
 *  premier identifie une société, le second peut confondre une filiale et sa
 *  maison-mère — deux comptes facturés séparément.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton, Selecteur } from "@/components/ui/primitives";
import type { OptionSimple } from "@/lib/options-formulaire";
import type { ResultatAction } from "@/lib/validations";

export type PropositionAffichee = {
  cibleId: string;
  libelle: string;
  motif: string;
  /** Vrai pour une clé qui identifie vraiment (SIREN, numéro de TVA, email). */
  sure: boolean;
};

export function LigneARapprocher({
  titre,
  sousTitre,
  enjeu,
  propositions,
  options,
  rapprocher,
  /** Dit à l'utilisateur que son choix vaudra aussi pour les fois suivantes. */
  memorisable = true,
}: {
  titre: string;
  sousTitre?: string | null;
  enjeu?: string | null;
  propositions: PropositionAffichee[];
  options: OptionSimple[];
  /** Déjà liée à la ligne par l'appelant. */
  rapprocher: (cibleId: string) => Promise<ResultatAction>;
  memorisable?: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [choix, setChoix] = useState("");

  function confirmer(cibleId: string) {
    if (!cibleId) return;
    setErreur(null);

    demarrerTransition(async () => {
      const resultat = await rapprocher(cibleId);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      // La ligne disparaît de la liste : c'est le serveur qui le décide, pas
      // nous — elle peut aussi rester si la règle n'a rien rattaché.
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3 border-b border-bordure px-5 py-4 last:border-b-0 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <p className="truncate font-medium text-texte">{titre}</p>
        {sousTitre ? <p className="truncate text-xs text-texte-faible">{sousTitre}</p> : null}
        {enjeu ? <p className="mt-1 text-xs text-texte-doux">{enjeu}</p> : null}
        {erreur ? <p className="mt-1 text-xs text-danger">{erreur}</p> : null}
      </div>

      <div className="flex shrink-0 flex-col items-stretch gap-2 lg:items-end">
        {propositions.length > 0 ? (
          <div className="flex flex-wrap gap-2 lg:justify-end">
            {propositions.map((proposition) => (
              <Bouton
                key={proposition.cibleId}
                type="button"
                variante={proposition.sure ? "principal" : "secondaire"}
                onClick={() => confirmer(proposition.cibleId)}
                disabled={enCours}
                title={`${proposition.libelle} — ${proposition.motif}`}
              >
                {enCours ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Check className="size-4" />
                )}
                <span className="truncate">{proposition.libelle}</span>
                <Badge ton={proposition.sure ? "succes" : "attention"} petit>
                  {proposition.motif}
                </Badge>
              </Bouton>
            ))}
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <Selecteur
            value={choix}
            onChange={(evenement) => setChoix(evenement.target.value)}
            disabled={enCours}
            aria-label={`Rapprocher ${titre}`}
            className="max-w-[16rem]"
          >
            <option value="">
              {propositions.length > 0 ? "Autre fiche…" : "Choisir la fiche…"}
            </option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.libelle}
              </option>
            ))}
          </Selecteur>
          <Bouton
            type="button"
            variante="secondaire"
            onClick={() => confirmer(choix)}
            disabled={enCours || choix === ""}
          >
            Rapprocher
          </Bouton>
        </div>

        <p className="text-right text-xs text-texte-faible">
          {memorisable
            ? "Mémorisé : vaudra aussi pour les prochains mois."
            : "Sans référence : ce choix ne vaut que pour cette facture."}
        </p>
      </div>
    </div>
  );
}
