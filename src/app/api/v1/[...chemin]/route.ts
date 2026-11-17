/**
 * =============================================================================
 *  API v1 — l'unique point d'entrée HTTP
 * =============================================================================
 *  UNE SEULE ROUTE POUR TOUTES LES OPÉRATIONS, et c'est un choix.
 *
 *  Écrire un fichier de route par opération en ferait une cinquantaine, qui
 *  répéteraient tous la même mécanique — authentifier, convertir, appeler,
 *  traduire — et qui finiraient par en diverger : l'un oublierait la
 *  limitation de cadence, l'autre renverrait 400 là où son voisin renvoie
 *  422. Pire, une opération ajoutée au catalogue sans sa route resterait
 *  invisible, et personne ne le saurait avant qu'un appel échoue.
 *
 *  Ici, le catalogue (`src/lib/api/catalogue.ts`) EST la table des chemins :
 *  une opération déclarée est servie, une opération absente n'existe pas.
 *
 *  CE QUE CE FICHIER NE FAIT PAS : vérifier un droit, valider une écriture,
 *  appliquer un périmètre. Tout cela vit dans les services, et c'est ce qui
 *  rend cette route sûre — elle n'a pas les moyens d'oublier une règle.
 *
 *  Pas de DELETE, et pas par omission : les données métier s'archivent
 *  (règle 8). `POST /comptes/{id}/archiver` est la seule façon de les retirer
 *  des vues, et elle est réversible.
 * =============================================================================
 */

import type { NextRequest } from "next/server";
import { MESSAGE_CADENCE } from "@/lib/actions-serveur";
import { cadenceAcceptable } from "@/lib/limitation";
import { contexteDeRequete } from "@/lib/utilisateur-courant";
import {
  executerOperation,
  methodesDuChemin,
  trouverOperation,
  type MethodeHttp,
  type Operation,
} from "@/lib/api/catalogue";
import {
  reponseEchec,
  reponseErreur,
  reponsePanne,
  reponseResultat,
} from "@/lib/api/reponses";
import { erreursParChamp } from "@/lib/validations";

export const dynamic = "force-dynamic";

/**
 * Corps de la requête. Un corps vide est un objet vide, et non une erreur :
 * `POST /comptes/{id}/archiver` n'a rien à transmettre.
 */
async function lireCorps(requete: NextRequest): Promise<unknown | typeof ILLISIBLE> {
  const texte = await requete.text();
  if (texte.trim() === "") return {};

  try {
    return JSON.parse(texte);
  } catch {
    return ILLISIBLE;
  }
}

const ILLISIBLE = Symbol("corps illisible");

/** Les filtres d'une lecture, pris dans la chaîne de requête. */
function lireFiltres(requete: NextRequest): Record<string, string> {
  return Object.fromEntries(requete.nextUrl.searchParams.entries());
}

async function traiter(requete: NextRequest, methode: MethodeHttp, chemin: string[]) {
  const trouve = trouverOperation(methode, chemin);

  if (!trouve) {
    // Le chemin existe peut-être, avec une autre méthode : le dire évite de
    // chercher une faute de frappe là où il n'y en a pas.
    const autres = methodesDuChemin(chemin);
    if (autres.length > 0) {
      return new Response(
        JSON.stringify({
          erreur: {
            code: "CHEMIN_INCONNU",
            message: `Cette adresse n'accepte que ${autres.join(", ")}.`,
          },
        }),
        {
          status: 405,
          headers: {
            "content-type": "application/json; charset=utf-8",
            allow: autres.join(", "),
          },
        },
      );
    }

    return reponseErreur(
      "CHEMIN_INCONNU",
      "Aucune opération à cette adresse. La liste complète est dans /api/v1/openapi.json.",
      404,
    );
  }

  const { operation, id } = trouve;

  const identite = await contexteDeRequete(requete, "API");
  if (!identite.succes) {
    // 401 et non 403 : il manque une identité, pas un droit. L'en-tête dit
    // comment en présenter une.
    return new Response(JSON.stringify({ erreur: { code: "DROIT", message: identite.message } }), {
      status: 401,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "www-authenticate": 'Bearer realm="VECTIO CRM"',
      },
    });
  }

  const { contexte, email } = identite.donnees;

  // Même garde-fou que les actions de l'interface : un script lancé par
  // mégarde ne doit pas saturer la base (voir `src/lib/limitation.ts`).
  if (operation.ecrit && !cadenceAcceptable(`api-ecriture:${email}`)) {
    return reponseEchec({ succes: false, code: "CADENCE", message: MESSAGE_CADENCE });
  }

  const entree = await preparerEntree(requete, operation);
  if (entree instanceof Response) return entree;

  try {
    return reponseResultat(await executerOperation(operation, { id, entree }, contexte));
  } catch (erreur) {
    return reponsePanne(`${operation.nom} (${methode} ${operation.chemin})`, erreur);
  }
}

/**
 * Ce que l'opération recevra, ou la réponse d'erreur à renvoyer tout de suite.
 *
 * LECTURE : les filtres arrivent en texte dans la chaîne de requête et aucun
 * service ne les valide — ils sont donc convertis ici, par le schéma du
 * catalogue. ÉCRITURE : le corps est transmis BRUT, parce que c'est le
 * service qui le valide (règle 3) et que le repasser dans un schéma casserait
 * les champs que ses `transform` normalisent.
 */
async function preparerEntree(
  requete: NextRequest,
  operation: Operation,
): Promise<unknown | Response> {
  if (!operation.ecrit) {
    const analyse = operation.entree.safeParse(lireFiltres(requete));
    if (!analyse.success) {
      return reponseEchec({
        succes: false,
        code: "VALIDATION",
        message: "Certains filtres sont invalides.",
        erreurs: erreursParChamp(analyse.error),
      });
    }
    return analyse.data;
  }

  const corps = await lireCorps(requete);
  if (corps === ILLISIBLE) {
    return reponseErreur("CORPS_ILLISIBLE", "Le corps de la requête n'est pas du JSON valide.", 400);
  }
  return corps;
}

/**
 * Le chemin est annoncé explicitement, et non par le `RouteContext<…>` global
 * de Next 16 : ce dernier n'existe qu'après une génération de types, ce qui
 * ferait échouer `npm run typecheck` sur un dépôt fraîchement cloné.
 */
type Chemin = { params: Promise<{ chemin: string[] }> };

export async function GET(requete: NextRequest, { params }: Chemin) {
  return traiter(requete, "GET", (await params).chemin);
}

export async function POST(requete: NextRequest, { params }: Chemin) {
  return traiter(requete, "POST", (await params).chemin);
}

export async function PATCH(requete: NextRequest, { params }: Chemin) {
  return traiter(requete, "PATCH", (await params).chemin);
}
