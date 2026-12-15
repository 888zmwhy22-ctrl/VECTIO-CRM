-- La transcription d'un appel Flunter et son résumé (15/12/2026, décision de
-- Louis) : deux colonnes texte facultatives, additives. L'audio n'est pas
-- stocké.
ALTER TABLE "activites" ADD COLUMN "transcriptFlunter" TEXT;
ALTER TABLE "activites" ADD COLUMN "resumeTranscriptFlunter" TEXT;
