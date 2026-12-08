/**
 * =============================================================================
 *  Les tableaux de bord financiers
 * =============================================================================
 *  TROIS ÉCRANS, LES MÊMES CHIFFRES — comme le pilotage du lot 5, et pour la
 *  même raison (règle 21) : la direction, le responsable d'agence et
 *  l'ingénieur d'affaires regardent le même `lireChiffresFinanciers`, avec un
 *  périmètre différent. Trois pages qui recalculeraient chacune leur CA
 *  finiraient par en afficher trois.
 *
 *  CELUI-CI EST OUVERT À TOUT LE MONDE, à la différence de l'explorateur et de
 *  l'écran de rapprochement. C'est voulu, et c'est le point 7 du lot : un
 *  ingénieur d'affaires doit voir le CA et la marge de SES missions, ses CRA
 *  manquants et ses factures en retard — sinon il n'a aucun moyen d'agir, et
 *  les contrôles ne servent qu'à faire des reproches en réunion. Le
 *  cloisonnement fait tout le travail : le périmètre borne ce qu'il voit, et
 *  la marge RÉELLE lui reste masquée (règle 19).
 *
 *  DEUX FENÊTRES, TOUJOURS : le mois en cours et l'année. « Le chiffre
 *  d'affaires » ne veut rien dire sans période, et ce sont les deux que l'on
 *  regarde — l'un pour savoir où l'on en est, l'autre pour savoir si l'année
 *  est faite.
 *
 *  LA COMPARAISON EST CELLE DE LA PÉRIODE PRÉCÉDENTE, affichée sous chaque
 *  tuile du mois : un chiffre seul ne dit pas s'il est bon.
 * =============================================================================
 */

import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  Banknote,
  Clock,
  FileWarning,
  Hourglass,
  Percent,
  Receipt,
  TrendingUp,
  Users,
} from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { SelecteurPortee } from "@/components/layout/selecteur-portee";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EnTeteCarte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import { TuileFinanciere } from "@/components/pilotage/tuile-financiere";
import { infosEntite, lirePortee, libellePortee, PARAMETRE_PORTEE, PORTEES } from "@/lib/entite";
import { bornesDeLAnnee, bornesDuMoisDe } from "@/lib/finance/valeurs";
import { lireAlertesFinancieres } from "@/lib/services/alertes";
import {
  aPorteeGroupe,
  peutVoirCouts,
  peutVoirVueDirection,
  vuePilotageAutorisee,
} from "@/lib/services/droits";
import {
  lireChiffresFinanciers,
  SANS_ACTIVITE,
  lireFinancesParAgence,
  lireFinancesParEntite,
  lireFinancesParPersonne,
  lirePrevisionnelFinancier,
  lireTopClients,
  type ChiffresFinanciers,
  type PrevisionFinanciere,
} from "@/lib/services/pilotage";
import { listerAgences } from "@/lib/services/agences";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { libellePermission } from "@/lib/permissions";
import type { EntreeReferentiel } from "@/lib/referentiels";


type Vue = "affaires" | "equipe" | "direction";

const VUES = [
  { valeur: "affaires", libelle: "Mes affaires", ton: "info" },
  { valeur: "equipe", libelle: "Mon équipe", ton: "accent" },
  { valeur: "direction", libelle: "Direction", ton: "premium" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Un montant en centimes, en euros entiers : c'est l'échelle qu'on lit. */
function euros(centimes: number | null): number | null {
  return centimes === null ? null : Math.round(centimes / 100);
}

/** Des centièmes de jour en jours, avec une décimale. */
function jours(centiemes: number): number {
  return Math.round(centiemes) / 100;
}

/**
 * Ce qu'une tuile de CA facturé dit SOUS son montant : le nombre de factures
 * comptées, et ce qui ne l'est pas.
 *
 * UNE FACTURE NON RAPPROCHÉE NE DOIT PAS DISPARAÎTRE EN SILENCE. Le défaut que
 * cette fonction corrige se voyait au premier coup d'œil sur le jeu de
 * démonstration : la tuile du mois annonçait « 0 € · 0 facture émise ce mois »
 * alors qu'une facture de 4 500 € avait bien été émise — simplement rattachée
 * à aucune mission. Le bloc « Principaux clients » le disait, mais pour
 * l'ANNÉE, et personne ne lit le bas d'un écran pour comprendre le haut.
 *
 * Rien n'est ajouté pour qui n'a pas la lecture totale : `null` veut dire que
 * ces factures ne sont pas dans son périmètre, et annoncer « 0 non affecté »
 * laisserait croire qu'il n'y en a pas.
 */
function precisionFacturation(chiffres: {
  facturesComptees: number;
  caNonAffecteHtCentimes: number | null;
}): string {
  const comptees = `${formaterNombre(chiffres.facturesComptees)} facture(s) comptée(s)`;
  const nonAffecte = chiffres.caNonAffecteHtCentimes;
  if (nonAffecte === null || nonAffecte <= 0) return comptees;
  return `${comptees} · ${formaterNombre(euros(nonAffecte) ?? 0)} € non affectés`;
}

/** L'écart entre deux montants, prêt pour une tuile. */
function ecart(valeur: number | null, reference: number | null, moinsEstMieux = false) {
  if (valeur === null || reference === null) return null;
  const brut = valeur - reference;
  return {
    ecart: brut,
    pourcent: reference === 0 ? null : Math.round((brut / Math.abs(reference)) * 100),
    favorable: brut === 0 ? null : moinsEstMieux ? brut < 0 : brut > 0,
  };
}

export async function OngletFinance({
  parametres,
  onglets,
}: {
  parametres: { vue?: string; portee?: string; agence?: string; bm?: string; annee?: string };
  onglets: ReactNode;
}) {
  const [moi, contexte] = await Promise.all([utilisateurCourant(), contexteLecture()]);

  // Sans identité, il n'y a aucun périmètre et donc rien à piloter.
  if (!moi) notFound();

  const portee = lirePortee(parametres.portee, contexte.entite);
  const vueDemandee: Vue = VUES.some((entree) => entree.valeur === parametres.vue)
    ? (parametres.vue as Vue)
    : moi.habilitation.vuePilotage;

  // La regle de role vit dans la matrice, pas dans l ecran (regle 15).
  const vue: Vue = vuePilotageAutorisee(vueDemandee, contexte, moi.habilitation.vuePilotage);

  const maintenant = new Date();
  const mois = bornesDuMoisDe(maintenant);
  const annee = bornesDeLAnnee(maintenant);
  // Le mois précédent, pour la comparaison affichée sous les tuiles du mois.
  const moisPasse = bornesDuMoisDe(new Date(maintenant.getFullYear(), maintenant.getMonth() - 1, 15));

  const base = {
    portee,
    agenceId: parametres.agence || null,
    // « Mes affaires » se restreint à soi ; les autres vues laissent le filtre
    // décider. Le service intersecte toujours avec le périmètre.
    proprietaireId: vue === "affaires" ? moi.id : parametres.bm || null,
  };

  // L'année du prévisionnel : celle de l'adresse, sinon l'année en cours.
  const anneeDemandee = Number(parametres.annee);
  const anneePrevision =
    Number.isInteger(anneeDemandee) && anneeDemandee >= 2000 && anneeDemandee <= 2100
      ? anneeDemandee
      : maintenant.getFullYear();

  const voitTout = aPorteeGroupe(contexte);
  const voitLesCouts = peutVoirCouts(contexte);

  const [duMois, duMoisPasse, delAnnee, alertes, topClients, parPersonne, parAgence, parEntite, optionsAgences, prevision] =
    await Promise.all([
      // Sans les décomptes d'activité : l'onglet ne lit que l'argent.
      lireChiffresFinanciers({ ...base, ...mois }, contexte, maintenant, SANS_ACTIVITE),
      lireChiffresFinanciers({ ...base, ...moisPasse }, contexte, maintenant, SANS_ACTIVITE),
      lireChiffresFinanciers({ ...base, ...annee }, contexte, maintenant, SANS_ACTIVITE),
      lireAlertesFinancieres({ portee }, contexte, maintenant),
      lireTopClients({ ...base, ...annee }, contexte, maintenant),
      vue === "equipe"
        ? lireFinancesParPersonne({ ...base, ...annee }, contexte, maintenant)
        : Promise.resolve([]),
      vue === "direction"
        ? lireFinancesParAgence({ ...base, ...annee }, contexte, maintenant)
        : Promise.resolve([]),
      vue === "direction"
        ? lireFinancesParEntite({ ...base, ...annee }, contexte, maintenant)
        : Promise.resolve([]),
      listerAgences(),
      lirePrevisionnelFinancier({ ...base, annee: anneePrevision }, contexte, maintenant),
    ]);

  // Les liens d'année gardent les autres filtres de l'écran.
  const adresseAnnee = (cible: number) => {
    const suite = new URLSearchParams({ onglet: "finance" });
    for (const [cle, valeur] of Object.entries(parametres)) {
      if (cle !== "annee" && cle !== "onglet" && valeur) suite.set(cle, valeur);
    }
    suite.set("annee", String(cible));
    return `/tableau-de-bord?${suite.toString()}`;
  };

  // La vue « Direction » suppose de voir au-delà de son équipe : la proposer à
  // qui n'en a pas le droit afficherait son propre périmètre sous un titre
  // trompeur.
  const vuesAutorisees = VUES.filter(
    (entree) => entree.valeur !== "direction" || peutVoirVueDirection(contexte),
  );

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Finance"
        sousTitre={`${VUES.find((entree) => entree.valeur === vue)?.libelle} — ${libellePortee(portee)}. Mois en cours et année, sur votre périmètre.`}
        actions={
          <div className="flex items-center gap-2">
            {peutExporter(contexte) ? <BoutonsExport quoi="TABLEAU_FINANCE" titre="Tableau de bord — Finance" /> : null}
            <SelecteurPortee portee={portee} entiteActive={contexte.entite} />
          </div>
        }
      >
        <BarreFiltres
          filtres={[
            { parametre: "vue", libelle: "Vue", libelleVide: "Selon mon rôle", options: vuesAutorisees },
            ...(vue === "affaires"
              ? []
              : [
                  {
                    parametre: "agence",
                    libelle: "Agence",
                    libelleVide: "Toutes",
                    options: optionsAgences.map((agence) => ({
                      valeur: agence.id,
                      libelle: `${agence.nom} — ${infosEntite(agence.entite === "consulting" ? "consulting" : "mistral").libelle}`,
                      ton: "neutre" as const,
                    })),
                  },
                ]),
            {
              parametre: PARAMETRE_PORTEE,
              libelle: "Portée",
              libelleVide: `${infosEntite(contexte.entite).libelle} (entité active)`,
              options: PORTEES,
            },
          ]}
        />
      </EnTetePage>

      <div className="space-y-6 p-8">
        {/* ------------------------------------------------------------------ */}
        {/*  Le mois : ce qui se passe maintenant                              */}
        {/* ------------------------------------------------------------------ */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <TuileFinanciere
            icone={Receipt}
            libelle="CA facturé — mois"
            valeur={euros(duMois.caFactureHtCentimes)}
            suffixe="€"
            precision={precisionFacturation(duMois)}
            ton="marque"
            variation={ecart(
              euros(duMois.caFactureHtCentimes),
              euros(duMoisPasse.caFactureHtCentimes),
            )}
          />
          <TuileFinanciere
            icone={Clock}
            libelle="CA réalisé — mois"
            valeur={euros(duMois.caRealiseCentimes)}
            suffixe="€"
            precision={`${jours(duMois.joursProduitsCentiemes)} jours validés × TJM`}
            ton="premium"
            variation={ecart(
              euros(duMois.caRealiseCentimes),
              euros(duMoisPasse.caRealiseCentimes),
            )}
          />
          <TuileFinanciere
            icone={TrendingUp}
            libelle="CA prévisionnel"
            valeur={euros(delAnnee.caPrevisionnelCentimes)}
            suffixe="€"
            precision="Missions en cours d'ici leur fin, sur l'année — hors congés et fériés"
            ton="succes"
          />
          <TuileFinanciere
            icone={Hourglass}
            libelle="Encours échu"
            valeur={euros(delAnnee.encoursEchuCentimes)}
            suffixe="€"
            precision={
              delAnnee.retardLePlusAncienJours === null
                ? "Aucune facture en retard"
                : `${formaterNombre(delAnnee.facturesEnRetard)} facture(s), la plus ancienne depuis ${delAnnee.retardLePlusAncienJours} jours`
            }
            ton={delAnnee.encoursEchuCentimes > 0 ? "danger" : "neutre"}
          />
        </div>

        {prevision ? (
          <CartePrevisionnel
            prevision={prevision}
            precedente={adresseAnnee(prevision.annee - 1)}
            suivante={adresseAnnee(prevision.annee + 1)}
          />
        ) : null}

        {/* ------------------------------------------------------------------ */}
        {/*  L'année : si elle est faite                                       */}
        {/* ------------------------------------------------------------------ */}
        {/*
            CHAQUE INTITULÉ PORTE SA PÉRIODE, y compris quand le titre de
            section la donne déjà. Les quatre cartes du mois sont juste
            au-dessus : « 33 % du réalisé » se lisait à deux lignes d'un
            « CA réalisé — mois : 0 € », et rien ne disait que les deux
            chiffres ne parlaient pas de la même chose. Un intitulé se lit
            seul, pas avec le titre de sa section.
        */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <TuileFinanciere
            icone={Banknote}
            libelle="CA facturé — année"
            valeur={euros(delAnnee.caFactureHtCentimes)}
            suffixe="€"
            precision={`Du ${formaterDate(annee.du)} à aujourd'hui`}
            ton="marque"
          />
          <TuileFinanciere
            icone={Percent}
            libelle="Marge théorique — année"
            valeur={euros(delAnnee.margeTheoriqueCentimes)}
            suffixe="€"
            precision={
              delAnnee.margeTheoriquePourcent === null
                ? "Celle qu'on a vendue"
                : `${delAnnee.margeTheoriquePourcent} % du réalisé de l'année — celle qu'on a vendue`
            }
            ton="marque"
          />
          <TuileFinanciere
            icone={Percent}
            libelle="Marge réelle — année"
            valeur={euros(delAnnee.margeReelleCentimes)}
            suffixe="€"
            precision={
              delAnnee.margeReellePourcent === null
                ? "Celle qu'on a faite"
                : `${delAnnee.margeReellePourcent} % du réalisé de l'année — celle qu'on a faite`
            }
            ton="premium"
            motifInconnu={
              voitLesCouts
                ? "Aucun coût de paie synchronisé : la marge réelle n'est pas calculable."
                : `Réservé à la permission « ${libellePermission("FINANCE_VOIR_COUTS")} ».`
            }
          />
          <TuileFinanciere
            icone={Users}
            libelle="Taux d'occupation — année"
            valeur={delAnnee.tauxOccupation}
            suffixe="%"
            precision={`${formaterNombre(delAnnee.consultants)} consultant(s) · TJM moyen ${
              delAnnee.tjmMoyen === null ? "—" : `${formaterNombre(delAnnee.tjmMoyen)} €`
            }`}
            ton="succes"
            motifInconnu="Aucun jour produit sur l'année."
          />
        </div>

        {/* ------------------------------------------------------------------ */}
        {/*  Les cinq contrôles : ce sur quoi il faut agir                     */}
        {/* ------------------------------------------------------------------ */}
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="À traiter"
            sousTitre={`Contrôles du mois clos (${alertes.moisControle}). Ils signalent — rien n'est écrit, rien n'est relancé tout seul.`}
            action={
              <Badge ton={alertes.total === 0 ? "succes" : "attention"}>
                {alertes.total === 0 ? "Rien à signaler" : `${alertes.total} à traiter`}
              </Badge>
            }
          />

          {alertes.total === 0 ? (
            <EtatVide
              icone={<AlertTriangle className="size-5" />}
              titre="Rien à signaler"
              description="Les CRA sont rentrés, le travail est facturé, et aucune facture n'est en retard sur votre périmètre."
              rienAFaire
            />
          ) : (
            <div className="divide-y divide-bordure">
              <BlocAlerte
                titre="CRA manquants ou non validés"
                nombre={alertes.craManquants.length}
                lignes={alertes.craManquants.map((ligne) => ({
                  cle: `${ligne.mission.id}-${ligne.mois}`,
                  principal: `${ligne.mission.consultantNom} — ${ligne.mission.compteNom}`,
                  secondaire:
                    ligne.etat === "ABSENT"
                      ? `Aucun CRA remonté pour ${ligne.mois}`
                      : `CRA de ${ligne.mois} saisi mais non validé`,
                }))}
              />
              <BlocAlerte
                titre="Travail non facturé"
                nombre={alertes.nonFactures.length}
                lignes={alertes.nonFactures.map((ligne) => ({
                  cle: `${ligne.mission.id}-${ligne.mois}`,
                  principal: `${ligne.mission.consultantNom} — ${ligne.mission.compteNom}`,
                  secondaire: `${jours(ligne.joursCentiemes)} jours de ${ligne.mois}, soit ${formaterNombre(
                    euros(ligne.attenduCentimes) ?? 0,
                  )} € à facturer`,
                }))}
              />
              <BlocAlerte
                titre="Écarts entre facture et CRA"
                nombre={alertes.ecarts.length}
                lignes={alertes.ecarts.map((ligne) => ({
                  cle: `${ligne.mission.id}-${ligne.mois}`,
                  principal: `${ligne.mission.consultantNom} — ${ligne.mission.compteNom}`,
                  secondaire: `${formaterNombre(euros(ligne.factureCentimes) ?? 0)} € facturés pour ${formaterNombre(
                    euros(ligne.attenduCentimes) ?? 0,
                  )} € attendus (${ligne.sousFacture ? "sous-facturé" : "au-delà"} de ${formaterNombre(
                    Math.abs(euros(ligne.ecartCentimes) ?? 0),
                  )} €)`,
                }))}
              />
              <BlocAlerte
                titre="Factures échues non payées"
                nombre={alertes.impayees.length}
                lignes={alertes.impayees.map((ligne) => ({
                  cle: ligne.factureId,
                  principal: `${ligne.numero ?? "Sans numéro"} — ${ligne.compteNom ?? "Client inconnu"}`,
                  secondaire: `${formaterNombre(euros(ligne.resteCentimes) ?? 0)} € dus depuis ${ligne.joursDeRetard} jours (échéance ${formaterDate(ligne.echeanceLe)})`,
                }))}
              />
              <BlocAlerte
                titre="Missions sans CRA depuis plus d'un mois"
                nombre={alertes.missionsSansCra.length}
                lignes={alertes.missionsSansCra.map((ligne) => ({
                  cle: ligne.mission.id,
                  principal: `${ligne.mission.consultantNom} — ${ligne.mission.compteNom}`,
                  secondaire:
                    "Aucun temps déclaré sur les deux derniers mois clos : mission arrêtée sans clôture, ou consultant parti ?",
                }))}
              />
            </div>
          )}
        </Carte>

        {/* ------------------------------------------------------------------ */}
        {/*  Ce qui change d'une vue à l'autre                                 */}
        {/* ------------------------------------------------------------------ */}
        {vue === "direction" ? (
          <>
            <Carte className="overflow-hidden">
              <EnTeteCarte
                titre="Les deux entités"
                sousTitre="Sur l'année. C'est l'entité porteuse de la mission qui facture."
              />
              <TableauComparaison
                lignes={parEntite.map((ligne) => ({
                  cle: ligne.entite,
                  libelle: infosEntite(ligne.entite === "consulting" ? "consulting" : "mistral")
                    .libelle,
                  chiffres: ligne.chiffres,
                }))}
                voitLesCouts={voitLesCouts}
              />
            </Carte>

            <Carte className="overflow-hidden">
              <EnTeteCarte titre="Les agences" sousTitre="Sur l'année, agence porteuse de la mission." />
              <TableauComparaison
                lignes={parAgence
                  .filter(
                    (ligne) =>
                      ligne.chiffres.caFactureHtCentimes > 0 ||
                      ligne.chiffres.caRealiseCentimes > 0,
                  )
                  .map((ligne) => ({
                    cle: ligne.agence.id,
                    libelle: ligne.agence.nom,
                    chiffres: ligne.chiffres,
                  }))}
                voitLesCouts={voitLesCouts}
                vide="Aucune agence n'a de chiffre d'affaires sur la période."
              />
            </Carte>
          </>
        ) : null}

        {vue === "equipe" ? (
          <Carte className="overflow-hidden">
            <EnTeteCarte
              titre="Par ingénieur d'affaires"
              sousTitre="Sur l'année, pour les personnes de votre périmètre qui portent des affaires."
            />
            <TableauComparaison
              lignes={parPersonne.map((ligne) => ({
                cle: ligne.personne.id,
                libelle: nomComplet(ligne.personne.prenom, ligne.personne.nom),
                detail: ligne.personne.agence?.nom ?? null,
                chiffres: ligne.chiffres,
              }))}
              voitLesCouts={voitLesCouts}
              vide="Personne de votre périmètre ne porte d'affaire chiffrée sur la période."
            />
          </Carte>
        ) : null}

        {/* ------------------------------------------------------------------ */}
        {/*  Les clients qui pèsent                                            */}
        {/* ------------------------------------------------------------------ */}
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Principaux clients"
            sousTitre="Par chiffre d'affaires facturé sur l'année, dans votre périmètre."
            action={
              voitTout && delAnnee.caNonAffecteHtCentimes !== null
                ? delAnnee.caNonAffecteHtCentimes > 0
                  ? (
                      <BoutonLien href="/pilotage/rapprochement" variante="secondaire" taille="sm">
                        {formaterNombre(euros(delAnnee.caNonAffecteHtCentimes) ?? 0)} € non affectés
                      </BoutonLien>
                    )
                  : null
                : null
            }
          />
          {topClients.length === 0 ? (
            <EtatVide
              icone={<FileWarning className="size-5" />}
              titre="Aucune facture rapprochée"
              description="Les factures synchronisées doivent être rattachées à une mission pour entrer dans ces chiffres. Voir « À rapprocher »."
              action={<ActionEtatVide href="/pilotage/rapprochement">Rapprocher les factures</ActionEtatVide>}
            />
          ) : (
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>Client</Th>
                  <Th className="text-right">CA facturé (HT)</Th>
                  <Th className="text-right">Reste dû (TTC)</Th>
                  <Th className="text-right">Factures</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {topClients.map((client) => (
                  <LigneTableau key={client.compteId}>
                    <Td>
                      <a href={`/comptes/${client.compteId}`} className="hover:underline">
                        {client.nom}
                      </a>
                    </Td>
                    <Td className="text-right tabular-nums text-texte">
                      {formaterNombre(euros(client.htCentimes) ?? 0)} €
                    </Td>
                    <Td className="text-right tabular-nums text-texte-doux">
                      {client.resteCentimes === 0
                        ? "·"
                        : `${formaterNombre(euros(client.resteCentimes) ?? 0)} €`}
                    </Td>
                    <Td className="text-right tabular-nums text-texte-doux">{client.factures}</Td>
                  </LigneTableau>
                ))}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>

        {/* Les jours qu'on n'a pas su attribuer : jamais passés sous silence. */}
        {delAnnee.joursNonVentilesCentiemes > 0 ? (
          <p className="text-xs text-attention">
            {jours(delAnnee.joursNonVentilesCentiemes)} jours travaillés ne sont rattachés à aucune
            mission : ils comptent dans le taux d&apos;occupation, mais pas dans le CA réalisé.
            Voir « À rapprocher ».
          </p>
        ) : null}
      </div>
    </>
  );
}

/** Une famille d'alertes, avec les trois premières lignes et le reste compté. */
function BlocAlerte({
  titre,
  nombre,
  lignes,
}: {
  titre: string;
  nombre: number;
  lignes: { cle: string; principal: string; secondaire: string }[];
}) {
  if (nombre === 0) return null;
  // Trois lignes, et le reste annoncé : un écran qui déroule cinquante alertes
  // ne se lit pas, et l'écran doit tenir d'un coup d'œil (principe 4).
  const visibles = lignes.slice(0, 3);

  return (
    <div className="px-5 py-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-texte">{titre}</p>
        <Badge ton="attention" petit>
          {formaterNombre(nombre)}
        </Badge>
      </div>
      <ul className="space-y-1.5">
        {visibles.map((ligne) => (
          <li key={ligne.cle} className="text-sm">
            <span className="text-texte">{ligne.principal}</span>
            <span className="block text-xs text-texte-doux">{ligne.secondaire}</span>
          </li>
        ))}
      </ul>
      {nombre > visibles.length ? (
        <p className="mt-2 text-xs text-texte-faible">
          et {formaterNombre(nombre - visibles.length)} autre(s).
        </p>
      ) : null}
    </div>
  );
}

/**
 * La comparaison de plusieurs périmètres, en colonnes identiques.
 *
 * LES MÊMES COLONNES POUR LES TROIS DÉCOUPAGES — entités, agences, personnes —
 * parce que la question posée est la même : qui facture, qui produit, qui a de
 * la marge, qui a de l'encours. Trois tableaux différents obligeraient à
 * réapprendre la lecture à chaque carte.
 */
function TableauComparaison({
  lignes,
  voitLesCouts,
  vide = "Rien à comparer sur la période.",
}: {
  lignes: { cle: string; libelle: string; detail?: string | null; chiffres: Omit<ChiffresFinanciers, "activite"> }[];
  voitLesCouts: boolean;
  vide?: string;
}) {
  if (lignes.length === 0) {
    return <EtatVide icone={<FileWarning className="size-5" />} titre="Rien à comparer" description={vide} rienAFaire />;
  }

  return (
    <Tableau>
      <EnTeteTableau>
        <tr>
          <Th>Périmètre</Th>
          <Th className="text-right">CA facturé</Th>
          <Th className="text-right">CA réalisé</Th>
          <Th className="text-right">Marge théorique</Th>
          {voitLesCouts ? <Th className="text-right">Marge réelle</Th> : null}
          <Th className="text-right">Encours échu</Th>
          <Th className="text-right">Consultants</Th>
        </tr>
      </EnTeteTableau>
      <CorpsTableau>
        {lignes.map((ligne) => (
          <LigneTableau key={ligne.cle}>
            <Td>
              <p className="text-texte">{ligne.libelle}</p>
              {ligne.detail ? (
                <p className="text-xs text-texte-faible">{ligne.detail}</p>
              ) : null}
            </Td>
            <Td className="text-right tabular-nums text-texte">
              {formaterNombre(euros(ligne.chiffres.caFactureHtCentimes) ?? 0)} €
            </Td>
            <Td className="text-right tabular-nums text-texte-doux">
              {formaterNombre(euros(ligne.chiffres.caRealiseCentimes) ?? 0)} €
            </Td>
            <Td className="text-right tabular-nums text-texte-doux">
              {formaterNombre(euros(ligne.chiffres.margeTheoriqueCentimes) ?? 0)} €
              {ligne.chiffres.margeTheoriquePourcent !== null ? (
                <span className="ml-1 text-xs text-texte-faible">
                  {ligne.chiffres.margeTheoriquePourcent} %
                </span>
              ) : null}
            </Td>
            {voitLesCouts ? (
              <Td className="text-right tabular-nums text-texte-doux">
                {ligne.chiffres.margeReelleCentimes === null ? (
                  <span
                    className="text-texte-faible"
                    title="Aucun coût de paie synchronisé sur la période."
                  >
                    —
                  </span>
                ) : (
                  `${formaterNombre(euros(ligne.chiffres.margeReelleCentimes) ?? 0)} €`
                )}
              </Td>
            ) : null}
            <Td className="text-right tabular-nums text-texte-doux">
              {ligne.chiffres.encoursEchuCentimes === 0
                ? "·"
                : `${formaterNombre(euros(ligne.chiffres.encoursEchuCentimes) ?? 0)} €`}
            </Td>
            <Td className="text-right tabular-nums text-texte-doux">
              {ligne.chiffres.consultants}
            </Td>
          </LigneTableau>
        ))}
      </CorpsTableau>
    </Tableau>
  );
}

const NOMS_MOIS = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];

/**
 * Le prévisionnel de l'année, mois par mois (lot 16) : CA et marge brute que
 * les missions en cours, à démarrer et terminées produisent sur leurs jours
 * ouvrés. Calculé par `lirePrevisionnelFinancier` (pilotage.ts, règle 21).
 *
 * UN COÛT INCONNU N'EST JAMAIS UNE MARGE NULLE (règle 18) : le CA d'une
 * mission sans coût compte dans le CA, pas dans la marge, et la carte le dit.
 */
function CartePrevisionnel({
  prevision,
  precedente,
  suivante,
}: {
  prevision: PrevisionFinanciere;
  precedente: string;
  suivante: string;
}) {
  const montant = (centimes: number) => `${formaterNombre(euros(centimes) ?? 0)} €`;
  return (
    <Carte>
      <EnTeteCarte
        titre={`Prévisionnel ${prevision.annee}`}
        sousTitre="CA et marge brute prévus, mois par mois : TJM vendu × jours ouvrés de chaque mission."
        action={
          <div className="flex items-center gap-1">
            <BoutonLien href={precedente} taille="sm" aria-label="Année précédente">
              ← {prevision.annee - 1}
            </BoutonLien>
            <BoutonLien href={suivante} taille="sm" aria-label="Année suivante">
              {prevision.annee + 1} →
            </BoutonLien>
          </div>
        }
      />
      {prevision.missions === 0 ? (
        <EtatVide titre="Aucune mission sur cette année" description="Le prévisionnel se remplit avec les missions en cours, à démarrer ou terminées dans l'année." rienAFaire />
      ) : (
        <Tableau>
          <EnTeteTableau>
            <tr>
              <Th>Mois</Th>
              <Th className="text-right">CA prévisionnel</Th>
              <Th className="text-right">Marge brute prévisionnelle</Th>
            </tr>
          </EnTeteTableau>
          <CorpsTableau>
            {prevision.mois.map((ligne) => (
              <LigneTableau key={ligne.mois}>
                <Td>{NOMS_MOIS[ligne.mois - 1]}</Td>
                <Td className="text-right tabular-nums">{montant(ligne.caCentimes)}</Td>
                <Td className="text-right tabular-nums">{montant(ligne.margeCentimes)}</Td>
              </LigneTableau>
            ))}
            <LigneTableau>
              <Td className="font-semibold">Total {prevision.annee}</Td>
              <Td className="text-right font-semibold tabular-nums" data-export-chiffre="CA prévisionnel de l'année">
                {montant(prevision.caCentimes)}
              </Td>
              <Td className="text-right font-semibold tabular-nums" data-export-chiffre="Marge brute prévisionnelle de l'année">
                {montant(prevision.margeCentimes)}
              </Td>
            </LigneTableau>
          </CorpsTableau>
        </Tableau>
      )}
      {prevision.missionsSansCout > 0 || prevision.missionsSansFin > 0 ? (
        <div className="space-y-1 px-5 pb-4 pt-2 text-xs text-texte-doux">
          {prevision.missionsSansCout > 0 ? (
            <p>
              {formaterNombre(prevision.missionsSansCout)} mission(s) sans coût connu : leur CA
              ({montant(prevision.caSansCoutCentimes)}) compte dans le CA, pas dans la marge.
            </p>
          ) : null}
          {prevision.missionsSansFin > 0 ? (
            <p>
              {formaterNombre(prevision.missionsSansFin)} mission(s) sans date de fin, comptées
              jusqu&apos;au 31 décembre.
            </p>
          ) : null}
        </div>
      ) : null}
    </Carte>
  );
}
