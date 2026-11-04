import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as contacts from "@/lib/services/contacts";
import { attendreEchec, attendreReussite, contexteDe, creerContact } from "../outils";

const contexte = contexteDe(null);

const contactMinimal = {
  prenom: "Léa",
  nom: "Fontaine",
  statut: "A_CONTACTER",
  source: "SAISIE_MANUELLE",
};

describe("service des contacts", () => {
  it("crée un contact à partir des seuls champs obligatoires", async () => {
    const contact = attendreReussite(await contacts.creerContact(contactMinimal, contexte));

    expect(contact.optOut).toBe(false);
    expect(contact.optOutLe).toBeNull();
    // RGPD : la provenance et la date de collecte sont toujours renseignées.
    expect(contact.source).toBe("SAISIE_MANUELLE");
    expect(contact.dateCollecte).toBeInstanceOf(Date);
  });

  it("refuse un email déjà utilisé, en nommant la personne qui le porte", async () => {
    await creerContact({ email: "lea.fontaine@exemple.test" });

    const echec = attendreEchec(
      await contacts.creerContact(
        { ...contactMinimal, email: "Lea.Fontaine@Exemple.test" },
        contexte,
      ),
    );

    expect(echec.message).toContain("Camille Rivière");
    expect(echec.erreurs?.email).toBeDefined();
  });

  it("laisse un contact conserver son propre email en modification", async () => {
    const existant = await creerContact({ email: "lea.fontaine@exemple.test" });

    attendreReussite(
      await contacts.modifierContact(
        existant.id,
        { ...contactMinimal, email: "lea.fontaine@exemple.test" },
        contexte,
      ),
    );
  });

  it("date l'opposition RGPD et ne la rajeunit jamais en réenregistrant", async () => {
    const cree = attendreReussite(
      await contacts.creerContact({ ...contactMinimal, optOut: true }, contexte),
    );
    expect(cree.optOutLe).toBeInstanceOf(Date);

    // On recule artificiellement la date pour rendre la comparaison certaine.
    const dateOpposition = new Date("2026-01-15T10:00:00");
    await db.contact.update({ where: { id: cree.id }, data: { optOutLe: dateOpposition } });

    const { contact } = attendreReussite(
      await contacts.modifierContact(
        cree.id,
        { ...contactMinimal, optOut: true, notes: "Rappelé par erreur" },
        contexte,
      ),
    );
    expect(contact.optOutLe).toEqual(dateOpposition);
  });

  it("efface la date d'opposition quand elle est levée", async () => {
    const existant = await creerContact({ optOut: true });

    const { contact } = attendreReussite(
      await contacts.modifierContact(existant.id, { ...contactMinimal, optOut: false }, contexte),
    );

    expect(contact.optOut).toBe(false);
    expect(contact.optOutLe).toBeNull();
  });

  it("refuse qu'un contact soit son propre manager", async () => {
    const existant = await creerContact();

    const echec = attendreEchec(
      await contacts.modifierContact(
        existant.id,
        { ...contactMinimal, managerId: existant.id },
        contexte,
      ),
    );

    expect(echec.erreurs?.managerId).toBeDefined();
  });

  it("refuse un statut qui n'existe pas dans le référentiel", async () => {
    const existant = await creerContact();

    attendreEchec(
      await contacts.changerStatutContact(existant.id, { statut: "VIP" }, contexte),
    );

    const relu = await db.contact.findUniqueOrThrow({ where: { id: existant.id } });
    expect(relu.statut).toBe("A_CONTACTER");
  });

  it("change le seul commentaire, et le journalise", async () => {
    const existant = await creerContact({ notes: "Rencontré au salon Big Data." });

    const modifie = attendreReussite(
      await contacts.changerNotesContact(
        existant.id,
        { notes: "Échange intéressant, à rappeler le 12/11." },
        contexte,
      ),
    );

    expect(modifie.notes).toBe("Échange intéressant, à rappeler le 12/11.");
    // La note est un champ SUIVI : savoir qui a écrit « ne pas rappeler », et
    // quand, fait partie de ce qu'on veut pouvoir dire (règle 9).
    const trace = await db.journalModification.findFirst({
      where: { objet: "CONTACT", objetId: existant.id, champ: "notes" },
    });
    expect(trace?.nouvelleValeur).toMatch(/12\/11/);
  });

  it("efface le commentaire quand on l'enregistre vide", async () => {
    const existant = await creerContact({ notes: "À supprimer." });

    const modifie = attendreReussite(
      await contacts.changerNotesContact(existant.id, { notes: "" }, contexte),
    );

    // `texteOptionnel` lit une chaîne vide comme `null` : vider le champ et
    // enregistrer EFFACE la note, ce qui est bien ce qu'on a demandé.
    expect(modifie.notes).toBeNull();
  });

  it("refuse de commenter une fiche archivée", async () => {
    const existant = await creerContact({ archiveLe: new Date() });

    const echec = attendreEchec(
      await contacts.changerNotesContact(existant.id, { notes: "Tard." }, contexte),
    );

    expect(echec.message).toMatch(/archivé/);
  });
});
