// SPDX-License-Identifier: GPL-3.0-only
// ==== picture bloom ==== (research/OVERHAUL_BLOOM.md) The Graphics Overhaul's Bloom: from the picture's values to light and back. Float functions
// only, so tests/rendering/picture_bloom_tests.cpp compiles these same lines as C++.
// The scene the last colour step waits for holds light x exposure through Skate 3's tone curve (map.frag tone_out: 0.997 sqrt(1 - (1 - x)^2)); its inverse
// gives the light back, 0.297 = white on screen, 1 = the most the curve holds (3.4 x white).
const float picture_bloom_white = 0.297;
float picture_bloom_light(float shown) {
    float s = shown / 0.99702;
    return 1.0 - sqrt(max(1.0 - s * s, 0.0));
}
float picture_bloom_shown(float light) {
    float t = 1.0 - min(max(light, 0.0), 1.0);
    return 0.99702 * sqrt(1.0 - t * t);
}
// How much of a pixel's light spreads, by its brightest channel: next to nothing below white (a sunlit wall keeps its light to itself), all of it at the
// curve's end, and there more than the curve kept: what is cut off at its end (the sun, a lit sign, a glint) was brighter than that.
float picture_bloom_share(float brightest) {
    float t = min(max((brightest - 0.5 * picture_bloom_white) / (1.0 - 0.5 * picture_bloom_white), 0.0), 1.0);
    return t * t * (1.0 + 3.0 * t * t * t * t);
}
