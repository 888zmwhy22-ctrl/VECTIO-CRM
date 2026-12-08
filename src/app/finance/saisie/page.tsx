/**
 * =============================================================================
 *  Finance › Saisie (Finance v2, décision de Louis du 07/12/2026)
 * =============================================================================
 *  Ce que l'écran Finance a laissé pour rester lisible d'un coup d'œil : les
 *  missions d'un mois, avec leur CRA et leurs factures — saisis sur la ligne
 *  —, et les créances par client (`#creances`, où mènent les deux chiffres de
 *  l'écran Finance). Les charges mensuelles ont leur page.
 *
 *  Lire demande `VOIR_FINANCE` ; écrire, `SAISIR_FINANCE` hors « voir comme »
 *  (`peutSaisirFinance`). Le service revérifie tout (règle 15).
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireSaisieFinance, SOCIETE_GROUPE } from "@/lib/services/pilotage";
import { peutSaisirFinance } from "@/lib/services/finance-saisie";
import { LigneMissionFinance } from "@/app/finance/ligne-mission";
import { cn } from "@/lib/utils";
import { fonctionActive } from "@/lib/interrupteurs";
import { aFacturer, craAValider, listerFacturesARegler } from "@/lib/services/fin-de-mois";
import { FinDeMois } from "@/app/finance/saisie/fin-de-mois";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Finance · Saisie" };
export const dynamic = "force-dynamic";

const NOMS_MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const NOMS_MOIS_LONGS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

type Parametres = { societe?: string | string[]; annee?: string | string[]; mois?: string | string[] };
const premier = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur);
const montant = (centimes: number) => `${Math.round(centimes / 100).toLocaleString("fr-FR")} €`;

export default async function PageSaisieFinance({ searchParams }: { searchParams: Promise<Parametres> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const maintenant = new Date();
  const anneeDemandee = Number(premier(parametres.annee));
  const annee = Number.isInteger(anneeDemandee) && anneeDemandee >= 2000 && anneeDemandee <= 2100 ? anneeDemandee : maintenant.getFullYear();
  const moisDemande = Number(premier(parametres.mois));
  const mois = Number.isInteger(moisDemande) && moisDemande >= 1 && moisDemande <= 12 ? moisDemande : maintenant.getMonth() + 1;

  const resultat = await lireSaisieFinance({ societe: premier(parametres.societe), annee, mois }, contexte, maintenant);
  if (!resultat.succes) notFound();
  const saisie = resultat.donnees;
  const peutSaisir = peutSaisirFinance(contexte);
  // Audit Business first : la fin de mois groupée, pour qui saisit.
  const finDeMois = peutSaisir && fonctionActive("FIN_DE_MOIS_RAPIDE");
  const facturesARegler = finDeMois
    ? await listerFacturesARegler(
        {
          societe: saisie.societe,
          codes: saisie.societe === SOCIETE_GROUPE ? saisie.societes.map((societe) => societe.code) : [saisie.societe],
        },
        contexte,
      )
    : [];

  const adresse = (changements: Partial<{ societe: string; annee: number; mois: number }>) => {
    const cible = { societe: saisie.societe, annee, mois, ...changements };
    return `/finance/saisie?societe=${encodeURIComponent(cible.societe)}&annee=${cible.annee}&mois=${cible.mois}`;
  };

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Finance", href: `/finance?societe=${encodeURIComponent(saisie.societe)}` }, { libelle: "Saisie" }]}
        titre="Saisie"
        sousTitre="CRA et factures du mois, créances par client. Tout se saisit ici, sans Qonto ni Payfit ; ce qui vient d'eux se lit sans se modifier."
        actions={
          <BoutonLien href={`/finance/charges?societe=${encodeURIComponent(saisie.societe)}`} taille="sm">
            Charges
          </BoutonLien>
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        <div className="flex flex-wrap items-center gap-2" data-espace-finance-societe={saisie.societe}>
          {saisie.societes.length > 1 ? (
            <Pastille href={adresse({ societe: SOCIETE_GROUPE })} active={saisie.societe === SOCIETE_GROUPE}>
              Groupe
            </Pastille>
          ) : null}
          {saisie.societes.map((societe) => (
            <Pastille key={societe.code} href={adresse({ societe: societe.code })} active={saisie.societe === societe.code}>
              {societe.nom}
            </Pastille>
          ))}
          <span className="mx-2 h-5 w-px bg-bordure" aria-hidden />
          <BoutonLien href={adresse({ annee: annee - 1 })} taille="sm" aria-label="Année précédente">
            ← {annee - 1}
          </BoutonLien>
          <span className="px-1 text-sm font-semibold text-texte">{annee}</span>
          <BoutonLien href={adresse({ annee: annee + 1 })} taille="sm" aria-label="Année suivante">
            {annee + 1} →
          </BoutonLien>
        </div>

        {finDeMois ? (
          <FinDeMois
            demande={{ societe: saisie.societe, annee, mois }}
            libelleMois={`${NOMS_MOIS_LONGS[mois - 1]} ${annee}`}
            libelleMoisPrecedent={NOMS_MOIS_LONGS[(mois + 10) % 12]}
            craAValider={saisie.missions.filter(craAValider).length}
            aFacturer={saisie.missions.filter(aFacturer).length}
            facturesARegler={facturesARegler}
            aujourdhui={format(maintenant, "yyyy-MM-dd")}
          />
        ) : null}

        {/* Les missions du mois */}
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre={`Missions de ${NOMS_MOIS_LONGS[mois - 1]} ${annee}`}
            sousTitre={peutSaisir ? "La saisie s'ouvre sur la ligne." : "En lecture seule."}
          />
          <div className="flex flex-wrap gap-1 border-b border-bordure px-5 pb-3">
            {NOMS_MOIS.map((nom, i) => (
              <Pastille key={nom} href={adresse({ mois: i + 1 })} active={i + 1 === mois} petite>
                {nom}
              </Pastille>
            ))}
          </div>
          {saisie.missions.length === 0 ? (
            <EtatVide titre="Aucune mission ce mois-ci" description="Ni jours prévus, ni CRA, ni facture pour ce mois." rienAFaire />
          ) : (
            <Tableau enCartes data-espace-finance-missions>
              <EnTeteTableau>
                <tr>
                  <Th>Consultant · client</Th>
                  <Th className="text-right">Jours prévus</Th>
                  <Th>CRA</Th>
                  <Th>Factures</Th>
                  <Th className="text-right">{peutSaisir ? "Saisir" : ""}</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {saisie.missions.map((mission) => (
                  <LigneMissionFinance key={mission.id} mission={mission} mois={saisie.mois} peutSaisir={peutSaisir} colonnes={5} />
                ))}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>

        {/* Les créances clients : la cible des deux chiffres de l'écran Finance */}
        <section id="creances" className="scroll-mt-6">
          <Carte className="overflow-hidden">
            <EnTeteCarte
              titre="Créances clients"
              sousTitre="Ce qui reste à encaisser aujourd'hui (TTC), échu ou non, toutes années confondues."
              action={
                <Badge ton={saisie.creancesTotal.echuCentimes > 0 ? "attention" : "succes"}>
                  {montant(saisie.creancesTotal.echuCentimes)} échu
                </Badge>
              }
            />
            {saisie.creances.length === 0 ? (
              <EtatVide titre="Aucune créance" description="Toutes les factures sont réglées." rienAFaire />
            ) : (
              <Tableau enCartes data-creances-detail>
                <EnTeteTableau>
                  <tr>
                    <Th>Client</Th>
                    <Th className="text-right">Échu</Th>
                    <Th className="text-right">Non échu</Th>
                    <Th className="text-right">Total</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {saisie.creances.map((creance) => (
                    <LigneTableau key={creance.client}>
                      <Td libelle="Client">
                        {creance.client}
                        <span className="block text-xs text-texte-doux">{creance.factures} facture(s)</span>
                      </Td>
                      <Td libelle="Échu" className={cn("text-right tabular-nums", creance.echuCentimes > 0 && "font-semibold text-danger")}>
                        {montant(creance.echuCentimes)}
                      </Td>
                      <Td libelle="Non échu" className="text-right tabular-nums">
                        {montant(creance.nonEchuCentimes)}
                      </Td>
                      <Td libelle="Total" className="text-right tabular-nums">
                        {montant(creance.echuCentimes + creance.nonEchuCentimes)}
                      </Td>
                    </LigneTableau>
                  ))}
                  <LigneTableau>
                    <Td className="font-semibold">Total</Td>
                    <Td className="text-right font-semibold tabular-nums" data-export-chiffre="Créances échues">
                      {montant(saisie.creancesTotal.echuCentimes)}
                    </Td>
                    <Td className="text-right font-semibold tabular-nums" data-export-chiffre="Créances non échues">
                      {montant(saisie.creancesTotal.nonEchuCentimes)}
                    </Td>
                    <Td className="text-right font-semibold tabular-nums">
                      {montant(saisie.creancesTotal.echuCentimes + saisie.creancesTotal.nonEchuCentimes)}
                    </Td>
                  </LigneTableau>
                </CorpsTableau>
              </Tableau>
            )}
          </Carte>
        </section>
      </div>
    </>
  );
}

function Pastille({ href, active, petite, children }: { href: string; active: boolean; petite?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-full border px-3 font-medium transition-colors",
        petite ? "py-0.5 text-xs" : "py-1 text-sm",
        active ? "border-marque bg-marque text-sur-marque" : "border-bordure bg-surface-haute text-texte hover:bg-survol",
      )}
    >
      {children}
    </Link>
  );
}
