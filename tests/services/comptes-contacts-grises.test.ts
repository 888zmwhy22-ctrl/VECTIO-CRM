/**
 * =============================================================================
 *  Comptes & contacts : tout voir, les autres en grisé (18/12/2026, partie C)
 * =============================================================================
 *  La liste montre tous les comptes et contacts de ses sociétés ; ceux d'un
 *  collègue hors de son équipe reviennent GRISÉS — nom et entreprise, aucune
 *  coordonnée, « Suivi par », « Demander l'accès ». Leur fiche ne montre que
 *  ce résumé. Les sociétés bornent toujours (règles 32 et 81), un opposé d'un
 *  collègue reste caché, et le Mode appel ne change pas.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT } from "@/lib/filtres-prospection";
import { accorderAcces, demanderAcces } from "@/lib/services/acces-comptes";
import { listerComptes, lireFicheCompte } from "@/lib/services/comptes";
import { listerContacts, lireFicheContact, lireResumeContactAilleurs } from "@/lib/services/contacts";
import { selectionnerProspects } from "@/lib/services/prospection";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur, rattacherA, societesDe, unique } from "../outils";

async function decor() {
  const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Fanny" });
  const aline = await creerUtilisateur("MANAGER", { prenom: "Aline" });
  const basile = await creerUtilisateur("MANAGER", { prenom: "Basile" });
  await rattacherA(aline.id, "mistral");
  await rattacherA(basile.id, "mistral");
  const a = contexteDUn(aline, { societes: societesDe("mistral") });
  const chez = async (porteur: { id: string }, entite = "mistral") => {
    const compte = await creerCompte(`Cie ${unique()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: porteur.id, entite } });
    const contact = await creerContact({
      compteId: compte.id,
      proprietaireId: porteur.id,
      nom: `N${unique()}`,
      email: `${unique()}@cie.test`,
      telephone: "01 23 45 67 89",
    });
    await db.contactSociete.deleteMany({ where: { contactId: contact.id } });
    await db.contactSociete.create({ data: { contactId: contact.id, societeCode: entite } });
    return { compte, contact };
  };
  return { fondateur, aline, basile, a, chez };
}

describe("la liste Comptes & contacts", () => {
  it("montre le compte et le contact d'un collègue, grisés, sans coordonnées", async () => {
    const { a, aline, basile, chez } = await decor();
    const sien = await chez(aline);
    const autre = await chez(basile);

    const comptes = await listerComptes({ page: 1, parPage: 100 }, a);
    const ligne = comptes.lignes.find((c) => c.id === autre.compte.id);
    expect(ligne).toMatchObject({ grise: true, suiviPar: "Basile Martin" });
    expect(comptes.lignes.find((c) => c.id === sien.compte.id)?.grise).toBe(false);

    const contacts = await listerContacts({ page: 1, parPage: 100 }, a);
    const grise = contacts.lignes.find((c) => c.id === autre.contact.id);
    expect(grise).toMatchObject({ grise: true, suiviPar: "Basile Martin", email: null, telephone: null });
    expect(grise?.nom).toBe(autre.contact.nom);
    expect(contacts.lignes.find((c) => c.id === sien.contact.id)).toMatchObject({ grise: false, email: sien.contact.email });
  });

  it("ne montre ni une autre société, ni l'opposé d'un collègue", async () => {
    const { a, basile, chez } = await decor();
    const consulting = await creerUtilisateur("MANAGER", { prenom: "Chloé" });
    await rattacherA(consulting.id, "consulting");
    const ailleurs = await chez(consulting, "consulting");
    const oppose = await chez(basile);
    await db.contact.update({ where: { id: oppose.contact.id }, data: { optOut: true } });

    const comptes = await listerComptes({ page: 1, parPage: 100 }, a);
    expect(comptes.lignes.map((c) => c.id)).not.toContain(ailleurs.compte.id);
    const contacts = await listerContacts({ page: 1, parPage: 100 }, a);
    const ids = contacts.lignes.map((c) => c.id);
    expect(ids).not.toContain(ailleurs.contact.id);
    expect(ids).not.toContain(oppose.contact.id);
  });

  it("le Mode appel ne change pas : jamais le contact d'un collègue", async () => {
    const { a, basile, chez } = await decor();
    const autre = await chez(basile);
    const selection = await selectionnerProspects({ ...FILTRES_PAR_DEFAUT }, a);
    expect(selection.ordre).not.toContain(autre.contact.id);
  });
});

describe("la fiche d'un collègue", () => {
  it("le compte refuse, dit qui le suit, et offre la demande d'accès", async () => {
    const { a, basile, chez } = await decor();
    const autre = await chez(basile);
    const fiche = await lireFicheCompte(autre.compte.id, {}, a);
    expect(fiche.succes).toBe(false);
    expect(!fiche.succes && fiche.compteDejaOuvert).toMatchObject({ id: autre.compte.id, collegue: true });
    expect(!fiche.succes && fiche.compteDejaOuvert?.phrase).toMatch(/Basile Martin/);
  });

  it("le contact ne rend que son résumé", async () => {
    const { a, basile, chez } = await decor();
    const autre = await chez(basile);
    expect((await lireFicheContact(autre.contact.id, {}, a)).succes).toBe(false);
    const resume = await lireResumeContactAilleurs(autre.contact.id, a);
    expect(resume).toMatchObject({ id: autre.contact.id, suiviPar: "Basile Martin", compte: { id: autre.compte.id } });
    expect(JSON.stringify(resume)).not.toContain(autre.contact.email!);
  });

  it("une demande d'accès accordée ouvre la fiche et dégrise la ligne", async () => {
    const { a, aline, basile, fondateur, chez } = await decor();
    const autre = await chez(basile);
    attendreReussite(await demanderAcces({ compteId: autre.compte.id, niveau: "LECTURE" }, a));
    attendreReussite(await accorderAcces({ compteId: autre.compte.id, utilisateurId: aline.id, niveau: "LECTURE" }, contexteDUn(fondateur)));
    expect((await lireFicheCompte(autre.compte.id, {}, a)).succes).toBe(true);
    const comptes = await listerComptes({ page: 1, parPage: 100 }, a);
    expect(comptes.lignes.find((c) => c.id === autre.compte.id)?.grise).toBe(false);
  });
});
