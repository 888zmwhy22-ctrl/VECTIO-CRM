"use client";

/**
 * =============================================================================
 *  L'email d'information RGPD — un aperçu, puis un clic (lot 10e)
 * =============================================================================
 *  JAMAIS D'ENVOI AUTOMATIQUE : on voit à qui l'email part et ce qu'il dit,
 *  puis on clique « Envoyer ». L'adresse lue dans un CV peut être fausse ; si
 *  elle l'est, on la corrige sur la fiche, et l'aperçu se refait.
 *
 *  Monté sur la fiche candidat (ancre `#information-rgpd`, où mène l'alerte
 *  de « Ma journée ») et dans la confirmation du sourcing éclair.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail, ShieldAlert, ShieldCheck } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeManques } from "@/components/manques/liste-manques";
import { cn, formaterDate, formaterDateHeure } from "@/lib/utils";
import type { EtatInformationRgpd } from "@/lib/information-rgpd";
import type { ApercuInformation } from "@/lib/services/information-rgpd";
import { envoyerInformationRgpd, lireApercuInformation } from "@/app/candidats/sourcing/actions";

export function InformationRgpd({
  candidatId,
  etat,
  avantLe,
  envoyeeLe,
  envoyeeA,
  lectureSeule = false,
  compact = false,
}: {
  candidatId: string;
  etat: EtatInformationRgpd;
  avantLe: Date | null;
  envoyeeLe: Date | null;
  envoyeeA: string | null;
  lectureSeule?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [apercu, setApercu] = useState<ApercuInformation | null>(null);
  const [message, setMessage] = useState<{ ton: "succes" | "erreur"; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();

  function preparer() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await lireApercuInformation(candidatId);
      if (resultat.succes) setApercu(resultat.donnees);
      else setMessage({ ton: "erreur", texte: resultat.message });
    });
  }

  function envoyer() {
    if (!apercu?.destinataire) return;
    const destinataire = apercu.destinataire;
    demarrer(async () => {
      const resultat = await envoyerInformationRgpd(candidatId, destinataire);
      if (resultat.succes) {
        setApercu(null);
        setMessage({ ton: "succes", texte: `Email d'information envoyé à ${resultat.donnees.destinataire}.` });
        router.refresh();
      } else {
        setMessage({ ton: "erreur", texte: resultat.message });
      }
    });
  }

  const enRetard = etat === "EN_RETARD";

  return (
    <div
      id="information-rgpd"
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-4",
        enRetard ? "border-danger/45 bg-danger-doux" : "border-bordure bg-surface-basse",
        compact && "p-3",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {etat === "ENVOYEE" ? (
          <ShieldCheck className="size-4 text-succes" aria-hidden />
        ) : (
          <ShieldAlert className={cn("size-4", enRetard ? "text-danger" : "text-attention")} aria-hidden />
        )}
        <span className="text-sm font-semibold text-texte">Information RGPD du candidat</span>
        <span className={cn("text-xs", enRetard ? "font-semibold text-danger" : "text-texte-doux")}>
          {etat === "ENVOYEE" && envoyeeLe
            ? `envoyée le ${formaterDateHeure(envoyeeLe)}${envoyeeA ? ` à ${envoyeeA}` : ""}`
            : etat === "EN_RETARD"
              ? `en retard : due avant le ${formaterDate(avantLe)}`
              : etat === "A_ENVOYER"
                ? `à envoyer avant le ${formaterDate(avantLe)}`
                : "aucune échéance (fiche antérieure au sourcing éclair)"}
        </span>
        {!lectureSeule && !apercu ? (
          <Bouton type="button" taille="sm" className="ml-auto" onClick={preparer} disabled={enCours}>
            {enCours ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Mail className="size-3.5" aria-hidden />}
            {etat === "ENVOYEE" ? "Renvoyer…" : "Préparer l'email…"}
          </Bouton>
        ) : null}
      </div>

      {apercu ? (
        <div className="flex flex-col gap-3 rounded-lg border border-bordure bg-surface p-3">
          <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-texte-doux">À</dt>
            <dd className="font-semibold text-texte">{apercu.destinataire ?? "—"}</dd>
            <dt className="text-texte-doux">Objet</dt>
            <dd className="text-texte">{apercu.objet}</dd>
          </dl>
          <pre className="max-h-72 overflow-auto rounded-md bg-surface-basse p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-texte">
            {apercu.corps}
          </pre>
          {apercu.blocages.length > 0 ? (
            <>
              <p role="alert" className="text-sm text-danger">
                Envoi impossible : {apercu.blocages.join(" ; ")}.
              </p>
              {/* Lot « Débloquer en un clic » : l'adresse se complète ici, et
                  l'aperçu se refait aussitôt avec elle. */}
              <ListeManques
                manques={apercu.manques}
                cleAction={`information-rgpd:${candidatId}`}
                surLeve={() => {
                  router.refresh();
                  preparer();
                }}
              />
            </>
          ) : (
            <p className="text-xs text-texte-doux">
              Vérifiez l&apos;adresse : un email parti ne se rattrape pas. Il partira de votre boîte Microsoft.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Bouton type="button" variante="principal" onClick={envoyer} disabled={enCours || apercu.blocages.length > 0}>
              {enCours ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Mail className="size-4" aria-hidden />}
              Envoyer
            </Bouton>
            <Bouton type="button" onClick={() => setApercu(null)} disabled={enCours}>
              Annuler
            </Bouton>
          </div>
        </div>
      ) : null}

      {message ? (
        <p role={message.ton === "erreur" ? "alert" : "status"} className={cn("text-sm", message.ton === "erreur" ? "text-danger" : "text-succes")}>
          {message.texte}
        </p>
      ) : null}
    </div>
  );
}
