/**
 * Les charges d'un mois en deux montants, comme avant le lot « Charges
 * détaillées » : un poste « Charges » (exploitation) et un poste
 * « Amortissements », créés au besoin, puis leur montant du mois — par les
 * services ordinaires. Les tests de l'espace Finance raisonnent en totaux.
 */

import { db } from "@/lib/db";
import { reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { ajouterPosteCharge, enregistrerMontantCharge } from "@/lib/services/charges";

async function poste(entite: string, libelle: string, type: "EXPLOITATION" | "AMORTISSEMENT", contexte: Contexte) {
  const existant = await db.posteCharge.findFirst({ where: { entite, libelle, retireDepuis: null } });
  if (existant) return existant.id;
  const cree = await ajouterPosteCharge({ entite, libelle, type }, contexte);
  if (!cree.succes) throw new Error(cree.message);
  return cree.donnees.id;
}

export async function saisirCharges(
  { entite, mois, chargesExploitation, amortissements }: { entite: string; mois: string; chargesExploitation?: string; amortissements?: string },
  contexte: Contexte,
): Promise<ResultatService<{ mois: string }>> {
  const groupe = await db.societe.findUnique({ where: { code: entite }, select: { couvreLeGroupe: true } });
  if (!groupe || groupe.couvreLeGroupe) {
    // Laisser le service refuser, avec son message et son code.
    return ajouterPosteCharge({ entite, libelle: "Charges", type: "EXPLOITATION" }, contexte) as never;
  }
  if (chargesExploitation !== undefined) {
    const id = await poste(entite, "Charges", "EXPLOITATION", contexte);
    const r = await enregistrerMontantCharge({ posteId: id, mois, montant: chargesExploitation }, contexte);
    if (!r.succes) return r;
  }
  if (amortissements !== undefined) {
    const id = await poste(entite, "Amortissements", "AMORTISSEMENT", contexte);
    const r = await enregistrerMontantCharge({ posteId: id, mois, montant: amortissements }, contexte);
    if (!r.succes) return r;
  }
  return reussite({ mois });
}
