#version 300 es
precision highp float;
precision highp int;

// The bark of the log, unrolled: around from left to right, and up from bottom to top. Red is how high it is,
// green and blue how light and how green, and alpha how thick the log is there.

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

float cloudy(vec3 at) {
  return noise(at) * 0.6 + noise(at * 2.6 + 7.0) * 0.4;
}

void main() {
  vec2 at = gl_FragCoord.xy / size;
  float angle = at.x * 6.2831853;
  // On a circle, so that the left and the right side meet.
  vec3 skin = vec3(cos(angle), at.y * tall, sin(angle));

  // Plates with long valleys between them.
  float bend = noise(skin * vec3(1.5, 0.5, 1.5) + 11.0) * 1.2;
  vec3 along = vec3(skin.x * 4.2 + bend, skin.y * 0.75, skin.z * 4.2 + bend);
  float valley = abs(noise(along) * 2.0 - 1.0);
  float fine = abs(noise(along * 2.4 + 5.0) * 2.0 - 1.0);
  float high = smoothstep(0.0, 0.42, valley) * 0.75 + smoothstep(0.0, 0.5, fine) * 0.25;

  float light = cloudy(skin * vec3(1.7, 0.9, 1.7)) * 0.75 + noise(skin * vec3(9, 3, 9)) * 0.25;
  float moss = smoothstep(0.56, 0.72, cloudy(skin * vec3(1.3, 0.8, 1.3) + 21.0));
  float thick = noise(vec3(skin.x * 1.2, skin.y * 0.8, skin.z * 1.2) + 3.0);
  colour = vec4(high, light, moss, thick);
}
