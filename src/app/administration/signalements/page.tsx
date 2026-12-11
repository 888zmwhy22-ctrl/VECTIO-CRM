/**
 * =============================================================================
 *  Problèmes signalés (lot 3b)
 * =============================================================================
 *  Ce que l'équipe a envoyé par « Signaler un problème » : qui, quand, sur
 *  quelle page, avec quelle version, et le message. Un signalement ne se
 *  supprime pas (règle 8) : il se marque traité, au journal.
 *
 *  Le droit est vérifié dans le service (`CONSULTER_SIGNALEMENTS`, règle 15).
 * =============================================================================
 */

import { BoutonSoumettre } from "@/components/ui/bouton-soumettre";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, LifeBuoy } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { listerSignalements } from "@/lib/services/signalements";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure } from "@/lib/utils";
import { marquerTraite } from "@/app/administration/signalements/actions";

export const metadata: Metadata = { title: "Problèmes signalés" };
export const dynamic = "force-dynamic";

export default async function PageSignalements({
  searchParams,
}: {
  searchParams: Promise<{ tous?: string | string[] }>;
}) {
  const tous = Boolean((await searchParams).tous);
  const resultat = await listerSignalements(await contexteLecture(), { aTraiter: !tous });
  if (!resultat.succes) notFound();
  const signalements = resultat.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Problèmes signalés" }]}
        titre="Problèmes signalés"
        sousTitre="Envoyés depuis « Mon profil » ou la bulle d'actions. La page, la personne, la date et la version sont posées par le serveur."
      />

      <div className="space-y-6 p-8">
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre={tous ? "Tous les signalements" : "À traiter"}
            sousTitre="Des plus récents aux plus anciens — les deux cents derniers au plus."
            action={
              <Link
                href={tous ? "/administration/signalements" : "/administration/signalements?tous=1"}
                className="text-sm text-marque-texte hover:text-marque-texte-fort"
              >
                {tous ? "Seulement ceux à traiter" : "Voir aussi les traités"}
              </Link>
            }
          />
          {signalements.length === 0 ? (
            <EtatVide
              icone={<LifeBuoy className="size-5" />}
              titre={tous ? "Aucun signalement" : "Rien à traiter"}
              description="Quand quelqu'un signale un problème, il apparaît ici."
              rienAFaire
            />
          ) : (
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>Quand</Th>
                  <Th>Qui</Th>
                  <Th>Page et version</Th>
                  <Th>Message</Th>
                  <Th>État</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {signalements.map((signalement) => (
                  <LigneTableau key={signalement.id}>
                    <Td>
                      <span className="text-texte-doux tabular-nums">{formaterDateHeure(signalement.creeLe)}</span>
                    </Td>
                    <Td>
                      <span className="text-texte">{signalement.auteur ?? "—"}</span>
                    </Td>
                    <Td className="max-w-[16rem]">
                      <p className="truncate text-texte" title={signalement.chemin}>
                        {signalement.chemin}
                      </p>
                      <p className="truncate text-xs text-texte-faible">{signalement.version ?? "version inconnue"}</p>
                    </Td>
                    <Td className="max-w-[32rem]">
                      <p className="text-sm break-words whitespace-pre-wrap text-texte-doux">{signalement.message}</p>
                    </Td>
                    <Td>
                      {signalement.traiteLe ? (
                        <div className="space-y-1">
                          <Badge ton="succes" petit>
                            Traité
                          </Badge>
                          <p className="text-xs text-texte-faible">
                            {formaterDateHeure(signalement.traiteLe)}
                            {signalement.traitePar ? ` · ${signalement.traitePar}` : ""}
                          </p>
                        </div>
                      ) : (
                        <form action={marquerTraite}>
                          <input type="hidden" name="id" value={signalement.id} />
                          <BoutonSoumettre variante="secondaire" taille="sm">
                            <Check className="size-4" />
                            Marquer traité
                          </BoutonSoumettre>
                        </form>
                      )}
                    </Td>
                  </LigneTableau>
                ))}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>
      </div>
    </>
  );
}
