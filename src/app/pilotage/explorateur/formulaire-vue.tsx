"use client";

/**
 * Mettre la vue courante de côté, sous un nom.
 *
 * ON N'ENREGISTRE QUE L'ADRESSE, pas les données : une vue est un lien, donc
 * elle reste juste quand les chiffres changent. C'est aussi ce qui permet de
 * la partager en copiant la barre d'adresse — l'enregistrement sert à la
 * retrouver dans le menu, pas à la transmettre.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { mettreLaVueDeCote } from "./actions";

export function FormulaireVue({ requete }: { requete: string }) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  function enregistrer() {
    if (nom.trim() === "") return;
    setMessage(null);

    demarrerTransition(async () => {
      const resultat = await mettreLaVueDeCote(requete, nom);
      if (!resultat.succes) {
        setMessage(resultat.message);
        return;
      }
      setNom("");
      setOuvert(false);
      router.refresh();
    });
  }

  if (!ouvert) {
    return (
      <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(true)}>
        <Save className="size-4" />
        Mettre de côté
      </Bouton>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Champ
          value={nom}
          onChange={(evenement) => setNom(evenement.target.value)}
          placeholder="Nom de la vue"
          maxLength={80}
          aria-label="Nom de la vue"
          className="max-w-[14rem]"
        />
        <Bouton
          type="button"
          variante="principal"
          taille="sm"
          onClick={enregistrer}
          disabled={enCours || nom.trim() === ""}
        >
          {enCours ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Enregistrer
        </Bouton>
        <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
          Annuler
        </Bouton>
      </div>
      {message ? <p className="text-xs text-danger">{message}</p> : null}
    </div>
  );
}
