/**
 * =============================================================================
 *  Service — Le tableau des indicateurs qualité MGT-TAB-001 (09/12/2026)
 * =============================================================================
 *  Les 41 indicateurs du fichier, dans son ordre, par société (ou le Groupe)
 *  et par mois. Ce service ASSEMBLE, il ne réinvente aucun décompte :
 *
 *   · l'activité commerciale relit les clauses de `indicateurs.ts`
 *     (`clausesIndicateurs`, règle 21) ;
 *   · l'argent relit `lireFinanceQualite` (`pilotage.ts`), donc le CRA
 *     théorique — chaque valeur financière est marquée « estimé » ;
 *   · le RH relit les résumés de « Bilans et entretiens »
 *     (`salariesSuivisEnRh`, `competences.ts`) ;
 *   · le reste lit les registres (`registres-qualite.ts`) et les saisies.
 *
 *  Chaque mesure rend sa valeur ET les fiches qui la composent (le détail
 *  d'un clic) — un total et son détail comptent la même chose.
 *
 *  QUI LIT : `refusLectureIndicateursQualite` (les Founders et qui pilote la
 *  qualité). Les fiches suivent le périmètre (`filtreBesoins`,
 *  `filtreMissions`) : un Founder voit tout, personne d'autre n'entre.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { PORTEE_GROUPE, type Portee } from "@/lib/entite";
import {
  bornesFenetre,
  CODES_SAISIE_MENSUELLE,
  debutDuMois,
  formaterCibleMgt,
  FREQUENCES_INDICATEUR,
  indicateurMgt,
  INDICATEURS_MGT,
  moisDe,
  moisValide,
  statutIndicateur,
  tauxEnCentiemes,
  type IndicateurMgt,
  type StatutIndicateur,
} from "@/lib/indicateurs-mgt";
import { joursEntre } from "@/lib/missions";
import { filtreBesoins, filtreMissions, type Perimetre } from "@/lib/perimetre";
import { libelle, MOTIFS_FIN_MISSION } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { salariesSuivisEnRh, type SalarieSuivi } from "@/lib/services/competences";
import { clausesIndicateurs } from "@/lib/services/indicateurs";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireFinanceQualite, type FinanceQualite } from "@/lib/services/pilotage";
import { lireDelaisIndicateurs, refusLectureIndicateursQualite } from "@/lib/services/registres-qualite";
import { aLaPermission } from "@/lib/services/droits";
import { nomDHabilitationAffiche } from "@/lib/habilitations-affichage";

/** Au-delà, le détail le DIT plutôt que de tout lister. */
const FICHES_MAX = 200;

export type FicheIndicateur = { libelle: string; precision: string | null; date: Date | null; lien: string | null };

export type Mesure = {
  valeur: number | null;
  /** Une part du chiffre vient du CRA théorique (règle 57). */
  estime: boolean;
  /** Pourquoi la valeur manque, ou ce qu'il faut savoir pour la lire. */
  note: string | null;
  fiches: FicheIndicateur[];
  /** Le nombre de fiches, quand il dépasse `FICHES_MAX`. */
  total: number;
};

export type LigneIndicateurMgt = IndicateurMgt & {
  cibleCentiemes: number | null;
  cibleTexte: string;
  frequence: string;
  frequenceLibelle: string;
  piloteId: string | null;
  pilote: string | null;
  /** Ce que l'export dit du pilote : son intitulé de poste, jamais son nom. */
  piloteRole: string | null;
  commentaire: string | null;
  mesure: Mesure;
  statut: StatutIndicateur | null;
};

type Cadre = {
  contexte: Contexte;
  perimetre: Perimetre;
  portee: Portee;
  /** Les sociétés comptées : une, ou toutes celles du Groupe. */
  codes: string[];
  mois: string;
  maintenant: Date;
  finance: Map<string, Promise<FinanceQualite | null>>;
  rh: Promise<SalarieSuivi[]> | null;
};

const mesure = (valeur: number | null, fiches: FicheIndicateur[] = [], extra: Partial<Mesure> = {}): Mesure => ({
  valeur,
  estime: false,
  note: null,
  fiches: fiches.slice(0, FICHES_MAX),
  total: fiches.length,
  ...extra,
});

/** Une moyenne de jours, en centièmes ; rien à moyenner = pas de valeur. */
const moyenne = (jours: number[]) => (jours.length > 0 ? Math.round((jours.reduce((a, b) => a + b, 0) * 100) / jours.length) : null);

const nom = (p: { prenom: string; nom: string } | null | undefined) => (p ? nomComplet(p.prenom, p.nom) : null);

/** La société d'un besoin, d'une mission, d'un compte. */
function entite(cadre: Cadre) {
  return cadre.portee === PORTEE_GROUPE ? { entite: { in: cadre.codes } } : { entite: cadre.portee };
}

function fenetre(cadre: Cadre, code: string) {
  return bornesFenetre(indicateurMgt(code)!.fenetre, cadre.mois, cadre.maintenant);
}

function periode(cadre: Cadre, code: string) {
  const { debut, fin } = fenetre(cadre, code);
  return { gte: debut, lte: fin };
}

function clauses(cadre: Cadre) {
  return clausesIndicateurs(cadre.perimetre, { portee: cadre.portee });
}

function financeDe(cadre: Cadre, code: string): Promise<FinanceQualite | null> {
  const { debut, fin } = fenetre(cadre, code);
  const cle = `${debut.toISOString()}|${fin.toISOString()}`;
  if (!cadre.finance.has(cle)) cadre.finance.set(cle, lireFinanceQualite(cadre.codes, debut, fin, cadre.contexte, cadre.maintenant));
  return cadre.finance.get(cle)!;
}

async function salaries(cadre: Cadre): Promise<SalarieSuivi[]> {
  cadre.rh ??= salariesSuivisEnRh(cadre.maintenant);
  const tous = await cadre.rh;
  if (cadre.portee === PORTEE_GROUPE) return tous;
  return tous.filter((salarie) => salarie.societes.includes(cadre.portee as string));
}

const ficheSalarie = (s: SalarieSuivi, precision: string | null): FicheIndicateur => ({
  libelle: s.nom,
  precision,
  date: null,
  lien: `/rh/${s.personne.genre === "UTILISATEUR" ? "collaborateurs" : "consultants"}/${s.personne.id}`,
});

// -----------------------------------------------------------------------------
//  Les mesures, une par code
// -----------------------------------------------------------------------------

type Mesureur = (cadre: Cadre) => Promise<Mesure>;

/** Les besoins « appel d'offres » d'une fenêtre, à la date qui les compte. */
async function besoinsAo(cadre: Cadre, where: object) {
  return db.besoin.findMany({
    where: { ...ACTIF, ...filtreBesoins(cadre.perimetre), ...entite(cadre), appelOffres: true, ...where },
    orderBy: { creeLe: "asc" },
    select: { id: true, titre: true, creeLe: true, aoReponse: true, aoReponseLe: true, aoResultat: true, compte: { select: { nom: true } } },
  });
}

const ficheBesoin = (b: { id: string; titre: string; compte: { nom: string } }, precision: string | null, date: Date | null): FicheIndicateur => ({
  libelle: `${b.compte.nom} — ${b.titre}`,
  precision,
  date,
  lien: `/besoins/${b.id}`,
});

async function positionnements(cadre: Cadre, where: object, date: "rtLe" | "rPlusLe") {
  return db.positionnement.findMany({
    where,
    orderBy: { [date]: "asc" },
    select: {
      id: true,
      rtLe: true,
      rPlusLe: true,
      besoin: { select: { id: true, titre: true, creeLe: true, compte: { select: { nom: true } } } },
      candidat: { select: { prenom: true, nom: true } },
    },
  });
}

const MESURES: Record<string, Mesureur> = {
  // --- COMMERCIAL ---
  async COM_AO_TRANSFORMATION(cadre) {
    const besoins = await besoinsAo(cadre, { aoReponse: "OUI", aoReponseLe: periode(cadre, "COM_AO_TRANSFORMATION") });
    const gagnes = besoins.filter((b) => b.aoResultat === "GAGNE").length;
    return mesure(
      tauxEnCentiemes(gagnes, besoins.length),
      besoins.map((b) => ficheBesoin(b, b.aoResultat === "GAGNE" ? "Gagné" : b.aoResultat === "PERDU" ? "Perdu" : "En attente", b.aoReponseLe)),
      besoins.length === 0 ? { note: "Aucune réponse à un appel d'offres ce mois-ci." } : {},
    );
  },
  async COM_RDV(cadre) {
    const rdv = await db.activite.findMany({
      where: clauses(cadre).RDV(periode(cadre, "COM_RDV")),
      orderBy: { dateActivite: "asc" },
      select: { id: true, dateActivite: true, compte: { select: { id: true, nom: true } } },
    });
    return mesure(
      rdv.length * 100,
      rdv.map((r) => ({ libelle: r.compte?.nom ?? "Sans compte", precision: "Rendez-vous réalisé", date: r.dateActivite, lien: r.compte ? `/comptes/${r.compte.id}` : null })),
    );
  },
  async COM_PROPOSITIONS(cadre) {
    const documents = await db.document.findMany({
      where: {
        type: "PTC",
        statut: { in: ["ENVOYE", "SIGNE"] },
        archiveLe: null,
        supprimeLe: null,
        creeLe: periode(cadre, "COM_PROPOSITIONS"),
        besoin: { is: { ...filtreBesoins(cadre.perimetre), ...entite(cadre) } },
      },
      orderBy: { creeLe: "asc" },
      select: { creeLe: true, statut: true, besoin: { select: { id: true, titre: true, compte: { select: { nom: true } } } } },
    });
    return mesure(
      documents.length * 100,
      documents.map((d) => ficheBesoin(d.besoin!, d.statut === "SIGNE" ? "PTF signée" : "PTF envoyée", d.creeLe)),
    );
  },
  async COM_AO_RECUS(cadre) {
    const besoins = await besoinsAo(cadre, { creeLe: periode(cadre, "COM_AO_RECUS") });
    return mesure(besoins.length * 100, besoins.map((b) => ficheBesoin(b, "Appel d'offres reçu", b.creeLe)));
  },
  async COM_NOUVEAUX_CLIENTS(cadre) {
    const ouvertures = await db.ouvertureDeCompte.findMany({
      where: { ...clauses(cadre).OUVERTURE(periode(cadre, "COM_NOUVEAUX_CLIENTS")), compte: { is: entite(cadre) } },
      orderBy: { ouvertLe: "asc" },
      select: { ouvertLe: true, compte: { select: { id: true, nom: true } } },
    });
    return mesure(
      ouvertures.length * 100,
      ouvertures.map((o) => ({ libelle: o.compte.nom, precision: "Ouvert (premier D+)", date: o.ouvertLe, lien: `/comptes/${o.compte.id}` })),
    );
  },
  async COM_BESOINS(cadre) {
    const besoins = await db.besoin.findMany({
      where: clauses(cadre).BESOIN(periode(cadre, "COM_BESOINS")),
      orderBy: { creeLe: "asc" },
      select: { id: true, titre: true, creeLe: true, compte: { select: { nom: true } } },
    });
    return mesure(besoins.length * 100, besoins.map((b) => ficheBesoin(b, null, b.creeLe)));
  },
  async COM_PROFILS_RETENUS(cadre) {
    const fen = periode(cadre, "COM_PROFILS_RETENUS");
    const [rt, rPlus] = await Promise.all([
      db.positionnement.count({ where: clauses(cadre).RT(fen) }),
      positionnements(cadre, clauses(cadre).R_PLUS(fen), "rPlusLe"),
    ]);
    return mesure(
      tauxEnCentiemes(rPlus.length, rt),
      rPlus.map((p) => ficheBesoin(p.besoin, `R+ · ${nom(p.candidat)}`, p.rPlusLe)),
      { note: `${rPlus.length} R+ pour ${rt} RT dans le mois.` },
    );
  },
  async COM_CLOSING(cadre) {
    const rPlus = await positionnements(cadre, clauses(cadre).R_PLUS(periode(cadre, "COM_CLOSING")), "rPlusLe");
    // Règle 42 : un délai négatif (R+ daté avant le besoin) est ÉCARTÉ et NOMMÉ, jamais ramené à zéro.
    const delais = rPlus.map((p) => (p.rPlusLe ? joursEntre(p.besoin.creeLe, p.rPlusLe) : null));
    const retenus = delais.filter((d): d is number => d !== null && d >= 0);
    const ecartes = delais.filter((d) => d !== null && d < 0).length;
    return mesure(
      moyenne(retenus),
      rPlus.map((p, i) => ficheBesoin(p.besoin, delais[i]! < 0 ? `Écarté : R+ daté ${-delais[i]!} j avant le besoin` : `${delais[i]} j entre le besoin et le R+`, p.rPlusLe)),
      { note: retenus.length === 0 && ecartes === 0 ? "Aucun R+ sur le trimestre." : ecartes > 0 ? `${ecartes} R+ écarté(s) : daté(s) avant leur besoin.` : null },
    );
  },
  async COM_AO_REPONSE(cadre) {
    const besoins = await besoinsAo(cadre, { creeLe: periode(cadre, "COM_AO_REPONSE") });
    const repondus = besoins.filter((b) => b.aoReponse === "OUI").length;
    return mesure(
      tauxEnCentiemes(repondus, besoins.length),
      besoins.map((b) => ficheBesoin(b, b.aoReponse === "OUI" ? "Répondu" : b.aoReponse === "NON" ? "Pas répondu" : "Réponse non dite", b.creeLe)),
      besoins.length === 0 ? { note: "Aucun appel d'offres reçu ce mois-ci." } : {},
    );
  },
  async COM_SATISFACTION(cadre) {
    const enquetes = await db.enqueteSatisfaction.findMany({
      where: { archiveLe: null, reponduLe: periode(cadre, "COM_SATISFACTION"), mission: { is: { ...filtreMissions(cadre.perimetre), ...entite(cadre) } } },
      orderBy: { reponduLe: "asc" },
      select: { note: true, reponduLe: true, mission: { select: { id: true, compte: { select: { nom: true } } } } },
    });
    const satisfaits = enquetes.filter((e) => e.note >= 4).length;
    return mesure(
      tauxEnCentiemes(satisfaits, enquetes.length),
      enquetes.map((e) => ({ libelle: e.mission.compte.nom, precision: `Note ${e.note} / 5`, date: e.reponduLe, lien: `/missions/${e.mission.id}` })),
      enquetes.length === 0 ? { note: "Aucune enquête de satisfaction client cette année." } : {},
    );
  },

  // --- RESSOURCES HUMAINES ---
  async GRH_TURNOVER(cadre) {
    const fen = periode(cadre, "GRH_TURNOVER");
    const [desactivations, sorties, suivis] = await Promise.all([
      db.journalModification.findMany({
        where: { objet: "UTILISATEUR", champ: "actif", nouvelleValeur: "false", creeLe: fen },
        select: { objetId: true, creeLe: true },
      }),
      db.mission.findMany({
        where: {
          ...filtreMissions(cadre.perimetre),
          ...entite(cadre),
          motifFin: { in: ["DEPART_CONSULTANT", "RUPTURE_PERIODE_ESSAI"] },
          finReelleLe: fen,
        },
        select: { id: true, finReelleLe: true, motifFin: true, candidat: { select: { prenom: true, nom: true, typeContrat: true, propositionContrat: true } } },
      }),
      salaries(cadre),
    ]);
    const partis = await db.utilisateur.findMany({
      where: {
        id: { in: [...new Set(desactivations.map((d) => d.objetId))] },
        actif: false,
        ...(cadre.portee === PORTEE_GROUPE ? {} : { societes: { some: { societeCode: cadre.portee as string } } }),
      },
      select: { id: true, prenom: true, nom: true },
    });
    const fiches: FicheIndicateur[] = [
      ...partis.map((u) => ({ libelle: nomComplet(u.prenom, u.nom), precision: "Collaborateur désactivé", date: desactivations.find((d) => d.objetId === u.id)?.creeLe ?? null, lien: null })),
      ...sorties.map((m) => ({ libelle: nom(m.candidat) ?? "Consultant", precision: libelle(MOTIFS_FIN_MISSION, m.motifFin), date: m.finReelleLe, lien: `/missions/${m.id}` })),
    ];
    const effectif = suivis.length + fiches.length;
    return mesure(tauxEnCentiemes(fiches.length, effectif), fiches, {
      note: `${fiches.length} départ(s) pour ${effectif} salarié(s) (présents aujourd'hui + partis dans le trimestre).`,
    });
  },
  async GRH_STAFFING(cadre) {
    const { fin } = fenetre(cadre, "GRH_STAFFING");
    const consultants = (await salaries(cadre)).filter((s) => s.consultant);
    const enMission = await db.mission.findMany({
      where: {
        ...ACTIF,
        candidatId: { in: consultants.map((c) => c.personne.id) },
        statut: { in: ["EN_COURS", "TERMINEE"] },
        demarrageReelLe: { lte: fin },
        OR: [{ finReelleLe: null }, { finReelleLe: { gte: fin } }],
      },
      select: { candidatId: true },
    });
    const occupes = new Set(enMission.map((m) => m.candidatId));
    return mesure(
      tauxEnCentiemes(occupes.size, consultants.length),
      consultants.map((c) => ficheSalarie(c, occupes.has(c.personne.id) ? "En mission" : "Intercontrat")),
      consultants.length === 0 ? { note: "Aucun consultant salarié suivi." } : {},
    );
  },
  async GRH_DELAI_RECRUTEMENT(cadre) {
    const candidats = await db.candidat.findMany({
      where: {
        ...ACTIF,
        etape: "RH_PLUS",
        rhPlusLe: periode(cadre, "GRH_DELAI_RECRUTEMENT"),
        ...(cadre.portee === PORTEE_GROUPE ? {} : { positionnements: { some: { besoin: { is: { entite: cadre.portee as string } } } } }),
      },
      select: { id: true, prenom: true, nom: true, creeLe: true, rhPlusLe: true },
    });
    const delais = candidats.map((c) => joursEntre(c.creeLe, c.rhPlusLe!));
    const retenus = delais.filter((d) => d >= 0);
    const ecartes = delais.length - retenus.length;
    return mesure(
      moyenne(retenus),
      candidats.map((c, i) => ({
        libelle: nomComplet(c.prenom, c.nom),
        precision: delais[i] < 0 ? `Écarté : RH+ daté ${-delais[i]} j avant la fiche` : `${delais[i]} j de la fiche au RH+`,
        date: c.rhPlusLe,
        lien: `/candidats/${c.id}`,
      })),
      { note: delais.length === 0 ? "Aucun RH+ sur le trimestre." : ecartes > 0 ? `${ecartes} RH+ écarté(s) : daté(s) avant la création de la fiche (reprise de données).` : null },
    );
  },
  async GRH_FORMATION(cadre) {
    const suivis = await salaries(cadre);
    const formations = await db.formation.findMany({
      where: {
        ...ACTIF,
        // Les formations RH seulement : un diplôme de candidat n'en est pas une.
        nature: "FORMATION",
        debutLe: periode(cadre, "GRH_FORMATION"),
        OR: [
          { utilisateurId: { in: suivis.filter((s) => !s.consultant).map((s) => s.personne.id) } },
          { candidatId: { in: suivis.filter((s) => s.consultant).map((s) => s.personne.id) } },
        ],
      },
      select: { intitule: true, debutLe: true, dureeHeures: true },
    });
    const heures = formations.reduce((total, f) => total + (f.dureeHeures ?? 0), 0);
    const sansDuree = formations.filter((f) => f.dureeHeures === null).length;
    return mesure(
      suivis.length > 0 ? Math.round((heures * 100) / suivis.length) : null,
      formations.map((f) => ({ libelle: f.intitule, precision: f.dureeHeures ? `${f.dureeHeures} h` : "Durée non saisie", date: f.debutLe, lien: null })),
      { note: `${heures} h pour ${suivis.length} salarié(s)${sansDuree ? ` · ${sansDuree} formation(s) sans durée, comptées zéro` : ""}.` },
    );
  },
  async GRH_DOSSIERS_COMPLETS(cadre) {
    const suivis = await salaries(cadre);
    const manques = (s: SalarieSuivi) => [
      ...(s.entreeLe ? [] : ["date d'entrée"]),
      ...(s.visite ? [] : ["visite médicale"]),
      ...(s.consultant && !s.contratSigne ? ["contrat signé"] : []),
    ];
    const complets = suivis.filter((s) => manques(s).length === 0).length;
    return mesure(
      tauxEnCentiemes(complets, suivis.length),
      suivis.map((s) => ficheSalarie(s, manques(s).length === 0 ? "Complet" : `Manque : ${manques(s).join(", ")}`)),
    );
  },
  async GRH_VISITES_MEDICALES(cadre) {
    const suivis = await salaries(cadre);
    const ajour = suivis.filter((s) => s.visite && !s.visite.enRetard).length;
    return mesure(
      tauxEnCentiemes(ajour, suivis.length),
      suivis.map((s) => ficheSalarie(s, !s.visite ? "Aucune visite saisie" : s.visite.enRetard ? "Échéance dépassée" : `Prochaine le ${s.visite.prochaineLe.toLocaleDateString("fr-FR")}`)),
    );
  },
  async GRH_ENTRETIENS_ANNUELS(cadre) {
    const attendus = (await salaries(cadre)).filter((s) => s.bilan);
    const valides = attendus.filter((s) => s.bilan?.statut === "VALIDE").length;
    return mesure(
      tauxEnCentiemes(valides, attendus.length),
      attendus.map((s) => ficheSalarie(s, s.bilan?.statut === "VALIDE" ? `Bilan ${s.bilan.annee} validé` : `Bilan ${s.bilan!.annee} à faire ou en cours`)),
      attendus.length === 0 ? { note: "Aucun bilan attendu pour la campagne." } : {},
    );
  },
  async GRH_ENTRETIENS_PRO(cadre) {
    const suivis = await salaries(cadre);
    const ajour = (s: SalarieSuivi) => s.echeance !== null && s.echeance.manque === null && !s.echeance.enRetard;
    return mesure(
      tauxEnCentiemes(suivis.filter(ajour).length, suivis.length),
      suivis.map((s) =>
        ficheSalarie(
          s,
          !s.echeance || s.echeance.manque === "DATE_ENTREE"
            ? "Date d'entrée à renseigner"
            : s.echeance.enRetard
              ? "Entretien en retard"
              : `Prochain avant le ${s.echeance.dueLe.toLocaleDateString("fr-FR")}`,
        ),
      ),
    );
  },
  GRH_SATISFACTION: (cadre) => mesureEnquete(cadre, "GRH_SATISFACTION", "COLLABORATEURS"),
  async GRH_CANDIDATS_RENCONTRES(cadre) {
    const entretiens = await db.entretien.findMany({
      where: {
        dateEntretien: periode(cadre, "GRH_CANDIDATS_RENCONTRES"),
        ...(cadre.perimetre.total ? {} : { intervieweurId: { in: [...cadre.perimetre.utilisateurIds] } }),
        ...(cadre.portee === PORTEE_GROUPE ? {} : { intervieweur: { is: { societes: { some: { societeCode: cadre.portee as string } } } } }),
      },
      orderBy: { dateEntretien: "asc" },
      select: { niveau: true, dateEntretien: true, candidat: { select: { id: true, prenom: true, nom: true } } },
    });
    return mesure(
      entretiens.length * 100,
      entretiens.map((e) => ({ libelle: nomComplet(e.candidat.prenom, e.candidat.nom), precision: `EC${e.niveau}`, date: e.dateEntretien, lien: `/candidats/${e.candidat.id}` })),
    );
  },
  async GRH_PERIODES_ESSAI(cadre) {
    const ruptures = await db.mission.findMany({
      where: { ...filtreMissions(cadre.perimetre), ...entite(cadre), motifFin: "RUPTURE_PERIODE_ESSAI", finReelleLe: periode(cadre, "GRH_PERIODES_ESSAI") },
      select: { id: true, finReelleLe: true, compte: { select: { nom: true } }, candidat: { select: { prenom: true, nom: true } } },
    });
    return mesure(
      ruptures.length * 100,
      ruptures.map((m) => ({ libelle: nom(m.candidat) ?? "Consultant", precision: m.compte.nom, date: m.finReelleLe, lien: `/missions/${m.id}` })),
    );
  },
  GRH_ABSENTEISME: (cadre) => mesureSaisie(cadre, "GRH_ABSENTEISME", "ratio"),

  // --- FINANCES ---
  FIN_CA_REALISE: (cadre) => mesureSaisie(cadre, "FIN_CA_REALISE", "somme"),
  async FIN_MARGE_BRUTE(cadre) {
    const finance = await financeDe(cadre, "FIN_MARGE_BRUTE");
    if (!finance) return mesure(null, [], { note: "Réservé à qui voit la finance." });
    const avecCout = finance.caCentimes - finance.caSansCoutCentimes;
    return mesure(tauxEnCentiemes(finance.margeCentimes, avecCout), [], {
      estime: true,
      note: finance.caSansCoutCentimes > 0 ? "Les missions sans coût connu sont écartées du calcul, jamais comptées à marge nulle." : null,
    });
  },
  FIN_DSO: (cadre) => mesureSaisie(cadre, "FIN_DSO", "ratio"),
  FIN_TRESORERIE: (cadre) => mesureSaisie(cadre, "FIN_TRESORERIE", "ratio"),
  async FIN_JOURS_FACTURES(cadre) {
    const finance = await financeDe(cadre, "FIN_JOURS_FACTURES");
    if (!finance) return mesure(null, [], { note: "Réservé à qui voit la finance." });
    return mesure(tauxEnCentiemes(finance.joursCentiemes, finance.capaciteCentiemes), [], { estime: true });
  },
  async FIN_CHARGES_STRUCTURE(cadre) {
    const finance = await financeDe(cadre, "FIN_CHARGES_STRUCTURE");
    if (!finance) return mesure(null, [], { note: "Réservé à qui voit la finance." });
    if (finance.chargesExploitationCentimes === null) return mesure(null, [], { estime: true, note: "Aucune charge saisie (Direction › Charges)." });
    return mesure(tauxEnCentiemes(finance.chargesExploitationCentimes, finance.caCentimes), [], { estime: true });
  },
  FIN_FACTURES_ECHUES: (cadre) => mesureSaisie(cadre, "FIN_FACTURES_ECHUES", "ratio"),
  async FIN_ECART_CA(cadre) {
    const [saisi, finance] = await Promise.all([mesureSaisie(cadre, "FIN_CA_REALISE", "somme"), financeDe(cadre, "FIN_ECART_CA")]);
    if (!finance) return mesure(null, [], { note: "Réservé à qui voit la finance." });
    if (saisi.valeur === null) return mesure(null, [], { estime: true, note: "Le CA réalisé du mois n'est pas saisi." });
    return mesure(tauxEnCentiemes(Math.abs(saisi.valeur - finance.caCentimes), finance.caCentimes), [], {
      estime: true,
      note: `CA saisi ${Math.round(saisi.valeur / 100).toLocaleString("fr-FR")} € · CA estimé ${Math.round(finance.caCentimes / 100).toLocaleString("fr-FR")} €.`,
    });
  },
  async FIN_DEPENDANCE_CLIENT(cadre) {
    const finance = await financeDe(cadre, "FIN_DEPENDANCE_CLIENT");
    if (!finance) return mesure(null, [], { note: "Réservé à qui voit la finance." });
    const premier = finance.caParCompte[0];
    const comptes = await db.compte.findMany({
      where: { id: { in: finance.caParCompte.slice(0, 10).map((c) => c.compteId) } },
      select: { id: true, nom: true },
    });
    return mesure(
      premier ? tauxEnCentiemes(premier.caCentimes, finance.caCentimes) : null,
      finance.caParCompte.slice(0, 10).map((c) => ({
        libelle: comptes.find((compte) => compte.id === c.compteId)?.nom ?? "Compte",
        precision: `${Math.round(c.caCentimes / 100).toLocaleString("fr-FR")} € estimés`,
        date: null,
        lien: `/comptes/${c.compteId}`,
      })),
      { estime: true },
    );
  },

  // --- MANAGEMENT ---
  // MGT_OBJECTIFS se calcule APRÈS les autres (voir `mesurerTout`).
  async MGT_OBJECTIFS() {
    return mesure(null);
  },
  async MGT_NON_CONFORMITES(cadre) {
    const { fin } = fenetre(cadre, "MGT_NON_CONFORMITES");
    const reclamations = await db.reclamation.findMany({
      where: { ...ACTIF, ...reclamationsDeLaPortee(cadre), constateeLe: { lte: fin }, OR: [{ clotureLe: null }, { clotureLe: { gt: fin } }] },
      orderBy: { constateeLe: "asc" },
      select: { id: true, numero: true, titre: true, constateeLe: true, statut: true },
    });
    return mesure(
      reclamations.length * 100,
      reclamations.map((r) => ({ libelle: `R-${r.numero} — ${r.titre}`, precision: r.statut, date: r.constateeLe, lien: `/qualite/reclamations/${r.id}` })),
    );
  },
  async MGT_PLANS_ACTION(cadre) {
    const { fin } = fenetre(cadre, "MGT_PLANS_ACTION");
    const actions = await db.actionQualite.findMany({
      where: { archiveLe: null, echeanceLe: { lte: fin }, reclamation: { is: { ...ACTIF, ...reclamationsDeLaPortee(cadre) } } },
      select: { description: true, echeanceLe: true, realiseeLe: true, reclamation: { select: { id: true, numero: true } } },
    });
    const faites = actions.filter((a) => a.realiseeLe && a.realiseeLe <= fin).length;
    return mesure(
      tauxEnCentiemes(faites, actions.length),
      actions.map((a) => ({ libelle: `R-${a.reclamation.numero} — ${a.description}`, precision: a.realiseeLe ? "Réalisée" : "Pas encore", date: a.echeanceLe, lien: `/qualite/reclamations/${a.reclamation.id}` })),
      actions.length === 0 ? { note: "Aucune action arrivée à échéance." } : {},
    );
  },
  MGT_PERCEPTION_SMQ: (cadre) => mesureEnquete(cadre, "MGT_PERCEPTION_SMQ", "SMQ"),
  async MGT_REUNIONS(cadre) {
    const reunions = await db.reunionQualite.findMany({ where: { tenueLe: periode(cadre, "MGT_REUNIONS") }, orderBy: { tenueLe: "asc" } });
    return mesure(
      reunions.length * 100,
      reunions.map((r) => ({ libelle: r.type === "REVUE_DIRECTION" ? "Revue de direction" : "Réunion de pilotage", precision: r.compteRendu ? "Compte rendu saisi" : "Sans compte rendu", date: r.tenueLe, lien: r.lienSharePoint })),
      { note: "Commun au groupe : une réunion n'a pas de société." },
    );
  },
  async MGT_AMELIORATIONS(cadre) {
    const actions = await db.actionQualite.findMany({
      where: { archiveLe: null, realiseeLe: periode(cadre, "MGT_AMELIORATIONS"), reclamation: { is: { ...ACTIF, ...reclamationsDeLaPortee(cadre) } } },
      select: { description: true, nature: true, realiseeLe: true, reclamation: { select: { id: true, numero: true } } },
    });
    return mesure(
      actions.length * 100,
      actions.map((a) => ({ libelle: `R-${a.reclamation.numero} — ${a.description}`, precision: a.nature, date: a.realiseeLe, lien: `/qualite/reclamations/${a.reclamation.id}` })),
    );
  },
  async MGT_AUDITS(cadre) {
    const { debut, fin } = fenetre(cadre, "MGT_AUDITS");
    const audits = await db.auditInterne.findMany({ where: { prevuLe: { gte: debut, lte: fin } }, orderBy: { prevuLe: "asc" } });
    const realises = audits.filter((a) => a.realiseLe && a.realiseLe <= fin).length;
    return mesure(
      tauxEnCentiemes(realises, audits.length),
      audits.map((a) => ({ libelle: a.intitule, precision: a.realiseLe ? `Réalisé le ${a.realiseLe.toLocaleDateString("fr-FR")}` : "Pas encore réalisé", date: a.prevuLe, lien: a.lienSharePoint })),
      audits.length === 0 ? { note: "Aucun audit prévu à cette date. Commun au groupe." } : { note: "Commun au groupe." },
    );
  },
  async MGT_RISQUES(cadre) {
    const { fin } = fenetre(cadre, "MGT_RISQUES");
    const derniere = await db.miseAJourRisques.findFirst({ where: { faiteLe: { lte: fin } }, orderBy: { faiteLe: "desc" } });
    if (!derniere) return mesure(0, [], { note: "Aucune mise à jour du registre des risques saisie." });
    return mesure(
      derniere.prochaineLe >= fin ? 10_000 : 0,
      [{ libelle: "Registre des risques", precision: `Prochaine mise à jour avant le ${derniere.prochaineLe.toLocaleDateString("fr-FR")}`, date: derniere.faiteLe, lien: derniere.lienSharePoint }],
      { note: "Commun au groupe." },
    );
  },
  async MGT_REMONTEE(cadre) {
    const { delaiSaisieIndicateursJours } = await lireDelaisIndicateurs();
    const limite = debutDuMois(cadre.mois);
    limite.setMonth(limite.getMonth() + 1);
    limite.setDate(limite.getDate() + delaiSaisieIndicateursJours);
    limite.setHours(23, 59, 59, 999);
    const saisies = await db.saisieIndicateurQualite.findMany({ where: { mois: cadre.mois, societe: { in: cadre.codes } } });
    const attendues = cadre.codes.flatMap((societe) => CODES_SAISIE_MENSUELLE.map((code) => ({ societe, code })));
    const fiches = attendues.map(({ societe, code }) => {
      const saisie = saisies.find((s) => s.societe === societe && s.code === code);
      return {
        libelle: `${societe} · ${indicateurMgt(code)!.libelle}`,
        precision: !saisie ? "Pas saisi" : saisie.saisieLe <= limite ? "Saisi dans le délai" : "Saisi en retard",
        date: saisie?.saisieLe ?? null,
        lien: null,
      };
    });
    const dansLeDelai = fiches.filter((f) => f.precision === "Saisi dans le délai").length;
    return mesure(tauxEnCentiemes(dansLeDelai, attendues.length), fiches, {
      note: `Délai : ${delaiSaisieIndicateursJours} jours après la fin du mois (Réglages qualité).`,
    });
  },
  async MGT_REVUE_DIRECTION(cadre) {
    const { fin } = fenetre(cadre, "MGT_REVUE_DIRECTION");
    const decisions = await db.decisionQualite.findMany({
      where: { echeanceLe: { lte: fin }, statut: { not: "ABANDONNEE" }, reunion: { is: { type: "REVUE_DIRECTION" } } },
      orderBy: { echeanceLe: "asc" },
      select: { libelle: true, statut: true, echeanceLe: true, realiseeLe: true },
    });
    const faites = decisions.filter((d) => d.statut === "FAITE" && d.realiseeLe && d.realiseeLe <= fin).length;
    return mesure(
      tauxEnCentiemes(faites, decisions.length),
      decisions.map((d) => ({ libelle: d.libelle, precision: d.statut === "FAITE" ? "Faite" : "Pas encore faite", date: d.echeanceLe, lien: null })),
      decisions.length === 0 ? { note: "Aucune décision de revue arrivée à échéance. Commun au groupe." } : { note: "Commun au groupe. Une décision abandonnée n'est pas comptée." },
    );
  },
};

/** Une réclamation prend la société de sa mission, à défaut de son compte. */
function reclamationsDeLaPortee(cadre: Cadre) {
  if (cadre.portee === PORTEE_GROUPE) return {};
  const code = cadre.portee as string;
  return { OR: [{ mission: { is: { entite: code } } }, { missionId: null, compte: { is: { entite: code } } }] };
}

async function mesureEnquete(cadre: Cadre, code: string, type: "COLLABORATEURS" | "SMQ"): Promise<Mesure> {
  const enquetes = await db.enqueteInterne.findMany({
    where: { type, realiseeLe: periode(cadre, code), societe: { in: cadre.codes } },
    orderBy: { realiseeLe: "desc" },
  });
  // La DERNIÈRE de la fenêtre ; au Groupe, la moyenne des dernières de chaque société, pondérée par les répondants.
  const dernieres = cadre.codes.map((societe) => enquetes.find((e) => e.societe === societe)).filter((e) => e !== undefined);
  const repondants = dernieres.reduce((total, e) => total + e.repondants, 0);
  const valeur =
    dernieres.length === 0
      ? null
      : repondants > 0
        ? Math.round(dernieres.reduce((total, e) => total + e.noteCentiemes * e.repondants, 0) / repondants)
        : Math.round(dernieres.reduce((total, e) => total + e.noteCentiemes, 0) / dernieres.length);
  return mesure(
    valeur,
    enquetes.map((e) => ({ libelle: `Enquête ${e.societe}`, precision: `${(e.noteCentiemes / 100).toLocaleString("fr-FR")} · ${e.repondants} répondant(s)`, date: e.realiseeLe, lien: e.lienSharePoint })),
    dernieres.length === 0 ? { note: "Aucune enquête saisie sur la période." } : {},
  );
}

/**
 * Un chiffre saisi. Pour une société : sa saisie du mois. Pour le Groupe :
 * une saisie au Groupe si elle existe, sinon la SOMME des sociétés pour un
 * montant (« somme »), et rien pour un ratio (« ratio ») — un DSO ne
 * s'additionne pas.
 */
async function mesureSaisie(cadre: Cadre, code: string, mode: "somme" | "ratio"): Promise<Mesure> {
  const groupe = await db.societe.findFirst({ where: { couvreLeGroupe: true }, select: { code: true } });
  const societes = cadre.portee === PORTEE_GROUPE ? [...cadre.codes, ...(groupe ? [groupe.code] : [])] : cadre.codes;
  const saisies = await db.saisieIndicateurQualite.findMany({
    where: { code, mois: cadre.mois, societe: { in: societes } },
    include: { saisiePar: { select: { prenom: true, nom: true } } },
  });
  const fiches = saisies.map((s) => ({
    libelle: s.societe,
    precision: `Saisi par ${nom(s.saisiePar) ?? "—"}`,
    date: s.saisieLe,
    lien: null,
  }));
  const auGroupe = groupe ? saisies.find((s) => s.societe === groupe.code) : undefined;
  if (cadre.portee === PORTEE_GROUPE && auGroupe) return mesure(Number(auGroupe.valeurCentiemes), fiches);
  const propres = saisies.filter((s) => cadre.codes.includes(s.societe));
  if (propres.length === 0) return mesure(null, fiches, { note: "Pas encore saisi pour ce mois." });
  if (cadre.portee !== PORTEE_GROUPE) return mesure(Number(propres[0].valeurCentiemes), fiches);
  if (mode === "ratio") return mesure(null, fiches, { note: "Un ratio du Groupe se saisit au Groupe : il ne s'additionne pas." });
  const manquantes = cadre.codes.filter((societe) => !propres.some((s) => s.societe === societe));
  return mesure(
    propres.reduce((total, s) => total + Number(s.valeurCentiemes), 0),
    fiches,
    manquantes.length > 0 ? { note: `Somme partielle : manque ${manquantes.join(", ")}.` } : { note: "Somme des sociétés." },
  );
}

// -----------------------------------------------------------------------------
//  Le tableau
// -----------------------------------------------------------------------------

export type FiltresIndicateursMgt = { societe?: string | null; mois?: string | null };

export type TableauIndicateursMgt = {
  societe: string;
  societes: { valeur: string; libelle: string }[];
  mois: string;
  lignes: LigneIndicateurMgt[];
  /** Les chiffres du mois attendus et pas encore saisis (alerte). */
  saisiesManquantes: { societe: string; code: string; libelle: string }[];
  /** La date limite de saisie du mois affiché. */
  limiteSaisie: Date;
  /** Les chiffres du mois déjà saisis, par société (panneau de saisie). */
  saisies: { societe: string; code: string; valeurCentiemes: number; saisiePar: string | null; saisieLe: Date }[];
  peutRegler: boolean;
};

/** Les sociétés que l'on peut choisir : « Groupe », puis les siennes. */
async function societesChoisissables(perimetre: Perimetre) {
  const toutes = await db.societe.findMany({ where: { couvreLeGroupe: false }, orderBy: [{ ordre: "asc" }, { nom: "asc" }], select: { code: true, nom: true } });
  const siennes = perimetre.total || perimetre.societes === "TOUTES" ? toutes : toutes.filter((s) => (perimetre.societes as readonly string[]).includes(s.code));
  return siennes;
}

/**
 * Le tableau MGT-TAB-001 d'un mois et d'une société. `mois` par défaut : le
 * mois en cours. La valeur d'un indicateur se lit sur SA fenêtre (mois,
 * trimestre, année… arrêtée à la fin du mois choisi).
 */
export async function lireIndicateursMgt(
  filtres: FiltresIndicateursMgt,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<TableauIndicateursMgt>> {
  const refus = refusLectureIndicateursQualite(contexte);
  if (refus) return refus;
  const perimetre = await perimetreDe(contexte, { partages: false });
  const societes = await societesChoisissables(perimetre);
  if (societes.length === 0) return echecIntrouvable("Cette page n'existe pas.");
  const voitLeGroupe = perimetre.total || (!perimetre.total && perimetre.societes === "TOUTES");
  const choix = filtres.societe && societes.some((s) => s.code === filtres.societe) ? filtres.societe : voitLeGroupe ? PORTEE_GROUPE : societes[0].code;
  const moisCourant = moisDe(maintenant);
  const mois = moisValide(filtres.mois) && filtres.mois <= moisCourant ? filtres.mois : moisCourant;

  const cadre: Cadre = {
    contexte,
    perimetre,
    portee: choix as Portee,
    codes: choix === PORTEE_GROUPE ? societes.map((s) => s.code) : [choix],
    mois,
    maintenant,
    finance: new Map(),
    rh: null,
  };

  const reglages = await db.reglageIndicateurQualite.findMany({
    include: { pilote: { select: { prenom: true, nom: true, intitulePoste: true, habilitation: { select: { nom: true, nomAffiche: true } } } } },
  });
  const mesures = new Map<string, Mesure>();
  for (const indicateur of INDICATEURS_MGT) mesures.set(indicateur.code, await MESURES[indicateur.code](cadre));

  const lignes: LigneIndicateurMgt[] = INDICATEURS_MGT.map((indicateur) => {
    const reglage = reglages.find((r) => r.code === indicateur.code);
    const cible = reglage?.cibleCentiemes ?? null;
    const frequence = reglage?.frequence ?? "MENSUELLE";
    const m = mesures.get(indicateur.code)!;
    return {
      ...indicateur,
      cibleCentiemes: cible,
      cibleTexte: formaterCibleMgt(cible, indicateur.unite, indicateur.sens),
      frequence,
      frequenceLibelle: FREQUENCES_INDICATEUR.find((f) => f.valeur === frequence)?.libelle ?? frequence,
      piloteId: reglage?.piloteId ?? null,
      pilote: nom(reglage?.pilote),
      piloteRole: reglage?.pilote ? (reglage.pilote.intitulePoste ?? (reglage.pilote.habilitation
            ? // « Founder », jamais l'étoile ni le nom de gestion (passation 5.4.2).
              nomDHabilitationAffiche(reglage.pilote.habilitation)
            : null) ?? "Collaborateur") : null,
      commentaire: reglage?.commentaire ?? null,
      mesure: m,
      statut: statutIndicateur(m.valeur, cible, indicateur.sens),
    };
  });

  // MGT_OBJECTIFS : la part des AUTRES indicateurs mesurés et dotés d'une cible qui sont conformes.
  const juges = lignes.filter((l) => l.code !== "MGT_OBJECTIFS" && l.statut !== null);
  const conformes = juges.filter((l) => l.statut === "CONFORME");
  const objectifs = lignes.find((l) => l.code === "MGT_OBJECTIFS")!;
  objectifs.mesure = mesure(
    tauxEnCentiemes(conformes.length, juges.length),
    juges.map((l) => ({ libelle: `${l.code} — ${l.libelle}`, precision: l.statut === "CONFORME" ? "Conforme" : l.statut === "A_SURVEILLER" ? "À surveiller" : "Non conforme", date: null, lien: null })),
    { note: `${conformes.length} conforme(s) sur ${juges.length} indicateur(s) mesuré(s) avec une cible.` },
  );
  objectifs.statut = statutIndicateur(objectifs.mesure.valeur, objectifs.cibleCentiemes, objectifs.sens);

  // L'alerte : les chiffres du mois attendus et non saisis, pour le mois CLOS précédent et le mois affiché.
  const { delaiSaisieIndicateursJours } = await lireDelaisIndicateurs();
  const limiteSaisie = debutDuMois(mois);
  limiteSaisie.setMonth(limiteSaisie.getMonth() + 1);
  limiteSaisie.setDate(limiteSaisie.getDate() + delaiSaisieIndicateursJours);
  const saisies = await db.saisieIndicateurQualite.findMany({
    where: { mois, societe: { in: cadre.codes } },
    select: { code: true, societe: true, valeurCentiemes: true, saisieLe: true, saisiePar: { select: { prenom: true, nom: true } } },
  });
  const saisiesManquantes = cadre.codes.flatMap((societe) =>
    CODES_SAISIE_MENSUELLE.filter((code) => !saisies.some((s) => s.code === code && s.societe === societe)).map((code) => ({
      societe,
      code,
      libelle: indicateurMgt(code)!.libelle,
    })),
  );

  return reussite({
    societe: choix,
    societes: [...(voitLeGroupe ? [{ valeur: PORTEE_GROUPE as string, libelle: "Groupe" }] : []), ...societes.map((s) => ({ valeur: s.code, libelle: s.nom }))],
    mois,
    lignes,
    saisiesManquantes,
    limiteSaisie,
    saisies: saisies.map((x) => ({ societe: x.societe, code: x.code, valeurCentiemes: Number(x.valeurCentiemes), saisiePar: nom(x.saisiePar), saisieLe: x.saisieLe })),
    peutRegler: aLaPermission(contexte, "QUALITE_PILOTER") && !contexte.observateur,
  });
}

/**
 * Le mois CLOS précédent dont la saisie manque après le délai : l'alerte
 * de l'onglet Alertes et de la page. Calculé à l'affichage (règle 20).
 */
export async function lireSaisiesQualiteEnRetard(contexte: Contexte, maintenant = new Date()) {
  if (!aLaPermission(contexte, "QUALITE_PILOTER") || refusLectureIndicateursQualite(contexte)) return null;
  const { delaiSaisieIndicateursJours } = await lireDelaisIndicateurs();
  const precedent = debutDuMois(moisDe(maintenant));
  precedent.setMonth(precedent.getMonth() - 1);
  const mois = moisDe(precedent);
  const limite = debutDuMois(moisDe(maintenant));
  limite.setDate(limite.getDate() + delaiSaisieIndicateursJours);
  const societes = await db.societe.findMany({ where: { couvreLeGroupe: false }, select: { code: true } });
  const saisies = await db.saisieIndicateurQualite.findMany({ where: { mois }, select: { code: true, societe: true } });
  const manquantes = societes.flatMap((s) => CODES_SAISIE_MENSUELLE.filter((code) => !saisies.some((x) => x.code === code && x.societe === s.code)).map((code) => ({ societe: s.code, code })));
  return manquantes.length > 0 ? { mois, limite, enRetard: maintenant > limite, manquantes: manquantes.length } : null;
}
