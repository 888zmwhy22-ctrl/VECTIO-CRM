/**
 * =============================================================================
 *  Valider le variable du mois (lot « Variable »)
 * =============================================================================
 *  L'aperçu de ce que la validation paierait — dû, déjà payé, à payer, ligne
 *  par ligne —, le bouton qui fige le mois, et l'historique avec le fichier
 *  de paie de chaque mois validé. Réservé à `VALIDER_VARIABLES` ; la barrière
 *  est dans le service.
 * =============================================================================
 */

import { peutExporter } from "@/lib/services/exports";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { euros } from "@/lib/baremes";
import { apercevoirValidation, lireJoursDuMois, listerValidations, moisAValider } from "@/lib/services/paie-variable";
import type { SourceJours } from "@/lib/variable";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure } from "@/lib/utils";
import { BoutonValider } from "@/app/administration/variables/validation/bouton-valider";
import { DecisionPrimeNonDue } from "@/app/administration/variables/validation/prime-non-due";
import { CorrectionJours } from "@/app/administration/variables/validation/jours-du-mois";

/** D'où viennent les jours, en mots. */
const SOURCES: Record<SourceJours, string> = {
  CORRIGE: "Corrigé",
  CRA: "CRA validé",
  FACTURE: "Factures",
  THEORIQUE: "Théorique",
};
/** 1850 centièmes → « 18,5 ». */
const enJours = (centiemes: number) => (centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });

export const metadata: Metadata = { title: "Variable à valider" };
export const dynamic = "force-dynamic";

const libelleMois = (mois: string) =>
  new Date(`${mois}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

export default async function PageValidationVariable({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const recherche = await searchParams;
  const contexte = await contexteLecture();
  const mois = typeof recherche.mois === "string" ? recherche.mois : await moisAValider();
  const [apercu, validations, jours] = await Promise.all([
    apercevoirValidation({ mois }, contexte),
    listerValidations(contexte),
    lireJoursDuMois({ mois }, contexte),
  ]);
  if (!validations.succes) notFound();
  const dejaValide = validations.donnees.find((validation) => validation.mois === mois);
  // Le fichier de paie sort du CRM : il faut aussi le droit d'exporter (lot 12).
  const exporter = peutExporter(contexte);

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Administration" },
          { libelle: "Postes et variables", href: "/administration/variables" },
          { libelle: "Variable à valider" },
        ]}
        titre="Variable à valider"
        sousTitre="Ce qui est dû à la fin du mois, moins ce qui a déjà été payé. Un mois validé est figé et ne se rouvre jamais."
        actions={
          // Un simple formulaire GET : le mois voyage dans l'adresse, comme un filtre.
          <form method="get" className="flex items-center gap-2">
            <Champ name="mois" type="month" defaultValue={mois} aria-label="Mois à afficher" className="h-8 w-44 text-xs" />
            <Bouton type="submit" taille="sm">
              Afficher
            </Bouton>
          </form>
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        {!apercu.succes ? (
          <Carte>
            <p role="alert" className="px-5 py-4 text-sm text-danger">
              {apercu.message}
            </p>
          </Carte>
        ) : dejaValide ? (
          <Carte>
            <EnTeteCarte
              titre={`${libelleMois(mois)} est validé`}
              sousTitre={`Le ${formaterDateHeure(dejaValide.valideLe)}${dejaValide.validePar ? ` par ${dejaValide.validePar}` : ""} : ${euros(dejaValide.totalCentimes)} en ${dejaValide.lignes} ligne(s).`}
              action={exporter ? <LienExport mois={mois} /> : undefined}
            />
          </Carte>
        ) : (
          <Carte>
            <EnTeteCarte
              titre={`${libelleMois(mois)} · ${euros(apercu.donnees.totalCentimes)} à payer`}
              sousTitre={apercu.donnees.refus ?? `${apercu.donnees.lignes.length} ligne(s), dont ${apercu.donnees.lignes.filter((l) => l.regularisation).length} régularisation(s).`}
              action={
                apercu.donnees.refus ? null : (
                  <BoutonValider mois={mois} libelle={libelleMois(mois)} total={euros(apercu.donnees.totalCentimes)} />
                )
              }
            />
            {apercu.donnees.lignes.length === 0 ? (
              <p className="px-5 py-4 text-sm text-texte-doux">Rien à payer pour ce mois.</p>
            ) : (
              <Tableau>
                <EnTeteTableau>
                  <tr>
                    <Th>Personne</Th>
                    <Th>Événement</Th>
                    <Th>Compte · consultant</Th>
                    <Th className="text-right">Dû</Th>
                    <Th className="text-right">Déjà payé</Th>
                    <Th className="text-right">À payer</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {apercu.donnees.lignes.map((ligne) => (
                    <LigneTableau key={`${ligne.utilisateurId}|${ligne.cle}`}>
                      <Td className="font-medium">{ligne.personne}</Td>
                      <Td>
                        {ligne.libelle}
                        {ligne.regularisation ? (
                          <span className="ml-2">
                            <Badge ton="attention">Régularisation</Badge>
                          </span>
                        ) : null}
                        {ligne.motif ? <span className="block text-xs text-texte-doux">{ligne.motif}</span> : null}
                      </Td>
                      <Td className="text-texte-doux">{[ligne.compte, ligne.consultant].filter(Boolean).join(" · ") || "—"}</Td>
                      <Td className="text-right tabular-nums">{euros(ligne.duCentimes)}</Td>
                      <Td className="text-right tabular-nums text-texte-doux">{euros(ligne.dejaPayeCentimes)}</Td>
                      <Td className="text-right font-semibold tabular-nums">{euros(ligne.montantCentimes)}</Td>
                    </LigneTableau>
                  ))}
                </CorpsTableau>
              </Tableau>
            )}
          </Carte>
        )}

        {/* Les jours du mois, par consultant (08/12/2026) : pré-remplis, corrigés avant de valider. */}
        {jours.succes ? (
          <Carte data-jours-variable>
            <EnTeteCarte
              titre={`Jours du mois · ${jours.donnees.lignes.length} mission(s)`}
              sousTitre={
                jours.donnees.valide
                  ? "Mois validé : ces jours sont figés."
                  : "Pré-remplis : le CRA validé, sinon les factures, sinon les jours théoriques (jours ouvrés, fériés exclus, × occupation). Corrigez les exceptions avant de valider : ces jours font les 60 jours d'acquisition et la prime de marge."
              }
            />
            {jours.donnees.lignes.length === 0 ? (
              <p className="px-5 py-4 text-sm text-texte-doux">Aucune mission n&apos;a couru ce mois-ci.</p>
            ) : (
              <Tableau>
                <EnTeteTableau>
                  <tr>
                    <Th>Consultant</Th>
                    <Th>Client · porteur</Th>
                    <Th>D&apos;où viennent les jours</Th>
                    <Th className="text-right">Jours retenus</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {jours.donnees.lignes.map((ligne) => (
                    <LigneTableau key={ligne.missionId}>
                      <Td className="font-medium">{ligne.consultant}</Td>
                      <Td className="text-texte-doux">{[ligne.client, ligne.porteur].filter(Boolean).join(" · ")}</Td>
                      <Td>
                        {SOURCES[ligne.source]}
                        {ligne.source === "CORRIGE" ? (
                          <span className="block text-xs text-texte-doux">
                            Calcul : {enJours(ligne.calculesCentiemes)} j{ligne.sourceCalculee ? ` (${SOURCES[ligne.sourceCalculee].toLowerCase()})` : ""}
                          </span>
                        ) : null}
                      </Td>
                      <Td className="text-right">
                        {jours.donnees.valide ? (
                          <span className="tabular-nums">{enJours(ligne.joursCentiemes)}</span>
                        ) : (
                          <CorrectionJours
                            // Remonté quand le serveur change la valeur : un état
                            // initialisé depuis une propriété ne la suit pas.
                            key={`${ligne.missionId}:${ligne.joursCentiemes}`}
                            missionId={ligne.missionId}
                            mois={jours.donnees.mois}
                            valeur={enJours(ligne.joursCentiemes)}
                            corrige={ligne.source === "CORRIGE"}
                            libelle={`Jours de ${ligne.consultant}`}
                          />
                        )}
                      </Td>
                    </LigneTableau>
                  ))}
                </CorpsTableau>
              </Tableau>
            )}
          </Carte>
        ) : null}

        {apercu.succes && apercu.donnees.signalements.length > 0 ? (
          <Carte>
            <EnTeteCarte
              titre={`Primes payées devenues non dues · ${apercu.donnees.signalements.length}`}
              sousTitre="Rien n'est déduit d'office. Reprendre : le montant se déduira du variable à venir, jamais au-delà d'un mois, le reste se reporte. Ne pas reprendre : il reste acquis. Motif obligatoire, journalisé."
            />
            <ul className="divide-y divide-bordure">
              {apercu.donnees.signalements.map((ligne) => (
                <li key={`${ligne.utilisateurId}|${ligne.cle}`} className="grid gap-3 px-5 py-3 text-sm sm:grid-cols-2">
                  <div>
                    <p className="font-medium text-texte">
                      {ligne.personne} · {ligne.libelle}
                    </p>
                    <p className="text-xs text-texte-doux">
                      {[ligne.compte, ligne.consultant].filter(Boolean).join(" · ") || "—"}
                    </p>
                    <p className="mt-1 text-xs text-texte">
                      Payé {euros(ligne.payeCentimes)} · dû {euros(ligne.duCentimes)} ·{" "}
                      <span className="font-semibold">{euros(ligne.ecartCentimes)} en trop</span>
                    </p>
                  </div>
                  <DecisionPrimeNonDue utilisateurId={ligne.utilisateurId} cle={ligne.cle} />
                </li>
              ))}
            </ul>
          </Carte>
        ) : null}

        <Carte>
          <EnTeteCarte titre="Mois validés" sousTitre="Chaque fichier relit les lignes figées du mois ; chaque téléchargement est consigné au journal." />
          {validations.donnees.length === 0 ? (
            <p className="px-5 py-4 text-sm text-texte-doux">Aucun mois validé pour l&apos;instant.</p>
          ) : (
            <ul className="divide-y divide-bordure">
              {validations.donnees.map((validation) => (
                <li key={validation.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <Link href={`/administration/variables/validation?mois=${validation.mois}`} className="font-medium text-marque-texte hover:underline">
                    {libelleMois(validation.mois)}
                  </Link>
                  <span className="text-texte-doux">
                    {euros(validation.totalCentimes)} · {validation.lignes} ligne(s) · validé le {formaterDateHeure(validation.valideLe)}
                    {validation.validePar ? ` par ${validation.validePar}` : ""}
                  </span>
                  <span className="ml-auto">
                    {exporter ? <LienExport mois={validation.mois} /> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Carte>
      </div>
    </>
  );
}

function LienExport({ mois }: { mois: string }) {
  return (
    <a
      href={`/administration/variables/validation/export?mois=${mois}`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-bordure px-3 py-1.5 text-xs font-medium text-texte hover:bg-survol"
    >
      <Download className="size-3.5" /> Fichier de paie (CSV)
    </a>
  );
}
