/**
 * =============================================================================
 *  Stockage SharePoint des documents (en ligne, lot 3b)
 * =============================================================================
 *  ⚠️ ÉCRIT, TESTÉ CONTRE UN FAUX SERVEUR, MAIS JAMAIS APPELÉ POUR DE VRAI
 *  AVANT LE LOT 3b. Il ne s'active que si STOCKAGE_DOCUMENTS=sharepoint ; la
 *  marche à suivre (site, bibliothèque, permission) est dans
 *  docs/EXPLOITATION.md.
 *
 *  Microsoft Graph est appelé en REST, avec `fetch` : aucune bibliothèque de
 *  plus à suivre. Le jeton est obtenu par l'IDENTITÉ MANAGÉE d'App Service —
 *  aucun secret à stocker : Azure prouve lui-même que la requête vient de
 *  notre application.
 *
 *  Rangement : un dossier par candidat, « NOM Prénom — identifiant », dans un
 *  dossier racine de la bibliothèque (« Candidats » par défaut). Le nom est
 *  lisible pour qui parcourt SharePoint ; l'identifiant évite que deux
 *  homonymes partagent un dossier. Parce que ce nom est une donnée
 *  personnelle, l'anonymisation supprime le dossier entier.
 * =============================================================================
 */

import type { DepotDocument, StockageDocuments } from "./stockage";

const GRAPH = "https://graph.microsoft.com/v1.0";
const RESSOURCE_GRAPH = "https://graph.microsoft.com";

type OptionsSharePoint = {
  /** Remplaçable dans les tests, pour vérifier les requêtes sans tenant réel. */
  fetch?: typeof fetch;
  /** Identifiant de la bibliothèque de documents (« drive » dans Graph). */
  driveId?: string;
  /** Dossier racine dans la bibliothèque. */
  racine?: string;
};

/**
 * Caractères refusés par SharePoint dans un nom de fichier ou de dossier. Un
 * nom de candidat ou de fichier qui en contient est corrigé, pas rejeté.
 */
export function nomCompatibleSharePoint(nom: string): string {
  const propre = nom
    .replace(/["*:<>?/\\|#%]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "");
  return propre === "" ? "sans-nom" : propre.slice(0, 200);
}

/** Chemin Graph adressé par nom : chaque segment encodé, les « / » gardés. */
function cheminEncode(...segments: string[]): string {
  return segments.map((segment) => encodeURIComponent(segment)).join("/");
}

/**
 * Le client Graph partagé par le stockage et par l'inventaire : un seul
 * endroit qui obtient le jeton et sait où est la bibliothèque.
 */
function clientGraph(options: OptionsSharePoint) {
  const appeler = options.fetch ?? fetch;
  const driveId = options.driveId ?? process.env.SHAREPOINT_DRIVE_ID ?? "";
  const racine = options.racine ?? process.env.SHAREPOINT_DOSSIER_RACINE ?? "Candidats";

  let jeton: { valeur: string; expireA: number } | null = null;

  /**
   * Jeton d'accès à Graph, par l'identité managée d'App Service
   * (IDENTITY_ENDPOINT et IDENTITY_HEADER sont posés par la plate-forme).
   * Gardé en mémoire jusqu'à cinq minutes avant son expiration.
   */
  async function jetonGraph(): Promise<string> {
    if (jeton && Date.now() < jeton.expireA) return jeton.valeur;

    const point = process.env.IDENTITY_ENDPOINT;
    const entete = process.env.IDENTITY_HEADER;
    if (!point || !entete) {
      throw new Error(
        "Identité managée indisponible : le stockage SharePoint ne fonctionne qu'une fois l'application déployée sur Azure.",
      );
    }

    const reponse = await appeler(
      `${point}?resource=${encodeURIComponent(RESSOURCE_GRAPH)}&api-version=2019-08-01`,
      { headers: { "X-IDENTITY-HEADER": entete } },
    );
    if (!reponse.ok) throw new Error(`Jeton Graph refusé (${reponse.status}).`);

    const corps = (await reponse.json()) as { access_token: string; expires_on: string };
    jeton = {
      valeur: corps.access_token,
      expireA: Number(corps.expires_on) * 1000 - 5 * 60 * 1000,
    };
    return jeton.valeur;
  }

  /**
   * Appel à Graph. Un chemin commence par « / » et se lit dans la
   * bibliothèque ; une adresse complète est une page suivante que Graph nous
   * a lui-même donnée (`@odata.nextLink`).
   */
  async function graph(chemin: string, init: RequestInit = {}): Promise<Response> {
    if (!driveId) {
      throw new Error("SHAREPOINT_DRIVE_ID n'est pas renseigné : voir docs/EXPLOITATION.md.");
    }
    const adresse = chemin.startsWith(GRAPH) ? chemin : `${GRAPH}/drives/${driveId}${chemin}`;
    return appeler(adresse, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${await jetonGraph()}` },
    });
  }

  return { graph, racine };
}

function dossierDuCandidat(candidatId: string, nomDossier: string): string {
  return nomCompatibleSharePoint(`${nomDossier} — ${candidatId.slice(-8)}`);
}

/**
 * Ce dossier est-il celui de CE candidat ? On compare la fin du nom — son
 * identifiant —, pas le nom entier : un candidat renommé après l'envoi garde
 * son dossier, et ce n'est pas une erreur de rangement.
 */
export function estDossierDuCandidat(dossier: string, candidatId: string): boolean {
  return dossier.endsWith(` — ${candidatId.slice(-8)}`);
}

export function stockageSharePoint(options: OptionsSharePoint = {}): StockageDocuments {
  const { graph, racine } = clientGraph(options);

  return {
    async deposer(depot: DepotDocument) {
      // Lot 11a : un document CLASSÉ se range sous son chemin, à la racine de
      // la bibliothèque (la règle peut commencer par un dossier fixe). Graph
      // crée les dossiers manquants à l'envoi par chemin : aucune création à
      // part, et aucun nom de personne dans l'arborescence (D4).
      if (depot.chemin) {
        const segments = depot.chemin.split("/").filter(Boolean).map(nomCompatibleSharePoint);
        const fichier = nomCompatibleSharePoint(`${depot.documentId.slice(-6)}-${depot.nomFichier}`);
        const envoi = await graph(
          `/root:/${cheminEncode(...segments, fichier)}:/content?@microsoft.graph.conflictBehavior=rename`,
          { method: "PUT", headers: { "Content-Type": depot.typeMime }, body: new Uint8Array(depot.contenu) },
        );
        if (!envoi.ok) throw new Error(`Envoi du document vers SharePoint impossible (${envoi.status}).`);
        return ((await envoi.json()) as { id: string }).id;
      }

      const dossier = dossierDuCandidat(depot.candidatId, depot.nomDossier);

      // Le dossier du candidat est créé au premier dépôt. « fail » : s'il
      // existe déjà, Graph répond 409, ce qui est le cas normal ensuite.
      const creation = await graph(`/root:/${cheminEncode(racine)}:/children`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: dossier,
          folder: {},
          "@microsoft.graph.conflictBehavior": "fail",
        }),
      });
      if (!creation.ok && creation.status !== 409) {
        throw new Error(`Création du dossier SharePoint impossible (${creation.status}).`);
      }

      // Envoi simple (jusqu'à 250 Mo, nos documents en font au plus 10).
      // « rename » : deux CV du même nom ne s'écrasent pas.
      const fichier = nomCompatibleSharePoint(`${depot.documentId.slice(-6)}-${depot.nomFichier}`);
      const envoi = await graph(
        `/root:/${cheminEncode(racine, dossier, fichier)}:/content?@microsoft.graph.conflictBehavior=rename`,
        {
          method: "PUT",
          headers: { "Content-Type": depot.typeMime },
          // Copie en `Uint8Array` simple : le type attendu par `fetch` exclut
          // les tampons partagés.
          body: new Uint8Array(depot.contenu),
        },
      );
      if (!envoi.ok) throw new Error(`Envoi du document vers SharePoint impossible (${envoi.status}).`);

      const element = (await envoi.json()) as { id: string };
      return element.id;
    },

    async lire(cle) {
      // Graph répond par une redirection vers une adresse de téléchargement
      // signée ; `fetch` la suit, sans y renvoyer notre jeton.
      const reponse = await graph(`/items/${encodeURIComponent(cle)}/content`);
      if (!reponse.ok) throw new Error(`Lecture du document impossible (${reponse.status}).`);
      return new Uint8Array(await reponse.arrayBuffer());
    },

    async effacer(cle) {
      // Le fichier part dans la corbeille du site SharePoint (93 jours), puis
      // disparaît : c'est le délai que laisse Microsoft, pas un choix du CRM.
      const reponse = await graph(`/items/${encodeURIComponent(cle)}`, { method: "DELETE" });
      if (!reponse.ok && reponse.status !== 404) {
        throw new Error(`Effacement du document impossible (${reponse.status}).`);
      }
    },

    async effacerDossier(candidatId, nomDossier) {
      const dossier = dossierDuCandidat(candidatId, nomDossier);
      const reponse = await graph(`/root:/${cheminEncode(racine, dossier)}`, { method: "DELETE" });
      if (!reponse.ok && reponse.status !== 404) {
        throw new Error(`Effacement du dossier SharePoint impossible (${reponse.status}).`);
      }
    },
  };
}

// -----------------------------------------------------------------------------
//  L'inventaire de la bibliothèque (contrôle du jour J)
// -----------------------------------------------------------------------------

/** Où est un fichier, et combien il pèse, tel que SharePoint le dit. */
export type DescriptionFichier = {
  /** Nom du dossier qui le contient, ou `null` s'il n'est pas rangé
   *  directement dans un dossier de candidat sous la racine. */
  dossier: string | null;
  taille: number;
};

/**
 * Ce que SharePoint dit de lui-même. Séparé de `StockageDocuments` parce que
 * seul le contrôle de l'envoi des documents (jour J) en a besoin : le stockage
 * local n'a rien à inventorier, et l'application ne s'en sert jamais
 * autrement.
 */
export interface InventaireDocuments {
  /** Le fichier désigné par cette clé, ou `null` s'il n'existe pas. */
  decrire(cle: string): Promise<DescriptionFichier | null>;
  /** Nombre de fichiers dans toute l'arborescence des candidats. */
  compterFichiers(): Promise<number>;
}

export function inventaireSharePoint(options: OptionsSharePoint = {}): InventaireDocuments {
  const { graph, racine } = clientGraph(options);

  return {
    async decrire(cle) {
      const reponse = await graph(
        `/items/${encodeURIComponent(cle)}?$select=id,size,parentReference`,
      );
      if (reponse.status === 404) return null;
      if (!reponse.ok) throw new Error(`Lecture de l'inventaire impossible (${reponse.status}).`);

      const element = (await reponse.json()) as {
        size: number;
        parentReference?: { path?: string };
      };
      // Graph donne le chemin du PARENT : « /drives/…/root:/Candidats/NOM — x ».
      // On ne retient le dossier que s'il est directement sous la racine.
      const brut = element.parentReference?.path ?? "";
      const chemin = decodeURIComponent(brut.slice(brut.indexOf("root:") + "root:".length));
      const segments = chemin.split("/").filter(Boolean);
      const dossier = segments.length === 2 && segments[0] === racine ? segments[1] : null;
      return { dossier, taille: element.size };
    },

    async compterFichiers() {
      // Un dossier annonce le nombre de ses éléments (`childCount`) : on les
      // additionne, sans ouvrir chaque dossier. Un fichier posé directement à
      // la racine compte aussi — il n'a rien à y faire, et c'est justement ce
      // que le total doit trahir.
      let total = 0;
      let page: string | null =
        `/root:/${cheminEncode(racine)}:/children?$select=name,folder,file&$top=999`;
      while (page) {
        const reponse = await graph(page);
        if (reponse.status === 404) return 0;
        if (!reponse.ok) throw new Error(`Lecture de l'inventaire impossible (${reponse.status}).`);
        const corps = (await reponse.json()) as {
          value: { folder?: { childCount: number }; file?: object }[];
          "@odata.nextLink"?: string;
        };
        for (const element of corps.value) {
          total += element.folder ? element.folder.childCount : 1;
        }
        page = corps["@odata.nextLink"] ?? null;
      }
      return total;
    },
  };
}
