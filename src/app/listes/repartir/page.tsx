/**
 * =============================================================================
 *  Répartir des prospects entre BM (lot « Listes par BM », 16/12/2026)
 * =============================================================================
 *  Ouverte depuis Comptes & contacts et le Mode appel, avec les filtres en
 *  cours. Réservée aux Founders : le service le décide (`bmsProposes` refuse
 *  sans `REPARTIR_SES_COMPTES`), la page n'en fait qu'un « introuvable ».
 *  Le formulaire montre un APERÇU — par BM, comptes et contacts ajoutés ;
 *  chaque écarté et pourquoi — avant d'écrire quoi que ce soit.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien, Carte } from "@/components/ui/primitives";
import { STATUTS_CONTACT_PROPOSES } from "@/lib/referentiels";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { bmsProposes, tousLesBm } from "@/lib/services/repartition";
import { lireChoixSocietesContact } from "@/lib/services/societes";
import { FormulaireRepartition } from "./formulaire-repartition";

export const metadata: Metadata = { title: "Répartir entre BM" };
export const dynamic = "force-dynamic";

type Brut = Record<string, string | string[] | undefined>;
const un = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur) ?? "";

export default async function PageRepartir({ searchParams }: { searchParams: Promise<Brut> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  if (contexte.observateur) notFound();

  const societe = un(parametres.societe) || contexte.entite;
  const recherche = un(parametres.q);
  const proposes = await bmsProposes(new URLSearchParams({ societe }).toString(), contexte);
  if (!proposes.succes) notFound();
  // Tous les BM actifs, pour en choisir d'autres que ceux de la société.
  const [tous, societes] = await Promise.all([tousLesBm(contexte), lireChoixSocietesContact(contexte)]);
  const statutsDemandes = ([] as string[]).concat(parametres.statut ?? []).filter(Boolean);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Listes", href: "/listes" }, { libelle: "Répartir entre BM" }]}
        titre="Répartir entre BM"
        sousTitre="Chaque BM reçoit sa liste. Un compte n'est jamais coupé entre deux BM ; un compte attribué va à son BM. Le porteur des comptes ne change pas."
        actions={
          <BoutonLien href={`/comptes/porteurs?societe=${societe}`} data-porteurs-comptes="">
            Porteurs des comptes
          </BoutonLien>
        }
      />
      <div className="p-8">
        <Carte className="overflow-visible p-6">
          <FormulaireRepartition
            recherche={recherche}
            societe={societe}
            societes={societes.map((s) => ({ valeur: s.code, libelle: s.nom }))}
            statuts={STATUTS_CONTACT_PROPOSES.map((s) => ({ valeur: s.valeur, libelle: s.libelle }))}
            statutsInitiaux={statutsDemandes.length > 0 ? statutsDemandes : ["A_CONTACTER", "NRP"]}
            bmsProposes={proposes.donnees}
            tousLesBm={tous.succes ? tous.donnees : proposes.donnees}
          />
        </Carte>
      </div>
    </>
  );
}
