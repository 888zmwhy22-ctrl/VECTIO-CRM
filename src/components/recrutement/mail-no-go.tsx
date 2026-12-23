"use client";

/**
 * Le mail de réponse négative (no go), depuis la fiche d'un candidat écarté
 * (23/12/2026). On choisit un modèle : le lien `mailto:` ouvre la messagerie,
 * pré-remplie (destinataire, objet, texte). LE CRM N'ENVOIE RIEN (règle 25) ;
 * « Marquer comme envoyé » garde la trace du geste.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { Bouton, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import type { MailNoGoDuCandidat } from "@/lib/services/mails-no-go";
import type { ResultatAction } from "@/lib/validations";
import { formaterDate } from "@/lib/utils";

export function CarteMailNoGo({
  mail,
  marquer,
  peutMarquer,
}: {
  mail: MailNoGoDuCandidat;
  marquer: () => Promise<ResultatAction>;
  peutMarquer: boolean;
}) {
  const router = useRouter();
  const [choisi, setChoisi] = useState(mail.modeles[0]?.id ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [attente, demarrer] = useTransition();
  const modele = mail.modeles.find((m) => m.id === choisi) ?? null;

  return (
    <Carte data-mail-no-go="">
      <EnTeteCarte
        titre="Réponse négative (no go)"
        sousTitre="Le mail s'ouvre dans votre messagerie, pré-rempli. Le CRM n'envoie rien."
      />
      <div className="space-y-3 px-5 py-4 text-sm">
        {mail.modeles.length === 0 ? (
          <p className="text-texte-doux">Aucun modèle de mail : les Founders les créent dans Administration › Modèles de mail no go.</p>
        ) : !mail.email ? (
          <p className="text-texte-doux">Ce candidat n&apos;a pas d&apos;adresse e-mail : renseignez-la sur la fiche pour lui répondre.</p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[14rem] flex-1">
              <ListeChoix
                id="modeleNoGo"
                name="modeleNoGo"
                options={mail.modeles.map((m) => ({ valeur: m.id, libelle: m.nom }))}
                valeurInitiale={choisi}
                surChangement={(valeur) => setChoisi(valeur)}
              />
            </div>
            {modele?.lien ? (
              <a
                href={modele.lien}
                data-lien-mail-no-go=""
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-bordure bg-surface-haute px-4 font-medium text-texte hover:bg-bordure"
              >
                <Mail className="size-4" /> Ouvrir le mail
              </a>
            ) : null}
          </div>
        )}
        {mail.envoyeLe ? (
          <p className="text-texte-doux" data-mail-no-go-envoye="">
            Marqué envoyé le {formaterDate(mail.envoyeLe)}
            {mail.envoyePar ? ` par ${mail.envoyePar}` : ""}.
          </p>
        ) : peutMarquer && mail.email && mail.modeles.length > 0 ? (
          <Bouton
            taille="sm"
            disabled={attente}
            onClick={() =>
              demarrer(async () => {
                const resultat = await marquer();
                if (!resultat.succes) setMessage(resultat.message);
                else router.refresh();
              })
            }
          >
            {attente ? "Enregistrement…" : "Marquer comme envoyé"}
          </Bouton>
        ) : null}
        {message ? <p className="text-danger">{message}</p> : null}
      </div>
    </Carte>
  );
}
