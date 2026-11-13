/**
 * =============================================================================
 *  Le fuseau horaire de l'application (lot 10f)
 * =============================================================================
 *  TOUT LE CALENDRIER DU CRM SE CALCULE EN HEURE LOCALE DU SERVEUR : la
 *  semaine de la grille d'activité et du point hebdo (du lundi au dimanche),
 *  le mois des objectifs, les échéances. `date-fns` lit l'heure locale.
 *
 *  Sur Azure, la machine tourne en UTC : sans réglage, la semaine se couperait
 *  le dimanche à 23 h (1 h en été) heure de Paris, et un appel passé le lundi
 *  à minuit et demi compterait dans la semaine d'avant — sans aucune erreur
 *  visible. `infra/main.bicep` pose donc `TZ=Europe/Paris`, et
 *  `src/instrumentation.ts` REFUSE DE DÉMARRER si le fuseau effectif est un
 *  autre : une application arrêtée se voit tout de suite, des chiffres décalés
 *  d'une heure ne se voient jamais.
 * =============================================================================
 */

export const FUSEAU_ATTENDU = "Europe/Paris";

/** Le fuseau que le moteur JavaScript applique réellement. */
export function fuseauEffectif(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Le message d'arrêt si le fuseau n'est pas le bon, `null` sinon. */
export function refusFuseau(effectif: string = fuseauEffectif()): string | null {
  if (effectif === FUSEAU_ATTENDU) return null;
  return [
    `VECTIO CRM refuse de démarrer : le fuseau horaire effectif est « ${effectif} », il doit être « ${FUSEAU_ATTENDU} ».`,
    "Les semaines (grille d'activité, point hebdo), les mois et les échéances se calculent en heure locale :",
    "dans un autre fuseau, ils seraient décalés sans que rien ne le signale.",
    `Remède : définir la variable d'environnement TZ=${FUSEAU_ATTENDU} (réglage d'application sur Azure,`,
    "déjà prévu dans infra/main.bicep), puis relancer. Voir docs/EXPLOITATION.md.",
  ].join("\n");
}

/**
 * ARRÊTE le processus si le fuseau n'est pas le bon. Appelée au démarrage du
 * serveur Node seulement (`src/instrumentation.ts`, par un import dynamique) :
 * le moteur « edge » n'a pas de processus à arrêter.
 */
export function exigerLeBonFuseau(): void {
  const refus = refusFuseau();
  if (!refus) return;
  console.error(refus);
  process.exit(1);
}
