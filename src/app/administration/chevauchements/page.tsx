/**
 * =============================================================================
 *  Administration › Chevauchements des listes (lot « Listes par BM »)
 * =============================================================================
 *  Décision de Louis du 16/12/2026 : depuis ce lot, un contact n'entre que
 *  dans UNE liste active. Ceux qui étaient déjà dans plusieurs restent comme
 *  ils sont — on ne corrige pas tout seul — et cette page les montre, avec
 *  chaque liste et son BM, pour trancher à la main. Lecture seule, Founders
 *  seulement ; la barrière est dans le service.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Layers } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EtatVide } from "@/components/ui/primitives";
import { Tableau, EnTeteTableau, CorpsTableau, LigneTableau, Th, Td } from "@/components/ui/tableau";
import { formaterNombre } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireChevauchements } from "@/lib/services/listes-par-bm";

export const metadata: Metadata = { title: "Chevauchements des listes" };
export const dynamic = "force-dynamic";

export default async function PageChevauchements() {
  const resultat = await lireChevauchements(await contexteLecture());
  if (!resultat.succes) notFound();
  const { total, lignes } = resultat.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration", href: "/administration" }, { libelle: "Chevauchements des listes" }]}
        titre="Chevauchements des listes"
        sousTitre="Les contacts présents dans plusieurs listes actives. Rien n'est corrigé tout seul : retirez-les de la liste qui ne doit pas les garder."
      />
      <div className="p-8">
        <Carte>
          {lignes.length === 0 ? (
            <EtatVide
              icone={<Layers className="size-5" />}
              titre="Aucun chevauchement"
              description="Chaque contact est dans une seule liste active."
              rienAFaire
            />
          ) : (
            <>
              <p className="px-5 pt-4 text-sm text-texte-doux" data-total-chevauchements={total}>
                {formaterNombre(total)} contact{total > 1 ? "s" : ""} dans plusieurs listes actives
                {total > lignes.length ? ` — les ${formaterNombre(lignes.length)} premiers ci-dessous` : ""}.
              </p>
              <Tableau>
                <EnTeteTableau>
                  <tr>
                    <Th>Contact</Th>
                    <Th>Entreprise</Th>
                    <Th>Listes actives et leur BM</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {lignes.map((ligne) => (
                    <LigneTableau key={ligne.contactId} data-chevauchement={ligne.contactId}>
                      <Td>
                        <Link href={`/contacts/${ligne.contactId}`} className="font-medium text-marque-texte hover:underline">
                          {ligne.contact}
                        </Link>
                      </Td>
                      <Td>{ligne.compte ?? "—"}</Td>
                      <Td>
                        <ul className="space-y-1">
                          {ligne.listes.map((liste) => (
                            <li key={liste.id}>
                              <Link href={`/listes/${liste.id}`} className="text-marque-texte hover:underline">
                                {liste.nom}
                              </Link>{" "}
                              <span className="text-texte-doux">— {liste.bm}</span>
                            </li>
                          ))}
                        </ul>
                      </Td>
                    </LigneTableau>
                  ))}
                </CorpsTableau>
              </Tableau>
            </>
          )}
        </Carte>
      </div>
    </>
  );
}
