/**
 * Modification et archivage d'un candidat.
 *
 * L'identifiant est attaché à l'action par `.bind()` : il ne transite pas par
 * un champ caché, donc ne peut pas être falsifié depuis le navigateur.
 */

import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireCandidat } from "@/app/candidats/formulaire-candidat";
import { lireSourcesCandidat, optionsDeSources } from "@/lib/services/sources-candidat";
import { perimetreDe } from "@/lib/services/perimetre";
import { aLaPermission } from "@/lib/services/droits";
import { archiverCandidat, modifierCandidat } from "@/app/candidats/actions";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BoutonArchivage } from "@/components/archivage/bouton-archivage";
import { listerOptionsConsultants, listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { lireCandidatAModifier } from "@/lib/services/candidats";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { nomComplet } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const lu = await lireCandidatAModifier(id, await contexteLecture());
  return {
    title: lu.succes
      ? `Modifier ${nomComplet(lu.donnees.prenom, lu.donnees.nom)}`
      : "Candidat introuvable",
  };
}

export default async function PageModifierCandidat({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const contexte = await contexteLecture();
  const lu = await lireCandidatAModifier(id, contexte);
  if (!lu.succes) notFound();
  const candidat = lu.donnees;

  // Archivée ou anonymisée, la fiche est en lecture seule.
  if (candidat.archiveLe || candidat.anonymiseLe) redirect(`/candidats/${id}`);

  // 09/12/2026 : les sources (actives, plus l'actuelle), les consultants qui
  // peuvent avoir coopté, et le droit de corriger « Sourcé par ».
  const [utilisateurs, sources, consultants] = await Promise.all([
    listerOptionsUtilisateurs(),
    lireSourcesCandidat(),
    perimetreDe(contexte).then((perimetre) => listerOptionsConsultants(perimetre, candidat.coopteParCandidatId)),
  ]);
  const nom = nomComplet(candidat.prenom, candidat.nom);

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Candidats", href: "/candidats" },
          { libelle: nom, href: `/candidats/${id}` },
          { libelle: "Modifier" },
        ]}
        titre={`Modifier ${nom}`}
      />
      <div className="max-w-4xl space-y-6 p-8">
        <FormulaireCandidat
          action={modifierCandidat.bind(null, id)}
          candidat={candidat}
          utilisateurs={utilisateurs}
          sources={optionsDeSources(sources, candidat.source)}
          consultants={consultants}
          peutChangerSourcePar={aLaPermission(contexte, "GERER_SOURCING") && !contexte.observateur}
        />

        <Carte className="border-attention/25">
          <EnTeteCarte
            titre="Archiver ce candidat"
            sousTitre="Le retire du vivier et des suggestions. Réversible à tout moment."
            className="border-attention/20"
            action={
              <BoutonArchivage
                action={archiverCandidat.bind(null, id)}
                titre={`Archiver ${nom} ?`}
                description="La fiche disparaît des listes et des suggestions. Rien n'est effacé : elle reste consultable via le filtre « Archives » et peut être restaurée avec tout son historique."
                consequences={[
                  "Ses positionnements restent visibles sur les besoins concernés : l'historique d'un besoin dit toujours qui y a été proposé.",
                  "Ses documents et ses échanges sont conservés.",
                  "Archiver n'est pas anonymiser : ses données personnelles restent en base, et l'échéance RGPD continue de courir.",
                ]}
                redirectionApres="/candidats"
              />
            }
          />
        </Carte>
      </div>
    </>
  );
}
