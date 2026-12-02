"use client";

/**
 * =============================================================================
 *  « Mon analyse » : réussites, blocages, priorités (lot 10f)
 * =============================================================================
 *  La personne écrit SON point. « Enregistrer » garde un brouillon ;
 *  « Envoyer » (possible dès le vendredi) fige ses chiffres et le transmet à
 *  sa ligne. Tant qu'il n'est pas validé, elle peut encore le corriger ;
 *  validé, il est verrouillé — l'écran le montre en lecture seule, et le
 *  service refuserait de toute façon.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, ZoneTexte } from "@/components/ui/primitives";
import { enregistrerMonPoint, envoyerMonPoint } from "@/app/pilotage/point-hebdo/actions";
import { ListeManques } from "@/components/manques/liste-manques";
import type { ManqueAffiche } from "@/lib/manques";

type Zone = "reussites" | "blocages" | "priorites";

const ZONES: { cle: Zone; libelle: string; libelleAutre: string; aide: string }[] = [
  { cle: "reussites", libelle: "Mes réussites", libelleAutre: "Réussites", aide: "Ce qui a marché, ce dont vous êtes fier." },
  { cle: "blocages", libelle: "Mes blocages", libelleAutre: "Blocages", aide: "Ce qui a freiné, et ce dont vous avez besoin." },
  {
    cle: "priorites",
    libelle: "Mes priorités de la semaine prochaine",
    libelleAutre: "Priorités de la semaine suivante",
    aide: "Trois priorités au plus, concrètes.",
  },
];

export function FormulairePoint({
  estMoi,
  semaine,
  initial,
  ecrire,
  envoyer,
  dejaEnvoye,
  envoiOuvert,
  ouvertureEnvoi,
}: {
  estMoi: boolean;
  semaine: string;
  initial: Record<Zone, string>;
  ecrire: boolean;
  envoyer: boolean;
  dejaEnvoye: boolean;
  envoiOuvert: boolean;
  ouvertureEnvoi: string;
}) {
  const router = useRouter();
  const [valeurs, setValeurs] = useState(initial);
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);
  const [manques, setManques] = useState<ManqueAffiche[]>([]);

  function agir(envoi: boolean) {
    setMessage(null);
    demarrer(async () => {
      const entree = { semaine, ...valeurs };
      const resultat = envoi ? await envoyerMonPoint(entree) : await enregistrerMonPoint(entree);
      setManques(resultat.succes ? [] : (resultat.manques ?? []));
      setMessage(
        resultat.succes
          ? { ton: "succes", texte: resultat.message ?? "Enregistré." }
          : { ton: "danger", texte: resultat.message },
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-3">
        {ZONES.map((zone) => (
          <label key={zone.cle} className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-texte">{estMoi ? zone.libelle : zone.libelleAutre}</span>
            {ecrire ? <span className="text-xs text-texte-doux">{zone.aide}</span> : null}
            {ecrire ? (
              <ZoneTexte
                rows={6}
                maxLength={4000}
                value={valeurs[zone.cle]}
                onChange={(evenement) => setValeurs({ ...valeurs, [zone.cle]: evenement.target.value })}
              />
            ) : (
              <p className="min-h-24 rounded-lg border border-bordure bg-surface-basse px-3 py-2 text-sm leading-relaxed whitespace-pre-line text-texte">
                {valeurs[zone.cle] || <span className="text-texte-faible">—</span>}
              </p>
            )}
          </label>
        ))}
      </div>

      {ecrire ? (
        <div className="flex flex-wrap items-center gap-3">
          <Bouton type="button" onClick={() => agir(false)} disabled={enCours}>
            {dejaEnvoye ? "Enregistrer la correction" : "Enregistrer le brouillon"}
          </Bouton>
          {!dejaEnvoye ? (
            <Bouton
              type="button"
              variante="principal"
              onClick={() => agir(true)}
              disabled={enCours || !envoyer}
              title={envoiOuvert ? undefined : `Un point s'envoie à partir du ${ouvertureEnvoi}.`}
            >
              Envoyer mon point
            </Bouton>
          ) : null}
          {enCours ? <Loader2 aria-hidden className="size-4 animate-spin text-marque-texte" /> : null}
          {!envoiOuvert && !dejaEnvoye ? (
            <span className="text-xs text-texte-doux">L&apos;envoi s&apos;ouvre le {ouvertureEnvoi}.</span>
          ) : null}
          {message ? (
            <span role={message.ton === "danger" ? "alert" : "status"} className={message.ton === "danger" ? "text-sm text-danger" : "text-sm text-succes"}>
              {message.texte}
            </span>
          ) : null}
        </div>
      ) : null}
      {manques.length > 0 ? (
        <ListeManques titre="Pour le corriger :" manques={manques} cleAction="point-hebdo" surLeve={() => undefined} />
      ) : null}
    </div>
  );
}
