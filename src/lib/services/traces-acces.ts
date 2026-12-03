/**
 * =============================================================================
 *  Service — Les traces d'accès (17/11/2026)
 * =============================================================================
 *  Le journal dit deux choses différentes : qu'une fiche a CHANGÉ (règle 9),
 *  et que des données sont SORTIES ou ont été REGARDÉES — un export, une
 *  lecture par l'API, un contrat téléchargé, un variable ou un salaire
 *  consulté, le mode « voir comme ». Ce service ne lit que la seconde
 *  famille, pour Administration › Traces d'accès.
 *
 *  RIEN N'EST STOCKÉ À PART : les traces SONT des lignes du journal, écrites
 *  par `services/journal.ts`. La correspondance type → actions est écrite une
 *  fois (`TYPES_TRACE_ACCES`, `referentiels.ts`).
 *
 *  LA PERMISSION `CONSULTER_TRACES_ACCES` ouvre la lecture. C'est une lecture :
 *  `aLaPermission`, pas `exigerPermission`, qui refuserait en « voir comme ».
 *
 *  L'EXPORT CSV EST LUI-MÊME TRACÉ (`tracerExportTracesAcces`) : la liste de
 *  qui a vu quoi est une sortie de données comme une autre.
 * =============================================================================
 */

import { libelleExport } from "@/lib/exports";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { cleJour, dateDeCle } from "@/lib/periodes";
import {
  libelle,
  MOTIFS_VOIR_COMME,
  OBJETS_JOURNALISES,
  ORIGINES_ECRITURE,
  TYPES_DOCUMENT,
  TYPES_TRACE_ACCES,
  type TypeTraceAcces,
} from "@/lib/referentiels";
import { aLaPermission } from "@/lib/services/droits";
import {
  echecDroit,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { tracerExportTracesAcces, voitLeJournal } from "@/lib/services/journal";
import { nomComplet } from "@/lib/utils";
import { schemaFiltresTracesAcces } from "@/lib/validations";

/** Au-delà, l'écran le dit : on resserre les filtres, ou on exporte. */
export const TRACES_A_L_ECRAN = 300;
/** L'export va plus loin que l'écran, mais pas sans limite. */
export const TRACES_A_L_EXPORT = 10_000;

export type TraceAcces = {
  evenementId: string;
  le: Date;
  type: TypeTraceAcces;
  typeLibelle: string;
  /** Qui — celui qui regardait vraiment, même en « voir comme ». */
  personne: string | null;
  /** Par quel canal : interface, API, MCP. */
  origine: string;
  /** Ce qui a été exporté, lu, téléchargé, consulté ou regardé. */
  quoi: string;
  /** Le détail : filtres, paramètres, motif. */
  detail: string | null;
};

type FiltresTraces = { personneId: string | null; type: TypeTraceAcces | null; du: string | null; au: string | null };

const ACTIONS_PAR_TYPE = new Map<string, TypeTraceAcces>(
  TYPES_TRACE_ACCES.flatMap((type) => type.actions.map((action) => [action, type.valeur] as const)),
);

function clauseDes(filtres: FiltresTraces): Prisma.JournalModificationWhereInput {
  const types = filtres.type ? TYPES_TRACE_ACCES.filter((type) => type.valeur === filtres.type) : TYPES_TRACE_ACCES;
  return {
    action: { in: types.flatMap((type) => [...type.actions]) },
    ...(filtres.personneId ? { auteurId: filtres.personneId } : {}),
    ...(filtres.du || filtres.au
      ? {
          creeLe: {
            ...(filtres.du ? { gte: dateDeCle(filtres.du) } : {}),
            // « au » est inclus : jusqu'au lendemain minuit, exclu.
            ...(filtres.au ? { lt: lendemain(filtres.au) } : {}),
          },
        }
      : {}),
  };
}

/** Le lendemain minuit d'un jour local — en jours civils, pas en heures (heure d'été). */
function lendemain(cle: string): Date {
  const jour = dateDeCle(cle);
  return new Date(jour.getFullYear(), jour.getMonth(), jour.getDate() + 1);
}

/**
 * Les traces, une par ÉVÉNEMENT (un export écrit deux lignes — filtres et
 * nombre de lignes — sous le même `evenementId`), des plus récentes aux plus
 * anciennes, décrites pour un humain.
 */
async function lireTraces(
  filtres: FiltresTraces,
  maximum: number,
): Promise<{ traces: TraceAcces[]; tronque: boolean }> {
  const clause = clauseDes(filtres);

  // Deux lignes au plus par événement : on en lit assez pour remplir `maximum`.
  const lignes = await db.journalModification.findMany({
    where: clause,
    orderBy: [{ creeLe: "desc" }, { id: "desc" }],
    take: maximum * 2 + 1,
    select: {
      evenementId: true,
      creeLe: true,
      objet: true,
      objetId: true,
      action: true,
      champ: true,
      nouvelleValeur: true,
      origine: true,
      auteur: { select: { prenom: true, nom: true } },
    },
  });

  const parEvenement = new Map<string, typeof lignes>();
  for (const ligne of lignes) {
    const groupe = parEvenement.get(ligne.evenementId);
    if (groupe) groupe.push(ligne);
    else parEvenement.set(ligne.evenementId, [ligne]);
  }
  const evenements = [...parEvenement.values()];
  const tronque = evenements.length > maximum || lignes.length > maximum * 2;
  const retenus = evenements.slice(0, maximum);

  // Les noms de ce qu'on a regardé, lus en une fois par genre.
  const idsDe = (actions: string[]) =>
    [...new Set(retenus.flatMap((groupe) => groupe.filter((l) => actions.includes(l.action)).map((l) => l.objetId)))];
  const [personnes, candidats, documents] = await Promise.all([
    db.utilisateur.findMany({
      where: { id: { in: idsDe(["CONSULTATION_VARIABLE", "VOIR_COMME", "CONSULTATION_BILAN"]) } },
      select: { id: true, prenom: true, nom: true },
    }),
    db.candidat.findMany({
      where: { id: { in: idsDe(["CONSULTATION_SALAIRE", "CONSULTATION_BILAN"]) } },
      select: { id: true, prenom: true, nom: true, anonymiseLe: true },
    }),
    db.document.findMany({
      where: { id: { in: idsDe(["TELECHARGEMENT"]) } },
      select: { id: true, type: true, candidat: { select: { prenom: true, nom: true, anonymiseLe: true } } },
    }),
  ]);
  const nomPersonne = new Map(personnes.map((p) => [p.id, nomComplet(p.prenom, p.nom)]));
  const nomCandidat = new Map(
    candidats.map((c) => [c.id, c.anonymiseLe ? "candidat anonymisé" : nomComplet(c.prenom, c.nom)]),
  );
  const nomDocument = new Map(
    documents.map((d) => [
      d.id,
      // Lot 11b : un document peut n'appartenir à aucun candidat (contrat client).
      `${libelle(TYPES_DOCUMENT, d.type)} — ${!d.candidat ? "sans candidat" : d.candidat.anonymiseLe ? "candidat anonymisé" : nomComplet(d.candidat.prenom, d.candidat.nom)}`,
    ]),
  );

  const traces = retenus.map((groupe): TraceAcces => {
    const premiere = groupe[0];
    const champ = (nom: string) => groupe.find((ligne) => ligne.champ === nom)?.nouvelleValeur ?? null;
    const type = ACTIONS_PAR_TYPE.get(premiere.action) ?? "EXPORT";
    let quoi: string;
    let detail: string | null = null;

    switch (premiere.action) {
      case "EXPORT": {
        const lignesExportees = champ("lignes");
        quoi =
          premiere.objet === "EXPLORATEUR"
            ? "Export Excel de l'explorateur"
            : premiere.objet === "TRACES_ACCES"
              ? "Export des traces d'accès"
              : premiere.objet === "VALIDATION_VARIABLE"
                ? "Fichier de paie du variable"
                : premiere.objet === "EXPORT_DONNEES"
                  ? `Export ${champ("format") === "PDF" ? "PDF" : "Excel"} — ${libelleExport(premiere.objetId)}`
                : `Export — ${libelle(OBJETS_JOURNALISES, premiere.objet)}`;
        if (lignesExportees) quoi += ` (${lignesExportees} ligne${lignesExportees === "1" ? "" : "s"})`;
        detail = champ("filtres");
        break;
      }
      case "LECTURE_API":
        quoi = `${premiere.objetId} — ${champ("nature") === "SALARIALE" ? "données salariales" : "données financières"}`;
        detail = champ("parametres");
        break;
      case "TELECHARGEMENT":
        quoi = nomDocument.get(premiere.objetId) ?? "Document retiré depuis";
        break;
      case "CONSULTATION_VARIABLE":
        quoi = `Variable de ${nomPersonne.get(premiere.objetId) ?? "une personne inconnue"}`;
        break;
      case "CONSULTATION_BILAN":
        quoi = `Bilans et entretiens de ${nomPersonne.get(premiere.objetId) ?? nomCandidat.get(premiere.objetId) ?? "une personne inconnue"}`;
        break;
      case "CONSULTATION_SALAIRE":
        quoi = `Salaire de ${nomCandidat.get(premiere.objetId) ?? "un candidat inconnu"}`;
        break;
      case "VOIR_COMME":
        quoi = `Le CRM vu comme ${nomPersonne.get(premiere.objetId) ?? "une personne inconnue"}`;
        detail = champ("motifVoirComme") ? libelle(MOTIFS_VOIR_COMME, champ("motifVoirComme")!) : null;
        break;
      default:
        quoi = premiere.action;
    }

    return {
      evenementId: premiere.evenementId,
      le: premiere.creeLe,
      type,
      typeLibelle: libelle(TYPES_TRACE_ACCES, type),
      personne: premiere.auteur ? nomComplet(premiere.auteur.prenom, premiere.auteur.nom) : null,
      origine: premiere.origine,
      quoi,
      detail,
    };
  });

  return { traces, tronque };
}

function lireFiltres(entree: unknown): ResultatService<FiltresTraces> {
  const analyse = schemaFiltresTracesAcces.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  return reussite(analyse.data as FiltresTraces);
}

const REFUS = "Votre habilitation ne permet pas de consulter les traces d'accès.";

/**
 * Les traces d'accès sont des lignes du JOURNAL : depuis le lot 13, elles
 * demandent en plus de lire le journal (`voitLeJournal`, réservé au COSMIC
 * FOUNDER quand `JOURNAL_RESERVE` est allumé). Écrit une fois, pour l'écran
 * comme pour l'export.
 */
export function peutLireLesTraces(contexte: Contexte): boolean {
  return aLaPermission(contexte, "CONSULTER_TRACES_ACCES") && voitLeJournal(contexte);
}

/** Les traces à l'écran, avec la liste des personnes pour le filtre. */
export async function listerTracesAcces(entree: unknown, contexte: Contexte) {
  if (!peutLireLesTraces(contexte)) return echecDroit(REFUS);
  const filtres = lireFiltres(entree);
  if (!filtres.succes) return filtres;

  const [{ traces, tronque }, personnes] = await Promise.all([
    lireTraces(filtres.donnees, TRACES_A_L_ECRAN),
    // Tout le monde, désactivés compris : on cherche aussi ce qu'a fait
    // quelqu'un qui est parti.
    db.utilisateur.findMany({
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true, actif: true },
    }),
  ]);

  return reussite({
    traces,
    tronque,
    filtres: filtres.donnees,
    personnes: personnes.map((personne) => ({
      valeur: personne.id,
      libelle: `${nomComplet(personne.prenom, personne.nom)}${personne.actif ? "" : " (parti)"}`,
    })),
  });
}

/**
 * Une cellule CSV : entre guillemets si besoin, et désamorcée si elle
 * commence par `=`, `+`, `-` ou `@` — un tableur l'exécuterait comme une
 * formule (injection de formule).
 */
export function celluleCsv(valeur: string | null): string {
  let texte = valeur ?? "";
  if (/^[=+\-@]/.test(texte)) texte = `'${texte}`;
  return /[;"\n\r]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
}

/** L'export CSV des traces, avec les filtres de l'écran. Tracé lui-même. */
export async function exporterTracesAcces(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ nomFichier: string; contenu: string; lignes: number }>> {
  if (!peutLireLesTraces(contexte)) return echecDroit(REFUS);
  const filtres = lireFiltres(entree);
  if (!filtres.succes) return filtres;

  const { traces } = await lireTraces(filtres.donnees, TRACES_A_L_EXPORT);
  const format = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "medium" });
  const lignes = [
    ["Quand", "Qui", "Type", "Canal", "Quoi", "Détail"],
    ...traces.map((trace) => [
      format.format(trace.le),
      trace.personne ?? "",
      trace.typeLibelle,
      libelle(ORIGINES_ECRITURE, trace.origine),
      trace.quoi,
      trace.detail ?? "",
    ]),
  ];
  // Point-virgule et BOM : Excel en français l'ouvre tel quel, accents compris.
  const contenu = `﻿${lignes.map((ligne) => ligne.map(celluleCsv).join(";")).join("\r\n")}\r\n`;

  const filtresTexte = Object.fromEntries(
    Object.entries(filtres.donnees).filter((entree): entree is [string, string] => entree[1] !== null),
  );
  await tracerExportTracesAcces(filtresTexte, traces.length, contexte);

  return reussite({ nomFichier: `vectio-traces-acces-${cleJour(maintenant)}.csv`, contenu, lignes: traces.length });
}
