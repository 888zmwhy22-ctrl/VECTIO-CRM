"use client";

/**
 * =============================================================================
 *  Entretiens internes (EC) d'un candidat
 * =============================================================================
 *  Chaque EC dit qui l'a mené, ce qui s'est dit, et l'avis : « go » ouvre
 *  l'étape suivante, « no go » écarte le candidat (avec son motif, qui nourrit
 *  le tableau de bord). Le formulaire propose par défaut le niveau de l'étape
 *  où se trouve le candidat.
 * =============================================================================
 */

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, Pencil, Plus } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte, ZoneTexte } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { Badge } from "@/components/ui/badge";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { AVIS_ENTRETIEN, MOTIFS_NO_GO, NIVEAUX_ENTRETIEN, lireReferentiel } from "@/lib/referentiels";
import { formaterDateHeure } from "@/lib/utils";
import type { OptionSimple } from "@/lib/options-formulaire";
import { enregistrerEntretien, modifierEntretien } from "@/app/candidats/actions";

export type EntretienAffiche = {
  id: string;
  niveau: number;
  dateEntretien: Date;
  compteRendu: string;
  avis: string;
  motifNoGo: string | null;
  intervieweur: string | null;
  /** Pour pré-remplir la correction (21/12/2026). */
  intervieweurId: string | null;
};

export function EntretiensCandidat({
  candidatId,
  entretiens,
  utilisateurs,
  niveauParDefaut,
  utilisateurCourantId,
  lectureSeule,
  corrigeable = false,
  ajoutExperience,
}: {
  candidatId: string;
  /** Le bouton « Modifier » d'un EC : qui peut modifier la fiche (le service revérifie). */
  corrigeable?: boolean;
  entretiens: EntretienAffiche[];
  utilisateurs: OptionSimple[];
  /** Niveau de l'étape où se trouve le candidat (1 en EC1…), 0 avant EC1. */
  niveauParDefaut: number;
  utilisateurCourantId: string | null;
  lectureSeule: boolean;
  /**
   * Lot « Intelligence de compte » : la rubrique « Expériences », affichée
   * sous le formulaire de l'EC — un formulaire à part (deux formulaires ne
   * s'imbriquent pas), mais au même endroit, pendant l'entretien.
   */
  ajoutExperience?: React.ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  // L'EC en cours de correction (21/12/2026) : un seul à la fois.
  const [enCorrection, setEnCorrection] = useState<string | null>(null);

  return (
    <Carte>
      <EnTeteCarte
        titre="Entretiens internes"
        sousTitre={entretiens.length > 0 ? `${entretiens.length} EC` : "Aucun EC enregistré"}
        action={
          // Liste vide : le bouton est dans l'état vide, pas deux fois.
          lectureSeule || niveauParDefaut === 0 || ouvert || entretiens.length === 0 ? undefined : (
            <Bouton type="button" taille="sm" onClick={() => setOuvert(true)}>
              <Plus aria-hidden className="size-3.5" />
              Enregistrer un EC
            </Bouton>
          )
        }
      />

      {ouvert ? (
        <FormulaireEntretien
          candidatId={candidatId}
          utilisateurs={utilisateurs}
          niveauParDefaut={niveauParDefaut}
          utilisateurCourantId={utilisateurCourantId}
          onTermine={() => setOuvert(false)}
        />
      ) : null}
      {ouvert && ajoutExperience ? (
        <div className="border-b border-bordure">
          <p className="px-5 pt-4 text-xs font-semibold tracking-wide text-texte-doux uppercase">
            Expériences citées pendant l&apos;entretien
          </p>
          {ajoutExperience}
        </div>
      ) : null}

      {niveauParDefaut === 0 && entretiens.length === 0 ? (
        <p className="p-5 text-sm text-texte-faible">
          Les EC s&apos;enregistrent une fois le candidat passé en EC1.
        </p>
      ) : entretiens.length === 0 && !ouvert ? (
        // Un état vide dit quoi faire et offre le bouton (08/12/2026).
        <div className="flex flex-wrap items-center justify-between gap-3 p-5" data-etat-vide-action>
          <p className="text-sm text-texte-doux">Aucun EC encore : enregistrez le premier après l&apos;entretien.</p>
          {lectureSeule ? null : (
            <Bouton type="button" variante="principal" taille="sm" onClick={() => setOuvert(true)}>
              <Plus aria-hidden className="size-3.5" />
              Enregistrer un EC
            </Bouton>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-bordure">
          {entretiens.map((entretien) => {
            const avis = lireReferentiel(AVIS_ENTRETIEN, entretien.avis);
            if (enCorrection === entretien.id) {
              return (
                <li key={entretien.id} data-ec-en-correction={entretien.id}>
                  <FormulaireEntretien
                    candidatId={candidatId}
                    utilisateurs={utilisateurs}
                    niveauParDefaut={entretien.niveau}
                    utilisateurCourantId={utilisateurCourantId}
                    entretien={entretien}
                    onTermine={() => setEnCorrection(null)}
                  />
                </li>
              );
            }
            return (
              <li key={entretien.id} className="px-5 py-3">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold">EC{entretien.niveau}</span>
                  <Badge ton={avis.ton} petit>
                    {avis.libelle}
                  </Badge>
                  {entretien.motifNoGo ? (
                    <span className="text-xs text-danger">
                      {lireReferentiel(MOTIFS_NO_GO, entretien.motifNoGo).libelle}
                    </span>
                  ) : null}
                  {lectureSeule || !corrigeable ? null : (
                    <button
                      type="button"
                      data-modifier-ec={entretien.id}
                      onClick={() => setEnCorrection(entretien.id)}
                      className="ml-auto inline-flex items-center gap-1 text-xs text-texte-doux hover:text-texte"
                    >
                      <Pencil aria-hidden className="size-3" />
                      Modifier
                    </button>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-texte-faible">
                  {formaterDateHeure(entretien.dateEntretien)}
                  {entretien.intervieweur ? ` · mené par ${entretien.intervieweur}` : ""}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                  {entretien.compteRendu}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Carte>
  );
}

function FormulaireEntretien({
  candidatId,
  utilisateurs,
  niveauParDefaut,
  utilisateurCourantId,
  entretien,
  onTermine,
}: {
  candidatId: string;
  utilisateurs: OptionSimple[];
  niveauParDefaut: number;
  utilisateurCourantId: string | null;
  /** Donné : on CORRIGE cet EC (son niveau ne change pas). Absent : on en enregistre un. */
  entretien?: EntretienAffiche;
  onTermine: () => void;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(
    entretien ? modifierEntretien.bind(null, candidatId, entretien.id) : enregistrerEntretien.bind(null, candidatId),
    null,
  );
  const [avis, setAvis] = useState(entretien?.avis ?? "GO");
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  useEffect(() => {
    if (etat?.succes) {
      router.refresh();
      onTermine();
    }
  }, [etat, router, onTermine]);

  // La date à proposer, en heure locale, au format du champ `datetime-local`.
  const dateLocale = new Date(entretien ? new Date(entretien.dateEntretien) : new Date());
  dateLocale.setMinutes(dateLocale.getMinutes() - dateLocale.getTimezoneOffset());

  return (
    <form action={envoyer} className="border-b border-bordure bg-surface-basse">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-x-4 gap-y-3 p-5 sm:grid-cols-2">
        {entretien ? (
          // Le niveau ne se corrige pas : un EC1 ne devient pas un EC2.
          <p className="self-end text-sm font-semibold">Correction de l&apos;EC{entretien.niveau}</p>
        ) : (
          <ChampFormulaire id="niveau" libelle="Entretien" obligatoire erreurs={erreurs?.niveau}>
            <ListeChoix
              id="niveau"
              name="niveau"
              options={Array.from({ length: NIVEAUX_ENTRETIEN }, (_, index) => ({
                valeur: String(index + 1),
                libelle: `EC${index + 1}`,
              }))}
              valeurInitiale={String(Math.min(niveauParDefaut, NIVEAUX_ENTRETIEN))}
            />
          </ChampFormulaire>
        )}
        <ChampFormulaire id="dateEntretien" libelle="Date" obligatoire erreurs={erreurs?.dateEntretien}>
          <Champ id="dateEntretien" name="dateEntretien" type="datetime-local" defaultValue={dateLocale.toISOString().slice(0, 16)} required />
        </ChampFormulaire>
        <ChampFormulaire id="intervieweurId" libelle="Mené par" obligatoire erreurs={erreurs?.intervieweurId}>
          <ListeChoix
            id="intervieweurId"
            name="intervieweurId"
            options={optionsDeFiches(utilisateurs)}
            valeurInitiale={entretien ? (entretien.intervieweurId ?? "") : (utilisateurCourantId ?? "")}
            placeholder="Choisir…"
          />
        </ChampFormulaire>
        <ChampFormulaire id="avis" libelle="Avis" obligatoire erreurs={erreurs?.avis}>
          <ListeChoix
            id="avis"
            name="avis"
            options={AVIS_ENTRETIEN}
            valeur={avis}
            surChangement={setAvis}
          />
        </ChampFormulaire>
        {avis === "NO_GO" ? (
          <ChampFormulaire id="motifNoGo" libelle="Motif du no go" obligatoire erreurs={erreurs?.motifNoGo}>
            <ListeChoix
              id="motifNoGo"
              name="motifNoGo"
              options={MOTIFS_NO_GO}
              valeurInitiale={entretien?.motifNoGo ?? undefined}
              placeholder="Choisir…"
            />
          </ChampFormulaire>
        ) : null}
        <ChampFormulaire id="compteRendu" libelle="Compte rendu" obligatoire className="sm:col-span-2" erreurs={erreurs?.compteRendu}>
          <ZoneTexte id="compteRendu" name="compteRendu" rows={4} defaultValue={entretien?.compteRendu} required />
        </ChampFormulaire>
      </div>
      <div className="flex justify-end gap-2 px-5 pb-4">
        <button type="button" onClick={onTermine} className="text-xs text-texte-doux hover:text-texte">
          Annuler
        </button>
        <BoutonEnvoi libelle={entretien ? "Enregistrer les corrections" : "Enregistrer l'EC"} />
      </div>
    </form>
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
