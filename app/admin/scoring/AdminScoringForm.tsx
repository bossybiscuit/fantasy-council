"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import { DEFAULT_SCORING } from "@/lib/scoring";
import { ordinal } from "@/lib/finale";
import type { Season, Episode, Player } from "@/types/database";

interface ScoringEvent {
  episode_id: string;
  player_id: string;
  category: string;
  points?: number;
}

interface AdminScoringFormProps {
  seasons: Season[];
  episodes: Episode[];
  players: Player[];
  scoringEvents: ScoringEvent[];
}

export default function AdminScoringForm({
  seasons,
  episodes,
  players,
  scoringEvents,
}: AdminScoringFormProps) {
  const router = useRouter();

  const activeSeason = seasons[0] || null;
  const [selectedSeasonId, setSelectedSeasonId] = useState(activeSeason?.id || "");

  const currentSeasonEpisodes = episodes.filter((e) => e.season_id === selectedSeasonId);
  const firstUnscored = currentSeasonEpisodes.find((e) => !e.is_scored);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState(
    firstUnscored?.id || currentSeasonEpisodes[currentSeasonEpisodes.length - 1]?.id || ""
  );

  const seasonPlayerList = players.filter((p) => (p as any).season_id === selectedSeasonId);
  const activePlayers = seasonPlayerList.filter((p) => p.is_active).sort((a, b) => a.name.localeCompare(b.name));
  // Sort: active players first, then eliminated — alphabetical within each group
  const allSeasonPlayers = [...seasonPlayerList].sort((a, b) => {
    if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  // Everyone who made the finale: still in the game, plus anyone already placed there
  const finalePlayers = allSeasonPlayers.filter(
    (p) => p.is_active || Object.values(finalPlacements).includes(p.id)
  );

  const selectedEpisode = episodes.find((e) => e.id === selectedEpisodeId);
  const selectedSeason = seasons.find((s) => s.id === selectedSeasonId);
  const lastScoredEp = [...currentSeasonEpisodes]
    .reverse()
    .find((ep) => ep.is_scored && ep.id !== selectedEpisodeId);

  const mergeLockedEpisode = currentSeasonEpisodes.find(
    (ep) => ep.is_merge && ep.id !== selectedEpisodeId
  );
  const finaleLockedEpisode = currentSeasonEpisodes.find(
    (ep) => ep.is_finale && ep.id !== selectedEpisodeId
  );

  // Check if post-merge (all active players on same tribe)
  const uniqueActiveTribes = new Set(activePlayers.map((p) => p.tribe || "No Tribe"));
  const isMerged = uniqueActiveTribes.size <= 1;

  // Tribe-grouped players — if merged, single group with eliminated at bottom
  const buildTribeEntries = (playerList: Player[]): [string, { players: Player[]; color: string | null }][] => {
    if (isMerged) {
      const sorted = [...playerList].sort((a, b) => {
        if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      const tribeName = activePlayers[0]?.tribe || "Merged Tribe";
      const tribeColor = activePlayers[0]?.tribe_color || null;
      return [[tribeName, { players: sorted, color: tribeColor }]];
    }
    const groups = playerList.reduce(
      (acc, p) => {
        const tribe = p.tribe || "No Tribe";
        if (!acc[tribe]) acc[tribe] = { players: [], color: p.tribe_color };
        acc[tribe].players.push(p);
        return acc;
      },
      {} as Record<string, { players: Player[]; color: string | null }>
    );
    return Object.entries(groups);
  };

  const tribeEntries = buildTribeEntries(activePlayers);
  const allTribeEntries = buildTribeEntries(allSeasonPlayers);

  // Form state
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [foundIdolPlayer, setFoundIdolPlayer] = useState("");
  const [successfulIdolPlayPlayer, setSuccessfulIdolPlayPlayer] = useState("");
  const [episodeTitleSpeaker, setEpisodeTitleSpeaker] = useState("");
  const [tribeRewardWinners, setTribeRewardWinners] = useState<string[]>([]);
  const [tribeRewardSecond, setTribeRewardSecond] = useState<string[]>([]);
  const [tribeImmunityWinners, setTribeImmunityWinners] = useState<string[]>([]);
  const [tribeImmunitySecond, setTribeImmunitySecond] = useState<string[]>([]);
  const [individualRewardWinners, setIndividualRewardWinners] = useState<string[]>([]);
  const [individualImmunityWinners, setIndividualImmunityWinners] = useState<string[]>([]);
  const [votesReceivedCounts, setVotesReceivedCounts] = useState<Record<string, number>>({});
  const [votedOutPlayers, setVotedOutPlayers] = useState<string[]>([]);
  const [medevacPlayers, setMedevacPlayers] = useState<string[]>([]);
  const [isMerge, setIsMerge] = useState(false);
  const [isFinalThree, setIsFinalThree] = useState(false);
  const [finalThreePlayers, setFinalThreePlayers] = useState<string[]>([]);
  const [winnerPlayer, setWinnerPlayer] = useState("");
  const [fifthPlacePlayer, setFifthPlacePlayer] = useState("");
  const [fourthPlacePlayer, setFourthPlacePlayer] = useState("");
  // Finale finish order: position (1 = winner) → player id
  const [finalPlacements, setFinalPlacements] = useState<Record<number, string>>({});
  const [finalChallengeWinner, setFinalChallengeWinner] = useState("");

  function setPlacement(position: number, playerId: string) {
    setFinalPlacements((prev) => {
      const next = { ...prev };
      for (const [pos, pid] of Object.entries(next)) {
        if (pid === playerId) delete next[Number(pos)];
      }
      if (playerId) next[position] = playerId;
      else delete next[position];
      return next;
    });
  }

  function clearForm() {
    setFoundIdolPlayer("");
    setSuccessfulIdolPlayPlayer("");
    setEpisodeTitleSpeaker("");
    setTribeRewardWinners([]);
    setTribeRewardSecond([]);
    setTribeImmunityWinners([]);
    setTribeImmunitySecond([]);
    setIndividualRewardWinners([]);
    setIndividualImmunityWinners([]);
    setVotesReceivedCounts({});
    setVotedOutPlayers([]);
    setMedevacPlayers([]);
    setIsMerge(false);
    setIsFinalThree(false);
    setFinalThreePlayers([]);
    setWinnerPlayer("");
    setFifthPlacePlayer("");
    setFourthPlacePlayer("");
  }

  const loadEpisodeData = useCallback(
    (episodeId: string) => {
      const ep = episodes.find((e) => e.id === episodeId);
      const epEvents = scoringEvents.filter((e) => e.episode_id === episodeId);
      // Only clear form for truly fresh (never-scored) episodes
      if (!ep?.is_scored && epEvents.length === 0) {
        clearForm();
        return;
      }
      const playersByCategory = (cat: string) =>
        [...new Set(epEvents.filter((e) => e.category === cat).map((e) => e.player_id))];
      const firstByCategory = (cat: string) => playersByCategory(cat)[0] || "";

      setFoundIdolPlayer(firstByCategory("found_idol"));
      setSuccessfulIdolPlayPlayer(firstByCategory("successful_idol_play"));
      setEpisodeTitleSpeaker(firstByCategory("episode_title"));
      setTribeRewardWinners(playersByCategory("tribe_reward"));
      setTribeRewardSecond(playersByCategory("tribe_reward_second"));
      setTribeImmunityWinners(playersByCategory("tribe_immunity"));
      setTribeImmunitySecond(playersByCategory("second_place_immunity"));
      setIndividualRewardWinners(playersByCategory("individual_reward"));
      setIndividualImmunityWinners(playersByCategory("individual_immunity"));
      const votesCounts: Record<string, number> = {};
      for (const ev of epEvents.filter((e) => e.category === "votes_received")) {
        votesCounts[ev.player_id] = ev.points || 0;
      }
      setVotesReceivedCounts(votesCounts);
      setVotedOutPlayers(playersByCategory("voted_out_prediction"));
      setMedevacPlayers(playersByCategory("medevac"));
      setIsMerge(ep?.is_merge ?? false);
      setIsFinalThree(ep?.is_finale ?? false);
      setFinalThreePlayers(playersByCategory("final_three"));
      setWinnerPlayer(firstByCategory("winner"));
      setFifthPlacePlayer(firstByCategory("fifth_place"));
      setFourthPlacePlayer(firstByCategory("fourth_place"));
    },
    [episodes, scoringEvents]
  );

  useEffect(() => {
    const eps = episodes.filter((e) => e.season_id === selectedSeasonId);
    const first = eps.find((e) => !e.is_scored) || eps[eps.length - 1];
    setSelectedEpisodeId(first?.id || "");
  }, [selectedSeasonId, episodes]);

  useEffect(() => {
    if (selectedEpisodeId) loadEpisodeData(selectedEpisodeId);
  }, [selectedEpisodeId, loadEpisodeData]);

  function toggleInArray(arr: string[], id: string, setArr: (v: string[]) => void) {
    setArr(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  }

  function toggleTribeInArray(arr: string[], ids: string[], allSelected: boolean, setArr: (v: string[]) => void) {
    if (allSelected) {
      setArr(arr.filter((x) => !ids.includes(x)));
    } else {
      setArr([...arr, ...ids.filter((id) => !arr.includes(id))]);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEpisodeId || !selectedSeasonId) return;
    setLoading(true);
    setError(null);
    setSuccess(null);

    if (winnerPlayer && !isFinalThree) {
      setError("Must mark Final Three before declaring a winner");
      setLoading(false);
      return;
    }

    const res = await fetch("/api/admin/scoring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        season_id: selectedSeasonId,
        episode_id: selectedEpisodeId,
        found_idol_players: foundIdolPlayer ? [foundIdolPlayer] : [],
        successful_idol_play_players: successfulIdolPlayPlayer ? [successfulIdolPlayPlayer] : [],
        episode_title_speaker: episodeTitleSpeaker || null,
        tribe_reward_winners: tribeRewardWinners,
        tribe_reward_second: tribeRewardSecond,
        tribe_immunity_winners: tribeImmunityWinners,
        tribe_immunity_second: tribeImmunitySecond,
        individual_reward_winners: individualRewardWinners,
        individual_immunity_winners: individualImmunityWinners,
        votes_received_counts: votesReceivedCounts,
        voted_out_players: votedOutPlayers,
        medevac_players: medevacPlayers,
        is_merge: isMerge,
        is_final_three: isFinalThree,
        final_three_players: finalThreePlayers,
        winner_player: winnerPlayer || finalPlacements[1] || null,
        // The placement chart fills these in; the old fields stay as a fallback
        fifth_place_player: finalPlacements[5] || fifthPlacePlayer || null,
        fourth_place_player: finalPlacements[4] || fourthPlacePlayer || null,
        final_placements: Object.entries(finalPlacements).map(([position, player_id]) => ({
          player_id,
          position: Number(position),
        })),
        final_challenge_winner: finalChallengeWinner || null,
      }),
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error);
    } else {
      setSuccess(
        `The tribe has spoken. Scored across ${data.leagues_count} league${data.leagues_count !== 1 ? "s" : ""} — ${data.events_count} events recorded.`
      );
      router.refresh();
    }
  }

  async function handleReset() {
    if (!selectedEpisodeId || !selectedSeasonId) return;
    if (
      !confirm(
        "Reset scoring for this episode across ALL leagues? This clears events, team scores, and prediction results."
      )
    )
      return;

    setResetting(true);
    setError(null);
    setSuccess(null);

    const res = await fetch("/api/admin/scoring", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ season_id: selectedSeasonId, episode_id: selectedEpisodeId }),
    });

    const data = await res.json();
    setResetting(false);

    if (!res.ok) {
      setError(data.error);
    } else {
      setSuccess("Episode scoring cleared across all leagues. Re-submit the form to re-score.");
      router.refresh();
    }
  }

  return (
    <div>
      <PageHeader title="Scoring" subtitle="Score episodes across all leagues" />

      {/* Season + Episode Selectors */}
      <div className="card mb-6 space-y-4">
        <div>
          <label className="label">Season</label>
          <select
            className="input"
            value={selectedSeasonId}
            onChange={(e) => setSelectedSeasonId(e.target.value)}
          >
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Episode</label>
          <select
            className="input"
            value={selectedEpisodeId}
            onChange={(e) => setSelectedEpisodeId(e.target.value)}
          >
            {currentSeasonEpisodes.map((ep) => (
              <option key={ep.id} value={ep.id}>
                E{ep.episode_number} — {ep.title || "Untitled"}
                {ep.is_scored ? " ✓" : ""}
              </option>
            ))}
          </select>
          {selectedEpisode?.is_scored && (
            <div className="flex items-center justify-between mt-2 gap-4">
              <p className="text-yellow-400 text-xs">
                ⚠️ Already scored. Form is pre-filled — re-submit to recalculate all leagues.
              </p>
              <button
                type="button"
                onClick={handleReset}
                disabled={resetting}
                className="text-xs text-red-400 hover:text-red-300 border border-red-400/30 hover:border-red-400/60 rounded px-2 py-1 shrink-0 transition-colors disabled:opacity-40"
              >
                {resetting ? "Clearing…" : "Reset All Leagues"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary bar */}
      {selectedSeason && selectedEpisode && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm mb-6 px-1">
          <span className="font-medium text-text-primary">{selectedSeason.name}</span>
          <span className="text-text-muted">·</span>
          <span className="text-text-muted">Episode {selectedEpisode.episode_number}</span>
          <span className="text-text-muted">·</span>
          <span className="text-text-muted">{activePlayers.length} castaways remaining</span>
          {lastScoredEp && (
            <>
              <span className="text-text-muted">·</span>
              <span className="text-text-muted">Last scored: E{lastScoredEp.episode_number}</span>
            </>
          )}
        </div>
      )}

      {success && (
        <div className="mb-4 p-3 rounded-lg bg-green-900/20 border border-green-700/30 text-green-400 text-sm">
          {success}
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-900/20 border border-red-700/30 text-red-400 text-sm">
          {error}
        </div>
      )}

      {!selectedSeasonId || !selectedEpisodeId ? (
        <p className="text-text-muted text-center py-8">Select a season and episode to begin.</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* ---- Section 1: Episode Scoring ---- */}
          <p className="text-xs font-semibold text-text-muted uppercase tracking-wider pb-1">
            Episode Scoring
          </p>

          {/* Episode Title Speaker */}
          <div className="card">
            <h3 className="section-title mb-4">Episode Title Speaker</h3>
            <SingleSelect
              label={`Episode Title Speaker (${DEFAULT_SCORING.EPISODE_TITLE_SPEAKER}pt)`}
              players={activePlayers}
              value={episodeTitleSpeaker}
              onChange={setEpisodeTitleSpeaker}
              extraOptions={[{ value: "jeff_probst", label: "Jeff Probst (Host)" }]}
            />
          </div>

          {/* Tribe Reward */}
          <div className="card">
            <h3 className="section-title mb-4">Tribe Reward</h3>
            <div className="flex flex-col sm:flex-row gap-6">
              {/* Reward Win */}
              <div className="flex-1">
                <p className="text-xs font-medium text-text-muted mb-3">
                  Reward Win ({DEFAULT_SCORING.TRIBE_REWARD_WIN}pt each)
                </p>
                <TribePlayerGrid
                  tribeEntries={allTribeEntries}
                  allPlayers={allSeasonPlayers}
                  selected={tribeRewardWinners}
                  onToggle={(id) => toggleInArray(tribeRewardWinners, id, setTribeRewardWinners)}
                  onToggleTribe={(ids, allSelected) =>
                    toggleTribeInArray(tribeRewardWinners, ids, allSelected, setTribeRewardWinners)
                  }
                  accentClass="accent-accent-orange"
                />
              </div>

              {/* Vertical divider */}
              <div className="hidden sm:block border-l border-border" />

              {/* Reward 2nd Place */}
              <div className="flex-1">
                <p className="text-xs font-medium text-text-muted mb-3">
                  Reward 2nd ({DEFAULT_SCORING.TRIBE_REWARD_SECOND}pt each)
                </p>
                <TribePlayerGrid
                  tribeEntries={allTribeEntries}
                  allPlayers={allSeasonPlayers}
                  selected={tribeRewardSecond}
                  onToggle={(id) => toggleInArray(tribeRewardSecond, id, setTribeRewardSecond)}
                  onToggleTribe={(ids, allSelected) =>
                    toggleTribeInArray(tribeRewardSecond, ids, allSelected, setTribeRewardSecond)
                  }
                  accentClass="accent-accent-orange"
                />
              </div>
            </div>
          </div>

          {/* Tribe Immunity */}
          <div className="card">
            <h3 className="section-title mb-4">Tribe Immunity</h3>
            <div className="flex flex-col sm:flex-row gap-6">
              {/* Immunity Win */}
              <div className="flex-1">
                <p className="text-xs font-medium text-text-muted mb-3">
                  Immunity Win ({DEFAULT_SCORING.TRIBE_IMMUNITY_WIN}pt each)
                </p>
                <TribePlayerGrid
                  tribeEntries={allTribeEntries}
                  allPlayers={allSeasonPlayers}
                  selected={tribeImmunityWinners}
                  onToggle={(id) => toggleInArray(tribeImmunityWinners, id, setTribeImmunityWinners)}
                  onToggleTribe={(ids, allSelected) =>
                    toggleTribeInArray(tribeImmunityWinners, ids, allSelected, setTribeImmunityWinners)
                  }
                  accentClass="accent-accent-orange"
                />
              </div>

              {/* Vertical divider */}
              <div className="hidden sm:block border-l border-border" />

              {/* Immunity 2nd Place */}
              <div className="flex-1">
                <p className="text-xs font-medium text-text-muted mb-3">
                  Immunity 2nd ({DEFAULT_SCORING.TRIBE_IMMUNITY_SECOND}pt each)
                </p>
                <TribePlayerGrid
                  tribeEntries={allTribeEntries}
                  allPlayers={allSeasonPlayers}
                  selected={tribeImmunitySecond}
                  onToggle={(id) => toggleInArray(tribeImmunitySecond, id, setTribeImmunitySecond)}
                  onToggleTribe={(ids, allSelected) =>
                    toggleTribeInArray(tribeImmunitySecond, ids, allSelected, setTribeImmunitySecond)
                  }
                  accentClass="accent-accent-orange"
                />
              </div>
            </div>
          </div>

          {/* Individual Reward + Immunity */}
          <div className="card">
            <h3 className="section-title mb-4">Individual Challenges</h3>
            <div className="flex flex-col sm:flex-row gap-6">
              <div className="flex-1">
                <p className="text-xs font-medium text-text-muted mb-3">
                  Individual Reward ({DEFAULT_SCORING.INDIVIDUAL_REWARD_WIN}pt each)
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {allSeasonPlayers.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-bg-surface">
                      <input
                        type="checkbox"
                        checked={individualRewardWinners.includes(p.id)}
                        onChange={() => toggleInArray(individualRewardWinners, p.id, setIndividualRewardWinners)}
                        className="accent-accent-orange"
                      />
                      <span className={`text-sm ${p.is_active ? "text-text-primary" : "text-text-muted line-through"}`}>{p.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="hidden sm:block border-l border-border" />

              <div className="flex-1">
                <p className="text-xs font-medium text-text-muted mb-3">
                  Individual Immunity ({DEFAULT_SCORING.INDIVIDUAL_IMMUNITY_WIN}pt each)
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {allSeasonPlayers.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-bg-surface">
                      <input
                        type="checkbox"
                        checked={individualImmunityWinners.includes(p.id)}
                        onChange={() => toggleInArray(individualImmunityWinners, p.id, setIndividualImmunityWinners)}
                        className="accent-accent-orange"
                      />
                      <span className={`text-sm ${p.is_active ? "text-text-primary" : "text-text-muted line-through"}`}>{p.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Votes Received */}
          <div className="card">
            <h3 className="section-title mb-1">
              Votes Received at Tribal (+{DEFAULT_SCORING.VOTES_RECEIVED}pt per vote)
            </h3>
            <p className="text-xs text-text-muted mb-4">Tally how many votes each player received this episode</p>
            <div className="space-y-3">
              {allTribeEntries.length > 0 ? (
                allTribeEntries.map(([tribe, { players: tribePlayers, color }]) => (
                  <div key={tribe}>
                    <div className="flex items-center gap-2 mb-2">
                      {color && <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />}
                      <span className="text-xs font-medium text-text-muted">{tribe}</span>
                    </div>
                    <div className="space-y-1">
                      {tribePlayers.map((p) => {
                        const count = votesReceivedCounts[p.id] || 0;
                        return (
                          <div key={p.id} className="flex items-center gap-3 px-1.5 py-1 rounded hover:bg-bg-surface">
                            <span className={`text-sm flex-1 ${p.is_active ? "text-text-primary" : "text-text-muted line-through"}`}>{p.name}</span>
                            <div className="flex items-center gap-0 border border-border rounded-md overflow-hidden shrink-0">
                              <button
                                type="button"
                                onClick={() => setVotesReceivedCounts((c) => ({ ...c, [p.id]: Math.max(0, (c[p.id] || 0) - 1) }))}
                                className="px-2.5 py-1 text-text-muted hover:text-text-primary hover:bg-bg-surface transition-colors text-sm font-medium"
                                disabled={count === 0}
                              >
                                −
                              </button>
                              <span className={`w-8 text-center text-sm tabular-nums ${count > 0 ? "text-accent-orange font-semibold" : "text-text-muted"}`}>
                                {count}
                              </span>
                              <button
                                type="button"
                                onClick={() => setVotesReceivedCounts((c) => ({ ...c, [p.id]: (c[p.id] || 0) + 1 }))}
                                className="px-2.5 py-1 text-text-muted hover:text-text-primary hover:bg-bg-surface transition-colors text-sm font-medium"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              ) : (
                <div className="space-y-1">
                  {allSeasonPlayers.map((p) => {
                    const count = votesReceivedCounts[p.id] || 0;
                    return (
                      <div key={p.id} className="flex items-center gap-3 px-1.5 py-1 rounded hover:bg-bg-surface">
                        <span className={`text-sm flex-1 ${p.is_active ? "text-text-primary" : "text-text-muted line-through"}`}>{p.name}</span>
                        <div className="flex items-center gap-0 border border-border rounded-md overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() => setVotesReceivedCounts((c) => ({ ...c, [p.id]: Math.max(0, (c[p.id] || 0) - 1) }))}
                            className="px-2.5 py-1 text-text-muted hover:text-text-primary hover:bg-bg-surface transition-colors text-sm font-medium"
                            disabled={count === 0}
                          >
                            −
                          </button>
                          <span className={`w-8 text-center text-sm tabular-nums ${count > 0 ? "text-accent-orange font-semibold" : "text-text-muted"}`}>
                            {count}
                          </span>
                          <button
                            type="button"
                            onClick={() => setVotesReceivedCounts((c) => ({ ...c, [p.id]: (c[p.id] || 0) + 1 }))}
                            className="px-2.5 py-1 text-text-muted hover:text-text-primary hover:bg-bg-surface transition-colors text-sm font-medium"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {/* Summary */}
            {(() => {
              const totalVotes = Object.values(votesReceivedCounts).reduce((s, n) => s + n, 0);
              const playersWithVotes = Object.values(votesReceivedCounts).filter((n) => n > 0).length;
              return totalVotes > 0 ? (
                <p className="text-xs text-text-muted mt-3 pt-3 border-t border-border">
                  Total votes tallied: <span className="text-text-primary font-medium">{totalVotes}</span>
                  {" · "}
                  Players receiving votes: <span className="text-text-primary font-medium">{playersWithVotes}</span>
                </p>
              ) : null;
            })()}
          </div>

          {/* Voted Out */}
          <div className="card">
            <h3 className="section-title mb-2">Voted Out</h3>
            <p className="text-xs text-text-muted mb-3">
              Marked as eliminated — vote prediction points awarded
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {allSeasonPlayers.map((p) => (
                <label
                  key={p.id}
                  className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-bg-surface"
                >
                  <input
                    type="checkbox"
                    checked={votedOutPlayers.includes(p.id)}
                    onChange={() => toggleInArray(votedOutPlayers, p.id, setVotedOutPlayers)}
                    className="accent-red-500"
                  />
                  <span className={`text-sm ${p.is_active ? "text-text-primary" : "text-text-muted line-through"}`}>
                    {p.name}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* No-Vote Elimination (Medevac / Quit) */}
          <div className="card border-border/50">
            <h3 className="section-title mb-1">No-Vote Elimination</h3>
            <p className="text-xs text-text-muted mb-3">
              Medevac, quit, etc. — marked as eliminated, <span className="font-medium text-accent-gold">no prediction points awarded</span>
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {allSeasonPlayers.map((p) => (
                <label
                  key={p.id}
                  className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-bg-surface"
                >
                  <input
                    type="checkbox"
                    checked={medevacPlayers.includes(p.id)}
                    onChange={() => toggleInArray(medevacPlayers, p.id, setMedevacPlayers)}
                    className="accent-accent-gold"
                  />
                  <span className={`text-sm ${p.is_active ? "text-text-primary" : "text-text-muted line-through"}`}>
                    {p.name}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Idol Activity */}
          <div className="card">
            <h3 className="section-title mb-4">Idol Activity</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SingleSelect
                label={`Found Idol (${DEFAULT_SCORING.FOUND_IDOL}pt)`}
                players={allSeasonPlayers}
                value={foundIdolPlayer}
                onChange={setFoundIdolPlayer}
              />
              <SingleSelect
                label={`Played Idol Successfully (${DEFAULT_SCORING.SUCCESSFUL_IDOL_PLAY}pt)`}
                players={allSeasonPlayers}
                value={successfulIdolPlayPlayer}
                onChange={setSuccessfulIdolPlayPlayer}
              />
            </div>
          </div>

          {/* Torch divider */}
          <div className="flex items-center gap-4 py-2">
            <div className="flex-1 border-t border-border" />
            <span className="text-xl select-none">🔥</span>
            <div className="flex-1 border-t border-border" />
          </div>

          {/* ---- Section 2: Season Milestones ---- */}
          <p className="text-xs font-semibold text-text-muted uppercase tracking-wider pb-1">
            Season Milestones
          </p>

          {/* Merge */}
          <div
            className={`card border transition-colors ${
              isMerge ? "border-accent-gold/40 bg-accent-gold/5" : "border-border"
            } ${mergeLockedEpisode ? "opacity-60 pointer-events-none" : ""}`}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="font-medium text-text-primary">Merge Bonus</p>
                <p className="text-xs text-text-muted mt-0.5">
                  {DEFAULT_SCORING.MERGE_BONUS}pt awarded to all remaining castaways
                </p>
                {mergeLockedEpisode && (
                  <p className="text-xs text-yellow-400 mt-1">
                    Scored in Episode {mergeLockedEpisode.episode_number}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsMerge(!isMerge)}
                className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                  isMerge ? "bg-accent-gold" : "bg-border"
                }`}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-transform ${
                    isMerge ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Finale placement chart — only when the Final Three toggle is on */}
          {isFinalThree && (
            <div className="card border border-accent-gold/30 bg-accent-gold/5">
              <h3 className="font-medium text-text-primary mb-1">Finale Placements</h3>
              <p className="text-xs text-text-muted mb-3">
                Rank everyone who made the finale, 1st through {ordinal(finalePlayers.length)}. This
                grades the placement charts and fills 5th/4th place automatically.
              </p>
              <div className="space-y-2">
                {finalePlayers.map((_, i) => {
                  const position = i + 1;
                  return (
                    <div key={position} className="flex items-center gap-3">
                      <span
                        className={`w-12 shrink-0 text-sm font-bold ${
                          position === 1 ? "text-accent-gold" : "text-text-muted"
                        }`}
                      >
                        {ordinal(position)}
                      </span>
                      <select
                        className="input text-sm flex-1"
                        value={finalPlacements[position] || ""}
                        onChange={(e) => setPlacement(position, e.target.value)}
                      >
                        <option value="">— Select —</option>
                        {finalePlayers.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-accent-gold/20">
                <SingleSelect
                  label="Final Immunity Challenge Winner"
                  players={finalePlayers}
                  value={finalChallengeWinner}
                  onChange={setFinalChallengeWinner}
                />
              </div>
            </div>
          )}

          {/* Final Three */}
          <div
            className={`card border transition-colors ${
              isFinalThree ? "border-accent-gold/40 bg-accent-gold/5" : "border-border"
            } ${finaleLockedEpisode ? "opacity-60 pointer-events-none" : ""}`}
          >
            <div className="flex items-center justify-between gap-4 mb-3">
              <div>
                <p className="font-medium text-text-primary">Final Three</p>
                <p className="text-xs text-text-muted mt-0.5">{DEFAULT_SCORING.FINAL_THREE_BONUS}pt each</p>
                {finaleLockedEpisode && (
                  <p className="text-xs text-yellow-400 mt-1">
                    Scored in Episode {finaleLockedEpisode.episode_number}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !isFinalThree;
                  setIsFinalThree(next);
                  if (!next) {
                    setFinalThreePlayers([]);
                    setWinnerPlayer("");
                  }
                }}
                className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                  isFinalThree ? "bg-accent-gold" : "bg-border"
                }`}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-transform ${
                    isFinalThree ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>
            {isFinalThree && (
              <div>
                <p className="text-xs text-text-muted mb-2">Select finalists (up to 3)</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {activePlayers.map((p) => (
                    <label
                      key={p.id}
                      className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-bg-base"
                    >
                      <input
                        type="checkbox"
                        checked={finalThreePlayers.includes(p.id)}
                        onChange={() => toggleInArray(finalThreePlayers, p.id, setFinalThreePlayers)}
                        disabled={!finalThreePlayers.includes(p.id) && finalThreePlayers.length >= 3}
                        className="accent-accent-gold"
                      />
                      <span className="text-sm text-text-primary">{p.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Winner */}
          {isFinalThree && (
            <div
              className={`card border transition-colors ${
                winnerPlayer ? "border-accent-gold/40 bg-accent-gold/5" : "border-border"
              }`}
            >
              <h3 className="font-medium text-text-primary mb-3">Sole Survivor</h3>
              <SingleSelect
                label={`Winner (${DEFAULT_SCORING.WINNER_BONUS}pt)`}
                players={
                  finalThreePlayers.length > 0
                    ? allSeasonPlayers.filter((p) => finalThreePlayers.includes(p.id))
                    : activePlayers
                }
                value={winnerPlayer}
                onChange={setWinnerPlayer}
              />
            </div>
          )}

          {/* Bottom actions */}
          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={loading || !selectedEpisodeId}
              className="btn-primary flex-1 py-3 text-base disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Tallying the votes…" : "Votes Are Final 🗳️ (All Leagues)"}
            </button>
            <button
              type="button"
              onClick={clearForm}
              className="btn-secondary px-5 py-3 text-sm"
            >
              Clear Form
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function TribePlayerGrid({
  tribeEntries,
  allPlayers,
  selected,
  onToggle,
  onToggleTribe,
  accentClass,
}: {
  tribeEntries: [string, { players: Player[]; color: string | null }][];
  allPlayers: Player[];
  selected: string[];
  onToggle: (id: string) => void;
  onToggleTribe?: (ids: string[], allSelected: boolean) => void;
  accentClass: string;
}) {
  if (tribeEntries.length > 0) {
    return (
      <div className="space-y-3">
        {tribeEntries.map(([tribe, { players: tribePlayers, color }]) => {
          const tribeIds = tribePlayers.map((p) => p.id);
          const allSelected = tribeIds.length > 0 && tribeIds.every((id) => selected.includes(id));
          return (
            <div key={tribe}>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  {color && (
                    <div
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                  )}
                  <span className="text-xs font-medium text-text-muted">{tribe}</span>
                </div>
                {onToggleTribe && (
                  <button
                    type="button"
                    onClick={() => onToggleTribe(tribeIds, allSelected)}
                    className="text-xs text-text-muted hover:text-text-primary transition-colors"
                  >
                    {allSelected ? "Deselect all" : "Select all"}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {tribePlayers.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-bg-surface"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      onChange={() => onToggle(p.id)}
                      className={accentClass}
                    />
                    <span className={`text-sm ${p.is_active ? "text-text-primary" : "text-text-muted line-through"}`}>{p.name}</span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-1">
      {allPlayers.map((p) => (
        <label
          key={p.id}
          className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-bg-surface"
        >
          <input
            type="checkbox"
            checked={selected.includes(p.id)}
            onChange={() => onToggle(p.id)}
            className={accentClass}
          />
          <span className={`text-sm ${p.is_active ? "text-text-primary" : "text-text-muted line-through"}`}>{p.name}</span>
        </label>
      ))}
    </div>
  );
}

function SingleSelect({
  label,
  players,
  value,
  onChange,
  extraOptions,
}: {
  label: string;
  players: Player[];
  value: string;
  onChange: (v: string) => void;
  extraOptions?: { value: string; label: string }[];
}) {
  return (
    <div>
      <label className="label text-xs">{label}</label>
      <select
        className="input text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">— None —</option>
        {extraOptions?.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
        {players.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.tribe ? ` (${p.tribe})` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
