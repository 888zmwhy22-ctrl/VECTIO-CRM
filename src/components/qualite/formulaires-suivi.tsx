"use client";

/**
 * =============================================================================
 *  Saisir un point de suivi ou une réponse d'enquête (lot « Qualité ISO 9001 », Q2)
 * =============================================================================
 *  DEUX COMPTES RENDUS pour un point avec le consultant, et c'est voulu : le
 *  premier reste côté mission (il a la visibilité du client), le second suit
 *  la personne de mission en mission. L'aide sous chacun le dit.
 *
 *  Une note basse ou un point « problème » PROPOSE une réclamation : un lien,
 *  jamais une création automatique.
 * =============================================================================
 */

import Link from "next/link";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2, Plus } from "lucide-react";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { MOTIFS_ENQUETE, MOYENS_RECUEIL_ENQUETE, SIGNAUX_POINT_SUIVI, AVEC_QUI_POINT_SUIVI } from "@/lib/referentiels";
import { LONGUEUR_MAX_TEXTE_QUALITE } from "@/lib/validations";
import { enregistrerPoint, enregistrerReponse, type ResultatSuivi } from "@/app/qualite/suivi/actions";

function aujourdhui(): string {
  const local = new Date();
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

const NOTES: OptionChoix[] = [
  { valeur: "5", libelle: "5 — Très satisfait" },
  { valeur: "4", libelle: "4 — Satisfait" },
  { valeur: "3", libelle: "3 — Moyennement satisfait" },
  { valeur: "2", libelle: "2 — Peu satisfait" },
  { valeur: "1", libelle: "1 — Pas satisfait" },
];

const RAPPEL_SENSIBLE = "Aucune donnée de santé ni d'appréciation sur la vie privée de quiconque.";

function BoutonEnvoi({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" taille="sm" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}

/** Après l'enregistrement : la confirmation, et la réclamation proposée s'il y a lieu. */
function Confirmation({ resultat, adresseReclamation, recommencer }: { resultat: ResultatSuivi; adresseReclamation: string; recommencer: () => void }) {
  return (
    <div className="space-y-2 px-5 py-4">
      <p className="flex items-center gap-2 text-sm text-succes">
        <Check className="size-4" />
        Enregistré.
      </p>
      {resultat.proposerReclamation ? (
        <p className="text-sm text-texte">
          Ce retour signale un problème.{" "}
          <Link href={adresseReclamation} className="text-marque-texte hover:text-marque-texte-fort">
            Déclarer une réclamation
          </Link>{" "}
          pour en suivre le traitement ?
        </p>
      ) : null}
      <Bouton type="button" variante="fantome" taille="sm" onClick={recommencer}>
        Saisir autre chose
      </Bouton>
    </div>
  );
}

export function FormulairePointSuivi({
  candidatId,
  missionId,
  contacts,
}: {
  candidatId: string;
  /** Absent : un point d'intercontrat, avec le consultant seulement. */
  missionId: string | null;
  contacts: OptionChoix[];
}) {
  const [cle, setCle] = useState(0);
  return <FormulairePointSuiviInterne key={cle} candidatId={candidatId} missionId={missionId} contacts={contacts} recommencer={() => setCle((n) => n + 1)} />;
}

function FormulairePointSuiviInterne({
  candidatId,
  missionId,
  contacts,
  recommencer,
}: {
  candidatId: string;
  missionId: string | null;
  contacts: OptionChoix[];
  recommencer: () => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [avecQui, setAvecQui] = useState("CONSULTANT");
  const [resultat, agir] = useActionState(enregistrerPoint, null);
  const echec = resultat && !resultat.succes ? resultat : null;
  const erreurs = (champ: string) => echec?.erreurs?.[champ];

  if (resultat?.succes) {
    const adresse = missionId
      ? `/qualite/reclamations/nouvelle?mission=${missionId}`
      : `/qualite/reclamations/nouvelle?candidat=${candidatId}`;
    return <Confirmation resultat={resultat} adresseReclamation={adresse} recommencer={recommencer} />;
  }
  if (!ouvert) {
    return (
      <div className="px-5 py-3">
        <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setOuvert(true)}>
          <Plus className="size-4" />
          {missionId ? "Saisir un point de suivi" : "Saisir un point hors mission"}
        </Bouton>
      </div>
    );
  }

  return (
    <form action={agir} className="space-y-4 border-t border-bordure px-5 py-4">
      <input type="hidden" name="candidatId" value={candidatId} />
      {missionId ? <input type="hidden" name="missionId" value={missionId} /> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        {missionId ? (
          <ChampFormulaire id="avecQui" libelle="Avec qui" obligatoire>
            <ListeChoix id="avecQui" name="avecQui" options={AVEC_QUI_POINT_SUIVI} valeur={avecQui} surChangement={setAvecQui} />
          </ChampFormulaire>
        ) : (
          <input type="hidden" name="avecQui" value="CONSULTANT" />
        )}
        <ChampFormulaire id="faitLe" libelle="Date du point" obligatoire erreurs={erreurs("faitLe")}>
          <Champ id="faitLe" name="faitLe" type="date" max={aujourdhui()} defaultValue={aujourdhui()} required />
        </ChampFormulaire>
        <ChampFormulaire id="signal" libelle="Comment ça se passe" obligatoire>
          <ListeChoix id="signal" name="signal" options={SIGNAUX_POINT_SUIVI} valeurInitiale="BON" />
        </ChampFormulaire>
      </div>
      {missionId && avecQui === "CLIENT" ? (
        <ChampFormulaire id="contactId" libelle="Interlocuteur chez le client">
          <ListeChoix id="contactId" name="contactId" options={contacts} libelleVide="Non précisé" messageVide="Aucun contact sur ce compte." />
        </ChampFormulaire>
      ) : null}
      {missionId ? (
        <ChampFormulaire
          id="compteRenduMission"
          libelle="Compte rendu — la mission"
          aide={`Ce qui touche au client et à la mission : il reste visible de qui voit la mission. ${RAPPEL_SENSIBLE}`}
          erreurs={erreurs("compteRenduMission")}
        >
          <ZoneTexte id="compteRenduMission" name="compteRenduMission" rows={3} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} />
        </ChampFormulaire>
      ) : null}
      {avecQui === "CONSULTANT" ? (
        <ChampFormulaire
          id="compteRenduPersonne"
          libelle="Compte rendu — le consultant"
          aide={`Son intégration, sa charge, ses souhaits : il suit la personne de mission en mission, sans jamais nommer le client. ${RAPPEL_SENSIBLE}`}
          erreurs={erreurs("compteRenduPersonne")}
        >
          <ZoneTexte id="compteRenduPersonne" name="compteRenduPersonne" rows={3} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} />
        </ChampFormulaire>
      ) : null}
      {echec ? (
        <p role="alert" className="text-sm text-danger">
          {echec.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <BoutonEnvoi libelle="Enregistrer le point" />
        <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
          Annuler
        </Bouton>
      </div>
    </form>
  );
}

export function FormulaireEnquete({ missionId, contacts, motifPropose }: { missionId: string; contacts: OptionChoix[]; motifPropose: string }) {
  const [cle, setCle] = useState(0);
  return <FormulaireEnqueteInterne key={cle} missionId={missionId} contacts={contacts} motifPropose={motifPropose} recommencer={() => setCle((n) => n + 1)} />;
}

function FormulaireEnqueteInterne({
  missionId,
  contacts,
  motifPropose,
  recommencer,
}: {
  missionId: string;
  contacts: OptionChoix[];
  motifPropose: string;
  recommencer: () => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [resultat, agir] = useActionState(enregistrerReponse, null);
  const echec = resultat && !resultat.succes ? resultat : null;
  const erreurs = (champ: string) => echec?.erreurs?.[champ];

  if (resultat?.succes) {
    return <Confirmation resultat={resultat} adresseReclamation={`/qualite/reclamations/nouvelle?mission=${missionId}`} recommencer={recommencer} />;
  }
  if (!ouvert) {
    return (
      <div className="px-5 py-3">
        <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setOuvert(true)}>
          <Plus className="size-4" />
          Saisir la réponse du client
        </Bouton>
      </div>
    );
  }

  return (
    <form action={agir} className="space-y-4 border-t border-bordure px-5 py-4">
      <input type="hidden" name="missionId" value={missionId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <ChampFormulaire id="motif" libelle="Enquête" obligatoire>
          <ListeChoix id="motif" name="motif" options={MOTIFS_ENQUETE} valeurInitiale={motifPropose} />
        </ChampFormulaire>
        <ChampFormulaire id="note" libelle="Note du client" obligatoire erreurs={erreurs("note")}>
          <ListeChoix id="note" name="note" options={NOTES} valeurInitiale="4" />
        </ChampFormulaire>
        <ChampFormulaire id="moyen" libelle="Réponse recueillie" obligatoire>
          <ListeChoix id="moyen" name="moyen" options={MOYENS_RECUEIL_ENQUETE} valeurInitiale="EMAIL" />
        </ChampFormulaire>
        <ChampFormulaire id="reponduLe" libelle="Date de la réponse" obligatoire erreurs={erreurs("reponduLe")}>
          <Champ id="reponduLe" name="reponduLe" type="date" max={aujourdhui()} defaultValue={aujourdhui()} required />
        </ChampFormulaire>
      </div>
      <ChampFormulaire id="contactEnquete" libelle="Qui a répondu">
        <ListeChoix id="contactEnquete" name="contactId" options={contacts} libelleVide="Non précisé" messageVide="Aucun contact sur ce compte." />
      </ChampFormulaire>
      <ChampFormulaire id="commentaire" libelle="Commentaire du client" aide={`Ses mots, si possible. ${RAPPEL_SENSIBLE}`}>
        <ZoneTexte id="commentaire" name="commentaire" rows={3} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} />
      </ChampFormulaire>
      {echec ? (
        <p role="alert" className="text-sm text-danger">
          {echec.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <BoutonEnvoi libelle="Enregistrer la réponse" />
        <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
          Annuler
        </Bouton>
      </div>
    </form>
  );
}
