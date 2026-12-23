"use client";

/**
 * Les réglages généraux, une seule ligne pour tout le groupe (renommés le
 * 23/12/2026) : jour du point hebdo, pas de double appel, appels à Claude, et
 * l'annonce des ouvertures. Les seuils de charge, leurs exceptions par
 * personne et les probabilités d'aboutir sont retirés. Le service valide et
 * journalise ; l'écran ne fait que transmettre.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { JOURS_POINT_HEBDO } from "@/lib/referentiels";
import { cn } from "@/lib/utils";
import { modifierReglageGeneral } from "@/app/administration/pilotage/actions";

export function FormulairesReglages({
  general,
}: {
  general: {
    jourPointHebdo: number;
    annoncerOuverturesAuGroupe: boolean;
    joursReservationEchange: number;
    joursReservationSansReponse: number;
    plafondIaDollarsMois: number;
    alerteIaDollarsMois: number;
  };
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [valeurs, setValeurs] = useState({
    jourPointHebdo: String(general.jourPointHebdo),
    joursReservationEchange: String(general.joursReservationEchange),
    joursReservationSansReponse: String(general.joursReservationSansReponse),
    plafondIaDollarsMois: String(general.plafondIaDollarsMois),
    alerteIaDollarsMois: String(general.alerteIaDollarsMois),
  });
  const [annoncerAuGroupe, setAnnoncerAuGroupe] = useState(general.annoncerOuverturesAuGroupe);
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  function enregistrerGeneral() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await modifierReglageGeneral({ ...valeurs, annoncerOuverturesAuGroupe: annoncerAuGroupe });
      setMessage(
        resultat.succes
          ? { ton: "succes", texte: resultat.message ?? "Enregistré." }
          : { ton: "danger", texte: resultat.message },
      );
      router.refresh();
    });
  }

  return (
    <>
      <Carte>
        <EnTeteCarte titre="Réglages généraux" sousTitre="Ils valent pour tout le groupe." />
        <div className="px-5 pt-4 pb-5" data-bloc-reglage="point-hebdo">
          <p className="text-sm font-semibold text-texte">Point hebdo</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col gap-1.5 text-sm text-texte-doux">
              <span id="libelle-jour-point-hebdo">Jour du point hebdo</span>
              <ListeChoix
                aria-labelledby="libelle-jour-point-hebdo"
                options={JOURS_POINT_HEBDO}
                valeur={valeurs.jourPointHebdo}
                surChangement={(jour) => setValeurs({ ...valeurs, jourPointHebdo: jour })}
              />
            </div>
          </div>
        </div>
        <div className="border-t border-bordure px-5 pt-4 pb-5" data-bloc-reglage="double-appel">
          <p className="text-sm font-semibold text-texte">Pas de double appel</p>
          <p className="mt-0.5 text-xs text-texte-doux">
            Un contact avec qui un collègue a échangé lui est réservé : il sort du mode appel des autres, comptés
            depuis le dernier échange. Après un vrai échange, un rendez-vous pris ou une relance prévue plus loin
            prolonge la réservation jusqu&apos;à sa date. Un contact client n&apos;est jamais dans le mode appel.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Après un vrai échange (jours)
              <Champ
                inputMode="numeric"
                name="joursReservationEchange"
                value={valeurs.joursReservationEchange}
                onChange={(evenement) => setValeurs({ ...valeurs, joursReservationEchange: evenement.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Après un appel ou un message sans réponse (jours)
              <Champ
                inputMode="numeric"
                name="joursReservationSansReponse"
                value={valeurs.joursReservationSansReponse}
                onChange={(evenement) => setValeurs({ ...valeurs, joursReservationSansReponse: evenement.target.value })}
              />
            </label>
          </div>
        </div>
        <div className="border-t border-bordure px-5 pt-4 pb-5" data-bloc-reglage="claude">
          <p className="text-sm font-semibold text-texte">Appels à Claude</p>
          <p className="mt-0.5 text-xs text-texte-doux">
            En dollars par mois, comme Anthropic facture. Plafond atteint, plus aucun appel ne part : le dossier de
            compétences et l&apos;ordre des profils reviennent à la lecture par les règles. L&apos;alerte s&apos;affiche
            dans Ma journée de qui gère les utilisateurs. Zéro coupe Claude.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Plafond mensuel ($)
              <Champ
                inputMode="numeric"
                name="plafondIaDollarsMois"
                value={valeurs.plafondIaDollarsMois}
                onChange={(evenement) => setValeurs({ ...valeurs, plafondIaDollarsMois: evenement.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Alerte à ($)
              <Champ
                inputMode="numeric"
                name="alerteIaDollarsMois"
                value={valeurs.alerteIaDollarsMois}
                onChange={(evenement) => setValeurs({ ...valeurs, alerteIaDollarsMois: evenement.target.value })}
              />
            </label>
          </div>
        </div>
        <div className="border-t border-bordure px-5 pt-4 pb-5" data-bloc-reglage="annonces">
          <label htmlFor="annoncerOuverturesAuGroupe" className="flex cursor-pointer items-start gap-3">
            <input
              id="annoncerOuverturesAuGroupe"
              type="checkbox"
              checked={annoncerAuGroupe}
              onChange={(evenement) => setAnnoncerAuGroupe(evenement.target.checked)}
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-marque"
            />
            <span>
              <span className="text-sm font-semibold text-texte">Annoncer les ouvertures de compte à tout le groupe</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-texte-doux">
                Décoché (par défaut), « Untel a ouvert le compte » ne s&apos;affiche qu&apos;aux personnes de la société du
                compte et à celles rattachées au Groupe : le nom d&apos;un client ne passe pas d&apos;une société à
                l&apos;autre. Coché, toutes les sociétés le reçoivent.
              </span>
            </span>
          </label>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-bordure px-5 py-3">
          {message ? (
            <p role={message.ton === "danger" ? "alert" : "status"} className={cn("text-xs", message.ton === "danger" ? "text-danger" : "text-succes")}>
              {message.texte}
            </p>
          ) : null}
          <Bouton type="button" variante="principal" taille="sm" disabled={enCours} onClick={enregistrerGeneral}>
            {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Enregistrer
          </Bouton>
        </div>
      </Carte>
    </>
  );
}
