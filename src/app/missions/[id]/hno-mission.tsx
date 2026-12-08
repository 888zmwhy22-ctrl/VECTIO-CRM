"use client";

/**
 * LOT A — LES HNO D'UNE MISSION, au plus simple (décision de Louis du
 * 08/12/2026) : un bouton « + HNO », puis, pour un mois, ce qui est facturé en
 * plus au client et payé en plus à l'intervenant, avec un commentaire
 * facultatif. Sans aucune ligne, la section n'existe pas : seul le bouton se
 * voit. Le service vérifie le droit et journalise (règle 15) ; l'écran
 * transmet.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { enregistrerHnoDuMois } from "@/app/missions/actions";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";

export type HnoAffichee = {
  id: string;
  mois: string;
  factureEnPlusCentimes: number;
  payeEnPlusCentimes: number;
  commentaire: string | null;
};

/** 40000 → « 400 », 12550 → « 125,5 » : ce qu'on relit dans le champ. */
function enSaisie(centimes: number): string {
  return centimes === 0 ? "" : String(centimes / 100).replace(".", ",");
}

function enEuros(centimes: number): string {
  return `${(centimes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €`;
}

/** « 2026-03 » → « mars 2026 ». */
export function libelleMoisHno(mois: string): string {
  const [annee, numero] = mois.split("-").map(Number);
  return new Date(annee, numero - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

export function HnoMission({
  missionId,
  lignes,
  moisPossibles,
  peutSaisir,
}: {
  missionId: string;
  lignes: readonly HnoAffichee[];
  /** Les mois proposés, du plus récent au plus ancien : depuis le démarrage. */
  moisPossibles: readonly string[];
  peutSaisir: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [ouvert, setOuvert] = useState(false);
  const [mois, setMois] = useState(moisPossibles[0] ?? "");
  const [facture, setFacture] = useState("");
  const [paye, setPaye] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  // Une ligne à zéro sans commentaire a été neutralisée : elle ne se montre plus.
  const visibles = lignes.filter((l) => l.factureEnPlusCentimes !== 0 || l.payeEnPlusCentimes !== 0 || l.commentaire);
  const options: OptionChoix[] = moisPossibles.map((m) => ({ valeur: m, libelle: libelleMoisHno(m) }));

  function choisirMois(m: string) {
    setMois(m);
    const existante = lignes.find((l) => l.mois === m);
    setFacture(existante ? enSaisie(existante.factureEnPlusCentimes) : "");
    setPaye(existante ? enSaisie(existante.payeEnPlusCentimes) : "");
    setCommentaire(existante?.commentaire ?? "");
  }

  function ouvrir(m?: string) {
    setMessage(null);
    setOuvert(true);
    choisirMois(m ?? moisPossibles[0] ?? "");
  }

  function enregistrer() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await enregistrerHnoDuMois(missionId, {
        mois,
        factureEnPlus: facture,
        payeEnPlus: paye,
        commentaire,
      });
      if (!resultat.succes) {
        setMessage({ ok: false, texte: resultat.message });
        return;
      }
      setMessage({ ok: true, texte: `HNO de ${libelleMoisHno(mois)} enregistrées.` });
      setOuvert(false);
      router.refresh();
    });
  }

  const formulaire = ouvert ? (
    <div className="flex flex-wrap items-end gap-3 border-t border-bordure p-5" data-formulaire-hno>
      <label className="flex flex-col gap-1 text-xs text-texte-doux">
        Mois
        <ListeChoix aria-label="Mois" options={options} valeur={mois} surChangement={choisirMois} className="w-44" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-texte-doux">
        Facturé en plus au client (€)
        <Champ inputMode="decimal" value={facture} onChange={(e) => setFacture(e.target.value)} placeholder="0" className="w-40" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-texte-doux">
        Payé en plus à l&apos;intervenant (€)
        <Champ inputMode="decimal" value={paye} onChange={(e) => setPaye(e.target.value)} placeholder="0" className="w-40" />
      </label>
      <label className="flex min-w-60 flex-1 flex-col gap-1 text-xs text-texte-doux">
        Commentaire (facultatif)
        <Champ value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Astreintes du week-end du 14" />
      </label>
      <div className="flex gap-2">
        <Bouton variante="principal" onClick={enregistrer} disabled={enCours || !mois}>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
          Enregistrer
        </Bouton>
        <Bouton onClick={() => setOuvert(false)} disabled={enCours}>
          Annuler
        </Bouton>
      </div>
    </div>
  ) : null;

  const retour = message ? (
    <p role={message.ok ? "status" : "alert"} className={`px-5 pb-4 text-sm ${message.ok ? "text-succes" : "text-danger"}`}>
      {message.texte}
    </p>
  ) : null;

  // AUCUNE HNO : la section n'existe pas, seul le bouton se voit.
  if (visibles.length === 0) {
    if (!peutSaisir || moisPossibles.length === 0) return null;
    return (
      <div className="xl:col-span-2" data-hno-mission>
        {ouvert ? (
          <Carte>
            <EnTeteCarte titre="HNO" sousTitre="Heures non ouvrées : ce qui est facturé et payé en plus, par mois." />
            {formulaire}
            {retour}
          </Carte>
        ) : (
          <>
            <Bouton onClick={() => ouvrir()} aria-label="Ajouter des HNO">
              <Plus className="size-4" /> HNO
            </Bouton>
            {retour}
          </>
        )}
      </div>
    );
  }

  const totalFacture = visibles.reduce((t, l) => t + l.factureEnPlusCentimes, 0);
  const totalPaye = visibles.reduce((t, l) => t + l.payeEnPlusCentimes, 0);
  return (
    <Carte className="xl:col-span-2" data-hno-mission>
      <EnTeteCarte
        titre="HNO"
        sousTitre="Heures non ouvrées : ajoutées au CA, au coût et à la marge estimés du mois."
        action={
          peutSaisir && !ouvert && moisPossibles.length > 0 ? (
            <Bouton onClick={() => ouvrir()} aria-label="Ajouter des HNO">
              <Plus className="size-4" /> HNO
            </Bouton>
          ) : undefined
        }
      />
      <div className="overflow-x-auto px-5 pb-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-texte-faible">
              <th className="pb-2 pr-3 font-medium">Mois</th>
              <th className="pb-2 pr-3 text-right font-medium">Facturé en plus</th>
              <th className="pb-2 pr-3 text-right font-medium">Payé en plus</th>
              <th className="pb-2 pr-3 text-right font-medium">Marge en plus</th>
              <th className="pb-2 pr-3 font-medium">Commentaire</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody>
            {visibles.map((l) => (
              <tr key={l.id} className="border-t border-bordure">
                <td className="py-2 pr-3 capitalize text-texte">{libelleMoisHno(l.mois)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{enEuros(l.factureEnPlusCentimes)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{enEuros(l.payeEnPlusCentimes)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{enEuros(l.factureEnPlusCentimes - l.payeEnPlusCentimes)}</td>
                <td className="py-2 pr-3 text-texte-doux">{l.commentaire ?? ""}</td>
                <td className="py-2 text-right">
                  {peutSaisir && moisPossibles.includes(l.mois) ? (
                    <Bouton taille="sm" onClick={() => ouvrir(l.mois)}>
                      Corriger
                    </Bouton>
                  ) : null}
                </td>
              </tr>
            ))}
            {visibles.length > 1 ? (
              <tr className="border-t border-bordure font-semibold">
                <td className="py-2 pr-3">Total</td>
                <td className="py-2 pr-3 text-right tabular-nums">{enEuros(totalFacture)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{enEuros(totalPaye)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{enEuros(totalFacture - totalPaye)}</td>
                <td colSpan={2} />
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {formulaire}
      {retour}
    </Carte>
  );
}
