"use client";

/**
 * =============================================================================
 *  Les actions du cycle de vie d'une mission
 * =============================================================================
 *  Un seul composant pour le D+, l'annulation, la fin et le renouvellement :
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
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, Champ, Libelle, Selecteur, ZoneTexte } from "@/components/ui/primitives";
import { MOTIFS_ANNULATION_MISSION, MOTIFS_FIN_MISSION } from "@/lib/referentiels";
import { annuler, demarrer, renouveler, terminer } from "@/app/missions/actions";
import type { ResultatAction } from "@/lib/validations";

type Action = "demarrer" | "annuler" | "terminer" | "renouveler";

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
  const [ouverte, setOuverte] = useState<Action | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  function soumettre(action: (id: string, donnees: FormData) => Promise<ResultatAction>) {
    return (donnees: FormData) => {
      setErreur(null);
      demarrerTransition(async () => {
        const resultat = await action(missionId, donnees);
        if (!resultat.succes) {
          setErreur(resultat.message);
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
            <Bouton
              type="button"
              variante="principal"
              onClick={() => setOuverte(ouverte === "demarrer" ? null : "demarrer")}
              // Le bouton reste cliquable même s'il manque quelque chose : le
              // refus du service NOMME ce qui manque, ce qu'un bouton grisé ne
              // fait pas.
            >
              Enregistrer le D+
            </Bouton>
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
          Pour le D+, il manque encore : {manquesPourLeDPlus.join(" ; ")}.
        </p>
      ) : null}

      {ouverte === "demarrer" ? (
        <form action={soumettre(demarrer)} className="space-y-3 rounded-lg border border-bordure p-4">
          <p className="text-xs leading-relaxed text-texte-doux">
            Le D+ fait passer la mission « En cours », le besoin « Gagné », le candidat
            « Consultant » et le compte « Client ». Ces trois derniers sont calculés : vous
            n&apos;avez rien d&apos;autre à saisir.
          </p>
          <Libelle htmlFor="demarrageReelLe">Date de démarrage réelle</Libelle>
          <Champ id="demarrageReelLe" name="demarrageReelLe" type="date" defaultValue={aujourdhui()} required />
          <BoutonValider enCours={enCours} libelle="Enregistrer le D+" />
        </form>
      ) : null}

      {ouverte === "annuler" ? (
        <form action={soumettre(annuler)} className="space-y-3 rounded-lg border border-bordure p-4">
          <p className="text-xs leading-relaxed text-texte-doux">
            Le consultant ne démarrera pas. Le besoin est rouvert et revient dans le pipeline.
          </p>
          <Libelle htmlFor="motifAnnulation">Motif</Libelle>
          <Selecteur id="motifAnnulation" name="motifAnnulation" required defaultValue="">
            <option value="" disabled>
              Choisir un motif…
            </option>
            {MOTIFS_ANNULATION_MISSION.map((motif) => (
              <option key={motif.valeur} value={motif.valeur}>
                {motif.libelle}
              </option>
            ))}
          </Selecteur>
          <Libelle htmlFor="commentaireAnnulation">Précision (facultative)</Libelle>
          <ZoneTexte id="commentaireAnnulation" name="commentaireFin" rows={2} />
          <BoutonValider enCours={enCours} libelle="Annuler la mission" />
        </form>
      ) : null}

      {ouverte === "terminer" ? (
        <form action={soumettre(terminer)} className="space-y-3 rounded-lg border border-bordure p-4">
          <Libelle htmlFor="finReelleLe">Date de fin réelle</Libelle>
          <Champ id="finReelleLe" name="finReelleLe" type="date" defaultValue={aujourdhui()} required />
          <Libelle htmlFor="motifFin">Motif</Libelle>
          <Selecteur id="motifFin" name="motifFin" required defaultValue="">
            <option value="" disabled>
              Choisir un motif…
            </option>
            {MOTIFS_FIN_MISSION.map((motif) => (
              <option key={motif.valeur} value={motif.valeur}>
                {motif.libelle}
              </option>
            ))}
          </Selecteur>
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

      {erreur ? (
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
