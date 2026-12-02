"use client";

/**
 * =============================================================================
 *  Les actions du cycle de vie d'une mission
 * =============================================================================
 *  Un seul composant pour l'annulation, la fin et le renouvellement (le D+
 *  ouvre le panneau Démarrage, lot 11b) :
 *  les quatre sont des formulaires courts qui s'ouvrent au clic, et les
 *  séparer en quatre fichiers ferait quatre fois le même code.
 *
 *  CE QUI EST PROPOSÉ DÉPEND DU STATUT, et seulement de lui : à démarrer, on
 *  démarre ou on annule ; en cours, on renouvelle ou on termine. Le service
 *  refuserait de toute façon (règle 15) — l'écran évite simplement de
 *  proposer un bouton qui ne peut pas marcher.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PARAM_MANQUE } from "@/lib/reprise";
import { Loader2 } from "lucide-react";
import { Bouton, Champ, Libelle, ZoneTexte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { MOTIFS_ANNULATION_MISSION, MOTIFS_FIN_MISSION } from "@/lib/referentiels";
import { annuler, renouveler, terminer } from "@/app/missions/actions";
import { BoutonDemarrage } from "@/components/demarrage/panneau-demarrage";
import type { ResultatAction } from "@/lib/validations";
import type { ManqueAffiche } from "@/lib/manques";
import { ListeManques } from "@/components/manques/liste-manques";

type Action = "annuler" | "terminer" | "renouveler";

/**
 * Date du jour au format d'un `<input type="date">`, EN HEURE LOCALE.
 *
 * `toISOString()` renverrait l'heure de Greenwich : à 1 h du matin en France,
 * le champ proposerait la veille, et le D+ serait daté d'un jour trop tôt.
 */
function aujourdhui(): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

export function CycleMission({
  missionId,
  statut,
  manquesPourLeDPlus,
}: {
  missionId: string;
  statut: string;
  /** Ce qui empêche encore le D+, calculé par le service. */
  manquesPourLeDPlus: string[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  // Arrivé par « aller à » depuis un R+ qu'on voulait quitter (lot
  // « Débloquer en un clic ») : l'annulation est ouverte d'emblée, son motif
  // mis en évidence par le bandeau de reprise.
  const parametres = useSearchParams();
  const [ouverte, setOuverte] = useState<Action | null>(
    parametres.get(PARAM_MANQUE) === "POSITIONNEMENT_MISSION_A_ANNULER" && statut === "A_DEMARRER" ? "annuler" : null,
  );
  const [erreur, setErreur] = useState<string | null>(null);
  const [manques, setManques] = useState<ManqueAffiche[]>([]);

  function soumettre(action: (id: string, donnees: FormData) => Promise<ResultatAction>) {
    return (donnees: FormData) => {
      setErreur(null);
      setManques([]);
      demarrerTransition(async () => {
        const resultat = await action(missionId, donnees);
        if (!resultat.succes) {
          setErreur(resultat.message);
          // La mission a changé de statut entre-temps (lot « Blocages
          // d'administration ») : on relit l'écran et on ouvre le bon geste.
          const recus = resultat.manques ?? [];
          setManques(recus);
          if (recus.some((m) => m.code === "MISSION_A_TERMINER")) setOuverte("terminer");
          else if (recus.some((m) => m.code === "MISSION_A_ANNULER")) setOuverte("annuler");
          else if (recus.length > 0) setOuverte(null);
          if (recus.length > 0) router.refresh();
          return;
        }
        setOuverte(null);
        router.refresh();
      });
    };
  }

  const aDemarrer = statut === "A_DEMARRER";
  const enMission = statut === "EN_COURS";

  if (!aDemarrer && !enMission) {
    return (
      <p className="px-5 py-4 text-sm text-texte-doux">
        Cette mission est close. Son historique reste consultable ; rien ne s&apos;y rattache plus.
      </p>
    );
  }

  return (
    <div className="space-y-3 p-5">
      <div className="flex flex-wrap gap-2">
        {aDemarrer ? (
          <>
            {/* Le démarrage complet (Propal, RH+, pièces, D+) vit dans un
                panneau partagé avec « Ma journée » et le tableau des besoins
                (lot 11b). Le bouton reste cliquable même s'il manque quelque
                chose : le refus du service NOMME ce qui manque. */}
            <BoutonDemarrage missionId={missionId} libelle="Démarrer (D+)" />
            <Bouton type="button" onClick={() => setOuverte(ouverte === "annuler" ? null : "annuler")}>
              Annuler avant démarrage
            </Bouton>
          </>
        ) : (
          <>
            <Bouton
              type="button"
              variante="principal"
              onClick={() => setOuverte(ouverte === "renouveler" ? null : "renouveler")}
            >
              Enregistrer un renouvellement
            </Bouton>
            <Bouton type="button" onClick={() => setOuverte(ouverte === "terminer" ? null : "terminer")}>
              Terminer la mission
            </Bouton>
          </>
        )}
      </div>

      {aDemarrer && manquesPourLeDPlus.length > 0 ? (
        <p className="rounded-lg border border-attention/30 bg-attention/5 px-3 py-2 text-xs text-texte-doux">
          Avant le D+, à régler hors du panneau : {manquesPourLeDPlus.join(" ; ")}.
        </p>
      ) : null}

      {ouverte === "annuler" ? (
        <form id="annuler-mission" action={soumettre(annuler)} className="scroll-mt-24 space-y-3 rounded-lg border border-bordure p-4">
          <p className="text-xs leading-relaxed text-texte-doux">
            Le consultant ne démarrera pas. Le besoin est rouvert et revient dans le pipeline.
          </p>
          <div data-champ="motifAnnulation" className="space-y-1.5">
            <Libelle htmlFor="motifAnnulation">Motif</Libelle>
            <ListeChoix
              id="motifAnnulation"
              name="motifAnnulation"
              options={MOTIFS_ANNULATION_MISSION}
              placeholder="Choisir un motif…"
            />
          </div>
          <Libelle htmlFor="commentaireAnnulation">Précision (facultative)</Libelle>
          <ZoneTexte id="commentaireAnnulation" name="commentaireFin" rows={2} />
          <BoutonValider enCours={enCours} libelle="Annuler la mission" />
        </form>
      ) : null}

      {ouverte === "terminer" ? (
        <form id="terminer-mission" action={soumettre(terminer)} className="scroll-mt-24 space-y-3 rounded-lg border border-bordure p-4">
          <Libelle htmlFor="finReelleLe">Date de fin réelle</Libelle>
          <Champ id="finReelleLe" name="finReelleLe" type="date" defaultValue={aujourdhui()} required />
          <Libelle htmlFor="motifFin">Motif</Libelle>
          <ListeChoix
            id="motifFin"
            name="motifFin"
            options={MOTIFS_FIN_MISSION}
            placeholder="Choisir un motif…"
          />
          <Libelle htmlFor="commentaireFin">Précision (facultative)</Libelle>
          <ZoneTexte id="commentaireFin" name="commentaireFin" rows={2} />
          <BoutonValider enCours={enCours} libelle="Terminer la mission" />
        </form>
      ) : null}

      {ouverte === "renouveler" ? (
        <form action={soumettre(renouveler)} className="space-y-3 rounded-lg border border-bordure p-4">
          <p className="text-xs leading-relaxed text-texte-doux">
            L&apos;avenant s&apos;ajoute à l&apos;historique : la date de fin de la mission n&apos;est
            pas écrasée. Seul un avenant <strong>signé</strong> repousse l&apos;échéance.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Libelle htmlFor="prendEffetLe">Prend effet le</Libelle>
              <Champ id="prendEffetLe" name="prendEffetLe" type="date" required />
            </div>
            <div>
              <Libelle htmlFor="finPrevueLe">Nouvelle fin prévue</Libelle>
              <Champ id="finPrevueLe" name="finPrevueLe" type="date" required />
            </div>
            <div>
              <Libelle htmlFor="tjmVendu">Nouveau TJM vendu (si changement)</Libelle>
              <Champ id="tjmVendu" name="tjmVendu" type="number" min={0} />
            </div>
            <div>
              <Libelle htmlFor="signeLe">Signé le (si signé)</Libelle>
              <Champ id="signeLe" name="signeLe" type="date" />
            </div>
          </div>
          <BoutonValider enCours={enCours} libelle="Enregistrer l'avenant" />
        </form>
      ) : null}

      {manques.length > 0 ? (
        <ListeManques titre="La mission a changé d'état :" manques={manques} cleAction="cycle-mission" surLeve={() => undefined} />
      ) : erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}

function BoutonValider({ enCours, libelle }: { enCours: boolean; libelle: string }) {
  return (
    <Bouton type="submit" variante="principal" disabled={enCours}>
      {enCours ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}
