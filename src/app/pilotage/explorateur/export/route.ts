/**
 * =============================================================================
 *  Export Excel de l'exploration courante
 * =============================================================================
 *  LE MÊME SERVICE QUE L'ÉCRAN, appelé avec les mêmes paramètres d'URL : le
 *  fichier contient donc exactement ce qu'on voyait, périmètre compris. Un
 *  export qui relirait la base de son côté finirait par livrer des chiffres
 *  que personne n'a vus à l'écran — et c'est le fichier qui circule, pas
 *  l'écran.
 *
 *  LE PÉRIMÈTRE EST CELUI DE QUI TÉLÉCHARGE, et c'est le point à ne pas
 *  manquer : un export est le chemin le plus court pour faire sortir des
 *  chiffres qu'on n'a pas le droit de voir. Comme tout passe par
 *  `explorerIndicateurs`, le filtrage et le masque des données réservées
 *  s'appliquent sans qu'on ait à y penser (règles 17 et 19).
 *
 *  CHAQUE EXPORT LAISSE UNE LIGNE AU JOURNAL (audit du 16/11/2026, I5) : qui,
 *  quand, quels filtres, combien de lignes. Le fichier circule ensuite hors
 *  du CRM ; la ligne est ce qui reste pour dire d'où il vient.
 *
 *  LES VALEURS SONT ÉCRITES EN NOMBRES, pas en texte formaté : un tableur doit
 *  pouvoir les additionner. Le formatage est laissé à Excel, avec un format de
 *  cellule par unité.
 * =============================================================================
 */

import ExcelJS from "exceljs";
import { statutHttpDe } from "@/lib/api/reponses";
import { explorerIndicateurs } from "@/lib/services/explorateur";
import { tracerExportExplorateur } from "@/lib/services/journal";
import { contexteLecture } from "@/lib/utilisateur-courant";

/** Le format de cellule qui convient à chaque unité. */
function formatExcel(unite: string): string {
  switch (unite) {
    case "CENTIMES":
    case "EUROS":
      return '# ##0 "€"';
    case "POURCENT":
      return '0 "%"';
    case "CENTIEMES_JOUR":
      return '0.0 "j"';
    case "JOURS":
      return '0 "j"';
    default:
      return "# ##0";
  }
}

export async function GET(requete: Request) {
  const parametres = Object.fromEntries(new URL(requete.url).searchParams.entries());
  const contexte = await contexteLecture();

  const resultat = await explorerIndicateurs(parametres, contexte);
  if (!resultat.succes) {
    /*
      Un refus reste un refus, même en téléchargement : on ne livre pas un
      fichier vide qui passerait pour un résultat.

      LE STATUT VIENT DE LA MÊME TABLE QUE CELUI DE L'API (règle 22). Il était
      codé ici à 403 pour TOUT refus : une adresse à laquelle il manquait `du`
      et `au` répondait donc « vous n'avez pas le droit » à quelqu'un qui
      l'avait, au lieu de « votre demande est incomplète ».
    */
    return new Response(resultat.message, { status: statutHttpDe(resultat) });
  }

  const exploration = resultat.donnees;
  const classeur = new ExcelJS.Workbook();
  classeur.creator = "VECTIO CRM";
  const feuille = classeur.addWorksheet(exploration.dimensionLibelle.slice(0, 30));

  // Un en-tête qui rappelle la question posée : un fichier retrouvé dans un
  // dossier trois mois plus tard doit dire ce qu'il montre.
  feuille.addRow([`Explorateur — par ${exploration.dimensionLibelle.toLowerCase()}`]);
  feuille.addRow([
    `Du ${exploration.periode.du.toLocaleDateString("fr-FR")} au ${exploration.periode.au.toLocaleDateString("fr-FR")}`,
  ]);
  if (exploration.fenetreComparee) {
    feuille.addRow([
      `Comparé au ${exploration.fenetreComparee.du.toLocaleDateString("fr-FR")} – ${exploration.fenetreComparee.au.toLocaleDateString("fr-FR")}`,
    ]);
  }
  feuille.addRow([]);

  const colonnes = [
    exploration.dimensionLibelle,
    ...exploration.indicateurs.flatMap((indicateur) =>
      exploration.fenetreComparee
        ? [indicateur.libelle, `${indicateur.libelle} (référence)`]
        : [indicateur.libelle],
    ),
  ];
  const enTete = feuille.addRow(colonnes);
  enTete.font = { bold: true };

  const ecrireLigne = (ligne: (typeof exploration.lignes)[number]) => {
    const valeurs: (string | number | null)[] = [ligne.libelle];
    for (const cellule of ligne.cellules) {
      valeurs.push(cellule.valeur);
      if (exploration.fenetreComparee) valeurs.push(cellule.reference);
    }
    const ajoutee = feuille.addRow(valeurs);

    // Un format par unité, colonne par colonne.
    let colonne = 2;
    for (const indicateur of exploration.indicateurs) {
      ajoutee.getCell(colonne).numFmt = formatExcel(indicateur.unite);
      colonne += 1;
      if (exploration.fenetreComparee) {
        ajoutee.getCell(colonne).numFmt = formatExcel(indicateur.unite);
        colonne += 1;
      }
    }
    return ajoutee;
  };

  for (const ligne of exploration.lignes) ecrireLigne(ligne);
  const total = ecrireLigne(exploration.total);
  total.font = { bold: true };

  if (exploration.totalSuperieurAuxLignes) {
    feuille.addRow([]);
    feuille.addRow([
      "Le total ne vaut pas la somme des lignes : une partie des factures n'est rattachée à aucune valeur de ce découpage.",
    ]);
  }

  feuille.getColumn(1).width = 34;
  for (let index = 2; index <= colonnes.length; index += 1) {
    feuille.getColumn(index).width = 18;
  }

  const contenu = await classeur.xlsx.writeBuffer();

  // LA TRACE AVANT LE FICHIER (audit I5) : un export qui part sans ligne au
  // journal est exactement ce qu'on veut rendre impossible. Si elle échoue,
  // le fichier ne part pas.
  await tracerExportExplorateur(parametres, exploration.lignes.length, contexte);
  const horodatage = new Date().toISOString().slice(0, 10);

  return new Response(contenu as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="vectio-indicateurs-${horodatage}.xlsx"`,
      // Un export est une photo d'un instant : il ne se met pas en cache.
      "Cache-Control": "no-store",
    },
  });
}
