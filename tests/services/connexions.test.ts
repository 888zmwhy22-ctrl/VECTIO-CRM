/**
 * =============================================================================
 *  Connexion d'un compte Microsoft
 * =============================================================================
 *  Tout se joue contre un FAUX SERVEUR : ni tenant, ni réseau, ni secret réel.
 *  C'est déjà ainsi que le dépôt de documents sur SharePoint est testé
 *  (`documents.test.ts`), et c'est ce qui rend ces chemins exerçables tous les
 *  jours plutôt que découverts le jour du branchement.
 *
 *  Le test qui compte le plus est « le jeton n'est jamais en clair en base » :
 *  un jeton de rafraîchissement rouvre une boîte mail sans rien redemander, et
 *  une sauvegarde de base égarée ne doit pas être une sauvegarde des boîtes du
 *  groupe (règle 12).
 * =============================================================================
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { chiffrer, dechiffrer } from "@/lib/graph/chiffrement";
import {
  oublierTousLesJetons,
  porteesManquantes,
  PORTEES_DEMANDEES,
  urlAutorisation,
} from "@/lib/graph/jeton-graph";
import {
  connecterCompte,
  jetonDAccesDe,
  lireConnexion,
  revoquerConnexion,
} from "@/lib/services/connexions";
import { attendreEchec, attendreReussite, contexteDe, creerUtilisateur } from "../outils";

const RETOUR = "http://localhost:3000/utilisateur/connexions/retour";

beforeAll(() => {
  // L'inscription d'application est simulée : les appels partent vers le faux
  // serveur ci-dessous, jamais vers Microsoft.
  process.env.TENANT_ENTRA = "00000000-1111-2222-3333-444444444444";
  process.env.IDENTIFIANT_CLIENT_GRAPH = "client-de-test";
  process.env.SECRET_CLIENT_GRAPH = "secret-de-test";
  process.env.CLE_CHIFFREMENT_JETONS = randomBytes(32).toString("base64");
});

beforeEach(() => oublierTousLesJetons());
afterEach(() => oublierTousLesJetons());

/**
 * Faux Microsoft : répond au point de terminaison des jetons et à `/me`.
 * `jetons` permet de faire varier ce qu'il renvoie d'un appel à l'autre, pour
 * exercer la rotation du jeton de rafraîchissement.
 */
function fauxMicrosoft(
  options: {
    acces?: string;
    rafraichissement?: string;
    portees?: string;
    erreur?: string;
    compte?: string;
  } = {},
) {
  const appels: { url: string; corps: Record<string, string> }[] = [];

  const appeler: typeof fetch = async (entree, init) => {
    const url = String(entree);

    if (url.includes("/oauth2/v2.0/token")) {
      appels.push({
        url,
        corps: Object.fromEntries(new URLSearchParams(String(init?.body))),
      });

      if (options.erreur) {
        return new Response(JSON.stringify({ error: options.erreur }), { status: 400 });
      }

      return new Response(
        JSON.stringify({
          access_token: options.acces ?? "jeton-acces",
          refresh_token: options.rafraichissement ?? "jeton-rafraichissement",
          expires_in: 3600,
          scope: options.portees ?? PORTEES_DEMANDEES.join(" "),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url.endsWith("/me")) {
      return new Response(
        JSON.stringify({ userPrincipalName: options.compte ?? "Camille.Moreau@Vectio.test" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    throw new Error(`Appel inattendu dans le test : ${url}`);
  };

  return { appeler, appels };
}

describe("le départ vers Microsoft", () => {
  it("porte un défi PKCE et un jeton anti-rejeu, différents à chaque fois", () => {
    const premier = urlAutorisation(RETOUR);
    const second = urlAutorisation(RETOUR);

    expect(premier && second).toBeTruthy();
    if (!premier || !second) return;

    const parametres = new URL(premier.url).searchParams;
    expect(parametres.get("code_challenge_method")).toBe("S256");
    expect(parametres.get("code_challenge")).toBeTruthy();
    // Le vérificateur lui-même ne doit JAMAIS partir dans l'URL : c'est tout
    // l'intérêt de PKCE.
    expect(premier.url).not.toContain(premier.verificateur);
    expect(premier.etat).not.toBe(second.etat);
    expect(premier.verificateur).not.toBe(second.verificateur);
  });

  it("demande exactement les six portées du guide", () => {
    const depart = urlAutorisation(RETOUR);
    const portees = depart ? new URL(depart.url).searchParams.get("scope")?.split(" ") : [];

    expect(portees?.sort()).toEqual([...PORTEES_DEMANDEES].sort());
  });
});

describe("le chiffrement des jetons", () => {
  it("se relit", () => {
    expect(dechiffrer(chiffrer("jeton-secret"))).toBe("jeton-secret");
  });

  it("refuse une enveloppe modifiée plutôt que de rendre un faux jeton", () => {
    const enveloppe = chiffrer("jeton-secret");
    const [vecteur, marque, chiffre] = enveloppe.split(".");
    const abimee = [vecteur, marque, `${chiffre.slice(0, -4)}AAAA`].join(".");

    // AES-GCM authentifie : un octet changé fait échouer le déchiffrement, là
    // où un simple chiffrement rendrait des octets faux sans le dire.
    expect(dechiffrer(abimee)).toBeNull();
  });

  it("refuse une enveloppe tronquée", () => {
    expect(dechiffrer("n-importe-quoi")).toBeNull();
  });
});

describe("connecter un compte", () => {
  it("échange le code, puis annonce le compte connecté", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const faux = fauxMicrosoft();

    const etat = attendreReussite(
      await connecterCompte(
        { code: "code-de-retour", verificateur: "verificateur", adresseDeRetour: RETOUR },
        contexteDe(utilisateur.id),
        faux.appeler,
      ),
    );

    expect(etat.connecte).toBe(true);
    expect(etat.compteMicrosoft).toBe("camille.moreau@vectio.test");
    expect(etat.porteesManquantes).toEqual([]);
    // Le vérificateur PKCE part bien dans l'échange, pas avant.
    expect(faux.appels[0]?.corps.code_verifier).toBe("verificateur");
    expect(faux.appels[0]?.corps.grant_type).toBe("authorization_code");
  });

  it("LE JETON N'EST JAMAIS EN CLAIR EN BASE", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const faux = fauxMicrosoft({ rafraichissement: "jeton-tres-secret" });

    attendreReussite(
      await connecterCompte(
        { code: "code", verificateur: "v", adresseDeRetour: RETOUR },
        contexteDe(utilisateur.id),
        faux.appeler,
      ),
    );

    const ligne = await db.connexionMicrosoft.findUnique({
      where: { utilisateurId: utilisateur.id },
    });

    expect(ligne?.jetonChiffre).not.toContain("jeton-tres-secret");
    expect(dechiffrer(ligne?.jetonChiffre ?? "")).toBe("jeton-tres-secret");
  });

  it("annonce les portées que l'administrateur n'a pas accordées", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    // L'administrateur a refusé l'accès à l'agenda.
    const faux = fauxMicrosoft({
      portees: "offline_access User.Read Mail.Send",
    });

    const etat = attendreReussite(
      await connecterCompte(
        { code: "code", verificateur: "v", adresseDeRetour: RETOUR },
        contexteDe(utilisateur.id),
        faux.appeler,
      ),
    );

    // Le dire ici évite un échec incompréhensible trois écrans plus loin.
    expect(etat.porteesManquantes).toEqual(["Calendars.Read"]);
  });

  it("traduit un refus de Microsoft plutôt que de le recopier", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const faux = fauxMicrosoft({ erreur: "invalid_grant" });

    const refus = attendreEchec(
      await connecterCompte(
        { code: "code-perime", verificateur: "v", adresseDeRetour: RETOUR },
        contexteDe(utilisateur.id),
        faux.appeler,
      ),
    );

    expect(refus.message).toContain("Reconnectez votre compte");
  });

  it("sans identité dans le CRM, on ne connecte rien", async () => {
    const faux = fauxMicrosoft();

    const refus = attendreEchec(
      await connecterCompte(
        { code: "code", verificateur: "v", adresseDeRetour: RETOUR },
        contexteDe(null),
        faux.appeler,
      ),
    );

    expect(refus.code).toBe("DROIT");
  });

  it("reconnecter remplace la connexion sans en créer une seconde", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(utilisateur.id);

    attendreReussite(
      await connecterCompte(
        { code: "c1", verificateur: "v", adresseDeRetour: RETOUR },
        contexte,
        fauxMicrosoft({ rafraichissement: "premier" }).appeler,
      ),
    );
    attendreReussite(
      await connecterCompte(
        { code: "c2", verificateur: "v", adresseDeRetour: RETOUR },
        contexte,
        fauxMicrosoft({ rafraichissement: "second" }).appeler,
      ),
    );

    const lignes = await db.connexionMicrosoft.findMany({
      where: { utilisateurId: utilisateur.id },
    });

    expect(lignes).toHaveLength(1);
    expect(dechiffrer(lignes[0].jetonChiffre)).toBe("second");
  });
});

describe("se déconnecter", () => {
  it("efface le jeton et garde la trace de la connexion", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(utilisateur.id);
    attendreReussite(
      await connecterCompte(
        { code: "code", verificateur: "v", adresseDeRetour: RETOUR },
        contexte,
        fauxMicrosoft().appeler,
      ),
    );

    const etat = attendreReussite(await revoquerConnexion(contexte));
    const ligne = await db.connexionMicrosoft.findUnique({
      where: { utilisateurId: utilisateur.id },
    });

    expect(etat.connecte).toBe(false);
    expect(ligne?.jetonChiffre).toBe("");
    // La ligne reste : on doit pouvoir répondre « depuis quand, et jusqu'à
    // quand, le CRM lisait-il cette boîte ? ».
    expect(ligne?.revoqueeLe).not.toBeNull();
  });

  it("sans connexion, le refus est INTROUVABLE", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");

    const refus = attendreEchec(await revoquerConnexion(contexteDe(utilisateur.id)));

    expect(refus.code).toBe("INTROUVABLE");
  });
});

describe("obtenir un jeton d'accès", () => {
  it("renouvelle, et fait tourner le jeton de rafraîchissement", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(utilisateur.id);
    attendreReussite(
      await connecterCompte(
        { code: "code", verificateur: "v", adresseDeRetour: RETOUR },
        contexte,
        fauxMicrosoft({ rafraichissement: "premier" }).appeler,
      ),
    );
    oublierTousLesJetons();

    const faux = fauxMicrosoft({ acces: "nouveau-jeton", rafraichissement: "deuxieme" });
    const jeton = attendreReussite(await jetonDAccesDe(contexte, faux.appeler));
    const ligne = await db.connexionMicrosoft.findUnique({
      where: { utilisateurId: utilisateur.id },
    });

    expect(jeton).toBe("nouveau-jeton");
    expect(faux.appels[0]?.corps.grant_type).toBe("refresh_token");
    // Microsoft fait tourner le jeton de rafraîchissement : sans cette mise à
    // jour, la connexion s'éteindrait à la première rotation.
    expect(dechiffrer(ligne?.jetonChiffre ?? "")).toBe("deuxieme");
  });

  it("réutilise le jeton en cache sans rappeler Microsoft", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(utilisateur.id);
    attendreReussite(
      await connecterCompte(
        { code: "code", verificateur: "v", adresseDeRetour: RETOUR },
        contexte,
        fauxMicrosoft({ acces: "jeton-du-depart" }).appeler,
      ),
    );

    // Un faux serveur qui lève si on l'appelle : la preuve que le cache sert.
    const interdit: typeof fetch = async () => {
      throw new Error("Microsoft ne devait pas être rappelé.");
    };
    const jeton = attendreReussite(await jetonDAccesDe(contexte, interdit));

    expect(jeton).toBe("jeton-du-depart");
  });

  it("sans compte connecté, le message dit quoi faire", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");

    const refus = attendreEchec(await jetonDAccesDe(contexteDe(utilisateur.id)));

    expect(refus.message).toContain("Connectez votre compte Microsoft");
  });

  it("un jeton devenu illisible demande une reconnexion, pas une panne", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(utilisateur.id);
    attendreReussite(
      await connecterCompte(
        { code: "code", verificateur: "v", adresseDeRetour: RETOUR },
        contexte,
        fauxMicrosoft().appeler,
      ),
    );
    oublierTousLesJetons();
    // Comme si la clé de chiffrement avait changé.
    await db.connexionMicrosoft.update({
      where: { utilisateurId: utilisateur.id },
      data: { jetonChiffre: "enveloppe.illisible.abimee" },
    });

    const refus = attendreEchec(await jetonDAccesDe(contexte));
    const etat = attendreReussite(await lireConnexion(contexte));

    expect(refus.message).toContain("reconnectez votre compte");
    expect(etat.aReconnecter).toBe(true);
  });
});

describe("l'écran sait quoi dire avant toute connexion", () => {
  it("annonce ce que le CRM lira, même sans connexion", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");

    const etat = attendreReussite(await lireConnexion(contexteDe(utilisateur.id)));

    expect(etat.connecte).toBe(false);
    expect(etat.porteesDemandees).toEqual(PORTEES_DEMANDEES);
  });

  it("OFFLINE_ACCESS N'EST JAMAIS « MANQUANTE » : Microsoft ne la recopie pas dans `scope` (18/12/2026)", () => {
    // La réponse réelle de Microsoft : seules les portées de ressource.
    expect(porteesManquantes("User.Read Mail.Send Calendars.Read")).toEqual([]);
    expect(porteesManquantes("openid profile email User.Read Mail.Send Calendars.Read")).toEqual([]);
    // Une portée de ressource réellement absente reste signalée.
    expect(porteesManquantes("User.Read Mail.Send")).toEqual(["Calendars.Read"]);
  });

  it("porteesManquantes ignore la casse, que Microsoft ne garantit pas", () => {
    expect(porteesManquantes("OFFLINE_ACCESS user.read")).toEqual([
      // Lot 10e : l'email d'information RGPD des candidats sourcés.
      "Mail.Send",
      "Calendars.Read",
    ]);
  });
});

describe("une clé de chiffrement perdue ne coûte qu'une reconnexion", () => {
  /**
   * CE TEST EXISTE POUR BORNER UN RISQUE, pas pour décrire un bug.
   *
   * `CLE_CHIFFREMENT_JETONS` ne vit que dans le `.env` du poste, et un audit a
   * d'abord classé sa perte comme « jetons définitivement illisibles » — ce qui
   * est vrai à la lettre et trompeur dans les faits. Ce que la perte coûte
   * RÉELLEMENT, c'est une reconnexion par personne : rien d'autre n'est perdu,
   * ni les échanges déjà consignés, ni les réunions analysées.
   *
   * Encore faut-il que cette propriété tienne. Elle repose sur trois choses
   * qu'un refactoring pourrait défaire sans bruit : `dechiffrer` rend `null`
   * au lieu de lever, `lireConnexion` traduit ce `null` en « à reconnecter »,
   * et `jetonDAccesDe` refuse avec une phrase qui dit où aller. Les tests
   * voisins vérifient la primitive ; celui-ci vérifie le CHEMIN COMPLET, le
   * seul qui soit visible par une personne.
   */
  it("la fiche reste lisible et demande une reconnexion", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    const faux = fauxMicrosoft({ rafraichissement: "jeton-tres-secret" });

    attendreReussite(
      await connecterCompte(
        { code: "code", verificateur: "v", adresseDeRetour: RETOUR },
        contexteDe(utilisateur.id),
        faux.appeler,
      ),
    );

    const cleDorigine = process.env.CLE_CHIFFREMENT_JETONS;
    // Le poste a changé, la clé avec : les jetons en base deviennent illisibles.
    process.env.CLE_CHIFFREMENT_JETONS = randomBytes(32).toString("base64");
    // Sans cela, le jeton mémorisé répondrait à la place de la base, et le
    // test passerait sans jamais exercer le déchiffrement.
    oublierTousLesJetons();

    try {
      const etat = attendreReussite(await lireConnexion(contexteDe(utilisateur.id)));

      expect(etat.aReconnecter).toBe(true);
      // La connexion n'est pas effacée pour autant : on sait encore DE QUEL
      // compte il s'agit, ce qui évite de reconnecter le mauvais.
      expect(etat.connecte).toBe(true);
      expect(etat.compteMicrosoft).toBe("camille.moreau@vectio.test");

      const refus = attendreEchec(
        await jetonDAccesDe(contexteDe(utilisateur.id), faux.appeler),
      );
      // Le message dit QUOI FAIRE, et non « erreur de déchiffrement ».
      expect(refus.message).toMatch(/reconnectez/i);
    } finally {
      process.env.CLE_CHIFFREMENT_JETONS = cleDorigine;
      oublierTousLesJetons();
    }
  });
});

describe("les droits demandés à Microsoft (décision du 18/11/2026)", () => {
  it("le CRM ne demande QUE quatre droits, et rien qui lise les emails ou les réunions", () => {
    expect([...PORTEES_DEMANDEES].sort()).toEqual(
      ["Calendars.Read", "Mail.Send", "User.Read", "offline_access"].sort(),
    );
  });
});
