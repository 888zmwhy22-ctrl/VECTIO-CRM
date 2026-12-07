/**
 * Lot « Pré-remplissage » : un CV ou un export LinkedIn déposé remplit la
 * fiche d'un candidat ou d'un contact.
 *
 *   - la lecture n'écrit RIEN, et ne dit d'un compte hors périmètre que chez
 *     qui il est et qui le suit ;
 *   - le candidat naît avec son CV et son parcours, tout ou rien ;
 *   - un export LinkedIn ne remplace jamais un CV déjà là ;
 *   - le même profil LinkedIn ne fait pas deux contacts ; l'opposition au
 *     démarchage refuse un contact, profil compris, et n'est qu'un
 *     avertissement pour un candidat ;
 *   - « Créer le compte prospect » passe par la création ordinaire des comptes.
 *
 * Les profils sont fictifs (`tests/cv/profils-linkedin.ts`).
 */

import { INTERRUPTEURS } from "@/lib/interrupteurs";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as preRemplissage from "@/lib/services/pre-remplissage";
import * as sourcing from "@/lib/services/sourcing";
import { creerContact as creerContactParLeService } from "@/lib/services/contacts";
import { anonymiserContact } from "@/lib/services/rgpd-contacts";
import { MESSAGE_PERSONNE_OPPOSEE } from "@/lib/services/oppositions";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerUtilisateur,
  joindreDocument,
  societesDe,
} from "../outils";
import { pdfAvecTexte } from "../cv/fabriquer-cv";
import { CV_CLASSIQUE, EXPORT_LINKEDIN_FR } from "../cv/profils-linkedin";

const ADMIN = contexteDe(null);
const MAINTENANT = new Date(2026, 11, 2, 10, 0);

function fichier(lignes: string[], nom = "Profile.pdf") {
  const contenu = pdfAvecTexte(lignes);
  return { nom, tailleOctets: contenu.byteLength, contenu };
}

const CLE_D_ORIGINE = process.env.CLE_EMPREINTES_OPPOSITION;
beforeEach(() => {
  process.env.CLE_EMPREINTES_OPPOSITION = randomBytes(32).toString("base64");
});
afterEach(() => {
  if (CLE_D_ORIGINE === undefined) delete process.env.CLE_EMPREINTES_OPPOSITION;
  else process.env.CLE_EMPREINTES_OPPOSITION = CLE_D_ORIGINE;
});

async function empreinte() {
  const [candidats, contacts, comptes, experiences, documents, journal] = await Promise.all([
    db.candidat.count(),
    db.contact.count(),
    db.compte.count(),
    db.experienceCandidat.count(),
    db.document.count(),
    db.journalModification.count(),
  ]);
  return { candidats, contacts, comptes, experiences, documents, journal };
}

describe("candidat : la lecture", () => {
  it("n'écrit RIEN, remplit les champs et propose le parcours avec ses comptes", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const orbis = await creerCompte("ORBIS ENERGIE SAS");
    const avant = await empreinte();

    const lecture = attendreReussite(
      await preRemplissage.lireFichierPourCandidat(fichier(EXPORT_LINKEDIN_FR), contexteDUn(recruteur), MAINTENANT),
    );

    expect(await empreinte()).toEqual(avant);
    expect(lecture.origine).toBe("LINKEDIN");
    expect(lecture.champs).toMatchObject({
      prenom: "Camille",
      nom: "Renard-Lefort",
      email: "camille.renard-lefort@exemple-conseil.test",
      localisation: "Lyon",
    });
    expect(lecture.opposition).toBe("NON");
    // « Orbis Énergie » = « ORBIS ENERGIE SAS » à l'orthographe près : retenu d'office.
    expect(lecture.experiences[0].compte).toMatchObject({ genre: "RETENU", compteId: orbis.id });
    expect(lecture.experiences.at(-1)?.compte).toEqual({ genre: "AUCUN" });
  });

  it("d'un compte qu'on ne voit pas, ne dit que chez qui il est et qui le suit", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const compte = await creerCompte("Orbis Énergie");
    await db.compte.update({ where: { id: compte.id }, data: { entite: "consulting" } });

    const lecture = attendreReussite(
      await preRemplissage.lireFichierPourCandidat(
        fichier(EXPORT_LINKEDIN_FR),
        contexteDUn(recruteur, { societes: societesDe("mistral"), entite: "mistral" }),
        MAINTENANT,
      ),
    );
    const proposition = lecture.experiences[0].compte;
    expect(proposition.genre).toBe("AILLEURS");
    expect(JSON.stringify(proposition)).not.toContain(compte.id);
  });

  it("une personne opposée au démarchage commercial est SIGNALÉE, pas refusée", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    await creerContact({ prenom: "Camille", nom: "Renard", email: "camille.renard-lefort@exemple-conseil.test", optOut: true });

    const lecture = attendreReussite(
      await preRemplissage.lireFichierPourCandidat(fichier(EXPORT_LINKEDIN_FR), contexteDUn(recruteur), MAINTENANT),
    );
    expect(lecture.opposition).toBe("OUI");

    // La candidature s'enregistre quand même.
    attendreReussite(
      await preRemplissage.creerCandidatPrerempli(
        { prenom: "Camille", nom: "Renard-Lefort", email: "camille.renard-lefort@exemple-conseil.test" },
        [],
        contexteDUn(recruteur),
        null,
      ),
    );
  });

  it("une personne opposée puis EFFACÉE se reconnaît à son profil LinkedIn", async () => {
    const contact = await creerContact({
      prenom: "Camille",
      nom: "Renard",
      optOut: true,
    });
    await db.contact.update({
      where: { id: contact.id },
      data: { linkedinUrl: "https://www.linkedin.com/in/Camille-Renard-Lefort-7b2c91?trk=x" },
    });
    attendreReussite(await anonymiserContact(contact.id, {}, ADMIN));

    const lecture = attendreReussite(
      await preRemplissage.lireFichierPourCandidat(fichier(EXPORT_LINKEDIN_FR), ADMIN, MAINTENANT),
    );
    expect(lecture.opposition).toBe("OUI");
  });
});

describe("candidat : la création", () => {
  it("crée la fiche, le CV et le parcours coché en UNE fois, le compte rattaché d'office", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const orbis = await creerCompte("Orbis Énergie");

    const candidat = attendreReussite(
      await preRemplissage.creerCandidatPrerempli(
        { prenom: "Camille", nom: "Renard-Lefort", source: "LINKEDIN" },
        [
          { entreprise: "Orbis Énergie", role: "Lead Data Engineer", debut: "2024-03", fin: "" },
          { entreprise: "Banque Méridienne", role: "Data Engineer", debut: "2021-04", fin: "2022-12" },
        ],
        contexteDUn(recruteur),
        fichier(EXPORT_LINKEDIN_FR),
      ),
    );

    const parcours = await db.experienceCandidat.findMany({ where: { candidatId: candidat.id }, orderBy: { debut: "desc" } });
    expect(parcours.map((e) => [e.entreprise, e.compteId, e.fin, e.accordReference])).toEqual([
      ["Orbis Énergie", orbis.id, null, "A_DEMANDER"],
      ["Banque Méridienne", null, "2022-12", "A_DEMANDER"],
    ]);
    // Le seul fichier d'un candidat neuf est son CV.
    expect(await db.document.findMany({ where: { candidatId: candidat.id }, select: { type: true } })).toEqual([{ type: "CV" }]);
    // Chaque expérience a sa ligne de création au journal.
    expect(
      await db.journalModification.count({ where: { objet: "EXPERIENCE", action: "CREATION", objetId: { in: parcours.map((e) => e.id) } } }),
    ).toBe(2);
    // Aucun compte n'est né de la lecture d'un parcours.
    expect(await db.compte.count()).toBe(1);
  });

  it("TOUT OU RIEN : une expérience fausse et rien ne s'écrit, pas même le CV", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const avant = await empreinte();

    const refus = attendreEchec(
      await preRemplissage.creerCandidatPrerempli(
        { prenom: "Camille", nom: "Renard-Lefort" },
        [{ entreprise: "Orbis Énergie", debut: "2024-03" }, { entreprise: "Banque", debut: "2023-05", fin: "2021-01" }],
        contexteDUn(recruteur),
        fichier(EXPORT_LINKEDIN_FR),
      ),
    );
    expect(refus.message).toContain("Expérience n° 2");
    expect(await empreinte()).toEqual(avant);
  });

  it("éteint en production : le parcours ne passe pas", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    // Allumé en production le 07/12/2026 : la règle éteinte s'éprouve à part.
    const interrupteur: { production: boolean } = INTERRUPTEURS.PRE_REMPLISSAGE;
    interrupteur.production = false;
    const avant = process.env.ENVIRONNEMENT;
    process.env.ENVIRONNEMENT = "prod";
    try {
      expect(
        attendreEchec(await preRemplissage.lireFichierPourCandidat(fichier(EXPORT_LINKEDIN_FR), contexteDUn(recruteur))).code,
      ).toBe("INTROUVABLE");
      expect(
        attendreEchec(
          await preRemplissage.creerCandidatPrerempli({ prenom: "A", nom: "B" }, [{ entreprise: "X" }], contexteDUn(recruteur), null),
        ).code,
      ).toBe("INTROUVABLE");
    } finally {
      interrupteur.production = true;
      if (avant === undefined) delete process.env.ENVIRONNEMENT;
      else process.env.ENVIRONNEMENT = avant;
    }
  });
});

describe("un export LinkedIn ne remplace jamais un CV (décision du 02/12/2026)", () => {
  it("joint à un candidat qui a déjà un CV, il devient une pièce « Profil LinkedIn »", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const candidat = await creerCandidatEnBase({ proprietaireId: recruteur.id });
    await joindreDocument(candidat.id, "CV");

    const joint = attendreReussite(
      await sourcing.joindreCvSourcing(candidat.id, fichier(EXPORT_LINKEDIN_FR), [], contexteDUn(recruteur), MAINTENANT),
    );
    expect(joint.typePiece).toBe("PROFIL_LINKEDIN");

    // Un CV classique joint reste un CV.
    const cvClassique = attendreReussite(
      await sourcing.joindreCvSourcing(candidat.id, fichier(CV_CLASSIQUE, "cv.pdf"), [], contexteDUn(recruteur), MAINTENANT),
    );
    expect(cvClassique.typePiece).toBe("CV");
  });

  it("sans CV, l'export LinkedIn devient le CV", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const candidat = await creerCandidatEnBase({ proprietaireId: recruteur.id });

    const joint = attendreReussite(
      await sourcing.joindreCvSourcing(candidat.id, fichier(EXPORT_LINKEDIN_FR), [], contexteDUn(recruteur), MAINTENANT),
    );
    expect(joint.typePiece).toBe("CV");
  });
});

describe("contact : la lecture", () => {
  it("n'écrit rien, prend le poste OCCUPÉ et annonce une ESN concurrente", async () => {
    const commercial = await creerUtilisateur("MANAGER");
    const orbis = await creerCompte("Orbis Énergie");
    await db.compte.update({ where: { id: orbis.id }, data: { typeCompte: "ESN_CONCURRENT" } });
    const avant = await empreinte();

    const lecture = attendreReussite(
      await preRemplissage.lireFichierPourContact(fichier(EXPORT_LINKEDIN_FR), contexteDUn(commercial), MAINTENANT),
    );

    expect(await empreinte()).toEqual(avant);
    expect(lecture.champs).toMatchObject({
      prenom: "Camille",
      intitulePoste: "Lead Data Engineer",
      entreprise: "Orbis Énergie",
      linkedinUrl: "https://www.linkedin.com/in/camille-renard-lefort-7b2c91",
    });
    expect(lecture.compte).toMatchObject({ genre: "RETENU", compteId: orbis.id, esnConcurrente: true });
    expect([lecture.doublon, lecture.opposition]).toEqual([null, null]);
  });

  it("annonce dès la lecture qu'un contact a déjà ce profil, et qui le suit", async () => {
    const commercial = await creerUtilisateur("MANAGER");
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Inès" });
    const existant = await creerContact({ prenom: "Camille", nom: "Renard-Lefort", proprietaireId: porteur.id });
    await db.contact.update({
      where: { id: existant.id },
      data: { linkedinUrl: "linkedin.com/in/camille-renard-lefort-7b2c91/" },
    });

    const lecture = attendreReussite(
      await preRemplissage.lireFichierPourContact(fichier(EXPORT_LINKEDIN_FR), contexteDUn(commercial), MAINTENANT),
    );
    expect(lecture.doublon).toContain("suivi par Inès Martin");
  });
});

describe("contact : le même profil LinkedIn ne fait pas deux fiches", () => {
  it("refuse à la création comme à la modification, en nommant qui suit la fiche", async () => {
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Inès" });
    const existant = await creerContact({ prenom: "Camille", nom: "Renard", proprietaireId: porteur.id });
    await db.contact.update({
      where: { id: existant.id },
      data: { linkedinUrl: "https://www.linkedin.com/in/camille-renard-lefort-7b2c91" },
    });

    const refus = attendreEchec(
      await creerContactParLeService(
        { prenom: "C.", nom: "R.", linkedinUrl: "https://fr.linkedin.com/in/Camille-Renard-Lefort-7b2c91?originalSubdomain=fr" },
        ADMIN,
      ),
    );
    expect(refus.message).toContain("suivi par Inès Martin");
    expect(refus.erreurs?.linkedinUrl).toBeDefined();

    // Un autre profil passe.
    attendreReussite(
      await creerContactParLeService({ prenom: "Paul", nom: "Durand", linkedinUrl: "linkedin.com/in/paul-durand" }, ADMIN),
    );
  });

  it("une personne opposée puis effacée ne revient pas par son seul profil LinkedIn", async () => {
    const contact = await creerContact({ prenom: "Camille", nom: "Renard", optOut: true });
    await db.contact.update({
      where: { id: contact.id },
      data: { linkedinUrl: "https://www.linkedin.com/in/camille-renard-lefort-7b2c91" },
    });
    attendreReussite(await anonymiserContact(contact.id, {}, ADMIN));

    const lecture = attendreReussite(
      await preRemplissage.lireFichierPourContact(fichier(EXPORT_LINKEDIN_FR), ADMIN, MAINTENANT),
    );
    expect(lecture.opposition).toBe(MESSAGE_PERSONNE_OPPOSEE);

    expect(
      attendreEchec(
        await creerContactParLeService(
          { prenom: "Camille", nom: "Renard-Lefort", linkedinUrl: "linkedin.com/in/camille-renard-lefort-7b2c91" },
          ADMIN,
        ),
      ).message,
    ).toBe(MESSAGE_PERSONNE_OPPOSEE);
  });
});

describe("contact : « Créer le compte prospect »", () => {
  it("crée le compte et le contact en UNE transaction, le contact dans la société du compte", async () => {
    const commercial = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(commercial);

    const contact = attendreReussite(
      await preRemplissage.creerContactPrerempli(
        { prenom: "Camille", nom: "Renard-Lefort", source: "LINKEDIN" },
        { nom: "Orbis Énergie", typeCompte: "ESN_CONCURRENT", marchesPublics: "true" },
        contexte,
      ),
    );

    const compte = await db.compte.findUniqueOrThrow({ where: { id: contact.compteId ?? "" } });
    expect([compte.nom, compte.typeCompte, compte.marchesPublics, compte.proprietaireId]).toEqual([
      "Orbis Énergie",
      "ESN_CONCURRENT",
      true,
      commercial.id,
    ]);
    expect(contact.entite).toBe(compte.entite);
    expect(await db.journalModification.count({ where: { objet: "COMPTE", objetId: compte.id, action: "CREATION" } })).toBe(1);
  });

  it("même entreprise à l'orthographe près : refus, et rien n'est écrit — ni compte, ni contact", async () => {
    const commercial = await creerUtilisateur("MANAGER");
    await creerCompte("ORBIS ÉNERGIE SAS");
    const avant = await empreinte();

    attendreEchec(
      await preRemplissage.creerContactPrerempli(
        { prenom: "Camille", nom: "Renard-Lefort" },
        { nom: "Orbis Energie" },
        contexteDUn(commercial),
      ),
    );
    expect(await empreinte()).toEqual(avant);
  });

  it("nom voisin : il faut dire « filiale » ou « entité distincte », comme à la création d'un compte", async () => {
    const commercial = await creerUtilisateur("MANAGER");
    const parent = await creerCompte("Orbis");

    const refus = attendreEchec(
      await preRemplissage.creerContactPrerempli({ prenom: "Camille", nom: "R" }, { nom: "Orbis Énergie" }, contexteDUn(commercial)),
    );
    expect(refus.ressemblances?.map((r) => r.id)).toEqual([parent.id]);

    const contact = attendreReussite(
      await preRemplissage.creerContactPrerempli(
        { prenom: "Camille", nom: "R" },
        { nom: "Orbis Énergie", decisionRessemblance: `FILIALE:${parent.id}` },
        contexteDUn(commercial),
      ),
    );
    const cree = await db.compte.findUniqueOrThrow({ where: { id: contact.compteId ?? "" } });
    expect(cree.compteParentId).toBe(parent.id);
  });

  it("un compte existant ET un compte à créer : refus", async () => {
    const commercial = await creerUtilisateur("MANAGER");
    const existant = await creerCompte("Banque Fictive");
    attendreEchec(
      await preRemplissage.creerContactPrerempli(
        { prenom: "Camille", nom: "R", compteId: existant.id },
        { nom: "Orbis Énergie" },
        contexteDUn(commercial),
      ),
    );
    expect(await db.compte.count()).toBe(1);
  });
});

describe("droits : lire un fichier, c'est déjà préparer une création", () => {
  it("sans le droit de créer un candidat ni un contact, les deux lectures sont refusées et rien n'est écrit", async () => {
    const sansDroit = contexteDe(null, {
      habilitation: { id: "hab_vide", nom: "Aucune permission", permissions: new Set(), portee: "SOI" },
    });
    const avant = await empreinte();

    expect(
      attendreEchec(await preRemplissage.lireFichierPourCandidat(fichier(EXPORT_LINKEDIN_FR), sansDroit, MAINTENANT)).code,
    ).toBe("DROIT");
    expect(
      attendreEchec(await preRemplissage.lireFichierPourContact(fichier(EXPORT_LINKEDIN_FR), sansDroit, MAINTENANT)).code,
    ).toBe("DROIT");
    expect(await empreinte()).toEqual(avant);
  });
});
