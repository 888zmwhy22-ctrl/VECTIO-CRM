"use client";

/**
 * « Envoyer à Flunter » (décisions de Louis du 08/12/2026) : la liste devient
 * la campagne d'appel de qui clique. Le compte rendu NOMME chaque contact qui
 * ne part pas, avec sa raison — opposé au démarchage, sans numéro français
 * valide, ou refusé par Flunter (règle 26) —, et dit quand une panne a arrêté
 * l'envoi en route.
 *
 * DEPUIS LE 14/12/2026, L'ENVOI SE FAIT PAR LOTS (incident WJ4N3DHG : une
 * liste de 1 430 contacts mourait vers 490, coupée par Azure) : un clic, et
 * l'écran enchaîne les lots jusqu'au bout de la liste en disant où il en est
 * (« 300 sur 1 120… »). Une coupure ne perd que le lot en cours : « Reprendre »
 * repart du dernier rang atteint, et ce qui est déjà parti compte « déjà
 * présent » sans être recréé.
 */

import { useState } from "react";
import { Loader2, PhoneOutgoing, RotateCw } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { envoyerListeVersFlunter } from "@/app/listes/actions";
import { contactsTraites, cumulerLots, grouperEcartes, type BilanDeLot } from "@/lib/flunter/lots";
import { formaterDate } from "@/lib/utils";

type Etat = {
  bilan: BilanDeLot | null;
  /** Le rang d'où reprendre après une coupure ; `null` si rien n'est à reprendre. */
  reprise: number | null;
  erreur: string | null;
};

const nombre = (valeur: number) => valeur.toLocaleString("fr-FR");

export function EnvoiFlunter({ listeId, dernierEnvoiLe }: { listeId: string; dernierEnvoiLe: Date | null }) {
  const [enCours, setEnCours] = useState(false);
  const [etat, setEtat] = useState<Etat>({ bilan: null, reprise: null, erreur: null });

  async function envoyer(depuis: number, cumulInitial: BilanDeLot | null) {
    setEnCours(true);
    let cumul = cumulInitial;
    let rang = depuis;
    setEtat({ bilan: cumul, reprise: null, erreur: null });
    try {
      for (;;) {
        const resultat = await envoyerListeVersFlunter(listeId, rang);
        if (!resultat.succes) {
          setEtat({ bilan: cumul, reprise: cumul ? rang : null, erreur: resultat.message });
          return;
        }
        cumul = cumulerLots(cumul, resultat.bilan);
        const fini = resultat.bilan.suivant === null;
        setEtat({ bilan: cumul, reprise: resultat.bilan.interrompu ? resultat.bilan.suivant : null, erreur: null });
        if (fini || resultat.bilan.interrompu) return;
        rang = resultat.bilan.suivant ?? rang;
      }
    } catch {
      // La requête d'un lot n'a pas abouti (réseau, serveur redémarré) : ce
      // qui est parti est en base, on reprend du dernier rang connu.
      setEtat({
        bilan: cumul,
        reprise: rang,
        erreur: "L'envoi s'est arrêté en route. Ce qui est parti est gardé : reprenez, il continuera où il s'est arrêté.",
      });
    } finally {
      setEnCours(false);
    }
  }

  const { bilan, reprise, erreur } = etat;
  const traites = bilan ? contactsTraites(bilan) : 0;

  return (
    <div className="space-y-2" data-envoi-flunter="">
      <div className="flex flex-wrap items-center gap-2">
        <Bouton type="button" disabled={enCours} aria-busy={enCours} onClick={() => void envoyer(0, null)}>
          {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <PhoneOutgoing aria-hidden className="size-4" />}
          {dernierEnvoiLe ? "Renvoyer à Flunter" : "Envoyer à Flunter"}
        </Bouton>
        {reprise !== null && !enCours ? (
          <Bouton type="button" variante="secondaire" onClick={() => void envoyer(reprise, bilan)} data-flunter-reprendre={reprise}>
            <RotateCw aria-hidden className="size-4" />
            Reprendre l&apos;envoi
          </Bouton>
        ) : null}
        {dernierEnvoiLe ? <span className="text-xs text-texte-faible">Dernier envoi le {formaterDate(dernierEnvoiLe)}</span> : null}
      </div>
      {enCours ? (
        <p role="status" className="text-sm text-texte-doux" data-flunter-progression={`${traites}/${bilan?.total ?? 0}`}>
          {bilan ? `${nombre(traites)} sur ${nombre(bilan.total)} contacts envoyés…` : "Préparation de l'envoi…"} Gardez cette page ouverte.
        </p>
      ) : null}
      {erreur ? (
        <p role="alert" className="text-sm text-danger">
          {erreur}
        </p>
      ) : null}
      {bilan && !enCours ? (
        <div role="status" className="space-y-2 text-sm text-texte-doux">
          <p>
            {bilan.campagneCreee ? "Campagne créée dans Flunter · " : ""}
            {bilan.suivant === null ? `${nombre(bilan.total)} contacts traités · ` : `${nombre(traites)} sur ${nombre(bilan.total)} traités · `}
            <strong className="text-texte">{bilan.ajoutes}</strong> ajouté(s) · {bilan.dejaPresents} déjà présent(s) · {bilan.retires} retiré(s)
            {bilan.ecartes.length > 0 ? ` · ${bilan.ecartes.length} non envoyé(s) :` : "."}
          </p>
          <p data-flunter-contexte>
            {bilan.contextesEcrits > 0 ? `Contexte CRM écrit sur ${bilan.contextesEcrits} contact(s) dans Flunter.` : "Aucun contexte CRM à écrire."}
            {bilan.champsCrees.length > 0 ? ` Champs créés dans Flunter : ${bilan.champsCrees.join(", ")}.` : ""}
            {bilan.messageContexte ? ` ${bilan.messageContexte}` : ""}
          </p>
          {bilan.interrompu ? (
            <p role="alert" className="text-sm text-attention">
              Flunter a arrêté l&apos;envoi en route{bilan.arret ? ` : ${bilan.arret}` : "."} Ce qui est parti est gardé : reprenez l&apos;envoi
              plus tard, il continuera où il s&apos;est arrêté.
            </p>
          ) : null}
          {bilan.ecartes.length > 0 ? (
            <div className="max-h-80 space-y-3 overflow-y-auto rounded-lg border border-bordure bg-surface-basse px-4 py-3" data-flunter-ecartes={bilan.ecartes.length}>
              {/* Groupés par raison (21/12/2026) : « déjà dans une autre
                  campagne » et « déjà rencontré » en tête. */}
              {grouperEcartes(bilan.ecartes).map((groupe) => (
                <section key={groupe.code} data-flunter-groupe={groupe.code} data-nombre={groupe.ecartes.length}>
                  <h3 className="text-xs font-semibold text-texte">
                    {groupe.titre} · {groupe.ecartes.length}
                  </h3>
                  <ul className="mt-1 space-y-1">
                    {groupe.ecartes.map((ecarte, index) => (
                      <li key={index} className="text-xs leading-relaxed">
                        <span className="font-semibold text-texte">{ecarte.repere}</span> — {ecarte.motif}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
