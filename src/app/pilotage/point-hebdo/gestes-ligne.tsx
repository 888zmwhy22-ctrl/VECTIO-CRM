"use client";

/**
 * =============================================================================
 *  Ce que fait la ligne hiérarchique sur un point (lot 10f)
 * =============================================================================
 *  Commenter et valider un point envoyé ; rouvrir un point validé, avec un
 *  motif ; déclarer une semaine « non concernée » (congés, absence…), ou
 *  revenir dessus. Les boutons n'apparaissent que pour ce que le service
 *  permettrait — et le service revérifie tout, ligne hiérarchique comprise.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { MOTIFS_NON_CONCERNE } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";
import {
  annulerNonConcerne,
  commenterPoint,
  declarerNonConcerne,
  rouvrirPoint,
  validerPoint,
} from "@/app/pilotage/point-hebdo/actions";

type Gestes = {
  commenter: boolean;
  valider: boolean;
  rouvrir: boolean;
  declarerNonConcerne: boolean;
  annulerNonConcerne: boolean;
};

export function GestesLigne({
  personneId,
  semaine,
  prenom,
  commentaireInitial,
  gestes,
  aLaPlaceDe,
}: {
  personneId: string;
  semaine: string;
  prenom: string;
  commentaireInitial: string;
  gestes: Gestes;
  aLaPlaceDe: string | null;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [commentaire, setCommentaire] = useState(commentaireInitial);
  const [motifReouverture, setMotifReouverture] = useState("");
  const [motifAbsence, setMotifAbsence] = useState("CONGES");
  const [precision, setPrecision] = useState("");
  const [ouvert, setOuvert] = useState<"rouvrir" | "absence" | null>(null);
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);
  const designation = { personneId, semaine };

  function agir(appel: () => Promise<ResultatAction>) {
    setMessage(null);
    demarrer(async () => {
      const resultat = await appel();
      setMessage(
        resultat.succes
          ? { ton: "succes", texte: resultat.message ?? "Enregistré." }
          : { ton: "danger", texte: resultat.message },
      );
      if (resultat.succes) setOuvert(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {gestes.commenter || gestes.valider ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-texte">Votre commentaire pour {prenom}</span>
          <ZoneTexte rows={3} maxLength={4000} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
        </label>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {gestes.valider ? (
          <Bouton
            type="button"
            variante="principal"
            disabled={enCours}
            onClick={() => agir(() => validerPoint({ ...designation, commentaire }))}
          >
            {aLaPlaceDe ? `Valider à la place de ${aLaPlaceDe}` : "Valider le point"}
          </Bouton>
        ) : null}
        {gestes.commenter ? (
          <Bouton type="button" disabled={enCours} onClick={() => agir(() => commenterPoint({ ...designation, commentaire }))}>
            Enregistrer le commentaire
          </Bouton>
        ) : null}
        {gestes.rouvrir ? (
          <Bouton type="button" disabled={enCours} onClick={() => setOuvert(ouvert === "rouvrir" ? null : "rouvrir")}>
            Rouvrir le point…
          </Bouton>
        ) : null}
        {gestes.declarerNonConcerne ? (
          <Bouton
            type="button"
            variante="fantome"
            disabled={enCours}
            onClick={() => setOuvert(ouvert === "absence" ? null : "absence")}
          >
            Semaine non concernée…
          </Bouton>
        ) : null}
        {gestes.annulerNonConcerne ? (
          <Bouton type="button" disabled={enCours} onClick={() => agir(() => annulerNonConcerne(designation))}>
            Remettre « à remplir »
          </Bouton>
        ) : null}
        {enCours ? <Loader2 aria-hidden className="size-4 animate-spin text-marque-texte" /> : null}
        {message ? (
          <span role={message.ton === "danger" ? "alert" : "status"} className={message.ton === "danger" ? "text-sm text-danger" : "text-sm text-succes"}>
            {message.texte}
          </span>
        ) : null}
      </div>

      {ouvert === "rouvrir" ? (
        <div className="flex flex-col gap-2 rounded-lg border border-bordure bg-surface-basse p-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-texte">Motif (facultatif)</span>
            <span className="text-xs text-texte-doux">
              Donné, il est inscrit au journal. Le point repasse « rempli » ; ses chiffres restent ceux de l&apos;envoi.
            </span>
            <Champ maxLength={300} value={motifReouverture} onChange={(e) => setMotifReouverture(e.target.value)} />
          </label>
          <div>
            <Bouton
              type="button"
              variante="danger"
              disabled={enCours}
              onClick={() => agir(() => rouvrirPoint({ ...designation, motif: motifReouverture }))}
            >
              Rouvrir
            </Bouton>
          </div>
        </div>
      ) : null}

      {ouvert === "absence" ? (
        <div className="flex flex-col gap-3 rounded-lg border border-bordure bg-surface-basse p-4 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1.5 sm:w-64">
            <span id="libelle-motif-absence" className="text-sm font-semibold text-texte">
              Motif (facultatif)
            </span>
            <ListeChoix
              aria-labelledby="libelle-motif-absence"
              options={MOTIFS_NON_CONCERNE}
              valeur={motifAbsence}
              surChangement={setMotifAbsence}
            />
          </div>
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-sm font-semibold text-texte">Précision (facultative)</span>
            <Champ maxLength={80} value={precision} onChange={(e) => setPrecision(e.target.value)} />
          </label>
          <Bouton
            type="button"
            disabled={enCours}
            onClick={() => agir(() => declarerNonConcerne({ ...designation, motif: motifAbsence, precision }))}
          >
            Déclarer non concernée
          </Bouton>
        </div>
      ) : null}
    </div>
  );
}
