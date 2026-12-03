"use client";

/**
 * =============================================================================
 *  Les contrats d'une fiche (lot 11b) — générer au bon moment, puis signer
 * =============================================================================
 *  Pour chaque étape de la fiche (Propal, RH+, D+, renouvellement…), le CRM
 *  dit QUEL modèle convient — aucun, un, ou plusieurs (on choisit). Le
 *  document généré naît BROUILLON ; sa version SIGNÉE se dépose sur lui, et
 *  elle seule compte au RH+ et au D+ (règle 47).
 *
 *  La version signée part DÈS LE CHOIX du fichier : une zone qui afficherait
 *  un fichier sans l'avoir envoyé fait croire à un dépôt (piège du
 *  03/12/2026, `depot-modele.tsx`).
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSignature, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { lireReferentiel, STATUTS_DOCUMENT } from "@/lib/referentiels";
import { deposerVersionSigneeAction, genererContratAction } from "@/app/documents/contrats-actions";
import type { ContratsDeLaFiche as DonneesContrats, PropositionDEtape } from "@/lib/services/contrats";
import type { SourceContrat } from "@/lib/contrats";

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });

export function ContratsDeLaFiche({ source, ficheId, donnees }: { source: SourceContrat; ficheId: string; donnees: DonneesContrats }) {
  return (
    <div className="space-y-4 px-5 py-4" data-contrats-fiche={source}>
      <ul className="space-y-3">
        {donnees.propositions.map((proposition) => (
          <li key={proposition.etape}>
            <GenererEtape source={source} ficheId={ficheId} proposition={proposition} peutEcrire={donnees.peutEcrire} />
          </li>
        ))}
      </ul>
      {donnees.documents.length > 0 ? (
        <ul className="divide-y divide-bordure rounded-lg border border-bordure">
          {donnees.documents.map((document) => {
            const statut = document.statut ? lireReferentiel(STATUTS_DOCUMENT, document.statut) : null;
            return (
              <li key={document.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm" data-document-contrat={document.id}>
                <a href={`/documents/${document.id}`} className="inline-flex items-center gap-1 font-semibold text-texte hover:text-marque-texte">
                  <Download className="size-3.5" aria-hidden />
                  {document.nomFichier}
                </a>
                <span className="text-xs text-texte-doux">
                  {document.libelleType} · {DATE.format(document.creeLe)}
                </span>
                {statut ? (
                  <Badge ton={statut.ton} petit title={statut.aide}>
                    {statut.libelle}
                  </Badge>
                ) : null}
                {document.genere && document.signeeId ? (
                  <a href={`/documents/${document.signeeId}`} className="text-xs text-marque-texte hover:underline">
                    Version signée
                  </a>
                ) : null}
                {document.genere && !document.signeeId && donnees.peutEcrire ? <DeposerSignee brouillonId={document.id} /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function GenererEtape({
  source,
  ficheId,
  proposition,
  peutEcrire,
}: {
  source: SourceContrat;
  ficheId: string;
  proposition: PropositionDEtape;
  peutEcrire: boolean;
}) {
  const router = useRouter();
  // Le choix ne se garde que s'il y a à choisir : un modèle unique s'impose.
  // Un état initialisé une fois ne suivrait pas le serveur — enregistrer les
  // données du contrat fait passer de zéro modèle à un, et le bouton restait
  // grisé (recette du 03/12/2026).
  const [choisi, setModeleId] = useState("");
  const modeleId =
    proposition.modeles.length === 1
      ? proposition.modeles[0].id
      : proposition.modeles.some((m) => m.id === choisi)
        ? choisi
        : "";
  const [genere, setGenere] = useState<{ id: string; nomFichier: string; aCompleter: string[] } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function generer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await genererContratAction({ source, id: ficheId, etape: proposition.etape, modeleId: modeleId || null });
      if (resultat.succes) {
        setGenere(resultat.donnees);
        router.refresh();
      } else setErreur(resultat.message);
    });
  }

  return (
    <div className="flex flex-col gap-2 text-sm" data-etape-contrat={proposition.etape}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-texte">{proposition.libelle}</span>
        {proposition.modeles.length > 1 ? (
          <ListeChoix
            name={`modele-${proposition.etape}`}
            aria-label={`Modèle pour ${proposition.libelle}`}
            libelleVide="Choisir le modèle"
            options={proposition.modeles.map((m) => ({ valeur: m.id, libelle: m.code ? `${m.code} · ${m.intitule}` : m.intitule }))}
            valeurInitiale={modeleId}
            surChangement={setModeleId}
            className="w-72"
          />
        ) : proposition.modeles.length === 1 ? (
          <span className="text-xs text-texte-doux">
            {proposition.modeles[0].code ? `${proposition.modeles[0].code} · ` : ""}
            {proposition.modeles[0].intitule}
          </span>
        ) : null}
        {proposition.modeles.length > 0 && peutEcrire ? (
          <Bouton type="button" taille="sm" variante="secondaire" disabled={enCours || !modeleId} onClick={generer}>
            {enCours ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <FileSignature className="mr-1.5 size-3.5" />}
            Générer
          </Bouton>
        ) : null}
      </div>
      {proposition.message ? <p className="text-xs text-texte-doux" data-modele-manquant={proposition.etape}>{proposition.message}</p> : null}
      {proposition.conseil ? (
        <p className="text-xs text-texte-doux" data-conseil-direction="C8">
          <span className="font-semibold text-texte">Conseil de direction · </span>
          {proposition.conseil}{" "}
          <a href="/bibliotheque" className="text-marque-texte hover:underline">
            Ouvrir la Bibliothèque
          </a>
        </p>
      ) : null}
      {genere ? (
        <div className="text-xs text-succes">
          Brouillon généré : {genere.nomFichier}. Sa version signée se dépose ci-dessous, sur ce brouillon.
          {genere.aCompleter.length > 0 ? (
            <p className="text-attention">S&apos;impriment « [à compléter] » : {genere.aCompleter.join(", ")}.</p>
          ) : null}
        </div>
      ) : null}
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}

function DeposerSignee({ brouillonId }: { brouillonId: string }) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const [etat, envoyer, enCours] = useActionState(deposerVersionSigneeAction.bind(null, brouillonId), null);
  useEffect(() => {
    if (etat?.succes) router.refresh();
  }, [etat, router]);
  return (
    <form ref={formulaire} action={envoyer} className="flex min-w-60 flex-1 flex-col gap-1">
      <ZoneDepot
        name="fichier"
        compacte
        desactive={enCours}
        aria-label="Version signée"
        texte="Déposer la version signée (part dès le choix)"
        surChoix={(fichier) => {
          if (fichier) formulaire.current?.requestSubmit();
        }}
      />
      {etat?.succes === false ? (
        <span role="alert" className="text-xs text-danger">
          {etat.message}
        </span>
      ) : null}
    </form>
  );
}
