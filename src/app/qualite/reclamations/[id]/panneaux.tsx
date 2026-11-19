"use client";

/**
 * =============================================================================
 *  Les gestes sur une réclamation : analyser, décider, faire, vérifier, clore
 * =============================================================================
 *  L'écran ne propose que ce que le service accepterait (`peutTraiter`,
 *  `peutRealiser`), mais c'est le service qui décide (règle 15) : un refus
 *  s'affiche tel qu'il le dit.
 * =============================================================================
 */

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, Check, Loader2, Plus, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { Bouton, Carte, Champ, EnTeteCarte, ZoneTexte } from "@/components/ui/primitives";
import {
  GRAVITES_RECLAMATION,
  NATURES_ACTION_QUALITE,
  ORIGINES_RECLAMATION,
  TYPES_RECLAMATION,
  lireReferentiel,
} from "@/lib/referentiels";
import type { FicheReclamation } from "@/lib/services/reclamations";
import { formaterDate, formaterDateHeure } from "@/lib/utils";
import { LONGUEUR_MAX_TEXTE_QUALITE, type ResultatAction } from "@/lib/validations";
import {
  ajouterAction,
  analyser,
  archiver,
  clore,
  cloreSansAction,
  qualifier,
  realiserAction,
  restaurer,
  verifierAction,
} from "@/app/qualite/reclamations/actions";

function aujourdhui(): string {
  const local = new Date();
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

/** Un même mécanisme pour tous les gestes : envoyer, afficher le refus, rafraîchir. */
function useGeste() {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<{ message: string; erreurs?: Record<string, string[]> } | null>(null);
  function lancer(appel: () => Promise<ResultatAction>, apres?: () => void) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await appel();
      if (!resultat.succes) {
        setErreur({ message: resultat.message, erreurs: resultat.erreurs });
        return;
      }
      apres?.();
      router.refresh();
    });
  }
  return { enCours, erreur, lancer };
}

function MessageErreur({ erreur }: { erreur: { message: string } | null }) {
  if (!erreur) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {erreur.message}
    </p>
  );
}

function BoutonEnvoi({ enCours, children, variante = "principal" }: { enCours: boolean; children: ReactNode; variante?: "principal" | "secondaire" }) {
  return (
    <Bouton type="submit" variante={variante} taille="sm" disabled={enCours}>
      {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
      {children}
    </Bouton>
  );
}

export function PanneauxReclamation({
  fiche,
  personnes,
}: {
  fiche: FicheReclamation;
  personnes: OptionChoix[];
}) {
  const close = fiche.statut === "CLOSE" || fiche.statut === "SANS_SUITE";
  const modifiable = fiche.peutTraiter && !close && !fiche.archivee;

  return (
    <>
      <Cause fiche={fiche} modifiable={modifiable} />
      <Actions fiche={fiche} personnes={personnes} modifiable={modifiable} />
      <Cloture fiche={fiche} modifiable={modifiable} />
      {modifiable ? <Qualification fiche={fiche} personnes={personnes} /> : null}
      {fiche.peutChangerPilote ? <Archivage fiche={fiche} /> : null}
    </>
  );
}

function Cause({ fiche, modifiable }: { fiche: FicheReclamation; modifiable: boolean }) {
  const { enCours, erreur, lancer } = useGeste();
  const [edition, setEdition] = useState(false);
  const ouvert = modifiable && (edition || !fiche.cause);

  return (
    <Carte>
      <EnTeteCarte
        titre="Analyse de la cause"
        sousTitre={fiche.analyseeLe ? `Analysée le ${formaterDateHeure(fiche.analyseeLe)}` : "Pourquoi c'est arrivé : la clôture l'exige."}
        action={
          modifiable && fiche.cause && !edition ? (
            <Bouton type="button" variante="fantome" taille="sm" onClick={() => setEdition(true)}>
              Corriger
            </Bouton>
          ) : null
        }
      />
      {ouvert ? (
        <form
          className="space-y-3 px-5 py-4"
          action={(donnees) => lancer(() => analyser(fiche.id, donnees), () => setEdition(false))}
        >
          <ChampFormulaire id="cause" libelle="Cause identifiée" obligatoire erreurs={erreur?.erreurs?.cause}>
            <ZoneTexte id="cause" name="cause" rows={4} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} defaultValue={fiche.cause ?? ""} required />
          </ChampFormulaire>
          <MessageErreur erreur={erreur} />
          <BoutonEnvoi enCours={enCours}>Enregistrer l&apos;analyse</BoutonEnvoi>
        </form>
      ) : (
        <p className="px-5 py-4 text-sm break-words whitespace-pre-wrap text-texte">
          {fiche.cause ?? <span className="text-texte-doux">Pas encore analysée.</span>}
        </p>
      )}
    </Carte>
  );
}

function Actions({ fiche, personnes, modifiable }: { fiche: FicheReclamation; personnes: OptionChoix[]; modifiable: boolean }) {
  const ajout = useGeste();
  const [ouvert, setOuvert] = useState(false);

  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre="Actions"
        sousTitre="Chacune a un responsable et une échéance ; une fois faite, son efficacité est vérifiée."
        action={
          modifiable && !ouvert ? (
            <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setOuvert(true)}>
              <Plus className="size-4" />
              Décider une action
            </Bouton>
          ) : null
        }
      />
      {fiche.actions.length === 0 && !ouvert ? (
        <p className="px-5 py-4 text-sm text-texte-doux">Aucune action décidée.</p>
      ) : null}
      <ul className="divide-y divide-bordure">
        {fiche.actions.map((action) => (
          <LigneAction key={action.id} reclamationId={fiche.id} action={action} peutVerifier={modifiable} />
        ))}
      </ul>
      {ouvert ? (
        <form
          className="space-y-4 border-t border-bordure px-5 py-4"
          action={(donnees) => ajout.lancer(() => ajouterAction(fiche.id, donnees), () => setOuvert(false))}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <ChampFormulaire id="nature" libelle="Nature" obligatoire erreurs={ajout.erreur?.erreurs?.nature}>
              <ListeChoix id="nature" name="nature" options={NATURES_ACTION_QUALITE} valeurInitiale="CORRECTIVE" />
            </ChampFormulaire>
            <ChampFormulaire id="responsableId" libelle="Responsable" obligatoire erreurs={ajout.erreur?.erreurs?.responsableId}>
              <ListeChoix id="responsableId" name="responsableId" options={personnes} valeurInitiale={fiche.piloteId ?? undefined} />
            </ChampFormulaire>
            <ChampFormulaire id="echeanceLe" libelle="Échéance" obligatoire erreurs={ajout.erreur?.erreurs?.echeanceLe}>
              <Champ id="echeanceLe" name="echeanceLe" type="date" min={aujourdhui()} required />
            </ChampFormulaire>
          </div>
          <ChampFormulaire id="description-action" libelle="L'action" obligatoire erreurs={ajout.erreur?.erreurs?.description}>
            <ZoneTexte id="description-action" name="description" rows={3} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} required />
          </ChampFormulaire>
          <MessageErreur erreur={ajout.erreur} />
          <div className="flex gap-2">
            <BoutonEnvoi enCours={ajout.enCours}>Ajouter l&apos;action</BoutonEnvoi>
            <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
              Annuler
            </Bouton>
          </div>
        </form>
      ) : null}
    </Carte>
  );
}

function LigneAction({
  reclamationId,
  action,
  peutVerifier,
}: {
  reclamationId: string;
  action: FicheReclamation["actions"][number];
  peutVerifier: boolean;
}) {
  const geste = useGeste();
  const nature = lireReferentiel(NATURES_ACTION_QUALITE, action.nature);

  return (
    <li className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm break-words whitespace-pre-wrap text-texte">{action.description}</p>
          <p className="text-xs text-texte-doux">
            {action.responsable ?? "Sans responsable"} · échéance le {formaterDate(action.echeanceLe)}
            {action.realiseeLe ? ` · faite le ${formaterDate(action.realiseeLe)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge ton={nature.ton} petit>
            {nature.libelle}
          </Badge>
          {action.enRetard ? (
            <Badge ton="danger" petit>
              En retard
            </Badge>
          ) : null}
          {action.efficaciteVerifieeLe ? (
            <Badge ton={action.efficace ? "succes" : "danger"} petit>
              {action.efficace ? "Efficace" : "Inefficace"}
            </Badge>
          ) : null}
        </div>
      </div>

      {action.efficaciteVerifieeLe ? (
        <p className="text-xs text-texte-doux">
          Vérifiée le {formaterDateHeure(action.efficaciteVerifieeLe)}
          {action.verifieePar ? ` par ${action.verifieePar}` : ""} : {action.commentaireVerification}
        </p>
      ) : null}

      {action.peutRealiser ? (
        <form
          className="flex flex-wrap items-end gap-3"
          action={(donnees) => geste.lancer(() => realiserAction(reclamationId, action.id, donnees))}
        >
          <ChampFormulaire id={`realiseeLe-${action.id}`} libelle="Faite le" className="w-44">
            <Champ id={`realiseeLe-${action.id}`} name="realiseeLe" type="date" max={aujourdhui()} defaultValue={aujourdhui()} required />
          </ChampFormulaire>
          <BoutonEnvoi enCours={geste.enCours} variante="secondaire">
            <Check className="size-4" />
            Marquer faite
          </BoutonEnvoi>
        </form>
      ) : null}

      {peutVerifier && action.realiseeLe && !action.efficaciteVerifieeLe ? (
        <form
          className="space-y-3 rounded-lg border border-bordure px-4 py-3"
          action={(donnees) => geste.lancer(() => verifierAction(reclamationId, action.id, donnees))}
        >
          <ChampFormulaire id={`efficace-${action.id}`} libelle="L'action a-t-elle supprimé le problème ?" obligatoire>
            <ListeChoix
              id={`efficace-${action.id}`}
              name="efficace"
              options={[
                { valeur: "oui", libelle: "Oui, efficace" },
                { valeur: "non", libelle: "Non, il faut une autre action" },
              ]}
              valeurInitiale="oui"
            />
          </ChampFormulaire>
          <ChampFormulaire id={`commentaire-${action.id}`} libelle="Sur quoi repose ce jugement" obligatoire>
            <ZoneTexte id={`commentaire-${action.id}`} name="commentaire" rows={2} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} required />
          </ChampFormulaire>
          <BoutonEnvoi enCours={geste.enCours}>Enregistrer la vérification</BoutonEnvoi>
        </form>
      ) : null}
      <MessageErreur erreur={geste.erreur} />
    </li>
  );
}

function Cloture({ fiche, modifiable }: { fiche: FicheReclamation; modifiable: boolean }) {
  const geste = useGeste();
  const [sansSuite, setSansSuite] = useState(false);

  if (fiche.statut === "SANS_SUITE") {
    return (
      <Carte>
        <EnTeteCarte titre="Close sans action" sousTitre={fiche.clotureLe ? formaterDateHeure(fiche.clotureLe) : undefined} />
        <p className="px-5 py-4 text-sm break-words whitespace-pre-wrap text-texte">{fiche.motifSansSuite}</p>
      </Carte>
    );
  }
  if (!modifiable) return null;

  return (
    <Carte>
      <EnTeteCarte titre="Clôture" sousTitre={fiche.refusCloture ?? "Toutes les actions sont faites et jugées efficaces."} />
      <div className="space-y-3 px-5 py-4">
        <div className="flex flex-wrap gap-2">
          <Bouton
            type="button"
            variante="principal"
            taille="sm"
            disabled={geste.enCours || fiche.refusCloture !== null}
            onClick={() => geste.lancer(() => clore(fiche.id))}
          >
            <Check className="size-4" />
            Clore la réclamation
          </Bouton>
          {fiche.actions.length === 0 && !sansSuite ? (
            <Bouton type="button" variante="fantome" taille="sm" onClick={() => setSansSuite(true)}>
              Clore sans action…
            </Bouton>
          ) : null}
        </div>
        {sansSuite ? (
          <form className="space-y-3" action={(donnees) => geste.lancer(() => cloreSansAction(fiche.id, donnees))}>
            <ChampFormulaire id="motif" libelle="Pourquoi aucune action n'est nécessaire" obligatoire erreurs={geste.erreur?.erreurs?.motif}>
              <ZoneTexte id="motif" name="motif" rows={3} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} required />
            </ChampFormulaire>
            <BoutonEnvoi enCours={geste.enCours}>Clore sans action</BoutonEnvoi>
          </form>
        ) : null}
        <MessageErreur erreur={geste.erreur} />
      </div>
    </Carte>
  );
}

function Qualification({ fiche, personnes }: { fiche: FicheReclamation; personnes: OptionChoix[] }) {
  const geste = useGeste();
  const [ouvert, setOuvert] = useState(false);
  return (
    <Carte>
      <EnTeteCarte
        titre="Corriger la qualification"
        sousTitre="Type, origine, gravité, textes et pilote."
        action={
          !ouvert ? (
            <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(true)}>
              Ouvrir
            </Bouton>
          ) : null
        }
      />
      {ouvert ? (
        <form
          className="space-y-4 px-5 py-4"
          action={(donnees) => geste.lancer(() => qualifier(fiche.id, donnees), () => setOuvert(false))}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <ChampFormulaire id="q-type" libelle="Type" obligatoire>
              <ListeChoix id="q-type" name="type" options={TYPES_RECLAMATION} valeurInitiale={fiche.type} />
            </ChampFormulaire>
            <ChampFormulaire id="q-origine" libelle="Origine" obligatoire>
              <ListeChoix id="q-origine" name="origine" options={ORIGINES_RECLAMATION} valeurInitiale={fiche.origine} />
            </ChampFormulaire>
            <ChampFormulaire id="q-gravite" libelle="Gravité" obligatoire>
              <ListeChoix id="q-gravite" name="gravite" options={GRAVITES_RECLAMATION} valeurInitiale={fiche.gravite} />
            </ChampFormulaire>
          </div>
          <ChampFormulaire id="q-titre" libelle="En quelques mots" obligatoire erreurs={geste.erreur?.erreurs?.titre}>
            <Champ id="q-titre" name="titre" maxLength={160} defaultValue={fiche.titre} required />
          </ChampFormulaire>
          <ChampFormulaire id="q-description" libelle="Ce qui s'est passé" obligatoire erreurs={geste.erreur?.erreurs?.description}>
            <ZoneTexte id="q-description" name="description" rows={4} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} defaultValue={fiche.description} required />
          </ChampFormulaire>
          <ChampFormulaire
            id="q-pilote"
            libelle="Pilote"
            obligatoire
            aide={fiche.peutChangerPilote ? undefined : "Seul qui traite les réclamations peut confier le pilotage à quelqu'un d'autre."}
          >
            <ListeChoix id="q-pilote" name="piloteId" options={personnes} valeurInitiale={fiche.piloteId ?? undefined} desactive={!fiche.peutChangerPilote} />
          </ChampFormulaire>
          <MessageErreur erreur={geste.erreur} />
          <BoutonEnvoi enCours={geste.enCours}>Enregistrer</BoutonEnvoi>
        </form>
      ) : null}
    </Carte>
  );
}

function Archivage({ fiche }: { fiche: FicheReclamation }) {
  const geste = useGeste();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Bouton
        type="button"
        variante="fantome"
        taille="sm"
        disabled={geste.enCours}
        onClick={() => geste.lancer(() => (fiche.archivee ? restaurer(fiche.id) : archiver(fiche.id)))}
      >
        {fiche.archivee ? <RotateCcw className="size-4" /> : <Archive className="size-4" />}
        {fiche.archivee ? "Restaurer" : "Archiver (déclarée par erreur)"}
      </Bouton>
      <MessageErreur erreur={geste.erreur} />
    </div>
  );
}
