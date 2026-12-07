"use client";

/**
 * =============================================================================
 *  Finance › Saisie — la fin de mois en quatre gestes (audit Business first)
 * =============================================================================
 *  Chaque bouton appelle un service qui passe ligne par ligne par la saisie
 *  ordinaire ; le compte rendu dit ce qui a été fait et NOMME ce qui a été
 *  écarté, avec la raison. Rejouer un geste ne refait rien.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, FileCheck2, Loader2, ReceiptText, Repeat } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { cn, formaterDate } from "@/lib/utils";
import {
  facturerCraValides,
  marquerReglees,
  reprendreCharges,
  validerCraPrevus,
} from "@/app/finance/saisie/actions";
import type { BilanFinDeMois, FactureARegler } from "@/lib/services/fin-de-mois";

type Demande = { societe: string; annee: number; mois: number };
type Resultat = { succes: true; bilan: BilanFinDeMois } | { succes: false; message: string };

const montant = (centimes: number) => `${(centimes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €`;

export function FinDeMois({
  demande,
  libelleMois,
  libelleMoisPrecedent,
  craAValider,
  aFacturer,
  facturesARegler,
  aujourdhui,
}: {
  demande: Demande;
  libelleMois: string;
  libelleMoisPrecedent: string;
  craAValider: number;
  aFacturer: number;
  facturesARegler: FactureARegler[];
  aujourdhui: string;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [geste, setGeste] = useState<string | null>(null);
  const [compteRendu, setCompteRendu] = useState<{ titre: string; resultat: Resultat } | null>(null);
  const [cochees, setCochees] = useState<Set<string>>(new Set());
  const [payeeLe, setPayeeLe] = useState(aujourdhui);

  function lancer(cle: string, titre: string, appel: () => Promise<Resultat>) {
    setGeste(cle);
    setCompteRendu(null);
    demarrer(async () => {
      const resultat = await appel();
      setCompteRendu({ titre, resultat });
      if (resultat.succes) setCochees(new Set());
      router.refresh();
    });
  }

  const basculer = (id: string) =>
    setCochees((avant) => {
      const apres = new Set(avant);
      if (apres.has(id)) apres.delete(id);
      else apres.add(id);
      return apres;
    });

  const enAttente = (cle: string) => enCours && geste === cle;

  return (
    <Carte className="overflow-hidden" data-fin-de-mois>
      <EnTeteCarte
        titre={`Fin de mois · ${libelleMois}`}
        sousTitre="Quatre gestes groupés. Chaque ligne passe par la saisie ordinaire : ce qui ne peut pas l'être est nommé ci-dessous."
      />
      <div className="flex flex-wrap gap-2 px-5 py-4">
        <Bouton
          type="button"
          taille="sm"
          disabled={enCours || craAValider === 0}
          onClick={() => lancer("cra", "CRA validés", () => validerCraPrevus(demande))}
          data-geste="valider-cra"
        >
          {enAttente("cra") ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <CalendarCheck aria-hidden className="size-3.5" />}
          Valider les CRA prévus ({craAValider})
        </Bouton>
        <Bouton
          type="button"
          taille="sm"
          disabled={enCours || aFacturer === 0}
          onClick={() => lancer("factures", "Factures émises", () => facturerCraValides(demande))}
          data-geste="facturer"
        >
          {enAttente("factures") ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <FileCheck2 aria-hidden className="size-3.5" />}
          Facturer les CRA validés ({aFacturer})
        </Bouton>
        <Bouton
          type="button"
          taille="sm"
          disabled={enCours}
          onClick={() => lancer("charges", "Charges reprises", () => reprendreCharges(demande))}
          data-geste="charges"
        >
          {enAttente("charges") ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Repeat aria-hidden className="size-3.5" />}
          Reprendre les charges de {libelleMoisPrecedent}
        </Bouton>
      </div>
      <p className="px-5 pb-3 text-xs text-texte-doux">
        Une facture est émise aujourd&apos;hui, à 30 jours, TVA 20 %, numérotée par société (MISTRAL-2026-0001…) ;
        elle se corrige ensuite sur sa ligne.
      </p>

      {compteRendu ? (
        <div
          role="status"
          className={cn(
            "mx-5 mb-4 rounded-lg border px-3 py-2 text-sm",
            compteRendu.resultat.succes ? "border-bordure bg-surface-basse text-texte" : "border-danger bg-danger-doux text-texte",
          )}
          data-bilan-fin-de-mois
        >
          {compteRendu.resultat.succes ? (
            <>
              <p className="font-semibold">
                {compteRendu.titre} : {compteRendu.resultat.bilan.faits}
              </p>
              {compteRendu.resultat.bilan.ecartes.length > 0 ? (
                <ul className="mt-1 list-disc pl-5 text-xs text-texte-doux">
                  {compteRendu.resultat.bilan.ecartes.map((ecart) => (
                    <li key={`${ecart.ligne}:${ecart.raison}`}>
                      <span className="font-medium text-texte">{ecart.ligne}</span> — {ecart.raison}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            compteRendu.resultat.message
          )}
        </div>
      ) : null}

      <div className="border-t border-bordure px-5 py-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-texte">
          <ReceiptText aria-hidden className="size-4" /> Règlements reçus
        </p>
        {facturesARegler.length === 0 ? (
          <p className="mt-1 text-xs text-texte-doux">Aucune facture saisie n&apos;attend de règlement.</p>
        ) : (
          <>
            <ul className="mt-2 divide-y divide-bordure/60" data-factures-a-regler>
              {facturesARegler.map((facture) => (
                <li key={facture.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={cochees.has(facture.id)}
                      onChange={() => basculer(facture.id)}
                      className="size-4 accent-marque"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium text-texte">{facture.numero ?? "Sans numéro"}</span>
                      <span className="text-texte-doux"> · {facture.client}</span>
                    </span>
                    <span className="text-xs text-texte-doux">
                      {facture.echeanceLe ? `échéance ${formaterDate(facture.echeanceLe)}` : "sans échéance"}
                    </span>
                    <span className="w-24 text-right tabular-nums">{montant(facture.ttcCentimes)}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Champ
                type="date"
                aria-label="Réglées le"
                value={payeeLe}
                onChange={(evenement) => setPayeeLe(evenement.target.value)}
                className="h-9 w-40"
              />
              <Bouton
                type="button"
                taille="sm"
                variante="principal"
                disabled={enCours || cochees.size === 0 || !payeeLe}
                onClick={() =>
                  lancer("reglements", "Factures réglées", () => marquerReglees({ factureIds: [...cochees], payeeLe }))
                }
                data-geste="regler"
              >
                {enAttente("reglements") ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : null}
                Marquer réglées ({cochees.size})
              </Bouton>
            </div>
          </>
        )}
      </div>
    </Carte>
  );
}
