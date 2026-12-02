/**
 * =============================================================================
 *  Connecteur « API Qonto » — factures clients et clients, en LECTURE
 * =============================================================================
 *  Lot « Connexions API » (03/12/2026). Le pendant du connecteur « export de
 *  facturation » : mêmes types rendus, MÊMES CLÉS (`cleFacture`, `cleTiers`),
 *  pour que l'API reprenne les lignes d'un export déjà déposé au lieu d'en
 *  créer une seconde série (règle 26).
 *
 *  CE QUE L'API DONNE (docs.qonto.com, relu le 03/12/2026) :
 *    · `GET /v2/client_invoices` — numéro, statut (draft, unpaid, paid,
 *      canceled), dates d'émission, d'échéance et de paiement, totaux en
 *      centimes (`total_amount_cents`, `vat_amount_cents`), `amount_paid`,
 *      `purchase_order`, lignes (`items`) et client embarqué ;
 *    · `GET /v2/clients` — nom, email, numéro de TVA, identifiant fiscal.
 *  Aucun endpoint ne liste les encaissements d'une facture : le règlement se
 *  lit SUR la facture (`paid_at`, `amount_paid`), et c'est ce qu'en tire
 *  `lirePaiements`.
 *
 *  LE HORS TAXES = TOTAL − TVA, tous deux reçus en centimes : pas de somme de
 *  lignes en chaînes décimales, pas d'arrondi (règle 27).
 *
 *  AUTHENTIFICATION : `Authorization: {identifiant}:{clé secrète}` — chaîne
 *  brute, pas du Basic. Les deux valeurs naissent au coffre
 *  (QONTO-IDENTIFIANT, QONTO-CLE-SECRETE) et n'arrivent ici que par
 *  l'environnement (règle 12). LECTURE SEULE : uniquement des GET (règle 26,
 *  vérifié par `tests/architecture.test.ts`).
 * =============================================================================
 */

import {
  cleFacture,
  clePaiement,
  cleTiers,
  lecture,
  refus,
  type LigneEcartee,
  type LigneFacture,
  type LignePaiement,
  type Periode,
  type PosteFacture,
  type ResultatLecture,
  type SourceFacturation,
  type TiersExterne,
} from "@/lib/finance/source";
import { lireCentiemes, lireMontantCentimes } from "@/lib/finance/valeurs";
import type { StatutFacture } from "@/lib/referentiels";

export const ADRESSE_QONTO = "https://thirdparty.qonto.com";

/** Ce qu'il faut pour parler à Qonto : lu dans l'environnement, jamais ailleurs. */
export type IdentifiantsQonto = { identifiant: string; cleSecrete: string };

/** Un `fetch` remplaçable : les tests rejouent des réponses enregistrées. */
export type Lecteur = (adresse: string, init: { headers: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/** Traductions EXACTES (« unpaid » contient « paid », voir `fichier-facturation.ts`). */
const STATUTS: Record<string, StatutFacture> = {
  draft: "BROUILLON",
  unpaid: "A_PAYER",
  paid: "PAYEE",
  canceled: "ANNULEE",
};

type Brut = Record<string, unknown>;
const objet = (v: unknown): Brut | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Brut) : null);
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const entier = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
/** Une date « AAAA-MM-JJ » lue à minuit LOCAL : une date à minuit UTC serait la veille à Paris. */
function jour(v: unknown): Date | null {
  const t = texte(v);
  const m = t?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
/** Un montant `{ value: "12.52" }` → centimes. */
const montant = (v: unknown): number | null => {
  const valeur = texte(objet(v)?.value);
  return valeur === null ? null : lireMontantCentimes(valeur);
};

/** Le nom d'un client Qonto : `name` pour une société, prénom et nom sinon. */
function nomDuClient(client: Brut): string | null {
  return texte(client.name) ?? ([texte(client.first_name), texte(client.last_name)].filter(Boolean).join(" ") || null);
}

/** Toutes les pages d'une liste, en suivant `meta.next_page`. */
async function toutesLesPages(
  lire: Lecteur,
  identifiants: IdentifiantsQonto,
  chemin: string,
  cle: "client_invoices" | "clients",
  parametres: Record<string, string>,
): Promise<{ succes: true; elements: unknown[] } | { succes: false; message: string }> {
  const elements: unknown[] = [];
  let page: number | null = 1;
  // Un plafond de pages : une API qui renverrait toujours `next_page` ne doit
  // pas tourner sans fin. 200 pages de 100, c'est 20 000 factures.
  for (let tour = 0; page !== null && tour < 200; tour++) {
    const requete = new URLSearchParams({ ...parametres, page: String(page), per_page: "100" });
    let reponse: Awaited<ReturnType<Lecteur>>;
    try {
      reponse = await lire(`${ADRESSE_QONTO}${chemin}?${requete}`, {
        headers: { Authorization: `${identifiants.identifiant}:${identifiants.cleSecrete}`, Accept: "application/json" },
      });
    } catch {
      return { succes: false, message: "Qonto ne répond pas : les dernières données reçues restent affichées." };
    }
    if (reponse.status === 401 || reponse.status === 403) {
      return { succes: false, message: "Qonto refuse la clé d'API (identifiant ou clé secrète à vérifier au coffre)." };
    }
    if (reponse.status === 429) return { succes: false, message: "Qonto limite les appels : réessayez dans une minute." };
    if (!reponse.ok) return { succes: false, message: `Qonto a répondu ${reponse.status} : les dernières données reçues restent affichées.` };
    const corps = objet(await reponse.json());
    const liste = corps?.[cle];
    if (!Array.isArray(liste)) return { succes: false, message: "Réponse de Qonto illisible : aucune donnée n'a été modifiée." };
    elements.push(...liste);
    page = entier(objet(corps?.meta)?.next_page);
  }
  return { succes: true, elements };
}

/** « 0.2 » → 20 centièmes → 2000 centièmes de point : entiers seulement (règle 27). */
function taux(fraction: string): number | null {
  const centiemes = lireCentiemes(fraction);
  return centiemes === null ? null : centiemes * 100;
}

function lirePostes(items: unknown): PosteFacture[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((brut): PosteFacture[] => {
    const item = objet(brut);
    if (!item) return [];
    const quantite = texte(item.quantity);
    const prix = montant(item.unit_price);
    const sousTotal = montant(item.subtotal) ?? montant(item.total_amount);
    const tva = texte(item.vat_rate);
    return [
      {
        intitule: texte(item.title) ?? "Prestation",
        description: texte(item.description),
        quantiteCentiemes: quantite ? (lireCentiemes(quantite) ?? 0) : 0,
        unite: texte(item.unit),
        prixUnitaireCentimes: prix ?? 0,
        montantHtCentimes: sousTotal ?? 0,
        // Qonto écrit le taux en fraction (« 0.2 ») : 20 % → 2000 centièmes.
        tauxTvaCentiemes: tva ? taux(tva) : null,
      },
    ];
  });
}

/** Une facture Qonto → une ligne du CRM, ou la raison de l'écarter. */
export function lireFactureQonto(brut: unknown): LigneFacture | LigneEcartee {
  const facture = objet(brut);
  const id = texte(facture?.id);
  if (!facture || !id) return { repere: "facture sans identifiant", motif: "Réponse de Qonto incomplète." };
  const repere = texte(facture.number) ?? id;
  const statut = STATUTS[texte(facture.status) ?? ""];
  if (!statut) return { repere, motif: `Statut inconnu : « ${String(facture.status)} ».` };
  const emiseLe = jour(facture.issue_date);
  if (!emiseLe) return { repere, motif: "Date d'émission absente." };
  const ttc = entier(facture.total_amount_cents);
  const tva = entier(facture.vat_amount_cents) ?? 0;
  if (ttc === null) return { repere, motif: "Montant total absent." };
  const client = objet(facture.client) ?? {};
  const payeeLe = jour(facture.paid_at);
  const paye = montant(facture.amount_paid);
  return {
    source: "QONTO",
    sourceExterneId: cleFacture("QONTO", id),
    factureExterneId: id,
    numero: texte(facture.number),
    tiersExterneId: texte(client.id),
    tiersExterneNom: nomDuClient(client),
    tiersNumeroTva: texte(client.vat_number),
    tiersIdentifiantFiscal: texte(client.tax_identification_number),
    tiersEmail: texte(client.email),
    emiseLe,
    echeanceLe: jour(facture.due_date),
    prestationDu: null,
    prestationAu: null,
    montantHtCentimes: ttc - tva,
    montantTvaCentimes: tva,
    montantTtcCentimes: ttc,
    devise: texte(facture.currency) ?? "EUR",
    statut,
    payeeLe,
    // `amount_paid` vaut « 0.00 » pour une facture marquée payée à la main
    // (doc Qonto) : une facture PAYÉE l'est alors de son total.
    montantPayeCentimes: statut === "PAYEE" && !paye ? ttc : (paye ?? 0),
    reference: texte(facture.purchase_order),
    postes: lirePostes(facture.items),
  };
}

const estEcartee = (ligne: LigneFacture | LigneEcartee): ligne is LigneEcartee => "motif" in ligne;

export function sourceFacturationQonto(identifiants: IdentifiantsQonto, lire: Lecteur = fetch as unknown as Lecteur): SourceFacturation {
  async function factures(periode: Periode): Promise<ResultatLecture<LigneFacture>> {
    // Qonto ne filtre pas sur la date d'émission : on lit sur la date de
    // création, élargie d'un mois de chaque côté, puis on borne sur l'émission.
    const du = new Date(periode.du.getFullYear(), periode.du.getMonth() - 1, 1);
    const au = new Date(periode.au.getFullYear(), periode.au.getMonth() + 2, 0, 23, 59, 59);
    const lu = await toutesLesPages(lire, identifiants, "/v2/client_invoices", "client_invoices", {
      "filter[created_at_from]": du.toISOString(),
      "filter[created_at_to]": au.toISOString(),
      exclude_imported: "false",
    });
    if (!lu.succes) return refus(lu.message);
    const lignes: LigneFacture[] = [];
    const ecartees: LigneEcartee[] = [];
    for (const brut of lu.elements) {
      const ligne = lireFactureQonto(brut);
      if (estEcartee(ligne)) ecartees.push(ligne);
      else if (ligne.emiseLe >= periode.du && ligne.emiseLe <= periode.au) lignes.push(ligne);
    }
    return lecture(lignes, ecartees);
  }

  return {
    outil: "QONTO",

    async lireTiers() {
      const lu = await toutesLesPages(lire, identifiants, "/v2/clients", "clients", {});
      if (!lu.succes) return refus<TiersExterne>(lu.message);
      const lignes: TiersExterne[] = [];
      const ecartees: LigneEcartee[] = [];
      for (const brut of lu.elements) {
        const client = objet(brut);
        const id = texte(client?.id);
        const nom = client ? nomDuClient(client) : null;
        if (!client || !id || !nom) {
          ecartees.push({ repere: id ?? "client sans identifiant", motif: "Client sans identifiant ou sans nom." });
          continue;
        }
        lignes.push({
          source: "QONTO",
          sourceExterneId: cleTiers("QONTO", id),
          tiersExterneId: id,
          nom,
          email: texte(client.email),
          numeroTva: texte(client.vat_number),
          identifiantFiscal: texte(client.tax_identification_number),
          ville: texte(client.city),
          codePays: texte(client.country_code),
        });
      }
      return lecture(lignes, ecartees);
    },

    lireFactures: factures,

    /**
     * Aucun endpoint d'encaissements : un règlement se lit sur la facture
     * payée. Une ligne par facture payée dans la période, à sa date de
     * paiement — la même clé qu'un réimport donnera.
     */
    async lirePaiements(periode) {
      const lu = await factures({ du: new Date(periode.du.getFullYear() - 1, periode.du.getMonth(), 1), au: periode.au });
      if (!lu.succes) return refus<LignePaiement>(lu.message);
      const lignes = lu.lignes
        .filter((f) => f.payeeLe && f.payeeLe >= periode.du && f.payeeLe <= periode.au && f.montantPayeCentimes > 0)
        .map(
          (f): LignePaiement => ({
            source: "QONTO",
            sourceExterneId: clePaiement("QONTO", `facture-${f.factureExterneId}`, f.payeeLe!, f.montantPayeCentimes),
            factureExterneId: f.factureExterneId,
            recuLe: f.payeeLe!,
            montantCentimes: f.montantPayeCentimes,
            libelle: f.numero ? `Règlement de ${f.numero}` : "Règlement de facture",
          }),
        );
      return lecture(lignes, lu.ecartees);
    },
  };
}
