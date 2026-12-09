/**
 * =============================================================================
 *  Qualité › Registres qualité (09/12/2026, MGT-TAB-001)
 * =============================================================================
 *  Ce que le CRM ne calcule pas et que le tableau des indicateurs relit :
 *  enquêtes internes, réunions de pilotage et revues de direction (et leurs
 *  décisions), audits internes, registre des risques. Les Founders lisent ;
 *  qui pilote la qualité saisit. Les pièces restent dans SharePoint.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { lireReferentiel, NOTE_MAX_ENQUETE_INTERNE, TYPES_ENQUETE_INTERNE, TYPES_REUNION_QUALITE } from "@/lib/referentiels";
import { lireRegistresQualite } from "@/lib/services/registres-qualite";
import { db } from "@/lib/db";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { nomComplet } from "@/lib/utils";
import {
  FormulaireAudit,
  FormulaireDecision,
  FormulaireEnquete,
  FormulaireReunion,
  FormulaireRisques,
  StatutDecision,
} from "@/app/qualite/registres/formulaires";

export const metadata: Metadata = { title: "Registres qualité" };
export const dynamic = "force-dynamic";

const jour = (date: Date | null) => (date ? date.toLocaleDateString("fr-FR") : "—");
const pourChamp = (date: Date | null) =>
  date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}` : "";

function LienSharePoint({ lien }: { lien: string | null }) {
  return lien ? (
    <a href={lien} target="_blank" rel="noreferrer" className="text-xs font-semibold text-marque-texte hover:underline">
      SharePoint ↗
    </a>
  ) : null;
}

export default async function PageRegistresQualite() {
  const contexte = await contexteLecture();
  const resultat = await lireRegistresQualite(contexte);
  if (!resultat.succes) notFound();
  const { enquetes, reunions, audits, risques, peutEcrire } = resultat.donnees;
  const [societes, personnes] = peutEcrire
    ? await Promise.all([
        db.societe.findMany({ where: { couvreLeGroupe: false }, orderBy: [{ ordre: "asc" }, { nom: "asc" }], select: { code: true, nom: true } }),
        db.utilisateur.findMany({ where: { actif: true }, orderBy: [{ prenom: "asc" }, { nom: "asc" }], select: { id: true, prenom: true, nom: true } }),
      ])
    : [[], []];
  const optionsSocietes = societes.map((s) => ({ valeur: s.code, libelle: s.nom }));
  const optionsPersonnes = personnes.map((p) => ({ valeur: p.id, libelle: nomComplet(p.prenom, p.nom) }));
  const derniereMaj = risques[0] ?? null;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Indicateurs qualité", href: "/qualite/indicateurs" }, { libelle: "Registres" }]}
        titre="Registres qualité"
        sousTitre="Enquêtes internes, réunions et décisions, audits, registre des risques : ce que le tableau des indicateurs relit. Les pièces restent dans SharePoint."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte className="overflow-hidden" data-registre="enquetes">
          <EnTeteCarte titre="Enquêtes internes" sousTitre="Satisfaction des collaborateurs (/5) et perception du système qualité (/10)." />
          {enquetes.length === 0 ? <p className="px-5 py-4 text-sm text-texte-doux">Aucune enquête saisie.</p> : null}
          <ul className="divide-y divide-bordure">
            {enquetes.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                <span className="font-medium text-texte">{lireReferentiel(TYPES_ENQUETE_INTERNE, e.type)?.libelle ?? e.type}</span>
                <span className="text-texte-doux">{e.societe}</span>
                <span className="tabular-nums text-texte">
                  {(e.noteCentiemes / 100).toLocaleString("fr-FR")} / {(NOTE_MAX_ENQUETE_INTERNE[e.type] ?? 0) / 100}
                </span>
                <span className="text-xs text-texte-doux">
                  {e.repondants} répondant(s) · {jour(e.realiseeLe)}
                </span>
                <LienSharePoint lien={e.lienSharePoint} />
              </li>
            ))}
          </ul>
          {peutEcrire ? <FormulaireEnquete societes={optionsSocietes} /> : null}
        </Carte>

        <Carte className="overflow-hidden" data-registre="reunions">
          <EnTeteCarte titre="Réunions de pilotage et revues de direction" sousTitre="Les décisions d'une revue de direction font le taux de réalisation." />
          {reunions.length === 0 ? <p className="px-5 py-4 text-sm text-texte-doux">Aucune réunion saisie.</p> : null}
          <ul className="divide-y divide-bordure">
            {reunions.map((r) => (
              <li key={r.id} className="space-y-2 px-5 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge ton={r.type === "REVUE_DIRECTION" ? "premium" : "info"} petit>
                    {lireReferentiel(TYPES_REUNION_QUALITE, r.type)?.libelle ?? r.type}
                  </Badge>
                  <span className="font-medium text-texte">{jour(r.tenueLe)}</span>
                  <span className="text-xs text-texte-doux">
                    {r.participants.map((p) => nomComplet(p.utilisateur.prenom, p.utilisateur.nom)).join(", ") || "Participants non saisis"}
                  </span>
                  <LienSharePoint lien={r.lienSharePoint} />
                </div>
                {r.compteRendu ? <p className="whitespace-pre-line text-texte-doux">{r.compteRendu}</p> : null}
                {r.decisions.length > 0 ? (
                  <ul className="space-y-1.5 rounded-lg border border-bordure p-3">
                    {r.decisions.map((d) => (
                      <li key={d.id} className="flex flex-wrap items-center gap-3">
                        <span className="flex-1 text-texte">{d.libelle}</span>
                        <span className="text-xs text-texte-doux">
                          {d.responsable ? nomComplet(d.responsable.prenom, d.responsable.nom) : "Responsable à désigner"} · avant le {jour(d.echeanceLe)}
                        </span>
                        <StatutDecision id={d.id} statut={d.statut} modifiable={peutEcrire} />
                      </li>
                    ))}
                  </ul>
                ) : null}
                {peutEcrire ? <FormulaireDecision reunionId={r.id} personnes={optionsPersonnes} /> : null}
              </li>
            ))}
          </ul>
          {peutEcrire ? <FormulaireReunion personnes={optionsPersonnes} /> : null}
        </Carte>

        <Carte className="overflow-hidden" data-registre="audits">
          <EnTeteCarte titre="Audits internes" sousTitre="Prévus, réalisés, et leurs constats." />
          {audits.length === 0 ? <p className="px-5 py-4 text-sm text-texte-doux">Aucun audit planifié.</p> : null}
          <ul className="divide-y divide-bordure">
            {audits.map((a) => (
              <li key={a.id} className="space-y-1 px-5 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-texte">{a.intitule}</span>
                  {a.processus ? <span className="text-texte-doux">{a.processus}</span> : null}
                  <span className="text-xs text-texte-doux">prévu le {jour(a.prevuLe)}</span>
                  {a.realiseLe ? (
                    <Badge ton="succes" petit>
                      Réalisé le {jour(a.realiseLe)}
                    </Badge>
                  ) : (
                    <Badge ton="neutre" petit>
                      À réaliser
                    </Badge>
                  )}
                  <LienSharePoint lien={a.lienSharePoint} />
                </div>
                {a.constats ? <p className="whitespace-pre-line text-texte-doux">{a.constats}</p> : null}
                {peutEcrire ? (
                  <FormulaireAudit
                    audit={{
                      id: a.id,
                      intitule: a.intitule,
                      processus: a.processus,
                      prevuLe: pourChamp(a.prevuLe),
                      realiseLe: pourChamp(a.realiseLe),
                      constats: a.constats,
                      lienSharePoint: a.lienSharePoint,
                    }}
                  />
                ) : null}
              </li>
            ))}
          </ul>
          {peutEcrire ? <FormulaireAudit /> : null}
        </Carte>

        <Carte className="overflow-hidden" data-registre="risques">
          <EnTeteCarte
            titre="Registre des risques"
            sousTitre={
              derniereMaj
                ? `Dernière mise à jour le ${jour(derniereMaj.faiteLe)} · prochaine avant le ${jour(derniereMaj.prochaineLe)}`
                : "Aucune mise à jour saisie : le registre lui-même vit dans SharePoint."
            }
          />
          <ul className="divide-y divide-bordure">
            {risques.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                <span className="text-texte">Mise à jour du {jour(m.faiteLe)}</span>
                <span className="text-xs text-texte-doux">prochaine avant le {jour(m.prochaineLe)}</span>
                <LienSharePoint lien={m.lienSharePoint} />
              </li>
            ))}
          </ul>
          {peutEcrire ? <FormulaireRisques /> : null}
        </Carte>
      </div>
    </>
  );
}
