/**
 * =============================================================================
 *  Administration — L'organigramme
 * =============================================================================
 *  Trois blocs, dans l'ordre où l'on s'en sert :
 *
 *    1. LES AGENCES — une par entité, avec son responsable.
 *    2. LES RATTACHEMENTS — qui dépend de qui, qui est où. C'est l'écran le
 *       plus lourd de conséquences du CRM : changer un responsable déplace le
 *       périmètre de toute une branche (règle 17).
 *    3. LA RÉATTRIBUTION — transférer un portefeuille entier d'une personne à
 *       une autre, pour un départ ou un rééquilibrage.
 *
 *  Comme l'écran des utilisateurs, la page demande tout au service, qui refuse
 *  si le rôle ne le permet pas : la barrière est là, pas ici. Le `notFound()`
 *  n'est qu'une politesse.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Network } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Th,
  Td,
} from "@/components/ui/tableau";
import { lireOrganigramme } from "@/lib/services/agences";
import { listerSocietes } from "@/lib/services/societes";
import { SocietesDuGroupe } from "@/app/administration/organigramme/societes";
import { cn, nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { FormulaireAgence } from "@/app/administration/organigramme/formulaire-agence";
import { LigneRattachement } from "@/app/administration/organigramme/ligne-rattachement";
import { HorsPilotage } from "@/app/administration/utilisateurs/hors-pilotage";
import { CorrigerAdresse } from "@/app/administration/utilisateurs/corriger-adresse";
import { LigneDelegation } from "@/app/administration/organigramme/ligne-delegation";
import { FormulaireReattribution } from "@/app/administration/organigramme/formulaire-reattribution";
import { ArbreOrganigramme, type FicheBulle } from "@/app/administration/organigramme/arbre-organigramme";
import { arbresParSociete } from "@/lib/organigramme";
import { aLaPermission } from "@/lib/services/droits";
import { ETOILE_CREATEUR, INFO_BULLE_CREATEUR, etoileVisible, nomDHabilitationAffiche } from "@/lib/habilitations-affichage";

export const metadata: Metadata = { title: "Organigramme" };
export const dynamic = "force-dynamic";

export default async function PageOrganigramme() {
  const contexte = await contexteLecture();
  const resultat = await lireOrganigramme(contexte);

  // Le service a refusé : la personne n'organise pas les équipes. L'existence
  // de cet écran n'intéresse que ceux qui y ont droit.
  if (!resultat.succes) notFound();

  const { agences, collaborateurs } = resultat.donnees;
  const voitLEtoile = etoileVisible(contexte);
  // 11/12/2026 : le réglage « hors pilotage commercial » est celui de qui gère
  // les utilisateurs, jamais en « voir comme ». Le service revérifie.
  const peutReglerPilotage = aLaPermission(contexte, "GERER_UTILISATEURS") && !contexte.observateur;
  // Les sociétés du groupe (lot 9d) : des données, réglées ici.
  const societes = await listerSocietes();
  const nomsDesSocietes = new Map(societes.map((societe) => [societe.code, societe.nom]));
  const optionsSocietes = societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom }));

  // Les listes déroulantes de responsable et d'agence ne proposent que des
  // personnes et des agences en poste : rattacher quelqu'un à une agence
  // fermée serait accepté par le formulaire puis refusé par le service.
  const responsablesPossibles = collaborateurs
    .filter((collaborateur) => collaborateur.actif)
    .map((collaborateur) => ({
      id: collaborateur.id,
      libelle: `${nomComplet(collaborateur.prenom, collaborateur.nom)} — ${
        collaborateur.habilitation ? nomDHabilitationAffiche(collaborateur.habilitation) : "sans habilitation"
      }`,
    }));

  const agencesOuvertes = agences
    .filter((agence) => agence.actif)
    .map((agence) => ({
      id: agence.id,
      libelle: `${agence.nom} — ${nomsDesSocietes.get(agence.entite) ?? agence.entite}`,
    }));

  const nomsParId = new Map(
    collaborateurs.map((collaborateur) => [
      collaborateur.id,
      nomComplet(collaborateur.prenom, collaborateur.nom),
    ]),
  );
  // L'organigramme dessiné (10/12/2026) : les personnes en poste, par société.
  const actifs = collaborateurs.filter((c) => c.actif);
  const nomsAgences = new Map(agences.map((agence) => [agence.id, agence.nom]));
  const fiches = new Map<string, FicheBulle>(
    actifs.map((c) => [
      c.id,
      {
        nom: nomComplet(c.prenom, c.nom),
        initiales: `${c.prenom.trim()[0] ?? ""}${c.nom.trim()[0] ?? ""}`.toUpperCase(),
        role: c.habilitation ? nomDHabilitationAffiche(c.habilitation) : "Sans habilitation",
        poste: c.intitulePoste,
        agence: c.agenceId ? (nomsAgences.get(c.agenceId) ?? null) : null,
        etoile: c.createurDuCrm && voitLEtoile ? ` ${ETOILE_CREATEUR}` : null,
      },
    ]),
  );
  const arbres = arbresParSociete(
    actifs.map((c) => ({
      id: c.id,
      responsableId: c.responsableId,
      societes: c.societes.map((s) => s.societeCode),
      auGroupeDOffice: c.habilitation?.verrouillee === true,
    })),
    societes.map((s) => ({ code: s.code, nom: s.nom, couvreLeGroupe: s.couvreLeGroupe })),
    contexte.utilisateurId ?? null,
  );

  const sansResponsable = collaborateurs.filter(
    (collaborateur) => collaborateur.actif && !collaborateur.responsableId,
  );

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <Network className="size-5 text-texte-doux" />
            Organigramme
          </span>
        }
        sousTitre="Les agences, et la place de chacun dans la pyramide. C'est ce qui décide de qui voit quelles affaires."
      />

      <div className="space-y-6 px-8 py-6">
        {/* ------------------------------------------------------------------ */}
        {/*  0. Les sociétés (lot 9d, règle 32)                                 */}
        {/* ------------------------------------------------------------------ */}
        <Carte>
          <EnTeteCarte
            titre="Sociétés du groupe"
            sousTitre="Chacun voit les affaires de SES sociétés ; le Groupe les ouvre toutes. Les Founders référents répondent aux demandes d'accès à leurs comptes."
          />
          <SocietesDuGroupe
            societes={societes}
            personnes={collaborateurs
              .filter((personne) => personne.actif)
              .map((personne) => ({ id: personne.id, libelle: nomComplet(personne.prenom, personne.nom) }))}
          />
        </Carte>

        {/* ------------------------------------------------------------------ */}
        {/*  1. Les agences                                                     */}
        {/* ------------------------------------------------------------------ */}
        <Carte>
          <EnTeteCarte
            titre="Agences"
            sousTitre="Une agence appartient à une seule entité : c'est elle qui facturera ses missions."
          />
          <div className="space-y-3 p-5">
            {agences.length === 0 ? (
              <EtatVide
                titre="Aucune agence"
                description="Créez-en une par entité avec le formulaire de cette carte : les missions et les tableaux de bord s'y rattacheront."
                rienAFaire
              />
            ) : (
              <Tableau>
                <EnTeteTableau>
                  <LigneTableau>
                    <Th>Agence</Th>
                    <Th>Effectif</Th>
                  </LigneTableau>
                </EnTeteTableau>
                <CorpsTableau>
                  {agences.map((agence) => (
                    <LigneTableau key={agence.id} className={agence.actif ? undefined : "opacity-60"}>
                      <Td>
                        <FormulaireAgence
                          societes={optionsSocietes}
                          agence={{
                            id: agence.id,
                            nom: agence.nom,
                            entite: agence.entite,
                            responsableId: agence.responsableId,
                            actif: agence.actif,
                          }}
                          responsables={responsablesPossibles}
                        />
                      </Td>
                      <Td className="whitespace-nowrap text-xs text-texte-doux tabular-nums">
                        {agence._count.membres} en poste
                      </Td>
                    </LigneTableau>
                  ))}
                </CorpsTableau>
              </Tableau>
            )}

            <div className="border-t border-bordure pt-4">
              <p className="mb-2 text-xs font-medium text-texte-doux">Ajouter une agence</p>
              <FormulaireAgence responsables={responsablesPossibles} societes={optionsSocietes} />
            </div>
          </div>
        </Carte>

        {/* ------------------------------------------------------------------ */}
        {/*  L'organigramme dessiné (10/12/2026) : qui dépend de qui, par       */}
        {/*  société. Chaque bulle mène à son rattachement, juste en dessous.   */}
        {/* ------------------------------------------------------------------ */}
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-texte">Organigramme</h2>
            <p className="text-xs text-texte-doux">
              Du haut vers les N-1, par société. Une grande équipe s&apos;ouvre repliée ; un clic sur une bulle mène à son
              rattachement.
            </p>
          </div>
          {arbres.length === 0 ? (
            <EtatVide titre="Personne en poste" description="Invitez un collaborateur depuis Utilisateurs : il paraîtra ici." rienAFaire />
          ) : (
            <ArbreOrganigramme arbres={arbres} fiches={fiches} moiId={contexte.utilisateurId ?? null} />
          )}
        </section>

        {/* ------------------------------------------------------------------ */}
        {/*  2. Les rattachements                                               */}
        {/* ------------------------------------------------------------------ */}
        <Carte>
          <EnTeteCarte
            titre="Rattachements"
            sousTitre="Le périmètre de chacun, c'est lui plus tout le monde en dessous de lui, à n'importe quelle profondeur."
          />
          <Tableau>
            <EnTeteTableau>
              <LigneTableau>
                <Th>Collaborateur</Th>
                <Th>Responsable et agence</Th>
                <Th title="La PTF, l'ordre de mission et les entretiens de son équipe : il signe, ou l'un de ses N-1 directs">Signature</Th>
                <Th>Équipe</Th>
              </LigneTableau>
            </EnTeteTableau>
            <CorpsTableau>
              {collaborateurs.map((collaborateur) => {
                return (
                  <LigneTableau
                    key={collaborateur.id}
                    id={`rattachement-${collaborateur.id}`}
                    className={cn("scroll-mt-24 target:bg-marque/10", collaborateur.actif ? undefined : "opacity-60")}
                  >
                    <Td>
                      <p className="font-medium">
                        {nomComplet(collaborateur.prenom, collaborateur.nom)}
                      </p>
                      <p className="mt-0.5">
                        <Badge ton="info" petit title={collaborateur.intitulePoste ?? undefined}>
                          {collaborateur.habilitation
                            ? nomDHabilitationAffiche(collaborateur.habilitation)
                            : "Sans habilitation"}
                          {collaborateur.createurDuCrm && voitLEtoile ? (
                            <span title={INFO_BULLE_CREATEUR} aria-label={INFO_BULLE_CREATEUR} data-etoile-createur="">
                              {" "}
                              {ETOILE_CREATEUR}
                            </span>
                          ) : null}
                        </Badge>
                        {collaborateur.horsPilotageCommercial && !peutReglerPilotage ? (
                          <Badge ton="neutre" petit className="ml-1" title="Hors « Mon équipe » et sans objectif commercial">
                            {collaborateur.profilNonCommercial ?? "Hors pilotage"}
                          </Badge>
                        ) : null}
                      </p>
                      {peutReglerPilotage && collaborateur.actif? (
                        <HorsPilotage
                          id={collaborateur.id}
                          horsPilotageCommercial={collaborateur.horsPilotageCommercial}
                          profilNonCommercial={collaborateur.profilNonCommercial}
                        />
                      ) : null}
                      {/* Même lien que la liste des utilisateurs : qui gère les
                          utilisateurs, hors compte créateur d'un autre. Une
                          fiche anonymisée est désactivée, donc jamais ici. */}
                      {peutReglerPilotage &&
                      collaborateur.actif &&
                      (!collaborateur.createurDuCrm || collaborateur.id === contexte.utilisateurId) ? (
                        <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
                          <CorrigerAdresse id={collaborateur.id} email={collaborateur.email} />
                        </div>
                      ) : null}
                    </Td>
                    <Td>
                      {collaborateur.createurDuCrm && collaborateur.id !== contexte.utilisateurId ? (
                        <p className="max-w-xs text-xs leading-relaxed text-texte-faible">
                          Compte du créateur du CRM : son responsable et son agence ne changent que par lui.
                        </p>
                      ) : (
                      <LigneRattachement
                        collaborateur={{
                          id: collaborateur.id,
                          responsableId: collaborateur.responsableId,
                          agenceId: collaborateur.agenceId,
                        }}
                        // On ne se propose pas soi-même comme son propre
                        // responsable : le service le refuserait de toute façon,
                        // autant ne pas l'offrir.
                        responsables={responsablesPossibles.filter(
                          (candidat) => candidat.id !== collaborateur.id,
                        )}
                        agences={agencesOuvertes}
                      />
                      )}
                    </Td>
                    <Td>
                      {collaborateur.actif && collaborateur._count.equipe > 0 ? (
                        <LigneDelegation
                          collaborateurId={collaborateur.id}
                          delegataireId={collaborateur.delegationSignatureAId}
                          equipe={collaborateurs
                            .filter((n1) => n1.actif && n1.responsableId === collaborateur.id)
                            .map((n1) => ({ id: n1.id, libelle: nomComplet(n1.prenom, n1.nom) }))}
                        />
                      ) : (
                        <span className="text-xs text-texte-doux">—</span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap text-xs text-texte-doux tabular-nums">
                      {collaborateur._count.equipe > 0
                        ? `${collaborateur._count.equipe} personne(s)`
                        : "—"}
                    </Td>
                  </LigneTableau>
                );
              })}
            </CorpsTableau>
          </Tableau>

          {sansResponsable.length > 0 ? (
            <p className="border-t border-bordure px-5 py-3 text-xs leading-relaxed text-texte-faible">
              Sans responsable : {sansResponsable.map((c) => nomsParId.get(c.id)).join(", ")}. C&apos;est
              l&apos;état normal de la direction, qui ferme la pyramide par le haut — mais pour
              quelqu&apos;un d&apos;autre, cela veut dire que ses affaires n&apos;apparaissent dans aucun
              périmètre au-dessus de lui.
            </p>
          ) : null}
        </Carte>

        {/* ------------------------------------------------------------------ */}
        {/*  3. La réattribution                                                */}
        {/* ------------------------------------------------------------------ */}
        <Carte>
          <EnTeteCarte
            titre="Réattribuer un portefeuille"
            sousTitre="Transfère comptes, contacts, besoins, candidats et positionnements d'une personne à une autre."
          />
          <div className="p-5">
            {/* Le portefeuille du créateur ne se transfère pas d'office : il ne se propose pas au départ. */}
            <FormulaireReattribution
              collaborateurs={responsablesPossibles}
              departsExclus={collaborateurs
                .filter((c) => c.createurDuCrm && c.id !== contexte.utilisateurId)
                .map((c) => c.id)}
            />
            <p className="mt-4 max-w-2xl text-xs leading-relaxed text-texte-faible">
              Chaque fiche transférée laisse une ligne dans son journal des modifications :
              trois mois plus tard, on sait encore qui suivait tel compte le jour où il a été
              gagné. Les fiches archivées suivent le mouvement, pour qu&apos;une restauration
              retombe sur quelqu&apos;un en poste.
            </p>
          </div>
        </Carte>
      </div>
    </>
  );
}
