"use client";

/**
 * =============================================================================
 *  Les contrats d'un client (lot 11b) — contrat-cadre, référencement
 * =============================================================================
 *  Rattachés au COMPTE, lus comme lui (règle 32). L'échéance se saisit au
 *  dépôt ; deux mois avant, « Action requise » au porteur du compte, dans Ma
 *  journée — calculée à l'affichage, aucune tâche posée (règle 20).
 *
 *  L'échéance se saisit AVANT la zone, et le fichier part DÈS LE CHOIX.
 * =============================================================================
 */

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Champ } from "@/components/ui/primitives";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { deposerContratClientAction } from "@/app/documents/contrats-actions";
import type { ContratsClient as Donnees } from "@/lib/services/contrats";
import type { EtatContratClient } from "@/lib/contrats";

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
const jour = (cle: string) => DATE.format(new Date(`${cle}T12:00:00`));

const ETATS: Record<EtatContratClient["etat"], { libelle: string; ton: "succes" | "attention" | "danger" | "neutre" }> = {
  SANS_ECHEANCE: { libelle: "Sans échéance", ton: "neutre" },
  EN_COURS: { libelle: "En cours", ton: "succes" },
  A_RENOUVELER: { libelle: "À renouveler", ton: "attention" },
  ECHU: { libelle: "Échu", ton: "danger" },
};

export function ContratsClient({ compteId, donnees }: { compteId: string; donnees: Donnees }) {
  return (
    <div className="space-y-3 px-5 py-4 text-sm" data-contrats-client>
      {donnees.contrats.length === 0 ? (
        <p className="text-texte-doux">Aucun contrat client déposé.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {donnees.contrats.map((contrat) => (
            <li key={contrat.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" data-contrat-client={contrat.etat.etat}>
              <a href={`/documents/${contrat.id}`} className="inline-flex items-center gap-1 font-semibold text-texte hover:text-marque-texte">
                <Download className="size-3.5" aria-hidden />
                {contrat.nomFichier}
              </a>
              <Badge ton={ETATS[contrat.etat.etat].ton} petit>
                {ETATS[contrat.etat.etat].libelle}
              </Badge>
              <span className="text-xs text-texte-doux">
                {contrat.etat.echeanceLe
                  ? `échéance le ${jour(contrat.etat.echeanceLe)}, rappel dès le ${jour(contrat.etat.rappelDes!)}`
                  : "sans échéance : aucun rappel"}
              </span>
            </li>
          ))}
        </ul>
      )}
      {donnees.peutDeposer ? <DeposerContrat compteId={compteId} /> : null}
    </div>
  );
}

function DeposerContrat({ compteId }: { compteId: string }) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const [etat, envoyer, enCours] = useActionState(deposerContratClientAction.bind(null, compteId), null);
  useEffect(() => {
    if (etat?.succes) {
      formulaire.current?.reset();
      router.refresh();
    }
  }, [etat, router]);
  return (
    <form ref={formulaire} action={envoyer} className="space-y-2 border-t border-bordure pt-3">
      <label className="flex w-56 flex-col gap-1 text-xs text-texte-doux">
        Échéance du contrat (facultative)
        <Champ type="date" name="echeanceLe" />
      </label>
      <ZoneDepot
        name="fichier"
        compacte
        desactive={enCours}
        aria-label="Contrat client"
        texte="Choisir le contrat : il part dès le choix"
        surChoix={(fichier) => {
          if (fichier) formulaire.current?.requestSubmit();
        }}
      />
      {etat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {etat.message}
        </p>
      ) : null}
    </form>
  );
}
