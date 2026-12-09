/**
 * =============================================================================
 *  Les exports Excel réservés (lot 12)
 * =============================================================================
 *  Une adresse par liste ou par analyse, qui reçoit LES PARAMÈTRES DE L'ÉCRAN
 *  tels quels : le fichier montre ce que montrait la page, filtres et ordre
 *  compris. La route ne décide rien — le service vérifie le droit
 *  (`EXPORTER_DONNEES`, interrupteur `EXPORTS`), écrit la ligne au journal,
 *  puis rend les tableaux ; elle ne fait que les mettre en classeur.
 * =============================================================================
 */

import { statutHttpDe } from "@/lib/api/reponses";
import { lireVueArchives } from "@/lib/archivage";
import { classeurExcel, type TableauExport } from "@/lib/export-excel";
import { nomFichierExport } from "@/lib/exports";
import { lireFiltresBase, resoudreMoi } from "@/lib/filtres-prospection";
import type { ResultatService } from "@/lib/services/contexte";
import { exporterComptes, exporterContacts, exporterIndicateursQualite, exporterProspection } from "@/lib/services/exports-listes";
import { contexteLecture } from "@/lib/utilisateur-courant";

type Brut = Record<string, string | string[] | undefined>;

/** Comme une page : un paramètre répété reste une liste (`a=1&a=2`). */
function parametresDe(url: URL): Brut {
  const brut: Brut = {};
  for (const cle of new Set(url.searchParams.keys())) {
    const valeurs = url.searchParams.getAll(cle);
    brut[cle] = valeurs.length > 1 ? valeurs : valeurs[0];
  }
  return brut;
}

const un = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur);

export async function GET(requete: Request, { params }: { params: Promise<{ quoi: string }> }) {
  const { quoi } = await params;
  const url = new URL(requete.url);
  const brut = parametresDe(url);
  const contexte = await contexteLecture();
  const maintenant = new Date();

  let resultat: ResultatService<TableauExport>;
  let base: string;
  switch (quoi) {
    case "prospection":
      base = "prospection";
      resultat = await exporterProspection(resoudreMoi(lireFiltresBase(brut), contexte.utilisateurId), contexte, maintenant);
      break;
    case "comptes":
      base = "comptes";
      resultat = await exporterComptes(
        { vue: lireVueArchives(un(brut.archives)), recherche: un(brut.q), statut: un(brut.statut), typeCompte: un(brut.type) },
        contexte,
        maintenant,
      );
      break;
    case "contacts":
      base = "contacts";
      resultat = await exporterContacts(
        {
          vue: lireVueArchives(un(brut.archives)),
          recherche: un(brut.q),
          statut: un(brut.statut),
          seniorite: un(brut.seniorite),
          source: un(brut.source),
          compteId: un(brut.compte),
          optOutSeulement: un(brut.optOut) === "1",
          sansTelephone: un(brut.telephone) === "sans",
        },
        contexte,
        maintenant,
      );
      break;
    case "indicateurs-qualite":
      base = "indicateurs-qualite";
      resultat = await exporterIndicateursQualite({ societe: un(brut.societe), mois: un(brut.mois) }, contexte, maintenant);
      break;
    default:
      // Les pages d'analyse s'exportent par ce qu'elles affichent (action
      // `exporterPageAction`) ; ici, seulement les listes.
      return new Response("Cet export n'existe pas.", { status: 404 });
  }

  // Un refus reste un refus : jamais un fichier vide qui passerait pour un résultat.
  if (!resultat.succes) return new Response(resultat.message, { status: statutHttpDe(resultat) });

  return new Response(await classeurExcel([resultat.donnees]), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nomFichierExport(base, "xlsx", maintenant)}"`,
      // Un export est une photo d'un instant : il ne se met pas en cache.
      "Cache-Control": "no-store",
    },
  });
}
