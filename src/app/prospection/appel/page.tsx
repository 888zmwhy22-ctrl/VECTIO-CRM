/**
 * =============================================================================
 *  Mode appel (lot 10c, maquette ModeAppel.dc.html)
 * =============================================================================
 *  UNE SESSION D'APPELS EST UNE ADRESSE : les critères de la base, plus
 *  l'heure de début (`depuis`). Rien n'est stocké (choix de Louis,
 *  12/11/2026) — voir `lireSessionAppel`. Sans heure de début, la page la
 *  pose et se recharge : c'est l'instant où la session commence.
 *
 *  UN SEUL ÉCRAN EN DEUX PARTIES (décision de Louis du 09/12/2026, « simple
 *  comme mon ancien fichier Excel ») : à gauche LA LISTE des gens à appeler,
 *  une ligne par personne, qui défile seule ; à droite la carte du contact en
 *  cours — historique, téléphone en gros, résultats en un clic, note rapide,
 *  date de relance. Un résultat enregistré charge le suivant. La page, elle,
 *  ne défile pas : tout tient dans l'écran.
 *
 *  Trois filtres visibles (« Liste », « À appeler », la recherche) ; les
 *  autres, les filtres enregistrés, les listes et l'export sont repliés dans
 *  « Plus de filtres ». Changer un critère réécrit l'adresse sans `depuis` :
 *  c'est une nouvelle session — mais les appelés du jour restent grisés.
 * =============================================================================
 */

import { EtiquetteRegionProspect } from "@/components/prospection/etiquette-region";
import { SocietesContact } from "@/components/contacts/societes-contact";
import { lireChoixSocietesContact } from "@/lib/services/societes";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { addDays, format, setHours, setMinutes } from "date-fns";
import { ChevronLeft, ChevronRight, Mail, PartyPopper, Phone } from "lucide-react";
import { GestionListes } from "@/app/contacts/[id]/gestion-listes";
import { db } from "@/lib/db";
import { peutExporter } from "@/lib/services/exports";
import { listerFiltresProspection } from "@/lib/services/filtres-prospection";
import { ContexteProspect } from "@/components/prospection/contexte-prospect";
import { PourAccrocher } from "@/components/prospection/pour-accrocher";
import { lireAideAppel } from "@/lib/services/aide-appel";
import { lireAvantAppel } from "@/lib/services/avant-appel";
import { AvantAppelCarte } from "@/app/prospection/appel/avant-appel";
import { relectureFlunterPossible } from "@/lib/services/flunter-envoi";
import { RelectureFlunter } from "@/components/flunter/relecture-flunter";
import { listerAppelsInconnus } from "@/lib/services/flunter-inconnus";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { ListeAppel } from "./liste-appel";
import { lireFiltresBase, PORTEUR_NON_ATTRIBUES, resoudreMoi, versRequete, type FiltresBase } from "@/lib/filtres-prospection";
import {
  ISSUES_APPEL,
  libelle,
  METIERS_PROSPECT,
  SENIORITES,
  STATUTS_SELECTION_PROSPECTION,
} from "@/lib/referentiels";
import { lireOptionsFiltresProspection, lireSessionAppel } from "@/lib/services/prospection";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { cn, initiales, nomComplet } from "@/lib/utils";
import { enregistrerAppel } from "../actions";
import { CarteAppel } from "./carte-appel";
import { InterlocuteurRapide } from "./interlocuteur-rapide";
import { CelluleSurPlace } from "@/components/ui/cellule-sur-place";
import { fichesModifiables } from "@/lib/services/perimetre";
import { modifierChampContactSurPlace } from "@/app/contacts/actions";
import { FiltresProspection } from "../filtres";
import { ListeDepuisSelection } from "../liste-depuis-selection";
import { peutRepartirLesListes } from "@/lib/services/listes-par-bm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mode appel" };

type Parametres = Record<string, string | string[] | undefined>;

function un(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

/** Ce que la session appelle, en une ligne : « Aujourd'hui · Data & IA · Île-de-France ». */
function resumeDesCriteres(filtres: FiltresBase, nomListe: string | null): string {
  const morceaux = [
    libelle(STATUTS_SELECTION_PROSPECTION, filtres.statut),
    nomListe ? `Liste « ${nomListe} »` : null,
    filtres.porteurId === PORTEUR_NON_ATTRIBUES ? "Non attribués" : filtres.porteurId ? "Mes contacts" : null,
    ...filtres.metiers.map((m) => libelle(METIERS_PROSPECT, m)),
    ...filtres.secteurs,
    filtres.localisation,
    ...filtres.seniorites.map((s) => libelle(SENIORITES, s)),
    filtres.recherche ? `« ${filtres.recherche} »` : null,
  ].filter(Boolean);
  return morceaux.join(" · ");
}

export default async function ModeAppelPage({ searchParams }: { searchParams: Promise<Parametres> }) {
  const brut = await searchParams;
  const contexte = await contexteLecture();
  const lus = resoudreMoi(lireFiltresBase(brut), contexte.utilisateurId);
  // UNE LISTE QUI N'EXISTE PLUS NE FILTRE PAS EN SILENCE (09/12/2026) : un
  // filtre enregistré sur une liste supprimée rendait une session vide, et le
  // filtre « Liste » affichait « Toutes les listes ».
  const listeConnue = lus.listeId ? await db.liste.findUnique({ where: { id: lus.listeId }, select: { id: true, nom: true } }) : null;
  const filtres: FiltresBase = lus.listeId && !listeConnue ? { ...lus, listeId: null } : lus;
  const requete = versRequete(filtres);
  const depuisBrut = un(brut.depuis);
  const contactDemande = un(brut.contact) ?? null;
  // Lot E : les contacts passés sans appel (« Suivant »), renvoyés en fin de file.
  const passes = (un(brut.passes) ?? "").split(",").filter(Boolean).slice(0, 200);

  // La session commence ici : on pose son heure de début dans l'adresse.
  const depuis = depuisBrut ? new Date(depuisBrut) : null;
  if (!depuis || Number.isNaN(depuis.getTime()) || un(brut.porteur) === "moi") {
    const p = new URLSearchParams(requete);
    p.set("depuis", depuis && !Number.isNaN(depuis.getTime()) ? depuis.toISOString() : new Date().toISOString());
    if (contactDemande) p.set("contact", contactDemande);
    if (passes.length > 0) p.set("passes", passes.join(","));
    redirect(`/prospection/appel?${p.toString()}`);
  }

  const [session, options, enregistres, listes, inconnus, choixSocietes] = await Promise.all([
    lireSessionAppel(filtres, { debut: depuis, contactId: contactDemande, passes }, contexte),
    lireOptionsFiltresProspection(contexte),
    listerFiltresProspection(contexte),
    db.liste.findMany({ orderBy: { nom: "asc" }, select: { id: true, nom: true, couleur: true } }),
    // Lot « Flunter » : les appels passés à des inconnus, à transformer en fiches.
    listerAppelsInconnus(contexte),
    // 11/12/2026 : les sociétés du contact appelé se changent sur la carte.
    lireChoixSocietesContact(contexte),
  ]);

  const adresseAvecPasses = (liste: readonly string[]) => {
    const p = new URLSearchParams(requete);
    p.set("depuis", depuis.toISOString());
    if (liste.length > 0) p.set("passes", liste.join(","));
    return `/prospection/appel?${p.toString()}`;
  };
  const adresseSession = adresseAvecPasses(passes);
  // Sans base de prospection, terminer une session ramène à Ma journée.
  const adresseBase = "/tableau-de-bord?onglet=journee";
  // Lot 12 : l'export reste aux Founders (EXPORTER_DONNEES) ; le service décide.
  const exporter = peutExporter(contexte);
  const courant = session.courant;
  // Aide à l'appel (interrupteur `AIDE_APPEL`) : le panneau « Pour accrocher ».
  const aide = courant ? await lireAideAppel(courant.id, contexte) : null;
  // « Avant d'appeler » (08/12/2026) : tentatives et derniers échanges, avant le numéro.
  const avant = courant ? await lireAvantAppel(courant.id, contexte) : null;
  const rappelPropose = format(setMinutes(setHours(addDays(new Date(), 1), 9), 30), "yyyy-MM-dd'T'HH:mm");
  const resume = resumeDesCriteres(filtres, listeConnue?.nom ?? null);

  // Charger une ligne : l'adresse de la session, le contact en plus.
  const adresseContact = (id: string) => {
    const p = new URLSearchParams(requete);
    p.set("depuis", depuis.toISOString());
    if (passes.length > 0) p.set("passes", passes.join(","));
    p.set("contact", id);
    return `/prospection/appel?${p.toString()}`;
  };
  const rang = courant ? session.lignes.findIndex((ligne) => ligne.id === courant.id) : -1;
  const voisine = (decalage: number) => {
    const ligne = rang >= 0 ? session.lignes[rang + decalage] : undefined;
    return ligne ? adresseContact(ligne.id) : null;
  };
  const adresseSuivantSansAppeler =
    courant && session.suivantId ? adresseAvecPasses([...passes.filter((id) => id !== courant.id), courant.id]) : null;
  const telephone = courant ? courant.mobile || courant.telephone || null : null;
  // CORRIGER SANS QUITTER LA CARTE (audit « moins de clics », 10/12/2026) :
  // poste, numéros et email sur place, par le service de l'édition en liste.
  // Rien en « voir comme » ; un contact opposé ne se corrige pas d'ici.
  const corrigeable =
    !!courant && !courant.optOut && (await fichesModifiables(contexte, "CONTACT", [courant])).has(courant.id);
  const champCourant = (cle: string) => modifierChampContactSurPlace.bind(null, courant?.id ?? "", cle);
  const nomCourant = courant ? nomComplet(courant.prenom, courant.nom) : "";

  return (
    <>
      {/* Lot « Flunter » : relire ses appels pour que ceux passés dans Flunter
          sortent de la file (au plus une fois toutes les cinq minutes, jamais
          en « voir comme »). Depuis le 11/12/2026, APRÈS l'affichage : la
          session ne les attend plus, `RelectureFlunter` la rafraîchit. */}
      {relectureFlunterPossible(contexte) ? <RelectureFlunter /> : null}
      <header className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-bordure bg-surface-basse px-6 py-3">
        <Link href="/tableau-de-bord?onglet=journee" className="inline-flex items-center gap-1 text-sm text-marque-texte hover:text-marque-texte-fort">
          <ChevronLeft aria-hidden className="size-4" />
          Ma journée
        </Link>
        <div className="flex min-w-0 flex-col">
          <h1 className="text-base font-bold text-texte">Mode appel</h1>
          <span className="truncate text-xs text-texte-doux" data-resume-session="">{resume}</span>
        </div>
        <span className="text-sm text-texte-doux" data-position-session="">
          {session.position ? `Contact ${session.position} sur ${session.total}` : `${session.total} contact${session.total > 1 ? "s" : ""}`}
        </span>
        <div className="ml-auto flex items-center gap-5">
          <Compteur valeur={session.compteurs.appels} libelle="appels aujourd'hui" />
          <Compteur valeur={session.compteurs.decroches} libelle="décrochés" />
          <Compteur valeur={session.compteurs.rdv} libelle={`RDV posé${session.compteurs.rdv > 1 ? "s" : ""}`} ton="text-succes" />
          <BoutonLien href={adresseBase} variante="secondaire" taille="sm">
            Terminer
          </BoutonLien>
        </div>
      </header>

      {options ? (
        <section aria-label="Filtres" className="shrink-0 px-6 pt-3" id="criteres">
          <FiltresProspection
            options={options}
            enregistres={enregistres}
            perimetreTotal={session.perimetreTotal}
            adresseExport={exporter ? `/exports/prospection?${requete}` : null}
          />
          {/* 11/12/2026 : les critères en cours deviennent une liste, d'un clic.
              Rien en « voir comme » — le service le refuserait de toute façon. */}
          {contexte.observateur || !contexte.utilisateurId ? null : (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <ListeDepuisSelection requete={requete} />
              {/* Lot « Listes par BM » (16/12/2026) : répartir entre BM, avec
                  la recherche et la société en cours. Founders seulement. */}
              {peutRepartirLesListes(contexte) ? (
                <BoutonLien
                  href={`/listes/repartir?${new URLSearchParams({
                    ...(filtres.recherche ? { q: filtres.recherche } : {}),
                    ...(filtres.societe ? { societe: filtres.societe } : {}),
                  }).toString()}`}
                  data-repartir-entre-bm=""
                >
                  Répartir entre BM
                </BoutonLien>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {session.nonAffiches.total > 0 ? (
        // CE QUI EST CACHÉ, EN UNE LIGNE (décision de Louis du 09/12/2026) :
        // la différence avec Comptes & contacts s'explique d'elle-même, et
        // « sans téléphone » mène là où l'on complète les numéros.
        <p className="shrink-0 px-6 pt-2 text-xs text-texte-doux" data-non-affiches={session.nonAffiches.total}>
          {session.nonAffiches.total} contact{session.nonAffiches.total > 1 ? "s" : ""} non affiché
          {session.nonAffiches.total > 1 ? "s" : ""} :{" "}
          {session.nonAffiches.motifs.map((motif, index) => (
            <span key={`${motif.code}-${motif.libelle}`} data-motif-non-affiche={motif.code}>
              {index > 0 ? ", " : ""}
              {motif.code === "SANS_TELEPHONE" ? (
                <Link href="/comptes?onglet=contacts&telephone=sans" className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                  {motif.libelle}
                </Link>
              ) : (
                motif.libelle
              )}
            </span>
          ))}
          .
        </p>
      ) : null}

      {/* LA PAGE NE DÉFILE PAS : chaque moitié défile seule. */}
      {/* `pb-16` : la bulle d'actions, fixée en bas à droite, ne cache pas les résultats. */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 pt-3 pb-16 lg:flex-row" data-mode-appel-deux-parties="">
        <section
          aria-label="Les gens à appeler"
          className="flex max-h-[60vh] min-h-0 flex-col overflow-hidden rounded-xl border border-bordure bg-surface lg:max-h-none lg:w-[54%] lg:shrink-0"
        >
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-bordure px-3 py-2 text-xs text-texte-doux">
            <span className="text-sm font-bold text-texte">À appeler · {session.restants.length}</span>
            <span>{session.traites} appelé{session.traites > 1 ? "s" : ""} aujourd&apos;hui</span>
            <span className="ml-auto">↑ ↓ pour changer de ligne</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" data-defilement-liste="">
            <ListeAppel
              courantId={courant?.id ?? null}
              tronquee={session.lignesTronquees}
              lignes={session.lignes.map((ligne) => ({
                ...ligne,
                relanceLe: ligne.relanceLe ? ligne.relanceLe.toISOString() : null,
                dejaContacte: ligne.dejaContacte ? { par: ligne.dejaContacte.par, le: ligne.dejaContacte.le.toISOString() } : null,
                reservePar: session.reservesPar[ligne.id] ?? null,
                href: adresseContact(ligne.id),
              }))}
            />
          </div>
          {session.aEnrichir.length > 0 ? (
            // Lot E : sans numéro, on ne peut pas appeler — ils sortent de la
            // file et attendent ici qu'on complète leur fiche.
            <details className="shrink-0 border-t border-bordure" data-a-enrichir={session.aEnrichir.length}>
              <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-texte-doux">
                À enrichir · {session.aEnrichir.length} sans numéro
              </summary>
              <ul className="max-h-40 overflow-y-auto">
                {session.aEnrichir.map((contact) => (
                  <li key={contact.id} className="border-t border-bordure/60 px-3 py-1.5 text-sm">
                    <Link href={`/contacts/${contact.id}/modifier`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                      {contact.nom}
                    </Link>
                    {contact.compte ? <span className="text-xs text-texte-doux"> · {contact.compte}</span> : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {inconnus.succes && inconnus.donnees.total > 0 ? (
            <Link
              href="/utilisateur/connexions#appels-inconnus"
              data-lien-appels-inconnus=""
              className="block shrink-0 border-t border-bordure px-3 py-2 text-xs font-semibold text-marque-texte hover:text-marque-texte-fort"
            >
              {inconnus.donnees.total} appel(s) Flunter vers des contacts inconnus : créer les fiches
            </Link>
          ) : null}
        </section>

        <section aria-label={courant ? "Contact en cours" : "Session terminée"} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          {courant ? (
            <Carte className="flex flex-col gap-3 border-marque/40 p-4">
              <div className="flex items-start gap-3">
                <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-attention-doux text-base font-extrabold text-attention">
                  {initiales(courant.prenom, courant.nom)}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link href={`/contacts/${courant.id}`} className="truncate text-xl font-extrabold tracking-tight text-texte hover:text-marque-texte">
                    {nomComplet(courant.prenom, courant.nom)}
                  </Link>
                  <span className="flex flex-wrap items-center gap-x-1 text-sm text-texte-doux">
                    {corrigeable ? (
                      <span className="max-w-[16rem]">
                        <CelluleSurPlace
                          valeur={courant.intitulePoste}
                          libelle={`Poste de ${nomCourant}`}
                          modifiable
                          enregistrer={champCourant("intitulePoste")}
                        />
                      </span>
                    ) : (
                      courant.intitulePoste
                    )}
                    {courant.compte ? (
                      <>
                        {courant.intitulePoste || corrigeable ? " · " : ""}
                        <Link href={`/comptes/${courant.compte.id}`} className="font-semibold text-marque-texte">
                          {courant.compte.nom}
                        </Link>
                      </>
                    ) : null}
                    {courant.localisation ?? courant.compte?.ville ? ` · ${courant.localisation ?? courant.compte?.ville}` : ""}
                  </span>
                  {/* 11/12/2026 : ses sociétés, modifiables comme sur sa fiche. */}
                  <div className="mt-1">
                    <SocietesContact
                      contactId={courant.id}
                      societes={courant.societes.map((societe) => societe.societeCode)}
                      choix={choixSocietes}
                      modifiable={corrigeable}
                      libelle={`Sociétés de ${nomCourant}`}
                      compact
                    />
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge ton={courant.client ? "succes" : "neutre"}>{courant.client ? "Client" : "Prospect"}</Badge>
                  {session.reservesPar[courant.id] ? (
                    <Badge ton="attention">Réservé · {session.reservesPar[courant.id]}</Badge>
                  ) : null}
                  {courant.region ? <EtiquetteRegionProspect etiquette={courant.region} /> : null}
                </div>
              </div>

              {session.dejaAppele ? (
                <p className="rounded-lg border border-attention/40 bg-attention-doux px-3 py-2 text-sm text-attention">
                  Déjà appelé aujourd&apos;hui ({libelle(ISSUES_APPEL, session.dejaAppele).toLowerCase()}). Un nouvel
                  enregistrement consignera un second appel.
                </p>
              ) : null}

              {/* L'historique : tentatives, trois derniers échanges, « Chez … ». */}
              {avant?.succes ? <AvantAppelCarte contactId={courant.id} avant={avant.donnees} /> : null}

              <div className="flex flex-wrap items-stretch gap-3">
                {telephone ? (
                  <a
                    href={`tel:${telephone.replace(/\s/g, "")}`}
                    data-telephone-appel=""
                    className="flex flex-[3_1_15rem] items-center gap-3 rounded-xl bg-marque px-4 py-2 text-sur-marque hover:bg-marque-survol"
                  >
                    <Phone aria-hidden className="size-6" />
                    <span className="flex flex-col">
                      <span className="text-xs opacity-90">{courant.mobile ? "Mobile" : "Téléphone"}</span>
                      <span className="text-2xl leading-tight font-extrabold tracking-wide whitespace-nowrap">{telephone}</span>
                    </span>
                  </a>
                ) : (
                  // Un état vide offre le bouton qui le lève (08/12/2026).
                  <span className="flex flex-[1_1_16rem] flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-bordure-forte px-5 py-3 text-sm text-texte-doux" data-etat-vide-action>
                    Aucun numéro : ajoutez-le pour pouvoir l&apos;appeler.
                    <BoutonLien href={`/contacts/${courant.id}/modifier`} taille="sm">
                      Compléter la fiche
                    </BoutonLien>
                  </span>
                )}
                <div className="flex flex-[1_1_8rem] flex-col justify-center gap-2">
                  {courant.email ? (
                    <a
                      href={`mailto:${courant.email}`}
                      className="flex min-w-0 items-center gap-2 rounded-xl border border-bordure bg-surface-haute px-3 py-2 text-sm text-texte hover:border-bordure-forte"
                    >
                      <Mail aria-hidden className="size-4 shrink-0" />
                      <span className="truncate">{courant.email}</span>
                    </a>
                  ) : null}
                  {/* Lot E : passer sans rien consigner ; le contact revient en fin de session. */}
                  {adresseSuivantSansAppeler ? (
                    <BoutonLien href={adresseSuivantSansAppeler} taille="sm" variante="secondaire" data-passer-au-suivant="" aria-keyshortcuts="S">
                      Suivant
                      <kbd className="rounded border border-bordure px-1 text-xs">S</kbd>
                      <ChevronRight aria-hidden className="size-4" />
                    </BoutonLien>
                  ) : null}
                </div>
              </div>

              {/* Les coordonnées, corrigeables sans quitter la carte (10/12/2026). */}
              {corrigeable ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-bordure px-3 py-2 text-xs text-texte-doux" data-coordonnees-sur-place="">
                  <span className="flex min-w-0 items-center gap-1">
                    Mobile
                    <CelluleSurPlace valeur={courant.mobile} genre="telephone" libelle={`Mobile de ${nomCourant}`} modifiable enregistrer={champCourant("mobile")} />
                  </span>
                  <span className="flex min-w-0 items-center gap-1">
                    Fixe
                    <CelluleSurPlace valeur={courant.telephone} genre="telephone" libelle={`Téléphone de ${nomCourant}`} modifiable enregistrer={champCourant("telephone")} />
                  </span>
                  <span className="flex min-w-0 items-center gap-1">
                    Email
                    <CelluleSurPlace valeur={courant.email} genre="email" libelle={`Email de ${nomCourant}`} modifiable enregistrer={champCourant("email")} />
                  </span>
                </div>
              ) : null}
              {courant.compte && corrigeable ? (
                <InterlocuteurRapide key={courant.id} compteId={courant.compte.id} compteNom={courant.compte.nom} />
              ) : null}

              {/* La clé fait repartir le formulaire de zéro à chaque contact. */}
              <CarteAppel
                key={courant.id}
                contactId={courant.id}
                information={courant.notes}
                action={enregistrerAppel.bind(null, adresseSession)}
                rappelPropose={rappelPropose}
                adresseSuivant={adresseSuivantSansAppeler}
                adressePrecedent={voisine(-1)}
                adresseSuivantDansLaListe={voisine(1)}
              />

              <details className="border-t border-bordure pt-3">
                <summary className="cursor-pointer text-sm font-bold text-texte">Listes de prospection</summary>
                <div className="mt-3 flex flex-col gap-2">
                  <GestionListes
                    key={courant.id}
                    contactId={courant.id}
                    optOut={courant.optOut}
                    listes={listes.map((liste) => ({
                      ...liste,
                      present: courant.listes.some((l) => l.listeId === liste.id),
                    }))}
                  />
                </div>
              </details>

              <details className="border-t border-bordure pt-3" data-contexte-compte="">
                <summary className="cursor-pointer text-sm font-bold text-texte">Pour accrocher · le compte</summary>
                <div className="mt-3 flex flex-col gap-4">
                  {aide?.succes ? <PourAccrocher aide={aide.donnees} /> : null}
                  <ContexteProspect prospect={courant} sansAccroche={!!aide?.succes} />
                </div>
              </details>
            </Carte>
          ) : (
            <Carte>
              <EtatVide
                icone={<PartyPopper aria-hidden className="size-5" />}
                titre={session.total === 0 ? "Personne à appeler dans cette sélection" : "Session terminée"}
                description={
                  session.total === 0
                    ? session.aEnrichir.length > 0
                      ? `Les contacts de cette sélection n'ont pas de numéro : complétez-les (« À enrichir »), ou élargissez les critères.`
                      : "Élargissez les critères ci-dessus : « À appeler · Tous », une autre liste, ou « Réinitialiser »."
                    : `${session.compteurs.appels} appel${session.compteurs.appels > 1 ? "s" : ""}, ${session.compteurs.decroches} décroché${session.compteurs.decroches > 1 ? "s" : ""}, ${session.compteurs.rdv} RDV posé${session.compteurs.rdv > 1 ? "s" : ""}.`
                }
                action={<ActionEtatVide href={adresseBase}>Retour à Ma journée</ActionEtatVide>}
              />
            </Carte>
          )}
        </section>
      </div>
    </>
  );
}

function Compteur({ valeur, libelle, ton = "text-texte" }: { valeur: number; libelle: string; ton?: string }) {
  return (
    <div className="flex flex-col items-center">
      <span className={cn("text-xl font-extrabold tabular-nums", ton)}>{valeur}</span>
      <span className="text-xs text-texte-doux">{libelle}</span>
    </div>
  );
}
