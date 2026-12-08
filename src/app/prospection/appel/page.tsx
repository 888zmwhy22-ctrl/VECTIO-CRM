/**
 * =============================================================================
 *  Mode appel (lot 10c, maquette ModeAppel.dc.html)
 * =============================================================================
 *  UNE SESSION D'APPELS EST UNE ADRESSE : les critères de la base, plus
 *  l'heure de début (`depuis`). Rien n'est stocké (choix de Louis,
 *  12/11/2026) — voir `lireSessionAppel`. Sans heure de début, la page la
 *  pose et se recharge : c'est l'instant où la session commence.
 *
 *  Trois colonnes : les comptes de la session et ce qui y reste, la carte du
 *  contact en cours, et à droite ce qu'il faut savoir avant de décrocher.
 *
 *  LOT 18 : la base de prospection a quitté le menu (sa page a été supprimée
 *  au lot 0, le 08/12/2026 ; son adresse redirige ici). Ses critères (le même composant, la même adresse), ses listes et
 *  son export arrivent ici, au-dessus de la session. Changer un critère
 *  réécrit l'adresse sans `depuis` : c'est une nouvelle session.
 * =============================================================================
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { addDays, format, setHours, setMinutes } from "date-fns";
import { ChevronLeft, ChevronRight, Download, ListChecks, ListPlus, Mail, PartyPopper, Phone, SlidersHorizontal } from "lucide-react";
import { GestionListes } from "@/app/contacts/[id]/gestion-listes";
import { db } from "@/lib/db";
import { peutExporter } from "@/lib/services/exports";
import { listerFiltresProspection } from "@/lib/services/filtres-prospection";
import { ContexteProspect } from "@/components/prospection/contexte-prospect";
import { PourAccrocher } from "@/components/prospection/pour-accrocher";
import { fonctionActive } from "@/lib/interrupteurs";
import { lireAideAppel } from "@/lib/services/aide-appel";
import { lireAvantAppel } from "@/lib/services/avant-appel";
import { AvantAppelCarte } from "@/app/prospection/appel/avant-appel";
import { relireAvantAffichage } from "@/lib/services/flunter-envoi";
import { listerAppelsInconnus } from "@/lib/services/flunter-inconnus";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { lireFiltresBase, PORTEUR_NON_ATTRIBUES, resoudreMoi, versRequete, type FiltresBase } from "@/lib/filtres-prospection";
import {
  ISSUES_APPEL,
  libelle,
  METIERS_PROSPECT,
  ORDRES_COMPTES_PROSPECTION,
  SENIORITES,
  TYPES_ACTIVITE,
} from "@/lib/referentiels";
import { lireOptionsFiltresProspection, lireSessionAppel } from "@/lib/services/prospection";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { cn, formaterDate, initiales, nomComplet } from "@/lib/utils";
import { enregistrerAppel } from "../actions";
import { CarteAppel } from "./carte-appel";
import { FiltresProspection } from "../filtres";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mode appel" };

type Parametres = Record<string, string | string[] | undefined>;

function un(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

/** Ce que la session appelle, en une ligne : « Data & IA · Île-de-France · décideurs ». */
function resumeDesCriteres(filtres: FiltresBase): string {
  const morceaux = [
    filtres.porteurId === PORTEUR_NON_ATTRIBUES ? "Non attribués" : filtres.porteurId ? "Mes contacts" : null,
    ...filtres.metiers.map((m) => libelle(METIERS_PROSPECT, m)),
    ...filtres.secteurs,
    filtres.localisation,
    ...filtres.seniorites.map((s) => libelle(SENIORITES, s)),
    filtres.recherche ? `« ${filtres.recherche} »` : null,
    libelle(ORDRES_COMPTES_PROSPECTION, filtres.comptes),
  ].filter(Boolean);
  return morceaux.join(" · ");
}

export default async function ModeAppelPage({ searchParams }: { searchParams: Promise<Parametres> }) {
  const brut = await searchParams;
  const contexte = await contexteLecture();
  const filtres = resoudreMoi(lireFiltresBase(brut), contexte.utilisateurId);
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

  // Lot « Flunter » : relire ses appels avant d'afficher la session, pour que
  // ceux passés dans Flunter sortent de la file (au plus une fois toutes les
  // cinq minutes, jamais en « voir comme »).
  await relireAvantAffichage(contexte, new Date());

  const [session, options, enregistres, listes, inconnus] = await Promise.all([
    lireSessionAppel(filtres, { debut: depuis, contactId: contactDemande, passes }, contexte),
    lireOptionsFiltresProspection(contexte),
    listerFiltresProspection(contexte),
    db.liste.findMany({ orderBy: { nom: "asc" }, select: { id: true, nom: true, couleur: true } }),
    // Lot « Flunter » : les appels passés à des inconnus, à transformer en fiches.
    listerAppelsInconnus(contexte),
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
  const progression = session.total > 0 ? Math.round((session.traites / session.total) * 100) : 0;
  const courant = session.courant;
  // Aide à l'appel (interrupteur `AIDE_APPEL`) : le panneau « Pour accrocher ».
  const aide = courant && fonctionActive("AIDE_APPEL") ? await lireAideAppel(courant.id, contexte) : null;
  // « Avant d'appeler » (08/12/2026) : tentatives et derniers échanges, avant le numéro.
  const avant = courant ? await lireAvantAppel(courant.id, contexte) : null;
  const rappelPropose = format(setMinutes(setHours(addDays(new Date(), 1), 9), 30), "yyyy-MM-dd'T'HH:mm");

  return (
    <>
      <header className="flex shrink-0 flex-wrap items-center gap-4 border-b border-bordure bg-surface-basse px-8 py-4">
        <Link href="/tableau-de-bord?onglet=journee" className="inline-flex items-center gap-1.5 text-sm text-marque-texte hover:text-marque-texte-fort">
          <ChevronLeft aria-hidden className="size-4" />
          Ma journée
        </Link>
        <div className="flex min-w-0 flex-col">
          <span className="text-xs text-texte-doux">Session d&apos;appels</span>
          <h1 className="truncate text-base font-bold text-texte">
            {resumeDesCriteres(filtres)} · {session.comptes.length} compte{session.comptes.length > 1 ? "s" : ""}
          </h1>
        </div>
        <div className="flex min-w-[12rem] max-w-[22rem] flex-1 flex-col gap-1.5">
          <div className="flex justify-between text-xs text-texte-doux">
            <span>
              {session.position ? `Contact ${session.position} sur ${session.total}` : `${session.total} contacts`}
            </span>
            <span>{session.traites} traité{session.traites > 1 ? "s" : ""}</span>
          </div>
          <span role="presentation" className="h-2 overflow-hidden rounded bg-bordure">
            <span className="block h-full bg-marque" style={{ width: `${progression}%` }} />
          </span>
        </div>
        <div className="ml-auto flex gap-5">
          <Compteur valeur={session.compteurs.appels} libelle="appels" />
          <Compteur valeur={session.compteurs.decroches} libelle="décrochés" />
          <Compteur valeur={session.compteurs.rdv} libelle={`RDV posé${session.compteurs.rdv > 1 ? "s" : ""}`} ton="text-succes" />
        </div>
        <BoutonLien href={adresseBase} variante="secondaire">
          Terminer la session
        </BoutonLien>
      </header>

      {options ? (
        <section aria-label="Critères de la session" className="flex flex-wrap items-start gap-3 px-8 pt-5">
          <details open={session.total === 0} className="group min-w-0 flex-[999_1_32rem] rounded-xl border border-bordure bg-surface">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3">
              <SlidersHorizontal aria-hidden className="size-4 text-marque-texte" />
              <span className="font-bold text-texte">Critères de la session</span>
              <span className="min-w-0 flex-1 truncate text-xs text-texte-doux">{resumeDesCriteres(filtres)}</span>
              <span className="text-xs font-semibold text-marque-texte">
                <span className="group-open:hidden">Modifier</span>
                <span className="hidden group-open:inline">Replier</span>
              </span>
            </summary>
            <div id="criteres" className="flex flex-col gap-3 border-t border-bordure p-4">
              {!session.perimetreTotal ? (
                <div role="group" aria-label="Portée" className="flex w-fit rounded-xl border border-bordure bg-surface-basse p-1">
                  {(["PERIMETRE", "BASE"] as const).map((portee) => {
                    const actif = filtres.portee === portee;
                    const cible = versRequete({ ...filtres, portee });
                    return (
                      <Link
                        key={portee}
                        href={`/prospection/appel${cible ? `?${cible}` : ""}`}
                        aria-current={actif ? "true" : undefined}
                        className={cn(
                          "inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-bold",
                          actif ? "bg-marque text-sur-marque" : "text-texte-doux hover:text-texte",
                        )}
                      >
                        {portee === "PERIMETRE" ? "Mon périmètre" : "Toute la base Vectio"}
                      </Link>
                    );
                  })}
                </div>
              ) : null}
              <FiltresProspection options={options} enregistres={enregistres} />
              <p className="text-xs text-texte-doux">Changer un critère commence une nouvelle session.</p>
            </div>
          </details>
          <div className="flex flex-wrap gap-2">
            <BoutonLien href="/listes" className="h-11">
              <ListChecks aria-hidden className="size-4" />
              Listes
            </BoutonLien>
            <BoutonLien href="/listes/nouveau" className="h-11">
              <ListPlus aria-hidden className="size-4" />
              Nouvelle liste
            </BoutonLien>
            {exporter ? (
              <BoutonLien className="h-11" href={`/exports/prospection?${requete}`} prefetch={false}>
                <Download aria-hidden className="size-4" />
                Exporter
              </BoutonLien>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap items-start gap-5 px-8 py-6 pb-28">
        <section aria-label="Comptes de la session" className="max-w-[18rem] flex-[1_1_15rem]">
          <Carte className="overflow-hidden">
            <div className="flex flex-col gap-0.5 border-b border-bordure px-4 py-3.5">
              <span className="font-bold text-texte">Comptes de la session</span>
              <span className="text-xs text-texte-doux">{resumeDesCriteres(filtres)}</span>
            </div>
            {session.comptes.map((compte) => {
              const enCours = compte.id === (courant?.compteId ?? null) && !!courant;
              const total = compte.restants + compte.traites;
              return (
                <div key={compte.id ?? "sans-compte"} className={cn("flex flex-col gap-1.5 border-b border-bordure/60 px-4 py-3", enCours && "bg-marque/10")}>
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 truncate text-sm font-bold text-texte">{compte.nom}</span>
                    {compte.id ? <Badge petit ton={compte.client ? "succes" : "neutre"}>{compte.client ? "Client" : "Prospect"}</Badge> : null}
                    <span className={cn("ml-auto shrink-0 text-xs font-bold", compte.restants === 0 ? "text-succes" : "text-texte-doux")}>
                      {compte.restants === 0 ? "terminé" : `${compte.restants} restant${compte.restants > 1 ? "s" : ""}`}
                    </span>
                  </div>
                  <span role="presentation" className="h-1.5 overflow-hidden rounded bg-bordure">
                    <span className="block h-full bg-marque" style={{ width: `${total > 0 ? Math.round((compte.traites / total) * 100) : 0}%` }} />
                  </span>
                </div>
              );
            })}
            <a href="#criteres" className="block px-4 py-3 text-sm font-semibold text-marque-texte hover:text-marque-texte-fort">
              Changer les critères
            </a>
          </Carte>
          {session.aEnrichir.length > 0 ? (
            // Lot E : sans numéro, on ne peut pas appeler — ils sortent de la
            // file et attendent ici qu'on complète leur fiche.
            <Carte className="mt-4 overflow-hidden" data-a-enrichir={session.aEnrichir.length}>
              <div className="flex flex-col gap-0.5 border-b border-bordure px-4 py-3">
                <span className="font-bold text-texte">À enrichir · {session.aEnrichir.length}</span>
                <span className="text-xs text-texte-doux">Sans numéro : sortis de la file, ajoutez un numéro pour les appeler.</span>
              </div>
              <ul className="max-h-72 overflow-y-auto">
                {session.aEnrichir.map((contact) => (
                  <li key={contact.id} className="border-b border-bordure/60 px-4 py-2 text-sm last:border-b-0">
                    <Link href={`/contacts/${contact.id}/modifier`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                      {contact.nom}
                    </Link>
                    {contact.compte ? <span className="text-xs text-texte-doux"> · {contact.compte}</span> : null}
                  </li>
                ))}
              </ul>
            </Carte>
          ) : null}
          {inconnus.succes && inconnus.donnees.total > 0 ? (
            <Link
              href="/utilisateur/connexions#appels-inconnus"
              data-lien-appels-inconnus=""
              className="block rounded-lg border border-bordure bg-surface px-4 py-3 text-sm font-semibold text-marque-texte hover:text-marque-texte-fort"
            >
              {inconnus.donnees.total} appel(s) Flunter vers des contacts inconnus : créer les fiches
            </Link>
          ) : null}
        </section>

        {courant ? (
          <section aria-label="Contact en cours" className="min-w-0 flex-[999_1_28rem]">
            <Carte className="flex flex-col gap-5 border-marque/40 p-6">
              <div className="flex flex-wrap items-start gap-4">
                <span aria-hidden className="flex size-14 items-center justify-center rounded-2xl bg-attention-doux text-lg font-extrabold text-attention">
                  {initiales(courant.prenom, courant.nom)}
                </span>
                <div className="flex min-w-[14rem] flex-1 flex-col gap-1">
                  <Link href={`/contacts/${courant.id}`} className="text-2xl font-extrabold tracking-tight text-texte hover:text-marque-texte">
                    {nomComplet(courant.prenom, courant.nom)}
                  </Link>
                  <span className="text-sm text-texte-doux">
                    {courant.intitulePoste}
                    {courant.compte ? (
                      <>
                        {courant.intitulePoste ? " · " : ""}
                        <Link href={`/comptes/${courant.compte.id}`} className="font-semibold text-marque-texte">
                          {courant.compte.nom}
                        </Link>
                      </>
                    ) : null}
                    {courant.localisation ?? courant.compte?.ville ? ` · ${courant.localisation ?? courant.compte?.ville}` : ""}
                  </span>
                  <span className="text-xs text-texte-doux">
                    {courant.dernierEchange
                      ? `Dernier échange : ${formaterDate(courant.dernierEchange.dateActivite)} (${libelle(TYPES_ACTIVITE, courant.dernierEchange.type).toLowerCase()})`
                      : "Jamais contacté"}
                    {courant.relance ? ` · relance prévue le ${formaterDate(courant.relance.echeanceLe)}` : ""}
                  </span>
                </div>
                <Badge ton={courant.client ? "succes" : "neutre"}>{courant.client ? "Compte client" : "Prospect"}</Badge>
              </div>

              {session.dejaAppele ? (
                <p className="rounded-lg border border-attention/40 bg-attention-doux px-3 py-2 text-sm text-attention">
                  Déjà appelé dans cette session ({libelle(ISSUES_APPEL, session.dejaAppele).toLowerCase()}). Un nouvel
                  enregistrement consignera un second appel.
                </p>
              ) : null}

              {avant?.succes ? <AvantAppelCarte contactId={courant.id} avant={avant.donnees} /> : null}

              <div className="flex flex-wrap gap-3">
                {courant.mobile ?? courant.telephone ? (
                  <a
                    href={`tel:${(courant.mobile ?? courant.telephone)!.replace(/\s/g, "")}`}
                    className="flex flex-[1_1_16rem] items-center gap-3.5 rounded-xl bg-marque px-5 py-4 text-sur-marque hover:bg-marque-survol"
                  >
                    <Phone aria-hidden className="size-6" />
                    <span className="flex flex-col">
                      <span className="text-xs opacity-90">{courant.mobile ? "Mobile" : "Téléphone"}</span>
                      <span className="text-2xl font-extrabold tracking-wide">{courant.mobile ?? courant.telephone}</span>
                    </span>
                  </a>
                ) : (
                  // Un état vide offre le bouton qui le lève (08/12/2026).
                  <span className="flex flex-[1_1_16rem] flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-bordure-forte px-5 py-4 text-sm text-texte-doux" data-etat-vide-action>
                    Aucun numéro : ajoutez-le pour pouvoir l&apos;appeler.
                    <BoutonLien href={`/contacts/${courant.id}/modifier`} taille="sm">
                      Compléter la fiche
                    </BoutonLien>
                  </span>
                )}
                {courant.email ? (
                  <a
                    href={`mailto:${courant.email}`}
                    className="flex min-w-0 flex-[1_1_14rem] items-center gap-3 rounded-xl border border-bordure bg-surface-haute px-5 py-4 text-texte hover:border-bordure-forte"
                  >
                    <Mail aria-hidden className="size-5 shrink-0" />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-xs text-texte-doux">Email</span>
                      <span className="truncate font-semibold">{courant.email}</span>
                    </span>
                  </a>
                ) : null}
              </div>

              {/* Lot E : « Suivant » toujours offert — passer sans rien consigner ;
                  le contact revient en fin de session. */}
              {session.suivantId ? (
                <div className="flex justify-end">
                  <BoutonLien
                    href={adresseAvecPasses([...passes.filter((id) => id !== courant.id), courant.id])}
                    taille="sm"
                    variante="secondaire"
                    data-passer-au-suivant=""
                  >
                    Suivant sans appeler
                    <ChevronRight aria-hidden className="size-4" />
                  </BoutonLien>
                </div>
              ) : null}

              {/* La clé fait repartir le formulaire de zéro à chaque contact. */}
              <CarteAppel
                key={courant.id}
                contactId={courant.id}
                information={courant.notes}
                action={enregistrerAppel.bind(null, adresseSession)}
                rappelPropose={rappelPropose}
              />

              <div className="flex flex-col gap-3 border-t border-bordure pt-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-bold text-texte">Listes de prospection</span>
                  <Link href="/listes/nouveau" className="text-xs text-marque-texte hover:text-marque-texte-fort">
                    Nouvelle liste
                  </Link>
                </div>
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
            </Carte>
          </section>
        ) : (
          <section aria-label="Session terminée" className="min-w-0 flex-[999_1_28rem]">
            <Carte>
              <EtatVide
                icone={<PartyPopper aria-hidden className="size-5" />}
                titre={session.total === 0 ? "Personne à appeler dans cette sélection" : "Session terminée"}
                description={
                  session.total === 0
                    ? session.aEnrichir.length > 0
                      ? `Les contacts de cette sélection n'ont pas de numéro : complétez-les (« À enrichir »), ou élargissez les critères.`
                      : "Élargissez les critères ci-dessus."
                    : `${session.compteurs.appels} appel${session.compteurs.appels > 1 ? "s" : ""}, ${session.compteurs.decroches} décroché${session.compteurs.decroches > 1 ? "s" : ""}, ${session.compteurs.rdv} RDV posé${session.compteurs.rdv > 1 ? "s" : ""}.`
                }
                action={
                  <ActionEtatVide href={adresseBase}>
                    Retour à Ma journée
                  </ActionEtatVide>
                }
              />
            </Carte>
          </section>
        )}

        {courant ? (
          <aside aria-label="Contexte du compte" className="max-w-[20rem] flex-[1_1_16rem]">
            <div className="flex flex-col gap-4">
              {aide?.succes ? <PourAccrocher aide={aide.donnees} /> : null}
              <ContexteProspect prospect={courant} sansAccroche={!!aide?.succes} />
            </div>
          </aside>
        ) : null}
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
