"use client";

/**
 * Les gestes de la bibliothèque, pour qui la gère (COSMIC FOUNDER, D1) :
 * ajouter un modèle, régler sa fiche ISO, déposer une version, le retirer.
 * Le service décide de tout ; ces formulaires ne font que le lui demander.
 */

import { useActionState, useRef, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { ZoneDepot } from "@/components/ui/zone-depot";
import type { ResultatAction } from "@/lib/validations";
import { CONDITIONS_STATUT, CONTRATS_TRAVAIL, ETAPES_MODELE, STATUTS_CADRE } from "@/lib/referentiels";
import { changerRetraitAction, creerModeleAction, deposerVersionAction, modifierFicheAction } from "./actions";

const FORMATS = { accept: ".docx,.pdf", libelle: "Word (.docx) ou PDF · 10 Mo au plus" };

function Envoyer({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" taille="sm" disabled={pending}>
      {pending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}

function Retour({ etat }: { etat: ResultatAction | null }) {
  if (!etat) return null;
  return (
    <p role={etat.succes ? "status" : "alert"} className={etat.succes ? "text-xs text-succes" : "text-xs text-danger"}>
      {etat.message}
    </p>
  );
}

function valeur(etat: ResultatAction | null, nom: string, initiale = ""): string {
  return (etat && !etat.succes ? etat.valeurs?.[nom] : undefined) ?? initiale;
}

const enOptions = (liste: readonly { valeur: string; libelle: string }[]): OptionChoix[] =>
  liste.map((entree) => ({ valeur: entree.valeur, libelle: entree.libelle }));

export type InitialesEtape = { etape: string; conditionStatut: string; conditionCadre: string; conditionContrat: string };

/**
 * LOT 11b — OÙ LE MODÈLE EST PROPOSÉ. Sans étape, il se range et se consulte
 * sans se générer nulle part. Avec une étape, le service n'accepte qu'un
 * .docx dont chaque champ est connu de cette étape. Les conditions départagent
 * deux modèles de la même étape (CDI cadre, CDD non cadre…) ; vides, le
 * modèle convient à tous.
 */
function ChampsEtape({ prefixe, etat, initiales }: { prefixe: string; etat: ResultatAction | null; initiales?: InitialesEtape }) {
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  return (
    <div className="grid gap-3 sm:col-span-full sm:grid-cols-4" data-champs-etape>
      <ChampFormulaire id={`${prefixe}-etape`} libelle="Étape où il se génère" erreurs={erreurs?.etape}>
        <ListeChoix id={`${prefixe}-etape`} name="etape" options={enOptions(ETAPES_MODELE)} libelleVide="Aucune (consultation seule)" valeurInitiale={valeur(etat, "etape", initiales?.etape)} />
      </ChampFormulaire>
      <ChampFormulaire id={`${prefixe}-statut`} libelle="Pour le statut" erreurs={erreurs?.conditionStatut}>
        <ListeChoix id={`${prefixe}-statut`} name="conditionStatut" options={enOptions(CONDITIONS_STATUT)} libelleVide="Tous" valeurInitiale={valeur(etat, "conditionStatut", initiales?.conditionStatut)} />
      </ChampFormulaire>
      <ChampFormulaire id={`${prefixe}-cadre`} libelle="Cadre ou non" erreurs={erreurs?.conditionCadre}>
        <ListeChoix id={`${prefixe}-cadre`} name="conditionCadre" options={enOptions(STATUTS_CADRE)} libelleVide="Les deux" valeurInitiale={valeur(etat, "conditionCadre", initiales?.conditionCadre)} />
      </ChampFormulaire>
      <ChampFormulaire id={`${prefixe}-contrat`} libelle="CDI ou CDD" erreurs={erreurs?.conditionContrat}>
        <ListeChoix id={`${prefixe}-contrat`} name="conditionContrat" options={enOptions(CONTRATS_TRAVAIL)} libelleVide="Les deux" valeurInitiale={valeur(etat, "conditionContrat", initiales?.conditionContrat)} />
      </ChampFormulaire>
    </div>
  );
}

export type OptionsClassement = { societes: OptionChoix[]; processus: OptionChoix[]; natures: OptionChoix[] };

export function NouveauModele({ options }: { options: OptionsClassement }) {
  const [etat, envoyer] = useActionState(creerModeleAction, null);
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  return (
    <form action={envoyer} className="grid gap-3 sm:grid-cols-3">
      <ChampFormulaire id="nm-societe" libelle="Société" obligatoire erreurs={erreurs?.entite}>
        <ListeChoix id="nm-societe" name="entite" options={options.societes} valeurInitiale={valeur(etat, "entite", options.societes[0]?.valeur)} />
      </ChampFormulaire>
      <ChampFormulaire id="nm-code" libelle="Code" obligatoire aide="« FOR-GRH-05 » : il ne changera plus." erreurs={erreurs?.code}>
        <Champ id="nm-code" name="code" defaultValue={valeur(etat, "code")} />
      </ChampFormulaire>
      <ChampFormulaire id="nm-intitule" libelle="Intitulé" obligatoire erreurs={erreurs?.intitule}>
        <Champ id="nm-intitule" name="intitule" defaultValue={valeur(etat, "intitule")} />
      </ChampFormulaire>
      <ChampFormulaire id="nm-processus" libelle="Processus" obligatoire erreurs={erreurs?.processusCode}>
        <ListeChoix id="nm-processus" name="processusCode" options={options.processus} valeurInitiale={valeur(etat, "processusCode", options.processus[0]?.valeur)} />
      </ChampFormulaire>
      <ChampFormulaire id="nm-nature" libelle="Nature" obligatoire erreurs={erreurs?.natureCode}>
        <ListeChoix id="nm-nature" name="natureCode" options={options.natures} valeurInitiale={valeur(etat, "natureCode", options.natures[0]?.valeur)} />
      </ChampFormulaire>
      <ChampFormulaire id="nm-indice" libelle="Indice de révision" erreurs={erreurs?.indiceIso}>
        <Champ id="nm-indice" name="indiceIso" placeholder="V1" defaultValue={valeur(etat, "indiceIso")} />
      </ChampFormulaire>
      <ChampsEtape prefixe="nm" etat={etat} />
      <div className="sm:col-span-3">
        <ZoneDepot name="fichier" formats={FORMATS} requis compacte aria-label="Fichier du modèle" />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <Envoyer libelle="Ajouter à la bibliothèque" />
        <span className="text-xs text-texte-faible">Le fichier choisi ne part qu&apos;au clic sur « Ajouter à la bibliothèque ».</span>
        <Retour etat={etat} />
      </div>
    </form>
  );
}

export function FicheModele({
  modeleId,
  initiales,
  options,
  codeFige,
  avecEtape,
}: {
  modeleId: string;
  /** Un modèle de mission (PTF, ordre…) a son étape dans le code : on ne la règle pas ici. */
  avecEtape: boolean;
  initiales: { code: string; intitule: string; processusCode: string; natureCode: string } & InitialesEtape;
  options: OptionsClassement;
  codeFige: boolean;
}) {
  const [etat, envoyer] = useActionState(modifierFicheAction.bind(null, modeleId), null);
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  return (
    <form action={envoyer} className="grid items-end gap-3 sm:grid-cols-[10rem_1fr_10rem_10rem_auto]">
      <ChampFormulaire id={`fm-code-${modeleId}`} libelle="Code" erreurs={erreurs?.code}>
        <Champ id={`fm-code-${modeleId}`} name="code" readOnly={codeFige} placeholder="à codifier" defaultValue={valeur(etat, "code", initiales.code)} />
      </ChampFormulaire>
      <ChampFormulaire id={`fm-intitule-${modeleId}`} libelle="Intitulé" erreurs={erreurs?.intitule}>
        <Champ id={`fm-intitule-${modeleId}`} name="intitule" defaultValue={valeur(etat, "intitule", initiales.intitule)} />
      </ChampFormulaire>
      <ChampFormulaire id={`fm-processus-${modeleId}`} libelle="Processus" erreurs={erreurs?.processusCode}>
        <ListeChoix id={`fm-processus-${modeleId}`} name="processusCode" options={options.processus} libelleVide="—" valeurInitiale={valeur(etat, "processusCode", initiales.processusCode)} />
      </ChampFormulaire>
      <ChampFormulaire id={`fm-nature-${modeleId}`} libelle="Nature" erreurs={erreurs?.natureCode}>
        <ListeChoix id={`fm-nature-${modeleId}`} name="natureCode" options={options.natures} libelleVide="—" valeurInitiale={valeur(etat, "natureCode", initiales.natureCode)} />
      </ChampFormulaire>
      <div className="flex flex-col gap-1">
        <Envoyer libelle="Enregistrer" />
        <Retour etat={etat} />
      </div>
      {avecEtape ? <ChampsEtape prefixe={`fm-${modeleId}`} etat={etat} initiales={initiales} /> : null}
    </form>
  );
}

/**
 * LE CHOIX DU FICHIER DÉPOSE (correctif du 03/12/2026, piège trouvé en
 * recette) : une zone qui montre un fichier choisi laisse croire qu'il est
 * parti, alors qu'un bouton « Déposer » à part restait à cliquer. L'indice et
 * le commentaire se saisissent donc AVANT, et choisir le fichier envoie.
 */
export function NouvelleVersion({ modeleId, libelle }: { modeleId: string; libelle: string }) {
  const [etat, envoyer, enCours] = useActionState(deposerVersionAction.bind(null, modeleId), null);
  const formulaire = useRef<HTMLFormElement>(null);
  return (
    <form ref={formulaire} action={envoyer} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Champ name="indiceIso" placeholder="Indice (V3)" aria-label="Indice de révision ISO" className="w-28" />
        <Champ name="commentaire" placeholder="Ce qui change (facultatif)" aria-label="Commentaire de la version" className="min-w-0 flex-1" />
      </div>
      <ZoneDepot
        name="fichier"
        formats={FORMATS}
        requis
        compacte
        aria-label={`Nouvelle version : ${libelle}`}
        surChoix={(fichier) => {
          if (fichier) formulaire.current?.requestSubmit();
        }}
      />
      {enCours ? (
        <p className="flex items-center gap-1.5 text-xs text-texte-doux">
          <Loader2 className="size-3.5 animate-spin" /> Dépôt en cours…
        </p>
      ) : (
        <p className="text-xs text-texte-faible">Choisir le fichier le dépose aussitôt : remplissez l&apos;indice et le commentaire avant.</p>
      )}
      <Retour etat={etat} />
    </form>
  );
}

export function BoutonRetrait({ modeleId, retire }: { modeleId: string; retire: boolean }) {
  const [enCours, demarrer] = useTransition();
  return (
    <Bouton
      type="button"
      taille="sm"
      variante="secondaire"
      disabled={enCours}
      onClick={() => demarrer(async () => void (await changerRetraitAction(modeleId, !retire)))}
    >
      {retire ? "Rétablir" : "Retirer"}
    </Bouton>
  );
}
