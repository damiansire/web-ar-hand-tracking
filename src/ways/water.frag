#version 300 es
precision highp float;

const int WET = 14;
// Where the water ends, in how deep it is.
const float EDGE = 0.2;
// By the W3C, a part of the picture flashes when its light changes by a tenth and comes back. These are for the water that
// falls and splashes: how much lighter and darker than usual it can be.
const float LIGHTER = 0.12;
const float DARKER = 0.09;
// How much lighter than the wall the drops are. It is less than a flash.
const float DROPS = 0.09;
// How much darker than the wall it is where there is a lot of it.
const float DEEP = 0.13;
// From this light of the wall on, all of these are less.
const float WHITE = 0.35;
// The dark line of the edge, and the light of a lamp.
const float RIM = 0.35;
const float GLINT = 0.8;

uniform vec2 size;
// How wide the picture is, in heights of it, as all the distances here.
uniform float wide;
uniform sampler2D room;
uniform sampler2D person;
// When they come back, how they are now. It is behind the water, which clears and lets it be seen.
uniform sampler2D camera;
uniform bool isClearing;
// How deep the water is and how much of it is white, in this many squares.
uniform sampler2D water;
uniform vec2 squares;
// How far the parts of the person are from each other. Looking this far to each side, their pattern is not seen.
uniform float apart;
uniform float seconds;
uniform float tremble;
uniform float made;
uniform float loose;
uniform float shut;
uniform vec3 light;
uniform float side;
// Camera profile measured from the empty room.
uniform vec3 camBlack;
uniform vec3 camWhite;
uniform vec3 camTint;
uniform float camSat;
uniform float camGrain;
uniform float camSoft;
// Drops on the glass: where, how large, and how long their tail is.
uniform vec4 wet[WET];

out vec4 colour;

vec3 roomAt(vec2 at, float blur) {
  vec2 part = at / vec2(wide, 1.0);
  // What is out of the picture is its mirror.
  return textureLod(room, 1.0 - abs(mod(part, 2.0) - 1.0), blur).rgb;
}

vec4 personAt(vec2 at, float blur) {
  return textureLod(person, at / vec2(wide, 1.0), blur);
}

// The squares are seen if they are mixed two by two. This is four by four, with four looks.
vec2 deepAt(vec2 at) {
  vec2 place = at / vec2(wide, 1.0) * squares - 0.5;
  vec2 f = fract(place);
  place -= f;
  vec2 g = 1.0 - f;
  vec2 a = g * g * g / 6.0;
  vec2 b = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 d = f * f * f / 6.0;
  vec2 low = a + b, high = 1.0 - low;
  vec2 p = (place - 0.5 + b / low) / squares;
  vec2 q = (place + 1.5 + d / high) / squares;
  return low.y * (low.x * texture(water, p).rg + high.x * texture(water, vec2(q.x, p.y)).rg) +
    high.y * (low.x * texture(water, vec2(p.x, q.y)).rg + high.x * texture(water, q).rg);
}

// The slope of many small waves that go in all directions, and push each other.
vec2 waves(vec2 at, float closeness) {
  vec2 sum = vec2(0);
  float angle = 0.6, tall = 0.5;
  for (int i = 0; i < 5; i++) {
    vec2 way = vec2(cos(angle), sin(angle));
    float phase = dot(at, way) * closeness + seconds * (7.0 + 2.3 * float(i)) + float(i) * 1.7;
    sum += way * cos(phase) * tall;
    at += way.yx * sin(phase) * 0.35 / closeness;
    angle += 2.24;
    closeness *= 1.5;
    tall *= 0.8;
  }
  return sum;
}

// The light that waves gather in some lines and take from the rest, as in the bottom of a pool. A wave that bends the light
// just enough to make it meet is where it shines.
float threads(vec2 at) {
  float closeness = 11.0, angle = 0.3, tall = 0.42;
  vec3 bent = vec3(0);
  for (int i = 0; i < 5; i++) {
    vec2 way = vec2(cos(angle), sin(angle));
    float phase = dot(at, way) * closeness + seconds * (4.0 + 1.6 * float(i)) + float(i) * 2.1;
    bent += vec3(way * way, way.x * way.y) * sin(phase) * tall;
    at += way * cos(phase) * 0.45 / closeness;
    angle += 2.24;
    closeness *= 1.45;
    tall *= 0.92;
  }
  float meet = abs((1.0 + bent.x) * (1.0 + bent.y) - bent.z * bent.z);
  return clamp(0.24 / (meet + 0.12) - 0.16, 0.0, 1.3);
}

// One thing over what is already painted, as much as it covers. Its own light cannot be more than white, or where it
// covers only a part the canvas would add the rest to what is under it.
vec4 cover(vec4 painted, vec3 one, float much) {
  return painted * (1.0 - much) + vec4(min(one, 1.0), 1) * much;
}

// How much light it gives, as light and not as a number of the screen.
float lightOf(vec3 one) {
  return dot(one * one, vec3(0.2126, 0.7152, 0.0722));
}

// As it is, but never much lighter or darker than `usual`. What moves fast and changes its light by a tenth is a flash, and
// many of them can make some people ill.
vec3 calm(vec3 one, vec3 usual, float part) {
  float off = lightOf(one) - lightOf(usual);
  float most = (off > 0.0 ? LIGHTER : DARKER) * part;
  return mix(usual, one, most / (most + abs(off)));
}

// By the W3C, a strong red that comes and goes is worse than a light that does. Water has little red, so in front of a red
// wall each drop would do it. How much redder or less red than what is behind it the water can be, when it falls and before.
const float RED = 0.04;
const float RED_STANDING = 0.12;
// How much more or less red than it is the noise of a camera makes a point.
const float NOISE = 0.025;

// From a number of the screen to light, as the W3C does it, and back.
vec3 toLight(vec3 one) {
  return mix(pow((one + 0.055) / 1.055, vec3(2.4)), one / 12.92, step(one, vec3(0.04045)));
}

vec3 toScreen(vec3 one) {
  return mix(1.055 * pow(one, vec3(1.0 / 2.4)) - 0.055, one * 12.92, step(one, vec3(0.0031308)));
}

float redOf(vec3 one) {
  return one.r - one.g - one.b;
}

// How much of a light is red. What is almost black has too little of it to flash.
float partOfRed(vec3 one) {
  return one.r / max(one.r + one.g + one.b, 0.03);
}

// `wall` is how much of the wall is red, without the noise of the camera: with it, a wall that is almost a strong red would be one
// in some points and not in the next ones, and the water in front of it would have a grain.
vec3 keepRed(vec3 one, vec3 usual, float wall, float most) {
  vec3 its = toLight(usual), mine = toLight(clamp(one, 0.0, 1.0));
  // A strong red is one from 0.8 on. Near something red, but not on it, the blurred wall is not what is here.
  float here = max(partOfRed(its), partOfRed(mine));
  float strong = smoothstep(0.74, 0.775, clamp(wall, here - NOISE, here + NOISE));
  if (strong <= 0.0) return one;
  float off = redOf(mine) - redOf(its), left = most / (most + abs(off));
  // Something red that is seen in front of something that is not is almost as what is behind it.
  vec3 kept = mix(its, mine, left);
  if (off < 0.0) {
    // In front of a red, it is given the red that it lacks and keeps its other colours, or the water would not be seen. But it
    // is never redder than what is behind it: the shadow of the water on an orange wall would be a strong red.
    float aim = redOf(its) + off * left;
    float others = min(mine.g + mine.b, 1.0 - aim);
    vec3 given = vec3(aim + others, mine.gb * others / max(mine.g + mine.b, 0.001));
    if (partOfRed(given) <= partOfRed(its)) kept = given;
  }
  return toScreen(mix(mine, kept, strong));
}

float sensorNoise(ivec2 cell, float frame) {
  uint n = uint(cell.x) * 1664525u ^ uint(cell.y) * 1013904223u ^ uint(frame) * 2654435761u;
  n = (n ^ (n >> 15)) * 2246822519u;
  float a = float((n >> 8) & 4095u) / 4095.0;
  float b = float((n >> 20) & 4095u) / 4095.0;
  return a + b - 1.0;
}

void main() {
  float pixel = 1.0 / size.y;
  float soft = pixel * (1.0 + camSoft * 0.85);
  float jitter = sensorNoise(ivec2(gl_FragCoord.xy), floor(seconds * 30.0)) * camGrain * 0.85;
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) * pixel;
  vec3 seen = roomAt(at, 0.0);
  float redWall = partOfRed(toLight(roomAt(at, 3.0)));
  float over = 0.0;

  // What falls is drawn out from top to bottom, also its waves.
  vec2 drawn = mix(at, vec2(at.x * 2.4, at.y * 0.55 - seconds * 1.6), loose);
  vec2 wave = waves(drawn, 11.0);

  vec2 deep = deepAt(at);
  float step_ = mix(apart, 1.2 / squares.y, loose);
  vec2 rise = vec2(
    deepAt(at + vec2(step_, 0)).x - deepAt(at - vec2(step_, 0)).x,
    deepAt(at + vec2(0, step_)).x - deepAt(at - vec2(0, step_)).x) / (2.0 * step_);

  // The light goes through the water and shakes on the room behind it.
  float near = 0.0, around = 0.0;
  for (int i = 0; i < 12; i++) {
    float angle = float(i) * 2.4;
    vec2 off = vec2(cos(angle), sin(angle)) * 0.035 * sqrt(float(i) + 0.5);
    near += min(1.0, texture(water, (at + off + vec2(side * 0.03, -0.03)) / vec2(wide, 1.0)).r);
    around += texture(water, (at + off) / vec2(wide, 1.0)).r / 12.0;
  }
  near = smoothstep(0.0, 1.0, near / 12.0) * made;
  if (near > 0.0) {
    vec3 lit = seen * (1.0 - 0.3 * near) + light * seen * vec3(0.8, 1.0, 1.0) * 0.3 * near * threads(at);
    over = smoothstep(0.0, 0.12, near);
    seen = keepRed(lit, seen, redWall, RED);
  }

  // How much of this place is water. It goes from the edge of them to the middle, and clears from there to the edge and
  // out of it: then the room around them turns into the camera too.
  float middle = min(1.0, (around - 0.25) / 0.75);
  float turned = smoothstep(0.0, 0.3, made * 1.72 - 0.36 - middle + 0.05 * (wave.x + wave.y) * made);
  vec4 painted = cover(vec4(0), seen, max(over, shut));
  if (isClearing) {
    // It trembles less and less, and nothing at all away from them: at the end it is the camera as it is.
    float shaken = tremble * smoothstep(0.05, 0.5, around);
    vec3 now = texture(camera, (at + wave * 0.011 * shaken) / vec2(wide, 1.0)).rgb;
    now *= 1.0 + shaken * (0.05 * (wave.x + wave.y) + 0.4 * threads(at + 3.0));
    painted = cover(vec4(0), now, smoothstep(0.0, 0.15, shaken));
  }

  // Their shape, which trembles, and the one of the water when it is loose.
  vec2 moved = at + wave * 0.011 * tremble;
  vec4 body = personAt(moved, 0.0);
  float far = (deep.x - EDGE) / max(length(rise), 1.0);
  float drop = smoothstep(-0.7 * soft, 0.9 * soft, far);
  float inside = mix(body.a, drop, loose);

  // The slope of the water: round at the edge, and with what was their face as waves.
  float reach = 0.014;
  vec4 l = personAt(moved - vec2(reach, 0), 3.8), r = personAt(moved + vec2(reach, 0), 3.8);
  vec4 t = personAt(moved - vec2(0, reach), 3.8), b = personAt(moved + vec2(0, reach), 3.8);
  const vec3 BRIGHT = vec3(0.3, 0.6, 0.1);
  vec2 edge = vec2(r.a - l.a, b.a - t.a);
  vec2 face = vec2(dot(r.rgb - l.rgb, BRIGHT), dot(b.rgb - t.rgb, BRIGHT)) - edge * 0.4;
  float round_ = 0.5 / sqrt(max(deep.x - EDGE, 0.02));
  vec2 slope = mix(edge * 2.0 + face * 2.0 + rise * 0.11, rise * round_ * 0.14, loose);
  // Not steeper than this, or a small drop is only its dark line.
  slope /= 1.0 + 0.45 * length(slope) * loose;
  slope += wave * mix(0.17, 0.24, loose);
  vec3 normal = normalize(vec3(-slope, 1.0));
  float thick = mix(deep.x * smoothstep(0.45, 1.0, l.a * r.a * t.a * b.a), max(0.0, deep.x - EDGE), loose);

  thick = min(thick, 1.4);
  // The room behind, bent, and each colour a little differently. As through a glass of water, what is on one side is
  // seen on the other.
  vec2 bend = -normal.xy * (0.1 + 0.42 * thick) * mix(1.0, 0.45, loose);
  // Where a lot of the room fits in one pixel, it is a mean of all that, or it would be a dust of colours. This looks at
  // the pixels next to it, so it cannot wait until it is known that there is water here.
  vec2 next = at + bend;
  float blur = min(6.0, log2(max(1.4, max(length(dFdx(next)), length(dFdy(next))) * size.y)) + camSoft * 0.35);

  if (inside > 0.0) {
    // Almost as sharp as it is, or where the wall has an edge each drop would take it away and give it back.
    vec3 straight = roomAt(at, 1.0);
    float wall = max(lightOf(straight), 0.002);
    // A white wall gives so much light that a small part of it is already a flash. There, what tells the water is its colour.
    float part = min(1.0, WHITE / wall);
    vec3 behind = vec3(roomAt(at + bend * 0.97, blur).r, roomAt(next, blur).g, roomAt(at + bend * 1.03, blur).b);
    // The waves move what is behind them. With wide stripes all of the person would flash.
    behind = calm(behind, straight, 2.0 * part);
    vec3 look = behind * exp(-thick * vec3(0.36, 0.09, 0.05)) + light * vec3(0.0, 0.02, 0.035) * thick;
    // The light comes from above, and gathers in threads inside of it.
    look *= 1.0 - 0.55 * normal.y * (1.0 - 0.4 * loose);
    look += light * vec3(0.7, 0.95, 1.0) * 0.2 * min(thick, 1.0) * threads(drawn + 3.0);
    // Where it is seen from its side it is a mirror, with a dark line before it.
    float flat_ = normal.z;
    look *= mix(0.5, 1.0, smoothstep(0.35, 0.85, flat_));
    vec3 mirror = roomAt(at + normal.xy * 0.6, 5.0) * 1.15;
    look = mix(look, mirror, 0.03 + 0.75 * pow(max(0.0, 1.0 - flat_), 2.5));
    // Small bright lights: a lamp, and a window on the other side; softer lenses smear glints slightly.
    vec3 lamp = normalize(vec3(side * 0.6 - 0.25, -0.75, 0.75));
    vec3 window = normalize(vec3(0.8 - side * 0.3, -0.2, 0.55));
    float softBlend = clamp(camSoft * 0.45, 0.0, 1.0);
    vec3 specLight = light * mix(vec3(1.0), camTint, 0.5);
    look += specLight * (mix(1.1, 0.85, softBlend) * pow(max(0.0, dot(normal, lamp)), mix(70.0, 28.0, softBlend)) + mix(0.5, 0.42, softBlend) * pow(max(0.0, dot(normal, window)), mix(40.0, 18.0, softBlend)));
    // Air in it makes it white, capped to the room's highlight ceiling.
    float white = clamp(deep.y / max(deep.x, 0.05), 0.0, 1.0) * loose;
    look = mix(look, light * camTint * camWhite * vec3(0.92, 0.97, 1.0), 0.75 * smoothstep(0.15, 0.9, white));
    // While it falls and splashes, what tells it from the wall is its colour, and its light only where there is a lot of
    // it: it is darker there, with lines that stay where they are while the water runs through them.
    float much = smoothstep(0.12, 0.8, around);
    float lines = pow(max(0.0, 0.5 + 0.5 * sin(at.x * 34.0 + 2.5 * sin(at.x * 13.0) + seconds * 1.5)), 5.0);
    vec3 clear = mix(vec3(0.9, 1.0, 1.05), vec3(0.6, 0.85, 0.92) * (1.0 + 0.35 * lines), much);
    vec3 usual = straight * clear;
    // A little lighter where there are only drops, less than what counts as a flash.
    float shown = max(lightOf(usual), 0.002);
    float aim = clamp(shown, wall - DEEP * part, wall + DEEP * part) + DROPS * part * (1.0 - much);
    usual *= sqrt(aim / shown);
    vec3 falling = calm(look, usual, part);
    // What is as thin as this changes little of the light that is seen there, so it can be as strong as in a real drop.
    // Where drops are many they change places all the time, so there it is softer.
    float alone = (1.0 - much) * (1.0 - much);
    falling *= 1.0 - RIM * part * mix(0.7, 1.0, alone) * smoothstep(0.0, 1.0, 1.0 - far / 0.0032);
    falling += light * GLINT * alone * smoothstep(0.98, 0.997, dot(normal, lamp));
    look = mix(look, falling, loose);
    // Keep water rims above the room's black floor and add subtle sensor grain before red-flash clamping.
    look = clamp(max(look, camBlack * 0.85) + jitter * 0.7, vec3(0.0), mix(vec3(1.0), camWhite, 0.25));
    look = keepRed(look, straight, redWall, mix(RED_STANDING, RED, loose));

    // Where the water starts there is a line of light.
    vec3 shine = light * 0.4 * (1.0 - turned) * (1.0 - loose);
    if (isClearing) {
      seen = mix(seen, look + shine, inside);
    } else {
      vec3 them = body.rgb / max(body.a, 0.004);
      // Before that, the light of the water already moves over them.
      them *= 1.0 + tremble * (0.05 * (wave.x + wave.y) + 0.4 * threads(at + 3.0));
      painted = cover(painted, mix(them, look, max(turned, loose)) + shine * turned, inside);
    }
  }
  // The room, with the water in it, is over the camera only where it did not clear yet.
  if (isClearing) painted = cover(painted, seen, turned);

  for (int i = 0; i < WET; i++) {
    float radius = wet[i].z;
    if (radius <= 0.0) continue;
    vec2 out_ = at - wet[i].xy;
    if (out_.y < 0.0) out_.y /= 1.0 + wet[i].w;
    out_ /= radius;
    float far_ = length(out_);
    float dropSoft = soft / radius;
    if (far_ >= 1.0 + dropSoft) continue;
    // A drop turns what is behind it upside down.
    float high = sqrt(max(0.0, 1.0 - far_ * far_));
    vec3 look = roomAt(wet[i].xy - out_ * (0.05 + 0.16 * far_ * far_), 1.0 + camSoft * 0.4);
    look *= mix(0.45, 1.05, smoothstep(0.0, 0.6, high)) * (1.0 + 0.35 * out_.y);
    look += light * mix(vec3(1.0), camTint, 0.5) * 0.85 * (1.0 - smoothstep(0.12, 0.3, length(out_ - vec2(-0.3 + 0.2 * side, -0.42)) / (1.0 + camSoft * 0.2)));
    look = clamp(max(look, camBlack * 0.85) + jitter * 0.7, vec3(0.0), mix(vec3(1.0), camWhite, 0.25));
    float here = smoothstep(-soft, soft, (1.0 - far_) * radius);
    painted = cover(painted, look, here);
  }
  colour = painted;
}
