/**
 * =============================================================================
 *  Lectures des services — ce que l'API et l'assistant IA liront
 * =============================================================================
 *  Les écrans lisaient ces objets en direct. Les déplacer dans les services a
 *  mis au jour deux fuites de cloisonnement que seul un écran masquait : un
 *  compte est PARTAGÉ, ses besoins sont CLOISONNÉS ; un candidat est PARTAGÉ,
 *  ses positionnements sont CLOISONNÉS. Lus par la relation, les uns
 *  remontaient avec les autres.
 *
 *  Ces tests passent par les services, pas par les pages : au lot 6, l'API et
 *  l'assistant IA n'auront pas d'écran pour les rattraper.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as activites from "@/lib/services/activites";
import * as candidats from "@/lib/services/candidats";
import * as comptes from "@/lib/services/comptes";
import * as contacts from "@/lib/services/contacts";
import * as taches from "@/lib/services/taches";
import { PAR_PAGE_MAX } from "@/lib/services/liste";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

let numero = 0;
const emailUnique = () => `lecture-${(numero += 1)}@exemple.test`;

/** Un compte partagé, portant un besoin suivi par une autre équipe. */
async function compteAvecBesoinDUnAutre() {
  const [moi, autreEquipe] = await Promise.all([
    creerUtilisateur("MANAGER"),
    creerUtilisateur("MANAGER"),
  ]);
  const compte = await creerCompte();
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: autreEquipe.id });

  return { moi, autreEquipe, compte, besoin };
}

describe("fiche d'un compte : partagée, mais ses besoins sont cloisonnés", () => {
  it("un ingénieur d'affaires ne voit pas le besoin d'une autre équipe", async () => {
    const { moi, compte } = await compteAvecBesoinDUnAutre();

    const fiche = attendreReussite(
      await comptes.lireFicheCompte(compte.id, {}, contexteDe(moi.id, { ...contexteDuCode("MANAGER") })),
    );

    expect(fiche.besoins).toHaveLength(0);
    // Annoncé, pas passé sous silence : un trou inexpliqué ferait rappeler ce
    // client pour rien.
    expect(fiche.besoinsHorsPerimetre).toBe(1);
  });

  it("la direction les voit tous, et n'en cache aucun", async () => {
    const { compte } = await compteAvecBesoinDUnAutre();
    const direction = await creerUtilisateur("DIRECTEUR");

    const fiche = attendreReussite(
      await comptes.lireFicheCompte(compte.id, {}, contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") })),
    );

    expect(fiche.besoins).toHaveLength(1);
    expect(fiche.besoinsHorsPerimetre).toBe(0);
  });

  it("le porteur du besoin le voit sur le compte partagé", async () => {
    const { autreEquipe, compte } = await compteAvecBesoinDUnAutre();

    const fiche = attendreReussite(
      await comptes.lireFicheCompte(
        compte.id,
        {},
        contexteDe(autreEquipe.id, { ...contexteDuCode("MANAGER") }),
      ),
    );

    expect(fiche.besoins).toHaveLength(1);
    expect(fiche.besoinsHorsPerimetre).toBe(0);
  });

  it("un compte qui n'existe plus : INTROUVABLE, pas une fiche vide", async () => {
    const refus = attendreEchec(
      await comptes.lireFicheCompte("identifiant-inconnu", {}, contexteDe(null)),
    );

    expect(refus.code).toBe("INTROUVABLE");
  });
});

describe("le titre d'un besoin ne voyage pas par un échange ou une tâche", () => {
  it("l'étiquette du besoin disparaît, l'échange reste", async () => {
    const { moi, autreEquipe, compte, besoin } = await compteAvecBesoinDUnAutre();

    attendreReussite(
      await activites.creerActivite(
        {
          type: "EMAIL",
          sens: "SORTANT",
          sujet: "Envoi de deux profils",
          dateActivite: "2026-10-20T10:00",
          compteId: compte.id,
          besoinId: besoin.id,
        },
        contexteDe(autreEquipe.id, { ...contexteDuCode("MANAGER") }),
      ),
    );

    const fiche = attendreReussite(
      await comptes.lireFicheCompte(compte.id, {}, contexteDe(moi.id, { ...contexteDuCode("MANAGER") })),
    );

    // L'échange est partagé : il reste, avec son compte rendu. Le titre de
    // l'affaire, lui, ne sort pas de son périmètre.
    expect(fiche.activites).toHaveLength(1);
    expect(fiche.activites[0].sujet).toBe("Envoi de deux profils");
    expect(fiche.activites[0].besoin).toBeNull();
  });

  it("et la liste des échanges obéit à la même règle", async () => {
    const { moi, autreEquipe, besoin } = await compteAvecBesoinDUnAutre();

    attendreReussite(
      await activites.creerActivite(
        {
          type: "NOTE",
          sujet: "Point interne",
          dateActivite: "2026-10-20T10:00",
          besoinId: besoin.id,
        },
        contexteDe(autreEquipe.id, { ...contexteDuCode("MANAGER") }),
      ),
    );

    const vueDuCollegue = await activites.listerActivites(
      { besoinId: besoin.id },
      contexteDe(moi.id, { ...contexteDuCode("MANAGER") }),
    );
    const vueDuPorteur = await activites.listerActivites(
      { besoinId: besoin.id },
      contexteDe(autreEquipe.id, { ...contexteDuCode("MANAGER") }),
    );

    expect(vueDuCollegue.lignes[0].besoin).toBeNull();
    expect(vueDuPorteur.lignes[0].besoin?.titre).toBe(besoin.titre);
  });
});

describe("fiche d'un candidat : partagée, mais ses présentations sont cloisonnées", () => {
  async function candidatPresenteParUnAutre() {
    const [moi, autreEquipe] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: autreEquipe.id });
    const candidat = await creerCandidatEnBase();
    await db.positionnement.create({
      data: {
        besoinId: besoin.id,
        candidatId: candidat.id,
        etape: "RT",
        proprietaireId: autreEquipe.id,
      },
    });

    return { moi, autreEquipe, candidat };
  }

  it("un collègue ne voit pas chez qui il est présenté", async () => {
    const { moi, candidat } = await candidatPresenteParUnAutre();

    const fiche = attendreReussite(
      await candidats.lireFicheCandidat(candidat.id, {}, contexteDe(moi.id, { ...contexteDuCode("MANAGER") })),
    );

    expect(fiche.positionnements).toHaveLength(0);
    // Il sait quand même qu'il est déjà pris : sans ce nombre, il le
    // proposerait une seconde fois au même client.
    expect(fiche.positionnementsHorsPerimetre).toBe(1);
  });

  it("celui qui l'a présenté voit sa présentation", async () => {
    const { autreEquipe, candidat } = await candidatPresenteParUnAutre();

    const fiche = attendreReussite(
      await candidats.lireFicheCandidat(
        candidat.id,
        {},
        contexteDe(autreEquipe.id, { ...contexteDuCode("MANAGER") }),
      ),
    );

    expect(fiche.positionnements).toHaveLength(1);
    expect(fiche.positionnementsHorsPerimetre).toBe(0);
  });
});

describe("la rémunération reste la seule donnée réservée du CRM", () => {
  async function consultantRemunere() {
    const candidat = await creerCandidatEnBase({ etape: "RH_PLUS", statut: "CONSULTANT" });
    await db.candidat.update({ where: { id: candidat.id }, data: { salaireAnnuelCentimes: 52000 } });
    return candidat;
  }

  it("masquée dans la liste du vivier pour un recruteur", async () => {
    const candidat = await consultantRemunere();
    const commercial = await creerUtilisateur("RECRUTEUR");

    const vue = await candidats.listerCandidats(
      { recherche: candidat.nom },
      contexteDe(commercial.id, { ...contexteDuCode("RECRUTEUR") }),
    );

    expect(vue.salaireVisible).toBe(false);
    expect(vue.lignes[0]?.salaireAnnuelCentimes).toBeNull();
  });

  it("visible pour la direction, dans la liste comme sur la fiche", async () => {
    const candidat = await consultantRemunere();
    const direction = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") });

    const vue = await candidats.listerCandidats({ recherche: candidat.nom }, contexte);
    const fiche = attendreReussite(await candidats.lireFicheCandidat(candidat.id, {}, contexte));

    expect(vue.lignes[0]?.salaireAnnuelCentimes).toBe(52000);
    expect(fiche.salaireAnnuelCentimes).toBe(52000);
  });

  it("masquée jusque dans le formulaire de modification", async () => {
    const candidat = await consultantRemunere();
    const recruteur = await creerUtilisateur("RECRUTEUR");

    const lu = attendreReussite(
      await candidats.lireCandidatAModifier(
        candidat.id,
        contexteDe(recruteur.id, { ...contexteDuCode("RECRUTEUR") }),
      ),
    );

    // Sans ce masque, il suffirait d'ouvrir le formulaire pour lire le montant.
    expect(lu.salaireAnnuelCentimes).toBeNull();
  });
});

describe("toute liste est bornée, et dit combien il en reste", () => {
  it("le plafond ne se laisse pas relever par l'appelant", async () => {
    await creerCompte("Banque A");

    const vue = await comptes.listerComptes({ parPage: 10_000 }, contexteDe(null));

    // Sans ce plafond, un « GET /comptes » innocent ramènerait toute la base.
    expect(vue.parPage).toBe(PAR_PAGE_MAX);
  });

  it("une page tronquée annonce le total, pas seulement ce qu'elle montre", async () => {
    await creerCompte("Banque A");
    await creerCompte("Banque B");
    await creerCompte("Banque C");

    const vue = await comptes.listerComptes({ parPage: 2 }, contexteDe(null));

    expect(vue.lignes).toHaveLength(2);
    expect(vue.total).toBe(3);
    expect(vue.page).toBe(1);
  });

  it("des bornes absurdes ne cassent rien", async () => {
    const vue = await comptes.listerComptes({ page: -5, parPage: 0 }, contexteDe(null));

    expect(vue.page).toBe(1);
    expect(vue.parPage).toBeGreaterThan(0);
  });
});

describe("les listes rendent ce que les écrans affichaient", () => {
  it("les contacts d'une entreprise, avec son nom pour le sous-titre", async () => {
    const compte = await creerCompte("Hélio Énergie");
    const contact = await creerContact({ email: emailUnique() });
    await db.contact.update({ where: { id: contact.id }, data: { compteId: compte.id } });

    const vue = await contacts.listerContacts({ compteId: compte.id }, contexteDe(null));

    expect(vue.lignes).toHaveLength(1);
    expect(vue.compteFiltre?.nom).toBe("Hélio Énergie");
  });

  it("les tâches du jour, groupées par urgence et non par date", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDe(utilisateur.id);
    const compte = await creerCompte();

    attendreReussite(
      await taches.creerTache(
        {
          titre: "Relancer",
          echeanceLe: "2020-01-01T09:00",
          statut: "A_FAIRE",
          priorite: "NORMALE",
          compteId: compte.id,
        },
        contexte,
      ),
    );

    const groupes = await taches.listerTachesDuJour({ portee: "mistral" }, contexte);

    expect(groupes.enRetard.map((tache) => tache.titre)).toContain("Relancer");
    expect(groupes.aVenir.map((tache) => tache.titre)).not.toContain("Relancer");
  });
});
