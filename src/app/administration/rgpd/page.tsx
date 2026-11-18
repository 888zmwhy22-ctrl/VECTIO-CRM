/**
 * =============================================================================
 *  Conservation des candidats (RGPD) — réservée au rôle ADMIN
 * =============================================================================
 *  RIEN N'EST AUTOMATIQUE. Cet écran ne fait que montrer les échéances : les
 *  candidats dont la conservation est échue, ceux dont elle le sera dans les
 *  60 jours, et les anonymisations déjà faites. Chaque décision — renouveler,
 *  prolonger avec un motif, anonymiser — est prise ici, à la main, par un
 *  administrateur.
 *
 *  La barrière est dans le service (`listerConservation` refuse un autre
 *  rôle) ; le « page introuvable » n'est qu'une politesse.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarClock, ShieldCheck, ShieldOff } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import {
  CE_QUI_EST_EFFACE,
  CE_QUI_RESTE,
  listerConservation,
  type LigneConservation,
} from "@/lib/services/rgpd-candidats";
import { DUREE_CONSERVATION_MOIS, PREAVIS_CONSERVATION_JOURS } from "@/lib/conservation";
import { ETAPES_RECRUTEMENT, STATUTS_CANDIDAT, libelle } from "@/lib/referentiels";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate, formaterDateHeure, nomComplet } from "@/lib/utils";
import { ModeleInformation } from "@/app/administration/rgpd/modele-information";
import { lireReglageInformation } from "@/lib/services/information-rgpd";
import {
  TableauConservation,
  type LigneConservationAffichee,
} from "@/app/administration/rgpd/conservation-candidats";

export const metadata: Metadata = { title: "Conservation des candidats" };
export const dynamic = "force-dynamic";

/** Ce que le tableau affiche d'une ligne : du texte prêt à lire. */
function versAffichage(ligne: LigneConservation): LigneConservationAffichee {
  // D'où part le délai de 24 mois : c'est ce qui permet de juger l'échéance.
  const depart =
    ligne.consentementLe && (!ligne.dernierContactLe || ligne.consentementLe > ligne.dernierContactLe)
      ? `Consentement du ${formaterDate(ligne.consentementLe)}`
      : ligne.dernierContactLe
        ? `Dernier contact le ${formaterDate(ligne.dernierContactLe)}`
        : `Collecté le ${formaterDate(ligne.dateCollecte)}, jamais contacté`;

  return {
    id: ligne.id,
    nom: nomComplet(ligne.prenom, ligne.nom),
    titre: ligne.titre,
    etape: libelle(ETAPES_RECRUTEMENT, ligne.etape),
    statut: ligne.statut === "EN_PROCESS" ? null : libelle(STATUTS_CANDIDAT, ligne.statut),
    archive: ligne.archiveLe !== null,
    optOut: ligne.optOut,
    fin: formaterDate(ligne.finConservation),
    depart,
    prolongation: ligne.conservationJusquau
      ? `Prolongé : ${ligne.conservationMotif ?? "sans motif"}`
      : null,
    responsable: ligne.proprietaire
      ? nomComplet(ligne.proprietaire.prenom, ligne.proprietaire.nom)
      : null,
  };
}

export default async function PageConservation() {
  const contexte = await contexteLecture();
  const [resultat, reglageInformation] = await Promise.all([
    listerConservation(contexte),
    lireReglageInformation(contexte),
  ]);
  if (!resultat.succes) notFound();

  const { echus, bientot, anonymises } = resultat.donnees;

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-texte-doux" />
            Conservation des candidats
          </span>
        }
        sousTitre={`Repère CNIL : ${DUREE_CONSERVATION_MOIS} mois après le dernier contact, sauf consentement renouvelé. Rien ne se fait sans vous.`}
      />

      <div className="max-w-6xl space-y-6 p-8">
        <div className="rounded-lg border border-bordure bg-surface-basse px-5 py-4 text-xs leading-relaxed text-texte-doux">
          <p>
            <span className="font-semibold text-texte">Aucune anonymisation automatique.</span>{" "}
            L&apos;outil calcule les échéances et vous les montre ici ; c&apos;est vous qui
            décidez, candidat par candidat ou par sélection : renouveler le consentement,
            prolonger en écrivant pourquoi, ou anonymiser. Une anonymisation efface
            l&apos;identité, les textes libres et les fichiers, mais garde les chiffres du
            recrutement.
          </p>
        </div>

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre={
              <span className="flex items-center gap-2">
                Conservation échue
                <Badge ton={echus.length > 0 ? "danger" : "neutre"} petit>
                  {echus.length}
                </Badge>
              </span>
            }
            sousTitre="À traiter : renouveler, prolonger avec un motif, ou anonymiser"
          />
          <TableauConservation
            lignes={echus.map(versAffichage)}
            vide={
              <EtatVide
                icone={<ShieldCheck className="size-5" />}
                titre="Aucune conservation échue"
                description="Tous les candidats sont dans leur délai."
              />
            }
            ceQuiEstEfface={CE_QUI_EST_EFFACE}
            ceQuiReste={CE_QUI_RESTE}
          />
        </Carte>

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre={
              <span className="flex items-center gap-2">
                Échéance dans les {PREAVIS_CONSERVATION_JOURS} jours
                <Badge ton={bientot.length > 0 ? "attention" : "neutre"} petit>
                  {bientot.length}
                </Badge>
              </span>
            }
            sousTitre="Le bon moment pour redemander son accord au candidat"
          />
          <TableauConservation
            lignes={bientot.map(versAffichage)}
            vide={
              <EtatVide
                icone={<CalendarClock className="size-5" />}
                titre="Aucune échéance proche"
                description={`Rien n'arrive à échéance dans les ${PREAVIS_CONSERVATION_JOURS} prochains jours.`}
              />
            }
            ceQuiEstEfface={CE_QUI_EST_EFFACE}
            ceQuiReste={CE_QUI_RESTE}
          />
        </Carte>

        <Carte>
          <EnTeteCarte
            titre="Anonymisations passées"
            sousTitre="La preuve de ce qui a été fait : qui, quand — sans plus rien de la personne"
          />
          {anonymises.length === 0 ? (
            <EtatVide
              icone={<ShieldOff className="size-5" />}
              titre="Aucune anonymisation"
              description="Les candidats anonymisés apparaîtront ici."
            />
          ) : (
            <ul className="divide-y divide-bordure">
              {anonymises.map((candidat) => (
                <li key={candidat.id}>
                  <Link
                    href={`/candidats/${candidat.id}`}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm transition-colors hover:bg-survol"
                  >
                    <span className="text-texte">{formaterDateHeure(candidat.anonymiseLe)}</span>
                    <span className="text-texte-doux">
                      par{" "}
                      {candidat.anonymisePar
                        ? nomComplet(candidat.anonymisePar.prenom, candidat.anonymisePar.nom)
                        : "un administrateur"}
                    </span>
                    <Badge ton="neutre" petit>
                      {libelle(ETAPES_RECRUTEMENT, candidat.etape)}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Carte>
        {/* Lot 10e : le texte qui informe les candidats sourcés (article 14). */}
        {reglageInformation.succes ? (
          // L'ancre que vise « Renseigner le contact RGPD » depuis l'email d'un candidat.
          <Carte id="modele-information" className="scroll-mt-24">
            <EnTeteCarte
              titre="Email d'information des candidats sourcés"
              sousTitre={
                reglageInformation.donnees.modifieLe
                  ? `Modifié le ${formaterDateHeure(reglageInformation.donnees.modifieLe)}${
                      reglageInformation.donnees.modifiePar ? ` par ${reglageInformation.donnees.modifiePar}` : ""
                    }`
                  : "Modèle livré, jamais modifié. Il part après un aperçu et un clic, jamais tout seul."
              }
            />
            <ModeleInformation
              objet={reglageInformation.donnees.objet}
              corps={reglageInformation.donnees.corps}
              contactRgpd={reglageInformation.donnees.contactRgpd}
            />
          </Carte>
        ) : null}
      </div>
    </>
  );
}
