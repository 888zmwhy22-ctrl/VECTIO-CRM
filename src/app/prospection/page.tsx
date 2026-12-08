/**
 * =============================================================================
 *  Base de prospection (lot 10c, maquette BaseProspection.dc.html)
 * =============================================================================
 *  TOUTE LA BASE, ORGANISÉE PAR COMPTE. Les prospects sont regroupés sous leur
 *  entreprise, dans l'ordre où il faut les appeler — clients d'abord, puis la
 *  relance due, puis celui qu'on n'a jamais eu. Un clic sur un prospect ouvre
 *  à droite ce qu'il faut savoir avant de décrocher.
 *
 *  LA SÉLECTION EST CELLE DU MODE APPEL : « Appeler cette sélection » emporte
 *  la même adresse, et le mode appel la relit par le même service
 *  (`selectionnerProspects`). C'est le premier test du lot.
 *
 *  Tout ce que la page montre vient de `services/prospection.ts` : aucune
 *  lecture de `db.contact` ici (règle 17).
 * =============================================================================
 */

import { peutExporter } from "@/lib/services/exports";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Building2, ChevronLeft, ChevronRight, Download, ListChecks, Mail, MapPin, Phone } from "lucide-react";
import { DemanderAcces } from "@/components/acces/demander-acces";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ContexteProspect } from "@/components/prospection/contexte-prospect";
import { Badge } from "@/components/ui/badge";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import { BoutonLien, Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { lireFiltresBase, resoudreMoi, versRequete } from "@/lib/filtres-prospection";
import { libelle, STATUTS_CONTACT } from "@/lib/referentiels";
import { listerFiltresProspection } from "@/lib/services/filtres-prospection";
import {
  lireBaseProspection,
  lireOptionsFiltresProspection,
  lireProspect,
} from "@/lib/services/prospection";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { fonctionActive } from "@/lib/interrupteurs";
import { lireComptesATravailler } from "@/lib/services/intelligence-compte";
import { ComptesATravailler } from "@/components/intelligence/comptes-a-travailler";
import { cn, formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { FiltresProspection } from "./filtres";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Base de prospection" };

type Parametres = Record<string, string | string[] | undefined>;

/** Une adresse de la base, avec ces critères et ces paramètres en plus. */
function adresse(requete: string, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams(requete);
  for (const [cle, valeur] of Object.entries(extra)) p.set(cle, valeur);
  const texte = p.toString();
  return texte ? `/prospection?${texte}` : "/prospection";
}

export default async function BaseProspectionPage({ searchParams }: { searchParams: Promise<Parametres> }) {
  const brut = await searchParams;

  // Lot 18 : la base a quitté le menu, ses critères vivent dans le Mode appel.
  // Une ancienne adresse — un favori, un lien de Ma journée — ouvre la
  // session sur EXACTEMENT les mêmes critères : ils passent tels quels, la
  // langue de l'adresse étant la même (`lireFiltresBase`).
  if (fonctionActive("MODE_APPEL_SEUL")) {
    const criteres = new URLSearchParams();
    for (const [cle, valeur] of Object.entries(brut)) {
      if (["page", "sel", "travailler"].includes(cle) || valeur === undefined) continue;
      for (const v of Array.isArray(valeur) ? valeur : [valeur]) criteres.append(cle, v);
    }
    const texte = criteres.toString();
    redirect(`/prospection/appel${texte ? `?${texte}` : ""}`);
  }

  const contexte = await contexteLecture();
  const filtres = resoudreMoi(lireFiltresBase(brut), contexte.utilisateurId);
  const requete = versRequete(filtres);
  const page = Number(Array.isArray(brut.page) ? brut.page[0] : brut.page) || 1;
  const selectionDemandee = Array.isArray(brut.sel) ? brut.sel[0] : brut.sel;

  // Lot « Intelligence de compte » : les comptes à travailler, derrière
  // l'interrupteur (règle 40), avec leur filtre « prospects seulement ».
  const prospectsSeulement = (Array.isArray(brut.travailler) ? brut.travailler[0] : brut.travailler) === "prospects";
  const [resultat, options, enregistres, aTravailler] = await Promise.all([
    lireBaseProspection(filtres, { page }, contexte),
    lireOptionsFiltresProspection(contexte),
    listerFiltresProspection(contexte),
    fonctionActive("INTELLIGENCE_COMPTE") ? lireComptesATravailler(contexte, { prospectsSeulement }) : Promise.resolve(null),
  ]);
  const base = resultat.succes ? resultat.donnees : null;
  if (!base) return null;

  // Le prospect du panneau : celui qu'on a choisi, sinon le premier de la page.
  const premierId = base.comptesDeLaPage[0]?.prospects[0]?.id ?? null;
  const selectionId = selectionDemandee ?? premierId;
  const prospect = selectionId ? await lireProspect(selectionId, contexte) : null;
  // Lot 14 : un contact client ou suivi par un collègue s'affiche, mais ne
  // s'appelle pas d'ici — le mode appel ne le proposerait pas.
  const blocageDuProspect =
    base.comptes.flatMap((compte) => compte.prospects).find((p) => p.id === selectionId)?.blocage ?? null;

  const adresseAppel = `/prospection/appel${requete ? `?${requete}` : ""}`;
  // Lot 14 : un contact client ou suivi par un collègue s'affiche sans se compter.
  const appelables = (compte: { prospects: { blocage: string | null }[] }) =>
    compte.prospects.filter((p) => !p.blocage).length;
  const pourcentage = (restants: number, total: number) =>
    total > 0 ? Math.round(((total - restants) / total) * 100) : 0;

  return (
    <>
      <EnTetePage
        titre="Base de prospection"
        sousTitre="Toute la base Vectio, organisée par compte. Ce que vous voyez dépend de vos droits."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {!base.perimetreTotal ? (
              <div role="group" aria-label="Portée" className="flex rounded-xl border border-bordure bg-surface p-1">
                {(["PERIMETRE", "BASE"] as const).map((portee) => {
                  const actif = filtres.portee === portee;
                  return (
                    <Link
                      key={portee}
                      href={adresse(versRequete({ ...filtres, portee }))}
                      aria-current={actif ? "true" : undefined}
                      className={cn(
                        "inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-bold",
                        actif ? "bg-marque text-sur-marque" : "text-texte-doux hover:text-texte",
                      )}
                    >
                      {portee === "PERIMETRE" ? "Mon périmètre" : "Toute la base Vectio"}
                      {actif ? ` · ${formaterNombre(base.stats.contacts + base.stats.horsPerimetre)}` : ""}
                    </Link>
                  );
                })}
              </div>
            ) : null}
            {/* Lot 10h : les listes de prospection quittent le menu ; elles
                s'ouvrent d'ici, de Ma journée, d'une fiche contact ou de ⌘K. */}
{peutExporter(contexte) ? (
              <BoutonLien className="h-11" href={`/exports/prospection?${requete}`} prefetch={false}>
                <Download aria-hidden className="size-4" />
                Excel
              </BoutonLien>
            ) : null}
            <BoutonLien href="/listes" className="h-11">
              <ListChecks aria-hidden className="size-4" />
              Listes
            </BoutonLien>
            {base.stats.contacts > 0 ? (
              <BoutonLien href={adresseAppel} variante="principal" className="h-11">
                <Phone aria-hidden className="size-4" />
                Appeler cette sélection · {formaterNombre(base.stats.contacts)} contact{base.stats.contacts > 1 ? "s" : ""}
              </BoutonLien>
            ) : null}
          </div>
        }
      />

      <div className="flex flex-col gap-5 px-8 py-6 pb-28">
        <FiltresProspection options={options} enregistres={enregistres} />

        {aTravailler?.succes ? (
          <ComptesATravailler
            donnees={aTravailler.donnees}
            adresseTous={adresse(requete)}
            adresseProspects={adresse(requete, { travailler: "prospects" })}
          />
        ) : null}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Chiffre valeur={base.stats.contacts} libelle="contacts dans la sélection" />
          <Chiffre valeur={base.stats.comptes} libelle="comptes" />
          <Chiffre valeur={base.stats.aRappelerAujourdhui} libelle="à rappeler aujourd'hui" ton="text-attention" />
          <Chiffre valeur={base.stats.jamaisAppeles} libelle="jamais appelés" ton="text-marque-texte" />
        </div>

        <div className="flex flex-wrap items-start gap-5">
          <section aria-label="Comptes et prospects" className="min-w-0 flex-[999_1_40rem]">
            <Carte className="overflow-x-auto">
              {base.comptesDeLaPage.length === 0 && base.suivisAilleurs.length === 0 ? (
                <EtatVide
                  icone={<Building2 aria-hidden className="size-5" />}
                  titre="Personne à appeler avec ces critères"
                  description="Élargissez un filtre, ou passez le statut à « Tous les statuts »."
                  action={<ActionEtatVide href="/prospection/appel">Ouvrir le Mode appel</ActionEtatVide>}
                />
              ) : null}

              {base.comptesDeLaPage.map((compte, index) => {
                const requeteCompte = compte.id ? versRequete({ ...filtres, compteId: compte.id }) : requete;
                return (
                  <details key={compte.id ?? "sans-compte"} open={index < 2} className="group border-b border-bordure last:border-b-0">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3.5 group-open:bg-surface-haute/60">
                      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-bordure bg-surface-haute font-extrabold text-texte">
                        <span className="group-open:hidden">+</span>
                        <span className="hidden group-open:inline">−</span>
                      </span>
                      <span className="flex min-w-[14rem] flex-1 flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-texte">{compte.nom}</span>
                          {compte.id ? <Badge petit ton={compte.client ? "succes" : "neutre"}>{compte.client ? "Client" : "Prospect"}</Badge> : null}
                        </span>
                        <span className="text-xs text-texte-doux">
                          {[compte.secteur, compte.ville].filter(Boolean).join(" · ") || " "}
                        </span>
                        {compte.id ? (
                          <span className="text-xs text-texte-doux">
                            {compte.suiviParMoi ? "suivi par vous" : compte.suiviPar ? `suivi par ${compte.suiviPar}` : "sans porteur"}
                            {compte.suivisAilleurs > 0 ? (
                              <span className="text-attention">
                                {" "}· + {compte.suivisAilleurs} prospect{compte.suivisAilleurs > 1 ? "s" : ""} suivi{compte.suivisAilleurs > 1 ? "s" : ""} par un collègue
                              </span>
                            ) : null}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex w-36 shrink-0 flex-col gap-1">
                        <span className="text-xs font-bold text-texte">
                          {appelables(compte)} restant{appelables(compte) > 1 ? "s" : ""} sur {compte.demarchables}
                        </span>
                        <span role="presentation" className="h-1.5 overflow-hidden rounded bg-bordure">
                          <span className="block h-full bg-marque" style={{ width: `${pourcentage(appelables(compte), compte.demarchables)}%` }} />
                        </span>
                      </span>
                      {/* Lot 14 : un compte dont personne n'est appelable (client, contacts
                          suivis par un collègue) ne propose pas d'ouvrir une session vide. */}
                      {appelables(compte) > 0 ? (
                        <BoutonLien href={`/prospection/appel?${requeteCompte}`} taille="sm" className="w-36 shrink-0">
                          Appeler ce compte
                        </BoutonLien>
                      ) : (
                        <span className="w-36 shrink-0" />
                      )}
                    </summary>

                    <div className="min-w-[44rem]">
                      <div className="grid grid-cols-[1.5fr_1.8fr_1.2fr_1fr_5.5rem] gap-3 px-4 py-2 pl-14 text-xs font-bold tracking-wider text-texte-doux uppercase">
                        <span>Prospect</span>
                        <span>Information</span>
                        <span>Téléphone</span>
                        <span>Statut</span>
                        <span>Accès</span>
                      </div>
                      {compte.prospects.map((p) => {
                        const choisi = p.id === selectionId;
                        const telephone = p.mobile ?? p.telephone;
                        return (
                          <div
                            key={p.id}
                            className={cn(
                              "grid grid-cols-[1.5fr_1.8fr_1.2fr_1fr_5.5rem] items-center gap-3 border-t border-bordure/60 px-4 py-2.5 pl-14 text-sm",
                              choisi && "bg-marque/5 shadow-[inset_3px_0_0_var(--color-marque)]",
                            )}
                          >
                            <Link
                              href={adresse(requete, { sel: p.id, ...(base.page > 1 ? { page: String(base.page) } : {}) })}
                              scroll={false}
                              aria-current={choisi ? "true" : undefined}
                              className="flex min-w-0 flex-col"
                            >
                              <span className="truncate font-bold text-texte">{nomComplet(p.prenom, p.nom)}</span>
                              <span className="truncate text-xs text-texte-doux">{p.intitulePoste ?? "—"}</span>
                            </Link>
                            <span className="line-clamp-2 text-texte-doux">{p.notes ?? <span className="text-texte-faible">—</span>}</span>
                            {telephone ? (
                              <a href={`tel:${telephone.replace(/\s/g, "")}`} className="font-bold text-marque-texte hover:text-marque-texte-fort">
                                {telephone}
                              </a>
                            ) : (
                              <span className="text-texte-faible">—</span>
                            )}
                            <span className="flex flex-col gap-0.5">
                              {p.blocage ? (
                                <span data-blocage-prospect="" className="text-xs font-bold text-texte-doux">
                                  {p.blocage}
                                </span>
                              ) : (
                                <span className={cn("text-xs font-bold", p.relanceLe ? "text-attention" : "text-marque-texte")}>
                                  {p.relanceLe ? "À rappeler" : libelle(STATUTS_CONTACT, p.statut)}
                                </span>
                              )}
                              <span className="text-xs text-texte-faible">
                                dernier échange : {p.dernierContactLe ? formaterDate(p.dernierContactLe) : "jamais"}
                              </span>
                            </span>
                            <span className="flex gap-1.5">
                              {p.email ? (
                                <a href={`mailto:${p.email}`} aria-label={`Écrire à ${p.email}`} title={p.email} className="flex size-8 items-center justify-center rounded-lg border border-bordure bg-surface-haute text-texte-doux hover:text-texte">
                                  <Mail aria-hidden className="size-4" />
                                </a>
                              ) : null}
                              {p.linkedinUrl ? (
                                <a href={p.linkedinUrl} target="_blank" rel="noreferrer" aria-label="Voir le profil LinkedIn" className="flex size-8 items-center justify-center rounded-lg border border-bordure bg-surface-haute text-texte-doux hover:text-texte">
                                  <IconeLinkedin className="size-4" />
                                </a>
                              ) : null}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </details>
                );
              })}

              {/* Les comptes de ses sociétés suivis par un collègue : un NOMBRE, jamais un nom (règle 17). */}
              {base.page === base.pages
                ? base.suivisAilleurs.map((compte) => (
                    <div key={compte.id} className="flex flex-wrap items-center gap-3 border-t border-bordure px-4 py-3.5">
                      <span aria-hidden className="size-8 shrink-0" />
                      <span className="flex min-w-[14rem] flex-1 flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-texte">{compte.nom}</span>
                          <Badge petit ton={compte.client ? "succes" : "neutre"}>{compte.client ? "Client" : "Prospect"}</Badge>
                        </span>
                        <span className="text-xs text-texte-doux">{[compte.secteur, compte.ville].filter(Boolean).join(" · ") || " "}</span>
                        <span className="text-xs text-attention">
                          {compte.suiviPar ? `suivi par ${compte.suiviPar}` : "sans porteur"}
                        </span>
                      </span>
                      <span className="w-36 shrink-0 text-xs font-bold text-texte">
                        {compte.prospects} prospect{compte.prospects > 1 ? "s" : ""}, détail non visible
                      </span>
                      <BoutonLien href={`/comptes/${compte.id}`} taille="sm" className="w-36 shrink-0">
                        Voir le compte
                      </BoutonLien>
                    </div>
                  ))
                : null}
            </Carte>

            {base.ailleurs.length > 0 ? (
              <Carte className="mt-4 flex flex-col gap-3 p-4">
                <span className="text-xs font-bold tracking-wider text-texte-doux uppercase">Ouverts dans une autre société</span>
                {base.ailleurs.map((compte) => (
                  <div key={compte.id} className="flex flex-col gap-1.5">
                    <span className="font-bold text-texte">{compte.nom}</span>
                    <DemanderAcces compteId={compte.id} phrase={compte.phrase} />
                  </div>
                ))}
              </Carte>
            ) : null}

            {base.pages > 1 ? (
              <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm text-texte-doux">
                <span>
                  Page {base.page} sur {base.pages} · {base.comptes.length} comptes
                </span>
                <span className="flex gap-2">
                  {base.page > 1 ? (
                    <BoutonLien href={adresse(requete, { page: String(base.page - 1) })} taille="sm">
                      <ChevronLeft aria-hidden className="size-4" /> Précédente
                    </BoutonLien>
                  ) : null}
                  {base.page < base.pages ? (
                    <BoutonLien href={adresse(requete, { page: String(base.page + 1) })} taille="sm">
                      Suivante <ChevronRight aria-hidden className="size-4" />
                    </BoutonLien>
                  ) : null}
                </span>
              </nav>
            ) : null}
          </section>

          {prospect ? (
            <aside aria-label="Prospect sélectionné" className="flex max-w-[23rem] flex-[1_1_19rem] flex-col gap-4">
              <Carte className="flex flex-col gap-3 border-marque/40 p-4">
                <span className="text-xs font-bold tracking-wider text-marque-texte uppercase">Prospect sélectionné</span>
                <div className="flex flex-col">
                  <span className="text-lg font-extrabold text-texte">{nomComplet(prospect.prenom, prospect.nom)}</span>
                  <span className="text-sm text-texte-doux">{prospect.intitulePoste ?? "Poste non renseigné"}</span>
                </div>
                <div className="flex flex-col gap-2 text-sm">
                  {prospect.mobile ?? prospect.telephone ? (
                    <a href={`tel:${(prospect.mobile ?? prospect.telephone)!.replace(/\s/g, "")}`} className="flex items-center gap-2.5 font-bold text-marque-texte">
                      <Phone aria-hidden className="size-4" />
                      {prospect.mobile ?? prospect.telephone}
                    </a>
                  ) : null}
                  {prospect.email ? (
                    <a href={`mailto:${prospect.email}`} className="flex items-center gap-2.5 break-all text-marque-texte">
                      <Mail aria-hidden className="size-4 shrink-0" />
                      {prospect.email}
                    </a>
                  ) : null}
                  {prospect.localisation ?? prospect.compte?.ville ? (
                    <span className="flex items-center gap-2.5 text-texte-doux">
                      <MapPin aria-hidden className="size-4" />
                      {prospect.localisation ?? prospect.compte?.ville}
                    </span>
                  ) : null}
                  {prospect.linkedinUrl ? (
                    <a href={prospect.linkedinUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 text-marque-texte">
                      <IconeLinkedin className="size-4" />
                      Voir le profil LinkedIn
                    </a>
                  ) : null}
                </div>
                {blocageDuProspect ? (
                  <p data-blocage-prospect="" className="rounded-lg border border-bordure bg-surface-basse px-3 py-2 text-sm font-semibold text-texte-doux">
                    {blocageDuProspect}
                  </p>
                ) : (
                  <BoutonLien
                    href={`/prospection/appel?${new URLSearchParams([...new URLSearchParams(requete), ["contact", prospect.id]]).toString()}`}
                    variante="principal"
                    className="h-10"
                  >
                    Appeler maintenant
                  </BoutonLien>
                )}
              </Carte>
              <ContexteProspect prospect={prospect} />
            </aside>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Chiffre({ valeur, libelle, ton = "text-texte" }: { valeur: number; libelle: string; ton?: string }) {
  return (
    <Carte className="flex flex-col gap-0.5 px-4 py-3">
      <span className={cn("text-chiffre font-extrabold tabular-nums", ton)}>{formaterNombre(valeur)}</span>
      <span className="text-xs text-texte-doux">{libelle}</span>
    </Carte>
  );
}
