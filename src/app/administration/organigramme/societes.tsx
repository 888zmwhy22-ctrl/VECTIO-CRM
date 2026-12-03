"use client";

/**
 * =============================================================================
 *  Les sociétés du groupe, dans l'organigramme (lot 9d, règle 32)
 * =============================================================================
 *  DES DONNÉES, PAS DU CODE : on ajoute une société ici, sans livraison. Son
 *  CODE est sa clé définitive — recopié sur chaque fiche et dans le journal —,
 *  son nom se renomme quand on veut. Chaque société a ses Founders référents :
 *  ceux qu'on nomme à qui découvre un compte déjà ouvert chez elle.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import type { OptionSimple } from "@/lib/options-formulaire";
import { enregistrerCoordonnees, enregistrerReferents, enregistrerUneSociete } from "@/app/administration/organigramme/actions";
import type { CoordonneesSociete } from "@/lib/services/societes";

type Societe = {
  code: string;
  nom: string;
  couvreLeGroupe: boolean;
  referents: { id: string }[];
  membres: number;
  coordonnees: CoordonneesSociete;
};

const CHAMPS_COORDONNEES: { nom: keyof CoordonneesSociete; libelle: string; exemple: string; large?: boolean }[] = [
  { nom: "raisonSociale", libelle: "Raison sociale", exemple: "VECTIO MISTRAL" },
  { nom: "formeJuridique", libelle: "Forme juridique et capital", exemple: "SAS au capital de 10 000 €" },
  { nom: "siren", libelle: "SIREN", exemple: "123 456 789" },
  { nom: "adresseSiege", libelle: "Adresse du siège", exemple: "12 rue …, 69002 Lyon", large: true },
  { nom: "representantNom", libelle: "Représentant légal", exemple: "Prénom NOM" },
  { nom: "representantQualite", libelle: "Sa qualité", exemple: "Président" },
];

/**
 * LOT 11b — LES COORDONNÉES LÉGALES, imprimées dans les contrats générés.
 * Une coordonnée vide s'y imprime « [à compléter] » : rien n'est inventé.
 */
function CoordonneesLegales({ societe }: { societe: Societe }) {
  const { enCours, message, envoyer } = useEnvoi();
  const manquantes = CHAMPS_COORDONNEES.filter((champ) => !societe.coordonnees[champ.nom]).length;
  return (
    <details className="rounded-md border border-bordure px-3 py-2" data-coordonnees-societe={societe.code}>
      <summary className="cursor-pointer text-xs text-texte-doux">
        Coordonnées légales{manquantes > 0 ? ` · ${manquantes} à compléter` : " · complètes"}
      </summary>
      <form
        action={(donnees) => envoyer(() => enregistrerCoordonnees(societe.code, donnees), "Coordonnées enregistrées.")}
        className="mt-3 grid gap-2 sm:grid-cols-3"
      >
        {CHAMPS_COORDONNEES.map((champ) => (
          <label key={champ.nom} className={`flex flex-col gap-1 text-xs text-texte-doux ${champ.large ? "sm:col-span-3" : ""}`}>
            {champ.libelle}
            <Champ name={champ.nom} placeholder={champ.nom === "raisonSociale" ? societe.nom : champ.exemple} defaultValue={societe.coordonnees[champ.nom] ?? ""} className="h-9 text-xs" />
          </label>
        ))}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <Bouton type="submit" disabled={enCours} className="h-9 text-xs">
            {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            Enregistrer les coordonnées
          </Bouton>
          <span className="text-xs text-texte-faible">Imprimées dans les contrats générés ; vides, elles s&apos;impriment « [à compléter] ».</span>
        </div>
      </form>
    </details>
  );
}

function useEnvoi() {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  function envoyer(appel: () => Promise<{ succes: boolean; message?: string }>, ok: string) {
    setMessage(null);
    demarrerTransition(async () => {
      const resultat = await appel();
      setMessage(resultat.succes ? { ok: true, texte: ok } : { ok: false, texte: resultat.message ?? "Refusé." });
      if (resultat.succes) router.refresh();
    });
  }
  return { enCours, message, envoyer };
}

function Message({ message }: { message: { ok: boolean; texte: string } | null }) {
  if (!message) return null;
  return (
    <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-xs text-succes" : "text-xs text-danger"}>
      {message.texte}
    </p>
  );
}

function LigneSociete({ societe, personnes }: { societe: Societe; personnes: OptionSimple[] }) {
  const { enCours, message, envoyer } = useEnvoi();
  return (
    <li className="space-y-2 px-5 py-4">
      <p className="text-sm">
        <strong>{societe.nom}</strong>{" "}
        <span className="text-xs text-texte-faible">
          code « {societe.code} » · {societe.membres} personne(s) rattachée(s)
          {societe.couvreLeGroupe ? " · ouvre toutes les sociétés, ne porte aucune affaire" : ""}
        </span>
      </p>
      <form
        action={(donnees) => envoyer(() => enregistrerReferents(societe.code, donnees), "Référents enregistrés.")}
        className="flex flex-wrap items-center gap-2"
      >
        <ListeChoix
          multiple
          name="utilisateurIds"
          aria-label={`Founders référents de ${societe.nom}`}
          options={optionsDeFiches(personnes)}
          valeurInitiale={societe.referents.map((referent) => referent.id)}
          placeholder="Founders référents…"
          className="min-w-[18rem] flex-1"
        />
        <Bouton type="submit" disabled={enCours} className="h-9 text-xs">
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          Enregistrer
        </Bouton>
      </form>
      <Message message={message} />
      {societe.couvreLeGroupe ? null : <CoordonneesLegales societe={societe} />}
    </li>
  );
}

export function SocietesDuGroupe({
  societes,
  personnes,
}: {
  societes: Societe[];
  /** Les personnes en poste, parmi lesquelles choisir les référents. */
  personnes: OptionSimple[];
}) {
  const { enCours, message, envoyer } = useEnvoi();
  const [generation, setGeneration] = useState(0);

  return (
    <div>
      <ul className="divide-y divide-bordure border-t border-bordure">
        {societes.map((societe) => (
          <LigneSociete key={societe.code} societe={societe} personnes={personnes} />
        ))}
      </ul>
      <form
        key={generation}
        action={(donnees) =>
          envoyer(async () => {
            const resultat = await enregistrerUneSociete(donnees);
            if (resultat.succes) setGeneration((valeur) => valeur + 1);
            return resultat;
          }, "Société enregistrée.")
        }
        className="flex flex-wrap items-end gap-2 border-t border-bordure px-5 py-4"
      >
        <Champ name="code" placeholder="code (ex. vectio-sud)" aria-label="Code de la société" className="h-9 w-48 text-xs" required />
        <Champ name="nom" placeholder="Nom affiché (ex. VECTIO SUD)" aria-label="Nom de la société" className="h-9 min-w-[14rem] flex-1 text-xs" required />
        <Bouton type="submit" disabled={enCours} className="h-9 text-xs">
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
          Ajouter ou renommer
        </Bouton>
        <p className="w-full text-xs text-texte-faible">
          Le code ne change plus jamais : il est recopié sur chaque fiche. Un code déjà pris renomme la société.
        </p>
      </form>
      <div className="px-5 pb-4">
        <Message message={message} />
      </div>
    </div>
  );
}
