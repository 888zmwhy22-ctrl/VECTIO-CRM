/**
 * CHANGER L'AUTEUR D'UN ÉCHANGE (décision de Louis du 23/12/2026,
 * `reassignerAuteurActivite`). Un rendez-vous mal attribué se recrédite à la
 * bonne personne : l'auteur change, le contact entre dans « Déjà rencontré »
 * du nouvel auteur et sort de celle de l'ancien, un contact sans porteur le
 * reçoit — le tout journalisé. Refusé sans la permission (Business Manager),
 * en « voir comme », vers un utilisateur inactif ou hors de son équipe, et
 * sur un échange archivé.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { estPermissionReservee } from "@/lib/permissions";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import * as activites from "@/lib/services/activites";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  contexteDuCodeAvec,
  creerContact,
  creerUtilisateur,
} from "../outils";

async function unRendezVous(contactId: string, auteurId: string, extra: Record<string, unknown> = {}) {
  return db.activite.create({
    data: {
      type: "RDV",
      sens: "SORTANT",
      sujet: "Rendez-vous du panel",
      dateActivite: new Date(2026, 10, 3, 10, 0),
      etapeBusiness: "P_PLUS",
      etatRendezVous: "REALISE",
      rendezVousPrisLe: new Date(2026, 10, 1, 9, 0),
      contactId,
      auteurId,
      ...extra,
    },
  });
}

/** La liste « Déjà rencontré » de quelqu'un, avec le contact dedans — comme l'a laissée le P+ d'origine. */
async function dansDejaRencontreDe(auteurId: string, contactId: string) {
  const liste = await db.liste.create({
    data: { nom: "Déjà rencontré", role: ROLE_DEJA_RENCONTRE, creeParId: auteurId, proprietaireId: auteurId },
  });
  await db.contactDansListe.create({ data: { contactId, listeId: liste.id } });
  return liste;
}

async function estDansDejaRencontreDe(auteurId: string, contactId: string) {
  const liste = await db.liste.findFirst({ where: { creeParId: auteurId, role: ROLE_DEJA_RENCONTRE }, orderBy: { id: "asc" } });
  if (!liste) return false;
  return (await db.contactDansListe.count({ where: { listeId: liste.id, contactId } })) > 0;
}

describe("la permission « Changer l'auteur d'un échange »", () => {
  it("est réservée (règle 61) et livrée aux seuls Founders et à Admin CRM", () => {
    expect(estPermissionReservee("REATTRIBUER_ACTIVITES")).toBe(true);
    const porteurs = HABILITATIONS_INITIALES.filter((h) => h.permissions.includes("REATTRIBUER_ACTIVITES")).map((h) => h.code);
    expect(porteurs.sort()).toEqual(["ADMIN_CRM", "COSMIC_FOUNDER", "FOUNDER"]);
  });
});

describe("reassignerAuteurActivite — la réassignation", () => {
  it("recrédite un P+ : auteur, « Déjà rencontré » et porteur bougent, et tout est journalisé", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const importeur = await creerUtilisateur("MANAGER");
    const bm = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: null });
    const rdv = await unRendezVous(contact.id, importeur.id);
    await dansDejaRencontreDe(importeur.id, contact.id);

    const resultat = attendreReussite(
      await activites.reassignerAuteurActivite(rdv.id, bm.id, contexteDe(founder.id, contexteDuCode("FOUNDER"))),
    );

    expect(resultat.activite.auteurId).toBe(bm.id);
    expect(resultat.dejaRencontre).toEqual({ entre: true, sorti: true });
    expect(resultat.porteurAttribue).toBe(true);
    expect(await estDansDejaRencontreDe(bm.id, contact.id)).toBe(true);
    expect(await estDansDejaRencontreDe(importeur.id, contact.id)).toBe(false);
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).proprietaireId).toBe(bm.id);

    const journalActivite = await db.journalModification.findMany({
      where: { objet: "ACTIVITE", objetId: rdv.id, action: "MODIFICATION" },
      orderBy: { id: "asc" },
    });
    expect(journalActivite.map((ligne) => ligne.champ)).toEqual(["auteurId"]);
    expect(journalActivite[0]?.auteurId).toBe(founder.id);
    const champsContact = (
      await db.journalModification.findMany({ where: { objet: "CONTACT", objetId: contact.id }, orderBy: { id: "asc" } })
    ).map((ligne) => ligne.champ);
    expect(champsContact).toContain("listes");
    expect(champsContact).toContain("proprietaireId");
  });

  it("ne touche pas au porteur existant, et laisse l'ancien auteur dans « Déjà rencontré » s'il garde un autre RDV", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const ancien = await creerUtilisateur("MANAGER");
    const bm = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: ancien.id });
    const rdv = await unRendezVous(contact.id, ancien.id);
    await unRendezVous(contact.id, ancien.id, { sujet: "Second rendez-vous" });
    await dansDejaRencontreDe(ancien.id, contact.id);

    const resultat = attendreReussite(
      await activites.reassignerAuteurActivite(rdv.id, bm.id, contexteDe(founder.id, contexteDuCode("FOUNDER"))),
    );

    expect(resultat.porteurAttribue).toBe(false);
    expect(resultat.dejaRencontre).toEqual({ entre: true, sorti: false });
    expect(await estDansDejaRencontreDe(ancien.id, contact.id)).toBe(true);
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).proprietaireId).toBe(ancien.id);
  });

  it("un échange qui n'est pas un rendez-vous change d'auteur sans toucher aux listes", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const ancien = await creerUtilisateur("MANAGER");
    const bm = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: ancien.id });
    const appel = await db.activite.create({
      data: { type: "APPEL", sens: "SORTANT", sujet: "Appel", dateActivite: new Date(2026, 10, 3), etapeBusiness: "COLD_CALL", contactId: contact.id, auteurId: ancien.id },
    });

    const resultat = attendreReussite(
      await activites.reassignerAuteurActivite(appel.id, bm.id, contexteDe(founder.id, contexteDuCode("FOUNDER"))),
    );
    expect(resultat.activite.auteurId).toBe(bm.id);
    expect(resultat.dejaRencontre).toEqual({ entre: false, sorti: false });
    expect(await estDansDejaRencontreDe(bm.id, contact.id)).toBe(false);
  });

  it("le même auteur ne réécrit rien", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: bm.id });
    const rdv = await unRendezVous(contact.id, bm.id);
    attendreReussite(await activites.reassignerAuteurActivite(rdv.id, bm.id, contexteDe(founder.id, contexteDuCode("FOUNDER"))));
    expect(await db.journalModification.count({ where: { objet: "ACTIVITE", objetId: rdv.id, action: "MODIFICATION" } })).toBe(0);
  });
});

describe("reassignerAuteurActivite — les refus", () => {
  it("refuse un Business Manager (sans la permission), même sur son propre RDV", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER", { responsableId: bm.id });
    const contact = await creerContact({ proprietaireId: bm.id });
    const rdv = await unRendezVous(contact.id, bm.id);

    const echec = attendreEchec(
      await activites.reassignerAuteurActivite(rdv.id, collegue.id, contexteDe(bm.id, contexteDuCode("MANAGER"))),
    );
    expect(echec.code).toBe("DROIT");
    expect((await db.activite.findUniqueOrThrow({ where: { id: rdv.id } })).auteurId).toBe(bm.id);
  });

  it("refuse en « voir comme », même pour un Founder", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const ancien = await creerUtilisateur("MANAGER");
    const bm = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: ancien.id });
    const rdv = await unRendezVous(contact.id, ancien.id);
    const observe = {
      ...contexteDe(founder.id, contexteDuCode("FOUNDER")),
      observateur: { utilisateurId: "quelqu-un", prenom: "A", nom: "B", depuisLe: new Date() },
    };

    attendreEchec(await activites.reassignerAuteurActivite(rdv.id, bm.id, observe));
    expect((await db.activite.findUniqueOrThrow({ where: { id: rdv.id } })).auteurId).toBe(ancien.id);
    expect(await activites.auteursPossibles(observe)).toBeNull();
  });

  it("refuse un utilisateur inactif", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const ancien = await creerUtilisateur("MANAGER");
    const parti = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });
    const contact = await creerContact({ proprietaireId: ancien.id });
    const rdv = await unRendezVous(contact.id, ancien.id);

    const echec = attendreEchec(
      await activites.reassignerAuteurActivite(rdv.id, parti.id, contexteDe(founder.id, contexteDuCode("FOUNDER"))),
    );
    expect(echec.message).toContain("actif");
    expect((await db.activite.findUniqueOrThrow({ where: { id: rdv.id } })).auteurId).toBe(ancien.id);
  });

  it("refuse une personne hors de son équipe, et le menu ne la propose pas", async () => {
    // Un responsable à qui l'on aurait donné la case : il ne recrédite que dans sa pyramide.
    const responsable = await creerUtilisateur("MANAGER");
    const sonBm = await creerUtilisateur("MANAGER", { responsableId: responsable.id });
    const etranger = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: sonBm.id });
    const rdv = await unRendezVous(contact.id, sonBm.id);
    const contexte = contexteDe(responsable.id, contexteDuCodeAvec("MANAGER", "REATTRIBUER_ACTIVITES"));

    const echec = attendreEchec(await activites.reassignerAuteurActivite(rdv.id, etranger.id, contexte));
    expect(echec.message).toContain("n'est pas dans votre équipe");
    expect((await db.activite.findUniqueOrThrow({ where: { id: rdv.id } })).auteurId).toBe(sonBm.id);

    const menu = (await activites.auteursPossibles(contexte)) ?? [];
    expect(menu.map((u) => u.id)).toContain(sonBm.id);
    expect(menu.map((u) => u.id)).not.toContain(etranger.id);
    expect(await activites.auteursPossibles(contexteDe(sonBm.id, contexteDuCode("MANAGER")))).toBeNull();
  });

  it("refuse un échange archivé", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const ancien = await creerUtilisateur("MANAGER");
    const bm = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: ancien.id });
    const rdv = await unRendezVous(contact.id, ancien.id, { archiveLe: new Date() });

    const echec = attendreEchec(
      await activites.reassignerAuteurActivite(rdv.id, bm.id, contexteDe(founder.id, contexteDuCode("FOUNDER"))),
    );
    expect(echec.code).toBe("ETAT");
    expect((await db.activite.findUniqueOrThrow({ where: { id: rdv.id } })).auteurId).toBe(ancien.id);
  });
});
