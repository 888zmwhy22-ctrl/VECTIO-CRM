/**
 * =============================================================================
 *  Colonnes reconnues dans un export financier
 * =============================================================================
 *  Même problème et même solution que `src/lib/import/champs-importables.ts` :
 *  Payfit, Qonto, Pennylane et un tableau tenu à la main ne nomment jamais
 *  leurs colonnes de la même façon. Chaque champ déclare donc ses synonymes,
 *  et `proposerCorrespondance` — celle de l'import de contacts, réutilisée
 *  telle quelle — propose la correspondance.
 *
 *  POURQUOI RÉUTILISER LE TYPE `ChampImportable` plutôt qu'en inventer un
 *  second : la détection automatique est la partie la plus difficile et la
 *  mieux éprouvée du moteur d'import (le piège « Company Linkedin Url » contre
 *  « Linkedin Url » y est déjà traité). La réécrire pour les finances
 *  reviendrait à refaire les mêmes erreurs, un an plus tard, sans les tests.
 *
 *  LE PRÉFIXE « poste. » DÉSIGNE UNE LIGNE DE FACTURE, et non la facture —
 *  comme « compte. » désigne l'entreprise et non la personne dans l'import de
 *  contacts. Un export de factures a une ligne par PRESTATION : plusieurs
 *  lignes du fichier décrivent la même facture, et le connecteur les regroupe.
 * =============================================================================
 */

import type { ChampImportable } from "@/lib/import/champs-importables";

// -----------------------------------------------------------------------------
//  Paie — les comptes rendus d'activité
// -----------------------------------------------------------------------------

/**
 * DEUX COLONNES DE TEMPS, ET C'EST LA RÉALITÉ DE PAYFIT. Son endpoint rend
 * `effectiveWorkedTime` et `payedWorkedTime` côte à côte : le temps déclaré et
 * le temps passé en paie. Ils diffèrent le temps qu'un mois soit clôturé, et
 * c'est précisément cette différence qui dit si le CRA fait foi pour facturer.
 * Un export qui ne porte qu'une colonne tombe en « saisi », le statut le moins
 * engageant.
 */
export const COLONNES_CRA: ChampImportable[] = [
  {
    cle: "salarieExterneId",
    libelle: "Identifiant du contrat",
    groupe: "Salarié",
    aide: "Le `contractId` de Payfit, ou le matricule. Il sert de clé : deux homonymes ne doivent pas se confondre.",
    alias: [
      "contractid",
      "contract id",
      "identifiant du contrat",
      "id contrat",
      "contrat",
      "matricule",
      "identifiant salarie",
      "identifiant salarié",
    ],
  },
  {
    cle: "salarieExterneNom",
    libelle: "Nom du salarié",
    groupe: "Salarié",
    requis: true,
    aide: "C'est par ce nom que le rapprochement avec un consultant du CRM commence.",
    alias: [
      "salarie",
      "salarié",
      "nom du salarie",
      "nom du salarié",
      "nom complet",
      "collaborateur",
      "employee",
      "employee full name",
      "employeefullname",
    ],
  },
  {
    cle: "mois",
    libelle: "Mois",
    groupe: "Période",
    requis: true,
    aide: "« 2026-09 », « 09/2026 » ou « 202609 ». Sans mois, un CRA n'est pas identifiable.",
    alias: ["mois", "periode", "période", "periode de paie", "month", "pay period"],
  },
  {
    cle: "joursTravailles",
    libelle: "Jours travaillés (déclarés)",
    groupe: "Temps",
    alias: [
      "jours travailles",
      "jours travaillés",
      "jours",
      "nombre de jours",
      "temps travaille",
      "temps travaillé",
      "effectiveworkedtime",
      "effective worked time",
      "worked time",
    ],
  },
  {
    cle: "joursPayes",
    libelle: "Jours payés (passés en paie)",
    groupe: "Temps",
    aide: "Renseignée, elle fait foi et le CRA est « validé » : c'est sur elle qu'on facture.",
    alias: ["jours payes", "jours payés", "payedworkedtime", "payed worked time", "paid worked time"],
  },
  {
    cle: "unite",
    libelle: "Unité",
    groupe: "Temps",
    aide: "« jours » ou « heures ». Un temps en heures est remonté tel quel : la conversion en jours n'est pas une décision de connecteur.",
    alias: ["unite", "unité", "unit", "worktimeunit", "work time unit"],
  },
  {
    cle: "statut",
    libelle: "Statut du CRA",
    groupe: "Temps",
    alias: ["statut", "statut du cra", "status", "etat", "état"],
  },
];

// -----------------------------------------------------------------------------
//  Paie — les coûts
// -----------------------------------------------------------------------------

/**
 * DEUX FORMES D'EXPORT, parce que les deux existent pour de vrai.
 *
 *   · un rapport PAR SALARIÉ : une ligne, une colonne « coût employeur » ;
 *   · le JOURNAL DE PAIE : une ligne par écriture comptable, avec un numéro de
 *     compte, un débit et un crédit — c'est ce que rend `accounting-v2` de
 *     Payfit, et ce que produit l'export comptable de son interface.
 *
 * Le connecteur reconnaît les deux (voir `fichier-paie.ts`). Déclarer les
 * colonnes des deux formes ici permet à la détection automatique de dire
 * laquelle elle a sous les yeux, au lieu de demander à l'utilisateur de
 * remettre son fichier en forme.
 */
export const COLONNES_COUTS: ChampImportable[] = [
  COLONNES_CRA[0],
  COLONNES_CRA[1],
  COLONNES_CRA[2],
  {
    cle: "coutEmployeur",
    libelle: "Coût employeur du mois",
    groupe: "Coût",
    aide: "Tout compris : brut, charges patronales, avantages. C'est ce chiffre qui fait la marge réelle.",
    alias: [
      "cout employeur",
      "coût employeur",
      "cout total employeur",
      "coût total employeur",
      "cout total",
      "coût total",
      "masse salariale",
      "employer cost",
      "total employeur",
    ],
  },
  {
    cle: "compte",
    libelle: "Numéro de compte comptable",
    groupe: "Journal de paie",
    aide: "Sa présence signale un journal de paie : le coût est alors reconstitué par agrégation des comptes de charges de personnel.",
    alias: ["compte", "numero de compte", "numéro de compte", "accountid", "account id", "account number"],
  },
  {
    cle: "libelleCompte",
    libelle: "Libellé du compte",
    groupe: "Journal de paie",
    alias: ["libelle du compte", "libellé du compte", "accountname", "account name", "intitule du compte"],
  },
  {
    cle: "debit",
    libelle: "Débit",
    groupe: "Journal de paie",
    alias: ["debit", "débit"],
  },
  {
    cle: "credit",
    libelle: "Crédit",
    groupe: "Journal de paie",
    alias: ["credit", "crédit"],
  },
];

/**
 * Classe de comptes dont le débit constitue le coût du personnel.
 *
 * LA CLASSE 64 DU PLAN COMPTABLE GÉNÉRAL, « charges de personnel » : 641
 * rémunérations, 645 charges de sécurité sociale et de prévoyance, 647 autres
 * charges sociales. Additionner les débits de cette classe par salarié et par
 * mois donne le coût employeur — c'est exactement ce que le journal de paie
 * sert à produire.
 *
 * POURQUOI LE DÉBIT ET NON LE SOLDE : une charge se constate au débit. Les
 * crédits de ces mêmes écritures sont les dettes envers l'organisme ou le
 * salarié (comptes 42 et 43), qui ne sont pas des charges — les compter
 * reviendrait à payer deux fois.
 *
 * Surchargeable par `FINANCE_COMPTES_CHARGES` : un plan comptable peut
 * différer, et le jour où il diffère on change une variable, pas ce fichier.
 */
export const COMPTES_CHARGES_PERSONNEL_PAR_DEFAUT: readonly string[] = ["64"];

export function comptesChargesPersonnel(): readonly string[] {
  const configure = process.env.FINANCE_COMPTES_CHARGES?.split(",")
    .map((prefixe) => prefixe.trim())
    .filter((prefixe) => /^\d+$/.test(prefixe));

  return configure && configure.length > 0 ? configure : COMPTES_CHARGES_PERSONNEL_PAR_DEFAUT;
}

/** Vrai si ce numéro de compte est une charge de personnel. */
export function estChargeDePersonnel(numeroCompte: string | null): boolean {
  if (!numeroCompte) return false;
  const compact = numeroCompte.replace(/\s/g, "");
  return comptesChargesPersonnel().some((prefixe) => compact.startsWith(prefixe));
}

// -----------------------------------------------------------------------------
//  Facturation — les clients
// -----------------------------------------------------------------------------

export const COLONNES_TIERS: ChampImportable[] = [
  {
    cle: "tiersExterneId",
    libelle: "Identifiant du client",
    groupe: "Client",
    alias: ["id", "identifiant", "identifiant du client", "client id", "id client", "customer id"],
  },
  {
    cle: "nom",
    libelle: "Nom du client",
    groupe: "Client",
    requis: true,
    alias: ["nom", "client", "nom du client", "raison sociale", "customer", "customer name", "client name"],
  },
  {
    cle: "email",
    libelle: "Email",
    groupe: "Client",
    alias: ["email", "e-mail", "email du client", "contact email"],
  },
  {
    cle: "numeroTva",
    libelle: "Numéro de TVA",
    groupe: "Client",
    aide: "Pour la France, il contient le SIREN : c'est la seule clé de rapprochement fiable que Qonto fournisse.",
    alias: ["numero de tva", "numéro de tva", "tva intracommunautaire", "vatnumber", "vat number", "n tva"],
  },
  {
    cle: "identifiantFiscal",
    libelle: "SIREN ou identifiant fiscal",
    groupe: "Client",
    alias: [
      "siren",
      "siret",
      "identifiant fiscal",
      "taxidentificationnumber",
      "tax identification number",
      "numero d identification fiscale",
    ],
  },
  { cle: "ville", libelle: "Ville", groupe: "Client", alias: ["ville", "city"] },
  {
    cle: "codePays",
    libelle: "Pays",
    groupe: "Client",
    alias: ["pays", "country", "countrycode", "country code"],
  },
];

// -----------------------------------------------------------------------------
//  Facturation — les factures et leurs lignes
// -----------------------------------------------------------------------------

export const COLONNES_FACTURES: ChampImportable[] = [
  {
    cle: "factureExterneId",
    libelle: "Identifiant de la facture",
    groupe: "Facture",
    aide: "À défaut, le numéro sert de clé. Sans l'un ni l'autre, la ligne est écartée : une facture sans identifiant se dédoublerait à chaque import.",
    alias: ["id", "identifiant", "identifiant de la facture", "invoice id", "id facture"],
  },
  {
    cle: "numero",
    libelle: "Numéro de facture",
    groupe: "Facture",
    alias: ["numero", "numéro", "numero de facture", "numéro de facture", "facture", "invoice number", "number"],
  },
  {
    cle: "tiersExterneId",
    libelle: "Identifiant du client",
    groupe: "Facture",
    alias: ["client id", "id client", "identifiant du client", "customer id"],
  },
  {
    cle: "tiersExterneNom",
    libelle: "Client",
    groupe: "Facture",
    requis: true,
    alias: ["client", "nom du client", "raison sociale", "customer", "client name", "tiers"],
  },
  {
    cle: "tiersNumeroTva",
    libelle: "Numéro de TVA du client",
    groupe: "Facture",
    aide: "Pour la France, il contient le SIREN : c'est la clé qui permet de proposer le bon compte sans se tromper d'homonyme.",
    alias: ["numero de tva", "numéro de tva", "tva intracommunautaire", "vatnumber", "vat number"],
  },
  {
    cle: "tiersIdentifiantFiscal",
    libelle: "SIREN du client",
    groupe: "Facture",
    alias: ["siren", "siret", "identifiant fiscal", "taxidentificationnumber", "tax identification number"],
  },
  {
    cle: "tiersEmail",
    libelle: "Email du client",
    groupe: "Facture",
    alias: ["email du client", "email client", "contact email", "contactemail"],
  },
  {
    cle: "emiseLe",
    libelle: "Date d'émission",
    groupe: "Facture",
    requis: true,
    alias: ["date", "date d emission", "date d'émission", "date de facture", "issuedate", "issue date"],
  },
  {
    cle: "echeanceLe",
    libelle: "Échéance",
    groupe: "Facture",
    aide: "Sans elle, aucun retard de paiement ni DSO ne peut être calculé.",
    alias: ["echeance", "échéance", "date d echeance", "date d'échéance", "duedate", "due date"],
  },
  {
    cle: "prestationDu",
    libelle: "Début de prestation",
    groupe: "Facture",
    aide: "C'est elle qui rattache la facture au bon mois de CRA, pas la date d'émission.",
    alias: [
      "debut de prestation",
      "début de prestation",
      "periode du",
      "période du",
      "performancestartdate",
      "performance start date",
    ],
  },
  {
    cle: "prestationAu",
    libelle: "Fin de prestation",
    groupe: "Facture",
    alias: [
      "fin de prestation",
      "periode au",
      "période au",
      "performanceenddate",
      "performance end date",
    ],
  },
  {
    cle: "montantHt",
    libelle: "Montant HT",
    groupe: "Montants",
    aide: "Facultatif : à défaut, le connecteur fait la somme des lignes — c'est d'ailleurs la seule façon de l'obtenir chez Qonto.",
    alias: ["montant ht", "total ht", "ht", "amount excluding vat"],
  },
  {
    cle: "montantTva",
    libelle: "Montant de TVA",
    groupe: "Montants",
    alias: ["tva", "montant tva", "montant de tva", "vatamount", "vat amount"],
  },
  {
    cle: "montantTtc",
    libelle: "Montant TTC",
    groupe: "Montants",
    alias: ["montant ttc", "total ttc", "ttc", "total", "totalamount", "total amount"],
  },
  {
    cle: "devise",
    libelle: "Devise",
    groupe: "Montants",
    alias: ["devise", "currency"],
  },
  {
    cle: "statut",
    libelle: "Statut",
    groupe: "Règlement",
    alias: ["statut", "status", "etat", "état"],
  },
  {
    cle: "payeeLe",
    libelle: "Date de paiement",
    groupe: "Règlement",
    alias: ["date de paiement", "paye le", "payé le", "paidat", "paid at", "date de reglement", "date de règlement"],
  },
  {
    cle: "montantPaye",
    libelle: "Montant payé",
    groupe: "Règlement",
    alias: ["montant paye", "montant payé", "amountpaid", "amount paid", "regle", "réglé"],
  },
  {
    cle: "reference",
    libelle: "Référence / bon de commande",
    groupe: "Facture",
    aide: "C'est là qu'une référence de mission a une chance de se trouver : le rapprochement automatique la cherche.",
    alias: ["reference", "référence", "bon de commande", "purchaseorder", "purchase order", "po"],
  },
  {
    cle: "poste.intitule",
    libelle: "Ligne — intitulé",
    groupe: "Ligne de facture",
    alias: ["intitule", "intitulé", "libelle", "libellé", "designation", "désignation", "title", "item"],
  },
  {
    cle: "poste.description",
    libelle: "Ligne — description",
    groupe: "Ligne de facture",
    alias: ["description", "detail", "détail"],
  },
  {
    cle: "poste.quantite",
    libelle: "Ligne — quantité",
    groupe: "Ligne de facture",
    aide: "Sur une facture de prestation, c'est un nombre de jours.",
    alias: ["quantite", "quantité", "quantity", "nombre de jours", "jours", "nb jours"],
  },
  {
    cle: "poste.unite",
    libelle: "Ligne — unité",
    groupe: "Ligne de facture",
    alias: ["unite", "unité", "unit"],
  },
  {
    cle: "poste.prixUnitaire",
    libelle: "Ligne — prix unitaire",
    groupe: "Ligne de facture",
    aide: "Sur une facture de prestation, c'est le TJM vendu.",
    alias: ["prix unitaire", "unitprice", "unit price", "tjm", "prix du jour"],
  },
  {
    cle: "poste.montantHt",
    libelle: "Ligne — montant HT",
    groupe: "Ligne de facture",
    alias: ["montant ligne ht", "total ligne", "subtotal", "sous total", "sous-total"],
  },
  {
    cle: "poste.tauxTva",
    libelle: "Ligne — taux de TVA",
    groupe: "Ligne de facture",
    alias: ["taux de tva", "taux tva", "vatrate", "vat rate"],
  },
];

// -----------------------------------------------------------------------------
//  Facturation — les encaissements
// -----------------------------------------------------------------------------

export const COLONNES_PAIEMENTS: ChampImportable[] = [
  {
    cle: "factureExterneId",
    libelle: "Facture réglée",
    groupe: "Encaissement",
    aide: "Facultatif, et souvent absent : Qonto ne relie aucune transaction à une facture. Un encaissement sans facture reste visible en « non affecté ».",
    alias: [
      "facture",
      "numero de facture",
      "numéro de facture",
      "reference facture",
      "référence facture",
      "invoice",
      "invoice id",
    ],
  },
  {
    cle: "recuLe",
    libelle: "Date d'encaissement",
    groupe: "Encaissement",
    requis: true,
    alias: [
      "date",
      "date d encaissement",
      "date d'encaissement",
      "date de reglement",
      "date de règlement",
      "settledat",
      "settled at",
    ],
  },
  {
    cle: "montant",
    libelle: "Montant encaissé",
    groupe: "Encaissement",
    requis: true,
    alias: ["montant", "montant encaisse", "montant encaissé", "amount", "credit", "crédit"],
  },
  {
    cle: "libelle",
    libelle: "Libellé",
    groupe: "Encaissement",
    aide: "Souvent le seul indice du payeur, quand la facture n'est pas référencée.",
    alias: ["libelle", "libellé", "label", "intitule", "intitulé", "contrepartie", "counterparty"],
  },
];
