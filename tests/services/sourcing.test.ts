/**
 * Lot 10e — Sourcing éclair. Les quatre exigences du lot, puis ce qui les
 * entoure : recherche tolérante, opposition au démarchage, cloisonnement du
 * vivier, CV joint sans réécrire, chiffres de la semaine, information RGPD.
 *
 * Les CV sont fictifs, fabriqués ici (`tests/cv/fabriquer-cv.ts`).
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as sourcing from "@/lib/services/sourcing";
import * as information from "@/lib/services/information-rgpd";
import { lireStatsSourcing } from "@/lib/services/indicateurs";
import { racineDocuments } from "@/lib/documents/stockage-local";
import { TAILLE_MAX_DOCUMENT } from "@/lib/services/documents";
import nextConfig from "../../next.config";
import { memoriserJeton, oublierJeton } from "@/lib/graph/jeton-graph";
import {
  attendreEchec,
  enProduction,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";
import { CV_KEVIN_WEBER, pdfAvecTexte } from "../cv/fabriquer-cv";

const MAINTENANT = new Date(2026, 10, 13, 10, 0);

function cv(lignes = CV_KEVIN_WEBER, nom = "CV_Kevin_Weber.pdf", remplissage = 0) {
  const contenu = pdfAvecTexte(lignes, { remplissage });
  return { nom, tailleOctets: contenu.byteLength, contenu };
}

const KEVIN = {
  prenom: "Kevin",
  nom: "Weber",
  telephone: "06 98 76 54 32",
  email: "kevin.weber@exemple.test",
  titre: "Ingénieur DevOps",
  localisation: "Nantes",
  source: "LINKEDIN",
};

/** Ce qu'exige l'entrée en EC1, en plus de l'identité. */
const PRET_POUR_EC1 = {
  disponibleLe: "2027-01-04",
  autorisationTravail: "UE",
  typeContrat: "FREELANCE",
  pretentionTjm: "620",
  leviers: ["PROJET"],
};

/** Tout ce que « Pas de réponse » ne doit pas toucher. */
async function empreinte() {
  const fichiers = (dossier: string): number =>
    existsSync(dossier)
      ? readdirSync(dossier).reduce(
          (total, nom) =>
            total + (statSync(path.join(dossier, nom)).isDirectory() ? fichiers(path.join(dossier, nom)) : 1),
          0,
        )
      : 0;
  const [candidats, activites, documents, entretiens, journal, taches] = await Promise.all([
    db.candidat.count(),
    db.activite.count(),
    db.document.count(),
    db.entretien.count(),
    db.journalModification.count(),
    db.tache.count(),
  ]);
  return { candidats, activites, documents, entretiens, journal, taches, fichiers: fichiers(racineDocuments()) };
}

describe("Pas de réponse : ne rien garder", () => {
  it("lire un CV n'écrit RIEN — ni base, ni journal, ni fichier", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const avant = await empreinte();

    const lecture = attendreReussite(await sourcing.lireCvPourSourcing(cv(), contexteDUn(recruteur)));
    expect(lecture.issue).toBe("LU");
    expect(lecture.champs.email).toBe("kevin.weber@exemple.test");
    expect(lecture.connu).toBeNull();

    // « Pas de réponse » n'appelle aucun service : il n'y a rien à défaire.
    expect(await empreinte()).toEqual(avant);
  });
});

describe("un échange crée la fiche, au statut Sourcing / Préqual", () => {
  it("avec son échange, son CV rangé, son journal et l'échéance RGPD", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDUn(recruteur);

    const bilan = attendreReussite(
      await sourcing.sourcerCandidat(
        { issue: "ECHANGE", typeEchange: "SMS", noteEchange: "Intéressé, dispo en janvier", candidat: KEVIN },
        cv(),
        contexte,
        MAINTENANT,
      ),
    );
    expect([bilan.etape, bilan.statut, bilan.cvRange]).toEqual(["SOURCING", "EN_PROCESS", true]);

    const fiche = await db.candidat.findUniqueOrThrow({
      where: { id: bilan.candidatId },
      include: { activites: true, documents: true },
    });
    expect(fiche).toMatchObject({
      source: "LINKEDIN",
      proprietaireId: recruteur.id,
      cleTelephone: "+33698765432",
      dateCollecte: MAINTENANT,
      dernierContactLe: MAINTENANT,
      informationRgpdAvantLe: new Date(2026, 11, 13, 10, 0),
      informationRgpdEnvoyeeLe: null,
    });
    expect(fiche.activites.map((activite) => [activite.type, activite.auteurId, activite.compteRendu])).toEqual([
      ["SMS", recruteur.id, "Intéressé, dispo en janvier"],
    ]);
    expect(fiche.documents.map((document) => document.type)).toEqual(["CV"]);
    expect(existsSync(path.join(racineDocuments(), fiche.documents[0].cleStockage))).toBe(true);

    // ISO 9001 : chaque écriture a sa ligne, avec son auteur.
    const journal = await db.journalModification.findMany({
      where: { objetId: { in: [fiche.id, fiche.activites[0].id, fiche.documents[0].id] } },
    });
    expect(journal.map((ligne) => [ligne.objet, ligne.action, ligne.auteurId]).sort()).toEqual(
      [
        ["ACTIVITE", "CREATION", recruteur.id],
        ["CANDIDAT", "CREATION", recruteur.id],
        ["DOCUMENT", "CREATION", recruteur.id],
      ].sort(),
    );
  });

  it("refuse sans source : c'est une mention obligatoire de l'information RGPD", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const echec = attendreEchec(
      await sourcing.sourcerCandidat({ issue: "ECHANGE", candidat: { ...KEVIN, source: "" } }, null, contexteDUn(recruteur)),
    );
    expect(echec.erreurs?.source).toBeDefined();
    expect(await db.candidat.count({ where: { cleNom: "kevin weber" } })).toBe(0);
  });

  it("la limite des actions serveur laisse passer le plus gros CV accepté, et le reste du formulaire", () => {
    // Next refuse par défaut tout envoi de plus d'1 Mo : un CV de 4 Mo
    // échouerait avant d'atteindre le service. La limite doit couvrir la
    // taille maximale de `deposerDocument`, plus la saisie qui l'accompagne.
    const limite = String(nextConfig.experimental?.serverActions?.bodySizeLimit ?? "1mb");
    const megaOctets = Number(/^(\d+)mb$/i.exec(limite)?.[1] ?? 0);
    expect(megaOctets * 1024 * 1024).toBeGreaterThan(TAILLE_MAX_DOCUMENT + 1024 * 1024);
  });

  it("range un CV de 4 Mo", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const gros = cv(CV_KEVIN_WEBER, "CV_gros.pdf", 4 * 1024 * 1024);
    const bilan = attendreReussite(
      await sourcing.sourcerCandidat({ issue: "ECHANGE", candidat: KEVIN }, gros, contexteDUn(recruteur)),
    );
    const document = await db.document.findFirstOrThrow({ where: { candidatId: bilan.candidatId } });
    expect(document.tailleOctets).toBe(gros.tailleOctets);
    expect(statSync(path.join(racineDocuments(), document.cleStockage)).size).toBe(gros.tailleOctets);
  });
});

describe("« Créer la fiche » : le sourcing éclair est la porte de création (09/12/2026)", () => {
  it("crée la fiche SANS échange ni « dernier contact », avec son journal et l'échéance RGPD", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const bilan = attendreReussite(
      await sourcing.sourcerCandidat({ issue: "FICHE", candidat: KEVIN }, cv(), contexteDUn(recruteur), MAINTENANT),
    );
    expect([bilan.issue, bilan.etape, bilan.statut, bilan.cvRange]).toEqual(["FICHE", "SOURCING", "EN_PROCESS", true]);

    const fiche = await db.candidat.findUniqueOrThrow({
      where: { id: bilan.candidatId },
      include: { activites: true, entretiens: true },
    });
    expect(fiche).toMatchObject({
      proprietaireId: recruteur.id,
      dernierContactLe: null,
      dateCollecte: MAINTENANT,
      informationRgpdAvantLe: new Date(2026, 11, 13, 10, 0),
    });
    expect([fiche.activites.length, fiche.entretiens.length]).toEqual([0, 0]);
    expect(
      await db.journalModification.count({ where: { objet: "CANDIDAT", objetId: fiche.id, action: "CREATION" } }),
    ).toBe(1);
  });

  it("garde le parcours lu dans le CV, comme l'ancien formulaire — et n'en écrit rien si une ligne est fausse", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDUn(recruteur);
    const lecture = attendreReussite(await sourcing.lireCvPourSourcing(cv(), contexte, MAINTENANT));
    expect(Array.isArray(lecture.experiences)).toBe(true);

    attendreEchec(
      await sourcing.sourcerCandidat(
        { issue: "FICHE", candidat: KEVIN, experiences: [{ entreprise: "" }] },
        null,
        contexte,
        MAINTENANT,
      ),
    );
    expect(await db.candidat.count()).toBe(0);

    const bilan = attendreReussite(
      await sourcing.sourcerCandidat(
        {
          issue: "FICHE",
          candidat: KEVIN,
          experiences: [
            { entreprise: "Orbis Énergie", role: "Lead DevOps", debut: "2024-03", fin: "" },
            { entreprise: "Banque Méridienne", role: "DevOps", debut: "2021-04", fin: "2022-12" },
          ],
        },
        null,
        contexte,
        MAINTENANT,
      ),
    );
    const parcours = await db.experienceCandidat.findMany({ where: { candidatId: bilan.candidatId }, orderBy: { debut: "desc" } });
    expect(parcours.map((ligne) => ligne.entreprise)).toEqual(["Orbis Énergie", "Banque Méridienne"]);
  });

  it("dit d'abord qu'il existe : le même email, le même numéro ou le même LinkedIn refuse une seconde fiche", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDUn(recruteur);
    const linkedin = "https://www.linkedin.com/in/kevin-weber-devops";
    attendreReussite(
      await sourcing.sourcerCandidat({ issue: "FICHE", candidat: { ...KEVIN, linkedinUrl: linkedin } }, null, contexte, MAINTENANT),
    );

    // La recherche le retrouve par son lien LinkedIn collé tel quel…
    const trouve = attendreReussite(await sourcing.rechercherDansLeVivier({ saisie: `${linkedin}/` }, contexte));
    expect([trouve.genre, trouve.candidats.length]).toEqual(["LINKEDIN", 1]);

    // … et la création refuse chaque clé déjà prise, sans rien écrire.
    for (const autre of [
      { prenom: "K", nom: "Autre", email: KEVIN.email, source: "LINKEDIN" },
      { prenom: "K", nom: "Autre", telephone: "+33 6 98 76 54 32", source: "LINKEDIN" },
      { prenom: "K", nom: "Autre", linkedinUrl: linkedin, source: "LINKEDIN" },
    ]) {
      attendreEchec(await sourcing.sourcerCandidat({ issue: "FICHE", candidat: autre }, null, contexte, MAINTENANT));
    }
    expect(await db.candidat.count()).toBe(1);

    // Dans l'autre sens : une personne au nom voisin, sans clé commune, se crée.
    attendreReussite(
      await sourcing.sourcerCandidat(
        { issue: "FICHE", candidat: { ...KEVIN, email: "k.weber@autre.test", telephone: "0612121212" } },
        null,
        contexte,
        MAINTENANT,
      ),
    );
    expect(await db.candidat.count()).toBe(2);
  });
});

describe("un même candidat n'est jamais créé deux fois", () => {
  it("saisi par téléphone, puis par email, puis par un CV : une seule fiche", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDUn(recruteur);

    attendreReussite(
      await sourcing.sourcerCandidat(
        { issue: "ECHANGE", candidat: { prenom: "Kevin", nom: "Weber", telephone: "06 98 76 54 32", email: "Kevin.Weber@Exemple.TEST", source: "LINKEDIN" } },
        null,
        contexte,
      ),
    );

    // Par l'email, en majuscules : retrouvé, et la création refusée.
    const parEmail = attendreReussite(await sourcing.rechercherDansLeVivier({ saisie: "KEVIN.WEBER@exemple.test" }, contexte));
    expect(parEmail.candidats.map((candidat) => candidat.visible && candidat.prenom)).toEqual(["Kevin"]);
    const refusEmail = attendreEchec(
      await sourcing.sourcerCandidat(
        { issue: "ECHANGE", candidat: { prenom: "K.", nom: "Weber", email: "kevin.weber@EXEMPLE.test", source: "JOBBOARD" } },
        null,
        contexte,
      ),
    );
    expect(refusEmail.message).toContain("existe déjà");

    // Par le téléphone, écrit autrement : retrouvé, refusé.
    const parTelephone = attendreReussite(await sourcing.rechercherDansLeVivier({ saisie: "+33 6 98 76 54 32" }, contexte));
    expect(parTelephone.candidats).toHaveLength(1);
    attendreEchec(
      await sourcing.sourcerCandidat(
        { issue: "ECHANGE", candidat: { prenom: "Kevin", nom: "W", telephone: "0033698765432", source: "RESEAU" } },
        null,
        contexte,
      ),
    );

    // Par un CV : le bandeau « Déjà dans le CRM », pas un nouveau candidat.
    const lecture = attendreReussite(await sourcing.lireCvPourSourcing(cv(), contexte));
    expect(lecture.connu?.visible && lecture.connu.prenom).toBe("Kevin");

    expect(await db.candidat.count({ where: { cleNom: { contains: "weber" } } })).toBe(1);
  });

  it("le nom se cherche sans accents ni majuscules, dans n'importe quel ordre", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const elodie = await creerCandidatEnBase({ prenom: "Élodie", nom: "Martin-Sourcing" });
    const trouve = attendreReussite(
      await sourcing.rechercherDansLeVivier({ saisie: "MARTIN SOURCING elodie" }, contexteDUn(recruteur)),
    );
    expect(trouve.candidats.map((candidat) => candidat.visible && candidat.id)).toContain(elodie.id);
  });
});

describe("un entretien crée l'EC", () => {
  it("lot S3 : l'EC1 s'enregistre sur une fiche incomplète — ce qui manque devient un rappel", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const bilan = attendreReussite(
      await sourcing.sourcerCandidat(
        { issue: "ENTRETIEN", candidat: KEVIN, entretien: { compteRendu: "Bon profil", avis: "GO" } },
        null,
        contexteDUn(recruteur),
      ),
    );
    expect(bilan.etape).toBe("EC1");
  });

  it("refuse tant que l'entrée en EC1 n'est pas complète (règle éteinte, production)", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const echec = attendreEchec(
      await enProduction(() =>
        sourcing.sourcerCandidat(
          { issue: "ENTRETIEN", candidat: KEVIN, entretien: { compteRendu: "Bon profil", avis: "GO" } },
          null,
          contexteDUn(recruteur),
        ),
      ),
    );
    for (const manque of ["le CV", "la date de disponibilité", "l'autorisation de travail", "le statut recherché", "au moins un levier"]) {
      expect(echec.message).toContain(manque);
    }
    expect(await db.candidat.count({ where: { cleNom: "kevin weber" } })).toBe(0);
  });

  it("crée la fiche, la passe en EC1 par la règle ordinaire, et enregistre l'EC1", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDUn(recruteur);
    const bilan = attendreReussite(
      await sourcing.sourcerCandidat(
        {
          issue: "ENTRETIEN",
          candidat: { ...KEVIN, ...PRET_POUR_EC1, typeContrat: "PORTAGE" },
          entretien: { compteRendu: "Très bon profil Kubernetes", avis: "GO" },
        },
        cv(),
        contexte,
        MAINTENANT,
      ),
    );
    expect([bilan.etape, bilan.statut]).toEqual(["EC1", "EN_PROCESS"]);

    const entretiens = await db.entretien.findMany({ where: { candidatId: bilan.candidatId } });
    expect(entretiens.map((entretien) => [entretien.niveau, entretien.avis, entretien.intervieweurId])).toEqual([
      [1, "GO", recruteur.id],
    ]);
    // Le passage d'étape est journalisé, comme s'il avait été fait à la main.
    const passage = await db.journalModification.findMany({
      where: { objet: "CANDIDAT", objetId: bilan.candidatId, action: "MODIFICATION" },
    });
    expect(passage.map((ligne) => [ligne.champ, ligne.ancienneValeur, ligne.nouvelleValeur])).toContainEqual([
      "etape",
      "SOURCING",
      "EC1",
    ]);
  });

  it("un no go écarte le candidat, comme partout ailleurs", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const bilan = attendreReussite(
      await sourcing.sourcerCandidat(
        {
          issue: "ENTRETIEN",
          candidat: { ...KEVIN, ...PRET_POUR_EC1 },
          entretien: { compteRendu: "Niveau insuffisant", avis: "NO_GO", motifNoGo: "TECHNIQUE" },
        },
        cv(),
        contexteDUn(recruteur),
      ),
    );
    expect([bilan.etape, bilan.statut]).toEqual(["EC1", "ECARTE"]);
  });
});

describe("sur un candidat déjà connu", () => {
  it("un opposé au démarchage : ni échange, ni EC planifié", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const oppose = await creerCandidatEnBase({ optOut: true });
    const contexte = contexteDUn(recruteur);

    const connu = attendreReussite(await sourcing.rechercherDansLeVivier({ saisie: oppose.nom }, contexte));
    expect(connu.candidats[0]).toMatchObject({ visible: true, optOut: true });

    attendreEchec(await sourcing.noterEchangeSourcing(oppose.id, { typeEchange: "APPEL" }, contexte));
    attendreEchec(await sourcing.planifierEntretienSourcing(oppose.id, { echeanceLe: "2026-11-20T10:00" }, contexte));
    expect(await db.activite.count({ where: { candidatId: oppose.id } })).toBe(0);
    expect(await db.tache.count({ where: { candidatId: oppose.id } })).toBe(0);
  });

  it("planifier l'EC pose une tâche datée pour qui le mènera", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const collegue = await creerUtilisateur("RECRUTEUR");
    const candidat = await creerCandidatEnBase({ prenom: "Julie", nom: "Planifiee" });
    const tache = attendreReussite(
      await sourcing.planifierEntretienSourcing(
        candidat.id,
        { echeanceLe: "2026-11-20T10:00", assigneAId: collegue.id },
        contexteDUn(recruteur),
      ),
    );
    expect([tache.titre, tache.assigneAId, tache.candidatId]).toEqual(["EC1 de Julie Planifiee", collegue.id, candidat.id]);
  });

  it("en mission hors du périmètre : on dit qu'il existe et qui le suit, rien de plus", async () => {
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const ailleurs = await creerUtilisateur("RECRUTEUR");
    const candidat = await creerCandidatEnBase({ prenom: "Inès", nom: "Enmission", proprietaireId: porteur.id });
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
    await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: porteur.id });

    const trouve = attendreReussite(
      await sourcing.rechercherDansLeVivier({ saisie: "Ines Enmission" }, contexteDUn(ailleurs, { habilitation: { ...contexteDUn(ailleurs).habilitation, portee: "SOI" } })),
    );
    expect(trouve.candidats).toEqual([
      { visible: false, suiviPar: "Camille Martin", motifs: ["nom approchant"] },
    ]);
    expect(trouve.candidats[0]).not.toHaveProperty("historique");
  });

  it("un CV joint AJOUTE ses compétences, sans réécrire celles de la fiche", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const candidat = await creerCandidatEnBase({ competences: "python avancé, AWS (certifié)" });
    const resultat = attendreReussite(
      await sourcing.joindreCvSourcing(candidat.id, cv(), ["AWS", "Python", "Terraform"], contexteDUn(recruteur)),
    );
    expect(resultat.competencesAjoutees).toEqual(["Terraform"]);
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id }, include: { documents: true } });
    expect(relu.competences).toBe("python avancé, AWS (certifié), Terraform");
    expect(relu.documents.map((document) => document.type)).toEqual(["CV"]);
  });
});

describe("les chiffres de la semaine", () => {
  it("comptent mes échanges, mes EC et les RT posés sur mes candidats, du lundi au dimanche", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDUn(recruteur);
    attendreReussite(
      await sourcing.sourcerCandidat({ issue: "ECHANGE", candidat: { ...KEVIN, email: "k1@exemple.test", telephone: "0611111111" } }, null, contexte, MAINTENANT),
    );
    attendreReussite(
      await sourcing.sourcerCandidat(
        {
          issue: "ENTRETIEN",
          candidat: { ...KEVIN, ...PRET_POUR_EC1, nom: "Weber-Deux", email: "k2@exemple.test", telephone: "0622222222" },
          entretien: { compteRendu: "ok", avis: "GO", dateEntretien: MAINTENANT.toISOString() },
        },
        cv(),
        contexte,
        MAINTENANT,
      ),
    );
    // Le lundi suivant : une autre semaine, qui ne compte pas.
    const lundiSuivant = new Date(2026, 10, 16, 9);
    attendreReussite(
      await sourcing.sourcerCandidat({ issue: "ECHANGE", candidat: { ...KEVIN, nom: "Weber-Trois", email: "k3@exemple.test", telephone: "0633333333" } }, null, contexte, lundiSuivant),
    );

    const stats = await lireStatsSourcing(contexte, MAINTENANT);
    expect([stats.echanges, stats.entretiens, stats.rtIssusDuSourcing]).toEqual([1, 1, 0]);
    expect(stats.debut).toEqual(new Date(2026, 10, 9));
  });
});

describe("l'email d'information RGPD : un aperçu, puis un clic", () => {
  async function candidatSource() {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteDUn(recruteur);
    const bilan = attendreReussite(
      await sourcing.sourcerCandidat({ issue: "ECHANGE", candidat: KEVIN }, null, contexte, MAINTENANT),
    );
    return { recruteur, contexte, candidatId: bilan.candidatId };
  }

  it("refuse de partir tant que le contact RGPD n'est pas renseigné", async () => {
    const { contexte, candidatId } = await candidatSource();
    await db.modeleInformationRgpd.deleteMany();
    const apercu = attendreReussite(await information.lireApercuInformation(candidatId, contexte));
    expect(apercu.destinataire).toBe("kevin.weber@exemple.test");
    expect(apercu.corps).toContain("LinkedIn");
    expect(apercu.blocages.join()).toContain("contact RGPD");
    attendreEchec(await information.envoyerInformationRgpd(candidatId, { destinataire: "kevin.weber@exemple.test" }, contexte));
  });

  it("le modèle se règle avec GERER_RGPD, et garde {{source}} et {{contact}}", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const modele = { objet: "Vos données", corps: "Source : {{source}}. Écrire à {{contact}}.", contactRgpd: "rgpd@exemple.test" };

    attendreEchec(await information.modifierModeleInformation(modele, contexteDUn(recruteur)));
    attendreEchec(await information.modifierModeleInformation({ ...modele, corps: "Sans mentions" }, contexteDUn(fondateur)));
    attendreReussite(await information.modifierModeleInformation(modele, contexteDUn(fondateur)));
    expect(await db.journalModification.count({ where: { objet: "MODELE_INFORMATION_RGPD" } })).toBeGreaterThan(0);
  });

  it("part de la boîte de qui clique, vers l'adresse de la fiche, et laisse sa preuve", async () => {
    const { recruteur, contexte, candidatId } = await candidatSource();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(
      await information.modifierModeleInformation(
        { objet: "Vos données", corps: "Bonjour {{prenom}}, source : {{source}}. Contact : {{contact}}.", contactRgpd: "rgpd@exemple.test" },
        contexteDUn(fondateur),
      ),
    );
    memoriserJeton(recruteur.id, { jetonDAcces: "jeton-test", jetonDeRafraichissement: "", expireA: Date.now() + 60_000, portees: "Mail.Send" });

    const appels: { url: string; corps: unknown }[] = [];
    const appeler = (async (url: string, init?: RequestInit) => {
      appels.push({ url, corps: JSON.parse(String(init?.body)) });
      return new Response(null, { status: 202 });
    }) as typeof fetch;

    // Une adresse qui n'est plus celle de la fiche : refusé, rien ne part.
    attendreEchec(await information.envoyerInformationRgpd(candidatId, { destinataire: "autre@exemple.test" }, contexte, { appeler }));
    expect(appels).toHaveLength(0);

    const envoi = attendreReussite(
      await information.envoyerInformationRgpd(candidatId, { destinataire: "kevin.weber@exemple.test" }, contexte, { appeler, maintenant: MAINTENANT }),
    );
    expect(envoi.destinataire).toBe("kevin.weber@exemple.test");
    expect(appels).toHaveLength(1);
    expect(appels[0].url).toContain("/me/sendMail");
    expect(JSON.stringify(appels[0].corps)).toContain("Bonjour Kevin, source : LinkedIn. Contact : rgpd@exemple.test.");

    const fiche = await db.candidat.findUniqueOrThrow({ where: { id: candidatId } });
    expect([fiche.informationRgpdEnvoyeeLe, fiche.informationRgpdEnvoyeeA]).toEqual([MAINTENANT, "kevin.weber@exemple.test"]);
    oublierJeton(recruteur.id);
  });

  it("un refus de Microsoft ne marque rien comme envoyé, et dit quoi faire", async () => {
    const { recruteur, contexte, candidatId } = await candidatSource();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(
      await information.modifierModeleInformation(
        { objet: "o", corps: "{{source}} {{contact}}", contactRgpd: "rgpd@exemple.test" },
        contexteDUn(fondateur),
      ),
    );
    memoriserJeton(recruteur.id, { jetonDAcces: "jeton-test", jetonDeRafraichissement: "", expireA: Date.now() + 60_000, portees: "Mail.Read" });
    const appeler = (async () =>
      new Response(JSON.stringify({ error: { code: "ErrorAccessDenied", message: "Access is denied." } }), { status: 403 })) as typeof fetch;

    const echec = attendreEchec(
      await information.envoyerInformationRgpd(candidatId, { destinataire: "kevin.weber@exemple.test" }, contexte, { appeler }),
    );
    expect(echec.message).toContain("Mail.Send");
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidatId } })).informationRgpdEnvoyeeLe).toBeNull();
    oublierJeton(recruteur.id);
  });

  it("en « voir comme », rien ne part : ni la boîte de l'autre, ni une écriture", async () => {
    const { recruteur, candidatId } = await candidatSource();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(
      await information.modifierModeleInformation(
        { objet: "o", corps: "{{source}} {{contact}}", contactRgpd: "rgpd@exemple.test" },
        contexteDUn(fondateur),
      ),
    );
    memoriserJeton(recruteur.id, { jetonDAcces: "jeton-test", jetonDeRafraichissement: "", expireA: Date.now() + 60_000, portees: "Mail.Send" });
    let appels = 0;
    const appeler = (async () => {
      appels += 1;
      return new Response(null, { status: 202 });
    }) as typeof fetch;

    attendreEchec(
      await information.envoyerInformationRgpd(
        candidatId,
        { destinataire: "kevin.weber@exemple.test" },
        contexteDUn(recruteur, { observateur: { id: fondateur.id, nom: "Observateur" } as never }),
        { appeler },
      ),
    );
    expect(appels).toBe(0);
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidatId } })).informationRgpdEnvoyeeLe).toBeNull();
    oublierJeton(recruteur.id);
  });

  it("au-delà d'un mois sans envoi, l'alerte remonte chez qui suit le candidat", async () => {
    const { contexte } = await candidatSource();
    const unMoisPlusTard = new Date(2026, 11, 14);
    const enRetard = await information.listerInformationsEnRetard(contexte, unMoisPlusTard);
    expect(enRetard.map((candidat) => candidat.prenom)).toEqual(["Kevin"]);
    expect(await information.listerInformationsEnRetard(contexte, new Date(2026, 11, 1))).toEqual([]);
  });
});
