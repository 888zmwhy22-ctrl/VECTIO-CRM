/**
 * =============================================================================
 *  Comptes & contacts › Porteurs des comptes (16/12/2026)
 * =============================================================================
 *  Combien de comptes porte chacun, société par société, et la réattribution
 *  en masse qui rend « Répartir entre BM » utilisable (décision de Louis).
 *  Founders seulement : le service refuse les autres, la page n'en fait
 *  qu'un « introuvable ».
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { SelecteurSegmente } from "@/components/ui/carte-chiffre";
import { Tableau, EnTeteTableau, CorpsTableau, LigneTableau, Th, Td } from "@/components/ui/tableau";
import { formaterNombre } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { listerImportsALiberer, lirePorteursDesComptes } from "@/lib/services/reattribution-comptes";
import { tousLesBm } from "@/lib/services/repartition";
import { lireChoixSocietesContact } from "@/lib/services/societes";
import { FormulaireReattribution } from "./formulaire-reattribution";
import { FormulaireLiberation } from "./formulaire-liberation";

export const metadata: Metadata = { title: "Porteurs des comptes" };
export const dynamic = "force-dynamic";

type Brut = Record<string, string | string[] | undefined>;
const un = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur) ?? "";

export default async function PagePorteurs({ searchParams }: { searchParams: Promise<Brut> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  if (contexte.observateur) notFound();
  const societes = await lireChoixSocietesContact(contexte);
  const societe = un(parametres.societe) || contexte.entite;
  const [porteurs, bms, imports] = await Promise.all([lirePorteursDesComptes(societe, contexte), tousLesBm(contexte), listerImportsALiberer(contexte)]);
  if (!porteurs.succes || !bms.succes || !imports.succes) notFound();
  const { lignes, comptes } = porteurs.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Comptes & contacts", href: "/comptes" }, { libelle: "Porteurs des comptes" }]}
        titre="Porteurs des comptes"
        sousTitre="Qui porte quels comptes, et la réattribution en masse. « Répartir entre BM » envoie chaque compte attribué à son porteur : répartissez d'abord les comptes."
      />
      <div className="space-y-6 p-8">
        <SelecteurSegmente
          libelle="Société des comptes"
          options={societes.map((s) => ({ cle: s.code, libelle: s.nom, href: `/comptes/porteurs?societe=${s.code}`, actif: s.code === societe }))}
        />
        <Carte>
          <EnTeteCarte titre="Comptes actifs par porteur" sousTitre={`${formaterNombre(comptes)} compte(s) dans cette société.`} />
          <Tableau>
            <EnTeteTableau>
              <tr>
                <Th>Porteur</Th>
                <Th className="text-right">Comptes</Th>
                <Th className="text-right">dont clients</Th>
                <Th className="text-right">Contacts</Th>
                <Th className="text-right">Part</Th>
              </tr>
            </EnTeteTableau>
            <CorpsTableau>
              {lignes.map((ligne) => (
                <LigneTableau key={ligne.porteurId ?? "sans"} data-porteur={ligne.porteurId ?? "sans"}>
                  <Td>
                    {ligne.libelle}
                    {ligne.actif ? null : <span className="ml-2 text-xs text-texte-faible">(désactivé)</span>}
                  </Td>
                  <Td className="text-right tabular-nums" data-porteur-comptes>
                    {formaterNombre(ligne.comptes)}
                  </Td>
                  <Td className="text-right tabular-nums">{formaterNombre(ligne.clients)}</Td>
                  <Td className="text-right tabular-nums">{formaterNombre(ligne.contacts)}</Td>
                  <Td className="text-right tabular-nums">{comptes > 0 ? `${Math.round((ligne.comptes * 100) / comptes)} %` : "—"}</Td>
                </LigneTableau>
              ))}
            </CorpsTableau>
          </Tableau>
        </Carte>
        <Carte className="overflow-visible p-6">
          <FormulaireReattribution
            societe={societe}
            porteurs={lignes.map((l) => ({ valeur: l.porteurId ?? "sans", libelle: `${l.libelle} — ${l.comptes} compte(s)` }))}
            bms={bms.donnees}
          />
        </Carte>
        <Carte className="overflow-visible p-6">
          <FormulaireLiberation
            societe={societe}
            porteurs={lignes.map((l) => ({ valeur: l.porteurId ?? "sans", libelle: `${l.libelle} — ${l.comptes} compte(s)` }))}
            imports={imports.donnees.map((i) => ({ valeur: i.id, libelle: i.libelle }))}
          />
        </Carte>
      </div>
    </>
  );
}
