/**
 * Un rendez-vous pris via Flunter attend sa confirmation en P+ (10/12/2026).
 *
 * Calculé à l'affichage (règle 20) : l'auteur du dernier appel le voit tant
 * qu'aucun P+ n'est consigné depuis ; personne d'autre. Un contact opposé ou
 * hors de vue n'est jamais proposé. La correspondance RÉGLÉE prime sur le
 * libellé. La confirmation passe par le service ordinaire des échanges.
 */

import { INTERRUPTEURS } from "@/lib/interrupteurs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { confirmerRdvFlunter, lireRdvFlunterAConfirmer, marquerRdvFlunterDejaConsigne } from "@/lib/services/rdv-flunter";
import { SOURCE_FLUNTER } from "@/lib/services/flunter";
import { GENRE_ISSUE } from "@/lib/services/flunter-referentiels";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur, enProduction } from "../outils";

const MAINTENANT = new Date(2026, 11, 10, 10, 0);
const APPEL = new Date(2026, 11, 9, 15, 30);
const unResultat = () => 100_000 + Math.floor(Math.random() * 800_000);
const unique = () => Math.random().toString(36).slice(2, 10);

/** Un appel Flunter importé au nom de `auteurId`, dont le dernier résultat vaut `libelle`. */
async function appelFlunter(auteurId: string, options: { libelle?: string; proprietaireId?: string | null; optOut?: boolean } = {}) {
  const compte = await creerCompte(`Client ${unique()}`);
  const contact = await creerContact({
    nom: `Lead ${unique()}`,
    compteId: compte.id,
    proprietaireId: options.proprietaireId === undefined ? auteurId : options.proprietaireId,
    optOut: options.optOut ?? false,
  });
  const valeur = unResultat();
  await db.referentielFlunter.create({
    data: { genre: GENRE_ISSUE, cle: String(valeur), libelle: options.libelle ?? "outcome.meeting_booked", luLe: MAINTENANT },
  });
  await db.contactFlunter.create({
    data: { contactId: contact.id, flunterUuid: `fc-${unique()}`, issueFlunter: valeur, appelsFlunter: 1, dernierAppelFlunterLe: APPEL, reluLe: MAINTENANT },
  });
  await db.activite.create({
    data: {
      type: "APPEL",
      sens: "SORTANT",
      sujet: "Appel Flunter (2 min)",
      dateActivite: APPEL,
      contactId: contact.id,
      compteId: compte.id,
      auteurId,
      sourceExterne: SOURCE_FLUNTER,
      sourceExterneId: `flunter:${unique()}`,
    },
  });
  return { contact, compte, valeur };
}

const lire = async (utilisateur: { id: string; code: string }) => (await lireRdvFlunterAConfirmer(contexteDUn(utilisateur), MAINTENANT)).lignes;

describe("RDV pris via Flunter : qui le voit", () => {
  it("l'auteur de l'appel le voit, avec le libellé exact de Flunter ; un collègue non, même s'il voit le contact", async () => {
    const auteur = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Chloé" });
    // Un contact LIBRE (compte et contact sans porteur) : visible de tous.
    const { contact, compte } = await appelFlunter(auteur.id, { proprietaireId: null });

    const lignes = await lire(auteur);
    expect(lignes).toContainEqual(
      expect.objectContaining({ contactId: contact.id, compte: { id: compte.id, nom: compte.nom }, resultat: "Rendez-vous pris" }),
    );
    expect((await lire(collegue)).map((l) => l.contactId)).not.toContain(contact.id);
  });

  it("un autre résultat ne le signale pas", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const { contact } = await appelFlunter(auteur.id, { libelle: "outcome.no_answer" });
    expect((await lire(auteur)).map((l) => l.contactId)).not.toContain(contact.id);
  });

  it("un contact opposé au démarchage n'est jamais proposé (règle 4)", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const { contact } = await appelFlunter(auteur.id, { optOut: true });
    expect((await lire(auteur)).map((l) => l.contactId)).not.toContain(contact.id);
  });

  it("un contact devenu hors de vue n'est pas proposé (règle 17)", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const { contact, compte } = await appelFlunter(auteur.id, { proprietaireId: autre.id });
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: autre.id } });
    expect((await lire(auteur)).map((l) => l.contactId)).not.toContain(contact.id);
  });

  it("la correspondance RÉGLÉE prime sur le libellé, dans les deux sens", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const rdvMaisRegleNrp = await appelFlunter(auteur.id);
    await db.issueFlunter.create({ data: { valeurFlunter: rdvMaisRegleNrp.valeur, libelleFlunter: "outcome.meeting_booked", issueAppel: "NRP" } });
    const gagneRegleRdv = await appelFlunter(auteur.id, { libelle: "Gagné" });
    await db.issueFlunter.create({ data: { valeurFlunter: gagneRegleRdv.valeur, libelleFlunter: "Gagné", issueAppel: "RDV_PRIS" } });

    const ids = (await lire(auteur)).map((l) => l.contactId);
    expect(ids).not.toContain(rdvMaisRegleNrp.contact.id);
    expect(ids).toContain(gagneRegleRdv.contact.id);
  });

  it("fonction éteinte : rien", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    await appelFlunter(auteur.id);
    // Allumée en production depuis le 11/12/2026 : on l'éteint le temps du
    // geste, pour éprouver qu'éteinte, elle ne rend rien.
    const interrupteur = INTERRUPTEURS.RDV_FLUNTER_A_CONFIRMER as { production: boolean };
    const avant = interrupteur.production;
    interrupteur.production = false;
    try {
      const lignes = await enProduction(() => lire(auteur));
      expect(lignes).toEqual([]);
    } finally {
      interrupteur.production = avant;
    }
  });
});

describe("RDV pris via Flunter : la confirmation en P+", () => {
  it("crée le P+ au nom de l'auteur, par le service ordinaire, et l'alerte disparaît", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const { contact, compte } = await appelFlunter(auteur.id);

    const rdv = attendreReussite(
      await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: "2027-01-12T10:00" }, contexteDUn(auteur), MAINTENANT),
    );

    expect(rdv).toMatchObject({ type: "RDV", etapeBusiness: "P_PLUS", auteurId: auteur.id, contactId: contact.id, compteId: compte.id });
    expect((await lire(auteur)).map((l) => l.contactId)).not.toContain(contact.id);
    // Rejouer ne refait rien : le rendez-vous n'est plus à confirmer.
    attendreEchec(await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: "2027-01-13T10:00" }, contexteDUn(auteur), MAINTENANT));
    expect(await db.activite.count({ where: { contactId: contact.id, etapeBusiness: "P_PLUS" } })).toBe(1);
  });

  it("la date est obligatoire", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const { contact } = await appelFlunter(auteur.id);
    const refus = attendreEchec(await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: "" }, contexteDUn(auteur), MAINTENANT));
    expect(refus.message).toContain("date");
  });

  it("refusée à qui n'a pas passé l'appel, et en « voir comme »", async () => {
    const auteur = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Chloé" });
    const { contact } = await appelFlunter(auteur.id, { proprietaireId: null });

    attendreEchec(await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: "2027-01-12T10:00" }, contexteDUn(collegue), MAINTENANT));
    const observe = {
      ...contexteDUn(auteur),
      observateur: { utilisateurId: collegue.id, prenom: "Chloé", nom: "Martin", depuisLe: MAINTENANT },
    };
    const refus = attendreEchec(await confirmerRdvFlunter({ contactId: contact.id, dateRendezVous: "2027-01-12T10:00" }, observe, MAINTENANT));
    expect(refus.message).toContain("voir comme");
    expect(await db.activite.count({ where: { contactId: contact.id, etapeBusiness: "P_PLUS" } })).toBe(0);
  });
});

describe("RDV pris via Flunter : « C'est déjà fait » (15/12/2026)", () => {
  it("éteint l'alerte sans créer de P+, et laisse une ligne DECISION au journal du contact", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const { contact } = await appelFlunter(auteur.id);

    attendreReussite(await marquerRdvFlunterDejaConsigne(contact.id, contexteDUn(auteur), MAINTENANT));

    expect((await lire(auteur)).map((l) => l.contactId)).not.toContain(contact.id);
    expect(await db.activite.count({ where: { contactId: contact.id, etapeBusiness: "P_PLUS" } })).toBe(0);
    expect(await db.rdvFlunterTraite.findUnique({ where: { contactId: contact.id } })).toMatchObject({ traiteLe: MAINTENANT });
    const journal = await db.journalModification.findMany({ where: { objet: "CONTACT", objetId: contact.id, action: "DECISION" } });
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ auteurId: auteur.id });
    // Rejouer ne refait rien : il n'y a plus rien à marquer.
    attendreEchec(await marquerRdvFlunterDejaConsigne(contact.id, contexteDUn(auteur), MAINTENANT));
  });

  it("un appel Flunter « RDV pris » plus récent que le marqueur rouvre l'alerte", async () => {
    const auteur = await creerUtilisateur("MANAGER");
    const { contact, compte } = await appelFlunter(auteur.id);
    attendreReussite(await marquerRdvFlunterDejaConsigne(contact.id, contexteDUn(auteur), MAINTENANT));

    const nouvelAppel = new Date(2026, 11, 11, 9, 0);
    const plusTard = new Date(2026, 11, 11, 10, 0);
    await db.contactFlunter.update({ where: { contactId: contact.id }, data: { dernierAppelFlunterLe: nouvelAppel, appelsFlunter: 2 } });
    await db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Appel Flunter (1 min)",
        dateActivite: nouvelAppel,
        contactId: contact.id,
        compteId: compte.id,
        auteurId: auteur.id,
        sourceExterne: SOURCE_FLUNTER,
        sourceExterneId: `flunter:${unique()}`,
      },
    });

    const lignes = (await lireRdvFlunterAConfirmer(contexteDUn(auteur), plusTard)).lignes;
    expect(lignes.map((l) => l.contactId)).toContain(contact.id);
  });

  it("refusé en « voir comme », et à qui n'a pas passé l'appel : rien n'est écrit", async () => {
    const auteur = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Chloé" });
    const { contact } = await appelFlunter(auteur.id, { proprietaireId: null });

    const observe = {
      ...contexteDUn(auteur),
      observateur: { utilisateurId: collegue.id, prenom: "Chloé", nom: "Martin", depuisLe: MAINTENANT },
    };
    const refus = attendreEchec(await marquerRdvFlunterDejaConsigne(contact.id, observe, MAINTENANT));
    expect(refus.message).toContain("voir comme");
    attendreEchec(await marquerRdvFlunterDejaConsigne(contact.id, contexteDUn(collegue), MAINTENANT));

    expect(await db.rdvFlunterTraite.count({ where: { contactId: contact.id } })).toBe(0);
    expect((await lire(auteur)).map((l) => l.contactId)).toContain(contact.id);
  });
});
