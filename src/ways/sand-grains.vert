#version 300 es
precision highp float;

layout(location = 0) in vec2 aOrigin;
layout(location = 1) in vec2 aVel;
layout(location = 2) in vec4 aMeta; // x: release, y: gravity, z: size, w: seed
layout(location = 3) in vec4 aTint; // rgb: person colour, a: rest offset in base pile

uniform vec2 size;
uniform float wide;
uniform float sourceWide;
uniform float footX;
uniform float floorY;
uniform float isLeaving;
uniform float time;
uniform float pileGrow;
uniform float pileBuild;
uniform float wind;
uniform float gust;
uniform float gather;
uniform float shed;
uniform float blow;
uniform float camSoft;

out vec3 vTint;
out float vAge;
out float vSeed;
out float vSize;
out float vAlpha;
out vec2 vDir;
out float vStretch;
out float vResting;

void cull() {
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  gl_PointSize = 0.0;
  vAlpha = 0.0;
}

void main() {
  float release = aMeta.x;
  float gravity = aMeta.y;
  float gSize = aMeta.z;
  float seed = aMeta.w;
  float mapWide = max(0.1, sourceWide > 0.01 ? sourceWide : wide);

  vec2 pos = aOrigin;
  vec2 vel = aVel;
  float age = 0.0;
  float alpha = 1.0;
  float resting = 0.0;

  if (isLeaving > 0.5) {
    if (time < release) {
      cull();
      return;
    }
    age = time - release;
    float sway = sin(age * (6.0 + seed * 5.0) + seed * 40.0) * 0.004;

    pos.x = aOrigin.x + aVel.x * age + sway;
    pos.y = aOrigin.y + aVel.y * age + 0.5 * gravity * age * age;
    vel.x = aVel.x;
    vel.y = aVel.y + gravity * age;

    // Static per-grain decision so grains falling off-screen never snap back onto the mound when pileBuild grows.
    bool fallsOff = aTint.a < 0.004;

    if (!fallsOff) {
      float restY = floorY - aTint.a * max(0.25, pileBuild);
      if (pos.y >= restY) {
        float drop = max(0.0, restY - aOrigin.y);
        float tHit = (-aVel.y + sqrt(max(0.0, aVel.y * aVel.y + 2.0 * gravity * drop))) / max(0.5, gravity);
        float sinceHit = max(0.0, age - tHit);
        float bounce = sinceHit < 0.12
          ? (0.011 * (0.4 + 0.6 * seed)) * exp(-16.0 * sinceHit) * abs(sin(sinceHit * 38.0))
          : 0.0;
        pos.x = aOrigin.x + aVel.x * (tHit + min(sinceHit, 0.08) * 0.35);
        pos.y = restY - bounce;
        vel = vec2(aVel.x * 0.2, 0.0);
        resting = 1.0;

        // Wind lifts and sweeps resting grains cleanly off before the end of the animation.
        if (wind > 0.0) {
          float sweepStart = 0.04 + seed * 0.28;
          float swept = smoothstep(sweepStart, sweepStart + 0.44, wind);
          if (swept > 0.0) {
            pos.x += blow * swept * (0.18 + 0.62 * gust) * (0.7 + 0.6 * seed);
            pos.y -= swept * (0.014 + 0.048 * seed);
            vel = vec2(blow * (0.75 + 0.55 * seed), -0.06);
            alpha *= 1.0 - smoothstep(0.15, 0.86, swept);
            resting = 1.0 - smoothstep(0.0, 0.25, swept);
          }
        }
      }
    }

    if (pos.y > 1.02 || pos.x < -0.05 || pos.x > mapWide + 0.05) {
      cull();
      return;
    }
  } else {
    // Coming back: wind blows sand in from both sides into a small pile, then the pile rises into the silhouette and sheds.
    if (shed < 0.0) {
      float centerX = footX > 0.01 ? footX : mapWide * 0.5;
      bool fromLeft = aOrigin.x < centerX + (seed - 0.5) * 0.06;
      float startX = fromLeft ? -0.05 : mapWide + 0.05;
      float startY = floorY - (0.03 + 0.30 * seed * seed);
      float pileX = mix(centerX, aOrigin.x, 0.55) + (seed - 0.5) * 0.05;
      float pileH = aTint.a > 0.004 ? aTint.a : (0.012 + 0.045 * seed * seed);
      float pileY = floorY - pileH * max(0.35, pileBuild);
      float stagger = seed * 0.24;
      float tIn = clamp((time - stagger) / 0.40, 0.0, 1.0);
      if (tIn <= 0.005) {
        cull();
        return;
      }
      float eIn = 1.0 - (1.0 - tIn) * (1.0 - tIn);
      vec2 windPos = vec2(
        mix(startX, pileX, eIn),
        mix(startY, pileY, eIn) - sin(tIn * 3.14159265) * 0.025 * (0.4 + 0.6 * seed)
      );
      vec2 windVel = vec2((pileX - startX) * 2.0 * (1.0 - tIn), (pileY - startY) * 2.0 * (1.0 - tIn));

      float heightOrder = clamp((floorY - aOrigin.y) / max(0.35, floorY), 0.0, 1.0);
      float lift = clamp(gather * 1.48 - heightOrder * 0.40 - seed * 0.08, 0.0, 1.0);
      float eLift = lift * lift * (3.0 - 2.0 * lift);
      float swirl = sin(eLift * 3.14159265) * (seed - 0.5) * 0.07;
      pos = mix(windPos, aOrigin, eLift) + vec2(swirl, 0.0);
      vel = mix(windVel, vec2(0.0, -1.1 * sin(eLift * 3.14159265)), eLift);
      age = 0.25;
      alpha = smoothstep(0.01, 0.14, tIn) * (1.0 - 0.32 * smoothstep(0.85, 1.0, lift));
      resting = (1.0 - eLift) * smoothstep(0.82, 1.0, tIn);
      if (pos.x < -0.05 || pos.x > mapWide + 0.05 || pos.y > 1.02) {
        cull();
        return;
      }
    } else {
      float delay = clamp((release - 0.15) * 0.38, 0.0, 0.36);
      if (shed < delay) {
        cull();
        return;
      }
      float sdt = shed - delay;
      age = 0.22 + sdt;
      pos.x = aOrigin.x + aVel.x * sdt * 1.15;
      pos.y = aOrigin.y + aVel.y * sdt + 0.5 * gravity * 1.05 * sdt * sdt;
      vel = vec2(aVel.x * 1.15, aVel.y + gravity * 1.05 * sdt);
      alpha = 1.0 - smoothstep(0.32, 0.62, sdt);
      if (pos.y > 1.02 || alpha <= 0.01) {
        cull();
        return;
      }
    }
  }

  if (alpha <= 0.01) {
    cull();
    return;
  }

  float speed = length(vel);
  vDir = speed > 0.001 ? vel / speed : vec2(0.0, 1.0);
  vStretch = 1.0 + min(0.85, speed * 0.28);

  vec2 clip = vec2((pos.x / mapWide) * 2.0 - 1.0, 1.0 - pos.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);

  float basePx = (size.y / 720.0) * 2.55 * gSize;
  float softPad = 1.0 + camSoft * 0.18;
  gl_PointSize = clamp(basePx * vStretch * softPad, 1.4, 7.5);

  vTint = aTint.rgb;
  vAge = age;
  vSeed = seed;
  vSize = gSize;
  vAlpha = alpha;
  vResting = resting;
}
