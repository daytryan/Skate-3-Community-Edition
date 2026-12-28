#pragma once
// SPDX-License-Identifier: GPL-3.0-only
// ==== round pace ==== What a round believes of the other players' games (online_challenge.hpp), so that one that sends what no true game
// does neither rushes nor splits it.
#include <cstdint>
#include <optional>
#include <utility>

// One player's facts, by run and tick: each comes after the one before it (a game skips ticks after a stall, never back), and after the one
// that says it waits at a sync point the next is of a later base (ticks count from the sync points so far << 20). Any other would be in time
// for a slow game and too late for a fast one. Every game gets them in the same order, so all of them leave out the same ones.
class FactsOrder {
public:
    bool next(std::uint32_t stint, std::uint32_t tick, bool syncing) {
        const std::pair at{stint, tick};
        if (newest_ && (at <= *newest_ || (waits_ && stint == newest_->first && tick >> 20 == newest_->second >> 20))) return false;
        newest_ = at;
        waits_ = syncing;
        return true;
    }

private:
    std::optional<std::pair<std::uint32_t, std::uint32_t>> newest_;
    bool waits_ = false; // the newest one said it waits at a sync point
};

// Whether a game that is behind the others may hurry, with `made` ticks made in the `seconds` since its run began: it makes up what it lost
// (a hitch, a slower clock) and two seconds the others may have begun before it. Their word alone never runs a round faster than Online
// Speed does (61.5 ticks a second).
inline bool may_hurry(std::uint32_t made, double seconds) { return made < seconds * 63. + 120.; }
