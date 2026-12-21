/**
 * =============================================================================
 *  La visibilité des contacts entre BM (21/12/2026, lot « Territoires », C)
 * =============================================================================
 *  Un BM VOIT les contacts de sa société — nom, poste, entreprise, qui les
 *  suit, missions en cours du compte — mais leurs COORDONNÉES (email, mobile,
 *  fixe) ne quittent le service que pour ses fiches et les libres. Un libre
 *  déjà rencontré par un autre BM est masqué. Une seule décision
 *  (`coordonneesVisiblesPour`) : liste, fiche, résumé, carte et liste du Mode
 *  appel, export, API. L'écriture reste cloisonnée ; une autre société ne voit
 *  toujours rien.
 *
 *  Chaque cas est vérifié dans les deux sens : le collègue ne voit pas,
 *  le porteur voit.
 * =============================================================================
 */

import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { executerOperation, OPERATIONS } from "@/lib/api/catalogue";
import { lireFicheContact, lireResumeContactAilleurs, listerContacts, modifierChampContact } from "@/lib/services/contacts";
import { voitLesCoordonnees } from "@/lib/services/coordonnees-contacts";
import { exporterContacts } from "@/lib/services/exports-listes";
import { decrireLignesAppel } from "@/lib/services/liste-appel";
import { perimetreDe } from "@/lib/services/perimetre";
import * as prospection from "@/lib/services/prospection";
import { attendreEchec, attendreReussite, contexteDUn, contexteDuCodeAvec, creerUtilisateur, rattacherA, societesDe, unique } from "../outils";

const SOCIETE = `coord${unique().toLowerCase().replace(/[^a-z0-9]/g, "")}`.slice(0, 20);
const AUTRE_SOCIETE = `coordx${unique().toLowerCase().replace(/[^a-z0-9]/g, "")}`.slice(0, 20);
const marque = `Coord${unique()}`;
type Personne = Awaited<ReturnType<typeof creerUtilisateur>>;
let alexis: Personne;
let mathys: Personne;
let ailleurs: Personne;

const ctx = (personne: Personne, societe = SOCIETE) => contexteDUn(personne, { societes: societesDe(societe), entite: societe as never });

type Contact = Awaited<ReturnType<typeof db.contact.create>>;
let aAlexis: Contact;
let libre: Contact;
let libreRencontre: Contact;

async function contactA(prenom: string, proprietaireId: string | null, compteProprietaireId: string | null) {
  const compte = await db.compte.create({ data: { nom: `${marque} ${prenom}`, entite: SOCIETE, proprietaireId: compteProprietaireId } });
  return db.contact.create({
    data: {
      prenom,
      nom: marque,
      intitulePoste: "DSI",
      compteId: compte.id,
      proprietaireId,
      entite: SOCIETE,
      email: `${prenom.toLowerCase()}.${unique().toLowerCase()}@exemple.fr`,
      telephone: `01${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      mobile: `06${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      societes: { create: [{ societeCode: SOCIETE }] },
    },
  });
}

beforeEach(async () => {
  for (const code of [SOCIETE, AUTRE_SOCIETE]) {
    await db.societe.upsert({ where: { code }, create: { code, nom: `Société ${code}` }, update: {} });
  }
  alexis = await creerUtilisateur("MANAGER", { prenom: "Alexis" });
  mathys = await creerUtilisateur("MANAGER", { prenom: "Mathys" });
  ailleurs = await creerUtilisateur("MANAGER", { prenom: "Ailleurs" });
  await rattacherA(alexis.id, SOCIETE);
  await rattacherA(mathys.id, SOCIETE);
  await rattacherA(ailleurs.id, AUTRE_SOCIETE);
  aAlexis = await contactA("Suivi", alexis.id, alexis.id);
  libre = await contactA("Libre", null, null);
  libreRencontre = await contactA("Rencontre", null, null);
  // Alexis l'a rencontré : il est dans SA liste « Déjà rencontré ».
  await db.liste.create({
    data: {
      nom: "Déjà rencontré",
      role: ROLE_DEJA_RENCONTRE,
      creeParId: alexis.id,
      proprietaireId: alexis.id,
      membres: { create: [{ contactId: libreRencontre.id }] },
    },
  });
});

describe("la décision, pure", () => {
  it("sa fiche ou un libre jamais rencontré : oui ; la fiche d'un autre : non", () => {
    const perimetre = { total: false, soi: "moi" } as never;
    expect(voitLesCoordonnees(perimetre, { possede: true, libre: false, rencontrePar: [] })).toBe(true);
    expect(voitLesCoordonnees(perimetre, { possede: false, libre: false, rencontrePar: [] })).toBe(false);
    expect(voitLesCoordonnees(perimetre, { possede: false, libre: true, rencontrePar: [] })).toBe(true);
    expect(voitLesCoordonnees(perimetre, { possede: false, libre: true, rencontrePar: ["moi"] })).toBe(true);
  });
});

describe("la liste Comptes & contacts", () => {
  it("Mathys voit le contact d'Alexis — nom, poste, suivi par — sans ses coordonnées", async () => {
    const { lignes } = await listerContacts({ recherche: marque, societe: "toutes" } as never, ctx(mathys));
    const suivi = lignes.find((c) => c.id === aAlexis.id);
    expect(suivi?.intitulePoste).toBe("DSI");
    expect(suivi?.suiviPar).toContain("Alexis");
    expect(suivi?.grise).toBe(true);
    expect([suivi?.email, suivi?.telephone, suivi?.mobile]).toEqual([null, null, null]);
    // Le libre jamais rencontré garde tout ; le libre rencontré par Alexis, rien.
    expect(lignes.find((c) => c.id === libre.id)?.email).toBe(libre.email);
    expect(lignes.find((c) => c.id === libreRencontre.id)?.email).toBeNull();
    expect(JSON.stringify(lignes)).not.toContain(aAlexis.email);
  });

  it("Alexis, lui, voit les coordonnées de sa fiche et du libre qu'il a rencontré", async () => {
    const { lignes } = await listerContacts({ recherche: marque, societe: "toutes" } as never, ctx(alexis));
    expect(lignes.find((c) => c.id === aAlexis.id)?.email).toBe(aAlexis.email);
    expect(lignes.find((c) => c.id === aAlexis.id)?.mobile).toBe(aAlexis.mobile);
    expect(lignes.find((c) => c.id === libreRencontre.id)?.email).toBe(libreRencontre.email);
  });

  it("un BM d'une autre société ne voit toujours pas ces contacts", async () => {
    const { lignes } = await listerContacts({ recherche: marque, societe: "toutes" } as never, ctx(ailleurs, AUTRE_SOCIETE));
    expect(lignes.map((c) => c.id)).not.toContain(aAlexis.id);
    expect(await lireResumeContactAilleurs(aAlexis.id, ctx(ailleurs, AUTRE_SOCIETE))).toBeNull();
  });
});

describe("la fiche et son résumé", () => {
  it("la fiche d'un collègue est refusée ; son résumé ne porte aucune coordonnée", async () => {
    attendreEchec(await lireFicheContact(aAlexis.id, {}, ctx(mathys)));
    const resume = await lireResumeContactAilleurs(aAlexis.id, ctx(mathys));
    expect(resume?.suiviPar).toContain("Alexis");
    expect(resume?.intitulePoste).toBe("DSI");
    expect(Array.isArray(resume?.missions)).toBe(true);
    const texte = JSON.stringify(resume);
    for (const valeur of [aAlexis.email, aAlexis.telephone, aAlexis.mobile]) expect(texte).not.toContain(valeur);
  });

  it("un libre rencontré par Alexis s'ouvre pour Mathys, coordonnées vidées ; pour Alexis, entières", async () => {
    const vuParMathys = attendreReussite(await lireFicheContact(libreRencontre.id, {}, ctx(mathys)));
    expect(vuParMathys.coordonneesMasquees).toBe(true);
    expect([vuParMathys.email, vuParMathys.telephone, vuParMathys.mobile]).toEqual([null, null, null]);
    const vuParAlexis = attendreReussite(await lireFicheContact(libreRencontre.id, {}, ctx(alexis)));
    expect(vuParAlexis.coordonneesMasquees).toBe(false);
    expect(vuParAlexis.email).toBe(libreRencontre.email);
    const libreVu = attendreReussite(await lireFicheContact(libre.id, {}, ctx(mathys)));
    expect(libreVu.email).toBe(libre.email);
  });

  it("l'API rend ce que rend le service : la même fiche masquée", async () => {
    const lire = OPERATIONS.find((o) => o.nom === "lire_contact");
    const lister = OPERATIONS.find((o) => o.nom === "chercher_contacts");
    expect(lire && lister).toBeTruthy();
    const fiche = await executerOperation(lire!, { id: libreRencontre.id, entree: {} }, ctx(mathys));
    expect(fiche.succes).toBe(true);
    expect(JSON.stringify(fiche)).not.toContain(libreRencontre.email);
    const liste = await executerOperation(lister!, { id: "", entree: { recherche: marque } }, ctx(mathys));
    expect(liste.succes).toBe(true);
    expect(JSON.stringify(liste)).toContain("Suivi");
    expect(JSON.stringify(liste)).not.toContain(aAlexis.email);
  });
});

describe("le Mode appel", () => {
  it("la carte et la liste ne portent pas le numéro d'un libre rencontré par un autre", async () => {
    const carte = await prospection.lireProspect(libreRencontre.id, ctx(mathys));
    expect(carte).not.toBeNull();
    expect([carte?.email, carte?.telephone, carte?.mobile]).toEqual([null, null, null]);
    const { lignes } = await decrireLignesAppel([libreRencontre.id, libre.id], new Map(), new Date(), await perimetreDe(ctx(mathys)));
    expect(lignes.find((l) => l.id === libreRencontre.id)?.telephone).toBeNull();
    expect(lignes.find((l) => l.id === libre.id)?.telephone).toBe(libre.mobile);
  });

  it("pour Alexis, la carte du libre qu'il a rencontré garde ses numéros", async () => {
    const carte = await prospection.lireProspect(libreRencontre.id, ctx(alexis));
    expect(carte?.mobile).toBe(libreRencontre.mobile);
    const { lignes } = await decrireLignesAppel([libreRencontre.id], new Map(), new Date(), await perimetreDe(ctx(alexis)));
    expect(lignes[0]?.telephone).toBe(libreRencontre.mobile);
  });
});

describe("l'export", () => {
  it("un export des contacts ne porte pas les coordonnées d'un collègue, et porte les siennes", async () => {
    const mathysExporte = { ...ctx(mathys), ...contexteDuCodeAvec("MANAGER", "EXPORTER_DONNEES") };
    const tableau = attendreReussite(await exporterContacts({ recherche: marque, societe: "toutes" } as never, mathysExporte));
    const texte = JSON.stringify(tableau.lignes);
    expect(texte).toContain("Suivi");
    for (const valeur of [aAlexis.email, aAlexis.mobile, libreRencontre.email]) expect(texte).not.toContain(valeur);
    expect(texte).toContain(libre.email);

    const alexisExporte = { ...ctx(alexis), ...contexteDuCodeAvec("MANAGER", "EXPORTER_DONNEES") };
    const sien = attendreReussite(await exporterContacts({ recherche: marque, societe: "toutes" } as never, alexisExporte));
    expect(JSON.stringify(sien.lignes)).toContain(aAlexis.email);
  });
});

describe("l'écriture reste cloisonnée", () => {
  it("Mathys ne modifie pas le contact d'Alexis ; Alexis, si", async () => {
    attendreEchec(await modifierChampContact(aAlexis.id, { champ: "intitulePoste", valeur: "CTO" }, ctx(mathys)));
    expect((await db.contact.findUnique({ where: { id: aAlexis.id } }))?.intitulePoste).toBe("DSI");
    attendreReussite(await modifierChampContact(aAlexis.id, { champ: "intitulePoste", valeur: "CTO" }, ctx(alexis)));
  });
});
