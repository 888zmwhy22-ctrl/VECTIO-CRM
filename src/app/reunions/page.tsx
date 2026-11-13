/**
 * =============================================================================
 *  Comptes-rendus de réunion
 * =============================================================================
 *  Deux temps, séparés à l'écran comme ils le sont dans le service :
 *
 *    1. ANALYSER une réunion Teams — ce qui envoie sa transcription au service
 *       d'IA autorisé, et ne produit que des propositions ;
 *    2. VALIDER ces propositions, une par une ou en lot.
 *
 *  La page aplatit tout en texte avant de le passer au client : celui-ci ne
 *  reçoit aucune entité Prisma, et surtout aucune transcription — le CRM n'en
 *  conserve pas.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { PropositionsAValider, type ReunionAffichee } from "@/app/reunions/propositions-a-valider";
import { ReunionsAAnalyser } from "@/app/reunions/reunions-a-analyser";
import { lireConnexion } from "@/lib/services/connexions";
import { iaAutorisee } from "@/lib/services/ia";
import { listerReunionsAAnalyser, listerReunionsAValider } from "@/lib/services/reunions";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Comptes-rendus de réunion" };
export const dynamic = "force-dynamic";

/** Les valeurs d'une proposition, aplaties en texte pour le formulaire. */
function donneesLisibles(donneesJson: string): Record<string, string> {
  try {
    const brut = JSON.parse(donneesJson) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(brut).map(([champ, valeur]) => [champ, valeur === null ? "" : String(valeur)]),
    );
  } catch {
    // Un JSON abîmé ne doit pas faire tomber la page : la proposition
    // s'affiche vide, et reste rejetable.
    return {};
  }
}

export default async function PageReunions() {
  const contexte = await contexteLecture();
  const [connexion, aValider] = await Promise.all([
    lireConnexion(contexte),
    listerReunionsAValider(contexte),
  ]);

  const connecte = connexion.succes && connexion.donnees.connecte;
  const autorisee = iaAutorisee();

  // La lecture de l'agenda part chez Microsoft : elle peut échouer, et la
  // page doit rester utile — les propositions à valider, elles, sont en base.
  const candidates = connecte ? await listerReunionsAAnalyser(contexte) : null;

  const reunions: ReunionAffichee[] = aValider.map((reunion) => ({
    id: reunion.id,
    sujet: reunion.sujet,
    debutLe: reunion.debutLe.toISOString(),
    resume: reunion.resume,
    contact: reunion.contact
      ? { id: reunion.contact.id, nom: `${reunion.contact.prenom} ${reunion.contact.nom}`.trim() }
      : null,
    compte: reunion.compte,
    propositions: reunion.propositions
      .filter((proposition) => proposition.statut === "EN_ATTENTE")
      .map((proposition) => ({
        id: proposition.id,
        type: proposition.type,
        libelle: proposition.libelle,
        confiance: proposition.confiance,
        donnees: donneesLisibles(proposition.donneesJson),
      })),
  }));

  return (
    <>
      <EnTetePage
        titre="Comptes-rendus de réunion"
        sousTitre="Une transcription Teams devient un compte rendu, des besoins et des actions — que vous validez."
      />

      <div className="max-w-4xl space-y-6 p-8">
        {reunions.length > 0 ? <PropositionsAValider reunions={reunions} /> : null}

        <ReunionsAAnalyser
          autorisee={autorisee}
          connecte={connecte}
          reunions={
            candidates?.succes
              ? candidates.donnees.map((reunion) => ({
                  ...reunion,
                  debutLe: reunion.debutLe.toISOString(),
                }))
              : []
          }
          message={candidates && !candidates.succes ? candidates.message : null}
        />

        {reunions.length === 0 && !connecte ? (
          <Carte>
            <EtatVide
              icone={<Sparkles className="size-5" />}
              titre="Rien à valider pour l'instant"
              description="Connectez votre compte Microsoft, puis analysez une réunion : son compte rendu, les besoins évoqués et les actions annoncées vous seront proposés ici."
              action={
                <Link
                  href="/utilisateur/connexions"
                  className="text-sm text-marque-texte transition-colors hover:text-marque-texte-fort"
                >
                  Mes connexions
                </Link>
              }
            />
          </Carte>
        ) : null}

        <Carte>
          <EnTeteCarte titre="Ce qui part, et ce qui reste" />
          <ul className="space-y-3 p-5 text-sm leading-relaxed text-texte-doux">
            <li>
              <strong className="text-texte">Rien ne part sans autorisation.</strong> Tant
              qu&apos;aucun service d&apos;IA n&apos;est déclaré dans la configuration, le CRM
              refuse d&apos;analyser — et chaque appel, réussi ou non, laisse une ligne dans le
              journal des appels.
            </li>
            <li>
              <strong className="text-texte">La transcription n&apos;est pas conservée.</strong>{" "}
              Elle est lue chez Microsoft, envoyée au service d&apos;IA, puis jetée. Le CRM garde
              le résumé et les propositions, pas les paroles.
            </li>
            <li>
              <strong className="text-texte">Rien n&apos;est écrit sans vous.</strong> Une analyse
              ne produit que des propositions. Accepter l&apos;une d&apos;elles passe par les
              mêmes règles qu&apos;une saisie à la main, et l&apos;historique de la fiche indique
              « Analyse de réunion ».
            </li>
            <li>
              <strong className="text-texte">Les participants doivent être informés.</strong> Le
              CRM refuse d&apos;analyser une réunion sans savoir comment ils l&apos;ont été : une
              transcription contient les paroles de personnes qui ne sont pas vos collègues.
            </li>
          </ul>
        </Carte>
      </div>
    </>
  );
}
