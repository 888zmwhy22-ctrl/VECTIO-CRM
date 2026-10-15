"use client";

/**
 * =============================================================================
 *  Entretiens internes (EC) d'un candidat
 * =============================================================================
 *  Chaque EC dit qui l'a mené, ce qui s'est dit, et l'avis : « go » ouvre
 *  l'étape suivante, « no go » écarte le candidat (avec son motif, qui nourrit
 *  le tableau de bord). Le formulaire propose par défaut le niveau de l'étape
 *  où se trouve le candidat.
 * =============================================================================
 */

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, Plus } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte, Selecteur, ZoneTexte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { AVIS_ENTRETIEN, MOTIFS_NO_GO, NIVEAUX_ENTRETIEN, lireReferentiel } from "@/lib/referentiels";
import { formaterDateHeure } from "@/lib/utils";
import type { OptionSimple } from "@/lib/options-formulaire";
import { enregistrerEntretien } from "@/app/candidats/actions";

export type EntretienAffiche = {
  id: string;
  niveau: number;
  dateEntretien: Date;
  compteRendu: string;
  avis: string;
  motifNoGo: string | null;
  intervieweur: string | null;
};

export function EntretiensCandidat({
  candidatId,
  entretiens,
  utilisateurs,
  niveauParDefaut,
  utilisateurCourantId,
  lectureSeule,
}: {
  candidatId: string;
  entretiens: EntretienAffiche[];
  utilisateurs: OptionSimple[];
  /** Niveau de l'étape où se trouve le candidat (1 en EC1…), 0 avant EC1. */
  niveauParDefaut: number;
  utilisateurCourantId: string | null;
  lectureSeule: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);

  return (
    <Carte>
      <EnTeteCarte
        titre="Entretiens internes"
        sousTitre={entretiens.length > 0 ? `${entretiens.length} EC` : "Aucun EC enregistré"}
        action={
          lectureSeule || niveauParDefaut === 0 || ouvert ? undefined : (
            <button
              type="button"
              onClick={() => setOuvert(true)}
              className="flex items-center gap-1 text-xs text-marque-300 transition-colors hover:text-marque-100"
            >
              <Plus className="size-3" />
              Enregistrer un EC
            </button>
          )
        }
      />

      {ouvert ? (
        <FormulaireEntretien
          candidatId={candidatId}
          utilisateurs={utilisateurs}
          niveauParDefaut={niveauParDefaut}
          utilisateurCourantId={utilisateurCourantId}
          onTermine={() => setOuvert(false)}
        />
      ) : null}

      {niveauParDefaut === 0 && entretiens.length === 0 ? (
        <p className="p-5 text-sm text-texte-faible">
          Les EC s&apos;enregistrent une fois le candidat passé en EC1.
        </p>
      ) : (
        <ul className="divide-y divide-bordure">
          {entretiens.map((entretien) => {
            const avis = lireReferentiel(AVIS_ENTRETIEN, entretien.avis);
            return (
              <li key={entretien.id} className="px-5 py-3">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold">EC{entretien.niveau}</span>
                  <Badge ton={avis.ton} petit>
                    {avis.libelle}
                  </Badge>
                  {entretien.motifNoGo ? (
                    <span className="text-xs text-danger">
                      {lireReferentiel(MOTIFS_NO_GO, entretien.motifNoGo).libelle}
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-[11px] text-texte-faible">
                  {formaterDateHeure(entretien.dateEntretien)}
                  {entretien.intervieweur ? ` · mené par ${entretien.intervieweur}` : ""}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                  {entretien.compteRendu}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Carte>
  );
}

function FormulaireEntretien({
  candidatId,
  utilisateurs,
  niveauParDefaut,
  utilisateurCourantId,
  onTermine,
}: {
  candidatId: string;
  utilisateurs: OptionSimple[];
  niveauParDefaut: number;
  utilisateurCourantId: string | null;
  onTermine: () => void;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(enregistrerEntretien.bind(null, candidatId), null);
  const [avis, setAvis] = useState("GO");
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  useEffect(() => {
    if (etat?.succes) {
      router.refresh();
      onTermine();
    }
  }, [etat, router, onTermine]);

  const maintenant = new Date();
  maintenant.setMinutes(maintenant.getMinutes() - maintenant.getTimezoneOffset());

  return (
    <form action={envoyer} className="border-b border-bordure bg-surface-basse">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-x-4 gap-y-3 p-5 sm:grid-cols-2">
        <ChampFormulaire id="niveau" libelle="Entretien" obligatoire erreurs={erreurs?.niveau}>
          <Selecteur id="niveau" name="niveau" defaultValue={String(Math.min(niveauParDefaut, NIVEAUX_ENTRETIEN))}>
            {Array.from({ length: NIVEAUX_ENTRETIEN }, (_, index) => index + 1).map((niveau) => (
              <option key={niveau} value={niveau}>
                EC{niveau}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>
        <ChampFormulaire id="dateEntretien" libelle="Date" obligatoire erreurs={erreurs?.dateEntretien}>
          <Champ id="dateEntretien" name="dateEntretien" type="datetime-local" defaultValue={maintenant.toISOString().slice(0, 16)} required />
        </ChampFormulaire>
        <ChampFormulaire id="intervieweurId" libelle="Mené par" obligatoire erreurs={erreurs?.intervieweurId}>
          <Selecteur id="intervieweurId" name="intervieweurId" defaultValue={utilisateurCourantId ?? ""} required>
            <option value="">Choisir…</option>
            {utilisateurs.map((utilisateur) => (
              <option key={utilisateur.id} value={utilisateur.id}>
                {utilisateur.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>
        <ChampFormulaire id="avis" libelle="Avis" obligatoire erreurs={erreurs?.avis}>
          <Selecteur id="avis" name="avis" value={avis} onChange={(e) => setAvis(e.target.value)}>
            {AVIS_ENTRETIEN.map((entree) => (
              <option key={entree.valeur} value={entree.valeur}>
                {entree.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>
        {avis === "NO_GO" ? (
          <ChampFormulaire id="motifNoGo" libelle="Motif du no go" obligatoire erreurs={erreurs?.motifNoGo}>
            <Selecteur id="motifNoGo" name="motifNoGo" defaultValue="" required>
              <option value="">Choisir…</option>
              {MOTIFS_NO_GO.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>
        ) : null}
        <ChampFormulaire id="compteRendu" libelle="Compte rendu" obligatoire className="sm:col-span-2" erreurs={erreurs?.compteRendu}>
          <ZoneTexte id="compteRendu" name="compteRendu" rows={4} required />
        </ChampFormulaire>
      </div>
      <div className="flex justify-end gap-2 px-5 pb-4">
        <button type="button" onClick={onTermine} className="text-xs text-texte-doux hover:text-texte">
          Annuler
        </button>
        <BoutonEnvoi />
      </div>
    </form>
  );
}

function BoutonEnvoi() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" taille="sm" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      Enregistrer l&apos;EC
    </Bouton>
  );
}
