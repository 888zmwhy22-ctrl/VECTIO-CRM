"use client";

/**
 * =============================================================================
 *  Les références d'un candidat (21/12/2026)
 * =============================================================================
 *  Une fiche LÉGÈRE par référence : nom, relation, coordonnées, statut, note.
 *  Le même composant sert la carte de la fiche candidat et la séance
 *  « Prendre les références » : un numéro qui s'appelle d'un clic, l'appel
 *  consigné en un geste (statut + note), et, à la PRISE, la suggestion — jamais
 *  imposée — d'en faire un contact.
 *
 *  Chaque geste appelle un service qui revérifie tout (règle 15) : accord du
 *  candidat, opposition au démarchage, droit sur la fiche, « voir comme ».
 * =============================================================================
 */

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, Phone, Plus, UserPlus } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Badge } from "@/components/ui/badge";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ACCORDS_REFERENCE, STATUTS_REFERENCE, lireReferentiel } from "@/lib/referentiels";
import { formaterDate } from "@/lib/utils";
import {
  ajouterReference,
  archiverLaReference,
  changerAccordDeLaReference,
  chercherContactsDeReference,
  consignerAppelDeReference,
  creerContactDeLaReference,
  lierLaReference,
  modifierReference,
} from "@/app/candidats/[id]/actions-references";
import type { ResultatAction } from "@/lib/validations";
import type { ReferenceAffichee } from "@/lib/services/references-candidat";

export function CarteReferences({
  candidatId,
  references,
  modifiable,
}: {
  candidatId: string;
  references: ReferenceAffichee[];
  modifiable: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <Carte id="references" data-references-candidat={references.length}>
      <EnTeteCarte
        titre="Références"
        sousTitre={references.length > 0 ? `${references.length} référence${references.length > 1 ? "s" : ""}` : "Aucune référence saisie"}
        action={
          !modifiable || ouvert ? undefined : (
            <button
              type="button"
              onClick={() => setOuvert(true)}
              className="flex items-center gap-1 text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
              data-ajouter-reference=""
            >
              <Plus className="size-3" />
              Ajouter une référence
            </button>
          )
        }
      />
      {ouvert ? <AjoutReference candidatId={candidatId} onTermine={() => setOuvert(false)} /> : null}
      {references.length === 0 && !ouvert ? (
        <p className="p-5 text-sm text-texte-faible">
          Les personnes que le candidat donne en référence : on les appelle avec son accord, jamais une personne opposée au démarchage.
        </p>
      ) : (
        <ul className="divide-y divide-bordure">
          {references.map((reference) => (
            <LigneReference key={reference.id} reference={reference} modifiable={modifiable} />
          ))}
        </ul>
      )}
    </Carte>
  );
}

function BoutonEnvoi({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" taille="sm" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}

function ChampsReference({ prefixe, erreurs, valeurs }: { prefixe: string; erreurs?: Record<string, string[] | undefined>; valeurs?: Record<string, string | undefined> }) {
  return (
    <>
      <ChampFormulaire id={`${prefixe}-nom`} libelle="Nom" obligatoire erreurs={erreurs?.nom}>
        <Champ id={`${prefixe}-nom`} name="nom" defaultValue={valeurs?.nom} required placeholder="Claire Martin" />
      </ChampFormulaire>
      <ChampFormulaire id={`${prefixe}-relation`} libelle="Relation au candidat" erreurs={erreurs?.relation}>
        <Champ id={`${prefixe}-relation`} name="relation" defaultValue={valeurs?.relation} placeholder="Ancienne manager chez Méridien" />
      </ChampFormulaire>
      <ChampFormulaire id={`${prefixe}-telephone`} libelle="Téléphone" erreurs={erreurs?.telephone}>
        <Champ id={`${prefixe}-telephone`} name="telephone" type="tel" defaultValue={valeurs?.telephone} />
      </ChampFormulaire>
      <ChampFormulaire id={`${prefixe}-email`} libelle="Email" erreurs={erreurs?.email}>
        <Champ id={`${prefixe}-email`} name="email" type="email" defaultValue={valeurs?.email} />
      </ChampFormulaire>
    </>
  );
}

function AjoutReference({ candidatId, onTermine }: { candidatId: string; onTermine: () => void }) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(ajouterReference.bind(null, candidatId), null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const saisie = etat?.succes === false ? etat.valeurs : undefined;

  useEffect(() => {
    if (etat?.succes) router.refresh();
  }, [etat, router]);

  return (
    <form key={etat?.succes ? etat.id : "saisie"} action={envoyer} className="border-b border-bordure bg-surface-basse" data-formulaire-reference="">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-x-4 gap-y-3 p-5 sm:grid-cols-2">
        <ChampsReference prefixe="ref" erreurs={erreurs} valeurs={saisie} />
        <ChampFormulaire id="ref-accord" libelle="Le candidat accepte qu'on l'appelle" erreurs={erreurs?.accordReference}>
          <ListeChoix id="ref-accord" name="accordReference" options={ACCORDS_REFERENCE} valeurInitiale={saisie?.accordReference ?? "A_DEMANDER"} />
        </ChampFormulaire>
      </div>
      <div className="flex justify-end gap-2 px-5 pb-4">
        <button type="button" onClick={onTermine} className="text-xs text-texte-doux hover:text-texte">
          Fermer
        </button>
        <BoutonEnvoi libelle="Ajouter la référence" />
      </div>
    </form>
  );
}

function CorrectionReference({ reference, onTermine }: { reference: ReferenceAffichee; onTermine: () => void }) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(modifierReference.bind(null, reference.candidatId, reference.id), null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  useEffect(() => {
    if (etat?.succes) {
      router.refresh();
      onTermine();
    }
  }, [etat, router, onTermine]);

  return (
    <form action={envoyer} className="rounded-lg border border-bordure bg-surface-basse">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-x-4 gap-y-3 p-4 sm:grid-cols-2">
        <ChampsReference
          prefixe={`ref-${reference.id}`}
          erreurs={erreurs}
          valeurs={{
            nom: reference.nom,
            relation: reference.relation ?? undefined,
            telephone: reference.telephone ?? undefined,
            email: reference.email ?? undefined,
          }}
        />
      </div>
      <div className="flex justify-end gap-2 px-4 pb-3">
        <button type="button" onClick={onTermine} className="text-xs text-texte-doux hover:text-texte">
          Annuler
        </button>
        <BoutonEnvoi libelle="Enregistrer" />
      </div>
    </form>
  );
}

/** Une référence : de quoi l'appeler, consigner l'appel, et la convertir en contact. */
export function LigneReference({
  reference,
  modifiable,
  candidat,
}: {
  reference: ReferenceAffichee;
  modifiable: boolean;
  /** Dans la séance, le nom du candidat (lien vers sa fiche). */
  candidat?: string;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [suggestion, setSuggestion] = useState(false);
  const [enCorrection, setEnCorrection] = useState(false);
  const statut = lireReferentiel(STATUTS_REFERENCE, reference.statut);
  const accord = lireReferentiel(ACCORDS_REFERENCE, reference.accordReference);
  const accordDonne = reference.accordReference === "OUI";

  function lancer(geste: () => Promise<ResultatAction>) {
    setMessage(null);
    demarrer(async () => {
      const reponse = await geste();
      if (!reponse.succes) setMessage(reponse.message);
      router.refresh();
    });
  }

  function consigner(nouveau: string) {
    setMessage(null);
    demarrer(async () => {
      const reponse = await consignerAppelDeReference(reference.candidatId, reference.id, nouveau, note);
      if (!reponse.succes) {
        setMessage(reponse.message);
        return;
      }
      setNote("");
      setSuggestion(reponse.suggererContact);
      router.refresh();
    });
  }

  return (
    <li className="space-y-2 px-5 py-3 text-sm" data-reference={reference.id} data-statut-reference={reference.statut}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-semibold text-texte">{reference.nom}</span>
        {reference.relation ? <span className="text-texte-doux">{reference.relation}</span> : null}
        {candidat ? (
          <span className="text-xs text-texte-doux">
            pour{" "}
            <Link href={`/candidats/${reference.candidatId}#references`} className="text-marque-texte hover:underline">
              {candidat}
            </Link>
          </span>
        ) : null}
        <Badge ton={statut.ton} petit>
          {statut.libelle}
        </Badge>
        <Badge ton={accord.ton} petit title="Accord du candidat pour qu'on appelle cette référence">
          {accordDonne ? "Accord donné" : `Accord : ${accord.libelle.toLowerCase()}`}
        </Badge>
        {enCours ? <Loader2 aria-hidden className="size-3.5 animate-spin text-texte-doux" /> : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-texte-doux">
        {reference.telephone ? (
          <a href={`tel:${reference.telephone}`} className="flex items-center gap-1 text-marque-texte hover:underline" data-appeler-reference="">
            <Phone aria-hidden className="size-3.5" />
            {reference.telephone}
          </a>
        ) : (
          <span>Pas de numéro</span>
        )}
        {reference.email ? <a href={`mailto:${reference.email}`} className="hover:text-marque-texte">{reference.email}</a> : null}
        {reference.prisLe ? (
          <span className="text-xs">
            Prise le {formaterDate(reference.prisLe)}
            {reference.prisPar ? ` par ${reference.prisPar}` : ""}
          </span>
        ) : null}
        {reference.contact ? (
          <Link href={`/contacts/${reference.contact.id}`} className="text-xs text-marque-texte hover:underline">
            Contact : {reference.contact.nom}
          </Link>
        ) : null}
      </div>

      {reference.note ? <p className="whitespace-pre-line text-texte-doux">{reference.note}</p> : null}

      {modifiable && enCorrection ? <CorrectionReference reference={reference} onTermine={() => setEnCorrection(false)} /> : null}

      {modifiable && !enCorrection ? (
        <div className="space-y-2">
          {!accordDonne ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-texte-doux">Sans l&apos;accord du candidat, on n&apos;appelle pas.</span>
              <button
                type="button"
                disabled={enCours}
                onClick={() => lancer(() => changerAccordDeLaReference(reference.candidatId, reference.id, "OUI"))}
                className="text-marque-texte hover:underline"
                data-accord-reference=""
              >
                Le candidat a donné son accord
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2" data-consigner-reference="">
              <Champ
                aria-label="Note de l'appel"
                placeholder="Ce qu'a dit la référence (facultatif)"
                value={note}
                onChange={(evenement) => setNote(evenement.target.value)}
                className="min-w-56 flex-1"
              />
              <Bouton taille="sm" variante="principal" disabled={enCours} onClick={() => consigner("PRISE")} data-statut-cible="PRISE">
                Prise
              </Bouton>
              <Bouton taille="sm" disabled={enCours} onClick={() => consigner("PAS_DE_REPONSE")} data-statut-cible="PAS_DE_REPONSE">
                Pas de réponse
              </Bouton>
              <Bouton taille="sm" disabled={enCours} onClick={() => consigner("A_RELANCER")} data-statut-cible="A_RELANCER">
                À relancer
              </Bouton>
            </div>
          )}

          {!reference.contact ? (
            <ConversionEnContact reference={reference} misEnAvant={suggestion} enCours={enCours} lancer={lancer} />
          ) : null}

          <div className="flex flex-wrap gap-3 text-xs">
            <button type="button" onClick={() => setEnCorrection(true)} className="text-texte-doux hover:text-texte">
              Modifier
            </button>
            <button
              type="button"
              disabled={enCours}
              onClick={() => lancer(() => archiverLaReference(reference.candidatId, reference.id))}
              className="text-texte-doux hover:text-danger"
            >
              Retirer
            </button>
          </div>
        </div>
      ) : null}

      {message ? (
        <p role="alert" className="text-xs text-danger">
          {message}
        </p>
      ) : null}
    </li>
  );
}

/**
 * « Créer un contact » ou « Lier à un contact existant » : toujours offert,
 * MIS EN AVANT juste après la prise. Jamais d'office.
 */
function ConversionEnContact({
  reference,
  misEnAvant,
  enCours,
  lancer,
}: {
  reference: ReferenceAffichee;
  misEnAvant: boolean;
  enCours: boolean;
  lancer: (geste: () => Promise<ResultatAction>) => void;
}) {
  const [recherche, setRecherche] = useState("");
  const [liaison, setLiaison] = useState(false);
  const [resultats, setResultats] = useState<{ id: string; nom: string; compte: string | null }[]>([]);
  const [, demarrer] = useTransition();

  useEffect(() => {
    if (!liaison || recherche.trim().length < 2) return;
    let actif = true;
    demarrer(async () => {
      const trouves = await chercherContactsDeReference(recherche);
      if (actif) setResultats(trouves);
    });
    return () => {
      actif = false;
    };
  }, [recherche, liaison]);

  return (
    <div
      className={misEnAvant ? "space-y-2 rounded-lg border border-marque bg-marque-doux p-3 text-xs" : "space-y-2 text-xs"}
      data-suggestion-contact={misEnAvant ? "" : undefined}
    >
      {misEnAvant ? <p className="font-medium text-texte">Référence prise : en faire un contact ?</p> : null}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={enCours}
          onClick={() => lancer(() => creerContactDeLaReference(reference.candidatId, reference.id))}
          className="flex items-center gap-1 text-marque-texte hover:underline"
          data-creer-contact-reference=""
        >
          <UserPlus aria-hidden className="size-3.5" />
          Créer un contact
        </button>
        <button type="button" onClick={() => setLiaison((valeur) => !valeur)} className="text-marque-texte hover:underline">
          Lier à un contact existant
        </button>
      </div>
      {liaison ? (
        <div className="space-y-1">
          <Champ
            aria-label="Chercher un contact"
            placeholder="Nom ou email du contact"
            value={recherche}
            onChange={(evenement) => setRecherche(evenement.target.value)}
          />
          {recherche.trim().length >= 2 && resultats.length === 0 ? <p className="text-texte-doux">Aucun contact trouvé.</p> : null}
          <ul className="space-y-1">
            {resultats.map((contact) => (
              <li key={contact.id}>
                <button
                  type="button"
                  disabled={enCours}
                  onClick={() => lancer(() => lierLaReference(reference.candidatId, reference.id, contact.id))}
                  className="text-left text-marque-texte hover:underline"
                >
                  {contact.nom}
                  {contact.compte ? <span className="text-texte-doux"> · {contact.compte}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
