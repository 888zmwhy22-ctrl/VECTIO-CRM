/**
 * La valeur d'un champ `<input type="datetime-local">` : « AAAA-MM-JJTHH:mm »,
 * en heure LOCALE (19/12/2026). Une date ISO (« …Z ») ne s'y met pas telle
 * quelle — le champ la refuserait, ou la décalerait du fuseau. Sert à
 * pré-remplir la date d'un rendez-vous lu dans l'agenda Outlook.
 */
export function versValeurDateHeure(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const deux = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}T${deux(d.getHours())}:${deux(d.getMinutes())}`;
}
