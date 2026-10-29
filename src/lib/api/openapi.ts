/**
 * =============================================================================
 *  Document OpenAPI
 * =============================================================================
 *  La description de l'API, FABRIQUÉE à partir du catalogue et des schémas qui
 *  valident réellement les requêtes — jamais écrite à la main.
 *
 *  POURQUOI C'EST LE POINT IMPORTANT : une documentation rédigée séparément
 *  commence juste et vieillit mal. Celle-ci ne peut pas mentir sur ce qu'une
 *  opération accepte, puisqu'elle lit le schéma Zod que le service applique.
 *  Ajouter un champ obligatoire met la documentation à jour sans qu'on y
 *  pense ; l'oublier est impossible.
 *
 *  AUCUNE DÉPENDANCE DE PLUS : `z.toJSONSchema()` est fourni par Zod 4, déjà
 *  installé. OpenAPI 3.1 s'appuie sur JSON Schema 2020-12, que Zod produit
 *  nativement — pas de traduction intermédiaire, donc pas d'endroit où le
 *  sens puisse se perdre.
 *
 *  CE QUI N'EST PAS DÉCRIT, ET POURQUOI : la forme exacte des RÉPONSES. Les
 *  décrire demanderait d'écrire à la main une vingtaine de schémas qui
 *  recopieraient les modèles Prisma — donc exactement le genre de double
 *  définition qui finit par diverger, et que ce fichier existe pour éviter.
 *  Chaque réponse est donc annoncée comme « les données du service », avec le
 *  renvoi à la fiche correspondante. Les REQUÊTES, elles, sont décrites au
 *  champ près : c'est ce dont un appelant a besoin pour ne pas se tromper.
 * =============================================================================
 */

import { z } from "zod";
import { OPERATIONS, type Operation } from "@/lib/api/catalogue";
import { libelle, OBJETS_JOURNALISES } from "@/lib/referentiels";

/** Version de l'API, à faire avancer le jour où une opération change de forme. */
export const VERSION_API = "1.0.0";

type SchemaJson = Record<string, unknown>;

/**
 * Regroupement des opérations dans la documentation. On réutilise les libellés
 * du référentiel des objets journalisés plutôt que d'en écrire d'autres : le
 * vocabulaire appartient au métier (règle 14), y compris dans l'API.
 *
 * Tout objet protégé n'est pas pour autant JOURNALISÉ : un miroir financier se
 * resynchronise, il ne s'historise pas (règle 26). Ceux-là sont nommés ici,
 * faute de quoi la documentation afficherait « SYNCHRO_FINANCE » en titre de
 * section.
 */
const ETIQUETTES_HORS_JOURNAL: Partial<Record<Operation["objet"], string>> = {
  SYNCHRO_FINANCE: "Pilotage financier",
};

function etiquette(objet: Operation["objet"]): string {
  return ETIQUETTES_HORS_JOURNAL[objet] ?? libelle(OBJETS_JOURNALISES, objet) ?? objet;
}

/**
 * Les champs réellement OBLIGATOIRES d'un schéma, ou `null` si ce n'est pas un
 * objet.
 *
 * POURQUOI NE PAS CROIRE `required` TEL QUE ZOD LE PRODUIT : les champs
 * facultatifs du projet passent par `z.preprocess(normaliserVide, …)`, qui
 * accepte `undefined` et le ramène à `null` (voir `validations.ts`). Du point
 * de vue des types, la clé reste présente, et Zod la déclare donc requise. La
 * documentation annonçait ainsi seize champs obligatoires sur un compte qui
 * n'en a qu'un — alors que `AGENTS.md` garantit l'inverse : « un champ
 * facultatif ABSENT doit être accepté au même titre qu'un champ vide ».
 *
 * La liste est donc établie en INTERROGEANT le schéma, champ par champ : est
 * obligatoire celui qui refuse d'être absent. Aucune liste à tenir à jour, et
 * aucun risque de la voir mentir.
 */
export function champsObligatoires(schema: z.ZodType): string[] | null {
  if (!("shape" in schema)) return null;
  const forme = (schema as unknown as { shape: Record<string, z.ZodType> }).shape;

  return Object.entries(forme)
    .filter(([, champ]) => !champ.safeParse(undefined).success)
    .map(([nom]) => nom);
}

/** Schéma JSON d'une entrée, du point de vue de ce qu'on ENVOIE. */
function schemaEntree(operation: Operation): SchemaJson {
  const schema = z.toJSONSchema(operation.entree, {
    target: "draft-2020-12",
    io: "input",
    // Un schéma non traduisible ne doit pas faire tomber la documentation
    // entière : on le remplace par un objet libre, visible comme tel.
    unrepresentable: "any",
    cycles: "ref",
    reused: "inline",
  }) as SchemaJson;

  const obligatoires = champsObligatoires(operation.entree);
  if (obligatoires === null) return schema;

  return obligatoires.length > 0
    ? { ...schema, required: obligatoires }
    : { ...schema, required: undefined };
}

/** Les filtres d'une lecture deviennent des paramètres de requête. */
function parametresDeFiltre(schema: SchemaJson) {
  const proprietes = (schema.properties ?? {}) as Record<string, SchemaJson>;

  return Object.entries(proprietes).map(([nom, propriete]) => ({
    name: nom,
    in: "query",
    required: false,
    description: propriete.description,
    schema: propriete,
  }));
}

const REPONSES_ERREUR = {
  "400": { $ref: "#/components/responses/Validation" },
  "401": { $ref: "#/components/responses/NonAuthentifie" },
  "403": { $ref: "#/components/responses/Interdit" },
  "404": { $ref: "#/components/responses/Introuvable" },
  "409": { $ref: "#/components/responses/Etat" },
  "422": { $ref: "#/components/responses/RegleMetier" },
  "429": { $ref: "#/components/responses/Cadence" },
  "500": { $ref: "#/components/responses/Panne" },
} as const;

function reponseErreur(description: string) {
  return {
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/Erreur" } } },
  };
}

/** Le document complet. `origine` est l'adresse publique du CRM. */
export function documentOpenApi(origine: string) {
  const chemins: Record<string, Record<string, unknown>> = {};

  for (const operation of OPERATIONS) {
    const entree = schemaEntree(operation);
    const adresse = `/api/v1${operation.chemin}`;

    const parametres: unknown[] = [];
    if (operation.chemin.includes("{id}")) {
      parametres.push({
        name: "id",
        in: "path",
        required: true,
        description: "Identifiant de la fiche concernée.",
        schema: { type: "string" },
      });
    }
    if (!operation.ecrit) parametres.push(...parametresDeFiltre(entree));

    chemins[adresse] ??= {};
    chemins[adresse][operation.methode.toLowerCase()] = {
      operationId: operation.nom,
      summary: operation.resume,
      tags: [etiquette(operation.objet)],
      ...(parametres.length > 0 ? { parameters: parametres } : {}),
      ...(operation.ecrit
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: entree } },
            },
          }
        : {}),
      responses: {
        "200": {
          description:
            "Opération effectuée. Les données du service sont sous la clé « donnees ».",
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/Reussite" } },
          },
        },
        ...REPONSES_ERREUR,
      },
    };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "VECTIO CRM — API",
      version: VERSION_API,
      description: [
        "L'API du CRM, posée au-dessus de la même couche de services que l'interface :",
        "mêmes validations, mêmes droits, même périmètre, même journal des",
        "modifications. Une écriture faite ici apparaît dans l'historique de la fiche",
        "avec la mention « API ».",
        "",
        "AUCUNE SUPPRESSION. Les données métier s'archivent et se restaurent ; c'est",
        "pourquoi aucune opération DELETE n'existe.",
        "",
        "CE QUE VOUS VOYEZ DÉPEND DE QUI VOUS ÊTES. Les besoins, positionnements et",
        "missions sont cloisonnés par périmètre : vos fiches et celles des personnes",
        "placées sous vous. Comptes, contacts et candidats sont partagés. La",
        "rémunération d'un consultant n'est lisible que par la direction.",
      ].join("\n"),
    },
    servers: [{ url: origine, description: "Ce CRM" }],
    security: [{ jetonPorteur: [] }],
    tags: [...new Set(OPERATIONS.map((operation) => etiquette(operation.objet)))].map((nom) => ({
      name: nom,
    })),
    paths: chemins,
    components: {
      securitySchemes: {
        jetonPorteur: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: [
            "En ligne : un jeton d'accès Microsoft Entra ID.",
            "En local : un jeton déclaré dans JETONS_API_LOCAUX.",
          ].join(" "),
        },
      },
      parameters: {},
      schemas: {
        Reussite: {
          type: "object",
          required: ["donnees"],
          properties: {
            donnees: {
              description:
                "La fiche, la liste ou le bilan rendu par le service. Sa forme suit celle de l'objet concerné ; les listes portent total, page, parPage et lignes.",
            },
          },
        },
        Erreur: {
          type: "object",
          required: ["erreur"],
          properties: {
            erreur: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: {
                  type: "string",
                  description: "Nature du refus.",
                  enum: [
                    "VALIDATION",
                    "DROIT",
                    "PERIMETRE",
                    "INTROUVABLE",
                    "ETAT",
                    "CADENCE",
                    "REGLE_METIER",
                    "CHEMIN_INCONNU",
                    "CORPS_ILLISIBLE",
                    "PANNE",
                  ],
                },
                message: { type: "string", description: "Explication en français." },
                champs: {
                  type: "object",
                  description: "Messages par champ, quand le refus porte sur une saisie.",
                  additionalProperties: { type: "array", items: { type: "string" } },
                },
              },
            },
          },
        },
      },
      responses: {
        Validation: reponseErreur("Une donnée envoyée est invalide."),
        NonAuthentifie: reponseErreur("Aucun jeton, ou jeton refusé."),
        Interdit: reponseErreur(
          "Votre habilitation ne permet pas cette action, ou la fiche est hors de votre périmètre.",
        ),
        Introuvable: reponseErreur("La fiche visée n'existe pas, ou l'adresse est inconnue."),
        Etat: reponseErreur("L'état de la fiche interdit l'opération (archivée, déjà faite…)."),
        RegleMetier: reponseErreur(
          "Une condition métier manque. Le message dit précisément laquelle.",
        ),
        Cadence: reponseErreur("Trop d'écritures en peu de temps."),
        Panne: reponseErreur("Incident côté serveur. Le détail est dans les journaux."),
      },
    },
  };
}
