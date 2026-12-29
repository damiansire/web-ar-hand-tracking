#version 300 es
precision highp float;

// In how many places along its turn the room is looked at, and in how many moments of their way the person.
const int PLACES = 6;
const int MOMENTS = 5;

uniform vec2 size;
// Where all of it goes, in heights of the picture, and how wide the picture is.
uniform vec2 eye;
uniform float wide;
uniform sampler2D room;
uniform sampler2D person;
uniform float swirl;
uniform float pull;
uniform float hole;
// Of the way that a place of the room goes in all, how much is seen at the same time.
uniform float haze;
// Where the blur of the person starts. It ends in their pull.
uniform float pullStart;
// How far the arms of the spiral have turned, in radians. It only grows while they leave.
uniform float turned;

out vec4 colour;

vec2 turn(vec2 at, float angle) {
  float c = cos(angle), s = sin(angle);
  return vec2(at.x * c - at.y * s, at.x * s + at.y * c);
}

// What is out of the picture is its mirror, or the edges would be seen as lines.
vec2 inside(vec2 at) {
  vec2 part = at / vec2(wide, 1.0);
  return 1.0 - abs(mod(part, 2.0) - 1.0);
}

// Who was in this place, when they were this far on their way into the eye.
vec4 personAt(vec2 away, float far, float gone, float blur) {
  vec2 back = turn(away, gone * (15.0 * exp(-2.6 * far) + 2.0));
  float around = atan(back.y, back.x);
  // Some parts resist, and are seen as long arms that go around.
  float arm = 0.6 * sin(2.0 * around + 0.4) + 0.4 * sin(5.0 * around + 2.0);
  float strength = 4.6 * gone * (1.0 + 0.6 * min(1.0, 2.5 * gone) * arm);
  vec2 place = eye + back * exp(strength * exp(-0.75 * far));
  vec2 part = place / vec2(wide, 1.0);
  // Whoever is cut by the edge of the picture goes on outside of it, and gets thin there.
  vec2 out_ = max(abs(part - 0.5) - 0.5, 0.0) * vec2(wide, 1.0);
  return texture(person, clamp(part, 0.0, 1.0), blur) * (1.0 - smoothstep(0.1, 0.75, length(out_)));
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size.y;
  vec2 away = at - eye;
  float far = length(away) + 1e-5;
  float near = 1.0 / (1.0 + pow(far / 0.42, 2.0));
  float angle = atan(away.y, away.x);

  // The room turns more the nearer it is, and is pulled a little too. Rings go out from the eye, as in water.
  float ripple = 0.05 * sin(26.0 * sqrt(far) - turned * 1.5);
  float turns = swirl * (5.2 * near + ripple);
  float larger = 1.0 + 0.9 * swirl * near;
  vec2 from = turn(away, turns) * larger;
  // Stripes that go by would flash. Here they are blurred along their way, and the ones that are nearer to each other than
  // the blur is long are one colour.
  float gap = haze * 5.2 * near * far * 1.5 / float(PLACES);
  // The smaller copies of the room have what is between two places.
  float dense = max(max(length(dFdx(from)), length(dFdy(from))), 0.8 * gap);
  float blur = log2(max(1.0, dense * float(textureSize(room, 0).y)));
  vec4 sum = vec4(0);
  for (int i = 0; i < PLACES; i++) {
    float along = float(i) - 0.5 * float(PLACES - 1);
    // Less at the two ends, or some stripes would still be seen.
    float part = min(1.0, 1.5 - 3.0 * abs(along) / float(PLACES));
    sum += part * vec4(textureLod(room, inside(eye + turn(away, turns + along * gap / far) * larger), blur).rgb, 1);
  }
  vec3 seen = sum.rgb / sum.a;
  // The arms: dark on one side and light on the other, as folds of a cloth.
  float amount = abs(swirl) * smoothstep(0.0, 0.9, near);
  float fold = sin(3.0 * angle + 7.5 * log(far) + turned);
  seen *= 1.0 - amount * (0.2 + 0.28 * smoothstep(-0.2, 1.0, fold));
  seen += amount * 0.07 * smoothstep(0.55, 1.0, -fold);

  // With nothing left to pull nobody is painted, whatever the numbers say.
  if (pull < 1.0) {
    // As far as they go between two moments, in pixels.
    float apart = (pull - pullStart) * (15.0 * exp(-2.6 * far) + 6.0) * far * size.y / float(MOMENTS);
    vec4 body = vec4(0);
    for (int i = 1; i <= MOMENTS; i++) {
      float gone = mix(pullStart, pull, float(i) / float(MOMENTS));
      body += personAt(away, far, gone, log2(max(1.0, apart))) / float(MOMENTS);
    }
    // It gets dark where it is squeezed.
    body.rgb *= 1.0 - 0.55 * smoothstep(0.05, 0.6, pull) * mix(0.45, 1.0, smoothstep(-0.5, 1.0, fold));
    // The last of it goes away in the dark of the hole.
    body *= 1.0 - smoothstep(0.55, 0.75, pull);
    seen = body.rgb + seen * (1.0 - body.a);
  }

  // The hole, with a thin light around it.
  float edge = 0.055 * hole;
  if (hole > 0.0) {
    // Nothing here has a size of its own, or a dot would be there at once when it opens, and go away at once.
    float soft = 0.016 * hole;
    seen *= smoothstep(edge - soft, edge + soft * 2.5, far);
    float ring = (far - edge * 1.35) / (0.008 + 0.006 * hole);
    seen += vec3(0.75, 0.8, 0.95) * 0.35 * hole * exp(-ring * ring);
  }
  colour = vec4(seen, 1);
}
