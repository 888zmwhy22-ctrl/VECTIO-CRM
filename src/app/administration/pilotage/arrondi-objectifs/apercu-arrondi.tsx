"use client";

/**
 * L'aperçu de l'arrondi : une ligne par objectif annuel, ses mois avant et
 * après. Le bouton n'écrit qu'après une confirmation.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ApercuArrondi as Apercu } from "@/lib/services/arrondi-objectifs";
import { arrondirObjectifs } from "@/app/administration/pilotage/actions";

export function ApercuArrondi({ apercu }: { apercu: Apercu }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [confirme, setConfirme] = useState(false);
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  function convertir() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await arrondirObjectifs();
      setMessage(
        resultat.succes ? { ton: "succes", texte: resultat.message ?? "Fait." } : { ton: "danger", texte: resultat.message },
      );
      setConfirme(false);
      router.refresh();
    });
  }

  if (apercu.lignes.length === 0) {
    return (
      <Carte>
        {message ? <p role="status" className="border-b border-bordure px-5 py-2.5 text-xs text-succes">{message.texte}</p> : null}
        <EtatVide
          titre="Rien à arrondir"
          description="Chaque mois qui a un objectif a déjà sa valeur entière. Les nouveaux objectifs se fixent directement par mois."
          rienAFaire
        />
      </Carte>
    );
  }

  return (
    <Carte>
      <EnTeteCarte
        titre={`${apercu.mois} mois à arrondir, sur ${apercu.lignes.length} objectif${apercu.lignes.length > 1 ? "s" : ""} annuel${apercu.lignes.length > 1 ? "s" : ""}`}
        sousTitre={`${apercu.changes} mois change${apercu.changes > 1 ? "nt" : ""} de valeur (en gras) ; les autres étaient déjà entiers. Les écrans affichent déjà l'après : convertir le fige, chaque ligne au journal.`}
        action={
          confirme ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-texte-doux">Chaque mois sera écrit et journalisé.</span>
              <Bouton type="button" taille="sm" variante="principal" disabled={enCours} onClick={convertir}>
                {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                Confirmer
              </Bouton>
              <Bouton type="button" taille="sm" disabled={enCours} onClick={() => setConfirme(false)}>
                Annuler
              </Bouton>
            </div>
          ) : (
            <Bouton type="button" taille="sm" variante="principal" onClick={() => setConfirme(true)}>
              Convertir
            </Bouton>
          )
        }
      />
      {message ? (
        <p
          role={message.ton === "danger" ? "alert" : "status"}
          className={cn("border-b border-bordure px-5 py-2.5 text-xs", message.ton === "danger" ? "text-danger" : "text-succes")}
        >
          {message.texte}
        </p>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-bordure text-left text-xs font-medium tracking-wide text-texte-faible uppercase">
              <th className="px-4 py-2">Personne · indicateur</th>
              <th className="px-3 py-2">Mois : avant → après</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-bordure align-top">
            {apercu.lignes.map((ligne) => (
              <tr key={ligne.objectifId} data-arrondi={ligne.objectifId}>
                <td className="px-4 py-2 whitespace-nowrap">
                  <span className="font-medium text-texte">{ligne.personne}</span>
                  <span className="block text-xs text-texte-faible">
                    {ligne.indicateur} · {ligne.annee}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-texte-doux tabular-nums">
                    {ligne.mois.map((m) => (
                      <li key={m.mois} className={m.change ? "font-semibold text-texte" : undefined}>
                        {m.mois} : {m.avant} → {m.apres}
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Carte>
  );
}
