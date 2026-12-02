/**
 * =============================================================================
 *  Sources financières — fabrique, lecture de valeurs, connecteurs fichier
 * =============================================================================
 *  Étape 1 du lot 7. Rien n'est encore écrit en base : ces tests portent sur
 *  ce qui ENTRE dans le CRM, avec de vrais fichiers Excel écrits sur le disque
 *  puis relus — comme dans l'application.
 *
 *  Les fichiers d'exemple sont volontairement tordus, comme ceux de
 *  `scripts/tester-import.ts` : une facture étalée sur trois lignes, un statut
 *  « unpaid » qui contient « paid », un décaissement au milieu d'un relevé, une
 *  écriture de dette au milieu d'un journal de paie.
 * =============================================================================
 */

import os from "node:os";
import path from "node:path";
import { mkdir, rm } from "node:fs/promises";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  sourceFacturation,
  sourcePaie,
  typeConnecteurFacturation,
  typeConnecteurPaie,
  type Periode,
  type ResultatLecture,
} from "@/lib/finance/source";
import { sourcePaieFichier } from "@/lib/finance/fichier-paie";
import { sourceFacturationFichier } from "@/lib/finance/fichier-facturation";
import {
  lireCentiemes,
  lireMois,
  lireMontantCentimes,
  lireSiren,
  lireTauxCentiemes,
  moisDe,
  sirenDuNumeroTva,
} from "@/lib/finance/valeurs";

const DOSSIER = path.join(os.tmpdir(), "vectio-crm-tests-finance");

beforeAll(async () => {
  await mkdir(DOSSIER, { recursive: true });
});

afterAll(async () => {
  await rm(DOSSIER, { recursive: true, force: true });
});

/** Écrit un vrai classeur Excel, comme un export déposé. */
async function fichierDeTest(
  nom: string,
  enTetes: string[],
  lignes: (string | number)[][],
): Promise<string> {
  const classeur = new ExcelJS.Workbook();
  const feuille = classeur.addWorksheet("Export");
  feuille.addRow(enTetes);
  for (const ligne of lignes) feuille.addRow(ligne);

  const chemin = path.join(DOSSIER, nom);
  await classeur.xlsx.writeFile(chemin);
  return chemin;
}

/** Déplie une lecture réussie, ou fait échouer le test en disant pourquoi. */
function attendreLecture<T>(resultat: ResultatLecture<T>) {
  if (!resultat.succes) {
    throw new Error(`Lecture refusée : ${resultat.message}`);
  }
  return resultat;
}

function attendreRefus<T>(resultat: ResultatLecture<T>): string {
  if (resultat.succes) {
    throw new Error("La lecture aurait dû être refusée.");
  }
  return resultat.message;
}

/** Une période large : les tests ne portent pas sur le filtrage de dates. */
const TOUTE_LA_PERIODE: Periode = {
  du: new Date(Date.UTC(2000, 0, 1)),
  au: new Date(Date.UTC(2099, 11, 31)),
};

/** Isole une variable d'environnement le temps d'un test. */
async function avec(variables: Record<string, string | undefined>, corps: () => Promise<void>) {
  const anciennes = Object.fromEntries(
    Object.keys(variables).map((cle) => [cle, process.env[cle]]),
  );

  for (const [cle, valeur] of Object.entries(variables)) {
    if (valeur === undefined) delete process.env[cle];
    else process.env[cle] = valeur;
  }

  try {
    await corps();
  } finally {
    for (const [cle, valeur] of Object.entries(anciennes)) {
      if (valeur === undefined) delete process.env[cle];
      else process.env[cle] = valeur;
    }
  }
}

// -----------------------------------------------------------------------------

describe("lecture des montants et des quantités", () => {
  it("lit un montant quelle que soit la convention d'écriture", () => {
    // Le piège réel : « 1,200.50 » et « 1 200,50 » doivent donner le même
    // montant. Une lecture naïve rendrait 1,2 pour le premier — un chiffre
    // d'affaires divisé par mille, sans que rien ne proteste.
    expect(lireMontantCentimes("1 200,50 €")).toBe(120050);
    expect(lireMontantCentimes("1,200.50")).toBe(120050);
    expect(lireMontantCentimes("1.200,50")).toBe(120050);
    expect(lireMontantCentimes("1200.50")).toBe(120050);
    expect(lireMontantCentimes("650")).toBe(65000);
  });

  it("lit trois chiffres après un séparateur comme des milliers", () => {
    // Dans un export comptable, « 1,200 » est mille deux cents, jamais 1,2 :
    // personne n'écrit des millièmes d'euro.
    expect(lireMontantCentimes("1,200")).toBe(120000);
    expect(lireMontantCentimes("1 200")).toBe(120000);
  });

  it("garde les centimes, là où le noyau d'import arrondirait", () => {
    // C'est la raison d'être de ces fonctions : `lireNombre` finit par un
    // Math.round, et la somme des lignes ne retomberait plus sur le total.
    expect(lireMontantCentimes("1 200,49")).toBe(120049);
    expect(lireMontantCentimes("0,01")).toBe(1);
  });

  it("accepte le suffixe k, le signe et les espaces insécables", () => {
    expect(lireMontantCentimes("55k")).toBe(5_500_000);
    expect(lireMontantCentimes("-12,34")).toBe(-1234);
    expect(lireMontantCentimes("1 200,50 €")).toBe(120050);
  });

  it("rend null plutôt qu'un chiffre inventé", () => {
    // « 12,3,4 » était lu 123,40 avant que ce test n'existe : retirer les
    // séparateurs recolle les chiffres et produit toujours quelque chose de
    // plausible — le pire des comportements, puisqu'on ne s'en aperçoit
    // jamais. Un groupe de milliers fait exactement trois chiffres.
    expect(lireMontantCentimes("12,3,4")).toBeNull();
    expect(lireMontantCentimes("1,2345")).toBeNull();
    expect(lireMontantCentimes("1 200,")).toBeNull();
    expect(lireMontantCentimes("")).toBeNull();
    expect(lireMontantCentimes("abc")).toBeNull();
    expect(lireMontantCentimes(null)).toBeNull();
  });

  it("accepte un vrai groupement de milliers, aussi long qu'il soit", () => {
    expect(lireMontantCentimes("1.200.000,50")).toBe(120_000_050);
    expect(lireMontantCentimes("1 200 000")).toBe(120_000_000);
  });

  it("lit une quantité en centièmes et un taux en centièmes de point", () => {
    expect(lireCentiemes("20,5")).toBe(2050);
    expect(lireCentiemes("21")).toBe(2100);
    expect(lireTauxCentiemes("20 %")).toBe(2000);
    expect(lireTauxCentiemes("2,1")).toBe(210);
  });
});

describe("lecture d'un mois", () => {
  it("reconnaît les écritures qu'un export emploie", () => {
    expect(lireMois("2026-09")).toBe("2026-09");
    expect(lireMois("202609")).toBe("2026-09");
    expect(lireMois("09/2026")).toBe("2026-09");
    expect(lireMois("9-2026")).toBe("2026-09");
    expect(lireMois("2026-09-15")).toBe("2026-09");
    expect(lireMois("15/09/2026")).toBe("2026-09");
  });

  it("refuse un mois impossible plutôt que de le ramener dans l'année", () => {
    expect(lireMois("13/2026")).toBeNull();
    expect(lireMois("2026-13")).toBeNull();
    expect(lireMois("septembre")).toBeNull();
  });

  it("donne le mois d'une date en heure locale", () => {
    // Le fuseau des tests est Europe/Paris : le 1er septembre à minuit local
    // est le 31 août à 22 h UTC. Passer par toISOString rendrait « 2026-08 ».
    expect(moisDe(new Date(2026, 8, 1))).toBe("2026-09");
    expect(moisDe(new Date(2026, 11, 31))).toBe("2026-12");
  });
});

describe("le SIREN caché dans un numéro de TVA", () => {
  it("l'extrait d'un numéro français", () => {
    expect(sirenDuNumeroTva("FR40303265045")).toBe("303265045");
    expect(sirenDuNumeroTva("fr 40 303 265 045")).toBe("303265045");
  });

  it("n'en extrait aucun d'un numéro étranger", () => {
    // Prendre neuf chiffres au hasard dans un numéro belge fabriquerait une
    // clé de rapprochement fausse, qui rattacherait des factures au mauvais
    // client sans que rien ne proteste.
    expect(sirenDuNumeroTva("BE0123456789")).toBeNull();
    expect(sirenDuNumeroTva("DE123456789")).toBeNull();
    expect(sirenDuNumeroTva(null)).toBeNull();
  });

  it("lit un SIREN écrit tel quel", () => {
    expect(lireSiren("303 265 045")).toBe("303265045");
    expect(lireSiren("3032650")).toBeNull();
  });
});

describe("la fabrique : le défaut est « aucune »", () => {
  it("refuse tant que rien n'est configuré, en disant quoi renseigner", async () => {
    await avec({ FINANCE_PAIE: undefined, FINANCE_FACTURATION: undefined }, async () => {
      expect(typeConnecteurPaie()).toBe("aucun");
      expect(typeConnecteurFacturation()).toBe("aucun");

      const paie = await sourcePaie();
      expect(paie.outil).toBeNull();
      expect(attendreRefus(await paie.lireCra("2026-09"))).toContain("FINANCE_PAIE");
      expect(attendreRefus(await paie.lireCouts("2026-09"))).toContain("FINANCE_PAIE");

      const facturation = await sourceFacturation();
      expect(attendreRefus(await facturation.lireFactures(TOUTE_LA_PERIODE))).toContain(
        "FINANCE_FACTURATION",
      );
      expect(attendreRefus(await facturation.lireTiers())).toContain("FINANCE_FACTURATION");
      expect(attendreRefus(await facturation.lirePaiements(TOUTE_LA_PERIODE))).toContain(
        "FINANCE_FACTURATION",
      );
    });
  });

  it("une faute de frappe ne vaut pas une autorisation", async () => {
    // « quonto » ne doit ni ouvrir un connecteur au hasard, ni passer
    // inaperçu : on retombe sur le refus, dont le message nomme les valeurs
    // acceptées.
    await avec({ FINANCE_FACTURATION: "quonto" }, async () => {
      expect(typeConnecteurFacturation()).toBe("aucun");
      const refus = attendreRefus(await (await sourceFacturation()).lireFactures(TOUTE_LA_PERIODE));
      expect(refus).toContain("qonto");
    });
  });

  it("un connecteur « fichier » sans fichier dit qu'il attend un export", async () => {
    await avec({ FINANCE_PAIE: "fichier" }, async () => {
      expect(typeConnecteurPaie()).toBe("fichier");
      const message = attendreRefus(await (await sourcePaie()).lireCra("2026-09"));
      expect(message).toContain("Aucun export n'a été déposé");
    });
  });

  it("le connecteur Payfit sans sa clé dit « non configuré »", async () => {
    await avec({ FINANCE_PAIE: "payfit", PAYFIT_CLE_API: "", PAYFIT_ID_ENTREPRISE: "" }, async () => {
      const message = attendreRefus(await (await sourcePaie()).lireCra("2026-09"));
      expect(message).toContain("Payfit n'est pas configuré");
    });
  });

  it("un export déposé l'emporte sur la variable d'environnement", async () => {
    // Quelqu'un qui vient de déposer un journal de paie veut que CE fichier
    // soit lu, pas que le CRM aille interroger une API.
    const chemin = await fichierDeTest(
      "priorite.xlsx",
      ["Salarié", "Mois", "Jours travaillés"],
      [["Nathan Perrin", "2026-09", "20"]],
    );

    await avec({ FINANCE_PAIE: undefined }, async () => {
      const paie = await sourcePaie({ outil: "PAYFIT", chemin });
      expect(paie.outil).toBe("PAYFIT");
      expect(attendreLecture(await paie.lireCra("2026-09")).lignes).toHaveLength(1);
    });
  });
});

describe("connecteur fichier — les comptes rendus d'activité", () => {
  const EN_TETES = ["Salarié", "ContractId", "Mois", "Jours travaillés", "Jours payés", "Unité"];

  it("lit un CRA, et les jours payés font foi", async () => {
    const chemin = await fichierDeTest("cra.xlsx", EN_TETES, [
      ["Nathan Perrin", "c-001", "09/2026", "20", "20,5", "jours"],
      ["Awa Diop", "c-002", "09/2026", "18", "", "jours"],
      // Un autre mois : ce n'est pas une erreur, ce n'est juste pas ce mois-ci.
      ["Nathan Perrin", "c-001", "08/2026", "21", "21", "jours"],
    ]);

    const { lignes, ecartees } = attendreLecture(
      await sourcePaieFichier({ outil: "PAYFIT", chemin }).lireCra("2026-09"),
    );

    expect(ecartees).toEqual([]);
    expect(lignes).toHaveLength(2);

    const nathan = lignes.find((ligne) => ligne.salarieExterneId === "c-001")!;
    // Jours payés présents : ce sont eux, et le CRA est validé.
    expect(nathan.quantiteCentiemes).toBe(2050);
    expect(nathan.statut).toBe("VALIDE");
    expect(nathan.unite).toBe("JOURS");
    expect(nathan.mois).toBe("2026-09");

    const awa = lignes.find((ligne) => ligne.salarieExterneId === "c-002")!;
    // Pas encore passé en paie : il peut encore changer.
    expect(awa.quantiteCentiemes).toBe(1800);
    expect(awa.statut).toBe("SAISI");
  });

  it("produit une clé stable, donc idempotente d'un export à l'autre", async () => {
    const premier = await fichierDeTest("cra-1.xlsx", EN_TETES, [
      ["Nathan Perrin", "c-001", "09/2026", "20", "20,5", "jours"],
    ]);
    // Le même mois réexporté la semaine suivante, colonnes dans un autre
    // ordre et dates écrites autrement : la clé ne doit pas bouger.
    const second = await fichierDeTest(
      "cra-2.xlsx",
      ["Mois", "ContractId", "Salarié", "Jours payés"],
      [["2026-09", "c-001", "Nathan Perrin", "20,5"]],
    );

    const [a, b] = await Promise.all([
      sourcePaieFichier({ outil: "PAYFIT", chemin: premier }).lireCra("2026-09"),
      sourcePaieFichier({ outil: "PAYFIT", chemin: second }).lireCra("2026-09"),
    ]);

    expect(attendreLecture(a).lignes[0].sourceExterneId).toBe(
      attendreLecture(b).lignes[0].sourceExterneId,
    );
    expect(attendreLecture(a).lignes[0].sourceExterneId).toBe("PAYFIT:cra:c-001:2026-09");
  });

  it("garde un temps en heures tel quel, sans inventer de conversion", async () => {
    const chemin = await fichierDeTest("cra-heures.xlsx", EN_TETES, [
      ["Yanis Dubreuil", "c-003", "09/2026", "147,5", "", "heures"],
    ]);

    const { lignes } = attendreLecture(
      await sourcePaieFichier({ outil: "PAYFIT", chemin }).lireCra("2026-09"),
    );

    expect(lignes[0].unite).toBe("HEURES");
    expect(lignes[0].quantiteCentiemes).toBe(14750);
  });

  it("écarte une ligne sans temps lisible, en la nommant", async () => {
    const chemin = await fichierDeTest("cra-trou.xlsx", EN_TETES, [
      ["Nathan Perrin", "c-001", "09/2026", "", "", "jours"],
    ]);

    const { lignes, ecartees } = attendreLecture(
      await sourcePaieFichier({ outil: "PAYFIT", chemin }).lireCra("2026-09"),
    );

    expect(lignes).toEqual([]);
    expect(ecartees).toHaveLength(1);
    expect(ecartees[0].repere).toBe("ligne 2");
    expect(ecartees[0].motif).toContain("Nathan Perrin");
  });

  it("refuse un mois absent du fichier, en disant lesquels il contient", async () => {
    // Rendre « zéro ligne » laisserait croire que personne n'a travaillé.
    const chemin = await fichierDeTest("cra-aout.xlsx", EN_TETES, [
      ["Nathan Perrin", "c-001", "08/2026", "21", "21", "jours"],
    ]);

    const message = attendreRefus(
      await sourcePaieFichier({ outil: "PAYFIT", chemin }).lireCra("2026-10"),
    );

    expect(message).toContain("2026-08");
    expect(message).toContain("2026-10");
  });
});

describe("connecteur fichier — les coûts", () => {
  it("lit un rapport par salarié", async () => {
    const chemin = await fichierDeTest(
      "couts.xlsx",
      ["Salarié", "Mois", "Coût employeur"],
      [
        ["Nathan Perrin", "09/2026", "7 412,38"],
        ["Awa Diop", "09/2026", "6 100,00"],
      ],
    );

    const { lignes } = attendreLecture(
      await sourcePaieFichier({ outil: "PAYFIT", chemin }).lireCouts("2026-09"),
    );

    expect(lignes).toHaveLength(2);
    expect(lignes[0].coutCentimes).toBe(741238);
    expect(lignes[0].sourceExterneId).toBe("PAYFIT:cout:nathan perrin:2026-09");
  });

  it("reconstitue le coût depuis un journal de paie, débits de la classe 64", async () => {
    const chemin = await fichierDeTest(
      "journal.xlsx",
      ["Salarié", "Mois", "Compte", "Libellé du compte", "Débit", "Crédit"],
      [
        ["Nathan Perrin", "09/2026", "641100", "Salaires, appointements", "4 500,00", "0"],
        ["Nathan Perrin", "09/2026", "645100", "Charges de sécurité sociale", "1 912,38", "0"],
        ["Nathan Perrin", "09/2026", "641200", "Primes et gratifications", "1 000,00", "0"],
        // Une DETTE, pas une charge : la compter paierait deux fois.
        ["Nathan Perrin", "09/2026", "421000", "Personnel - rémunérations dues", "0", "5 300,00"],
        ["Awa Diop", "09/2026", "641100", "Salaires, appointements", "6 100,00", "0"],
      ],
    );

    const { lignes, ecartees } = attendreLecture(
      await sourcePaieFichier({ outil: "PAYFIT", chemin }).lireCouts("2026-09"),
    );

    expect(ecartees).toEqual([]);
    expect(lignes).toHaveLength(2);

    const nathan = lignes.find((ligne) => ligne.salarieExterneNom === "Nathan Perrin")!;
    // 4 500 + 1 912,38 + 1 000, et pas un centime du compte 421.
    expect(nathan.coutCentimes).toBe(741238);

    const awa = lignes.find((ligne) => ligne.salarieExterneNom === "Awa Diop")!;
    expect(awa.coutCentimes).toBe(610000);
  });

  it("dit que les comptes ne correspondent pas, plutôt que de rendre zéro", async () => {
    const chemin = await fichierDeTest(
      "journal-autre-plan.xlsx",
      ["Salarié", "Mois", "Compte", "Débit", "Crédit"],
      [["Nathan Perrin", "09/2026", "710000", "4 500,00", "0"]],
    );

    const message = attendreRefus(
      await sourcePaieFichier({ outil: "PAYFIT", chemin }).lireCouts("2026-09"),
    );

    expect(message).toContain("charges de personnel");
    expect(message).toContain("FINANCE_COMPTES_CHARGES");
  });

  it("suit le plan comptable configuré", async () => {
    const chemin = await fichierDeTest(
      "journal-configure.xlsx",
      ["Salarié", "Mois", "Compte", "Débit", "Crédit"],
      [["Nathan Perrin", "09/2026", "710000", "4 500,00", "0"]],
    );

    await avec({ FINANCE_COMPTES_CHARGES: "71" }, async () => {
      const { lignes } = attendreLecture(
        await sourcePaieFichier({ outil: "PAYFIT", chemin }).lireCouts("2026-09"),
      );
      expect(lignes[0].coutCentimes).toBe(450000);
    });
  });
});

describe("connecteur fichier — les factures", () => {
  const EN_TETES = [
    "Numéro de facture",
    "Client",
    "Date d'émission",
    "Échéance",
    "Statut",
    "Intitulé",
    "Quantité",
    "Prix unitaire",
    "Bon de commande",
  ];

  it("regroupe les lignes d'une même facture au lieu de la tripler", async () => {
    // L'erreur la plus coûteuse qu'un connecteur de ce genre puisse commettre.
    const chemin = await fichierDeTest("factures.xlsx", EN_TETES, [
      ["F-2026-114", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Prestation Data Engineer", "20,5", "620", "MIS-0042"],
      ["F-2026-114", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Frais de déplacement", "1", "180", "MIS-0042"],
      ["F-2026-114", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Astreinte", "2", "150", "MIS-0042"],
    ]);

    const { lignes, ecartees } = attendreLecture(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lireFactures(TOUTE_LA_PERIODE),
    );

    expect(ecartees).toEqual([]);
    expect(lignes).toHaveLength(1);

    const facture = lignes[0];
    expect(facture.postes).toHaveLength(3);
    // 20,5 × 620 = 12 710 €, + 180 + 300 = 13 190 €.
    expect(facture.montantHtCentimes).toBe(1_319_000);
    expect(facture.reference).toBe("MIS-0042");
    expect(facture.sourceExterneId).toBe("QONTO:facture:F-2026-114");
  });

  it("ne confond pas « unpaid » et « paid »", async () => {
    // Le piège de la correspondance en sous-chaîne : « unpaid » contient
    // « paid ». Lu à l'envers, du CA facturé deviendrait du CA encaissé.
    const chemin = await fichierDeTest("statuts.xlsx", EN_TETES, [
      ["F-1", "Client A", "2026-10-01", "2026-10-31", "unpaid", "Prestation", "1", "500", ""],
      ["F-2", "Client B", "2026-10-02", "2026-11-01", "paid", "Prestation", "1", "500", ""],
      ["F-3", "Client C", "2026-10-03", "2026-11-02", "draft", "Prestation", "1", "500", ""],
      ["F-4", "Client D", "2026-10-04", "2026-11-03", "canceled", "Prestation", "1", "500", ""],
    ]);

    const { lignes } = attendreLecture(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lireFactures(TOUTE_LA_PERIODE),
    );

    expect(lignes.map((facture) => facture.statut)).toEqual([
      "A_PAYER",
      "PAYEE",
      "BROUILLON",
      "ANNULEE",
    ]);
  });

  it("préfère le montant écrit dans le fichier à la somme des lignes", async () => {
    // Un montant facturé est ce que le fournisseur a émis ; une somme de
    // lignes est une reconstitution. Un écart entre les deux est d'ailleurs
    // un contrôle à part entière (étape 6).
    const chemin = await fichierDeTest(
      "montants.xlsx",
      ["Numéro de facture", "Client", "Date d'émission", "Montant HT", "Montant TTC", "Intitulé", "Quantité", "Prix unitaire"],
      [["F-200", "Nova Retail", "2026-10-01", "12 710,00", "15 252,00", "Prestation", "20,5", "600"]],
    );

    const { lignes } = attendreLecture(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lireFactures(TOUTE_LA_PERIODE),
    );

    // 20,5 × 600 ferait 12 300 € : c'est bien le montant déclaré qui gagne.
    expect(lignes[0].montantHtCentimes).toBe(1_271_000);
    expect(lignes[0].montantTtcCentimes).toBe(1_525_200);
    // La TVA se déduit de l'écart, faute de colonne.
    expect(lignes[0].montantTvaCentimes).toBe(254_200);
  });

  it("donne le même HT que la facture soit détaillée ou résumée", async () => {
    // Le test qui compte pour le lot : deux écritures de la MÊME facture
    // doivent donner le même chiffre. C'est la promesse que remplacer un
    // connecteur par un autre ne change aucun total.
    const detaillee = await fichierDeTest("meme-1.xlsx", EN_TETES, [
      ["F-300", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Prestation", "20,5", "620", ""],
      ["F-300", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Astreinte", "2", "150", ""],
    ]);
    const resumee = await fichierDeTest(
      "meme-2.xlsx",
      ["Numéro de facture", "Client", "Date d'émission", "Statut", "Montant HT"],
      [["F-300", "Méridien Tech", "2026-10-01", "unpaid", "13 010,00"]],
    );

    const [a, b] = await Promise.all([
      sourceFacturationFichier({ outil: "QONTO", chemin: detaillee }).lireFactures(TOUTE_LA_PERIODE),
      sourceFacturationFichier({ outil: "QONTO", chemin: resumee }).lireFactures(TOUTE_LA_PERIODE),
    ]);

    const premiere = attendreLecture(a).lignes[0];
    const seconde = attendreLecture(b).lignes[0];

    expect(premiere.montantHtCentimes).toBe(seconde.montantHtCentimes);
    expect(premiere.sourceExterneId).toBe(seconde.sourceExterneId);
  });

  it("complète le montant réglé d'une facture payée sans montant", async () => {
    // Qonto prévient que `amount_paid` vaut 0 sur une facture marquée payée à
    // la main : s'en tenir au champ ferait apparaître un encours sur une
    // facture réglée.
    const chemin = await fichierDeTest(
      "payee.xlsx",
      ["Numéro de facture", "Client", "Date d'émission", "Date de paiement", "Montant TTC"],
      [["F-400", "Nova Retail", "2026-09-01", "2026-09-28", "6 000,00"]],
    );

    const { lignes } = attendreLecture(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lireFactures(TOUTE_LA_PERIODE),
    );

    expect(lignes[0].statut).toBe("PAYEE");
    expect(lignes[0].montantPayeCentimes).toBe(600_000);
  });

  it("écarte une facture sans identifiant, et une facture sans montant", async () => {
    const chemin = await fichierDeTest(
      "factures-bancales.xlsx",
      ["Numéro de facture", "Client", "Date d'émission", "Montant HT"],
      [
        ["", "Client sans numéro", "2026-10-01", "500,00"],
        ["F-500", "Client sans montant", "2026-10-02", ""],
      ],
    );

    const { lignes, ecartees } = attendreLecture(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lireFactures(TOUTE_LA_PERIODE),
    );

    expect(lignes).toEqual([]);
    expect(ecartees).toHaveLength(2);
    expect(ecartees[0].motif).toContain("Ni identifiant ni numéro");
    expect(ecartees[1].motif).toContain("Aucun montant lisible");
  });

  it("ne garde que les factures de la période demandée", async () => {
    const chemin = await fichierDeTest(
      "periode.xlsx",
      ["Numéro de facture", "Client", "Date d'émission", "Montant HT"],
      [
        ["F-600", "Client A", "2026-09-30", "100,00"],
        ["F-601", "Client B", "2026-10-15", "200,00"],
        ["F-602", "Client C", "2026-11-02", "300,00"],
      ],
    );

    const { lignes } = attendreLecture(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lireFactures({
        du: new Date(Date.UTC(2026, 9, 1)),
        au: new Date(Date.UTC(2026, 9, 31)),
      }),
    );

    expect(lignes.map((facture) => facture.numero)).toEqual(["F-601"]);
  });
});

describe("connecteur fichier — les clients et les encaissements", () => {
  it("lit les clients et garde de quoi les rapprocher", async () => {
    const chemin = await fichierDeTest(
      "clients.xlsx",
      ["Identifiant du client", "Nom", "Email", "Numéro de TVA", "Ville", "Pays"],
      [["cli-1", "Méridien Tech", "compta@meridien.test", "FR40303265045", "Issy-les-Moulineaux", "FR"]],
    );

    const { lignes } = attendreLecture(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lireTiers(),
    );

    expect(lignes[0]).toMatchObject({
      tiersExterneId: "cli-1",
      nom: "Méridien Tech",
      numeroTva: "FR40303265045",
      sourceExterneId: "QONTO:tiers:cli-1",
    });
    // C'est de ce numéro que le rapprochement tirera le SIREN.
    expect(sirenDuNumeroTva(lignes[0].numeroTva)).toBe("303265045");
  });

  it("lit les encaissements et écarte les décaissements", async () => {
    const chemin = await fichierDeTest(
      "releve.xlsx",
      ["Date d'encaissement", "Montant", "Libellé", "Numéro de facture"],
      [
        ["2026-10-20", "15 252,00", "VIR MERIDIEN TECH", "F-2026-114"],
        // Un relevé bancaire mélange les deux sens : compter une sortie en
        // recette doublerait le CA encaissé.
        ["2026-10-21", "-1 200,00", "PRLV URSSAF", ""],
        ["2026-10-22", "6 000,00", "VIR NOVA RETAIL", ""],
      ],
    );

    const { lignes, ecartees } = attendreLecture(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lirePaiements(TOUTE_LA_PERIODE),
    );

    expect(lignes).toHaveLength(2);
    expect(ecartees).toHaveLength(1);
    expect(ecartees[0].motif).toContain("décaissement");

    // Avec facture : la clé s'appuie sur elle. Sans facture : sur la date et
    // le montant, ce qui rend le réimport du même relevé idempotent.
    expect(lignes[0].sourceExterneId).toBe("QONTO:paiement:F-2026-114");
    expect(lignes[1].sourceExterneId).toBe("QONTO:paiement:2026-10-22:600000");
  });

  it("refuse un fichier qui n'est pas un relevé", async () => {
    const chemin = await fichierDeTest(
      "pas-un-releve.xlsx",
      ["Prénom", "Nom", "Entreprise"],
      [["Léa", "Fontaine", "Nova Retail"]],
    );

    const message = attendreRefus(
      await sourceFacturationFichier({ outil: "QONTO", chemin }).lirePaiements(TOUTE_LA_PERIODE),
    );

    expect(message).toContain("Aucune colonne de montant");
  });
});
