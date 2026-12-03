/**
 * =============================================================================
 *  « Pour accrocher » — le panneau d'aide à l'appel (décisions du 02/12/2026)
 * =============================================================================
 *  À droite du mode appel, à la place de l'« Accroche suggérée ». Tout vient
 *  de `lireAideAppel`, qui a déjà appliqué périmètre et visibilité : ce
 *  composant affiche, il ne choisit rien. Une rubrique vide n'est pas
 *  rendue — sauf « Un acteur de votre secteur », qui dit alors quelle donnée
 *  manque (recette du 04/12/2026) ; l'opposition au démarchage passe TOUJOURS en premier, et seule
 *  quand le contact lui-même est opposé. Lecture seule : rien ici n'écrit.
 * =============================================================================
 */

import Link from "next/link";
import { Ban, History, Lightbulb, Radar, Star, Users } from "lucide-react";
import { Carte } from "@/components/ui/primitives";
import type { AideAppel } from "@/lib/services/aide-appel";
import { formaterDate } from "@/lib/utils";

const TITRE = "flex items-center gap-2 text-xs font-bold tracking-wider text-texte-doux uppercase";

function periode(debut: Date | null, fin: Date | null, enCours: boolean): string {
  const annee = (d: Date | null) => (d ? String(d.getFullYear()) : "?");
  if (enCours) return debut ? `depuis ${formaterDate(debut)}` : "en cours";
  return annee(debut) === annee(fin) ? annee(debut) : `${annee(debut)}–${annee(fin)}`;
}

export function PourAccrocher({ aide }: { aide: AideAppel }) {
  const { opposition, reference, referenceManquante, histoire, personnes, signaux, phrases } = aide;
  // Un contact opposé ne reçoit QUE l'opposition (règle 46).
  const contactOppose = opposition?.contact === true;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="titre-pour-accrocher">
      <h2 id="titre-pour-accrocher" className="flex items-center gap-2 text-sm font-semibold text-texte">
        <Lightbulb aria-hidden className="size-4 text-accent-profond" />
        Pour accrocher
      </h2>
      {opposition ? (
        <Carte className="flex flex-col gap-1.5 border-danger/40 bg-danger-doux p-4">
          <span className="flex items-center gap-2 text-xs font-bold tracking-wider text-danger uppercase">
            <Ban aria-hidden className="size-4" />
            {opposition.contact ? "Ne pas appeler" : "Opposition au démarchage"}
          </span>
          {opposition.contact ? <p className="text-sm text-texte">Ce contact est opposé au démarchage.</p> : null}
          {opposition.nommes.length > 0 ? (
            <p className="text-sm text-texte">
              Opposé{opposition.nommes.length > 1 ? "s" : ""} dans ce groupe : {opposition.nommes.join(", ")}
            </p>
          ) : null}
          {opposition.horsPerimetre > 0 ? (
            <p className="text-sm text-texte">
              {opposition.horsPerimetre} collègue{opposition.horsPerimetre > 1 ? "s" : ""} opposé
              {opposition.horsPerimetre > 1 ? "s" : ""}, hors de votre périmètre
            </p>
          ) : null}
        </Carte>
      ) : null}

      {contactOppose ? null : (
        <Carte className="flex flex-col gap-1.5 p-4" data-rubrique="acteur-du-secteur">
          <span className={TITRE}>
            <Star aria-hidden className="size-4" />
            Un acteur de votre secteur
          </span>
          {reference ? (
            <>
              <p className="text-sm text-texte">
                Nous accompagnons <span className="font-semibold">{reference.texte}</span>
                {reference.autres > 0 && reference.cites.length > 0
                  ? `, et ${reference.autres} autre${reference.autres > 1 ? "s" : ""} client${reference.autres > 1 ? "s" : ""} non cité${reference.autres > 1 ? "s" : ""}`
                  : ""}
                .
              </p>
              <span className="text-xs text-texte-doux">
                {reference.appui === "NAF" ? "Même code NAF" : "Même secteur saisi (pas de code NAF commun)"}
                {reference.cites.length > 0 ? " · référence citable" : " · aucun client citable : ne pas nommer"}
              </span>
            </>
          ) : null}
          {referenceManquante ? <p className="text-xs text-texte-doux">{referenceManquante}</p> : null}
        </Carte>
      )}

      {histoire ? (
        <Carte className="flex flex-col gap-2 p-4">
          <span className={TITRE}>
            <History aria-hidden className="size-4" />
            Notre histoire avec eux
          </span>
          {histoire.clientDepuis ? (
            <p className="text-sm text-texte">Client depuis le {formaterDate(histoire.clientDepuis)} (groupe compris)</p>
          ) : null}
          {histoire.missions.map((mission) => (
            <p key={mission.id} className="text-sm text-texte">
              {mission.consultant ? <span className="font-semibold">{mission.consultant} · </span> : null}
              {mission.poste}
              <span className="text-texte-doux">
                {" "}
                · {mission.compte} · {periode(mission.debut, mission.fin, mission.enCours)}
              </span>
            </p>
          ))}
          {histoire.missionsHorsPerimetre > 0 ? (
            <span className="text-xs text-texte-doux">
              + {histoire.missionsHorsPerimetre} mission{histoire.missionsHorsPerimetre > 1 ? "s" : ""} hors de votre périmètre
            </span>
          ) : null}
        </Carte>
      ) : null}

      {personnes ? (
        <Carte className="flex flex-col gap-2 p-4">
          <span className={TITRE}>
            <Users aria-hidden className="size-4" />
            Personnes
          </span>
          {personnes.rencontres.map((rencontre) => (
            <p key={`${rencontre.id}-${rencontre.le.toISOString()}`} className="text-sm text-texte">
              RDV avec{" "}
              <Link href={`/contacts/${rencontre.id}`} className="font-semibold hover:text-marque-texte">
                {rencontre.nom}
              </Link>
              {rencontre.poste ? <span className="text-texte-doux"> ({rencontre.poste})</span> : null} le {formaterDate(rencontre.le)}
            </p>
          ))}
          {personnes.anciens.map((ancien) => (
            <p key={ancien.id} className="text-sm text-texte">
              <Link href={`/candidats/${ancien.id}`} className="font-semibold hover:text-marque-texte">
                {ancien.nom}
              </Link>{" "}
              <span className="text-texte-doux">y a travaillé ({ancien.compte})</span>
            </p>
          ))}
          {personnes.anciensHorsPerimetre > 0 ? (
            <span className="text-xs text-texte-doux">
              + {personnes.anciensHorsPerimetre} personne{personnes.anciensHorsPerimetre > 1 ? "s" : ""} du vivier y{" "}
              {personnes.anciensHorsPerimetre > 1 ? "ont" : "a"} travaillé
            </span>
          ) : null}
        </Carte>
      ) : null}

      {signaux.length > 0 ? (
        <Carte className="flex flex-col gap-2 p-4">
          <span className={TITRE}>
            <Radar aria-hidden className="size-4" />
            Signaux
          </span>
          {signaux.map((signal) => (
            <p key={`${signal.le.toISOString()}-${signal.texte}`} className="text-sm text-texte">
              <span className="text-texte-doux">{formaterDate(signal.le)} · </span>
              {signal.texte}
            </p>
          ))}
        </Carte>
      ) : null}

      {phrases.length > 0 ? (
        <Carte className="flex flex-col gap-3 border-accent-profond/40 bg-accent-profond/5 p-4">
          <span className="flex items-center gap-2 text-xs font-bold tracking-wider text-accent-profond uppercase">
            <Lightbulb aria-hidden className="size-4" />
            Phrases
          </span>
          {phrases.map((phrase) => (
            <div key={phrase.texte} className="flex flex-col gap-0.5">
              <p className="text-sm leading-relaxed text-texte">{phrase.texte}</p>
              <span className="text-xs text-texte-doux">{phrase.appui}</span>
            </div>
          ))}
        </Carte>
      ) : null}
    </section>
  );
}
