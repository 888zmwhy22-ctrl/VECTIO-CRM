/**
 * Le journal des erreurs serveur — point I13 de l'audit du 16/11/2026.
 *
 * Ce que ces tests tiennent :
 *   - ce qu'on garde d'une erreur ne contient aucune donnée de fiche : ni la
 *     chaîne de requête, ni la suite du message ;
 *   - l'identifiant est celui que l'écran montre (le `digest` de Next) ;
 *   - `onRequestError` écrit la ligne, au nom de qui était là ;
 *   - seule la permission `CONSULTER_ERREURS` ouvre la lecture.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cheminSansRequete, decrireErreur, identifiantErreur } from "@/lib/erreurs-serveur";
import { encoderPrincipal, EN_TETE_PRINCIPAL, oidLocal } from "@/lib/principal-client";
import { consignerErreurServeur, listerErreursServeur } from "@/lib/services/erreurs-serveur";
import { onRequestError } from "@/instrumentation";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

describe("I13 — ce qu'on garde d'une erreur", () => {
  it("ni la requête, ni la suite du message, ni le corps", () => {
    const erreur = Object.assign(
      new Error("Invalid `prisma.candidat.findMany()` invocation:\n{ where: { email: 'jean.dupont@exemple.test' } }"),
      { digest: "2847193650", code: "P2025" },
    );
    const decrite = decrireErreur(
      erreur,
      { path: "/candidats?q=jean.dupont@exemple.test#haut", method: "GET" },
      { routePath: "/candidats", routeType: "render" },
    );
    expect(decrite).toMatchObject({
      identifiant: "2847193650",
      route: "/candidats",
      chemin: "/candidats",
      methode: "GET",
      typeRoute: "render",
      typeErreur: "Error",
      code: "P2025",
      message: "Invalid `prisma.candidat.findMany()` invocation:",
    });
    expect(JSON.stringify(decrite)).not.toContain("jean.dupont");
    expect(decrite.pile?.split("\n").every((ligne) => ligne.startsWith("at "))).toBe(true);
  });

  it("coupe un message trop long, et tire un identifiant lisible quand Next n'en donne pas", () => {
    const decrite = decrireErreur(new TypeError("x".repeat(1000)), { path: "/api/v1/comptes", method: "POST" }, {});
    expect(decrite.message.length).toBeLessThanOrEqual(300);
    expect(decrite.typeErreur).toBe("TypeError");
    expect(decrite.typeRoute).toBe("inconnu");
    expect(decrite.identifiant).toMatch(/^[A-Z2-9]{8}$/);
    expect(identifiantErreur(() => 0)).toBe("AAAAAAAA");
    expect(decrireErreur("chaîne levée", { path: "/", method: "GET" }, {}).message).toBe("chaîne levée");
    expect(cheminSansRequete("/comptes/abc?onglet=contacts")).toBe("/comptes/abc");
  });
});

describe("I13 — onRequestError écrit la ligne", () => {
  // Next le pose sur le serveur Node ; sans lui, la fonction ne fait que
  // l'écrire dans les journaux (moteur « edge »).
  beforeAll(() => {
    process.env.NEXT_RUNTIME = "nodejs";
  });
  afterAll(() => {
    delete process.env.NEXT_RUNTIME;
  });

  it("au nom de qui était connecté, sous l'identifiant de l'écran", async () => {
    const camille = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: camille.id } });
    const enTete = encoderPrincipal({ email: fiche.email, prenom: "Camille", nom: "Martin", oid: oidLocal(fiche.email) });
    const digest = `test-${camille.id}`;

    await onRequestError(
      Object.assign(new Error("boum"), { digest }),
      { path: "/besoins?recherche=secret", method: "GET", headers: { [EN_TETE_PRINCIPAL]: enTete } },
      {
        routerKind: "App Router",
        routePath: "/besoins",
        routeType: "render",
        renderSource: "server-rendering",
        revalidateReason: undefined,
      },
    );

    const ligne = await db.erreurServeur.findFirstOrThrow({ where: { identifiant: digest } });
    expect(ligne).toMatchObject({ utilisateurId: camille.id, chemin: "/besoins", message: "boum" });
  });

  it("sans identité, l'erreur s'enregistre quand même", async () => {
    const digest = `anonyme-${Date.now()}`;
    await onRequestError(
      Object.assign(new Error("panne"), { digest }),
      { path: "/sante", method: "GET", headers: {} },
      {
        routerKind: "App Router",
        routePath: "/sante",
        routeType: "route",
        renderSource: "server-rendering",
        revalidateReason: undefined,
      },
    );
    expect((await db.erreurServeur.findFirstOrThrow({ where: { identifiant: digest } })).utilisateurId).toBeNull();
  });
});

describe("I13 — qui lit le journal", () => {
  it("la permission CONSULTER_ERREURS, et elle seule ; la recherche par identifiant retrouve la ligne", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const directeur = await creerUtilisateur("DIRECTEUR");
    const identifiant = `cherche-${fondateur.id}`;
    await consignerErreurServeur(
      decrireErreur(Object.assign(new Error("x"), { digest: identifiant }), { path: "/", method: "GET" }, {}),
      directeur.id,
    );

    const trouvees = attendreReussite(await listerErreursServeur({ identifiant }, contexteDUn(fondateur)));
    expect(trouvees).toHaveLength(1);
    expect(trouvees[0].personne).toBe("Alex Martin");

    // Le Directeur pilote, mais n'administre pas l'exploitation.
    expect(attendreEchec(await listerErreursServeur({}, contexteDUn(directeur))).code).toBe("DROIT");
  });
});

describe("I13 — l'écran d'erreur ne montre rien de technique", () => {
  it("il affiche le digest et n'affiche jamais le message ni la pile", () => {
    for (const fichier of ["error.tsx", "global-error.tsx"]) {
      const code = readFileSync(path.join("src", "app", fichier), "utf8");
      expect(code, fichier).toContain("digest");
      expect(code, fichier).not.toMatch(/error\.message|error\.stack|\.message\}|\.stack\}/);
    }
  });
});
