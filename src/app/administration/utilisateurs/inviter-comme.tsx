"use client";

/**
 * =============================================================================
 *  « Inviter comme… » un collègue (audit « moins de clics », ligne 14)
 * =============================================================================
 *  Un geste depuis la ligne : prénom, nom, adresse, et l'habilitation (celle
 *  du collègue par défaut). Responsable, agence et sociétés sont recopiés par
 *  le SERVICE (`inviterCommeCollegue`), qui repasse par `inviterUtilisateur` :
 *  une habilitation réservée est refusée là, et le refus s'affiche ici. Le
 *  formulaire complet reste à un clic (« Créer comme… »).
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, UserPlus, X } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { inviterCommeCollegueAction } from "@/app/administration/utilisateurs/actions";

export function InviterComme({
  modeleId,
  nomModele,
  habilitationId,
  habilitations,
}: {
  modeleId: string;
  nomModele: string;
  habilitationId: string | null;
  habilitations: { id: string; nom: string; attribuable: boolean }[];
}) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [choisie, setChoisie] = useState(habilitationId ?? "");
  const [enCours, demarrer] = useTransition();
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  if (!ouvert) {
    return (
      <>
      <button
        type="button"
        onClick={() => {
          setOuvert(true);
          setRetour(null);
        }}
        className="inline-flex items-center gap-1 text-marque-texte hover:underline"
        data-inviter-comme={modeleId}
      >
        <UserPlus className="size-3" />
        Inviter comme…
      </button>
      {retour?.ok ? (
        <span role="status" className="text-xs text-succes" data-invitation-faite="">
          {retour.texte}
        </span>
      ) : null}
      </>
    );
  }

  function envoyer(donnees: FormData) {
    demarrer(async () => {
      const resultat = await inviterCommeCollegueAction(modeleId, {
        prenom: String(donnees.get("prenom") ?? ""),
        nom: String(donnees.get("nom") ?? ""),
        email: String(donnees.get("email") ?? ""),
        habilitationId: choisie,
      });
      if (!resultat.succes) {
        setRetour({ ok: false, texte: resultat.message });
        return;
      }
      setRetour({ ok: true, texte: "Invitation enregistrée : la personne pourra se connecter avec son compte Microsoft." });
      setOuvert(false);
      router.refresh();
    });
  }

  const champ = "h-8 rounded-lg border border-bordure bg-surface-basse px-2 text-sm text-texte focus:border-marque focus:outline-none";
  return (
    <form
      action={envoyer}
      className="mt-2 flex w-full flex-col gap-2 rounded-xl border border-bordure bg-surface-basse p-3"
      data-formulaire-inviter-comme=""
    >
      <p className="text-xs text-texte-doux">
        Même responsable, même agence, mêmes sociétés que {nomModele}.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input name="prenom" aria-label="Prénom" placeholder="Prénom" required className={champ} />
        <input name="nom" aria-label="Nom" placeholder="Nom" required className={champ} />
        <input name="email" type="email" aria-label="Adresse email" placeholder="prenom.nom@…" required className={`${champ} sm:col-span-2`} />
      </div>
      <ListeChoix
        aria-label="Habilitation"
        options={habilitations.map((h) => ({ valeur: h.id, libelle: h.nom, desactive: !h.attribuable }))}
        valeur={choisie}
        surChangement={setChoisie}
        placeholder="Habilitation"
      />
      {retour && !retour.ok ? (
        <p role="alert" className="text-xs text-danger">
          {retour.texte}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Bouton type="submit" variante="principal" taille="sm" disabled={enCours}>
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
          Inviter
        </Bouton>
        <Link href={`/administration/utilisateurs/nouveau?comme=${modeleId}`} className="text-xs text-marque-texte hover:underline">
          Formulaire complet
        </Link>
        <button type="button" onClick={() => setOuvert(false)} aria-label="Annuler" className="ml-auto rounded p-1 text-texte-faible hover:text-texte">
          <X className="size-3.5" />
        </button>
      </div>
    </form>
  );
}
