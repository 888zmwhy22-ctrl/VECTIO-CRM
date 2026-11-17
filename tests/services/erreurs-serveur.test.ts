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
import { cheminSansRequete, decrireErreur, decrireErreurNavigateur, identifiantErreur } from "@/lib/erreurs-serveur";
import { reinitialiserCadences } from "@/lib/limitation";
import { encoderPrincipal, EN_TETE_PRINCIPAL, oidLocal } from "@/lib/principal-client";
import {
  consignerErreurNavigateur,
  consignerErreurServeur,
  listerErreursServeur,
  PLAFOND_ERREURS_NAVIGATEUR,
} from "@/lib/services/erreurs-serveur";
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
  it("il affiche l'identifiant et n'affiche jamais le message ni la pile", () => {
    // L'identifiant vient du hook partagé : le digest d'une erreur serveur,
    // ou celui rendu pour une erreur née dans le navigateur.
    const hook = readFileSync(path.join("src", "components", "layout", "signalement-erreur.ts"), "utf8");
    expect(hook).toContain("digest");
    for (const fichier of ["error.tsx", "global-error.tsx"]) {
      const code = readFileSync(path.join("src", "app", fichier), "utf8");
      expect(code, fichier).toContain("useSignalementErreur(error)");
      expect(code, fichier).toContain("{signalement.identifiant}");
      expect(code, fichier).not.toMatch(/error\.message|error\.stack|\.message\}|\.stack\}/);
    }
  });
});

describe("Erreurs nées dans le navigateur (17/11/2026)", () => {
  it("ne garde que le nom, la première ligne du message, le chemin et la version", () => {
    const decrite = decrireErreurNavigateur(
      {
        message: "Cannot read properties of null (reading 'nom')\n  at Fiche (chunk-abc.js:1:2)",
        page: "/candidats?q=jean.dupont@exemple.test",
        version: "0.1.0+9aa6e18",
        typeErreur: "TypeError",
      },
      () => "NAVIGAT1",
    );
    expect(decrite).toEqual({
      identifiant: "NAVIGAT1",
      route: "/candidats",
      chemin: "/candidats",
      methode: "—",
      typeRoute: "navigateur",
      typeErreur: "TypeError",
      code: null,
      message: "Cannot read properties of null (reading 'nom')",
      pile: null,
      version: "0.1.0+9aa6e18",
    });
  });

  it("s'enregistre dans le même journal, rend l'identifiant, et refuse les rafales", async () => {
    reinitialiserCadences();
    const camille = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const signalement = { message: "boum", page: "/besoins", version: "0.1.0+test", typeErreur: "Error" };

    const { identifiant } = attendreReussite(await consignerErreurNavigateur(signalement, camille.id));
    expect(await db.erreurServeur.findFirstOrThrow({ where: { identifiant } })).toMatchObject({
      utilisateurId: camille.id,
      typeRoute: "navigateur",
      version: "0.1.0+test",
    });

    for (let fois = 1; fois < PLAFOND_ERREURS_NAVIGATEUR; fois += 1) {
      attendreReussite(await consignerErreurNavigateur(signalement, camille.id));
    }
    expect(attendreEchec(await consignerErreurNavigateur(signalement, camille.id)).code).toBe("CADENCE");
    // La limite est PAR PERSONNE : un collègue signale toujours.
    const marc = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    attendreReussite(await consignerErreurNavigateur(signalement, marc.id));
    reinitialiserCadences();
  });

  it("refuse un signalement mal formé", async () => {
    reinitialiserCadences();
    expect(attendreEchec(await consignerErreurNavigateur({ message: "x" }, null)).code).toBe("VALIDATION");
    expect(attendreEchec(await consignerErreurNavigateur({ page: "/", message: "x".repeat(3000) }, null)).code).toBe(
      "VALIDATION",
    );
  });

  it("l'écran n'envoie ni la saisie, ni la requête, ni la pile", () => {
    const code = readFileSync(path.join("src", "components", "layout", "signalement-erreur.ts"), "utf8");
    const corps = /body: JSON\.stringify\(\{([\s\S]*?)\}\),/.exec(code)?.[1] ?? "";
    expect(corps.match(/^\s*(\w+):/gm)?.map((cle) => cle.trim().replace(":", ""))).toEqual([
      "message",
      "page",
      "version",
      "typeErreur",
    ]);
    expect(corps).toContain("window.location.pathname");
    expect(corps).not.toMatch(/stack|search|href|FormData|value/);
  });
});
