/**
 * CORRIGER UN ÉCHANGE SAISI À LA MAIN (décision de Louis du 14/12/2026,
 * `modifierActivite`). Un échange manuel se corrige et se journalise ; un
 * échange remonté (Flunter, Outlook) ne se corrige que dans son compte rendu
 * (22/12/2026) ; rien en « voir comme » ; un
 * appel ne devient pas un rendez-vous et un cold call reste un cold call.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleNom } from "@/lib/dedoublonnage";
import * as activites from "@/lib/services/activites";
import { attendreEchec, attendreReussite, contexteDe, contexteDuCode, creerContact, creerUtilisateur } from "../outils";

async function unAuteur() {
  const utilisateur = await creerUtilisateur("MANAGER");
  return { utilisateur, contexte: contexteDe(utilisateur.id, contexteDuCode("MANAGER")) };
}

async function unAppel(contactId: string, auteurId: string, extra: Record<string, unknown> = {}) {
  return db.activite.create({
    data: {
      type: "APPEL",
      sens: "SORTANT",
      sujet: "Premier appel",
      compteRendu: "Il rapelle lundi",
      dateActivite: new Date(2026, 9, 14, 10, 30),
      etapeBusiness: "COLD_CALL",
      issueAppel: "NRP",
      contactId,
      auteurId,
      ...extra,
    },
  });
}

async function journalDe(id: string) {
  return db.journalModification.findMany({ where: { objet: "ACTIVITE", objetId: id, action: "MODIFICATION" } });
}

describe("corriger un échange (modifierActivite)", () => {
  it("corrige le compte rendu, la date et le résultat d'un échange saisi à la main, et le journalise", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const appel = await unAppel(contact.id, utilisateur.id);

    const corrige = attendreReussite(
      await activites.modifierActivite(
        appel.id,
        { compteRendu: "Il rappelle lundi", dateActivite: "2026-10-13T16:00", issueAppel: "RAPPELER" },
        contexte,
      ),
    );

    expect(corrige.compteRendu).toBe("Il rappelle lundi");
    expect(corrige.dateActivite.getDate()).toBe(13);
    expect(corrige.issueAppel).toBe("RAPPELER");
    // Un champ absent garde sa valeur.
    expect(corrige.sujet).toBe("Premier appel");
    expect(corrige.etapeBusiness).toBe("COLD_CALL");
    const champs = (await journalDe(appel.id)).map((ligne) => ligne.champ).sort();
    expect(champs).toEqual(["compteRendu", "dateActivite", "issueAppel"]);
    expect((await journalDe(appel.id)).every((ligne) => ligne.auteurId === utilisateur.id)).toBe(true);
  });

  it("n'écrit rien quand rien ne change", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const appel = await unAppel(contact.id, utilisateur.id);

    attendreReussite(await activites.modifierActivite(appel.id, { sujet: "Premier appel" }, contexte));
    expect(await journalDe(appel.id)).toHaveLength(0);
  });

  it("la même minute renvoyée par l'écran n'est pas une correction de date", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    // Un appel du Mode appel est daté à la seconde ; le champ de l'écran, à la minute.
    const appel = await unAppel(contact.id, utilisateur.id, { dateActivite: new Date(2026, 9, 14, 10, 30, 42) });

    const corrige = attendreReussite(
      await activites.modifierActivite(appel.id, { dateActivite: "2026-10-14T10:30", compteRendu: "Il rappelle lundi" }, contexte),
    );
    expect(corrige.dateActivite.getSeconds()).toBe(42);
    expect((await journalDe(appel.id)).map((ligne) => ligne.champ)).toEqual(["compteRendu"]);
  });

  it("un échange remonté (Flunter, Outlook) : son compte rendu se corrige et se journalise, rien d'autre", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    for (const source of ["FLUNTER_APPEL", "OUTLOOK_EMAIL"]) {
      const remonte = await unAppel(contact.id, utilisateur.id, {
        sourceExterne: source,
        sourceExterneId: `${source}:${Math.random()}`,
      });
      // Tout autre champ reste la copie de l'outil.
      const refus = attendreEchec(
        await activites.modifierActivite(remonte.id, { compteRendu: "Autre chose", sujet: "Réécrit" }, contexte),
      );
      expect(refus.message).toMatch(/outil d'origine/);
      expect(await journalDe(remonte.id)).toHaveLength(0);

      // Le compte rendu seul passe — l'écran renvoie la même date et le même objet.
      const corrige = attendreReussite(
        await activites.modifierActivite(
          remonte.id,
          { compteRendu: "Il rappelle lundi", sujet: "Premier appel", dateActivite: "2026-10-14T10:30" },
          contexte,
        ),
      );
      expect(corrige.compteRendu).toBe("Il rappelle lundi");
      expect(corrige.sujet).toBe("Premier appel");
      expect((await journalDe(remonte.id)).map((ligne) => ligne.champ)).toEqual(["compteRendu"]);
    }
  });

  it("le compte rendu d'un RDV confirmé (Outlook, ou saisi et réalisé) se modifie et se journalise", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const rdv = {
      type: "RDV",
      sens: "SORTANT",
      sujet: "Point d'avancement",
      dateActivite: new Date(2026, 9, 14, 14, 0),
      etapeBusiness: "P_PLUS",
      contactId: contact.id,
      auteurId: utilisateur.id,
    };
    const outlook = await db.activite.create({
      data: { ...rdv, etatRendezVous: "PRIS", sourceExterne: "OUTLOOK_RDV", sourceExterneId: `outlook:${Math.random()}` },
    });
    const realise = await db.activite.create({ data: { ...rdv, etatRendezVous: "REALISE", compteRendu: "Brouillon" } });

    for (const id of [outlook.id, realise.id]) {
      const corrige = attendreReussite(await activites.modifierActivite(id, { compteRendu: "Besoin Java à venir" }, contexte));
      expect(corrige.compteRendu).toBe("Besoin Java à venir");
      expect(corrige.etatRendezVous).toBe(id === outlook.id ? "PRIS" : "REALISE");
      const journal = await journalDe(id);
      expect(journal.map((ligne) => ligne.champ)).toEqual(["compteRendu"]);
      expect(journal[0].auteurId).toBe(utilisateur.id);
    }
    // L'écran le propose sur les deux.
    expect((await activites.echangesCorrigeables(contexte, [outlook, realise])).sort()).toEqual([outlook.id, realise.id].sort());
  });

  it("un RDV remonté archivé refuse, et n'est pas proposé", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const archive = await unAppel(contact.id, utilisateur.id, {
      sourceExterne: "OUTLOOK_RDV",
      sourceExterneId: `outlook:${Math.random()}`,
      archiveLe: new Date(),
    });
    attendreEchec(await activites.modifierActivite(archive.id, { compteRendu: "Réécrit" }, contexte));
    expect((await db.activite.findUniqueOrThrow({ where: { id: archive.id } })).compteRendu).toBe("Il rapelle lundi");
    expect(await activites.echangesCorrigeables(contexte, [archive])).toEqual([]);
  });

  it("le compte rendu d'un RDV remonté ne s'écrit pas en « voir comme »", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const outlook = await unAppel(contact.id, utilisateur.id, { sourceExterne: "OUTLOOK_RDV", sourceExterneId: `outlook:${Math.random()}` });
    const observe = { ...contexte, observateur: { utilisateurId: "quelqu-un", prenom: "A", nom: "B", depuisLe: new Date() } };
    attendreEchec(await activites.modifierActivite(outlook.id, { compteRendu: "Réécrit" }, observe));
    expect(await journalDe(outlook.id)).toHaveLength(0);
    expect(await activites.echangesCorrigeables(observe, [outlook])).toEqual([]);
  });

  it("n'écrit rien en « voir comme »", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const appel = await unAppel(contact.id, utilisateur.id);
    const observe = { ...contexte, observateur: { utilisateurId: "quelqu-un", prenom: "A", nom: "B", depuisLe: new Date() } };

    attendreEchec(await activites.modifierActivite(appel.id, { compteRendu: "Réécrit" }, observe));
    expect((await db.activite.findUniqueOrThrow({ where: { id: appel.id } })).compteRendu).toBe("Il rapelle lundi");
    expect(await activites.echangesCorrigeables(observe, [appel])).toEqual([]);
    expect(await activites.echangesCorrigeables(contexte, [appel])).toEqual([appel.id]);
  });

  it("refuse l'échange d'un collègue hors de son périmètre", async () => {
    const { utilisateur } = await unAuteur();
    const { contexte: autre } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const appel = await unAppel(contact.id, utilisateur.id);

    attendreEchec(await activites.modifierActivite(appel.id, { compteRendu: "Réécrit" }, autre));
    expect(await journalDe(appel.id)).toHaveLength(0);
  });

  it("refuse un échange archivé", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const appel = await unAppel(contact.id, utilisateur.id, { archiveLe: new Date() });

    attendreEchec(await activites.modifierActivite(appel.id, { compteRendu: "Réécrit" }, contexte));
  });

  it("ne transforme pas un appel en rendez-vous, ni un cold call en autre chose", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const appel = await unAppel(contact.id, utilisateur.id);

    attendreEchec(await activites.modifierActivite(appel.id, { type: "RDV" }, contexte));
    attendreEchec(await activites.modifierActivite(appel.id, { type: "EMAIL", issueAppel: "" }, contexte));
    attendreEchec(await activites.modifierActivite(appel.id, { sens: "ENTRANT" }, contexte));
    // Une issue qui crée un rendez-vous ne se pose pas par une correction…
    attendreEchec(await activites.modifierActivite(appel.id, { issueAppel: "RDV_PRIS" }, contexte));
    expect(await journalDe(appel.id)).toHaveLength(0);

    // … et une issue qui en a créé un ne se défait pas.
    const avecRdv = await unAppel(contact.id, utilisateur.id, { issueAppel: "RDV_PRIS" });
    attendreEchec(await activites.modifierActivite(avecRdv.id, { issueAppel: "NRP" }, contexte));
  });

  it("ne change pas la vie d'un rendez-vous : un P+ reste un P+, son état ne bouge pas", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const rdv = await db.activite.create({
      data: {
        type: "RDV",
        sujet: "Rendez-vous",
        dateActivite: new Date(2026, 9, 14, 10, 30),
        etapeBusiness: "P_PLUS",
        etatRendezVous: "REALISE",
        rendezVousPrisLe: new Date(2026, 9, 1),
        natureCompte: "PROSPECT",
        contactId: contact.id,
        auteurId: utilisateur.id,
      },
    });

    attendreEchec(await activites.modifierActivite(rdv.id, { type: "APPEL" }, contexte));
    // Réalisé : sa date ne passe pas dans le futur.
    attendreEchec(
      await activites.modifierActivite(rdv.id, { dateActivite: "2026-10-20T10:00" }, contexte, new Date(2026, 9, 15)),
    );
    const corrige = attendreReussite(
      await activites.modifierActivite(rdv.id, { type: "VISIO", lieu: "Teams", compteRendu: "Bon échange" }, contexte),
    );
    expect(corrige.etapeBusiness).toBe("P_PLUS");
    expect(corrige.etatRendezVous).toBe("REALISE");
    expect(corrige.rendezVousPrisLe?.getTime()).toBe(rdv.rendezVousPrisLe?.getTime());
  });

  it("un échange de candidat se corrige comme un autre échange", async () => {
    const { utilisateur, contexte } = await unAuteur();
    const candidat = await db.candidat.create({
      data: { prenom: "Léa", nom: "Martin", source: "SAISIE_MANUELLE", cleNom: cleNom("Léa", "Martin"), proprietaireId: utilisateur.id },
    });
    const echange = await db.activite.create({
      data: { type: "APPEL", sens: "SORTANT", sujet: "Qualif", dateActivite: new Date(2026, 9, 14), candidatId: candidat.id, auteurId: utilisateur.id },
    });

    const corrige = attendreReussite(await activites.modifierActivite(echange.id, { type: "ENTRETIEN" }, contexte));
    expect(corrige.type).toBe("ENTRETIEN");
    expect(corrige.etapeBusiness).toBeNull();
  });
});
