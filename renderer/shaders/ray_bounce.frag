#version 460
#extension GL_EXT_ray_query : require
#extension GL_EXT_buffer_reference : require
#extension GL_EXT_buffer_reference_uvec2 : require
#extension GL_EXT_nonuniform_qualifier : require
#extension GL_GOOGLE_include_directive : require
// SPDX-License-Identifier: GPL-3.0-only
// HOST (Community Edition; not TU3) ==== ray tracing ==== (research/RAY_TRACING.md) Path Tracing: the light that comes to a pixel of the world from
// everywhere but the sun and the lamps themselves, followed along paths that bounce off what they meet: the open sky where a path leaves, else the
// light on the surface it finds (the sun and a lamp, each by a shadow ray) in that surface's colour, and on from there. At half the picture's size;
// ray_smooth.frag makes the few paths a pixel into an even light. Takes the place of host_dynamic_light's sky term (map.frag s3_ray_bounce).
#include "frame_block.glsl"
#include "host_lamp_reach.glsl"
#include "ray_scene.glsl"
#include "ray_shade.glsl"
layout(set = 2, binding = 1) uniform sampler2D scene_depth;
layout(push_constant) uniform Push {
    mat4 clip_to_world;
    vec4 camera;
    vec4 size;  // xy the picture in pixels
    uvec4 what; // z the paths a pixel, w the bounces
} pc;
layout(location = 0) out vec4 result; // rgb the light, a the pixel's distance

vec3 place_at(ivec2 px, out float distance) {
    // (outside the picture: as far as can be, or a border pixel would measure its slope against itself)
    const bool outside = any(lessThan(px, ivec2(0))) || any(greaterThanEqual(px, ivec2(pc.size.xy)));
    const vec4 p = pc.clip_to_world * vec4((vec2(px) + 0.5) / pc.size.xy * 2.0 - 1.0, outside ? 1e-7 : max(texelFetch(scene_depth, px, 0).r, 1e-7), 1.0);
    distance = 1.0 / p.w;
    return p.xyz / p.w;
}
// Four numbers of a pixel, path and bounce that fill 0..1 evenly over neighbours (R2 / R1 steps of a hash of the pixel): the same every frame.
uint mixed(uint v) { v ^= v >> 16; v *= 0x7feb352du; v ^= v >> 15; v *= 0x846ca68bu; return v ^ (v >> 16); }
vec2 even(uvec2 px, uint k) {
    const float a = 52.9829189 * fract(dot(vec2(px) + 5.588238 * float(k & 63u), vec2(0.06711056, 0.00583715)));
    const uint h = mixed(px.x * 1973u + px.y * 9277u + k * 26699u);
    return vec2(fract(a), float(h & 0xffffffu) / 16777216.0);
}
vec3 toward(vec3 n, vec2 u) { // cosine weighted
    const vec3 t = normalize(cross(abs(n.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), n)), b = cross(n, t);
    const float r = sqrt(u.x), a = 6.2831853 * u.y;
    return normalize(t * (r * cos(a)) + b * (r * sin(a)) + n * sqrt(max(1.0 - u.x, 0.0)));
}
// The sky in a direction, so that all of an open sky gives what ray_sky_light gives. Its sun is lit apart (ray_sun_light): cut off.
vec3 clouded(vec3 light) { // ==== weather ==== (host_weather_overcast)
    return s3_frame.host_weather.y > 0.0 ? mix(light, vec3(dot(light, vec3(0.2126, 0.7152, 0.0722))), s3_frame.host_weather_light.w) * s3_frame.host_weather_light.y : light;
}
vec3 sky_toward(vec3 d) {
    if (!ray_own_sky()) return clouded(0.16 * mix(vec3(0.62, 0.56, 0.48), vec3(0.95, 1.0, 1.1), smoothstep(-0.2, 0.4, d.y)));
    const vec3 e = ray_sky_turn(vec3(d.x, max(d.y, 0.0175), d.z));
    const vec2 at = vec2(atan(e.x, -e.z) * (0.5 / 3.14159265) + 0.5, acos(clamp(e.y, -1.0, 1.0)) / 3.14159265);
    const vec3 seen = textureLod(sampler2D(host_sky_map, samplers[0]), at, 0.0).rgb;
    const float scale = s3_frame.host_sky_sun.w * (0.16 / 0.35), most = 6.0 * max(s3_frame.host_light.z, 1e-3);
    return clouded(seen * min(1.0, most / max(dot(seen, vec3(0.2126, 0.7152, 0.0722)), 1e-6)) * scale);
}
vec3 light_on(RayHit hit, float pick) { // the sun's and one of the lamps', each by a ray
    vec3 light = ray_lamp_seen(hit.place, hit.normal, pick);
    const vec3 sun = ray_sun_direction();
    const float facing = dot(hit.normal, sun);
    if (facing > 0.0 && !ray_blocked(hit.place, sun, 0.0, 2000.0, RAY_ALL, 2.0)) light += ray_sun_light() * facing;
    return light;
}

void main() {
    const ivec2 px = min(ivec2(gl_FragCoord.xy) * 2, ivec2(pc.size.xy) - 1);
    result = vec4(0.0, 0.0, 0.0, 6e4); // (the sky: about as much as a half float holds)
    if (texelFetch(scene_depth, px, 0).r <= 1e-6) return;
    float distance, other;
    const vec3 p = place_at(px, distance);
    const vec3 right = place_at(px + ivec2(1, 0), other) - p, left = p - place_at(px - ivec2(1, 0), other);
    const vec3 down = place_at(px + ivec2(0, 1), other) - p, up = p - place_at(px - ivec2(0, 1), other);
    vec3 n = normalize(cross(dot(down, down) < dot(up, up) ? down : up, dot(right, right) < dot(left, left) ? right : left));
    if (dot(n, p) > 0.0) n = -n;
    const vec3 at = pc.camera.xyz + p + n * (0.004 + 0.0012 * distance);
    vec3 sum = vec3(0.0);
    for (uint path = 0u; path < pc.what.z; ++path) {
        vec3 from = at, facing = n, through = vec3(1.0);
        for (uint bounce = 0u; bounce < pc.what.w; ++bounce) {
            const vec3 direction = toward(facing, even(uvec2(gl_FragCoord.xy), path * 8u + bounce));
            const RayHit hit = ray_find(from, direction, 400.0, RAY_ALL, 0.3);
            if (!hit.found) { sum += through * sky_toward(direction); break; }
            if (hit.glow > 0.0) { sum += bounce == 0u ? vec3(0.0) : through * hit.colour * (hit.glow * ray_glow_gain); break; } // (seen from the first surface: ray_glow.frag's)
            through *= hit.colour;
            sum += through * light_on(hit, even(uvec2(gl_FragCoord.xy), path * 8u + bounce + 4u).y);
            if (bounce + 1u == pc.what.w) sum += through * ray_sky_light(hit.normal) * ray_baked_open(hit); // where the path is cut off
            from = hit.place, facing = hit.normal;
        }
    }
    result = vec4(sum / float(pc.what.z), distance);
}
