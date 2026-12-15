"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Player, Prediction } from "@/types/database";
import { FINALE_DEFAULTS, ordinal } from "@/lib/finale";

interface FinalePick {
  pick_type: "fifth_place" | "fourth_place" | "final_three" | "winner" | "placement" | "final_challenge";
  player_id: string;
  position?: number | null;
  points_allocated: number;
}

interface PredictionsFormProps {
  leagueId: string;
  episodeId: string;
  teamId: string;
  players: Player[];
  existingPredictions: Prediction[];
  existingTitlePickPlayerId: string | null;
  isFinale?: boolean;
  existingFinalePicks?: FinalePick[];
  placementPoints?: number;
  winnerPoints?: number;
  finalChallengePoints?: number;
}

export default function PredictionsForm({
  leagueId,
  episodeId,
  teamId,
  players,
  existingPredictions,
  existingTitlePickPlayerId,
  isFinale = false,
  existingFinalePicks = [],
  placementPoints = FINALE_DEFAULTS.FINALE_PLACEMENT_POINTS,
  winnerPoints = FINALE_DEFAULTS.FINALE_WINNER_POINTS,
  finalChallengePoints = FINALE_DEFAULTS.FINAL_CHALLENGE_POINTS,
}: PredictionsFormProps) {
  const router = useRouter();

  const initialAllocations: Record<string, number> = {};
  for (const pred of existingPredictions) {
    initialAllocations[pred.player_id] = pred.points_allocated;
  }

  const [allocations, setAllocations] = useState<Record<string, number>>(initialAllocations);
  const [titlePickPlayerId, setTitlePickPlayerId] = useState<string>(
    existingTitlePickPlayerId || ""
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const totalAllocated = Object.values(allocations).reduce((sum, v) => sum + v, 0);
  const remaining = 10 - totalAllocated;

  // Finale state (only used when isFinale)
  const initialPlacements: Record<number, string> = {};
  let initialWinner = "";
  let initialChallenge = "";
  for (const fp of existingFinalePicks) {
    if (fp.pick_type === "placement" && fp.position) initialPlacements[fp.position] = fp.player_id;
    else if (fp.pick_type === "winner") initialWinner = fp.player_id;
    else if (fp.pick_type === "final_challenge") initialChallenge = fp.player_id;
  }
  const [placements, setPlacements] = useState<Record<number, string>>(initialPlacements);
  const [winnerPick, setWinnerPick] = useState<string>(initialWinner);
  const [challengePick, setChallengePick] = useState<string>(initialChallenge);

  const positions = players.map((_, i) => i + 1); // 1st … last, one slot per castaway left
  const placementsFilled = positions.filter((n) => placements[n]).length;

  function setPlacement(position: number, playerId: string) {
    setPlacements((prev) => {
      const next = { ...prev };
      // A castaway can only sit in one slot
      for (const [pos, pid] of Object.entries(next)) {
        if (pid === playerId) delete next[Number(pos)];
      }
      if (playerId) next[position] = playerId;
      else delete next[position];
      return next;
    });
  }

  function setAllocation(playerId: string, value: number) {
    if (value < 0) return;
    const newTotal = totalAllocated - (allocations[playerId] || 0) + value;
    if (newTotal > 10) return;
    setAllocations({ ...allocations, [playerId]: value });
  }

  async function handleSubmit() {
    if (isFinale) {
      if (placementsFilled !== positions.length) {
        setError("Fill in every placement");
        return;
      }
      if (!winnerPick) {
        setError("Pick your Sole Survivor");
        return;
      }
    } else if (totalAllocated !== 10) {
      setError("You must allocate exactly 10 points total");
      return;
    }

    setLoading(true);
    setError(null);

    const requests: Promise<Response>[] = [
      fetch("/api/title-picks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          league_id: leagueId,
          episode_id: episodeId,
          player_id: titlePickPlayerId || null,
        }),
      }),
    ];

    if (!isFinale) {
      const allocationList = Object.entries(allocations)
        .filter(([, pts]) => pts > 0)
        .map(([player_id, points_allocated]) => ({ player_id, points_allocated }));

      requests.push(
        fetch("/api/predictions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            league_id: leagueId,
            episode_id: episodeId,
            team_id: teamId,
            allocations: allocationList,
          }),
        })
      );
    }

    if (isFinale) {
      requests.push(
        fetch("/api/finale-predictions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            league_id: leagueId,
            episode_id: episodeId,
            placements: Object.entries(placements).map(([position, player_id]) => ({
              player_id,
              position: Number(position),
            })),
            winner: winnerPick || null,
            final_challenge: challengePick || null,
          }),
        })
      );
    }

    const responses = await Promise.all(requests);
    setLoading(false);

    for (const res of responses) {
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Submission failed");
        return;
      }
    }

    setSuccess(true);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {/* Title Pick */}
      <div className="card">
        <h2 className="section-title mb-1">Episode Title Pick</h2>
        <p className="text-xs text-text-muted mb-3">
          Who says the episode title? Worth{" "}
          <strong className="text-accent-gold">3 pts</strong> if correct.
        </p>
        <select
          className="input text-sm"
          value={titlePickPlayerId}
          onChange={(e) => setTitlePickPlayerId(e.target.value)}
        >
          <option value="">— No pick —</option>
          <option value="jeff_probst">Jeff Probst (Host)</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.tribe ? ` (${p.tribe})` : ""}
            </option>
          ))}
        </select>
      </div>

      {/* Vote Allocations — hidden on finale (5th place replaces it) */}
      {!isFinale && (
      <div className="card">
        <div className="flex items-center justify-between mb-1">
          <h2 className="section-title mb-0">Vote Predictions</h2>
          <div
            className={`text-sm font-bold tabular-nums px-3 py-1 rounded-full border ${
              totalAllocated === 10
                ? "text-green-400 border-green-700/40 bg-green-900/20"
                : "text-accent-orange border-accent-orange/30 bg-accent-orange/5"
            }`}
          >
            {totalAllocated} / 10 pts
          </div>
        </div>
        <p className="text-xs text-text-muted mb-4">
          Allocate 10 points across players you think will be voted out. If your player is
          eliminated, you earn those points.
        </p>

        {/* Progress bar */}
        <div className="w-full h-1.5 bg-bg-surface rounded-full mb-5 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-200"
            style={{
              width: `${Math.min(100, (totalAllocated / 10) * 100)}%`,
              background:
                totalAllocated === 10
                  ? "linear-gradient(90deg, #22c55e, #16a34a)"
                  : "linear-gradient(90deg, #ff6a00, #c9a84c)",
            }}
          />
        </div>

        {success && (
          <div className="mb-4 p-3 rounded-lg bg-green-900/20 border border-green-700/30 text-green-400 text-sm">
            🔥 Votes cast! You can update them until the deadline.
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-900/20 border border-red-700/30 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Player cards grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {players.map((player) => {
            const allocated = allocations[player.id] || 0;
            return (
              <div
                key={player.id}
                className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                  allocated > 0
                    ? "border-accent-orange/40 bg-accent-orange/5"
                    : "border-border bg-bg-surface"
                }`}
              >
                <div className="min-w-0 mr-3">
                  <p className="text-sm font-medium text-text-primary truncate">{player.name}</p>
                  {player.tribe && (
                    <p className="text-xs text-text-muted">{player.tribe}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAllocation(player.id, Math.max(0, allocated - 1))}
                    disabled={allocated === 0}
                    className="w-7 h-7 rounded border border-border bg-bg-card text-text-primary hover:border-accent-orange transition-colors text-sm font-bold disabled:opacity-30"
                  >
                    −
                  </button>
                  <span
                    className={`w-6 text-center font-bold text-sm tabular-nums ${
                      allocated > 0 ? "text-accent-orange" : "text-text-muted"
                    }`}
                  >
                    {allocated}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAllocation(player.id, Math.min(10, allocated + 1))}
                    disabled={remaining === 0}
                    className="w-7 h-7 rounded border border-border bg-bg-card text-text-primary hover:border-accent-orange transition-colors text-sm font-bold disabled:opacity-30"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <button
          onClick={handleSubmit}
          disabled={loading || totalAllocated !== 10}
          className="btn-primary w-full mt-5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading
            ? "Casting your vote..."
            : totalAllocated === 10
            ? "Cast Your Vote 🗳️"
            : `Allocate ${remaining} more point${remaining !== 1 ? "s" : ""}`}
        </button>
      </div>
      )}

      {/* Error message — shown for finale form too (only-finale flow) */}
      {isFinale && error && (
        <div className="card border border-red-700/30 bg-red-900/20 text-red-400 text-sm">
          {error}
        </div>
      )}
      {isFinale && success && (
        <div className="card border border-green-700/30 bg-green-900/20 text-green-400 text-sm">
          🏆 Finale picks locked in!
        </div>
      )}

      {/* Finale Predictions */}
      {isFinale && (
        <>
          {/* Placement chart */}
          <div className="card">
            <h2 className="section-title mb-1">🏝️ Placement Chart</h2>
            <p className="text-xs text-text-muted mb-3">
              Rank everyone still in the game — 1st through {ordinal(positions.length)}. Worth{" "}
              <strong className="text-accent-gold">{placementPoints} pts</strong> for each placement
              you get exactly right ({placementsFilled}/{positions.length} filled).
            </p>
            <div className="space-y-2">
              {positions.map((position) => {
                const chosen = placements[position] || "";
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
                      value={chosen}
                      onChange={(e) => setPlacement(position, e.target.value)}
                    >
                      <option value="">— Pick a castaway —</option>
                      {players.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Winner Pick */}
          <div className="card">
            <h2 className="section-title mb-1">👑 Sole Survivor</h2>
            <p className="text-xs text-text-muted mb-3">
              Your winner vote. Worth <strong className="text-accent-gold">{winnerPoints} pts</strong>{" "}
              if correct — on top of the placement points.
            </p>
            <select
              className="input text-sm"
              value={winnerPick}
              onChange={(e) => setWinnerPick(e.target.value)}
            >
              <option value="">— No pick —</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {/* Final Challenge */}
          <div className="card">
            <h2 className="section-title mb-1">🔥 Final Immunity Challenge</h2>
            <p className="text-xs text-text-muted mb-3">
              Who wins the final immunity challenge? Worth{" "}
              <strong className="text-accent-gold">{finalChallengePoints} pts</strong> if correct.
            </p>
            <select
              className="input text-sm"
              value={challengePick}
              onChange={(e) => setChallengePick(e.target.value)}
            >
              <option value="">— No pick —</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          <button
            onClick={handleSubmit}
            disabled={loading || placementsFilled !== positions.length || !winnerPick}
            className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading
              ? "Casting your vote..."
              : placementsFilled !== positions.length
              ? `Fill ${positions.length - placementsFilled} more placement${positions.length - placementsFilled !== 1 ? "s" : ""}`
              : !winnerPick
              ? "Pick your Sole Survivor"
              : "Cast Your Finale Picks 🏆"}
          </button>
        </>
      )}
    </div>
  );
}
