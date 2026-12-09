/**
 * =============================================================================
 *  Les contrats, la vigilance, le contrat client — fonctions PURES (lot 11b)
 * =============================================================================
 *  Plan, étape 2 (docs/PLAN-BIBLIOTHEQUE-DOCUMENTAIRE.md). Rien ici ne lit la
 *  base ni l'horloge : le service (`services/contrats.ts`) lit, ce fichier
 *  décide. Trois sujets :
 *
 *    1. QUEL MODÈLE pour quelle étape et quelles conditions (`proposerModeles`) :
 *       aucun → on le dit ; un → on le propose ; plusieurs → on demande.
 *    2. LES CHAMPS d'un contrat, par fiche source (`CHAMPS_CONTRAT`), et leurs
 *       valeurs (`valeurs…`). Une donnée absente s'imprime « [à compléter] » ;
 *       naissance et sécurité sociale le sont TOUJOURS (décision D3).
 *    3. LES ÉCHÉANCES, calculées à l'affichage (règle 20) : pièces de
 *       vigilance d'un sous-traitant (L8222-1, D8222-5), contrat client.
 *
 *  Les montants : un TJM en EUROS entiers (règle 21), un salaire en CENTIMES
 *  (règle 27), le seuil de vigilance en centimes.
 * =============================================================================
 */

import { cleJour } from "@/lib/periodes";
import { dateDocument } from "@/lib/documents-mission";
import { qualiteDansUnePhrase } from "@/lib/signataires";
import { CONTRATS_TRAVAIL, STATUTS_CADRE, TYPES_CONTRAT, lireReferentiel, remunerationDe, type EtapeModele } from "@/lib/referentiels";

// -----------------------------------------------------------------------------
//  1. Le bon modèle
// -----------------------------------------------------------------------------

/** La fiche qui REMPLIT un modèle de cette étape. */
export type SourceContrat = "CANDIDAT" | "MISSION" | "COLLABORATEUR";

/** Où chaque étape se génère, et le type du document produit. */
export const GENERATION_PAR_ETAPE: Record<EtapeModele, { sources: readonly SourceContrat[]; typeDocument: string }> = {
  PROPAL: { sources: ["CANDIDAT"], typeDocument: "PROMESSE_EMBAUCHE" },
  RH_PLUS: { sources: ["CANDIDAT"], typeDocument: "CONTRAT" },
  // Le contrat de sous-traitance EST le contrat du freelance ou du porté :
  // signé, il compte comme le CONTRAT exigé au RH+ et au D+.
  D_PLUS: { sources: ["MISSION"], typeDocument: "CONTRAT" },
  FIN_PERIODE_ESSAI: { sources: ["CANDIDAT"], typeDocument: "PERIODE_ESSAI" },
  RENOUVELLEMENT: { sources: ["MISSION"], typeDocument: "AVENANT" },
  VARIABLE: { sources: ["COLLABORATEUR"], typeDocument: "ANNEXE_VARIABLE" },
  PRET_MATERIEL: { sources: ["CANDIDAT", "COLLABORATEUR"], typeDocument: "MATERIEL" },
  RESTITUTION_MATERIEL: { sources: ["CANDIDAT", "COLLABORATEUR"], typeDocument: "MATERIEL" },
};

export function etapesDeLaSource(source: SourceContrat): EtapeModele[] {
  return (Object.keys(GENERATION_PAR_ETAPE) as EtapeModele[]).filter((etape) => GENERATION_PAR_ETAPE[etape].sources.includes(source));
}

/** Ce qu'un modèle exige ; `null` = peu importe. */
export type ConditionsModele = {
  conditionStatut: string | null;
  conditionCadre: string | null;
  conditionContrat: string | null;
};

/** Ce que la fiche dit d'elle : `null` = pas encore renseigné. */
export type FaitsDeLaFiche = { statut: string | null; cadre: string | null; contrat: string | null };

const LIBELLES_CONDITION = { statut: "le statut (salarié, freelance, portage)", cadre: "cadre ou non cadre", contrat: "CDI ou CDD" } as const;

export type Proposition<M> = {
  /** Les modèles qui conviennent : zéro, un, ou plusieurs (l'écran demande lequel). */
  retenus: M[];
  /** Les données de la fiche qu'il faudrait renseigner pour départager ou trouver un modèle. */
  aRenseigner: string[];
};

/**
 * LE BON MODÈLE : ceux de l'étape dont chaque condition est « peu importe » ou
 * égale au fait de la fiche. Une condition posée sur un fait INCONNU écarte le
 * modèle — on ne devine pas qu'un candidat est cadre —, et ce fait est NOMMÉ.
 */
export function proposerModeles<M extends ConditionsModele & { etape: string | null }>(
  modeles: readonly M[],
  etape: EtapeModele,
  faits: FaitsDeLaFiche,
): Proposition<M> {
  const aRenseigner = new Set<string>();
  const retenus = modeles.filter((modele) => {
    if (modele.etape !== etape) return false;
    const paires: [keyof typeof LIBELLES_CONDITION, string | null, string | null][] = [
      ["statut", modele.conditionStatut, faits.statut],
      ["cadre", modele.conditionCadre, faits.cadre],
      ["contrat", modele.conditionContrat, faits.contrat],
    ];
    let convient = true;
    for (const [cle, exige, fait] of paires) {
      if (!exige) continue;
      if (!fait) {
        aRenseigner.add(LIBELLES_CONDITION[cle]);
        convient = false;
      } else if (exige !== fait) convient = false;
    }
    return convient;
  });
  return { retenus, aRenseigner: [...aRenseigner] };
}

/**
 * QUEL DOCUMENT POUR QUI (décisions de Louis du 09/12/2026) : une étape que
 * le CRM ne génère PAS pour cette fiche, et pourquoi — `null` sinon.
 *    · le contrat de travail d'un salarié en CDI se génère dans PAYFIT : le
 *      CRM rappelle seulement de déposer le contrat signé ;
 *    · le contrat de sous-traitance ne concerne qu'un freelance ou un porté
 *      (payés au TJM, règle 35) — jamais un salarié.
 * Un statut encore inconnu n'écarte rien : la fiche dit quoi renseigner.
 */
export function etapeHorsCrm(etape: EtapeModele, faits: FaitsDeLaFiche): string | null {
  const remuneration = remunerationDe(faits.statut);
  if (etape === "RH_PLUS" && remuneration === "SALAIRE" && faits.contrat === "CDI") {
    return "Le contrat de travail en CDI se génère dans Payfit : déposez ici le contrat signé.";
  }
  if (etape === "D_PLUS" && faits.statut && remuneration !== "TJM") {
    return "Le contrat de sous-traitance ne concerne qu'un freelance ou un porté.";
  }
  return null;
}

/** Ce que génère chaque étape, pour dire QUEL modèle manque. */
/** « de contrat », mais « d'avenant » : l'élision devant une voyelle ou un h muet. */
function deOuD(mot: string): string {
  return /^[aeiouyhâàéèêëîïôûü]/i.test(mot) ? "d'" : "de ";
}

const DOCUMENT_DE_L_ETAPE: Record<EtapeModele, string> = {
  PROPAL: "promesse d'embauche",
  RH_PLUS: "contrat",
  D_PLUS: "contrat de sous-traitance",
  FIN_PERIODE_ESSAI: "courrier de fin de période d'essai",
  RENOUVELLEMENT: "avenant de renouvellement",
  VARIABLE: "annexe variable",
  PRET_MATERIEL: "bon de prêt de matériel",
  RESTITUTION_MATERIEL: "bon de restitution de matériel",
};

/**
 * AUCUN MODÈLE NE CONVIENT : le dire avec les FAITS de la fiche (recette du
 * 04/12/2026) — « Aucun modèle de contrat CDI cadre déposé » —, et les
 * conditions à poser au dépôt. Un fait inconnu n'est pas inventé : il manque
 * à la description, et `proposerModeles` le nomme à renseigner.
 */
/**
 * Les conditions qui DISTINGUENT deux modèles d'une étape : une promesse ou
 * un contrat de travail change avec le CDI, le CDD et le statut cadre ; un
 * courrier de fin d'essai seulement avec le statut ; un bon de matériel ou un
 * avenant, avec rien. Conseiller plus serait écarter le modèle à tort.
 */
const CONDITIONS_UTILES: Record<EtapeModele, readonly (keyof FaitsDeLaFiche)[]> = {
  PROPAL: ["statut", "contrat", "cadre"],
  RH_PLUS: ["statut", "contrat", "cadre"],
  D_PLUS: ["statut"],
  FIN_PERIODE_ESSAI: ["statut"],
  RENOUVELLEMENT: [],
  VARIABLE: [],
  PRET_MATERIEL: [],
  RESTITUTION_MATERIEL: [],
};

export function decrireModeleManquant(etape: EtapeModele, faits: FaitsDeLaFiche): { constat: string; conditions: string[] } {
  const utile = (cle: keyof FaitsDeLaFiche) => (CONDITIONS_UTILES[etape].includes(cle) ? faits[cle] : null);
  const statut = utile("statut") ? lireReferentiel(TYPES_CONTRAT, faits.statut!).libelle : null;
  const contrat = utile("contrat") ? lireReferentiel(CONTRATS_TRAVAIL, faits.contrat!).libelle : null;
  const cadre = utile("cadre") ? lireReferentiel(STATUTS_CADRE, faits.cadre!).libelle : null;
  // Un CDI ou un CDD dit déjà « salarié » : on ne l'écrit pas deux fois.
  const decrit = [contrat ?? (statut ? statut.toLocaleLowerCase("fr-FR") : null), cadre?.toLocaleLowerCase("fr-FR") ?? null].filter(Boolean);
  return {
    constat: `Aucun modèle ${deOuD(DOCUMENT_DE_L_ETAPE[etape])}${DOCUMENT_DE_L_ETAPE[etape]}${decrit.length > 0 ? ` ${decrit.join(" ")}` : ""} déposé`,
    conditions: [statut, contrat, cadre].filter((c): c is string => c !== null),
  };
}

/** Le statut d'une personne pour les conditions : le contrat proposé, sinon celui recherché, jamais « les deux ». */
export function statutContractuel(personne: { propositionContrat: string | null; typeContrat: string | null }): string | null {
  const statut = personne.propositionContrat ?? personne.typeContrat;
  return statut && statut !== "LES_DEUX" ? statut : null;
}

// -----------------------------------------------------------------------------
//  2. Les champs d'un contrat
// -----------------------------------------------------------------------------

type Champ = { nom: string; libelle: string };

const CHAMPS_COMMUNS: readonly Champ[] = [
  { nom: "date_du_jour", libelle: "Date du jour" },
  { nom: "societe_nom", libelle: "Raison sociale de la société VECTIO" },
  { nom: "societe_adresse", libelle: "Adresse de la société" },
  { nom: "societe_siren", libelle: "SIREN de la société" },
  { nom: "societe_forme", libelle: "Forme juridique et capital de la société" },
  { nom: "societe_representant", libelle: "Représentant légal de la société" },
  { nom: "societe_representant_qualite", libelle: "Qualité du représentant légal" },
  { nom: "societe_representant_qualite_phrase", libelle: "Qualité du représentant, dans une phrase (« présidente »)" },
  { nom: "signataire", libelle: "Le signataire : le représentant légal de la société (Administration › Organigramme)" },
];

/**
 * JAMAIS DANS LE CRM (décision D3) : ces champs existent pour que les modèles
 * de Louis les gardent, et s'impriment toujours « [à compléter] ».
 */
export const CHAMPS_JAMAIS_REMPLIS: readonly Champ[] = [
  { nom: "date_naissance", libelle: "Date de naissance (jamais dans le CRM)" },
  { nom: "lieu_naissance", libelle: "Lieu de naissance (jamais dans le CRM)" },
  { nom: "numero_securite_sociale", libelle: "N° de sécurité sociale (jamais dans le CRM)" },
];

const CHAMPS_PERSONNE: readonly Champ[] = [
  { nom: "prenom", libelle: "Prénom" },
  { nom: "nom", libelle: "Nom" },
  { nom: "email", libelle: "Email" },
  { nom: "adresse_postale", libelle: "Adresse postale" },
  { nom: "poste", libelle: "Poste" },
];

const CHAMPS_CONTRAT_TRAVAIL: readonly Champ[] = [
  { nom: "statut_cadre", libelle: "Cadre / non cadre" },
  { nom: "type_contrat", libelle: "CDI / CDD" },
  { nom: "cdd_fin", libelle: "Fin du CDD" },
  { nom: "cdd_motif", libelle: "Motif du CDD" },
  { nom: "essai_duree_mois", libelle: "Durée de la période d'essai (mois)" },
  { nom: "essai_fin", libelle: "Fin de la période d'essai" },
  { nom: "essai_renouvelle_jusquau", libelle: "Période d'essai renouvelée jusqu'au" },
  { nom: "syntec_position", libelle: "Position Syntec" },
  { nom: "syntec_coefficient", libelle: "Coefficient Syntec" },
  { nom: "salaire_annuel", libelle: "Salaire annuel brut" },
  { nom: "salaire_mensuel", libelle: "Salaire mensuel brut (÷ 12)" },
];

const CHAMPS_PORTAGE: readonly Champ[] = [
  { nom: "portage_raison_sociale", libelle: "Société de portage : raison sociale" },
  { nom: "portage_siren", libelle: "Société de portage : SIREN" },
  { nom: "portage_adresse", libelle: "Société de portage : adresse" },
];

const CHAMPS_MISSION: readonly Champ[] = [
  { nom: "reference_mission", libelle: "Référence de la mission (M-0031)" },
  { nom: "client", libelle: "Client" },
  { nom: "tjm_achat", libelle: "TJM d'achat (€ HT)" },
  { nom: "debut", libelle: "Début de la mission" },
  { nom: "fin", libelle: "Fin de la mission (renouvellements signés compris)" },
  { nom: "lieu", libelle: "Lieu de la mission" },
  { nom: "jours_prevus", libelle: "Jours ouvrés prévus (taux d'occupation compris)" },
  { nom: "tjm_achat_nombre", libelle: "TJM d'achat, sans unité (« 550 », pour « … euros HT par jour »)" },
  { nom: "montant_prevu_ht", libelle: "Montant total prévu, sans unité (« 12 100,00 ») : TJM d'achat × jours prévus" },
  { nom: "sous_traitant_raison_sociale", libelle: "Sous-traitant : raison sociale (porté : la société de portage)" },
  { nom: "sous_traitant_siren", libelle: "Sous-traitant : SIREN (porté : la société de portage)" },
  { nom: "sous_traitant_adresse", libelle: "Sous-traitant : adresse (porté : la société de portage)" },
  { nom: "renouvellement_debut", libelle: "Renouvellement : début" },
  { nom: "renouvellement_fin", libelle: "Renouvellement : fin" },
];

const CHAMPS_COLLABORATEUR: readonly Champ[] = [
  { nom: "poste_variable", libelle: "Poste au barème du variable" },
  { nom: "bareme_date_effet", libelle: "Barème : date d'effet" },
];

/**
 * LE CATALOGUE UNIQUE PAR FICHE SOURCE (plan, étape 1) : un modèle déposé
 * avec une étape ne peut employer que les champs des sources de cette étape.
 */
export const CHAMPS_CONTRAT: Record<SourceContrat, readonly Champ[]> = {
  CANDIDAT: [...CHAMPS_COMMUNS, ...CHAMPS_PERSONNE, ...CHAMPS_CONTRAT_TRAVAIL, ...CHAMPS_PORTAGE, ...CHAMPS_JAMAIS_REMPLIS],
  MISSION: [...CHAMPS_COMMUNS, ...CHAMPS_PERSONNE, ...CHAMPS_PORTAGE, ...CHAMPS_MISSION, ...CHAMPS_JAMAIS_REMPLIS],
  COLLABORATEUR: [...CHAMPS_COMMUNS, ...CHAMPS_PERSONNE, ...CHAMPS_COLLABORATEUR, ...CHAMPS_JAMAIS_REMPLIS],
};

/** Les champs permis pour une étape : l'union des sources qui la génèrent. */
export function champsDeLEtape(etape: EtapeModele): Champ[] {
  const vus = new Map<string, Champ>();
  for (const source of GENERATION_PAR_ETAPE[etape].sources) for (const champ of CHAMPS_CONTRAT[source]) vus.set(champ.nom, champ);
  return [...vus.values()];
}

/** Les champs d'un modèle qu'aucune source de son étape ne sait remplir : le dépôt les REFUSE. */
export function champsInconnusPourEtape(champs: readonly string[], etape: EtapeModele): string[] {
  const permis = new Set(champsDeLEtape(etape).map((champ) => champ.nom));
  return champs.filter((champ) => !permis.has(champ));
}

export type ValeursContrat = Record<string, string | null>;

export type FaitsCommunsContrat = {
  aujourdhui: Date;
  /** Les coordonnées LÉGALES (Administration › Organigramme) : vides = « [à compléter] ». */
  societe: {
    raisonSociale: string | null;
    forme: string | null;
    adresse: string | null;
    siren: string | null;
    representant: string | null;
    representantQualite: string | null;
  } | null;
  signataire: string | null;
};

function communs(faits: FaitsCommunsContrat): ValeursContrat {
  return {
    date_du_jour: dateDocument(faits.aujourdhui),
    societe_nom: faits.societe?.raisonSociale ?? null,
    societe_forme: faits.societe?.forme ?? null,
    societe_adresse: faits.societe?.adresse ?? null,
    societe_siren: faits.societe?.siren ? faits.societe.siren.replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3") : null,
    societe_representant: faits.societe?.representant ?? null,
    societe_representant_qualite: faits.societe?.representantQualite ?? null,
    societe_representant_qualite_phrase: qualiteDansUnePhrase(faits.societe?.representantQualite ?? null),
    signataire: faits.signataire,
    // D3 : jamais dans le CRM. Le moteur les imprime « [à compléter] ».
    date_naissance: null,
    lieu_naissance: null,
    numero_securite_sociale: null,
  };
}

/** Un montant en centimes, écrit « 48 000,00 € » ; `null` reste `null`. */
export function euros(centimes: number | null | undefined): string | null {
  if (centimes === null || centimes === undefined) return null;
  return `${(centimes / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

export type FaitsPersonneContrat = {
  prenom: string | null;
  nom: string | null;
  email: string | null;
  adressePostale: string | null;
  poste: string | null;
  statutCadre: string | null;
  contratTravail: string | null;
  cddFinLe: Date | null;
  cddMotif: string | null;
  essaiDureeMois: number | null;
  essaiFinLe: Date | null;
  essaiRenouvelleJusquAu: Date | null;
  syntecPosition: string | null;
  syntecCoefficient: number | null;
  /** Le salaire proposé, sinon la rémunération : en centimes, annuel brut. */
  salaireAnnuelCentimes: number | null;
  portageRaisonSociale: string | null;
  portageSiren: string | null;
  portageAdresse: string | null;
  libelles: { cadre: string | null; contrat: string | null; motif: string | null };
};

function personne(faits: FaitsPersonneContrat): ValeursContrat {
  return {
    prenom: faits.prenom,
    nom: faits.nom ? faits.nom.toUpperCase() : null,
    email: faits.email,
    adresse_postale: faits.adressePostale,
    poste: faits.poste,
    portage_raison_sociale: faits.portageRaisonSociale,
    portage_siren: faits.portageSiren,
    portage_adresse: faits.portageAdresse,
  };
}

/** Promesse, contrat de travail, période d'essai, matériel d'un consultant. */
export function valeursContratCandidat(faits: FaitsPersonneContrat, commun: FaitsCommunsContrat): ValeursContrat {
  const salaire = faits.salaireAnnuelCentimes;
  return {
    ...communs(commun),
    ...personne(faits),
    statut_cadre: faits.libelles.cadre,
    type_contrat: faits.libelles.contrat,
    // Un CDI n'a ni fin ni motif : vide plutôt que « [à compléter] ».
    cdd_fin: faits.contratTravail === "CDD" ? dateDocument(faits.cddFinLe) : faits.contratTravail === "CDI" ? "" : null,
    cdd_motif: faits.contratTravail === "CDD" ? faits.libelles.motif : faits.contratTravail === "CDI" ? "" : null,
    essai_duree_mois: faits.essaiDureeMois === null ? null : String(faits.essaiDureeMois),
    essai_fin: dateDocument(faits.essaiFinLe),
    essai_renouvelle_jusquau: faits.essaiRenouvelleJusquAu ? dateDocument(faits.essaiRenouvelleJusquAu) : null,
    syntec_position: faits.syntecPosition,
    syntec_coefficient: faits.syntecCoefficient === null ? null : String(faits.syntecCoefficient),
    salaire_annuel: euros(salaire),
    // Le mensuel se calcule, à un seul arrondi (règle 27).
    salaire_mensuel: salaire === null ? null : euros(Math.round(salaire / 12)),
  };
}

export type FaitsMissionContrat = {
  numero: number;
  client: string | null;
  /** En EUROS entiers (règle 21). */
  tjmAchat: number | null;
  debut: Date | null;
  fin: Date | null;
  lieu: string | null;
  renouvellement: { debut: Date | null; fin: Date | null } | null;
  /** Le montant prévu (`montantPrevu`) : jours et centimes, s'ils sont connus. */
  prevu?: MontantPrevu;
  /** Porté : la société de portage contracte. Freelance : sa société, que le CRM ne tient pas. */
  portage?: boolean;
};

/** Contrat de sous-traitance, avenant. */
export function valeursContratMission(
  mission: FaitsMissionContrat,
  consultant: FaitsPersonneContrat,
  commun: FaitsCommunsContrat,
  reference: string,
): ValeursContrat {
  return {
    ...communs(commun),
    ...personne(consultant),
    reference_mission: reference,
    client: mission.client,
    tjm_achat: mission.tjmAchat === null ? null : `${mission.tjmAchat.toLocaleString("fr-FR")} €`,
    debut: dateDocument(mission.debut),
    fin: dateDocument(mission.fin),
    lieu: mission.lieu,
    renouvellement_debut: mission.renouvellement ? dateDocument(mission.renouvellement.debut) : null,
    renouvellement_fin: mission.renouvellement ? dateDocument(mission.renouvellement.fin) : null,
    jours_prevus: mission.prevu?.connu ? mission.prevu.jours.toLocaleString("fr-FR") : null,
    tjm_achat_nombre: mission.tjmAchat === null ? null : mission.tjmAchat.toLocaleString("fr-FR"),
    montant_prevu_ht: mission.prevu?.connu ? (euros(mission.prevu.centimes) ?? "").replace(/\s*€$/, "") : null,
    sous_traitant_raison_sociale: mission.portage ? consultant.portageRaisonSociale : null,
    sous_traitant_siren: mission.portage ? consultant.portageSiren : null,
    sous_traitant_adresse: mission.portage ? consultant.portageAdresse : null,
  };
}

/** Annexe variable, matériel d'un collaborateur. */
export function valeursContratCollaborateur(
  collaborateur: { prenom: string; nom: string; email: string | null; poste: string | null; baremeDateEffet: string | null },
  commun: FaitsCommunsContrat,
): ValeursContrat {
  return {
    ...communs(commun),
    prenom: collaborateur.prenom,
    nom: collaborateur.nom.toUpperCase(),
    email: collaborateur.email,
    // L'adresse d'un collaborateur n'est pas tenue par le CRM.
    adresse_postale: null,
    poste: collaborateur.poste,
    poste_variable: collaborateur.poste,
    bareme_date_effet: collaborateur.baremeDateEffet ? dateDocument(new Date(`${collaborateur.baremeDateEffet}T12:00:00`)) : null,
  };
}

/** Les champs restés vides, à NOMMER avant de générer (règle 47). */
export function champsAcompleter(valeurs: ValeursContrat, champsDuModele: readonly string[], etape: EtapeModele): string[] {
  const libelles = new Map(champsDeLEtape(etape).map((champ) => [champ.nom, champ.libelle]));
  return champsDuModele.filter((nom) => valeurs[nom] === null || valeurs[nom] === undefined).map((nom) => libelles.get(nom) ?? nom);
}

// -----------------------------------------------------------------------------
//  3. Les échéances : vigilance d'un sous-traitant, contrat client
// -----------------------------------------------------------------------------

/** Le seuil légal (D8222-5) : 5 000 € HT, en centimes. */
export const SEUIL_VIGILANCE_CENTIMES = 500_000;

/** Tous les six mois jusqu'à la fin de l'exécution (D8222-5). */
export const VALIDITE_PIECE_VIGILANCE_MOIS = 6;

/** Une preuve d'immatriculation (Kbis, avis SIRENE, carte d'artisan) de moins de trois mois à la conclusion. */
export const ANCIENNETE_MAX_KBIS_MOIS = 3;

/** Le rappel d'un contrat client : deux mois avant son échéance (plan, étape 2). */
export const RAPPEL_CONTRAT_CLIENT_MOIS = 2;

/** Ajoute des mois à un jour « AAAA-MM-JJ », borné au dernier jour du mois. */
function ajouterMoisCle(cle: string, mois: number): string {
  const [annee, moisCourant, jour] = cle.split("-").map(Number);
  const total = annee * 12 + (moisCourant - 1) + mois;
  const a = Math.floor(total / 12);
  const m = (total % 12) + 1;
  const dernier = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${a}-${String(m).padStart(2, "0")}-${String(Math.min(jour, dernier)).padStart(2, "0")}`;
}

export type MontantPrevu =
  | { connu: true; centimes: number; jours: number }
  | { connu: false; raison: "TJM_ACHAT_INCONNU" | "FIN_INCONNUE" };

/**
 * LE MONTANT PRÉVU d'une sous-traitance : TJM d'achat × jours prévus (jours
 * ouvrés du début à la fin qui fait foi, au prorata de l'occupation). Les
 * jours ouvrés sont comptés par l'appelant, sur le calendrier du CRM.
 */
export function montantPrevu(tjmAchatEuros: number | null, joursOuvres: number | null, tauxOccupation: number | null): MontantPrevu {
  if (tjmAchatEuros === null || tjmAchatEuros <= 0) return { connu: false, raison: "TJM_ACHAT_INCONNU" };
  if (joursOuvres === null) return { connu: false, raison: "FIN_INCONNUE" };
  // Un taux vide est un plein temps (règle 33) ; centièmes de jour pour un seul arrondi (règle 27).
  const centiemes = Math.round(joursOuvres * (tauxOccupation ?? 100));
  return { connu: true, centimes: Math.round((tjmAchatEuros * 100 * centiemes) / 100), jours: centiemes / 100 };
}

/**
 * LA VIGILANCE EST-ELLE EXIGÉE ? Pour un freelance ou un porté seulement, et
 * dès 5 000 € HT prévus. UN MONTANT INCONNU L'EXIGE AUSSI : la loi vise le
 * contrat, pas ce que le CRM sait — un TJM d'achat ou une fin non saisis ne
 * doivent pas faire passer un contrat de 60 000 € sans attestation.
 */
export function vigilanceExigee(statut: string | null, montant: MontantPrevu): boolean {
  if (remunerationDe(statut) !== "TJM") return false;
  return !montant.connu || montant.centimes >= SEUIL_VIGILANCE_CENTIMES;
}

export type PieceVigilance = "ATTESTATION_VIGILANCE" | "IMMATRICULATION" | "LISTE_SALARIES_ETRANGERS" | "ATTESTATION_FISCALE" | "ATTESTATION_RC_PRO";

export type EtatPiece = {
  type: PieceVigilance;
  /** Exigée : par la loi, et depuis le 09/12/2026 la régularité fiscale et la RC pro (décision de Louis). */
  obligatoire: boolean;
  /** La date portée par la dernière pièce déposée, « AAAA-MM-JJ ». */
  date: string | null;
  /** Jusqu'à quand elle vaut, « AAAA-MM-JJ » ; `null` sans pièce. */
  valableJusquau: string | null;
  etat: "VALIDE" | "A_RENOUVELER" | "ECHUE" | "MANQUANTE";
};

/** Combien de jours avant l'échéance « à renouveler » s'affiche. */
export const PREAVIS_VIGILANCE_JOURS = 30;

/**
 * L'ÉTAT DES PIÈCES d'une mission sous-traitée, aujourd'hui. Chaque pièce vaut
 * six mois à compter de la date QU'ELLE PORTE (pas de son dépôt) ; la liste
 * des salariés étrangers ne concerne qu'une société de portage.
 */
export function etatVigilance(
  pieces: readonly { type: string; datePiece: Date | null }[],
  options: { portage: boolean; aujourdhui: string },
): EtatPiece[] {
  const types: { type: PieceVigilance; obligatoire: boolean }[] = [
    { type: "ATTESTATION_VIGILANCE", obligatoire: true },
    { type: "IMMATRICULATION", obligatoire: true },
    ...(options.portage ? [{ type: "LISTE_SALARIES_ETRANGERS" as const, obligatoire: true }] : []),
    // 09/12/2026 : la régularité fiscale s'ajoute, la RC pro devient exigée.
    { type: "ATTESTATION_FISCALE", obligatoire: true },
    { type: "ATTESTATION_RC_PRO", obligatoire: true },
  ];
  return types.map(({ type, obligatoire }) => {
    const dates = pieces
      .filter((piece) => piece.type === type && piece.datePiece)
      .map((piece) => cleJour(piece.datePiece!))
      .sort();
    const date = dates.at(-1) ?? null;
    if (!date) return { type, obligatoire, date: null, valableJusquau: null, etat: "MANQUANTE" };
    const valableJusquau = ajouterMoisCle(date, VALIDITE_PIECE_VIGILANCE_MOIS);
    const etat =
      valableJusquau < options.aujourdhui
        ? "ECHUE"
        : options.aujourdhui >= decalerCle(valableJusquau, -PREAVIS_VIGILANCE_JOURS)
          ? "A_RENOUVELER"
          : "VALIDE";
    return { type, obligatoire, date, valableJusquau, etat };
  });
}

function decalerCle(cle: string, jours: number): string {
  const date = new Date(`${cle}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + jours);
  return date.toISOString().slice(0, 10);
}

/**
 * CE QUI BLOQUE LE D+ (plan, étape 2) : une attestation de vigilance en cours
 * de validité, une preuve d'immatriculation de moins de TROIS mois (Kbis à la
 * conclusion), et pour une société de portage la liste des salariés
 * étrangers. Après le D+, plus rien ne bloque : le CRM signale.
 */
/**
 * CE QUI PROUVE L'IMMATRICULATION (D8222-5, décision de Louis du 03/12/2026) :
 * un micro-entrepreneur n'a pas de Kbis — l'avis de situation INSEE (SIRENE)
 * ou la carte d'artisan valent autant. Pour un PORTÉ, c'est la société de
 * portage qui contracte : son Kbis à elle. Écrit une fois, lu par le blocage
 * du D+ et par l'écran de dépôt.
 */
export function preuvesImmatriculation(portage: boolean): string {
  return portage
    ? "le Kbis de la société de portage"
    : "un Kbis, un avis de situation INSEE (SIRENE) ou une carte d'artisan";
}

const PIECE_EN_CLAIR: Record<Exclude<PieceVigilance, "IMMATRICULATION">, string> = {
  ATTESTATION_VIGILANCE: "une attestation de vigilance URSSAF de moins de six mois",
  LISTE_SALARIES_ETRANGERS: "la liste des salariés étrangers de la société de portage, de moins de six mois",
  ATTESTATION_FISCALE: "une attestation de régularité fiscale de moins de six mois",
  ATTESTATION_RC_PRO: "une attestation d'assurance RC professionnelle en cours de validité",
};

export function manquesVigilanceAuDPlus(etats: readonly EtatPiece[], aujourdhui: string, portage = false): string[] {
  const manques: string[] = [];
  for (const piece of etats) {
    if (!piece.obligatoire) continue;
    if (piece.type === "IMMATRICULATION") {
      if (!piece.date || piece.date < ajouterMoisCle(aujourdhui, -ANCIENNETE_MAX_KBIS_MOIS)) {
        manques.push(`une preuve d'immatriculation de moins de trois mois (${preuvesImmatriculation(portage)})`);
      }
    } else if (piece.etat === "MANQUANTE" || piece.etat === "ECHUE") {
      manques.push(PIECE_EN_CLAIR[piece.type]);
    }
  }
  return manques;
}

export type EtatContratClient = {
  echeanceLe: string | null;
  /** Le jour où le rappel apparaît : deux mois avant l'échéance. */
  rappelDes: string | null;
  etat: "SANS_ECHEANCE" | "EN_COURS" | "A_RENOUVELER" | "ECHU";
};

/** L'état d'un contrat client aujourd'hui : rappel « Action requise » deux mois avant l'échéance. */
export function etatContratClient(echeanceLe: Date | null, aujourdhui: string): EtatContratClient {
  if (!echeanceLe) return { echeanceLe: null, rappelDes: null, etat: "SANS_ECHEANCE" };
  const echeance = cleJour(echeanceLe);
  const rappelDes = ajouterMoisCle(echeance, -RAPPEL_CONTRAT_CLIENT_MOIS);
  const etat = echeance < aujourdhui ? "ECHU" : rappelDes <= aujourdhui ? "A_RENOUVELER" : "EN_COURS";
  return { echeanceLe: echeance, rappelDes, etat };
}
