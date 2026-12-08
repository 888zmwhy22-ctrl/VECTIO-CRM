/**
 * Détail d'un import : bilan chiffré, correspondance utilisée, lignes en
 * erreur, et contacts effectivement créés.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AlertTriangle, Users } from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import {
  Carte,
  EnTeteCarte,
  Avatar,
  EtatVide,
  LigneInfo,
  Vide,
} from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { RapportImport } from "@/app/import/rapport-import";
import { DeplacerListe } from "@/app/import/[id]/deplacer-liste";
import type { LigneRapport } from "@/lib/import/moteur-import";
import { champsDeLObjet, MOTS_IMPORT } from "@/lib/import/champs-importables";
import { OBJETS_IMPORT, STATUTS_IMPORT, lireObjetImport, lireReferentiel } from "@/lib/referentiels";
import {
  formaterDateHeure,
  formaterNombre,
  initiales,
  nomComplet,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const batch = await db.importBatch.findUnique({
    where: { id },
    select: { nomFichier: true },
  });
  return { title: batch ? `Import — ${batch.nomFichier}` : "Import introuvable" };
}

/**
 * Le JSON est stocké en base sous forme de texte (contrainte de portabilité
 * SQLite/PostgreSQL). Cette lecture protégée évite qu'une donnée corrompue ne
 * fasse tomber la page entière.
 */
function lireJson<T>(texte: string | null): T | null {
  if (!texte) return null;
  try {
    return JSON.parse(texte) as T;
  } catch {
    return null;
  }
}

export default async function DetailImport({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const batch = await db.importBatch.findUnique({
    where: { id },
    include: {
      realisePar: { select: { prenom: true, nom: true } },
      contacts: {
        take: 50,
        orderBy: { nom: "asc" },
        include: { compte: { select: { id: true, nom: true } } },
      },
      candidats: {
        take: 50,
        orderBy: { nom: "asc" },
        select: { id: true, prenom: true, nom: true, titre: true, competences: true },
      },
      _count: { select: { contacts: true, candidats: true } },
    },
  });

  if (!batch) notFound();

  const statut = lireReferentiel(STATUTS_IMPORT, batch.statut);
  const objet = lireReferentiel(OBJETS_IMPORT, batch.objet);
  const pourCandidats = batch.objet === "CANDIDAT";
  const champs = champsDeLObjet(batch.objet);
  // Une seule liste à montrer : celle des fiches que CE lot a créées.
  const fiches = pourCandidats
    ? batch.candidats.map((candidat) => ({
        id: candidat.id,
        href: `/candidats/${candidat.id}`,
        prenom: candidat.prenom,
        nom: candidat.nom,
        detail: candidat.titre ?? candidat.competences ?? "Poste non renseigné",
      }))
    : batch.contacts.map((contact) => ({
        id: contact.id,
        href: `/contacts/${contact.id}`,
        prenom: contact.prenom,
        nom: contact.nom,
        detail: `${contact.intitulePoste ?? "Poste non renseigné"}${contact.compte ? ` · ${contact.compte.nom}` : ""}`,
      }));
  const nombreFiches = pourCandidats ? batch._count.candidats : batch._count.contacts;
  const mots = MOTS_IMPORT[lireObjetImport(batch.objet)];
  // Un import de signaux crée des tâches, mais la seule liste de FICHES qu'il
  // laisse derrière lui, ce sont les interlocuteurs rencontrés dans le
  // fichier : les tâches, elles, se lisent dans « À faire ».
  const titreListe =
    batch.objet === "SIGNAL" ? "Interlocuteurs créés par cet import" : `${mots.creees} par cet import`;
  const correspondance = lireJson<Record<string, string>>(batch.mappingJson);
  const erreurs = lireJson<{ ligne: number; motif: string }[]>(batch.erreursJson);
  // Depuis le correctif « import des panels » : le compte rendu chiffré et
  // les avertissements de l'import. Absent pour un lot plus ancien.
  const bilan = lireJson<{ rapport: LigneRapport[]; avertissements: string[] }>(batch.bilanJson);
  // Correctif du 26/11/2026 : réparer un import versé dans la mauvaise liste.
  const listes =
    batch.objet === "CONTACT" && batch.fichesCreees > 0
      ? (await db.liste.findMany({ orderBy: { nom: "asc" }, select: { id: true, nom: true } })).map((l) => ({
          id: l.id,
          libelle: l.nom,
        }))
      : [];

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Import", href: "/import" }, { libelle: batch.nomFichier }]}
        titre={batch.nomFichier}
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge ton={statut.ton} petit>{statut.libelle}</Badge>
            <Badge ton={objet.ton} petit>{objet.libelle}</Badge>
            <span>{formaterDateHeure(batch.creeLe)}</span>
            {batch.realisePar ? (
              <span>par {nomComplet(batch.realisePar.prenom, batch.realisePar.nom)}</span>
            ) : null}
          </span>
        }
      />

      <div className="space-y-6 p-8">
        {/* --- Bilan --- */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <TuileBilan libelle="Lignes du fichier" valeur={batch.lignesTotal} />
          <TuileBilan libelle={mots.creees} valeur={batch.fichesCreees} ton="succes" />
          <TuileBilan libelle={mots.completees} valeur={batch.fichesCompletees} ton="info" />
          <TuileBilan libelle="Entreprises créées" valeur={batch.comptesCrees} ton="premium" />
          <TuileBilan
            libelle="Lignes ignorées"
            valeur={batch.lignesIgnorees}
            ton={batch.lignesIgnorees > 0 ? "attention" : undefined}
          />
        </div>

        {listes.length > 1 ? <DeplacerListe batchId={batch.id} listes={listes} /> : null}

        {bilan && (bilan.rapport.length > 0 || bilan.avertissements.length > 0) ? (
          <Carte>
            <EnTeteCarte titre="Compte rendu" sousTitre="Ce que l'import a fait de chaque ligne" />
            <div className="space-y-4 p-5">
              <RapportImport lignes={bilan.rapport} />
              {bilan.avertissements.length > 0 ? (
                <ul className="space-y-1.5 rounded-lg border border-attention/30 bg-attention-doux px-4 py-3">
                  {bilan.avertissements.map((avertissement) => (
                    <li key={avertissement} className="flex gap-2 text-xs leading-relaxed text-texte-doux">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-attention" />
                      <span>{avertissement}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </Carte>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* --- Contacts issus de cet import --- */}
          <Carte className="lg:col-span-2">
            <EnTeteCarte
              titre={titreListe}
              sousTitre={
                nombreFiches > 50 ? `50 premiers sur ${formaterNombre(nombreFiches)}` : undefined
              }
            />
            {fiches.length === 0 ? (
              <EtatVide
                icone={<Users className="size-5" />}
                titre="Aucune fiche rattachée"
                description="Cet import n'a créé aucune fiche : il a pu seulement compléter des fiches existantes."
                rienAFaire
              />
            ) : (
              <ul className="divide-y divide-bordure">
                {fiches.map((fiche) => (
                  <li key={fiche.id}>
                    <Link
                      href={fiche.href}
                      className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-survol"
                    >
                      <Avatar texte={initiales(fiche.prenom, fiche.nom)} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-texte">
                          {nomComplet(fiche.prenom, fiche.nom)}
                        </p>
                        <p className="truncate text-xs text-texte-doux">{fiche.detail}</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Carte>

          <div className="space-y-6">
            {/* --- Correspondance utilisée --- */}
            <Carte>
              <EnTeteCarte
                titre="Correspondance appliquée"
                sousTitre="Colonne du fichier → champ du CRM"
              />
              <div className="divide-y divide-bordure px-5 py-1">
                {correspondance && Object.keys(correspondance).length > 0 ? (
                  Object.entries(correspondance).map(([indexColonne, cleChamp]) => {
                    const champ = champs.find((c) => c.cle === cleChamp);
                    return (
                      <LigneInfo key={indexColonne} libelle={`Colonne ${Number(indexColonne) + 1}`}>
                        {champ ? (
                          <span className="flex items-center gap-2">
                            {champ.libelle}
                            <Badge ton={champ.groupe === "Entreprise" ? "premium" : "info"} petit>
                              {champ.groupe}
                            </Badge>
                          </span>
                        ) : (
                          <Vide />
                        )}
                      </LigneInfo>
                    );
                  })
                ) : (
                  <p className="py-4 text-sm text-texte-faible">
                    Correspondance non enregistrée.
                  </p>
                )}
              </div>
            </Carte>

            {/* --- Lignes en erreur --- */}
            {erreurs && erreurs.length > 0 ? (
              <Carte>
                <EnTeteCarte
                  titre={
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="size-4 text-attention" />
                      Lignes non importées
                    </span>
                  }
                  sousTitre="Corrigez ces lignes dans le fichier source, puis réimportez-le : les contacts déjà créés ne seront pas dupliqués."
                />
                <ul className="max-h-80 divide-y divide-bordure overflow-y-auto">
                  {erreurs.map((erreur, index) => (
                    <li key={index} className="flex gap-3 px-5 py-2.5 text-xs">
                      <span className="shrink-0 font-mono text-texte-faible">
                        L.{erreur.ligne}
                      </span>
                      <span className="text-texte-doux">{erreur.motif}</span>
                    </li>
                  ))}
                </ul>
              </Carte>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

function TuileBilan({
  libelle,
  valeur,
  ton,
}: {
  libelle: string;
  valeur: number;
  ton?: "succes" | "info" | "premium" | "attention";
}) {
  const TONS = {
    succes: "text-succes",
    info: "text-marque-texte",
    premium: "text-accent-profond",
    attention: "text-attention",
  };

  return (
    <div className="rounded-xl border border-bordure bg-surface p-5">
      <p className="label-vectio">{libelle}</p>
      <p
        className={`mt-2.5 text-chiffre font-extrabold tracking-tight tabular-nums ${ton ? TONS[ton] : "text-texte"}`}
      >
        {formaterNombre(valeur)}
      </p>
    </div>
  );
}
