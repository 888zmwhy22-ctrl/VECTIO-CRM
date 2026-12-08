/**
 * =============================================================================
 *  Tableau de bord du recrutement — un seul écran
 * =============================================================================
 *  En haut, quatre chiffres ; au milieu, l'entonnoir Sourcing → EC → Propal →
 *  RH+ avec ses taux de passage, et pourquoi l'on perd des candidats (motifs
 *  de no go) ; en bas, ce qui demande d'agir aujourd'hui : relances, besoins
 *  sans candidat, disponibles sous 30 jours, titres de séjour qui expirent.
 *
 *  Les chiffres viennent de `src/lib/services/tableau-recrutement.ts` : l'API
 *  et l'assistant du lot 6 donneront exactement les mêmes.
 * =============================================================================
 */

import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import Link from "next/link";
import type { ReactNode } from "react";
import { differenceInDays } from "date-fns";
import {
  AlertTriangle,
  CalendarCheck,
  GitPullRequestArrow,
  ShieldAlert,
  UserPlus,
  Users,
} from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { SelecteurPortee } from "@/components/layout/selecteur-portee";
import { BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { Indicateur } from "@/components/ui/indicateur";
import {
  JOURS_DISPONIBILITE,
  JOURS_RECENTS,
  PREAVIS_TITRE_SEJOUR_JOURS,
  lireTableauRecrutement,
} from "@/lib/services/tableau-recrutement";
import { ETAPES_RECRUTEMENT, STATUTS_CANDIDAT, libelle } from "@/lib/referentiels";
import { PARAMETRE_PORTEE, libellePortee, lirePortee } from "@/lib/entite";
import { contexteLecture, entiteActive, utilisateurCourant } from "@/lib/utilisateur-courant";
import { cn, formaterDate, formaterNombre, nomComplet } from "@/lib/utils";

export async function OngletRecrutement({
  parametres,
  onglets,
}: {
  parametres: { portee?: string };
  onglets: ReactNode;
}) {
  const entite = await entiteActive();
  const parametrePortee = parametres.portee;
  const portee = lirePortee(parametrePortee, entite);
  const suffixePortee = parametrePortee ? `?${PARAMETRE_PORTEE}=${portee}` : "";
  const maintenant = new Date();

  const [tableau, moi, contexte] = await Promise.all([
    lireTableauRecrutement({ portee, maintenant }),
    utilisateurCourant(),
    contexteLecture(),
  ]);
  const { indicateurs, entonnoir } = tableau;
  const maximum = Math.max(1, ...entonnoir.map((marche) => marche.atteinte));

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Recrutement"
        sousTitre={`Le vivier du groupe ; RT et besoins : ${libellePortee(portee)}.`}
        actions={
          <>
            {/* Lot 10e : le sourcing s'ouvre d'ici, pas du menu (règle 34). */}
            <BoutonLien href="/candidats/sourcing" variante="principal">
              Sourcing éclair
            </BoutonLien>
            <SelecteurPortee portee={portee} entiteActive={entite} />
            {peutExporter(contexte) ? <BoutonsExport quoi="TABLEAU_RECRUTEMENT" titre="Tableau de bord — Recrutement" /> : null}
          </>
        }
      />

      <div className="space-y-6 p-8">
        {/* --- Alerte RGPD : visible des seuls ADMIN, qui seuls décident --- */}
        {moi?.habilitation.permissions.has("GERER_RGPD") && tableau.conservationEchue > 0 ? (
          <Link
            href="/administration/rgpd"
            className="flex items-center gap-3 rounded-lg border border-danger/30 bg-danger-doux px-4 py-3 text-sm text-texte transition-colors hover:bg-danger-doux"
          >
            <ShieldAlert className="size-4 shrink-0 text-danger" />
            <span>
              <span className="font-semibold">{tableau.conservationEchue} candidat(s)</span> ont
              dépassé leur durée de conservation. Rien n&apos;est fait sans vous : décidez de leur
              sort.
            </span>
          </Link>
        ) : null}

        {/* --- Indicateurs --- */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Indicateur
            icone={Users}
            libelle="En process"
            valeur={indicateurs.enProcess}
            precision="Candidats suivis activement"
            href="/candidats?affichage=colonnes"
            ton="marque"
          />
          <Indicateur
            icone={UserPlus}
            libelle="Sourcés"
            valeur={indicateurs.sources30j}
            precision={`Nouveaux candidats sur ${JOURS_RECENTS} jours`}
            href="/candidats"
            ton="premium"
          />
          <Indicateur
            icone={GitPullRequestArrow}
            libelle="RT en cours"
            valeur={indicateurs.rtEnCours}
            precision="Présentés au client, en attente"
            href={`/besoins?affichage=mes-rt${suffixePortee.replace("?", "&")}`}
            ton="attention"
          />
          <Indicateur
            icone={CalendarCheck}
            libelle="R+"
            valeur={indicateurs.rPlus30j}
            precision={`Retenus par le client sur ${JOURS_RECENTS} jours`}
            href={`/besoins?affichage=mes-rt${suffixePortee.replace("?", "&")}`}
            ton="succes"
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-5">
          {/* --- Entonnoir --- */}
          <Carte className="lg:col-span-3">
            <EnTeteCarte
              titre="Entonnoir du recrutement"
              sousTitre="Candidats ayant atteint chaque étape, et part de l'étape précédente qui y arrive"
            />
            <ul className="space-y-3 p-5">
              {entonnoir.map((marche) => (
                <li key={marche.etape}>
                  <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                    <Link
                      href={`/candidats?etape=${marche.etape}`}
                      className="font-medium text-texte hover:text-marque-texte"
                    >
                      {marche.libelle}
                    </Link>
                    <span className="text-texte-doux tabular-nums">
                      <span className="font-semibold text-texte">{formaterNombre(marche.atteinte)}</span>
                      {marche.tauxDePassage !== null ? (
                        <span className="ml-2 text-xs">· {marche.tauxDePassage} % de passage</span>
                      ) : null}
                      {marche.sautes > 0 ? (
                        <span className="ml-2 text-xs" data-etapes-sautees={marche.sautes}>
                          · {marche.etape === "EC1" ? "dont " : ""}
                          {formaterNombre(marche.sautes)} {marche.sautes > 1 ? "sautés" : "sauté"}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-piste">
                    <div
                      className="h-full rounded-full bg-marque"
                      style={{ width: `${Math.round((marche.atteinte / maximum) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Carte>

          {/* --- Motifs de no go --- */}
          <Carte className="lg:col-span-2">
            <EnTeteCarte
              titre="Pourquoi on perd des candidats"
              sousTitre={`${formaterNombre(tableau.totalNoGo)} no go en entretien interne`}
            />
            {tableau.motifsNoGo.length === 0 ? (
              <EtatVide
                icone={<AlertTriangle className="size-5" />}
                titre="Aucun no go"
                description="Les motifs apparaîtront dès le premier entretien conclu par un no go."
                rienAFaire
              />
            ) : (
              <ul className="space-y-3 p-5">
                {tableau.motifsNoGo.map((motif) => (
                  <li key={motif.valeur}>
                    <div className="mb-1 flex items-baseline justify-between text-sm">
                      <span className="text-texte">{motif.libelle}</span>
                      <span className="text-xs text-texte-doux tabular-nums">
                        {motif.nombre} · {motif.part} %
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-piste">
                      <div className="h-full rounded-full bg-danger/70" style={{ width: `${motif.part}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Carte>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* --- Relances --- */}
          <Carte>
            <EnTeteCarte titre="Relances candidats" sousTitre="En retard et du jour" />
            {tableau.relances.length === 0 ? (
              <p className="p-5 text-sm text-texte-faible">Aucune relance en attente.</p>
            ) : (
              <ul className="divide-y divide-bordure">
                {tableau.relances.map((tache) => {
                  const retard = differenceInDays(maintenant, tache.echeanceLe);
                  return (
                    <li key={tache.id}>
                      <Link
                        href={tache.candidat ? `/candidats/${tache.candidat.id}` : "/taches"}
                        className="flex items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-survol"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-texte">{tache.titre}</p>
                          <p className="truncate text-xs text-texte-doux">
                            {tache.candidat ? nomComplet(tache.candidat.prenom, tache.candidat.nom) : ""}
                            {tache.assigneA
                              ? ` · ${nomComplet(tache.assigneA.prenom, tache.assigneA.nom)}`
                              : ""}
                          </p>
                        </div>
                        <Badge ton={retard > 0 ? "danger" : "attention"} petit>
                          {retard > 0 ? `${retard} j de retard` : "Aujourd'hui"}
                        </Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Carte>

          {/* --- Besoins sans candidat --- */}
          <Carte>
            <EnTeteCarte
              titre="Besoins actifs sans candidat"
              sousTitre="Aucun RT, ni même un positionnement : à staffer"
            />
            {tableau.besoinsSansCandidat.length === 0 ? (
              <p className="p-5 text-sm text-texte-faible">Chaque besoin actif a au moins un candidat.</p>
            ) : (
              <ul className="divide-y divide-bordure">
                {tableau.besoinsSansCandidat.map((besoin) => (
                  <li key={besoin.id}>
                    <Link
                      href={`/besoins/${besoin.id}`}
                      className="flex items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-survol"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-texte">{besoin.titre}</p>
                        <p className="truncate text-xs text-texte-doux">{besoin.compte?.nom ?? "—"}</p>
                      </div>
                      <span className="text-xs text-texte-faible">
                        ouvert il y a {differenceInDays(maintenant, besoin.creeLe)} j
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Carte>

          {/* --- Disponibles --- */}
          <Carte>
            <EnTeteCarte
              titre={`Disponibles sous ${JOURS_DISPONIBILITE} jours`}
              sousTitre="En process ou en veille, joignables"
              action={
                <BoutonLien href="/candidats?dispo=30" taille="sm" variante="fantome">
                  Tous
                </BoutonLien>
              }
            />
            {tableau.disponibles.length === 0 ? (
              <p className="p-5 text-sm text-texte-faible">Personne n&apos;est disponible sous 30 jours.</p>
            ) : (
              <ul className="divide-y divide-bordure">
                {tableau.disponibles.map((candidat) => (
                  <li key={candidat.id}>
                    <Link
                      href={`/candidats/${candidat.id}`}
                      className="flex items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-survol"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-texte">{nomComplet(candidat.prenom, candidat.nom)}</p>
                        <p className="truncate text-xs text-texte-doux">{candidat.titre ?? "—"}</p>
                      </div>
                      <Badge ton="neutre" petit>
                        {libelle(ETAPES_RECRUTEMENT, candidat.etape)}
                      </Badge>
                      <span className="text-xs text-texte-doux">{formaterDate(candidat.disponibleLe)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Carte>

          {/* --- Titres de séjour --- */}
          <Carte>
            <EnTeteCarte
              titre="Titres de séjour à renouveler"
              sousTitre={`Expirés ou expirant sous ${PREAVIS_TITRE_SEJOUR_JOURS} jours — consultants compris`}
            />
            {tableau.titresSejour.length === 0 ? (
              <p className="p-5 text-sm text-texte-faible">Aucun titre de séjour n&apos;arrive à échéance.</p>
            ) : (
              <ul className="divide-y divide-bordure">
                {tableau.titresSejour.map((candidat) => {
                  const expire = candidat.titreSejourJusquau !== null && candidat.titreSejourJusquau < maintenant;
                  return (
                    <li key={candidat.id}>
                      <Link
                        href={`/candidats/${candidat.id}`}
                        className="flex items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-survol"
                      >
                        <p className="min-w-0 flex-1 truncate text-texte">
                          {nomComplet(candidat.prenom, candidat.nom)}
                        </p>
                        {candidat.statut !== "EN_PROCESS" ? (
                          <Badge ton="neutre" petit>
                            {libelle(STATUTS_CANDIDAT, candidat.statut)}
                          </Badge>
                        ) : null}
                        <span className={cn("text-xs", expire ? "text-danger" : "text-attention")}>
                          {expire ? "Expiré le " : "Expire le "}
                          {formaterDate(candidat.titreSejourJusquau)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Carte>
        </div>
      </div>
    </>
  );
}
