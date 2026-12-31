#version 300 es
precision highp float;

const int STEPS = 20;
const int MOST = 64;
// The camera closes with so much light, and all of the picture loses this part of its own. A flame is darker than a white wall and
// than a face that it lights, and each hole that goes by between two of them would be a flash: what is light loses more.
const float CLOSED = 0.12;
const float CLOSED_LIGHT = 0.28;
// How light something has to be to lose more. The fire lights the room, and its photo does not have that light: there a grey wall
// is already as light as the flames. The person here has it.
const float ROOM_FROM = 0.5;
const float PERSON_FROM = 0.7;

uniform vec2 size;
// How wide the picture is, in heights of it. All distances are.
uniform float wide;
// The middle of the person, their feet and how tall they are.
uniform vec3 body;
uniform sampler2D person;
// The empty room.
uniform sampler2D room;
// Random numbers.
uniform sampler2D grain;
// In seconds.
uniform float now;
// How far up the edge is, in heights of the person. Only while it goes through them they are painted here.
uniform float edge;
uniform bool isBurning;
uniform bool isBack;
uniform float uneven;
uniform float light;
// How high the wall of flames is, in heights of the person: nothing is seen through it.
uniform float wall;
uniform float frayed;
uniform float smoke;
// What a white thing looks like in this room.
uniform vec3 white;
// Camera profile measured from the empty room.
uniform vec3 camBlack;
uniform vec3 camWhite;
uniform vec3 camTint;
uniform float camSat;
uniform float camGrain;
uniform float camSoft;
uniform float seed;
// What was burning before: how long ago, from and to where, and how much.
uniform vec4 past[STEPS];
// Each ember: where it is and where it was, how hot it is, and its radius.
uniform vec4 embers[MOST];
uniform float heats[MOST];
uniform float radii[MOST];
uniform int count;

out vec4 colour;

// Four soft noises from -1 to 1.
vec4 noise(vec2 at) {
  vec2 cell = floor(at), f = at - cell;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return textureLod(grain, (cell + f + 0.5) / 128.0, 0.0) * 2.0 - 1.0;
}

// Two noises that also change where they are, and do not only move.
vec2 alive(vec2 at, float turned) {
  vec4 four = noise(at);
  return four.xy * cos(turned) + four.zw * sin(turned);
}

// How much of the person there is in a square with this side.
float personAt(vec2 at, float side) {
  return textureLod(person, at / vec2(wide, 1.0), log2(side * float(textureSize(person, 0).y))).a;
}

// How high a place is on the person, from 0 at the feet to 1, and what burns before or after its neighbours.
float turnOf(vec2 at, bool fine) {
  vec2 place = at / body.z;
  float rough = noise(place * 3.1 + 5.0).x * 0.5;
  if (fine) {
    // Each one is turned, or the squares of the noise would be seen.
    place = mat2(0.8, 0.6, -0.6, 0.8) * place;
    rough += noise(place * 7.3 + 11.0).y * 0.27;
    place = mat2(0.8, 0.6, -0.6, 0.8) * place;
    rough += noise(place * 19.0).z * 0.15 + noise(place.yx * 43.0 + 0.37 * place * 43.0).w * 0.08;
  }
  return (body.y - at.y) / body.z + rough * uneven;
}

// From 0, far from the person, to 1 on them and next to them.
float personNear(vec2 at) {
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    sum += personAt(at + 0.022 * vec2(i < 2 ? -1 : 1, i % 2 == 0 ? -1 : 1), 0.016);
  }
  return smoothstep(0.0, 0.5, sum);
}

// From 0 to 1, whether a place is in the wall of flames.
float inWall(float turn) {
  return 1.0 - smoothstep(wall - frayed, wall, turn);
}

// The gas that is here now was somewhere else before. It is followed back, to see if it went through the fire.
float burned(vec2 at) {
  float mine = personNear(at) * inWall(turnOf(at, false));
  float heat = 0.0, before = 0.0, torn = 0.0;
  // What goes down when they are back has no edge.
  float ends = isBack ? 0.35 : 0.06;
  for (int i = 0; i < STEPS; i++) {
    float age = past[i].x, passed = age - before, then = now - age;
    before = age;
    vec2 place = at / body.z;
    // Long from below to above, as tongues are. All of it changes slowly: with more, each place would flash too many
    // times in a second. See "taken by a fire" in docs/choices.md before touching a number here.
    vec2 slow = alive(place * vec2(3.6, 1.7) + vec2(0, then * 1.4), then * 1.5);
    vec2 fast = alive(place * vec2(11.0, 3.0) + vec2(3.7, then * 1.7), then * 1.7);
    vec2 small = alive(place * vec2(25.0, 7.0) + vec2(1.3, then * 3.0), then * 2.0);
    vec2 wind = vec2(0.95 * slow.x + 0.75 * fast.x + 0.5 * small.x, 1.75 + 0.5 * slow.y + 0.35 * fast.y);
    // The air comes in from the sides, and the flames end in a point.
    wind.x -= 0.8 * (at.x - body.x) / body.z;
    at += vec2(-wind.x, wind.y) * body.z * passed;
    place = at / body.z;
    // Some places start before others, and from there the tongues go up. Coming back, some also end before.
    float turn = turnOf(at, false) + (isBack ? 0.4 : 0.22) * alive(place * vec2(7.0, 0.8), then * 4.0).y;
    // A little wider than the person, so that they are inside.
    float fuel = past[i].w * smoothstep(0.02, 0.45, personAt(at, 0.032));
    fuel *= smoothstep(past[i].y, past[i].z, turn) * (1.0 - smoothstep(past[i].z - ends, past[i].z + 0.03, turn));
    // It burns in puffs, and between two of them the tongue breaks off. Never all at once, or it would be cut straight.
    float puff = alive(place * vec2(7.5, 1.2) + vec2(9.0, then * 1.2), then * 2.2 + 0.8 * fast.y).x;
    fuel *= smoothstep(-0.45, 0.45, puff + inWall(turn));
    heat += fuel * passed * exp(-age * 3.6);
    // What is painted on the gas goes with it, and gets longer as it does.
    if (i == 4) torn += 0.45 * noise(place * vec2(38.0, 15.0) + 3.0).y;
    if (i == 7) torn += 0.7 * noise(place * vec2(17.0, 6.0)).x;
  }
  heat = 1.75 * (1.0 - exp(-heat * 6.5));
  // It is torn where it is cold, and only gets darker where it is hot. Where nothing burned there is nothing to tear.
  heat = heat * (1.0 + 0.35 * torn) + min(heat, 0.28 * torn - 0.2);
  // The wall is as hot as it takes to see nothing through it.
  return max(heat, mine * max(0.45, 0.62 + 0.5 * torn));
}

// What is left in the air where something burned: it comes out of some spots, goes up slowly and curls.
float smoked(vec2 at) {
  const float EACH = 0.11;
  float sum = 0.0;
  for (int i = 0; i < 8; i++) {
    float age = (float(i) + 0.5) * EACH, then = now - age;
    vec2 place = at / body.z;
    vec2 slow = alive(place * 2.6 + vec2(0, then * 0.9), then * 1.7);
    vec2 fast = alive(place * 7.0 + vec2(8.0, then * 1.7), then * 2.6);
    at += vec2(0.42 * slow.x + 0.34 * fast.x, 0.6 + 0.2 * slow.y) * body.z * EACH;
    place = at / body.z;
    float ago = edge - 1.2 * age - (body.y - at.y) / body.z;
    float spot = smoothstep(0.1, 0.75, noise(place * vec2(17.0, 2.6) + 31.0).x);
    sum += spot * personAt(at, 0.022) * smoothstep(0.05, 0.25, ago) * (1.0 - smoothstep(0.5, 1.3, ago)) * (1.0 - 0.09 * float(i));
  }
  return 1.0 - exp(-0.75 * sum);
}

// None of them counts as a saturated red, which is worse than other colours for who gets ill with flashes.
vec3 fireColour(float heat) {
  vec3 tone = mix(vec3(0.95, 0.52, 0.05), vec3(1.0, 0.58, 0.07), smoothstep(0.1, 0.5, heat));
  tone = mix(tone, vec3(1.0, 0.70, 0.18), smoothstep(0.5, 0.95, heat));
  return mix(tone, vec3(1.0, 0.89, 0.52), smoothstep(0.95, 1.5, heat));
}

// How much of its light something loses. It starts with what is as light as `from`.
float closedFor(vec3 tone, float from) {
  float bright = dot(tone, vec3(0.2126, 0.7152, 0.0722));
  return light * mix(CLOSED, CLOSED_LIGHT, smoothstep(from, from + 0.25, bright));
}

// Puts something over what is seen.
vec4 over(vec4 seen, vec3 tone, float part) {
  return vec4(tone * part, part) + seen * (1.0 - part);
}

float sensorNoise(ivec2 cell, float frame) {
  uint n = uint(cell.x) * 1664525u ^ uint(cell.y) * 1013904223u ^ uint(frame) * 2654435761u;
  n = (n ^ (n >> 15)) * 2246822519u;
  float a = float((n >> 8) & 4095u) / 4095.0;
  float b = float((n >> 20) & 4095u) / 4095.0;
  return a + b - 1.0;
}

// Grades emissive flames softly toward the camera ceiling and grain without losing their glow.
vec3 matchFlame(vec3 tone, float jitter) {
  vec3 ceiling = mix(vec3(1.0), camWhite, 0.35);
  vec3 graded = camBlack * 0.5 + tone * (ceiling - camBlack * 0.5);
  float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
  graded = mix(vec3(luma), graded, mix(1.0, camSat, 0.45));
  return clamp(graded + jitter * camGrain * 0.85, 0.0, 1.0);
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size.y;
  // Coming back, they are already in front of the room before it ends, and what is light behind them would be seen on them.
  vec4 seen = vec4(0, 0, 0, isBack ? light * CLOSED : closedFor(texture(room, at / vec2(wide, 1.0)).rgb, ROOM_FROM));

  float line = 0.0, whole = 0.0;
  if (isBurning) {
    vec4 there = texture(person, at / vec2(wide, 1.0));
    float left = turnOf(at, true) - edge;
    // They are lit and never black: it is a trick, and nobody gets hurt. What would be over white is made darker with all of its
    // colour. Cut there, it would lose its red, and light skin would look green.
    vec3 lit = there.rgb * (1.0 + vec3(0.6, 0.27, 0.05) * light * (0.25 + exp(-max(left, 0.0) * 6.0)));
    lit /= max(1.0, max(lit.r, max(lit.g, lit.b)) / max(there.a, 0.01));
    there.rgb = lit * (1.0 - closedFor(lit / max(there.a, 0.01), PERSON_FROM));
    line = there.a * exp(left > 0.0 ? left * -30.0 : left * 70.0);
    there *= smoothstep(-0.003, 0.003, left);
    whole = there.a * smoothstep(0.02, 0.2, left);
    seen = there + seen * (1.0 - there.a);
  }

  float jitter = sensorNoise(ivec2(gl_FragCoord.xy), seed);
  if (smoke > 0.0) {
    vec3 smokeTone = white * 0.95 * camTint;
    float sl = dot(smokeTone, vec3(0.2126, 0.7152, 0.0722));
    smokeTone = mix(vec3(sl), smokeTone, camSat);
    smokeTone = camBlack + clamp(smokeTone, 0.0, 1.0) * (camWhite - camBlack);
    smokeTone = clamp(smokeTone + jitter * camGrain * 1.15, 0.0, 1.0);
    seen = over(seen, smokeTone, 0.38 * smoke * smoked(at));
  }
  float heat = burned(at);
  // They are still seen through the flames that go up in front of them.
  float flameEdge = smoothstep(0.08, 0.38, heat);
  flameEdge = mix(flameEdge, flameEdge * flameEdge * (3.0 - 2.0 * flameEdge), clamp(camSoft * 0.35, 0.0, 0.6));
  seen = over(seen, matchFlame(fireColour(heat), jitter), flameEdge * (1.0 - 0.25 * whole));
  seen = over(seen, matchFlame(mix(vec3(1.0, 0.58, 0.05), vec3(1.0, 0.96, 0.78), smoothstep(0.35, 0.95, line)), jitter), smoothstep(0.12, 0.6, line));

  float emberSoft = 1.0 + camSoft * 0.28;
  for (int i = 0; i < count; i++) {
    vec2 from = embers[i].xy, way = embers[i].zw - from, to = at - from;
    if (abs(to.x) > 0.06 || abs(to.y) > 0.12) continue;
    float along = clamp(dot(to, way) / (dot(way, way) + 1e-9), 0.0, 1.0);
    // Thinner and colder where it was before; slightly softer radius on soft webcams.
    float far = length(to - way * along) / (radii[i] * emberSoft * (1.0 - 0.45 * along));
    float hot = heats[i] * (1.0 - 0.5 * along);
    seen = over(seen, matchFlame(vec3(1.0, 0.56, 0.05), jitter), 0.7 * hot * exp(-far * far * 0.22));
    seen = over(seen, matchFlame(fireColour(0.3 + 1.2 * hot * exp(-0.7 * far * far)), jitter), min(1.0, hot * 1.8) * exp(-far * far * far * far * 0.4));
  }
  colour = seen;
}
