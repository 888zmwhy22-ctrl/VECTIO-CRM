/**
 * Administration › Indicateurs qualité (09/12/2026) : cibles, fréquences,
 * pilotes et commentaires des 41 indicateurs MGT-TAB-001, pré-remplis depuis
 * le fichier ; délais de saisie et d'alerte. Réservé à qui pilote la qualité
 * (`QUALITE_PILOTER`, le COSMIC FOUNDER) — le service refuse les autres.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BLOCS_MGT, INDICATEURS_MGT } from "@/lib/indicateurs-mgt";
import { lireRegistresQualite, lireDelaisIndicateurs } from "@/lib/services/registres-qualite";
import { db } from "@/lib/db";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { nomComplet } from "@/lib/utils";
import { ReglageDelais, ReglageIndicateur } from "@/app/administration/indicateurs-qualite/reglages";

export const metadata: Metadata = { title: "Indicateurs qualité — réglages" };
export const dynamic = "force-dynamic";

export default async function PageReglagesIndicateurs() {
  const contexte = await contexteLecture();
  const resultat = await lireRegistresQualite(contexte);
  if (!resultat.succes || !resultat.donnees.peutEcrire) notFound();
  const { reglages } = resultat.donnees;
  const [delais, personnes] = await Promise.all([
    lireDelaisIndicateurs(),
    db.utilisateur.findMany({ where: { actif: true }, orderBy: [{ prenom: "asc" }, { nom: "asc" }], select: { id: true, prenom: true, nom: true } }),
  ]);
  const options = personnes.map((p) => ({ valeur: p.id, libelle: nomComplet(p.prenom, p.nom) }));

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration", href: "/administration" }, { libelle: "Indicateurs qualité" }]}
        titre="Réglages des indicateurs qualité"
        sousTitre="Cible, fréquence, pilote et commentaire de chaque indicateur MGT-TAB-001. Une cible se tape dans l'unité de l'indicateur (25 pour 25 %)."
        actions={
          <BoutonLien href="/qualite/indicateurs" variante="secondaire">
            Voir le tableau
          </BoutonLien>
        }
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte className="overflow-hidden">
          <EnTeteCarte titre="Délais" sousTitre="Quand les chiffres du mois sont attendus, et quand prévenir avant une visite médicale." />
          <ReglageDelais saisie={delais.delaiSaisieIndicateursJours} visite={delais.alerteVisiteMedicaleJours} />
        </Carte>
        {BLOCS_MGT.map((bloc) => (
          <Carte key={bloc.valeur} className="overflow-hidden">
            <EnTeteCarte titre={bloc.libelle} />
            <div className="divide-y divide-bordure">
              {INDICATEURS_MGT.filter((i) => i.bloc === bloc.valeur).map((indicateur) => {
                const reglage = reglages.find((r) => r.code === indicateur.code);
                return (
                  <ReglageIndicateur
                    key={indicateur.code}
                    code={indicateur.code}
                    libelle={indicateur.libelle}
                    unite={indicateur.unite}
                    sens={indicateur.sens}
                    cible={reglage?.cibleCentiemes == null ? "" : String(reglage.cibleCentiemes / 100).replace(".", ",")}
                    frequence={reglage?.frequence ?? "MENSUELLE"}
                    piloteId={reglage?.piloteId ?? null}
                    commentaire={reglage?.commentaire ?? null}
                    personnes={options}
                  />
                );
              })}
            </div>
          </Carte>
        ))}
      </div>
    </>
  );
}
