#version 300 es
precision highp float;
precision highp int;

const int MOST = 256;
const int TRAIL = 24;
// The brightest place of a room, as relative luminance, that gets as dark as the others.
const float DIMS = 0.19;

uniform vec2 size;
// How wide the picture is, in heights of it, as all that is a distance here.
uniform float wide;
uniform sampler2D room;
uniform sampler2D person;
// How far each place is from the edge of the person. Less than 0 is inside.
uniform sampler2D edge;
// Where the lines of light are broken: x, y, how bright and how thick. Not thick is the end of a line, and less than 0
// is a spark.
// They are in a block because not every computer has place for this many outside of one.
layout(std140) uniform Lines {
  vec4 knots[MOST];
};
uniform int count;
// How far aside the bolt is at each height, from the first of these two to the second one.
uniform float trail[TRAIL];
uniform vec2 heights;
// The top and the bottom of the person, and where the light has taken them.
uniform vec2 body;
uniform vec2 drawn;
uniform float thin;
uniform float bend;
uniform float swell;
// How large the person is: 1 is as high as the picture.
uniform float large;
// Who is under this: 1 is the person of the picture, 0 is nobody, and -1 is somebody who has moved since then.
uniform float there;
uniform float dark;
uniform float charge;
uniform float flash;
uniform float filled;
uniform float heat;
uniform float lit;
uniform float ember;
// Counts the jumps of the bolt, and the seconds.
uniform float jump;
uniform float seconds;
// Camera profile measured from the empty room.
uniform vec3 camBlack;
uniform vec3 camWhite;
uniform float camGrain;
uniform float camSoft;

out vec4 colour;

const vec3 BLUE = vec3(0.28, 0.50, 1.0);
const vec3 PALE = vec3(0.58, 0.80, 1.10);

float luck(ivec2 cell) {
  uint n = uint(cell.x) * 2654435761u ^ uint(cell.y) * 3266489917u;
  n = (n ^ (n >> 15)) * 2246822519u;
  n = (n ^ (n >> 13)) * 3266489917u;
  n ^= n >> 16;
  return float(n >> 8) / 16777216.0;
}

float slope(ivec2 cell, vec2 to) {
  float angle = luck(cell) * 6.2831853;
  return dot(vec2(cos(angle), sin(angle)), to);
}

// From -1 to 1, without corners.
float noise(vec2 at) {
  ivec2 cell = ivec2(floor(at));
  vec2 f = fract(at);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float above = mix(slope(cell, f), slope(cell + ivec2(1, 0), f - vec2(1, 0)), u.x);
  float below = mix(slope(cell + ivec2(0, 1), f - vec2(0, 1)), slope(cell + ivec2(1, 1), f - 1.0), u.x);
  return mix(above, below, u.y) * 1.5;
}

float trailAt(float y) {
  float at = clamp((y - heights.x) / (heights.y - heights.x), 0.0, 1.0) * float(TRAIL - 1);
  int i = min(int(at), TRAIL - 2);
  return mix(trail[i], trail[i + 1], at - float(i));
}

// The bolt, the arcs and the sparks: all that is a line.
vec3 lines(vec2 at, out float glow) {
  float pixel = 1.0 / size.y;
  // Soft webcams broaden the optical halo around bright electric filaments.
  float haloTight = 1.0 / (1.0 + camSoft * 0.65);
  float core = 0.0, halo = 0.0, spark = 0.0, warm = 0.0;
  glow = 0.0;
  for (int i = 0; i < count - 1; i++) {
    vec4 a = knots[i];
    if (a.w == 0.0) continue;
    vec4 b = knots[i + 1];
    vec2 along = b.xy - a.xy, to = at - a.xy;
    float long2 = dot(along, along) + 1e-10;
    float part = clamp(dot(to, along) / long2, 0.0, 1.0);
    vec2 gap = to - along * part;
    float far2 = dot(gap, gap);
    float bright = mix(a.z, b.z, part);
    float line = bright * (1.0 - smoothstep(abs(a.w), abs(a.w) + 1.6 * pixel, sqrt(far2)));
    if (a.w > 0.0) {
      core = max(core, line);
      halo = max(halo, bright / (1.0 + far2 * 20000.0 * haloTight));
      glow += bright * sqrt(long2) / (far2 + 0.0022);
    } else {
      spark = max(spark, line);
      warm = max(warm, bright / (1.0 + far2 * 14000.0 * haloTight));
    }
  }
  return halo * halo * vec3(0.55, 0.95, 2.0) + halo * 0.12 * BLUE + core * vec3(3.4, 3.8, 4.2)
      + spark * vec3(4.5, 2.7, 1.0) + warm * warm * vec3(1.3, 0.5, 0.12);
}

// Direct disintegration of the person into electric filaments, sparks and an impact shockwave (no solid colour fill).
vec4 shape(vec2 at, out vec3 around) {
  around = vec3(0.0);
  if (heat <= 0.001) return vec4(0.0);

  vec2 place = clamp(at / vec2(wide, 1.0), 0.0, 1.0);
  float aside = at.x - trailAt(at.y);
  float heatFade = smoothstep(0.0, 2.5, heat);
  vec2 impact = vec2(trailAt(mix(body.x, body.y, 0.42)), mix(body.x, body.y, 0.42));
  float waveProgress = bend > 1.0
    ? clamp(filled / max(0.25, large * 0.65), 0.0, 1.0)
    : clamp(thin, 0.0, 1.0);

  // Expanding jagged plasma shockwave ring at the moment of impact.
  float ringR = 0.04 + 0.52 * large * waveProgress;
  float ringJitter = noise(at * 18.0 + vec2(0.0, seconds * 4.0)) * 0.025;
  float distImpact = length(at - impact) + ringJitter;
  float ringFade = (1.0 - smoothstep(0.15, 0.95, waveProgress)) * smoothstep(0.0, 0.15, heat);
  float ringMain = exp(-abs(distImpact - ringR) / 0.011);
  float ringInner = exp(-abs(distImpact - ringR * 0.68) / 0.007) * 0.55;
  around += (ringMain + ringInner) * ringFade * vec3(1.1, 1.6, 2.9);

  // Crisp floor impact flash ring where the bolt grounds.
  vec2 groundAt = vec2(trailAt(min(body.y, 1.0)), min(body.y, 1.0));
  vec2 groundRel = (at - groundAt) / vec2(0.32 * large, 0.075 * large);
  float gRing = exp(-abs(length(groundRel) - (0.15 + 1.15 * waveProgress)) / 0.16);
  around += gRing * ringFade * vec3(1.5, 1.1, 0.7) * 0.95;

  if (bend > 1.0) {
    // Before impact handoff, keep the real person untouched underneath.
    if (there > 0.5) return vec4(0.0);

    float n1 = noise(at * 11.0 + vec2(0.0, seconds * 2.2));
    float n2 = noise(at * 29.0 - vec2(seconds * 1.4, seconds * 3.8));
    float jagged = n1 * 0.65 + n2 * 0.35;
    float distBolt = abs(aside) + 0.14 * abs(at.y - mix(body.x, body.y, 0.38));
    // Crack veins race outward immediately on impact; pixel removal begins smoothly around peak flash.
    float crackFront = distBolt + jagged * 0.10 - filled * 1.15;
    float dissolve = max(0.0, filled - 0.48 * large) * 1.1 + (1.0 - thin) * 1.55;
    float margin = distBolt + jagged * 0.10 - dissolve;

    vec4 who = texture(person, place);
    float remain = smoothstep(0.0, 0.045, margin) * (1.0 - smoothstep(0.55, 0.90, 1.0 - thin));
    float keep = who.a * remain;
    vec3 personCol = who.rgb / max(who.a, 0.004);

    // Blazing electric fracture rim right along the active crack and shattering edge of the real silhouette.
    float edgeBand = max(
      1.0 - smoothstep(0.0, 0.075, abs(margin)),
      (1.0 - smoothstep(0.0, 0.06, abs(crackFront))) * 0.85
    ) * step(0.02, who.a);
    float ridgeEdge = pow(1.0 - clamp(abs(noise(at * 26.0 + vec2(seconds * 3.5, -seconds * 5.0))), 0.0, 1.0), 5.0);
    around += edgeBand * (0.45 + 1.8 * ridgeEdge) * heatFade * vec3(1.0, 1.5, 2.8);
    around += edgeBand * ridgeEdge * heatFade * vec3(1.4, 0.7, 0.18) * 0.5;

    // Scattering ionized filaments and hot spark motes ripping away from vaporized pixels.
    if (margin < 0.04) {
      float outDir = aside >= 0.0 ? 1.0 : -1.0;
      float scatter = clamp(-margin * 1.6, 0.0, 1.0);
      vec2 drift = vec2(at.x - outDir * scatter * 0.14, at.y + scatter * 0.06);
      vec2 driftUv = clamp(drift / vec2(wide, 1.0), 0.0, 1.0);
      float ghost = textureLod(person, driftUv, 1.5).a;
      float trailFade = (1.0 - smoothstep(0.0, 0.78, scatter)) * heatFade * ghost;

      float veinA = pow(1.0 - clamp(abs(noise(drift * 24.0 + vec2(-outDir * seconds * 2.4, seconds * 4.5))), 0.0, 1.0), 5.0);
      float veinB = pow(1.0 - clamp(abs(noise(drift * 48.0 + vec2(seconds * 1.9, -seconds * 7.2))), 0.0, 1.0), 6.0);
      around += trailFade * (veinA * vec3(0.75, 1.35, 2.6) + veinB * vec3(1.5, 1.9, 2.8) * 0.8);

      vec2 sparkGrid = drift * 82.0 + vec2(-outDir * seconds * 12.0, seconds * 14.0);
      ivec2 cell = ivec2(floor(sparkGrid));
      float r = luck(cell);
      vec2 f = fract(sparkGrid) - vec2(0.5);
      float mote = step(0.92, r) * exp(-dot(f, f) * 28.0);
      vec3 sparkCol = r > 0.965 ? vec3(3.4, 2.1, 0.8) : vec3(1.2, 2.0, 3.6);
      around += trailFade * mote * sparkCol;
    }

    return vec4(personCol * keep, keep);
  }

  // Coming back: no solid fill — crackling electric filaments converge onto the person's contour and fade cleanly.
  float contour = texture(edge, place).r;
  float nearContour = exp(-abs(contour) / 0.022) + (contour < 0.02 ? 0.45 : 0.0);
  float veinA = pow(1.0 - clamp(abs(noise(at * 22.0 + vec2(0.0, seconds * 5.0))), 0.0, 1.0), 5.0);
  float veinB = pow(1.0 - clamp(abs(noise(at * 42.0 - vec2(seconds * 3.0, seconds * 6.5))), 0.0, 1.0), 6.0);
  around += nearContour * heatFade * (veinA * vec3(0.85, 1.4, 2.6) + veinB * vec3(1.3, 1.8, 2.7) * 0.7);
  return vec4(0.0);
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size.y;
  vec2 place = at / vec2(wide, 1.0);
  vec4 who = texture(person, place);
  vec3 under = texture(room, place).rgb * (1.0 - who.a * abs(there));
  under += (there > 0.0 ? who.rgb : vec3(0.45 * who.a)) * abs(there);
  float far = texture(edge, place).r;

  float glow;
  vec3 sum = lines(at, glow);
  vec3 around;
  vec4 light = shape(at, around);
  sum += around;

  // Before the bolt the edge of the person shines, in some places and never in the same ones.
  float torn = 0.5 + 0.5 * noise(at * 16.0 + jump * 5.3) + 0.35 * noise(at * 47.0 - jump * 3.1);
  sum += charge * smoothstep(0.35, 1.0, torn)
      * (exp(-abs(far) / 0.0035) * vec3(0.9, 1.3, 2.2) + exp(-abs(far) / 0.016) * 0.35 * BLUE);

  // What the light finds in its way: the room and the person.
  float beam = length(vec2(at.x - trailAt(at.y), 0.07)) - 0.07;
  // In a narrow picture it reaches less, or it would fill all of it.
  float reach = 0.28 * min(1.0, wide / 1.4);
  float near = 1.0 - (1.0 - 0.8 * exp(-max(far, 0.0) / reach)) * (1.0 - 0.8 * exp(-beam / reach));
  float strong = flash * (0.12 + 0.88 * near);
  // What is dark stays dark, or it would look like fog.
  sum += under * (0.12 + 0.88 * under) * (glow * 0.026 * BLUE + strong * 3.0 * PALE) + (glow * 0.0020 + strong * 0.05) * BLUE;

  // What is hot on the floor, and what it lights.
  vec2 low = (at - vec2(trailAt(1.0), min(body.y, 1.0) - 0.008)) / (large * vec2(0.34, 0.05));
  sum += ember * (exp(-dot(low, low)) * vec3(1.5, 0.72, 0.26)
      + (0.12 + under) * exp(-length(low * vec2(0.55, 0.22))) * vec3(1.0, 0.6, 0.34));

  // The corners lose more light than the middle, and what is bright loses less: as much as the others, it would be seen as
  // a flash of its own.
  float corner = smoothstep(0.2, 0.75, length(place - 0.5));
  float bright = dot(under * under, vec3(0.2126, 0.7152, 0.0722));
  float lost = dark * mix(0.8, 1.25, corner) * DIMS / max(DIMS, bright);

  // Composite the dissolving real person cleanly underneath the electric glow so intact skin/clothes are not washed blue.
  vec3 baseCol = mix(under, light.rgb / max(light.a, 0.004), light.a);
  vec3 added = (1.0 - exp(-sum)) * mix(vec3(1.0), camWhite, 0.25);
  float most = max(added.r, max(added.g, added.b));
  float seen = 1.0 - (1.0 - lost) * (1.0 - most);
  seen = mix(seen, 1.0, light.a);
  vec3 darkFloor = min(baseCol, camBlack * 0.75) * lost * (1.0 - most);
  vec3 paint = added + baseCol * (1.0 - lost) * (mix(most, 1.0, light.a) - added) + darkFloor;
  // Subtle camera grain plus 8-bit dither prevents banding and matches the webcam sensor noise.
  float grainAmp = max(1.0 / 255.0, camGrain * 0.9 * max(most, light.a));
  float dust = (luck(ivec2(gl_FragCoord.xy) + ivec2(int(seconds * 30.0) * 17, 0)) - 0.5) * grainAmp * step(0.004, seen);
  colour = vec4(clamp(paint + dust, 0.0, seen), seen);
}
