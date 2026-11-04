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

  it("pose la date du dernier échange sur le contact", async () => {
    // C'est elle qui fait le tri « à relancer d'abord » de la vue de
    // prospection (lot 9b) : sans elle, l'écran s'ouvrirait en annonçant que
    // personne n'a jamais été contacté.
    const contact = await creerContact();

    attendreReussite(await activites.creerActivite(activiteSur(contact.id), contexte));

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.dernierContactLe?.getDate()).toBe(14);
  });

  it("ne fait jamais reculer la date du dernier échange", async () => {
    // Un appel de la semaine dernière consigné aujourd'hui ne doit pas faire
    // croire que la piste a refroidi. Même règle que sur le candidat.
    const contact = await creerContact({ statut: "EN_DISCUSSION" });
    attendreReussite(
      await activites.creerActivite(
        { type: "APPEL", sujet: "Récent", dateActivite: "2026-10-20T09:00", contactId: contact.id },
        contexte,
      ),
    );

    attendreReussite(
      await activites.creerActivite(
        { type: "APPEL", sujet: "Ancien", dateActivite: "2026-10-01T09:00", contactId: contact.id },
        contexte,
      ),
    );

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.dernierContactLe?.getDate()).toBe(20);
  });

  it("une note ne vaut pas un échange avec la personne", async () => {
    const contact = await creerContact();

    attendreReussite(await activites.creerActivite(activiteSur(contact.id, "NOTE"), contexte));

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.dernierContactLe).toBeNull();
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

  it("la date d'un échange sans heure est lue de la même façon", async () => {
    // Même lecture pour tout ce qui porte une date ET une heure : c'est le
    // chemin que prendra un échange remonté d'Outlook ou proposé par une
    // analyse de réunion, où la date arrive telle que l'outil l'a écrite.
    const contact = await creerContact();

    const activite = attendreReussite(
      await activites.creerActivite(
        { type: "APPEL", sujet: "Point hebdomadaire", dateActivite: "2026-11-10", contactId: contact.id },
        contexte,
      ),
    );

    expect([activite.dateActivite.getDate(), activite.dateActivite.getHours()]).toEqual([10, 0]);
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

  it("corriger l'énoncé d'une tâche ne la détache de rien", async () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR, et qui n'aurait eu lieu que
    // par l'écran. `modifierTache` remplace la fiche entière, rattachements
    // et personne assignée compris. Or la liste des tâches s'affiche dans
    // SEPT écrans, nourris par des requêtes différentes, dont aucune ne
    // charge l'identifiant de la personne assignée : un formulaire de
    // correction posé dans cette liste aurait renvoyé une fiche incomplète, et
    // réparer une faute de frappe aurait fait disparaître la tâche de la fiche
    // du contact où on l'avait programmée.
    const contact = await creerContact();
    const tache = attendreReussite(
      await taches.creerTache(
        { ...tacheMinimale, contactId: contact.id, compteId: contact.compteId },
        contexte,
      ),
    );
    const avant = await db.tache.findUniqueOrThrow({ where: { id: tache.id } });

    const corrigee = attendreReussite(
      await taches.corrigerTache(
        tache.id,
        {
          titre: "Relancer après le comité de direction",
          echeanceLe: "2026-10-22T09:00",
          priorite: "HAUTE",
        },
        contexte,
      ),
    );

    expect(corrigee.titre).toBe("Relancer après le comité de direction");
    expect(corrigee.priorite).toBe("HAUTE");

    // Et SURTOUT : ce que la correction n'a pas le droit de toucher.
    expect({
      contactId: corrigee.contactId,
      compteId: corrigee.compteId,
      besoinId: corrigee.besoinId,
      candidatId: corrigee.candidatId,
      assigneAId: corrigee.assigneAId,
      statut: corrigee.statut,
    }).toEqual({
      contactId: avant.contactId,
      compteId: avant.compteId,
      besoinId: avant.besoinId,
      candidatId: avant.candidatId,
      assigneAId: avant.assigneAId,
      statut: avant.statut,
    });
  });

  it("une correction ne touche qu'aux champs envoyés", async () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR, et qui n'apparaît qu'à l'API :
    // l'écran envoie toujours les quatre champs, un appelant n'envoie que ce
    // qu'il change. Or `texteOptionnel` lit un champ ABSENT comme un champ
    // vidé — repousser une échéance aurait effacé la précision de la tâche.
    const tache = attendreReussite(
      await taches.creerTache(
        { ...tacheMinimale, description: "Appeler avant 10 h.", priorite: "HAUTE" },
        contexte,
      ),
    );

    const corrigee = attendreReussite(
      await taches.corrigerTache(tache.id, { echeanceLe: "2026-10-28T09:00" }, contexte),
    );

    expect(corrigee.description).toBe("Appeler avant 10 h.");
    expect(corrigee.priorite).toBe("HAUTE");
    expect(corrigee.titre).toBe(tache.titre);
    expect(corrigee.echeanceLe.getDate()).toBe(28);
  });

  it("mais une précision VIDÉE est bien effacée", async () => {
    // L'autre moitié : absent ne touche à rien, vide efface — parce que c'est
    // ce que l'on a demandé. Sans quoi on ne pourrait plus retirer une note.
    const tache = attendreReussite(
      await taches.creerTache({ ...tacheMinimale, description: "À retirer." }, contexte),
    );

    const corrigee = attendreReussite(
      await taches.corrigerTache(tache.id, { description: "" }, contexte),
    );

    expect(corrigee.description).toBeNull();
  });

  it("refuse une correction qui ne corrige rien", async () => {
    const tache = attendreReussite(await taches.creerTache(tacheMinimale, contexte));

    const refus = attendreEchec(await taches.corrigerTache(tache.id, {}, contexte));

    // Un contrôle qui porte sur l'objet entier, et non sur un champ, se range
    // sous `_global` (`erreursParChamp`) : le désigner à `titre` ferait
    // clignoter un champ qui n'a rien de faux.
    expect(refus.erreurs?._global?.[0]).toContain("au moins");
  });

  it("une correction ne peut pas cocher une tâche au passage", async () => {
    // On coche une tâche (`basculerTache`), on ne la corrige pas : un statut
    // glissé dans la charge d'une correction doit rester sans effet.
    const tache = attendreReussite(await taches.creerTache(tacheMinimale, contexte));

    const corrigee = attendreReussite(
      await taches.corrigerTache(
        tache.id,
        {
          titre: "Toujours à faire",
          echeanceLe: "2026-10-22T09:00",
          priorite: "NORMALE",
          statut: "FAITE",
        },
        contexte,
      ),
    );

    expect(corrigee.statut).toBe("A_FAIRE");
    expect(corrigee.termineeLe).toBeNull();
  });

  it("une échéance SANS HEURE est comprise à minuit local", async () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR, et il ne se voyait que par
    // l'API. `new Date("2026-11-10")` est lu à l'heure de Greenwich par la
    // norme, là où `new Date("2026-11-10T09:00")` est lu en heure locale : la
    // même chaîne, six caractères de moins, et le fuseau change. Les écrans
    // envoient toujours l'heure, si bien que le piège leur échappait ; une
    // tâche demandée par l'API pour le 10 novembre s'affichait « 01:00 », et
    // une tâche datée du jour même était « en retard » une minute plus tard.
    //
    // Le fuseau des tests est fixé à Europe/Paris (`vitest.config.mts`) :
    // sans lui, cette régression ne se verrait pas sur une machine en UTC.
    const tache = attendreReussite(
      await taches.creerTache({ ...tacheMinimale, echeanceLe: "2026-11-10" }, contexte),
    );

    expect([tache.echeanceLe.getDate(), tache.echeanceLe.getHours()]).toEqual([10, 0]);
  });

  it("une échéance AVEC heure garde la sienne", async () => {
    // L'autre moitié : compléter une date nue ne doit pas écraser l'heure
    // que les écrans envoient.
    const tache = attendreReussite(
      await taches.creerTache({ ...tacheMinimale, echeanceLe: "2026-11-10T14:30" }, contexte),
    );

    expect([tache.echeanceLe.getHours(), tache.echeanceLe.getMinutes()]).toEqual([14, 30]);
  });

  it("refuse une bascule dont l'état n'est pas un booléen", async () => {
    const tache = attendreReussite(await taches.creerTache(tacheMinimale, contexte));

    attendreEchec(await taches.basculerTache(tache.id, { faite: "oui" }, contexte));
  });
});
