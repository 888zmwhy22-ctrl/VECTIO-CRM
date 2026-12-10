"use client";

/**
 * Lot « Flunter » : à quelle issue du CRM répond chaque issue d'appel
 * Flunter. Seules quatre se déduisent (répondeur, ne répond pas, pas
 * intéressé, rappeler) : un rendez-vous ou un besoin se SAISISSENT dans le
 * mode appel, avec leur date et leur compte — une issue ne les fabrique pas.
 */

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ISSUES_APPEL } from "@/lib/referentiels";
import { ISSUES_DEDUCTIBLES } from "@/lib/flunter/issues";
import { enregistrerIssuesFlunter } from "@/app/administration/aide-appel/actions";
import type { ReglageIssuesFlunter } from "@/lib/services/flunter-issues";
import type { ResultatAction } from "@/lib/validations";

const OPTIONS = [
  { valeur: "AUCUNE", libelle: "Aucune (décroché, sans issue)" },
  ...ISSUES_DEDUCTIBLES.map((valeur) => ({ valeur, libelle: ISSUES_APPEL.find((issue) => issue.valeur === valeur)?.libelle ?? valeur })),
  // 10/12/2026 : rien n'est créé à l'import ; l'auteur confirme le P+ dans Ma journée.
  { valeur: "RDV_PRIS", libelle: "RDV pris — à confirmer en P+" },
];

export function IssuesFlunter({ reglage }: { reglage: ReglageIssuesFlunter }) {
  const [etat, action, enCours] = useActionState<ResultatAction | null, FormData>(enregistrerIssuesFlunter, null);

  return (
    <form action={action} className="flex flex-col gap-4 px-5 py-4" data-issues-flunter="">
      {!reglage.configure ? (
        <p className="text-sm text-texte-doux">
          La clé d&apos;API de Flunter n&apos;est pas encore au coffre : la liste de vos issues s&apos;affichera ici dès
          qu&apos;elle y sera. En attendant, une issue se déduit de son libellé — « pas intéressé », « à rappeler »,
          « messagerie », « pas de réponse » —, et toute autre reste sans issue.
        </p>
      ) : null}
      {reglage.messageLecture ? <p className="text-sm text-attention">{reglage.messageLecture}</p> : null}
      {reglage.lignes.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {reglage.lignes.map((ligne) => (
            <li key={ligne.valeur} className="grid items-center gap-3 sm:grid-cols-2">
              <span className="flex flex-wrap items-center gap-2 text-sm text-texte">
                {ligne.libelle}
                {!ligne.active ? <Badge ton="neutre" petit>désactivée dans Flunter</Badge> : null}
                {ligne.parDefaut ? <Badge ton="info" petit>par défaut</Badge> : null}
              </span>
              <input type="hidden" name="valeur" value={ligne.valeur} />
              <input type="hidden" name="cle" value={ligne.cle} />
              <ListeChoix
                name="issue"
                aria-label={`Issue du CRM pour « ${ligne.libelle} »`}
                options={OPTIONS}
                valeurInitiale={ligne.issue ?? "AUCUNE"}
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
