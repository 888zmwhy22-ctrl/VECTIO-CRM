/**
 * =============================================================================
 *  Les missions du groupe : leur EXISTENCE se voit de tous, leur DÉTAIL non
 * =============================================================================
 *  Décision de Louis du 18/12/2026. Comme un compte d'une autre société
 *  (`decrireCompteAilleurs`, règle 32) et comme l'occupation d'un consultant
 *  (règle 19), une mission EN COURS hors du rattachement de qui regarde se
 *  laisse voir EN RÉSUMÉ : sa société, son client (le nom du compte), son
 *  consultant et son intitulé (le titre du besoin). Rien d'autre :
 *
 *    - JAMAIS un chiffre — ni TJM vendu, ni coût, ni marge, ni CA, ni HNO
 *      (règles 19 et 55) ;
 *    - JAMAIS une date — ni démarrage, ni fin ;
 *    - JAMAIS un identifiant de mission, de compte ou de consultant : la fiche
 *      ne s'ouvre pas (`lireFicheMission` la refuse toujours), et l'écran n'a
 *      donc rien pour fabriquer un lien.
 *
 *  Ce calcul est À PART de `filtreMissions` / `listerMissions`, qui gardent le
 *  détail borné au périmètre ET à la société : on ne les élargit pas, sans
 *  quoi un oubli dans un `select` suffirait à faire sortir un TJM. Ici, chaque
 *  champ lu est nommé (`CHAMPS_DU_RESUME`) et le type rendu n'en a pas d'autre.
 *
 *  Lecture seule : rien n'écrit, rien ne change en « voir comme » (le contexte
 *  est celui de la personne regardée, comme partout). Personne de connecté :
 *  rien du tout (règle 17).
 * =============================================================================
 */

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtreMissions, filtreVivier } from "@/lib/perimetre";
import { contientTexte, nomComplet, rechercheMultiMots } from "@/lib/utils";
import { listerSocietes } from "@/lib/services/societes";
import type { Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";

/** Ce qu'une ligne résumée dit d'une mission qu'on ne peut pas ouvrir. */
export type MissionAilleurs = {
  societe: string;
  societeNom: string;
  client: string;
  consultant: string;
  intitule: string;
};

/** Combien de missions et de consultants en mission, par société. */
export type ComptageSociete = {
  societe: string;
  societeNom: string;
  missions: number;
  consultants: number;
};

export type MissionsDuGroupe = {
  /** Le total du groupe : toutes les missions en cours, et les consultants distincts. */
  groupe: { missions: number; consultants: number };
  /** TOUTES les missions en cours du groupe, par société — les miennes comprises. */
  parSociete: ComptageSociete[];
  /** Les missions en cours que je ne peux pas ouvrir, en résumé. */
  ailleurs: MissionAilleurs[];
};

/** Un consultant en mission hors de ce qu'on voit : où, jamais combien ni jusqu'à quand. */
export type ConsultantAilleurs = {
  consultant: string;
  client: string;
  societe: string;
  societeNom: string;
};

/**
 * LES SEULS CHAMPS LUS. Un `select`, jamais un `include` : ajouter ici un TJM,
 * un coût ou une date est un geste visible, que le test de ce lot refuse.
 */
const CHAMPS_DU_RESUME = {
  id: true,
  entite: true,
  candidatId: true,
  compte: { select: { nom: true } },
  candidat: { select: { prenom: true, nom: true } },
  besoin: { select: { titre: true } },
} satisfies Prisma.MissionSelect;

/** Une mission EN COURS, non archivée, non supprimée, d'un consultant non anonymisé. */
const MISSIONS_EN_COURS = {
  ...ACTIF,
  supprimeLe: null,
  statut: "EN_COURS",
  candidat: { is: { anonymiseLe: null } },
} satisfies Prisma.MissionWhereInput;

type FiltresResume = {
  /** Le nom du consultant, du client ou l'intitulé. */
  recherche?: string | null;
  /** Le CODE d'une société : ne garder que ses missions. */
  societe?: string | null;
};

function clauseRecherche(filtres: FiltresResume): Prisma.MissionWhereInput[] {
  const et: Prisma.MissionWhereInput[] = [];
  if (filtres.societe) et.push({ entite: filtres.societe });
  // Par mots (21/12/2026), comme la liste des missions.
  et.push(
    rechercheMultiMots(filtres.recherche, (mot): Prisma.MissionWhereInput[] => [
      { candidat: { is: { nom: contientTexte(mot) } } },
      { candidat: { is: { prenom: contientTexte(mot) } } },
      { compte: { is: { nom: contientTexte(mot) } } },
      { besoin: { is: { titre: contientTexte(mot) } } },
    ]),
  );
  return et;
}

async function nomsDesSocietes(): Promise<Map<string, string>> {
  return new Map((await listerSocietes()).map((societe) => [societe.code, societe.nom]));
}

/**
 * Les sociétés qui PORTENT des missions — toutes, sauf le Groupe, qui n'en
 * porte aucune (règle 32). C'est la liste du comptage : chacune y figure,
 * même à zéro (correctif du 19/12/2026, ci-dessous).
 */
async function societesPorteuses(): Promise<{ code: string; nom: string }[]> {
  return (await listerSocietes())
    .filter((societe) => !societe.couvreLeGroupe)
    .map((societe) => ({ code: societe.code, nom: societe.nom }));
}

/**
 * Le comptage par société et le résumé des missions qu'on ne peut pas ouvrir.
 *
 * « Ne pas pouvoir ouvrir » se calcule comme l'ENSEMBLE à inclure de
 * `filtreMissions` (règle 17 : jamais une négation, qui ferait disparaître
 * une mission sans porteur), puis s'écarte en mémoire.
 */
export async function lireMissionsDuGroupe(contexte: Contexte, filtres: FiltresResume = {}): Promise<MissionsDuGroupe> {
  if (!contexte.utilisateurId) return { groupe: { missions: 0, consultants: 0 }, parSociete: [], ailleurs: [] };
  const perimetre = await perimetreDe(contexte);
  const [toutes, visibles, porteuses] = await Promise.all([
    db.mission.findMany({
      where: MISSIONS_EN_COURS,
      orderBy: [{ entite: "asc" }, { id: "asc" }],
      select: CHAMPS_DU_RESUME,
    }),
    db.mission.findMany({
      where: { AND: [MISSIONS_EN_COURS, filtreMissions(perimetre)] },
      select: { id: true },
    }),
    societesPorteuses(),
  ]);
  const noms = new Map(porteuses.map((societe) => [societe.code, societe.nom]));
  const ouvrables = new Set(visibles.map((mission) => mission.id));

  // Le comptage porte sur TOUT le groupe, le même pour tous : des nombres,
  // jamais un nom (règle 19, comme l'effectif des consultants).
  //
  // CHAQUE SOCIÉTÉ Y FIGURE, MÊME À ZÉRO (correctif du 19/12/2026). Avant, une
  // société sans mission en cours disparaissait, et un groupe sans aucune
  // mission en cours rendait une liste VIDE — que l'écran prenait pour
  // « rien à montrer » : la carte disparaissait. Pour un BM sans mission à
  // lui, l'écran ne disait alors plus rien du groupe. « 0 mission chez X » est
  // une information, pas une absence.
  const parCode = new Map<string, { missions: number; consultants: Set<string> }>(
    porteuses.map((societe) => [societe.code, { missions: 0, consultants: new Set<string>() }]),
  );
  for (const mission of toutes) {
    const ligne = parCode.get(mission.entite) ?? { missions: 0, consultants: new Set<string>() };
    ligne.missions += 1;
    ligne.consultants.add(mission.candidatId);
    parCode.set(mission.entite, ligne);
  }
  const parSociete = [...parCode.entries()]
    .map(([code, ligne]) => ({
      societe: code,
      societeNom: noms.get(code) ?? code,
      missions: ligne.missions,
      consultants: ligne.consultants.size,
    }))
    .sort((a, b) => a.societeNom.localeCompare(b.societeNom, "fr"));

  // Le résumé suit la recherche et la société choisies à l'écran.
  const filtrees = filtres.recherche || filtres.societe
    ? new Set(
        (
          await db.mission.findMany({
            where: { AND: [MISSIONS_EN_COURS, ...clauseRecherche(filtres)] },
            select: { id: true },
          })
        ).map((mission) => mission.id),
      )
    : null;

  const ailleurs = toutes
    .filter((mission) => !ouvrables.has(mission.id) && (!filtrees || filtrees.has(mission.id)))
    .map((mission) => resumeDe(mission, noms))
    .sort(
      (a, b) =>
        a.societeNom.localeCompare(b.societeNom, "fr") ||
        a.client.localeCompare(b.client, "fr") ||
        a.consultant.localeCompare(b.consultant, "fr"),
    );

  // Le total se compte ICI, pas à l'écran (règle 21). Ce sont des MISSIONS :
  // chacune appartient à UNE société (règles 11 et 32), donc le groupe est
  // EXACTEMENT la somme de ses sociétés — tuile par tuile, y compris pour la
  // ligne « consultants » (aucune déduplication entre sociétés, décision de
  // Louis du 19/12/2026).
  const groupe = {
    missions: parSociete.reduce((total, ligne) => total + ligne.missions, 0),
    consultants: parSociete.reduce((total, ligne) => total + ligne.consultants, 0),
  };

  return { groupe, parSociete, ailleurs };
}

function resumeDe(
  mission: Prisma.MissionGetPayload<{ select: typeof CHAMPS_DU_RESUME }>,
  noms: Map<string, string>,
): MissionAilleurs {
  // Construit champ par champ : l'objet rendu ne porte RIEN d'autre, pas même
  // l'identifiant lu pour l'écarter.
  return {
    societe: mission.entite,
    societeNom: noms.get(mission.entite) ?? mission.entite,
    client: mission.compte.nom,
    consultant: nomComplet(mission.candidat.prenom, mission.candidat.nom),
    intitule: mission.besoin.titre,
  };
}

/**
 * Les consultants en mission que la liste des Consultants ne montre pas
 * (règle 17 : un consultant en mission ne se voit en LIGNE que de ceux qui le
 * suivent). Ils apparaissent « en mission chez <client> (<société>) », sans
 * fiche, sans chiffre, sans date. Un consultant que la liste montre déjà
 * (`filtreVivier`) n'est pas répété ici.
 */
export async function lireConsultantsEnMissionAilleurs(
  contexte: Contexte,
  filtres: FiltresResume = {},
): Promise<ConsultantAilleurs[]> {
  if (!contexte.utilisateurId) return [];
  const perimetre = await perimetreDe(contexte);
  const [missions, visibles, noms] = await Promise.all([
    db.mission.findMany({
      where: { AND: [MISSIONS_EN_COURS, ...clauseRecherche(filtres)] },
      orderBy: [{ entite: "asc" }, { id: "asc" }],
      select: CHAMPS_DU_RESUME,
    }),
    db.candidat.findMany({
      where: { AND: [{ missions: { some: MISSIONS_EN_COURS } }, filtreVivier(perimetre)] },
      select: { id: true },
    }),
    nomsDesSocietes(),
  ]);
  const dejaListes = new Set(visibles.map((candidat) => candidat.id));
  const vus = new Set<string>();
  const lignes: ConsultantAilleurs[] = [];
  for (const mission of missions) {
    if (dejaListes.has(mission.candidatId) || vus.has(mission.candidatId)) continue;
    vus.add(mission.candidatId);
    const resume = resumeDe(mission, noms);
    lignes.push({
      consultant: resume.consultant,
      client: resume.client,
      societe: resume.societe,
      societeNom: resume.societeNom,
    });
  }
  return lignes.sort((a, b) => a.consultant.localeCompare(b.consultant, "fr"));
}
