"use client";

/**
 * =============================================================================
 *  Le processus d'un candidat : où il en est, et ce qu'il manque pour avancer
 * =============================================================================
 *  La frise montre les étapes en usage (EC3 n'apparaît que si le processus
 *  compte 3 niveaux). Sous la frise, l'écran ANNONCE ce qui manque pour
 *  l'étape suivante, avant tout clic : le service le refuserait de toute
 *  façon, mais personne n'aime découvrir une règle par un message d'erreur.
 *
 *  Pour la Propal, le statut et le montant proposés se saisissent au moment
 *  du passage : c'est là qu'ils sont fixés. Un candidat DÉJÀ en Propal a son
 *  bloc « Voir / modifier la Propal » (recette du 04/12/2026) : aucun bouton
 *  d'étape ne doit rester muet.
 * =============================================================================
 */

import { celebrer } from "@/lib/animations";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Loader2 } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ChampSalaire } from "@/components/ui/champ-salaire";
import { Badge } from "@/components/ui/badge";
import {
  ETAPES_RECRUTEMENT,
  ETAPES_RECRUTEMENT_EN_USAGE,
  CONTRATS_PROPOSABLES,
  STATUTS_CANDIDAT,
  libelleEtapeRecrutement,
  lireReferentiel,
  remunerationDe,
} from "@/lib/referentiels";
import { cn } from "@/lib/utils";
import { changerEtapeCandidat, modifierPropal } from "@/app/candidats/actions";
import { ListeManques, plusRienAilleurs } from "@/components/manques/liste-manques";
import { useBrouillon, useDefilerALaReprise, useReprise } from "@/components/manques/brouillon";
import type { ManqueAffiche } from "@/lib/manques";
import type { OptionSimple } from "@/lib/options-formulaire";
import { BoutonDemarrage } from "@/components/demarrage/panneau-demarrage";

export function ProcessusCandidat({
  candidatId,
  etape,
  statut,
  etapeSuivante,
  manques: manquesSuivante,
  sauts = [],
  propal,
  utilisateurs,
  lectureSeule,
  contratVise,
  aDemarrer = [],
}: {
  candidatId: string;
  etape: string;
  statut: string;
  etapeSuivante: string | null;
  manques: ManqueAffiche[];
  /**
   * TOUTES les étapes atteignables en avant au-delà de la suivante — EC2,
   * Propal, RH+ (parcours express, 19/12/2026) —, chacune avec ce qui manque.
   */
  sauts?: { etape: string; manques: ManqueAffiche[] }[];
  /** Le candidat est en Propal : ce qui a été proposé, à voir et à modifier. */
  propal: {
    contrat: string;
    salaireCentimes: number | null;
    tjm: number | null;
    faiteLe: string | null;
    versLesContrats: string | null;
  } | null;
  /** Pour l'EC saisi sur place : qui peut l'avoir mené. */
  utilisateurs: OptionSimple[];
  lectureSeule: boolean;
  /** Lot E : le statut (salarié, freelance, portage) qui nomme l'étape de signature. */
  contratVise?: string | null;
  /**
   * Audit « Business first » : après le R+, la suite du parcours n'est plus
   * une étape du candidat mais le D+ de sa mission. Les missions À DÉMARRER
   * que l'on voit, pour que la fiche dise où cliquer au lieu de se taire.
   */
  aDemarrer?: { missionId: string; libelle: string }[];
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const cleAction = `etape-candidat:${candidatId}`;
  const [contrat, setContrat] = useState("");
  // Le montant suit le statut proposé (corrections terrain V1) : un salaire
  // en centimes bruts annuels (`ChampSalaire`), ou un TJM en euros.
  const [salaireCentimes, setSalaireCentimes] = useState<number | null>(null);
  const [tjm, setTjm] = useState("");
  const montant = remunerationDe(contrat) === "TJM" ? tjm : salaireCentimes === null ? "" : String(salaireCentimes);
  // TOUTES LES ÉTAPES EN AVANT, EN UN CLIC (19/12/2026, retours de Sophie) :
  // la suivante et chaque saut du parcours express. Viser une étape change la
  // cible et ce qui manque ; le reste de l'écran est le même.
  const [vise, setVise] = useState<string | null>(null);
  const directe = sauts.find((saut) => saut.etape === vise) ?? null;
  const raccourci = directe !== null;
  const cible = raccourci ? directe.etape : etapeSuivante;
  const manques = directe ? directe.manques : manquesSuivante;
  // Un saut vers le RH+ passe par la Propal : sa proposition part avec lui.
  const avecProposition = cible === "PROPAL" || (cible === "RH_PLUS" && raccourci && rangActuelAvant(etape, "PROPAL"));
  // Lot S3 (business first) : un RAPPEL se dit sans retenir le passage.
  const bloquants = manques.filter((manque) => !manque.rappel);
  const aCompleter = manques.filter((manque) => manque.rappel);

  // La saisie de la Propal survit à un aller-retour (texte seulement), et
  // s'efface dès que le passage aboutit.
  const { brouillon } = useReprise(cleAction);
  const [brouillonApplique, setBrouillonApplique] = useState(false);
  if (brouillon && !brouillonApplique) {
    setBrouillonApplique(true);
    setContrat(brouillon.contrat ?? "");
    setTjm(brouillon.tjm ?? "");
    setSalaireCentimes(brouillon.salaireCentimes ? Number(brouillon.salaireCentimes) : null);
  }
  const effacerLeBrouillon = useBrouillon(
    cleAction,
    { contrat, tjm, salaireCentimes: salaireCentimes === null ? "" : String(salaireCentimes) },
    Boolean(contrat || montant),
  );
  const zone = useDefilerALaReprise<HTMLDivElement>(brouillonApplique);

  // Tout est levé, sauf ce qui part avec le passage lui-même : un clic suffit.
  const pret =
    plusRienAilleurs(bloquants, new Set()) &&
    bloquants.every((manque) =>
      manque.code === "CANDIDAT_PROPOSITION_CONTRAT"
        ? Boolean(contrat)
        : manque.code === "CANDIDAT_PROPOSITION_MONTANT"
          ? Boolean(montant)
          : true,
    );

  const rangActuel = ETAPES_RECRUTEMENT_EN_USAGE.findIndex((entree) => entree.valeur === etape);
  const statutLu = lireReferentiel(STATUTS_CANDIDAT, statut);
  const enProcess = statut === "EN_PROCESS";
  // Lot E : l'étape de signature se nomme d'après le statut — celui choisi
  // dans la Propal en cours de saisie, sinon celui de la fiche.
  const nomEtape = (valeur: string) => libelleEtapeRecrutement(valeur, contrat || contratVise);
  const suivante = cible ? { ...lireReferentiel(ETAPES_RECRUTEMENT, cible), libelle: nomEtape(cible) } : null;

  function passer(
    cible: string,
    proposition?: { propositionContrat: string; propositionSalaireCentimes?: string; propositionTjm?: string },
  ) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await changerEtapeCandidat(candidatId, cible, proposition);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      effacerLeBrouillon();
      // Lot I : le contrat signé (RH+) a son animation, si Louis en a créé une.
      if (cible === "RH_PLUS") celebrer({ evenement: "RH_PLUS", titre: "Contrat signé !", detail: null });
      router.refresh();
    });
  }

  const champDeLAction = (champ: string) =>
    champ === "propositionContrat" ? (
                  <ListeChoix
                    aria-label="Statut proposé"
                    options={CONTRATS_PROPOSABLES}
                    valeur={contrat}
                    surChangement={setContrat}
                    placeholder="Statut proposé…"
                    className="w-44"
                  />
                ) : champ === "propositionMontant" ? (
                  remunerationDe(contrat) === "TJM" ? (
                    <Champ
                      aria-label="TJM proposé"
                      inputMode="numeric"
                      value={tjm}
                      onChange={(e) => setTjm(e.target.value)}
                      placeholder="TJM (€ / jour)"
                      className="h-8 w-40 text-xs"
                    />
                  ) : (
                    <ChampSalaire
                      aria-label="Salaire proposé"
                      name="salaireProposeEcran"
                      valeurInitialeCentimes={salaireCentimes}
                      surChangement={setSalaireCentimes}
                      compact
                    />
                  )
                ) : null;

  return (
    <Carte>
      <EnTeteCarte
        titre="Processus de recrutement"
        action={
          <Badge ton={statutLu.ton} petit title={statutLu.aide}>
            {statutLu.libelle}
          </Badge>
        }
      />

      {/* --- La frise --- */}
      <ol className="flex flex-wrap items-center gap-1.5 px-5 pt-4">
        {ETAPES_RECRUTEMENT_EN_USAGE.map((entree, index) => {
          const franchie = index < rangActuel;
          const courante = index === rangActuel;
          return (
            <li key={entree.valeur} className="flex items-center gap-1.5">
              <span
                title={entree.aide}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs",
                  courante
                    ? "border-marque/50 bg-marque-doux font-semibold text-texte"
                    : franchie
                      ? "border-succes/30 text-succes"
                      : "border-bordure text-texte-faible",
                )}
              >
                {franchie ? <Check className="size-3" /> : null}
                {nomEtape(entree.valeur)}
              </span>
              {index < ETAPES_RECRUTEMENT_EN_USAGE.length - 1 ? (
                <ChevronRight className="size-3 text-texte-faible" />
              ) : null}
            </li>
          );
        })}
      </ol>

      {/* La cible d'un « aller à » depuis un démarrage : on y complète les EC. */}
      <div ref={zone} id="processus" data-champ="processus" className="space-y-3 p-5">
        {propal ? (
          <BlocPropal candidatId={candidatId} propal={propal} modifiable={!lectureSeule} surEnregistre={() => router.refresh()} />
        ) : null}

        {/* Un R+ fait, la suite est le D+, quelle que soit l'étape du
            candidat : le démarrage fait lui-même les passages restants. */}
        {aDemarrer.length > 0 ? (
          <ul className="space-y-1.5 rounded-lg border border-marque/40 bg-marque-doux px-3 py-2">
            {aDemarrer.map((mission) => (
              <li key={mission.missionId} className="flex flex-wrap items-center justify-between gap-2 text-sm text-texte">
                <span>
                  Mission à démarrer chez <span className="font-semibold">{mission.libelle}</span>
                </span>
                {lectureSeule ? null : (
                  <BoutonDemarrage missionId={mission.missionId} libelle="Démarrer (D+)" taille="sm" />
                )}
              </li>
            ))}
          </ul>
        ) : null}

        {suivante ? (
          <>
            <p className="text-sm text-texte">
              Prochaine étape : <span className="font-semibold">{suivante.libelle}</span>
            </p>

            {sauts.length > 0 && etapeSuivante && !lectureSeule && enProcess ? (
              <div className="flex flex-wrap gap-1.5 text-xs" role="group" aria-label="Étape visée" data-etapes-atteignables="">
                {[etapeSuivante, ...sauts.map((saut) => saut.etape)].map((valeur) => {
                  const choisie = (vise ?? etapeSuivante) === valeur;
                  const manquesDe = valeur === etapeSuivante ? manquesSuivante : (sauts.find((saut) => saut.etape === valeur)?.manques ?? []);
                  // Rien ne bloque cette étape : un clic la passe. Sinon, le
                  // clic la vise et montre ce qui manque.
                  const libre = manquesDe.every((manque) => manque.rappel) && valeur !== "PROPAL" && !(valeur === "RH_PLUS" && rangActuelAvant(etape, "PROPAL"));
                  return (
                    <button
                      key={valeur}
                      type="button"
                      aria-pressed={choisie}
                      data-etape-atteignable={valeur}
                      disabled={enCours}
                      onClick={() => {
                        setVise(valeur === etapeSuivante ? null : valeur);
                        if (libre) passer(valeur);
                      }}
                      className={cn(
                        "rounded-full border px-2.5 py-1",
                        choisie ? "border-marque/50 bg-marque-doux font-semibold text-texte" : "border-bordure text-texte-doux hover:text-texte",
                      )}
                    >
                      {nomEtape(valeur)}
                    </button>
                  );
                })}
                <span className="self-center text-texte-faible">
                  Un clic passe à l&apos;étape choisie ; les étapes sautées s&apos;enregistrent seules, un « no go » reste un refus.
                </span>
              </div>
            ) : null}

            {/* Lot « Débloquer en un clic » : chaque manque se complète ICI —
                CV, disponibilité, EC mené, remise en process — puis le passage
                se fait d'un clic. Le service revérifie tout au passage. */}
            <ListeManques
              manques={lectureSeule ? bloquants.map((manque) => ({ ...manque, resolution: null })) : bloquants}
              cleAction={cleAction}
              surLeve={() => router.refresh()}
              donnees={{ utilisateurs }}
              champAction={champDeLAction}
            />
            <ListeManques
              manques={lectureSeule ? aCompleter.map((manque) => ({ ...manque, resolution: null })) : aCompleter}
              cleAction={cleAction}
              surLeve={() => router.refresh()}
              donnees={{ utilisateurs }}
              champAction={champDeLAction}
              titre="Ne bloque pas — à compléter quand vous pourrez (rappel dans Ma journée) :"
              className="border-bordure bg-surface-basse"
            />

            {lectureSeule || !enProcess ? null : (
              <Bouton
                type="button"
                taille="lg"
                variante="principal"
                disabled={enCours || !pret}
                onClick={() =>
                  passer(
                    cible!,
                    avecProposition
                      ? remunerationDe(contrat) === "TJM"
                        ? { propositionContrat: contrat, propositionTjm: tjm }
                        : { propositionContrat: contrat, propositionSalaireCentimes: montant }
                      : undefined,
                  )
                }
              >
                {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {cible === "PROPAL" ? "Faire la Propal" : `Passer en ${suivante.libelle}`}
                {raccourci && etapeSuivante !== cible ? " (étapes sautées)" : ""}
              </Bouton>
            )}
          </>
        ) : (
          <div className="space-y-2">
            {/* « Contrat signé » était faux : en business first, le RH+ se fait
                avec un simple rappel du contrat, exigé seulement au D+. */}
            <p className="text-sm text-succes">Recrutement abouti (RH+).</p>
            {aDemarrer.length > 0 ? null : (
              <p className="text-xs text-texte-doux">
                Prochaine étape : le présenter sur un besoin (RT), puis le R+ crée sa mission.
              </p>
            )}
          </div>
        )}

        {/* Revenir en arrière : pour corriger une erreur, toujours permis. */}
        {lectureSeule || rangActuel <= 0 ? null : (
          <details className="text-xs text-texte-doux">
            <summary className="cursor-pointer hover:text-texte">Revenir à une étape précédente</summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ETAPES_RECRUTEMENT_EN_USAGE.slice(0, rangActuel).map((entree) => (
                <button
                  key={entree.valeur}
                  type="button"
                  disabled={enCours}
                  onClick={() => passer(entree.valeur)}
                  className="rounded border border-bordure px-2 py-0.5 hover:text-texte"
                >
                  {nomEtape(entree.valeur)}
                </button>
              ))}
            </div>
          </details>
        )}

        {erreur ? (
          <p role="alert" className="text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
    </Carte>
  );
}

/**
 * « Voir / modifier la Propal » : ce qui a été proposé, modifiable tant que le
 * RH+ n'est pas fait, et le chemin vers la promesse d'embauche et le contrat.
 */
function BlocPropal({
  candidatId,
  propal,
  modifiable,
  surEnregistre,
}: {
  candidatId: string;
  propal: NonNullable<Parameters<typeof ProcessusCandidat>[0]["propal"]>;
  modifiable: boolean;
  surEnregistre: () => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [contrat, setContrat] = useState(propal.contrat);
  const [salaireCentimes, setSalaireCentimes] = useState<number | null>(propal.salaireCentimes);
  const [tjm, setTjm] = useState(propal.tjm === null ? "" : String(propal.tjm));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);
  const [enCours, demarrer] = useTransition();
  const remuneration = remunerationDe(propal.contrat);
  const montantLu =
    remuneration === "TJM"
      ? propal.tjm !== null ? `${propal.tjm.toLocaleString("fr-FR")} € / jour` : null
      : propal.salaireCentimes !== null ? `${(propal.salaireCentimes / 100).toLocaleString("fr-FR")} € brut / an` : null;

  function enregistrer() {
    setErreur(null);
    setEnregistre(false);
    demarrer(async () => {
      const resultat = await modifierPropal(
        candidatId,
        remunerationDe(contrat) === "TJM"
          ? { propositionContrat: contrat, propositionTjm: tjm }
          : { propositionContrat: contrat, propositionSalaireCentimes: salaireCentimes === null ? "" : String(salaireCentimes) },
      );
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      setOuvert(false);
      surEnregistre();
    });
  }

  return (
    <div className="space-y-2 rounded-lg border border-bordure p-3" data-bloc-propal>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-texte">
          <span className="font-semibold">Propal faite</span>
          {propal.faiteLe ? ` le ${propal.faiteLe}` : ""} :{" "}
          {lireReferentiel(CONTRATS_PROPOSABLES, propal.contrat).libelle}
          {montantLu ? ` · ${montantLu}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {propal.versLesContrats ? (
            <a href={propal.versLesContrats} className="text-xs text-marque-texte hover:underline">
              Promesse d&apos;embauche et contrat
            </a>
          ) : null}
          {modifiable ? (
            <Bouton type="button" taille="sm" variante="secondaire" onClick={() => setOuvert((valeur) => !valeur)} aria-expanded={ouvert}>
              {ouvert ? "Fermer" : "Voir / modifier la Propal"}
            </Bouton>
          ) : null}
        </div>
      </div>
      {ouvert ? (
        <div className="flex flex-wrap items-center gap-2">
          <ListeChoix aria-label="Statut proposé" options={CONTRATS_PROPOSABLES} valeur={contrat} surChangement={setContrat} className="w-44" />
          {remunerationDe(contrat) === "TJM" ? (
            <Champ aria-label="TJM proposé" inputMode="numeric" value={tjm} onChange={(e) => setTjm(e.target.value)} placeholder="TJM (€ / jour)" className="h-8 w-40 text-xs" />
          ) : (
            <ChampSalaire aria-label="Salaire proposé" name="salaireProposeModifie" valeurInitialeCentimes={salaireCentimes} surChangement={setSalaireCentimes} compact />
          )}
          <Bouton type="button" taille="sm" variante="principal" onClick={enregistrer} disabled={enCours}>
            {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Enregistrer la Propal
          </Bouton>
        </div>
      ) : null}
      {enregistre ? <p className="text-xs text-succes">Propal modifiée.</p> : null}
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}

/** Vrai quand le candidat est encore AVANT `repere` (une Propal reste à faire). */
function rangActuelAvant(etape: string, repere: string): boolean {
  const rang = (valeur: string) => ETAPES_RECRUTEMENT_EN_USAGE.findIndex((entree) => entree.valeur === valeur);
  return rang(etape) < rang(repere);
}
