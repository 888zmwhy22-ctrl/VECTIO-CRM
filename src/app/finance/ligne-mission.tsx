"use client";

/**
 * Une mission du mois dans l'espace Finance, et sa saisie SUR LA LIGNE MÊME
 * (décision de Louis : pas d'écran de plus). Le panneau s'ouvre sous la
 * ligne ; il appelle le service ordinaire, qui revérifie tout.
 *
 * CE QUI VIENT D'UN OUTIL SE LIT, IL NE SE SAISIT PAS : un CRA de Payfit ou
 * une facture de Qonto s'affiche avec sa source et sans bouton « Modifier »
 * (règle 26).
 */

import { Fragment, useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Td } from "@/components/ui/tableau";
import { enregistrerCraAction, enregistrerFactureAction } from "@/app/finance/actions";
import { cleJour } from "@/lib/periodes";
import { formaterDate } from "@/lib/utils";
import { TAUX_TVA_FACTURE, type ResultatAction } from "@/lib/validations";
import { TYPES_HNO, type TypeHno } from "@/lib/referentiels";
import type { MissionDuMoisFinance } from "@/lib/services/pilotage";

const euros = (centimes: number) =>
  `${(centimes / 100).toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;
const jours = (centiemes: number) => (centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const versChamp = (date: Date | null) => (date ? cleJour(date) : "");
const versSaisie = (centimes: number) => String(centimes / 100).replace(".", ",");

/**
 * Les quantités HNO se CHOISISSENT dans une liste (décision de Louis : en un
 * clic, aucun texte libre) : demi-journées pour un samedi ou un dimanche,
 * heures pleines pour la nuit, unités pour l'astreinte.
 */
function optionsQuantite(type: TypeHno) {
  const pas = type === "SAMEDI" || type === "DIMANCHE_FERIE" ? 50 : 100;
  const max = type === "SAMEDI" ? 500 : type === "DIMANCHE_FERIE" ? 1000 : type === "NUIT" ? 8000 : 3100;
  const options = [];
  for (let c = 0; c <= max; c += pas) options.push({ valeur: String(c / 100).replace(".", ","), libelle: c === 0 ? "0" : jours(c) });
  return options;
}
const UNITES_HNO: Record<TypeHno, string> = {
  SAMEDI: "jours",
  DIMANCHE_FERIE: "jours",
  NUIT: "heures",
  ASTREINTE: "astreintes",
};

type Panneau = null | "cra" | "nouvelle-facture" | { facture: string };

function Envoyer({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" taille="sm" disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}

function Message({ etat }: { etat: ResultatAction | null }) {
  if (!etat || etat.succes) return null;
  return (
    <p role="alert" className="text-xs text-danger sm:col-span-full">
      {etat.message}
    </p>
  );
}

function FormulaireCra({ mission, mois, fermer }: { mission: MissionDuMoisFinance; mois: string; fermer: () => void }) {
  const [etat, envoyer] = useActionState(enregistrerCraAction, null);
  useEffect(() => {
    if (etat?.succes) fermer();
  }, [etat, fermer]);
  const cra = mission.cra;
  const prevus = cra ? cra.joursCentiemes : mission.joursPrevusCentiemes;
  return (
    <form action={envoyer} className="grid items-end gap-3 sm:grid-cols-[10rem_auto_auto_auto]">
      <input type="hidden" name="missionId" value={mission.id} />
      <input type="hidden" name="mois" value={mois} />
      <ChampFormulaire id={`jours-${mission.id}`} libelle="Jours travaillés" obligatoire erreurs={etat && !etat.succes ? etat.erreurs?.jours : undefined}>
        <Champ id={`jours-${mission.id}`} name="jours" inputMode="decimal" defaultValue={jours(prevus)} />
      </ChampFormulaire>
      <label className="flex h-9 cursor-pointer items-center gap-2 text-sm text-texte">
        <input type="checkbox" name="recu" defaultChecked={cra?.recu ?? false} className="size-4 accent-marque" />
        Reçu
      </label>
      <label className="flex h-9 cursor-pointer items-center gap-2 text-sm text-texte">
        <input type="checkbox" name="valide" defaultChecked={cra?.valide ?? false} className="size-4 accent-marque" />
        Validé
      </label>
      <fieldset className="grid gap-3 sm:col-span-full sm:grid-cols-4" data-hno-cra>
        <legend className="mb-1 text-xs text-texte-doux">
          Heures non ouvrées du mois — valorisées selon les conditions HNO de la mission
        </legend>
        {TYPES_HNO.map((type) => (
          <ChampFormulaire key={type.valeur} id={`hno-${type.valeur}-${mission.id}`} libelle={`${type.libelle} (${UNITES_HNO[type.valeur]})`}>
            <ListeChoix
              id={`hno-${type.valeur}-${mission.id}`}
              name={`hno_${type.valeur}`}
              options={optionsQuantite(type.valeur)}
              valeurInitiale={jours(cra?.hno[type.valeur] ?? 0)}
              aria-label={`${type.libelle} (${UNITES_HNO[type.valeur]})`}
            />
          </ChampFormulaire>
        ))}
      </fieldset>
      <div className="flex gap-2">
        <Envoyer libelle="Enregistrer le CRA" />
        <Bouton type="button" variante="fantome" taille="sm" onClick={fermer}>
          Annuler
        </Bouton>
      </div>
      <Message etat={etat} />
    </form>
  );
}

function FormulaireFacture({
  mission,
  mois,
  facture,
  fermer,
}: {
  mission: MissionDuMoisFinance;
  mois: string;
  facture: MissionDuMoisFinance["factures"][number] | null;
  fermer: () => void;
}) {
  const [etat, envoyer] = useActionState(enregistrerFactureAction, null);
  useEffect(() => {
    if (etat?.succes) fermer();
  }, [etat, fermer]);
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  // Une nouvelle facture propose jours du CRA (ou prévus) × TJM vendu, plus
  // les HNO côté vente : un point de départ, que l'on corrige.
  // Le calcul (HNO comprises) est fait au serveur : l'écran ne fait que l'afficher.
  const htPropose = mission.htProposeCentimes;
  const regleeParQonto = facture?.reglementSource === "QONTO";
  const id = facture?.id ?? `nouvelle-${mission.id}`;
  return (
    <form action={envoyer} className="grid items-end gap-3 sm:grid-cols-4">
      {facture ? <input type="hidden" name="id" value={facture.id} /> : null}
      <input type="hidden" name="missionId" value={mission.id} />
      <input type="hidden" name="mois" value={mois} />
      <ChampFormulaire id={`numero-${id}`} libelle="Numéro" obligatoire aide="C'est lui qui relie la facture à Qonto." erreurs={erreurs?.numero}>
        <Champ id={`numero-${id}`} name="numero" defaultValue={facture?.numero ?? ""} />
      </ChampFormulaire>
      <ChampFormulaire id={`ht-${id}`} libelle="Montant HT (€)" obligatoire erreurs={erreurs?.montantHt}>
        <Champ
          id={`ht-${id}`}
          name="montantHt"
          inputMode="decimal"
          defaultValue={facture ? versSaisie(facture.htCentimes) : htPropose !== null ? versSaisie(htPropose) : ""}
        />
      </ChampFormulaire>
      <ChampFormulaire id={`tva-${id}`} libelle="TVA">
        <ListeChoix
          id={`tva-${id}`}
          name="tauxTva"
          options={TAUX_TVA_FACTURE.map((taux) => ({ valeur: taux.valeur, libelle: taux.libelle }))}
          valeurInitiale={facture?.tauxTva ?? "2000"}
          aria-label="Taux de TVA"
        />
      </ChampFormulaire>
      <ChampFormulaire id={`emise-${id}`} libelle="Émise le" obligatoire erreurs={erreurs?.emiseLe}>
        <Champ id={`emise-${id}`} name="emiseLe" type="date" defaultValue={versChamp(facture?.emiseLe ?? null)} />
      </ChampFormulaire>
      <ChampFormulaire id={`echeance-${id}`} libelle="Échéance" erreurs={erreurs?.echeanceLe}>
        <Champ id={`echeance-${id}`} name="echeanceLe" type="date" defaultValue={versChamp(facture?.echeanceLe ?? null)} />
      </ChampFormulaire>
      <ChampFormulaire id={`envoyee-${id}`} libelle="Envoyée le" erreurs={erreurs?.envoyeeLe}>
        <Champ id={`envoyee-${id}`} name="envoyeeLe" type="date" defaultValue={versChamp(facture?.envoyeeLe ?? null)} />
      </ChampFormulaire>
      <ChampFormulaire
        id={`reglee-${id}`}
        libelle="Réglée le"
        aide={regleeParQonto ? "Dit par Qonto : ne se change pas ici." : "Vide tant qu'elle n'est pas réglée."}
        erreurs={erreurs?.payeeLe}
      >
        <Champ id={`reglee-${id}`} name="payeeLe" type="date" disabled={regleeParQonto} defaultValue={versChamp(facture?.payeeLe ?? null)} />
      </ChampFormulaire>
      <div className="flex gap-2">
        <Envoyer libelle="Enregistrer la facture" />
        <Bouton type="button" variante="fantome" taille="sm" onClick={fermer}>
          Annuler
        </Bouton>
      </div>
      <Message etat={etat} />
    </form>
  );
}

function SourceBadge({ source }: { source: string }) {
  return (
    <Badge ton="neutre" petit>
      {source === "SAISIE" ? "saisi" : source === "QONTO" ? "Qonto" : source === "PAYFIT" ? "Payfit" : source}
    </Badge>
  );
}

export function LigneMissionFinance({
  mission,
  mois,
  peutSaisir,
  colonnes,
}: {
  mission: MissionDuMoisFinance;
  mois: string;
  peutSaisir: boolean;
  colonnes: number;
}) {
  const [panneau, setPanneau] = useState<Panneau>(null);
  const fermer = () => setPanneau(null);
  const factureOuverte =
    panneau && typeof panneau === "object" ? (mission.factures.find((f) => f.id === panneau.facture) ?? null) : null;

  return (
    <Fragment>
      <tr className="align-top transition-colors hover:bg-survol">
        <Td libelle="Mission">
          <span className="font-medium text-texte">{mission.consultant}</span>
          <span className="block text-xs text-texte-doux">{mission.client}</span>
        </Td>
        <Td libelle="Jours prévus" className="text-right tabular-nums">
          {jours(mission.joursPrevusCentiemes)}
        </Td>
        <Td libelle="CRA">
          {mission.cra ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="tabular-nums">{jours(mission.cra.joursCentiemes)} j</span>
              <Badge ton={mission.cra.recu ? "succes" : "attention"} petit>
                {mission.cra.recu ? "reçu" : "non reçu"}
              </Badge>
              <Badge ton={mission.cra.valide ? "succes" : "neutre"} petit>
                {mission.cra.valide ? "validé" : "à valider"}
              </Badge>
              <SourceBadge source="SAISIE" />
            </span>
          ) : mission.craPayfit ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="tabular-nums">{jours(mission.craPayfit.joursCentiemes)} j</span>
              <Badge ton={mission.craPayfit.valide ? "succes" : "neutre"} petit>
                {mission.craPayfit.valide ? "validé" : "à valider"}
              </Badge>
              <SourceBadge source="PAYFIT" />
            </span>
          ) : (
            <span className="text-texte-faible">—</span>
          )}
        </Td>
        <Td libelle="Factures">
          {mission.factures.length === 0 ? (
            <span className="text-texte-faible">—</span>
          ) : (
            <ul className="space-y-1">
              {mission.factures.map((facture) => (
                <li key={facture.id} className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="font-medium">n° {facture.numero ?? "—"}</span>
                  <span className="tabular-nums">{euros(facture.htCentimes)} HT</span>
                  <span className="text-xs text-texte-doux">
                    émise {formaterDate(facture.emiseLe)} · échéance {formaterDate(facture.echeanceLe)} · envoyée{" "}
                    {formaterDate(facture.envoyeeLe)}
                  </span>
                  <Badge ton={facture.payeeLe ? "succes" : "attention"} petit>
                    {facture.payeeLe
                      ? `réglée le ${formaterDate(facture.payeeLe)}${facture.reglementSource === "QONTO" ? " (Qonto)" : ""}`
                      : "non réglée"}
                  </Badge>
                  <SourceBadge source={facture.source} />
                  {peutSaisir && facture.source === "SAISIE" ? (
                    <Bouton type="button" variante="fantome" taille="sm" onClick={() => setPanneau({ facture: facture.id })}>
                      Modifier
                    </Bouton>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Td>
        <Td libelle="Saisir" className="text-right">
          {peutSaisir ? (
            <span className="inline-flex gap-1.5">
              {mission.craPayfit && !mission.cra ? null : (
                <Bouton type="button" taille="sm" onClick={() => setPanneau(panneau === "cra" ? null : "cra")}>
                  CRA
                </Bouton>
              )}
              <Bouton type="button" taille="sm" onClick={() => setPanneau(panneau === "nouvelle-facture" ? null : "nouvelle-facture")}>
                Facture
              </Bouton>
            </span>
          ) : null}
        </Td>
      </tr>
      {panneau ? (
        <tr className="bg-surface-basse">
          <td colSpan={colonnes} className="px-3.5 py-4">
            {panneau === "cra" ? (
              <FormulaireCra mission={mission} mois={mois} fermer={fermer} />
            ) : (
              <FormulaireFacture
                key={factureOuverte?.id ?? "nouvelle"}
                mission={mission}
                mois={mois}
                facture={factureOuverte}
                fermer={fermer}
              />
            )}
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}
