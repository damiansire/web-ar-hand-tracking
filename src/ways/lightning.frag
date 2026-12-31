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

// The shape of light. Its alpha is how much of what is under it cannot be seen.
vec4 shape(vec2 at, out vec3 around) {
  float moved = 1.0 - thin;
  float v = (at.y - drawn.x) / (drawn.y - drawn.x);
  // Narrow around the bolt, more at the top, and with a tail when it goes up.
  float tail = pow(clamp((1.0 - v) / 0.75, 0.0, 1.0), 0.8);
  float going = smoothstep(0.0, 0.5, moved) * step(1.0, bend);
  float narrow = pow(thin, 1.0 + bend * (1.0 - clamp(v, 0.0, 1.0))) * mix(1.0, max(tail, 0.02), going);
  float from_y = mix(body.x, body.y, v);
  float aside = at.x - trailAt(at.y);
  vec2 from = vec2(trailAt(from_y) + aside / narrow, from_y);
  vec2 part = from / vec2(wide, 1.0);
  // Whoever is cut by a side of the picture goes on outside of it, lower and lower as a shoulder does.
  float out_ = max(abs(part.x - 0.5) - 0.5, 0.0) * wide;
  part.y -= out_ * 1.3;
  float over = max(max(at.y - drawn.y, drawn.x - at.y), 0.0) * step(1e-4, moved);
  float inside = (1.0 - smoothstep(0.1, 0.6, out_)) * step(over, 0.0);
  part = clamp(part, 0.0, 1.0);
  float far = length(vec2(max(texture(edge, part).r, 0.0) * mix(narrow, 1.0, 0.1), over)) + 0.5 * out_ * narrow;
  float deep = clamp(-texture(edge, part).r / (0.10 * large), 0.0, 1.0);
  // A little larger than they are: they may have moved, and a loose hair would be seen.
  float solid = max(texture(person, part).a * inside, 1.0 - smoothstep(swell * 0.6, swell, far));

  // It fills them from the bolt to the sides.
  float grain = noise(from * 7.0) * 0.65 + noise(from * 19.0) * 0.35;
  float fill = filled - abs(from.x - trailAt(from.y)) - grain * min(0.08, filled);
  solid *= smoothstep(0.0, 0.05, fill);

  // Light runs up in it. The edges are the first ones to cool down, and then there is no line where it ends.
  // It never jumps: in something this large, that would be a flash.
  float flow = noise(vec2(from.x * 20.0 + grain, from.y * 3.0 + seconds * 7.0));
  vec3 tone = mix(vec3(0.50, 0.70, 1.0), vec3(0.90, 0.96, 1.0), smoothstep(0.0, 0.9, deep));
  tone += 0.10 * flow + 0.35 * exp(-abs(aside) / 0.035);
  float hot = smoothstep(2.0, 6.5, heat);
  float cold = heat * (0.42 + 0.11 * flow) * (1.0 - smoothstep(-0.09, swell, texture(edge, part).r));
  vec4 all = vec4(min(tone, 1.0), 1.0) * solid * hot;

  // What shines around it, tight and wide, and what shines on them when it is not solid anymore.
  around = lit * (1.1 * exp(-far / 0.014) + 0.40 * exp(-far / 0.085)) * BLUE;
  around += cold * step(1e-4, fill) * step(over, 0.0) * (1.0 - hot) * vec3(0.36, 0.70, 1.40);
  // The front of the light, while it goes over them.
  around += texture(person, part).a * inside * exp(-abs(fill) / 0.03) * step(1e-4, filled) * vec3(0.8, 1.3, 2.4) * hot;
  return all;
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
  // The bolt is brighter than the shape of light, and is seen in it.
  vec3 over = 1.0 - exp(-sum - (0.25 + 0.6 * flash) * PALE);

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

  // Light adds up as on paper that gets whiter, and never over white. What is under this is known, so each colour gets
  // its own part of it with only one alpha. Darkening rests on the room's lifted black floor rather than pure black.
  vec3 added = (1.0 - exp(-sum)) * mix(vec3(1.0), camWhite, 0.25);
  float most = max(added.r, max(added.g, added.b));
  float seen = 1.0 - (1.0 - lost) * (1.0 - most);
  vec3 darkFloor = min(under, camBlack * 0.75) * lost * (1.0 - most);
  vec3 paint = added + under * (1.0 - lost) * (most - added) + darkFloor;
  paint = paint * (1.0 - light.a) + light.rgb + (light.a - light.rgb) * over;
  seen = mix(seen, 1.0, light.a);
  // Subtle camera grain plus 8-bit dither prevents banding and matches the webcam sensor noise.
  float grainAmp = max(1.0 / 255.0, camGrain * 0.9 * max(most, light.a));
  float dust = (luck(ivec2(gl_FragCoord.xy) + ivec2(int(seconds * 30.0) * 17, 0)) - 0.5) * grainAmp * step(0.004, seen);
  colour = vec4(clamp(paint + dust, 0.0, seen), seen);
}
