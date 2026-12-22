"use client";

/**
 * =============================================================================
 *  Les diplômes d'un candidat (22/12/2026)
 * =============================================================================
 *  « BTS électrotechnique — Lycée Jean-Jaurès — 2019 » : intitulé, école,
 *  année, saisis au sourcing. Une information de la FICHE (règle du vivier),
 *  jamais une pièce du dossier RH : les formations RH d'un consultant n'y
 *  apparaissent pas, et ces diplômes n'apparaissent pas dans son dossier RH.
 *  Chaque geste appelle le service, qui revérifie tout (règle 15).
 * =============================================================================
 */

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { GraduationCap, Loader2, Plus } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ajouterDiplome, archiverDiplome, modifierDiplome } from "@/app/candidats/[id]/actions-diplomes";
import type { ResultatAction } from "@/lib/validations";
import type { DiplomeAffiche } from "@/lib/services/diplomes-candidat";

export function CarteDiplomes({
  candidatId,
  diplomes,
  modifiable,
}: {
  candidatId: string;
  diplomes: DiplomeAffiche[];
  modifiable: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <Carte id="diplomes" data-diplomes-candidat={diplomes.length}>
      <EnTeteCarte
        titre="Diplômes"
        sousTitre={diplomes.length > 0 ? `${diplomes.length} diplôme${diplomes.length > 1 ? "s" : ""}` : "Aucun diplôme saisi"}
        action={
          !modifiable || ouvert ? undefined : (
            <button
              type="button"
              onClick={() => setOuvert(true)}
              className="flex items-center gap-1 text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
              data-ajouter-diplome=""
            >
              <Plus className="size-3" />
              Ajouter un diplôme
            </button>
          )
        }
      />
      {ouvert ? <FormulaireDiplome candidatId={candidatId} onTermine={() => setOuvert(false)} /> : null}
      {diplomes.length === 0 && !ouvert ? (
        <p className="p-5 text-sm text-texte-faible">Le diplôme, l&apos;école et l&apos;année : « BTS électrotechnique — Lycée Jean-Jaurès — 2019 ».</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {diplomes.map((diplome) => (
            <LigneDiplome key={diplome.id} candidatId={candidatId} diplome={diplome} modifiable={modifiable} />
          ))}
        </ul>
      )}
    </Carte>
  );
}

function BoutonEnvoi({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" taille="sm" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}

function FormulaireDiplome({
  candidatId,
  diplome,
  onTermine,
}: {
  candidatId: string;
  diplome?: DiplomeAffiche;
  onTermine: () => void;
}) {
  const router = useRouter();
  const action = diplome ? modifierDiplome.bind(null, candidatId, diplome.id) : ajouterDiplome.bind(null, candidatId);
  const [etat, envoyer] = useActionState<ResultatAction | null, FormData>(action, null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const saisie = etat?.succes === false ? etat.valeurs : undefined;
  const prefixe = diplome ? `diplome-${diplome.id}` : "diplome";

  useEffect(() => {
    if (etat?.succes) {
      router.refresh();
      onTermine();
    }
  }, [etat, router, onTermine]);

  return (
    <form action={envoyer} className="border-b border-bordure bg-surface-basse" data-formulaire-diplome="">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-x-4 gap-y-3 p-5 sm:grid-cols-3">
        <ChampFormulaire id={`${prefixe}-intitule`} libelle="Diplôme" obligatoire erreurs={erreurs?.intitule}>
          <Champ
            id={`${prefixe}-intitule`}
            name="intitule"
            required
            defaultValue={saisie?.intitule ?? diplome?.intitule}
            placeholder="BTS électrotechnique, diplôme d'ingénieur…"
          />
        </ChampFormulaire>
        <ChampFormulaire id={`${prefixe}-organisme`} libelle="École" erreurs={erreurs?.organisme}>
          <Champ
            id={`${prefixe}-organisme`}
            name="organisme"
            defaultValue={saisie?.organisme ?? diplome?.organisme ?? undefined}
            placeholder="Lycée Jean-Jaurès, INSA Lyon…"
          />
        </ChampFormulaire>
        <ChampFormulaire id={`${prefixe}-annee`} libelle="Année" erreurs={erreurs?.annee}>
          <Champ
            id={`${prefixe}-annee`}
            name="annee"
            inputMode="numeric"
            defaultValue={saisie?.annee ?? (diplome?.annee ? String(diplome.annee) : undefined)}
            placeholder="2019"
          />
        </ChampFormulaire>
      </div>
      <div className="flex justify-end gap-2 px-5 pb-4">
        <button type="button" onClick={onTermine} className="text-xs text-texte-doux hover:text-texte">
          Fermer
        </button>
        <BoutonEnvoi libelle={diplome ? "Enregistrer" : "Ajouter le diplôme"} />
      </div>
    </form>
  );
}

function LigneDiplome({ candidatId, diplome, modifiable }: { candidatId: string; diplome: DiplomeAffiche; modifiable: boolean }) {
  const router = useRouter();
  const [correction, setCorrection] = useState(false);
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  if (correction) return <FormulaireDiplome candidatId={candidatId} diplome={diplome} onTermine={() => setCorrection(false)} />;

  function retirer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await archiverDiplome(candidatId, diplome.id);
      if (resultat.succes) router.refresh();
      else setErreur(resultat.message);
    });
  }

  return (
    <li className="flex items-start gap-3 px-5 py-3" data-diplome={diplome.id}>
      <GraduationCap className="mt-0.5 size-4 shrink-0 text-texte-faible" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-texte">{diplome.intitule}</p>
        <p className="text-xs text-texte-doux">{[diplome.organisme, diplome.annee].filter(Boolean).join(" · ") || "École et année non renseignées"}</p>
        {erreur ? (
          <p role="alert" className="text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
      {modifiable ? (
        <span className="flex shrink-0 gap-3 text-xs">
          <button type="button" onClick={() => setCorrection(true)} className="text-marque-texte hover:text-marque-texte-fort">
            Corriger
          </button>
          <button type="button" onClick={retirer} disabled={enCours} className="text-texte-doux hover:text-texte">
            {enCours ? "Retrait…" : "Retirer"}
          </button>
        </span>
      ) : null}
    </li>
  );
}
