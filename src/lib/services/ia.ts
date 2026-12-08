/**
 * =============================================================================
 *  Service — la porte unique vers un service d'IA
 * =============================================================================
 *  TOUT APPEL À UNE IA PASSE PAR ICI, et y laisse une trace. Ce n'est pas un
 *  journal de confort : la contrainte du lot 6 est qu'aucune donnée ne parte
 *  vers un service d'IA sans autorisation explicite, et une autorisation
 *  qu'on ne peut pas VÉRIFIER ne vaut rien. La table `appels_ia` permet de
 *  répondre « voilà tout ce qui est parti, quand, pour quelle fiche, et à la
 *  demande de qui ».
 *
 *  Elle enregistre aussi les REFUS — y compris celui de l'adaptateur « aucun »
 *  quand rien n'est autorisé. Savoir que quelqu'un a essayé fait partie de ce
 *  qu'on veut pouvoir dire.
 *
 *  AUCUN CONTENU N'EST ENREGISTRÉ : ni transcription, ni résumé. On consigne
 *  ce qui est parti, pas ce qu'il y avait dedans. Le volume est dit en jetons,
 *  ce qui suffit à suivre l'usage et le coût sans conserver une seconde copie
 *  des paroles de qui que ce soit.
 * =============================================================================
 */

import { db } from "@/lib/db";
import {
  serviceIa,
  typeIa,
  type ServiceIa,
} from "@/lib/ia/extraction";
import {
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { startOfMonth } from "date-fns";
import { coutEnMicrodollars, dollarsEnClair, etatDuPlafond, tarifDu, type EtatPlafond } from "@/lib/ia/tarifs";
import type { ConsommationIa } from "@/lib/ia/dossier";
import { dossierDepuisClaude, intituleDuDossier } from "@/lib/ia/dossier";
import { intercontratsDabord, ordreSur, type ProfilAReclasser } from "@/lib/ia/reclassement";
import { cvPourIa } from "@/lib/recherche-profils";
import {
  ajusterAuxLimites,
  besoinSansClient,
  fuitesDIdentite,
  pointsAVerifier,
  pseudonymiserCv,
  type Dossier,
} from "@/lib/dossier-competences";
import { trigramme } from "@/lib/documents-mission";
import { lireSourcesDuDossier } from "@/lib/services/dossier-competences";
import { lireCorrespondances, PROFILS_POUR_CLAUDE, SELECTION_TEXTES_LUS, STATUTS_TEXTES_LUS } from "@/lib/services/positionnements";
import { lireParametresPilotage } from "@/lib/services/reglages-pilotage";
import { aLaPermission } from "@/lib/services/droits";
import { formaterDate } from "@/lib/utils";
import { etatActivationClaude, LIBELLE_USAGE_CLAUDE, type UsageClaude } from "@/lib/services/activation-claude";

/** Vrai si un service d'IA est autorisé sur cette installation. */
export function iaAutorisee(): boolean {
  return typeIa() !== "aucun";
}


// -----------------------------------------------------------------------------
//  Lot 20 : le plafond du mois, et le coût de chaque appel
// -----------------------------------------------------------------------------

export type EtatConsommationIa = {
  /** Ce qui a été dépensé depuis le 1er du mois, en millionièmes de dollar. */
  consommeMicrodollars: number;
  plafondDollars: number;
  alerteDollars: number;
  etat: EtatPlafond;
};

/**
 * Où en est le mois : la SOMME des coûts consignés depuis le 1er, heure de
 * Paris (règle 36). Rien n'est stocké d'autre : le plafond se constate à
 * chaque appel, à la lecture (règle 20).
 */
export async function lireEtatPlafondIa(maintenant: Date = new Date()): Promise<EtatConsommationIa> {
  const [somme, parametres] = await Promise.all([
    db.appelIa.aggregate({ _sum: { coutMicrodollars: true }, where: { creeLe: { gte: startOfMonth(maintenant) } } }),
    lireParametresPilotage(),
  ]);
  const consommeMicrodollars = somme._sum.coutMicrodollars ?? 0;
  return {
    consommeMicrodollars,
    plafondDollars: parametres.plafondIaDollarsMois,
    alerteDollars: parametres.alerteIaDollarsMois,
    etat: etatDuPlafond(consommeMicrodollars, parametres.plafondIaDollarsMois, parametres.alerteIaDollarsMois),
  };
}

/**
 * L'état du mois pour un ÉCRAN : celui des appels à l'IA et Ma journée.
 * Réservé à qui lit le journal des appels — même règle que `listerAppelsIa`,
 * mais en LECTURE (`aLaPermission`) : Ma journée ne doit pas lever.
 */
export async function lireConsommationIa(contexte: Contexte, maintenant: Date = new Date()): Promise<EtatConsommationIa | null> {
  if (!aLaPermission(contexte, "GERER_UTILISATEURS")) return null;
  return lireEtatPlafondIa(maintenant);
}

/**
 * Pourquoi un appel ne part PAS, ou `null`. Le plafond vaut pour ce
 * qu'Anthropic FACTURE : l'adaptateur « aucun » refuse de lui-même, et un
 * faux service de test ne coûte rien. Un modèle sans tarif ne part pas,
 * sinon le plafond ne tiendrait plus.
 */
async function refusAvantAppel(outil: ServiceIa, maintenant: Date, usage: UsageClaude | null): Promise<string | null> {
  if (outil.fournisseur !== "anthropic") return null;
  // Lot 20 bis : poser la clé n'allume rien. Chaque usage attend sa bascule
  // (Administration › IA) ; un adaptateur Anthropic suppose déjà la clé, on
  // ne lit donc que la bascule.
  if (usage) {
    const { bascules } = await etatActivationClaude();
    const cle = { DOSSIER: "dossier", PROFILS: "profils" } as const;
    if (!bascules[cle[usage]]) {
      return `Claude n'est pas activé pour ${LIBELLE_USAGE_CLAUDE[usage]} : Administration › IA.`;
    }
  }
  if (!tarifDu(outil.modele)) {
    return `Le modèle « ${outil.modele} » n'a pas de tarif dans le CRM : sans lui, le plafond mensuel ne tiendrait plus. Ajoutez-le à src/lib/ia/tarifs.ts.`;
  }
  const etat = await lireEtatPlafondIa(maintenant);
  if (etat.etat === "ATTEINT") {
    return `Le plafond mensuel des appels à Claude (${etat.plafondDollars} $) est atteint : ${dollarsEnClair(etat.consommeMicrodollars)} depuis le 1er. Il se relève dans Réglages du pilotage.`;
  }
  return null;
}

type Trace = { sujet: string; objet: string | null; objetId: string | null };

/** La ligne de `appels_ia`, réussie ou non, avec son coût quand des jetons ont été facturés. */
async function consigner(
  trace: Trace,
  contexte: Contexte,
  outil: ServiceIa,
  depart: number,
  resultat: { succes: boolean; message?: string; consommation?: ConsommationIa | null } & Partial<ConsommationIa>,
) {
  const consommation: ConsommationIa | null = resultat.succes
    ? {
        jetonsEntree: resultat.jetonsEntree ?? 0,
        jetonsSortie: resultat.jetonsSortie ?? 0,
        jetonsLectureCache: resultat.jetonsLectureCache ?? null,
        jetonsEcritureCache: resultat.jetonsEcritureCache ?? null,
      }
    : (resultat.consommation ?? null);
  const coutMicrodollars = consommation ? coutEnMicrodollars(outil.modele, consommation) : null;
  await db.appelIa.create({
    data: {
      ...trace,
      demandeParId: contexte.utilisateurId,
      fournisseur: outil.fournisseur,
      modele: outil.modele,
      jetonsEntree: consommation?.jetonsEntree ?? null,
      jetonsSortie: consommation?.jetonsSortie ?? null,
      coutMicrodollars,
      dureeMs: Date.now() - depart,
      succes: resultat.succes,
      message: resultat.succes ? null : (resultat.message ?? null),
    },
  });
  // Lot « Recherche de profils par l'IA » : le coût de CET appel, pour l'écran.
  return { coutMicrodollars };
}

export type AppelIaListe = {
  id: string;
  sujet: string;
  objet: string | null;
  objetId: string | null;
  fournisseur: string;
  modele: string;
  jetonsEntree: number | null;
  jetonsSortie: number | null;
  coutMicrodollars: number | null;
  dureeMs: number | null;
  succes: boolean;
  message: string | null;
  creeLe: Date;
  demandePar: { prenom: string; nom: string } | null;
};

/**
 * Les derniers appels, pour l'écran d'administration.
 *
 * Réservé à l'administration : c'est une donnée d'exploitation, et surtout la
 * preuve de ce qui est sorti du CRM. Le droit est vérifié ICI, comme partout
 * ailleurs (règle 15), et non laissé à l'écran.
 */
export async function listerAppelsIa(
  contexte: Contexte,
  limite = 100,
): Promise<ResultatService<AppelIaListe[]>> {
  const refus = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refus) return refus;

  const appels = await db.appelIa.findMany({
    orderBy: { creeLe: "desc" },
    take: limite,
    select: {
      id: true,
      sujet: true,
      objet: true,
      objetId: true,
      fournisseur: true,
      modele: true,
      jetonsEntree: true,
      jetonsSortie: true,
      coutMicrodollars: true,
      dureeMs: true,
      succes: true,
      message: true,
      creeLe: true,
      demandePar: { select: { prenom: true, nom: true } },
    },
  });

  return reussite(appels);
}

// -----------------------------------------------------------------------------
//  Lot 20 : Claude rédige le dossier de compétences
// -----------------------------------------------------------------------------

export type DossierRedige = {
  dossier: Dossier;
  aVerifier: string[];
  pitch: string;
  intitule: string;
};

/** « décembre 2026 » : l'ancienneté se compte jusqu'à aujourd'hui. */
function moisEnClair(maintenant: Date): string {
  return maintenant.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

/**
 * Le dossier rédigé par Claude, selon le guide de Louis. RIEN N'EST ÉCRIT :
 * le résultat remplace le brouillon de l'écran de relecture, que le BM
 * corrige avant de générer (règle 24) — la génération repasse par
 * `genererDossierCompetences`, qui revérifie l'anonymat.
 *
 * CE QUI PART : le texte du CV PSEUDONYMISÉ (`pseudonymiserCv` : ni nom, ni
 * email, ni numéro, ni profil en ligne, ni adresse) et le besoin choisi SANS
 * le nom du client. Rien d'autre de la fiche. Rien n'est gardé : ni le CV
 * envoyé, ni la réponse — seule la ligne de `appels_ia`, sans contenu.
 *
 * UN ÉCHEC N'EST PAS UNE PANNE : refus, plafond, délai dépassé, réponse
 * illisible — l'écran garde la lecture par les règles et dit pourquoi.
 */
export async function redigerDossierParIa(
  entree: unknown,
  contexte: Contexte,
  service?: ServiceIa,
  maintenant: Date = new Date(),
): Promise<ResultatService<DossierRedige>> {
  if (!(await etatActivationClaude()).dossier) {
    return echecEtat("Claude n'est pas activé pour le dossier de compétences : Administration › IA.");
  }
  if (!contexte.utilisateurId) return echecDroit("Déclarez qui vous êtes avant de faire appel à Claude.");

  const sources = await lireSourcesDuDossier(entree, contexte);
  if (!sources.succes) return sources;
  const { candidat, besoin, texteBesoin, texteCv } = sources.donnees;
  const code = trigramme(candidat.prenom, candidat.nom);

  const outil = service ?? (await serviceIa());
  const depart = Date.now();
  const trace = { sujet: "Rédaction d'un dossier de compétences", objet: "CANDIDAT", objetId: candidat.id };
  const refus = await refusAvantAppel(outil, maintenant, "DOSSIER");
  const resultat = refus
    ? { succes: false as const, message: refus }
    : outil.redigerDossier
      ? await outil.redigerDossier({
          cv: pseudonymiserCv(texteCv, candidat, code),
          besoin: texteBesoin && besoin ? besoinSansClient(texteBesoin, besoin.compte.nom) : null,
          trigramme: code,
          aujourdHui: moisEnClair(maintenant),
        })
      : { succes: false as const, message: "Ce service d'IA ne sait pas rédiger un dossier." };
  await consigner(trace, contexte, outil, depart, resultat);
  if (!resultat.succes) return echec(resultat.message);

  const ia = resultat.dossier;
  const brut = dossierDepuisClaude(ia, code);
  // Ce que Claude rend passe TOUJOURS la génération (correctif du 08/12/2026),
  // éditeur compris : ramené aux limites et à une ligne par champ, chaque
  // coupe dite. `tests/dossier-claude-valide.test.ts` le prouve sur des
  // milliers de sorties tirées au hasard.
  const { dossier, coupes } = ajusterAuxLimites(brut);
  const pitch = ia.pitch.trim();
  const fuites = fuitesDIdentite(dossier, candidat);
  const fuitePitch = fuitesDIdentite({ ...dossier, poste: pitch, anneesExperience: null, competences: [], langues: [], formations: [], experiences: [] }, candidat);
  return reussite({
    dossier,
    pitch,
    intitule: intituleDuDossier(besoin?.titre ?? null, ia.intitule, dossier.poste),
    aVerifier: [
      ...fuites.map((ou) => `Le nom ou les coordonnées du candidat apparaissent dans ${ou} : à retirer, sinon le dossier est refusé.`),
      ...(fuitePitch.length > 0 ? ["Le nom ou les coordonnées du candidat apparaissent dans le texte de présentation : à retirer avant de l'envoyer."] : []),
      ...ia.langues.filter((l) => l.niveauEstime && l.niveau).map((l) => `${l.langue} : niveau « ${l.niveau} » estimé par Claude, le CV ne le précise pas.`),
      ...pointsAVerifier(dossier),
      ...ia.remarques.map((r) => r.trim()).filter(Boolean),
      ...coupes,
    ],
  });
}

// -----------------------------------------------------------------------------
//  Lot 20 : Claude reclasse les profils d'un besoin
// -----------------------------------------------------------------------------

export type ProfilReclasse = { candidatId: string; raison: string | null; manque: string | null };

/**
 * L'ordre de Claude sur la présélection (`lireCorrespondances` : les règles
 * lisent toute la base, CV complets compris ; quarante profils, les
 * intercontrats d'abord). CLAUDE LIT LES VINGT PREMIERS (`PROFILS_POUR_CLAUDE`)
 * avec leur CV complet, les ordonne et dit pour chacun ce qui le place et ce
 * qui lui manque ; les suivants restent à la suite, dans l'ordre du calcul
 * (décisions de Louis du 08/12/2026). RIEN N'EST ÉCRIT NI GARDÉ :
 * l'écran montre l'ordre tant qu'il est ouvert, le calcul reste celui de la
 * carte, de Ma journée et de l'API.
 *
 * CE QUI PART : le besoin sans le nom du client, et pour chaque profil un
 * NUMÉRO, son titre, sa séniorité, ses compétences, son ancienneté, sa
 * disponibilité et les raisons du calcul, et son CV complet (pseudonymisé,
 * sans montant — `cvPourIa`). Jamais un nom ni une rémunération.
 *
 * LES COMMENTAIRES NE PARTENT PAS (décision de Louis du 08/12/2026) : notes,
 * comptes rendus et échanges citent des personnes et des entreprises qu'aucun
 * remplacement ne retrouve à coup sûr — personne n'écrit « M. » ou « Mme ».
 * Ils restent lus par les RÈGLES (`lireCorrespondances`), dans le CRM : seul
 * leur effet sur la présélection, et la raison « dont N lues dans le CV ou les
 * commentaires », arrive jusqu'ici.
 *
 * LES INTERCONTRATS RESTENT EN TÊTE, quoi que Claude réponde
 * (`intercontratsDabord`). Le coût de l'appel revient avec l'ordre.
 */
export async function reclasserProfilsParIa(
  besoinId: string,
  contexte: Contexte,
  service?: ServiceIa,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ profils: ProfilReclasse[]; cout: string | null }>> {
  const eteinte = refusFonctionEteinte("CORRESPONDANCE_BESOIN");
  if (eteinte) return eteinte;
  if (!(await etatActivationClaude()).profils) {
    return echecEtat("Claude n'est pas activé pour la détection des profils : Administration › IA.");
  }
  if (!contexte.utilisateurId) return echecDroit("Déclarez qui vous êtes avant de faire appel à Claude.");

  // Les droits sont ceux de la carte : un besoin qu'on ne voit pas est introuvable.
  const correspondances = await lireCorrespondances(besoinId, contexte, maintenant);
  if (!correspondances.succes) return correspondances;
  const tous = correspondances.donnees.profils;
  const profils = tous.slice(0, PROFILS_POUR_CLAUDE);
  const suivants = tous.slice(PROFILS_POUR_CLAUDE);
  if (profils.length < 2) return echec("Il faut au moins deux profils pour les reclasser.");

  const [besoin, fiches] = await Promise.all([
    db.besoin.findUnique({
      where: { id: besoinId },
      select: { titre: true, description: true, competences: true, seniorite: true, compte: { select: { nom: true } } },
    }),
    db.candidat.findMany({
      where: { id: { in: profils.map((p) => p.candidat.id) } },
      // Le CV seulement : les commentaires ne sont pas même lus ici.
      select: { id: true, prenom: true, nom: true, statut: true, competences: true, anneesExperience: true, documents: SELECTION_TEXTES_LUS.documents },
      orderBy: { id: "asc" },
    }),
  ]);
  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");
  const parId = new Map(fiches.map((f) => [f.id, f]));

  const aReclasser: ProfilAReclasser[] = profils.map((p, index) => {
    const fiche = parId.get(p.candidat.id);
    const intercontrat = p.intercontrat !== null;
    // Le CV : toute la base lue par les règles (en process, en veille, intercontrat).
    const lit = fiche && (intercontrat || (STATUTS_TEXTES_LUS as readonly string[]).includes(fiche.statut));
    const code = fiche ? trigramme(fiche.prenom, fiche.nom) : "";
    return {
      numero: index + 1,
      titre: p.candidat.titre,
      seniorite: p.candidat.seniorite,
      competences: fiche?.competences ?? null,
      anneesExperience: fiche?.anneesExperience ?? null,
      disponibilite:
        p.candidat.disponibleLe && p.candidat.disponibleLe > maintenant ? `à partir du ${formaterDate(p.candidat.disponibleLe)}` : "disponible",
      intercontrat,
      raisons: p.raisons,
      cv: lit && fiche ? cvPourIa(fiche.documents[0]?.texteCv ?? null, fiche, code) : null,
    };
  });
  const texteBesoin = besoinSansClient(
    [besoin.titre, besoin.seniorite ? `Séniorité : ${besoin.seniorite}` : "", besoin.description ?? "", besoin.competences ? `Compétences : ${besoin.competences}` : ""]
      .filter(Boolean)
      .join("\n"),
    besoin.compte.nom,
  );

  const outil = service ?? (await serviceIa());
  const depart = Date.now();
  const trace = { sujet: "Reclassement des profils d'un besoin", objet: "BESOIN", objetId: besoinId };
  const refus = await refusAvantAppel(outil, maintenant, "PROFILS");
  const resultat = refus
    ? { succes: false as const, message: refus }
    : outil.reclasserProfils
      ? await outil.reclasserProfils({ besoin: texteBesoin, profils: aReclasser })
      : { succes: false as const, message: "Ce service d'IA ne sait pas reclasser des profils." };
  const { coutMicrodollars } = await consigner(trace, contexte, outil, depart, resultat);
  if (!resultat.succes) return echec(resultat.message);

  // Les vingt de Claude, puis les suivants dans l'ordre du calcul ; les
  // intercontrats d'abord, sur la liste entière.
  const lus = ordreSur(aReclasser.map((p) => p.numero), resultat.reclassement).map(({ numero, raison, manque }) => ({
    suggestion: profils[numero - 1],
    raison,
    manque,
  }));
  const ensemble = [...lus, ...suivants.map((suggestion) => ({ suggestion, raison: null, manque: null }))].map((p, numero) => ({ ...p, numero }));
  const ordre = intercontratsDabord(ensemble, (numero) => ensemble[numero].suggestion.intercontrat !== null);
  return reussite({
    profils: ordre.map(({ suggestion, raison, manque }) => ({ candidatId: suggestion.candidat.id, raison, manque })),
    cout: coutMicrodollars === null ? null : dollarsEnClair(coutMicrodollars),
  });
}
