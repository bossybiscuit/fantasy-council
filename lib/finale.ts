import type { Json } from "@/types/database";

// Finale picks: a placement chart (rank everyone left in the game), a separate
// winner vote, and the final challenge winner. The weekly title pick and the
// Survivor Pool are unchanged on finale night.

export const FINALE_DEFAULTS = {
  FINALE_PLACEMENT_POINTS: 5,
  FINALE_WINNER_POINTS: 10,
  FINAL_CHALLENGE_POINTS: 5,
} as const;

export type FinaleSettings = {
  placementPoints: number;
  winnerPoints: number;
  finalChallengePoints: number;
};

export function getFinaleSettings(scoring_config: Json | null | undefined): FinaleSettings {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = (scoring_config as Record<string, any>) || {};
  return {
    placementPoints: c.FINALE_PLACEMENT_POINTS ?? FINALE_DEFAULTS.FINALE_PLACEMENT_POINTS,
    winnerPoints: c.FINALE_WINNER_POINTS ?? FINALE_DEFAULTS.FINALE_WINNER_POINTS,
    finalChallengePoints: c.FINAL_CHALLENGE_POINTS ?? FINALE_DEFAULTS.FINAL_CHALLENGE_POINTS,
  };
}

export type Placement = { player_id: string; position: number };

export type FinalePickRow = {
  pick_type: string;
  player_id: string;
  position: number | null;
  points_allocated: number;
};

export type FinaleResult = {
  /** Actual finish order: position (1 = winner) → player_id */
  placements: Placement[];
  winner_player: string | null;
  final_challenge_winner: string | null;
  /** Legacy fields, still graded for seasons that used them */
  fifth_place_player?: string | null;
  fourth_place_player?: string | null;
  final_three_players?: string[];
};

/** Points a single finale pick earns against the actual result. */
export function scoreFinalePick(
  pick: FinalePickRow,
  result: FinaleResult,
  settings: FinaleSettings
): number {
  switch (pick.pick_type) {
    case "placement": {
      const actual = result.placements.find((p) => p.position === pick.position);
      return actual && actual.player_id === pick.player_id ? settings.placementPoints : 0;
    }
    case "winner":
      return result.winner_player && pick.player_id === result.winner_player
        ? settings.winnerPoints
        : 0;
    case "final_challenge":
      return result.final_challenge_winner && pick.player_id === result.final_challenge_winner
        ? settings.finalChallengePoints
        : 0;
    // ── Legacy pick types (Season 50 style) ──
    case "fifth_place":
      return result.fifth_place_player && pick.player_id === result.fifth_place_player
        ? pick.points_allocated
        : 0;
    case "fourth_place":
      return result.fourth_place_player && pick.player_id === result.fourth_place_player
        ? pick.points_allocated
        : 0;
    case "final_three":
      return (result.final_three_players || []).includes(pick.player_id) ? 2 : 0;
    default:
      return 0;
  }
}

/** Grade every finale pick in a league. Returns how many rows were updated. */
export async function gradeFinalePicks(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  league: { id: string; scoring_config: Json },
  episode_id: string,
  result: FinaleResult
): Promise<number> {
  const { data: picks } = await db
    .from("finale_predictions")
    .select("id, pick_type, player_id, position, points_allocated")
    .eq("league_id", league.id)
    .eq("episode_id", episode_id);

  const settings = getFinaleSettings(league.scoring_config);
  const updates = (picks || []).map((pick: FinalePickRow & { id: string }) =>
    db
      .from("finale_predictions")
      .update({ points_earned: scoreFinalePick(pick, result, settings) })
      .eq("id", pick.id)
  );
  await Promise.all(updates);
  return updates.length;
}

export const ORDINALS = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];

export function ordinal(position: number): string {
  return ORDINALS[position] ?? `${position}th`;
}
