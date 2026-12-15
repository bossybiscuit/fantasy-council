-- Finale picks v2: a placement chart (rank everyone still in the game), a separate
-- winner vote, and the final challenge winner. Old pick types stay for past seasons.
ALTER TABLE finale_predictions ADD COLUMN IF NOT EXISTS position int;

ALTER TABLE finale_predictions DROP CONSTRAINT IF EXISTS finale_predictions_pick_type_check;
ALTER TABLE finale_predictions ADD CONSTRAINT finale_predictions_pick_type_check
  CHECK (pick_type IN (
    'fifth_place', 'fourth_place', 'final_three', 'winner',
    'placement', 'final_challenge'
  ));
