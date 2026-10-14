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

import { db } from "@/lib/db";
import { normaliser } from "@/lib/utils";
import { devinerSeniorite } from "@/lib/import/champs-importables";
import type { Contexte } from "@/lib/services/contexte";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
} from "@/lib/services/journal";

export type Correspondance = Record<number, string>;

export type ResultatImport = {
  lignesTotal: number;
  contactsCrees: number;
  contactsMaj: number;
  comptesCrees: number;
  lignesIgnorees: number;
  erreurs: { ligne: number; motif: string }[];
  /**
   * Anomalies non bloquantes : l'import a réussi, mais quelque chose mérite
   * d'être signalé (un Business Manager inconnu, par exemple).
   */
  avertissements: string[];
};

/** Valeur d'une colonne pour une ligne donnée, ou null si vide. */
function valeurChamp(
  ligne: string[],
  correspondance: Correspondance,
  cleChamp: string,
): string | null {
  for (const [indexColonne, cle] of Object.entries(correspondance)) {
    if (cle === cleChamp) {
      const valeur = ligne[Number(indexColonne)]?.trim();
      return valeur ? valeur : null;
    }
  }
  return null;
}

/** Ajoute « https:// » si le protocole manque. */
function normaliserUrl(valeur: string | null): string | null {
  if (!valeur) return null;
  return /^https?:\/\//i.test(valeur) ? valeur : `https://${valeur}`;
}

/** Vérification d'email volontairement permissive : on écarte l'aberrant, pas le rare. */
function emailPlausible(valeur: string | null): string | null {
  if (!valeur) return null;
  const nettoye = valeur.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nettoye) ? nettoye : null;
}

/**
 * Ne conserve que les champs réellement renseignés.
 * Sans ce filtre, une mise à jour écraserait des données existantes avec des
 * `null` venus de colonnes vides du fichier — le pire scénario d'un import.
 */
function champsNonVides<T extends Record<string, unknown>>(objet: T): Partial<T> {
  const resultat: Record<string, unknown> = {};
  for (const [cle, valeur] of Object.entries(objet)) {
    if (valeur !== null && valeur !== undefined && valeur !== "") {
      resultat[cle] = valeur;
    }
  }
  return resultat as Partial<T>;
}

export async function executerImport({
  batchId,
  lignes,
  correspondance,
  proprietaireId,
  listeId,
  contexte,
}: {
  batchId: string;
  lignes: string[][];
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
  };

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

  const comptesExistants = await db.compte.findMany({
    select: { id: true, nom: true, archiveLe: true },
    // Les fiches actives d'abord : face à deux homonymes, l'une active et
    // l'autre archivée, c'est l'active qui doit être retenue.
    orderBy: { archiveLe: { sort: "asc", nulls: "first" } },
  });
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
   * Index des collaborateurs, pour rattacher la colonne « BM » au bon
   * propriétaire. On accepte trois écritures : « Louis Dubarry »,
   * « Dubarry Louis », et l'adresse email.
   *
   * Aucun utilisateur n'est jamais créé à l'import : un nom inconnu laisse
   * simplement la fiche non attribuée. Créer des comptes utilisateurs à partir
   * d'un fichier Excel serait une porte ouverte aux fautes de frappe.
   */
  const utilisateurs = await db.utilisateur.findMany({
    select: { id: true, prenom: true, nom: true, email: true },
  });
  const indexUtilisateurs = new Map<string, string>();
  for (const u of utilisateurs) {
    indexUtilisateurs.set(normaliser(`${u.prenom} ${u.nom}`), u.id);
    indexUtilisateurs.set(normaliser(`${u.nom} ${u.prenom}`), u.id);
    indexUtilisateurs.set(normaliser(u.email), u.id);
  }

  /** Noms de BM rencontrés sans correspondance, signalés en fin d'import. */
  const bmInconnus = new Set<string>();

  /**
   * Propriétaire par défaut des fiches créées : le choix fait dans l'assistant,
   * à défaut la personne qui importe. Toute création a un propriétaire.
   */
  const proprietaireParDefaut = proprietaireId ?? contexte.utilisateurId;

  function resoudreProprietaire(valeur: string | null): string | null {
    if (!valeur) return proprietaireParDefaut;
    const trouve = indexUtilisateurs.get(normaliser(valeur));
    if (trouve) return trouve;
    bmInconnus.add(valeur);
    return proprietaireParDefaut;
  }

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

      // -----------------------------------------------------------------------
      //  1. Entreprise
      // -----------------------------------------------------------------------
      let compteId: string | null = null;
      const nomEntreprise = valeurChamp(ligne, correspondance, "compte.nom");

      if (nomEntreprise) {
        const cle = normaliser(nomEntreprise);
        const depuisIndex = cacheComptes.get(cle);

        if (depuisIndex) {
          compteId = depuisIndex;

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
                typeCompte: "CLIENT_FINAL",
                proprietaireId: proprietaireParDefaut,
              },
              select: { id: true },
            });
            await journaliserCreation(transaction, "COMPTE", compte.id, contexte);
            return compte;
          });

          compteId = cree.id;
          resultat.comptesCrees++;
          // On alimente l'index au fil de l'eau : les lignes suivantes qui
          // citent la même entreprise la retrouveront sans requête.
          cacheComptes.set(cle, compteId);
        }
      }

      // -----------------------------------------------------------------------
      //  2. Contact
      // -----------------------------------------------------------------------
      const email = emailPlausible(valeurChamp(ligne, correspondance, "email"));

      const donneesContact = {
        prenom: prenom ?? "",
        nom: nom ?? "",
        email,
        emailPerso: emailPlausible(valeurChamp(ligne, correspondance, "emailPerso")),
        telephone: valeurChamp(ligne, correspondance, "telephone"),
        mobile: valeurChamp(ligne, correspondance, "mobile"),
        linkedinUrl: normaliserUrl(valeurChamp(ligne, correspondance, "linkedinUrl")),
        intitulePoste: valeurChamp(ligne, correspondance, "intitulePoste"),
        departement: valeurChamp(ligne, correspondance, "departement"),
        localisation: valeurChamp(ligne, correspondance, "localisation"),
        notes: valeurChamp(ligne, correspondance, "notes"),
        seniorite:
          devinerSeniorite(valeurChamp(ligne, correspondance, "seniorite")) ??
          // Faute de colonne dédiée, on déduit la séniorité de l'intitulé de
          // poste : dans les exports Sales Navigator, c'est la norme.
          devinerSeniorite(valeurChamp(ligne, correspondance, "intitulePoste")),
        compteId,
      };

      // Propriétaire : la colonne « BM » du fichier prime sur le choix global
      // fait dans les options de l'assistant.
      const proprietaireLigne = resoudreProprietaire(
        valeurChamp(ligne, correspondance, "proprietaire"),
      );

      // Recherche d'un contact déjà présent, par ordre de fiabilité
      // décroissante : l'email d'abord, le couple nom/entreprise ensuite.
      const champsExistant = { id: true, optOut: true, archiveLe: true } as const;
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
        });

        const aCompleter: Record<string, unknown> = {};
        for (const [cle, valeur] of Object.entries(champsNonVides(donneesContact))) {
          // On ne remplit QUE ce qui est vide aujourd'hui.
          if (actuel[cle as keyof typeof actuel] === null || actuel[cle as keyof typeof actuel] === "") {
            aCompleter[cle] = valeur;
          }
        }

        // Un contact archivé présent dans le fichier redevient actif : le
        // fichier atteste qu'il est de nouveau une cible de prospection.
        // (Le cas d'un contact archivé ET opposé a été écarté plus haut.)
        const restaure = existant.archiveLe !== null;
        if (restaure) {
          aCompleter.archiveLe = null;
          aCompleter.archiveParId = null;
        }

        if (Object.keys(aCompleter).length > 0) {
          await db.$transaction(async (transaction) => {
            const complete = await transaction.contact.update({
              where: { id: actuel.id },
              data: aCompleter,
            });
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

        // Rattachement à la liste : jamais pour un contact en opposition RGPD.
        if (listeId && !existant.optOut) {
          await db.contactDansListe.upsert({
            where: { contactId_listeId: { contactId: existant.id, listeId } },
            create: { contactId: existant.id, listeId },
            update: {},
          });
        }
      } else {
        // --- Création ---
        const cree = await db.$transaction(async (transaction) => {
          const contact = await transaction.contact.create({
            data: {
              ...donneesContact,
              statut: "A_CONTACTER",
              source: "IMPORT_EXCEL",
              dateCollecte: new Date(),
              proprietaireId: proprietaireLigne,
              importBatchId: batchId,
            },
            select: { id: true },
          });
          await journaliserCreation(transaction, "CONTACT", contact.id, contexte);
          return contact;
        });
        resultat.contactsCrees++;

        // On tient l'index de repli à jour : sans cela, une seconde ligne
        // portant le même nom dans le même fichier créerait un doublon.
        if (compteId) {
          const index = cacheContactsSansEmail.get(compteId);
          if (index) {
            index.set(normaliser(`${prenom ?? ""} ${nom ?? ""}`), cree.id);
          }
        }

        if (listeId) {
          await db.contactDansListe.create({
            data: { contactId: cree.id, listeId },
          });
        }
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

  if (bmInconnus.size > 0) {
    resultat.avertissements.push(
      `Business Manager non reconnu(s) : ${[...bmInconnus].join(", ")}. ` +
        "Les fiches concernées ont été attribuées par défaut. Créez ces collaborateurs, " +
        "puis corrigez l'attribution des fiches concernées.",
    );
  }

  return resultat;
}
