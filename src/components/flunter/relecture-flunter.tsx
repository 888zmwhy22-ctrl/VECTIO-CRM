"use client";

/**
 * La relecture des appels Flunter, APRÈS l'affichage (11/12/2026, temps de
 * rendu). Ma journée et le Mode appel s'affichent tout de suite avec ce qui
 * est déjà importé ; au montage, ce composant demande la relecture (action
 * serveur, attendue jusqu'au bout) et, si des appels ont été lus, rafraîchit
 * la page : appels, statuts, « RDV pris via Flunter à confirmer » apparaissent
 * alors, calculés par les mêmes services. Seul le MOMENT change.
 *
 * Une fois par montage. La base refuse de toute façon une seconde lecture
 * avant cinq minutes (`lectures_flunter`, règle 25). Rien ne s'affiche.
 */

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { relireMesAppelsFlunter } from "@/app/journee/actions";

export function RelectureFlunter() {
  const router = useRouter();
  const demandee = useRef(false);

  useEffect(() => {
    if (demandee.current) return;
    demandee.current = true;
    let actif = true;
    relireMesAppelsFlunter()
      .then((relu) => {
        if (relu && actif) router.refresh();
      })
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, [router]);

  return null;
}
