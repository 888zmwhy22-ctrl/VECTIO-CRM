"use client";

/**
 * =============================================================================
 *  Bonus / malus manuel d'un challenge (18/12/2026)
 * =============================================================================
 *  La liste des ajustements, VISIBLE de tous ceux qui voient le challenge
 *  (transparence : pas de bonus opaque), et — pour qui gère les challenges,
 *  tant qu'il n'est pas figé — « Ajouter un bonus / malus » et « Retirer ».
 *  C'est le service qui décide ; l'écran ne fait que proposer.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { Bouton, Champ, Carte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ChampFormulaire, AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { formaterDate } from "@/lib/utils";
import { ajouterAjustementChallengeAction, retirerAjustementChallengeAction } from "@/app/challenges/actions";

type Ajustement = { id: string; participant: string; points: number; motif: string; creeLe: Date };

export function AjustementsChallenge({
  challengeId,
  ajustements,
  participants,
  peutAjuster,
}: {
  challengeId: string;
  ajustements: Ajustement[];
  participants: { id: string; nom: string }[];
  peutAjuster: boolean;
}) {
  if (ajustements.length === 0 && !peutAjuster) return null;
  return (
    <Carte className="space-y-3 p-4" data-ajustements-challenge>
      <h2 className="text-sm font-semibold">Bonus et malus</h2>
      {ajustements.length === 0 ? (
        <p className="text-sm text-texte-doux">Aucun bonus ni malus pour l&apos;instant.</p>
      ) : (
        <ul className="divide-y divide-bordure text-sm">
          {ajustements.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2" data-ajustement={a.id}>
              <span className={`w-14 shrink-0 text-right font-extrabold ${a.points > 0 ? "text-succes" : "text-danger"}`}>
                {a.points > 0 ? `+${a.points}` : a.points}
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{a.participant}</span> — {a.motif}
                <span className="ml-2 text-xs text-texte-doux">{formaterDate(a.creeLe)}</span>
              </span>
              {peutAjuster ? <Retirer challengeId={challengeId} ajustementId={a.id} /> : null}
            </li>
          ))}
        </ul>
      )}
      {peutAjuster ? <Formulaire challengeId={challengeId} participants={participants} /> : null}
    </Carte>
  );
}

function Retirer({ challengeId, ajustementId }: { challengeId: string; ajustementId: string }) {
  const [enCours, demarrer] = useTransition();
  return (
    <Bouton
      type="button"
      taille="sm"
      disabled={enCours}
      onClick={() => demarrer(() => retirerAjustementChallengeAction(challengeId, ajustementId))}
      aria-label="Retirer ce bonus ou malus"
    >
      {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
      Retirer
    </Bouton>
  );
}

function Formulaire({ challengeId, participants }: { challengeId: string; participants: { id: string; nom: string }[] }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [etat, envoyer, enEnvoi] = useActionState(ajouterAjustementChallengeAction.bind(null, challengeId), null);
  const dejaTraite = useRef<string | null>(null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  useEffect(() => {
    if (!etat?.succes || !etat.id || dejaTraite.current === etat.id) return;
    dejaTraite.current = etat.id;
    setOuvert(false);
    router.refresh();
  }, [etat, router]);

  if (!ouvert) {
    return (
      <div className="flex justify-end">
        <Bouton type="button" taille="sm" onClick={() => setOuvert(true)} data-ajouter-ajustement>
          <Plus className="size-4" />
          Ajouter un bonus / malus
        </Bouton>
      </div>
    );
  }
  return (
    <form action={envoyer} className="space-y-3 rounded-xl border border-bordure p-4" data-formulaire-ajustement>
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <ChampFormulaire id="ajustement-participant" libelle="Participant" obligatoire erreurs={erreurs?.utilisateurId}>
          <ListeChoix
            id="ajustement-participant"
            name="utilisateurId"
            options={participants.map((p) => ({ valeur: p.id, libelle: p.nom }))}
            libelleVide="Choisissez"
          />
        </ChampFormulaire>
        <ChampFormulaire id="ajustement-points" libelle="Points (+ ou −)" obligatoire erreurs={erreurs?.points}>
          <Champ id="ajustement-points" name="points" type="number" step={1} required placeholder="+1" />
        </ChampFormulaire>
      </div>
      <ChampFormulaire id="ajustement-motif" libelle="Motif" obligatoire erreurs={erreurs?.motif}>
        <Champ id="ajustement-motif" name="motif" required maxLength={200} placeholder="RDV physique" />
      </ChampFormulaire>
      <div className="flex justify-end gap-2">
        <Bouton type="button" onClick={() => setOuvert(false)} disabled={enEnvoi}>
          Annuler
        </Bouton>
        <Bouton type="submit" variante="principal" disabled={enEnvoi}>
          {enEnvoi ? <Loader2 className="size-4 animate-spin" /> : null}
          Ajouter
        </Bouton>
      </div>
    </form>
  );
}
