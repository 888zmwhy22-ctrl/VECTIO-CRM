"use client";

/**
 * =============================================================================
 *  La vigilance d'un sous-traitant, sur la mission (lot 11b)
 * =============================================================================
 *  L8222-1 et D8222-5 du Code du travail : pour un contrat d'au moins
 *  5 000 € HT, une attestation de vigilance URSSAF et une preuve
 *  d'immatriculation à la conclusion, puis tous les six mois ; pour une
 *  société de portage, la liste de ses salariés étrangers. Chaque pièce porte
 *  SA date, d'où part l'échéance — calculée à l'affichage (règle 20).
 *
 *  La date se saisit AVANT la zone, et le fichier part DÈS LE CHOIX : une
 *  zone qui affiche un fichier sans l'avoir envoyé fait croire à un dépôt.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { lireReferentiel, TYPES_DOCUMENT } from "@/lib/referentiels";
import { deposerPieceVigilanceAction } from "@/app/documents/contrats-actions";
import type { Vigilance } from "@/lib/services/contrats";
import { preuvesImmatriculation, type EtatPiece } from "@/lib/contrats";

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
const jour = (cle: string | null) => (cle ? DATE.format(new Date(`${cle}T12:00:00`)) : "—");

const ETATS: Record<EtatPiece["etat"], { libelle: string; ton: "succes" | "attention" | "danger" | "neutre" }> = {
  VALIDE: { libelle: "Valide", ton: "succes" },
  A_RENOUVELER: { libelle: "À renouveler", ton: "attention" },
  ECHUE: { libelle: "Échue", ton: "danger" },
  MANQUANTE: { libelle: "Manquante", ton: "danger" },
};

export function VigilanceMission({ missionId, vigilance, aujourdhui }: { missionId: string; vigilance: Vigilance; aujourdhui: string }) {
  if (!vigilance.sousTraitance) {
    return <p className="px-5 py-4 text-sm text-texte-doux">Un salarié n&apos;est pas un sous-traitant : aucune pièce de vigilance.</p>;
  }
  const montant = vigilance.montant.connu
    ? `Montant prévu : ${(vigilance.montant.centimes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} € HT (${vigilance.montant.jours.toLocaleString("fr-FR")} jours au TJM d'achat).`
    : vigilance.montant.raison === "TJM_ACHAT_INCONNU"
      ? "TJM d'achat inconnu : les pièces sont exigées par prudence."
      : "Fin de mission inconnue : les pièces sont exigées par prudence.";

  return (
    <div className="space-y-3 px-5 py-4 text-sm" data-vigilance={vigilance.exigee ? "exigee" : "non-exigee"}>
      <p className="text-xs text-texte-doux">
        {montant}{" "}
        {vigilance.exigee
          ? `Le D+ attend une attestation URSSAF et ${preuvesImmatriculation(vigilance.portage)} de moins de trois mois ; ensuite, le CRM rappelle tous les six mois.`
          : "Sous 5 000 € HT : la vigilance n'est pas exigée."}{" "}
        Le CRM ne vérifie pas l&apos;authenticité d&apos;une attestation : elle se contrôle sur le site de l&apos;URSSAF.
      </p>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-texte-doux">
          <tr>
            <th className="py-1 pr-3 font-semibold">Pièce</th>
            <th className="py-1 pr-3 font-semibold">Datée du</th>
            <th className="py-1 pr-3 font-semibold">Valable jusqu&apos;au</th>
            <th className="py-1 font-semibold">État</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-bordure">
          {vigilance.pieces.map((piece) => (
            <tr key={piece.type} data-piece-vigilance={piece.type} data-etat={piece.etat}>
              <td className="py-1.5 pr-3">
                {lireReferentiel(TYPES_DOCUMENT, piece.type).libelle}
                {piece.obligatoire ? null : <span className="text-xs text-texte-doux"> (facultative)</span>}
              </td>
              <td className="whitespace-nowrap py-1.5 pr-3">{jour(piece.date)}</td>
              <td className="whitespace-nowrap py-1.5 pr-3">{jour(piece.valableJusquau)}</td>
              <td className="py-1.5">
                <Badge ton={piece.obligatoire || piece.etat === "VALIDE" ? ETATS[piece.etat].ton : "neutre"} petit>
                  {ETATS[piece.etat].libelle}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {vigilance.documents.length > 0 ? (
        <ul className="space-y-1 text-xs">
          {vigilance.documents.map((document) => (
            <li key={document.id}>
              <a href={`/documents/${document.id}`} className="inline-flex items-center gap-1 text-marque-texte hover:underline">
                <Download className="size-3" aria-hidden />
                {document.nomFichier}
              </a>{" "}
              <span className="text-texte-doux">
                {document.libelleType}
                {document.datePiece ? `, datée du ${DATE.format(document.datePiece)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {vigilance.peutDeposer ? <DeposerPiece missionId={missionId} portage={vigilance.portage} aujourdhui={aujourdhui} /> : null}
    </div>
  );
}

function DeposerPiece({ missionId, portage, aujourdhui }: { missionId: string; portage: boolean; aujourdhui: string }) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const [date, setDate] = useState("");
  const [etat, envoyer, enCours] = useActionState(deposerPieceVigilanceAction.bind(null, missionId), null);
  // Une pièce partie : la date se vide AU RENDU (motif de React), pas dans un
  // effet qui ferait clignoter l'ancienne valeur.
  const [dernierEtat, setDernierEtat] = useState(etat);
  if (etat !== dernierEtat) {
    setDernierEtat(etat);
    if (etat?.succes) setDate("");
  }
  useEffect(() => {
    if (etat?.succes) {
      formulaire.current?.reset();
      router.refresh();
    }
  }, [etat, router]);
  const types = [
    { valeur: "ATTESTATION_VIGILANCE", libelle: "Attestation de vigilance URSSAF" },
    {
      valeur: "IMMATRICULATION",
      libelle: portage ? "Kbis de la société de portage" : "Preuve d'immatriculation (Kbis, avis SIRENE, carte d'artisan)",
    },
    ...(portage ? [{ valeur: "LISTE_SALARIES_ETRANGERS", libelle: "Liste des salariés étrangers" }] : []),
    { valeur: "ATTESTATION_FISCALE", libelle: "Attestation de régularité fiscale" },
    { valeur: "ATTESTATION_RC_PRO", libelle: "Attestation RC professionnelle" },
  ];
  return (
    <form ref={formulaire} action={envoyer} className="space-y-2 border-t border-bordure pt-3">
      <div className="flex flex-wrap items-end gap-2">
        <ListeChoix name="type" aria-label="Pièce" options={types} valeurInitiale="ATTESTATION_VIGILANCE" className="w-72" />
        <label className="flex flex-col gap-1 text-xs text-texte-doux">
          Date portée par la pièce
          <Champ type="date" name="datePiece" max={aujourdhui} value={date} onChange={(e) => setDate(e.target.value)} required className="w-44" />
        </label>
      </div>
      <ZoneDepot
        name="fichier"
        compacte
        desactive={enCours || !date}
        aria-label="Pièce de vigilance"
        texte={date ? "Choisir la pièce : elle part dès le choix" : "Saisissez d'abord la date de la pièce"}
        surChoix={(fichier) => {
          if (fichier) formulaire.current?.requestSubmit();
        }}
      />
      {etat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {etat.message}
        </p>
      ) : null}
    </form>
  );
}
