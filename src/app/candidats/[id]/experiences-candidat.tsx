"use client";

/**
 * =============================================================================
 *  Le parcours passé d'un candidat (lot « Intelligence de compte »)
 * =============================================================================
 *  Une ligne par expérience : où, quelle entité et quelle direction, quand,
 *  quel rôle, et l'interlocuteur cité. SAISIE RAPIDE : seule l'entreprise
 *  est obligatoire, aucun texte libre n'est exigé.
 *
 *  Chaque geste appelle un service, qui revérifie tout (règle 15) :
 *  rattacher à un compte proposé, créer le compte prospect (jamais d'office),
 *  rattacher l'interlocuteur à un contact ou l'en créer un, noter l'accord du
 *  candidat, consigner une prise de référence — proposée SEULEMENT avec son
 *  accord.
 * =============================================================================
 */

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, Plus } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Badge } from "@/components/ui/badge";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ACCORDS_REFERENCE, FAMILLES_DIRECTION, lireReferentiel } from "@/lib/referentiels";
import { formaterDate } from "@/lib/utils";
import {
  ajouterExperience,
  archiverExperience,
  changerAccordReference,
  consignerPriseDeReference,
  creerCompteDepuisExperience,
  creerContactCite,
  rattacherExperience,
  rattacherInterlocuteur,
} from "@/app/candidats/[id]/actions-experiences";
import type { ResultatAction } from "@/lib/validations";
import type { ExperienceAffichee } from "@/lib/services/experiences";

/** « 2021-04 » → « 04/2021 ». */
function mois(valeur: string | null): string | null {
  if (!valeur) return null;
  const [annee, numero] = valeur.split("-");
  return `${numero}/${annee}`;
}

function periode(debut: string | null, fin: string | null): string | null {
  if (!debut && !fin) return null;
  return `${mois(debut) ?? "?"} → ${mois(fin) ?? "aujourd'hui"}`;
}

export function ExperiencesCandidat({
  candidatId,
  experiences,
  lectureSeule,
}: {
  candidatId: string;
  experiences: ExperienceAffichee[];
  lectureSeule: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <Carte>
      <EnTeteCarte
        titre="Expériences"
        sousTitre={
          experiences.length > 0
            ? `${experiences.length} expérience${experiences.length > 1 ? "s" : ""}`
            : "Aucune expérience saisie"
        }
        action={
          lectureSeule || ouvert ? undefined : (
            <button
              type="button"
              onClick={() => setOuvert(true)}
              className="flex items-center gap-1 text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
            >
              <Plus className="size-3" />
              Ajouter une expérience
            </button>
          )
        }
      />
      {ouvert ? <AjoutExperience candidatId={candidatId} onTermine={() => setOuvert(false)} /> : null}
      {experiences.length === 0 && !ouvert ? (
        <p className="p-5 text-sm text-texte-faible">
          Où il a travaillé, dans quelle direction, avec qui : c&apos;est ce qui cartographie nos comptes.
        </p>
      ) : (
        <ul className="divide-y divide-bordure">
          {experiences.map((experience) => (
            <LigneExperience
              key={experience.id}
              candidatId={candidatId}
              experience={experience}
              lectureSeule={lectureSeule}
            />
          ))}
        </ul>
      )}
    </Carte>
  );
}

/**
 * Le formulaire d'ajout, SEUL : la fiche candidat l'ouvre depuis sa carte, le
 * formulaire d'entretien l'affiche sous l'EC — pendant l'entretien, c'est là
 * que le candidat raconte son parcours.
 */
export function AjoutExperience({ candidatId, onTermine }: { candidatId: string; onTermine?: () => void }) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(ajouterExperience.bind(null, candidatId), null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const saisie = etat?.succes === false ? etat.valeurs : undefined;

  useEffect(() => {
    if (etat?.succes) router.refresh();
  }, [etat, router]);

  // UN FORMULAIRE NEUF APRÈS CHAQUE AJOUT : un parcours compte souvent
  // plusieurs expériences, et les listes à choix gardent sinon la précédente.
  // La clé suit l'identifiant de la dernière expérience créée.
  const cle = etat?.succes ? etat.id : "saisie";

  return (
    <form key={cle} action={envoyer} className="border-b border-bordure bg-surface-basse">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-x-4 gap-y-3 p-5 sm:grid-cols-2">
        <ChampFormulaire id="exp-entreprise" libelle="Entreprise" obligatoire erreurs={erreurs?.entreprise}>
          <Champ id="exp-entreprise" name="entreprise" defaultValue={saisie?.entreprise} required placeholder="Groupe Méridien" />
        </ChampFormulaire>
        <ChampFormulaire id="exp-entite" libelle="Entité ou filiale" erreurs={erreurs?.entiteCitee}>
          <Champ id="exp-entite" name="entiteCitee" defaultValue={saisie?.entiteCitee} placeholder="Méridien Tech" />
        </ChampFormulaire>
        <ChampFormulaire id="exp-direction" libelle="Direction ou service" erreurs={erreurs?.direction}>
          <Champ id="exp-direction" name="direction" defaultValue={saisie?.direction} placeholder="DSI Groupe" />
        </ChampFormulaire>
        <ChampFormulaire id="exp-famille" libelle="Famille de direction" erreurs={erreurs?.familleDirection}>
          <ListeChoix
            id="exp-famille"
            name="familleDirection"
            options={FAMILLES_DIRECTION}
            valeurInitiale={saisie?.familleDirection ?? ""}
            libelleVide="Non précisée"
          />
        </ChampFormulaire>
        <ChampFormulaire id="exp-debut" libelle="Début" erreurs={erreurs?.debut}>
          <Champ id="exp-debut" name="debut" type="month" defaultValue={saisie?.debut} />
        </ChampFormulaire>
        <ChampFormulaire id="exp-fin" libelle="Fin (vide si en cours)" erreurs={erreurs?.fin}>
          <Champ id="exp-fin" name="fin" type="month" defaultValue={saisie?.fin} />
        </ChampFormulaire>
        <ChampFormulaire id="exp-role" libelle="Rôle" erreurs={erreurs?.role}>
          <Champ id="exp-role" name="role" defaultValue={saisie?.role} placeholder="Data engineer" />
        </ChampFormulaire>
        <ChampFormulaire id="exp-interlocuteur" libelle="Manager ou interlocuteur cité" erreurs={erreurs?.interlocuteurNom}>
          <Champ id="exp-interlocuteur" name="interlocuteurNom" defaultValue={saisie?.interlocuteurNom} placeholder="Claire Martin" />
        </ChampFormulaire>
        <ChampFormulaire id="exp-fonction" libelle="Sa fonction" erreurs={erreurs?.interlocuteurFonction}>
          <Champ id="exp-fonction" name="interlocuteurFonction" defaultValue={saisie?.interlocuteurFonction} placeholder="Directrice data" />
        </ChampFormulaire>
        <ChampFormulaire
          id="exp-accord"
          libelle="Accepte qu'on le contacte pour une référence"
          erreurs={erreurs?.accordReference}
        >
          <ListeChoix
            id="exp-accord"
            name="accordReference"
            options={ACCORDS_REFERENCE}
            valeurInitiale={saisie?.accordReference ?? "A_DEMANDER"}
          />
        </ChampFormulaire>
      </div>
      <div className="flex justify-end gap-2 px-5 pb-4">
        {onTermine ? (
          <button type="button" onClick={onTermine} className="text-xs text-texte-doux hover:text-texte">
            Fermer
          </button>
        ) : null}
        <BoutonEnvoi libelle="Ajouter l'expérience" />
      </div>
    </form>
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

/** Lance une action de ligne, puis rafraîchit ; garde le message d'un refus. */
function useGeste() {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  function lancer(geste: () => Promise<ResultatAction>) {
    setResultat(null);
    demarrer(async () => {
      const reponse = await geste();
      setResultat(reponse);
      router.refresh();
    });
  }
  return { enCours, resultat, lancer };
}

function LigneExperience({
  candidatId,
  experience,
  lectureSeule,
}: {
  candidatId: string;
  experience: ExperienceAffichee;
  lectureSeule: boolean;
}) {
  const { enCours, resultat, lancer } = useGeste();
  const echec = resultat?.succes === false ? resultat : null;
  const famille = experience.familleDirection ? lireReferentiel(FAMILLES_DIRECTION, experience.familleDirection).libelle : null;
  const accord = lireReferentiel(ACCORDS_REFERENCE, experience.accordReference);
  const quand = periode(experience.debut, experience.fin);

  return (
    <li className="space-y-2 px-5 py-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {experience.compte ? (
          <Link href={`/comptes/${experience.compte.id}?onglet=cartographie`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
            {experience.entreprise}
          </Link>
        ) : (
          <span className="font-semibold">{experience.entreprise}</span>
        )}
        {experience.entiteCitee ? <span className="text-texte-doux">· {experience.entiteCitee}</span> : null}
        {experience.direction || famille ? (
          <span className="text-texte-doux">· {[experience.direction, famille].filter(Boolean).join(" — ")}</span>
        ) : null}
        {enCours ? <Loader2 className="size-3.5 animate-spin text-marque-texte" /> : null}
      </div>
      <p className="text-xs text-texte-faible">
        {[quand, experience.role].filter(Boolean).join(" · ") || "Période et rôle non précisés"}
      </p>

      {/* Le compte : rattaché, ailleurs, proposé, ou à créer. */}
      {experience.compte ? (
        <p className="text-xs text-texte-doux">Compte : {experience.compte.nom}</p>
      ) : experience.compteAilleurs ? (
        <p className="text-xs text-texte-doux">Rattachée à un compte d&apos;une autre société.</p>
      ) : lectureSeule ? (
        <p className="text-xs text-texte-faible">Aucun compte rattaché.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {experience.propositions.map((proposition) => (
            <Bouton
              key={proposition.id}
              taille="sm"
              disabled={enCours}
              onClick={() => lancer(() => rattacherExperience(candidatId, experience.id, proposition.id))}
            >
              Rattacher à « {proposition.nom} »
            </Bouton>
          ))}
          <Bouton
            taille="sm"
            variante="fantome"
            disabled={enCours}
            onClick={() => lancer(() => creerCompteDepuisExperience(candidatId, experience.id, null))}
          >
            Créer le compte prospect
          </Bouton>
        </div>
      )}
      {/* La création d'un compte voisin demande « filiale ou distincte ». */}
      {echec?.ressemblances?.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-attention bg-attention-doux p-2 text-xs">
          <span>Un compte au nom voisin existe :</span>
          {echec.ressemblances.map((compte) => (
            <Bouton
              key={compte.id}
              taille="sm"
              onClick={() => lancer(() => creerCompteDepuisExperience(candidatId, experience.id, `FILIALE:${compte.id}`))}
            >
              Filiale de « {compte.nom} »
            </Bouton>
          ))}
          <Bouton
            taille="sm"
            variante="principal"
            onClick={() => lancer(() => creerCompteDepuisExperience(candidatId, experience.id, "DISTINCTE"))}
          >
            Entité distincte
          </Bouton>
        </div>
      ) : null}

      {/* L'interlocuteur cité : un tiers, rattaché ou créé par une personne. */}
      {experience.interlocuteurNom || experience.interlocuteurContact ? (
        <Interlocuteur candidatId={candidatId} experience={experience} lectureSeule={lectureSeule} lancer={lancer} enCours={enCours} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-texte-faible">Référence :</span>
        {lectureSeule ? (
          <Badge ton={accord.ton} petit>{accord.libelle}</Badge>
        ) : (
          <span className="w-56">
            <ListeChoix
              id={`accord-${experience.id}`}
              name="accordReference"
              options={ACCORDS_REFERENCE}
              valeur={experience.accordReference}
              surChangement={(valeur) => lancer(() => changerAccordReference(candidatId, experience.id, valeur))}
            />
          </span>
        )}
        {experience.accordReferenceLe ? (
          <span className="text-texte-faible">le {formaterDate(experience.accordReferenceLe)}</span>
        ) : null}
        {!lectureSeule ? (
          <button
            type="button"
            onClick={() => lancer(() => archiverExperience(candidatId, experience.id))}
            className="ml-auto text-texte-faible hover:text-danger"
          >
            Archiver
          </button>
        ) : null}
      </div>

      {echec && !echec.ressemblances?.length ? (
        <p role="alert" className="text-xs text-danger">{echec.message}</p>
      ) : null}
    </li>
  );
}

function Interlocuteur({
  candidatId,
  experience,
  lectureSeule,
  lancer,
  enCours,
}: {
  candidatId: string;
  experience: ExperienceAffichee;
  lectureSeule: boolean;
  lancer: (geste: () => Promise<ResultatAction>) => void;
  enCours: boolean;
}) {
  const [creation, setCreation] = useState(false);
  const morceaux = (experience.interlocuteurNom ?? "").trim().split(/\s+/);
  const [prenom, setPrenom] = useState(morceaux.length > 1 ? morceaux[0] : "");
  const [nom, setNom] = useState(morceaux.length > 1 ? morceaux.slice(1).join(" ") : morceaux[0] ?? "");

  const cite = [experience.interlocuteurNom, experience.interlocuteurFonction].filter(Boolean).join(", ");
  return (
    <div className="space-y-1.5 rounded-md bg-surface-basse p-2 text-xs">
      <p>
        <span className="text-texte-faible">Interlocuteur cité : </span>
        {experience.interlocuteurContact ? (
          <Link href={`/contacts/${experience.interlocuteurContact.id}`} className="text-marque-texte hover:text-marque-texte-fort">
            {experience.interlocuteurContact.nom}
          </Link>
        ) : (
          <span>{cite || "contact d'une autre équipe"}</span>
        )}
        {experience.interlocuteurContact?.optOut ? (
          <span className="ml-2 text-danger">opposé au démarchage</span>
        ) : null}
      </p>
      {lectureSeule || experience.interlocuteurContact || experience.interlocuteurAilleurs || !experience.compte ? null : (
        <div className="flex flex-wrap items-center gap-2">
          {experience.contactsDisponibles.length > 0 ? (
            <span className="w-64">
              <ListeChoix
                id={`contact-${experience.id}`}
                name="contactId"
                options={experience.contactsDisponibles.map((contact) => ({
                  valeur: contact.id,
                  libelle: contact.poste ? `${contact.nom} — ${contact.poste}` : contact.nom,
                }))}
                placeholder="C'est un contact connu…"
                surChangement={(valeur) => lancer(() => rattacherInterlocuteur(candidatId, experience.id, valeur))}
              />
            </span>
          ) : null}
          {creation ? (
            <span className="flex flex-wrap items-center gap-2">
              <Champ aria-label="Prénom" value={prenom} onChange={(e) => setPrenom(e.target.value)} placeholder="Prénom" className="w-32" />
              <Champ aria-label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom" className="w-32" />
              <Bouton
                taille="sm"
                variante="principal"
                disabled={enCours}
                onClick={() => lancer(() => creerContactCite(candidatId, experience.id, prenom, nom))}
              >
                Créer le contact
              </Bouton>
            </span>
          ) : (
            <Bouton taille="sm" variante="fantome" onClick={() => setCreation(true)}>
              En faire un contact du compte
            </Bouton>
          )}
        </div>
      )}
      {/* LA PRISE DE RÉFÉRENCE N'EST PROPOSÉE QU'AVEC L'ACCORD DU CANDIDAT. */}
      {!lectureSeule && experience.interlocuteurContact && experience.accordReference === "OUI" && !experience.interlocuteurContact.optOut ? (
        <Bouton
          taille="sm"
          disabled={enCours}
          onClick={() => lancer(() => consignerPriseDeReference(candidatId, experience.id))}
        >
          Consigner une prise de référence
        </Bouton>
      ) : null}
    </div>
  );
}
