/**
 * Candidats : création, dédoublonnage à la saisie, date de dernier contact,
 * et protection des personnes opposées au démarchage.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as candidats from "@/lib/services/candidats";
import * as activites from "@/lib/services/activites";
import * as taches from "@/lib/services/taches";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerCandidatEnBase,
  creerUtilisateur,
} from "../outils";

const candidatMinimal = { prenom: "Léa", nom: "Fontaine" };

describe("créer un candidat", () => {
  it("accepte une saisie minimale, et le confie à qui le saisit", async () => {
    const moi = await creerUtilisateur("RECRUTEUR");

    const candidat = attendreReussite(
      await candidats.creerCandidat(candidatMinimal, contexteDe(moi.id, { ...contexteDuCode("RECRUTEUR") })),
    );

    expect(candidat.proprietaireId).toBe(moi.id);
    // Un nouveau candidat entre au début du processus.
    expect([candidat.etape, candidat.statut]).toEqual(["SOURCING", "EN_PROCESS"]);
    expect(candidat.cleNom).toBe("fontaine lea");

    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "CANDIDAT", objetId: candidat.id },
    });
    expect(ligne.action).toBe("CREATION");
  });

  it("calcule les clés de dédoublonnage, jamais saisies à la main", async () => {
    const candidat = attendreReussite(
      await candidats.creerCandidat(
        {
          ...candidatMinimal,
          telephone: "06 12 34 56 78",
          linkedinUrl: "linkedin.com/in/lea-fontaine",
        },
        contexteDe(null),
      ),
    );

    expect(candidat.cleTelephone).toBe("+33612345678");
    expect(candidat.cleLinkedin).toBe("lea-fontaine");
  });
});

describe("dédoublonnage à la saisie", () => {
  it("refuse un second candidat avec le même email", async () => {
    await creerCandidatEnBase({ email: "lea@exemple.test" });

    const refus = attendreEchec(
      await candidats.creerCandidat(
        { ...candidatMinimal, email: "LEA@exemple.test" },
        contexteDe(null),
      ),
    );

    expect(refus.message).toContain("existe déjà");
    expect(refus.erreurs?.email).toBeDefined();
  });

  it("refuse le même téléphone, même écrit autrement", async () => {
    await creerCandidatEnBase({ telephone: "+33 6 12 34 56 78" });

    const refus = attendreEchec(
      await candidats.creerCandidat(
        { ...candidatMinimal, telephone: "06.12.34.56.78" },
        contexteDe(null),
      ),
    );

    expect(refus.message).toContain("même téléphone");
  });

  it("refuse le même profil LinkedIn", async () => {
    await creerCandidatEnBase({ linkedinUrl: "https://www.linkedin.com/in/lea-fontaine/" });

    attendreEchec(
      await candidats.creerCandidat(
        { ...candidatMinimal, linkedinUrl: "linkedin.com/in/LEA-FONTAINE?trk=abc" },
        contexteDe(null),
      ),
    );
  });

  it("dit quand et par qui la personne a déjà été contactée", async () => {
    const camille = await creerUtilisateur("RECRUTEUR");
    await db.utilisateur.update({
      where: { id: camille.id },
      data: { prenom: "Camille", nom: "Moreau" },
    });
    const existant = await creerCandidatEnBase({ email: "lea@exemple.test" });
    attendreReussite(
      await activites.creerActivite(
        {
          type: "APPEL",
          sujet: "Premier échange",
          dateActivite: "2026-09-12T10:00",
          candidatId: existant.id,
        },
        contexteDe(camille.id),
      ),
    );

    const refus = attendreEchec(
      await candidats.creerCandidat(
        { ...candidatMinimal, email: "lea@exemple.test" },
        contexteDe(null),
      ),
    );

    expect(refus.message).toContain("déjà contacté le 12/09/2026 par Camille Moreau");
  });

  it("invite à restaurer une fiche archivée plutôt qu'à en recréer une", async () => {
    const existant = await creerCandidatEnBase({ email: "lea@exemple.test" });
    await db.candidat.update({ where: { id: existant.id }, data: { archiveLe: new Date() } });

    const refus = attendreEchec(
      await candidats.creerCandidat(
        { ...candidatMinimal, email: "lea@exemple.test" },
        contexteDe(null),
      ),
    );

    expect(refus.message).toContain("restaurez-la");
  });

  it("n'avertit que, sans bloquer, pour un simple homonyme", async () => {
    await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });

    const correspondances = attendreReussite(
      await candidats.chercherDoublonsCandidat({ prenom: "LEA", nom: "fontaine" }, contexteDe(null)),
    );
    expect(correspondances).toHaveLength(1);
    expect(correspondances[0].motifs).toEqual(["NOM"]);
    expect(correspondances[0].bloquant).toBe(false);

    // Deux homonymes existent : la création reste possible.
    attendreReussite(await candidats.creerCandidat(candidatMinimal, contexteDe(null)));
  });

  it("une fiche ne se signale pas elle-même lors de sa modification", async () => {
    const candidat = attendreReussite(
      await candidats.creerCandidat(
        { ...candidatMinimal, email: "lea@exemple.test", telephone: "0612345678" },
        contexteDe(null),
      ),
    );

    attendreReussite(
      await candidats.modifierCandidat(
        candidat.id,
        { ...candidatMinimal, email: "lea@exemple.test", telephone: "06 12 34 56 78", titre: "Data Engineer" },
        contexteDe(null),
      ),
    );
  });
});

describe("date de dernier contact", () => {
  it("avance avec chaque échange, mais pas avec une simple note ni un échange plus ancien", async () => {
    const candidat = await creerCandidatEnBase();
    const relire = async () =>
      (await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).dernierContactLe;

    await activites.creerActivite(
      { type: "NOTE", sujet: "Remarque", dateActivite: "2026-10-01T09:00", candidatId: candidat.id },
      contexteDe(null),
    );
    expect(await relire()).toBeNull();

    await activites.creerActivite(
      { type: "ENTRETIEN", sujet: "Qualification", dateActivite: "2026-10-10T09:00", candidatId: candidat.id },
      contexteDe(null),
    );
    expect((await relire())?.toISOString()).toBe(new Date("2026-10-10T09:00").toISOString());

    // Un appel de la semaine précédente, consigné en retard, ne fait pas
    // reculer l'échéance de conservation.
    await activites.creerActivite(
      { type: "APPEL", sujet: "Rappel", dateActivite: "2026-10-03T09:00", candidatId: candidat.id },
      contexteDe(null),
    );
    expect((await relire())?.toISOString()).toBe(new Date("2026-10-10T09:00").toISOString());
  });
});

describe("opposition au démarchage", () => {
  it("interdit de programmer une relance vers un candidat opposé", async () => {
    const candidat = await creerCandidatEnBase({ optOut: true });

    const refus = attendreEchec(
      await taches.creerTache(
        {
          titre: "Relancer",
          echeanceLe: "2026-11-01T09:00",
          statut: "A_FAIRE",
          priorite: "NORMALE",
          candidatId: candidat.id,
        },
        contexteDe(null),
      ),
    );

    expect(refus.message).toContain("opposé au démarchage");
  });
});
