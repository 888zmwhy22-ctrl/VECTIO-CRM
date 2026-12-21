"use client";

/**
 * 21/12/2026 (lot « Territoires », règle 96) : les départements réservés à
 * chaque BM, société par société. Stockés au département, montrés en ZONES
 * (« Occitanie », « Franche-Comté »). Un département déjà réservé à un autre
 * BM n'est pas proposé : on le retire d'abord de sa zone — le service le
 * refuserait de toute façon. Enregistré à chaque choix.
 */

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { fixerTerritoireDuBm } from "@/app/administration/territoires/actions";
import { DEPARTEMENTS } from "@/lib/regions";
import { zonesDe } from "@/lib/territoires";
import type { ReglageTerritoires } from "@/lib/services/reservations-territoire";

type Societe = ReglageTerritoires["societes"][number];

export function ReservationsTerritoire({ societes }: { societes: ReglageTerritoires["societes"] }) {
  return (
    <div className="flex flex-col gap-5 px-5 py-3" data-reservations-territoire="">
      {societes.map((societe) => (
        <section key={societe.code} data-territoires-societe={societe.code}>
          <h3 className="text-sm font-semibold text-texte">{societe.nom}</h3>
          {societe.bms.length === 0 ? (
            <p className="py-2 text-sm text-texte-doux">Aucune personne de votre équipe dans cette société.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-bordure">
              {societe.bms.map((bm) => (
                <LigneBm key={bm.id} societe={societe} bm={bm} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function LigneBm({ societe, bm }: { societe: Societe; bm: Societe["bms"][number] }) {
  const [valeur, setValeur] = useState(bm.departements);
  const [message, setMessage] = useState<{ succes: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  // Libres, ou déjà à lui : un département d'un autre BM ne se prend pas d'ici.
  const pris = new Set(societe.bms.filter((autre) => autre.id !== bm.id).flatMap((autre) => autre.departements));
  const options = DEPARTEMENTS.filter((departement) => !pris.has(departement.valeur));
  const zones = zonesDe(valeur);
  return (
    <li className="grid items-center gap-3 py-2 sm:grid-cols-[12rem_1fr_auto]" data-territoire-bm={bm.id}>
      <span className="text-sm font-medium text-texte">{bm.nom}</span>
      <div className="flex flex-col gap-1">
        <ListeChoix
          multiple
          aria-label={`Départements réservés à ${bm.nom} chez ${societe.nom}`}
          options={options}
          valeur={valeur}
          placeholder="Aucune zone réservée"
          surChangement={(departements) => {
            setValeur(departements);
            setMessage(null);
            demarrer(async () => {
              const resultat = await fixerTerritoireDuBm(societe.code, bm.id, departements);
              setMessage({ succes: resultat.succes, texte: resultat.message ?? "" });
              if (!resultat.succes) setValeur(bm.departements);
            });
          }}
        />
        {zones.length > 0 ? (
          <span className="text-xs text-texte-doux" data-zones-bm="">
            Zone : {zones.map((zone) => zone.nom).join(", ")}
          </span>
        ) : null}
      </div>
      <span role="status" className={message?.succes === false ? "text-xs text-danger" : "text-xs text-texte-doux"}>
        {enCours ? <Loader2 aria-hidden className="size-3 animate-spin" /> : message?.texte}
      </span>
    </li>
  );
}
