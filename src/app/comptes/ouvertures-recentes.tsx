/**
 * =============================================================================
 *  L'historique des ouvertures de compte (lot 9b) — filtre « Ouverts
 *  récemment » de Comptes & contacts depuis le lot 10h
 * =============================================================================
 *  L'annonce passe en quelques secondes ; celui qui était en réunion ne l'a
 *  pas vue. Cet écran est sa trace : qui a ouvert quoi, et quand.
 *
 *  IL N'EST PAS CLOISONNÉ, pour la même raison que l'annonce : le nom d'un
 *  compte et la personne qui le suit sont partagés par tout le monde
 *  (règle 17), et une ouverture de compte est une nouvelle du GROUPE. La
 *  masquer à qui n'est pas dans le périmètre la viderait de son sens.
 *
 *  C'EST POURQUOI LE FILTRE NE PASSE PAS PAR `listerComptes` : la liste des
 *  comptes est bornée par la société (règle 32), l'historique ne l'était pas.
 *  Filtrer la liste aurait fait disparaître des ouvertures que tout le monde
 *  voyait avant la fusion. Le filtre affiche donc ce même historique, lu par
 *  le même service. Ancienne adresse : `/comptes/ouvertures`.
 * =============================================================================
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { PartyPopper } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, Avatar, EtatVide, Vide } from "@/components/ui/primitives";
import { Pagination } from "@/components/ui/pagination";
import {
  Tableau,
  EnTeteTableau,
  CorpsTableau,
  LigneTableau,
  Th,
  Td,
} from "@/components/ui/tableau";
import { formaterDateHeure, formaterNombre } from "@/lib/utils";
import { listerOuvertures } from "@/lib/services/ouvertures";
import { contexteLecture } from "@/lib/utilisateur-courant";

const PAR_PAGE = 25;

export async function OuverturesRecentes({
  parametres,
  onglets,
}: {
  parametres: { page?: string; filtre?: string };
  onglets: ReactNode;
}) {
  const page = Math.max(1, Number(parametres.page) || 1);

  const { lignes, total } = await listerOuvertures(
    { page, parPage: PAR_PAGE },
    await contexteLecture(),
  );

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Comptes & contacts"
        sousTitre={
          total === 0
            ? "Ouverts récemment : chaque premier D+ ouvre un compte. La liste se remplira toute seule."
            : `Ouverts récemment : ${formaterNombre(total)} compte${total > 1 ? "s" : ""} ouvert${total > 1 ? "s" : ""} depuis la mise en service.`
        }
      >
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-marque/40 bg-marque/10 px-3 font-semibold text-texte">
            <PartyPopper className="size-4" /> Ouverts récemment
          </span>
          <Link href="/comptes" className="text-marque-texte hover:text-marque-texte-fort">
            Revenir à tous les comptes
          </Link>
        </div>
      </EnTetePage>

      <div className="p-8">
        <Carte className="overflow-hidden">
          {lignes.length === 0 ? (
            <EtatVide
              icone={<PartyPopper className="size-5" />}
              titre="Aucune ouverture pour l'instant"
              description="Un compte s'ouvre à son premier D+ : le consultant démarre, le prospect devient client, et tout le monde le voit à l'écran. L'historique commence à la mise en service de cette fonctionnalité — les clients gagnés avant n'y figurent pas."
            />
          ) : (
            <Tableau enCartes>
              <EnTeteTableau>
                <tr>
                  <Th>Compte ouvert</Th>
                  <Th>Par</Th>
                  <Th className="text-right">Le</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {lignes.map((ouverture) => (
                  <LigneTableau key={ouverture.id}>
                    <Td libelle="Compte">
                      <Link
                        href={`/comptes/${ouverture.compteId}`}
                        className="group flex items-center gap-3"
                      >
                        <Avatar texte={ouverture.compteNom.slice(0, 2).toUpperCase()} />
                        <span className="truncate font-medium text-texte transition-colors group-hover:text-marque-texte">
                          {ouverture.compteNom}
                        </span>
                      </Link>
                    </Td>
                    <Td libelle="Par">
                      {ouverture.parQui ? (
                        <span className="text-texte-doux">{ouverture.parQui}</span>
                      ) : (
                        // La fiche de la personne a disparu depuis : le fait,
                        // lui, demeure.
                        <Vide />
                      )}
                    </Td>
                    <Td libelle="Le" className="text-right text-xs text-texte-doux">
                      {formaterDateHeure(ouverture.ouvertLe)}
                    </Td>
                  </LigneTableau>
                ))}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>

        <Pagination
          page={page}
          nombrePages={Math.max(1, Math.ceil(total / PAR_PAGE))}
          total={total}
          parPage={PAR_PAGE}
          parametres={parametres}
        />
      </div>
    </>
  );
}
