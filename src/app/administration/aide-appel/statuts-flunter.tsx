"use client";

/**
 * 10/12/2026 : à quel statut de contact du CRM répond chaque statut de lead
 * Flunter. « Ne rien changer » laisse le statut du CRM tel quel ; l'opposition
 * au démarchage ne se déduit jamais d'un statut Flunter (règle 4).
 */

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { STATUTS_CONTACT } from "@/lib/referentiels";
import { STATUTS_DEDUCTIBLES } from "@/lib/flunter/statuts";
import { enregistrerStatutsFlunter } from "@/app/administration/aide-appel/actions";
import type { ReglageStatutsFlunter } from "@/lib/services/flunter-statuts";
import type { ResultatAction } from "@/lib/validations";

const OPTIONS = [
  { valeur: "AUCUN", libelle: "Ne rien changer" },
  ...STATUTS_DEDUCTIBLES.map((valeur) => ({ valeur, libelle: STATUTS_CONTACT.find((statut) => statut.valeur === valeur)?.libelle ?? valeur })),
];

export function StatutsFlunter({ reglage }: { reglage: ReglageStatutsFlunter }) {
  const [etat, action, enCours] = useActionState<ResultatAction | null, FormData>(enregistrerStatutsFlunter, null);

  return (
    <form action={action} className="flex flex-col gap-4 px-5 py-4" data-statuts-flunter="">
      {!reglage.configure ? (
        <p className="text-sm text-texte-doux">
          La clé d&apos;API de Flunter n&apos;est pas encore au coffre : seuls les statuts de base sont listés. Vos
          statuts personnalisés (« Warm lead »…) s&apos;afficheront ici dès qu&apos;elle y sera ; en attendant, un statut
          se déduit de son libellé, et tout autre ne change rien.
        </p>
      ) : null}
      {reglage.messageLecture ? <p className="text-sm text-attention">{reglage.messageLecture}</p> : null}
      {reglage.lignes.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {reglage.lignes.map((ligne) => (
            <li key={ligne.cle} className="grid items-center gap-3 sm:grid-cols-2">
              <span className="flex flex-wrap items-center gap-2 text-sm text-texte">
                {ligne.libelle}
                {!ligne.active ? <Badge ton="neutre" petit>désactivé dans Flunter</Badge> : null}
                {ligne.parDefaut ? <Badge ton="info" petit>par défaut</Badge> : null}
              </span>
              <input type="hidden" name="cle" value={ligne.cle} />
              <input type="hidden" name="libelle" value={ligne.libelle} />
              <ListeChoix
                name="statut"
                aria-label={`Statut du CRM pour « ${ligne.libelle} »`}
                options={OPTIONS}
                valeurInitiale={ligne.statut ?? "AUCUN"}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {reglage.lignes.length > 0 ? (
        <div className="flex items-center gap-3">
          <Bouton type="submit" variante="principal" disabled={enCours}>
            {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            Enregistrer la correspondance
          </Bouton>
          {etat ? (
            <span role="status" className={etat.succes ? "text-sm text-succes" : "text-sm text-danger"}>
              {etat.message}
            </span>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
