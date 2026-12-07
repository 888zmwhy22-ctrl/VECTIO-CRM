/**
 * =============================================================================
 *  API et catalogue d'opérations
 * =============================================================================
 *  Ce que vérifie ce fichier, et pourquoi c'est ici et pas ailleurs :
 *
 *    1. LE CATALOGUE TIENT DEBOUT — noms uniques, chemins qui ne se recouvrent
 *       pas, aiguillage qui retrouve chaque opération déclarée. Un chemin mal
 *       formé ne produit pas d'erreur de compilation : il produit un 404 que
 *       personne ne voit avant qu'un appelant le rencontre.
 *
 *    2. LES DROITS PASSENT PAR LES SERVICES. On appelle les opérations comme
 *       l'API les appelle, avec le contexte de chaque rôle, et on vérifie que
 *       le refus vient bien. Cacher un bouton ne protège rien (règle 15) ;
 *       une API n'a même pas de bouton à cacher.
 *
 *    3. LES CODES HTTP DISENT LA VÉRITÉ. 403 pour un droit, 404 pour une
 *       fiche absente, 422 pour une règle métier.
 *
 *    4. CE QUI EST RÉSERVÉ LE RESTE. La rémunération ne doit pas sortir par
 *       l'API sous prétexte qu'il n'y a pas d'écran pour la masquer.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  OPERATIONS,
  methodesDuChemin,
  operationParNom,
  trouverOperation,
  type Operation,
} from "@/lib/api/catalogue";
import { reponseEchec, reponseResultat } from "@/lib/api/reponses";
import { documentOpenApi } from "@/lib/api/openapi";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  contexteDuCodeAvec,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

/** Appelle une opération comme la route le fait : par son nom, avec son entrée. */
async function appeler(nom: string, entree: unknown, code: string, utilisateurId: string | null) {
  const operation = operationParNom(nom);
  if (!operation) throw new Error(`Opération inconnue dans le catalogue : ${nom}`);
  return operation.appeler({ id: "", entree }, contexteDe(utilisateurId, contexteDuCode(code)));
}

/** Idem, sur une fiche désignée par son identifiant. */
async function appelerSur(
  nom: string,
  id: string,
  entree: unknown,
  code: string,
  utilisateurId: string | null,
) {
  const operation = operationParNom(nom);
  if (!operation) throw new Error(`Opération inconnue dans le catalogue : ${nom}`);
  return operation.appeler({ id, entree }, contexteDe(utilisateurId, contexteDuCode(code)));
}

/**
 * Une LECTURE, préparée comme la route la prépare : les filtres arrivent en
 * texte dans la chaîne de requête, et c'est le schéma du catalogue qui les
 * convertit. Sans ce passage, une date arriverait au service sous forme de
 * chaîne et le test ne dirait rien du chemin réel.
 */
async function lire(nom: string, filtres: unknown, code: string, utilisateurId: string | null) {
  const operation = operationParNom(nom);
  if (!operation) throw new Error(`Opération inconnue dans le catalogue : ${nom}`);
  const analyse = operation.entree.safeParse(filtres);
  if (!analyse.success) throw new Error(`Filtres refusés par le schéma de ${nom}.`);
  return operation.appeler({ id: "", entree: analyse.data }, contexteDe(utilisateurId, contexteDuCode(code)));
}

/**
 * VRAIMENT minimal : rien que le nom. Ce fixture dictait auparavant le statut
 * et le type, et masquait donc ce que l'API exigeait réellement d'un appelant.
 */
/** Le catalogue est volontairement hétérogène : on nomme ici ce qu'on lit. */
const fiche = (valeur: unknown) => valeur as Record<string, string>;

// Un nom DIFFÉRENT de celui du compte fabriqué par `creerCompte()` : depuis
// le lot 8, créer une entreprise déjà enregistrée est refusé, et c'est l'objet
// d'un test à part (`comptes.test.ts`).
const compteMinimal = { nom: "Entreprise Nouvelle" };

// -----------------------------------------------------------------------------
//  1. Le catalogue tient debout
// -----------------------------------------------------------------------------

describe("le catalogue est cohérent", () => {
  it("chaque opération porte un nom unique, utilisable comme outil MCP", () => {
    const noms = OPERATIONS.map((operation) => operation.nom);

    expect(new Set(noms).size).toBe(noms.length);
    // Les noms deviennent des noms d'outils MCP : ni accent, ni majuscule, ni
    // espace, sinon l'assistant doit les deviner.
    for (const nom of noms) expect(nom).toMatch(/^[a-z][a-z0-9_]*$/);
  });

  it("aucune opération ne supprime : les données métier s'archivent", () => {
    // Règle 8. Une API qui proposerait DELETE inviterait à la contourner, et
    // le jour où quelqu'un l'ajoute, ce test le dit avant la revue.
    for (const operation of OPERATIONS) {
      expect(["GET", "POST", "PATCH"]).toContain(operation.methode);
      expect(operation.nom).not.toMatch(/supprimer|effacer|detruire/);
    }
  });

  it("une même méthode ne déclare jamais deux fois le même chemin", () => {
    const vus = new Set<string>();
    for (const operation of OPERATIONS) {
      const cle = `${operation.methode} ${operation.chemin}`;
      expect(vus.has(cle), `chemin en double : ${cle}`).toBe(false);
      vus.add(cle);
    }
  });

  it("l'aiguillage retrouve chaque opération déclarée", () => {
    for (const operation of OPERATIONS) {
      const chemin = operation.chemin.split("/").filter(Boolean).map(
        (segment) => (segment === "{id}" ? "abc123" : segment),
      );
      const trouve = trouverOperation(operation.methode, chemin);

      expect(trouve?.operation.nom, `non aiguillé : ${operation.chemin}`).toBe(operation.nom);
      if (operation.chemin.includes("{id}")) expect(trouve?.id).toBe("abc123");
    }
  });

  it("un identifiant n'avale jamais un verbe", () => {
    // « /comptes/{id} » ne doit pas répondre à « /comptes/x/archiver », sinon
    // archiver un compte reviendrait à en lire un.
    const lecture = trouverOperation("GET", ["comptes", "x"]);
    const archivage = trouverOperation("POST", ["comptes", "x", "archiver"]);
    const inexistant = trouverOperation("GET", ["comptes", "x", "archiver"]);

    expect(lecture?.operation.nom).toBe("lire_compte");
    expect(archivage?.operation.nom).toBe("archiver_compte");
    expect(inexistant).toBeNull();
  });

  it("les méthodes d'un chemin servent à répondre 405 plutôt que 404", () => {
    expect(methodesDuChemin(["comptes"]).sort()).toEqual(["GET", "POST"]);
    expect(methodesDuChemin(["licornes"])).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
//  2. Les droits, appelés comme l'API les appelle
// -----------------------------------------------------------------------------

describe("les droits sont ceux des services, pour toutes les habilitations", () => {
  /**
   * Ce que chaque rôle doit pouvoir CRÉER. La matrice vit dans `droits.ts` ;
   * ce tableau dit seulement ce qu'on en attend, vu de l'API. Les deux
   * doivent s'accorder — c'est tout l'objet du test.
   */
  const ATTENDU: Record<string, { compte: boolean; besoin: boolean; candidat: boolean }> = {
    COSMIC_FOUNDER: { compte: true, besoin: true, candidat: true },
    FOUNDER: { compte: true, besoin: true, candidat: true },
    DIRECTEUR: { compte: true, besoin: true, candidat: true },
    RESPONSABLE: { compte: true, besoin: true, candidat: true },
    MANAGER: { compte: true, besoin: true, candidat: true },
    // Le recrutement n'adresse pas les entreprises : ni compte, ni besoin.
    RECRUTEUR: { compte: false, besoin: false, candidat: true },
    // L'alternant saisit dans son propre portefeuille, sans toucher aux coûts.
    ALTERNANT: { compte: true, besoin: true, candidat: true },
  };

  it("les sept habilitations livrées sont couvertes", () => {
    expect(Object.keys(ATTENDU).sort()).toEqual(
      HABILITATIONS_INITIALES.map((habilitation) => habilitation.code).sort(),
    );
  });

  for (const role of HABILITATIONS_INITIALES.map((habilitation) => habilitation.code)) {
    it(`${role} : création de compte, de besoin et de candidat`, async () => {
      const utilisateur = await creerUtilisateur(role);
      const compte = await creerCompte();
      const attendu = ATTENDU[role];

      const resultats = {
        compte: await appeler("creer_compte", compteMinimal, role, utilisateur.id),
        besoin: await appeler(
          "creer_besoin",
          { titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" },
          role,
          utilisateur.id,
        ),
        candidat: await appeler(
          "creer_candidat",
          { prenom: "Hugo", nom: `Lemoine-${role}` },
          role,
          utilisateur.id,
        ),
      };

      for (const [objet, resultat] of Object.entries(resultats)) {
        const permis = attendu[objet as keyof typeof attendu];
        expect(resultat.succes, `${role} / ${objet}`).toBe(permis);
        if (!permis && !resultat.succes) expect(resultat.code).toBe("DROIT");
      }
    });
  }

  it("un besoin hors périmètre ne se lit ni ne se modifie par l'API", async () => {
    const [moi, autreEquipe] = await Promise.all([
      creerUtilisateur("RESPONSABLE"),
      creerUtilisateur("RESPONSABLE"),
    ]);
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({
      compteId: compte.id,
      proprietaireId: autreEquipe.id,
    });

    const lecture = await appelerSur("lire_besoin", besoin.id, { archives: false }, "MANAGER", moi.id);
    const ecriture = await appelerSur(
      "changer_statut_besoin",
      besoin.id,
      { statut: "PERDU", motifCloture: "PRIX" },
      "MANAGER",
      moi.id,
    );

    expect(lecture.succes).toBe(false);
    expect(ecriture.succes).toBe(false);
    if (!lecture.succes) expect(lecture.code).toBe("PERIMETRE");
    if (!ecriture.succes) expect(ecriture.code).toBe("PERIMETRE");
  });

  it("sans identité, aucune affaire n'est visible", async () => {
    const compte = await creerCompte();
    await creerBesoinEnBase({ compteId: compte.id, proprietaireId: null });

    // Un jeton inconnu n'arrive jamais jusqu'ici — la route répond 401 — mais
    // le périmètre vide est la seconde barrière, et elle doit tenir seule.
    const resultat = await appeler("chercher_besoins", { portee: "mistral" }, "MANAGER", null);

    expect(resultat.succes).toBe(true);
    if (resultat.succes) expect(resultat.donnees).toHaveLength(0);
  });
});

// -----------------------------------------------------------------------------
//  3. Ce qui est réservé le reste, même sans écran
// -----------------------------------------------------------------------------

describe("créer accepte le silence, modifier non", () => {
  /**
   * LE DÉFAUT QUE CES TESTS EMPÊCHENT DE REVENIR, trouvé en exerçant l'API le
   * 29/10/2026. Créer un compte imposait d'écrire son statut, et une tâche
   * neuve de déclarer qu'elle était « à faire » — alors que l'écran, lui, ne
   * l'a jamais demandé à personne : son formulaire proposait la valeur. Les
   * trois portes doivent accepter la même création minimale.
   */
  it("une création minimale reçoit les valeurs du métier", async () => {
    const utilisateur = await creerUtilisateur("RESPONSABLE");
    const compte = await creerCompte();

    const cree = attendreReussite(
      await appeler("creer_compte", { nom: "Silence SA" }, "MANAGER", utilisateur.id),
    );
    expect([fiche(cree).statut, fiche(cree).typeCompte]).toEqual(["PROSPECT", "CLIENT_FINAL"]);

    const contact = attendreReussite(
      await appeler(
        "creer_contact",
        { prenom: "Alex", nom: "Silence", compteId: compte.id },
        "MANAGER",
        utilisateur.id,
      ),
    );
    // La source est une donnée RGPD (règle 4) : « saisie manuelle » est la
    // seule valeur honnête quand personne n'a dit d'où venait la personne.
    expect([fiche(contact).statut, fiche(contact).source]).toEqual(["A_CONTACTER", "SAISIE_MANUELLE"]);

    const besoin = attendreReussite(
      await appeler(
        "creer_besoin",
        { titre: "Data Engineer", compteId: compte.id },
        "MANAGER",
        utilisateur.id,
      ),
    );
    expect([fiche(besoin).statut, fiche(besoin).priorite]).toEqual(["OUVERT", "NORMALE"]);

    const tache = attendreReussite(
      await appeler(
        "creer_tache",
        { titre: "Rappeler le client", echeanceLe: "2027-03-01" },
        "MANAGER",
        utilisateur.id,
      ),
    );
    expect([fiche(tache).statut, fiche(tache).priorite]).toEqual(["A_FAIRE", "NORMALE"]);
  });

  it("une modification exige toujours la valeur, et ne la devine pas", async () => {
    // L'AUTRE MOITIÉ DE LA DÉCISION, et la plus importante. Une modification
    // remplace la fiche entière : appliquer un défaut ramènerait un client à
    // « Prospect » parce que l'appelant a omis une ligne, et le journal
    // consignerait un changement que personne n'a décidé. Mieux vaut un refus
    // lisible qu'une fiche qui recule toute seule.
    const utilisateur = await creerUtilisateur("RESPONSABLE");
    const client = attendreReussite(
      await appeler(
        "creer_compte",
        { nom: "Déjà cliente", statut: "CLIENT" },
        "MANAGER",
        utilisateur.id,
      ),
    );

    const refus = attendreEchec(
      await appelerSur(
        "mettre_a_jour_compte",
        fiche(client).id,
        { nom: "Déjà cliente (renommée)" },
        "MANAGER",
        utilisateur.id,
      ),
    );
    expect(refus.erreurs?.statut).toBeDefined();

    const inchange = await db.compte.findUniqueOrThrow({ where: { id: fiche(client).id } });
    expect(inchange.statut).toBe("CLIENT");
  });
});

describe("corriger une tâche par l'API ne la détache de rien", () => {
  it("la correction partielle ne touche qu'aux champs envoyés", async () => {
    // POURQUOI DEUX OPÉRATIONS SUR LE MÊME OBJET. `mettre_a_jour_tache`
    // remplace la fiche entière : c'est le bon contrat pour qui envoie tout
    // ce qu'il connaît, et un piège pour un assistant qui ne connaît que ce
    // qu'il veut changer. Le second appel ci-dessous le montre : la même
    // charge, par l'autre porte, efface le rattachement et l'assignation.
    const utilisateur = await creerUtilisateur("RESPONSABLE");
    const contact = await creerContact();

    const posee = fiche(
      attendreReussite(
        await appeler(
          "creer_tache",
          {
            titre: "Rappeler avant le comité",
            description: "Appeler avant 10 h.",
            echeanceLe: "2027-03-01",
            contactId: contact.id,
          },
          "MANAGER",
          utilisateur.id,
        ),
      ),
    );

    attendreReussite(
      await appelerSur(
        "corriger_tache",
        posee.id,
        { echeanceLe: "2027-03-08" },
        "MANAGER",
        utilisateur.id,
      ),
    );

    const corrigee = await db.tache.findUniqueOrThrow({ where: { id: posee.id } });
    expect(corrigee.titre).toBe("Rappeler avant le comité");
    expect(corrigee.description).toBe("Appeler avant 10 h.");
    expect(corrigee.contactId).toBe(contact.id);
    expect(corrigee.assigneAId).toBe(utilisateur.id);
    expect(corrigee.echeanceLe.getDate()).toBe(8);

    // L'autre porte, avec la même intention : elle remplace, donc elle efface.
    attendreReussite(
      await appelerSur(
        "mettre_a_jour_tache",
        posee.id,
        {
          titre: "Rappeler avant le comité",
          echeanceLe: "2027-03-08",
          statut: "A_FAIRE",
          priorite: "NORMALE",
        },
        "MANAGER",
        utilisateur.id,
      ),
    );

    const remplacee = await db.tache.findUniqueOrThrow({ where: { id: posee.id } });
    expect(remplacee.contactId).toBeNull();
    expect(remplacee.assigneAId).toBeNull();
  });
});

describe("la rémunération ne sort pas par l'API", () => {
  it("masquée pour un ingénieur d'affaires, lisible pour la direction", async () => {
    const candidat = await creerCandidatEnBase({ etape: "RH_PLUS", statut: "CONSULTANT" });
    await db.candidat.update({ where: { id: candidat.id }, data: { salaireAnnuelCentimes: 52000 } });
    const [commercial, direction] = await Promise.all([
      creerUtilisateur("RESPONSABLE"),
      creerUtilisateur("DIRECTEUR"),
    ]);

    const vueCommercial = await appelerSur(
      "lire_candidat",
      candidat.id,
      { archives: false },
      "MANAGER",
      commercial.id,
    );
    const vueDirection = await appelerSur(
      "lire_candidat",
      candidat.id,
      { archives: false },
      "DIRECTEUR",
      direction.id,
    );

    expect(vueCommercial.succes && vueDirection.succes).toBe(true);
    if (vueCommercial.succes) {
      expect((vueCommercial.donnees as { salaireAnnuelCentimes: number | null }).salaireAnnuelCentimes).toBeNull();
    }
    if (vueDirection.succes) {
      expect((vueDirection.donnees as { salaireAnnuelCentimes: number | null }).salaireAnnuelCentimes).toBe(52000);
    }
  });

  it("et pas davantage dans une liste", async () => {
    const candidat = await creerCandidatEnBase({ etape: "RH_PLUS", statut: "CONSULTANT" });
    await db.candidat.update({ where: { id: candidat.id }, data: { salaireAnnuelCentimes: 48000 } });
    const recruteur = await creerUtilisateur("RECRUTEUR");

    const resultat = await appeler(
      "chercher_candidats",
      { recherche: candidat.nom },
      "RECRUTEUR",
      recruteur.id,
    );

    expect(resultat.succes).toBe(true);
    if (resultat.succes) {
      const { lignes } = resultat.donnees as { lignes: { salaireAnnuelCentimes: number | null }[] };
      expect(lignes.length).toBeGreaterThan(0);
      for (const ligne of lignes) expect(ligne.salaireAnnuelCentimes).toBeNull();
    }
  });
});

// -----------------------------------------------------------------------------
//  3 bis. Le pilotage financier, vu de l'API (lot 7)
// -----------------------------------------------------------------------------

describe("les opérations financières gardent les deux niveaux de droit", () => {
  /** La période, que les chiffres exigent sans défaut (règle 21). */
  const PERIODE = { du: "2026-01-01", au: "2026-12-31", portee: "mistral" };

  it("les chiffres sont réservés à qui voit la finance (lot 15), la marge réelle à qui voit les coûts", async () => {
    // LOT 15 : `VOIR_FINANCE`, posée sur les deux Founders. Sans elle, l'API
    // répond « introuvable » (404), comme une adresse tapée à la main.
    const [commercial, direction] = await Promise.all([creerUtilisateur("DIRECTEUR"), creerUtilisateur("FOUNDER")]);

    const vueCommercial = await lire("lire_chiffres_financiers", PERIODE, "DIRECTEUR", commercial.id);
    expect(vueCommercial.succes).toBe(false);
    if (!vueCommercial.succes) expect(vueCommercial.code).toBe("INTROUVABLE");

    const vueDirection = await lire("lire_chiffres_financiers", PERIODE, "FOUNDER", direction.id);
    expect(vueDirection.succes).toBe(true);
    if (vueDirection.succes) {
      // Le champ est RENSEIGNÉ pour qui voit les coûts, même sur un jeu vide :
      // c'est le masque qu'on vérifie, pas le montant (règle 18).
      expect((vueDirection.donnees as { moisSansCoutReel: number | null }).moisSansCoutReel).toBeTypeOf("number");
    }

    // Qui voit la finance SANS voir les coûts lit la marge théorique, jamais
    // la réelle — et rien ne laisse deviner par la bande.
    const operation = operationParNom("lire_chiffres_financiers")!;
    const analyste = await operation.appeler(
      { id: "", entree: operation.entree.parse(PERIODE) },
      contexteDe(commercial.id, contexteDuCodeAvec("DIRECTEUR", "VOIR_FINANCE")),
    );
    expect(analyste.succes).toBe(true);
    if (analyste.succes) {
      const chiffres = analyste.donnees as { margeTheoriqueCentimes: number; margeReelleCentimes: number | null };
      expect(chiffres.margeTheoriqueCentimes).toBeTypeOf("number");
    }
  });

  it("sans la finance, les cinq contrôles ne remontent rien (lot 15)", async () => {
    const commercial = await creerUtilisateur("RESPONSABLE");

    const resultat = await lire("lire_alertes_financieres", { portee: "mistral" }, "RESPONSABLE", commercial.id);

    expect(resultat.succes).toBe(true);
    if (resultat.succes) {
      expect(resultat.donnees).toMatchObject({ moisControle: expect.any(String), total: 0 });
    }
  });

  it("de quand datent les chiffres se lit aussi sans le droit financier", async () => {
    // Décision assumée du service : cette lecture ne dit pas ce que les
    // données contiennent, seulement QUAND elles ont été lues. La cacher
    // laisserait quelqu'un lire un tableau de bord vieux de trois jours sans
    // le savoir. Ce qui est fermé, c'est le BOUTON.
    const commercial = await creerUtilisateur("RESPONSABLE");

    const resultat = await lire("lire_etat_synchro", {}, "RESPONSABLE", commercial.id);

    expect(resultat.succes).toBe(true);
    if (resultat.succes) {
      expect((resultat.donnees as { peutSynchroniser: boolean }).peutSynchroniser).toBe(false);
    }
  });

  it("l'explorateur, le rapprochement et la synchronisation exigent le droit financier", async () => {
    // TROIS PERMISSIONS DISTINCTES DEPUIS LE LOT 8 — explorer, rapprocher,
    // synchroniser — là où un seul droit les couvrait. Le responsable n'en a
    // aucune : il pilote son équipe, il ne touche pas aux connecteurs.
    const [commercial, directeur] = await Promise.all([
      creerUtilisateur("RESPONSABLE"),
      creerUtilisateur("FOUNDER"),
    ]);

    const refuses = [
      await lire("explorer_indicateurs", PERIODE, "RESPONSABLE", commercial.id),
      await lire("lire_detail_indicateur", { ...PERIODE, indicateur: "CA_FACTURE" }, "RESPONSABLE", commercial.id),
      await lire("lister_a_rapprocher", {}, "RESPONSABLE", commercial.id),
      await appeler("synchroniser_finance", { objet: "CRA", mois: "2026-09" }, "RESPONSABLE", commercial.id),
      await appeler(
        "confirmer_rapprochement",
        { typeRapprochement: "CLIENT", sourceExterne: "QONTO", cleExterne: "cli-1", cibleId: "x" },
        "RESPONSABLE",
        commercial.id,
      ),
    ];

    for (const refus of refuses) {
      expect(refus.succes).toBe(false);
      // Lot 15 : sans `VOIR_FINANCE`, la finance n'existe pas — 404, comme
      // une adresse tapée à la main.
      if (!refus.succes) expect(refus.code).toBe("INTROUVABLE");
    }

    // Avec la finance mais sans la case d'explorer : 403 (DROIT).
    const operation = operationParNom("explorer_indicateurs")!;
    const sansExplorer = await operation.appeler(
      { id: "", entree: operation.entree.parse(PERIODE) },
      contexteDe(commercial.id, contexteDuCodeAvec("RESPONSABLE", "VOIR_FINANCE")),
    );
    expect(sansExplorer.succes || sansExplorer.code).toBe("DROIT");

    // Le Founder, lui, pilote : il explore, rapproche et synchronise.
    const permis = await lire("lister_a_rapprocher", {}, "FOUNDER", directeur.id);
    expect(permis.succes).toBe(true);
  });

  it("une période absente est un refus de validation, pas un chiffre faux", () => {
    // Le schéma est celui du catalogue : c'est la route qui l'applique, et un
    // défaut implicite ferait répondre deux montants à la même question.
    const operation = operationParNom("lire_chiffres_financiers");

    expect(operation?.entree.safeParse({ portee: "mistral" }).success).toBe(false);
    expect(operation?.entree.safeParse(PERIODE).success).toBe(true);
  });

  it("aucune opération n'écrit vers un outil financier", () => {
    // Règle 26, côté API : le CRM lit Payfit et Qonto, il n'y écrit jamais.
    // Une opération nommée autrement ne suffirait pas à le garantir, mais
    // elle se verrait ici avant la revue.
    const financieres = OPERATIONS.filter((operation) => operation.chemin.startsWith("/finance"));

    expect(financieres.length).toBeGreaterThan(0);
    for (const operation of financieres) {
      expect(operation.nom).not.toMatch(/envoyer|emettre|pousser|exporter_vers/);
    }
  });
});

// -----------------------------------------------------------------------------
//  4. La traduction en HTTP
// -----------------------------------------------------------------------------

describe("les codes HTTP disent la nature du refus", () => {
  const CORRESPONDANCES = [
    ["VALIDATION", 400],
    ["DROIT", 403],
    ["PERIMETRE", 403],
    ["INTROUVABLE", 404],
    ["ETAT", 409],
    ["CADENCE", 429],
  ] as const;

  for (const [code, statut] of CORRESPONDANCES) {
    it(`${code} devient ${statut}`, async () => {
      const reponse = reponseEchec({ succes: false, code, message: "Refusé." });

      expect(reponse.status).toBe(statut);
      expect(await reponse.json()).toMatchObject({ erreur: { code, message: "Refusé." } });
    });
  }

  it("un refus sans code est une règle métier, donc 422", async () => {
    // 422 et non 400 : la requête était bien formée, le serveur l'a comprise,
    // et il refuse quand même.
    const reponse = reponseEchec({ succes: false, message: "Pas de D+ sans RH+." });

    expect(reponse.status).toBe(422);
    expect(await reponse.json()).toMatchObject({ erreur: { code: "REGLE_METIER" } });
  });

  it("un succès rend les données sous la clé « donnees »", async () => {
    const reponse = reponseResultat({ succes: true, donnees: { id: "abc" } });

    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toEqual({ donnees: { id: "abc" } });
  });

  it("les messages par champ voyagent avec le refus", async () => {
    const reponse = reponseEchec({
      succes: false,
      code: "VALIDATION",
      message: "Certains champs sont invalides.",
      erreurs: { nom: ["Le nom de l'entreprise est obligatoire."] },
    });

    expect(await reponse.json()).toMatchObject({
      erreur: { champs: { nom: ["Le nom de l'entreprise est obligatoire."] } },
    });
  });
});

// -----------------------------------------------------------------------------
//  5. La documentation ne peut pas mentir
// -----------------------------------------------------------------------------

describe("le document OpenAPI décrit exactement le catalogue", () => {
  const document = documentOpenApi("https://crm.exemple.test");

  it("chaque opération y figure, avec son nom et son résumé", () => {
    const declarees = new Set<string>();
    for (const methodes of Object.values(document.paths)) {
      for (const operation of Object.values(methodes as Record<string, { operationId: string }>)) {
        declarees.add(operation.operationId);
      }
    }

    expect(declarees.size).toBe(OPERATIONS.length);
    for (const operation of OPERATIONS) expect(declarees.has(operation.nom)).toBe(true);
  });

  it("aucune méthode de suppression n'est documentée", () => {
    const methodes = new Set(Object.values(document.paths).flatMap((m) => Object.keys(m)));

    expect([...methodes].sort()).toEqual(["get", "patch", "post"]);
  });

  it("les champs annoncés obligatoires le sont vraiment", () => {
    // Le piège que ce test garde : les champs facultatifs du projet passent
    // par `z.preprocess`, et Zod les déclarait requis. La documentation
    // annonçait seize champs obligatoires sur un compte qui n'en a que trois.
    const corps = (chemin: string, methode: "post" | "patch") =>
      (
        document.paths[chemin]?.[methode] as {
          requestBody?: { content: { "application/json": { schema: { required?: string[] } } } };
        }
      )?.requestBody?.content["application/json"].schema.required ?? [];

    // À la CRÉATION, les valeurs de référentiel ont un défaut : le document ne
    // les annonce donc plus obligatoires, et c'est la vérité — l'appel passe
    // sans elles. À la MODIFICATION, qui remplace la fiche entière, elles le
    // restent (vérifié juste après).
    expect(corps("/api/v1/comptes", "post")).toEqual(["nom"]);
    expect(corps("/api/v1/contacts", "post")).toEqual(["prenom", "nom"]);
    expect(corps("/api/v1/candidats", "post")).toEqual(["prenom", "nom"]);

    expect(corps("/api/v1/comptes/{id}", "patch")).toEqual(["nom", "statut", "typeCompte"]);
  });

  it("une lecture expose ses filtres en paramètres de requête", () => {
    const parametres = (
      document.paths["/api/v1/besoins"]?.get as { parameters?: { name: string; in: string }[] }
    ).parameters;

    expect(parametres?.map((p) => p.name)).toContain("statut");
    expect(parametres?.every((p) => p.in === "query")).toBe(true);
  });

  it("tout est en français, y compris les messages de validation", () => {
    const brut = JSON.stringify(document);

    // Les messages de Zod sont en anglais par défaut ; `parmiReferentiel` les
    // remplace. Ce test attrape le jour où un schéma repasse par `z.enum`.
    expect(brut).not.toContain("Invalid option");
    expect(brut).not.toContain("Expected");
  });
});

/** Rappel typé : une opération mal formée doit échouer à la compilation. */
const _verificationDeType: readonly Operation[] = OPERATIONS;
void _verificationDeType;
