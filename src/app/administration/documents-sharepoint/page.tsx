/**
 * =============================================================================
 *  Administration — Envoi des documents vers SharePoint (jour J)
 * =============================================================================
 *  Un écran qui ne sert qu'une fois, le jour de la mise en service
 *  (`docs/EXPLOITATION.md`, section 3, étape 8). Il se lit de haut en bas :
 *  le contrôle AVANT, l'envoi par lots, le contrôle APRÈS. Le transfert n'est
 *  fini que lorsque le contrôle après est entièrement vert.
 *
 *  LE CONTRÔLE APRÈS SE DEMANDE, il ne se calcule pas à chaque affichage : il
 *  interroge SharePoint une fois par document, ce qui prend du temps sur une
 *  base de quelques centaines de CV. Le contrôle avant, lui, ne lit que le
 *  disque de l'application.
 *
 *  La page ne décide rien : le service refuse qui n'a pas la permission, et
 *  le `notFound()` n'est qu'une politesse.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CloudUpload } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EnTeteCarte } from "@/components/ui/primitives";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import { stockagesDuTransfert } from "@/lib/documents/stockage";
import {
  controlerApresEnvoi,
  controlerAvantEnvoi,
  type AnomalieDocument,
} from "@/lib/services/envoi-documents-sharepoint";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { BoutonEnvoi } from "@/app/administration/documents-sharepoint/bouton-envoi";

export const metadata: Metadata = { title: "Documents vers SharePoint" };
export const dynamic = "force-dynamic";

const ADRESSE = "/administration/documents-sharepoint";

/** Une ligne de contrôle : ce qu'on vérifie, et si c'est vrai. */
function Verification({ libelle, valeur, juste }: { libelle: string; valeur: string; juste: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3">
      <span className="text-sm text-texte-doux">{libelle}</span>
      <span className="flex items-center gap-3">
        <span className="text-sm font-semibold text-texte tabular-nums">{valeur}</span>
        <Badge ton={juste ? "succes" : "danger"} petit>
          {juste ? "OK" : "À reprendre"}
        </Badge>
      </span>
    </div>
  );
}

function Anomalies({ anomalies }: { anomalies: AnomalieDocument[] }) {
  if (anomalies.length === 0) return null;
  return (
    <Tableau>
      <EnTeteTableau>
        <Th>Candidat</Th>
        <Th>Fichier</Th>
        <Th>Problème</Th>
      </EnTeteTableau>
      <CorpsTableau>
        {anomalies.map((anomalie) => (
          <LigneTableau key={anomalie.documentId}>
            <Td>{anomalie.candidat}</Td>
            <Td className="text-texte-doux">{anomalie.nomFichier}</Td>
            <Td className="text-danger">{anomalie.probleme}</Td>
          </LigneTableau>
        ))}
      </CorpsTableau>
    </Tableau>
  );
}

export default async function PageDocumentsSharePoint({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const contexte = await contexteLecture();
  const stockages = stockagesDuTransfert();
  const avant = await controlerAvantEnvoi(contexte, stockages);

  const enTete = (
    <EnTetePage
      titre={
        <span className="flex items-center gap-2">
          <CloudUpload className="size-5 text-texte-doux" />
          Documents vers SharePoint
        </span>
      }
      sousTitre="Le jour J : déposer dans SharePoint les documents de la base restaurée, puis prouver que chacun est à sa place."
    />
  );

  if (!avant.succes) {
    // Sans la permission, cet écran n'existe pas ; sans SharePoint, il dit
    // quelle étape manque.
    if (avant.code !== "ETAT") notFound();
    return (
      <>
        {enTete}
        <div className="px-8 py-6">
          <Carte>
            <EnTeteCarte titre="SharePoint n'est pas branché" sousTitre={avant.message} />
          </Carte>
        </div>
      </>
    );
  }

  const controleDemande = (await searchParams).controle === "apres";
  const apres = controleDemande ? await controlerApresEnvoi(contexte, stockages) : null;
  const { fiches, clesLocales, presents, dejaEnvoyes, anomalies } = avant.donnees;

  return (
    <>
      {enTete}
      <div className="space-y-6 px-8 py-6">
        <Carte>
          <EnTeteCarte
            titre="1. Contrôle avant"
            sousTitre="Chaque fiche qui pointe vers le disque de l'application doit y retrouver son fichier, à la taille enregistrée sur la fiche."
          />
          <div className="divide-y divide-bordure">
            <Verification libelle="Fiches document avec fichier" valeur={String(fiches)} juste />
            <Verification
              libelle="Encore sur le disque : fichiers retrouvés"
              valeur={`${presents} / ${clesLocales}`}
              juste={presents === clesLocales}
            />
            <Verification libelle="Déjà dans SharePoint" valeur={String(dejaEnvoyes)} juste />
          </div>
          <Anomalies anomalies={anomalies} />
        </Carte>

        <Carte>
          <EnTeteCarte
            titre="2. Envoi"
            sousTitre="Par lots, pour ne pas dépasser la durée d'une requête. Cliquez jusqu'à ce qu'il ne reste rien : ce qui est parti ne repart pas, et un fichier en anomalie reste sur le disque."
          />
          <div className="p-5">
            <BoutonEnvoi restants={clesLocales} />
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte
            titre="3. Contrôle après"
            sousTitre="Interroge SharePoint pour chaque document. Le transfert n'est fini que si tout est vert."
            action={
              <BoutonLien href={`${ADRESSE}?controle=apres`} taille="sm">
                {controleDemande ? "Relancer le contrôle" : "Lancer le contrôle"}
              </BoutonLien>
            }
          />
          {apres === null ? null : !apres.succes ? (
            <p className="p-5 text-sm text-danger">{apres.message}</p>
          ) : (
            <>
              <div className="divide-y divide-bordure">
                <Verification
                  libelle="Fiches document avec fichier"
                  valeur={String(apres.donnees.fiches)}
                  juste
                />
                <Verification
                  libelle="Fichiers dans la bibliothèque SharePoint"
                  valeur={String(apres.donnees.fichiersSharePoint)}
                  juste={apres.donnees.fichiersSharePoint === apres.donnees.fiches}
                />
                <Verification
                  libelle="Clés encore locales"
                  valeur={String(apres.donnees.clesLocales)}
                  juste={apres.donnees.clesLocales === 0}
                />
                <Verification
                  libelle="Dans le dossier de leur candidat, à la bonne taille"
                  valeur={`${apres.donnees.bienRanges} / ${apres.donnees.fiches}`}
                  juste={apres.donnees.bienRanges === apres.donnees.fiches}
                />
              </div>
              <Anomalies anomalies={apres.donnees.anomalies} />
              <p
                className={
                  apres.donnees.conforme
                    ? "border-t border-bordure p-5 text-sm font-semibold text-succes"
                    : "border-t border-bordure p-5 text-sm font-semibold text-danger"
                }
              >
                {apres.donnees.conforme
                  ? "Transfert terminé : chaque document est dans SharePoint, à sa place."
                  : "Transfert inachevé : reprenez les lignes en rouge, puis relancez le contrôle."}
              </p>
            </>
          )}
        </Carte>
      </div>
    </>
  );
}
