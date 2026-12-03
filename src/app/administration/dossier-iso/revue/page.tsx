/**
 * =============================================================================
 *  La revue de direction, prête à présenter (lot « Qualité ISO 9001 », Q5)
 * =============================================================================
 *  Les données d'entrée de l'exigence 9.3.2, dans son ordre, tirées du même
 *  service que le dossier (`lireDossierIso`). Ce qui ne vit pas dans le CRM
 *  (suite des revues précédentes, enjeux, ressources) est NOMMÉ comme tel,
 *  avec la pièce qui en tient lieu quand elle est listée. La décision, elle,
 *  appartient à la réunion : elle n'est pas ici.
 * =============================================================================
 */

import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CONCLUSIONS_EVALUATION,
  ORIGINES_RECLAMATION,
  TYPES_RECLAMATION,
  libelle,
} from "@/lib/referentiels";
import { lireDossierIso } from "@/lib/services/dossier-iso";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate } from "@/lib/utils";
import { BoutonImprimer } from "@/app/administration/dossier-iso/revue/bouton-imprimer";

export const metadata: Metadata = { title: "Revue de direction" };
export const dynamic = "force-dynamic";

function Rubrique({ lettre, titre, children }: { lettre: string; titre: string; children: ReactNode }) {
  return (
    <section className="space-y-2 break-inside-avoid border-t border-bordure pt-4">
      <h2 className="text-base font-semibold text-texte">
        {lettre}) {titre}
      </h2>
      <div className="space-y-1 text-sm text-texte">{children}</div>
    </section>
  );
}

function HorsCrm({ pieces }: { pieces: { libelle: string; emplacement: string }[] }) {
  return pieces.length > 0 ? (
    <ul className="list-disc pl-5">
      {pieces.map((piece) => (
        <li key={piece.libelle}>
          {piece.libelle} — <span className="text-texte-doux">{piece.emplacement}</span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-texte-doux">Tenu hors du CRM — à apporter en séance.</p>
  )
}

const liste = (comptes: Record<string, number>, referentiel: Parameters<typeof libelle>[0]) =>
  Object.entries(comptes).length === 0
    ? "aucune"
    : Object.entries(comptes)
        .map(([valeur, nombre]) => `${libelle(referentiel, valeur)} : ${nombre}`)
        .join(" · ");

export default async function PageRevueDeDirection({
  searchParams,
}: {
  searchParams: Promise<{ du?: string; au?: string }>;
}) {
  const contexte = await contexteLecture();
  const resultat = await lireDossierIso({ ...(await searchParams), textes: "" }, contexte);
  if (!resultat.succes) notFound();
  const { du, au, mesures, synthese, piecesHorsCrm } = resultat.donnees;
  const pieces = (exigences: string[]) => piecesHorsCrm.filter((piece) => exigences.some((e) => piece.exigence.startsWith(e)));
  const pct = (centiemes: number | null) => (centiemes === null ? "—" : `${(centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8" data-impression>
      <header className="space-y-2">
        <p className="text-xs text-texte-doux">VECTIO — système de management de la qualité (ISO 9001:2015, 9.3)</p>
        <h1 className="text-titre font-semibold text-texte">Revue de direction</h1>
        <p className="text-sm text-texte-doux">
          Données du {formaterDate(du)} au {formaterDate(au)}, tirées du CRM le {formaterDate(new Date())}.
        </p>
        <div className="flex flex-wrap items-center gap-4" data-impression-masquer>
          {/* Lot 12 : l'export de la revue est tracé (COSMIC FOUNDER seul) ; sans
              l'interrupteur, l'impression simple d'avant. */}
          {peutExporter(contexte) ? <BoutonsExport quoi="REVUE_DIRECTION" titre="Revue de direction" /> : <BoutonImprimer />}
          <Link href="/administration/dossier-iso" className="text-sm text-marque-texte hover:text-marque-texte-fort">
            Retour au dossier
          </Link>
        </div>
      </header>

      <Rubrique lettre="a" titre="État des actions décidées lors des revues précédentes">
        <HorsCrm pieces={pieces(["9.3"])} />
      </Rubrique>

      <Rubrique lettre="b" titre="Modifications des enjeux externes et internes">
        <HorsCrm pieces={pieces(["4.1", "4.2"])} />
      </Rubrique>

      <Rubrique lettre="c" titre="Performance et efficacité du système qualité">
        <p>
          <strong>1. Satisfaction des clients et retours des parties intéressées</strong> — moyenne{" "}
          {synthese.satisfactionMoyenne?.toLocaleString("fr-FR") ?? "—"} / 5 sur {synthese.enquetes} réponse(s) ; réclamations
          par origine : {liste(synthese.reclamationsParOrigine, ORIGINES_RECLAMATION)}.
        </p>
        <p>
          <strong>2. Objectifs qualité</strong> — satisfaction {mesures.satisfactionCentiemes === null ? "—" : (mesures.satisfactionCentiemes / 100).toLocaleString("fr-FR")} / 5 ;
          renouvellement {pct(mesures.renouvellementCentiemes)} ; délai médian jusqu&apos;au premier CV{" "}
          {mesures.delaiPremierCvJours ?? "—"} jour(s) ; {mesures.reclamationsOuvertes} réclamation(s) ouverte(s) ;{" "}
          {mesures.actionsEnRetard} action(s) en retard. Les cibles se lisent dans l&apos;onglet « Qualité ».
        </p>
        <p>
          <strong>3. Performance des processus et conformité des prestations</strong> — {mesures.missionsAEcheance} mission(s) arrivée(s)
          à échéance ; {mesures.besoinsServis} besoin(s) servi(s), {mesures.besoinsEnAttente} sans CV ; {mesures.pointsSuiviEnRetard} point(s)
          de suivi en retard aujourd&apos;hui.
        </p>
        <p>
          <strong>4. Non-conformités et actions correctives</strong> — par type : {liste(synthese.reclamationsParType, TYPES_RECLAMATION)} ;{" "}
          {synthese.reclamationsCloses} close(s), {synthese.reclamationsOuvertes} ouverte(s) ; actions vérifiées efficaces :{" "}
          {synthese.actionsVerifieesEfficaces}, inefficaces : {synthese.actionsVerifieesInefficaces}.
        </p>
        <p>
          <strong>5. Résultats de la surveillance et de la mesure</strong> — voir le dossier ISO 9001 exporté pour la période.
        </p>
        <p>
          <strong>6. Résultats des audits</strong> — écarts d&apos;audit interne inscrits au registre :{" "}
          {synthese.reclamationsParOrigine.AUDIT_INTERNE ?? 0}.
        </p>
        <HorsCrm pieces={pieces(["9.2"])} />
        <p>
          <strong>7. Performance des prestataires externes</strong> — évaluations :{" "}
          {liste(synthese.evaluationsParConclusion, CONCLUSIONS_EVALUATION)}.
        </p>
      </Rubrique>

      <Rubrique lettre="d" titre="Adéquation des ressources">
        <HorsCrm pieces={pieces(["7.1"])} />
      </Rubrique>

      <Rubrique lettre="e" titre="Efficacité des actions face aux risques et opportunités">
        <p>Actions issues du registre des risques inscrites au registre : {synthese.reclamationsParOrigine.RISQUE ?? 0}.</p>
        <HorsCrm pieces={pieces(["6.1"])} />
      </Rubrique>

      <Rubrique lettre="f" titre="Opportunités d'amélioration">
        <p>Pistes d&apos;amélioration inscrites au registre : {synthese.reclamationsParType.AMELIORATION ?? 0}.</p>
      </Rubrique>

      <Rubrique lettre="—" titre="Décisions et actions de la revue">
        <p className="text-texte-doux">À consigner en séance, puis à verser au dossier (pièce « 9.3 »).</p>
      </Rubrique>
    </div>
  );
}
