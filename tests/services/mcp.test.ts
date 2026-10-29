/**
 * =============================================================================
 *  Serveur MCP
 * =============================================================================
 *  Ce qui se vérifie ici, et ce qui se vérifie ailleurs.
 *
 *  ICI : tout ce qui est à nous — le schéma d'entrée de chaque outil, le fait
 *  qu'il DÉCRIVE sans TRANSFORMER, la correspondance avec le catalogue, et le
 *  chemin complet d'une écriture jusqu'au journal avec la mention
 *  « Assistant IA ». Les outils étant engendrés en bouclant sur le catalogue,
 *  vérifier la boucle vérifie les quarante-neuf.
 *
 *  AILLEURS : la mécanique du protocole elle-même (poignée de main, cadrage
 *  JSON-RPC, flux d'événements) appartient au SDK, et elle a été exercée pour
 *  de vrai contre le serveur de développement — `initialize`, `tools/list` qui
 *  rend bien 49 outils, `tools/call` en lecture, en écriture et sur un refus.
 *  La réécrire en test reviendrait à tester le SDK.
 *
 *  LE PIÈGE QUE CE FICHIER GARDE. Le SDK remet au gestionnaire le RÉSULTAT de
 *  la validation. Si le schéma d'un outil transformait — comme le font les
 *  schémas d'écriture du projet, qui convertissent une date en `Date` —, le
 *  service recevrait une valeur qu'il ne sait plus relire, et toute écriture
 *  portant une date échouerait. Le test « ne transforme rien » est donc le
 *  plus important du fichier.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { z } from "zod";
import { db } from "@/lib/db";
import { OPERATIONS, operationParNom } from "@/lib/api/catalogue";
import { schemaOutil } from "@/lib/mcp/schema";
import { construireServeur, NOMBRE_OUTILS } from "@/lib/mcp/serveur";
import { lireJournal } from "@/lib/services/journal";
import { contexteDe, creerCompte, creerUtilisateur, attendreReussite } from "../outils";

const compteMinimal = { nom: "Banque Exemple", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" };

/** Le schéma JSON tel que l'assistant le recevra. */
function schemaJson(nom: string) {
  const operation = operationParNom(nom);
  if (!operation) throw new Error(`Opération inconnue : ${nom}`);

  return z.toJSONSchema(schemaOutil(operation), {
    io: "input",
    unrepresentable: "any",
  }) as { properties: Record<string, Record<string, unknown>>; required?: string[] };
}

describe("un outil par opération, et pas un de plus", () => {
  it("le serveur se construit et annonce autant d'outils que le catalogue", () => {
    const serveur = construireServeur({
      contexte: contexteDe(null),
      email: "essai@exemple.test",
    });

    expect(serveur).toBeDefined();
    expect(NOMBRE_OUTILS).toBe(OPERATIONS.length);
  });

  it("chaque opération a un schéma d'entrée exploitable", () => {
    for (const operation of OPERATIONS) {
      const schema = schemaOutil(operation);

      expect(schema, `schéma manquant : ${operation.nom}`).toBeDefined();
      // Un outil sans schéma oblige l'assistant à deviner ses arguments.
      expect(() => z.toJSONSchema(schema, { io: "input", unrepresentable: "any" })).not.toThrow();
    }
  });

  it("les opérations qui portent un identifiant l'exigent", () => {
    // L'API lit l'identifiant dans l'adresse ; un outil n'a pas d'adresse, il
    // doit le recevoir comme argument, sinon il agirait sur une fiche vide.
    for (const operation of OPERATIONS.filter((o) => o.chemin.includes("{id}"))) {
      const schema = schemaJson(operation.nom);

      expect(schema.properties.id, `id absent : ${operation.nom}`).toBeDefined();
      expect(schema.required, `id non obligatoire : ${operation.nom}`).toContain("id");
    }
  });

  it("les opérations sans identifiant n'en réclament pas", () => {
    for (const operation of OPERATIONS.filter((o) => !o.chemin.includes("{id}"))) {
      expect(schemaJson(operation.nom).properties.id, `id en trop : ${operation.nom}`).toBeUndefined();
    }
  });
});

describe("le schéma décrit, il ne transforme pas", () => {
  it("une date reste la chaîne envoyée", () => {
    const operation = operationParNom("creer_activite");
    if (!operation) throw new Error("creer_activite absente du catalogue");

    const envoye = {
      type: "EMAIL",
      sujet: "Envoi de deux profils",
      dateActivite: "2026-10-20T10:00",
      compteId: "abc123",
    };
    const recu = schemaOutil(operation).parse(envoye);

    // LE test du fichier. Si `dateActivite` ressortait en objet `Date`, le
    // service — qui revalide avec `z.string()` — refuserait toute écriture
    // portant une date, c'est-à-dire presque toutes.
    expect(recu).toEqual(envoye);
    expect(typeof (recu as { dateActivite: unknown }).dateActivite).toBe("string");
  });

  it("une date de jour n'est pas réécrite au format complet", () => {
    const operation = operationParNom("creer_besoin");
    if (!operation) throw new Error("creer_besoin absente du catalogue");

    const recu = operation
      ? schemaOutil(operation).parse({
          titre: "Data Engineer",
          compteId: "abc123",
          statut: "OUVERT",
          priorite: "NORMALE",
          dateDebut: "2026-10-30",
        })
      : null;

    // `dateOptionnelle` ajoute « T00:00:00 » pour forcer minuit local : elle
    // ne sait relire qu'une date nue. Une réécriture au format complet la
    // ferait échouer, et le besoin serait refusé sans raison visible.
    expect((recu as { dateDebut: unknown }).dateDebut).toBe("2026-10-30");
  });

  it("mais un champ obligatoire absent est toujours refusé", () => {
    const operation = operationParNom("creer_compte");
    if (!operation) throw new Error("creer_compte absente du catalogue");

    // Le NOM, et non le statut : depuis que les valeurs de référentiel ont un
    // défaut à la création, un compte sans statut est accepté — c'est voulu, et
    // c'est ce que l'écran a toujours fait. Un compte sans nom, lui, n'existe
    // pas.
    const refus = schemaOutil(operation).safeParse({ siteWeb: "https://exemple.fr" });

    expect(refus.success).toBe(false);
  });

  it("le schéma d'un champ reste précis : type, énumération, longueur", () => {
    const schema = schemaJson("creer_compte");

    expect(schema.properties.nom).toMatchObject({ type: "string", maxLength: 200 });
    expect(schema.properties.statut).toMatchObject({
      enum: ["PROSPECT", "PROSPECT_QUALIFIE", "CLIENT", "CLIENT_INACTIF", "EXCLU"],
    });
    // Le statut garde son énumération complète : il reste DÉCRIT avec
    // précision, il n'est simplement plus exigé (il a un défaut).
    expect(schema.required).toEqual(["nom"]);
    // L'outil de modification, lui, porte l'identifiant de la fiche ET exige
    // chaque valeur : il remplace la fiche entière.
    expect(schemaJson("mettre_a_jour_compte").required).toEqual([
      "id",
      "nom",
      "statut",
      "typeCompte",
    ]);
  });

  it("aucun champ ne traîne un en-tête de document JSON Schema", () => {
    // `$schema` n'a de sens qu'en tête du document : laissé sur un champ, il
    // ferait de chaque propriété un document à part entière.
    for (const operation of OPERATIONS) {
      const schema = schemaJson(operation.nom);
      for (const [nom, propriete] of Object.entries(schema.properties ?? {})) {
        expect(propriete.$schema, `${operation.nom} / ${nom}`).toBeUndefined();
      }
    }
  });
});

describe("une écriture par l'assistant se reconnaît dans l'historique", () => {
  it("le journal porte l'origine MCP, pas « Interface »", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    const operation = operationParNom("creer_compte");
    if (!operation) throw new Error("creer_compte absente du catalogue");

    // Exactement ce que fait le gestionnaire d'outil : l'entrée telle quelle,
    // et un contexte dont l'origine est « MCP ».
    const resultat = await operation.appeler(
      { id: "", entree: compteMinimal },
      contexteDe(utilisateur.id, { origine: "MCP" }),
    );

    expect(resultat.succes).toBe(true);
    if (!resultat.succes) return;

    const { evenements } = await lireJournal(
      "COMPTE",
      (resultat.donnees as { id: string }).id,
      contexteDe(utilisateur.id),
    );

    expect(evenements[0]?.origine).toBe("MCP");
  });

  it("et une modification aussi", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDe(utilisateur.id, { origine: "MCP" });
    const compte = await creerCompte("Fabrique du Nord");

    const operation = operationParNom("mettre_a_jour_compte");
    if (!operation) throw new Error("mettre_a_jour_compte absente du catalogue");
    attendreReussite(
      await operation.appeler(
        { id: compte.id, entree: { ...compteMinimal, nom: "Fabrique du Nord", ville: "Lille" } },
        contexte,
      ),
    );

    const { evenements } = await lireJournal("COMPTE", compte.id, contexte);

    expect(evenements.map((evenement) => evenement.origine)).toContain("MCP");
  });
});

describe("une référence inexistante est un refus, pas une panne", () => {
  it("un compteId inconnu rend INTROUVABLE avec le champ fautif", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    const operation = operationParNom("creer_besoin");
    if (!operation) throw new Error("creer_besoin absente du catalogue");

    // Tant que les rattachements venaient d'un menu déroulant, ce cas était
    // impossible. L'assistant, lui, envoie l'identifiant qu'on lui donne : la
    // contrainte de clé étrangère levait une exception, et le message de
    // PostgreSQL remontait jusqu'à la conversation.
    const resultat = await operation.appeler(
      {
        id: "",
        entree: {
          titre: "Data Engineer",
          compteId: "identifiant-inconnu",
          statut: "OUVERT",
          priorite: "NORMALE",
        },
      },
      contexteDe(utilisateur.id, { origine: "MCP" }),
    );

    expect(resultat.succes).toBe(false);
    if (resultat.succes) return;
    expect(resultat.code).toBe("INTROUVABLE");
    expect(resultat.erreurs?.compteId).toBeDefined();
  });

  it("une référence ARCHIVÉE reste un refus d'état, et les deux se distinguent", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDe(utilisateur.id, { origine: "MCP" });
    const compte = await creerCompte("Entreprise archivée");
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date() } });

    const operation = operationParNom("creer_besoin");
    if (!operation) throw new Error("creer_besoin absente du catalogue");
    const resultat = await operation.appeler(
      {
        id: "",
        entree: {
          titre: "Data Engineer",
          compteId: compte.id,
          statut: "OUVERT",
          priorite: "NORMALE",
        },
      },
      contexte,
    );

    expect(resultat.succes).toBe(false);
    // Absente → 404, « corrigez votre identifiant ». Archivée → 409,
    // « restaurez-la ou choisissez-en une autre ». Les confondre enverrait
    // chercher au mauvais endroit.
    if (!resultat.succes) expect(resultat.code).toBe("ETAT");
  });
});
