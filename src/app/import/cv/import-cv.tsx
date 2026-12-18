"use client";

/**
 * L'écran « Importer des CV » : les choix du lot, la zone de dépôt (plusieurs
 * fichiers), puis l'envoi PAR LOTS — une action serveur plafonne à 16 Mo —
 * avec une barre de progression, et le bilan où chaque CV est NOMMÉ.
 *
 * Le découpage est la seule chose que l'écran décide ; ce qui arrive à
 * chaque CV, le service le décide et le dit.
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { Carte, EnTeteCarte, Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ZoneDepot, FORMATS_CV, tailleLisible } from "@/components/ui/zone-depot";
import { importerUnLotDeCv } from "@/app/import/cv/actions";
import type { IssueCv, LigneImportCv } from "@/lib/services/import-cv";

/** Les mêmes bornes que le service (`CV_PAR_LOT`, `OCTETS_PAR_LOT`), relues ici sans l'importer. */
const CV_PAR_LOT = 10;
const OCTETS_PAR_LOT = 12 * 1024 * 1024;
/** Un CV seul au-delà de 10 Mo : le service le refusera, nommé. Il part seul. */

type Option = { valeur: string; libelle: string };

/** Découpe la liste en lots qui tiennent sous le plafond d'une action serveur. */
function enLots(fichiers: readonly File[]): File[][] {
  const lots: File[][] = [];
  let courant: File[] = [];
  let octets = 0;
  for (const fichier of fichiers) {
    if (courant.length > 0 && (courant.length >= CV_PAR_LOT || octets + fichier.size > OCTETS_PAR_LOT)) {
      lots.push(courant);
      courant = [];
      octets = 0;
    }
    courant.push(fichier);
    octets += fichier.size;
  }
  if (courant.length > 0) lots.push(courant);
  return lots;
}

const SECTIONS: { issue: IssueCv | "NOM_CORRIGE"; titre: string; aide: string }[] = [
  { issue: "CREEE", titre: "Fiches créées", aide: "Chacune avec son CV, son nom tiré du nom du fichier (sinon du CV) et sa source." },
  { issue: "CV_ATTACHE", titre: "CV attachés à une fiche existante", aide: "La fiche n'avait pas de CV ; seuls ses champs vides ont été complétés." },
  { issue: "COMPLETEE", titre: "Fiches existantes complétées", aide: "Retrouvées (même CV, email, téléphone ou profil) : seuls leurs champs vides ont été remplis." },
  { issue: "NOM_CORRIGE", titre: "Noms corrigés", aide: "Fiches d'un précédent import nommées d'après une mauvaise lecture du CV : elles prennent le nom du fichier." },
  { issue: "DEJA_CONNU", titre: "Déjà dans le CRM", aide: "Rien à ajouter : la fiche a déjà ce CV, ou on ne la voit pas, ou le CV désigne plusieurs fiches." },
  { issue: "ECHEC", titre: "Échecs", aide: "Rien n'a été gardé pour ces CV : à reprendre un par un dans le sourcing éclair." },
];

export function ImportCv({
  societes,
  societeParDefaut,
  sources,
  utilisateurs,
  moi,
  peutChoisirSourcePar,
}: {
  societes: Option[];
  societeParDefaut: string;
  sources: Option[];
  utilisateurs: Option[];
  moi: string;
  peutChoisirSourcePar: boolean;
}) {
  const [societe, setSociete] = useState(societeParDefaut);
  const [source, setSource] = useState("VIVIER_INTERNE");
  const [sourcePar, setSourcePar] = useState(moi);
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [lignes, setLignes] = useState<LigneImportCv[]>([]);
  const [fait, setFait] = useState(0);
  const [arret, setArret] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const pret = societe !== "" && source !== "" && fichiers.length > 0;

  function lancer() {
    setLignes([]);
    setFait(0);
    setArret(null);
    const lots = enLots(fichiers);
    const choix = JSON.stringify({ entite: societe, source, sourceParId: sourcePar === moi ? "" : sourcePar });
    demarrer(async () => {
      for (const lot of lots) {
        const donnees = new FormData();
        donnees.set("choix", choix);
        for (const fichier of lot) donnees.append("fichiers", fichier);
        const resultat = await importerUnLotDeCv(donnees);
        if (!resultat.succes) {
          // Un refus pour tout le lot (permission, choix) : on s'arrête, et
          // ce qui est passé reste — relancer le reconnaîtra.
          setArret(resultat.message);
          return;
        }
        setLignes((avant) => [...avant, ...resultat.donnees]);
        setFait((avant) => avant + lot.length);
      }
    });
  }

  const total = fichiers.length;
  const pourcentage = total === 0 ? 0 : Math.round((fait / total) * 100);
  const termine = !enCours && fait > 0 && fait === total;

  return (
    <div className="space-y-6">
      <Carte>
        <EnTeteCarte titre="1. Pour tout le lot" sousTitre="Choisis une fois, appliqué à chaque CV." />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <div className="space-y-1">
            <span className="label-vectio">Société</span>
            <ListeChoix aria-label="Société" options={societes} valeur={societe} surChangement={setSociete} libelleVide="— À choisir —" />
          </div>
          <div className="space-y-1">
            <span className="label-vectio">Source</span>
            <ListeChoix aria-label="Source" options={sources} valeur={source} surChangement={setSource} />
          </div>
          <div className="space-y-1">
            <span className="label-vectio">Sourcé par</span>
            {peutChoisirSourcePar ? (
              <ListeChoix aria-label="Sourcé par" options={utilisateurs} valeur={sourcePar} surChangement={setSourcePar} />
            ) : (
              <p className="py-2 text-sm text-texte">Vous (qui importez)</p>
            )}
          </div>
        </div>
      </Carte>

      <Carte>
        <EnTeteCarte
          titre="2. Les CV"
          sousTitre={`Nommez chaque fichier « NOM Prénom » : c'est de là que vient le nom de la fiche. Envoyés par lots de ${CV_PAR_LOT} ; relancer ne recrée aucune fiche (même CV, email, téléphone ou profil).`}
        />
        <div className="space-y-4 p-5">
          <ZoneDepot
            name="fichiers"
            multiple
            formats={FORMATS_CV}
            texte="Glisse les CV ici ou clique pour les choisir"
            surChoixMultiple={(liste) => {
              setFichiers(liste);
              setLignes([]);
              setFait(0);
              setArret(null);
            }}
            desactive={enCours}
            aria-label="CV à importer"
          />
          {total > 0 && (
            <p className="text-sm text-texte-doux" data-cv-choisis={total}>
              {total} CV choisis · {tailleLisible(fichiers.reduce((somme, fichier) => somme + fichier.size, 0))}
            </p>
          )}
          <div className="flex items-center gap-3">
            <Bouton variante="principal" onClick={lancer} disabled={!pret || enCours} data-lancer-import-cv="">
              {enCours ? "Import en cours…" : `Importer ${total > 0 ? `les ${total} CV` : "les CV"}`}
            </Bouton>
            {!societe && fichiers.length > 0 && <span className="text-sm text-texte-doux">Choisissez d&apos;abord la société.</span>}
          </div>
          {(enCours || fait > 0) && (
            <div>
              <div className="flex justify-between text-xs text-texte-doux">
                <span>{fait} sur {total}</span>
                <span>{pourcentage} %</span>
              </div>
              <div
                role="progressbar"
                aria-label="Avancement de l'import"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pourcentage}
                className="mt-1 h-2 overflow-hidden rounded-full bg-survol"
              >
                <div className="h-full rounded-full bg-marque" style={{ width: `${pourcentage}%` }} />
              </div>
            </div>
          )}
          {arret && (
            <p role="alert" className="rounded-md border border-danger bg-danger-doux p-3 text-sm text-texte">
              Import arrêté : {arret}
            </p>
          )}
        </div>
      </Carte>

      {lignes.length > 0 && <Bilan lignes={lignes} termine={termine} />}
    </div>
  );
}

function Bilan({ lignes, termine }: { lignes: LigneImportCv[]; termine: boolean }) {
  // « Noms corrigés » relit les fiches retrouvées : une même ligne peut y
  // figurer ET dans « complétées » ou « CV attachés ».
  const parSection = (issue: IssueCv | "NOM_CORRIGE") =>
    issue === "NOM_CORRIGE" ? lignes.filter((ligne) => ligne.nomCorrige) : lignes.filter((ligne) => ligne.issue === issue);

  return (
    <Carte>
      <EnTeteCarte titre={termine ? "Bilan de l'import" : "Bilan (en cours)"} sousTitre={`${lignes.length} CV traités. Chaque cas est nommé.`} />
      <div className="divide-y divide-bordure" data-bilan-import-cv="">
        {SECTIONS.map((section) => {
          const concernees = parSection(section.issue);
          return (
            <section key={section.issue} className="p-5" data-section-bilan={section.issue} data-nombre={concernees.length}>
              <h3 className="text-sm font-semibold text-texte">
                {section.titre} · {concernees.length}
              </h3>
              <p className="text-xs text-texte-doux">{section.aide}</p>
              {concernees.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {concernees.map((ligne, index) => (
                    <li key={`${ligne.fichier}-${index}`} className="flex flex-wrap gap-x-2">
                      <span className="font-medium text-texte">{ligne.fichier}</span>
                      {ligne.candidatId && ligne.nom ? (
                        <Link href={`/candidats/${ligne.candidatId}`} className="text-marque-texte hover:underline">
                          {ligne.nom}
                        </Link>
                      ) : null}
                      <span className="text-texte-doux">{section.issue === "NOM_CORRIGE" ? ligne.nomCorrige : ligne.message}</span>
                      {ligne.opposition && <span className="text-texte">· Opposé au démarchage commercial (avertissement)</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </Carte>
  );
}
