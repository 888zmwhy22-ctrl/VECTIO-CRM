/**
 * =============================================================================
 *  Outils partagés par les tests
 * =============================================================================
 *  Les entrées sont volontairement MINIMALES : seuls les champs obligatoires
 *  sont fournis. C'est ainsi que l'API et le serveur MCP appelleront les
 *  services, sans formulaire pour envoyer chaque champ vide.
 * =============================================================================
 */

import { afterAll, beforeAll } from "vitest";
import { INTERRUPTEURS } from "@/lib/interrupteurs";
import { db } from "@/lib/db";
import { clesDeDedoublonnage } from "@/lib/dedoublonnage";
import type { Contexte } from "@/lib/services/contexte";
import { HABILITATIONS_INITIALES, type HabilitationInitiale } from "@/lib/habilitations-initiales";
import { PROFILS_ESSAI } from "./profils-essai";
import type { Permission } from "@/lib/permissions";
import type { ResultatService } from "@/lib/services/contexte";
import { natureObjectif, type PeriodiciteObjectif } from "@/lib/referentiels";

let compteur = 0;

/**
 * Une date au format d'un `<input type="date">`, EN HEURE LOCALE.
 *
 * `toISOString().slice(0, 10)` est un piège : il renvoie l'heure de
 * Greenwich, donc la VEILLE pour un fuseau en avance sur UTC. Les schémas Zod
 * du projet interprètent « AAAA-MM-JJ » à minuit LOCAL ; un test qui mélange
 * les deux décale ses dates d'un jour et échoue pour une mauvaise raison.
 */
export function jourLocal(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/** Suffixe unique, pour que deux créations dans un même test ne se heurtent pas. */
export function unique(): string {
  compteur += 1;
  return `${Date.now()}-${compteur}`;
}

/**
 * Un utilisateur, désigné par le CODE de son habilitation.
 *
 * LES ANCIENS NOMS DE RÔLES ONT CHANGÉ DE SENS au lot 8, et c'est le piège de
 * cette migration : « MANAGER » désignait le responsable d'agence, il désigne
 * maintenant l'ingénieur d'affaires. Les tests nomment donc des codes
 * d'habilitation, et la correspondance avec l'ancien monde est écrite une
 * fois pour toutes dans la migration SQL.
 */
export async function creerUtilisateur(
  code: string = "MANAGER",
  /** Place dans la pyramide (lot 5) : vide = personne au-dessus. */
  organisation: { responsableId?: string; agenceId?: string; prenom?: string } = {},
) {
  const { prenom = "Alex", ...pyramide } = organisation;
  const habilitation = await db.habilitation.findUniqueOrThrow({ where: { code } });
  const fiche = await db.utilisateur.create({
    data: {
      email: `bm-${unique()}@vectio.test`,
      prenom,
      nom: "Martin",
      habilitationId: habilitation.id,
      ...pyramide,
      // SES SOCIÉTÉS (lot 9d), comme dans la vraie vie : les Founders au
      // Groupe, les autres dans les deux sociétés — ce qui laisse aux tests
      // d'avant les sociétés exactement leur sens. Les tests de la règle 32
      // posent les leurs avec `rattacherA`.
      societes: {
        create: (FONDATEURS.includes(code) ? ["groupe"] : ["mistral", "consulting"]).map(
          (societeCode) => ({ societeCode }),
        ),
      },
    },
  });
  // Le CODE voyage avec la fiche : `contexteDUn` s'en sert pour fabriquer le
  // contexte sans relire la base, et le test se lit mieux — « le contexte de
  // ce recruteur » plutôt que « le contexte du code RECRUTEUR ».
  return { ...fiche, code };
}

/**
 * Le contexte de quelqu'un dont on vient de créer la fiche.
 *
 * ÉCRIT ICI UNE FOIS : six fichiers de tests en avaient chacun leur copie, et
 * toutes lisaient `utilisateur.role` — un champ qui n'existe plus.
 */
export function contexteDUn(
  utilisateur: { id: string; code: string },
  surcharge: Partial<Contexte> = {},
): Contexte {
  return contexteDe(utilisateur.id, { ...contexteDuCode(utilisateur.code), ...surcharge });
}

/** Une agence, pour les tests d'organigramme. */
export async function creerAgenceEnBase(
  donnees: { nom?: string; entite?: string; responsableId?: string } = {},
) {
  return db.agence.create({
    data: {
      nom: donnees.nom ?? `Agence-${unique()}`,
      entite: donnees.entite ?? "mistral",
      responsableId: donnees.responsableId,
    },
  });
}

/**
 * Un besoin écrit directement en base, comme le ferait un import : sert à
 * préparer une situation de périmètre, pas à tester le service de création.
 */
export async function creerBesoinEnBase(donnees: {
  compteId: string;
  proprietaireId?: string | null;
  titre?: string;
  entite?: string;
  statut?: string;
}) {
  return db.besoin.create({
    data: {
      titre: donnees.titre ?? `Data Engineer ${unique()}`,
      compteId: donnees.compteId,
      proprietaireId: donnees.proprietaireId ?? null,
      entite: donnees.entite ?? "mistral",
      statut: donnees.statut ?? "OUVERT",
    },
  });
}

/**
 * L'habilitation d'un code, telle que les services la voient.
 *
 * ELLE SE FABRIQUE SANS LA BASE, à partir de la grille livrée
 * (`src/lib/habilitations-initiales.ts`) : `contexteDe` est appelé des
 * centaines de fois dans la suite, et le rendre asynchrone pour aller lire
 * sept lignes qui ne changent jamais aurait alourdi chaque test.
 */
/** Une habilitation livrée, ou un profil d'essai (`tests/profils-essai.ts`). */
export function profilDuCode(code: string): HabilitationInitiale {
  const trouve = [...HABILITATIONS_INITIALES, ...PROFILS_ESSAI].find((habilitation) => habilitation.code === code);
  if (!trouve) throw new Error(`Habilitation inconnue des tests : ${code}`);
  return trouve;
}

export function contexteDuCode(code: string): Pick<Contexte, "habilitation"> {
  const modele = profilDuCode(code);
  return {
    habilitation: {
      id: `hab_${code.toLowerCase()}`,
      nom: modele.nom,
      permissions: new Set(modele.permissions),
      portee: modele.portee,
    },
  };
}

/**
 * Le contexte d'une habilitation livrée, PLUS des cases ajoutées (lot 15).
 * Les tests du calcul financier jouent un Directeur ou un Manager : depuis le
 * lot 15, la finance exige `VOIR_FINANCE`, que seuls les Founders portent.
 * Ces tests gardent leur sujet — le calcul et le périmètre — en ajoutant la
 * case ; qui voit la finance a ses propres tests (`tests/services/visibilite-lot15.test.ts`).
 */
export function contexteDuCodeAvec(code: string, ...ajouts: Permission[]): Pick<Contexte, "habilitation"> {
  const base = contexteDuCode(code);
  return { habilitation: { ...base.habilitation, permissions: new Set([...base.habilitation.permissions, ...ajouts]) } };
}

/** Raccourci : `contexteDuCodeAvec(code, "VOIR_FINANCE")`. */
export function avecFinance(code: string): Pick<Contexte, "habilitation"> {
  return contexteDuCodeAvec(code, "VOIR_FINANCE");
}

/**
 * Contexte d'appel d'un service.
 *
 * L'habilitation par défaut est COSMIC FOUNDER, volontairement : les tests de
 * règles métier (archivage, journal, RGPD, doublons) ne doivent pas échouer
 * pour une question de droits, qui n'est pas leur sujet. Les droits ont leurs
 * propres tests, où l'habilitation est toujours explicite — voir
 * `tests/services/droits.test.ts`.
 */
export function contexteDe(
  utilisateurId: string | null,
  surcharge: Partial<Contexte> = {},
): Contexte {
  return {
    utilisateurId,
    ...contexteDuCode("COSMIC_FOUNDER"),
    // TOUT LE GROUPE PAR DÉFAUT (lot 9d) : les tests écrits avant les sociétés
    // gardent exactement leur sens — la pyramide seule cloisonne. Les tests
    // de la règle 32 donnent leurs sociétés explicitement (`societesDe`).
    societes: { codes: [], toutLeGroupe: true },
    entite: "mistral",
    origine: "INTERFACE",
    ...surcharge,
  };
}

const FONDATEURS = ["COSMIC_FOUNDER", "FOUNDER"];

/** Remplace les sociétés d'un utilisateur de test : `rattacherA(id, "mistral")`. */
export async function rattacherA(utilisateurId: string, ...codes: string[]) {
  await db.utilisateurSociete.deleteMany({ where: { utilisateurId } });
  await db.utilisateurSociete.createMany({
    data: codes.map((societeCode) => ({ utilisateurId, societeCode })),
  });
}

/** Les sociétés d'un contexte de test : `societesDe("mistral")`. */
export function societesDe(...codes: string[]): Contexte["societes"] {
  return { codes, toutLeGroupe: codes.includes("groupe") };
}

/**
 * Un SIRET VALIDE et unique (clé de Luhn) : depuis les corrections terrain V1
 * (point 10), le premier D+ d'un compte exige son SIRET. Les comptes de test
 * en ont un, sauf quand un test veut justement éprouver son absence.
 */
export function siretDeTest(): string {
  const debut = Array.from({ length: 13 }, (_, rang) => (rang === 0 ? 1 + Math.floor(Math.random() * 9) : Math.floor(Math.random() * 10))).join("");
  for (let cle = 0; cle <= 9; cle += 1) {
    const candidat = `${debut}${cle}`;
    let somme = 0;
    for (let rang = 0; rang < 14; rang += 1) {
      let chiffre = Number(candidat[13 - rang]);
      if (rang % 2 === 1) chiffre = chiffre * 2 > 9 ? chiffre * 2 - 9 : chiffre * 2;
      somme += chiffre;
    }
    if (somme % 10 === 0) return candidat;
  }
  throw new Error("inatteignable");
}

export async function creerCompte(nom = "Banque Exemple", options: { sansSiret?: boolean } = {}) {
  // Un SIRET et SON SIREN : une fiche cohérente, comme le service les écrit.
  const siret = options.sansSiret ? null : siretDeTest();
  return db.compte.create({ data: { nom, ...(siret ? { siret, siren: siret.slice(0, 9) } : {}) } });
}

export async function creerContact(
  donnees: {
    prenom?: string;
    nom?: string;
    email?: string;
    optOut?: boolean;
    /** Porteur de la fiche : c'est par lui qu'un contact entre dans un périmètre. */
    proprietaireId?: string | null;
    compteId?: string | null;
    intitulePoste?: string;
    telephone?: string;
    mobile?: string;
    localisation?: string;
    codePostal?: string | null;
    notes?: string;
    statut?: string;
    seniorite?: string;
    dernierContactLe?: Date | null;
    archiveLe?: Date | null;
  } = {},
) {
  return db.contact.create({
    data: {
      prenom: "Camille",
      nom: "Rivière",
      ...donnees,
      // 11/12/2026 : la liaison décide ; un contact de test naît dans sa société.
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });
}

/**
 * Candidat écrit directement en base, comme le ferait un import : sert à
 * préparer une situation, pas à tester le service.
 */
export async function creerCandidatEnBase(
  donnees: {
    prenom?: string;
    nom?: string;
    email?: string;
    telephone?: string;
    linkedinUrl?: string;
    optOut?: boolean;
    competences?: string;
    disponibleLe?: Date;
    seniorite?: string;
    proprietaireId?: string;
    /** 09/12/2026 : qui a sourcé ; vide par défaut, comme une fiche reprise sans auteur. */
    sourceParId?: string;
    source?: string;
    etape?: string;
    statut?: string;
    autorisationTravail?: string;
    titreSejourJusquau?: Date;
    typeContrat?: string;
    pretentionSalaireCentimes?: number;
    pretentionTjm?: number;
    localisation?: string;
    /** 11/12/2026 : la société du candidat (« mistral » par défaut, comme la base). */
    entite?: string;
  } = {},
) {
  const prenom = donnees.prenom ?? "Hugo";
  const nom = donnees.nom ?? `Lemoine-${unique()}`;
  return db.candidat.create({
    data: {
      ...donnees,
      prenom,
      nom,
      ...clesDeDedoublonnage({
        prenom,
        nom,
        telephone: donnees.telephone,
        linkedinUrl: donnees.linkedinUrl,
      }),
    },
  });
}

/**
 * Pièce jointe déclarée en base, sans fichier réel : les règles de passage ne
 * regardent que le type des documents présents. Le dépôt réel d'un fichier a
 * ses propres tests (`documents.test.ts`).
 */
export async function joindreDocument(candidatId: string, type: string, missionId?: string) {
  return db.document.create({
    data: {
      candidatId,
      missionId,
      type,
      nomFichier: `${type.toLowerCase()}.pdf`,
      typeMime: "application/pdf",
      tailleOctets: 1,
      cleStockage: `${candidatId}/${unique().replace(/\D/g, "")}.pdf`,
    },
  });
}

/**
 * Lot 11b — les pièces de vigilance d'un sous-traitant (attestation URSSAF et
 * Kbis), datées d'hier : sans elles, le D+ d'un freelance au-delà de
 * 5 000 € HT est refusé.
 */
export async function joindrePiecesDeVigilance(candidatId: string, missionId: string, datePiece = new Date(Date.now() - 86_400_000)) {
  for (const type of ["ATTESTATION_VIGILANCE", "IMMATRICULATION", "ATTESTATION_FISCALE", "ATTESTATION_RC_PRO"]) {
    const document = await joindreDocument(candidatId, type, missionId);
    await db.document.update({ where: { id: document.id }, data: { datePiece } });
  }
}

/**
 * Candidat qui remplit toutes les conditions d'entrée en EC1 : CV joint,
 * disponibilité, autorisation de travail, prétention, levier, localisation.
 * Chaque test de règle retire UNE de ces conditions pour vérifier qu'elle
 * bloque, et qu'elle est bien nommée dans le message.
 */
export async function candidatPretPourEc1(
  surcharge: Parameters<typeof creerCandidatEnBase>[0] = {},
) {
  const candidat = await creerCandidatEnBase({
    disponibleLe: new Date("2026-11-01T00:00:00"),
    autorisationTravail: "UE",
    typeContrat: "SALARIE",
    pretentionSalaireCentimes: 5_500_000,
    localisation: "Lyon",
    ...surcharge,
  });
  await db.levierCandidat.create({ data: { candidatId: candidat.id, levier: "PROJET" } });
  await joindreDocument(candidat.id, "CV");
  return candidat;
}

/**
 * Une mission écrite directement en base.
 *
 * Le service n'offre VOLONTAIREMENT aucune création : une mission naît d'un R+,
 * et cette mécanique arrive à l'étape suivante du lot 5. Les tests du modèle
 * préparent donc la situation eux-mêmes, comme ils le font pour un besoin.
 */
export async function creerMissionEnBase(donnees: {
  candidatId: string;
  compteId: string;
  besoinId: string;
  proprietaireId?: string | null;
  tjmVendu?: number;
  coutJournalier?: number | null;
  demarragePrevuLe?: Date;
  finPrevueLe?: Date | null;
  statut?: string;
  entite?: string;
  agenceId?: string;
  positionnementId?: string;
}) {
  return db.mission.create({
    data: {
      candidatId: donnees.candidatId,
      compteId: donnees.compteId,
      besoinId: donnees.besoinId,
      proprietaireId: donnees.proprietaireId ?? null,
      tjmVendu: donnees.tjmVendu ?? 600,
      coutJournalier: donnees.coutJournalier === undefined ? 400 : donnees.coutJournalier,
      demarragePrevuLe: donnees.demarragePrevuLe ?? new Date("2026-11-02T00:00:00"),
      finPrevueLe: donnees.finPrevueLe === undefined ? new Date("2027-11-02T00:00:00") : donnees.finPrevueLe,
      statut: donnees.statut ?? "EN_COURS",
      entite: donnees.entite ?? "mistral",
      agenceId: donnees.agenceId,
      positionnementId: donnees.positionnementId,
    },
  });
}

/**
 * Extrait les données d'un résultat réussi, ou fait échouer le test avec le
 * message du service — bien plus parlant qu'un « undefined » trois lignes
 * plus loin.
 */
export function attendreReussite<T>(resultat: ResultatService<T>): T {
  if (!resultat.succes) {
    throw new Error(
      `Échec inattendu : ${resultat.message} ${JSON.stringify(resultat.erreurs ?? {})}`,
    );
  }
  return resultat.donnees;
}

/** Extrait un échec, ou fait échouer le test si le service a accepté. */
export function attendreEchec<T>(resultat: ResultatService<T>) {
  if (resultat.succes) throw new Error("Le service a accepté une entrée qu'il devait refuser.");
  return resultat;
}

/**
 * UN OBJECTIF POSÉ EN BASE, comme le lot 16 l'écrit : une ligne par mois
 * (`objectifs_mensuels`). Un mois porte la cible ; un trimestre ou une année
 * ne se pose que pour un STOCK (ETP), chaque mois portant le niveau. Une
 * semaine n'a pas d'objectif : le demander est une erreur du test.
 */
export async function objectifSurPeriode(p: {
  utilisateurId: string;
  fixeParId?: string | null;
  indicateur: string;
  cible: number;
  periodicite: PeriodiciteObjectif;
  debutPeriode: string;
  prospectsSeulement?: boolean;
  /** La part perso d'une personne qui a une équipe : son périmètre en est la somme (23/12/2026). */
  partPerso?: number;
}) {
  const stock = natureObjectif(p.indicateur) === "STOCK";
  if (p.periodicite === "SEMAINE" || (!stock && p.periodicite !== "MOIS")) {
    throw new Error("Un objectif se pose par mois (lot 16) ; seul un stock se pose sur un trimestre ou une année.");
  }
  const annee = Number(p.debutPeriode.slice(0, 4));
  const premier = Number(p.debutPeriode.slice(5, 7));
  const nombre = p.periodicite === "MOIS" ? 1 : p.periodicite === "TRIMESTRE" ? 3 : 12;
  const objectif = await db.objectifAnnuel.upsert({
    where: { utilisateurId_annee_indicateur: { utilisateurId: p.utilisateurId, annee, indicateur: p.indicateur } },
    create: { utilisateurId: p.utilisateurId, annee, indicateur: p.indicateur },
    update: {},
  });
  for (let mois = premier; mois < premier + nombre; mois++) {
    const donnees = {
      valeur: BigInt(p.cible),
      prospectsSeulement: p.prospectsSeulement ?? false,
      fixeParId: p.fixeParId ?? null,
      ...(p.partPerso === undefined ? {} : { partPerso: BigInt(p.partPerso) }),
    };
    await db.objectifMensuel.upsert({
      where: { objectifId_mois: { objectifId: objectif.id, mois } },
      create: { objectifId: objectif.id, mois, ...donnees },
      update: donnees,
    });
  }
  return objectif;
}

/**
 * Les interrupteurs allumés en production depuis le 07/12/2026 et GARDÉS au
 * nettoyage du 10/12/2026 (les autres ont quitté le catalogue, avec leur
 * ancienne règle) : le geste « règle éteinte » les éteint.
 */
const ALLUMES_LE_7_DECEMBRE = ["CORRESPONDANCE_BESOIN"];

/**
 * Le geste « RÈGLE ÉTEINTE » : la production, avec la correspondance besoin
 * éteinte pendant le geste, les autres interrupteurs comme le catalogue les
 * dit. Environnement et catalogue sont rendus tels qu'ils étaient, même si le
 * geste échoue.
 */
export async function enProduction<T>(geste: () => Promise<T>): Promise<T> {
  const avant = process.env.ENVIRONNEMENT;
  const catalogue = INTERRUPTEURS as Record<string, { production: boolean }>;
  const productionAvant = Object.fromEntries(Object.entries(catalogue).map(([cle, i]) => [cle, i.production]));
  process.env.ENVIRONNEMENT = "prod";
  for (const cle of ALLUMES_LE_7_DECEMBRE) if (catalogue[cle]) catalogue[cle].production = false;
  try {
    return await geste();
  } finally {
    for (const [cle, valeur] of Object.entries(productionAvant)) catalogue[cle].production = valeur;
    if (avant === undefined) delete process.env.ENVIRONNEMENT;
    else process.env.ENVIRONNEMENT = avant;
  }
}

/**
 * ÉTEINT, le temps d'un fichier de tests, une fonction allumée sur le poste —
 * pour éprouver le comportement de PRODUCTION tant qu'elle y est éteinte
 * (lot « Listes par BM » : les tests Flunter d'avant décrivent ce qui tourne
 * en production). `beforeAll` / `afterAll` rendent le catalogue tel qu'il était.
 */
export function eteindrePendantCeFichier(...cles: string[]) {
  const catalogue = INTERRUPTEURS as Record<string, { misDeCote?: true }>;
  const avant = new Map(cles.map((cle) => [cle, catalogue[cle].misDeCote]));
  beforeAll(() => {
    for (const cle of cles) catalogue[cle].misDeCote = true;
  });
  afterAll(() => {
    for (const [cle, valeur] of avant) {
      if (valeur) catalogue[cle].misDeCote = valeur;
      else delete catalogue[cle].misDeCote;
    }
  });
}

/**
 * Rallume, le temps d'un fichier de tests, une fonction MISE DE CÔTÉ
 * (`misDeCote`, éteinte partout, poste compris) : son code reste, et ses tests
 * doivent rester justes pour le jour où elle revient. À appeler au niveau du
 * fichier — `beforeAll` / `afterAll` rendent le catalogue tel qu'il était.
 */
export function rallumerPendantCeFichier(...cles: string[]) {
  const catalogue = INTERRUPTEURS as Record<string, { misDeCote?: true }>;
  const avant = new Map(cles.map((cle) => [cle, catalogue[cle].misDeCote]));
  beforeAll(() => {
    for (const cle of cles) delete catalogue[cle].misDeCote;
  });
  afterAll(() => {
    for (const [cle, valeur] of avant) if (valeur) catalogue[cle].misDeCote = valeur;
  });
}

/**
 * VRAI si `valeur` porte le nombre `n` : comme nombre dans un champ, ou comme
 * MOT dans un texte (« 777 », « 777 € »), jamais collé à d'autres chiffres ou
 * lettres (une empreinte hexadécimale en contient de tout).
 *
 * Remplace `JSON.stringify(x)).not.toContain("777")` : les noms des tests
 * portent un horodatage (« Crédit Est 1796737177759-5 ») qui contient tôt ou
 * tard n'importe quelle suite de chiffres, et le test devenait rouge par
 * hasard (correction du 08/12/2026).
 */
export function porteLeNombre(valeur: unknown, n: number): boolean {
  const motif = new RegExp(`(^|[^0-9A-Za-z])${n}([^0-9A-Za-z]|$)`);
  const parcourir = (v: unknown): boolean => {
    if (typeof v === "number" || typeof v === "bigint") return Number(v) === n;
    if (typeof v === "string") return motif.test(v);
    if (Array.isArray(v)) return v.some(parcourir);
    if (v && typeof v === "object") return Object.values(v).some(parcourir);
    return false;
  };
  return parcourir(valeur);
}

/**
 * LES HABILITATIONS QUI PORTENT TOUT LE CATALOGUE (09/12/2026) : COSMIC
 * FOUNDER (verrouillée) et Admin CRM (règle 61). Ce que les règles 49, 53,
 * 54, 55, 60 et 76 réservaient au COSMIC FOUNDER s'ouvre aux deux ; Founder
 * et Business Manager restent refusés.
 */
export function porteToutLeCatalogue(habilitation: { code?: string | null; verrouillee?: boolean | null }): boolean {
  return habilitation.verrouillee === true || habilitation.code === "ADMIN_CRM";
}

/**
 * Le COMPTE CRÉATEUR du CRM (règle 15) : un COSMIC FOUNDER marqué. Une seule
 * fiche le porte (index unique partiel) : la marque est d'abord retirée
 * ailleurs. Lui seul compose une habilitation qui porte une permission
 * réservée (règle 61) — un COSMIC FOUNDER ordinaire ne le peut plus.
 */
export async function creerLeCreateurDuCrm(prenom = "Louis") {
  await db.utilisateur.updateMany({ where: { createurDuCrm: true }, data: { createurDuCrm: false } });
  const fiche = await creerUtilisateur("COSMIC_FOUNDER", { prenom });
  await db.utilisateur.update({ where: { id: fiche.id }, data: { createurDuCrm: true } });
  return fiche;
}
