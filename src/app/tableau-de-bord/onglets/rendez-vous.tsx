/**
 * =============================================================================
 *  Tableau de bord › Mes RDV (décision de Louis du 16/12/2026)
 * =============================================================================
 *  Les rendez-vous business, les miens ou ceux de mon équipe, dans un tableau :
 *  Date · Client · Contact · Fonction · Statut · Information · Action. Chaque
 *  ligne est TEINTÉE par son état — rien pour un « Prévu », vert pour un
 *  « Effectué », rouge pour un « No-show » ou un « Annulé » —, par les jetons
 *  de `globals.css` seulement (règle 1). Aucun chiffre financier.
 *
 *  Tout vient de `lireMesRendezVous` : l'écran range, il ne lit rien d'autre.
 *  Un « Prévu » dont l'heure est passée se conclut sur la fiche du contact
 *  (« Ce rendez-vous a-t-il eu lieu ? ») ou depuis Ma journée.
 * =============================================================================
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { SelecteurSegmente } from "@/components/ui/carte-chiffre";
import { ActionEtatVide, BoutonLien, Carte, EtatVide } from "@/components/ui/primitives";
import { ETATS_MES_RENDEZ_VOUS, lireReferentiel } from "@/lib/referentiels";
import { LIGNES_MES_RDV_MAX, lireMesRendezVous, type LigneMesRendezVous } from "@/lib/services/mes-rendez-vous";
import { cn, formaterDate, formaterDateHeure } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";

const ADRESSE = "/tableau-de-bord?onglet=rdv";

/** La teinte d'une ligne, par son état. Un « Prévu » garde le fond de la carte. */
const TEINTES: Record<string, string> = {
  PRIS: "",
  REALISE: "bg-succes-doux",
  NON_HONORE: "bg-danger-doux",
  ANNULE: "bg-danger-doux",
};

type Parametres = { portee?: string; statut?: string; nombre?: string };

/** L'adresse de l'onglet avec un paramètre changé ; « Voir plus » repart d'ici. */
function adresse(parametres: Parametres, change: Partial<Parametres>): string {
  const suite = new URLSearchParams();
  const fusion = { ...parametres, ...change };
  for (const cle of ["portee", "statut", "nombre"] as const) {
    const valeur = fusion[cle];
    if (valeur) suite.set(cle, valeur);
  }
  const reste = suite.toString();
  return `${ADRESSE}${reste ? `&${reste}` : ""}`;
}

function Ligne({ rdv }: { rdv: LigneMesRendezVous }) {
  const etat = lireReferentiel(ETATS_MES_RENDEZ_VOUS, rdv.etat);
  return (
    <tr className={cn("align-top", TEINTES[rdv.etat])} data-rdv={rdv.id} data-etat-rdv={rdv.etat}>
      <td className="px-4 py-3 text-sm whitespace-nowrap text-texte">{formaterDateHeure(rdv.date)}</td>
      <td className="px-4 py-3 text-sm text-texte">
        {rdv.compte ? (
          <>
            <Link href={`/comptes/${rdv.compte.id}`} className="font-medium text-texte hover:text-marque-texte hover:underline">
              {rdv.compte.nom}
            </Link>
            {rdv.compte.maisonMere ? (
              <span className="block text-xs text-texte-doux">Groupe {rdv.compte.maisonMere.nom}</span>
            ) : null}
          </>
        ) : (
          <span className="text-texte-doux">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-sm">
        {rdv.contact ? (
          <Link
            href={`/contacts/${rdv.contact.id}#echanges`}
            className="font-medium text-marque-texte hover:underline"
            data-contact-rdv={rdv.contact.id}
          >
            {rdv.contact.nom}
          </Link>
        ) : (
          <span className="text-texte-doux">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-sm text-texte-doux">{rdv.contact?.fonction ?? "—"}</td>
      <td className="px-4 py-3">
        <Badge ton={etat.ton} petit>
          {etat.libelle}
        </Badge>
      </td>
      <td className="px-4 py-3 text-sm text-texte">
        {rdv.information ? (
          <span className="line-clamp-2 whitespace-pre-line" title={rdv.information}>
            {rdv.information}
          </span>
        ) : (
          <span className="text-texte-doux">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-sm text-texte">
        {rdv.action ? (
          <>
            <span className="block">{rdv.action.titre}</span>
            <span className="block text-xs text-texte-doux">pour le {formaterDate(rdv.action.echeanceLe)}</span>
          </>
        ) : (
          <span className="text-texte-doux">—</span>
        )}
      </td>
    </tr>
  );
}

export async function OngletRendezVous({ parametres, onglets }: { parametres: Parametres; onglets: ReactNode }) {
  const contexte = await contexteLecture();
  const lu = await lireMesRendezVous(contexte, parametres);
  const aVenir = lu.lignes.filter((ligne) => ligne.aVenir).length;

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Tableau de bord"
        sousTitre={
          lu.total === 0
            ? "Aucun rendez-vous à afficher."
            : `${lu.total} rendez-vous${aVenir > 0 ? `, dont ${aVenir} à venir` : ""}.`
        }
      />
      <div className="space-y-4 p-4 sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <SelecteurSegmente
            libelle="Portée"
            data-portee-rdv=""
            options={[
              { cle: "moi", libelle: "Moi", href: adresse(parametres, { portee: "moi", nombre: undefined }), actif: lu.portee === "moi" },
              {
                cle: "equipe",
                libelle: "Mon équipe",
                href: adresse(parametres, { portee: "equipe", nombre: undefined }),
                actif: lu.portee === "equipe",
              },
            ]}
          />
          <SelecteurSegmente
            libelle="Statut"
            data-statut-rdv=""
            options={[
              { cle: "tous", libelle: "Tous", href: adresse(parametres, { statut: undefined, nombre: undefined }), actif: !lu.statut },
              ...ETATS_MES_RENDEZ_VOUS.map((etat) => ({
                cle: etat.valeur,
                libelle: etat.libelle,
                href: adresse(parametres, { statut: etat.valeur, nombre: undefined }),
                actif: lu.statut === etat.valeur,
              })),
            ]}
          />
        </div>

        {lu.lignes.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<CalendarClock aria-hidden className="size-5" />}
              titre="Aucun rendez-vous"
              description={
                lu.statut
                  ? "Aucun rendez-vous dans cet état. Choisissez « Tous » pour tout revoir."
                  : "Un rendez-vous pris au Mode appel ou sur une fiche apparaît ici."
              }
              action={<ActionEtatVide href="/prospection/appel">Ouvrir le Mode appel</ActionEtatVide>}
            />
          </Carte>
        ) : (
          <Carte className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[56rem] text-left" data-mes-rdv="">
                <thead className="border-b border-bordure bg-surface-basse">
                  <tr className="text-xs font-semibold tracking-wide text-texte-doux uppercase">
                    {["Date", "Client", "Contact", "Fonction", "Statut", "Information", "Action"].map((colonne) => (
                      <th key={colonne} scope="col" className="px-4 py-2.5">
                        {colonne}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-bordure">
                  {lu.lignes.map((rdv) => (
                    <Ligne key={rdv.id} rdv={rdv} />
                  ))}
                </tbody>
              </table>
            </div>
            {lu.total > lu.lignes.length ? (
              <div className="flex items-center justify-between gap-3 border-t border-bordure px-4 py-3">
                <p className="text-xs text-texte-doux">
                  {lu.lignes.length} sur {lu.total} rendez-vous affichés.
                </p>
                <BoutonLien
                  href={adresse(parametres, { nombre: String(lu.nombre + LIGNES_MES_RDV_MAX) })}
                  taille="sm"
                  variante="secondaire"
                  data-voir-plus-rdv=""
                >
                  Voir plus
                </BoutonLien>
              </div>
            ) : null}
          </Carte>
        )}
      </div>
    </>
  );
}
