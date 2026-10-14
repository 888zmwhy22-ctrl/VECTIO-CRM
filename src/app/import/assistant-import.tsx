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
import {
  Carte,
  EnTeteCarte,
  Bouton,
  BoutonLien,
  Selecteur,
} from "@/components/ui/primitives";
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
import { CHAMPS_IMPORTABLES } from "@/lib/import/champs-importables";
import { cn, formaterNombre } from "@/lib/utils";
import type { OptionSimple } from "@/lib/options-formulaire";

export function AssistantImport({
  utilisateurs,
  listes,
}: {
  utilisateurs: OptionSimple[];
  listes: OptionSimple[];
}) {
  const router = useRouter();
  const [analyse, analyser] = useActionState(analyserFichier, null);

  const [correspondance, setCorrespondance] = useState<Record<number, string>>({});
  const [proprietaireId, setProprietaireId] = useState("");
  const [listeId, setListeId] = useState("");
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
      });
      setConfirmation(resultat);
      if (resultat.succes) router.refresh();
    });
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
          <span className="mb-5 flex size-14 items-center justify-center rounded-2xl border border-succes/30 bg-succes/10">
            <CheckCircle2 className="size-7 text-succes" />
          </span>
          <h2 className="text-xl font-bold text-texte">Import terminé</h2>
          <p className="mt-1.5 text-sm text-texte-doux">
            Les données sont désormais disponibles dans le CRM.
          </p>

          <div className="mt-8 grid w-full max-w-lg grid-cols-2 gap-3 sm:grid-cols-4">
            <TuileResultat libelle="Contacts créés" valeur={confirmation.contactsCrees} ton="succes" />
            <TuileResultat libelle="Contacts complétés" valeur={confirmation.contactsMaj} ton="info" />
            <TuileResultat libelle="Entreprises créées" valeur={confirmation.comptesCrees} ton="premium" />
            <TuileResultat
              libelle="Lignes ignorées"
              valeur={confirmation.lignesIgnorees}
              ton={confirmation.lignesIgnorees > 0 ? "attention" : "neutre"}
            />
          </div>

          {/* Ce que l'import a fait sans qu'on le lui demande explicitement
              (fiches archivées restaurées, collaborateur inconnu) : cela doit
              se lire ici, pas se découvrir trois semaines plus tard. */}
          {confirmation.avertissements.length > 0 ? (
            <ul className="mt-6 w-full max-w-lg space-y-1.5 rounded-lg border border-attention/30 bg-attention/10 px-4 py-3 text-left">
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

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
            <BoutonLien href="/contacts" variante="principal">
              Voir les contacts
            </BoutonLien>
            <BoutonLien href={`/import/${confirmation.batchId}`}>
              Détail de l&apos;import
            </BoutonLien>
            <BoutonLien href="/import" variante="fantome">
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
    const nbColonnesImportees = Object.values(correspondance).filter(Boolean).length;

    return (
      <div className="space-y-6">
        <Carte>
          <EnTeteCarte
            titre={
              <span className="flex items-center gap-2">
                <FileSpreadsheet className="size-4 text-marque-300" />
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
              <span className="font-semibold text-marque-300">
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
                              className="truncate font-mono text-[11px] text-texte-faible"
                              title={exemple}
                            >
                              {exemple}
                            </p>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-texte-faible">Colonne vide</span>
                      )}
                    </Td>
                    <Td>
                      <Selecteur
                        aria-label={`Champ CRM pour la colonne ${enTete}`}
                        value={correspondance[indexColonne] ?? ""}
                        onChange={(evenement) =>
                          changerCorrespondance(indexColonne, evenement.target.value)
                        }
                        className={cn(!affecte && "text-texte-faible")}
                      >
                        <option value="">— Ne pas importer —</option>
                        <optgroup label="Contact">
                          {CHAMPS_IMPORTABLES.filter((c) => c.groupe === "Contact").map(
                            (champ) => (
                              <option key={champ.cle} value={champ.cle}>
                                {champ.libelle}
                                {champ.requis ? " *" : ""}
                              </option>
                            ),
                          )}
                        </optgroup>
                        <optgroup label="Entreprise">
                          {CHAMPS_IMPORTABLES.filter((c) => c.groupe === "Entreprise").map(
                            (champ) => (
                              <option key={champ.cle} value={champ.cle}>
                                {champ.libelle}
                              </option>
                            ),
                          )}
                        </optgroup>
                      </Selecteur>
                    </Td>
                  </LigneTableau>
                );
              })}
            </CorpsTableau>
          </Tableau>
        </Carte>

        {/* --- Options d'import --- */}
        <Carte>
          <EnTeteCarte
            titre="Options"
            sousTitre="Appliquées à toutes les fiches créées par cet import"
          />
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="proprietaire"
                className="mb-1.5 block text-xs font-medium text-texte-doux"
              >
                Attribuer à
              </label>
              <Selecteur
                id="proprietaire"
                value={proprietaireId}
                onChange={(evenement) => setProprietaireId(evenement.target.value)}
              >
                {/* Laissé vide : la colonne « BM » du fichier si elle existe,
                    sinon la personne qui importe. */}
                <option value="">Vous-même, sauf colonne BM du fichier</option>
                {utilisateurs.map((utilisateur) => (
                  <option key={utilisateur.id} value={utilisateur.id}>
                    {utilisateur.libelle}
                  </option>
                ))}
              </Selecteur>
            </div>

            <div>
              <label
                htmlFor="liste"
                className="mb-1.5 block text-xs font-medium text-texte-doux"
              >
                Ajouter à la liste
              </label>
              <Selecteur
                id="liste"
                value={listeId}
                onChange={(evenement) => setListeId(evenement.target.value)}
              >
                <option value="">Aucune liste</option>
                {listes.map((liste) => (
                  <option key={liste.id} value={liste.id}>
                    {liste.libelle}
                  </option>
                ))}
              </Selecteur>
              <p className="mt-1.5 text-[11px] leading-relaxed text-texte-faible">
                Les contacts en opposition RGPD sont automatiquement exclus de la liste.
              </p>
            </div>
          </div>

          {confirmation && !confirmation.succes ? (
            <div
              role="alert"
              className="mx-5 mb-5 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{confirmation.message}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-basse px-5 py-4">
            <p className="text-xs text-texte-doux">
              {identiteOk ? (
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
              disabled={!identiteOk || enCours}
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
        <div className="px-6 py-8">
          <ZoneDepot />

          {analyse && !analyse.succes ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{analyse.message}</span>
            </div>
          ) : null}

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
        </div>
      </form>
    </Carte>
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
            <Loader2 className="size-5 animate-spin text-marque-300" />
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
    info: "text-marque-300 border-marque/25 bg-marque/[0.07]",
    premium: "text-accent-profond border-accent-profond/25 bg-accent-profond/[0.07]",
    attention: "text-attention border-attention/25 bg-attention/[0.07]",
    neutre: "text-texte-doux border-bordure bg-surface-haute",
  };

  return (
    <div className={cn("rounded-lg border px-3 py-3.5", TONS[ton])}>
      <p className="text-2xl font-bold tabular-nums">{formaterNombre(valeur)}</p>
      <p className="mt-0.5 text-[11px] leading-tight text-texte-doux">{libelle}</p>
    </div>
  );
}
