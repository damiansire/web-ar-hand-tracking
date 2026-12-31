#version 300 es
precision highp float;
precision highp int;

// The bark of the log, unrolled: around from left to right, and up from bottom to top. Red is how high it is,
// green how weathered/light the bark plate is, blue fine dry lichen/dust patina, and alpha trunk thickness wobble.

uniform vec2 size;
// How many radii go from the bottom to the top.
uniform float tall;

out vec4 colour;

float hash(ivec3 c) {
  uint n = uint(c.x) * 2654435761u ^ uint(c.y) * 3266489917u ^ uint(c.z) * 668265263u;
  n = (n ^ (n >> 15)) * 2246822519u;
  return float((n ^ (n >> 13)) >> 8) / 16777216.0;
}

float noise(vec3 at) {
  ivec3 c = ivec3(floor(at));
  vec3 f = fract(at);
  f = f * f * (3.0 - 2.0 * f);
  vec4 low = vec4(hash(c), hash(c + ivec3(1, 0, 0)), hash(c + ivec3(0, 1, 0)), hash(c + ivec3(1, 1, 0)));
  vec4 high = vec4(hash(c + ivec3(0, 0, 1)), hash(c + ivec3(1, 0, 1)), hash(c + ivec3(0, 1, 1)), hash(c + ivec3(1, 1, 1)));
  vec4 four = mix(low, high, f.z);
  vec2 two = mix(four.xy, four.zw, f.y);
  return mix(two.x, two.y, f.x);
}

float fbm(vec3 at) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += noise(at) * amp;
    at = at * 2.11 + vec3(13.7, 7.1, 19.3);
    amp *= 0.5;
  }
  return sum;
}

float ridged(vec3 at) {
  return abs(noise(at) * 2.0 - 1.0);
}

void main() {
  vec2 at = gl_FragCoord.xy / size;
  float angle = at.x * 6.2831853;
  // On a circle, so that the left and the right side meet.
  vec3 skin = vec3(cos(angle), at.y * tall, sin(angle));

  // Multi-scale irregular bark plates: narrower cracks and heavily textured rough bark scales, not zebra stripes.
  float warpA = (fbm(skin * vec3(2.2, 0.7, 2.2) + 11.0) - 0.5) * 1.45;
  float warpB = (fbm(skin * vec3(5.4, 2.0, 5.4) + 27.0) - 0.5) * 0.55;
  vec3 along = vec3(skin.x * 7.8 + warpA + warpB, skin.y * 1.35, skin.z * 7.8 + warpA - warpB);

  // Narrow deep fissures + denser medium crevices so plates are chunky and finely furrowed.
  float mainFissure = smoothstep(0.0, 0.19, ridged(along));
  float subFissure = smoothstep(0.0, 0.26, ridged(along * vec3(2.15, 1.9, 2.15) + vec3(6.1, 3.4, 9.7)));
  float fineCrack = smoothstep(0.0, 0.32, ridged(along * vec3(4.3, 3.2, 4.3) + vec3(18.3, 5.1, 12.4)));

  // Irregular cross-plate splits break ridges into scaly overlapping oak/pine bark chunks.
  float crossSplit = smoothstep(0.0, 0.18, ridged(vec3(skin.x * 5.6 + warpB, skin.y * 4.2 + warpA * 0.5, skin.z * 5.6)));
  float flaky = fbm(skin * vec3(16.0, 6.5, 16.0) + 41.0);
  float fiber = noise(skin * vec3(46.0, 18.0, 46.0) + 73.0);

  // Combine fissures softly so bark stays rich and natural instead of harsh high-contrast speckles.
  float plate = mix(0.38, 1.0, mainFissure) * mix(0.62, 1.0, subFissure) * mix(0.78, 1.0, crossSplit);
  float high = plate * (0.74 + 0.28 * flaky) * mix(0.86, 1.0, fineCrack) + (fiber - 0.5) * 0.10;
  high = clamp(high, 0.0, 1.0);

  // Natural warm-to-weathered tonal variation per bark chunk plus fibrous grain.
  float chunkTone = fbm(vec3(skin.x * 3.8 + warpB * 0.5, skin.y * 2.1, skin.z * 3.8) + 3.0);
  float tone = chunkTone * 0.55 + flaky * 0.28 + fiber * 0.17;

  // Faint dusty greyish weathering on scattered high bark flakes (never cartoon green moss).
  float patina = smoothstep(0.62, 0.84, fbm(skin * vec3(2.4, 1.4, 2.4) + 31.0)) * smoothstep(0.55, 0.85, high);

  // Subtle organic trunk irregularity and slight knot swellings.
  float thick = fbm(vec3(skin.x * 1.15, skin.y * 0.65, skin.z * 1.15) + 5.0);
  colour = vec4(high, clamp(tone, 0.0, 1.0), clamp(patina, 0.0, 1.0), clamp(thick, 0.0, 1.0));
}
