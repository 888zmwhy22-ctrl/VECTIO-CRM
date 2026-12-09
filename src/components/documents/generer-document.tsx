"use client";

/**
 * =============================================================================
 *  « Générer » un document de mission (lot « Documents de mission »)
 * =============================================================================
 *  Deux temps : l'APERÇU dit quel modèle servira et ce qui s'imprimera
 *  « [à compléter] » (rien n'est inventé), puis la génération range le .docx
 *  dans le dossier du candidat. Le document généré n'est pas signé : il ne
 *  remplace jamais la pièce signée exigée au D+.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Download, FileText, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { apercevoirDocument, genererDocument } from "@/app/documents/actions";
import type { ApercuGeneration } from "@/lib/services/documents-mission";

type Genere = { id: string; nomFichier: string; aCompleter: string[]; pointsHorsModele: number };

export function GenererDocument({
  type,
  ficheId,
  libelle,
  candidats,
}: {
  type: "PTC" | "ORDRE_MISSION" | "SUIVI_MISSION" | "ENTRETIEN_ANNUEL" | "ENTRETIEN_PROFESSIONNEL";
  ficheId: string;
  libelle: string;
  /** PTC : les candidats positionnés, l'un d'eux est cité et reçoit le document. */
  candidats?: { id: string; libelle: string }[];
}) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [candidatId, setCandidatId] = useState(candidats?.length === 1 ? candidats[0].id : "");
  const [apercu, setApercu] = useState<ApercuGeneration | null>(null);
  const [genere, setGenere] = useState<Genere | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const demande = () => ({ type, ficheId, candidatId: candidatId || undefined });

  function regarder(id: string = candidatId) {
    setErreur(null);
    setGenere(null);
    demarrer(async () => {
      const resultat = await apercevoirDocument({ type, ficheId, candidatId: id || undefined });
      if (resultat.succes) setApercu(resultat.donnees);
      else {
        setApercu(null);
        setErreur(resultat.message);
      }
    });
  }

  function generer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await genererDocument(demande());
      if (resultat.succes) {
        setGenere(resultat.donnees);
        router.refresh();
      } else setErreur(resultat.message);
    });
  }

  if (!ouvert) {
    return (
      <Bouton
        type="button"
        taille="sm"
        variante="secondaire"
        onClick={() => {
          setOuvert(true);
          if (!candidats || candidats.length <= 1) regarder();
        }}
      >
        <FileText className="mr-1.5 size-3.5" />
        Générer {libelle.charAt(0).toLowerCase() + libelle.slice(1)}
      </Bouton>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-bordure bg-surface-basse p-3 text-sm">
      <span className="font-semibold text-texte">{libelle}</span>
      {candidats && candidats.length > 1 ? (
        <ListeChoix
          name="candidatId"
          aria-label="Candidat proposé"
          libelleVide="Choisir le candidat proposé"
          options={candidats.map((c) => ({ valeur: c.id, libelle: c.libelle }))}
          valeurInitiale={candidatId}
          surChangement={(valeur: string) => {
            setCandidatId(valeur);
            if (valeur) regarder(valeur);
          }}
        />
      ) : null}
      {enCours ? <Loader2 className="size-4 animate-spin text-texte-doux" /> : null}
      {apercu && !genere ? (
        <div className="flex flex-col gap-1.5 text-xs text-texte-doux">
          {apercu.version === null ? (
            // Audit Business first : le lien ne s'offre qu'à qui peut déposer ;
            // les autres lisent à qui le demander.
            <p className="text-attention">
              Aucun modèle déposé pour cette société :{" "}
              {apercu.depot?.peutDeposer ? (
                <Link href="/administration/modeles-documents" className="font-semibold underline">
                  déposer le modèle
                </Link>
              ) : apercu.depot && apercu.depot.qui.length > 0 ? (
                `demandez à ${apercu.depot.qui.join(" ou ")} de le déposer.`
              ) : (
                "demandez à la direction de le déposer."
              )}
            </p>
          ) : (
            <p>Modèle en vigueur : version {apercu.version}. Fichier : {apercu.nomFichier}</p>
          )}
          {apercu.signataire ? <p data-signataire>Signé pour VECTIO par : {apercu.signataire}</p> : null}
          {apercu.marchandage.length > 0 ? (
            <div className="text-danger" data-marchandage>
              <p className="font-semibold">
                Génération refusée : ces champs laissent entendre une subordination au client (délit de marchandage). Corrigez la fiche
                d&apos;origine.
              </p>
              <ul className="list-disc pl-5">
                {apercu.marchandage.map((ligne) => (
                  <li key={ligne}>{ligne}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {apercu.aCompleter.length > 0 ? (
            <div>
              <p className="font-semibold text-texte">S&apos;imprimeront « [à compléter] » :</p>
              <ul className="list-disc pl-5">
                {apercu.aCompleter.map((champ) => (
                  <li key={champ}>{champ}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p>Tous les champs du modèle sont connus du CRM.</p>
          )}
          {apercu.pointsHorsModele > 0 ? (
            <p className="text-attention">
              Le modèle a cinq blocs de suivi : {apercu.pointsHorsModele} point{apercu.pointsHorsModele > 1 ? "s" : ""} plus récent
              {apercu.pointsHorsModele > 1 ? "s" : ""} n&apos;y figurer{apercu.pointsHorsModele > 1 ? "ont" : "a"} pas.
            </p>
          ) : null}
          {/* Conseil de direction (lot 11c, C1) : rendu par le service à la seule direction. */}
          {apercu.mentionAvocat ? <p>{apercu.mentionAvocat}</p> : null}
        </div>
      ) : null}
      {genere ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-succes">
          Document généré et rangé dans le dossier {type.startsWith("ENTRETIEN") ? "RH du consultant" : "du candidat"}.
          <a href={`/documents/${genere.id}`} className="inline-flex items-center gap-1 text-marque-texte hover:underline">
            <Download className="size-3.5" />
            {genere.nomFichier}
          </a>
        </p>
      ) : null}
      {erreur ? <p className="text-xs text-danger">{erreur}</p> : null}
      <div className="flex flex-wrap gap-2">
        {apercu && apercu.version !== null && apercu.marchandage.length === 0 && !genere ? (
          <Bouton type="button" taille="sm" variante="principal" disabled={enCours} onClick={generer}>
            Générer le .docx
          </Bouton>
        ) : null}
        <Bouton type="button" taille="sm" variante="fantome" onClick={() => setOuvert(false)}>
          Fermer
        </Bouton>
      </div>
    </div>
  );
}
