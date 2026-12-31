#version 300 es
precision highp float;
precision highp int;

uniform vec2 size;
// The middle of the person on the floor, in heights of the picture, how tall they are, and half of how wide they are,
// in heights of themselves. Then, how wide the picture is.
uniform vec2 foot;
uniform float tall;
uniform float broad;
uniform float wide;
uniform sampler2D room;
uniform sampler2D person;
// Each point of it is a grain: how bright it is, which way it leans, and some luck.
uniform sampler2D grains;
// How many times the picture of the grains fits in the person.
uniform float fine;
// The darkest and the brightest of the person, from 0 to 1.
uniform vec2 tones;
uniform vec3 light;
uniform float side;
// To which side the wind goes, -1 or 1.
uniform float blow;
// Camera profile measured from the empty room.
uniform vec3 camBlack;
uniform vec3 camWhite;
uniform vec3 camTint;
uniform float camSat;
uniform float camGrain;
uniform float camSoft;
uniform float seed;

uniform float climb;
uniform float carried;
uniform float crack;
// How many of the edges between two pieces do not crack, from 0 to 1.
uniform float joined;
// How much sand is loose on the statue, and how far it has fallen.
uniform float loose;
uniform float dropped;
uniform float slump;
uniform float poured;
uniform float heap;
uniform float wind;
uniform float gust;
uniform float opened;
uniform float shut;

out vec4 colour;

const float PIECE = 0.17; // How large a piece of the statue is.
const float GROUPS = 6.0; // The pieces fall in this many times.
const float APART = 0.06; // How long after the last ones, in seconds.
const float LASTS = 0.38; // How long until nothing is left of a piece that falls, in seconds.
const vec2 HEART = vec2(0.0, 0.6); // Where the statue breaks first.

vec3 luck(ivec2 cell) {
  uint n = uint(cell.x) * 2654435761u ^ uint(cell.y) * 3266489917u;
  n = (n ^ (n >> 15)) * 2246822519u;
  n = (n ^ (n >> 13)) * 3266489917u;
  n ^= n >> 16;
  return vec3(n & 1023u, (n >> 10) & 1023u, (n >> 20) & 1023u) / 1023.0;
}

// Without smaller copies of them: they are never seen from further away, and where the program takes another way the
// graphics could not say how far.
vec4 grainAt(vec2 at) {
  return textureLod(grains, at * fine, 0.0);
}

// Soft hills, from 0 to 1.
float hills(vec2 at) {
  ivec2 cell = ivec2(floor(at));
  vec2 f = fract(at);
  f = f * f * (3.0 - 2.0 * f);
  float low = mix(luck(cell).x, luck(cell + ivec2(1, 0)).x, f.x);
  return mix(low, mix(luck(cell + ivec2(0, 1)).x, luck(cell + ivec2(1, 1)).x, f.x), f.y);
}

void put(inout vec4 under, vec3 tone, float much) {
  under = vec4(tone * much, much) + under * (1.0 - much);
}

vec2 partOf(vec2 at) {
  return (foot + at * vec2(1, -1) * tall) / vec2(wide, 1.0);
}

// The person, as blurred as if the picture was made 2 to the power of rough times smaller, without its squares.
vec4 personAt(vec2 at, int rough) {
  float level = float(rough);
  vec2 many = vec2(textureSize(person, rough));
  vec2 spot = clamp(partOf(at), 0.0, 1.0) * many - 0.5;
  vec2 f = fract(spot), cell = spot - f, g = 1.0 - f;
  vec2 first = g * g * g / 6.0, last = f * f * f / 6.0;
  vec2 mid = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), next = 1.0 - first - mid - last;
  vec2 low = first + mid, high = next + last;
  vec2 a = (cell - 0.5 + mid / low) / many, b = (cell + 1.5 + last / high) / many;
  return low.y * (low.x * textureLod(person, a, level) + high.x * textureLod(person, vec2(b.x, a.y), level)) +
    high.y * (low.x * textureLod(person, vec2(a.x, b.y), level) + high.x * textureLod(person, b, level));
}

// Without the care of the other one: enough to know who is there.
float isThere(vec2 at, float rough) {
  return textureLod(person, clamp(partOf(at), 0.0, 1.0), rough).a;
}

float toneOf(vec4 part) {
  float bright = dot(part.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(part.a, 0.02);
  return clamp((bright - tones.x) / (tones.y - tones.x), 0.0, 1.0);
}

// How far the statue comes out: round as a body, with their picture carved in it. The tone is given too.
vec2 reliefAt(vec2 at) {
  vec4 near = personAt(at, 2), far = personAt(at, 5);
  float tone = toneOf(near);
  return vec2(0.075 * smoothstep(0.25, 1.0, far.a) + 0.018 * tone + 0.02 * toneOf(far), tone);
}

// Which way the statue looks here, and the tone.
vec4 carvedAt(vec2 at) {
  const vec2 STEP = vec2(0.006, 0);
  vec2 here = reliefAt(at);
  vec2 slope = vec2(reliefAt(at + STEP.xy).x, reliefAt(at + STEP.yx).x) - here.x;
  return vec4(-slope / STEP.x, 1.0, here.y);
}

float sensorNoise(ivec2 cell, float frame) {
  uint n = uint(cell.x) * 1664525u ^ uint(cell.y) * 1013904223u ^ uint(frame) * 2654435761u;
  n = (n ^ (n >> 15)) * 2246822519u;
  float a = float((n >> 8) & 4095u) / 4095.0;
  float b = float((n >> 20) & 4095u) / 4095.0;
  return a + b - 1.0;
}

// Grades synthetic sand and dust into the room's dynamic range, subtle cast and noise floor.
vec3 matchCamera(vec3 col) {
  // Keep tint gentle on sand so red-wall flash safety from light.ts is preserved.
  col *= mix(vec3(1.0), camTint, 0.45);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, camSat);
  vec3 floorToe = camBlack * 0.85;
  col = min(sqrt(col * col + floorToe * floorToe), camWhite);
  return clamp(col + sensorNoise(ivec2(gl_FragCoord.xy), seed) * camGrain * 1.1, 0.0, 1.0);
}

// Dry sand, with a grain of it. Lit is how much light it gets, from 0 to 1.
vec3 sandy(float lit, float grain) {
  vec3 tone = mix(vec3(0.27, 0.17, 0.10), vec3(0.72, 0.53, 0.33), smoothstep(0.0, 0.5, lit));
  tone = mix(tone, vec3(1.0, 0.87, 0.65), smoothstep(0.42, 1.0, lit));
  // Soft webcams reduce crisp micro-grain contrast slightly so the statue matches lens sharpness.
  float grainMix = mix(0.76, 0.52, clamp(camSoft * 0.35, 0.0, 1.0));
  return matchCamera(tone * (1.0 - 0.5 * grainMix + grainMix * grain) * light);
}

vec3 sunny() {
  return normalize(vec3(side < 0.0 ? side * 0.7 - 0.45 : side * 0.7 + 0.45, 0.75, 0.55));
}

float litBy(vec3 normal, vec4 grain) {
  normal = normalize(normal + vec3(grain.yz - 0.5, 0) * 0.9);
  return 0.16 + 0.84 * max(0.0, dot(normal, sunny())) + 0.08 * normal.y;
}

struct Piece {
  vec2 middle;
  float edge;
  vec3 luck;
  // The same for the two pieces of an edge.
  float crack;
};

// The piece of the statue that is here, and how far its edge is.
Piece pieceAt(vec2 at) {
  at += 0.04 * (vec2(hills(at * 11.0), hills(at * 11.0 + 50.0)) - 0.5);
  at += 0.014 * (vec2(hills(at * 47.0), hills(at * 47.0 + 50.0)) - 0.5);
  ivec2 cell = ivec2(floor(at / PIECE)), mine = cell, other = cell;
  vec2 one = vec2(9), two = vec2(9);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 here = cell + ivec2(x, y);
    vec2 to = (vec2(here) + 0.05 + 0.9 * luck(here).xy) * PIECE - at;
    if (dot(to, to) < dot(one, one)) {
      two = one;
      other = mine;
      one = to;
      mine = here;
    } else if (dot(to, to) < dot(two, two)) {
      two = to;
      other = here;
    }
  }
  return Piece(at + one, dot(0.5 * (one + two), normalize(two - one)), luck(mine), luck(mine + other + 900).x);
}

// In which turn it falls: first the ones in the middle, and a little by luck.
float groupOf(Piece piece) {
  float far = distance(piece.middle, HEART) / 0.75;
  return clamp(floor((far * 0.8 + piece.luck.z * 0.3) * GROUPS), 0.0, GROUPS - 1.0);
}

// Where the statue ends above: it falls from the top, and what is left is steep as a heap of dry sand.
float topAt(float x) {
  float steep = mix(1.1, 0.5, slump) * smoothstep(0.0, 0.12, slump);
  float bumps = 0.10 * (hills(vec2(x * 5.0, slump * 1.5)) - 0.5) + 0.07 * (hills(vec2(x * 17.0, slump * 2.0 + 9.0)) - 0.5);
  return mix(1.06, -0.12, slump) - steep * (sqrt(x * x + 0.006) - 0.077) + smoothstep(0.0, 0.12, slump) * bumps;
}

float duneAt(float x) {
  float reach = broad * 0.8 + 0.28;
  // The wind takes it from the side where it comes, and its top moves to the other.
  float along = x * blow / reach, top = 0.7 * wind;
  float far = (along - top) / (along > top ? 1.0 - 0.35 * wind : 1.0 + 0.7 * wind);
  float high = heap * (1.12 - sqrt(far * far + 0.03)) + 0.12 * heap * (hills(vec2(x * 6.0, 3.0)) - 0.5);
  return high - heap * 1.4 * smoothstep(0.0, 1.0, wind * 1.5 - 0.3 - 0.3 * along) - 0.02 * (1.0 - smoothstep(0.0, 0.04, heap));
}

// How far this is behind the edge of the sand that climbs. When it has climbed all, the lowest place between two of its
// tongues is over the head.
float behindAt(vec2 at) {
  float tongues = 0.75 * hills(vec2(at.x * 7.0, at.y * 1.5 + 4.0)) + 0.25 * hills(vec2(at.x * 17.0 + 7.0, at.y * 3.5));
  return climb * 1.5 - at.y - 0.44 * (1.0 - tongues);
}

// Sand that falls: how much of it is here, and a grain. They are stretched, as they are seen when they are this fast.
vec2 fallingAt(vec2 at, float fallen) {
  float fast = grainAt(vec2(at.x * 1.5, (at.y + fallen) / 5.0)).x;
  float slow = grainAt(vec2(at.x * 0.9 + 0.3, (at.y + fallen * 0.75) / 9.0)).x;
  float one = grainAt(vec2(at.x, (at.y + fallen) / 1.7)).y;
  return vec2(0.55 * fast + 0.45 * slow, 0.35 * fast + 0.65 * one);
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size.y;
  vec2 p = (at - foot) * vec2(1, -1) / tall;
  vec4 seen = vec4(0);

  // What is left of the statue sinks, the more the higher it is, and gets wider below.
  float sunk = 0.34 * min(1.0, 1.25 * slump);
  vec2 q = vec2(p.x / (1.0 + 0.4 * sunk * (1.0 - p.y)), p.y);
  if (sunk > 0.001) q.y = (1.0 - sqrt(max(0.0, 1.0 - 4.0 * sunk * p.y))) / (2.0 * sunk);
  float body = smoothstep(0.05, 0.3, isThere(q, 2.0));

  Piece piece = Piece(vec2(0), 1.0, vec3(0), 0.0);
  if (body > 0.0 && (crack > 0.0 || opened > 0.0)) piece = pieceAt(q);
  float isGone = opened > groupOf(piece) * APART ? 1.0 : 0.0;

  if (shut > 0.0) {
    // Out of the statue, the camera is seen again a little after.
    float isOpen = opened < 0.0 ? 0.0 : smoothstep(0.0, 0.12, opened * 1.9 - 0.12 - distance(p, HEART));
    isOpen = max(isOpen, body * isGone);
    put(seen, texture(room, at / vec2(wide, 1.0)).rgb, shut * (1.0 - isOpen));
  }

  float behind = behindAt(p);
  float top = topAt(p.x);
  if (body > 0.0 && slump < 1.0 && climb > 0.0) {
    vec4 grain = grainAt(q - vec2(0, carried));
    // Its shadow goes before it, over the person, staying above the room's shadow floor.
    put(seen, camBlack * 0.65, 0.48 * body * smoothstep(-0.06, 0.0, behind) * step(behind, 0.02));
    float there = body * smoothstep(0.0, 0.006, behind + (grain.x - 0.5) * 0.012) * (1.0 - isGone);
    there *= smoothstep(0.0, 0.01, top - p.y + (grain.x - 0.5) * 0.03);
    if (there > 0.0) {
      vec4 carved = carvedAt(q);
      vec3 normal = carved.xyz;
      // At its edge it is thick and round, as something that runs.
      float lip = exp(-max(0.0, behind) / 0.035);
      if (lip > 0.02) {
        vec2 into = vec2(behindAt(p + vec2(0.006, 0)), behindAt(p + vec2(0, 0.006))) - behind;
        normal = mix(normal, vec3(-into * 180.0, 0.7), lip);
      }
      normal.y += 0.9 * exp(-max(0.0, top - p.y) / 0.05) * step(1e-4, slump);
      float lit = litBy(normalize(normal), grain) * mix(0.72 + 0.36 * carved.w, 1.0, lip);
      // The cracks run from the middle.
      float reached = smoothstep(0.0, 0.25, crack * 1.3 - distance(q, HEART) - 0.3 * piece.crack);
      reached *= step(joined, piece.crack);
      float open_ = reached * (0.0015 + 0.0055 * hills(q * 19.0)) + (grain.x - 0.5) * 0.004;
      float crackSoft = 0.002 + camSoft * 0.0025;
      float deep = smoothstep(0.0, 0.3, reached) * (1.0 - smoothstep(open_, open_ + crackSoft, piece.edge));
      // Beside a crack the sand has a lip, and it is seen in the light.
      float beside = reached * (1.0 - smoothstep(open_ + 0.002, open_ + 0.012, piece.edge));
      float crackDark = mix(0.92, 0.76, clamp(camSoft * 0.35, 0.0, 1.0));
      put(seen, sandy(lit * (1.0 + 0.3 * beside) * (1.0 - crackDark * deep), grain.x), there);
    }
  }

  // It pours in front of what still stands, and falls free where there is nothing under it.
  if (slump > 0.0 && slump < 1.0) {
    float ropes = hills(vec2(p.x * 9.0, p.y * 0.8 + poured * 0.6)), next = hills(vec2(p.x * 9.0 + 0.1, p.y * 0.8 + poured * 0.6));
    float lead = 1.02 - poured * (0.8 + 0.9 * hills(vec2(p.x * 7.0, 1.0)));
    float source = max(isThere(p + vec2(0, 0.05), 3.0), max(0.8 * isThere(p + vec2(0, 0.16), 4.0), 0.6 * isThere(p + vec2(0, 0.32), 5.0)));
    float falls = smoothstep(0.0, 0.12, p.y - lead) * smoothstep(-0.05, 0.02, top - p.y) * smoothstep(0.1, 0.5, source);
    if (falls > 0.0) {
      // Slower than what falls first, or nobody could follow a grain with their eyes and it would only blink.
      vec2 grain = fallingAt(p, poured * 0.55);
      // Where there is less of it there are fewer grains, and not some that can be seen through.
      float much = mix(0.5, 0.9, ropes) * mix(0.65, 1.0, body) * falls;
      vec3 normal = normalize(vec3((next - ropes) * -7.0, 0.45, 0.8));
      put(seen, sandy(litBy(normal, vec4(0.5)), grain.y), smoothstep(0.95 - much, 1.15 - much, grain.x));
    }
  }

  float dune = duneAt(p.x);
  if (heap > 0.0 && p.y > -0.01) {
    // Its shadow falls on the side where there is no light.
    float shaded = duneAt(p.x + sunny().x * 0.12) * 0.9;
    put(seen, camBlack * 0.65, 0.3 * smoothstep(0.0, 0.05, shaded) * (1.0 - smoothstep(-0.05, 0.03, p.y - shaded)));
    vec4 grain = grainAt(p - vec2(0.12 * slump * sign(p.x) + 0.2 * wind * blow, 0));
    float there = smoothstep(0.0, 0.006, dune - p.y + (grain.x - 0.5) * 0.012);
    if (there > 0.0) {
      float slope = (duneAt(p.x + 0.01) - duneAt(p.x - 0.01)) / 0.02;
      float ridge = exp(-(dune - p.y) / 0.03);
      vec3 normal = normalize(vec3(-slope * 1.6, 0.45 + 0.7 * ridge, 0.8));
      put(seen, sandy(litBy(normal, grain) * (0.75 + 0.25 * ridge), grain.x), there);
    }
  }

  // The dust of what falls, where it lands.
  float dust = slump * (1.0 - slump) * 4.0;
  if (dust > 0.0) {
    vec2 blown = vec2(p.x / (1.0 + 0.3 * poured), p.y - 0.08 * poured);
    float cloud = 0.6 * hills(blown * vec2(4.0, 6.0)) + 0.4 * hills(blown * vec2(9.0, 13.0) + 30.0);
    float near = exp(-max(0.0, p.y - heap * 0.6) / (0.05 + 0.13 * cloud)) * (1.0 - smoothstep(broad - 0.2, broad + 0.5, abs(p.x)));
    put(seen, matchCamera(vec3(0.86, 0.74, 0.57) * light), 0.6 * dust * near * smoothstep(0.1, 0.8, cloud));
  }

  // The pieces that fall off them.
  if (opened > 0.0) {
    for (float group = 0.0; group < GROUPS; group++) {
      float since = opened - group * APART;
      if (since <= 0.0 || since > LASTS) continue;
      vec2 from = vec2(p.x / (1.0 + 0.5 * since), p.y + 4.0 * since * since);
      if (from.y > 1.05 || isThere(from, 2.0) < 0.1) continue;
      Piece one = pieceAt(from);
      if (groupOf(one) != group) continue;
      vec4 grain = grainAt(from - vec2(0, carried));
      // It falls apart as it falls, and at the end faster, so that nothing is left even of the largest one.
      float left = one.edge - 0.0025 - (0.13 + 0.35 * grain.w * since) * since - PIECE * pow(since / LASTS, 4.0);
      if (left <= 0.0) continue;
      vec4 carved = carvedAt(from);
      // Where it broke it is round.
      vec2 out_ = normalize(from - one.middle + 1e-4) * (1.0 - smoothstep(0.0, 0.018, left)) * min(1.0, since * 12.0);
      vec3 normal = normalize(carved.xyz + vec3(out_ * 1.2, 0));
      put(seen, sandy(litBy(normal, grain) * (0.72 + 0.36 * carved.w), grain.x), smoothstep(0.0, 0.004, left));
    }
  }

  // Single grains run down. They are few and not much brighter than who is under them: each one that crosses a place
  // makes it flash, and with more of them it would be too many times in a second for some people.
  if (loose > 0.0) {
    float there = 0.75 * sqrt(loose) * smoothstep(0.2, 0.8, isThere(p + vec2(0, 0.1), 4.0)) * smoothstep(-0.02, 0.0, p.y);
    vec2 grain = fallingAt(p, dropped);
    if (there > 0.0) put(seen, sandy(0.42, grain.y), smoothstep(1.0 - 0.38 * there, 1.1 - 0.34 * there, grain.x));
  }

  // The wind takes the last of it along the floor, in veils.
  if (wind > 0.0) {
    float along = p.x * blow, over = p.y - max(0.0, dune);
    float back = -broad * 0.7 - 0.2 + gust * 0.7, front = broad * 0.4 + gust * 1.7;
    float there = smoothstep(back - 0.1, back + 0.35, along) * (1.0 - smoothstep(front - 0.5, front, along));
    there *= smoothstep(-0.03, 0.0, over) * (1.0 - smoothstep(0.8, 1.0, wind)) * smoothstep(0.0, 0.12, wind) * step(0.0, p.y);
    float bend = 0.03 * sin((along - gust * 0.8) * 5.0);
    float veil = 0.6 * hills(vec2((along - gust) * 2.2, (p.y + bend) * 12.0)) + 0.4 * hills(vec2((along - gust * 1.3) * 5.0, (p.y + bend) * 29.0));
    veil = smoothstep(0.2, 0.85, veil);
    there *= exp(-max(0.0, over) / (0.03 + 0.1 * veil));
    float streak = grainAt(vec2((along - gust * 0.6) / 4.0, (p.y + bend) * 1.4)).x;
    put(seen, sandy(0.75, 0.5), there * veil * 0.6);
    put(seen, sandy(0.85, streak), there * smoothstep(0.72, 0.85, streak + 0.12 * veil));
  }
  colour = seen;
}
