"use client";

/**
 * =============================================================================
 *  Propositions à valider
 * =============================================================================
 *  L'écran où le business manager accepte, corrige ou rejette ce qu'une
 *  analyse de transcription a proposé — en un clic, et sans changer de page.
 *  C'est le patron de l'écran de conservation RGPD, pour la même raison : on
 *  décide là où l'on voit.
 *
 *  LES CHAMPS SONT MODIFIABLES, et ce n'est pas un détail. Une proposition
 *  acceptée telle quelle est marquée ACCEPTEE, modifiée elle est marquée
 *  CORRIGEE : savoir à quel point on corrige l'IA est la seule façon de juger
 *  si elle vaut la peine. Un écran en lecture seule n'aurait rien dit de ça.
 *
 *  LA CONFIANCE EST AFFICHÉE, JAMAIS APPLIQUÉE. Aucun seuil n'écrit quoi que
 *  ce soit tout seul : c'est un repère pour l'œil, pas une règle.
 * =============================================================================
 */

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { Badge } from "@/components/ui/badge";
import {
  Bouton,
  Carte,
  Champ,
  EnTeteCarte,
  Selecteur,
  ZoneTexte,
} from "@/components/ui/primitives";
import { lireReferentiel, SENIORITES, TYPES_PROPOSITION } from "@/lib/referentiels";
import { formaterDate } from "@/lib/utils";
import { trancherProposition, trancherSelection } from "@/app/reunions/actions";

export type PropositionAffichee = {
  id: string;
  type: string;
  libelle: string;
  confiance: number | null;
  /** Les données proposées, aplaties en texte pour le formulaire. */
  donnees: Record<string, string>;
};

export type ReunionAffichee = {
  id: string;
  sujet: string;
  debutLe: string;
  resume: string | null;
  contact: { id: string; nom: string } | null;
  compte: { id: string; nom: string } | null;
  propositions: PropositionAffichee[];
};

export function PropositionsAValider({ reunions }: { reunions: ReunionAffichee[] }) {
  if (reunions.length === 0) return null;

  return (
    <>
      {reunions.map((reunion) => (
        <ReunionCarte key={reunion.id} reunion={reunion} />
      ))}
    </>
  );
}

function ReunionCarte({ reunion }: { reunion: ReunionAffichee }) {
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [bilan, setBilan] = useState<string | null>(null);
  const [enCours, demarrerTransition] = useTransition();
  const router = useRouter();

  function basculer(id: string) {
    setSelection((avant) => {
      const apres = new Set(avant);
      if (apres.has(id)) apres.delete(id);
      else apres.add(id);
      return apres;
    });
  }

  function trancherTout(decision: "ACCEPTER" | "REJETER") {
    demarrerTransition(async () => {
      const resultat = await trancherSelection([...selection], decision);
      if (!resultat.succes) {
        setBilan(resultat.message);
        return;
      }

      // Les refus sont NOMMÉS : une proposition refusée au milieu d'un lot ne
      // doit pas disparaître en silence.
      const refus = resultat.refus
        .map((ligne) => `« ${ligne.libelle} » : ${ligne.motif}`)
        .join(" — ");
      setBilan(
        [
          `${resultat.acceptees} acceptée(s), ${resultat.rejetees} rejetée(s).`,
          refus ? `Non traitées : ${refus}` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      setSelection(new Set());
      router.refresh();
    });
  }

  return (
    <Carte>
      <EnTeteCarte
        titre={reunion.sujet}
        sousTitre={`${formaterDate(new Date(reunion.debutLe))}${
          reunion.compte ? ` · ${reunion.compte.nom}` : ""
        }${reunion.contact ? ` · ${reunion.contact.nom}` : ""}`}
        action={
          <Badge ton="attention" petit>
            {reunion.propositions.length} à valider
          </Badge>
        }
      />

      {reunion.resume ? (
        <p className="border-b border-bordure px-5 py-4 text-sm leading-relaxed text-texte-doux">
          {reunion.resume}
        </p>
      ) : null}

      {selection.size > 0 ? (
        <div className="flex flex-wrap items-center gap-3 border-b border-bordure bg-surface-haute/40 px-5 py-3">
          <p className="text-sm text-texte-doux">{selection.size} sélectionnée(s)</p>
          <Bouton type="button" onClick={() => trancherTout("ACCEPTER")} disabled={enCours}>
            Tout accepter
          </Bouton>
          <Bouton type="button" onClick={() => trancherTout("REJETER")} disabled={enCours}>
            Tout rejeter
          </Bouton>
        </div>
      ) : null}

      {bilan ? (
        <p className="border-b border-bordure px-5 py-3 text-sm text-texte-doux">{bilan}</p>
      ) : null}

      <ul className="divide-y divide-bordure">
        {reunion.propositions.map((proposition) => (
          <LigneProposition
            key={proposition.id}
            proposition={proposition}
            selectionnee={selection.has(proposition.id)}
            surSelection={() => basculer(proposition.id)}
          />
        ))}
      </ul>
    </Carte>
  );
}

function LigneProposition({
  proposition,
  selectionnee,
  surSelection,
}: {
  proposition: PropositionAffichee;
  selectionnee: boolean;
  surSelection: () => void;
}) {
  const [etat, action, enCours] = useActionState(trancherProposition, null);
  const [ouvert, setOuvert] = useState(false);
  const router = useRouter();
  const type = lireReferentiel(TYPES_PROPOSITION, proposition.type);

  useEffect(() => {
    if (etat?.succes) router.refresh();
  }, [etat, router]);

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="checkbox"
          checked={selectionnee}
          onChange={surSelection}
          aria-label={`Sélectionner « ${proposition.libelle} »`}
          className="size-4 shrink-0 accent-marque-400"
        />
        <Badge ton={type.ton} petit title={type.aide}>
          {type.libelle}
        </Badge>
        <p className="min-w-0 flex-1 truncate text-sm text-texte">{proposition.libelle}</p>
        {proposition.confiance !== null ? (
          <span className="text-xs text-texte-faible" title="Confiance annoncée par le modèle">
            {proposition.confiance} %
          </span>
        ) : null}
        <Bouton type="button" taille="sm" onClick={() => setOuvert((avant) => !avant)}>
          {ouvert ? "Replier" : "Vérifier"}
        </Bouton>
      </div>

      {ouvert ? (
        <form action={action} className="mt-4 space-y-3">
          <input type="hidden" name="propositionId" value={proposition.id} />
          <ChampsDeLaProposition proposition={proposition} erreurs={erreurs} />

          {etat?.succes === false ? (
            <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} />
          ) : null}

          <div className="flex flex-wrap justify-end gap-3">
            <Bouton type="submit" name="decision" value="REJETER" disabled={enCours}>
              Rejeter
            </Bouton>
            <Bouton
              type="submit"
              name="decision"
              value="ACCEPTER"
              variante="principal"
              disabled={enCours}
            >
              {enCours ? "Enregistrement…" : "Accepter"}
            </Bouton>
          </div>
        </form>
      ) : null}
    </li>
  );
}

/** Les champs modifiables, selon ce que la proposition écrira. */
function ChampsDeLaProposition({
  proposition,
  erreurs,
}: {
  proposition: PropositionAffichee;
  erreurs?: Record<string, string[]>;
}) {
  const { id, type, donnees } = proposition;

  // Les champs que le service attend mais que l'écran ne montre pas : ils
  // voyagent tels quels, pour que l'entrée reste complète.
  const caches = Object.entries(donnees).filter(([champ]) => !CHAMPS_VISIBLES[type]?.includes(champ));

  return (
    <>
      {caches.map(([champ, valeur]) => (
        <input key={champ} type="hidden" name={champ} value={valeur} />
      ))}

      {type === "RESUME" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <ChampFormulaire
            id={`compteRendu-${id}`}
            libelle="Compte rendu"
            obligatoire
            className="sm:col-span-2"
            erreurs={erreurs?.compteRendu}
          >
            <ZoneTexte
              id={`compteRendu-${id}`}
              name="compteRendu"
              rows={3}
              defaultValue={donnees.compteRendu}
            />
          </ChampFormulaire>
          <ChampFormulaire
            id={`action-${id}`}
            libelle="Prochaine action"
            obligatoire
            aide="Un rendez-vous sans suite ne remonte nulle part."
            erreurs={erreurs?.prochaineActionTitre}
          >
            <Champ
              id={`action-${id}`}
              name="prochaineActionTitre"
              defaultValue={donnees.prochaineActionTitre}
            />
          </ChampFormulaire>
          <ChampFormulaire
            id={`echeance-${id}`}
            libelle="Pour quand"
            obligatoire
            erreurs={erreurs?.prochaineActionEcheanceLe}
          >
            <Champ
              id={`echeance-${id}`}
              name="prochaineActionEcheanceLe"
              type="datetime-local"
              defaultValue={donnees.prochaineActionEcheanceLe}
            />
          </ChampFormulaire>
        </div>
      ) : null}

      {type === "BESOIN" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <ChampFormulaire
            id={`titre-${id}`}
            libelle="Intitulé du besoin"
            obligatoire
            className="sm:col-span-2"
            erreurs={erreurs?.titre}
          >
            <Champ id={`titre-${id}`} name="titre" defaultValue={donnees.titre} />
          </ChampFormulaire>
          <ChampFormulaire
            id={`description-${id}`}
            libelle="Contexte"
            className="sm:col-span-2"
            erreurs={erreurs?.description}
          >
            <ZoneTexte
              id={`description-${id}`}
              name="description"
              rows={2}
              defaultValue={donnees.description}
            />
          </ChampFormulaire>
          <ChampFormulaire id={`seniorite-${id}`} libelle="Séniorité" erreurs={erreurs?.seniorite}>
            <Selecteur id={`seniorite-${id}`} name="seniorite" defaultValue={donnees.seniorite}>
              <option value="">Non précisée</option>
              {SENIORITES.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>
        </div>
      ) : null}

      {type === "TACHE" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <ChampFormulaire
            id={`titre-${id}`}
            libelle="Action"
            obligatoire
            className="sm:col-span-2"
            erreurs={erreurs?.titre}
          >
            <Champ id={`titre-${id}`} name="titre" defaultValue={donnees.titre} />
          </ChampFormulaire>
          <ChampFormulaire
            id={`echeanceLe-${id}`}
            libelle="Échéance"
            obligatoire
            erreurs={erreurs?.echeanceLe}
          >
            <Champ
              id={`echeanceLe-${id}`}
              name="echeanceLe"
              type="datetime-local"
              defaultValue={donnees.echeanceLe}
            />
          </ChampFormulaire>
        </div>
      ) : null}
    </>
  );
}

/** Ce que l'écran montre, par type. Le reste voyage caché. */
const CHAMPS_VISIBLES: Record<string, string[]> = {
  RESUME: ["compteRendu", "prochaineActionTitre", "prochaineActionEcheanceLe"],
  BESOIN: ["titre", "description", "seniorite"],
  TACHE: ["titre", "echeanceLe"],
};
