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

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { executerOperation, OPERATIONS } from "@/lib/api/catalogue";
import { lireFicheContact, lireResumeContactAilleurs, listerContacts, modifierChampContact, verifierEmailLibre } from "@/lib/services/contacts";
import { rechercherComptesEtContacts } from "@/lib/services/recherche-comptes-contacts";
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
      // Une coordonnée recopiée dans un texte libre : le balayage doit la voir.
      linkedinUrl: `https://www.linkedin.com/in/${prenom.toLowerCase()}-${unique().toLowerCase()}`,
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

// -----------------------------------------------------------------------------
//  LA GARDE MÉCANIQUE : aucune coordonnée, nulle part dans la charge utile
// -----------------------------------------------------------------------------

/** Un email, un numéro français (formaté ou non, +33 compris), une URL LinkedIn. */
const COORDONNEE = /@|(?:\+33|\b0)[1-9](?:[ .\-]?\d{2}){4}\b|\b33[1-9]\d{8}\b|linkedin\.com\/in\//i;

function fuites(charge: unknown, contact: Contact): string[] {
  const texte = JSON.stringify(charge);
  const trouvees = [...(texte.match(new RegExp(COORDONNEE.source, "gi")) ?? [])];
  for (const valeur of [contact.email, contact.telephone, contact.mobile, contact.linkedinUrl]) {
    if (valeur && texte.toLowerCase().includes(valeur.toLowerCase())) trouvees.push(valeur);
  }
  for (const numero of [contact.telephone, contact.mobile]) {
    if (numero && texte.replace(/\D/g, " ").includes(numero.replace(/\D/g, "").slice(-8))) trouvees.push(numero);
  }
  return trouvees;
}

describe("aucune coordonnée ne fuit d'un contact masqué", () => {
  it("API : la ligne de « chercher_contacts » et la fiche de « lire_contact » n'ont ni @ ni numéro, champs dérivés compris", async () => {
    // La note recopie l'email : un champ libre qui embarque une coordonnée.
    await db.contact.update({ where: { id: libreRencontre.id }, data: { notes: `Rappeler au ${libreRencontre.mobile} ou ${libreRencontre.email}` } });
    const lister = OPERATIONS.find((o) => o.nom === "chercher_contacts")!;
    const lire = OPERATIONS.find((o) => o.nom === "lire_contact")!;
    const liste = attendreReussite(await executerOperation(lister, { id: "", entree: { recherche: marque } }, ctx(mathys))) as { lignes: { id: string }[] };
    for (const masque of [aAlexis, libreRencontre]) {
      const ligne = liste.lignes.find((l) => l.id === masque.id);
      expect(ligne).toBeTruthy();
      expect(fuites(ligne, masque)).toEqual([]);
    }
    const fiche = attendreReussite(await executerOperation(lire, { id: libreRencontre.id, entree: {} }, ctx(mathys)));
    expect(fuites(fiche, libreRencontre)).toEqual([]);
    // L'autre sens : le libre jamais rencontré garde tout, donc la garde voit bien quelque chose.
    expect(fuites(liste.lignes.find((l) => l.id === libre.id), libre).length).toBeGreaterThan(0);
  });

  it("export : la ligne d'un contact masqué n'a ni @ ni numéro", async () => {
    const mathysExporte = { ...ctx(mathys), ...contexteDuCodeAvec("MANAGER", "EXPORTER_DONNEES") };
    const tableau = attendreReussite(await exporterContacts({ recherche: marque, societe: "toutes" } as never, mathysExporte));
    for (const masque of [aAlexis, libreRencontre]) {
      const ligne = tableau.lignes.find((cellules) => cellules.some((c) => typeof c === "string" && c.startsWith(`${masque.prenom} `)));
      expect(ligne).toBeTruthy();
      expect(fuites(ligne, masque)).toEqual([]);
    }
    expect(fuites(tableau.lignes.find((cellules) => cellules.some((c) => typeof c === "string" && c.startsWith(`${libre.prenom} `))), libre).length).toBeGreaterThan(0);
  });

  it("le masque ne s'applique qu'à un endroit : `masque-coordonnees` n'est importé que par `coordonnees-contacts`", () => {
    const fichiers: string[] = [];
    const parcourir = (dossier: string) => {
      for (const nom of readdirSync(dossier)) {
        const chemin = join(dossier, nom);
        if (statSync(chemin).isDirectory()) parcourir(chemin);
        else if (/\.(ts|tsx)$/.test(nom)) fichiers.push(chemin);
      }
    };
    parcourir(join(process.cwd(), "src"));
    const importeurs = fichiers.filter((f) => /masque-coordonnees["']/.test(readFileSync(f, "utf8")));
    expect(importeurs.map((f) => f.replace(process.cwd() + "/", ""))).toEqual(["src/lib/services/coordonnees-contacts.ts"]);
  });
});

describe("la recherche par email suit le masque", () => {
  const trouve = async (recherche: string, personne: Personne) =>
    (await listerContacts({ recherche, societe: "toutes" } as never, ctx(personne))).lignes.map((c) => c.id);

  it("l'email exact d'un contact d'Alexis ne le fait plus remonter pour Mathys ; son nom, si", async () => {
    expect(await trouve(aAlexis.email!, mathys)).not.toContain(aAlexis.id);
    expect(await trouve(aAlexis.email!.toUpperCase(), mathys)).not.toContain(aAlexis.id);
    expect(await trouve(`Suivi ${marque}`, mathys)).toContain(aAlexis.id);
    // Ni par le domaine, ni dans la recherche combinée (même service).
    expect(await trouve(`@${aAlexis.email!.split("@")[1]}`, mathys)).not.toContain(aAlexis.id);
    const combinee = await rechercherComptesEtContacts(aAlexis.email!, ctx(mathys));
    expect(JSON.stringify(combinee)).not.toContain(aAlexis.id);
  });

  it("un libre rencontré par Alexis non plus ; un libre jamais rencontré, si", async () => {
    expect(await trouve(libreRencontre.email!, mathys)).not.toContain(libreRencontre.id);
    expect(await trouve(libre.email!, mathys)).toContain(libre.id);
  });

  it("l'autre sens : Alexis trouve ses contacts par leur email", async () => {
    expect(await trouve(aAlexis.email!, alexis)).toContain(aAlexis.id);
    expect(await trouve(libreRencontre.email!, alexis)).toContain(libreRencontre.id);
  });

  it("le dédoublonnage n'en est pas touché : l'email déjà pris nomme qui suit la fiche", async () => {
    const refus = await verifierEmailLibre(aAlexis.email!, ctx(mathys));
    expect(refus?.message).toContain("Alexis");
  });
});
