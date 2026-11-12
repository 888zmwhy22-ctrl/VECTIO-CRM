/**
 * =============================================================================
 *  L'accueil, selon le rôle
 * =============================================================================
 *  « Un écran d'accueil par rôle » (principe 4 de la vision) : chacun arrive
 *  là où il AGIT, pas là où l'application a envie de l'emmener.
 *
 *    · Ingénieur d'affaires, recruteur → SON écran du jour : ses tâches, ses
 *      RT en attente, ses besoins. Ce sont des gens qui ouvrent le CRM pour
 *      faire quelque chose, pas pour contempler des chiffres.
 *    · Responsable d'agence, direction → leur tableau de bord, parce
 *      que leur travail commence par regarder où en est l'activité.
 *
 *  POURQUOI UNE REDIRECTION plutôt que deux rendus dans ce fichier : le
 *  pilotage a déjà son écran, ses filtres et ses trois vues. Le recopier ici
 *  créerait un second endroit où les chiffres se calculent — exactement ce que
 *  la règle 21 interdit.
 *
 *  Composant serveur : les requêtes s'exécutent côté serveur, et seul le HTML
 *  final part vers le navigateur.
 * =============================================================================
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Building2,
  Users,
  Target,
  AlertTriangle,
  ArrowRight,
  GitPullRequestArrow,
} from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, Avatar, EtatVide, BoutonLien } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { RelanceRendezVous } from "@/components/activite/relance-rendez-vous";
import { ListeTaches } from "@/components/activite/liste-taches";
import {
  STATUTS_CONTACT,
  STATUTS_COMPTE,
  STATUTS_BESOIN,
  lireReferentiel,
} from "@/lib/referentiels";
import { cn, formaterNombre, initiales, nomComplet } from "@/lib/utils";
import { ACTIF } from "@/lib/archivage";
import { SelecteurPortee } from "@/components/layout/selecteur-portee";
import { Indicateur } from "@/components/ui/indicateur";
import { compterBesoinsActifs, listerBesoinsPrioritaires } from "@/lib/services/besoins";
import { lireActionsDuJour } from "@/lib/services/pilotage";
import { contexteLecture, entiteActive, utilisateurCourant } from "@/lib/utilisateur-courant";
import {
  PARAMETRE_PORTEE,
  filtreTachesParPortee,
  libellePortee,
  lirePortee,
} from "@/lib/entite";

// Les données évoluent à chaque saisie : on désactive la mise en cache pour que
// le tableau de bord reflète toujours l'état réel de la base.
export const dynamic = "force-dynamic";

export default async function TableauDeBord({
  searchParams,
}: {
  searchParams: Promise<{ portee?: string }>;
}) {
  // Besoins et tâches suivent la portée : l'entité active par défaut, ou le
  // groupe. Comptes et contacts sont communs aux deux entités : leurs
  // compteurs ne changent pas avec la portée.
  const [entite, contexte, moi] = await Promise.all([
    entiteActive(),
    contexteLecture(),
    utilisateurCourant(),
  ]);
  const parametrePortee = (await searchParams).portee;
  const portee = lirePortee(parametrePortee, entite);
  const tachesDeLaPortee = filtreTachesParPortee(portee);
  // Les liens vers les listes conservent la portée choisie ici.
  const suffixePortee = parametrePortee ? `?${PARAMETRE_PORTEE}=${portee}` : "";

  /**
   * OÙ L'ON ARRIVE EN OUVRANT LE CRM. Deux sources, dans cet ordre : le
   * réglage personnel de « Mon profil » (lot 9a), puis, à défaut, la page
   * d'accueil de l'habilitation — qui reste le bon défaut pour un métier,
   * mais que quelqu'un peut vouloir changer pour lui seul.
   *
   * Les trois accueils sont traités ici. Jusqu'au lot 9a, « pipeline » n'était
   * redirigé nulle part : un recruteur dont l'habilitation disait « Pipeline
   * recrutement » atterrissait quand même sur l'écran du jour, et le réglage
   * ne faisait rien.
   */
  const accueil = moi ? (moi.preferences.accueil ?? moi.habilitation.accueil) : null;
  if (accueil === "pilotage") redirect(`/pilotage${suffixePortee}`);
  if (accueil === "pipeline") redirect("/candidats/pipeline");

  // `Promise.all` lance toutes les requêtes en parallèle plutôt qu'en file
  // indienne : sur une dizaine de compteurs, la différence est très nette.
  const maintenant = new Date();
  const finDeJournee = new Date();
  finDeJournee.setHours(23, 59, 59, 999);

  const [
    nbComptes,
    nbClients,
    nbContacts,
    nbAContacter,
    nbBesoinsActifs,
    nbTachesEnRetard,
    repartitionContacts,
    contactsRecents,
    comptesActifs,
    actions,
    besoinsPrioritaires,
  ] = await Promise.all([
    // Aucune fiche archivée n'entre dans un indicateur : un tableau de bord
    // qui compterait les archives afficherait une activité qui n'existe plus.
    db.compte.count({ where: ACTIF }),
    db.compte.count({ where: { ...ACTIF, statut: "CLIENT" } }),
    db.contact.count({ where: ACTIF }),
    db.contact.count({ where: { ...ACTIF, statut: "A_CONTACTER", optOut: false } }),
    // Besoins : par le service, donc cloisonnés par périmètre (règle 17). Les
    // comptes et les contacts, partagés, restent comptés ici.
    compterBesoinsActifs({ portee }, contexte),
    // MES tâches en retard, pas celles de tout le monde : c'est un écran
    // d'action. Sans identité, le compteur reste à zéro.
    moi
      ? db.tache.count({
          where: {
            ...ACTIF,
            ...tachesDeLaPortee,
            assigneAId: moi.id,
            statut: "A_FAIRE",
            echeanceLe: { lt: maintenant },
          },
        })
      : Promise.resolve(0),

    // `groupBy` calcule la répartition en une seule requête SQL, au lieu d'une
    // requête par statut.
    db.contact.groupBy({
      by: ["statut"],
      where: ACTIF,
      _count: { _all: true },
    }),

    db.contact.findMany({
      take: 6,
      where: ACTIF,
      orderBy: { creeLe: "desc" },
      include: { compte: { select: { id: true, nom: true } } },
    }),

    db.compte.findMany({
      take: 5,
      where: { ...ACTIF, statut: { in: ["CLIENT", "PROSPECT_QUALIFIE"] } },
      orderBy: { modifieLe: "desc" },
      include: { _count: { select: { contacts: { where: ACTIF } } } },
    }),

    // Ses tâches du jour et ses RT en attente, par le service du pilotage :
    // c'est exactement ce que montre la vue « Mes affaires », et le calculer
    // deux fois finirait par donner deux résultats (règle 21).
    lireActionsDuJour({ portee }, contexte),

    listerBesoinsPrioritaires({ portee }, contexte),
  ]);

  const totalRepartition = repartitionContacts.reduce(
    (total, ligne) => total + ligne._count._all,
    0,
  );

  return (
    <>
      <EnTetePage
        titre={moi ? `Bonjour ${moi.prenom}` : "Accueil"}
        sousTitre={
          moi
            ? `Ce qui vous attend aujourd'hui — ${libellePortee(portee)}.`
            : "Choisissez qui vous êtes dans la navigation pour voir vos affaires."
        }
        actions={
          <>
            <SelecteurPortee portee={portee} entiteActive={entite} />
            <BoutonLien href="/import" variante="principal">
              Importer un fichier
            </BoutonLien>
          </>
        }
      />

      <div className="space-y-6 p-8">
        {/* ------------------------------------------------------------------ */}
        {/*  Indicateurs clés                                                   */}
        {/* ------------------------------------------------------------------ */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Indicateur
            icone={Building2}
            libelle="Comptes"
            valeur={nbComptes}
            precision={`dont ${formaterNombre(nbClients)} client${nbClients > 1 ? "s" : ""}`}
            href="/comptes"
            ton="marque"
          />
          <Indicateur
            icone={Users}
            libelle="Contacts"
            valeur={nbContacts}
            precision={`${formaterNombre(nbAContacter)} à contacter`}
            href="/contacts"
            ton="premium"
          />
          <Indicateur
            icone={Target}
            libelle="Besoins actifs"
            valeur={nbBesoinsActifs}
            precision="ouverts, shootés, en RT ou en R+"
            href={`/besoins${suffixePortee}`}
            ton="succes"
          />
          <Indicateur
            icone={AlertTriangle}
            libelle="Mes tâches en retard"
            valeur={nbTachesEnRetard}
            precision={nbTachesEnRetard === 0 ? "tout est à jour" : "à traiter en priorité"}
            href={`/taches${suffixePortee}`}
            ton={nbTachesEnRetard > 0 ? "danger" : "neutre"}
          />
        </div>

        {/* ------------------------------------------------------------------ */}
        {/*  À faire — placé en haut parce que c'est ce qui appelle une action  */}
        {/* ------------------------------------------------------------------ */}
        <div className="grid gap-6 xl:grid-cols-3">
          <Carte className="xl:col-span-2">
            <EnTeteCarte
              titre="À faire aujourd'hui"
              sousTitre="Échéances du jour et retards"
              action={
                <Link
                  href={`/taches${suffixePortee}`}
                  className="flex items-center gap-1 text-xs text-marque-300 transition-colors hover:text-marque-100"
                >
                  Tout voir <ArrowRight className="size-3" />
                </Link>
              }
            />
            {/* Lot 10a : la relance du lendemain, en tête — un rendez-vous dont
                on ne sait pas s'il a eu lieu fausse les chiffres de la semaine. */}
            <RelanceRendezVous rendezVous={actions.rendezVousAConclure} />
            <ListeTaches
              taches={actions.taches}
              messageVide="Rien à traiter aujourd'hui"
            />

            {/* Les RT en attente sont dans la MÊME carte que les tâches : ce
                sont deux formes de la même question — qu'est-ce qui attend
                quelque chose de moi ? Les séparer en deux encarts ferait
                regarder le premier et oublier le second. */}
            {actions.rtEnAttente.length > 0 ? (
              <div className="border-t border-bordure">
                <p className="px-5 pt-4 pb-1 text-xs font-medium text-texte-doux">
                  Vos RT en attente de réponse
                </p>
                <ul className="divide-y divide-bordure">
                  {actions.rtEnAttente.map((positionnement) => (
                    <li key={positionnement.id} className="flex items-center gap-3 px-5 py-3">
                      <GitPullRequestArrow className="size-4 shrink-0 text-texte-faible" />
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/candidats/${positionnement.candidat.id}`}
                          className="text-sm font-medium text-texte transition-colors hover:text-marque-300"
                        >
                          {nomComplet(positionnement.candidat.prenom, positionnement.candidat.nom)}
                        </Link>
                        <p className="truncate text-xs text-texte-doux">
                          {positionnement.besoin.titre} · {positionnement.besoin.compte.nom}
                        </p>
                      </div>
                      <Badge
                        ton={positionnement.joursDAttente > 14 ? "attention" : "neutre"}
                        petit
                        title="Depuis la présentation du candidat au client."
                      >
                        {positionnement.joursDAttente} j
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Carte>

          <Carte>
            <EnTeteCarte
              titre="Besoins prioritaires"
              action={
                <Link
                  href={`/besoins${suffixePortee}`}
                  className="flex items-center gap-1 text-xs text-marque-300 transition-colors hover:text-marque-100"
                >
                  Pipeline <ArrowRight className="size-3" />
                </Link>
              }
            />
            {besoinsPrioritaires.length === 0 ? (
              <EtatVide
                icone={<Target className="size-5" />}
                titre="Aucun besoin actif"
                description="Enregistrez les recherches de profils de vos clients."
                action={
                  <BoutonLien href="/besoins/nouveau" variante="principal" taille="sm">
                    Créer un besoin
                  </BoutonLien>
                }
              />
            ) : (
              <ul className="divide-y divide-bordure">
                {besoinsPrioritaires.map((besoin) => {
                  const statutBesoin = lireReferentiel(STATUTS_BESOIN, besoin.statut);
                  return (
                    <li key={besoin.id}>
                      <Link
                        href={`/besoins/${besoin.id}`}
                        className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-texte">
                            {besoin.titre}
                          </p>
                          <p className="truncate text-xs text-texte-doux">
                            {besoin.compte.nom}
                          </p>
                        </div>
                        <Badge ton={statutBesoin.ton} petit>
                          {statutBesoin.libelle}
                        </Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Carte>
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          {/* ---------------------------------------------------------------- */}
          {/*  Répartition du pipeline de prospection                           */}
          {/* ---------------------------------------------------------------- */}
          <Carte className="xl:col-span-1">
            <EnTeteCarte
              titre="Répartition des contacts"
              sousTitre="Par statut de prospection"
            />
            <div className="p-5">
              {totalRepartition === 0 ? (
                <EtatVide titre="Aucun contact" description="Importez un fichier pour commencer." />
              ) : (
                <ul className="space-y-3.5">
                  {STATUTS_CONTACT.map((statut) => {
                    const ligne = repartitionContacts.find(
                      (r) => r.statut === statut.valeur,
                    );
                    const nombre = ligne?._count._all ?? 0;
                    const pourcentage =
                      totalRepartition > 0
                        ? Math.round((nombre / totalRepartition) * 100)
                        : 0;

                    return (
                      <li key={statut.valeur}>
                        <div className="mb-1.5 flex items-baseline justify-between gap-3">
                          <span
                            className="truncate text-sm text-texte-doux"
                            title={statut.aide}
                          >
                            {statut.libelle}
                          </span>
                          <span className="shrink-0 text-sm font-semibold text-texte tabular-nums">
                            {formaterNombre(nombre)}
                            <span className="ml-1.5 text-xs font-normal text-texte-faible">
                              {pourcentage}%
                            </span>
                          </span>
                        </div>
                        {/* Barre de progression : `role="presentation"` car
                            l'information chiffrée est déjà lisible au-dessus. */}
                        <div
                          role="presentation"
                          className="h-1.5 overflow-hidden rounded-full bg-surface-haute"
                        >
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              BARRES_PAR_TON[statut.ton],
                            )}
                            style={{ width: `${pourcentage}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Carte>

          {/* ---------------------------------------------------------------- */}
          {/*  Derniers contacts ajoutés                                        */}
          {/* ---------------------------------------------------------------- */}
          <Carte className="xl:col-span-2">
            <EnTeteCarte
              titre="Derniers contacts ajoutés"
              action={
                <Link
                  href="/contacts"
                  className="flex items-center gap-1 text-xs text-marque-300 transition-colors hover:text-marque-100"
                >
                  Tout voir <ArrowRight className="size-3" />
                </Link>
              }
            />
            {contactsRecents.length === 0 ? (
              <EtatVide
                icone={<Users className="size-5" />}
                titre="Aucun contact pour l'instant"
                description="Importez votre premier fichier Evaboot ou FullEnrich."
                action={
                  <BoutonLien href="/import" variante="principal" taille="sm">
                    Importer un fichier
                  </BoutonLien>
                }
              />
            ) : (
              <ul className="divide-y divide-bordure">
                {contactsRecents.map((contact) => {
                  const statut = lireReferentiel(STATUTS_CONTACT, contact.statut);
                  return (
                    <li key={contact.id}>
                      <Link
                        href={`/contacts/${contact.id}`}
                        className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]"
                      >
                        <Avatar texte={initiales(contact.prenom, contact.nom)} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-texte">
                            {nomComplet(contact.prenom, contact.nom)}
                          </p>
                          <p className="truncate text-xs text-texte-doux">
                            {contact.intitulePoste ?? "Poste non renseigné"}
                            {contact.compte ? ` · ${contact.compte.nom}` : ""}
                          </p>
                        </div>
                        <Badge ton={statut.ton} petit title={statut.aide}>
                          {statut.libelle}
                        </Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Carte>
        </div>

        {/* ------------------------------------------------------------------ */}
        {/*  Comptes actifs                                                     */}
        {/* ------------------------------------------------------------------ */}
        <Carte>
          <EnTeteCarte
            titre="Comptes actifs"
            sousTitre="Clients et prospects qualifiés, du plus récemment modifié au plus ancien"
            action={
              <Link
                href="/comptes"
                className="flex items-center gap-1 text-xs text-marque-300 transition-colors hover:text-marque-100"
              >
                Tout voir <ArrowRight className="size-3" />
              </Link>
            }
          />
          {comptesActifs.length === 0 ? (
            <EtatVide
              icone={<Building2 className="size-5" />}
              titre="Aucun compte actif"
              description="Les comptes au statut Client ou Prospect qualifié apparaîtront ici."
            />
          ) : (
            <ul className="divide-y divide-bordure">
              {comptesActifs.map((compte) => {
                const statut = lireReferentiel(STATUTS_COMPTE, compte.statut);
                return (
                  <li key={compte.id}>
                    <Link
                      href={`/comptes/${compte.id}`}
                      className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-white/[0.03]"
                    >
                      <Avatar texte={compte.nom.slice(0, 2).toUpperCase()} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-texte">
                          {compte.nom}
                        </p>
                        <p className="truncate text-xs text-texte-doux">
                          {compte.secteur ?? "Secteur non renseigné"}
                          {compte.ville ? ` · ${compte.ville}` : ""}
                        </p>
                      </div>
                      <span className="hidden shrink-0 text-xs text-texte-doux sm:block">
                        {formaterNombre(compte._count.contacts)} contact
                        {compte._count.contacts > 1 ? "s" : ""}
                      </span>
                      <Badge ton={statut.ton} petit title={statut.aide}>
                        {statut.libelle}
                      </Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>
      </div>
    </>
  );
}

// -----------------------------------------------------------------------------
//  Composants locaux
// -----------------------------------------------------------------------------

const BARRES_PAR_TON: Record<string, string> = {
  neutre: "bg-texte-faible",
  info: "bg-marque-400",
  accent: "bg-marque",
  succes: "bg-succes",
  attention: "bg-attention",
  danger: "bg-danger",
  premium: "bg-accent-profond",
};

