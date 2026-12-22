/**
 * =============================================================================
 *  Moteur d'import
 * =============================================================================
 *  Transforme les lignes d'un fichier en contacts et en entreprises.
 *
 *  RÈGLES DE DÉDOUBLONNAGE — c'est le cœur du sujet, car vos fichiers Evaboot
 *  se recoupent forcément d'une recherche à l'autre :
 *
 *    CONTACT   → clé = email (en minuscules). Si l'email existe déjà, la fiche
 *                est COMPLÉTÉE, jamais dupliquée, et jamais écrasée : on ne
 *                remplit que les champs actuellement vides. Une note saisie à
 *                la main ne peut donc pas être effacée par un import.
 *                Une ligne sans email est créée sans dédoublonnage possible.
 *
 *    ENTREPRISE→ clé = nom normalisé (sans accent, sans casse, sans espaces
 *                superflus), afin que « SOCIÉTÉ Générale » et
 *                « Societe Generale » ne fassent qu'une seule fiche.
 *
 *  RÈGLE RGPD ABSOLUE : un contact ayant exprimé une opposition (`optOut`) ne
 *  voit JAMAIS son statut réinitialisé par un import. Le réimporter ne doit pas
 *  pouvoir le faire réapparaître dans les campagnes.
 * =============================================================================
 */

import { codePostalDansUnTexte, codePostalImporte } from "@/lib/regions";
import { db } from "@/lib/db";
import { bmDeLaListe } from "@/lib/services/listes-actives";
import { refusDeComposition } from "@/lib/services/porte-des-listes";
import { FILTRES_COMPOSITION_PAR_DEFAUT, type FiltresComposition, type MotifComposition } from "@/lib/filtres-composition";
import { SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { nomComplet, normaliser } from "@/lib/utils";
import { cleEntreprise } from "@/lib/entreprises";
import { TYPES_COMPTE } from "@/lib/referentiels";
import { devinerSeniorite } from "@/lib/import/champs-importables";
import {
  champsACompleter,
  emailPlausible,
  normaliserUrl,
  lireReferentielLibre,
  preparerResolutionParCorrespondance,
  preparerSocietes,
  valeurChamp,
  numerosCorriges,
  rangerNumerosImportes,
  type Correspondance,
  type LigneEnErreur,
} from "@/lib/import/noyau-import";
import {
  CODES_SUIVI,
  EFFETS_SUIVI,
  classerLigne,
  dateDuCommentaire,
  lireNumeros,
  type CodeSuivi,
} from "@/lib/import/suivi-prospection";
import type { ClientTransaction } from "@/lib/services/journal";
import type { Contexte } from "@/lib/services/contexte";
import {
  chargerListeOpposition,
  MESSAGE_HOMONYME_POSSIBLE,
  MESSAGE_PERSONNE_OPPOSEE,
} from "@/lib/services/oppositions";
import { aLaPermission } from "@/lib/services/droits";
import { creerActivite } from "@/lib/services/activites";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
} from "@/lib/services/journal";

export type { Correspondance } from "@/lib/import/noyau-import";

export type ResultatImport = {
  lignesTotal: number;
  contactsCrees: number;
  contactsMaj: number;
  comptesCrees: number;
  lignesIgnorees: number;
  erreurs: LigneEnErreur[];
  /**
   * Anomalies non bloquantes : l'import a réussi, mais quelque chose mérite
   * d'être signalé (un Business Manager inconnu, par exemple).
   */
  avertissements: string[];
  /** Le compte rendu chiffré : ce que l'import a fait de chaque ligne. */
  rapport: LigneRapport[];
  /**
   * 18/12/2026 : les contacts que la porte d'une liste a tenus HORS de la
   * liste importée, nommés avec leur raison et leur case (`null` = opposition
   * ou archive). L'écran offre « Ajouter quand même » à ceux d'une case.
   */
  ecartesDeLaListe: { contactId: string; nom: string; raison: string; filtre: MotifComposition["filtre"] }[];
};

/**
 * Une ligne du compte rendu chiffré (correctif « import des panels »). Un
 * nombre, ce qu'il compte, et au besoin les noms qu'il recouvre : un total
 * sans détail ne se vérifie pas.
 */
export type LigneRapport = { libelle: string; nombre: number; detail?: string };

/** Libellé du motif d'une fiche née sans porteur. */
const MOTIFS_SANS_PORTEUR = {
  CHOISI: "non attribué, par choix dans la correspondance",
  INDISPONIBLE: "collaborateur absent ou inactif dans cette base",
  INCONNU: "valeur non reconnue",
} as const;

export async function executerImport({
  batchId,
  lignes,
  correspondance,
  proprietaireId,
  listeId,
  filtresListe = FILTRES_COMPOSITION_PAR_DEFAUT,
  entite,
  fonds = [],
  contexte,
  maintenant = new Date(),
}: {
  /** Les cases de la porte d'une liste (18/12/2026) ; absentes, leur défaut. */
  filtresListe?: FiltresComposition;
  batchId: string;
  lignes: string[][];
  /** Couleur de fond de chaque cellule, parallèle à `lignes` (lecteur de fichier). */
  fonds?: (string | null)[][];
  /** La société choisie à l'import, déjà vérifiée par le service. */
  entite?: string | null;
  /** L'heure de l'import : date d'opposition et d'enrichissement sans résultat. */
  maintenant?: Date;
  correspondance: Correspondance;
  /** Collaborateur à qui attribuer les fiches créées. */
  proprietaireId?: string | null;
  /** Liste de prospection dans laquelle verser les contacts importés. */
  listeId?: string | null;
  /**
   * Qui lance l'import. Chaque fiche créée, complétée ou restaurée est
   * consignée au journal des modifications avec l'origine « Import », dans la
   * même transaction que son écriture.
   */
  contexte: Contexte;
}): Promise<ResultatImport> {
  const resultat: ResultatImport = {
    lignesTotal: lignes.length,
    contactsCrees: 0,
    contactsMaj: 0,
    comptesCrees: 0,
    lignesIgnorees: 0,
    erreurs: [],
    avertissements: [],
    rapport: [],
    ecartesDeLaListe: [],
  };

  // --- Compteurs du compte rendu ---------------------------------------------
  const classement = new Map<CodeSuivi, number>();
  let classeesParCouleurSeule = 0;
  let statutsPoses = 0;
  /** Lignes RDV : P+ consignés, déjà connus, et ceux consignés au nom de qui importe. */
  let rendezVousConsignes = 0;
  let rendezVousDejaConnus = 0;
  let rendezVousAuNomDeQuiImporte = 0;
  let rendezVousDateDuCommentaire = 0;
  let oppositionsPosees = 0;
  let numerosSepares = 0;
  let numerosEnNotes = 0;
  let enrichissementsSansResultat = 0;
  let numerosIllisiblesCorriges = 0;
  let fichesAuxNumerosCorriges = 0;
  /** Fiches existantes sans porteur qui en ont reçu un (réimport). */
  let porteursDonnes = 0;
  /** Fiches qui, après cet import, n'ont TOUJOURS pas de porteur. */
  let fichesSansPorteur = 0;
  const etiquettesPosees = new Map<string, number>();
  const comptesEtiquetes = new Map<string, number>();
  /** Comptes déjà portés par une AUTRE société que celle choisie. */
  const comptesAutreSociete = new Set<string>();

  /** Couleur de la ligne : celle de la cellule « entreprise », sinon du nom. */
  const colonneCouleur = ["compte.nom", "nom", "prenom"]
    .map((cle) => Object.entries(correspondance).find(([, champ]) => champ === cle)?.[0])
    .find((index) => index !== undefined);

  /** Étiquettes par nom, créées au premier besoin (le nom est la clé). */
  const etiquettes = new Map<string, string>();
  async function idEtiquette(transaction: ClientTransaction, nomEtiquette: string): Promise<string> {
    const connue = etiquettes.get(nomEtiquette);
    if (connue) return connue;
    const tag = await transaction.tag.upsert({
      where: { nom: nomEtiquette },
      create: { nom: nomEtiquette },
      update: {},
      select: { id: true },
    });
    etiquettes.set(nomEtiquette, tag.id);
    return tag.id;
  }

  /**
   * Le rendez-vous d'une ligne « RDV ». Son AUTEUR est le BM de la ligne (le
   * porteur de la fiche après l'import) ; une fiche sans porteur le reçoit au
   * nom de qui importe — il faut quelqu'un dans la liste « Déjà rencontré »
   * duquel ranger le contact —, et le bilan le compte. Sa DATE est celle du
   * commentaire si elle s'y lit sans ambiguïté, sinon celle de l'import ; son
   * compte rendu, le commentaire. Aucune relance par défaut : on consigne un
   * fait passé, on ne décide pas d'une action à la place du BM.
   */
  async function consignerRendezVousDuPanel(
    contactId: string,
    compteId: string | null,
    porteur: string | null,
    commentaire: string | null,
    numeroLigne: number,
  ): Promise<void> {
    const fiche = await db.contact.findUnique({
      where: { id: contactId },
      select: { optOut: true, archiveLe: true },
    });
    // Un opposé n'a pas de rendez-vous à consigner (règle 4) ; un archivé non plus.
    if (!fiche || fiche.optOut || fiche.archiveLe) return;
    const dejaUn = await db.activite.findFirst({
      where: { contactId, etapeBusiness: "P_PLUS", archiveLe: null, NOT: { etatRendezVous: "ANNULE" } },
      select: { id: true },
    });
    if (dejaUn) {
      rendezVousDejaConnus++;
      return;
    }
    const auteur = porteur ?? contexte.utilisateurId;
    if (!auteur) {
      resultat.avertissements.push(`Ligne ${numeroLigne} : rendez-vous non consigné — aucun Business Manager à qui l'attribuer.`);
      return;
    }
    const lue = dateDuCommentaire(commentaire, maintenant);
    const entree = (avecCompte: boolean) => ({
      type: "RDV",
      sujet: "Rendez-vous (import du panel)",
      compteRendu: commentaire ?? undefined,
      dateActivite: (lue ?? maintenant).toISOString(),
      contactId,
      ...(avecCompte && compteId ? { compteId } : {}),
      auteurId: auteur,
    });
    let cree = await creerActivite(entree(true), contexte, undefined, maintenant, { sansRelanceParDefaut: true });
    // Le compte d'une autre société sans accès en écriture (règle 32) : le
    // rendez-vous reste celui du CONTACT, l'affichage retrouve son compte.
    if (!cree.succes && compteId) {
      cree = await creerActivite(entree(false), contexte, undefined, maintenant, { sansRelanceParDefaut: true });
    }
    if (!cree.succes) {
      resultat.avertissements.push(`Ligne ${numeroLigne} : rendez-vous non consigné — ${cree.message}`);
      return;
    }
    rendezVousConsignes++;
    if (!porteur) rendezVousAuNomDeQuiImporte++;
    if (lue) rendezVousDateDuCommentaire++;
  }

  /**
   * Pose une étiquette sur un contact, avec sa trace au journal dans la MÊME
   * transaction (règle 9) : le champ suivi « Étiquettes » compare la liste
   * triée avant et après. Une étiquette déjà posée ne réécrit rien.
   */
  async function etiqueterContact(contactId: string, nomEtiquette: string): Promise<void> {
    await db.$transaction(async (transaction) => {
      const tagId = await idEtiquette(transaction, nomEtiquette);
      const avant = await transaction.tagSurContact.findMany({
        where: { contactId },
        select: { tag: { select: { nom: true } } },
      });
      const noms = avant.map(({ tag }) => tag.nom);
      if (noms.includes(nomEtiquette)) return;
      await transaction.tagSurContact.create({ data: { tagId, contactId } });
      await journaliserModification(
        transaction,
        "CONTACT",
        contactId,
        { etiquettes: listeEtiquettes(noms) },
        { etiquettes: listeEtiquettes([...noms, nomEtiquette]) },
        contexte,
      );
      etiquettesPosees.set(nomEtiquette, (etiquettesPosees.get(nomEtiquette) ?? 0) + 1);
    });
  }

  /** Même chose sur un compte, une seule fois par compte et par import. */
  const comptesDejaEtiquetes = new Set<string>();
  async function etiqueterCompte(compteIdCible: string, nomEtiquette: string): Promise<void> {
    const cle = `${compteIdCible}|${nomEtiquette}`;
    if (comptesDejaEtiquetes.has(cle)) return;
    comptesDejaEtiquetes.add(cle);
    await db.$transaction(async (transaction) => {
      const tagId = await idEtiquette(transaction, nomEtiquette);
      const avant = await transaction.tagSurCompte.findMany({
        where: { compteId: compteIdCible },
        select: { tag: { select: { nom: true } } },
      });
      const noms = avant.map(({ tag }) => tag.nom);
      if (noms.includes(nomEtiquette)) return;
      await transaction.tagSurCompte.create({ data: { tagId, compteId: compteIdCible } });
      await journaliserModification(
        transaction,
        "COMPTE",
        compteIdCible,
        { etiquettes: listeEtiquettes(noms) },
        { etiquettes: listeEtiquettes([...noms, nomEtiquette]) },
        contexte,
      );
      comptesEtiquetes.set(nomEtiquette, (comptesEtiquetes.get(nomEtiquette) ?? 0) + 1);
    });
  }

  /**
   * Index « nom normalisé → identifiant du compte ».
   *
   * Il est préchargé avec TOUTES les entreprises déjà en base, en une seule
   * requête. Ce détail est capital : une comparaison SQL (`WHERE nom = ...`)
   * distinguerait « Société Générale » de « SOCIETE GENERALE » et créerait un
   * doublon à chaque nouveau fichier. En normalisant côté JavaScript (sans
   * accent, sans casse), on dédoublonne aussi bien À L'INTÉRIEUR d'un fichier
   * qu'ENTRE deux imports successifs.
   *
   * Coût : une requête de quelques milliers de lignes au démarrage, contre une
   * requête par ligne du fichier autrement.
   */
  const cacheComptes = new Map<string, string>();

  /**
   * LES COMPTES QU'ON NE DÉMARCHE PLUS (lot 9b) : ceux qui ont eu un D+, et
   * ceux marqués client. Leurs contacts ne sont pas rattachés à la liste de
   * prospection, même si le fichier les y range.
   *
   * L'ENSEMBLE GROSSIT PENDANT L'IMPORT : un compte créé par le fichier n'y
   * entre jamais (il est neuf, donc prospect), mais un compte EXISTANT
   * rencontré ligne après ligne doit être jugé une seule fois. On interroge
   * donc la base par PAQUETS, à la demande, et on retient la réponse —
   * deux mille lignes ne doivent pas faire deux mille requêtes.
   */
  // 18/12/2026 (« le CRM ne refuse rien tout seul, partout ») : les contacts
  // à verser dans la liste se RETIENNENT pendant l'import, puis passent en une
  // fois la porte commune (`refusDeComposition`) — opposition et archive, et
  // les cases choisies. Plus de refus « client », ni « une seule liste
  // active ». Chaque écarté est NOMMÉ au compte rendu.
  const versLaListe = new Set<string>();
  const bmDeLaListeImportee = listeId ? ((await bmDeLaListe(listeId))?.bmId ?? null) : null;

  /**
   * Vrai si ce contact peut entrer dans la liste de prospection demandée.
   *
   * UN SEUL ENDROIT POUR LES DEUX CAS — contact créé et contact mis à jour :
   * la première version posait le test sur la seule branche « création », et
   * un fichier qui recoupait des contacts existants les réintroduisait tous
   * dans la liste. C'est exactement le défaut que la règle veut empêcher.
   * Seule l'ESN concurrente se juge ici ; le reste passe la porte commune.
   */
  async function rattachableALaListe(compteIdDuContact: string | null): Promise<boolean> {
    if (!compteIdDuContact) return true;
    // UNE ESN CONCURRENTE NE SE PROSPECTE PAS (correctif « import des
    // panels », décision de Louis du 26/11/2026) : ses contacts sont créés,
    // jamais versés dans la liste, et le compte rendu la nomme.
    const esn = comptesEsn.get(compteIdDuContact);
    if (esn) {
      comptesEsnHorsListe.add(esn);
      return false;
    }
    return true;
  }

  /**
   * Entreprises archivées présentes dans l'index, avec leur nom.
   *
   * Elles sont indexées comme les autres : sinon, réimporter un contact d'une
   * entreprise archivée créerait un doublon de cette entreprise. Si une ligne
   * du fichier y rattache un contact, l'entreprise est RESTAURÉE — on ne
   * prospecte pas chez une société qu'on considère comme close — et
   * l'utilisateur en est averti en fin d'import.
   */
  const comptesArchives = new Map<string, string>();
  const comptesRestaures: string[] = [];

  /**
   * LOT 10a — « Déjà client avant le CRM ». La colonne n'est lue que si qui
   * importe porte la permission : un import ne doit pas être un détour pour
   * cocher une case réservée. NON DESTRUCTIF (règle 5) : un « oui » coche une
   * case vide, rien ne la décoche jamais.
   */
  const peutDeclarerClients = aLaPermission(contexte, "DECLARER_CLIENT_HISTORIQUE");
  const clientsHistoriquesIgnores = new Set<string>();
  const clientsHistoriquesDeclares = new Set<string>();

  const comptesExistants = await db.compte.findMany({
    select: { id: true, nom: true, archiveLe: true, entite: true, typeCompte: true },
    // Les fiches actives d'abord : face à deux homonymes, l'une active et
    // l'autre archivée, c'est l'active qui doit être retenue.
    orderBy: { archiveLe: { sort: "asc", nulls: "first" } },
  });
  /** Comptes « ESN / concurrent » rencontrés : id → nom. */
  const comptesEsn = new Map(
    comptesExistants.filter((compte) => compte.typeCompte === "ESN_CONCURRENT").map((compte) => [compte.id, compte.nom]),
  );
  const comptesEsnHorsListe = new Set<string>();
  /** Type de chaque compte connu : un import n'avertit que d'un type DIFFÉRENT. */
  const typeDesComptes = new Map(comptesExistants.map((compte) => [compte.id, compte.typeCompte]));
  /** Comptes créés par cet import avec un type demandé (ESN…) : nommés au compte rendu. */
  const comptesTypes: string[] = [];

  /**
   * LA MAISON-MÈRE SE CHERCHE AVEC TOLÉRANCE (`cleEntreprise` : forme
   * juridique, mot « groupe », accents, ponctuation) — la même clé que la
   * création d'un compte, pour ne jamais créer « Safran Groupe » à côté de
   * « SAFRAN ». Toute la base, toutes sociétés : le dédoublonnage est global
   * (règle 17). Les comptes actifs d'abord, comme l'index des noms.
   */
  const parCleTolerante = new Map<string, string>();
  for (const compte of comptesExistants) {
    const cle = cleEntreprise(compte.nom);
    if (cle && !parCleTolerante.has(cle)) parCleTolerante.set(cle, compte.id);
  }
  const rattachements: string[] = [];
  const maisonsMeresCreees: string[] = [];
  const rattachementsConserves: string[] = [];
  const rattachementsRefuses: string[] = [];
  const typesNonAppliques = new Set<string>();
  /** Une filiale n'est jugée qu'une fois par import. */
  const filialesTraitees = new Set<string>();

  /** La maison-mère nommée par le fichier : retrouvée, ou créée. */
  async function maisonMere(nomGroupe: string): Promise<{ id: string; nom: string; archiveLe: Date | null }> {
    const cle = cleEntreprise(nomGroupe);
    const connue = parCleTolerante.get(cle);
    if (connue) {
      return db.compte.findUniqueOrThrow({ where: { id: connue }, select: { id: true, nom: true, archiveLe: true } });
    }
    const cree = await db.$transaction(async (transaction) => {
      const compte = await transaction.compte.create({
        data: {
          nom: nomGroupe,
          pays: "France",
          statut: "PROSPECT",
          typeCompte: "CLIENT_FINAL",
          entite: societes.societeImport,
          proprietaireId: proprietaireParDefaut,
        },
        select: { id: true, nom: true, archiveLe: true },
      });
      await journaliserCreation(transaction, "COMPTE", compte.id, contexte);
      return compte;
    });
    resultat.comptesCrees++;
    maisonsMeresCreees.push(cree.nom);
    parCleTolerante.set(cle, cree.id);
    cacheComptes.set(normaliser(nomGroupe), cree.id);
    societeDesComptes.set(cree.id, societes.societeImport);
    nomDesComptes.set(cree.id, cree.nom);
    return cree;
  }

  /**
   * RATTACHE une filiale à sa maison-mère (`compteParentId`), sans jamais la
   * fusionner. Ne REMPLACE jamais un rattachement existant (règle 5), ne
   * touche pas un compte d'une autre société (règle 32), refuse un cycle — un
   * compte qui deviendrait l'ancêtre de lui-même ferait boucler
   * l'organigramme. Tout se journalise, tout se nomme au compte rendu.
   */
  async function rattacherAuGroupe(filialeId: string, nomGroupe: string): Promise<void> {
    if (filialesTraitees.has(filialeId)) return;
    filialesTraitees.add(filialeId);
    const actuel = await db.compte.findUniqueOrThrow({ where: { id: filialeId } });
    if (cleEntreprise(actuel.nom) === cleEntreprise(nomGroupe)) return;
    if (actuel.entite !== societes.societeImport) {
      // Déjà rattachée là où le fichier le dit (souvent par l'import de
      // l'autre société) : rien à signaler. Sinon, on ne la touche pas.
      if (actuel.compteParentId && actuel.compteParentId === parCleTolerante.get(cleEntreprise(nomGroupe))) return;
      rattachementsRefuses.push(`${actuel.nom} (compte d'une autre société)`);
      return;
    }
    const mere = await maisonMere(nomGroupe);
    // Une fiche archivée est en lecture seule : rien ne s'y rattache (règle 8).
    if (mere.archiveLe) {
      rattachementsRefuses.push(`${actuel.nom} → ${mere.nom} (maison-mère archivée)`);
      return;
    }
    if (actuel.compteParentId) {
      if (actuel.compteParentId !== mere.id) {
        rattachementsConserves.push(`${actuel.nom} (le fichier dit ${mere.nom})`);
      }
      return;
    }
    // Un cycle : la filiale serait déjà un ancêtre de sa future maison-mère.
    let ancetre: string | null = mere.id;
    for (let profondeur = 0; ancetre && profondeur < 50; profondeur++) {
      if (ancetre === filialeId) {
        rattachementsRefuses.push(`${actuel.nom} → ${mere.nom} (boucle dans les maisons-mères)`);
        return;
      }
      ancetre = (await db.compte.findUnique({ where: { id: ancetre }, select: { compteParentId: true } }))?.compteParentId ?? null;
    }
    await db.$transaction(async (transaction) => {
      const modifie = await transaction.compte.update({ where: { id: filialeId }, data: { compteParentId: mere.id } });
      await journaliserModification(transaction, "COMPTE", filialeId, actuel, modifie, contexte);
    });
    rattachements.push(`${actuel.nom} → ${mere.nom}`);
  }

  /** Société de chaque compte existant, pour nommer ceux d'une autre société. */
  const societeDesComptes = new Map(comptesExistants.map((compte) => [compte.id, compte.entite]));
  const nomDesComptes = new Map(comptesExistants.map((compte) => [compte.id, compte.nom]));
  for (const compte of comptesExistants) {
    const cle = normaliser(compte.nom);
    // En cas de doublon déjà présent en base, on retient le premier rencontré
    // plutôt que d'en créer un troisième.
    if (!cacheComptes.has(cle)) {
      cacheComptes.set(cle, compte.id);
      if (compte.archiveLe) comptesArchives.set(compte.id, compte.nom);
    }
  }

  /** Contacts archivés restaurés par cet import, signalés en fin d'import. */
  let contactsRestaures = 0;

  /**
   * Index de repli « identifiant d'entreprise → (nom normalisé → contact) ».
   *
   * POURQUOI : l'email est la clé de dédoublonnage idéale, mais FullEnrich ne
   * parvient pas toujours à en trouver un. Sans solution de repli, ces contacts
   * seraient recréés à CHAQUE réimport du même fichier.
   *
   * La clé de repli est « prénom + nom au sein d'une même entreprise ». Elle
   * n'est jamais utilisée hors d'une entreprise identifiée : deux homonymes
   * dans deux sociétés différentes restent bien deux personnes distinctes.
   *
   * Chargement paresseux : on n'interroge la base que pour les entreprises
   * réellement concernées par une ligne sans email.
   */
  const cacheContactsSansEmail = new Map<string, Map<string, string>>();

  async function chercherParNom(
    compteIdCible: string,
    prenomCible: string,
    nomCible: string,
  ): Promise<string | null> {
    let index = cacheContactsSansEmail.get(compteIdCible);

    if (!index) {
      const contacts = await db.contact.findMany({
        where: { compteId: compteIdCible },
        select: { id: true, prenom: true, nom: true },
      });
      index = new Map(
        contacts.map((c) => [normaliser(`${c.prenom} ${c.nom}`), c.id]),
      );
      cacheContactsSansEmail.set(compteIdCible, index);
    }

    return index.get(normaliser(`${prenomCible} ${nomCible}`)) ?? null;
  }

  /**
   * PORTEUR DES FICHES CRÉÉES (décision de Louis du 18/12/2026) : celui que
   * désigne la colonne « BM » du fichier, sinon l'option « Attribuer à »
   * choisie à l'écran, sinon PERSONNE — la fiche naît libre (règle 17), comme
   * au réimport (règle 5). Jamais le repli sur la personne qui importe :
   * attribuer à qui importe une fiche qui n'est pas la sienne ne se remarque
   * pas, une fiche libre se réattribue depuis « Porteurs des comptes ».
   */
  const proprietaires = await preparerResolutionParCorrespondance(proprietaireId ?? null);
  const proprietaireParDefaut = proprietaireId ?? null;
  // Lot 9d : la société des comptes créés, et celle de chaque contact (règle
  // 32). Depuis le correctif « import des panels », celle CHOISIE à l'import.
  const societes = await preparerSocietes(contexte, entite);

  // Lot I6 : la liste d'opposition qui survit à l'effacement (règle 4),
  // chargée UNE fois. Illisible (clé absente ou changée alors qu'elle n'est
  // pas vide), elle fait écarter chaque ligne : importer sans pouvoir la
  // vérifier ferait renaître des personnes opposées.
  const listeOpposition = await chargerListeOpposition();
  let lignesOpposees = 0;

  for (const [index, ligne] of lignes.entries()) {
    // +2 : l'utilisateur compte à partir de 1, et la ligne 1 est l'en-tête.
    const numeroLigne = index + 2;

    try {
      const prenom = valeurChamp(ligne, correspondance, "prenom");
      const nom = valeurChamp(ligne, correspondance, "nom");

      if (!prenom && !nom) {
        resultat.lignesIgnorees++;
        resultat.erreurs.push({
          ligne: numeroLigne,
          motif: "Ni prénom ni nom : ligne ignorée.",
        });
        continue;
      }

      // Une personne opposée dont la fiche a été effacée ne revient pas, pas
      // même son entreprise : la ligne est écartée AVANT toute écriture.
      const numerosBruts = lireNumeros(valeurChamp(ligne, correspondance, "mobile"));
      const coordonnees = {
        email: valeurChamp(ligne, correspondance, "email"),
        emailPerso: valeurChamp(ligne, correspondance, "emailPerso"),
        ...rangerNumerosImportes({
          telephone: valeurChamp(ligne, correspondance, "telephone"),
          mobile: numerosBruts.mobile,
          mobilePerso: valeurChamp(ligne, correspondance, "mobilePerso") ?? numerosBruts.mobilePerso,
        }),
        linkedinUrl: valeurChamp(ligne, correspondance, "linkedinUrl"),
        prenom,
        nom,
        // Le compte s'il existe déjà : une entreprise qu'il faudrait créer
        // n'a jamais porté de fiche effacée.
        compteId: (() => {
          const entreprise = valeurChamp(ligne, correspondance, "compte.nom");
          return entreprise ? (cacheComptes.get(normaliser(entreprise)) ?? null) : null;
        })(),
      };
      if (!listeOpposition.succes) {
        resultat.lignesIgnorees++;
        resultat.erreurs.push({ ligne: numeroLigne, motif: listeOpposition.message });
        continue;
      }
      const natures = listeOpposition.donnees.correspondances(coordonnees);
      if (natures.length > 0) {
        resultat.lignesIgnorees++;
        lignesOpposees++;
        // Un nom seul peut être un homonyme : un administrateur RGPD le crée
        // à la main, avec un motif. Un import ne décide pas pour lui.
        const nomSeul = natures.every((nature) => nature === "NOM_COMPTE");
        resultat.erreurs.push({ ligne: numeroLigne, motif: nomSeul ? MESSAGE_HOMONYME_POSSIBLE : MESSAGE_PERSONNE_OPPOSEE });
        continue;
      }

      // Porteur de la ligne : la colonne « BM » du fichier prime sur le choix
      // global « Attribuer à » ; ni l'un ni l'autre, personne (18/12/2026). Il
      // vaut pour le compte créé comme pour le contact.
      const valeurBm = valeurChamp(ligne, correspondance, "proprietaire");
      const proprietaireLigne = proprietaires.resoudre(valeurBm);

      // -----------------------------------------------------------------------
      //  1. Entreprise
      // -----------------------------------------------------------------------
      let compteId: string | null = null;
      const nomEntreprise = valeurChamp(ligne, correspondance, "compte.nom");
      const typeDemande = lireReferentielLibre(valeurChamp(ligne, correspondance, "compte.typeCompte"), TYPES_COMPTE, {
        esn: "ESN_CONCURRENT",
        concurrent: "ESN_CONCURRENT",
      });

      if (nomEntreprise) {
        const cle = normaliser(nomEntreprise);
        // MÊME CLÉ TOLÉRANTE = MÊME ENTREPRISE (décision du 25/11/2026,
        // `cleEntreprise`) : « Maison Mère SA » retrouve la maison-mère « Maison
        // Mère » qu'une ligne précédente vient de créer depuis la colonne
        // GROUPE — constaté en recette le 26/11/2026, où l'import en faisait
        // deux comptes. La comparaison stricte reste le premier essai.
        const depuisIndex = cacheComptes.get(cle) ?? parCleTolerante.get(cleEntreprise(nomEntreprise));
        if (depuisIndex) cacheComptes.set(cle, depuisIndex);

        const clientHistorique = estUnOui(valeurChamp(ligne, correspondance, "compte.dejaClientAvantCrm"));
        if (clientHistorique && !peutDeclarerClients) clientsHistoriquesIgnores.add(nomEntreprise);
        const declarerClient = clientHistorique && peutDeclarerClients;

        if (depuisIndex) {
          compteId = depuisIndex;
          // Le type d'un compte EXISTANT ne change pas par import (règle 5).
          if (typeDemande && typeDemande !== (typeDesComptes.get(compteId) ?? "CLIENT_FINAL")) {
            typesNonAppliques.add(nomEntreprise);
          }
          const societeDuCompte = societeDesComptes.get(compteId);
          if (societeDuCompte && societeDuCompte !== societes.societeImport) {
            comptesAutreSociete.add(nomDesComptes.get(compteId) ?? nomEntreprise);
          }

          if (declarerClient && !clientsHistoriquesDeclares.has(compteId)) {
            const idCompte = compteId;
            await db.$transaction(async (transaction) => {
              const actuel = await transaction.compte.findUnique({ where: { id: idCompte } });
              if (!actuel || actuel.dejaClientAvantCrm) return;
              const modifie = await transaction.compte.update({
                where: { id: idCompte },
                data: { dejaClientAvantCrm: true },
              });
              await journaliserModification(transaction, "COMPTE", idCompte, actuel, modifie, contexte);
            });
            clientsHistoriquesDeclares.add(compteId);
          }

          const nomArchive = comptesArchives.get(compteId);
          if (nomArchive !== undefined) {
            const idRestaure = compteId;
            await db.$transaction(async (transaction) => {
              await transaction.compte.update({
                where: { id: idRestaure },
                data: { archiveLe: null, archiveParId: null },
              });
              await journaliserArchivage(
                transaction,
                "COMPTE",
                idRestaure,
                "RESTAURATION",
                contexte,
              );
            });
            comptesArchives.delete(compteId);
            comptesRestaures.push(nomArchive);
          }
        } else {
          // Absente de l'index : cette entreprise n'existe nulle part, on la crée.
          const cree = await db.$transaction(async (transaction) => {
            const compte = await transaction.compte.create({
              data: {
                nom: nomEntreprise,
                siteWeb: normaliserUrl(valeurChamp(ligne, correspondance, "compte.siteWeb")),
                linkedinUrl: normaliserUrl(
                  valeurChamp(ligne, correspondance, "compte.linkedinUrl"),
                ),
                secteur: valeurChamp(ligne, correspondance, "compte.secteur"),
                effectif: valeurChamp(ligne, correspondance, "compte.effectif"),
                siren:
                  valeurChamp(ligne, correspondance, "compte.siren")?.replace(/\s/g, "") ?? null,
                ville: valeurChamp(ligne, correspondance, "compte.ville"),
                codePostal: valeurChamp(ligne, correspondance, "compte.codePostal"),
                pays: valeurChamp(ligne, correspondance, "compte.pays") ?? "France",
                statut: "PROSPECT",
                typeCompte: typeDemande ?? "CLIENT_FINAL",
                dejaClientAvantCrm: declarerClient,
                entite: societes.societeImport,
                proprietaireId: proprietaireLigne,
              },
              select: { id: true },
            });
            await journaliserCreation(transaction, "COMPTE", compte.id, contexte);
            return compte;
          });

          compteId = cree.id;
          resultat.comptesCrees++;
          parCleTolerante.set(cleEntreprise(nomEntreprise), cree.id);
          societeDesComptes.set(cree.id, societes.societeImport);
          nomDesComptes.set(cree.id, nomEntreprise);
          typeDesComptes.set(cree.id, typeDemande ?? "CLIENT_FINAL");
          if (typeDemande === "ESN_CONCURRENT") comptesEsn.set(cree.id, nomEntreprise);
          if (typeDemande && typeDemande !== "CLIENT_FINAL") comptesTypes.push(nomEntreprise);
          // On alimente l'index au fil de l'eau : les lignes suivantes qui
          // citent la même entreprise la retrouveront sans requête.
          cacheComptes.set(cle, compteId);
        }
      }

      // Sa maison-mère, si le fichier la nomme : rattachée, jamais fusionnée.
      const nomGroupe = valeurChamp(ligne, correspondance, "compte.groupe");
      if (nomGroupe && compteId) await rattacherAuGroupe(compteId, nomGroupe);

      // -----------------------------------------------------------------------
      //  2. Contact
      // -----------------------------------------------------------------------
      const email = emailPlausible(valeurChamp(ligne, correspondance, "email"));

      // Le suivi du panel : la colonne « S » d'abord, la couleur ensuite.
      const couleur = colonneCouleur !== undefined ? (fonds[index]?.[Number(colonneCouleur)] ?? null) : null;
      const suivi = classerLigne(valeurChamp(ligne, correspondance, "suivi"), couleur);
      const effet = suivi ? EFFETS_SUIVI[suivi.code] : null;
      if (suivi) {
        classement.set(suivi.code, (classement.get(suivi.code) ?? 0) + 1);
        if (suivi.parCouleur) classeesParCouleurSeule++;
      }

      // Les numéros : « x » = enrichissement tenté sans résultat, « Perso :
      // … / Pro : … » séparés, le reste gardé pour les notes.
      const numeros = lireNumeros(valeurChamp(ligne, correspondance, "mobile"));
      if (numeros.separes) numerosSepares++;
      if (numeros.autres.length > 0) numerosEnNotes++;
      if (numeros.sansResultat) enrichissementsSansResultat++;
      const notes = [
        valeurChamp(ligne, correspondance, "notes"),
        numeros.autres.length > 0 ? `Autres numéros (import) : ${numeros.autres.join(" / ")}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      const donneesContact = {
        prenom: prenom ?? "",
        nom: nom ?? "",
        email,
        emailPerso: emailPlausible(valeurChamp(ligne, correspondance, "emailPerso")),
        ...rangerNumerosImportes({
          telephone: valeurChamp(ligne, correspondance, "telephone"),
          mobile: numeros.mobile,
          mobilePerso: valeurChamp(ligne, correspondance, "mobilePerso") ?? numeros.mobilePerso,
        }),
        enrichiSansResultatLe: numeros.sansResultat ? maintenant : null,
        linkedinUrl: normaliserUrl(valeurChamp(ligne, correspondance, "linkedinUrl")),
        intitulePoste: valeurChamp(ligne, correspondance, "intitulePoste"),
        departement: valeurChamp(ligne, correspondance, "departement"),
        localisation: valeurChamp(ligne, correspondance, "localisation"),
        // 21/12/2026 (lot « Territoires ») : la colonne dédiée, sinon un code
        // postal lu SANS AMBIGUÏTÉ dans la localisation (« 31000 Toulouse »).
        // Vide plutôt qu'inventé (règle 3) ; une fiche qui en a un le garde
        // (règle 5, `champsACompleter`).
        codePostal:
          codePostalImporte(valeurChamp(ligne, correspondance, "codePostal")) ??
          codePostalDansUnTexte(valeurChamp(ligne, correspondance, "localisation")),
        notes: notes || null,
        seniorite:
          devinerSeniorite(valeurChamp(ligne, correspondance, "seniorite")) ??
          // Faute de colonne dédiée, on déduit la séniorité de l'intitulé de
          // poste : dans les exports Sales Navigator, c'est la norme.
          devinerSeniorite(valeurChamp(ligne, correspondance, "intitulePoste")),
        compteId,
      };

      /**
       * LE PORTEUR QU'UNE FICHE EXISTANTE SANS PORTEUR PEUT RECEVOIR (correctif
       * du 26/11/2026) : celui que DÉSIGNE le fichier — la colonne BM — ou
       * l'option « Attribuer à » choisie à l'écran. Jamais le repli implicite
       * sur la personne qui importe : une fiche sans porteur peut l'être par
       * décision, et un réimport ne doit pas la lui donner en silence.
       */
      const porteurDesigne = valeurBm ? proprietaireLigne : (proprietaireId ?? null);

      // Recherche d'un contact déjà présent, par ordre de fiabilité
      // décroissante : l'email d'abord, le couple nom/entreprise ensuite.
      const champsExistant = { id: true, optOut: true, archiveLe: true } as const;
      let contactEcrit: string;
      /** Le porteur de la fiche après cette ligne : l'auteur de repli d'un RDV. */
      let porteurDeLaFiche: string | null = null;
      let existant = email
        ? await db.contact.findUnique({ where: { email }, select: champsExistant })
        : null;

      if (!existant && !email && compteId) {
        const idParNom = await chercherParNom(compteId, prenom ?? "", nom ?? "");
        if (idParNom) {
          existant = await db.contact.findUnique({
            where: { id: idParNom },
            select: champsExistant,
          });
        }
      }

      // RÈGLE RGPD : un contact archivé ET opposé au démarchage n'est jamais
      // réactivé par un import. Sa fiche n'est pas touchée du tout.
      if (existant?.archiveLe && existant.optOut) {
        resultat.lignesIgnorees++;
        resultat.erreurs.push({
          ligne: numeroLigne,
          motif:
            "Contact archivé et opposé au démarchage : il n'est pas réactivé par l'import.",
        });
        continue;
      }

      if (existant) {
        // --- Mise à jour non destructive ---
        const actuel = await db.contact.findUniqueOrThrow({
          where: { id: existant.id },
          include: SOCIETES_DU_CONTACT,
        });
        // LES SOCIÉTÉS SANS ÉCRASER (règle 5, 11/12/2026) : un jeu posé à la
        // main ne se touche JAMAIS ; il ne se complète que s'il est vide.
        const societesAPoser =
          actuel.societes.length === 0 ? [await societes.duContact(actuel.compteId ?? donneesContact.compteId)] : [];

        // On ne remplit QUE ce qui est vide aujourd'hui — ou un numéro
        // illisible, qu'un ancien import a posé (`champsACompleter`).
        const aCompleter = champsACompleter(actuel, donneesContact);
        const corriges = numerosCorriges(actuel, aCompleter);
        if (corriges > 0) {
          numerosIllisiblesCorriges += corriges;
          fichesAuxNumerosCorriges++;
        }

        // LE SUIVI DU FICHIER, SANS ÉCRASER (règle 5) : un statut ne se pose
        // que sur un contact encore « À contacter » — un statut travaillé dans
        // le CRM est plus récent que le fichier. L'OPPOSITION, elle, se pose
        // toujours et ne s'enlève jamais : c'est une protection (règle 4).
        if (effet?.statut && actuel.statut === "A_CONTACTER") {
          aCompleter.statut = effet.statut;
          statutsPoses++;
        }
        if (effet?.opposition && !actuel.optOut) {
          aCompleter.optOut = true;
          aCompleter.optOutLe = maintenant;
          oppositionsPosees++;
        }

        // UN PORTEUR VIDE EST UN CHAMP VIDE (règle 5) : le réimport le
        // remplit, et ne remplace JAMAIS un porteur existant. Sans cela, une
        // fiche née sans porteur le restait alors que son BM était désormais
        // reconnu — constaté en recette le 26/11/2026.
        if (!actuel.proprietaireId && porteurDesigne) {
          aCompleter.proprietaireId = porteurDesigne;
          porteursDonnes++;
        }
        if (!actuel.proprietaireId && !porteurDesigne) fichesSansPorteur++;

        // Un contact archivé présent dans le fichier redevient actif : le
        // fichier atteste qu'il est de nouveau une cible de prospection.
        // (Le cas d'un contact archivé ET opposé a été écarté plus haut.)
        const restaure = existant.archiveLe !== null;
        if (restaure) {
          aCompleter.archiveLe = null;
          aCompleter.archiveParId = null;
        }

        if (Object.keys(aCompleter).length > 0 || societesAPoser.length > 0) {
          await db.$transaction(async (transaction) => {
            const complete = await transaction.contact.update({
              where: { id: actuel.id },
              data: aCompleter,
            });
            if (societesAPoser.length > 0) {
              await transaction.contactSociete.createMany({
                data: societesAPoser.map((societeCode) => ({ contactId: actuel.id, societeCode })),
                skipDuplicates: true,
              });
              await journaliserModification(
                transaction,
                "CONTACT",
                actuel.id,
                { societesContact: "" },
                { societesContact: societesAPoser.join(", ") },
                contexte,
              );
            }
            // Deux événements distincts au journal : la restauration, puis
            // les champs complétés (l'archivage n'est pas un champ suivi).
            if (restaure) {
              await journaliserArchivage(
                transaction,
                "CONTACT",
                actuel.id,
                "RESTAURATION",
                contexte,
              );
            }
            await journaliserModification(
              transaction,
              "CONTACT",
              actuel.id,
              actuel,
              complete,
              contexte,
            );
          });
          if (restaure) contactsRestaures++;
        }
        resultat.contactsMaj++;

        contactEcrit = existant.id;
        porteurDeLaFiche = actuel.proprietaireId ?? (aCompleter.proprietaireId ? porteurDesigne : null);

        // Rattachement à la liste : retenu ici, jugé en fin d'import par la
        // porte commune (l'opposition que CE fichier vient de poser comprise).
        if (listeId && (await rattachableALaListe(compteId ?? null))) versLaListe.add(existant.id);
      } else {
        // --- Création ---
        const cree = await db.$transaction(async (transaction) => {
          const contact = await transaction.contact.create({
            data: {
              ...donneesContact,
              // À sa naissance, la société de son compte (11/12/2026) : la
              // liaison décide ; `entite`, dépréciée, ne sert qu'au NOT NULL.
              ...(await (async () => {
                const societe = await societes.duContact(donneesContact.compteId);
                return { entite: societe, societes: { create: [{ societeCode: societe }] } };
              })()),
              statut: effet?.statut ?? "A_CONTACTER",
              optOut: Boolean(effet?.opposition),
              optOutLe: effet?.opposition ? maintenant : null,
              source: "IMPORT_EXCEL",
              dateCollecte: maintenant,
              proprietaireId: proprietaireLigne,
              importBatchId: batchId,
            },
            select: { id: true },
          });
          await journaliserCreation(transaction, "CONTACT", contact.id, contexte);
          return contact;
        });
        resultat.contactsCrees++;
        contactEcrit = cree.id;
        porteurDeLaFiche = proprietaireLigne;
        if (!proprietaireLigne) fichesSansPorteur++;
        if (effet?.statut) statutsPoses++;
        if (effet?.opposition) oppositionsPosees++;

        // On tient l'index de repli à jour : sans cela, une seconde ligne
        // portant le même nom dans le même fichier créerait un doublon.
        if (compteId) {
          const index = cacheContactsSansEmail.get(compteId);
          if (index) {
            index.set(normaliser(`${prenom ?? ""} ${nom ?? ""}`), cree.id);
          }
        }

        if (listeId && (await rattachableALaListe(compteId ?? null))) versLaListe.add(cree.id);
      }

      // Les étiquettes du suivi : sur le contact, et sur son compte quand un
      // prestataire y a été croisé.
      if (effet?.etiquetteContact) await etiqueterContact(contactEcrit, effet.etiquetteContact);
      if (effet?.etiquetteCompte && compteId) await etiqueterCompte(compteId, effet.etiquetteCompte);

      // UNE LIGNE « RDV » EST UN RENDEZ-VOUS, PAS UN STATUT (22/12/2026,
      // décision de Louis). On le CONSIGNE en P+ par le service ordinaire —
      // droits, journal, « Déjà rencontré » de son auteur (règle 79), donc hors
      // de toute prospection à froid (règle 94), et le statut qui suit (règle
      // 85 : « Rencontré » s'il a eu lieu, et jamais un refus remplacé). JAMAIS
      // DEUX FOIS (règle 5) : un contact qui a déjà un rendez-vous non annulé
      // n'en reçoit pas un de plus — réimporter le panel ne refait rien.
      if (effet?.rendezVous) {
        await consignerRendezVousDuPanel(
          contactEcrit,
          compteId ?? null,
          porteurDeLaFiche,
          valeurChamp(ligne, correspondance, "notes"),
          numeroLigne,
        );
      }
    } catch (erreur) {
      // Une ligne fautive ne doit jamais interrompre l'import des 499 autres :
      // on la consigne et on continue.
      resultat.lignesIgnorees++;
      resultat.erreurs.push({
        ligne: numeroLigne,
        motif: erreur instanceof Error ? erreur.message : "Erreur inconnue.",
      });
    }
  }

  if (clientsHistoriquesIgnores.size > 0) {
    resultat.avertissements.push(
      `Colonne « Déjà client avant le CRM » non appliquée — votre habilitation ne permet pas de déclarer un client historique : ${[...clientsHistoriquesIgnores].join(", ")}.`,
    );
  }

  // LA PORTE D'UNE LISTE, en une fois : les retenus qui passent entrent ;
  // chaque écarté est NOMMÉ — jamais compté en silence : un import qui annonce
  // « 312 contacts ajoutés » sans dire qu'il en a écarté quarante fait croire
  // à une liste complète.
  if (listeId && versLaListe.size > 0) {
    const ids = [...versLaListe];
    const refus = await refusDeComposition(ids, filtresListe, bmDeLaListeImportee, maintenant, { listeId });
    const entrants = ids.filter((id) => !refus.has(id));
    for (let debut = 0; debut < entrants.length; debut += 1_000) {
      await db.contactDansListe.createMany({
        data: entrants.slice(debut, debut + 1_000).map((contactId) => ({ contactId, listeId })),
        skipDuplicates: true,
      });
    }
    if (refus.size > 0) {
      const noms = await db.contact.findMany({ where: { id: { in: [...refus.keys()] } }, select: { id: true, prenom: true, nom: true } });
      const nomDe = new Map(noms.map((c) => [c.id, nomComplet(c.prenom, c.nom)]));
      resultat.ecartesDeLaListe = [...refus].map(([contactId, motif]) => ({
        contactId,
        nom: nomDe.get(contactId) ?? "Contact",
        raison: motif.raison,
        filtre: motif.filtre,
      }));
      resultat.avertissements.push(
        `Non ajoutés à la liste : ${resultat.ecartesDeLaListe.map((e) => `${e.nom} — ${e.raison}`).join(" ; ")}. Leurs fiches ont bien été créées ou complétées.`,
      );
    }
  }

  if (comptesRestaures.length > 0) {
    resultat.avertissements.push(
      `Entreprise(s) archivée(s) restaurée(s) parce que le fichier y rattache des contacts : ${comptesRestaures.join(", ")}.`,
    );
  }

  if (contactsRestaures > 0) {
    resultat.avertissements.push(
      `${contactsRestaures} contact(s) archivé(s) restauré(s) parce qu'ils figurent dans le fichier.`,
    );
  }

  if (proprietaires.nonAttribues.size > 0) {
    resultat.avertissements.push(
      `Fiches créées sans porteur (seule la direction les voit, et les réattribue depuis l'organigramme) : ${[
        ...proprietaires.nonAttribues,
      ]
        .map(([valeur, { motif, lignes: nombre }]) => `« ${valeur} » — ${MOTIFS_SANS_PORTEUR[motif]} (${nombre} ligne${nombre > 1 ? "s" : ""})`)
        .join(" ; ")}.`,
    );
  }

  if (comptesAutreSociete.size > 0) {
    // Décision de Louis (25/11/2026) : rien n'est tranché en silence. Un
    // compte n'a qu'une société ; ses nouveaux contacts la suivent (règle 32).
    resultat.avertissements.push(
      `Entreprises déjà suivies par une autre société que celle choisie — leurs contacts y ont été rattachés : ${[
        ...comptesAutreSociete,
      ]
        .sort((a, b) => a.localeCompare(b, "fr"))
        .join(", ")}. Accordez un accès partagé si l'autre société doit les voir.`,
    );
  }

  // --- Compte rendu chiffré ----------------------------------------------------
  const rapport = resultat.rapport;
  for (const code of CODES_SUIVI) {
    const nombre = classement.get(code) ?? 0;
    if (nombre > 0) rapport.push({ libelle: `Suivi « ${code} » — ${EFFETS_SUIVI[code].libelle}`, nombre });
  }
  if (classement.size > 0) {
    rapport.push({ libelle: "Dont lignes classées par leur seule couleur", nombre: classeesParCouleurSeule });
  }
  rapport.push(
    { libelle: "Statuts posés (contacts encore « À contacter »)", nombre: statutsPoses },
    { libelle: "Oppositions au démarchage posées", nombre: oppositionsPosees },
    { libelle: "Rendez-vous consignés (P+, contact déjà rencontré)", nombre: rendezVousConsignes },
    { libelle: "dont datés par le commentaire", nombre: rendezVousDateDuCommentaire },
    { libelle: "dont au nom de qui importe (fiche sans porteur)", nombre: rendezVousAuNomDeQuiImporte },
    { libelle: "Rendez-vous déjà consignés (rien de refait)", nombre: rendezVousDejaConnus },
    // Lot I6 : personnes opposées dont la fiche a été effacée — elles ne
    // reviennent pas par un fichier.
    { libelle: "Lignes écartées : personnes opposées au démarchage, fiches effacées", nombre: lignesOpposees },
  );
  for (const [nomEtiquette, nombre] of etiquettesPosees) {
    rapport.push({ libelle: `Contacts étiquetés « ${nomEtiquette} »`, nombre });
  }
  for (const [nomEtiquette, nombre] of comptesEtiquetes) {
    rapport.push({ libelle: `Comptes étiquetés « ${nomEtiquette} »`, nombre });
  }
  rapport.push(
    { libelle: "FullEnrich tenté sans résultat (« x »)", nombre: enrichissementsSansResultat },
    { libelle: "Numéros séparés perso / pro", nombre: numerosSepares },
    { libelle: "Numéros supplémentaires gardés en notes", nombre: numerosEnNotes },
    // 14/12/2026 : un numéro stocké illisible (« x », tronqué) se remplace.
    { libelle: "Numéros illisibles remplacés par ceux du fichier", nombre: numerosIllisiblesCorriges },
    { libelle: "Fiches dont un numéro illisible a été remplacé", nombre: fichesAuxNumerosCorriges },
  );
  // Ce qui est VRAI dans la base après l'import, pas ce que la colonne BM
  // disait : une ligne « Nicolas » sur une fiche qui a déjà un porteur ne
  // laisse personne sans porteur.
  rapport.push({
    libelle: "Porteurs donnés à des fiches qui n'en avaient pas",
    nombre: porteursDonnes,
  });
  rapport.push({
    libelle: "Fiches sans porteur après l'import",
    nombre: fichesSansPorteur,
    detail: [...proprietaires.nonAttribues.keys()].join(", ") || undefined,
  });
  rapport.push({
    libelle: "Entreprises déjà suivies par une autre société",
    nombre: comptesAutreSociete.size,
    detail: [...comptesAutreSociete].join(", ") || undefined,
  });
  if (rattachements.length + maisonsMeresCreees.length + rattachementsConserves.length + rattachementsRefuses.length > 0) {
    rapport.push(
      { libelle: "Filiales rattachées à leur maison-mère", nombre: rattachements.length, detail: rattachements.join(" ; ") || undefined },
      { libelle: "Maisons-mères créées", nombre: maisonsMeresCreees.length, detail: maisonsMeresCreees.join(", ") || undefined },
      {
        libelle: "Rattachements existants conservés",
        nombre: rattachementsConserves.length,
        detail: rattachementsConserves.join(" ; ") || undefined,
      },
      { libelle: "Rattachements refusés", nombre: rattachementsRefuses.length, detail: rattachementsRefuses.join(" ; ") || undefined },
    );
  }
  if (comptesTypes.length > 0) {
    // Visible même sans liste : le type posé se lit au compte rendu, pas
    // seulement à travers les contacts qu'il a tenus hors d'une liste.
    rapport.push({ libelle: "Entreprises créées avec un type de compte (ESN…)", nombre: comptesTypes.length, detail: comptesTypes.join(", ") });
  }
  if (comptesEsnHorsListe.size > 0) {
    resultat.avertissements.push(
      `Non ajoutés à la liste de prospection, car ce sont des ESN concurrentes : ${[...comptesEsnHorsListe].join(", ")}. Leurs fiches ont bien été créées ou complétées.`,
    );
  }
  if (typesNonAppliques.size > 0) {
    resultat.avertissements.push(
      `Type de compte non appliqué à des entreprises qui existaient déjà (un import ne le change pas) : ${[...typesNonAppliques].join(", ")}.`,
    );
  }

  return resultat;
}

/**
 * « Oui » dans une cellule : oui, o, x, vrai, true, 1, yes. Tout le reste —
 * vide compris — vaut non. Une case ne se coche pas sur un doute.
 */
function estUnOui(valeur: string | null): boolean {
  if (!valeur) return false;
  return ["oui", "o", "x", "vrai", "true", "1", "yes", "y"].includes(valeur.trim().toLowerCase());
}

/** Les étiquettes d'une fiche, triées, comme le journal les compare. */
function listeEtiquettes(noms: string[]): string | null {
  return noms.length > 0 ? [...noms].sort((a, b) => a.localeCompare(b, "fr")).join(", ") : null;
}
