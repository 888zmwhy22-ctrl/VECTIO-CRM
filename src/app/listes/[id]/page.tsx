/**
 * =============================================================================
 *  Vue de travail d'une liste de prospection (lot 9b)
 * =============================================================================
 *  TOUT CE QU'IL FAUT POUR APPELER QUELQU'UN, SANS OUVRIR SA FICHE. Les
 *  colonnes sont dans l'ordre du métier, qui n'est pas celui du modèle de
 *  données : Entreprise | Prospect | Poste | Information | Téléphone | Email |
 *  Localisation. On lit l'entreprise, on reconnaît la personne, on relit ce
 *  qu'on s'était dit, et on décroche.
 *
 *  LES MEMBRES VIENNENT DU SERVICE. Jusqu'au lot 9b, cette page lisait
 *  `db.liste.findUnique` avec ses `membres` : elle remontait donc TOUS les
 *  contacts rattachés, alors qu'ils suivent le périmètre depuis le lot 8
 *  (règle 17). Le cloisonnement vit dans `services/listes.ts`, où il vaut
 *  aussi pour l'API et l'assistant IA, qui n'ont pas d'écran.
 *
 *  CHAQUE ACTION DE LIGNE EST LIÉE PAR `.bind(null, …)` : une fonction fléchée
 *  fabriquée dans un composant serveur ne traverse pas la frontière vers un
 *  composant client, et le typecheck ne l'attrape pas — seul l'écran le dit
 *  (« pièges connus » d'AGENTS.md).
 * =============================================================================
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Users, ShieldOff, EyeOff, MapPin } from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ActionPrincipale, Carte, Avatar, EtatVide, BoutonLien, Vide, ActionEtatVide } from "@/components/ui/primitives";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { Pagination } from "@/components/ui/pagination";
import { SelecteurRapide } from "@/components/ui/selecteur-rapide";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import {
  Tableau,
  EnTeteTableau,
  CorpsTableau,
  LigneTableau,
  Th,
  Td,
} from "@/components/ui/tableau";
import {
  SENIORITES,
  STATUTS_CONTACT_PROPOSES,
  statutsContactSaisissables,
  TRIS_PROSPECTION,
  TRI_PROSPECTION_PAR_DEFAUT,
} from "@/lib/referentiels";
import { formaterDate, formaterNombre, initiales, nomComplet } from "@/lib/utils";
import { lireFicheListe, type MembreDeListe } from "@/lib/services/listes";
import { fichesModifiables } from "@/lib/services/perimetre";
import { listerListesModifiables } from "@/lib/services/listes";
import {
  BarreSelectionDansListe,
  CaseContact,
  CaseToutLaPage,
  FournisseurSelectionContacts,
} from "@/app/comptes/selection-contacts";
import { contexteLecture } from "@/lib/utilisateur-courant";
import {
  changerInformation,
  changerStatutDepuisListe,
  noterColdCall,
  poserRelance,
} from "@/app/listes/actions";
import { Coordonnee } from "./coordonnee";
import { Information } from "./information";
import { CelluleSurPlace } from "@/components/ui/cellule-sur-place";
import { SocietesContact } from "@/components/contacts/societes-contact";
import { lireChoixSocietesContact } from "@/lib/services/societes";
import { modifierChampContactSurPlace } from "@/app/contacts/actions";
import { GestesLigne } from "./gestes-ligne";
import { EnvoiFlunter } from "./envoi-flunter";
import { lireEnvoiFlunter } from "@/lib/services/flunter-envoi";
import { lireBmDeLaListe } from "@/lib/services/listes-par-bm";
import { BmDeLaListe } from "./bm-de-la-liste";

export const dynamic = "force-dynamic";

const PAR_PAGE = 25;

/**
 * La relance proposée par défaut : dans une semaine. C'est le rythme d'une
 * prospection — assez tard pour laisser la personne respirer, assez tôt pour
 * ne pas repartir de zéro. La date reste modifiable avant de valider.
 */
function dansUneSemaine(): string {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  // En heure LOCALE : `toISOString()` renverrait la veille pour un fuseau en
  // avance sur UTC (voir `jourLocal` dans les outils de test).
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const liste = await db.liste.findUnique({ where: { id }, select: { nom: true } });
  return { title: liste?.nom ?? "Liste introuvable" };
}

type ParametresRecherche = {
  q?: string;
  statut?: string;
  seniorite?: string;
  tri?: string;
  page?: string;
};

export default async function DetailListe({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametresRecherche>;
}) {
  const [{ id }, parametres] = await Promise.all([params, searchParams]);
  const page = Math.max(1, Number(parametres.page) || 1);
  const contexte = await contexteLecture();

  const [resultat, envoiFlunter, choixSocietes, bmDeLaListe] = await Promise.all([
    lireFicheListe(
      id,
      {
        recherche: parametres.q,
        statut: parametres.statut,
        seniorite: parametres.seniorite,
        tri: parametres.tri,
        page,
        parPage: PAR_PAGE,
      },
      contexte,
    ),
    // Lot « Flunter » : le bouton n'existe que si l'envoi est allumé, la clé
    // posée, et qu'on n'est pas en « voir comme ». Le service revérifie tout.
    lireEnvoiFlunter(id, contexte),
    // 11/12/2026 : les sociétés d'un contact se changent aussi d'ici.
    lireChoixSocietesContact(contexte),
    // Lot « Listes par BM » (16/12/2026) : le BM, la fin de la liste.
    lireBmDeLaListe(id, contexte),
  ]);
  if (!resultat.succes) notFound();

  const liste = resultat.donnees;
  const relanceProposeeLe = dansUneSemaine();

  // Lecture seule en « voir comme » (règle 15) : le service le refuserait,
  // l'écran ne propose donc pas d'écrire. `fichesModifiables` est la décision
  // du service, contacts libres compris (10/12/2026).
  const modifiables = await fichesModifiables(contexte, "CONTACT", liste.lignes.map((membre) => membre.contact));
  /** Vrai si cette personne peut écrire sur cette fiche-là. */
  function modifiable(membre: MembreDeListe): boolean {
    return modifiables.has(membre.contact.id);
  }

  // RETIRER OU DÉPLACER PLUSIEURS CONTACTS (audit « moins de clics », ligne
  // 13) : les cases n'existent que pour qui peut modifier CETTE liste — la
  // même décision que le service, rien en « voir comme ».
  const listesModifiables = await listerListesModifiables(contexte);
  const peutModifierLaListe = listesModifiables.some((autre) => autre.id === liste.id);
  const autresListes = listesModifiables.filter((autre) => autre.id !== liste.id);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Listes", href: "/listes" }, { libelle: liste.nom }]}
        titre={
          <span className="flex items-center gap-3">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: liste.couleur }}
            />
            {liste.nom}
          </span>
        }
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {formaterNombre(liste.demarchables)} contact
              {liste.demarchables > 1 ? "s" : ""} démarchable
              {liste.demarchables > 1 ? "s" : ""}
            </span>
            {/* Une opposition se voit TOUJOURS, même quand la personne est
                suivie par une autre équipe : ce n'est pas une information
                commerciale, c'est une protection (règle 4). */}
            {liste.opposes > 0 ? (
              <span className="flex items-center gap-1 text-danger">
                <ShieldOff className="size-3.5" />
                {formaterNombre(liste.opposes)} exclu{liste.opposes > 1 ? "s" : ""} (RGPD)
              </span>
            ) : null}
            {liste.horsPerimetre > 0 ? (
              <span
                title="Contacts suivis par des collaborateurs qui ne sont pas dans votre périmètre. Demandez-leur un transfert plutôt que de recréer les fiches."
                className="flex items-center gap-1 text-texte-faible"
              >
                <EyeOff className="size-3.5" />
                {formaterNombre(liste.horsPerimetre)} hors de votre périmètre
              </span>
            ) : null}
            <span className="text-texte-faible">
              · créée le {formaterDate(liste.creeLe)}
              {liste.creePar
                ? ` par ${nomComplet(liste.creePar.prenom, liste.creePar.nom)}`
                : ""}
            </span>
          </span>
        }
        actions={
          <>
            {/* Lot 10h : la page de modification n'avait aucun lien — le test
                des points d'accès l'a trouvée orpheline. */}
            <BoutonLien href={`/listes/${liste.id}/modifier`}>Modifier</BoutonLien>
            {/* « Ajouter depuis la base » (11/12/2026) : les filtres de Comptes
                & contacts remplissent CETTE liste, sans Excel. Absent pour qui
                ne peut pas la modifier, donc en « voir comme ». */}
            {peutModifierLaListe ? (
              <BoutonLien href={`/comptes?onglet=contacts&ajouterA=${liste.id}`}>Ajouter depuis la base</BoutonLien>
            ) : null}
            <ActionPrincipale href="/import">
              Alimenter par import
            </ActionPrincipale>
          </>
        }
      />

      <div className="space-y-6 p-8">
        {bmDeLaListe.actif ? (
          <BmDeLaListe
            listeId={liste.id}
            bm={bmDeLaListe.bm}
            termineeLe={bmDeLaListe.termineeLe}
            peutChangerBm={bmDeLaListe.peutChangerBm}
            peutTerminer={bmDeLaListe.peutTerminer}
            choix={bmDeLaListe.choix}
            flunter={bmDeLaListe.flunter}
            sortiesFlunter={bmDeLaListe.sortiesFlunter}
          />
        ) : null}
        {envoiFlunter.possible ? <EnvoiFlunter listeId={liste.id} dernierEnvoiLe={envoiFlunter.dernierEnvoiLe} /> : null}
        {liste.description ? (
          <p className="max-w-3xl text-sm leading-relaxed text-texte-doux">
            {liste.description}
          </p>
        ) : null}

        <BarreFiltres
          placeholderRecherche="Nom, entreprise, poste, ville, information…"
          filtres={[
            { parametre: "statut", libelle: "Statut", options: STATUTS_CONTACT_PROPOSES },
            { parametre: "seniorite", libelle: "Séniorité", options: SENIORITES },
            {
              parametre: "tri",
              libelle: "Tri",
              // L'ABSENCE de paramètre EST le tri par défaut : le proposer
              // aussi dans la liste afficherait deux fois la même chose.
              libelleVide: "Tri : à relancer d'abord",
              options: TRIS_PROSPECTION.filter(
                (tri) => tri.valeur !== TRI_PROSPECTION_PAR_DEFAUT,
              ),
            },
          ]}
        />

        <Carte className="overflow-visible">
          {liste.lignes.length === 0 ? (
            <EtatVide
              icone={<Users className="size-5" />}
              titre={
                parametres.q || parametres.statut || parametres.seniorite
                  ? "Aucun contact ne correspond"
                  : liste.horsPerimetre > 0
                    ? "Rien à travailler ici"
                    : "Liste vide"
              }
              description={
                parametres.q || parametres.statut || parametres.seniorite
                  ? "Élargissez la recherche ou retirez un filtre."
                  : liste.horsPerimetre > 0
                    ? "Cette liste contient des contacts, mais ils sont tous suivis par des collaborateurs hors de votre périmètre. Demandez un transfert plutôt que de recréer les fiches."
                    : "Importez un fichier en choisissant cette liste dans les options de l'assistant : tous les contacts du fichier y seront ajoutés."
              }
              action={
                parametres.q || liste.horsPerimetre > 0 ? undefined : (
                  <ActionEtatVide href="/import">
                    Aller à l&apos;import
                  </ActionEtatVide>
                )
              }
            />
          ) : (
            <FournisseurSelectionContacts>
            <Tableau enCartes>
              <EnTeteTableau>
                <tr>
                  {peutModifierLaListe ? (
                    <Th className="w-[3%]">
                      <CaseToutLaPage ids={liste.lignes.map((membre) => membre.contact.id)} />
                    </Th>
                  ) : null}
                  <Th className="w-[11%]">Entreprise</Th>
                  <Th className="w-[14%]">Prospect</Th>
                  <Th className="w-[12%]">Poste</Th>
                  <Th className={peutModifierLaListe ? "w-[14%]" : "w-[16%]"}>Information</Th>
                  <Th className="w-[10%]">Téléphone</Th>
                  <Th className="w-[12%]">Email</Th>
                  <Th className="w-[8%]">Localisation</Th>
                  {/* HUITIÈME ET DERNIÈRE COLONNE. Les sept précédentes sont
                      celles du lot (docs/PROMPTS-LOTS.md) ; celle-ci porte
                      les trois gestes qu'on fait depuis la ligne — changer le
                      statut, consigner l'appel, poser la relance. Le
                      sélecteur AFFICHE le statut en même temps qu'il le
                      change : une colonne de plus pour le relire serait la
                      même information deux fois. */}
                  <Th className="w-[16%]">Statut et gestes</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {liste.lignes.map((membre) => {
                  const { contact } = membre;
                  const nom = nomComplet(contact.prenom, contact.nom);
                  const peutEcrire = modifiable(membre);
                  // La localisation de la PERSONNE d'abord : un décideur basé
                  // à Lyon ne se rencontre pas comme un décideur à Paris. À
                  // défaut, la ville de son entreprise.
                  const ou = contact.localisation ?? contact.compte?.ville ?? null;

                  return (
                    <LigneTableau key={contact.id}>
                      {peutModifierLaListe ? (
                        <Td libelle="Sélection">
                          <CaseContact id={contact.id} nom={nom} />
                        </Td>
                      ) : null}
                      <Td libelle="Entreprise">
                        {contact.compte ? (
                          <Link
                            href={`/comptes/${contact.compte.id}`}
                            className="font-medium text-texte transition-colors hover:text-marque-texte"
                          >
                            {contact.compte.nom}
                          </Link>
                        ) : (
                          <Vide />
                        )}
                      </Td>

                      <Td libelle="Prospect">
                        <Link
                          href={`/contacts/${contact.id}`}
                          className="group flex items-center gap-2.5"
                        >
                          <Avatar texte={initiales(contact.prenom, contact.nom)} />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-texte transition-colors group-hover:text-marque-texte">
                              {nom}
                            </p>
                            <p className="text-xs text-texte-faible">
                              {contact.dernierContactLe
                                ? `vu le ${formaterDate(contact.dernierContactLe)}`
                                : "jamais contacté"}
                            </p>
                          </div>
                        </Link>
                        {/* 11/12/2026 : ses sociétés, sous son nom — la
                            huitième colonne reste la dernière. */}
                        <div className="mt-1.5">
                          <SocietesContact
                            contactId={contact.id}
                            societes={contact.societes.map((societe) => societe.societeCode)}
                            choix={choixSocietes}
                            modifiable={peutEcrire}
                            libelle={`Sociétés de ${nom}`}
                            compact
                          />
                        </div>
                      </Td>

                      <Td libelle="Poste" className="max-w-[200px]">
                        <CelluleSurPlace
                          valeur={contact.intitulePoste}
                          libelle={`Poste de ${nom}`}
                          modifiable={peutEcrire}
                          enregistrer={modifierChampContactSurPlace.bind(null, contact.id, "intitulePoste")}
                        />
                      </Td>

                      <Td libelle="Information">
                        <Information
                          valeurInitiale={contact.notes}
                          nom={nom}
                          modifiable={peutEcrire}
                          enregistrer={changerInformation.bind(null, liste.id, contact.id)}
                        />
                      </Td>

                      <Td libelle="Téléphone" className="max-w-[180px]">
                        {/* Le fixe se renseigne toujours sur place ; le mobile
                            aussi, dès qu'il existe (10/12/2026). */}
                        <div className="flex min-w-0 flex-col gap-0.5 text-xs">
                          {contact.telephone || !contact.mobile ? (
                            <CelluleSurPlace
                              valeur={contact.telephone}
                              genre="telephone"
                              libelle={`Téléphone de ${nom}`}
                              modifiable={peutEcrire}
                              affichage={contact.telephone ? <Coordonnee valeur={contact.telephone} genre="telephone" nom={nom} /> : undefined}
                              enregistrer={modifierChampContactSurPlace.bind(null, contact.id, "telephone")}
                            />
                          ) : null}
                          {contact.mobile ? (
                            <CelluleSurPlace
                              valeur={contact.mobile}
                              genre="telephone"
                              libelle={`Mobile de ${nom}`}
                              modifiable={peutEcrire}
                              affichage={<Coordonnee valeur={contact.mobile} genre="mobile" nom={nom} />}
                              enregistrer={modifierChampContactSurPlace.bind(null, contact.id, "mobile")}
                            />
                          ) : null}
                        </div>
                      </Td>

                      <Td libelle="Email" className="max-w-[220px]">
                        <div className="flex min-w-0 items-center gap-1.5 text-xs">
                          <CelluleSurPlace
                            valeur={contact.email}
                            genre="email"
                            libelle={`Email de ${nom}`}
                            modifiable={peutEcrire}
                            affichage={contact.email ? <Coordonnee valeur={contact.email} genre="email" nom={nom} /> : undefined}
                            enregistrer={modifierChampContactSurPlace.bind(null, contact.id, "email")}
                          />
                          {contact.linkedinUrl ? (
                            <a
                              href={contact.linkedinUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Profil LinkedIn de ${nom}`}
                              className="shrink-0 text-texte-faible transition-colors hover:text-marque-texte"
                            >
                              <IconeLinkedin className="size-3.5" />
                            </a>
                          ) : null}
                        </div>
                      </Td>

                      <Td libelle="Localisation" className="max-w-[160px]">
                        {ou ? (
                          <span className="flex items-center gap-1.5 text-xs text-texte-doux">
                            <MapPin className="size-3.5 shrink-0 text-texte-faible" />
                            <span className="truncate">{ou}</span>
                          </span>
                        ) : (
                          <Vide />
                        )}
                      </Td>

                      <Td libelle="Statut">
                        <div className="flex w-full flex-col items-end gap-1">
                          <SelecteurRapide
                            valeurInitiale={contact.statut}
                            options={statutsContactSaisissables(contact.statut)}
                            libelle={`Statut de ${nom}`}
                            desactive={!peutEcrire}
                            largeur="w-full"
                            enregistrer={changerStatutDepuisListe.bind(
                              null,
                              liste.id,
                              contact.id,
                            )}
                          />
                          <GestesLigne
                            nom={nom}
                            modifiable={peutEcrire}
                            relanceProposeeLe={relanceProposeeLe}
                            noterAppel={noterColdCall.bind(null, liste.id, contact.id)}
                            poserRelance={poserRelance.bind(null, liste.id, contact.id)}
                          />
                        </div>
                      </Td>
                    </LigneTableau>
                  );
                })}
              </CorpsTableau>
            </Tableau>
            {peutModifierLaListe ? <BarreSelectionDansListe listeId={liste.id} autresListes={autresListes} /> : null}
            </FournisseurSelectionContacts>
          )}
        </Carte>

        <Pagination
          total={liste.total}
          page={liste.page}
          parPage={liste.parPage}
          nombrePages={Math.max(1, Math.ceil(liste.total / liste.parPage))}
          parametres={parametres}
        />
      </div>
    </>
  );
}
