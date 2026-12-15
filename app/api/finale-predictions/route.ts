import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

type Body = {
  league_id: string;
  episode_id: string;
  /** Placement chart: position 1 = winner, then 2nd, 3rd, ... */
  placements?: { player_id: string; position: number }[];
  winner?: string | null;
  final_challenge?: string | null;
};

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body: Body = await request.json();
  if (!body.league_id || !body.episode_id) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  // Verify the episode is the finale
  const db = createServiceClient();
  const { data: episode } = await db
    .from("episodes")
    .select("is_finale, prediction_deadline")
    .eq("id", body.episode_id)
    .single();
  if (!episode?.is_finale) {
    return NextResponse.json({ error: "Episode is not a finale" }, { status: 400 });
  }
  if (episode.prediction_deadline && new Date() > new Date(episode.prediction_deadline)) {
    return NextResponse.json({ error: "Prediction deadline has passed" }, { status: 400 });
  }

  // Find the user's team in this league
  const { data: team } = await supabase
    .from("teams")
    .select("id")
    .eq("league_id", body.league_id)
    .eq("user_id", user.id)
    .single();
  if (!team) return NextResponse.json({ error: "No team found" }, { status: 403 });

  const placements = (body.placements || []).filter((p) => p.player_id && p.position > 0);
  const positions = new Set(placements.map((p) => p.position));
  const pickedPlayers = new Set(placements.map((p) => p.player_id));
  if (positions.size !== placements.length || pickedPlayers.size !== placements.length) {
    return NextResponse.json(
      { error: "Each castaway and each placement can only be used once" },
      { status: 400 }
    );
  }

  // Replace this team's finale picks for the episode
  await db
    .from("finale_predictions")
    .delete()
    .eq("league_id", body.league_id)
    .eq("episode_id", body.episode_id)
    .eq("team_id", team.id);

  const now = new Date().toISOString();
  const base = {
    league_id: body.league_id,
    episode_id: body.episode_id,
    team_id: team.id,
    points_allocated: 0,
    locked_at: now,
  };

  type Row = Database["public"]["Tables"]["finale_predictions"]["Insert"];
  const rows: Row[] = placements.map((p) => ({
    ...base,
    pick_type: "placement",
    player_id: p.player_id,
    position: p.position,
  }));

  if (body.winner) {
    rows.push({ ...base, pick_type: "winner", player_id: body.winner });
  }
  if (body.final_challenge) {
    rows.push({ ...base, pick_type: "final_challenge", player_id: body.final_challenge });
  }

  if (rows.length > 0) {
    const { error } = await db.from("finale_predictions").insert(rows);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, count: rows.length });
}
