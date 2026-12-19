/**
 * =============================================================================
 *  Le placement éclair (19/12/2026, décision de Louis)
 * =============================================================================
 *  Mettre un consultant en mission demandait six écrans : compte → besoin →
 *  positionnement → R+ → RH+ → D+. Le placement éclair les PARCOURT en un seul,
 *  dans l'esprit du sourcing éclair (règle 71) : ce n'est pas un raccourci qui
 *  contourne le process, chaque étape est écrite comme d'habitude.
 *
 *  - UNE TRANSACTION, TOUT OU RIEN, comme le démarrage (règle 37) : compte
 *    (si nouveau, `preparerCreationCompte`), besoin (`preparerCreationBesoin`),
 *    positionnement au R+ et sa mission (`creerMissionDuRPlus` — une mission
 *    naît toujours d'un besoin et d'un R+, règle 18), passages Propal → RH+,
 *    pièces, puis le D+ (`ecrireDPlus`). Les fichiers sont rangés avant et
 *    retirés si quoi que ce soit échoue.
 *  - LES MÊMES RÈGLES QUE LE D+ : `analyserDemarragePrevu` (demarrage.ts) juge
 *    la mission à naître AVANT toute écriture. Ce qui bloque bloque — contrat
 *    signé au D+, vigilance d'un sous-traitant (règle 51), autorisation de
 *    travail au RH+, accord du n+1 — ; le reste est un RAPPEL (règle 63).
 *  - LES EC SAUTÉS S'ENREGISTRENT (parcours express, règle 63) : une ligne au
 *    journal, aucun entretien fictif — les taux de « go » ne bougent pas.
 *  - DES DATES PAR ÉTAPE (R+, RH+, D+), aujourd'hui par défaut, le passé
 *    permis, jamais le futur : reprendre une mission déjà en cours ne gonfle
 *    pas le mois courant (CV envoyé, RT, R+, besoin, RH+, D+ et ouverture du
 *    compte prennent leur date).
 *  - Les droits : ceux de chaque service appelé, plus « porter » la mission
 *    (modifier MISSION) ; rien en « voir comme » (`exigerEcriture`).
 * =============================================================================
 */

import { z } from "zod";
import type { Candidat, Mission } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { diffuserAnnonce } from "@/lib/annonces";
import { etatVigilance, manquesVigilanceAuDPlus, montantPrevu, statutContractuel, vigilanceExigee } from "@/lib/contrats";
import { manquesBloquants, messageManques, type Manque } from "@/lib/manques";
import { listerOptionsComptes } from "@/lib/options-formulaire";
import { filtreBesoins, filtreVivier } from "@/lib/perimetre";
import { cleJour } from "@/lib/periodes";
import { CONTRATS_PROPOSABLES, STATUTS_BESOIN_ACTIFS, remunerationDe } from "@/lib/referentiels";
import { signalerActivite } from "@/lib/signaux-activite";
import { preparerCreationBesoin, recalculerStatutBesoin } from "@/lib/services/besoins";
import { preparerCreationCompte } from "@/lib/services/comptes";
import {
  avecManques,
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { lireContrats, type ContratsDeLaFiche } from "@/lib/services/contrats";
import { analyserDemarragePrevu } from "@/lib/services/demarrage";
import { modeleEnVigueur } from "@/lib/services/documents-mission";
import {
  ecrireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  retirerFichierOrphelin,
  verifierFichierDocument,
  type FichierRange,
  type FichierRecu,
  type FichierVerifie,
} from "@/lib/services/documents";
import { exigerDroit, peut } from "@/lib/services/droits";
import { journaliserCreation, journaliserDecision, journaliserModification } from "@/lib/services/journal";
import { resoudreManques } from "@/lib/services/manques";
import { creerMissionDuRPlus, ecrireDPlus } from "@/lib/services/missions";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { etapesSautees } from "@/lib/services/recrutement";
import { societesPorteusesDe } from "@/lib/services/societes";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne } from "@/lib/services/visibilite";

/** Les pièces que l'écran du placement peut joindre. */
export const PIECES_PLACEMENT = {
  contrat: { type: "CONTRAT", libelle: "Contrat signé", date: false },
  ordreDeMission: { type: "ORDRE_MISSION", libelle: "Ordre de mission signé", date: false },
  attestationVigilance: { type: "ATTESTATION_VIGILANCE", libelle: "Attestation de vigilance URSSAF", date: true },
  immatriculation: { type: "IMMATRICULATION", libelle: "Preuve d'immatriculation (Kbis, avis SIRENE…)", date: true },
  attestationFiscale: { type: "ATTESTATION_FISCALE", libelle: "Attestation de régularité fiscale", date: true },
  attestationRcPro: { type: "ATTESTATION_RC_PRO", libelle: "Attestation RC Pro", date: true },
  listeSalariesEtrangers: { type: "LISTE_SALARIES_ETRANGERS", libelle: "Liste des salariés étrangers (portage)", date: true },
} as const;

export type CleDePiecePlacement = keyof typeof PIECES_PLACEMENT;
export type FichiersPlacement = Partial<Record<CleDePiecePlacement, FichierRecu>>;

const jour = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Une date s'écrit AAAA-MM-JJ.")
  .transform((cle) => new Date(`${cle}T09:00:00`));
const jourFacultatif = z.preprocess((v) => (v === "" || v === null ? undefined : v), jour.optional());
const texteFacultatif = z.preprocess((v) => (v === "" || v === null ? undefined : v), z.string().trim().optional());
const entierFacultatif = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.number().int().positive().optional(),
);
const caseCochee = z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean());

const schemaPlacement = z
  .object({
    candidatId: z.string().trim().min(1, "Choisissez le candidat."),
    /** Porte « depuis un besoin » : le besoin existe déjà. */
    besoinId: texteFacultatif,
    /** Le client : un compte existant… */
    compteId: texteFacultatif,
    /** …ou un nouveau, créé dans la même transaction (dédoublonné). */
    nouveauCompteNom: texteFacultatif,
    /** La réponse à un nom voisin : « DISTINCTE » ou « FILIALE:<id> ». */
    nouveauCompteDecision: texteFacultatif,
    entite: texteFacultatif,
    poste: texteFacultatif,
    tjmVendu: z.preprocess((v) => (v === "" ? undefined : Number(v)), z.number({ error: "Le TJM vendu est obligatoire." }).int().positive("Le TJM vendu est obligatoire.").max(5000)),
    contrat: z.enum(CONTRATS_PROPOSABLES.map((c) => c.valeur) as [string, ...string[]], { error: "Choisissez le type de contrat." }),
    salaireCentimes: entierFacultatif,
    tjmPropose: entierFacultatif,
    dateRPlus: jourFacultatif,
    dateRhPlus: jourFacultatif,
    dateDemarrage: jourFacultatif,
    finPrevueLe: jourFacultatif,
    /** Faire le D+ maintenant ; sinon la mission reste « à démarrer ». */
    demarrer: caseCochee,
    confirmerMalgreConflit: caseCochee.optional(),
    /** La date que porte chaque pièce de vigilance jointe. */
    datesPieces: z.record(z.string(), z.string()).optional(),
  })
  .refine((p) => p.besoinId || p.compteId || p.nouveauCompteNom, { message: "Choisissez ou créez le client.", path: ["compteId"] })
  .refine((p) => p.besoinId || p.poste, { message: "Le poste est obligatoire.", path: ["poste"] });

export type PlacementReussi = {
  missionId: string;
  besoinId: string;
  compteId: string;
  candidatId: string;
  demarre: boolean;
  /** Ce qui ne bloque pas, à compléter plus tard (règle 63). */
  rappels: string[];
};

/** Un échec qui défait la transaction, avec son refus déjà rédigé. */
class Abandon extends Error {
  constructor(readonly refus: ReturnType<typeof echec>) {
    super("abandon");
  }
}

export async function placerEnMission(
  entree: unknown,
  fichiers: FichiersPlacement,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<PlacementReussi> & { ressemblances?: { id: string; nom: string }[] }> {
  const analyse = schemaPlacement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const p = analyse.data;

  // Porter la mission : la permission de placement (modifier MISSION) et de
  // positionner. `exigerDroit` passe par `exigerEcriture` : rien en « voir comme ».
  // Le droit sur une fiche existante (le besoin) se juge plus bas, fiche lue.
  const refusMission = exigerDroit(contexte, "creer", "MISSION");
  if (refusMission) return refusMission;
  const refusPositionnement = exigerDroit(contexte, "creer", "POSITIONNEMENT");
  if (refusPositionnement) return refusPositionnement;

  // LES DATES : aujourd'hui par défaut, jamais dans le futur, dans l'ordre.
  const aujourdhui = cleJour(maintenant);
  const dateRPlus = p.dateRPlus ?? maintenant;
  const dateRhPlus = p.dateRhPlus ?? dateRPlus;
  const dateDemarrage = p.dateDemarrage ?? maintenant;
  const futures = [
    ["R+", dateRPlus],
    ["RH+", dateRhPlus],
    ...(p.demarrer ? [["D+", dateDemarrage] as const] : []),
  ].filter(([, date]) => cleJour(date as Date) > aujourdhui);
  if (futures.length > 0) {
    return echec(`Une étape faite ne se date pas dans le futur : ${futures.map(([n]) => n).join(", ")}. Laissez la mission « à démarrer » pour un démarrage à venir.`);
  }
  if (p.demarrer && (cleJour(dateRPlus) > cleJour(dateDemarrage) || cleJour(dateRhPlus) > cleJour(dateDemarrage))) {
    return echec("Le D+ vient après le R+ et le RH+ : corrigez les dates.");
  }

  // LE CANDIDAT : visible (règle 17), utilisable.
  const perimetre = await perimetreDe(contexte);
  const candidat = await db.candidat.findUnique({
    where: { id: p.candidatId, supprimeLe: null },
    include: { missions: MISSIONS_QUI_OCCUPENT },
  });
  if (!candidat || refusSurPersonne(contexte, perimetre, candidat)) return echecIntrouvable("Ce candidat n'existe plus.");
  if (candidat.archiveLe) return echec("Ce candidat est archivé : restaurez-le d'abord.");
  if (candidat.anonymiseLe) return echec("Ce candidat a été anonymisé : il ne peut plus être placé.");
  if (candidat.optOut) return echec("Ce candidat s'est opposé au démarchage : il ne peut pas être présenté.");

  // RÉSERVÉ AUX PORTEURS CONCERNÉS ET AUX FOUNDERS : depuis un candidat, qui
  // peut modifier sa fiche (son porteur, sa ligne, les Founders) ; depuis un
  // besoin, qui peut modifier ce besoin (ci-dessous). Le vivier se LIT par
  // tous, il ne se place pas par n'importe qui.
  if (!p.besoinId) {
    const refusCandidat = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
    if (refusCandidat) return refusCandidat;
  }

  // LE BESOIN existant (porte « depuis un besoin ») : actif, et à soi ou à sa ligne.
  const besoinExistant = p.besoinId
    ? await db.besoin.findUnique({ where: { id: p.besoinId } })
    : null;
  if (p.besoinId) {
    if (!besoinExistant || besoinExistant.supprimeLe) return echecIntrouvable("Ce besoin n'existe plus.");
    if (besoinExistant.archiveLe) return echec("Ce besoin est archivé : restaurez-le d'abord.");
    if (!STATUTS_BESOIN_ACTIFS.includes(besoinExistant.statut)) return echec("Ce besoin n'est plus actif : on n'y place plus personne.");
    const refus = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", besoinExistant);
    if (refus) return refus;
  }
  const positionnementExistant = besoinExistant
    ? await db.positionnement.findUnique({ where: { besoinId_candidatId: { besoinId: besoinExistant.id, candidatId: candidat.id } } })
    : null;
  if (positionnementExistant?.archiveLe) return echec("Ce candidat a été présenté sur ce besoin, puis archivé : restaurez le positionnement d'abord.");
  if (positionnementExistant && (await db.mission.count({ where: { positionnementId: positionnementExistant.id } })) > 0) {
    return echec("Une mission est déjà née de ce positionnement : ouvrez-la pour la démarrer.");
  }

  // LE COMPTE : existant, ou nouveau (dédoublonné, préparé pour la transaction).
  const ecrireCompte = besoinExistant || p.compteId
    ? null
    : await preparerCreationCompte(
        {
          nom: p.nouveauCompteNom,
          entite: p.entite,
          decisionRessemblance: p.nouveauCompteDecision,
        },
        contexte,
      );
  if (ecrireCompte && !ecrireCompte.succes) return ecrireCompte;
  const compteExistant = besoinExistant
    ? await db.compte.findUnique({ where: { id: besoinExistant.compteId } })
    : p.compteId
      ? await db.compte.findUnique({ where: { id: p.compteId } })
      : null;
  if ((besoinExistant || p.compteId) && !compteExistant) return echecIntrouvable("Ce client n'existe plus.");

  // LE BESOIN À CRÉER (porte « depuis un candidat ») : le poste, le TJM, le début.
  const ecrireBesoin = besoinExistant
    ? null
    : await preparerCreationBesoin(
        {
          titre: p.poste,
          compteId: compteExistant?.id ?? "compte-cree-dans-la-transaction",
          tjmMin: p.tjmVendu,
          tjmMax: p.tjmVendu,
          dateDebut: cleJour(dateDemarrage),
          entite: p.entite,
        },
        contexte,
        { compteCreeDansLaTransaction: !compteExistant },
      );
  if (ecrireBesoin && !ecrireBesoin.succes) return ecrireBesoin;

  // LES PIÈCES : vérifiées toutes, avant tout.
  const verifiees: { cle: CleDePiecePlacement; fichier: FichierVerifie; datePiece: Date | null }[] = [];
  const refusFichiers: string[] = [];
  for (const cle of Object.keys(PIECES_PLACEMENT) as CleDePiecePlacement[]) {
    const recu = fichiers[cle];
    if (!recu || recu.tailleOctets === 0) continue;
    const verifie = verifierFichierDocument(recu);
    if (!verifie.succes) {
      refusFichiers.push(`${PIECES_PLACEMENT[cle].libelle} : ${verifie.message}`);
      continue;
    }
    const brute = p.datesPieces?.[cle];
    const datePiece = PIECES_PLACEMENT[cle].date && brute && /^\d{4}-\d{2}-\d{2}$/.test(brute) ? new Date(`${brute}T12:00:00`) : null;
    if (PIECES_PLACEMENT[cle].date && !datePiece) refusFichiers.push(`${PIECES_PLACEMENT[cle].libelle} : la date de la pièce est obligatoire (son échéance en dépend)`);
    else if (datePiece && cleJour(datePiece) > aujourdhui) refusFichiers.push(`${PIECES_PLACEMENT[cle].libelle} : une pièce n'est pas datée d'avance`);
    else verifiees.push({ cle, fichier: verifie.donnees, datePiece });
  }
  if (refusFichiers.length > 0) return echec(`Pièce refusée — ${refusFichiers.join(" ; ")}`);
  const typesJoints = new Set<string>(verifiees.map((piece) => PIECES_PLACEMENT[piece.cle].type));

  // LES RÈGLES DU D+, sur la mission à naître : ce qui bloque, refuse ici.
  const sousTraitance = remunerationDe(p.contrat) === "TJM";
  const portage = p.contrat === "PORTAGE";
  const vigilance =
    p.demarrer && vigilanceExigee(p.contrat, montantPrevu(null, null, null))
      ? manquesVigilanceAuDPlus(
          etatVigilance(
            verifiees.filter((piece) => PIECES_PLACEMENT[piece.cle].date).map((piece) => ({ type: PIECES_PLACEMENT[piece.cle].type, datePiece: piece.datePiece })),
            { portage, aujourdhui },
          ),
          aujourdhui,
          portage,
        )
      : [];
  const proposition = {
    propositionContrat: p.contrat,
    propositionSalaireCentimes: sousTraitance ? null : (p.salaireCentimes ?? null),
    propositionTjm: sousTraitance ? (p.tjmPropose ?? null) : null,
  };
  const provisoire = "placement-a-naitre";
  const prevue = await analyserDemarragePrevu(
    {
      mission: {
        id: provisoire,
        candidatId: candidat.id,
        besoinId: besoinExistant?.id ?? provisoire,
        compteId: compteExistant?.id ?? provisoire,
        proprietaireId: besoinExistant?.proprietaireId ?? contexte.utilisateurId,
      } as Mission,
      client: {
        id: compteExistant?.id ?? provisoire,
        nom: compteExistant?.nom ?? p.nouveauCompteNom ?? "",
        siren: compteExistant?.siren ?? null,
        siret: compteExistant?.siret ?? null,
        premierDPlus: true,
      },
      candidat: { typeContrat: p.contrat } as Partial<Candidat>,
      vigilance,
    },
    { ...proposition, confirmerMalgreConflit: p.confirmerMalgreConflit },
    typesJoints,
    contexte,
    maintenant,
  );
  if (!prevue.succes) return prevue;
  const { analyse: regles } = prevue.donnees;
  // Sans D+, seuls comptent les passages Propal → RH+ : le contrat signé, la
  // vigilance et l'accord attendront le D+ ordinaire de la mission.
  const manquesRetenus: Manque[] = p.demarrer
    ? regles.manques
    : regles.manques.filter((entree) => !["DEMARRAGE_CONTRAT", "DEMARRAGE_VIGILANCE", "DEMARRAGE_ACCORD", "DEMARRAGE_CONFIRMATION", "DEMARRAGE_SIRET", "DEMARRAGE_ORDRE_DE_MISSION"].includes(entree.code));
  const bloquants = manquesBloquants(manquesRetenus);
  if (bloquants.length > 0) {
    return avecManques(echec(messageManques("Pour ce placement", bloquants)), await resoudreManques(bloquants, contexte));
  }
  const rappels = [...new Set(manquesRetenus.filter((entree) => entree.rappel).map((entree) => entree.libelle))];

  // LES FICHIERS se rangent AVANT la transaction (sous la fiche du candidat :
  // la mission n'a pas encore de référence), et sont retirés en cas d'échec.
  const ranges: { cle: CleDePiecePlacement; documentId: string; range: FichierRange; fichier: FichierVerifie; datePiece: Date | null }[] = [];
  try {
    for (const piece of verifiees) {
      const documentId = nouvelIdentifiantDocument();
      const range = await rangerFichierCandidat(candidat, documentId, piece.fichier, { type: PIECES_PLACEMENT[piece.cle].type, missionId: null }, contexte, maintenant);
      ranges.push({ ...piece, documentId, range });
    }

    const resultat = await db.$transaction(
      async (transaction) => {
        // 1. Le compte, s'il est nouveau.
        const compteId = compteExistant?.id ?? (await ecrireCompte!.donnees!(transaction)).id;
        // 2. Le besoin, daté du R+ : un placement repris ne gonfle pas le mois.
        const besoin = besoinExistant ?? (await ecrireBesoin!.donnees!(transaction, { compteId, creeLe: dateRPlus }));

        // 3. Le positionnement, au R+ d'emblée : CV envoyé, RT et R+ à la date du R+.
        const champsRPlus = {
          etape: "R_PLUS",
          tjmVendu: p.tjmVendu,
          demarragePrevuLe: dateDemarrage,
          rtLe: positionnementExistant?.rtLe ?? dateRPlus,
          rPlusLe: dateRPlus,
          etapeLe: dateRPlus,
          etapeParId: contexte.utilisateurId,
        };
        let positionnement;
        if (positionnementExistant) {
          positionnement = await transaction.positionnement.update({ where: { id: positionnementExistant.id }, data: champsRPlus });
          await journaliserModification(transaction, "POSITIONNEMENT", positionnement.id, positionnementExistant, positionnement, contexte);
        } else {
          positionnement = await transaction.positionnement.create({
            data: { besoinId: besoin.id, candidatId: candidat.id, proprietaireId: contexte.utilisateurId, creeLe: dateRPlus, ...champsRPlus },
          });
          await journaliserCreation(transaction, "POSITIONNEMENT", positionnement.id, contexte);
        }

        // 4. La mission naît du R+ (règle 18), puis sa fin prévue si on la connaît.
        let mission = await creerMissionDuRPlus(transaction, positionnement, contexte);
        if (!mission) throw new Abandon(echec("Une mission est déjà née de ce positionnement."));
        if (p.finPrevueLe) {
          const avant = mission;
          mission = await transaction.mission.update({ where: { id: mission.id }, data: { finPrevueLe: p.finPrevueLe } });
          await journaliserModification(transaction, "MISSION", mission.id, avant, mission, contexte);
        }
        await recalculerStatutBesoin(transaction, besoin.id, contexte);

        // 5. Le candidat : statut recherché, étapes sautées, Propal puis RH+.
        let avant = await transaction.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
        if (avant.typeContrat !== p.contrat) {
          const apres = await transaction.candidat.update({ where: { id: candidat.id }, data: { typeContrat: p.contrat } });
          await journaliserModification(transaction, "CANDIDAT", candidat.id, avant, apres, contexte);
          avant = apres;
        }
        const cibleFinale = regles.passages.at(-1)?.cible;
        const sautees = cibleFinale ? etapesSautees(avant.etape, cibleFinale).filter((etape) => etape !== "PROPAL") : [];
        if (sautees.length > 0) {
          await journaliserDecision(transaction, "CANDIDAT", candidat.id, "etapesSautees", `${sautees.join(", ")} : sauté (placement éclair, non renseigné)`, contexte);
        }
        for (const passage of regles.passages) {
          const dates = passage.cible === "PROPAL" ? { propositionLe: dateRhPlus } : passage.cible === "RH_PLUS" ? { rhPlusLe: dateRhPlus } : {};
          const apres = await transaction.candidat.update({ where: { id: candidat.id }, data: { ...passage.donnees, ...dates } });
          await journaliserModification(transaction, "CANDIDAT", candidat.id, avant, apres, contexte);
          avant = apres;
        }

        // 6. Les pièces jointes : rattachées à la mission quand elles lui appartiennent.
        for (const piece of ranges) {
          const type = PIECES_PLACEMENT[piece.cle].type;
          const deLaMission = type !== "CONTRAT" || sousTraitance;
          await ecrireDocument(
            transaction,
            { documentId: piece.documentId, candidatId: candidat.id, missionId: deLaMission ? mission.id : null, type, fichier: piece.fichier, range: piece.range, datePiece: piece.datePiece },
            contexte,
            maintenant,
          );
        }

        // 7. L'accord donné dans le geste, puis le D+ (ouverture datée du D+).
        if (p.demarrer && regles.sAccorde) {
          const accord = await transaction.accordDemarrage.create({
            data: {
              missionId: mission.id,
              statut: "ACCORDE",
              conflits: prevue.donnees.conflits.join(" ; "),
              demandeParId: contexte.utilisateurId,
              decideParId: contexte.utilisateurId,
              decideLe: maintenant,
            },
          });
          await journaliserCreation(transaction, "ACCORD_DEMARRAGE", accord.id, contexte);
        }
        if (p.demarrer) {
          mission = (await ecrireDPlus(transaction, mission, dateDemarrage, contexte, maintenant, { ouvertLe: dateDemarrage })).mission;
        }
        return { mission, besoin, compteId, positionnementId: positionnement.id };
      },
      { timeout: 30_000 },
    );

    signalerActivite();
    // Un R+ du jour s'annonce comme tout R+ (règle 30) ; une mission reprise
    // avec un R+ passé ne se célèbre pas une seconde fois.
    if (cleJour(dateRPlus) === aujourdhui) diffuserAnnonce({ positionnementId: resultat.positionnementId });
    return reussite({
      missionId: resultat.mission.id,
      besoinId: resultat.besoin.id,
      compteId: resultat.compteId,
      candidatId: candidat.id,
      demarre: p.demarrer,
      rappels,
    });
  } catch (erreur) {
    for (const piece of ranges) await retirerFichierOrphelin(piece.range.cle);
    if (erreur instanceof Abandon) return erreur.refus;
    throw erreur;
  }
}

// -----------------------------------------------------------------------------
//  Après le placement : les documents à générer (jamais bloquants)
// -----------------------------------------------------------------------------

export type DocumentPropose = {
  type: "PTC" | "ORDRE_MISSION";
  libelle: string;
  /** La fiche d'où il se génère : le besoin pour la PTF, la mission sinon. */
  ficheId: string;
  /** Le candidat cité, pour une PTF. */
  candidatId: string | null;
  /** `false` : aucun modèle déposé pour la société — l'écran le DIT. */
  modeleDepose: boolean;
  message: string | null;
};

export type DocumentsDuPlacement = {
  missionId: string;
  besoinId: string;
  candidatId: string;
  nomConsultant: string;
  client: string;
  statut: string;
  documents: DocumentPropose[];
  /** Le contrat : les propositions par étape de la bibliothèque (CDI → Payfit). */
  contrats: ContratsDeLaFiche | null;
};

/**
 * Ce qui se génère d'un clic une fois la mission placée : la PTF depuis le
 * besoin (règle 50), l'ordre de mission pour un salarié (règle 75), le
 * contrat depuis la mission (règle 51). Ce ne sont que des BROUILLONS
 * (`modeleVersionId`) : seules les pièces DÉPOSÉES comptent au D+. La
 * génération elle-même passe par les services ordinaires
 * (`genererDocumentMission`, `genererContrat`) avec leurs droits.
 */
export async function lireDocumentsDuPlacement(missionId: string, contexte: Contexte): Promise<ResultatService<DocumentsDuPlacement>> {
  const mission = await db.mission.findUnique({
    where: { id: missionId },
    include: { candidat: { select: { prenom: true, nom: true, typeContrat: true, propositionContrat: true } }, compte: { select: { nom: true } } },
  });
  if (!mission || mission.supprimeLe) return echecIntrouvable("Cette mission n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refus) return refus;

  const salarie = remunerationDe(statutContractuel(mission.candidat)) === "SALAIRE";
  const [ptf, ordre, contrats] = await Promise.all([
    modeleEnVigueur("PTC", mission.entite),
    modeleEnVigueur("ORDRE_MISSION", mission.entite),
    lireContrats({ source: "MISSION", id: mission.id }, contexte),
  ]);
  const aucun = (libelle: string) => `Aucun modèle déposé pour ${libelle} de cette société : il se dépose dans Administration › Modèles de documents.`;
  const documents: DocumentPropose[] = [
    {
      type: "PTC",
      libelle: "La proposition technique et financière",
      ficheId: mission.besoinId,
      candidatId: mission.candidatId,
      modeleDepose: Boolean(ptf),
      message: ptf ? null : aucun("la PTF"),
    },
  ];
  if (salarie) {
    documents.push({
      type: "ORDRE_MISSION",
      libelle: "L'ordre de mission",
      ficheId: mission.id,
      candidatId: null,
      modeleDepose: Boolean(ordre),
      message: ordre ? null : aucun("l'ordre de mission"),
    });
  }
  return reussite({
    missionId: mission.id,
    besoinId: mission.besoinId,
    candidatId: mission.candidatId,
    nomConsultant: `${mission.candidat.prenom} ${mission.candidat.nom}`,
    client: mission.compte.nom,
    statut: mission.statut,
    documents,
    contrats: contrats.succes ? contrats.donnees : null,
  });
}

/** Le bouton se montre à qui le service laissera faire (règle 15 : le service décide). */
export function peutPlacerEnMission(contexte: Contexte): boolean {
  return !contexte.observateur && peut(contexte, "creer", "MISSION") && peut(contexte, "creer", "POSITIONNEMENT");
}

// -----------------------------------------------------------------------------
//  Ce que l'écran du placement doit connaître
// -----------------------------------------------------------------------------

export type PreparationPlacement = {
  candidat: { id: string; nom: string; typeContrat: string | null } | null;
  besoin: { id: string; titre: string; client: string; tjm: number | null; dateDebut: Date | null } | null;
  /** Les clients que l'on voit (porte « depuis un candidat »). */
  comptes: { id: string; libelle: string }[];
  /** Les candidats que l'on peut placer (porte « depuis un besoin »). */
  candidats: { id: string; libelle: string }[];
  societes: { valeur: string; libelle: string }[];
};

/** Statuts d'une personne que l'on place : en process, en veille, consultant (intercontrat compris). */
const STATUTS_PLACABLES = ["EN_PROCESS", "EN_VEILLE", "CONSULTANT"];

export async function lirePreparationPlacement(
  demande: { candidatId?: string | null; besoinId?: string | null },
  contexte: Contexte,
): Promise<ResultatService<PreparationPlacement>> {
  if (!peutPlacerEnMission(contexte)) return echec("Le placement éclair n'est pas ouvert à votre habilitation.");
  const perimetre = await perimetreDe(contexte);

  let candidat: PreparationPlacement["candidat"] = null;
  if (demande.candidatId) {
    const lu = await db.candidat.findUnique({
      where: { id: demande.candidatId, supprimeLe: null },
      include: { missions: MISSIONS_QUI_OCCUPENT },
    });
    if (!lu || refusSurPersonne(contexte, perimetre, lu)) return echecIntrouvable("Ce candidat n'existe plus.");
    candidat = { id: lu.id, nom: `${lu.prenom} ${lu.nom}`, typeContrat: lu.typeContrat };
  }

  let besoin: PreparationPlacement["besoin"] = null;
  if (demande.besoinId) {
    const lu = await db.besoin.findFirst({
      where: { AND: [{ id: demande.besoinId, supprimeLe: null }, filtreBesoins(perimetre)] },
      include: { compte: { select: { nom: true } } },
    });
    if (!lu) return echecIntrouvable("Ce besoin n'existe plus.");
    besoin = { id: lu.id, titre: lu.titre, client: lu.compte.nom, tjm: lu.tjmMax ?? lu.tjmMin, dateDebut: lu.dateDebut };
  }

  const [comptes, candidats, societes] = await Promise.all([
    besoin ? [] : listerOptionsComptes(perimetre),
    candidat
      ? []
      : db.candidat
          .findMany({
            where: {
              AND: [
                filtreVivier(perimetre),
                { archiveLe: null, supprimeLe: null, anonymiseLe: null, optOut: false, statut: { in: STATUTS_PLACABLES } },
              ],
            },
            orderBy: [{ nom: "asc" }, { prenom: "asc" }],
            select: { id: true, prenom: true, nom: true },
            take: 2000,
          })
          .then((liste) => liste.map((c) => ({ id: c.id, libelle: `${c.prenom} ${c.nom}` }))),
    societesPorteusesDe(contexte),
  ]);
  return reussite({
    candidat,
    besoin,
    comptes,
    candidats,
    societes: societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom })),
  });
}
