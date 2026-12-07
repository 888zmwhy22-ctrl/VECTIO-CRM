-- Lot 14 — Pas de double appel.
-- Les deux délais de réservation, réglables dans Réglages du pilotage.
ALTER TABLE "parametres_pilotage" ADD COLUMN "joursReservationEchange" INTEGER NOT NULL DEFAULT 90;
ALTER TABLE "parametres_pilotage" ADD COLUMN "joursReservationSansReponse" INTEGER NOT NULL DEFAULT 14;

-- Les libérations décidées à la main : la réservation elle-même se calcule.
CREATE TABLE "liberations_reservations" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "reservationDeId" TEXT,
    "libereParId" TEXT,
    "libereLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "liberations_reservations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "liberations_reservations_contactId_libereLe_idx" ON "liberations_reservations"("contactId", "libereLe");
ALTER TABLE "liberations_reservations" ADD CONSTRAINT "liberations_reservations_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "liberations_reservations" ADD CONSTRAINT "liberations_reservations_reservationDeId_fkey" FOREIGN KEY ("reservationDeId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "liberations_reservations" ADD CONSTRAINT "liberations_reservations_libereParId_fkey" FOREIGN KEY ("libereParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- La permission de libérer la réservation de n'importe qui : COSMIC FOUNDER seul.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_lib_res_' || md5(h."id"), h."id", 'LIBERER_RESERVATIONS'
FROM "habilitations" h
WHERE h."verrouillee" = true
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
