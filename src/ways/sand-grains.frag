#version 300 es
precision highp float;

in vec3 vTint;
in float vAge;
in float vSeed;
in float vSize;
in float vAlpha;
in vec2 vDir;
in float vStretch;
in float vResting;

uniform vec3 light;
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

float sensorNoise(ivec2 cell, float frame) {
  uint n = uint(cell.x) * 1664525u ^ uint(cell.y) * 1013904223u ^ uint(frame) * 2654435761u;
  n = (n ^ (n >> 15)) * 2246822519u;
  float a = float((n >> 8) & 4095u) / 4095.0;
  float b = float((n >> 20) & 4095u) / 4095.0;
  return a + b - 1.0;
}

vec3 matchCamera(vec3 col) {
  // Keep tint restrained on sand so red-wall flash safety is preserved.
  col *= mix(vec3(1.0), camTint, 0.45);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, camSat);
  vec3 floorToe = camBlack * 0.85;
  col = min(sqrt(col * col + floorToe * floorToe), camWhite);
  return clamp(col + sensorNoise(ivec2(gl_FragCoord.xy), seed) * camGrain * 0.9, 0.0, 1.0);
}

void main() {
  vec2 centered = gl_PointCoord - 0.5;
  vec2 alongAxis = vDir;
  vec2 crossAxis = vec2(-vDir.y, vDir.x);
  // Multiply across by vStretch (not divide along) so stretched sprites become crisp elongated streaks.
  float along = dot(centered, alongAxis) * 2.0;
  float across = dot(centered, crossAxis) * 2.0 * max(1.0, vStretch);
  float dist = length(vec2(along, across));
  if (dist >= 1.0) discard;

  float angle = atan(across, along);
  float rough = dist * (1.0 + 0.14 * sin(angle * 3.0 + vSeed * 19.0));
  float shape = 1.0 - smoothstep(0.55, 1.0, rough);
  float alpha = shape * vAlpha * mix(0.92, 0.72, vResting);
  if (alpha <= 0.004) discard;

  vec3 n = normalize(vec3(-across * 0.65, -along * 0.65, 0.76));
  vec3 keyDir = normalize(envKeyDir);
  vec3 envLight = light;
  if (dot(envTop, vec3(1.0)) > 0.01) {
    vec3 sideCol = mix(envLeft, envRight, 0.5 + 0.5 * n.x);
    vec3 vertCol = mix(envBottom, envTop, 0.5 + 0.5 * n.y);
    envLight = mix(sideCol, vertCol, 0.45 + 0.35 * abs(n.y));
  }

  float toneHint = clamp(dot(vTint, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  float wrap = clamp((dot(n, keyDir) + 0.35) / 1.35, 0.0, 1.0);
  float shade = clamp(mix(0.32, 1.0, wrap) * (0.72 + 0.32 * vSeed + 0.14 * toneHint), 0.0, 1.0);

  // Unified dry quartz sand ramp matching sand.frag.
  vec3 tone = mix(vec3(0.36, 0.26, 0.17), vec3(0.68, 0.53, 0.36), smoothstep(0.0, 0.55, shade));
  tone = mix(tone, vec3(0.84, 0.70, 0.51), smoothstep(0.50, 1.0, shade));
  vec3 sandCol = matchCamera(tone * mix(light, envLight, 0.7));

  // Blend only a subtle fleeting hint of the source colour right at detachment so no blue confetti appears.
  vec3 col = mix(vTint, sandCol, 0.82 + 0.18 * smoothstep(0.0, 0.08, vAge));
  colour = vec4(col * alpha, alpha);
}
