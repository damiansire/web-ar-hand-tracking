#version 300 es
precision highp float;
precision highp int;

const int MOST = 72;

uniform vec2 size;
// Each puff: its middle, its radius, and how much of it is already eaten.
uniform vec4 puffs[MOST];
uniform float depths[MOST];
uniform int count;
// The middle of the cloud, and how much it grew: the lumps grow and rise with it.
uniform vec3 cloud;
uniform vec3 light;
uniform float side;
// Multi-zone ambient light sampled from the empty room.
uniform vec3 envTop;
uniform vec3 envBottom;
uniform vec3 envLeft;
uniform vec3 envRight;
uniform vec3 envKeyDir;
// Camera profile measured from the empty room.
uniform vec3 camBlack;
uniform vec3 camWhite;
uniform vec3 camTint;
uniform float camSat;
uniform float camGrain;
uniform float seed;

out vec4 colour;

vec2 turn(ivec2 cell) {
  uint n = uint(cell.x) * 2654435761u ^ uint(cell.y) * 3266489917u;
  n = (n ^ (n >> 15)) * 2246822519u;
  n = (n ^ (n >> 13)) * 3266489917u;
  n ^= n >> 16;
  float angle = float(n >> 8) * 6.2831853 / 16777216.0;
  return vec2(cos(angle), sin(angle));
}

float grainAt(ivec2 cell, float frame) {
  uint n = uint(cell.x) * 1664525u ^ uint(cell.y) * 1013904223u ^ uint(frame) * 2654435761u;
  n = (n ^ (n >> 15)) * 2246822519u;
  float a = float((n >> 8) & 4095u) / 4095.0;
  float b = float((n >> 20) & 4095u) / 4095.0;
  return a + b - 1.0;
}

// Noise from -1 to 1, and its slope.
vec3 noise(vec2 at) {
  ivec2 cell = ivec2(floor(at));
  vec2 f = fract(at);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = turn(cell), gb = turn(cell + ivec2(1, 0));
  vec2 gc = turn(cell + ivec2(0, 1)), gd = turn(cell + ivec2(1, 1));
  float a = dot(ga, f), b = dot(gb, f - vec2(1, 0));
  float c = dot(gc, f - vec2(0, 1)), d = dot(gd, f - vec2(1, 1));
  float high = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  vec2 slope = mix(mix(ga, gb, u.x), mix(gc, gd, u.x), u.y);
  slope += du * vec2(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x));
  return vec3(high, slope) * 1.4;
}

// Round lumps with sharp valleys, as in a cauliflower: from 0 in a valley to 1, and the slope.
vec3 lumps(vec2 at) {
  vec3 sum = vec3(0);
  float part = 0.6, slope = 0.6;
  // Each size is turned, or the squares of the noise would be seen.
  mat2 way = mat2(1);
  for (int i = 0; i < 4; i++) {
    vec3 n = noise(way * at + float(i) * 17.3);
    // Soft at the bottom of the valley: a sharp one looks like paper.
    float high = sqrt(n.x * n.x + 0.006);
    sum += vec3(part * high, slope * n.x / high * (n.yz * way));
    part *= 0.5;
    slope *= 0.3;
    way = mat2(1.6, 1.2, -1.2, 1.6) * way;
  }
  return sum;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size.y;
  vec3 lump = lumps((at - cloud.xy) / cloud.z * 6.0);
  vec3 wide = noise((at - cloud.xy) / cloud.z * 3.0 + 40.0);
  vec2 bent = at + wide.yz * 0.008;

  float total = 0.0, inside = -1.0, eaten = 0.0;
  vec3 normal = vec3(0);
  for (int i = 0; i < count; i++) {
    vec2 out_ = (bent - puffs[i].xy) / puffs[i].z;
    float far = dot(out_, out_);
    if (far > 1.6) continue;
    float here = 1.0 - far + lump.x * 0.9 - 0.3 - puffs[i].w;
    float weight = exp(6.0 * (here + depths[i]));
    total += weight;
    inside = max(inside, here);
    eaten += weight * puffs[i].w;
    normal += weight * vec3(out_, sqrt(max(0.05, 1.0 - far)));
  }
  if (inside <= 0.0) {
    colour = vec4(0);
    return;
  }
  normal /= total;
  // Where two puffs meet, their normals do not agree and the mean is short: that is a crease.
  float crease = smoothstep(0.45, 1.0, length(normal));
  normal = normalize(normal + vec3(lump.yz * -0.26, 0));
  bool hasEnv = dot(envTop, vec3(1.0)) > 0.01;
  vec3 sun = hasEnv
    ? normalize(vec3(envKeyDir.x, -envKeyDir.y, envKeyDir.z))
    : normalize(vec3(side * 0.8, -1.0, 0.7));
  float lit = 0.5 + 0.5 * dot(normal, sun);
  lit = lit * mix(0.7, 1.0, crease) * mix(0.8, 1.0, smoothstep(0.05, 0.4, lump.x));
  // The whole cloud is darker below, as each of its puffs.
  lit -= 0.14 * smoothstep(-0.3, 0.6, (at.y - cloud.y) / cloud.z);
  vec3 tone = mix(vec3(0.46, 0.48, 0.52), vec3(0.98, 0.975, 0.965), smoothstep(0.1, 1.0, lit));
  vec3 envTint = light;
  if (hasEnv) {
    vec3 sideCol = mix(envLeft, envRight, 0.5 + 0.5 * normal.x);
    vec3 vertCol = mix(envTop, envBottom, 0.5 + 0.5 * normal.y);
    envTint = mix(sideCol, vertCol, 0.45 + 0.35 * abs(normal.y));
  }
  vec3 graded = tone * envTint * camTint;
  float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
  graded = mix(vec3(luma), graded, camSat);
  vec3 floorToe = camBlack * 0.85;
  graded = min(sqrt(graded * graded + floorToe * floorToe), camWhite);
  graded = clamp(graded + grainAt(ivec2(gl_FragCoord.xy), seed) * camGrain * 1.15, 0.0, 1.0);
  // The older it is, the more can be seen through it.
  float seen = smoothstep(0.0, mix(0.3, 1.1, clamp(eaten / total, 0.0, 1.0)), inside);
  colour = vec4(graded, 1) * seen;
}
