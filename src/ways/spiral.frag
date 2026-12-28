#version 300 es
precision highp float;

uniform vec2 size;
// Where all of it goes, in heights of the picture, and how wide the picture is.
uniform vec2 eye;
uniform float wide;
uniform sampler2D room;
uniform sampler2D person;
uniform float swirl;
uniform float pull;
uniform float hole;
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

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size.y;
  vec2 away = at - eye;
  float far = length(away) + 1e-5;
  float near = 1.0 / (1.0 + pow(far / 0.42, 2.0));
  float angle = atan(away.y, away.x);

  // The room turns more the nearer it is, and is pulled a little too. Rings go out from the eye, as in water.
  float ripple = 0.05 * sin(26.0 * sqrt(far) - turned * 1.5);
  vec2 from = turn(away, swirl * (5.2 * near + ripple)) * (1.0 + 0.9 * swirl * near);
  vec3 seen = texture(room, inside(eye + from)).rgb;
  // The arms: dark on one side and light on the other, as folds of a cloth.
  float amount = abs(swirl) * smoothstep(0.0, 0.9, near);
  float fold = sin(3.0 * angle + 7.5 * log(far) + turned);
  seen *= 1.0 - amount * (0.3 + 0.42 * smoothstep(-0.2, 1.0, fold));
  seen += amount * 0.10 * smoothstep(0.55, 1.0, -fold);

  // With nothing left to pull nobody is painted, whatever the numbers say.
  if (pull < 1.0) {
    vec2 back = turn(away, pull * (15.0 * exp(-2.6 * far) + 2.0));
    float around = atan(back.y, back.x);
    // Some parts resist, and are seen as long arms that go around.
    float arm = 0.6 * sin(2.0 * around + 0.4) + 0.4 * sin(5.0 * around + 2.0);
    float strength = 4.6 * pull * (1.0 + 0.6 * min(1.0, 2.5 * pull) * arm);
    vec2 place = eye + back * exp(strength * exp(-0.75 * far));
    vec2 part = place / vec2(wide, 1.0);
    // Whoever is cut by the edge of the picture goes on outside of it, and gets thin there.
    vec2 out_ = max(abs(part - 0.5) - 0.5, 0.0) * vec2(wide, 1.0);
    vec4 body = texture(person, clamp(part, 0.0, 1.0)) * (1.0 - smoothstep(0.1, 0.75, length(out_)));
    // It gets dark where it is squeezed.
    body.rgb *= 1.0 - 0.7 * smoothstep(0.05, 0.6, pull) * mix(0.45, 1.0, smoothstep(-0.5, 1.0, fold));
    // The last of it goes away in the dark of the hole.
    body *= 1.0 - smoothstep(0.64, 0.84, pull);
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
