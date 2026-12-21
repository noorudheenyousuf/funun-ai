-- Remove saved "AI Notes" (the feature was dropped from the app).
-- Only rows tagged 'ai_note' are deleted; annotations, favorites and other
-- personal_notes rows are untouched. Take a backup first: npm run backup
DELETE FROM public.personal_notes
WHERE 'ai_note' = ANY (tags)
  AND NOT ('annotation' = ANY (tags))
  AND NOT ('favorite_book' = ANY (tags));
