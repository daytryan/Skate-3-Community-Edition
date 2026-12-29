#version 460
#extension GL_EXT_ray_query : require
#extension GL_EXT_buffer_reference : require
#extension GL_EXT_buffer_reference_uvec2 : require
#extension GL_EXT_nonuniform_qualifier : require
#extension GL_GOOGLE_include_directive : require
// SPDX-License-Identifier: GPL-3.0-only
// HOST (Community Edition; not TU3) ==== ray tracing ==== (research/RAY_TRACING.md) Reflections: what the shiny surface at a pixel reflects, for the
// world pass's own look-ups of a reflection (map.frag s3_host_cube, the wet ground). First which surface that is: a pane of glass in front of the
// pre-pass's surface (in no depth: the glass is drawn later), else that surface itself where its material has a reflection in the game, or where it
// is wet ground. Then one mirror ray, and what it finds as the game would draw it. Where it finds the sky the game's own reflection stays.
#include "frame_block.glsl"
#include "host_lamp_reach.glsl"
#include "ray_scene.glsl"
#include "ray_shade.glsl"
layout(set = 2, binding = 1) uniform sampler2D scene_depth;
layout(push_constant) uniform Push {
    mat4 clip_to_world;
    vec4 camera;
    vec4 size;  // xy the picture in pixels, w the frame's exposure (map.frag pc.extra.y x .z)
    uvec4 what;
} pc;
layout(location = 0) out vec4 result; // rgb the reflection (display values, as the cubes'), a the distance of the surface that shows it, 0 none

vec3 tone(vec3 x) { // map.frag tone_out
    const vec3 t = clamp(1.0 - x, 0.0, 1.0);
    return clamp(sqrt(max((max(x * 0.25 + 0.75, vec3(1.0)) - t * t) * 0.5, vec3(0.0))) * 1.41, 0.0, 1.0);
}

void main() {
    result = vec4(0.0);
    const float depth = texelFetch(scene_depth, ivec2(gl_FragCoord.xy), 0).r;
    const vec4 h = pc.clip_to_world * vec4(gl_FragCoord.xy / pc.size.xy * 2.0 - 1.0, max(depth, 1e-6), 1.0);
    const float along = 1.0 / h.w;                // the pixel's distance along the view, as gl_FragCoord.w has it
    const float far = min(length(h.xyz) * along, 400.0);
    const vec3 view = normalize(h.xyz);
    RayHit seen = ray_find(pc.camera.xyz, view, far, RAY_GLASS, 0.0005);
    if (!seen.found) {
        if (depth <= 1e-6) return;
        // the pre-pass's own surface, by a ray that starts just before it
        const float back = 0.02 + 0.004 * far;
        seen = ray_find(pc.camera.xyz + view * (far - back), view, 2.0 * back, RAY_STILL, 0.0005);
        if (!seen.found) return;
        seen.distance += far - back;
        const bool wet = (s3_frame.host_weather_ground.y > 0.0 || s3_frame.host_weather_extra.w > 0.0) && seen.normal.y > 0.7;
        if (!seen.shiny && !wet) return;
    }
    const RayHit there = ray_find(seen.place, reflect(view, seen.normal), 300.0, RAY_ALL, 0.002);
    if (!there.found) return;
    if (ray_glows(there)) { result = vec4(tone(there.colour * 4.0), seen.distance / length(h.xyz)); return; } // (the lit signs' program: about 4 x its picture)
    vec3 light = ray_lamp_light(there.place, there.normal);
    const vec3 baked = s3_frame.host_light.x == 0.0 ? ray_baked(there) : vec3(-1.0);
    if (baked.x >= 0.0) light += baked * (ray_own_sky() ? host_sky_level() : 1.0); // without Dynamic Lighting: the lightmap's light, the sun in it
    else {
        light += ray_sky_light(there.normal) * ray_baked_open(there);
        const vec3 sun = ray_sun_direction();
        const float facing = dot(there.normal, sun);
        if (facing > 0.0 && !ray_blocked(there.place, sun, 0.0, 2000.0, RAY_ALL, 2.0)) light += ray_sun_light() * facing;
    }
    result = vec4(tone(there.colour * light * pc.size.w), seen.distance / length(h.xyz));
}
