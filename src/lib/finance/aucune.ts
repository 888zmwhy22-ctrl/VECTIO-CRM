/**
 * =============================================================================
 *  Aucune source financière — les adaptateurs par défaut
 * =============================================================================
 *  Ceux qui servent tant que rien n'est configuré, c'est-à-dire par défaut,
 *  c'est-à-dire aujourd'hui.
 *
 *  POURQUOI UN ADAPTATEUR QUI REFUSE PLUTÔT QU'UNE ABSENCE D'ADAPTATEUR —
 *  exactement le raisonnement de `src/lib/ia/aucune.ts` : une absence se
 *  contourne par distraction. Un `if (sourceFinanciere)` oublié quelque part,
 *  et un écran affiche un chiffre d'affaires de zéro euro au lieu de dire
 *  qu'il ne sait pas. Un zéro et une absence de données se ressemblent
 *  beaucoup trop dans un tableau de bord, et c'est le genre de chiffre qu'on
 *  croit avant de le vérifier.
 *
 *  LE MESSAGE DIT QUOI FAIRE. « Fonctionnalité indisponible » n'aide
 *  personne ; « renseignez FINANCE_FACTURATION, ou déposez l'export »
 *  se règle en deux minutes. Et il distingue les deux situations, parce
 *  qu'elles n'appellent pas la même réaction : rien n'est configuré, ou le
 *  connecteur attend simplement qu'on lui dépose un fichier.
 * =============================================================================
 */

import {
  refus,
  type SourceFacturation,
  type SourcePaie,
  type TypeConnecteur,
} from "@/lib/finance/source";

/** Ce qu'il faut écrire dans la configuration, repris dans chaque message. */
const AIDE_PAIE =
  "Déposez un export du journal de paie, ou renseignez FINANCE_PAIE (« fichier » ou « payfit ») — voir docs/EXPLOITATION.md.";

const AIDE_FACTURATION =
  "Déposez un export des factures, ou renseignez FINANCE_FACTURATION (« fichier », « qonto » ou « pennylane ») — voir docs/EXPLOITATION.md.";

/**
 * Le refus, formulé selon ce qui est configuré.
 *
 * Le cas `fichier` n'est pas une erreur : c'est un connecteur en attente d'un
 * export. Le dire autrement enverrait quelqu'un vérifier une configuration
 * qui est déjà bonne.
 */
/**
 * Le refus, formulé une seule fois pour tout le projet.
 *
 * EXPORTÉ parce que le service de synchronisation a besoin du MÊME message
 * avant même de construire un adaptateur : quand rien n'est configuré, il n'y a
 * pas d'outil à nommer, donc rien à tracer, et il refuse tout de suite. Lui
 * faire appeler une méthode d'adaptateur avec un mois bidon pour en récupérer
 * la phrase serait un détour que personne ne comprendrait six mois plus tard.
 */
export function refusSourceFinanciere(
  domaine: "paie" | "facturation",
  connecteur: TypeConnecteur,
  sujet = domaine === "paie" ? "aucune donnée de paie" : "aucune donnée de facturation",
): string {
  return messageDeRefus(connecteur, sujet, domaine === "paie" ? AIDE_PAIE : AIDE_FACTURATION);
}

function messageDeRefus(connecteur: TypeConnecteur, sujet: string, aide: string): string {
  switch (connecteur) {
    case "fichier":
      // Pas une erreur de configuration : un connecteur qui attend un export.
      return `Aucun export n'a été déposé : le CRM ne connaît donc ${sujet}. ${aide}`;

    case "payfit":
      // Le connecteur du journal comptable existe (02/12/2026) ; ce qui manque,
      // c'est la clé au coffre — « non configuré », pas « en panne ».
      return `Payfit n'est pas configuré : la clé PAYFIT-CLE-API ou l'identifiant PAYFIT-ID-ENTREPRISE n'est pas au coffre, donc le CRM ne connaît ${sujet} par ce chemin. ${aide}`;

    case "qonto":
      // Lot « Connexions API » : le connecteur existe ; ce qui manque, ce sont
      // les clés au coffre — l'écran dit « non configuré », pas « en panne ».
      return `Qonto n'est pas configuré : les clés QONTO-IDENTIFIANT et QONTO-CLE-SECRETE ne sont pas au coffre, donc le CRM ne connaît ${sujet} par ce chemin. ${aide}`;

    case "pennylane":
      return `Le connecteur Pennylane est prévu mais non activé. ${aide}`;

    default:
      return `Aucune source financière n'est configurée : le CRM ne connaît ${sujet}. ${aide}`;
  }
}

/**
 * La source de paie qui refuse.
 *
 * ELLE NE REÇOIT RIEN et ne rend rien : ni mois, ni salarié. Comme
 * l'adaptateur d'IA par défaut, sa signature ignore ses arguments — ce qu'on
 * ne lit pas ne peut pas fuir par un journal d'erreur.
 */
export function sourcePaieAucune(connecteur: TypeConnecteur = "aucun"): SourcePaie {
  const craIntrouvable = messageDeRefus(connecteur, "aucun compte rendu d'activité", AIDE_PAIE);
  const coutIntrouvable = messageDeRefus(connecteur, "aucun coût consultant", AIDE_PAIE);

  return {
    outil: null,
    async lireCra() {
      return refus(craIntrouvable);
    },
    async lireCouts() {
      return refus(coutIntrouvable);
    },
  };
}

/** La source de facturation qui refuse. */
export function sourceFacturationAucune(
  connecteur: TypeConnecteur = "aucun",
): SourceFacturation {
  const tiersIntrouvables = messageDeRefus(connecteur, "aucun client facturé", AIDE_FACTURATION);
  const facturesIntrouvables = messageDeRefus(connecteur, "aucune facture", AIDE_FACTURATION);
  const paiementsIntrouvables = messageDeRefus(connecteur, "aucun encaissement", AIDE_FACTURATION);

  return {
    outil: null,
    async lireTiers() {
      return refus(tiersIntrouvables);
    },
    async lireFactures() {
      return refus(facturesIntrouvables);
    },
    async lirePaiements() {
      return refus(paiementsIntrouvables);
    },
  };
}
