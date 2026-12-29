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
import { ordreSur, type ProfilAReclasser } from "@/lib/ia/reclassement";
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
import { garderDossierRedige, lireDossierRedigeGarde, lireSourcesDuDossier } from "@/lib/services/dossier-competences";
import { lireCorrespondances, PROFILS_POUR_CLAUDE, SELECTION_TEXTES_LUS, STATUTS_TEXTES_LUS, type Suggestion } from "@/lib/services/positionnements";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { lireParametresPilotage } from "@/lib/services/reglages-pilotage";
import { aLaPermission } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { LIMITES_REDACTION } from "@/lib/ia/documents";
import type { RedactionDuBesoin } from "@/lib/documents-mission";
import { garderRedactionDeClaude, lireRedactionDuBesoin, marchandageDansRedaction } from "@/lib/services/redaction-documents";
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
    const cle = { DOSSIER: "dossier", PROFILS: "profils", DOCUMENTS: "documents" } as const;
    if (!bascules[cle[usage]]) {
      return `Claude n'est pas activé pour ${LIBELLE_USAGE_CLAUDE[usage]} : Administration › IA.`;
    }
  }
  if (!tarifDu(outil.modele)) {
    return `Le modèle « ${outil.modele} » n'a pas de tarif dans le CRM : sans lui, le plafond mensuel ne tiendrait plus. Ajoutez-le à src/lib/ia/tarifs.ts.`;
  }
  const etat = await lireEtatPlafondIa(maintenant);
  if (etat.etat === "ATTEINT") {
    return `Le plafond mensuel des appels à Claude (${etat.plafondDollars} $) est atteint : ${dollarsEnClair(etat.consommeMicrodollars)} depuis le 1er. Il se relève dans Réglages généraux.`;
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
  const { candidat, besoin, texteBesoin, texteCv, cvDocumentId } = sources.donnees;
  const code = trigramme(candidat.prenom, candidat.nom);

  // CLAUDE N'EST APPELÉ QU'UNE FOIS par CV et par besoin (lot I, décision de
  // Louis du 08/12/2026) : la rédaction gardée revient telle quelle, sans
  // appel ni coût. Un nouveau CV déposé est un autre CV : Claude relit.
  const garde = await lireDossierRedigeGarde(candidat, cvDocumentId, besoin?.id ?? null);
  if (garde) return reussite({ dossier: garde.dossier, pitch: garde.pitch, intitule: garde.intitule, aVerifier: garde.aVerifier });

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
  const redige: DossierRedige = {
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
  };
  // Gardée sous trigramme, telle que l'écran la reçoit (`dossiers_competences_ia`).
  await garderDossierRedige({ candidatId: candidat.id, cvDocumentId, besoinId: besoin?.id ?? null, redige, creeParId: contexte.utilisateurId });
  return reussite(redige);
}

// -----------------------------------------------------------------------------
//  Lot 20 : Claude reclasse les profils d'un besoin
// -----------------------------------------------------------------------------

export type ProfilReclasse = { candidatId: string; raison: string | null; manque: string | null };

/**
 * L'ÉTAT DU BESOIN QUE CLAUDE A LU (lot I) : ses compétences, sa description
 * et sa séniorité, normalisées. Une recherche vaut tant que cette empreinte
 * ne change pas ; le titre, le TJM ou les dates n'y entrent pas — Claude ne
 * classe pas sur eux.
 */
export function empreinteDuBesoin(besoin: { competences: string | null; description: string | null; seniorite: string | null }): string {
  const propre = (texte: string | null) => (texte ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
  return createHash("sha256")
    .update([propre(besoin.competences), propre(besoin.description), propre(besoin.seniorite)].join("\u0000"))
    .digest("hex");
}

/**
 * LA RECHERCHE DE PROFILS PAR CLAUDE, UNE FOIS PAR BESOIN (décisions de Louis
 * du 08/12/2026). Les règles présélectionnent dans toute la base, CV complets
 * compris (`lireCorrespondances`) ; CLAUDE LIT LES VINGT PREMIERS
 * (`PROFILS_POUR_CLAUDE`) avec leur CV complet — complétés, quand les règles
 * en trouvent moins, par les profils éligibles les plus récents de la base
 * (lot I : le bouton existe même à zéro profil, Claude cherche alors ce que
 * les règles n'ont pas su lire). Il les ordonne et dit pour chacun ce qui le
 * place et ce qui lui manque.
 *
 * LE RÉSULTAT EST GARDÉ (`recherches_profils_ia`), pour tous et avec sa date,
 * et une seconde recherche est REFUSÉE tant que les compétences, la
 * description et la séniorité du besoin n'ont pas changé (`empreinteDuBesoin`,
 * index unique besoin × empreinte : deux clics simultanés n'en paient qu'un).
 * C'est un modèle technique, comme `appels_ia` : ni archivé ni journalisé.
 *
 * CE QUI PART : le besoin sans le nom du client, et pour chaque profil un
 * NUMÉRO, son titre, sa séniorité, ses compétences, son ancienneté, sa
 * disponibilité et les raisons du calcul, et son CV complet (pseudonymisé,
 * sans montant — `cvPourIa`). Jamais un nom ni une rémunération.
 *
 * LES COMMENTAIRES NE PARTENT PAS (décision de Louis du 08/12/2026) : notes,
 * comptes rendus et échanges citent des personnes et des entreprises qu'aucun
 * remplacement ne retrouve à coup sûr. Ils restent lus par les RÈGLES.
 *
 * LES INTERCONTRATS RESTENT EN TÊTE, quoi que Claude réponde : c'est
 * l'affichage qui les y met (`lireProfilsDuBesoin`).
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
  const correspondances = await lireCorrespondances(besoinId, contexte, maintenant, {
    horsRegles: { complement: PROFILS_POUR_CLAUDE },
  });
  if (!correspondances.succes) return correspondances;

  const besoin = await db.besoin.findUnique({
    where: { id: besoinId },
    select: { titre: true, description: true, competences: true, seniorite: true, compte: { select: { nom: true } } },
  });
  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");
  const empreinte = empreinteDuBesoin(besoin);
  const deja = await db.rechercheProfilsIa.findUnique({ where: { besoinId_empreinte: { besoinId, empreinte } }, select: { faiteLe: true } });
  if (deja) {
    return echecEtat(
      `Claude a déjà cherché pour ce besoin le ${formaterDate(deja.faiteLe)} : son résultat est affiché. Il cherchera de nouveau si les compétences, la description ou la séniorité changent.`,
    );
  }

  const profils = [...correspondances.donnees.profils, ...correspondances.donnees.horsRegles].slice(0, PROFILS_POUR_CLAUDE);
  if (profils.length === 0) return echecEtat("Aucun candidat de la base ne peut être proposé pour ce besoin : rien à lire pour Claude.");

  const fiches = await db.candidat.findMany({
    where: { id: { in: profils.map((p) => p.candidat.id) } },
    // Le CV seulement : les commentaires ne sont pas même lus ici.
    select: { id: true, prenom: true, nom: true, statut: true, competences: true, anneesExperience: true, documents: SELECTION_TEXTES_LUS.documents },
    orderBy: { id: "asc" },
  });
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
      // 29/12/2026 : une date dérivée d'un délai se dit « vers le » ; sans
      // disponibilité renseignée, on le dit plutôt que d'annoncer « disponible ».
      disponibilite: intercontrat
        ? "disponible"
        : !p.candidat.disponibleLe
          ? "non renseignée"
          : p.candidat.disponibleLe > maintenant
            ? `${p.candidat.disponibiliteApproximative ? "vers le" : "à partir du"} ${formaterDate(p.candidat.disponibleLe)}`
            : "disponible",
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

  const lus = ordreSur(aReclasser.map((p) => p.numero), resultat.reclassement).map(({ numero, raison, manque }) => ({
    candidatId: profils[numero - 1].candidat.id,
    raison,
    manque,
  }));
  try {
    await db.rechercheProfilsIa.create({
      data: {
        besoinId,
        empreinte,
        faiteParId: contexte.utilisateurId,
        coutMicrodollars,
        faiteLe: maintenant,
        lignes: { create: lus.map((ligne, rang) => ({ candidatId: ligne.candidatId, rang: rang + 1, raison: ligne.raison, manque: ligne.manque })) },
      },
    });
  } catch (erreur) {
    // Deux clics simultanés : la première recherche gardée fait foi.
    if (!(erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === "P2002")) throw erreur;
  }
  return reussite({ profils: lus, cout: coutMicrodollars === null ? null : dollarsEnClair(coutMicrodollars) });
}

export type ProfilDuBesoin = Suggestion & { avis: { raison: string | null; manque: string | null } | null };

export type ProfilsDuBesoin = {
  total: number;
  profils: ProfilDuBesoin[];
  /** La recherche de Claude gardée pour ce besoin, la plus récente. */
  recherche: { faiteLe: Date; faitePar: string | null; cout: string | null; aJour: boolean } | null;
};

/**
 * CE QUE LA FICHE BESOIN AFFICHE (lot I) : les profils du calcul, avec la
 * dernière recherche de Claude par-dessus, pour tout le monde. Dans l'ordre :
 * les intercontrats (priorité absolue), puis ceux que Claude a classés, dans
 * son ordre, puis ceux des règles qu'il n'a pas vus — les candidats arrivés
 * depuis sa recherche comme les suivants. Un candidat devenu inéligible
 * (positionné, opposé, parti en mission, anonymisé) disparaît, comme du
 * calcul : la recherche gardée n'ouvre aucune fiche de plus.
 */
export async function lireProfilsDuBesoin(
  besoinId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ProfilsDuBesoin>> {
  const recherche = await db.rechercheProfilsIa.findFirst({
    where: { besoinId },
    orderBy: { faiteLe: "desc" },
    select: {
      faiteLe: true,
      empreinte: true,
      coutMicrodollars: true,
      faitePar: { select: { prenom: true, nom: true } },
      lignes: { orderBy: { rang: "asc" }, select: { candidatId: true, raison: true, manque: true } },
    },
  });
  const correspondances = await lireCorrespondances(besoinId, contexte, maintenant, {
    horsRegles: recherche ? { ids: recherche.lignes.map((ligne) => ligne.candidatId) } : undefined,
  });
  if (!correspondances.succes) return correspondances;
  const { total, profils, horsRegles } = correspondances.donnees;
  if (!recherche) return reussite({ total, profils: profils.map((p) => ({ ...p, avis: null })), recherche: null });

  const besoin = await db.besoin.findUnique({ where: { id: besoinId }, select: { competences: true, description: true, seniorite: true } });
  const parId = new Map([...profils, ...horsRegles].map((p) => [p.candidat.id, p]));
  const avis = new Map(recherche.lignes.map((ligne) => [ligne.candidatId, { raison: ligne.raison, manque: ligne.manque }]));
  const classesParClaude = recherche.lignes.flatMap((ligne) => (parId.has(ligne.candidatId) ? [parId.get(ligne.candidatId)!] : []));
  const ordre = [...classesParClaude, ...profils.filter((p) => !avis.has(p.candidat.id))];
  const avecAvis = ordre.map((p) => ({ ...p, avis: avis.get(p.candidat.id) ?? null }));
  return reussite({
    total: Math.max(total, avecAvis.length),
    profils: [...avecAvis.filter((p) => p.intercontrat), ...avecAvis.filter((p) => !p.intercontrat)],
    recherche: {
      faiteLe: recherche.faiteLe,
      faitePar: recherche.faitePar ? `${recherche.faitePar.prenom} ${recherche.faitePar.nom}` : null,
      cout: recherche.coutMicrodollars === null ? null : dollarsEnClair(recherche.coutMicrodollars),
      aJour: besoin ? empreinteDuBesoin(besoin) === recherche.empreinte : false,
    },
  });
}

// -----------------------------------------------------------------------------
//  09/12/2026 : Claude rédige les passages libres d'une PTF et d'un ordre de mission
// -----------------------------------------------------------------------------

/**
 * UNE FOIS PAR BESOIN (décision de Louis du 09/12/2026, même mécanisme que le
 * dossier de compétences) : la rédaction gardée revient sans appel ; sinon
 * Claude lit le besoin SANS le nom du client (`besoinSansClient`) et rédige le
 * contexte, les objectifs, la méthodologie (facultative) et l'objet de la
 * mission. Jamais un contrat, un montant, une date ni un nom.
 *
 * UNE FORMULATION INTERDITE FAIT REFUSER LA RÉPONSE (`src/lib/marchandage.ts`) :
 * rien n'est gardé, le coût de l'appel est compté, l'écran dit pourquoi.
 */
export async function redigerDocumentsParIa(
  besoinId: string,
  contexte: Contexte,
  service?: ServiceIa,
  maintenant: Date = new Date(),
): Promise<ResultatService<RedactionDuBesoin & { dejaRedige: boolean }>> {
  if (!(await etatActivationClaude()).documents) {
    return echecEtat("Claude n'est pas activé pour la PTF et l'ordre de mission : Administration › IA.");
  }
  if (!contexte.utilisateurId) return echecDroit("Déclarez qui vous êtes avant de faire appel à Claude.");
  const besoin = await db.besoin.findUnique({
    where: { id: besoinId },
    select: {
      id: true,
      proprietaireId: true,
      entite: true,
      compteId: true,
      archiveLe: true,
      supprimeLe: true,
      titre: true,
      description: true,
      competences: true,
      seniorite: true,
      dureeMois: true,
      lieu: true,
      compte: { select: { nom: true } },
    },
  });
  if (!besoin || besoin.supprimeLe) return echecIntrouvable("Ce besoin n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", besoin);
  if (refus) return refus;
  if (besoin.archiveLe) return echecEtat("Ce besoin est archivé : restaurez-le d'abord.");

  const garde = await lireRedactionDuBesoin(besoin.id);
  if (garde) return reussite({ ...garde, dejaRedige: true });

  const texteBesoin = [
    `Intitulé : ${besoin.titre}`,
    besoin.description ? `Description :\n${besoin.description}` : null,
    besoin.competences ? `Compétences : ${besoin.competences}` : null,
    besoin.seniorite ? `Séniorité : ${besoin.seniorite}` : null,
    besoin.dureeMois ? `Durée : ${besoin.dureeMois} mois` : null,
    besoin.lieu ? `Lieu : ${besoin.lieu}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const outil = service ?? (await serviceIa());
  const depart = Date.now();
  const trace = { sujet: "Rédaction de la PTF et de l'ordre de mission", objet: "BESOIN", objetId: besoin.id };
  const refusAppel = await refusAvantAppel(outil, maintenant, "DOCUMENTS");
  const resultat = refusAppel
    ? { succes: false as const, message: refusAppel }
    : outil.redigerDocuments
      ? await outil.redigerDocuments({ besoin: besoinSansClient(texteBesoin, besoin.compte.nom) })
      : { succes: false as const, message: "Ce service d'IA ne sait pas rédiger une PTF." };
  await consigner(trace, contexte, outil, depart, resultat);
  if (!resultat.succes) return echec(resultat.message);

  const couper = (texte: string, max: number) => texte.trim().slice(0, max);
  const redaction: RedactionDuBesoin = {
    contexte: couper(resultat.documents.contexte, LIMITES_REDACTION.contexte),
    objectifs: couper(resultat.documents.objectifs, LIMITES_REDACTION.objectifs),
    methodologie: resultat.documents.methodologie?.trim() ? couper(resultat.documents.methodologie, LIMITES_REDACTION.methodologie) : null,
    objetMission: couper(resultat.documents.objetMission, LIMITES_REDACTION.objetMission),
  };
  if (!redaction.contexte || !redaction.objectifs || !redaction.objetMission) {
    return echec("Claude n'a pas rédigé tous les passages : rien n'est gardé.");
  }
  const interdites = marchandageDansRedaction(redaction);
  if (interdites.length > 0) {
    return echec(`Claude a employé une formulation interdite (délit de marchandage) — ${interdites.join(" ; ")}. Rien n'est gardé : rédigez à la main, ou réessayez.`);
  }
  await garderRedactionDeClaude(besoin.id, redaction, contexte);
  return reussite({ ...redaction, dejaRedige: false });
}
