#version 300 es
precision highp float;
precision highp int;

const int PILE_BINS = 64;

uniform vec2 size;
// The middle of the person on the floor, in heights of the picture, how tall they are, and half of how wide they are,
// in heights of themselves. Then, how wide the picture is and how wide the source cut was.
uniform vec2 foot;
uniform float tall;
uniform float broad;
uniform float wide;
uniform float sourceWide;
uniform float floorY;
uniform float isLeaving;
uniform sampler2D room;
uniform sampler2D person;
// Each point of it is a grain: how bright it is, which way it leans, and some luck.
uniform sampler2D grains;
uniform float fine;
uniform vec2 tones;
uniform vec3 light;
uniform float side;
uniform float blow;
uniform float pile[PILE_BINS];
// Multi-zone ambient light sampled from the empty room.
uniform vec3 envTop;
uniform vec3 envBottom;
uniform vec3 envLeft;
uniform vec3 envRight;
uniform vec3 envKeyDir;
uniform float envContrast;
// Camera profile measured from the empty room.
uniform vec3 camBlack;
uniform vec3 camWhite;
uniform vec3 camTint;
uniform float camSat;
uniform float camGrain;
uniform float camSoft;
uniform float seed;

uniform float time;
uniform float erode;
uniform float pileGrow;
uniform float wind;
uniform float gust;
uniform float dust;
uniform float gather;
uniform float shed;
uniform float shut;

out vec4 colour;

vec3 luck(ivec2 cell) {
  uint n = uint(cell.x) * 2654435761u ^ uint(cell.y) * 3266489917u;
  n = (n ^ (n >> 15)) * 2246822519u;
  n = (n ^ (n >> 13)) * 3266489917u;
  n ^= n >> 16;
  return vec3(n & 1023u, (n >> 10) & 1023u, (n >> 20) & 1023u) / 1023.0;
}

vec4 grainAt(vec2 at) {
  return textureLod(grains, at * fine, 0.0);
}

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

// Identical crumble order to `src/ways/sand-grains.ts` so the eroding silhouette and emitted particles stay locked together.
float crumbleOrder(vec2 p) {
  float topDown = 1.0 - clamp(p.y, 0.0, 1.0);
  float outsideIn = 1.0 - clamp(abs(p.x) / max(broad, 0.15), 0.0, 1.0);
  float w =
    0.38 * sin(p.x * 14.5 + p.y * 7.2 + 0.7) +
    0.28 * sin(p.x * 27.4 - p.y * 19.3 + 2.1) +
    0.20 * sin(p.x * 44.0 + p.y * 36.8 + 4.2) +
    0.14 * sin(p.x * 68.5 - p.y * 53.1 + 1.3);
  float wave = 0.5 + 0.5 * w;
  return clamp(0.58 * topDown + 0.20 * outsideIn + 0.22 * wave, 0.0, 1.0);
}

// Matches `erodeAt()` in `src/ways/statue.ts` so back-traced falling sand ribbons match the real release timing.
float erodeCurve(float tSec) {
  float u = clamp((tSec - 0.15) / 1.17, 0.0, 1.0);
  return 1.15 * u * u * (3.0 - 2.0 * u);
}

float sensorNoise(ivec2 cell, float frame) {
  uint n = uint(cell.x) * 1664525u ^ uint(cell.y) * 1013904223u ^ uint(frame) * 2654435761u;
  n = (n ^ (n >> 15)) * 2246822519u;
  float a = float((n >> 8) & 4095u) / 4095.0;
  float b = float((n >> 20) & 4095u) / 4095.0;
  return a + b - 1.0;
}

vec3 matchCamera(vec3 col) {
  // Keep tint restrained on sand so red-wall flash safety is preserved.
  col *= mix(vec3(1.0), camTint, 0.45);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, camSat);
  vec3 floorToe = camBlack * 0.85;
  col = min(sqrt(col * col + floorToe * floorToe), camWhite);
  return clamp(col + sensorNoise(ivec2(gl_FragCoord.xy), seed) * camGrain * 1.1, 0.0, 1.0);
}

vec3 roomEnvColor(vec3 normal, out vec3 keyDir) {
  if (dot(envTop, vec3(1.0)) > 0.01) {
    vec3 sideCol = mix(envLeft, envRight, 0.5 + 0.5 * normal.x);
    vec3 vertCol = mix(envBottom, envTop, 0.5 + 0.5 * normal.y);
    keyDir = normalize(envKeyDir);
    return mix(sideCol, vertCol, 0.45 + 0.35 * abs(normal.y));
  }
  keyDir = normalize(vec3(side < 0.0 ? side * 0.7 - 0.45 : side * 0.7 + 0.45, 0.75, 0.55));
  return light;
}

// Unified dry quartz sand palette matching sand-grains.frag so streams, grains and mound blend as one material.
vec3 sandy(vec3 normal, vec4 grain, float toneHint) {
  vec3 n = normalize(normal + vec3(grain.yz - 0.5, 0.0) * 0.85);
  vec3 keyDir;
  vec3 envLight = roomEnvColor(n, keyDir);
  float wrap = clamp((dot(n, keyDir) + 0.35) / 1.35, 0.0, 1.0);
  float shade = clamp(mix(0.32, 1.0, wrap) * (0.76 + 0.30 * toneHint), 0.0, 1.0);
  vec3 tone = mix(vec3(0.36, 0.26, 0.17), vec3(0.68, 0.53, 0.36), smoothstep(0.0, 0.55, shade));
  tone = mix(tone, vec3(0.84, 0.70, 0.51), smoothstep(0.50, 1.0, shade));
  float grainMix = mix(0.62, 0.42, clamp(camSoft * 0.35, 0.0, 1.0));
  float sparkle = 1.0 - 0.42 * grainMix + grainMix * grain.x;
  return matchCamera(tone * sparkle * mix(light, envLight, 0.7));
}

float pileAt(float xNorm) {
  float pos = clamp(xNorm, 0.0, 1.0) * float(PILE_BINS - 1);
  int i0 = int(floor(pos));
  int i1 = min(PILE_BINS - 1, i0 + 1);
  float f = pos - float(i0);
  return mix(pile[i0], pile[i1], f) * pileGrow;
}

float toneOf(vec4 who) {
  float bright = dot(who.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(who.a, 0.02);
  return clamp((bright - tones.x) / max(0.05, tones.y - tones.x), 0.0, 1.0);
}

// Local 3D relief normal from neighbouring person luminance and silhouette alpha.
vec3 reliefNormal(vec2 uv, float mapWide, vec4 grain) {
  vec2 stepUv = vec2(2.2 / max(64.0, size.x), 2.2 / max(64.0, size.y));
  vec4 wL = textureLod(person, clamp(uv - vec2(stepUv.x, 0.0), 0.0, 1.0), 1.5);
  vec4 wR = textureLod(person, clamp(uv + vec2(stepUv.x, 0.0), 0.0, 1.0), 1.5);
  vec4 wU = textureLod(person, clamp(uv - vec2(0.0, stepUv.y), 0.0, 1.0), 1.5);
  vec4 wD = textureLod(person, clamp(uv + vec2(0.0, stepUv.y), 0.0, 1.0), 1.5);
  float hL = 0.55 * wL.a + 0.45 * toneOf(wL) * wL.a;
  float hR = 0.55 * wR.a + 0.45 * toneOf(wR) * wR.a;
  float hU = 0.55 * wU.a + 0.45 * toneOf(wU) * wU.a;
  float hD = 0.55 * wD.a + 0.45 * toneOf(wD) * wD.a;
  float dX = (hL - hR) * (1.8 + 0.3 * mapWide);
  float dY = (hD - hU) * 1.8;
  return normalize(vec3(dX + (grain.y - 0.5) * 0.65, dY + 0.25 + (grain.z - 0.5) * 0.45, 0.85));
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / size.x, 1.0 - gl_FragCoord.y / size.y);
  float mapWide = max(0.1, sourceWide > 0.01 ? sourceWide : wide);
  vec2 at = vec2(uv.x * mapWide, uv.y);
  vec2 p = (at - foot) * vec2(1.0, -1.0) / tall;
  vec3 roomCol = texture(room, uv).rgb;
  vec4 seen = vec4(0.0);

  vec3 keyDir = dot(envTop, vec3(1.0)) > 0.01
    ? normalize(envKeyDir)
    : normalize(vec3(side * 0.7, 0.75, 0.55));

  if (isLeaving > 0.5) {
    // Smooth directional cast shadow on the room wall falling away from the key light (+y is down in screen space).
    vec2 shadowShift = vec2(keyDir.x, -keyDir.y) * 0.045 * tall;
    vec2 shadowAt = at + shadowShift;
    vec2 shadowUv = clamp(shadowAt / vec2(mapWide, 1.0), 0.0, 1.0);
    float shadowMask = textureLod(person, shadowUv, 3.5).a;
    vec2 shadowP = (shadowAt - foot) * vec2(1.0, -1.0) / tall;
    float shadowAlive = smoothstep(-0.08, 0.14, crumbleOrder(shadowP) - erode);
    float shadowStrength = (0.18 + 0.16 * envContrast) * shadowMask * shadowAlive * smoothstep(0.0, 0.08, erode);
    if (shadowStrength > 0.002) {
      put(seen, vec3(0.0), shadowStrength);
    }

    // Eroding person cutout: crisp sculpted sand crust with subtle ahead-of-front desiccation.
    vec4 who = texture(person, uv);
    if (who.a > 0.04 && erode < 1.16) {
      float order = crumbleOrder(p);
      vec4 grain = grainAt(p);
      float edgeNoise = (grain.x - 0.5) * 0.042 + (hills(p * 26.0) - 0.5) * 0.032;
      float margin = order - erode + edgeNoise;
      float keep = smoothstep(0.0, 0.022, margin);
      if (keep > 0.002) {
        float sandFront = 1.0 - smoothstep(0.0, 0.16, margin);
        float dustAhead = (1.0 - smoothstep(0.14, 0.24, margin)) * 0.35;
        vec3 basePerson = who.rgb / max(who.a, 0.004);
        float tHint = toneOf(who);
        vec3 edgeNormal = reliefNormal(uv, mapWide, grain);
        vec3 sandEdge = sandy(edgeNormal, grain, tHint);
        float seam = hills(p * 30.0);
        float crackMask = (1.0 - smoothstep(0.18, 0.38, seam)) * (1.0 - smoothstep(0.0, 0.13, margin));
        sandEdge *= 1.0 - 0.28 * crackMask;
        vec3 col = mix(basePerson, sandEdge, clamp(sandFront + dustAhead * (1.0 - sandFront), 0.0, 1.0));
        put(seen, col, who.a * keep);
      }
    }

    // Dense continuous falling sand curtain back-traced along the real gravity parabola (12 jittered slices).
    if (time > 0.15 && at.y <= floorY + 0.025) {
      float floorClip = 1.0 - smoothstep(0.0, 0.025, at.y - floorY);
      float jitter = (luck(ivec2(gl_FragCoord.xy)).x - 0.5) * 0.048;
      float g = 2.75;
      for (int i = 0; i < 12; i++) {
        float baseAge = 0.015 + float(i) * 0.060;
        float age = max(0.01, baseAge + jitter);
        float tRel = time - age;
        if (tRel <= 0.15) continue;
        vec2 srcAt = vec2(at.x - blow * 0.016 * age, at.y - 0.5 * g * age * age);
        if (srcAt.y < -0.02 || srcAt.y > floorY + 0.02) continue;
        vec2 srcUv = srcAt / vec2(mapWide, 1.0);
        if (srcUv.x < 0.0 || srcUv.x > 1.0) continue;
        float srcAlpha = textureLod(person, srcUv, 1.2).a;
        if (srcAlpha < 0.14) continue;
        vec2 srcP = (srcAt - foot) * vec2(1.0, -1.0) / tall;
        float srcOrder = crumbleOrder(srcP);
        float frontThen = erodeCurve(tRel);
        float band = 1.0 - smoothstep(0.01, 0.13, abs(srcOrder - frontThen));
        if (band < 0.02) continue;

        float rivulet = hills(vec2(srcP.x * 32.0 + 3.1, srcP.y * 9.0 - age * 4.5));
        vec4 sGrain = grainAt(srcP * 1.15 + vec2(0.0, age * 0.18));
        float breakUp = mix(0.18, 0.52, clamp(age / 0.68, 0.0, 1.0));
        float density = smoothstep(0.14, 0.84, rivulet * 0.62 + sGrain.x * 0.55) * (1.0 - 0.45 * breakUp);
        float sliceFade = 1.0 - smoothstep(0.42, 0.72, age);
        float alpha = clamp(srcAlpha * band * density * sliceFade * floorClip * 0.62, 0.0, 0.86);
        if (alpha > 0.015) {
          vec3 streamN = normalize(vec3((rivulet - 0.5) * 0.85, 0.30, 0.86));
          vec3 streamCol = sandy(streamN, sGrain, 0.42 + 0.30 * rivulet);
          put(seen, streamCol, alpha);
        }
      }
    }

    // Delicate sunlit trailing silt behind the active crumbling zone.
    if (dust > 0.005) {
      float trailBand = exp(-abs(at.y - (foot.y - tall * (1.0 - clamp(erode, 0.0, 1.0)) * 0.85)) / 0.22);
      float xSpan = 1.0 - smoothstep(0.45, 1.45, abs(p.x) / max(broad, 0.15));
      vec2 drift = vec2(p.x - gust * blow * 0.22, p.y - time * 0.08);
      float cloud = 0.55 * hills(drift * vec2(4.2, 6.0)) + 0.45 * hills(drift * vec2(10.0, 13.0) + 17.0);
      vec3 dustTone = matchCamera(vec3(0.76, 0.63, 0.46) * mix(light, envTop, 0.5));
      float dustAlpha = 0.12 * dust * trailBand * xSpan * smoothstep(0.28, 0.88, cloud);
      put(seen, dustTone, dustAlpha);
    }
  } else {
    // Coming back: cover the live camera behind the room of the cut until shedding opens.
    if (shut > 0.0) {
      float openRadius = max(0.0, shed * 1.9);
      float isOpen = shed < 0.0 ? 0.0 : smoothstep(0.0, 0.14, openRadius - distance(p, vec2(0.0, 0.55)));
      put(seen, roomCol, shut * (1.0 - isOpen));
    }

    // Reform a sculpted textured sand silhouette from the pile upward, then shed it downward with falling streams.
    if (gather > 0.005) {
      vec4 who = texture(person, uv);
      if (who.a > 0.04) {
        vec4 grain = grainAt(p);
        float noise = (grain.x - 0.5) * 0.04 + (hills(p * 22.0) - 0.5) * 0.03;
        float buildFront = smoothstep(0.0, 0.06, gather * 1.18 - p.y + noise);
        float order = crumbleOrder(p);
        float shedCut = shed < 0.0 ? 1.0 : smoothstep(0.0, 0.035, order - shed * 2.15 + noise);
        float solid = who.a * buildFront * shedCut;
        if (solid > 0.002) {
          vec3 n = reliefNormal(uv, mapWide, grain);
          put(seen, sandy(n, grain, toneOf(who)), solid);
        }
      }
    }

    // Dense gravity shedding ribbons pouring downward as the person emerges.
    if (shed >= 0.0 && at.y <= floorY + 0.025) {
      float floorClip = 1.0 - smoothstep(0.0, 0.025, at.y - floorY);
      float jitter = (luck(ivec2(gl_FragCoord.xy)).x - 0.5) * 0.036;
      float g = 2.9;
      for (int i = 0; i < 6; i++) {
        float age = max(0.01, 0.02 + float(i) * 0.062 + jitter);
        float sRel = shed - age;
        if (sRel <= 0.0) continue;
        vec2 srcAt = vec2(at.x, at.y - 0.5 * g * age * age);
        if (srcAt.y < -0.02 || srcAt.y > floorY + 0.02) continue;
        vec2 srcUv = srcAt / vec2(mapWide, 1.0);
        float srcAlpha = textureLod(person, srcUv, 1.2).a;
        if (srcAlpha < 0.14) continue;
        vec2 srcP = (srcAt - foot) * vec2(1.0, -1.0) / tall;
        float band = 1.0 - smoothstep(0.01, 0.13, abs(crumbleOrder(srcP) - sRel * 2.15));
        if (band < 0.02) continue;
        float rivulet = hills(vec2(srcP.x * 30.0 + 1.7, srcP.y * 9.0 - age * 4.2));
        vec4 sGrain = grainAt(srcP * 1.1 + vec2(0.0, age * 0.16));
        float sliceFade = 1.0 - smoothstep(0.28, 0.52, age);
        float alpha = clamp(srcAlpha * band * smoothstep(0.16, 0.84, rivulet * 0.6 + sGrain.x * 0.55) * sliceFade * floorClip * 0.72, 0.0, 0.86);
        if (alpha > 0.015) {
          put(seen, sandy(vec3((rivulet - 0.5) * 0.8, 0.30, 0.86), sGrain, 0.44 + 0.28 * rivulet), alpha);
        }
      }
    }
  }

  // Accumulated base sand pile with natural angle of repose, zero stray dots where h == 0, and smooth contact shadow.
  if (pileGrow > 0.004 && at.y > floorY - 0.18 && at.y <= floorY + 0.025) {
    float pileH = pileAt(uv.x);
    float windShift = wind * blow * 0.05;
    float pileShifted = pileAt(uv.x + windShift);
    float ripple = wind > 0.0 ? mix(1.0, 0.55 + 0.45 * hills(vec2(p.x * 16.0 - gust * blow * 6.0, 2.3)), wind) : 1.0;
    float h = mix(pileH, pileShifted, wind) * ripple;
    if (h > 0.003) {
      float edgeMask = smoothstep(0.003, 0.022, h);
      float distAbove = floorY - at.y;

      // Smooth premultiplied contact shadow behind the mound.
      float shadeH = pileAt(uv.x - keyDir.x * 0.025) * 0.95;
      if (shadeH > 0.003) {
        float shadowMask = smoothstep(-0.01, 0.03, shadeH - distAbove) * smoothstep(-0.02, 0.01, distAbove);
        float shadowAmt = (0.16 + 0.14 * envContrast) * shadowMask * edgeMask;
        if (shadowAmt > 0.002) put(seen, vec3(0.0), shadowAmt);
      }

      vec4 grain = grainAt(vec2(p.x - gust * blow * 0.15, p.y));
      float surface = h + (grain.x - 0.5) * 0.007 * edgeMask;
      float inPile = smoothstep(0.0, 0.006, surface - distAbove) * smoothstep(-0.006, 0.004, distAbove) * edgeMask;
      if (inPile > 0.002) {
        float eps = 1.0 / float(PILE_BINS);
        float slopeX = (pileAt(uv.x + eps) - pileAt(uv.x - eps)) / (2.0 * eps * mapWide);
        float crest = exp(-max(0.0, surface - distAbove) / 0.025);
        vec3 normal = normalize(vec3(-slopeX * 1.4, 0.55 + 0.45 * crest, 0.78));
        put(seen, sandy(normal, grain, 0.42 + 0.18 * crest), inPile);
      }
    }
  }

  // Gentle wind veils sweeping outward when leaving, or inward from both sides when returning.
  if (wind > 0.005) {
    if (isLeaving > 0.5) {
      float along = p.x * blow;
      float over = floorY - at.y;
      float band = exp(-max(0.0, over) / 0.08) * step(-0.015, over);
      float fade = smoothstep(0.0, 0.15, wind) * (1.0 - smoothstep(0.75, 1.0, wind));
      float veil = 0.6 * hills(vec2((along - gust) * 2.6, p.y * 12.0)) + 0.4 * hills(vec2((along - gust * 1.3) * 5.4, p.y * 24.0));
      float alpha = 0.22 * fade * band * smoothstep(0.30, 0.88, veil);
      if (alpha > 0.002) {
        vec3 veilCol = matchCamera(vec3(0.74, 0.61, 0.44) * mix(light, envBottom, 0.45));
        put(seen, veilCol, alpha);
      }
    } else {
      float inward = p.x < 0.0 ? 1.0 : -1.0;
      float along = p.x * inward;
      float over = floorY - at.y;
      float band = exp(-max(0.0, over) / 0.16) * step(-0.02, over);
      float veil = 0.6 * hills(vec2((along - gust * 2.1) * 3.0, p.y * 10.0)) + 0.4 * hills(vec2((along - gust * 2.6) * 5.8, p.y * 20.0));
      float alpha = 0.26 * wind * band * smoothstep(0.28, 0.88, veil);
      if (alpha > 0.002) {
        vec3 veilCol = matchCamera(vec3(0.76, 0.63, 0.45) * mix(light, envBottom, 0.45));
        put(seen, veilCol, alpha);
      }
    }
  }

  colour = seen;
}
