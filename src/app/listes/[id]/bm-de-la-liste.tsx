"use client";

/**
 * Le BM d'une liste et sa fin (lot « Listes par BM », décisions de Louis du
 * 16/12/2026). Changer le BM : un choix, puis un APERÇU qui nomme les
 * contacts dont le compte est attribué à un autre BM, puis « Confirmer ».
 * « Terminer » libère les contacts ; « Rouvrir » est refusé par le service
 * s'il créerait un double, et le message nomme les contacts en cause.
 */

import { useState, useTransition } from "react";
import { Loader2, UserRound } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { ListeChoix } from "@/components/ui/liste-choix";
import { apercuChangementBm, changerBmDeLaListe, retirerSortisDeFlunter, terminerOuRouvrirListe } from "@/app/listes/actions";
import { formaterDate } from "@/lib/utils";

type Choix = { id: string; libelle: string };
type Apercu = { nouveauBm: string; comptesAttribuesAilleurs: { contactId: string; contact: string; compte: string; porteur: string }[] };

export function BmDeLaListe({
  listeId,
  bm,
  termineeLe,
  peutChangerBm,
  peutTerminer,
  choix,
  flunter = null,
  sortiesFlunter = 0,
}: {
  listeId: string;
  bm: Choix | null;
  termineeLe: Date | null;
  peutChangerBm: boolean;
  peutTerminer: boolean;
  choix: Choix[];
  /** Lot 2 : la campagne Flunter de la liste, et les contacts qui attendent d'en sortir. */
  flunter?: { bm: string; aligne: boolean; nom: string } | null;
  sortiesFlunter?: number;
}) {
  const [enCours, demarrer] = useTransition();
  const [visee, setVisee] = useState<string>("");
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ecartes, setEcartes] = useState<{ contactId: string; contact: string; raison: string }[]>([]);
  const [consigne, setConsigne] = useState<string | null>(null);
  const [retrait, setRetrait] = useState<string | null>(null);

  function retirerMaintenant() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await retirerSortisDeFlunter(listeId);
      if (!resultat.succes) setErreur(resultat.message);
      else
        setRetrait(
          `${resultat.donnees.retires} retiré(s) de Flunter${resultat.donnees.restants > 0 ? `, ${resultat.donnees.restants} encore à retirer` : ""}${resultat.donnees.arret ? ` — ${resultat.donnees.arret}` : "."}`,
        );
    });
  }

  function choisir(id: string) {
    setVisee(id);
    setApercu(null);
    setErreur(null);
    if (!id || id === bm?.id) return;
    demarrer(async () => {
      const resultat = await apercuChangementBm(listeId, id);
      if (resultat.succes) setApercu(resultat.donnees);
      else setErreur(resultat.message);
    });
  }

  function confirmer() {
    demarrer(async () => {
      const resultat = await changerBmDeLaListe(listeId, visee);
      if (!resultat.succes) setErreur(resultat.message);
      else {
        setApercu(null);
        setVisee("");
        setConsigne(resultat.donnees.consigneFlunter ?? null);
      }
    });
  }

  function terminerOuRouvrir() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await terminerOuRouvrirListe(listeId, !termineeLe);
      if (!resultat.succes) setErreur(resultat.message);
      else setEcartes(resultat.donnees.ecartes);
    });
  }

  return (
    <section aria-label="BM de la liste" className="rounded-xl border border-bordure bg-surface p-4" data-bm-liste>
      <div className="flex flex-wrap items-center gap-3">
        <UserRound className="size-4 text-texte-faible" />
        <span className="text-sm text-texte-doux">BM de la liste :</span>
        <span className="text-sm font-semibold" data-bm-actuel>
          {bm?.libelle ?? "personne"}
        </span>
        {termineeLe ? (
          <Badge ton="neutre">Terminée le {formaterDate(termineeLe)}</Badge>
        ) : (
          <Badge ton="succes">Active</Badge>
        )}
        <span className="flex-1" />
        {peutChangerBm ? (
          <div className="w-72">
            <ListeChoix
              options={choix.filter((c) => c.id !== bm?.id).map((c) => ({ valeur: c.id, libelle: c.libelle }))}
              valeur={visee}
              surChangement={choisir}
              libelleVide="Changer de BM…"
              desactive={enCours}
            />
          </div>
        ) : null}
        {peutTerminer ? (
          <Bouton variante="secondaire" onClick={terminerOuRouvrir} disabled={enCours} data-terminer-liste>
            {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
            {termineeLe ? "Rouvrir la liste" : "Terminer la liste"}
          </Bouton>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-texte-faible">
        Un contact n&apos;est que dans une seule liste active à la fois.{" "}
        {termineeLe
          ? "Liste terminée : ses contacts sont libres pour une autre liste. La rouvrir revérifie chaque contact."
          : "Terminer la liste libère ses contacts."}
      </p>

      {flunter ? (
        <p className="mt-2 text-sm text-texte-doux" data-campagne-flunter-bm={flunter.aligne ? "alignee" : "a-confirmer"}>
          Campagne Flunter « {flunter.nom} » :{" "}
          {flunter.aligne ? (
            <>propriétaire {flunter.bm}, confirmé par Flunter.</>
          ) : (
            <span className="text-attention">
              propriétaire pas encore confirmé — dans Flunter, campagne « {flunter.nom} » → Propriétaire : {flunter.bm}. Le prochain envoi réessaie.
            </span>
          )}
        </p>
      ) : null}
      {consigne ? (
        <p role="status" className="mt-2 text-sm text-attention" data-consigne-flunter>
          {consigne}
        </p>
      ) : null}
      {sortiesFlunter > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-3" data-sorties-flunter={sortiesFlunter}>
          <span className="text-sm text-attention">
            {sortiesFlunter} contact(s) sorti(s) de la liste sont encore dans sa campagne Flunter.
          </span>
          {peutTerminer ? (
            <Bouton variante="secondaire" onClick={retirerMaintenant} disabled={enCours}>
              Les retirer maintenant
            </Bouton>
          ) : null}
        </div>
      ) : null}
      {retrait ? (
        <p role="status" className="mt-1 text-sm text-texte-doux">
          {retrait}
        </p>
      ) : null}

      {apercu ? (
        <div className="mt-3 space-y-2 rounded-lg border border-bordure bg-fond p-3" data-apercu-bm>
          <p className="text-sm">
            La liste passera à <strong>{apercu.nouveauBm}</strong>. Les résultats déjà saisis restent à leur auteur.
          </p>
          {apercu.comptesAttribuesAilleurs.length > 0 ? (
            <div>
              <p className="text-sm font-medium text-attention">
                {apercu.comptesAttribuesAilleurs.length} contact(s) d&apos;un compte attribué à un autre BM :
              </p>
              <ul className="mt-1 max-h-48 list-disc overflow-auto pl-5 text-sm text-texte-doux">
                {apercu.comptesAttribuesAilleurs.map((ligne) => (
                  <li key={ligne.contactId}>
                    {ligne.contact} — {ligne.compte}, attribué à {ligne.porteur}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-texte-doux">Aucun contact d&apos;un compte attribué à un autre BM.</p>
          )}
          <div className="flex gap-2">
            <Bouton onClick={confirmer} disabled={enCours}>
              Confirmer le changement
            </Bouton>
            <Bouton variante="secondaire" onClick={() => choisir("")} disabled={enCours}>
              Annuler
            </Bouton>
          </div>
        </div>
      ) : null}
      {ecartes.length > 0 ? (
        <div className="mt-3 rounded-lg border border-bordure bg-fond p-3 text-sm" data-ecartes-reouverture>
          <p className="font-medium">Liste rouverte. {ecartes.length} contact(s) en sont sortis :</p>
          <ul className="mt-1 max-h-48 list-disc overflow-auto pl-5 text-texte-doux">
            {ecartes.map((e) => (
              <li key={e.contactId}>
                {e.contact} — {e.raison}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {erreur ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {erreur}
        </p>
      ) : null}
    </section>
  );
}
