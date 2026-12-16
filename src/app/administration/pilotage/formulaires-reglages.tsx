"use client";

/**
 * Le réglage général, puis une ligne par personne : une case VIDE suit le
 * général. Le service valide et journalise ; l'écran ne fait que transmettre.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { JOURS_POINT_HEBDO } from "@/lib/referentiels";
import { cn } from "@/lib/utils";
import { modifierReglageGeneral, modifierSeuilsPersonnels } from "@/app/administration/pilotage/actions";

type Seuils = {
  seuilBesoinsPause: number | null;
  seuilRdvTroisSemaines: number | null;
  seuilAppelsParJour: number | null;
};

const COLONNES = [
  {
    cle: "seuilBesoinsPause",
    libelle: "Besoins ouverts qui mettent la prospection en pause",
    court: "Pause prospection (besoins)",
  },
  { cle: "seuilRdvTroisSemaines", libelle: "RDV minimum planifiés sur 3 semaines", court: "RDV sur 3 sem." },
  { cle: "seuilAppelsParJour", libelle: "Appels de prospection par jour", court: "Appels / jour" },
] as const;

/**
 * Lot 10d : les probabilités d'aboutir d'un besoin par étape, en pourcents.
 * Elles pondèrent les colonnes « RT & besoins » et le pipeline des tableaux
 * de bord. D+ (100 %) et Perdu (0 %) ne s'estiment pas : ils n'y sont pas.
 */
const PROBABILITES = [
  { cle: "probabiliteOuvert", libelle: "Besoin ouvert" },
  { cle: "probabiliteShoote", libelle: "CV envoyé au client" },
  { cle: "probabiliteRt", libelle: "RT" },
  { cle: "probabiliteRPlus", libelle: "R+" },
] as const;

type Probabilites = Record<(typeof PROBABILITES)[number]["cle"], number>;

const texte = (valeur: number | null | undefined) => (valeur === null || valeur === undefined ? "" : String(valeur));

export function FormulairesReglages({
  general,
  personnes,
}: {
  general: Seuils &
    Probabilites & {
      jourPointHebdo: number;
      annoncerOuverturesAuGroupe: boolean;
      joursReservationEchange: number;
      joursReservationSansReponse: number;
      plafondIaDollarsMois: number;
      alerteIaDollarsMois: number;
    };
  personnes: (Seuils & { id: string; nomComplet: string; intitulePoste: string | null })[];
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [valeurs, setValeurs] = useState({
    seuilBesoinsPause: texte(general.seuilBesoinsPause),
    seuilRdvTroisSemaines: texte(general.seuilRdvTroisSemaines),
    seuilAppelsParJour: texte(general.seuilAppelsParJour),
    jourPointHebdo: String(general.jourPointHebdo),
    probabiliteOuvert: String(general.probabiliteOuvert),
    probabiliteShoote: String(general.probabiliteShoote),
    probabiliteRt: String(general.probabiliteRt),
    probabiliteRPlus: String(general.probabiliteRPlus),
    joursReservationEchange: String(general.joursReservationEchange),
    joursReservationSansReponse: String(general.joursReservationSansReponse),
    plafondIaDollarsMois: String(general.plafondIaDollarsMois),
    alerteIaDollarsMois: String(general.alerteIaDollarsMois),
  });
  const [annoncerAuGroupe, setAnnoncerAuGroupe] = useState(general.annoncerOuverturesAuGroupe);
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  function enregistrerGeneral() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await modifierReglageGeneral({ ...valeurs, annoncerOuverturesAuGroupe: annoncerAuGroupe });
      setMessage(
        resultat.succes
          ? { ton: "succes", texte: resultat.message ?? "Enregistré." }
          : { ton: "danger", texte: resultat.message },
      );
      router.refresh();
    });
  }

  return (
    <>
      <Carte>
        <EnTeteCarte titre="Réglage général" sousTitre="Il vaut pour tous ceux qui n'ont pas de seuil personnel." />
        <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {COLONNES.map((colonne) => (
            <label key={colonne.cle} className="flex flex-col gap-1.5 text-sm text-texte-doux">
              {colonne.libelle}
              <Champ
                inputMode="numeric"
                value={valeurs[colonne.cle]}
                onChange={(evenement) => setValeurs({ ...valeurs, [colonne.cle]: evenement.target.value })}
              />
            </label>
          ))}
          <div className="flex flex-col gap-1.5 text-sm text-texte-doux">
            <span id="libelle-jour-point-hebdo">Jour du point hebdo</span>
            <ListeChoix
              aria-labelledby="libelle-jour-point-hebdo"
              options={JOURS_POINT_HEBDO}
              valeur={valeurs.jourPointHebdo}
              surChangement={(jour) => setValeurs({ ...valeurs, jourPointHebdo: jour })}
            />
          </div>
        </div>
        <div className="border-t border-bordure px-5 pt-4 pb-5">
          <p className="text-sm font-semibold text-texte">Probabilité qu&apos;un besoin aboutisse, par étape</p>
          <p className="mt-0.5 text-xs text-texte-doux">
            En pourcents. Elles font le montant pondéré de « RT &amp; besoins » des tableaux
            de bord. Démarré (D+) compte toujours pour 100 %, Perdu pour 0 %.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {PROBABILITES.map((probabilite) => (
              <label key={probabilite.cle} className="flex flex-col gap-1.5 text-sm text-texte-doux">
                {probabilite.libelle} (%)
                <Champ
                  inputMode="numeric"
                  value={valeurs[probabilite.cle]}
                  onChange={(evenement) => setValeurs({ ...valeurs, [probabilite.cle]: evenement.target.value })}
                />
              </label>
            ))}
          </div>
        </div>
        <div className="border-t border-bordure px-5 pt-4 pb-5">
          <p className="text-sm font-semibold text-texte">Pas de double appel</p>
          <p className="mt-0.5 text-xs text-texte-doux">
            Un contact avec qui un collègue a échangé lui est réservé : il sort du mode appel des autres, comptés
            depuis le dernier échange. Après un vrai échange, un rendez-vous pris ou une relance prévue plus loin
            prolonge la réservation jusqu&apos;à sa date. Un contact client n&apos;est jamais dans le mode appel.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Après un vrai échange (jours)
              <Champ
                inputMode="numeric"
                name="joursReservationEchange"
                value={valeurs.joursReservationEchange}
                onChange={(evenement) => setValeurs({ ...valeurs, joursReservationEchange: evenement.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Après un appel ou un message sans réponse (jours)
              <Champ
                inputMode="numeric"
                name="joursReservationSansReponse"
                value={valeurs.joursReservationSansReponse}
                onChange={(evenement) => setValeurs({ ...valeurs, joursReservationSansReponse: evenement.target.value })}
              />
            </label>
          </div>
        </div>
        <div className="border-t border-bordure px-5 pt-4 pb-5">
          <p className="text-sm font-semibold text-texte">Appels à Claude</p>
          <p className="mt-0.5 text-xs text-texte-doux">
            En dollars par mois, comme Anthropic facture. Plafond atteint, plus aucun appel ne part : le dossier de
            compétences et l&apos;ordre des profils reviennent à la lecture par les règles. L&apos;alerte s&apos;affiche
            dans Ma journée de qui gère les utilisateurs. Zéro coupe Claude.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Plafond mensuel ($)
              <Champ
                inputMode="numeric"
                name="plafondIaDollarsMois"
                value={valeurs.plafondIaDollarsMois}
                onChange={(evenement) => setValeurs({ ...valeurs, plafondIaDollarsMois: evenement.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Alerte à ($)
              <Champ
                inputMode="numeric"
                name="alerteIaDollarsMois"
                value={valeurs.alerteIaDollarsMois}
                onChange={(evenement) => setValeurs({ ...valeurs, alerteIaDollarsMois: evenement.target.value })}
              />
            </label>
          </div>
        </div>
        <div className="border-t border-bordure px-5 pt-4 pb-5">
          <label htmlFor="annoncerOuverturesAuGroupe" className="flex cursor-pointer items-start gap-3">
            <input
              id="annoncerOuverturesAuGroupe"
              type="checkbox"
              checked={annoncerAuGroupe}
              onChange={(evenement) => setAnnoncerAuGroupe(evenement.target.checked)}
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-marque"
            />
            <span>
              <span className="text-sm font-semibold text-texte">Annoncer les ouvertures de compte à tout le groupe</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-texte-doux">
                Décoché (par défaut), « Untel a ouvert le compte » ne s&apos;affiche qu&apos;aux personnes de la société du
                compte et à celles rattachées au Groupe : le nom d&apos;un client ne passe pas d&apos;une société à
                l&apos;autre. Coché, toutes les sociétés le reçoivent.
              </span>
            </span>
          </label>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-bordure px-5 py-3">
          {message ? (
            <p role={message.ton === "danger" ? "alert" : "status"} className={cn("text-xs", message.ton === "danger" ? "text-danger" : "text-succes")}>
              {message.texte}
            </p>
          ) : null}
          <Bouton type="button" variante="principal" taille="sm" disabled={enCours} onClick={enregistrerGeneral}>
            {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Enregistrer
          </Bouton>
        </div>
      </Carte>

      <Carte>
        <EnTeteCarte
          titre="Seuils personnels"
          sousTitre="Une case vide suit le réglage général ; le jour où il change, elle change avec lui."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-bordure">
                <th className="px-5 py-2 text-left text-xs font-medium tracking-wide text-texte-faible uppercase">Personne</th>
                {COLONNES.map((colonne) => (
                  <th key={colonne.cle} className="px-3 py-2 text-right text-xs font-medium tracking-wide text-texte-faible uppercase">
                    {colonne.court}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-bordure">
              {personnes.map((personne) => (
                <LignePersonne key={personne.id} personne={personne} general={general} />
              ))}
            </tbody>
          </table>
        </div>
      </Carte>
    </>
  );
}

function LignePersonne({
  personne,
  general,
}: {
  personne: Seuils & { id: string; nomComplet: string; intitulePoste: string | null };
  general: Seuils;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [valeurs, setValeurs] = useState({
    seuilBesoinsPause: texte(personne.seuilBesoinsPause),
    seuilRdvTroisSemaines: texte(personne.seuilRdvTroisSemaines),
    seuilAppelsParJour: texte(personne.seuilAppelsParJour),
  });
  const [erreur, setErreur] = useState<string | null>(null);
  const modifie = COLONNES.some((colonne) => valeurs[colonne.cle] !== texte(personne[colonne.cle]));

  function enregistrer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await modifierSeuilsPersonnels(personne.id, valeurs);
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  return (
    <tr>
      <td className="px-5 py-2">
        <span className="font-medium text-texte">{personne.nomComplet}</span>
        {personne.intitulePoste ? <span className="block text-xs text-texte-faible">{personne.intitulePoste}</span> : null}
        {erreur ? <span role="alert" className="block text-xs text-danger">{erreur}</span> : null}
      </td>
      {COLONNES.map((colonne) => (
        <td key={colonne.cle} className="px-3 py-1.5 text-right">
          <input
            inputMode="numeric"
            aria-label={`${colonne.libelle} — ${personne.nomComplet}`}
            value={valeurs[colonne.cle]}
            placeholder={texte(general[colonne.cle])}
            onChange={(evenement) => setValeurs({ ...valeurs, [colonne.cle]: evenement.target.value })}
            className="h-8 w-20 rounded-md border border-bordure bg-surface-haute px-2 text-right text-sm tabular-nums text-texte outline-none placeholder:text-texte-faible focus:border-marque"
          />
        </td>
      ))}
      <td className="px-3 py-1.5 text-right">
        <Bouton type="button" taille="sm" disabled={!modifie || enCours} onClick={enregistrer}>
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Enregistrer
        </Bouton>
      </td>
    </tr>
  );
}
