import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import PredictionsForm from "./PredictionsForm";
import PageHeader from "@/components/ui/PageHeader";
import EmptyState from "@/components/ui/EmptyState";
import { formatDate } from "@/lib/utils";
import PastPredictionsAccordion from "./PastPredictionsAccordion";
import { LeagueWideTable } from "./LeagueWideTable";
import SurvivorPoolPicker from "./SurvivorPoolPicker";
import {
  computeTeamStreaks,
  getSurvivorPoolSettings,
  isSurvivorPoolEnabled,
  type PoolPick,
} from "@/lib/survivor-pool";
import { hasTitlePick, hasWeeklyPredictions } from "@/lib/league-format";
import TitlePickCard from "./TitlePickCard";
import { getScoringValues } from "@/lib/scoring";
import { getFinaleSettings } from "@/lib/finale";
import WinnerPickCard from "./WinnerPickCard";
import {
  WINNER_PICK_CATEGORY,
  isWinnerPickClosed,
  isWinnerPickEnabled,
  winnerPickPoints,
} from "@/lib/winner-pick";

export const dynamic = "force-dynamic";

export default async function PredictionsPage({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}) {
  const { leagueId } = await params;
  const supabase = await createClient();
  const db = createServiceClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: league } = await supabase
    .from("leagues")
    .select("*, seasons(*)")
    .eq("id", leagueId)
    .single();

  if (!league) redirect("/dashboard");

  const { data: myTeam } = await supabase
    .from("teams")
    .select("*")
    .eq("league_id", leagueId)
    .eq("user_id", user.id)
    .single();

  if (!myTeam) redirect(`/leagues/${leagueId}`);

  const season = league.seasons as any;

  // All teams in this league
  const { data: allTeams } = await db
    .from("teams")
    .select("id, name, user_id")
    .eq("league_id", leagueId)
    .order("name");

  // Get upcoming (unscored) episode
  const { data: nextEpisode } = await supabase
    .from("episodes")
    .select("*")
    .eq("season_id", season.id)
    .eq("is_scored", false)
    .order("episode_number")
    .limit(1)
    .single();

  // Get active players (for submission form)
  const { data: players } = await supabase
    .from("players")
    .select("*")
    .eq("season_id", season.id)
    .eq("is_active", true)
    .order("name");

  // Current user's existing predictions & title pick for next episode
  const { data: existingPredictions } = nextEpisode
    ? await supabase
        .from("predictions")
        .select("*")
        .eq("league_id", leagueId)
        .eq("episode_id", nextEpisode.id)
        .eq("team_id", myTeam.id)
    : { data: [] };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: existingTitlePick } = nextEpisode
    ? await (supabase as any)
        .from("title_picks")
        .select("player_id, is_host_pick")
        .eq("league_id", leagueId)
        .eq("episode_id", nextEpisode.id)
        .eq("team_id", myTeam.id)
        .maybeSingle()
    : { data: null };

  // Current user's existing finale picks (only relevant if nextEpisode.is_finale)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: existingFinalePicks } = nextEpisode && (nextEpisode as any).is_finale
    ? await (db as any)
        .from("finale_predictions")
        .select("pick_type, player_id, position, points_allocated")
        .eq("league_id", leagueId)
        .eq("episode_id", nextEpisode.id)
        .eq("team_id", myTeam.id)
    : { data: [] };

  // All teams' finale picks for the current episode (only relevant when is_finale)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: allEpisodeFinalePicks } = nextEpisode && (nextEpisode as any).is_finale
    ? await (db as any)
        .from("finale_predictions")
        .select("team_id, pick_type, player_id, position, points_allocated, points_earned, players(name)")
        .eq("league_id", leagueId)
        .eq("episode_id", nextEpisode.id)
    : { data: [] };

  // All teams' predictions for the current episode (for States A/B/C)
  const { data: allEpisodePredictions } = nextEpisode
    ? await db
        .from("predictions")
        .select("team_id, player_id, points_allocated, points_earned, locked_at, players(name)")
        .eq("league_id", leagueId)
        .eq("episode_id", nextEpisode.id)
        .not("locked_at", "is", null)
    : { data: [] };

  // All teams' title picks for the current episode
  const { data: allEpisodeTitlePicks } = nextEpisode
    ? await db
        .from("title_picks")
        .select("team_id, player_id, is_host_pick, players(name)")
        .eq("league_id", leagueId)
        .eq("episode_id", nextEpisode.id)
    : { data: [] };

  // Past scored episodes
  const { data: pastEpisodes } = await supabase
    .from("episodes")
    .select("id, episode_number, title, is_scored, air_date, prediction_deadline")
    .eq("season_id", season.id)
    .eq("is_scored", true)
    .order("episode_number", { ascending: false });

  const pastEpisodeIds = (pastEpisodes || []).map((e) => e.id);

  // All predictions for past scored episodes
  const { data: pastPredictions } =
    pastEpisodeIds.length > 0
      ? await db
          .from("predictions")
          .select("episode_id, team_id, player_id, points_allocated, points_earned, players(name)")
          .eq("league_id", leagueId)
          .in("episode_id", pastEpisodeIds)
          .not("locked_at", "is", null)
      : { data: [] };

  // All title picks for past scored episodes
  const { data: pastTitlePicks } =
    pastEpisodeIds.length > 0
      ? await db
          .from("title_picks")
          .select("episode_id, team_id, player_id, is_host_pick, players(name)")
          .eq("league_id", leagueId)
          .in("episode_id", pastEpisodeIds)
      : { data: [] };

  const isPastDeadline = nextEpisode
    ? (nextEpisode as any).prediction_deadline
      ? new Date() > new Date((nextEpisode as any).prediction_deadline)
      : false
    : false;

  const isScored = (nextEpisode as any)?.is_scored ?? false;

  // ── Survivor Pool ──────────────────────────────────────────────────────────
  const poolEnabled = isSurvivorPoolEnabled(league);
  const weeklyEnabled = hasWeeklyPredictions(league.format);
  // Pool-only leagues can still run the title pick on its own
  const standaloneTitlePick = !weeklyEnabled && hasTitlePick(league);
  const titlePickPoints = getScoringValues(league.scoring_config).EPISODE_TITLE_SPEAKER;
  const finaleSettings = getFinaleSettings(league.scoring_config);

  // Sole Survivor pick (Survivor Pool leagues) — open until the commissioner closes it
  const winnerPickEnabled = isWinnerPickEnabled(league);
  const winnerPickClosed = isWinnerPickClosed(league.scoring_config);
  const { data: winnerPickRows } = winnerPickEnabled
    ? await db
        .from("season_predictions")
        .select("team_id, answer")
        .eq("league_id", leagueId)
        .eq("category", WINNER_PICK_CATEGORY)
    : { data: [] };
  const winnerByTeam = new Map(
    (winnerPickRows || []).map((r) => [r.team_id, r.answer])
  );
  // Every castaway, so a pick made after someone's elimination still reads correctly
  const { data: allSeasonPlayers } = winnerPickEnabled
    ? await db
        .from("players")
        .select("id, name, tribe, is_active")
        .eq("season_id", season.id)
        .order("name")
    : { data: [] };
  const poolSettings = getSurvivorPoolSettings(league.scoring_config);
  const { data: seasonEpisodes } = poolEnabled
    ? await db
        .from("episodes")
        .select("id, episode_number, is_scored")
        .eq("season_id", season.id)
        .order("episode_number", { ascending: true })
    : { data: [] };
  const { data: poolPicksRaw } = poolEnabled
    ? await db
        .from("survivor_picks")
        .select("episode_id, team_id, player_id, survived, players(name)")
        .eq("league_id", leagueId)
    : { data: [] };
  const poolPicks = (poolPicksRaw || []).map((p: any) => ({
    episode_id: p.episode_id,
    team_id: p.team_id,
    player_id: p.player_id,
    survived: p.survived,
    player_name: p.players?.name || "Unknown",
  }));
  const epNumberById = new Map((seasonEpisodes || []).map((e) => [e.id, e.episode_number]));
  const myPoolPicks = new Map<string, PoolPick>();
  const usedPlayers: Record<string, number> = {};
  for (const p of poolPicks) {
    if (p.team_id !== myTeam.id) continue;
    myPoolPicks.set(p.episode_id, p);
    if (p.episode_id !== nextEpisode?.id) usedPlayers[p.player_id] = epNumberById.get(p.episode_id) ?? 0;
  }
  const { currentStreak: myPoolStreak } = computeTeamStreaks(
    (seasonEpisodes || []).map((e) => e.id),
    new Set((seasonEpisodes || []).filter((e) => e.is_scored).map((e) => e.id)),
    myPoolPicks,
    poolSettings
  );
  const poolPickTeamIds = new Set(
    poolPicks.filter((p) => p.episode_id === nextEpisode?.id).map((p) => p.team_id)
  );

  // Which teams have submitted for the current episode
  const isFinaleEpisode = !!(nextEpisode as any)?.is_finale;
  const submittedTeamIds = isFinaleEpisode
    ? new Set(((allEpisodeFinalePicks as any[]) || []).map((p: any) => p.team_id))
    : new Set((allEpisodePredictions || []).map((p) => p.team_id));

  // Group current-episode predictions and title picks by team
  const predsByTeam = new Map<string, any[]>();
  for (const team of allTeams || []) predsByTeam.set(team.id, []);
  for (const p of allEpisodePredictions || []) {
    predsByTeam.get(p.team_id)?.push(p);
  }
  const titlePickByTeam = new Map<string, any>();
  for (const tp of allEpisodeTitlePicks || []) {
    titlePickByTeam.set(tp.team_id, tp);
  }
  const finalePicksByTeam = new Map<string, any[]>();
  for (const team of allTeams || []) finalePicksByTeam.set(team.id, []);
  for (const fp of (allEpisodeFinalePicks as any[]) || []) {
    finalePicksByTeam.get(fp.team_id)?.push(fp);
  }

  return (
    <div>
      <PageHeader
        title={weeklyEnabled ? "Weekly Predictions" : "Survivor Pool"}
        subtitle={
          !weeklyEnabled
            ? "Pick one castaway to survive each week"
            : poolEnabled
            ? "Predict who gets voted out — and who survives — each week"
            : "Predict who gets voted out each week"
        }
      />

      {/* Current episode info */}
      {nextEpisode ? (
        <div className="card mb-6 border-accent-orange/20">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <p className="text-xs text-text-muted mb-1">Current Episode</p>
              <p className="font-semibold text-text-primary">
                E{(nextEpisode as any).episode_number} —{" "}
                {(nextEpisode as any).title || "Untitled"}
              </p>
              {(nextEpisode as any).air_date && (
                <p className="text-xs text-text-muted">
                  Airs {formatDate((nextEpisode as any).air_date)}
                </p>
              )}
            </div>
            {(nextEpisode as any).prediction_deadline && (
              <div className="text-right">
                <p className="text-xs text-text-muted">Deadline</p>
                <p
                  className={`text-sm font-medium ${
                    isPastDeadline ? "text-red-400" : "text-accent-orange"
                  }`}
                >
                  {formatDate((nextEpisode as any).prediction_deadline)}
                </p>
                {isPastDeadline && (
                  <p className="text-xs text-red-400">
                    The tribe has spoken — votes locked
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <EmptyState
          icon="🔮"
          title="No upcoming episodes"
          description="The commissioner hasn't added the next episode yet."
        />
      )}

      {/* Sole Survivor pick — open until the commissioner closes voting */}
      {winnerPickEnabled && (
        <WinnerPickCard
          leagueId={leagueId}
          players={allSeasonPlayers || []}
          myPick={winnerByTeam.get(myTeam.id) ?? null}
          points={winnerPickPoints(league.scoring_config)}
          closed={winnerPickClosed}
          allPicks={(allTeams || []).map((t) => ({
            teamName: t.name,
            answer: winnerByTeam.get(t.id) ?? null,
            isMe: t.id === myTeam.id,
          }))}
        />
      )}

      {/* ── STATE A: Before deadline — prediction form + submission status ── */}
      {nextEpisode && !isPastDeadline && !isScored && (
        <>
          {weeklyEnabled && players && players.length > 0 && (
            <PredictionsForm
              leagueId={leagueId}
              episodeId={nextEpisode.id}
              teamId={myTeam.id}
              players={players}
              existingPredictions={existingPredictions || []}
              existingTitlePickPlayerId={
                existingTitlePick?.is_host_pick
                  ? "jeff_probst"
                  : (existingTitlePick?.player_id ?? null)
              }
              isFinale={(nextEpisode as any).is_finale ?? false}
              existingFinalePicks={(existingFinalePicks as any) || []}
              placementPoints={finaleSettings.placementPoints}
              winnerPoints={finaleSettings.winnerPoints}
              finalChallengePoints={finaleSettings.finalChallengePoints}
            />
          )}

          {standaloneTitlePick && players && players.length > 0 && (
            <TitlePickCard
              leagueId={leagueId}
              episodeId={nextEpisode.id}
              players={players}
              existingPickPlayerId={
                existingTitlePick?.is_host_pick
                  ? "jeff_probst"
                  : (existingTitlePick?.player_id ?? null)
              }
              points={titlePickPoints}
            />
          )}

          {poolEnabled && players && players.length > 0 && (
            <SurvivorPoolPicker
              leagueId={leagueId}
              episodeId={nextEpisode.id}
              players={players}
              usedPlayers={usedPlayers}
              existingPickPlayerId={myPoolPicks.get(nextEpisode.id)?.player_id ?? null}
              currentStreak={myPoolStreak}
              settings={poolSettings}
            />
          )}

          {/* Submission status board */}
          <div className="card mt-6">
            <h2 className="section-title mb-4">
              {weeklyEnabled ? "Who\u2019s cast their vote?" : "Who\u2019s made their pick?"}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-2 px-2 text-text-muted font-medium">Team</th>
                    {weeklyEnabled && (
                      <th className="text-center py-2 px-2 text-text-muted font-medium w-28">
                        Votes
                      </th>
                    )}
                    {poolEnabled && (
                      <th className="text-center py-2 px-2 text-text-muted font-medium w-28">
                        Survivor Pool
                      </th>
                    )}
                    {standaloneTitlePick && (
                      <th className="text-center py-2 px-2 text-text-muted font-medium w-24">
                        Title
                      </th>
                    )}
                    {winnerPickEnabled && (
                      <th className="text-center py-2 px-2 text-text-muted font-medium w-24">
                        Winner
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(allTeams || []).map((team) => (
                    <tr key={team.id} className="border-b border-border last:border-0">
                      <td className="py-2.5 px-2 text-text-primary font-medium">{team.name}</td>
                      {weeklyEnabled && (
                        <td className="py-2.5 px-2 text-center">
                          {submittedTeamIds.has(team.id) ? (
                            <span className="text-green-400" title="Submitted">✓</span>
                          ) : (
                            <span className="text-text-muted" title="Not submitted yet">—</span>
                          )}
                        </td>
                      )}
                      {poolEnabled && (
                        <td className="py-2.5 px-2 text-center">
                          {poolPickTeamIds.has(team.id) ? (
                            <span className="text-green-400" title="Survivor Pool pick submitted">✓</span>
                          ) : (
                            <span className="text-text-muted" title="No pick yet">—</span>
                          )}
                        </td>
                      )}
                      {standaloneTitlePick && (
                        <td className="py-2.5 px-2 text-center">
                          {titlePickByTeam.has(team.id) ? (
                            <span className="text-green-400" title="Title pick in">✓</span>
                          ) : (
                            <span className="text-text-muted" title="No title pick yet">—</span>
                          )}
                        </td>
                      )}
                      {winnerPickEnabled && (
                        <td className="py-2.5 px-2 text-center">
                          {winnerByTeam.get(team.id) ? (
                            <span className="text-green-400" title="Sole Survivor pick in">✓</span>
                          ) : (
                            <span className="text-text-muted" title="No winner pick yet">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ── Pool-only: nothing to reveal here once picks lock ── */}
      {!weeklyEnabled && nextEpisode && (isPastDeadline || isScored) && (
        <div className="card">
          <p className="text-sm text-text-muted">
            🔒 Picks are locked for this episode. Streaks and everyone&rsquo;s pool picks are on the{" "}
            <Link href={`/leagues/${leagueId}`} className="text-accent-orange hover:underline">
              standings page
            </Link>
            .
          </p>

          {standaloneTitlePick && (allTeams || []).length > 0 && (
            <div className="mt-4 pt-4 border-t border-border">
              <p className="text-xs text-text-muted mb-2">🎬 Episode title picks</p>
              <div className="divide-y divide-border">
                {(allTeams || []).map((team) => {
                  const tp = titlePickByTeam.get(team.id);
                  const pickName = tp
                    ? tp.is_host_pick
                      ? "Jeff Probst (Host)"
                      : (tp.players as any)?.name || "—"
                    : null;
                  return (
                    <div key={team.id} className="flex items-center justify-between py-2 text-sm">
                      <span className="text-text-primary">{team.name}</span>
                      <span className={pickName ? "text-text-muted" : "text-text-muted italic"}>
                        {pickName || "No pick"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── STATE B: After deadline, not scored — reveal all picks (no results) ── */}
      {weeklyEnabled && nextEpisode && isPastDeadline && !isScored && (
        <div className="card">
          <h2 className="section-title mb-1">League Predictions</h2>
          <p className="text-xs text-text-muted mb-4">
            Voting is locked — results reveal after Tribal Council.
          </p>
          <LeagueWideTable
            teams={allTeams || []}
            predsByTeam={predsByTeam}
            titlePickByTeam={titlePickByTeam}
            finalePicksByTeam={finalePicksByTeam}
            isScored={false}
            isFinale={isFinaleEpisode}
          />
        </div>
      )}

      {/* ── STATE C: Episode scored — show results ── */}
      {weeklyEnabled && nextEpisode && isScored && (
        <div className="card">
          <h2 className="section-title mb-1">Episode Results</h2>
          <p className="text-xs text-text-muted mb-4">
            The tribe has spoken. See how everyone did.
          </p>
          <LeagueWideTable
            teams={allTeams || []}
            predsByTeam={predsByTeam}
            titlePickByTeam={titlePickByTeam}
            finalePicksByTeam={finalePicksByTeam}
            isScored={true}
            isFinale={isFinaleEpisode}
          />
        </div>
      )}

      {/* ── PAST PREDICTIONS ── */}
      {weeklyEnabled && pastEpisodes && pastEpisodes.length > 0 && (
        <PastPredictionsAccordion
          episodes={pastEpisodes as any[]}
          teams={allTeams || []}
          predictions={pastPredictions as any[] || []}
          titlePicks={pastTitlePicks as any[] || []}
        />
      )}
    </div>
  );
}
