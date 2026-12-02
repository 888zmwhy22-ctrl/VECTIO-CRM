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
 * =============================================================================
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { addDays, format, setHours, setMinutes } from "date-fns";
import { ChevronLeft, Mail, PartyPopper, Phone } from "lucide-react";
import { ContexteProspect } from "@/components/prospection/contexte-prospect";
import { PourAccrocher } from "@/components/prospection/pour-accrocher";
import { fonctionActive } from "@/lib/interrupteurs";
import { lireAideAppel } from "@/lib/services/aide-appel";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EtatVide } from "@/components/ui/primitives";
import { lireFiltresBase, resoudreMoi, versRequete, type FiltresBase } from "@/lib/filtres-prospection";
import {
  ISSUES_APPEL,
  libelle,
  METIERS_PROSPECT,
  ORDRES_COMPTES_PROSPECTION,
  SENIORITES,
  TYPES_ACTIVITE,
} from "@/lib/referentiels";
import { lireSessionAppel } from "@/lib/services/prospection";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { cn, formaterDate, initiales, nomComplet } from "@/lib/utils";
import { enregistrerAppel } from "../actions";
import { CarteAppel } from "./carte-appel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mode appel" };

type Parametres = Record<string, string | string[] | undefined>;

function un(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

/** Ce que la session appelle, en une ligne : « Data & IA · Île-de-France · décideurs ». */
function resumeDesCriteres(filtres: FiltresBase): string {
  const morceaux = [
    filtres.porteurId ? "Mes contacts" : null,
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

  // La session commence ici : on pose son heure de début dans l'adresse.
  const depuis = depuisBrut ? new Date(depuisBrut) : null;
  if (!depuis || Number.isNaN(depuis.getTime()) || un(brut.porteur) === "moi") {
    const p = new URLSearchParams(requete);
    p.set("depuis", depuis && !Number.isNaN(depuis.getTime()) ? depuis.toISOString() : new Date().toISOString());
    if (contactDemande) p.set("contact", contactDemande);
    redirect(`/prospection/appel?${p.toString()}`);
  }

  const session = await lireSessionAppel(filtres, { debut: depuis, contactId: contactDemande }, contexte);

  const adresseSession = (() => {
    const p = new URLSearchParams(requete);
    p.set("depuis", depuis.toISOString());
    return `/prospection/appel?${p.toString()}`;
  })();
  const adresseBase = `/prospection${requete ? `?${requete}` : ""}`;
  const progression = session.total > 0 ? Math.round((session.traites / session.total) * 100) : 0;
  const courant = session.courant;
  // Aide à l'appel (interrupteur `AIDE_APPEL`) : le panneau « Pour accrocher ».
  const aide = courant && fonctionActive("AIDE_APPEL") ? await lireAideAppel(courant.id, contexte) : null;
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
            <Link href={adresseBase} className="block px-4 py-3 text-sm font-semibold text-marque-texte hover:text-marque-texte-fort">
              Changer la sélection dans la base
            </Link>
          </Carte>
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
                  <span className="flex flex-[1_1_16rem] items-center rounded-xl border border-dashed border-bordure-forte px-5 py-4 text-sm text-texte-doux">
                    Aucun numéro : complétez la fiche du contact.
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

              {/* La clé fait repartir le formulaire de zéro à chaque contact. */}
              <CarteAppel
                key={courant.id}
                contactId={courant.id}
                information={courant.notes}
                action={enregistrerAppel.bind(null, adresseSession)}
                rappelPropose={rappelPropose}
              />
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
                    ? "Élargissez les critères dans la base de prospection."
                    : `${session.compteurs.appels} appel${session.compteurs.appels > 1 ? "s" : ""}, ${session.compteurs.decroches} décroché${session.compteurs.decroches > 1 ? "s" : ""}, ${session.compteurs.rdv} RDV posé${session.compteurs.rdv > 1 ? "s" : ""}.`
                }
                action={
                  <BoutonLien href={adresseBase} variante="principal">
                    Retour à la base de prospection
                  </BoutonLien>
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
