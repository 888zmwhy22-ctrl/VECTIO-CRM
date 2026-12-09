/**
 * =============================================================================
 *  Les documents de mission — règles pures (lot « Documents de mission »)
 * =============================================================================
 *  Décisions de Louis du 02/12/2026. Trois documents, un modèle Word par
 *  société : la PTC (depuis le besoin, dès le Shooté), l'ordre de mission et
 *  le suivi de mission (depuis la mission). Ce fichier ne lit rien : il dit
 *  quels champs un modèle peut porter, ce qu'il faut signaler dans son texte,
 *  et comment les faits du CRM deviennent des valeurs de champ.
 *
 *    · LES MODÈLES SONT À FAIRE VALIDER PAR UN AVOCAT. Le CRM SIGNALE les
 *      formulations à risque et les sections absentes, il ne réécrit jamais
 *      un modèle (« Tu signales, tu ne réécris pas mes modèles »).
 *    · UN CHAMP INCONNU REFUSE LE DÉPÔT : une faute de frappe (`{clent}`)
 *      imprimerait « [à compléter] » sur chaque document sans que personne
 *      sache pourquoi.
 *    · RIEN N'EST INVENTÉ : une donnée absente du CRM reste « [à compléter] »
 *      dans le document, et l'écran la nomme avant de générer.
 * =============================================================================
 */

import type { TypeDocument } from "@/lib/referentiels";

export const TYPES_MODELE_DOCUMENT = [
  { valeur: "PTC", libelle: "PTF (proposition technique et financière)", depuis: "BESOIN", typeDocument: "PTC" },
  { valeur: "ORDRE_MISSION", libelle: "Ordre de mission", depuis: "MISSION", typeDocument: "ORDRE_MISSION" },
  { valeur: "SUIVI_MISSION", libelle: "Suivi de mission", depuis: "MISSION", typeDocument: "SUIVI_MISSION" },
  // Lot « Dossier de compétences » : même dépôt, même versionnement ; le
  // remplissage est celui de `src/lib/documents/dossier-docx.ts`.
  { valeur: "DOSSIER_COMPETENCES", libelle: "Dossier de compétences", depuis: "CANDIDAT", typeDocument: "DOSSIER_COMPETENCES" },
  // 09/12/2026 (décision de Louis) : les supports d'entretien d'un consultant
  // SALARIÉ, générés depuis sa fiche avec le modèle de sa société.
  { valeur: "ENTRETIEN_ANNUEL", libelle: "Entretien annuel", depuis: "CONSULTANT", typeDocument: "ENTRETIEN_ANNUEL" },
  { valeur: "ENTRETIEN_PROFESSIONNEL", libelle: "Entretien professionnel", depuis: "CONSULTANT", typeDocument: "ENTRETIEN_PROFESSIONNEL" },
] as const satisfies readonly {
  valeur: string;
  libelle: string;
  depuis: "BESOIN" | "MISSION" | "CANDIDAT" | "CONSULTANT";
  typeDocument: TypeDocument;
}[];

/** L'interrupteur qui ouvre chaque type (règle 40). */
export function interrupteurDuModele(type: TypeModeleDocument): "DOCUMENTS_MISSION" | "DOSSIER_COMPETENCES" {
  // Les entretiens suivent les documents de mission : même modèle par société, même dépôt.
  return type === "DOSSIER_COMPETENCES" ? "DOSSIER_COMPETENCES" : "DOCUMENTS_MISSION";
}

export type TypeModeleDocument = (typeof TYPES_MODELE_DOCUMENT)[number]["valeur"];

export function typeModele(valeur: string) {
  return TYPES_MODELE_DOCUMENT.find((type) => type.valeur === valeur) ?? null;
}

/** La mention, affichée partout où un modèle se dépose ou se génère. */
export const MENTION_AVOCAT = "Modèles à faire valider par un avocat : le CRM les remplit, il ne les relit pas.";

const SUIVI = [
  { nom: "suivi_nom", libelle: "Responsable de suivi : le porteur (BM)" },
  { nom: "suivi_email", libelle: "Responsable de suivi : e-mail" },
  { nom: "suivi_telephone", libelle: "Responsable de suivi : téléphone (à saisir dans Mon profil)" },
];

/** Qui signe pour VECTIO (décision de Louis du 09/12/2026, `src/lib/signataires.ts`). */
const SIGNATAIRE = { nom: "signataire_nom", libelle: "Signataire : le manager du BM en charge, ou son délégataire (Organigramme)" };

/** Ce que Claude rédige depuis le besoin, une fois, puis modifiable (docs/GUIDE_DOCUMENTS.md). */
const REDACTION_PTF = [
  { nom: "contexte", libelle: "1.1 Contexte : rédigé depuis le besoin (Claude, modifiable)" },
  { nom: "objectifs", libelle: "1.2 Objectifs : rédigés depuis le besoin (Claude, modifiables)" },
  { nom: "methodologie", libelle: "Méthodologie : complément facultatif (Claude, modifiable)" },
];

const ENTRETIEN = [
  { nom: "date_entretien", libelle: "Date de l'entretien (laissée vide, à écrire le jour même)" },
  { nom: "collaborateur", libelle: "Nom et prénom du collaborateur" },
  { nom: "poste", libelle: "Poste occupé (fiche consultant)" },
  { nom: "date_embauche", libelle: "Date d'embauche (date d'entrée, fiche consultant)" },
  { nom: "manager_nom", libelle: "Entretien réalisé par : le manager du consultant, ou son délégataire" },
];

const POINTS_SUIVI = [1, 2, 3, 4, 5].flatMap((n) => [
  { nom: `suivi${n}_date`, libelle: `Point de suivi ${n} : date` },
  { nom: `suivi${n}_texte`, libelle: `Point de suivi ${n} : avec qui, signal et compte rendu « mission »` },
]);

/** Les champs qu'un modèle de chaque type peut porter. Un autre champ refuse le dépôt. */
export const CHAMPS_MODELE: Record<TypeModeleDocument, readonly { nom: string; libelle: string }[]> = {
  PTC: [
    { nom: "projet", libelle: "Le projet : intitulé du besoin" },
    { nom: "reference_projet", libelle: "La référence du besoin (B-0041)" },
    { nom: "client_societe", libelle: "Le client" },
    { nom: "client_adresse", libelle: "L'adresse du client" },
    { nom: "date_debut", libelle: "Démarrage : date de début du besoin" },
    { nom: "date_fin", libelle: "Livraison finale : début + durée du besoin" },
    ...SUIVI,
    { nom: "consultant", libelle: "Consultant proposé : trigramme, poste, expérience (si un candidat est choisi)" },
    ...REDACTION_PTF,
    { nom: "representant_nom", libelle: "Représentant légal de la société (Organigramme › coordonnées légales)" },
    { nom: "representant_qualite", libelle: "Qualité du représentant, dans une phrase (« présidente »)" },
    SIGNATAIRE,
    { nom: "date_document", libelle: "Date du jour" },
  ],
  ORDRE_MISSION: [
    { nom: "numero", libelle: "Numéro : référence du besoin et rang de l'ordre (B-0041-OM1)" },
    ...SUIVI,
    { nom: "client_societe", libelle: "Le client" },
    { nom: "client_adresse", libelle: "L'adresse du client" },
    { nom: "interlocuteur_nom", libelle: "Interlocuteur client : contact de la mission, sinon du besoin" },
    { nom: "interlocuteur_fonction", libelle: "Interlocuteur client : fonction" },
    { nom: "interlocuteur_telephone", libelle: "Interlocuteur client : téléphone" },
    { nom: "interlocuteur_email", libelle: "Interlocuteur client : e-mail" },
    { nom: "collaborateur_nom", libelle: "Collaborateur : nom" },
    { nom: "collaborateur_prenom", libelle: "Collaborateur : prénom" },
    { nom: "collaborateur_adresse", libelle: "Collaborateur : adresse postale (non tenue par le CRM)" },
    { nom: "collaborateur_fonction", libelle: "Collaborateur : fonction (intitulé du besoin)" },
    { nom: "collaborateur_telephone", libelle: "Collaborateur : téléphone (fiche candidat)" },
    { nom: "collaborateur_email", libelle: "Collaborateur : e-mail (fiche candidat)" },
    { nom: "reference_projet", libelle: "Référence projet : référence du besoin" },
    { nom: "objet", libelle: "Objet de la mission : intitulé du besoin" },
    { nom: "objet_details", libelle: "Détail de l'objet : rédigé depuis le besoin (Claude, modifiable), sinon sa description" },
    { nom: "date_debut", libelle: "Date de démarrage prévue" },
    { nom: "date_fin", libelle: "Date de fin prévue" },
    { nom: "duree", libelle: "Durée de la mission (durée du besoin, en mois)" },
    { nom: "lieu", libelle: "Lieu de la mission (fiche mission, sinon besoin)" },
    { nom: "case_transports", libelle: "Case « transports en commun » (fiche mission)" },
    { nom: "case_forfait", libelle: "Case « forfait de 4 € par jour sur site » (fiche mission)" },
    { nom: "case_ticket", libelle: "Case « ticket restaurant » (fiche mission)" },
    SIGNATAIRE,
    { nom: "date_document", libelle: "Date du jour" },
  ],
  DOSSIER_COMPETENCES: [
    { nom: "bm_nom", libelle: "Pied de page : le BM en charge (porteur du besoin, sinon du candidat)" },
    { nom: "bm_telephone", libelle: "Pied de page : son téléphone (Mon profil)" },
    { nom: "bm_email", libelle: "Pied de page : son e-mail" },
  ],
  SUIVI_MISSION: [
    { nom: "consultant", libelle: "Le consultant" },
    { nom: "client", libelle: "Le client" },
    { nom: "mission", libelle: "La mission : intitulé du besoin" },
    { nom: "date_debut", libelle: "Début de mission (réel, sinon prévu)" },
    { nom: "date_fin", libelle: "Fin de mission (réelle, sinon prévue)" },
    ...POINTS_SUIVI,
    ...SUIVI,
    { nom: "date_document", libelle: "Date du jour" },
  ],
  ENTRETIEN_ANNUEL: [...ENTRETIEN, ...SUIVI, { nom: "date_document", libelle: "Date du jour" }],
  ENTRETIEN_PROFESSIONNEL: [...ENTRETIEN, ...SUIVI, { nom: "date_document", libelle: "Date du jour" }],
};

/**
 * LES FORMULATIONS À SIGNALER (décision de Louis du 02/12/2026, complétée de
 * sa propre liste). Elles peuvent laisser entendre que le client encadre le
 * collaborateur, ce qu'un avocat doit relire. Le CRM les montre au dépôt d'un
 * modèle, sans bloquer, sans corriger. Comparées sans accents ni casse.
 */
export const VOCABULAIRE_A_RISQUE: readonly { expression: string; pourquoi: string }[] = [
  { expression: "responsable commercial", pourquoi: "un accord préalable donné par un commercial, qui n'est pas la hiérarchie du collaborateur" },
  { expression: "reglement interieur", pourquoi: "le règlement intérieur d'une autre entreprise que l'employeur" },
  { expression: "jours de societe fermee du client", pourquoi: "les congés calés sur le calendrier du client" },
  { expression: "en concertation avec le client", pourquoi: "des congés décidés avec le client" },
  { expression: "et au client", pourquoi: "une absence à signaler au client" },
  { expression: "locaux du client", pourquoi: "un travail situé chez le client" },
  { expression: "poste de travail", pourquoi: "des moyens de travail fournis par le client" },
  { expression: "bureau dedie", pourquoi: "des moyens de travail fournis par le client" },
  { expression: "signature du manager", pourquoi: "« manager » sans préciser qu'il est de la société VECTIO" },
];

/** Les sections qu'un modèle de ce type devrait avoir ; leur absence se signale. */
export const SECTIONS_ATTENDUES: Partial<Record<TypeModeleDocument, readonly { titre: string; pourquoi: string }[]>> = {
  PTC: [{ titre: "livrables", pourquoi: "une prestation de service se décrit par ce qu'elle livre" }],
};

function sansAccents(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[ ’]/g, (c) => (c === " " ? " " : "'"))
    .toLowerCase();
}

/**
 * Ce que le texte d'un modèle fait signaler : une ligne par formulation
 * trouvée (avec la phrase où elle se trouve), puis une par section absente.
 */
export function analyserModele(texte: string, type: TypeModeleDocument): string[] {
  const alertes: string[] = [];
  const lignes = texte.split("\n");
  for (const { expression, pourquoi } of VOCABULAIRE_A_RISQUE) {
    for (const ligne of lignes) {
      if (sansAccents(ligne).includes(expression)) {
        const extrait = ligne.trim().length > 120 ? `${ligne.trim().slice(0, 117)}…` : ligne.trim();
        alertes.push(`« ${expression} » — ${pourquoi} : « ${extrait} »`);
      }
    }
  }
  // Une SECTION, pas un mot : « des jalons et des livrables » dans une phrase
  // ne fait pas une section « Livrables ». Un titre est une ligne courte qui
  // commence par le mot, après une éventuelle numérotation (« 3.2 »).
  const titres = lignes.map((ligne) => sansAccents(ligne).trim()).filter((ligne) => ligne.length > 0 && ligne.length <= 60);
  for (const { titre, pourquoi } of SECTIONS_ATTENDUES[type] ?? []) {
    const motif = new RegExp(`^(\\d+(\\.\\d+)*\\.?\\s*)?${titre}\\b`);
    if (!titres.some((ligne) => motif.test(ligne))) alertes.push(`Aucune section « ${titre.charAt(0).toUpperCase()}${titre.slice(1)} » — ${pourquoi}`);
  }
  return alertes;
}

/** Les champs d'un modèle qui ne sont pas au catalogue de son type. */
export function champsInconnus(champs: readonly string[], type: TypeModeleDocument): string[] {
  const connus = new Set(CHAMPS_MODELE[type].map((champ) => champ.nom));
  return champs.filter((champ) => !connus.has(champ));
}

// -----------------------------------------------------------------------------
//  Des faits aux valeurs
// -----------------------------------------------------------------------------

/** « 12/01/2027 » : la date d'un document contractuel, sans abréviation. */
export function dateDocument(date: Date | null | undefined): string | null {
  if (!date) return null;
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Paris" }).format(date);
}

/**
 * Le trigramme d'une personne, comme le dc_agent de Louis (`_compute_trigram`) :
 * première lettre du prénom, deux premières du nom, en majuscules, séparées
 * d'un souligné — « Léa Collin » donne « L_CO ». Sert à ne pas nommer un
 * candidat dans un document qui part chez le client.
 */
export function trigramme(prenom: string | null | undefined, nom: string | null | undefined): string {
  const net = (texte: string | null | undefined) =>
    (texte ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z]/g, "")
      .toUpperCase();
  const p = net(prenom).slice(0, 1) || "X";
  const n = net(nom).slice(0, 2) || "X";
  return `${p}_${n}`;
}

export type Personne = { prenom: string | null; nom: string | null; email: string | null; telephone: string | null };

export type FaitsCommuns = {
  besoin: { numero: number; titre: string; description: string | null; dateDebut: Date | null; dureeMois: number | null; lieu: string | null };
  compte: { nom: string; adresse: string | null; codePostal: string | null; ville: string | null };
  /** Le porteur : le BM de la mission, sinon du besoin. */
  porteur: Personne | null;
  aujourdHui: Date;
  /** Qui signe pour VECTIO (« Louis DUBARRY ») : `null` = « [à compléter] ». */
  signataire?: string | null;
  /** Le représentant légal de la société porteuse (clause 4.4 de la PTF). */
  representant?: { nom: string | null; qualite: string | null } | null;
  /** Les passages rédigés depuis le besoin (Claude, puis modifiés), s'il y en a. */
  redaction?: RedactionDuBesoin | null;
};

export type RedactionDuBesoin = { contexte: string; objectifs: string; methodologie: string | null; objetMission: string };

/** Un texte en lignes : vides retirées. */
function lignesDe(texte: string | null | undefined): string[] {
  return (texte ?? "")
    .split(/\r?\n/)
    .map((ligne) => ligne.trim())
    .filter(Boolean);
}

function adresseDe(compte: FaitsCommuns["compte"]): string | null {
  const ville = [compte.codePostal, compte.ville].filter(Boolean).join(" ");
  const complete = [compte.adresse, ville].filter(Boolean).join(", ");
  return complete || null;
}

/** « Data Engineer — socle client » : le poste est ce qui précède le tiret. */
export function intituleDuPoste(titre: string): string {
  return titre.split(/\s+[—–-]\s+/)[0]?.trim() || titre;
}

export function reference(numero: number): string {
  return `B-${String(numero).padStart(4, "0")}`;
}

function ajouterMois(date: Date, mois: number): Date {
  const fin = new Date(date);
  fin.setMonth(fin.getMonth() + mois);
  return fin;
}

function suivi(porteur: Personne | null) {
  return {
    suivi_nom: porteur ? [porteur.prenom, porteur.nom?.toUpperCase()].filter(Boolean).join(" ") || null : null,
    suivi_email: porteur?.email ?? null,
    suivi_telephone: porteur?.telephone ?? null,
  };
}

export type ValeursDocument = Record<string, string | string[] | null>;

export function valeursPtc(
  faits: FaitsCommuns & { consultant: { prenom: string; nom: string; poste: string | null; anneesExperience: number | null } | null },
): ValeursDocument {
  const { besoin } = faits;
  const fin = besoin.dateDebut && besoin.dureeMois ? ajouterMois(besoin.dateDebut, besoin.dureeMois) : null;
  const consultant = faits.consultant
    ? [
        trigramme(faits.consultant.prenom, faits.consultant.nom),
        faits.consultant.poste,
        faits.consultant.anneesExperience ? `${faits.consultant.anneesExperience} ans d'expérience` : null,
      ]
        .filter(Boolean)
        .join(", ")
    : null;
  return {
    projet: besoin.titre,
    reference_projet: reference(besoin.numero),
    client_societe: faits.compte.nom,
    client_adresse: adresseDe(faits.compte),
    date_debut: dateDocument(besoin.dateDebut),
    date_fin: dateDocument(fin),
    ...suivi(faits.porteur),
    // Une valeur vide fait disparaître le paragraphe conditionnel.
    consultant: consultant || "",
    contexte: faits.redaction?.contexte ?? null,
    objectifs: faits.redaction?.objectifs ?? null,
    // Facultative : vide, le paragraphe conditionnel disparaît.
    methodologie: faits.redaction?.methodologie ?? "",
    representant_nom: faits.representant?.nom ?? null,
    representant_qualite: faits.representant?.qualite ?? null,
    signataire_nom: faits.signataire ?? null,
    date_document: dateDocument(faits.aujourdHui),
  };
}

export type FaitsMission = FaitsCommuns & {
  /** Le rang de cet ordre de mission parmi ceux déjà générés pour la mission. */
  rang: number;
  interlocuteur: (Personne & { fonction: string | null }) | null;
  collaborateur: Personne;
  mission: {
    demarragePrevuLe: Date;
    finPrevueLe: Date | null;
    demarrageReelLe: Date | null;
    finReelleLe: Date | null;
    lieu: string | null;
    fraisTransportsEnCommun: boolean;
    fraisForfaitSite: boolean;
    fraisTicketRestaurant: boolean;
  };
};

const coche = (oui: boolean) => (oui ? "X" : " ");

export function valeursOrdreDeMission(faits: FaitsMission): ValeursDocument {
  const { besoin, mission } = faits;
  // L'objet rédigé (Claude, puis relu) prime ; sinon la description du besoin.
  const details = faits.redaction ? lignesDe(faits.redaction.objetMission) : lignesDe(besoin.description);
  return {
    numero: `${reference(besoin.numero)}-OM${faits.rang}`,
    ...suivi(faits.porteur),
    client_societe: faits.compte.nom,
    client_adresse: adresseDe(faits.compte),
    interlocuteur_nom: faits.interlocuteur ? [faits.interlocuteur.prenom, faits.interlocuteur.nom].filter(Boolean).join(" ") : null,
    interlocuteur_fonction: faits.interlocuteur?.fonction ?? null,
    interlocuteur_telephone: faits.interlocuteur?.telephone ?? null,
    interlocuteur_email: faits.interlocuteur?.email ?? null,
    collaborateur_nom: faits.collaborateur.nom?.toUpperCase() ?? null,
    collaborateur_prenom: faits.collaborateur.prenom,
    collaborateur_adresse: null,
    collaborateur_fonction: intituleDuPoste(besoin.titre),
    collaborateur_telephone: faits.collaborateur.telephone,
    collaborateur_email: faits.collaborateur.email,
    reference_projet: reference(besoin.numero),
    objet: besoin.titre,
    objet_details: details,
    date_debut: dateDocument(mission.demarragePrevuLe),
    date_fin: dateDocument(mission.finPrevueLe),
    duree: besoin.dureeMois ? `${besoin.dureeMois} mois` : null,
    lieu: mission.lieu ?? besoin.lieu,
    case_transports: coche(mission.fraisTransportsEnCommun),
    case_forfait: coche(mission.fraisForfaitSite),
    case_ticket: coche(mission.fraisTicketRestaurant),
    signataire_nom: faits.signataire ?? null,
    date_document: dateDocument(faits.aujourdHui),
  };
}

export type FaitsEntretien = {
  collaborateur: { prenom: string; nom: string };
  poste: string | null;
  entreeLe: Date | null;
  /** Le manager du consultant, ou son délégataire. */
  signataire: string | null;
  /** Le BM en charge : le porteur de sa mission en cours, sinon de la dernière. */
  porteur: Personne | null;
  aujourdHui: Date;
};

/** Entretien annuel et entretien professionnel : les mêmes faits, deux modèles. */
export function valeursEntretien(faits: FaitsEntretien): ValeursDocument {
  return {
    // Laissée VIDE, pas « à compléter » : elle s'écrit le jour de l'entretien.
    date_entretien: "",
    collaborateur: [faits.collaborateur.prenom, faits.collaborateur.nom.toUpperCase()].filter(Boolean).join(" "),
    poste: faits.poste,
    date_embauche: dateDocument(faits.entreeLe),
    manager_nom: faits.signataire,
    ...suivi(faits.porteur),
    date_document: dateDocument(faits.aujourdHui),
  };
}

export type PointDeSuivi = { faitLe: Date; avecQui: string; signal: string; compteRendu: string | null };

/** Le modèle a cinq blocs : au-delà, les points sont COMPTÉS, jamais tus. */
export const BLOCS_SUIVI = 5;

export function valeursSuiviDeMission(faits: FaitsMission & { points: readonly PointDeSuivi[]; libelles: { avecQui: (v: string) => string; signal: (v: string) => string } }): ValeursDocument {
  const { besoin, mission } = faits;
  const valeurs: ValeursDocument = {
    consultant: [faits.collaborateur.prenom, faits.collaborateur.nom?.toUpperCase()].filter(Boolean).join(" "),
    client: faits.compte.nom,
    mission: besoin.titre,
    date_debut: dateDocument(mission.demarrageReelLe ?? mission.demarragePrevuLe),
    date_fin: dateDocument(mission.finReelleLe ?? mission.finPrevueLe),
    ...suivi(faits.porteur),
    date_document: dateDocument(faits.aujourdHui),
  };
  const points = [...faits.points].sort((a, b) => a.faitLe.getTime() - b.faitLe.getTime());
  for (let n = 1; n <= BLOCS_SUIVI; n++) {
    const point = points[n - 1];
    // Un bloc sans point reste VIDE (pas « à compléter ») : il attend le suivant.
    valeurs[`suivi${n}_date`] = point ? dateDocument(point.faitLe) : "";
    valeurs[`suivi${n}_texte`] = point
      ? [`Avec : ${faits.libelles.avecQui(point.avecQui)} — signal : ${faits.libelles.signal(point.signal)}`, point.compteRendu?.trim() || null]
          .filter(Boolean)
          .join("\n")
      : "";
  }
  return valeurs;
}

/** Les champs restés sans valeur : l'écran les nomme avant de générer. */
export function champsACompleter(valeurs: ValeursDocument, type: TypeModeleDocument): string[] {
  return CHAMPS_MODELE[type]
    .filter(({ nom }) => {
      if (!(nom in valeurs)) return false;
      const valeur = valeurs[nom];
      return valeur === null || (Array.isArray(valeur) && valeur.length === 0);
    })
    .map(({ libelle }) => libelle);
}
