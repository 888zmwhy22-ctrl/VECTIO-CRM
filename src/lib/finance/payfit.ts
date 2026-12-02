/**
 * =============================================================================
 *  Connecteur « API Payfit » — le coût employeur par le JOURNAL COMPTABLE
 * =============================================================================
 *  Décision de Louis (02/12/2026) : on tranchera avec une vraie clé ; en
 *  attendant, l'option « journal comptable » est prête, derrière
 *  l'interrupteur `CONNEXION_PAYFIT`. Ni bulletin PDF, ni notes de frais, ni
 *  CRA : les jours travaillés restent ceux de l'export déposé et du CRM.
 *
 *  CE QUE L'API DONNE (developers.payfit.io, relu le 02/12/2026) :
 *    · `GET /companies/{companyId}/accounting-v2?date=AAAAMM` — un tableau
 *      d'écritures du mois : `operationDate`, `accountId`, `accountName`,
 *      `debit`, `credit` (nombres DÉCIMAUX en euros — déduit des exemples,
 *      non écrit), `employeeFullName`, `contractId`, `analyticCodes`. France
 *      seulement. Clé client en `Authorization: Bearer`, droit
 *      `accounting:read`. Aucune pagination : le mois entier d'un coup.
 *
 *  PAR SALARIÉ, SOUS CONDITION : la documentation dit que le détail « par
 *  salarié » n'existe que si l'export comptable de Payfit est configuré ainsi.
 *  Une écriture de charge sans `contractId` ne désigne personne : elle est
 *  ÉCARTÉE et nommée ; si AUCUNE n'en a, le connecteur REFUSE en disant quoi
 *  régler chez Payfit — et l'export déposé reste le chemin (décision de
 *  Louis : « si non, on garde l'export déposé »).
 *
 *  LE COÛT = DÉBITS − CRÉDITS des comptes de charges de personnel (classe 64,
 *  `comptesChargesPersonnel`, réglable) : une réduction de cotisations est
 *  passée au CRÉDIT d'un compte 645x, et l'ignorer gonflerait le coût. Les
 *  écritures des classes 42 et 43 (dettes) ne sont pas des charges.
 *
 *  MÊMES CLÉS que l'export (`cleCout`, source PAYFIT, clé = `contractId`) :
 *  l'API reprend les lignes d'un journal déjà déposé, sans doublon (règle 26).
 *
 *  LECTURE SEULE : un GET, rien d'autre (règle 26, vérifié par
 *  `tests/architecture.test.ts`). Aucune donnée n'est gardée hors des miroirs.
 * =============================================================================
 */

import { estChargeDePersonnel } from "@/lib/finance/colonnes";
import { cleCout, lecture, refus, type LigneCout, type LigneEcartee, type SourcePaie } from "@/lib/finance/source";
import { lireMontantCentimes, type Mois } from "@/lib/finance/valeurs";

export const ADRESSE_PAYFIT = "https://partner-api.payfit.com";

/** Ce qu'il faut pour parler à Payfit : lu dans l'environnement, jamais ailleurs. */
export type IdentifiantsPayfit = { entreprise: string; cle: string };

/** Un `fetch` remplaçable : les tests rejouent des réponses enregistrées. */
export type LecteurPayfit = (adresse: string, init: { headers: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

type Brut = Record<string, unknown>;
const objet = (v: unknown): Brut | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Brut) : null);
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/**
 * Un montant de l'API en CENTIMES. Payfit envoie un NOMBRE décimal (44.51) :
 * on repasse par son écriture en texte, lue par le seul lecteur de montants
 * du CRM (règle 27) — jamais une multiplication flottante par cent.
 */
function centimes(v: unknown): number | null {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number" && Number.isFinite(v)) return lireMontantCentimes(String(v));
  if (typeof v === "string") return lireMontantCentimes(v);
  return null;
}

/**
 * Le coût employeur de chaque salarié, tiré des écritures d'un mois. Pure :
 * testée sans réseau.
 */
export function coutsDuJournal(ecritures: unknown[], mois: Mois): { lignes: LigneCout[]; ecartees: LigneEcartee[]; sansSalarie: number } {
  const ecartees: LigneEcartee[] = [];
  const parContrat = new Map<string, { nom: string | null; centimes: number }>();
  let sansSalarie = 0;

  ecritures.forEach((brut, index) => {
    const ecriture = objet(brut);
    const compte = texte(ecriture?.accountId);
    if (!ecriture || !estChargeDePersonnel(compte)) return;
    const repere = `écriture ${index + 1} (${compte}${texte(ecriture.accountName) ? ` ${texte(ecriture.accountName)}` : ""})`;

    const contrat = texte(ecriture.contractId);
    if (!contrat) {
      sansSalarie += 1;
      ecartees.push({ repere, motif: "Charge de personnel sans contrat : l'export comptable de Payfit n'est pas détaillé par salarié." });
      return;
    }
    const debit = centimes(ecriture.debit);
    const credit = centimes(ecriture.credit);
    if (debit === null || credit === null) {
      ecartees.push({ repere, motif: "Montant illisible : l'écriture n'est pas comptée." });
      return;
    }
    const nom = texte(ecriture.employeeFullName);
    const cumul = parContrat.get(contrat) ?? { nom, centimes: 0 };
    cumul.centimes += debit - credit;
    cumul.nom = cumul.nom ?? nom;
    parContrat.set(contrat, cumul);
  });

  const lignes = [...parContrat.entries()].map(([contrat, { nom, centimes: total }]) => ({
    source: "PAYFIT" as const,
    sourceExterneId: cleCout("PAYFIT", contrat, mois),
    salarieExterneId: contrat,
    salarieExterneNom: nom,
    mois,
    coutCentimes: total,
  }));
  return { lignes, ecartees, sansSalarie };
}

export function sourcePaiePayfit(identifiants: IdentifiantsPayfit, lire: LecteurPayfit = fetch as unknown as LecteurPayfit): SourcePaie {
  return {
    outil: "PAYFIT",

    async lireCra() {
      // Décision de Louis (02/12/2026) : les jours travaillés restent ceux du
      // CRM et de l'export déposé. Le dire plutôt que rendre « zéro jour ».
      return refus("Les CRA ne se lisent pas par l'API Payfit : déposez l'export des temps, comme aujourd'hui.");
    },

    async lireCouts(mois: Mois) {
      const date = mois.replace("-", "");
      let reponse: Awaited<ReturnType<LecteurPayfit>>;
      try {
        reponse = await lire(`${ADRESSE_PAYFIT}/companies/${encodeURIComponent(identifiants.entreprise)}/accounting-v2?date=${date}`, {
          headers: { Authorization: `Bearer ${identifiants.cle}`, Accept: "application/json" },
        });
      } catch {
        return refus("Payfit ne répond pas : les derniers coûts reçus restent affichés.");
      }
      if (reponse.status === 401) return refus("Payfit refuse la clé d'API (expirée ou révoquée : à renouveler au coffre).");
      if (reponse.status === 403) return refus("La clé Payfit n'a pas le droit « accounting:read » : à cocher sur la clé, chez Payfit.");
      if (reponse.status === 404) return refus("Payfit ne connaît pas cette entreprise : vérifiez PAYFIT-ID-ENTREPRISE au coffre.");
      if (reponse.status === 429) return refus("Payfit limite les appels : réessayez dans une minute.");
      if (!reponse.ok) return refus(`Payfit a répondu ${reponse.status} : les derniers coûts reçus restent affichés.`);

      const corps = await reponse.json();
      if (!Array.isArray(corps)) return refus("Réponse de Payfit illisible : aucun coût n'a été modifié.");

      const { lignes, ecartees, sansSalarie } = coutsDuJournal(corps, mois);
      if (lignes.length === 0 && sansSalarie > 0) {
        return refus(
          `Le journal de ${mois} n'est pas détaillé par salarié (${sansSalarie} écriture(s) de charges sans contrat). Réglez l'export comptable de Payfit « par salarié », ou gardez l'export déposé.`,
        );
      }
      if (lignes.length === 0) return refus(`Payfit ne rend aucune charge de personnel pour ${mois} : la paie de ce mois n'est peut-être pas clôturée.`);
      return lecture(lignes, ecartees);
    },
  };
}
