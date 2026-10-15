"use client";

/**
 * =============================================================================
 *  Tableau de conservation des candidats
 * =============================================================================
 *  Chaque ligne propose les trois décisions possibles, et rien d'autre :
 *    - « Consentement » : le candidat a renouvelé son accord ;
 *    - « Prolonger » : on garde, avec un motif écrit ;
 *    - « Anonymiser » : irréversible, toujours après une fenêtre qui énumère
 *      ce qui disparaît et ce qui reste.
 *
 *  La sélection multiple passe par la même fenêtre de confirmation : aucune
 *  anonymisation ne tient à un seul clic.
 * =============================================================================
 */

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { AlertTriangle, CalendarPlus, Eraser, Loader2, ShieldCheck } from "lucide-react";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import {
  anonymiserCandidats,
  prolongerConservation,
  renouvelerConsentement,
  type ResultatAnonymisation,
} from "@/app/administration/rgpd/actions";
import { cn } from "@/lib/utils";

export type LigneConservationAffichee = {
  id: string;
  nom: string;
  titre: string | null;
  etape: string;
  /** Statut quand il n'est pas « En process » (écarté, en veille…). */
  statut: string | null;
  archive: boolean;
  optOut: boolean;
  /** Fin de conservation, déjà formatée. */
  fin: string;
  /** D'où part le délai : « dernier contact le … », « collecté le … ». */
  depart: string;
  prolongation: string | null;
  responsable: string | null;
};

type Mode = "consentement" | "prolongation";

export function TableauConservation({
  lignes,
  vide,
  ceQuiEstEfface,
  ceQuiReste,
}: {
  lignes: LigneConservationAffichee[];
  /** Affiché quand la liste est vide — y compris juste après l'avoir traitée. */
  vide: ReactNode;
  ceQuiEstEfface: readonly string[];
  ceQuiReste: readonly string[];
}) {
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [ouverte, setOuverte] = useState<{ id: string; mode: Mode } | null>(null);
  // Les lignes elles-mêmes, pas leurs identifiants : une fois anonymisées,
  // elles quittent la liste, et la fenêtre de bilan doit encore les nommer.
  const [aAnonymiser, setAAnonymiser] = useState<LigneConservationAffichee[]>([]);

  const toutSelectionne = lignes.length > 0 && selection.size === lignes.length;

  function basculer(id: string) {
    setSelection((precedente) => {
      const suivante = new Set(precedente);
      if (suivante.has(id)) suivante.delete(id);
      else suivante.add(id);
      return suivante;
    });
  }

  return (
    <>
      {lignes.length === 0 ? vide : null}

      {lignes.length > 0 && selection.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bordure bg-danger/[0.06] px-5 py-3">
          <p className="text-sm text-texte">
            {selection.size} candidat{selection.size > 1 ? "s" : ""} sélectionné
            {selection.size > 1 ? "s" : ""}
          </p>
          <div className="flex items-center gap-2">
            <Bouton variante="fantome" taille="sm" type="button" onClick={() => setSelection(new Set())}>
              Tout désélectionner
            </Bouton>
            <Bouton
              variante="danger"
              taille="sm"
              type="button"
              onClick={() => setAAnonymiser(lignes.filter((ligne) => selection.has(ligne.id)))}
            >
              <Eraser className="size-3.5" />
              Anonymiser la sélection
            </Bouton>
          </div>
        </div>
      ) : null}

      <div className={cn("overflow-x-auto", lignes.length === 0 && "hidden")}>
        <table className="w-full text-sm">
          <thead className="border-b border-bordure bg-surface-basse text-left">
            <tr>
              <th className="w-10 px-5 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Tout sélectionner"
                  checked={toutSelectionne}
                  onChange={() =>
                    setSelection(toutSelectionne ? new Set() : new Set(lignes.map((ligne) => ligne.id)))
                  }
                  className="accent-marque"
                />
              </th>
              <th className="label-vectio px-3 py-2.5">Candidat</th>
              <th className="label-vectio px-3 py-2.5">Fin de conservation</th>
              <th className="label-vectio px-3 py-2.5">Suivi par</th>
              <th className="label-vectio px-5 py-2.5 text-right">Décision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-bordure">
            {lignes.map((ligne) => (
              <LigneTableauConservation
                key={ligne.id}
                ligne={ligne}
                selectionnee={selection.has(ligne.id)}
                basculer={() => basculer(ligne.id)}
                mode={ouverte?.id === ligne.id ? ouverte.mode : null}
                ouvrir={(mode) => setOuverte(mode ? { id: ligne.id, mode } : null)}
                anonymiser={() => setAAnonymiser([ligne])}
              />
            ))}
          </tbody>
        </table>
      </div>

      {aAnonymiser.length > 0 ? (
        <FenetreAnonymisation
          candidats={aAnonymiser}
          ceQuiEstEfface={ceQuiEstEfface}
          ceQuiReste={ceQuiReste}
          fermer={(termine) => {
            setAAnonymiser([]);
            if (termine) setSelection(new Set());
          }}
        />
      ) : null}
    </>
  );
}

function LigneTableauConservation({
  ligne,
  selectionnee,
  basculer,
  mode,
  ouvrir,
  anonymiser,
}: {
  ligne: LigneConservationAffichee;
  selectionnee: boolean;
  basculer: () => void;
  mode: Mode | null;
  ouvrir: (mode: Mode | null) => void;
  anonymiser: () => void;
}) {
  // Règle 8 : une fiche archivée est en lecture seule. On peut l'anonymiser,
  // pas la prolonger : la garder suppose d'abord de la restaurer.
  const raisonArchive = ligne.archive ? "Fiche archivée : restaurez-la d'abord" : undefined;

  return (
    <>
      <tr className={cn("align-top", selectionnee && "bg-danger/[0.04]")}>
        <td className="px-5 py-3">
          <input
            type="checkbox"
            aria-label={`Sélectionner ${ligne.nom}`}
            checked={selectionnee}
            onChange={basculer}
            className="accent-marque"
          />
        </td>
        <td className="px-3 py-3">
          <Link href={`/candidats/${ligne.id}`} className="font-medium text-texte hover:text-marque-300">
            {ligne.nom}
          </Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-texte-doux">
            {ligne.titre ? <span>{ligne.titre}</span> : null}
            <Badge ton="neutre" petit>
              {ligne.etape}
            </Badge>
            {ligne.statut ? (
              <Badge ton="neutre" petit>
                {ligne.statut}
              </Badge>
            ) : null}
            {ligne.archive ? (
              <Badge ton="attention" petit>
                Archivé
              </Badge>
            ) : null}
            {ligne.optOut ? (
              <Badge ton="danger" petit>
                Opposé
              </Badge>
            ) : null}
          </p>
        </td>
        <td className="px-3 py-3 whitespace-nowrap">
          <p className="text-texte">{ligne.fin}</p>
          <p className="text-[11px] text-texte-faible">{ligne.depart}</p>
          {ligne.prolongation ? <p className="text-[11px] text-texte-faible">{ligne.prolongation}</p> : null}
        </td>
        <td className="px-3 py-3 text-texte-doux">{ligne.responsable ?? "—"}</td>
        <td className="px-5 py-3">
          <div className="flex flex-wrap justify-end gap-1.5">
            <Bouton
              variante="fantome"
              taille="sm"
              type="button"
              disabled={ligne.archive}
              title={raisonArchive ?? "Le candidat a renouvelé son accord"}
              onClick={() => ouvrir(mode === "consentement" ? null : "consentement")}
            >
              <ShieldCheck className="size-3.5" />
              Consentement
            </Bouton>
            <Bouton
              variante="fantome"
              taille="sm"
              type="button"
              disabled={ligne.archive}
              title={raisonArchive ?? "Garder au-delà de l'échéance, avec un motif"}
              onClick={() => ouvrir(mode === "prolongation" ? null : "prolongation")}
            >
              <CalendarPlus className="size-3.5" />
              Prolonger
            </Bouton>
            <Bouton variante="danger" taille="sm" type="button" onClick={anonymiser}>
              <Eraser className="size-3.5" />
              Anonymiser
            </Bouton>
          </div>
        </td>
      </tr>
      {mode ? (
        <tr>
          <td colSpan={5} className="bg-surface-basse px-5 py-4">
            {mode === "consentement" ? (
              <FormulaireConsentement id={ligne.id} fermer={() => ouvrir(null)} />
            ) : (
              <FormulaireProlongation id={ligne.id} fermer={() => ouvrir(null)} />
            )}
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** Date du jour au format d'un `<input type="date">`, en heure locale. */
function aujourdhui(decalageMois = 0): string {
  const date = new Date();
  date.setMonth(date.getMonth() + decalageMois);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function FormulaireConsentement({ id, fermer }: { id: string; fermer: () => void }) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(renouvelerConsentement.bind(null, id), null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  useEffect(() => {
    if (etat?.succes) {
      router.refresh();
      fermer();
    }
  }, [etat, router, fermer]);

  return (
    <form action={envoyer} className="space-y-3">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <p className="text-xs text-texte-doux">
        La conservation repart pour 24 mois à compter de cette date. Gardez la preuve (l&apos;email
        du candidat, par exemple) et dites ici où la trouver.
      </p>
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <ChampFormulaire id={`consentementLe-${id}`} libelle="Recueilli le" obligatoire erreurs={erreurs?.consentementLe}>
          <Champ id={`consentementLe-${id}`} name="consentementLe" type="date" defaultValue={aujourdhui()} required />
        </ChampFormulaire>
        <ChampFormulaire id={`consentementMoyen-${id}`} libelle="Comment" obligatoire erreurs={erreurs?.consentementMoyen}>
          <Champ
            id={`consentementMoyen-${id}`}
            name="consentementMoyen"
            placeholder="Réponse à notre email du 3 février"
            required
          />
        </ChampFormulaire>
      </div>
      <BoutonsFormulaire fermer={fermer} libelle="Enregistrer le consentement" />
    </form>
  );
}

function FormulaireProlongation({ id, fermer }: { id: string; fermer: () => void }) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(prolongerConservation.bind(null, id), null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  useEffect(() => {
    if (etat?.succes) {
      router.refresh();
      fermer();
    }
  }, [etat, router, fermer]);

  return (
    <form action={envoyer} className="space-y-3">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <ChampFormulaire id={`conservationJusquau-${id}`} libelle="Conserver jusqu'au" obligatoire erreurs={erreurs?.conservationJusquau}>
          <Champ
            id={`conservationJusquau-${id}`}
            name="conservationJusquau"
            type="date"
            defaultValue={aujourdhui(12)}
            required
          />
        </ChampFormulaire>
        <ChampFormulaire
          id={`conservationMotif-${id}`}
          libelle="Motif"
          obligatoire
          aide="La trace de votre décision : elle doit pouvoir se justifier."
          erreurs={erreurs?.conservationMotif}
        >
          <ZoneTexte
            id={`conservationMotif-${id}`}
            name="conservationMotif"
            rows={2}
            placeholder="Process en cours sur le besoin Data de Nova Retail"
            required
          />
        </ChampFormulaire>
      </div>
      <BoutonsFormulaire fermer={fermer} libelle="Prolonger la conservation" />
    </form>
  );
}

function BoutonsFormulaire({ fermer, libelle }: { fermer: () => void; libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <div className="flex justify-end gap-2">
      <Bouton variante="fantome" taille="sm" type="button" onClick={fermer} disabled={pending}>
        Annuler
      </Bouton>
      <Bouton variante="principal" taille="sm" type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
        {libelle}
      </Bouton>
    </div>
  );
}

/**
 * Fenêtre de confirmation d'une anonymisation. Elle nomme les personnes
 * concernées, ce qui disparaît, ce qui reste — puis, une fois faite, le bilan :
 * un refus (un consultant, un fichier injoignable) se lit ici, pas plus tard.
 */
function FenetreAnonymisation({
  candidats,
  ceQuiEstEfface,
  ceQuiReste,
  fermer,
}: {
  candidats: LigneConservationAffichee[];
  ceQuiEstEfface: readonly string[];
  ceQuiReste: readonly string[];
  fermer: (termine: boolean) => void;
}) {
  const router = useRouter();
  const dialogue = useRef<HTMLDialogElement>(null);
  const [enCours, demarrerTransition] = useTransition();
  const [resultat, setResultat] = useState<ResultatAnonymisation | null>(null);

  useEffect(() => {
    dialogue.current?.showModal();
  }, []);

  function confirmer() {
    demarrerTransition(async () => {
      const bilan = await anonymiserCandidats(candidats.map((candidat) => candidat.id));
      // Pas de rafraîchissement ici : la liste perdrait ces lignes, et la
      // fenêtre disparaîtrait avec elle avant qu'on ait pu lire le bilan.
      setResultat(bilan);
    });
  }

  function clore() {
    if (enCours) return;
    dialogue.current?.close();
    fermer(Boolean(resultat?.succes));
    if (resultat?.succes) router.refresh();
  }

  const nombre = candidats.length;

  return (
    <dialog
      ref={dialogue}
      onCancel={(evenement) => {
        evenement.preventDefault();
        clore();
      }}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-xl border border-bordure bg-surface p-0 text-texte backdrop:bg-fond/80 backdrop:backdrop-blur-sm"
    >
      <div className="max-h-[70vh] overflow-y-auto p-6">
        <div className="flex items-start gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-danger/30 bg-danger/10">
            <AlertTriangle className="size-5 text-danger" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-texte">
              {nombre > 1 ? `Anonymiser ${nombre} candidats ?` : `Anonymiser ${candidats[0]?.nom} ?`}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-texte-doux">
              C&apos;est irréversible : aucune restauration ne fera revenir ces données.
            </p>
          </div>
        </div>

        {nombre > 1 ? (
          <p className="mt-4 text-xs leading-relaxed text-texte-doux">
            {candidats
              .slice(0, 12)
              .map((candidat) => candidat.nom)
              .join(", ")}
            {nombre > 12 ? ` et ${nombre - 12} autre(s)` : ""}.
          </p>
        ) : null}

        <p className="label-vectio mt-5 mb-1.5">Disparaît</p>
        <ul className="space-y-1 rounded-lg border border-danger/25 bg-danger/[0.05] px-4 py-3">
          {ceQuiEstEfface.map((texte) => (
            <li key={texte} className="flex gap-2 text-xs leading-relaxed text-texte-doux">
              <span className="text-texte-faible">•</span>
              <span>{texte}</span>
            </li>
          ))}
        </ul>

        <p className="label-vectio mt-4 mb-1.5">Reste</p>
        <ul className="space-y-1 rounded-lg border border-bordure bg-surface-basse px-4 py-3">
          {ceQuiReste.map((texte) => (
            <li key={texte} className="flex gap-2 text-xs leading-relaxed text-texte-doux">
              <span className="text-texte-faible">•</span>
              <span>{texte}</span>
            </li>
          ))}
        </ul>

        {resultat ? (
          <div
            role="status"
            className={cn(
              "mt-4 rounded-lg border px-3 py-2 text-xs leading-relaxed",
              resultat.succes && resultat.refus.length === 0
                ? "border-succes/30 bg-succes/10 text-succes"
                : "border-attention/30 bg-attention/10 text-texte-doux",
            )}
          >
            {resultat.succes ? (
              <>
                <p>
                  {resultat.anonymises} candidat(s) anonymisé(s)
                  {resultat.dejaAnonymises > 0 ? `, ${resultat.dejaAnonymises} l'étaient déjà` : ""}.
                </p>
                {resultat.refus.map((refus) => (
                  <p key={refus.id} className="mt-1">
                    {candidats.find((candidat) => candidat.id === refus.id)?.nom ?? "Candidat"} :{" "}
                    {refus.motif}
                  </p>
                ))}
              </>
            ) : (
              <p>{resultat.message}</p>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-bordure bg-surface-basse px-6 py-4">
        {resultat?.succes ? (
          <Bouton variante="principal" type="button" onClick={clore}>
            Fermer
          </Bouton>
        ) : (
          <>
            <Bouton variante="fantome" type="button" onClick={clore} disabled={enCours}>
              Annuler
            </Bouton>
            <Bouton variante="danger" type="button" onClick={confirmer} disabled={enCours}>
              {enCours ? <Loader2 className="size-4 animate-spin" /> : <Eraser className="size-4" />}
              {enCours ? "Anonymisation…" : nombre > 1 ? `Anonymiser les ${nombre}` : "Anonymiser"}
            </Bouton>
          </>
        )}
      </div>
    </dialog>
  );
}
