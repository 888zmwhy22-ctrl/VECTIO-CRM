"use client";

/**
 * =============================================================================
 *  Les données d'un contrat, sur la fiche candidat (lot 11b)
 * =============================================================================
 *  Ce que les modèles de contrat attendent et que le CRM ne savait pas :
 *  statut cadre, CDI ou CDD (sa fin et son motif), période d'essai, adresse,
 *  société de portage, classification Syntec. Un champ laissé vide s'imprime
 *  « [à compléter] » dans le document : rien n'est inventé.
 *
 *  JAMAIS la date ni le lieu de naissance, ni le numéro de sécurité sociale
 *  (décision D3) : le CRM ne les demande pas, le document les laisse à
 *  compléter à la main.
 * =============================================================================
 */

import { useActionState, useState } from "react";
import { Bouton, Champ, Libelle } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { CONTRATS_TRAVAIL, MOTIFS_CDD, STATUTS_CADRE } from "@/lib/referentiels";
import { renseignerDonneesContratAction } from "@/app/documents/contrats-actions";

export type ValeursDonneesContrat = {
  statutCadre: string | null;
  contratTravail: string | null;
  cddFinLe: string | null;
  cddMotif: string | null;
  essaiDureeMois: number | null;
  essaiFinLe: string | null;
  essaiRenouvelleJusquAu: string | null;
  adressePostale: string | null;
  portageRaisonSociale: string | null;
  portageSiren: string | null;
  portageAdresse: string | null;
  syntecPosition: string | null;
  syntecCoefficient: number | null;
};

const options = (liste: readonly { valeur: string; libelle: string }[]) => liste.map((e) => ({ valeur: e.valeur, libelle: e.libelle }));

export function DonneesContrat({
  candidatId,
  valeurs,
  portage,
  modifiable,
}: {
  candidatId: string;
  valeurs: ValeursDonneesContrat;
  /** Un consultant porté : sa société de portage signe le contrat. */
  portage: boolean;
  modifiable: boolean;
}) {
  const [etat, envoyer, enCours] = useActionState(renseignerDonneesContratAction.bind(null, candidatId), null);
  const [contrat, setContrat] = useState(valeurs.contratTravail ?? "");

  return (
    <form action={envoyer} className="space-y-3 px-5 py-4 text-sm" data-donnees-contrat>
      <fieldset disabled={!modifiable || enCours} className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Libelle>Statut</Libelle>
          <ListeChoix name="statutCadre" aria-label="Statut cadre" libelleVide="Non renseigné" options={options(STATUTS_CADRE)} valeurInitiale={valeurs.statutCadre ?? ""} />
        </div>
        <div className="space-y-1">
          <Libelle>Contrat de travail</Libelle>
          <ListeChoix
            name="contratTravail"
            aria-label="Contrat de travail"
            libelleVide="Non renseigné"
            options={options(CONTRATS_TRAVAIL)}
            valeurInitiale={valeurs.contratTravail ?? ""}
            surChangement={setContrat}
          />
        </div>
        {contrat === "CDD" ? (
          <>
            <label className="space-y-1">
              <Libelle>Fin du CDD</Libelle>
              <Champ type="date" name="cddFinLe" defaultValue={valeurs.cddFinLe ?? ""} />
            </label>
            <div className="space-y-1">
              <Libelle>Motif du CDD</Libelle>
              <ListeChoix name="cddMotif" aria-label="Motif du CDD" libelleVide="Non renseigné" options={options(MOTIFS_CDD)} valeurInitiale={valeurs.cddMotif ?? ""} />
            </div>
          </>
        ) : null}
        <label className="space-y-1">
          <Libelle>Période d&apos;essai (mois)</Libelle>
          <Champ type="number" name="essaiDureeMois" min={1} max={8} defaultValue={valeurs.essaiDureeMois ?? ""} />
        </label>
        <label className="space-y-1">
          <Libelle>Fin de la période d&apos;essai</Libelle>
          <Champ type="date" name="essaiFinLe" defaultValue={valeurs.essaiFinLe ?? ""} />
        </label>
        <label className="space-y-1">
          <Libelle>Renouvelée jusqu&apos;au</Libelle>
          <Champ type="date" name="essaiRenouvelleJusquAu" defaultValue={valeurs.essaiRenouvelleJusquAu ?? ""} />
        </label>
        <label className="space-y-1 sm:col-span-2">
          <Libelle>Adresse postale</Libelle>
          <Champ name="adressePostale" maxLength={300} defaultValue={valeurs.adressePostale ?? ""} />
        </label>
        <label className="space-y-1">
          <Libelle>Classification Syntec : position</Libelle>
          <Champ name="syntecPosition" placeholder="2.2" defaultValue={valeurs.syntecPosition ?? ""} />
        </label>
        <label className="space-y-1">
          <Libelle>Coefficient</Libelle>
          <Champ type="number" name="syntecCoefficient" min={95} max={500} defaultValue={valeurs.syntecCoefficient ?? ""} />
        </label>
        {portage ? (
          <>
            <label className="space-y-1">
              <Libelle>Société de portage</Libelle>
              <Champ name="portageRaisonSociale" maxLength={160} defaultValue={valeurs.portageRaisonSociale ?? ""} />
            </label>
            <label className="space-y-1">
              <Libelle>Son SIREN</Libelle>
              <Champ name="portageSiren" inputMode="numeric" defaultValue={valeurs.portageSiren ?? ""} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <Libelle>Son adresse</Libelle>
              <Champ name="portageAdresse" maxLength={300} defaultValue={valeurs.portageAdresse ?? ""} />
            </label>
          </>
        ) : null}
      </fieldset>
      <p className="text-xs text-texte-doux">
        Ni date ni lieu de naissance, ni numéro de sécurité sociale : le CRM ne les garde pas, le contrat les laisse à compléter.
      </p>
      {modifiable ? (
        <div className="flex items-center gap-3">
          <Bouton type="submit" taille="sm" disabled={enCours}>
            Enregistrer
          </Bouton>
          {etat?.succes ? <span className="text-xs text-succes">Enregistré.</span> : null}
          {etat?.succes === false ? (
            <span role="alert" className="text-xs text-danger">
              {etat.message}
            </span>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
