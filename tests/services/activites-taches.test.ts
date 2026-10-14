import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as activites from "@/lib/services/activites";
import * as taches from "@/lib/services/taches";
import { attendreEchec, attendreReussite, contexteDe, creerContact } from "../outils";

const contexte = contexteDe(null);

function activiteSur(contactId: string, type = "APPEL") {
  return { type, sujet: "Premier appel", dateActivite: "2026-10-14T10:30", contactId };
}

const tacheMinimale = {
  titre: "Relancer après le comité",
  echeanceLe: "2026-10-20T09:00",
  statut: "A_FAIRE",
  priorite: "NORMALE",
};

describe("service des activités", () => {
  it("fait passer un contact « à contacter » en « contacté » après un appel", async () => {
    const contact = await creerContact();

    attendreReussite(await activites.creerActivite(activiteSur(contact.id), contexte));

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.statut).toBe("CONTACTE");
  });

  it("ne change pas le statut pour une simple note", async () => {
    const contact = await creerContact();

    attendreReussite(await activites.creerActivite(activiteSur(contact.id, "NOTE"), contexte));

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.statut).toBe("A_CONTACTER");
  });

  it("ne fait jamais reculer un contact déjà plus avancé", async () => {
    const contact = await creerContact();
    await db.contact.update({ where: { id: contact.id }, data: { statut: "EN_DISCUSSION" } });

    attendreReussite(await activites.creerActivite(activiteSur(contact.id), contexte));

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.statut).toBe("EN_DISCUSSION");
  });

  it("refuse une activité rattachée à rien", async () => {
    attendreEchec(
      await activites.creerActivite(
        { type: "APPEL", sujet: "Appel", dateActivite: "2026-10-14T10:30" },
        contexte,
      ),
    );
    expect(await db.activite.count()).toBe(0);
  });
});

describe("service des tâches", () => {
  it("date la réalisation quand la tâche est cochée, et l'efface si on la rouvre", async () => {
    const tache = attendreReussite(await taches.creerTache(tacheMinimale, contexte));
    expect(tache.termineeLe).toBeNull();

    const faite = attendreReussite(await taches.basculerTache(tache.id, { faite: true }, contexte));
    expect(faite.termineeLe).toBeInstanceOf(Date);

    const rouverte = attendreReussite(
      await taches.basculerTache(tache.id, { faite: false }, contexte),
    );
    expect(rouverte.termineeLe).toBeNull();
  });

  it("conserve la date de réalisation quand on corrige une tâche déjà faite", async () => {
    const tache = attendreReussite(await taches.creerTache(tacheMinimale, contexte));
    const dateRealisation = new Date("2026-10-01T17:00:00");
    await db.tache.update({
      where: { id: tache.id },
      data: { statut: "FAITE", termineeLe: dateRealisation },
    });

    const { tache: corrigee } = attendreReussite(
      await taches.modifierTache(
        tache.id,
        { ...tacheMinimale, titre: "Relancer après le comité de direction", statut: "FAITE" },
        contexte,
      ),
    );

    expect(corrigee.termineeLe).toEqual(dateRealisation);
  });

  it("refuse une bascule dont l'état n'est pas un booléen", async () => {
    const tache = attendreReussite(await taches.creerTache(tacheMinimale, contexte));

    attendreEchec(await taches.basculerTache(tache.id, { faite: "oui" }, contexte));
  });
});
