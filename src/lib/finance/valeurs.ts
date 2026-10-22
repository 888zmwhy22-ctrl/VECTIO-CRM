/**
 * =============================================================================
 *  Lire un montant, une quantité, un mois (calculs purs)
 * =============================================================================
 *  Comme `missions.ts` et `business.ts` : aucune requête, aucune dépendance à
 *  Next.js. Rien que de la lecture de texte, testable sans base.
 *
 *  POURQUOI NE PAS RÉUTILISER `lireNombre` DU NOYAU D'IMPORT. Il fait très
 *  bien son travail — « 650 € », « 55k », « 1 200,50 » — mais il termine par
 *  `Math.round`. Pour un TJM ou une prétention salariale, c'est exactement ce
 *  qu'on veut. Pour une facture, cela perd les centimes : « 1 200,50 € »
 *  devient 1 201, et la somme des lignes ne retombe plus sur le total. Sur une
 *  centaine de lignes, l'écart se voit, et on ne sait plus si c'est le CRM ou
 *  la comptabilité qui a tort.
 *
 *  TOUT EST ENTIER (règle 27). Un montant est un nombre de CENTIMES, une
 *  quantité un nombre de CENTIÈMES. La division n'arrive qu'à l'affichage.
 *  La raison est la même que pour les jours civils de `missions.ts` : un
 *  chiffre que l'on additionne mille fois ne doit pas dépendre d'un arrondi
 *  binaire, et 0,1 + 0,2 ne fait pas 0,3 en flottant.
 * =============================================================================
 */

/**
 * Lit un nombre décimal écrit par un humain ou par un export, et le rend en
 * entier à `decimales` chiffres après la virgule.
 *
 * LE PROBLÈME RÉEL EST LE SÉPARATEUR, pas la virgule. Les exports mélangent
 * les conventions dans un même dossier : « 1 200,50 » (France), « 1,200.50 »
 * (anglo-saxon), « 1200.50 », « 1.200,50 » (Allemagne). Les deux premiers se
 * ressemblent assez pour qu'une lecture naïve lise 1,2 au lieu de 1 200,50 —
 * un montant divisé par mille, dans un tableau de bord, et personne ne voit
 * tout de suite pourquoi le CA a fondu.
 *
 * La règle retenue ne devine pas la langue du fichier : elle regarde le
 * DERNIER séparateur. S'il est suivi de une ou deux décimales et de rien
 * d'autre, c'est le séparateur décimal ; tous les autres sont des séparateurs
 * de milliers. « 1,200 » est donc lu 1200 et non 1,2 — ce qui est le bon pari
 * sur un export comptable, où trois chiffres après un séparateur sont des
 * milliers, jamais des millièmes d'euro.
 *
 * Le suffixe « k » multiplie par mille : les journaux de paie l'emploient.
 * Une valeur illisible rend `null` — la colonne reste vide plutôt que de
 * recevoir un chiffre inventé, comme `lireDate` du noyau d'import.
 */
export function lireDecimalEnEntier(
  valeur: string | null | undefined,
  decimales: number,
): number | null {
  if (!valeur) return null;

  // Espaces fines insécables comprises : Excel en sème dans les nombres
  // formatés à la française, et elles ne sont pas des espaces ordinaires.
  const texte = valeur
    .toLowerCase()
    .replace(/[\s  €$£]/g, "")
    .replace(/^\+/, "");
  if (texte === "") return null;

  const correspondance = /^(-?)(\d[\d.,]*)(k)?$/.exec(texte);
  if (!correspondance) return null;

  const [, signe, chiffres, millier] = correspondance;

  // Le dernier séparateur, s'il ne reste ensuite qu'une ou deux décimales.
  const decimal = /^(.*)[.,](\d{1,2})$/.exec(chiffres);
  const avantDecimale = decimal ? decimal[1] : chiffres;
  const partieDecimale = decimal ? decimal[2] : "";

  if (!groupementValide(avantDecimale)) return null;

  const partieEntiere = avantDecimale.replace(/[.,]/g, "");
  const brut = Number(`${partieEntiere}.${partieDecimale || "0"}`);
  if (!Number.isFinite(brut)) return null;

  const facteur = 10 ** decimales * (millier ? 1000 : 1);
  const entier = Math.round(brut * facteur);
  return signe === "-" ? -entier : entier;
}

/**
 * Vrai si les séparateurs restants groupent bien des milliers : « 1.200.000 »
 * oui, « 12,3,4 » non.
 *
 * SANS CETTE VÉRIFICATION, « 12,3,4 » ÉTAIT LU 123,40 — un nombre inventé à
 * partir d'une valeur que personne n'a écrite. Retirer simplement les
 * séparateurs recolle les chiffres et produit toujours quelque chose de
 * plausible, ce qui est le pire des comportements : on ne s'en aperçoit
 * jamais. Un groupe de milliers fait exactement trois chiffres, et le premier
 * groupe d'un à trois ; tout le reste est une valeur qu'on refuse de lire.
 */
function groupementValide(partieEntiere: string): boolean {
  if (partieEntiere === "") return false;
  if (!/[.,]/.test(partieEntiere)) return true;

  const groupes = partieEntiere.split(/[.,]/);
  if (!/^\d{1,3}$/.test(groupes[0])) return false;
  return groupes.slice(1).every((groupe) => /^\d{3}$/.test(groupe));
}

/** Un montant, en centimes : « 1 200,50 € » → 120050. */
export function lireMontantCentimes(valeur: string | null | undefined): number | null {
  return lireDecimalEnEntier(valeur, 2);
}

/** Une quantité, en centièmes : « 20,5 » → 2050. */
export function lireCentiemes(valeur: string | null | undefined): number | null {
  return lireDecimalEnEntier(valeur, 2);
}

/**
 * Un taux de TVA, en centièmes de point : « 20 % » → 2000, « 2,1 » → 210.
 *
 * Le signe « % » est retiré avant lecture. Les API le donnent déjà en nombre
 * (`vat_rate: 20`), un fichier presque toujours avec le symbole.
 */
export function lireTauxCentiemes(valeur: string | null | undefined): number | null {
  if (!valeur) return null;
  return lireDecimalEnEntier(valeur.replace("%", ""), 2);
}

// -----------------------------------------------------------------------------
//  Les mois
// -----------------------------------------------------------------------------

/**
 * Un mois, écrit « AAAA-MM ».
 *
 * POURQUOI UNE CHAÎNE ET NON UNE DATE. Un CRA porte sur un mois, pas sur un
 * instant : « septembre 2026 » n'a ni heure, ni fuseau. Stocké en `DateTime`
 * au premier du mois, il se décale d'un jour — donc d'un mois — dès qu'une
 * base, un fuseau ou un `toISOString()` s'en mêle. C'est précisément le
 * défaut que `joursEntre` corrige pour les durées ; ici, le plus simple est de
 * ne jamais fabriquer d'instant. La chaîne se trie aussi bien, se compare
 * aussi bien, et dit exactement ce qu'elle veut dire.
 */
export type Mois = string;

const FORMAT_MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;

export function estMoisValide(valeur: string | null | undefined): valeur is Mois {
  return typeof valeur === "string" && FORMAT_MOIS.test(valeur);
}

/** Le mois d'une date, en heure LOCALE : « 2026-09 ». */
export function moisDe(date: Date): Mois {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Les bornes du mois, et de l'année, d'une date — en heure LOCALE.
 *
 * ELLES VIVENT ICI, ET NON DANS `finance.ts`, parce que ce sont des bornes de
 * DATES et non des calculs d'argent. La distinction a une conséquence
 * concrète : un écran a le droit de les importer, alors qu'il lui est interdit
 * d'importer les calculs financiers (règle 21, vérifiée par un test). Une
 * fenêtre de temps n'est pas un chiffre d'affaires.
 */
export function bornesDuMoisDe(date: Date): { du: Date; au: Date } {
  return {
    du: new Date(date.getFullYear(), date.getMonth(), 1),
    au: new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999),
  };
}

export function bornesDeLAnnee(date: Date): { du: Date; au: Date } {
  return {
    du: new Date(date.getFullYear(), 0, 1),
    au: new Date(date.getFullYear(), 11, 31, 23, 59, 59, 999),
  };
}

/**
 * Le mois décalé de `n` mois : `decalerMois("2026-01", -1)` vaut
 * « 2025-12 ».
 *
 * PAR LE CALENDRIER, et non en retirant trente jours : les mois n'ont pas tous
 * la même longueur, et « le mois dernier » n'est pas « il y a 30 jours ». On
 * passe par une `Date` au 15 du mois — loin des deux bords — pour que ni un
 * changement d'heure ni un mois de 28 jours ne fasse basculer le résultat.
 */
export function decalerMois(mois: Mois, n: number): Mois {
  const [annee, numero] = mois.split("-").map(Number);
  const date = new Date(annee, numero - 1 + n, 15);
  return moisDe(date);
}

/** Le dernier mois CLOS : celui qui précède la date donnée. */
export function moisClos(date: Date): Mois {
  return decalerMois(moisDe(date), -1);
}

/**
 * Lit un mois tel qu'un export l'écrit : « 2026-09 », « 09/2026 », « 202609 »
 * (le format exigé par Payfit), ou une date complète dont on ne garde que le
 * mois.
 *
 * Une valeur illisible rend `null`, et l'appelant écarte la ligne en disant
 * laquelle : un CRA rangé dans le mauvais mois est une erreur qu'on ne
 * retrouve jamais, parce que les deux mois paraissent plausibles.
 */
export function lireMois(valeur: string | null | undefined): Mois | null {
  if (!valeur) return null;
  const texte = valeur.trim();

  if (estMoisValide(texte)) return texte;

  // « 202609 », le format de `?date=AAAAMM` de Payfit.
  const compact = /^(\d{4})(0[1-9]|1[0-2])$/.exec(texte);
  if (compact) return `${compact[1]}-${compact[2]}`;

  // « 09/2026 », « 9-2026 », « 09.2026 ».
  const moisAnnee = /^(\d{1,2})[/.-](\d{4})$/.exec(texte);
  if (moisAnnee) {
    const mois = Number(moisAnnee[1]);
    if (mois < 1 || mois > 12) return null;
    return `${moisAnnee[2]}-${String(mois).padStart(2, "0")}`;
  }

  // « 2026-09-15 » ou « 2026/09 » : une date ISO dont on prend le début.
  const iso = /^(\d{4})[/-](\d{1,2})/.exec(texte);
  if (iso) {
    const mois = Number(iso[2]);
    if (mois < 1 || mois > 12) return null;
    return `${iso[1]}-${String(mois).padStart(2, "0")}`;
  }

  // « 15/09/2026 », à la française : jour/mois/année.
  const francaise = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(texte);
  if (francaise) {
    const mois = Number(francaise[2]);
    if (mois < 1 || mois > 12) return null;
    return `${francaise[3]}-${String(mois).padStart(2, "0")}`;
  }

  return null;
}

// -----------------------------------------------------------------------------
//  Le SIREN, qui ne vient jamais seul
// -----------------------------------------------------------------------------

/**
 * Le SIREN caché dans un numéro de TVA intracommunautaire français.
 *
 * POURQUOI CE DÉTOUR : Qonto ne donne pas de SIREN sur un client. Il donne un
 * `vat_number` et un `tax_identification_number`, et rien d'autre. Or le
 * SIREN est notre seule clé de rapprochement fiable vers un compte du CRM
 * (voir `Compte.siren` : « bien plus sûre que le nom commercial »).
 *
 * Un numéro de TVA français s'écrit « FR » + deux chiffres de clé + les neuf
 * chiffres du SIREN. On les reprend donc — mais SEULEMENT pour la France : un
 * numéro belge ou allemand n'a aucun SIREN dedans, et en extraire neuf
 * chiffres fabriquerait une clé de rapprochement fausse, qui rattacherait des
 * factures au mauvais client sans que rien ne proteste.
 */
export function sirenDuNumeroTva(numeroTva: string | null | undefined): string | null {
  if (!numeroTva) return null;
  const compact = numeroTva.replace(/[\s.-]/g, "").toUpperCase();
  const francais = /^FR\d{2}(\d{9})$/.exec(compact);
  return francais ? francais[1] : null;
}

/** Un SIREN écrit tel quel : neuf chiffres, espaces et points tolérés. */
export function lireSiren(valeur: string | null | undefined): string | null {
  if (!valeur) return null;
  const compact = valeur.replace(/[\s.-]/g, "");
  return /^\d{9}$/.test(compact) ? compact : null;
}
