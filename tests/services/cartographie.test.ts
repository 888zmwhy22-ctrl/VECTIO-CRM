/**
 * =============================================================================
 *  Lot « Intelligence de compte » — IC3 : la carte d'un compte
 * =============================================================================
 *  Le niveau de relation se calcule (seule la confiance se déclare) ; les
 *  trous se jugent sur tous les contacts ; LA CARTE N'AFFICHE PAS UN CANDIDAT
 *  HORS PÉRIMÈTRE — elle le compte, sans rien en dire.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleNom } from "@/lib/dedoublonnage";
import { niveauRelation } from "@/lib/relation";
import { estALaDsi, familleDeduite, familleEffective } from "@/lib/familles-direction";
import { lireCartographie, trousDuCompte } from "@/lib/services/intelligence-compte";
import {
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const MAINTENANT = new Date("2026-11-25T12:00:00");

describe("le niveau de relation", () => {
  const echange = (type: string, date: string, autres: Partial<{ etatRendezVous: string; issueAppel: string }> = {}) => ({
    type,
    dateActivite: new Date(date),
    etatRendezVous: autres.etatRendezVous ?? null,
    issueAppel: autres.issueAppel ?? null,
  });

  it("vaut « identifié » sans échange, « contacté » après un appel décroché, « rencontré » après un RDV réalisé", () => {
    expect(niveauRelation([], null, MAINTENANT)).toBe("IDENTIFIE");
    expect(niveauRelation([echange("APPEL", "2026-11-01", { issueAppel: "NRP" })], null, MAINTENANT)).toBe("IDENTIFIE");
    expect(niveauRelation([echange("APPEL", "2026-11-01", { issueAppel: "RAPPELER" })], null, MAINTENANT)).toBe("CONTACTE");
    expect(niveauRelation([echange("RDV", "2026-11-01", { etatRendezVous: "REALISE" })], null, MAINTENANT)).toBe("RENCONTRE");
  });

  it("ne compte pas un rendez-vous pris, annulé ou à venir comme une rencontre", () => {
    expect(niveauRelation([echange("RDV", "2026-12-01", { etatRendezVous: "PRIS" })], null, MAINTENANT)).toBe("IDENTIFIE");
    expect(niveauRelation([echange("RDV", "2026-11-01", { etatRendezVous: "ANNULE" })], null, MAINTENANT)).toBe("CONTACTE");
  });

  it("retient le plus élevé du calculé et de la confiance déclarée", () => {
    expect(niveauRelation([], "EN_CONFIANCE", MAINTENANT)).toBe("EN_CONFIANCE");
  });
});

describe("la famille de direction déduite", () => {
  const p = (intitulePoste: string | null, departement: string | null = null, familleDirection: string | null = null) => ({
    intitulePoste,
    departement,
    familleDirection,
  });

  it("se lit dans le poste, puis dans le service", () => {
    expect(familleDeduite(p("Directeur des Systèmes d'Information Groupe", "Direction Générale"))).toBe("DSI");
    expect(familleDeduite(p("Chief Data Officer"))).toBe("DATA_DIGITAL");
    expect(familleDeduite(p("Talent Acquisition Manager", "Ressources Humaines"))).toBe("RH");
    expect(familleDeduite(p("Responsable", "Achats indirects"))).toBe("ACHATS");
    expect(familleDeduite(p("Chef de projet"))).toBeNull();
  });

  it("cède toujours à la famille déclarée", () => {
    expect(familleEffective(p("CTO", null, "DIRECTION_GENERALE"))).toEqual({ famille: "DIRECTION_GENERALE", deduite: false });
    expect(familleEffective(p("CTO"))).toEqual({ famille: "DSI", deduite: true });
  });

  it("reconnaît un RSSI, un CTO ou un directeur informatique comme DSI", () => {
    expect(estALaDsi(p("RSSI"))).toBe(true);
    expect(estALaDsi(p("Directrice informatique"))).toBe(true);
    expect(estALaDsi(p("Acheteur IT", null, "ACHATS"))).toBe(false);
  });
});

describe("les trous de la carte", () => {
  it("une direction sans personne, puis sans décideur ; et aucun décideur nulle part", () => {
    const trous = trousDuCompte(
      ["DSI", "ACHATS", "DATA_DIGITAL"],
      [
        { familleDirection: "DSI", roleInfluence: "PRESCRIPTEUR", visible: true },
        { familleDirection: "ACHATS", roleInfluence: "ACHETEUR", visible: false },
      ],
    );
    expect(trous).toEqual([
      { famille: null, nature: "DECIDEUR", couverteAilleurs: false },
      { famille: "DSI", nature: "DECIDEUR", couverteAilleurs: false },
      { famille: "ACHATS", nature: "DECIDEUR", couverteAilleurs: true },
      { famille: "DATA_DIGITAL", nature: "PERSONNE", couverteAilleurs: false },
    ]);
  });
});

describe("la carte d'un compte", () => {
  async function personne(nom: string, proprietaireId: string | null) {
    return db.candidat.create({
      data: { prenom: "Alex", nom, proprietaireId, source: "SAISIE_MANUELLE", cleNom: cleNom("Alex", nom) },
    });
  }

  it("n'affiche pas un candidat hors périmètre : elle le compte, sans le nommer", async () => {
    const moi = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const autre = await creerUtilisateur("MANAGER", { prenom: "Yanis" });
    const compte = await db.compte.create({ data: { nom: "Polaris", proprietaireId: moi.id } });

    // Une personne EN MISSION chez un AUTRE client, portée par l'autre équipe :
    // sa fiche m'est fermée (règle du vivier). Elle a travaillé chez Polaris.
    const cachee = await personne("Cachée", autre.id);
    const ailleurs = await creerCompte("Client de l'autre équipe");
    const besoin = await creerBesoinEnBase({ compteId: ailleurs.id, proprietaireId: autre.id });
    await creerMissionEnBase({ candidatId: cachee.id, compteId: ailleurs.id, besoinId: besoin.id, proprietaireId: autre.id });
    await db.experienceCandidat.create({
      data: { candidatId: cachee.id, entreprise: "Polaris", compteId: compte.id, interlocuteurNom: "Jean Secret" },
    });
    // Une personne DISPONIBLE : le vivier commun, visible de tous.
    const visible = await personne("Visible", autre.id);
    await db.experienceCandidat.create({ data: { candidatId: visible.id, entreprise: "Polaris", compteId: compte.id } });

    const carte = attendreReussite(await lireCartographie(compte.id, contexteDUn(moi), MAINTENANT));
    expect(carte.anciens.map((a) => a.candidatId)).toEqual([visible.id]);
    expect(carte.personnesHorsPerimetre).toBe(1);
    // Rien de la personne cachée ne passe, ni par les références.
    expect(JSON.stringify(carte)).not.toContain("Cachée");
    expect(JSON.stringify(carte)).not.toContain("Jean Secret");

    // La direction, qui voit tout, la voit.
    const total = attendreReussite(await lireCartographie(compte.id, contexteDe(null), MAINTENANT));
    expect(total.anciens.map((a) => a.candidatId).sort()).toEqual([cachee.id, visible.id].sort());
    expect(total.personnesHorsPerimetre).toBe(0);
  });

  it("ne montre une mission que si l'on voit la mission", async () => {
    const moi = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const autre = await creerUtilisateur("MANAGER", { prenom: "Yanis" });
    const compte = await db.compte.create({ data: { nom: "Andromède", proprietaireId: autre.id } });
    const consultant = await personne("Consultant", autre.id);
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: autre.id });
    await creerMissionEnBase({ candidatId: consultant.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: autre.id });

    const carte = attendreReussite(await lireCartographie(compte.id, contexteDUn(moi), MAINTENANT));
    expect(carte.consultants).toEqual([]);
    expect(carte.personnesHorsPerimetre).toBe(1);
  });

  it("ne propose une référence qu'avec l'accord du candidat", async () => {
    const compte = await creerCompte("Cassiopée");
    const contact = await db.contact.create({ data: { prenom: "Paul", nom: "Durand", compteId: compte.id, societes: { create: [{ societeCode: "mistral" }] } } });
    const sansAccord = await personne("SansAccord", null);
    const avecAccord = await personne("AvecAccord", null);
    await db.experienceCandidat.create({
      data: { candidatId: sansAccord.id, entreprise: "Cassiopée", compteId: compte.id, interlocuteurContactId: contact.id },
    });
    await db.experienceCandidat.create({
      data: {
        candidatId: avecAccord.id,
        entreprise: "Cassiopée",
        compteId: compte.id,
        interlocuteurContactId: contact.id,
        accordReference: "OUI",
      },
    });

    const carte = attendreReussite(await lireCartographie(compte.id, contexteDe(null), MAINTENANT));
    const parCandidat = new Map(carte.references.map((r) => [r.candidatId, r.proposable]));
    expect(parCandidat.get(sansAccord.id)).toBe(false);
    expect(parCandidat.get(avecAccord.id)).toBe(true);
  });

  it("range les personnes par famille de direction et calcule leur niveau", async () => {
    const compte = await creerCompte("Lyra");
    const dsi = await db.contact.create({
      data: { prenom: "Marie", nom: "Dsi", compteId: compte.id, familleDirection: "DSI", roleInfluence: "DECIDEUR", societes: { create: [{ societeCode: "mistral" }] } },
    });
    await db.activite.create({
      data: { type: "RDV", sujet: "Découverte", contactId: dsi.id, dateActivite: new Date("2026-11-03T10:00:00"), etatRendezVous: "REALISE" },
    });

    const carte = attendreReussite(await lireCartographie(compte.id, contexteDe(null), MAINTENANT));
    const direction = carte.comptes[0].directions.find((d) => d.famille === "DSI");
    expect(direction?.personnes[0]).toMatchObject({ id: dsi.id, niveau: "RENCONTRE" });
    expect(carte.trous.some((t) => t.famille === "DSI")).toBe(false);
  });
});
