/**
 * =============================================================================
 *  L'onglet « Cartographie » d'un compte (lot « Intelligence de compte »)
 * =============================================================================
 *  Groupe → entités et filiales → directions → personnes ; nos gens qui y
 *  sont passés ; les références possibles ; les trous de la carte. Tout vient
 *  de `lireCartographie`, qui a déjà décidé de ce que la personne peut voir :
 *  cet écran affiche, il ne filtre ni ne calcule rien.
 * =============================================================================
 */

import Link from "next/link";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import {
  ACCORDS_REFERENCE,
  FAMILLES_DIRECTION,
  NIVEAUX_RELATION,
  ROLES_INFLUENCE,
  libelle,
  lireReferentiel,
} from "@/lib/referentiels";
import { formaterDate, formaterNombre } from "@/lib/utils";
import type { Cartographie, PersonneDeLaCarte } from "@/lib/services/intelligence-compte";
import { InfluenceContact } from "@/app/comptes/[id]/influence-contact";

/** « 2021-04 » → « 04/2021 ». */
function mois(valeur: string | null): string | null {
  if (!valeur) return null;
  const [annee, numero] = valeur.split("-");
  return `${numero}/${annee}`;
}

function nomFamille(famille: string | null): string {
  return famille ? libelle(FAMILLES_DIRECTION, famille) : "Direction non précisée";
}

export function CartographieCompte({
  carte,
  peutModifier,
  enTete,
}: {
  carte: Cartographie;
  /** Le droit de régler rôle, direction et confiance — le service revérifie. */
  peutModifier: boolean;
  /** Le score et la prochaine personne (IC4), posés au-dessus de la carte. */
  enTete?: React.ReactNode;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        {enTete}
        <Carte>
          <EnTeteCarte
            titre="Carte du compte"
            sousTitre={
              carte.contactsHorsPerimetre > 0
                ? `${formaterNombre(carte.contactsHorsPerimetre)} interlocuteur(s) suivi(s) par une autre équipe, non affiché(s)`
                : "Groupe, entités, directions et personnes"
            }
          />
          {carte.meres.length > 0 ? (
            <p className="border-b border-bordure px-5 py-3 text-xs text-texte-doux">
              Dans le groupe :{" "}
              {[...carte.meres].reverse().map((mere, index) => (
                <span key={mere.id}>
                  {index > 0 ? " › " : ""}
                  {mere.visible ? (
                    <Link href={`/comptes/${mere.id}?onglet=cartographie`} className="text-marque-texte hover:text-marque-texte-fort">
                      {mere.nom}
                    </Link>
                  ) : (
                    "un compte d'une autre société"
                  )}
                </span>
              ))}
              {" › "}
              <span className="font-semibold text-texte">{carte.compte.nom}</span>
            </p>
          ) : null}
          <div className="divide-y divide-bordure">
            {carte.comptes.map((compte) => (
              <section key={compte.id} className="px-5 py-4" style={{ paddingLeft: compte.courant ? undefined : "2.5rem" }}>
                <h3 className="text-sm font-semibold">
                  {compte.courant ? (
                    compte.nom
                  ) : (
                    <Link href={`/comptes/${compte.id}?onglet=cartographie`} className="text-marque-texte hover:text-marque-texte-fort">
                      {compte.nom}
                    </Link>
                  )}
                  {compte.courant ? null : <span className="ml-2 text-xs font-normal text-texte-faible"> filiale</span>}
                </h3>
                {compte.directions.length === 0 ? (
                  <p className="mt-1 text-xs text-texte-faible">Aucun interlocuteur connu ici.</p>
                ) : (
                  <div className="mt-2 space-y-3">
                    {compte.directions.map((direction) => (
                      <div key={direction.famille ?? "aucune"}>
                        <p className="text-xs font-semibold tracking-wide text-texte-doux uppercase">
                          {nomFamille(direction.famille)}
                        </p>
                        <ul className="mt-1 space-y-2">
                          {direction.personnes.map((personne) => (
                            <LignePersonne key={personne.id} personne={personne} peutModifier={peutModifier} />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
          {carte.filialesAilleurs > 0 ? (
            <p className="border-t border-bordure px-5 py-3 text-xs text-texte-faible">
              {formaterNombre(carte.filialesAilleurs)} filiale(s) ouverte(s) dans une autre société.
            </p>
          ) : null}
        </Carte>
      </div>

      <div className="space-y-6">
        <TrousDeLaCarte carte={carte} />
        <NosGens carte={carte} />
        <References carte={carte} />
      </div>
    </div>
  );
}

function LignePersonne({ personne, peutModifier }: { personne: PersonneDeLaCarte; peutModifier: boolean }) {
  const niveau = lireReferentiel(NIVEAUX_RELATION, personne.niveau);
  const role = personne.roleInfluence ? lireReferentiel(ROLES_INFLUENCE, personne.roleInfluence) : null;
  return (
    <li className="rounded-md border border-bordure p-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/contacts/${personne.id}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
          {personne.nom}
        </Link>
        {role ? <Badge ton={role.ton} petit>{role.libelle}</Badge> : null}
        <Badge ton={niveau.ton} petit>{niveau.libelle}</Badge>
        {personne.optOut ? <Badge ton="danger" petit>Opposé au démarchage</Badge> : null}
        {personne.citeParUnCandidat ? <Badge ton="neutre" petit>Cité par un candidat</Badge> : null}
      </div>
      <p className="mt-0.5 text-xs text-texte-doux">
        {[personne.poste, personne.departement].filter(Boolean).join(" · ") || "Fonction non renseignée"}
        {" · "}
        {personne.derniereInteraction
          ? `dernière interaction le ${formaterDate(personne.derniereInteraction)}`
          : "aucune interaction"}
        {/* Une famille DÉDUITE du poste se dit : un clic la confirme. */}
        {personne.familleDeduite && personne.familleDirection
          ? ` · direction déduite du poste ou du service : ${nomFamille(personne.familleDirection)}`
          : ""}
      </p>
      {peutModifier ? (
        <div className="mt-2">
          <InfluenceContact
            contactId={personne.id}
            roleInfluence={personne.roleInfluence}
            familleDirection={personne.familleDeclaree}
            relationDeclaree={personne.relationDeclaree}
          />
        </div>
      ) : null}
    </li>
  );
}

function TrousDeLaCarte({ carte }: { carte: Cartographie }) {
  return (
    <Carte>
      <EnTeteCarte
        titre="Trous de la carte"
        sousTitre={
          carte.directionsAttendues.length === 0
            ? "Aucune direction attendue n'est réglée"
            : `Sur ${carte.directionsAttendues.length} direction(s) attendue(s)`
        }
      />
      {carte.trous.length === 0 ? (
        <p className="p-5 text-sm text-texte-doux">Chaque direction attendue a son décideur identifié.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {carte.trous.map((trou) => (
            <li key={`${trou.famille ?? "tout"}-${trou.nature}`} className="px-5 py-3 text-sm">
              {trou.famille === null
                ? "Aucun décideur identifié sur ce compte"
                : trou.nature === "PERSONNE"
                  ? `${nomFamille(trou.famille)} : personne de connu`
                  : `${nomFamille(trou.famille)} : décideur à identifier`}
              {trou.couverteAilleurs ? (
                <p className="text-xs text-texte-faible">
                  Des interlocuteurs y sont suivis par une autre équipe : demandez-leur avant de chercher.
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Carte>
  );
}

function NosGens({ carte }: { carte: Cartographie }) {
  const rien = carte.consultants.length === 0 && carte.anciens.length === 0;
  return (
    <Carte>
      <EnTeteCarte titre="Nos gens chez ce client" sousTitre="Consultants en mission ou passés, candidats qui y ont travaillé" />
      {rien && carte.personnesHorsPerimetre === 0 ? (
        <p className="p-5 text-sm text-texte-doux">Personne de chez nous n&apos;y est encore passé.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {carte.consultants.map((consultant) => (
            <li key={consultant.missionId} className="px-5 py-3 text-sm">
              <Link href={`/candidats/${consultant.candidatId}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                {consultant.nom}
              </Link>
              <Badge ton={consultant.enCours ? "succes" : "neutre"} petit className="ml-2">
                {consultant.enCours ? "En mission" : "Mission passée"}
              </Badge>
              <p className="text-xs text-texte-doux">
                {[
                  consultant.compte,
                  `${consultant.debut ? formaterDate(consultant.debut) : "?"} → ${consultant.fin ? formaterDate(consultant.fin) : "en cours"}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </li>
          ))}
          {carte.anciens.map((ancien, index) => (
            <li key={`${ancien.candidatId}-${index}`} className="px-5 py-3 text-sm">
              <Link href={`/candidats/${ancien.candidatId}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                {ancien.nom}
              </Link>
              <Badge ton="info" petit className="ml-2">
                {ancien.consultant ? "Consultant, y a travaillé avant" : "Y a travaillé"}
              </Badge>
              <p className="text-xs text-texte-doux">
                {[
                  ancien.entite ?? ancien.compte,
                  ancien.direction,
                  ancien.role,
                  ancien.debut || ancien.fin ? `${mois(ancien.debut) ?? "?"} → ${mois(ancien.fin) ?? "aujourd'hui"}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </li>
          ))}
          {carte.personnesHorsPerimetre > 0 ? (
            <li className="px-5 py-3 text-xs text-texte-faible">
              {formaterNombre(carte.personnesHorsPerimetre)} autre(s) personne(s), hors de votre périmètre.
            </li>
          ) : null}
        </ul>
      )}
    </Carte>
  );
}

function References({ carte }: { carte: Cartographie }) {
  return (
    <Carte>
      <EnTeteCarte titre="Références possibles" sousTitre="Anciens managers cités par nos candidats" />
      {carte.references.length === 0 ? (
        <p className="p-5 text-sm text-texte-doux">Aucun interlocuteur cité pour l&apos;instant.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {carte.references.map((reference) => {
            const accord = lireReferentiel(ACCORDS_REFERENCE, reference.accordReference);
            return (
              <li key={reference.experienceId} className="space-y-1 px-5 py-3 text-sm">
                <p>
                  {reference.contactId ? (
                    <Link href={`/contacts/${reference.contactId}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                      {reference.interlocuteur}
                    </Link>
                  ) : (
                    <span className="font-semibold">{reference.interlocuteur ?? "Interlocuteur suivi par une autre équipe"}</span>
                  )}
                  {reference.fonction ? <span className="text-texte-doux"> · {reference.fonction}</span> : null}
                </p>
                <p className="text-xs text-texte-doux">
                  Cité par{" "}
                  <Link href={`/candidats/${reference.candidatId}`} className="text-marque-texte hover:text-marque-texte-fort">
                    {reference.citePar}
                  </Link>{" "}
                  le {formaterDate(reference.citeLe)}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge ton={accord.ton} petit>{accord.libelle}</Badge>
                  {reference.accordReferenceLe ? <span className="text-texte-faible">le {formaterDate(reference.accordReferenceLe)}</span> : null}
                  {reference.optOut ? <Badge ton="danger" petit>Opposé au démarchage</Badge> : null}
                </p>
                {/* SANS L'ACCORD DU CANDIDAT, AUCUNE PRISE DE RÉFÉRENCE n'est
                    proposée : on renvoie vers sa fiche pour le lui demander. */}
                {reference.proposable ? (
                  <Link href={`/candidats/${reference.candidatId}`} className="text-xs font-semibold text-marque-texte hover:text-marque-texte-fort">
                    Prendre la référence depuis la fiche du candidat
                  </Link>
                ) : reference.accordReference === "A_DEMANDER" ? (
                  <p className="text-xs text-texte-faible">Accord à demander au candidat avant tout contact.</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Carte>
  );
}
