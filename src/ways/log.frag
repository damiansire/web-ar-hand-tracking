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

out vec4 colour;

const float DOWN = 0.3; // How much the camera looks down, in radians.

vec4 barkAt(float turn, float up) {
  return textureLod(bark, vec2(turn, up / barkTall), 0.0);
}

vec3 barkColour(vec4 skin, float up) {
  vec3 plate = mix(vec3(0.27, 0.165, 0.09), vec3(0.56, 0.39, 0.245), skin.g);
  vec3 base = mix(vec3(0.075, 0.045, 0.028), plate, skin.r);
  vec3 moss = vec3(0.20, 0.25, 0.09) * (0.6 + 0.7 * skin.r);
  return mix(base, moss, skin.b * 0.45 * smoothstep(1.0, 3.4, up));
}

// The cut wood, at this distance from the middle, from 0 to 1.
vec3 woodColour(vec2 at) {
  float far = length(at), turn = atan(at.y, at.x);
  // The slow changes of the bark bend the rings, so that they are not drawn with a compass.
  float bent = far + (barkAt(at.x * 0.23 + 0.4, at.y * 1.6 + 2.0).a - 0.5) * 0.16;
  float ring = 0.5 + 0.5 * sin(bent * 46.0 + 4.0 * sin(bent * 13.0));
  vec3 wood = mix(vec3(0.50, 0.30, 0.14), vec3(0.72, 0.52, 0.30), smoothstep(0.12, 0.62, bent));
  wood *= 0.80 + 0.24 * ring;
  float split = abs(sin(turn * 2.5 + 0.7 + (bent - far) * 3.0));
  wood *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.05, split)) * smoothstep(0.1, 0.35, far) * (1.0 - smoothstep(0.5, 0.85, far));
  return mix(wood, vec3(0.16, 0.10, 0.06), smoothstep(0.88, 0.93, far));
}

// Wider near the floor.
float thickAt(vec4 skin, float up) {
  return 0.94 + 0.10 * skin.a + 0.05 * skin.r + 0.12 * exp(-2.2 * max(0.0, up));
}

struct Hit { float far; vec3 normal; vec3 base; };

// A round piece of wood from the origin up, seen along `to`. `skip` gives it another part of the bark.
Hit piece(vec3 from, vec3 to, float high, float skip) {
  Hit hit = Hit(1e9, vec3(0), vec3(0));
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
    float across = barkAt(turn + 0.005, at.y + skip).r - skin.r;
    float up = barkAt(turn, at.y + skip + 0.05).r - skin.r;
    hit.far = far;
    hit.normal = normalize(vec3(way.x, 0, way.y) - vec3(-way.y, 0, way.x) * across * 3.0 - vec3(0, up * 1.2, 0));
    hit.base = barkColour(skin, at.y + skip);
  }
  float top = (high - from.y) / to.y;
  vec2 cut = (from + to * top).xz;
  float edge = thickAt(barkAt(atan(cut.y, cut.x) / 6.2831853, high + skip), high);
  if (length(cut) < edge && top < hit.far) {
    hit.far = top;
    hit.normal = vec3(0, 1, 0);
    hit.base = woodColour(cut / edge);
  }
  return hit;
}

void main() {
  vec2 near = mix(view.xy, view.zw, gl_FragCoord.xy / size);
  vec3 to = vec3(0, -sin(DOWN), -cos(DOWN));
  vec3 from = vec3(near.x, near.y * cos(DOWN), -near.y * sin(DOWN)) - to * 20.0;
  Hit hit = piece(from, to, tall, 0.0);

  // What is left of a branch.
  vec3 axis = normalize(vec3(0.80, 0.62, 0.42));
  vec3 one = normalize(cross(axis, vec3(0, 0, 1))), two = cross(axis, one);
  mat3 into = transpose(mat3(one, axis, two));
  float thick = 0.27;
  vec3 root = vec3(0.45, tall * 0.60, 0.25);
  Hit stub = piece(into * (from - root) / thick, into * to / thick, 1.25 / thick, 1.5);
  bool isStub = stub.far < hit.far;
  if (isStub) hit = Hit(stub.far, transpose(into) * stub.normal, stub.base);
  if (hit.far > 1e8) {
    colour = vec4(0);
    return;
  }

  vec3 point = from + to * hit.far;
  // Never from the front, or it would look flat.
  vec3 sun = normalize(vec3(side < 0.0 ? side - 0.7 : side + 0.7, 0.8, 0.55));
  float key = max(0.0, dot(hit.normal, sun));
  float sky = 0.5 + 0.5 * hit.normal.y;
  float front = max(0.0, dot(hit.normal, -to));
  // Darker near the floor, and where the branch comes out.
  float dark = mix(0.55, 1.0, smoothstep(0.0, 1.6, point.y));
  if (!isStub) dark *= mix(0.45, 1.0, smoothstep(0.2, 0.75, distance(point, root + axis * 0.55)));
  colour = vec4(sqrt(hit.base * light * (0.22 + 1.15 * key + 0.25 * sky + 0.25 * front) * dark), 1);
}
