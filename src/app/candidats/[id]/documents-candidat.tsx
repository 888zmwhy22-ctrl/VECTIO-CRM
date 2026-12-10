"use client";

/**
 * =============================================================================
 *  Documents d'un candidat : CV, dossier de compétences, contrat, titre
 * =============================================================================
 *  Le CV « valide » la fiche (sans lui, pas d'EC1 ni de RT) ; le contrat signé
 *  et, le cas échéant, la copie du titre de séjour ouvrent RH+. La carte le
 *  rappelle, et le téléchargement passe par le CRM (`/documents/<id>`), qui
 *  vérifie qui demande — jamais par une adresse SharePoint exposée.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Archive, Download, FileText, Loader2, Upload } from "lucide-react";
import { Bouton, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ZoneDepot, tailleLisible } from "@/components/ui/zone-depot";
import { Badge } from "@/components/ui/badge";
import { TYPES_DOCUMENT, TYPES_DOCUMENT_DEPOSABLES, lireReferentiel } from "@/lib/referentiels";
import { formaterDate } from "@/lib/utils";
import { archiverDocument, deposerDocument } from "@/app/candidats/actions";

export type DocumentAffiche = {
  id: string;
  type: string;
  nomFichier: string;
  tailleOctets: number;
  creeLe: Date;
  fichierEffaceLe: Date | null;
};

export function DocumentsCandidat({
  candidatId,
  documents,
  lectureSeule,
  depotPermis,
}: {
  candidatId: string;
  documents: DocumentAffiche[];
  lectureSeule: boolean;
  /**
   * Le service accepterait-il un dépôt de CETTE personne sur CETTE fiche
   * (périmètre, jamais en « voir comme ») ? Un candidat disponible se lit par
   * tous : sans cela, la zone s'offrirait à qui ne peut que lire. Le service
   * revérifie de toute façon (règle 15).
   */
  depotPermis: boolean;
}) {
  const aUnCv = documents.some((document) => document.type === "CV" && !document.fichierEffaceLe);

  return (
    <Carte id="documents" className="scroll-mt-24">
      <EnTeteCarte
        titre="Documents"
        action={
          aUnCv ? (
            <Badge ton="succes" petit>
              Fiche validée
            </Badge>
          ) : (
            <Badge ton="attention" petit title="Sans CV : ni EC1, ni RT.">
              Fiche incomplète
            </Badge>
          )
        }
      />

      {documents.length === 0 ? (
        <p className="px-5 pt-4 text-sm text-texte-faible">
          Aucun document. Joignez son CV : c&apos;est ce qui valide la fiche.
        </p>
      ) : (
        <ul className="divide-y divide-bordure">
          {documents.map((document) => (
            <LigneDocument key={document.id} candidatId={candidatId} document={document} lectureSeule={lectureSeule} />
          ))}
        </ul>
      )}

      {lectureSeule || !depotPermis ? null : <FormulaireDepot candidatId={candidatId} typeParDefaut={aUnCv ? "DOSSIER_COMPETENCES" : "CV"} />}
    </Carte>
  );
}

function LigneDocument({
  candidatId,
  document,
  lectureSeule,
}: {
  candidatId: string;
  document: DocumentAffiche;
  lectureSeule: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const type = lireReferentiel(TYPES_DOCUMENT, document.type);

  return (
    <li className="group flex items-center justify-between gap-3 px-5 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <FileText className="size-4 shrink-0 text-texte-doux" />
        <div className="min-w-0">
          {document.fichierEffaceLe ? (
            <p className="text-sm text-texte-faible italic">Fichier effacé (anonymisation)</p>
          ) : (
            <a href={`/documents/${document.id}`} className="block truncate text-sm text-texte transition-colors hover:text-marque-texte">
              {document.nomFichier}
            </a>
          )}
          <p className="text-xs text-texte-faible">
            {type.libelle} · {formaterDate(document.creeLe)} · {tailleLisible(document.tailleOctets)}
          </p>
        </div>
      </div>
      {document.fichierEffaceLe ? null : (
        <div className="flex shrink-0 items-center gap-2">
          <a href={`/documents/${document.id}`} aria-label="Télécharger" className="text-texte-doux hover:text-texte">
            <Download className="size-4" />
          </a>
          {lectureSeule ? null : (
            <button
              type="button"
              aria-label="Archiver ce document"
              title="Archiver (réversible)"
              disabled={enCours}
              onClick={() =>
                demarrer(async () => {
                  await archiverDocument(candidatId, document.id);
                  router.refresh();
                })
              }
              className="text-texte-faible opacity-0 transition-opacity group-hover:opacity-100 hover:text-attention"
            >
              {enCours ? <Loader2 className="size-4 animate-spin" /> : <Archive className="size-4" />}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function FormulaireDepot({ candidatId, typeParDefaut }: { candidatId: string; typeParDefaut: string }) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const [etat, envoyer] = useActionState(deposerDocument.bind(null, candidatId), null);

  useEffect(() => {
    if (etat?.succes) {
      formulaire.current?.reset();
      router.refresh();
    }
  }, [etat, router]);

  return (
    <form ref={formulaire} action={envoyer} data-depot-document="" className="space-y-2 border-t border-bordure px-5 py-3">
      <ZoneDepot name="fichier" requis aria-label="Fichier" texte="Glisse le document ici ou clique pour le choisir" />
      <div className="flex flex-wrap items-center gap-2">
        <ListeChoix
          aria-label="Type de document"
          name="type"
          options={TYPES_DOCUMENT_DEPOSABLES}
          valeurInitiale={typeParDefaut}
          className="w-48"
        />
        <BoutonDepot />
      </div>
      {etat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {etat.message}
        </p>
      ) : null}
    </form>
  );
}

function BoutonDepot() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" taille="sm" disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
      Joindre
    </Bouton>
  );
}
