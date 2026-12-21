/**
 * =============================================================================
 *  Service — Imports de fichiers
 * =============================================================================
 *  L'import se déroule en deux temps, volontairement :
 *
 *    1. `analyserFichier`  — le fichier est enregistré, ses en-têtes lus, et une
 *                            correspondance de colonnes est PROPOSÉE.
 *    2. `confirmerImport`  — après validation (et éventuelle correction) de la
 *                            correspondance par l'utilisateur, les données sont
 *                            écrites en base.
 *
 *  Rien n'est jamais écrit sans passer par l'étape 2. C'est ce qui évite de
 *  polluer la base avec un fichier mal formaté — un import raté se répare
 *  beaucoup moins facilement qu'il ne se prévient.
 *
 *  Un lot porte sur un OBJET, choisi au dépôt : des contacts ou des
 *  candidats. L'objet décide des champs proposés, du droit exigé et du moteur
 *  qui écrit. Les règles de dédoublonnage et de non-écrasement vivent dans
 *  `src/lib/import/moteur-import.ts` (contacts) et
 *  `src/lib/import/moteur-import-candidats.ts` (candidats) ; ce service en
 *  orchestre le cycle de vie.
 * =============================================================================
 */

import { db } from "@/lib/db";
import {
  lireFichier,
  enregistrerFichierDepose,
  supprimerFichierDepose,
  cheminFichierImport,
  verifierFichier,
} from "@/lib/import/lecteur-fichier";
import {
  NON_ATTRIBUE,
  champsDeLObjet,
  proposerCorrespondance,
} from "@/lib/import/champs-importables";
import { executerImport } from "@/lib/import/moteur-import";
import { executerImportCandidats } from "@/lib/import/moteur-import-candidats";
import { executerImportSignaux } from "@/lib/import/moteur-import-signaux";
import type { Correspondance } from "@/lib/import/noyau-import";
import { lireObjetImport, type ObjetImport } from "@/lib/referentiels";
import { schemaConfirmationImport } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { choisirSocieteDuCandidat, choisirSocietePorteuse } from "@/lib/services/societes";
import type { LigneRapport, ResultatImport } from "@/lib/import/moteur-import";
import { correspondAuxInitiales } from "@/lib/import/suivi-prospection";
import { normaliser } from "@/lib/utils";


/**
 * Au-delà de ce nombre de valeurs distinctes, une colonne n'est pas un code
 * (« BM », « S ») mais une donnée libre : l'écran ne propose pas d'en faire
 * la correspondance valeur par valeur.
 */
const VALEURS_DISTINCTES_MAX = 40;

/** Nombre de lignes affichées dans l'aperçu avant validation. */
const LIGNES_APERCU = 5;

export type FichierDepose = {
  nom: string;
  tailleOctets: number;
  contenu: ArrayBuffer;
  /** Ce que le fichier alimente. Des contacts, à défaut. */
  objet?: ObjetImport;
};

/**
 * Le droit exigé suit l'objet : un recruteur importe des candidats, pas des
 * contacts. Un fichier de signaux crée des entreprises, des contacts et des
 * tâches de prospection : c'est le droit d'importer des contacts qui commande.
 */
function droitDImport(objet: string) {
  return objet === "CANDIDAT" ? "IMPORT_CANDIDATS" : "IMPORT_CONTACTS";
}

/**
 * Les colonnes sans lesquelles l'import n'écrirait rien d'exploitable.
 *
 * Elles ne se déduisent pas du drapeau `requis` du catalogue de champs :
 * sur un contact, le prénom OU le nom suffit, alors qu'un signal exige les
 * deux colonnes qui l'identifient.
 */
function colonneManquante(objet: ObjetImport, affectes: Set<string>): string | null {
  if (objet === "SIGNAL") {
    if (!affectes.has("compte.nom")) {
      return "Associez une colonne à l'entreprise : sans elle, un signal ne se rattache à rien.";
    }
    if (!affectes.has("signal.date")) {
      return "Associez une colonne à la date du signal : c'est elle qui empêche un réimport de remonter deux fois le même fait.";
    }
    return null;
  }

  if (!affectes.has("prenom") && !affectes.has("nom")) {
    return "Associez au moins une colonne au prénom ou au nom.";
  }
  return null;
}

/** Ce qu'on sait déjà d'une valeur de la colonne « BM ». */
export type PropositionResponsable = {
  /** Collaborateur proposé, ou `null` = « non attribué ». */
  utilisateurId: string | null;
  /**
   * MEMORISEE : choisie à un import précédent. RECONNUE : nom complet ou
   * email. INITIALES : un seul collaborateur actif dont ce sont les initiales.
   */
  source: "MEMORISEE" | "RECONNUE" | "INITIALES" | "AUCUNE";
};

export type AnalyseFichier = {
  batchId: string;
  objet: ObjetImport;
  nomFichier: string;
  enTetes: string[];
  apercu: string[][];
  nombreLignes: number;
  correspondanceProposee: Correspondance;
  /**
   * Pour chaque colonne de peu de valeurs (un code, des initiales), ses
   * valeurs et leur nombre de lignes : l'écran en tire le tableau de
   * correspondance des BM, quelle que soit la colonne qu'on lui associe.
   */
  valeursDistinctes: Record<number, { valeur: string; lignes: number }[]>;
  /** Valeur du fichier → ce que le CRM en sait déjà. */
  propositionsResponsables: Record<string, PropositionResponsable>;
};

export type BilanImport = {
  batchId: string;
  objet: ObjetImport;
  /** Contacts ou candidats créés, selon l'objet du lot. */
  fichesCreees: number;
  /** Fiches retrouvées et complétées (champs vides seulement). */
  fichesCompletees: number;
  /** Entreprises créées : seul l'import de contacts en crée. */
  comptesCrees: number;
  lignesIgnorees: number;
  /**
   * Anomalies non bloquantes à montrer à l'utilisateur : collaborateur
   * inconnu, fiches archivées restaurées par l'import…
   */
  avertissements: string[];
  /** La liste où l'import a versé les contacts, et ceux que sa porte a tenus dehors (18/12/2026). */
  listeId: string | null;
  ecartesDeLaListe: ResultatImport["ecartesDeLaListe"];
  /** Le compte rendu chiffré (import de contacts), vide sinon. */
  rapport: LigneRapport[];
};

/** Les valeurs distinctes des colonnes « à codes » d'un fichier. */
function valeursDesColonnesACodes(enTetes: string[], lignes: string[][]) {
  const resultat: Record<number, { valeur: string; lignes: number }[]> = {};
  enTetes.forEach((_, indexColonne) => {
    const comptes = new Map<string, number>();
    for (const ligne of lignes) {
      const valeur = ligne[indexColonne]?.trim();
      if (!valeur) continue;
      comptes.set(valeur, (comptes.get(valeur) ?? 0) + 1);
      if (comptes.size > VALEURS_DISTINCTES_MAX) return;
    }
    if (comptes.size === 0) return;
    resultat[indexColonne] = [...comptes]
      .map(([valeur, nombre]) => ({ valeur, lignes: nombre }))
      .sort((a, b) => b.lignes - a.lignes);
  });
  return resultat;
}

/**
 * Ce que le CRM sait déjà de chaque valeur : une correspondance mémorisée,
 * sinon un nom complet ou un email de collaborateur ACTIF.
 */
async function proposerResponsables(
  valeurs: Iterable<string>,
): Promise<Record<string, PropositionResponsable>> {
  const [memorisees, utilisateurs] = await Promise.all([
    db.correspondanceResponsableImport.findMany({ select: { code: true, utilisateurId: true } }),
    db.utilisateur.findMany({ where: { actif: true }, select: { id: true, prenom: true, nom: true, email: true } }),
  ]);
  const parCode = new Map(memorisees.map((c) => [c.code, c.utilisateurId]));
  const index = new Map<string, string>();
  for (const u of utilisateurs) {
    index.set(normaliser(`${u.prenom} ${u.nom}`), u.id);
    index.set(normaliser(`${u.nom} ${u.prenom}`), u.id);
    index.set(normaliser(u.email), u.id);
  }
  const propositions: Record<string, PropositionResponsable> = {};
  for (const valeur of valeurs) {
    const code = normaliser(valeur);
    if (parCode.has(code)) {
      propositions[valeur] = { utilisateurId: parCode.get(code) ?? null, source: "MEMORISEE" };
    } else {
      const reconnu = index.get(code);
      // À défaut, les initiales : proposées seulement si UNE personne
      // correspond — deux « MCH » et l'on ne devine pas.
      const parInitiales = reconnu
        ? []
        : utilisateurs.filter((u) => correspondAuxInitiales(valeur, u.prenom, u.nom));
      propositions[valeur] = reconnu
        ? { utilisateurId: reconnu, source: "RECONNUE" }
        : parInitiales.length === 1
          ? { utilisateurId: parInitiales[0].id, source: "INITIALES" }
          : { utilisateurId: null, source: "AUCUNE" };
    }
  }
  return propositions;
}

/**
 * Les valeurs de la colonne associée au propriétaire qui n'ont reçu AUCUN
 * choix : ni envoyé avec la confirmation, ni mémorisé, ni reconnu par un nom
 * complet ou un email. Une colonne de plus de quarante valeurs n'est pas un
 * code : elle n'est pas contrôlée (l'écran ne la propose pas non plus).
 */
async function valeursBmSansChoix(
  batchId: string,
  nomFichier: string,
  correspondance: Correspondance,
  choix: { valeur: string; choix: string }[],
): Promise<string[]> {
  const colonne = Object.entries(correspondance).find(([, cle]) => cle === "proprietaire")?.[0];
  if (colonne === undefined) return [];
  let feuille;
  try {
    feuille = await lireFichier(cheminFichierImport(batchId, nomFichier));
  } catch {
    // Fichier illisible : l'import lui-même le dira, avec sa trace.
    return [];
  }
  const valeurs = valeursDesColonnesACodes(feuille.enTetes, feuille.lignes)[Number(colonne)] ?? [];
  if (valeurs.length === 0) return [];
  const choisies = new Set(choix.map((c) => normaliser(c.valeur)));
  const propositions = await proposerResponsables(valeurs.map((v) => v.valeur));
  return valeurs
    .map((v) => v.valeur)
    .filter((valeur) => {
      if (choisies.has(normaliser(valeur))) return false;
      const source = propositions[valeur]?.source;
      return source !== "MEMORISEE" && source !== "RECONNUE";
    });
}

/**
 * MÉMORISE la correspondance choisie à l'écran (« LDB » → Louis), avant
 * l'import qui la lira. Un collaborateur désigné doit être ACTIF dans cette
 * base : on ne mémorise pas un choix qui ne pourrait pas s'appliquer.
 */
async function memoriserCorrespondances(
  choix: { valeur: string; choix: string }[],
  contexte: Contexte,
): Promise<ResultatService<null>> {
  const designes = [...new Set(choix.map((c) => c.choix).filter((c) => c !== NON_ATTRIBUE))];
  const actifs = await db.utilisateur.findMany({
    where: { id: { in: designes }, actif: true },
    select: { id: true },
  });
  if (actifs.length !== designes.length) {
    return echec("La correspondance des Business Managers désigne un collaborateur inconnu ou inactif.");
  }
  for (const { valeur, choix: cible } of choix) {
    const code = normaliser(valeur);
    if (!code) continue;
    const utilisateurId = cible === NON_ATTRIBUE ? null : cible;
    await db.correspondanceResponsableImport.upsert({
      where: { code },
      create: { code, libelle: valeur, utilisateurId, modifieParId: contexte.utilisateurId },
      update: { libelle: valeur, utilisateurId, modifieParId: contexte.utilisateurId },
    });
  }
  return reussite(null);
}

/** Message d'une exception, sans jamais laisser fuiter autre chose qu'un texte. */
function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Erreur inconnue";
}

export async function analyserFichier(
  fichier: FichierDepose,
  contexte: Contexte,
): Promise<ResultatService<AnalyseFichier>> {
  // Le droit se vérifie avant même de lire le fichier : importer, c'est créer
  // des centaines de fiches d'un coup, et déposer des données personnelles.
  const objet = lireObjetImport(fichier.objet);
  const refusDroit = exigerDroit(contexte, "creer", droitDImport(objet));
  if (refusDroit) return refusDroit;

  if (fichier.tailleOctets === 0) return echec("Aucun fichier sélectionné.");

  const verification = verifierFichier(
    fichier.nom,
    fichier.tailleOctets,
    fichier.contenu,
  );
  if (!verification.valide) return echec(verification.message);

  // On crée d'abord la trace en base : son identifiant sert à nommer le fichier
  // sur le disque, ce qui garantit qu'aucun nom fourni par l'utilisateur ne
  // sert jamais à construire un chemin.
  const batch = await db.importBatch.create({
    data: {
      nomFichier: fichier.nom,
      tailleOctets: fichier.tailleOctets,
      objet,
      statut: "EN_COURS",
      // « Qui a importé ce fichier ? » est la première question qu'on se pose
      // devant un import raté.
      realiseParId: contexte.utilisateurId,
    },
    select: { id: true },
  });

  try {
    const chemin = await enregistrerFichierDepose(batch.id, fichier.nom, fichier.contenu);
    const feuille = await lireFichier(chemin);

    if (feuille.lignes.length === 0) {
      await db.importBatch.update({
        where: { id: batch.id },
        data: { statut: "ECHOUE", erreursJson: JSON.stringify(["Fichier sans données."]) },
      });
      await supprimerFichierDepose(chemin);
      return echec("Le fichier ne contient qu'une ligne d'en-tête, sans données.");
    }

    await db.importBatch.update({
      where: { id: batch.id },
      data: { lignesTotal: feuille.lignes.length },
    });

    const valeursDistinctes =
      objet === "CONTACT" ? valeursDesColonnesACodes(feuille.enTetes, feuille.lignes) : {};
    const propositionsResponsables = await proposerResponsables(
      new Set(Object.values(valeursDistinctes).flatMap((valeurs) => valeurs.map((v) => v.valeur))),
    );

    return reussite({
      batchId: batch.id,
      objet,
      nomFichier: fichier.nom,
      enTetes: feuille.enTetes,
      apercu: feuille.lignes.slice(0, LIGNES_APERCU),
      nombreLignes: feuille.lignes.length,
      correspondanceProposee: proposerCorrespondance(feuille.enTetes, champsDeLObjet(objet)),
      valeursDistinctes,
      propositionsResponsables,
    });
  } catch (erreur) {
    // Un fichier illisible n'est pas une panne de l'application : c'est un
    // résultat d'import, qu'on trace sur le lot et qu'on explique à l'écran.
    console.error("Échec de l'analyse du fichier :", erreur);
    // Un fichier illisible n'a rien à faire sur le disque : il porte des
    // données personnelles, et aucun import ne viendra le consommer.
    await supprimerFichierDepose(cheminFichierImport(batch.id, fichier.nom));
    await db.importBatch.update({
      where: { id: batch.id },
      data: { statut: "ECHOUE", erreursJson: JSON.stringify([messageErreur(erreur)]) },
    });
    return echec(`Lecture impossible : ${messageErreur(erreur)}`);
  }
}

export async function confirmerImport(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<BilanImport>> {
  const analyse = schemaConfirmationImport.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const {
    batchId,
    correspondance,
    proprietaireId,
    listeId,
    entite,
    correspondancesResponsables,
    filtresListe,
    rapprocherParNom,
  } = analyse.data;

  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return echecIntrouvable("Cet import n'existe plus.");

  const refusDroit = exigerDroit(contexte, "creer", droitDImport(batch.objet));
  if (refusDroit) return refusDroit;
  const objet = lireObjetImport(batch.objet);

  // Zod a vérifié que chaque champ existe ; il faut encore qu'il existe POUR
  // CET OBJET — un champ d'entreprise n'a pas de sens sur un candidat.
  const clesPermises = new Set(champsDeLObjet(objet).map((champ) => champ.cle));
  if (Object.values(correspondance).some((cle) => cle && !clesPermises.has(cle))) {
    return echec("La correspondance vise un champ qui n'existe pas pour ce type d'import.");
  }

  // Garde-fou contre un double clic ou un rechargement de page, qui
  // importerait le fichier une seconde fois.
  if (batch.statut === "TERMINE") return echec("Ce fichier a déjà été importé.");

  const champsAffectes = new Set(Object.values(correspondance).filter(Boolean));
  const manquante = colonneManquante(objet, champsAffectes);
  if (manquante) return echec(manquante);

  // LA SOCIÉTÉ SE CHOISIT pour des contacts (correctif « import des
  // panels ») : prise en silence sur le logo actif, un panel MISTRAL
  // importé « sous » CONSULTING partait chez CONSULTING sans que rien le dise.
  let societeChoisie: string | null = null;
  if (objet === "CONTACT") {
    if (!entite) {
      return echec("Choisissez la société où naîtront les comptes et les contacts de ce fichier.", {
        entite: ["Société obligatoire."],
      });
    }
    const choix = await choisirSocietePorteuse(entite, contexte);
    if (!choix.succes) return choix;
    societeChoisie = choix.donnees;

    // CHAQUE VALEUR DE LA COLONNE « BM » A UN CHOIX (demande de Louis après la
    // recette du 25/11/2026) : laissée vide, une initiale faisait naître des
    // centaines de fiches sans porteur sans que rien n'arrête l'import. Un
    // choix, c'est une personne, « Non attribué », une correspondance déjà
    // mémorisée, ou un nom complet reconnu — jamais une simple supposition par
    // les initiales, qui reste à confirmer à l'écran.
    const sansChoix = await valeursBmSansChoix(batchId, batch.nomFichier, correspondance, correspondancesResponsables ?? []);
    if (sansChoix.length > 0) {
      return echec(
        `Choisissez, pour chaque Business Manager du fichier, un collaborateur ou « Non attribué » : ${sansChoix.join(", ")}.`,
        { correspondancesResponsables: ["Un choix par valeur de la colonne."] },
      );
    }

    if (correspondancesResponsables && correspondancesResponsables.length > 0) {
      const memorisation = await memoriserCorrespondances(correspondancesResponsables, contexte);
      if (!memorisation.succes) return memorisation;
    }
  }

  // 11/12/2026 : les CANDIDATS d'un fichier naissent dans la société choisie
  // à l'import (l'écran l'exige) ; sans choix (API), celle du contexte.
  if (objet === "CANDIDAT") {
    const choix = await choisirSocieteDuCandidat(entite, contexte);
    if (!choix.succes) return choix;
    societeChoisie = choix.donnees;
  }

  try {
    const chemin = cheminFichierImport(batchId, batch.nomFichier);
    const feuille = await lireFichier(chemin);

    // Les trois moteurs rendent le même bilan, dans les mots de leur objet.
    const resultat =
      objet === "SIGNAL"
        ? await executerImportSignaux({
            batchId,
            lignes: feuille.lignes,
            correspondance,
            proprietaireId,
            contexte,
          }).then((bilan) => ({
            ...bilan,
            // « Créés » : les tâches posées dans « À faire ». « Complétés » :
            // les signaux qu'un import précédent avait déjà remontés, et que
            // celui-ci n'a pas récrits.
            fichesCreees: bilan.signauxRetenus,
            fichesCompletees: bilan.signauxDejaConnus,
            rapport: [] as LigneRapport[],
            ecartesDeLaListe: [] as BilanImport["ecartesDeLaListe"],
          }))
        : objet === "CANDIDAT"
        ? await executerImportCandidats({
            batchId,
            lignes: feuille.lignes,
            correspondance,
            proprietaireId,
            entite: societeChoisie as string,
            contexte,
            rapprocherParNom,
          }).then((bilan) => ({
            ...bilan,
            fichesCreees: bilan.candidatsCrees,
            fichesCompletees: bilan.candidatsCompletes,
            comptesCrees: 0,
            rapport: [] as LigneRapport[],
            ecartesDeLaListe: [] as BilanImport["ecartesDeLaListe"],
          }))
        : await executerImport({
            batchId,
            lignes: feuille.lignes,
            correspondance,
            proprietaireId,
            listeId,
            filtresListe,
            entite: societeChoisie,
            fonds: feuille.fonds,
            contexte,
          }).then((bilan) => ({
            ...bilan,
            fichesCreees: bilan.contactsCrees,
            fichesCompletees: bilan.contactsMaj,
          }));

    await db.importBatch.update({
      where: { id: batchId },
      data: {
        statut: "TERMINE",
        lignesTotal: resultat.lignesTotal,
        fichesCreees: resultat.fichesCreees,
        fichesCompletees: resultat.fichesCompletees,
        comptesCrees: resultat.comptesCrees,
        lignesIgnorees: resultat.lignesIgnorees,
        // La correspondance est conservée pour pouvoir la rejouer telle quelle
        // sur le prochain fichier de même format.
        mappingJson: JSON.stringify(correspondance),
        erreursJson:
          resultat.erreurs.length > 0 ? JSON.stringify(resultat.erreurs) : null,
        // Le compte rendu et les avertissements, relus par l'écran de détail :
        // un bilan qu'on ne retrouve plus le lendemain ne se vérifie pas.
        bilanJson: JSON.stringify({ rapport: resultat.rapport, avertissements: resultat.avertissements }),
      },
    });

    // Le fichier a fait son office : on le supprime. Conserver des données
    // personnelles en double sur le disque serait une mauvaise pratique RGPD.
    await supprimerFichierDepose(chemin);

    return reussite({
      batchId,
      objet,
      fichesCreees: resultat.fichesCreees,
      fichesCompletees: resultat.fichesCompletees,
      comptesCrees: resultat.comptesCrees,
      lignesIgnorees: resultat.lignesIgnorees,
      avertissements: resultat.avertissements,
      rapport: resultat.rapport,
      listeId: listeId || null,
      ecartesDeLaListe: resultat.ecartesDeLaListe,
    });
  } catch (erreur) {
    console.error("Échec de l'import :", erreur);
    await db.importBatch.update({
      where: { id: batchId },
      data: { statut: "ECHOUE", erreursJson: JSON.stringify([messageErreur(erreur)]) },
    });
    return echec(`L'import a échoué : ${messageErreur(erreur)}`);
  }
}

/** Abandonne un import en cours et nettoie le fichier déposé. */
export async function annulerImport(
  batchId: string,
  contexte: Contexte,
): Promise<ResultatService<{ batchId: string }>> {
  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return reussite({ batchId });

  const refusDroit = exigerDroit(contexte, "creer", droitDImport(batch.objet));
  if (refusDroit) return refusDroit;

  if (batch.statut === "TERMINE") {
    return echec("Un import terminé ne peut pas être annulé.");
  }

  // Un import qui a échoué en cours de route a pu créer une partie des
  // contacts. Supprimer son lot effacerait leur provenance (`importBatchId`),
  // que le RGPD impose de pouvoir documenter : on le conserve donc.
  const fichesRattachees =
    (await db.contact.count({ where: { importBatchId: batchId } })) +
    (await db.candidat.count({ where: { importBatchId: batchId } }));
  if (fichesRattachees > 0) {
    return echec(
      "Cet import a déjà créé des fiches : sa trace est conservée pour documenter leur provenance.",
    );
  }

  await supprimerFichierDepose(cheminFichierImport(batchId, batch.nomFichier));
  await db.importBatch.delete({ where: { id: batchId } });
  return reussite({ batchId });
}
