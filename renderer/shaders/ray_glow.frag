#version 460
#extension GL_EXT_ray_query : require
#extension GL_EXT_buffer_reference : require
#extension GL_EXT_buffer_reference_uvec2 : require
#extension GL_EXT_nonuniform_qualifier : require
#extension GL_GOOGLE_include_directive : require
// SPDX-License-Identifier: GPL-3.0-only
// HOST (Community Edition; not TU3) ==== ray tracing ==== (research/RAY_TRACING.md 3) Emissive Lights: what is made to glow lights what stands
// round it (user 2026-12-29: "make sure the things that are designed to be emissive like the lights and christmas deco and glowing arrows all
// emmis"): the lit signs, neon, a custom map's emission, the Christmas glow and fairy lights (vk_renderer.cpp gather_ray_emitters) and the location
// arrows. Of the ones that reach a pixel one is picked, each as likely as its share of the light, and one ray says whether it is seen. At half
// the picture's size; ray_smooth.frag evens it out. Added to the lamps' light (map.frag s3_ray_glow).
#include "frame_block.glsl"
#include "host_lamp_reach.glsl"
#include "ray_scene.glsl"
layout(set = 2, binding = 1) uniform sampler2D scene_depth;
struct RayEmitter {
    vec4 at;     // xyz its middle, w its size (m2; a point's: 0)
    vec4 facing; // xyz the way it shines, 0 all round; w its light: what a surface square on to it, 1 m off, gets
    vec4 colour; // rgb (brightness 1), a its picture's texture (bits; 0 none: the colour alone)
    vec4 uv;     // xy where on that picture, z how much of it (0..1)
};
layout(set = 2, binding = 4, std430) readonly buffer RayEmitters { RayEmitter ray_emitters[]; };
const int GLOW_CELLS = 48, GLOW_KEPT = 24; // vk_renderer.cpp ray_glow_cells, ray_glow_kept
// xy the low corner (x, z), z 1 / a cell's size; then per cell its strongest emitters, their number + 1, two a word, 0 where they end
layout(set = 2, binding = 5, std430) readonly buffer RayGlowGrid { vec4 glow_grid; uint glow_cells[]; };
layout(push_constant) uniform Push {
    mat4 clip_to_world;
    vec4 camera;
    vec4 size;
    uvec4 what;
} pc;
layout(location = 0) out vec4 result; // rgb the light, a the pixel's distance

vec3 place_at(ivec2 px, out float distance) {
    // (outside the picture: as far as can be, or a border pixel would measure its slope against itself)
    const bool outside = any(lessThan(px, ivec2(0))) || any(greaterThanEqual(px, ivec2(pc.size.xy)));
    const vec4 p = pc.clip_to_world * vec4((vec2(px) + 0.5) / pc.size.xy * 2.0 - 1.0, outside ? 1e-7 : max(texelFetch(scene_depth, px, 0).r, 1e-7), 1.0);
    distance = 1.0 / p.w;
    return p.xyz / p.w;
}
// What emitter i gives a surface at p that faces n, its colour aside
float glow_from(uint i, vec3 p, vec3 n) {
    const RayEmitter e = ray_emitters[i];
    const vec3 to = e.at.xyz - p;
    const float d2 = dot(to, to);
    const vec3 l = to * inversesqrt(max(d2, 1e-6));
    const float away = dot(e.facing.xyz, e.facing.xyz) > 0.0 ? max(0.05 + 0.95 * dot(-l, e.facing.xyz), 0.0) : 1.0;
    const float reach = 900.0 * e.facing.w; // (vk_renderer.cpp: as far as it gives 1 / 900)
    const float edge = clamp(1.0 - (d2 * d2) / (reach * reach), 0.0, 1.0);
    return e.facing.w * away * edge * edge * max((dot(n, l) + 0.15) / 1.15, 0.0) / (d2 + 0.32 * e.at.w + 0.02);
}
float arrow_scale() { // map.frag host_neon_scale
    return mix(0.15, 1.0, s3_frame.host_sky.x != 0.0 ? 1.0 - smoothstep(0.25, 0.5, host_sky_level()) : 0.0);
}
float glow_from_arrow(int k, vec3 p, vec3 n) { // map.frag host_neon_light, one of its points
    const vec3 to = s3_frame.host_neon_points[k].xyz - p;
    const float d2 = dot(to, to), range2 = s3_frame.host_neon_params.y * s3_frame.host_neon_params.y;
    if (d2 >= range2) return 0.0;
    const float x = d2 / range2;
    return max((dot(n, to * inversesqrt(max(d2, 1e-6))) + 0.4) / 1.4, 0.0) * (1.0 - x * x) * (1.0 - x * x) / (d2 + s3_frame.host_neon_params.z);
}

void main() {
    const ivec2 px = min(ivec2(gl_FragCoord.xy) * 2, ivec2(pc.size.xy) - 1);
    result = vec4(0.0, 0.0, 0.0, 6e4); // (the sky: about as much as a half float holds)
    if (texelFetch(scene_depth, px, 0).r <= 1e-6) return;
    const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
    float distance, other;
    const vec3 p = place_at(px, distance), world = pc.camera.xyz + p;
    result.a = distance;
    const ivec2 cell = ivec2(floor((world.xz - glow_grid.xy) * glow_grid.z));
    const bool inside = all(greaterThanEqual(cell, ivec2(0))) && all(lessThan(cell, ivec2(GLOW_CELLS)));
    const int first = inside ? (cell.y * GLOW_CELLS + cell.x) * (GLOW_KEPT / 2) : 0;
    const int arrows = min(int(s3_frame.host_neon_params.x), 6);
    if ((!inside || glow_cells[first] == 0u) && arrows == 0) return;
    const vec3 right = place_at(px + ivec2(1, 0), other) - p, left = p - place_at(px - ivec2(1, 0), other);
    const vec3 down = place_at(px + ivec2(0, 1), other) - p, up = p - place_at(px - ivec2(0, 1), other);
    vec3 n = normalize(cross(dot(down, down) < dot(up, up) ? down : up, dot(right, right) < dot(left, left) ? right : left));
    if (dot(n, p) > 0.0) n = -n;

    const int order[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
    const ivec2 own = ivec2(gl_FragCoord.xy);
    const float turn = float(order[(own.y & 3) * 4 + (own.x & 3)]);
    // one pass over them all: each takes the pick from the ones before it with its share of the light so far
    float pick = (turn + fract(52.9829189 * fract(dot(vec2(own >> 2), vec2(0.06711056, 0.00583715))))) / 16.0;
    float total = 0.0;
    int chosen = -1; // an emitter, or 1000000 + an arrow's point
    for (int k = 0; inside && k < GLOW_KEPT; ++k) {
        const uint i = (glow_cells[first + k / 2] >> (16 * (k & 1))) & 0xffffu;
        if (i == 0u) break;
        const float w = glow_from(i - 1u, world, n);
        if (w <= 0.0) continue;
        total += w;
        const float share = w / total;
        if (pick < share) chosen = int(i - 1u), pick /= share;
        else pick = (pick - share) / (1.0 - share);
    }
    const float scale = arrow_scale();
    for (int k = 0; k < arrows * 5; ++k) {
        const float w = glow_from_arrow(k, world, n) * dot(s3_frame.host_neon_colours[k / 5].rgb, luma) * scale;
        if (w <= 0.0) continue;
        total += w;
        const float share = w / total;
        if (pick < share) chosen = 1000000 + k, pick /= share;
        else pick = (pick - share) / (1.0 - share);
    }
    if (chosen < 0 || total < 1e-5) return;
    vec3 goal, colour;
    if (chosen >= 1000000) {
        const int k = chosen - 1000000;
        goal = s3_frame.host_neon_points[k].xyz;
        colour = s3_frame.host_neon_colours[k / 5].rgb / max(dot(s3_frame.host_neon_colours[k / 5].rgb, luma), 1e-5);
    } else {
        const RayEmitter e = ray_emitters[chosen];
        colour = e.colour.rgb;
        const uint picture = floatBitsToUint(e.colour.a);
        if (picture != 0u) { // what that part of its picture looks like from afar
            const ivec2 size = textureSize(sampler2D(textures[nonuniformEXT(picture)], samplers[0]), 0);
            const vec3 texel = textureLod(sampler2D(textures[nonuniformEXT(picture)], samplers[0]), e.uv.xy, log2(max(float(max(size.x, size.y)) * e.uv.z, 1.0))).rgb;
            colour *= texel * texel;
        }
        goal = e.at.xyz;
        const vec3 axis = dot(e.facing.xyz, e.facing.xyz) > 0.0 ? e.facing.xyz : normalize(goal - world);
        const vec3 t = normalize(cross(abs(axis.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), axis)), b = cross(axis, t);
        const float r = sqrt(pick) * sqrt(e.at.w / 3.14159265) * 0.8, a = turn * 2.3999632; // somewhere on it: a big sign's shadow is soft
        goal += t * (r * cos(a)) + b * (r * sin(a));
    }
    const vec3 at = world + n * (0.004 + 0.0012 * distance), to = goal - at;
    const float far = length(to);
    if (far > 0.12 && ray_blocked(at, to / far, 0.0, far - 0.1, RAY_ALL, 1.0)) return;
    result.rgb = colour * total;
}
