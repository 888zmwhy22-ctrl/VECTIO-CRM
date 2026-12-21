"use client";

/**
 * =============================================================================
 *  Assistant d'import en trois étapes
 * =============================================================================
 *    1. Dépôt du fichier
 *    2. Correspondance des colonnes (proposée automatiquement, modifiable)
 *    3. Compte rendu
 *
 *  L'étape 2 est la raison d'être de cet écran : c'est le moment où l'on voit,
 *  AVANT d'écrire quoi que ce soit, ce qui va réellement atterrir dans le CRM.
 * =============================================================================
 */

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  X,
} from "lucide-react";
import { Carte, EnTeteCarte, Bouton, BoutonLien } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { Badge } from "@/components/ui/badge";
import {
  Tableau,
  EnTeteTableau,
  CorpsTableau,
  LigneTableau,
  Th,
  Td,
} from "@/components/ui/tableau";
import {
  analyserFichier,
  confirmerImport,
  annulerImport,
  type ResultatConfirmation,
} from "@/app/import/actions";
import { champsDeLObjet, MOTS_IMPORT, NON_ATTRIBUE } from "@/lib/import/champs-importables";
import { RapportImport } from "@/app/import/rapport-import";
import { OBJETS_IMPORT, type ObjetImport } from "@/lib/referentiels";
import { cn, formaterNombre } from "@/lib/utils";
import type { OptionSimple } from "@/lib/options-formulaire";
import { FILTRES_COMPOSITION_PAR_DEFAUT } from "@/lib/filtres-composition";
import { BilanComposition, CasesComposition } from "@/app/prospection/composition-liste";

/** Ce que l'écran dit des fiches, selon ce que le fichier alimente. */
export function AssistantImport({
  objet,
  utilisateurs,
  listes,
  societes,
  societeParDefaut,
}: {
  objet: ObjetImport;
  utilisateurs: OptionSimple[];
  listes: OptionSimple[];
  /** Les sociétés où l'on peut faire naître une fiche (jamais le Groupe). */
  societes: OptionSimple[];
  societeParDefaut: string;
}) {
  const mots = MOTS_IMPORT[objet];
  const champs = champsDeLObjet(objet);
  // Les groupes du menu de correspondance, dans l'ordre de déclaration.
  const groupes = [...new Set(champs.map((champ) => champ.groupe))];
  const router = useRouter();
  const [analyse, analyser] = useActionState(analyserFichier, null);

  const [correspondance, setCorrespondance] = useState<Record<number, string>>({});
  const [proprietaireId, setProprietaireId] = useState("");
  const [listeId, setListeId] = useState("");
  const [filtresListe, setFiltresListe] = useState(FILTRES_COMPOSITION_PAR_DEFAUT);
  const [entite, setEntite] = useState(societeParDefaut);
  /** « Rapprocher par nom » (candidats) : décoché par défaut, rien ne change. */
  const [rapprocherParNom, setRapprocherParNom] = useState(false);
  /** Valeur de la colonne BM → collaborateur, NON_ATTRIBUE, ou "" (automatique). */
  const [choixResponsables, setChoixResponsables] = useState<Record<string, string>>({});
  const [confirmation, setConfirmation] = useState<ResultatConfirmation | null>(null);
  const [abandonne, setAbandonne] = useState(false);
  const [enCours, demarrerTransition] = useTransition();

  /**
   * Synchronisation d'un état local sur une donnée venue de l'extérieur.
   *
   * Dès qu'une NOUVELLE analyse arrive (identifiant de lot différent), on adopte
   * la correspondance proposée comme point de départ modifiable.
   *
   * Ce `setState` pendant le rendu n'est pas une erreur : c'est le motif
   * recommandé par React pour ce cas précis. React interrompt le rendu en cours
   * et recommence immédiatement avec la nouvelle valeur, sans jamais afficher
   * l'état intermédiaire. Le faire dans un `useEffect` provoquerait au contraire
   * un affichage transitoire incorrect, puis un second rendu en cascade.
   */
  const [lotSynchronise, setLotSynchronise] = useState<string | null>(null);

  if (analyse?.succes && analyse.batchId !== lotSynchronise) {
    setLotSynchronise(analyse.batchId);
    setCorrespondance(analyse.correspondanceProposee);
    // Point de départ : ce qui a été mémorisé, sinon ce qui a été reconnu.
    setChoixResponsables(
      Object.fromEntries(
        Object.entries(analyse.propositionsResponsables).map(([valeur, proposition]) => [
          valeur,
          proposition.source === "AUCUNE" ? "" : (proposition.utilisateurId ?? NON_ATTRIBUE),
        ]),
      ),
    );
    setConfirmation(null);
    setAbandonne(false);
  }

  function changerCorrespondance(indexColonne: number, cleChamp: string) {
    setCorrespondance((precedent) => {
      const suivant = { ...precedent };

      if (cleChamp === "") {
        delete suivant[indexColonne];
        return suivant;
      }

      // Un champ du CRM ne peut recevoir qu'une seule colonne : on libère
      // l'ancienne affectation, sinon deux colonnes écriraient au même endroit
      // et la dernière traitée gagnerait silencieusement.
      for (const [index, cle] of Object.entries(suivant)) {
        if (cle === cleChamp && Number(index) !== indexColonne) {
          delete suivant[Number(index)];
        }
      }

      suivant[indexColonne] = cleChamp;
      return suivant;
    });
  }

  function lancerImport() {
    if (!analyse?.succes) return;
    demarrerTransition(async () => {
      const resultat = await confirmerImport(analyse.batchId, correspondance, {
        proprietaireId: proprietaireId || null,
        listeId: listeId || null,
        filtresListe,
        entite: objet === "CONTACT" || objet === "CANDIDAT" ? entite || null : null,
        rapprocherParNom: objet === "CANDIDAT" && rapprocherParNom,
        // Seules les valeurs de la colonne BM réellement choisies partent :
        // ce sont elles que le service mémorise pour les imports suivants.
        correspondancesResponsables: valeursResponsables(analyse)
          .map(({ valeur }) => ({ valeur, choix: choixResponsables[valeur] ?? "" }))
          .filter(({ choix }) => choix !== ""),
      });
      setConfirmation(resultat);
      if (resultat.succes) router.refresh();
    });
  }

  /** Les valeurs de la colonne associée au propriétaire, s'il y en a peu. */
  function valeursResponsables(analyseCourante: { valeursDistinctes: Record<number, { valeur: string; lignes: number }[]> }) {
    const colonne = Object.entries(correspondance).find(([, cle]) => cle === "proprietaire")?.[0];
    return colonne !== undefined ? (analyseCourante.valeursDistinctes[Number(colonne)] ?? []) : [];
  }

  function abandonner() {
    if (!analyse?.succes) return;
    demarrerTransition(async () => {
      await annulerImport(analyse.batchId);
      // On ne peut pas « vider » l'état de `useActionState` : on le neutralise
      // donc avec un indicateur local, ce qui ramène l'assistant à l'étape 1
      // sans rechargement complet de la page.
      setAbandonne(true);
      router.refresh();
    });
  }

  // ---------------------------------------------------------------------------
  //  Étape 3 — Compte rendu
  // ---------------------------------------------------------------------------
  if (confirmation?.succes) {
    return (
      <Carte>
        <div className="flex flex-col items-center px-6 py-12 text-center">
          <span className="mb-5 flex size-14 items-center justify-center rounded-2xl border border-succes/30 bg-succes-doux">
            <CheckCircle2 className="size-7 text-succes" />
          </span>
          <h2 className="text-xl font-bold text-texte">Import terminé</h2>
          <p className="mt-1.5 text-sm text-texte-doux">
            Les données sont désormais disponibles dans le CRM.
          </p>

          <div
            className={cn(
              "mt-8 grid w-full max-w-lg grid-cols-2 gap-3",
              objet === "CANDIDAT" ? "sm:grid-cols-3" : "sm:grid-cols-4",
            )}
          >
            <TuileResultat libelle={mots.creees} valeur={confirmation.fichesCreees} ton="succes" />
            <TuileResultat
              libelle={mots.completees}
              valeur={confirmation.fichesCompletees}
              ton="info"
            />
            {objet !== "CANDIDAT" ? (
              <TuileResultat libelle="Entreprises créées" valeur={confirmation.comptesCrees} ton="premium" />
            ) : null}
            <TuileResultat
              libelle="Lignes ignorées"
              valeur={confirmation.lignesIgnorees}
              ton={confirmation.lignesIgnorees > 0 ? "attention" : "neutre"}
            />
          </div>

          {confirmation.rapport.length > 0 ? (
            <div className="mt-8 w-full max-w-lg">
              <p className="label-vectio mb-2 text-left">Compte rendu</p>
              <RapportImport lignes={confirmation.rapport} />
            </div>
          ) : null}

          {/* Ce que l'import a fait sans qu'on le lui demande explicitement
              (fiches archivées restaurées, collaborateur inconnu) : cela doit
              se lire ici, pas se découvrir trois semaines plus tard. */}
          {confirmation.avertissements.length > 0 ? (
            <ul className="mt-6 w-full max-w-lg space-y-1.5 rounded-lg border border-attention/30 bg-attention-doux px-4 py-3 text-left">
              {confirmation.avertissements.map((avertissement) => (
                <li
                  key={avertissement}
                  className="flex gap-2 text-xs leading-relaxed text-texte-doux"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-attention" />
                  <span>{avertissement}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {/* 18/12/2026 : les contacts tenus hors de la liste, nommés, et
              « Ajouter quand même » pour ceux qu'une case a écartés. */}
          {confirmation.listeId && confirmation.ecartesDeLaListe.length > 0 ? (
            <div className="mt-6 w-full max-w-lg text-left" data-ecartes-import="">
              <BilanComposition
                liste={{ id: confirmation.listeId, nom: listes.find((l) => l.id === confirmation.listeId)?.libelle ?? "la liste" }}
                ajoutes={0}
                ecartes={confirmation.ecartesDeLaListe}
                entete="Hors de la liste"
              />
            </div>
          ) : null}

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
            <BoutonLien href={mots.lien} variante="principal">
              Voir les {mots.fiches.toLowerCase()}
            </BoutonLien>
            <BoutonLien href={`/import/${confirmation.batchId}`}>
              Détail de l&apos;import
            </BoutonLien>
            <BoutonLien href={`/import?objet=${objet}`} variante="fantome">
              Importer un autre fichier
            </BoutonLien>
          </div>
        </div>
      </Carte>
    );
  }

  // ---------------------------------------------------------------------------
  //  Étape 2 — Correspondance des colonnes
  // ---------------------------------------------------------------------------
  if (analyse?.succes && !abandonne) {
    const champsAffectes = new Set(Object.values(correspondance).filter(Boolean));
    const identiteOk = champsAffectes.has("prenom") || champsAffectes.has("nom");
    const societeOk = (objet !== "CONTACT" && objet !== "CANDIDAT") || entite !== "";
    const valeursBm = objet === "CONTACT" ? valeursResponsables(analyse) : [];
    // Une initiale sans choix bloque l'import : laissée vide, elle faisait
    // naître ses fiches sans porteur sans que personne s'en aperçoive.
    const bmSansChoix = valeursBm.filter(({ valeur }) => !choixResponsables[valeur]).map(({ valeur }) => valeur);
    const optionsResponsables = [
      ...optionsDeFiches(utilisateurs),
      { valeur: NON_ATTRIBUE, libelle: "Non attribué (la direction réattribue)" },
    ];
    const nbColonnesImportees = Object.values(correspondance).filter(Boolean).length;

    return (
      <div className="space-y-6">
        <Carte>
          <EnTeteCarte
            titre={
              <span className="flex items-center gap-2">
                <FileSpreadsheet className="size-4 text-marque-texte" />
                {analyse.nomFichier}
              </span>
            }
            sousTitre={`${formaterNombre(analyse.nombreLignes)} ligne${analyse.nombreLignes > 1 ? "s" : ""} de données · ${analyse.enTetes.length} colonne${analyse.enTetes.length > 1 ? "s" : ""} détectée${analyse.enTetes.length > 1 ? "s" : ""}`}
            action={
              <Bouton variante="fantome" taille="sm" onClick={abandonner} disabled={enCours}>
                <X className="size-3.5" />
                Abandonner
              </Bouton>
            }
          />

          <div className="border-b border-bordure bg-marque/[0.06] px-5 py-3.5">
            <p className="text-xs leading-relaxed text-texte-doux">
              <span className="font-semibold text-marque-texte">
                {nbColonnesImportees} colonne{nbColonnesImportees > 1 ? "s" : ""} sur{" "}
                {analyse.enTetes.length}
              </span>{" "}
              {nbColonnesImportees > 1 ? "seront importées" : "sera importée"}. La
              correspondance a été devinée automatiquement à partir des intitulés —
              vérifiez-la, corrigez ce qui doit l&apos;être, puis validez. Rien n&apos;est
              encore enregistré.
            </p>
          </div>

          {/* --- Tableau de correspondance --- */}
          <Tableau>
            <EnTeteTableau>
              <tr>
                <Th className="w-[28%]">Colonne du fichier</Th>
                <Th className="w-[30%]">Exemples de valeurs</Th>
                <Th className="w-[42%]">Champ du CRM</Th>
              </tr>
            </EnTeteTableau>
            <CorpsTableau>
              {analyse.enTetes.map((enTete, indexColonne) => {
                const affecte = Boolean(correspondance[indexColonne]);
                const exemples = analyse.apercu
                  .map((ligne) => ligne[indexColonne])
                  .filter((valeur) => valeur && valeur.trim() !== "")
                  .slice(0, 2);

                return (
                  <LigneTableau key={indexColonne}>
                    <Td>
                      <span
                        className={cn(
                          "font-medium",
                          affecte ? "text-texte" : "text-texte-faible",
                        )}
                      >
                        {enTete}
                      </span>
                    </Td>
                    <Td>
                      {exemples.length > 0 ? (
                        <div className="space-y-0.5">
                          {exemples.map((exemple, i) => (
                            <p
                              key={i}
                              className="truncate font-mono text-xs text-texte-faible"
                              title={exemple}
                            >
                              {exemple}
                            </p>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-texte-faible">Colonne vide</span>
                      )}
                    </Td>
                    <Td>
                      <ListeChoix
                        aria-label={`Champ CRM pour la colonne ${enTete}`}
                        options={groupes.flatMap((groupe) =>
                          champs
                            .filter((champ) => champ.groupe === groupe)
                            .map((champ) => ({
                              valeur: champ.cle,
                              libelle: champ.requis ? `${champ.libelle} *` : champ.libelle,
                              aide: champ.aide,
                              groupe,
                            })),
                        )}
                        valeur={correspondance[indexColonne] ?? ""}
                        surChangement={(valeur) => changerCorrespondance(indexColonne, valeur)}
                        libelleVide="— Ne pas importer —"
                      />
                    </Td>
                  </LigneTableau>
                );
              })}
            </CorpsTableau>
          </Tableau>
        </Carte>

        {/* --- Correspondance des Business Managers --- */}
        {valeursBm.length > 0 ? (
          <Carte>
            <EnTeteCarte
              titre="Business Managers du fichier"
              sousTitre="Ce que désigne chaque valeur de la colonne — mémorisé pour les prochains imports"
            />
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th className="w-[28%]">Valeur du fichier</Th>
                  <Th className="w-[14%]">Lignes</Th>
                  <Th>Attribuer à</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {valeursBm.map(({ valeur, lignes }) => {
                  const proposition = analyse.propositionsResponsables[valeur];
                  return (
                    <LigneTableau key={valeur}>
                      <Td>
                        <span className="font-medium text-texte">{valeur}</span>
                        {proposition && proposition.source !== "AUCUNE" ? (
                          <Badge ton="neutre" petit className="ml-2">
                            {proposition.source === "MEMORISEE"
                              ? "mémorisée"
                              : proposition.source === "INITIALES"
                                ? "devinée par les initiales"
                                : "reconnue"}
                          </Badge>
                        ) : null}
                      </Td>
                      <Td>
                        <span className="tabular-nums text-texte-doux">{formaterNombre(lignes)}</span>
                      </Td>
                      <Td>
                        <ListeChoix
                          aria-label={`Collaborateur désigné par ${valeur}`}
                          options={optionsResponsables}
                          valeur={choixResponsables[valeur] ?? ""}
                          surChangement={(choix) =>
                            setChoixResponsables((precedent) => ({ ...precedent, [valeur]: choix }))
                          }
                          libelleVide="— À choisir —"
                        />
                      </Td>
                    </LigneTableau>
                  );
                })}
              </CorpsTableau>
            </Tableau>
            <p className="border-t border-bordure px-5 py-3 text-xs leading-relaxed text-texte-faible">
              Chaque valeur doit recevoir un choix avant l&apos;import. « Devinée par les
              initiales » n&apos;est qu&apos;une proposition : vérifiez-la. Une fiche « non
              attribuée » naît sans porteur : seule la direction la voit, et la réattribue
              depuis l&apos;organigramme.
            </p>
          </Carte>
        ) : null}

        {/* --- Options d'import --- */}
        <Carte>
          <EnTeteCarte
            titre="Options"
            sousTitre="Appliquées à toutes les fiches créées par cet import"
          />
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            {objet === "CONTACT" || objet === "CANDIDAT" ? (
              <div className="sm:col-span-2">
                <label htmlFor="societe" className="mb-1.5 block text-xs font-medium text-texte-doux">
                  Société *
                </label>
                <ListeChoix
                  id="societe"
                  options={optionsDeFiches(societes)}
                  valeur={entite}
                  surChangement={setEntite}
                  libelleVide="— Choisissez la société —"
                  messageVide="Vous n'êtes rattaché à aucune société."
                />
                <p className="mt-1.5 text-xs leading-relaxed text-texte-faible">
                  {objet === "CANDIDAT"
                    ? "Les candidats créés sont rattachés à cette société. Une fiche déjà connue garde la sienne."
                    : "Les entreprises créées naissent dans cette société. Un contact d'une entreprise déjà suivie par une autre société la rejoint, et le compte rendu la nomme."}
                </p>
              </div>
            ) : null}
            <div>
              <label
                htmlFor="proprietaire"
                className="mb-1.5 block text-xs font-medium text-texte-doux"
              >
                Attribuer à
              </label>
              {/* Laissé vide : la colonne du responsable dans le fichier si elle
                  existe, sinon la personne qui importe. */}
              <ListeChoix
                id="proprietaire"
                options={optionsDeFiches(utilisateurs)}
                valeur={proprietaireId}
                surChangement={setProprietaireId}
                libelleVide={`Vous-même, sauf colonne ${mots.colonneResponsable} du fichier`}
              />
            </div>

            {objet === "CONTACT" ? (
              <div>
                <label
                  htmlFor="liste"
                  className="mb-1.5 block text-xs font-medium text-texte-doux"
                >
                  Ajouter à la liste
                </label>
                <ListeChoix
                  id="liste"
                  options={optionsDeFiches(listes)}
                  valeur={listeId}
                  surChangement={setListeId}
                  libelleVide="Aucune liste"
                  messageVide="Aucune liste de prospection pour l'instant."
                />
                {listeId ? (
                  <div className="mt-2">
                    <CasesComposition filtres={filtresListe} changer={setFiltresListe} />
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="self-end text-xs leading-relaxed text-texte-faible">
                Les candidats importés entrent en Sourcing / Préqual, « En veille » sauf
                colonne de statut : ils rejoignent le vivier sans encombrer le pipeline.
                Les fiches retrouvées par email, LinkedIn ou téléphone sont complétées,
                jamais écrasées.
              </p>
            )}

            {objet === "CANDIDAT" ? (
              <label className="flex items-start gap-2.5 sm:col-span-2" data-rapprocher-par-nom="">
                <input
                  type="checkbox"
                  name="rapprocherParNom"
                  checked={rapprocherParNom}
                  onChange={(evenement) => setRapprocherParNom(evenement.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-marque"
                />
                <span className="text-sm text-texte">
                  Rapprocher par nom
                  <span className="mt-0.5 block text-xs leading-relaxed text-texte-faible">
                    Pour reprendre un fichier sans email, LinkedIn ni téléphone. Une ligne
                    sans ces clés complète la SEULE fiche active du même nom (champs vides
                    seulement). Homonymes et noms introuvables ne sont ni touchés ni créés :
                    le compte rendu les liste.
                  </span>
                </span>
              </label>
            ) : null}
          </div>

          {confirmation && !confirmation.succes ? (
            <div
              role="alert"
              className="mx-5 mb-5 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-doux px-4 py-3 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 accent-marque" />
              <span>{confirmation.message}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-basse px-5 py-4">
            <p className="text-xs text-texte-doux">
              {identiteOk && societeOk && bmSansChoix.length > 0 ? (
                <span className="flex items-center gap-1.5 text-attention">
                  <AlertCircle className="size-3.5" />
                  Choisissez un collaborateur ou « Non attribué » pour : {bmSansChoix.join(", ")}.
                </span>
              ) : identiteOk && !societeOk ? (
                <span className="flex items-center gap-1.5 text-attention">
                  <AlertCircle className="size-3.5" />
                  Choisissez la société de ce fichier.
                </span>
              ) : identiteOk ? (
                <>
                  Prêt à importer{" "}
                  <span className="font-semibold text-texte">
                    {formaterNombre(analyse.nombreLignes)}
                  </span>{" "}
                  ligne{analyse.nombreLignes > 1 ? "s" : ""}.
                </>
              ) : (
                <span className="flex items-center gap-1.5 text-attention">
                  <AlertCircle className="size-3.5" />
                  Associez au moins une colonne au prénom ou au nom.
                </span>
              )}
            </p>
            <Bouton
              variante="principal"
              onClick={lancerImport}
              disabled={!identiteOk || !societeOk || bmSansChoix.length > 0 || enCours}
            >
              {enCours ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Import en cours…
                </>
              ) : (
                <>
                  Lancer l&apos;import
                  <ArrowRight className="size-4" />
                </>
              )}
            </Bouton>
          </div>
        </Carte>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  //  Étape 1 — Dépôt du fichier
  // ---------------------------------------------------------------------------
  return (
    <Carte>
      <form action={analyser}>
        <input type="hidden" name="objet" value={objet} />
        <div className="px-6 py-8">
          <div className="mb-6">
            <p className="label-vectio mb-2">Ce fichier contient</p>
            <div className="inline-flex rounded-lg border border-bordure bg-surface-basse p-1">
              {OBJETS_IMPORT.map((choix) => (
                <Link
                  key={choix.valeur}
                  href={`/import?objet=${choix.valeur}`}
                  aria-current={choix.valeur === objet ? "true" : undefined}
                  title={choix.aide}
                  className={cn(
                    "rounded-md px-4 py-1.5 text-sm transition-colors",
                    choix.valeur === objet
                      ? "bg-marque-doux font-medium text-marque-texte"
                      : "text-texte-doux hover:text-texte",
                  )}
                >
                  {choix.libelle}
                </Link>
              ))}
            </div>
          </div>

          <ZoneDepot />

          {analyse && !analyse.succes ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-doux px-4 py-3 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 accent-marque" />
              <span>{analyse.message}</span>
            </div>
          ) : null}

          {objet === "CONTACT" ? <FichiersContacts /> : null}
          {objet === "CANDIDAT" ? <FichiersCandidats /> : null}
          {objet === "SIGNAL" ? <FichiersSignaux /> : null}
        </div>
      </form>
    </Carte>
  );
}

function FichiersSignaux() {
  return (
    <div className="mt-8 rounded-lg border border-bordure bg-surface-basse p-5">
      <p className="label-vectio mb-3">Ce qu&apos;attend le radar</p>
      <ul className="space-y-2 text-xs leading-relaxed text-texte-doux">
        <li className="flex gap-2">
          <Badge ton="premium" petit>Entreprise</Badge>
          <span>
            Obligatoire. Elle rapproche ou crée la fiche : « SOCIÉTÉ Générale » et
            « Societe Generale » n&apos;en font qu&apos;une.
          </span>
        </li>
        <li className="flex gap-2">
          <Badge ton="info" petit>Date</Badge>
          <span>
            Obligatoire. C&apos;est elle qui identifie le signal : réimporter l&apos;export
            de la semaine dernière ne crée aucun doublon.
          </span>
        </li>
        <li className="flex gap-2">
          <Badge ton="neutre" petit>Le reste</Badge>
          <span>
            Type, intitulé, lien source et interlocuteur sont facultatifs. Chaque signal
            retenu devient une tâche à faire chez l&apos;entreprise concernée.
          </span>
        </li>
      </ul>
    </div>
  );
}

function FichiersContacts() {
  return (
    <div className="mt-8 rounded-lg border border-bordure bg-surface-basse p-5">
      <p className="label-vectio mb-3">Fichiers pris en charge</p>
      <ul className="space-y-2 text-xs leading-relaxed text-texte-doux">
        <li className="flex gap-2">
          <Badge ton="info" petit>Evaboot</Badge>
          <span>
            Export d&apos;une recherche LinkedIn Sales Navigator. Les colonnes
            anglaises sont reconnues automatiquement.
          </span>
        </li>
        <li className="flex gap-2">
          <Badge ton="premium" petit>FullEnrich</Badge>
          <span>
            Fichier enrichi en emails et téléphones. Les colonnes
            d&apos;enrichissement sont associées automatiquement.
          </span>
        </li>
        <li className="flex gap-2">
          <Badge ton="neutre" petit>Autre</Badge>
          <span>
            N&apos;importe quel .xlsx ou .csv : vous associerez les colonnes
            manuellement à l&apos;étape suivante.
          </span>
        </li>
      </ul>
    </div>
  );
}

function FichiersCandidats() {
  return (
    <div className="mt-8 rounded-lg border border-bordure bg-surface-basse p-5">
      <p className="label-vectio mb-3">Reprise de votre fichier de suivi</p>
      <ul className="space-y-2 text-xs leading-relaxed text-texte-doux">
        <li className="flex gap-2">
          <Badge ton="info" petit>Doublons</Badge>
          <span>
            Un candidat déjà présent est retrouvé par son email, son profil LinkedIn ou
            son téléphone, et seulement complété. Le nom seul ne fusionne jamais deux
            fiches : un homonyme possible est signalé dans le bilan.
          </span>
        </li>
        <li className="flex gap-2">
          <Badge ton="accent" petit>Étapes</Badge>
          <span>
            Chacun entre en Sourcing / Préqual : les règles de passage (CV,
            disponibilité, autorisation de travail…) ne se contournent pas. L&apos;étape
            du fichier est recopiée dans les notes.
          </span>
        </li>
        <li className="flex gap-2">
          <Badge ton="succes" petit>RGPD</Badge>
          <span>
            Associez les colonnes « date de collecte » et « dernier contact » si vous les
            avez : l&apos;échéance de conservation sera juste dès l&apos;import.
          </span>
        </li>
      </ul>
    </div>
  );
}

/**
 * Zone de dépôt. Le champ `<input type="file">` natif est masqué mais reste
 * pleinement fonctionnel : il conserve l'accessibilité clavier et le
 * glisser-déposer du navigateur, que l'on perdrait avec une zone reconstruite
 * de toutes pièces.
 */
function ZoneDepot() {
  const { pending } = useFormStatus();
  const [nomFichier, setNomFichier] = useState<string | null>(null);

  return (
    <div>
      <label
        htmlFor="fichier"
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors",
          pending
            ? "border-marque/40 bg-marque/5"
            : "border-bordure bg-surface-basse hover:border-marque/50 hover:bg-marque/[0.04]",
        )}
      >
        <span className="mb-4 flex size-12 items-center justify-center rounded-xl border border-bordure bg-surface-haute">
          {pending ? (
            <Loader2 className="size-5 animate-spin text-marque-texte" />
          ) : (
            <Upload className="size-5 text-texte-doux" />
          )}
        </span>

        <span className="text-sm font-semibold text-texte">
          {pending
            ? "Analyse du fichier…"
            : nomFichier ?? "Déposez votre fichier ou cliquez pour parcourir"}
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
          onChange={(evenement) =>
            setNomFichier(evenement.target.files?.[0]?.name ?? null)
          }
          className="sr-only"
        />
      </label>

      <div className="mt-5 flex justify-end">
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
          Analyse…
        </>
      ) : (
        <>
          Analyser le fichier
          <ArrowRight className="size-4" />
        </>
      )}
    </Bouton>
  );
}

function TuileResultat({
  libelle,
  valeur,
  ton,
}: {
  libelle: string;
  valeur: number;
  ton: "succes" | "info" | "premium" | "attention" | "neutre";
}) {
  const TONS = {
    succes: "text-succes border-succes/25 bg-succes/[0.07]",
    info: "text-marque-texte border-marque/25 bg-marque/[0.07]",
    premium: "text-accent-profond border-accent-profond/25 bg-accent-profond/[0.07]",
    attention: "text-attention border-attention/25 bg-attention/[0.07]",
    neutre: "text-texte-doux border-bordure bg-surface-haute",
  };

  return (
    <div className={cn("rounded-lg border px-3 py-3.5", TONS[ton])}>
      <p className="text-chiffre font-extrabold tabular-nums">{formaterNombre(valeur)}</p>
      <p className="mt-0.5 text-xs leading-tight text-texte-doux">{libelle}</p>
    </div>
  );
}
