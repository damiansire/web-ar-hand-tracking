#version 300 es
precision highp float;
precision highp int;

// The log as it is when it stands still. Its foot is the origin, its radius is 1, and up is up.

uniform vec2 size;
// The left, bottom, right and top of what is painted.
uniform vec4 view;
uniform float tall;
uniform sampler2D bark;
// How many radii of bark there are.
uniform float barkTall;
uniform vec3 light;
uniform float side;
// Downward camera pitch in radians, adapted to how close/seated the person is.
uniform float down;
// Multi-zone ambient light sampled from the empty room.
uniform vec3 envTop;
uniform vec3 envBottom;
uniform vec3 envLeft;
uniform vec3 envRight;
uniform vec3 envKeyDir;
uniform float envContrast;
// Camera profile measured from the empty room so the log shares the room's dynamic range and cast.
uniform vec3 camBlack;
uniform vec3 camWhite;
uniform vec3 camTint;
uniform float camSat;

out vec4 colour;

vec4 barkAt(float turn, float up) {
  return textureLod(bark, vec2(turn, up / barkTall), 0.0);
}

// Rich natural dry firewood bark in linear light: warm earthy brown plates, deep umber fissures, subtle dust patina.
vec3 barkColour(vec4 skin, float up) {
  vec3 fissure = vec3(0.042, 0.024, 0.013);
  vec3 darkBark = vec3(0.125, 0.074, 0.040);
  vec3 warmBark = vec3(0.205, 0.132, 0.076);
  vec3 dryRidge = vec3(0.245, 0.174, 0.112);
  vec3 plate = mix(darkBark, warmBark, smoothstep(0.20, 0.74, skin.g));
  plate = mix(plate, dryRidge, smoothstep(0.68, 0.96, skin.r) * 0.48);
  vec3 base = mix(fissure, plate, smoothstep(0.12, 0.80, skin.r));
  // Subtle dusty warm-grey weathering on scattered outer flakes (never vivid green).
  vec3 patina = vec3(0.155, 0.145, 0.112) * (0.82 + 0.28 * skin.g);
  return mix(base, patina, skin.b * 0.18 * smoothstep(0.6, 2.8, up));
}

// Seasoned sawn cut-wood end-grain in linear light with organic off-center rings, rays, saw marks and natural bark collar.
vec3 woodColour(vec2 at, float up, out vec3 topNormal, out float topAo) {
  float far = length(at);
  vec2 pith = vec2(-0.07, 0.05);
  vec2 fromPith = at - pith;
  float r = length(fromPith);
  float turn = atan(fromPith.y, fromPith.x);

  // Multi-scale organic warp so rings wobble unevenly like natural timber.
  vec4 n1 = barkAt(at.x * 0.21 + 0.37, at.y * 1.45 + 1.8);
  vec4 n2 = barkAt(at.x * 0.53 + 0.11, at.y * 3.1 + 4.2);
  float warp = (n1.a - 0.5) * 0.13 + (n2.g - 0.5) * 0.04;
  float bent = max(0.0, r + warp);

  // Growth rings tighten gently near the bark with narrow warm-brown latewood bands.
  float phase = bent * 34.0 + bent * bent * 14.0 + 1.5 * sin(bent * 9.0 + turn * 2.0);
  float latewood = pow(0.5 + 0.5 * sin(phase), 3.0);
  float subRing = 0.5 + 0.5 * sin(phase * 2.0 + 0.9);

  // Warm seasoned timber: rich heartwood fading into warm golden-tan sapwood, well below room white ceiling.
  vec3 heart = vec3(0.26, 0.16, 0.082);
  vec3 sap = vec3(0.43, 0.30, 0.172);
  vec3 wood = mix(heart, sap, smoothstep(0.16, 0.68, bent));
  wood *= mix(1.03, 0.84, latewood * 0.62 + subRing * 0.10);

  // Fine medullary radial rays and subtle fibrous wood speckle.
  float rays = barkAt(turn / 6.2831853 * 3.0 + 0.2, 2.5 + r * 0.35).g;
  wood *= 0.93 + 0.14 * rays;

  // Faint crosscut saw striations across the end-grain.
  float sawCoord = dot(at, vec2(0.86, 0.51));
  float saw = sin(sawCoord * 92.0 + (n2.r - 0.5) * 2.2) * 0.5 + 0.5;
  wood *= 0.96 + 0.06 * saw + 0.04 * (n2.g - 0.5);

  // Fine radial drying checks radiating subtly from near the pith.
  float crackField = abs(sin(turn * 2.0 + 0.9 + (n1.g - 0.5) * 1.4));
  float crackA = (1.0 - smoothstep(0.0, 0.024, crackField))
    * smoothstep(0.04, 0.18, r) * (1.0 - smoothstep(0.45, 0.76, r));
  float crackFieldB = abs(sin(turn * 1.5 - 1.2 + (n2.a - 0.5) * 1.1));
  float crackB = (1.0 - smoothstep(0.0, 0.018, crackFieldB))
    * smoothstep(0.08, 0.22, r) * (1.0 - smoothstep(0.32, 0.60, r));
  float crack = max(crackA, crackB * 0.7);
  wood *= 1.0 - 0.62 * crack;
  topAo = 1.0 - 0.28 * crack;

  // Organic warm bark collar around the cut wood without a dark cartoon outline.
  float outerAngle = atan(at.y, at.x) / 6.2831853;
  vec4 rimSkin = barkAt(outerAngle, up);
  float rimBark = smoothstep(0.87, 0.96, far + (rimSkin.r - 0.5) * 0.05);
  float cambium = smoothstep(0.83, 0.88, far) * (1.0 - smoothstep(0.90, 0.96, far));
  wood *= 1.0 - 0.10 * cambium;
  wood = mix(wood, barkColour(rimSkin, up) * 1.28, rimBark);

  // Subtle uneven cut-face roughness and soft outer bevel so light rolls naturally over the rim.
  vec2 rimDir = far > 1e-4 ? at / far : vec2(0.0);
  float bevel = smoothstep(0.84, 0.99, far) * 0.34;
  vec2 roughSlope = vec2(n2.r - 0.5, n2.g - 0.5) * 0.13 + vec2(0.86, 0.51) * (saw - 0.5) * 0.05;
  topNormal = normalize(vec3(rimDir.x * bevel + roughSlope.x, 1.0, rimDir.y * bevel + roughSlope.y));
  return wood;
}

// Wider near the floor.
float thickAt(vec4 skin, float up) {
  return 0.94 + 0.085 * skin.a + 0.04 * skin.r + 0.11 * exp(-2.2 * max(0.0, up));
}

struct Hit { float far; vec3 normal; vec3 base; float ao; };

// A round piece of wood from the origin up, seen along `to`. `skip` gives it another part of the bark.
Hit piece(vec3 from, vec3 to, float high, float skip) {
  Hit hit = Hit(1e9, vec3(0), vec3(0), 1.0);
  float a = dot(to.xz, to.xz), b = dot(from.xz, to.xz);
  float wide = 1.0, far = 1e9, turn = 0.0;
  vec3 at = vec3(0);
  bool on = false;
  // How thick it is depends on where it is touched, so it is looked for again from there.
  for (int i = 0; i < 2; i++) {
    float root = b * b - a * (dot(from.xz, from.xz) - wide * wide);
    on = root >= 0.0;
    far = (-b - sqrt(max(0.0, root))) / a;
    at = from + to * far;
    turn = atan(at.z, at.x) / 6.2831853;
    vec4 skin = barkAt(turn, at.y + skip);
    wide = thickAt(skin, at.y);
  }
  if (on && at.y > 0.0 && at.y < high) {
    vec2 way = normalize(at.xz);
    vec4 skin = barkAt(turn, at.y + skip);
    float across = barkAt(turn + 0.004, at.y + skip).r - barkAt(turn - 0.004, at.y + skip).r;
    float upDiff = barkAt(turn, at.y + skip + 0.035).r - barkAt(turn, at.y + skip - 0.035).r;
    hit.far = far;
    // Moderate matte relief normal so bark ridges read naturally without glossy plastic contrast.
    hit.normal = normalize(vec3(way.x, 0, way.y) - vec3(-way.y, 0, way.x) * across * 1.35 - vec3(0, upDiff * 0.7, 0));
    hit.base = barkColour(skin, at.y + skip);
    hit.ao = mix(0.60, 1.0, smoothstep(0.08, 0.78, skin.r));
  }
  float top = (high - from.y) / to.y;
  vec2 cut = (from + to * top).xz;
  float edge = thickAt(barkAt(atan(cut.y, cut.x) / 6.2831853, high + skip), high);
  if (length(cut) < edge && top < hit.far) {
    hit.far = top;
    vec3 topNormal;
    float topAo;
    hit.base = woodColour(cut / edge, high + skip, topNormal, topAo);
    hit.normal = topNormal;
    hit.ao = topAo;
  }
  return hit;
}

void main() {
  float pitch = down > 0.01 ? down : 0.24;
  vec2 near = mix(view.xy, view.zw, gl_FragCoord.xy / size);
  vec3 to = vec3(0, -sin(pitch), -cos(pitch));
  vec3 from = vec3(near.x, near.y * cos(pitch), -near.y * sin(pitch)) - to * 20.0;
  Hit hit = piece(from, to, tall, 0.0);

  // What is left of a branch, slightly aged at its cut end.
  vec3 axis = normalize(vec3(0.80, 0.62, 0.42));
  vec3 one = normalize(cross(axis, vec3(0, 0, 1))), two = cross(axis, one);
  mat3 into = transpose(mat3(one, axis, two));
  float thick = 0.27;
  vec3 root = vec3(0.45, tall * 0.60, 0.25);
  Hit stub = piece(into * (from - root) / thick, into * to / thick, 1.25 / thick, 1.5);
  bool isStub = stub.far < hit.far;
  if (isStub) hit = Hit(stub.far, normalize(transpose(into) * stub.normal), stub.base * 0.92, stub.ao);
  if (hit.far > 1e8) {
    colour = vec4(0);
    return;
  }

  vec3 point = from + to * hit.far;
  float front = max(0.0, dot(hit.normal, -to));

  // Soft contact darkening near the floor and around the branch collar.
  float dark = mix(0.60, 1.0, smoothstep(0.0, 1.45, point.y));
  if (!isStub) dark *= mix(0.55, 1.0, smoothstep(0.18, 0.72, distance(point, root + axis * 0.52)));

  vec3 lit;
  float rim = pow(1.0 - front, 2.6);
  if (dot(envTop, vec3(1.0)) > 0.01) {
    vec3 sideCol = mix(envLeft, envRight, 0.5 + 0.5 * hit.normal.x);
    vec3 vertCol = mix(envBottom, envTop, 0.5 + 0.5 * hit.normal.y);
    vec3 envIrrad = mix(sideCol, vertCol, 0.45 + 0.35 * abs(hit.normal.y));
    vec3 keyDir = normalize(envKeyDir);
    float key = pow(clamp((dot(hit.normal, keyDir) + 0.25) / 1.25, 0.0, 1.0), 1.35);
    float keyStrength = mix(0.35, 0.82, envContrast);
    vec3 keyCol = mix(envLeft, envRight, smoothstep(-0.5, 0.5, keyDir.x)) * 0.65 + envTop * 0.35;
    vec3 bounce = envIrrad * (0.58 + 0.14 * front) + keyCol * key * keyStrength;
    lit = hit.base * (bounce * camTint) * dark * hit.ao;
    lit += hit.base * (envIrrad * camTint) * rim * 0.15 * dark;
  } else {
    // Soft indoor lighting fallback when multi-zone room light is not provided.
    vec3 keyDir = normalize(vec3(side * 0.95 + (side < 0.0 ? -0.35 : 0.35), 0.55, 0.58));
    float key = pow(clamp((dot(hit.normal, keyDir) + 0.22) / 1.22, 0.0, 1.0), 1.35);
    float hemi = mix(0.28, 0.56, 0.5 + 0.5 * hit.normal.y);
    vec3 roomLight = light * camTint;
    lit = hit.base * roomLight * (hemi + 0.72 * key + 0.12 * front) * dark * hit.ao;
    lit += hit.base * roomLight * rim * 0.14 * dark;
  }

  // Convert to display gamma with gentle webcam highlight shoulder.
  vec3 display = pow(max(lit, vec3(0.0)), vec3(1.0 / 2.2));
  display = display / (1.0 + 0.14 * display * display);
  float luma = dot(display, vec3(0.2126, 0.7152, 0.0722));
  display = mix(vec3(luma), display, camSat);
  // Photographic shadow-floor toe (quadrature floor) lifts deep shadows to camBlack without washing out warm midtones.
  vec3 floorToe = camBlack * 0.85;
  display = sqrt(display * display + floorToe * floorToe);
  display = min(display, camWhite);
  colour = vec4(display, 1.0);
}
