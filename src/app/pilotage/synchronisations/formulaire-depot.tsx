"use client";

/**
 * =============================================================================
 *  Déposer un export de paie ou de facturation
 * =============================================================================
 *  Le formulaire change selon l'objet demandé, et ce n'est pas de la
 *  cosmétique : l'outil de paie ne raisonne qu'en MOIS — son endpoint rend un
 *  total par contrat et par mois — tandis qu'une facture s'émet à une DATE.
 *  Le schéma du service refuse d'ailleurs l'un sans l'autre ; afficher les
 *  deux champs en permanence ferait découvrir la règle par un message
 *  d'erreur.
 *
 *  POURQUOI LES OUTILS SE FILTRENT AUSSI. Payfit ne connaît aucune facture et
 *  Qonto aucun salarié (règle 26). Déposer un export Qonto en face des CRA
 *  n'échouerait pas franchement : le lecteur de paie écarterait les lignes une
 *  à une, et l'écran afficherait un succès à zéro ligne — le genre de résultat
 *  qu'on relit trois fois avant de comprendre.
 * =============================================================================
 */

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertTriangle, CheckCircle2, Loader2, Upload, UploadCloud } from "lucide-react";
import { Bouton, Carte, EnTeteCarte, Selecteur } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import {
  estObjetDePaie,
  OBJETS_FINANCIERS,
  SOURCES_FINANCIERES,
  type ObjetFinancier,
  type SourceFinanciere,
} from "@/lib/referentiels";
import { cn, formaterNombre } from "@/lib/utils";
import { deposerExport, type ResultatDepot } from "./actions";

/** Les outils que l'on peut déclarer, selon ce que l'on dépose. */
const OUTILS_DE_PAIE: readonly SourceFinanciere[] = ["PAYFIT"];
const OUTILS_DE_FACTURATION: readonly SourceFinanciere[] = ["QONTO", "PENNYLANE"];

/** Même habillage que les champs de `ChampFormulaire`, pour les types natifs. */
const CLASSE_CHAMP =
  "w-full rounded-lg border border-bordure bg-surface-basse px-3 py-2 text-sm text-texte outline-none transition-colors focus:border-marque/60";

export function FormulaireDepot({
  moisParDefaut,
  duParDefaut,
  auParDefaut,
}: {
  /** Dernier mois CLOS : on ne réclame pas la paie d'un mois non terminé. */
  moisParDefaut: string;
  duParDefaut: string;
  auParDefaut: string;
}) {
  const [resultat, deposer] = useActionState(deposerExport, null);
  const [objet, setObjet] = useState<ObjetFinancier>("CRA");

  const paie = estObjetDePaie(objet);
  const outilsRetenus = paie ? OUTILS_DE_PAIE : OUTILS_DE_FACTURATION;
  const outils = SOURCES_FINANCIERES.filter((source) =>
    outilsRetenus.includes(source.valeur),
  );

  return (
    <Carte>
      <EnTeteCarte
        titre="Déposer un export"
        sousTitre="Un fichier exporté de Payfit ou de Qonto. Rien n'est envoyé vers ces outils : le CRM ne fait que lire."
      />

      {resultat && !resultat.succes ? (
        <AlerteFormulaire message={resultat.message} erreurs={resultat.erreurs} />
      ) : null}

      {resultat?.succes ? <Bilan bilan={resultat} /> : null}

      <form action={deposer} className="space-y-5 p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <ChampFormulaire
            id="objet"
            libelle="Ce que contient l'export"
            obligatoire
            aide={OBJETS_FINANCIERS.find((entree) => entree.valeur === objet)?.aide}
          >
            <Selecteur
              id="objet"
              name="objet"
              value={objet}
              onChange={(evenement) => setObjet(evenement.target.value as ObjetFinancier)}
            >
              {OBJETS_FINANCIERS.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="outil"
            libelle="Outil d'origine"
            obligatoire
            aide="Déclaré, jamais deviné : c'est lui qui évite de créer une seconde série de lignes le jour où l'API sera branchée."
          >
            {/* La clé force React à remonter un <select> neuf quand la liste
                change : sans elle, « Qonto » resterait sélectionné en passant
                des factures aux CRA, et partirait tel quel. */}
            <Selecteur key={paie ? "paie" : "facturation"} id="outil" name="outil">
              {outils.map((source) => (
                <option key={source.valeur} value={source.valeur}>
                  {source.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>
        </div>

        {paie ? (
          <ChampFormulaire
            id="mois"
            libelle="Mois concerné"
            obligatoire
            aide="L'outil de paie ne raisonne qu'en mois. Le dernier mois clos est proposé : on ne réclame pas la paie d'un mois en cours."
          >
            <input
              id="mois"
              name="mois"
              type="month"
              defaultValue={moisParDefaut}
              required
              className={CLASSE_CHAMP}
            />
          </ChampFormulaire>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            <ChampFormulaire id="du" libelle="Période d'émission — du" obligatoire>
              <input
                id="du"
                name="du"
                type="date"
                defaultValue={duParDefaut}
                required
                className={CLASSE_CHAMP}
              />
            </ChampFormulaire>
            <ChampFormulaire id="au" libelle="au" obligatoire>
              <input
                id="au"
                name="au"
                type="date"
                defaultValue={auParDefaut}
                required
                className={CLASSE_CHAMP}
              />
            </ChampFormulaire>
          </div>
        )}

        <ZoneDepot />
      </form>
    </Carte>
  );
}

/**
 * Zone de dépôt. L'`<input type="file">` natif est masqué mais reste
 * pleinement fonctionnel : on garde l'accessibilité clavier et le
 * glisser-déposer du navigateur, que l'on perdrait avec une zone reconstruite.
 */
function ZoneDepot() {
  const { pending } = useFormStatus();
  const [nomFichier, setNomFichier] = useState<string | null>(null);

  return (
    <div>
      <label
        htmlFor="fichier"
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
          pending
            ? "border-marque/40 bg-marque/5"
            : "border-bordure bg-surface-basse hover:border-marque/50 hover:bg-marque/[0.04]",
        )}
      >
        <span className="mb-4 flex size-12 items-center justify-center rounded-xl border border-bordure bg-surface-haute">
          {pending ? (
            <Loader2 className="size-5 animate-spin text-marque-300" />
          ) : (
            <Upload className="size-5 text-texte-doux" />
          )}
        </span>

        <span className="text-sm font-semibold text-texte">
          {pending
            ? "Lecture de l'export…"
            : (nomFichier ?? "Déposez l'export ou cliquez pour parcourir")}
        </span>
        <span className="mt-1.5 text-xs text-texte-doux">
          Excel (.xlsx, .xlsm) ou CSV · 15 Mo maximum
        </span>

        <input
          id="fichier"
          name="fichier"
          type="file"
          accept=".xlsx,.xlsm,.csv"
          required
          disabled={pending}
          onChange={(evenement) => setNomFichier(evenement.target.files?.[0]?.name ?? null)}
          className="sr-only"
        />
      </label>

      <div className="mt-5 flex items-center justify-between gap-4">
        <p className="text-xs text-texte-faible">
          Le fichier est lu puis effacé : les données de paie ne traînent pas sur le disque.
        </p>
        <BoutonEnvoi actif={Boolean(nomFichier)} />
      </div>
    </div>
  );
}

function BoutonEnvoi({ actif }: { actif: boolean }) {
  const { pending } = useFormStatus();

  return (
    <Bouton type="submit" variante="principal" disabled={!actif || pending}>
      {pending ? (
        <>
          <Loader2 className="size-4 animate-spin" />
          Lecture…
        </>
      ) : (
        <>
          <UploadCloud className="size-4" />
          Lire cet export
        </>
      )}
    </Bouton>
  );
}

/**
 * Ce que la lecture a produit.
 *
 * LES LIGNES ÉCARTÉES SONT NOMMÉES, jamais comptées en silence (règle 26) :
 * annoncer « 47 lignes lues » sans dire que trois ont été jetées fait croire à
 * un chiffre complet, et c'est le pire des deux mondes.
 */
function Bilan({ bilan }: { bilan: Extract<ResultatDepot, { succes: true }> }) {
  const pluriel = (nombre: number) => (nombre > 1 ? "s" : "");

  return (
    <div className="mx-6 mt-6 rounded-lg border border-succes/30 bg-succes/10 px-4 py-3.5">
      <p className="flex items-center gap-2.5 text-sm font-semibold text-succes">
        <CheckCircle2 className="size-4 shrink-0" />
        {formaterNombre(bilan.lignesLues)} ligne{pluriel(bilan.lignesLues)} lue
        {pluriel(bilan.lignesLues)}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge ton="succes" petit>
          {formaterNombre(bilan.creees)} créée{pluriel(bilan.creees)}
        </Badge>
        <Badge ton="info" petit>
          {formaterNombre(bilan.modifiees)} modifiée{pluriel(bilan.modifiees)}
        </Badge>
        <Badge ton="neutre" petit>
          {formaterNombre(bilan.inchangees)} inchangée{pluriel(bilan.inchangees)}
        </Badge>
        {bilan.absentes > 0 ? (
          <Badge
            ton="attention"
            petit
            title="Retirées chez le fournisseur : sorties des totaux, jamais effacées."
          >
            {formaterNombre(bilan.absentes)} absente{pluriel(bilan.absentes)}
          </Badge>
        ) : null}
        {bilan.rattachees > 0 ? (
          <Badge
            ton="accent"
            petit
            title="Rattachées d'elles-mêmes par des rapprochements déjà confirmés."
          >
            {formaterNombre(bilan.rattachees)} rattachée{pluriel(bilan.rattachees)}
          </Badge>
        ) : null}
      </div>

      {bilan.ecartees.length > 0 ? (
        <div className="mt-3.5 border-t border-succes/20 pt-3">
          <p className="flex items-center gap-2 text-xs font-semibold text-attention">
            <AlertTriangle className="size-3.5 shrink-0" />
            {formaterNombre(bilan.ecartees.length)} ligne{pluriel(bilan.ecartees.length)} écartée
            {pluriel(bilan.ecartees.length)}, à corriger dans l&apos;outil source
          </p>
          <ul className="mt-1.5 space-y-0.5">
            {bilan.ecartees.map((ligne, index) => (
              <li key={`${ligne.repere}-${index}`} className="text-xs text-texte-doux">
                <span className="opacity-70">{ligne.repere} :</span> {ligne.motif}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
