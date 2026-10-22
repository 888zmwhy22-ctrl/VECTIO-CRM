"use client";

/**
 * =============================================================================
 *  Réunions à analyser
 * =============================================================================
 *  La liste des réunions Teams récentes, et le geste qui en demande
 *  l'analyse.
 *
 *  LE CONSENTEMENT SE DÉCLARE AVANT, pas après : le choix est dans la ligne,
 *  à côté du bouton, et le service refuse sans lui. Ce n'est pas une case à
 *  cocher pour la forme — une transcription contient les paroles de personnes
 *  qui ne sont pas nos collègues, et dire COMMENT elles ont été informées est
 *  ce qui rend l'analyse défendable.
 * =============================================================================
 */

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { Badge } from "@/components/ui/badge";
import { Bouton, Carte, EnTeteCarte, EtatVide, Selecteur } from "@/components/ui/primitives";
import { MOYENS_CONSENTEMENT_REUNION } from "@/lib/referentiels";
import { formaterDate } from "@/lib/utils";
import { lancerAnalyse } from "@/app/reunions/actions";

export type ReunionCandidate = {
  evenementId: string;
  sujet: string;
  debutLe: string;
  transcriptionDisponible: boolean;
  dejaAnalysee: boolean;
  contact: { id: string; nom: string } | null;
};

export function ReunionsAAnalyser({
  autorisee,
  connecte,
  reunions,
  message,
}: {
  autorisee: boolean;
  connecte: boolean;
  reunions: ReunionCandidate[];
  message: string | null;
}) {
  if (!connecte) return null;

  return (
    <Carte>
      <EnTeteCarte
        titre="Vos réunions Teams récentes"
        sousTitre="Seules celles que vous avez organisées, et dont la transcription a été activée."
        action={
          autorisee ? undefined : (
            <Badge ton="attention" petit title="IA_FOURNISSEUR n'est pas renseigné">
              IA non autorisée
            </Badge>
          )
        }
      />

      {message ? <AlerteFormulaire message={message} /> : null}

      {!autorisee ? (
        <p className="border-b border-bordure px-5 py-4 text-sm leading-relaxed text-texte-doux">
          Aucun service d&apos;IA n&apos;est autorisé sur cette installation : l&apos;analyse
          refusera, et c&apos;est voulu. Pour en autoriser un, renseignez{" "}
          <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs text-texte">
            IA_FOURNISSEUR
          </code>{" "}
          dans la configuration — voir{" "}
          <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs text-texte">
            docs/EXPLOITATION.md
          </code>
          .
        </p>
      ) : null}

      {reunions.length === 0 && !message ? (
        <EtatVide
          icone={<CalendarClock className="size-5" />}
          titre="Aucune réunion Teams récente"
          description="Organisez une réunion et activez la transcription pendant l'appel : elle apparaîtra ici."
        />
      ) : (
        <ul className="divide-y divide-bordure">
          {reunions.map((reunion) => (
            <LigneReunion key={reunion.evenementId} reunion={reunion} autorisee={autorisee} />
          ))}
        </ul>
      )}
    </Carte>
  );
}

function LigneReunion({
  reunion,
  autorisee,
}: {
  reunion: ReunionCandidate;
  autorisee: boolean;
}) {
  const [etat, action, enCours] = useActionState(lancerAnalyse, null);
  const router = useRouter();

  useEffect(() => {
    if (etat?.succes) router.refresh();
  }, [etat, router]);

  const analysable = autorisee && reunion.transcriptionDisponible && !reunion.dejaAnalysee;

  return (
    <li className="px-5 py-4">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="evenementId" value={reunion.evenementId} />
        <input type="hidden" name="debutLe" value={reunion.debutLe} />

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-texte">{reunion.sujet}</p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-texte-doux">
            <span>{formaterDate(new Date(reunion.debutLe))}</span>
            {reunion.contact ? (
              <Link
                href={`/contacts/${reunion.contact.id}`}
                className="transition-colors hover:text-marque-300"
              >
                {reunion.contact.nom}
              </Link>
            ) : (
              <span className="text-texte-faible">interlocuteur non reconnu</span>
            )}
          </p>
        </div>

        {reunion.dejaAnalysee ? (
          <Badge ton="succes" petit>
            Déjà analysée
          </Badge>
        ) : !reunion.transcriptionDisponible ? (
          <Badge ton="neutre" petit title="La transcription n'a pas été activée pendant l'appel">
            Sans transcription
          </Badge>
        ) : (
          <>
            <label className="text-xs text-texte-doux">
              <span className="mb-1 block">Participants informés</span>
              <Selecteur name="consentementMoyen" required defaultValue="" disabled={!autorisee}>
                <option value="" disabled>
                  Comment ?
                </option>
                {MOYENS_CONSENTEMENT_REUNION.map((entree) => (
                  <option key={entree.valeur} value={entree.valeur}>
                    {entree.libelle}
                  </option>
                ))}
              </Selecteur>
            </label>
            <Bouton type="submit" variante="principal" disabled={!analysable || enCours}>
              {enCours ? "Analyse…" : "Analyser"}
            </Bouton>
          </>
        )}
      </form>

      {etat?.succes === false ? (
        <div className="mt-3">
          <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} />
        </div>
      ) : null}
    </li>
  );
}
