/**
 * =============================================================================
 *  Initialiser la production — une base VIDE, une seule fois (25/11/2026)
 * =============================================================================
 *  La production démarre sans les données du Mac. Ce qui est vérifié ici :
 *
 *    - sur une base fraîchement migrée, sans utilisateur, la fonction trouve
 *      toutes les données de départ que posent les migrations, et crée le
 *      fondateur, rattaché au Groupe ;
 *    - elle REFUSE dès qu'un utilisateur existe, et n'écrit alors rien ;
 *    - elle REFUSE si une donnée de départ manque, avant toute écriture ;
 *    - elle n'est pas au catalogue d'API (le test d'architecture le tient).
 *
 *  Chaque test part d'une base sans utilisateur (`tests/preparation.ts`) ;
 *  les données de départ viennent des migrations et survivent d'un test à
 *  l'autre — un test qui en retire une la remet.
 * =============================================================================
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { initialiserLaProduction, verifierLesDonneesDeDepart } from "@/lib/services/initialisation-production";
import { attendreEchec, attendreReussite } from "../outils";

const LOUIS = { email: "louis.dubarry@vectio-consulting.com", prenom: "Louis", nom: "Dubarry" };

/**
 * L'agence VECTIO est posée par la migration du lot 9d, mais la préparation
 * des tests vide les agences avant chaque test : on la remet telle que la
 * migration l'écrit, pour partir de l'état d'une production fraîchement migrée.
 */
beforeEach(async () => {
  await db.agence.upsert({
    where: { id: "agence_vectio_groupe" },
    update: {},
    create: { id: "agence_vectio_groupe", nom: "VECTIO", entite: "groupe", actif: true },
  });
});

afterEach(async () => {
  await db.poste.updateMany({ where: { code: "BUSINESS_MANAGER" }, data: { archiveLe: null } });
});

describe("une base fraîchement migrée", () => {
  it("a toutes ses données de départ : les migrations les posent, la fonction ne fait que les lire", async () => {
    const controles = await verifierLesDonneesDeDepart();
    expect(controles.filter((controle) => !controle.ok)).toEqual([]);
    expect(controles.map((controle) => controle.libelle)).toEqual([
      "Sociétés",
      "Agence de départ",
      "Habilitations",
      "Postes",
      "Réglages du pilotage",
      "Réglages qualité",
      "Grille d'évaluation des prestataires",
      "Modèle de bilan annuel",
    ]);
  });

  it("s'initialise : le fondateur est créé, rattaché au Groupe, et c'est la seule fiche", async () => {
    const resultat = attendreReussite(await initialiserLaProduction(LOUIS));
    expect(resultat.ouverture.operation).toBe("CREATION");
    expect(resultat.ouverture.habilitation).toBe("COSMIC FOUNDER");

    const fiches = await db.utilisateur.findMany({ include: { societes: true, habilitation: true } });
    expect(fiches).toHaveLength(1);
    expect(fiches[0].habilitation?.code).toBe("COSMIC_FOUNDER");
    expect(fiches[0].societes.map((ligne) => ligne.societeCode)).toEqual(["groupe"]);
  });
});

describe("une seule fois", () => {
  it("refuse dès qu'un utilisateur existe, et n'écrit rien", async () => {
    attendreReussite(await initialiserLaProduction(LOUIS));
    const journalAvant = await db.journalModification.count();

    const refus = attendreEchec(
      await initialiserLaProduction({ email: "autre@vectio-consulting.com", prenom: "Autre", nom: "Personne" }),
    );
    expect(refus.code).toBe("ETAT");
    expect(refus.message).toMatch(/déjà 1 utilisateur/);
    expect(await db.utilisateur.count()).toBe(1);
    expect(await db.journalModification.count()).toBe(journalAvant);
  });

  it("refuse aussi une base qui n'a qu'un utilisateur DÉSACTIVÉ : elle a déjà vécu", async () => {
    attendreReussite(await initialiserLaProduction(LOUIS));
    await db.utilisateur.updateMany({ data: { actif: false } });
    attendreEchec(await initialiserLaProduction(LOUIS));
  });
});

describe("des données de départ incomplètes", () => {
  it("sans l'agence de départ : refus, et rien n'est écrit", async () => {
    await db.agence.deleteMany();
    const refus = attendreEchec(await initialiserLaProduction(LOUIS));
    expect(refus.message).toMatch(/Agence de départ : manque/);
    expect(await db.utilisateur.count()).toBe(0);
  });

  it("arrêtent tout AVANT la première écriture, en nommant ce qui manque", async () => {
    await db.poste.updateMany({ where: { code: "BUSINESS_MANAGER" }, data: { archiveLe: new Date() } });

    const refus = attendreEchec(await initialiserLaProduction(LOUIS));
    expect(refus.message).toMatch(/Postes : manque : BUSINESS_MANAGER/);
    expect(refus.message).toMatch(/Rien n'a été écrit/);
    expect(await db.utilisateur.count()).toBe(0);
  });
});
