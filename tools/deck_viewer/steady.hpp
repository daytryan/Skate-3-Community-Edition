#pragma once
// SPDX-License-Identifier: GPL-3.0-only
// ==== steady ==== What other players send is drawn as it comes, and a view, a skater or a picture that goes to and fro many times a
// second would be a strobe light on this screen. Three flashes a second are held to be safe (WCAG 2.3.1); a flash is two turns.
#include <cmath>
#include <cstddef>
#include <deque>
#include <utility>
#include <vector>

class Steady {
public:
    explicit Steady(std::size_t most = 6) : most_(most) {} // the turns a second that are shown
    // `at`: what is seen now, in steps (less than one step is no change); `now`: seconds. False: not to be shown now, from one turn more than
    // that within a second until two seconds after the last such second. A jump of more than 20 steps since the last frame is a turn too.
    bool operator()(const std::vector<float>& at, double now) {
        if (from_.empty()) from_ = far_ = last_ = at;
        const auto apart = [](const std::vector<float>& a, const std::vector<float>& b) { // squared
            float sum = 0.f;
            for (std::size_t k = 0; k < a.size(); ++k) sum += (a[k] - b[k]) * (a[k] - b[k]);
            return sum;
        };
        float back = 0.f; // how far `at` lies back from the furthest point along the way there, times that way
        for (std::size_t k = 0; k < at.size(); ++k) back += (far_[k] - at[k]) * (far_[k] - from_[k]);
        if ((back > 0.f && back * back > apart(far_, from_)) || apart(at, last_) > 400.f) {
            from_ = std::exchange(far_, at);
            turns_.push_back(now);
            if (turns_.size() > most_) {
                if (now - turns_.front() < 1.) until_ = now + 2.;
                turns_.pop_front();
            }
        } else if (apart(at, from_) > apart(far_, from_)) far_ = at;
        last_ = at;
        return now >= until_;
    }

private:
    std::size_t most_;
    std::vector<float> from_, far_, last_; // the place of the last turn, the furthest one from it since, and the last frame's
    std::deque<double> turns_;
    double until_ = -1e9;
};
