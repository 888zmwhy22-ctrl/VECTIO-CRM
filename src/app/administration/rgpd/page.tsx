/**
 * =============================================================================
 *  Conservation RGPD — candidats et, depuis le lot I6, contacts (GERER_RGPD)
 * =============================================================================
 *  RIEN N'EST AUTOMATIQUE. Cet écran ne fait que montrer les échéances : les
 *  candidats dont la conservation est échue, ceux dont elle le sera dans les
 *  60 jours, et les anonymisations déjà faites. Chaque décision — renouveler,
 *  prolonger avec un motif, anonymiser — est prise ici, à la main, par un
 *  administrateur.
 *
 *  La barrière est dans le service (`listerConservation` refuse un autre
 *  rôle) ; le « page introuvable » n'est qu'une politesse.
 *
 *  LOT I6 : la même chose pour les CONTACTS — durée réglable (36 mois par
 *  défaut), échus, sous préavis, anonymisés, avec prolongation et
 *  anonymisation en sélection. Service : `rgpd-contacts.ts`.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarClock, ShieldCheck, ShieldOff, UserX } from "lucide-react";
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
import { ETAPES_RECRUTEMENT, STATUTS_CANDIDAT, STATUTS_CONTACT, libelle } from "@/lib/referentiels";
import {
  CE_QUI_EST_EFFACE_CONTACT,
  CE_QUI_RESTE_CONTACT,
  LIGNES_MAX_CONSERVATION,
  listerConservationContacts,
  type LigneConservationContact,
} from "@/lib/services/rgpd-contacts";
import {
  DUREE_CONSERVATION_CONTACT_MAX_MOIS,
  DUREE_CONSERVATION_CONTACT_MOIS,
  DUREE_CONSERVATION_CONTACT_MIN_MOIS,
} from "@/lib/conservation-contacts";
import {
  FormulaireDureeConservation,
  TableauConservationContacts,
  type LigneConservationContactAffichee,
} from "@/app/administration/rgpd/conservation-contacts";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate, formaterDateHeure, nomComplet } from "@/lib/utils";
import { ModeleInformation } from "@/app/administration/rgpd/modele-information";
import { lireReglageInformation } from "@/lib/services/information-rgpd";
import {
  TableauConservation,
  type LigneConservationAffichee,
} from "@/app/administration/rgpd/conservation-candidats";

export const metadata: Metadata = { title: "Conservation RGPD" };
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

/** Une ligne de contact, prête à lire. */
function versAffichageContact(ligne: LigneConservationContact): LigneConservationContactAffichee {
  const depart = ligne.depart;
  return {
    id: ligne.id,
    nom: nomComplet(ligne.prenom, ligne.nom),
    poste: ligne.intitulePoste,
    compte: ligne.compte?.nom ?? null,
    statut: libelle(STATUTS_CONTACT, ligne.statut),
    archive: ligne.archiveLe !== null,
    optOut: ligne.optOut,
    fin: formaterDate(ligne.finConservation),
    depart: !depart
      ? "—"
      : depart.nature === "ECHANGE"
        ? `Dernier échange venu de lui le ${formaterDate(depart.le)}`
        : depart.nature === "FIN_MISSION"
          ? `Fin de mission le ${formaterDate(depart.le)}`
          : `Collecté le ${formaterDate(depart.le)}, jamais répondu`,
    prolongation: ligne.conservationJusquau ? `Prolongé : ${ligne.conservationMotif ?? "sans motif"}` : null,
    responsable: ligne.proprietaire ? nomComplet(ligne.proprietaire.prenom, ligne.proprietaire.nom) : null,
  };
}

/** « 500 premiers sur 812 » : une liste coupée le dit. */
function plafond(affiches: number, total: number) {
  return total > affiches ? ` — les ${affiches} plus anciens sur ${total}` : "";
}

export default async function PageConservation() {
  const contexte = await contexteLecture();
  const [resultat, reglageInformation, resultatContacts] = await Promise.all([
    listerConservation(contexte),
    lireReglageInformation(contexte),
    listerConservationContacts(contexte),
  ]);
  if (!resultat.succes) notFound();

  const { echus, bientot, anonymises } = resultat.donnees;
  const contacts = resultatContacts.succes ? resultatContacts.donnees : null;

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-texte-doux" />
            Conservation RGPD
          </span>
        }
        sousTitre={`Candidats : ${DUREE_CONSERVATION_MOIS} mois après le dernier contact, sauf consentement renouvelé. Contacts : ${contacts?.dureeMois ?? DUREE_CONSERVATION_CONTACT_MOIS} mois après le dernier échange venu d'eux. Rien ne se fait sans vous.`}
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
                rienAFaire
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
                rienAFaire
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
              rienAFaire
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
        {/* Lot I6 : la conservation des CONTACTS. */}
        {contacts ? (
          <section id="contacts" className="scroll-mt-24 space-y-6 pt-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-texte">
                <UserX className="size-5 text-texte-doux" />
                Contacts
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-texte-doux">
                {contacts.dureeMois} mois à compter du dernier échange VENU du contact (appel décroché,
                email ou message reçu, rendez-vous tenu), de sa collecte s&apos;il n&apos;a jamais
                répondu, ou de la fin d&apos;une mission qu&apos;il suivait. Une relance sans
                réponse ne repousse rien. Pas d&apos;échéance pendant une mission en cours.
              </p>
            </div>

            <Carte>
              <EnTeteCarte
                titre="Durée de conservation des contacts"
                sousTitre="Elle s'applique à tous les contacts ; une prolongation motivée l'emporte, fiche par fiche."
              />
              <FormulaireDureeConservation
                dureeMois={contacts.dureeMois}
                min={DUREE_CONSERVATION_CONTACT_MIN_MOIS}
                max={DUREE_CONSERVATION_CONTACT_MAX_MOIS}
              />
            </Carte>

            <Carte className="overflow-hidden" data-section="contacts-echus">
              <EnTeteCarte
                titre={
                  <span className="flex items-center gap-2">
                    Contacts : conservation échue
                    <Badge ton={contacts.totalEchus > 0 ? "danger" : "neutre"} petit>
                      {contacts.totalEchus}
                    </Badge>
                  </span>
                }
                sousTitre={`À traiter : prolonger avec un motif, ou anonymiser${plafond(contacts.echus.length, contacts.totalEchus)}`}
              />
              <TableauConservationContacts
                lignes={contacts.echus.map(versAffichageContact)}
                vide={
                  <EtatVide
                    icone={<ShieldCheck className="size-5" />}
                    titre="Aucune conservation échue"
                    description="Tous les contacts sont dans leur délai."
                    rienAFaire
                  />
                }
                ceQuiEstEfface={CE_QUI_EST_EFFACE_CONTACT}
                ceQuiReste={CE_QUI_RESTE_CONTACT}
              />
            </Carte>

            <Carte className="overflow-hidden" data-section="contacts-bientot">
              <EnTeteCarte
                titre={
                  <span className="flex items-center gap-2">
                    Contacts : échéance dans les {PREAVIS_CONSERVATION_JOURS} jours
                    <Badge ton={contacts.totalBientot > 0 ? "attention" : "neutre"} petit>
                      {contacts.totalBientot}
                    </Badge>
                  </span>
                }
                sousTitre={`Un échange venu du contact d'ici là repousse l'échéance${plafond(
                  contacts.bientot.length,
                  contacts.totalBientot,
                )}`}
              />
              <TableauConservationContacts
                lignes={contacts.bientot.map(versAffichageContact)}
                vide={
                  <EtatVide
                    icone={<CalendarClock className="size-5" />}
                    titre="Aucune échéance proche"
                    description={`Aucun contact n'arrive à échéance dans les ${PREAVIS_CONSERVATION_JOURS} prochains jours.`}
                    rienAFaire
                  />
                }
                ceQuiEstEfface={CE_QUI_EST_EFFACE_CONTACT}
                ceQuiReste={CE_QUI_RESTE_CONTACT}
              />
            </Carte>

            <Carte>
              <EnTeteCarte
                titre="Contacts anonymisés"
                sousTitre={`Qui, quand — sans plus rien de la personne. Au plus ${LIGNES_MAX_CONSERVATION} lignes par liste ci-dessus ; les 50 dernières anonymisations ici.`}
              />
              {contacts.anonymises.length === 0 ? (
                <EtatVide
                  icone={<ShieldOff className="size-5" />}
                  titre="Aucune anonymisation"
                  description="Les contacts anonymisés apparaîtront ici."
                  rienAFaire
                />
              ) : (
                <ul className="divide-y divide-bordure">
                  {contacts.anonymises.map((contact) => (
                    <li key={contact.id}>
                      <Link
                        href={`/contacts/${contact.id}`}
                        className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm transition-colors hover:bg-survol"
                      >
                        <span className="text-texte">{formaterDateHeure(contact.anonymiseLe)}</span>
                        <span className="text-texte-doux">
                          par{" "}
                          {contact.anonymisePar
                            ? nomComplet(contact.anonymisePar.prenom, contact.anonymisePar.nom)
                            : "un administrateur"}
                        </span>
                        {contact.compte ? (
                          <Badge ton="neutre" petit>
                            {contact.compte.nom}
                          </Badge>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Carte>
          </section>
        ) : null}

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
