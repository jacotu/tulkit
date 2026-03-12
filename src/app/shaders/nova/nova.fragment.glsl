precision highp float;
varying vec2 v_uv;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_effect;
uniform float u_speed;
uniform vec3 u_primary;
uniform vec3 u_bg;
uniform float u_hueShift;
uniform float u_radius;
uniform float u_thickness;
uniform float u_density;
uniform float u_detail;
uniform float u_layers;
uniform float u_contrast;
uniform float u_opacity;
uniform float u_grain;
uniform float u_quality;

uniform float u_flowWarp;
uniform float u_flowGlow;
uniform float u_flowSteps;
uniform float u_flowSpread;
uniform float u_plasmaFreq;
uniform float u_plasmaPulse;
uniform float u_plasmaSwirl;
uniform float u_plasmaBias;
uniform float u_gradBalance;
uniform float u_gradWarp;
uniform float u_gradRotation;
uniform float u_gradGrain;
uniform float u_chladniModeA;
uniform float u_chladniModeB;
uniform float u_chladniMix;
uniform float u_chladniSharp;
uniform float u_causticScale;
uniform float u_causticWarp;
uniform float u_causticChroma;
uniform float u_causticBright;
uniform float u_reactorZoom;
uniform float u_reactorWarp;
uniform float u_reactorEnergy;
uniform float u_reactorExposure;
uniform float u_inversionFold;
uniform float u_inversionSteps;
uniform float u_inversionTurb;
uniform float u_inversionFlare;
uniform float u_rampCount;
uniform float u_rampAdvection;
uniform float u_rampSharp;
uniform float u_rampRazor;
uniform float u_haloSamples;
uniform float u_haloRadius;
uniform float u_haloRows;
uniform float u_haloPhase;
uniform float u_xorPulse;
uniform float u_xorFold;
uniform float u_xorOrbit;
uniform float u_sunveilAurora;
uniform float u_sunveilStars;
uniform float u_sunveilSun;
uniform float u_polarFlow;
uniform float u_polarCore;
uniform float u_polarTwist;
uniform float u_rippleFreq;
uniform float u_rippleFalloff;
uniform float u_rippleChroma;
uniform float u_ripplePhase;
uniform float u_trifoldIter;
uniform float u_trifoldDrift;
uniform float u_trifoldFold;
uniform float u_trifoldThreshold;
uniform float u_petalScale;
uniform float u_petalShape;
uniform float u_petalDrift;
uniform float u_petalGlow;
uniform float u_cellmarchIter;
uniform float u_cellmarchZoom;
uniform float u_cellmarchFlow;
uniform float u_cellmarchTint;
uniform float u_spectraBands;
uniform float u_spectraShift;
uniform float u_spectraSpin;
uniform float u_spectraGlow;
uniform float u_boxrayTiles;
uniform float u_boxrayBevel;
uniform float u_boxrayShine;
uniform float u_boxraySpin;
uniform float u_vertexAmount;
uniform float u_vertexSize;
uniform float u_vertexJitter;
uniform float u_vertexIntensity;
uniform float u_helixSpiral;
uniform float u_helixWidth;
uniform float u_helixMotion;
uniform float u_helixGlow;
uniform float u_orbitalBands;
uniform float u_orbitalWarp;
uniform float u_orbitalBlend;
uniform float u_orbitalGlow;
uniform float u_monopolarNoise;
uniform float u_monopolarEdge;
uniform float u_monopolarGlow;
uniform float u_monopolarMix;

const float TAU = 6.28318530718;

#ifndef NOVA_FORCED_EFFECT
#define NOVA_FORCED_EFFECT -1.0
#endif

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

float noise2Vec(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float noise2XY(float x, float y) {
  return noise2Vec(vec2(x, y));
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, -1.2, 1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    v += a * noise2Vec(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

mat2 rot(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

float softClip(float x) {
  return x / (1.0 + abs(x));
}

vec3 softClip3(vec3 x) {
  return x / (1.0 + abs(x));
}

float tanhCompat(float x) {
  float e = exp(2.0 * x);
  return (e - 1.0) / max(e + 1.0, 1e-5);
}

vec3 tanhCompat3(vec3 x) {
  vec3 e = exp(2.0 * x);
  return (e - 1.0) / max(e + 1.0, vec3(1e-5));
}

vec4 tanhCompat4(vec4 x) {
  vec4 e = exp(2.0 * x);
  return (e - 1.0) / max(e + 1.0, vec4(1e-5));
}

float roundCompat1(float x) {
  return floor(x + 0.5);
}

vec2 roundCompat2(vec2 x) {
  return floor(x + 0.5);
}

vec3 roundCompat3(vec3 x) {
  return floor(x + 0.5);
}

float modCompat(float x, float y) {
  return x - y * floor(x / max(abs(y), 1e-5));
}

vec2 modCompat2(vec2 x, vec2 y) {
  return x - y * floor(x / max(abs(y), vec2(1e-5)));
}

mat3 transposeCompat(mat3 m) {
  return mat3(
    m[0][0], m[1][0], m[2][0],
    m[0][1], m[1][1], m[2][1],
    m[0][2], m[1][2], m[2][2]
  );
}

vec3 hueColor(float h) {
  return clamp(abs(fract(h + vec3(0.0, 0.6666667, 0.3333333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}

vec3 cosPalette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(TAU * (c * t + d));
}

float rgbHue(vec3 c) {
  float num = sqrt(3.0) * (c.g - c.b);
  float den = 2.0 * c.r - c.g - c.b + 1e-5;
  return fract(atan(num, den) / TAU + 1.0);
}

float scaleCtrl() {
  // Direct mapping: slider up => stronger/larger scale motifs.
  return clamp(0.15 + u_radius * 3.0, 0.35, 2.1);
}

float aaWidth(float value, float mul) {
#if NOVA_HAS_DERIVATIVES == 1
  return max(fwidth(value) * mul, 1e-5);
#else
  float px = 1.0 / max(min(u_resolution.x, u_resolution.y), 1.0);
  return max(px * mul, 1e-5);
#endif
}

vec3 fxNeonflow(vec2 p, float t) {
  float sc = scaleCtrl();
  vec2 q = p * sc;
  float r = length(q) + 1e-5;
  float a = atan(q.y, q.x);
  float ph = rgbHue(u_primary);
  float densityCtrl = 12.0 + u_density * 0.7;
  float spokes = densityCtrl * (0.9 + u_flowSpread * 0.55);
  float speed = t * (0.28 + u_flowSteps * 0.2);

  vec2 warp = vec2(
    fbm(q * (1.9 + u_flowWarp * 1.2) + vec2(speed * 0.33, -speed * 0.27)) - 0.5,
    fbm(q.yx * (2.3 + u_flowWarp * 1.35) + vec2(-speed * 0.25, speed * 0.36)) - 0.5
  ) * (0.55 + u_flowWarp * 0.75);
  q += warp;
  r = length(q) + 1e-5;
  a = atan(q.y, q.x);

  float beam = pow(max(0.0, cos(a * spokes + sin(r * (6.0 + u_flowSpread * 3.0) - speed * 1.3))), 2.0 + u_thickness * 4.5);
  float filament = exp(-abs(sin(log(1.2 + r * (4.5 + u_flowSpread * 3.0)) * (3.0 + u_flowSteps * 2.4) - speed * 0.8)) * (3.5 + u_thickness * 6.0));
  float vortex = exp(-abs(fract(a / TAU * (7.0 + u_layers * 1.7) + speed * 0.05 + fbm(q * 3.0) * 0.2) - 0.5) * (12.0 + u_detail * 2.2));
  float halo = exp(-r * (0.95 - u_flowGlow * 0.28));

  float signal = beam * (0.7 + filament * 0.85) + vortex * 0.45;
  signal *= halo;

  vec3 warm = mix(vec3(1.0, 0.58, 0.16), hueColor(ph + 0.05), 0.46);
  vec3 cool = mix(vec3(0.08, 0.72, 0.96), hueColor(ph - 0.23), 0.52);
  vec3 neon = mix(cool, warm, smoothstep(-0.4, 0.8, sin(a * 2.0 + speed * 0.35) + filament * 0.7));
  vec3 accent = hueColor(ph + 0.34 + beam * 0.18 + u_hueShift * 0.002);

  vec3 col = neon * signal * (0.9 + u_flowGlow * 1.25);
  col += accent * pow(max(signal, 0.0), 1.3) * (0.24 + u_flowWarp * 0.22);
  col += vec3(1.0, 0.94, 0.78) * pow(max(beam * halo, 0.0), 2.2) * (0.12 + u_flowGlow * 0.2);
  col += fbm(q * (2.4 + u_density * 0.04) + speed * 0.14) * 0.05 * neon;
  return clamp(mix(col, u_primary, 0.14 + u_flowWarp * 0.18), 0.0, 1.0);
}

vec3 fxPlasma(vec2 p, float t) {
  float sc = scaleCtrl();
  vec2 q = p * (0.9 + sc * 1.8);
  q += vec2(sin(q.y * 3.2 + t * 0.55), cos(q.x * 3.0 - t * 0.48)) * u_plasmaSwirl * 0.28;
  float wave = sin(length(q) * (6.0 + u_plasmaFreq * 5.0) - t * (1.4 + u_plasmaPulse));
  wave += sin(q.x * (8.0 + u_plasmaFreq * 7.0) + t * (1.2 + u_plasmaPulse * 0.7));
  wave += cos(q.y * (6.0 + u_plasmaFreq * 4.0) - t * (1.15 + u_plasmaPulse * 0.6));
  wave += u_plasmaBias;
  vec3 c = vec3(
    0.5 + 0.5 * sin(wave + 0.1),
    0.5 + 0.5 * cos(wave + 0.6),
    0.5 + 0.5 * sin(wave * 1.2 + 1.3)
  );
  return mix(c, u_primary, 0.35);
}

vec2 hashGrad(vec2 p) {
  p = vec2(dot(p, vec2(2127.1, 81.17)), dot(p, vec2(1269.5, 283.37)));
  return fract(sin(p) * 43758.5453);
}

float noiseGrad(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float n = mix(
    mix(dot(-1.0 + 2.0 * hashGrad(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0)),
        dot(-1.0 + 2.0 * hashGrad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(-1.0 + 2.0 * hashGrad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)),
        dot(-1.0 + 2.0 * hashGrad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x), u.y
  );
  return 0.5 + 0.5 * n;
}

vec3 fxGradient(vec2 p, float t) {
  float timeSpeed = 0.5 + u_speed * 0.8;
  float colorBalance = u_gradBalance;
  float warpStrength = max(0.08, u_gradWarp);
  float grainAmount = u_gradGrain;
  float tt = t * timeSpeed;

  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  float ratio = u_resolution.x / max(1.0, u_resolution.y);
  vec2 tuv = uv - 0.5;

  float degree = noiseGrad(vec2(tt * 0.1, tuv.x * tuv.y));
  float ang = radians((degree - 0.5) * (720.0 + u_gradRotation * 180.0) + 180.0);
  tuv.y *= 1.0 / ratio;
  tuv = rot(ang) * tuv;
  tuv.y *= ratio;

  float frequency = 5.0 + (u_density - 24.0) * 0.02;
  float amplitude = 30.0 / warpStrength;
  tuv.x += sin(tuv.y * frequency + (tt * 2.0)) / amplitude;
  tuv.y += sin(tuv.x * (frequency * 1.5) + (tt * 2.0)) / (amplitude * 0.5);

  float ph = rgbHue(u_primary) + u_hueShift * 0.002;
  vec3 colDark = mix(vec3(0.02, 0.03, 0.045), u_primary * vec3(0.22, 0.24, 0.30), 0.72);
  vec3 colMid = mix(u_primary, hueColor(ph + 0.08), 0.26);
  vec3 colHi = mix(vec3(0.94, 0.96, 1.00), hueColor(ph - 0.14), 0.42);
  colHi = mix(colHi, u_primary, 0.18);

  float b = colorBalance;
  vec3 layer1 = mix(colDark, colMid, smoothstep(-0.3 - b, 0.2 - b, (tuv * rot(radians(-5.0))).x));
  vec3 layer2 = mix(colMid, colHi, smoothstep(-0.3 - b, 0.2 - b, (tuv * rot(radians(-5.0))).x));
  vec3 col = mix(layer1, layer2, smoothstep(0.5 - b, -0.3 - b, tuv.y));

  float grain = fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453);
  col += (grain - 0.5) * grainAmount;
  return clamp(col, 0.0, 1.0);
}

vec3 fxChladni(vec2 p, float t) {
  float L = 0.7;
  float tt = t * 0.28;
  float n1 = u_chladniModeA + 3.0 * sin(tt);
  float m1 = u_chladniModeB + 3.0 * cos(tt);
  float n2 = u_chladniModeA * 0.85 + 2.5 * cos(2.0 * tt);
  float m2 = u_chladniModeB * 0.85 + 2.5 * sin(2.0 * tt);
  float v1 = cos(n1 * 3.14159 * p.x / L) * cos(m1 * 3.14159 * p.y / L) - cos(m1 * 3.14159 * p.x / L) * cos(n1 * 3.14159 * p.y / L);
  float v2 = cos(n2 * 3.14159 * p.x / L) * cos(m2 * 3.14159 * p.y / L) - cos(m2 * 3.14159 * p.x / L) * cos(n2 * 3.14159 * p.y / L);
  float v = mix(v1, v2, u_chladniMix);
  float e = 0.002;
  float gx = (sin((p.x + e) * 8.0 + tt) - sin((p.x - e) * 8.0 + tt)) / (2.0 * e);
  float gy = (cos((p.y + e) * 7.0 - tt) - cos((p.y - e) * 7.0 - tt)) / (2.0 * e);
  float grad = sqrt(gx * gx + gy * gy) + 1e-4;
  float edge = smoothstep(0.0, 0.04 + (1.0 - u_chladniSharp) * 0.06, abs(v) / grad);
  vec3 c = hueColor(edge + u_hueShift * 0.002);
  return mix(c * (0.4 + 0.8 * edge), u_primary, 0.25);
}

float caustic(vec2 uv, float scale, float time) {
  vec2 p = modCompat2(uv * scale * TAU, vec2(TAU)) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float k = float(n + 1);
    float tt = time * (1.0 - 3.5 / k);
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
  }
  c /= 4.0;
  c = 1.17 - pow(max(c, 0.0), 1.4);
  return pow(abs(c), 8.0);
}

vec3 fxCaustic(vec2 uv, vec2 p, float t) {
  vec2 disp = vec2(
    sin(uv.y * 3.0 * TAU + t * 0.8) + sin(uv.x * 2.1 * TAU + t * 0.6),
    cos(uv.x * 3.0 * TAU + t * 0.7) + cos(uv.y * 1.8 * TAU + t * 0.9)
  ) * 0.008 * u_causticWarp;
  vec2 q = uv + disp;
  float c1 = caustic(q, u_causticScale, t + 23.0);
  float c2 = caustic(q, u_causticScale * 0.58, t + 30.0);
  float c = c1 + c2 * 0.4;
  float n = fbm(p * 3.0 + t * 0.1);
  vec3 base = mix(vec3(0.08, 0.16, 0.24), u_primary, 0.45 + n * 0.25);
  vec3 hl = hueColor(u_hueShift * 0.002 + 0.12);
  return base + hl * c * (0.5 + u_causticBright) * vec3(1.0, 1.0, 1.0 + u_causticChroma * 0.35);
}

vec3 fxReactor(vec2 p, float t) {
  vec2 q = p * (0.55 + u_reactorZoom * 1.85) * (0.65 + scaleCtrl() * 0.95);
  float dens = 4.0 + u_density * 0.32;
  float rr = length(q);
  float aa = atan(q.y, q.x);
  float radialWarp = sin(rr * (dens * 0.5) - t * (0.8 + u_reactorWarp * 0.8)) * u_reactorWarp * 0.25;
  float angularWarp = sin(aa * 6.0 + t * 0.5) * u_reactorWarp * 0.2;
  q = (rr + radialWarp) * vec2(cos(aa + angularWarp), sin(aa + angularWarp));

  vec3 col = vec3(0.0);
  float amp = 1.0;
  float target = clamp(2.0 + u_layers * 0.75 + u_detail * 0.45, 2.0, 6.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float active = step(fi, target - 0.5);
    q = rot(0.4 + fi * 0.35 + t * 0.2) * q;
    q += vec2(sin(q.y * 3.0 + t), cos(q.x * 3.0 - t)) * 0.1 * u_reactorWarp;

    float f = 0.0;
    float prev = 0.0;
    float wsum = 0.0;
    vec2 r = q;
    for (int j = 0; j < 5; j++) {
      float m = dot(r, r) + 1e-4;
      r = abs(r) / m - (0.42 + 0.04 * sin(t * 0.35 + float(j)));
      float w = exp(-float(j) * 0.35);
      float pulse = exp(-(0.7 + 0.5 * sin(t * 0.25 + fi * 0.7)) * abs(m - prev) * abs(m - prev) * 2.2);
      f += pulse * w;
      wsum += w;
      prev = m;
      r = rot(0.3 + float(j) * 0.25 + t * 0.12 + fi * 0.15) * r;
    }
    f /= max(1e-4, wsum);
    float e = pow(max(f, 0.0), 1.2 + 0.9 * sin(fi * 0.6 + t * 0.2));
    vec3 c = 0.5 + 0.5 * cos(TAU * (vec3(0.1, 0.3, 0.6) + f + fi * 0.18 + t * 0.08));
    col += c * e * amp * active;
    q = rot(0.5 + fi * 0.35 + t * 0.08) * q * 1.55
      + vec2(sin(q.y * (2.6 + u_reactorWarp * 2.0) + t), cos(q.x * (2.8 + u_reactorWarp * 2.0) - t)) * 0.09 * u_reactorWarp;
    amp *= 0.65;
  }
  col = pow(max(col, vec3(0.0)), vec3(0.74 + (1.0 - u_thickness) * 0.05)) * u_reactorEnergy * (0.8 + u_thickness * 0.2);
  col = 1.0 - exp(-col * u_reactorExposure * (0.9 + u_detail * 0.08));
  return mix(col, u_primary, 0.08 + (2.0 - scaleCtrl()) * 0.08);
}

vec3 fxInversion(vec2 uv, vec2 p, float t) {
  float slider = clamp((u_inversionSteps - 0.2) / 1.8, 0.0, 1.0);
  float rainbow = clamp((u_inversionFlare - 0.55) / 1.45, 0.0, 1.0) * (0.55 + u_flowGlow * 0.6);
  float st = t * (0.25 + slider * 2.1 + u_speed * 0.35);
  vec2 c1 = vec2(0.5) + vec2((-0.9 + cos(st * 0.62)) * 0.16, sin(st) * 0.12) * u_inversionFold;
  vec2 c2 = vec2(0.5) + vec2((0.9 + sin(st * 0.9)) * 0.16, cos(st) * 0.12) * u_inversionFold;
  vec2 c3 = vec2(0.5) + vec2(sin(st * 0.5), cos(st * 0.73)) * (0.06 + u_layers * 0.028);
  float d1 = length(uv - c1);
  float d2 = length(uv - c2);
  float d3 = length(uv - c3);
  float freq = (35.0 + u_density * 0.42) * (0.6 + u_inversionFold * 0.7 + u_detail * 0.08);
  float m1 = sin(d1 * freq + st * (1.25 + u_inversionTurb * 0.9));
  float m2 = sin(d2 * freq + st * (1.75 + u_inversionTurb * 0.7) + 0.1);
  float m3 = sin(d3 * freq * (0.8 + u_layers * 0.06) - st * 1.1);
  float v = (m1 * m2 * 0.65 + m3 * 0.35) * 0.5 + 0.5;
  v = pow(clamp(v, 0.0, 1.0), 0.72 + (1.0 - u_thickness) * 0.8);
  vec3 gray = vec3(v);
  vec3 rain = hueColor(v + st * 0.2 + u_hueShift * 0.004);
  return clamp(mix(gray, rain, rainbow), 0.0, 1.0);
}

vec3 fxRamp(vec2 p, float t) {
  vec2 q = p + vec2(fbm(p * 2.8 + t * 0.2), fbm(p * 2.4 - t * 0.16)) * 0.3 * u_rampAdvection;
  float dens = fbm(q * (1.8 + u_rampCount * 0.35) + t * 0.08);
  float flow = fbm(q.yx * 2.2 - t * 0.1);
  float x = smoothstep(0.05, 0.98, dens * 0.72 + flow * 0.28);
  float w = 0.018 / max(0.2, u_rampSharp);
  vec3 c0 = vec3(0.03, 0.02, 0.05);
  vec3 c1 = vec3(0.12, 0.06, 0.22);
  vec3 c2 = vec3(0.10, 0.35, 0.55);
  vec3 c3 = vec3(0.85, 0.35, 0.18);
  vec3 c4 = vec3(0.98, 0.90, 0.60);
  vec3 col = c0;
  col = mix(col, c1, smoothstep(0.2 - w, 0.2 + w, x));
  col = mix(col, c2, smoothstep(0.45 - w, 0.45 + w, x));
  col = mix(col, c3, smoothstep(0.7 - w, 0.7 + w, x));
  col = mix(col, c4, smoothstep(0.88 - w, 0.88 + w, x));
  float razor = 1.2 - u_rampRazor * 0.7;
  col.r += (smoothstep(0.324, 0.33, x) - smoothstep(0.33, 0.336, x)) * 0.55 * razor;
  col.g += (smoothstep(0.604, 0.61, x) - smoothstep(0.61, 0.616, x)) * 0.35 * razor;
  col.b += (smoothstep(0.795, 0.80, x) - smoothstep(0.80, 0.805, x)) * 0.45 * razor;
  return mix(col, u_primary, 0.23);
}

vec3 fxHaloring(vec2 uv, vec2 p, float t) {
  vec2 q = p * (0.75 + scaleCtrl() * 1.25);
  float rows = 4.0 + u_haloRows * 9.0 + u_density * 0.1;
  float radialFreq = 18.0 + u_density * 1.2;
  float phase = t * (1.2 + u_haloPhase * 1.6);
  float ring = sin(length(q) * (radialFreq + u_haloRadius * 28.0) - phase * (1.4 + u_haloSamples * 1.8));
  float beam = sin(atan(q.y, q.x) * (8.0 + u_haloRows * 18.0) + phase * 0.9);
  float lattice = smoothstep(0.35, 0.0, abs(fract((q.x + q.y * 0.35) * rows) - 0.5));
  float halo = exp(-abs(ring) * (3.0 + u_thickness * 8.0));
  float pulse = 0.5 + 0.5 * sin(phase + length(q) * 0.7);
  vec3 cA = mix(u_primary, hueColor(u_hueShift * 0.002 + 0.15), 0.35);
  vec3 cB = hueColor(u_hueShift * 0.002 + 0.55);
  vec3 col = cA * halo * (0.7 + u_haloSamples * 0.9) + cB * (beam * 0.5 + 0.5) * lattice * (0.4 + u_haloRadius * 0.8);
  float edge = smoothstep(1.35, 0.05, length(p));
  col *= edge * (0.8 + 0.4 * pulse);
  return clamp(col, 0.0, 1.0);
}

float sdfXor(float a, float b) {
  return max(min(a, b), -max(a, b));
}

vec3 fxXorfield(vec2 p, float t) {
  vec4 O = vec4(0.0);
  float time = t * (0.7 + u_xorPulse * 0.85);
  float z = 0.0;
  float q = 0.55 + 0.45 * clamp(u_quality, 0.0, 1.0);
  float iterTarget = clamp((8.0 + u_detail * 1.2 + u_xorPulse * 1.8) * q, 6.0, 12.0);
  float fold = 1.65 + u_xorFold * 0.55;
  vec3 l = vec3((p * (0.82 + u_xorOrbit * 0.58)) * u_resolution.y, 0.0);
  float lens = tanhCompat(length(l) * 2.0 / max(u_resolution.y, 1.0));

  for (int ii = 0; ii < 12; ii++) {
    float fi = float(ii);
    float active = step(fi, iterTarget - 0.5);
    vec3 ray = normalize(l + vec3(0.0, 0.0, 1.0));
    vec3 pp = z * ray;
    float d = 6.0 + fi * 0.15;
    for (int k = 0; k < 8; k++) {
      pp += sin(pp.yzx * d - time) / d;
      d *= fold;
    }
    float s = 0.3 - abs(pp.y);
    float dz = 0.005 + abs(s) / (4.0 + u_xorPulse * 3.5 + u_density * 0.02);
    z += dz;
    vec4 burst = (cos(
      s / (0.09 + u_thickness * 0.08) +
      pp.x / (0.2 + scaleCtrl() * 0.12) +
      time -
      vec4(6.0, 1.0, 2.0, 3.0) -
      3.0
    ) + 1.5) / max(dz, 1e-4);
    O += active * lens * burst;
  }

  O = tanhCompat4((O * O) / (8.5e5 + u_density * 2.5e4));
  float ph = rgbHue(u_primary);
  vec3 tintA = mix(vec3(1.0, 0.58, 0.16), hueColor(ph + 0.06), 0.48);
  vec3 tintB = mix(vec3(0.1, 0.72, 0.98), hueColor(ph - 0.2), 0.52);
  float split = smoothstep(-0.8, 0.9, p.x - p.y * 0.45);
  vec3 tint = mix(tintA, tintB, split);
  vec3 col = O.rgb * tint * (0.9 + u_xorOrbit * 0.45);
  return clamp(col, 0.0, 1.0);
}

vec3 fxSunveil(vec2 uv, vec2 p, float t) {
  vec4 O = vec4(0.0);
  float time = t * (0.85 + u_sunveilAurora * 0.65);
  float start = 9.0 + fract(-time / 0.1);
  float q = 0.55 + 0.45 * clamp(u_quality, 0.0, 1.0);
  float maxN = clamp((86.0 + u_detail * 15.0 + u_sunveilStars * 18.0) * q, 58.0, 126.0);
  float stepSize = 0.2 + (1.0 - u_sunveilAurora) * 0.07;
  float orbScale = 0.58 + u_sunveilSun * 0.72;

  for (int n = 0; n < 126; n++) {
    float fn = float(n);
    float active = step(fn, maxN - 0.5);
    float i = start + fn * stepSize;
    float j0 = roundCompat1(i + time / 0.1);
    float tanInner = tan(clamp(j0 * 9.0, -1.18, 1.18));
    float osc = exp(cos(tanInner) * cos(0.3 * time / max(abs(j0), 1.0)));
    float jj = j0 * j0 + 3.0;
    vec2 tArg = clamp(j0 / 0.1 + vec2(0.0, 8.0), vec2(-1.18), vec2(1.18));
    vec2 cell = modCompat2(gl_FragCoord.xy + u_resolution * tan(tArg) / max(i, 0.2), u_resolution) - u_resolution * 0.5;
    float gate = smoothstep(jj, -jj, length(cell) - 0.1 * u_resolution.y * orbScale);
    vec4 wave = cos(gl_FragCoord.y / u_resolution.y * 7.0 + i + time * 9.0 + vec4(0.0, 1.0, 2.0, 3.0)) + 1.0;
    O += active * wave * osc * gate / sqrt(max(jj, 1.0));
  }

  O = sqrt(tanhCompat4(0.1 * O));
  float ph = rgbHue(u_primary);
  vec3 warm = mix(vec3(0.98, 0.86, 0.48), hueColor(ph + 0.08), 0.42);
  vec3 cool = mix(vec3(0.3, 0.74, 1.0), hueColor(ph - 0.24), 0.5);
  float side = smoothstep(-0.9, 0.9, p.x);
  vec3 tint = mix(warm, cool, side);
  vec3 col = O.rgb * mix(vec3(1.0), tint, 0.72);
  return clamp(col, 0.0, 1.0);
}

vec3 fxPolaris(vec2 p, float t) {
  vec4 O = vec4(0.0);
  float time = t * (0.95 + u_polarFlow * 0.8);
  float z = 0.0;
  float iterTarget = clamp(44.0 + u_detail * 5.5 + u_polarFlow * 10.0, 44.0, 72.0);
  float core = 1.2 + (u_polarCore - 0.5) * 0.9;
  mat2 m = 0.1 * mat2(8.0, -6.0, 6.0, 8.0);

  for (int ii = 0; ii < 72; ii++) {
    float fi = float(ii);
    float active = step(fi, iterTarget - 0.5);
    vec3 dir = normalize(vec3((p * (0.92 + scaleCtrl() * 0.5)).xy, 1.0));
    vec3 q = z * dir;
    q.yz = m * q.yz;
    q.z += 8.0 + u_polarTwist * 2.4;
    float s = length(q);
    float d = 0.1 + 0.1 * abs(s - core);
    z += d;

    float sp = s + 1.0;
    vec3 a = cos(q / (sp * (0.1 + u_thickness * 0.08)) - time);
    vec3 b = sin(q / (sp * (0.04 + u_polarTwist * 0.03)) + time).yzx;
    float pat = pow(max(dot(a, b), 0.0), 2.2 + u_polarCore * 2.8);
    vec4 pal = cos(tanhCompat(s - 6.0) * 6.0 - vec4(2.0, 3.0, 4.0, 0.0)) + 1.0;
    O += active * pal * pat / max(z, 1e-4);
  }

  O = tanhCompat4(O / (16.0 + u_density * 0.12));
  float ph = rgbHue(u_primary);
  vec3 tint = mix(hueColor(ph - 0.2), hueColor(ph + 0.06), smoothstep(-0.8, 0.9, p.x + p.y * 0.35));
  vec3 col = O.rgb * mix(vec3(1.0), tint, 0.7);
  return clamp(col, 0.0, 1.0);
}

vec3 fxFlarecore(vec2 p, float t) {
  vec4 O = vec4(0.0);
  float time = t * (0.85 + u_xorPulse * 0.85);
  float z = 0.0;
  float outerTarget = clamp(20.0 + u_detail * 3.0 + u_layers * 2.0, 20.0, 34.0);
  float innerTarget = clamp(4.0 + u_xorFold * 4.0 + u_thickness * 0.7, 4.0, 8.0);
  float ring = 4.2 + u_density * 0.06;

  for (int ii = 0; ii < 34; ii++) {
    float active = step(float(ii), outerTarget - 0.5);
    vec3 ray = normalize(vec3(gl_FragCoord.xy * 2.0 - u_resolution.xy, -u_resolution.y));
    vec3 pp = z * ray;
    pp.z -= time;
    for (int j = 0; j < 8; j++) {
      float fj = float(j + 1);
      float innerActive = step(float(j), innerTarget - 0.5);
      pp += innerActive * sin(roundCompat1(pp.z * 30.0) / (6.0 + u_xorFold * 2.0) * fj + vec3(0.0, 1.0, 4.0) + time * 0.25) / fj;
    }
    float f = 0.001 + abs(length(pp.xy) - ring + dot(cos(pp), sin(pp).yzx)) / (8.5 + u_xorPulse * 2.5);
    z += f;
    O += active * (1.0 + sin((float(ii) + z + time) * 0.3 + vec4(6.0, 1.0, 2.0, 0.0))) / max(f, 1e-4);
  }

  O = tanhCompat4(O / (950.0 + u_density * 12.0));
  vec3 tint = mix(hueColor(rgbHue(u_primary) + 0.07), u_primary, 0.55 + u_xorOrbit * 0.2);
  vec3 col = O.rgb * tint;
  return clamp(col, 0.0, 1.0);
}

vec3 interferenceBase(vec2 uv, float t) {
  float n = fbm(uv * (3.2 + u_sunveilStars * 2.1) + vec2(t * 0.07, -t * 0.05));
  float m = 0.5 + 0.5 * sin((uv.x + uv.y) * 4.0 + t * 0.15);
  return mix(u_bg, u_primary, 0.28 + 0.42 * m + 0.22 * n);
}

vec3 fxInterference(vec2 uv, vec2 p, float t) {
  vec4 O = vec4(0.0);
  vec2 tex_uv = p;
  float angle = 0.01 * (0.8 + u_sunveilAurora * 0.7);
  float w = sin(t * 0.25) * length(p) * 1.5707963 * (0.8 + u_sunveilSun * 0.8);
  float c = cos(angle * w);
  float S = sin(angle * w);
  tex_uv *= mix(0.99, 0.95, u_sunveilStars);
  tex_uv = mat2(c, S, -S, c) * tex_uv;
  tex_uv += vec2(0.0025 * (0.6 + u_sunveilAurora * 0.9));
  vec2 sampleUv = tex_uv * 0.5 + 0.5;
  O += vec4(interferenceBase(sampleUv, t), 1.0) * 0.98;

  mat2 R = mat2(1.0);
  vec2 v = p / (0.3 + 0.18 * u_sunveilSun);
  float fTarget = clamp(6.0 + u_detail * 1.2 + u_sunveilAurora * 3.0, 6.0, 10.0);
  float s = 34.0 - u_sunveilStars * 8.0;

  for (int i = 0; i < 10; i++) {
    float fi = float(i + 1);
    float active = step(float(i), fTarget - 0.5);
    float cc = cos(fi);
    float ss = sin(fi);
    R = R * mat2(cc, ss, -ss, cc);
    v += sin(R * v.yx * fi + t) / fi;
    O += active * (cos(t + vec4(0.0, 0.9, 1.5, 2.0)) + 1.0) / s / (0.075 + length(v)) * exp2(0.5 - length(p));
  }

  O.rgb = 1.0 - exp(-sqrt(max(O.rgb * O.rgb * O.rgb, vec3(0.0))));
  O.rgb = mix(O.rgb, hueColor(rgbHue(u_primary) + dot(O.rgb, vec3(0.333)) * 0.2), 0.25 + u_sunveilAurora * 0.2);
  return clamp(O.rgb, 0.0, 1.0);
}

void facetIntersectPlane(vec3 dir, vec3 pos, vec3 planeNormal, float planeOffset, inout float nearT, inout float farT, inout vec3 nearNormal, inout vec3 farNormal) {
  float negHeight = planeOffset - dot(pos, planeNormal);
  float slope = dot(dir, planeNormal);
  float t = negHeight / max(1e-5, slope);
  if (slope < 0.0) {
    if (t > nearT) {
      nearT = t;
      nearNormal = planeNormal;
    }
  } else {
    if (t < farT) {
      farT = t;
      farNormal = planeNormal;
    }
  }
}

int facetFindIntersection(vec3 dir, vec3 pos, out float nearT, out float farT, out vec3 nearNormal, out vec3 farNormal) {
  nearT = -10000.0;
  farT = 10000.0;
  nearNormal = vec3(0.0);
  farNormal = vec3(0.0);

  const float phi = 1.618033988749895;
  float r = 1.2;
  vec3 n = normalize(vec3(phi, 1.0, 0.0));
  float offset = n.x * r;

  facetIntersectPlane(dir, pos, normalize(vec3( phi, 1.0, 0.0)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3(-phi, 1.0, 0.0)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3( phi,-1.0, 0.0)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3(-phi,-1.0, 0.0)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3( 1.0, 0.0, phi)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3(-1.0, 0.0, phi)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3( 1.0, 0.0,-phi)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3(-1.0, 0.0,-phi)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3(0.0, phi, 1.0)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3(0.0,-phi, 1.0)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3(0.0, phi,-1.0)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  facetIntersectPlane(dir, pos, normalize(vec3(0.0,-phi,-1.0)), offset, nearT, farT, nearNormal, farNormal); if (farT < 0.0 || nearT > farT) return 0;
  return 1;
}

vec3 facetEnvironment(vec3 dir) {
  vec3 col = vec3(0.0);
  float gridX = sin(dir.x * 25.0) * 0.5 + 0.5;
  float gridY = sin(dir.y * 25.0) * 0.5 + 0.5;
  float grid = pow(gridX * gridY, 8.0);
  float stripes = pow(max(sin(dir.y * 15.0), 0.0), 4.0);
  float spot1 = pow(max(dot(dir, normalize(vec3( 1.0, 0.3, 0.2))), 0.0), 64.0);
  float spot2 = pow(max(dot(dir, normalize(vec3(-1.0, 0.2, 0.1))), 0.0), 64.0);
  float spot3 = pow(max(dot(dir, normalize(vec3( 0.0, 1.0, 0.2))), 0.0), 64.0);
  float spot4 = pow(max(dot(dir, normalize(vec3( 0.5,-0.8, 0.1))), 0.0), 64.0);
  col += vec3(1.0) * grid * 2.0;
  col += vec3(1.0) * stripes * 1.5;
  col += vec3(1.0, 0.95, 0.9) * spot1 * 5.0;
  col += vec3(0.9, 0.95, 1.0) * spot2 * 5.0;
  col += vec3(1.0, 1.0, 0.95) * spot3 * 6.0;
  col += vec3(0.95, 0.9, 1.0) * spot4 * 4.0;
  float l = (col.r + col.g + col.b) / 3.0;
  float l2 = pow(l, 3.0) * 3.0;
  return col / max(l, 0.001) * l2;
}

void facetSplitLight(vec3 incomingDir, vec3 normal, float eta, out vec3 reflectedDir, out vec3 refractedDir, out float reflectedFraction) {
  reflectedDir = incomingDir - 2.0 * dot(incomingDir, normal) * normal;
  float k = 1.0 - eta * eta * (1.0 - dot(normal, incomingDir) * dot(normal, incomingDir));
  if (k > 0.0) {
    refractedDir = eta * incomingDir - (eta * dot(normal, incomingDir) + sqrt(k)) * normal;
    float f = pow(1.0 - eta, 2.0) / pow(1.0 + eta, 2.0);
    reflectedFraction = f + (1.0 - f) * pow(1.0 + dot(incomingDir, normal), 5.0);
  } else {
    refractedDir = reflectedDir;
    reflectedFraction = 1.0;
  }
}

vec3 facetGatherLight(vec3 dir, vec3 pos, vec3 normal, float eta, mat3 invRot) {
  vec3 reflectedDir;
  vec3 refractedDir;
  float reflectedFraction;
  facetSplitLight(dir, normal, 1.0 / eta, reflectedDir, refractedDir, reflectedFraction);
  vec3 light = facetEnvironment(invRot * reflectedDir) * reflectedFraction;
  dir = refractedDir;
  float fraction = 1.0 - reflectedFraction;

  float q = 0.55 + 0.45 * clamp(u_quality, 0.0, 1.0);
  float bounceTarget = clamp((10.0 + u_detail * 3.0 + u_polarFlow * 8.0) * q, 8.0, 24.0);
  for (int i = 0; i < 24; i++) {
    float active = step(float(i), bounceTarget - 0.5);
    float nearT;
    float farT;
    vec3 nearN;
    vec3 farN;
    facetFindIntersection(dir, pos, nearT, farT, nearN, farN);
    pos = pos + dir * farT;
    facetSplitLight(dir, -farN, eta, reflectedDir, refractedDir, reflectedFraction);
    light += active * facetEnvironment(invRot * refractedDir) * (1.0 - reflectedFraction) * fraction;
    dir = reflectedDir;
    fraction *= reflectedFraction;
  }
  return light;
}

vec3 fxFacet(vec2 p, float t) {
  vec2 position = p * (2.35 + scaleCtrl() * 1.35 + u_polarCore * 0.9); // zoom to facet level
  vec3 pos = vec3(0.0, 0.0, -4.2 + u_polarTwist * 0.55);
  vec3 dir = normalize(vec3(position, 1.55 + u_polarFlow * 0.35));

  float a = sin(t * 0.3) * (0.8 + u_polarTwist * 0.45);
  float b = t * 0.2 * (0.8 + u_polarFlow * 0.55);
  mat3 rotY = mat3(cos(b), 0.0, -sin(b), 0.0, 1.0, 0.0, sin(b), 0.0, cos(b));
  mat3 rotX = mat3(1.0, 0.0, 0.0, 0.0, cos(a), sin(a), 0.0, -sin(a), cos(a));
  mat3 rotM = rotY * rotX;
  mat3 invRot = transposeCompat(rotM);
  vec3 localDir = rotM * dir;
  vec3 localPos = rotM * pos;

  float nearT;
  float farT;
  vec3 nearN;
  vec3 farN;
  int hit = facetFindIntersection(localDir, localPos, nearT, farT, nearN, farN);
  if (hit == 0) return vec3(0.0);

  vec3 start = localPos + localDir * nearT;
  vec3 light = vec3(0.0);
  light += facetGatherLight(localDir, start, nearN, 2.38, invRot) * vec3(1.0, 0.0, 0.0);
  light += facetGatherLight(localDir, start, nearN, 2.42, invRot) * vec3(0.0, 1.0, 0.0);
  light += facetGatherLight(localDir, start, nearN, 2.46, invRot) * vec3(0.0, 0.0, 1.0);

  light = pow(max(light, vec3(0.0)), vec3(0.62 + u_thickness * 0.12));
  light *= (0.78 + u_polarCore * 0.58);
  light = mix(light, light * hueColor(rgbHue(u_primary) + 0.04), 0.25);
  return clamp(light, 0.0, 1.0);
}

vec3 fxRipple(vec2 p, float t) {
  vec2 q = p;
  float d = length(q);
  float freq = (8.0 + u_density * 0.08) * (0.5 + u_rippleFreq * 1.9);
  float phaseSpeed = (1.2 + u_speed * 0.9) * (0.45 + u_ripplePhase * 1.35);
  float wave = sin(freq * d - t * phaseSpeed);
  float v = 0.5 + 0.5 * wave;
  float fade = smoothstep(1.0, 0.2, d * (0.7 + u_radius * 1.15) * (0.45 + u_rippleFalloff * 1.4));
  vec3 col = vec3(
    0.5 + 0.5 * sin(t + d * (6.0 + u_detail * 0.4)),
    0.5 + 0.5 * sin(t + d * (6.0 + u_detail * 0.4) + 2.0),
    0.5 + 0.5 * sin(t + d * (6.0 + u_detail * 0.4) + 4.0)
  );
  col *= v * fade * (0.72 + u_layers * 0.05);
  col = mix(col, u_primary * col, 0.16 + u_rippleChroma * 0.72);
  return clamp(col, 0.0, 1.0);
}

vec3 tri3(vec3 x, float s) {
  return abs(mod(x + s, 2.0 * s) - s);
}

vec3 trifoldSeed(vec2 uv, float t) {
  float s = sin(uv.y + t) * 0.5 + 0.5;
  vec3 acc = vec3(s);
  return pow(acc, vec3(2.0, 1.5, 1.8));
}

vec3 trifoldBuf(vec2 uv, vec2 o, vec2 ipix, float t) {
  vec2 q = uv + o * ipix;
  vec3 base = trifoldSeed(q, t);
  float g = fbm(q * (10.0 + u_density * 0.2) + vec2(t * 0.2, -t * 0.16));
  base += vec3(g * 0.12);
  return clamp(base, 0.0, 1.0);
}

vec3 fxTrifold(vec2 uv, vec2 p, float t) {
  vec2 ipix = 1.0 / u_resolution.xy;
  vec3 acc = trifoldSeed(uv, t);
  float driftMix = fract(t / 8.0);
  float drift = mix(2.0, 8.0, driftMix) * (0.45 + u_trifoldDrift * 1.8);
  float iterTarget = clamp((5.0 + u_detail + u_layers * 0.6) * (0.5 + u_trifoldIter * 1.05), 4.0, 8.0);
  for (int i = 0; i < 8; i++) {
    float active = step(float(i), iterTarget - 0.5);
    float jm = modCompat(float(i), 4.0);
    vec2 o = (vec2(floor(jm * 0.5), modCompat(jm, 2.0)) * 2.0 - 1.0);
    o *= exp2(acc.gr * acc.rb * drift - 1.0);
    vec3 n = acc + trifoldBuf(uv, o, ipix, t) * 0.1;
    n = tri3(n, 0.45 + u_trifoldFold * 0.95);
    acc = mix(acc, n, active);
  }
  acc = clamp(acc, 0.0, 1.0);
  float gate = clamp(0.72 + u_trifoldThreshold * 0.22, 0.6, 0.96);
  acc = smoothstep(vec3(gate), vec3(1.0), acc);
  acc = sqrt(acc);
  acc = mix(acc, u_primary * acc, 0.22 + u_sunveilAurora * 0.2);
  return clamp(acc, 0.0, 1.0);
}

vec3 fxPetalgrid(vec2 p, float t) {
  vec2 uv = p * (4.0 + u_density * 0.22 + u_layers * 0.35) * (0.5 + u_petalScale * 1.35);
  uv += vec2(
    sin(uv.y * (1.6 + u_flowWarp * 2.0) + t * (0.5 + u_speed * 0.4)),
    cos(uv.x * (1.3 + u_flowWarp * 1.8) - t * (0.45 + u_speed * 0.35))
  ) * (0.04 + u_flowWarp * 0.12 + u_petalDrift * 0.13);
  vec2 id = floor(uv);
  uv = fract(uv);
  float basePetal = sqrt(max(1e-5, 10.0 * uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y)));
  float ringPetal = exp(-abs(length(uv - 0.5) - (0.22 + u_radius * 0.25)) * (14.0 + u_detail * 2.5));
  float d = mix(basePetal, ringPetal, clamp(u_petalShape * 0.8 - 0.25, 0.0, 1.0));
  vec3 col = 1.0 + sin(vec3(3.0, 2.0, 1.0) + dot(id, id) * (2.0 + u_layers * 0.32) + t * (3.2 + u_speed * 1.6));
  col *= d * (0.45 + u_flowGlow * 0.7 + u_petalGlow * 0.85);
  col = pow(max(col, vec3(0.0)), vec3(0.9 + (1.0 - u_thickness) * 0.55));
  col = mix(col, u_primary * col, 0.2 + u_hueShift * 0.0015);
  return clamp(col, 0.0, 1.0);
}

vec3 fxCellmarch(vec2 p, float t) {
  vec3 O = vec3(0.0);
  vec3 v = vec3(p * (0.55 + u_cellmarchZoom * 1.65), 0.0);
  float z = 0.0;
  float q = 0.52 + 0.48 * clamp(u_quality, 0.0, 1.0);
  float iterTarget = clamp((95.0 + u_detail * 22.0 + u_layers * 8.0) * q * (0.5 + u_cellmarchIter * 1.25), 72.0, 200.0);
  for (int i = 0; i < 200; i++) {
    float active = step(float(i), iterTarget - 0.5);
    vec3 pp = v * z / 20.0;
    pp.z += t * (8.0 + u_speed * 2.0) * (0.5 + u_cellmarchFlow * 1.4);
    pp.xy = ceil(
      pp.xy * mat2(cos(pp.z / 8.0 + vec4(0.0, 11.0, 33.0, 0.0))) +
      sin(pp.z + t + t + vec2(0.0, 2.0))
    );
    pp.y += z / 80.0;
    float d = abs(4.0 - length(pp.xy)) + 0.2;
    z += d;
    O.rg += active * abs(cos(pp.z + vec2(9.0, 0.0))) / max(d, 1e-4);
  }
  O = tanhCompat3(O / (200.0 - u_density * 1.2));
  O = mix(O, u_primary * O, clamp(0.05 + u_cellmarchTint * 0.9, 0.0, 1.0));
  return clamp(O, 0.0, 1.0);
}

float hashP(vec2 p) {
  return fract(sin(dot(p, vec2(456.456, 7897.7536))) * 741.25639);
}

vec2 randomGradientP(vec2 p) {
  float a = hashP(p) * TAU;
  return vec2(cos(a), sin(a));
}

float noiseP(vec2 p) {
  vec2 tileSize = vec2(3.0);
  p *= tileSize;
  vec2 i = floor(p);
  vec2 f = fract(p);
  i = modCompat2(floor(i), tileSize);
  vec2 g00 = randomGradientP(modCompat2(i + vec2(0.0, 0.0), tileSize));
  vec2 g10 = randomGradientP(modCompat2(i + vec2(1.0, 0.0), tileSize));
  vec2 g01 = randomGradientP(modCompat2(i + vec2(0.0, 1.0), tileSize));
  vec2 g11 = randomGradientP(modCompat2(i + vec2(1.0, 1.0), tileSize));
  float v00 = dot(g00, f - vec2(0.0, 0.0));
  float v10 = dot(g10, f - vec2(1.0, 0.0));
  float v01 = dot(g01, f - vec2(0.0, 1.0));
  float v11 = dot(g11, f - vec2(1.0, 1.0));
  vec2 u = smoothstep(vec2(0.0), vec2(1.0), f);
  return mix(mix(v00, v10, u.x), mix(v01, v11, u.x), u.y);
}

float fbmP(vec2 p) {
  float amp = 1.0;
  float n = 0.0;
  for (int i = 0; i < 3; i++) {
    n += noiseP(p) * amp;
    amp *= 0.5;
    p *= 2.0;
  }
  return n;
}

float fbmWrapP(vec2 p) {
  vec2 q = vec2(fbmP(p + vec2(13.24, 42.74)), fbmP(p + vec2(51.16, 17.93)));
  return fbmP(q);
}

vec3 fxPolarloom(vec2 p, float t) {
  vec2 uv = vec2((atan(p.y, p.x) + 3.141596) / TAU, length(p));
  float n = noiseP(uv * 3.0 - t);
  vec2 uv2 = mix(uv, vec2(n), vec2(0.0, 0.4 + u_polarTwist * 0.2));
  float d = fbmWrapP(uv2 * vec2(2.0, 0.2) + vec2(0.0, -t * 0.4));
  d = smoothstep(-0.5, 2.0, d);
  d = pow(0.1 / max(d, 1e-4), 2.0);
  vec3 col = 0.5 + 0.5 * sin(vec3(3.0, 2.0, 1.0) + smoothstep(0.0, 1.0, d) * 10.0 + t);
  col = tanhCompat3(col * d * (0.85 + u_polarFlow * 0.35));
  col = mix(col, u_primary * col, 0.24 + u_hueShift * 0.0015);
  return clamp(col, 0.0, 1.0);
}

float randomS(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 noiseS(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 df = 20.0 * f * f * (f * (f - 2.0) + 1.0);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = randomS(i + vec2(0.5));
  float b = randomS(i + vec2(1.5, 0.5));
  float c = randomS(i + vec2(0.5, 1.5));
  float d = randomS(i + vec2(1.5, 1.5));
  float k = a - b - c + d;
  float n = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  return vec3(n, vec2(b - a + k * f.y, c - a + k * f.x) * df);
}

mat2 terrainPropsS = mat2(0.8, -0.4, 0.5, 0.8);
float fbmLS(vec2 p) {
  vec2 df = vec2(0.0);
  float f = 0.0;
  float w = 0.5;
  for (int i = 0; i < 2; i++) {
    vec3 n = noiseS(p);
    df += n.yz;
    f += abs(w * n.x / (1.0 + dot(df, df)));
    w *= 0.5;
    p = 2.0 * terrainPropsS * p;
  }
  return f;
}

mat2 mm2S(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, s, -s, c);
}

float triS(float x) {
  return clamp(abs(fract(x) - 0.5), 0.01, 0.49);
}

vec2 tri2S(vec2 p) {
  return vec2(triS(p.x) + triS(p.y), triS(p.y + triS(p.x)));
}

float fbmAuroraS(vec2 p, float spd, float t) {
  float z = 1.8;
  float z2 = 2.5;
  float rz = 0.0;
  p *= mm2S(p.x * 0.06);
  vec2 bp = p;
  for (int i = 0; i < 5; i++) {
    vec2 dg = tri2S(bp * 1.85) * 0.75;
    dg *= mm2S(t * spd);
    p -= dg / z2;
    bp *= 1.3;
    z2 *= 0.45;
    z *= 0.42;
    p *= 1.21 + (rz - 1.0) * 0.02;
    rz += triS(p.x + triS(p.y)) * z;
    p *= sin(t * 0.05) * cos(t * 0.01);
  }
  return clamp(1.0 / pow(rz * 20.0, 1.3), 0.0, 1.0);
}

vec3 auroraS(vec3 rd, vec2 fragCoord, float t) {
  vec3 col = vec3(0.0);
  vec3 avg = vec3(0.0);
  float iterTarget = clamp(26.0 + u_detail * 5.0 + u_layers * 2.0, 26.0, 46.0);
  for (int i = 0; i < 46; i++) {
    float fi = float(i);
    float active = step(fi, iterTarget - 0.5);
    float of = 0.006 * randomS(fragCoord + fi) * smoothstep(0.0, 15.0, fi);
    float pt = (0.8 + pow(fi, 1.4) * 0.002) / (rd.y * 2.0 + 0.4);
    pt -= of;
    vec3 bpos = 5.5 + pt * rd;
    vec2 pp = bpos.zx;
    float rzt = fbmAuroraS(pp, 0.06 + u_sunveilAurora * 0.03, t);
    vec3 col2 = (sin(1.0 - vec3(2.15, -0.5, 1.2) + fi * 0.043) * 0.5 + 0.5) * rzt;
    avg = mix(avg, col2, 0.5);
    col += active * avg * exp2(-fi * 0.065 - 2.5) * smoothstep(0.0, 5.0, fi);
  }
  col *= clamp(rd.y * 15.0 + 0.4, 0.0, 1.0);
  return smoothstep(vec3(0.0), vec3(1.1), pow(col, vec3(1.0)) * 1.5);
}

vec3 starsS(vec2 p) {
  float r = fbmLS(p * 20.0);
  float isStar = step(0.707 - u_sunveilStars * 0.08, r);
  return vec3(r) * isStar;
}

vec3 fxSkylume(vec2 uv, vec2 p, float t) {
  vec3 color = mix(vec3(0.606, 0.126, 0.095), vec3(0.007, 0.011, 0.035), uv.y);
  vec2 pNdc = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / u_resolution.y;
  vec3 rd = normalize(vec3(pNdc.xy, 1.064));
  vec3 stars = starsS(rd.xz / max(rd.y, 0.1));
  vec3 aurora = auroraS(rd, gl_FragCoord.xy, t) * (0.58 + u_sunveilAurora * 0.36);
  float auroraLuma = dot(aurora, vec3(0.2126, 0.7152, 0.0722));
  color += stars * (0.7 + u_sunveilStars * 0.3);
  color += aurora;
  vec2 sunPos = vec2(0.5, 0.25);
  float dist = distance(uv, sunPos);
  float core = smoothstep(0.04, 0.0, dist);
  float glow1 = smoothstep(0.25, 0.05, dist);
  float glow2 = smoothstep(0.5, 0.15, dist);
  float sunGate = 1.0 - clamp(auroraLuma * 0.85, 0.0, 0.62);
  vec3 sunColor = vec3(1.0, 0.8, 0.2);
  vec3 glowColor = vec3(1.0, 0.5, 0.1);
  color += sunColor * core * 1.45 * u_sunveilSun * sunGate;
  color += glowColor * glow1 * 0.55 * u_sunveilSun * sunGate;
  color += glowColor * glow2 * 0.2 * u_sunveilSun * sunGate;
  color += sunColor * core * 0.08 * sin(t * 3.0) * sunGate;
  float horizonDepth = smoothstep(-0.55, 0.42, p.y);
  vec3 skyLift = mix(vec3(0.0), vec3(0.03, 0.04, 0.07), 1.0 - horizonDepth);
  color += skyLift;
  color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
  color = smoothstep(vec3(0.0), vec3(1.0), color);
  return clamp(color, 0.0, 1.0);
}

vec3 fxSpectra(vec2 p, float t) {
  vec2 q = p * (0.7 + scaleCtrl() * 1.35) * (0.45 + u_spectraBands * 1.65);
  vec3 col = vec3(0.0);
  float sgn = 1.0;
  float target = clamp((4.0 + u_layers * 0.7 + u_detail * 0.35) * (0.55 + u_spectraBands * 1.05), 4.0, 8.0);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float active = step(fi, target - 0.5);
    float d = min(abs(abs(q.x) - 1.0), abs(abs(q.y) - 1.0));
    float a = atan(q.y, q.x) + 3.14159265359;
    vec3 c = 0.5 + 0.5 * cos(a + sin(fi) * t * vec3(0.0, 4.0, 2.0) + fi * 2.0);
    col += active * c / (20.0 * d + 1.0);
    q += vec2(0.2 + cos(t + 3.0 * fi * fi + u_spectraShift), 0.0) * (0.8 + u_flowWarp * 0.6);
    q = rot(fi + 0.2 * (sgn * t + 0.4 * sin(t)) * (0.35 + u_spectraSpin * 1.8)) * q;
    sgn *= -1.0;
  }
  col *= 0.4 + u_spectraGlow * 1.25;
  return clamp(col, 0.0, 1.0);
}

vec3 fxBoxray(vec2 p, float t) {
  vec2 q = p * (1.0 + u_radius * 1.4) * (0.5 + u_boxrayTiles * 1.4);
  float angle = t * (0.35 + u_speed * 0.3) * (0.3 + u_boxraySpin * 1.9);
  q = rot(angle) * q;
  float tiles = 1.0 + floor((1.0 + u_layers * 0.35) * (0.5 + u_boxrayTiles * 1.6));
  q *= tiles;
  vec2 cell = fract(q) - 0.5;
  float bevel = (0.16 + (1.0 - u_thickness) * 0.12) * (0.35 + u_boxrayBevel * 1.35);
  float edge = max(abs(cell.x), abs(cell.y));
  float face = smoothstep(0.5 + bevel, 0.38 - bevel, edge);
  float border = smoothstep(0.52, 0.48, edge) - smoothstep(0.48, 0.44, edge);
  float shine = pow(clamp(1.0 - length(cell) * (1.8 + u_detail * 0.25), 0.0, 1.0), 2.0 + u_detail * 1.6) * (0.4 + u_boxrayShine * 1.6);
  float line = 0.5 + 0.5 * sin((cell.x + cell.y) * (8.0 + u_density * 0.2) + t * (0.6 + u_speed));
  vec3 base = mix(vec3(0.18, 0.42, 0.96), u_primary, 0.36 + u_hueShift * 0.0015);
  vec3 col = base * face * (0.7 + line * 0.45) + vec3(1.0) * (border * (0.45 + u_flowGlow * 0.4) + shine * 0.35);
  return clamp(col, 0.0, 1.0);
}

vec3 fxVertex(vec2 uv, vec2 p, float t) {
  vec2 res = u_resolution.xy;
  float vertexCount = (900.0 + u_density * 70.0 + u_layers * 180.0 + u_detail * 120.0) * (0.55 + u_vertexAmount * 1.4);
  float down = floor(sqrt(vertexCount));
  float across = floor(vertexCount / max(down, 1.0));
  vec3 outCol = vec3(0.0);
  float hit = 0.0;
  float sampleTarget = clamp(96.0 + u_detail * 26.0 + u_layers * 18.0, 96.0, 220.0);
  for (int i = 0; i < 220; i++) {
    if (float(i) > sampleTarget) break;
    float fi = float(i);
    float id = fi * (vertexCount / max(sampleTarget, 1.0));
    float x = modCompat(id, max(across, 1.0));
    float y = floor(id / max(across, 1.0));
    float u = x / max(across - 1.0, 1.0);
    float v = y / max(down - 1.0, 1.0);
    float xoff = sin(t * (0.9 + u_speed * 0.7) + y * (0.2 + u_detail * 0.03)) * (0.08 + u_flowWarp * 0.1) * (0.35 + u_vertexJitter * 1.8);
    float yoff = sin(t * (1.1 + u_speed * 0.8) + x * (0.3 + u_detail * 0.04)) * (0.14 + u_flowWarp * 0.18) * (0.35 + u_vertexJitter * 1.8);
    vec2 xy = vec2(u * 2.0 - 1.0 + xoff, v * 2.0 - 1.0 + yoff) * 1.3;
    vec2 center = (xy * 0.5 + 0.5) * res;
    float soff = sin(t * (1.2 + u_speed * 0.6) + x * y * (0.02 + u_layers * 0.005)) * (4.0 + u_detail * 1.8);
    float pointSize = (9.0 + (0.22 + u_radius * 0.95) * 32.0 + soff) * (20.0 / max(across, 1.0)) * (res.x / 600.0) * (0.35 + u_vertexSize * 1.8);
    float dist = max(abs(gl_FragCoord.x - center.x), abs(gl_FragCoord.y - center.y));
    float m = smoothstep(pointSize * 0.65, pointSize * 0.04, dist);
    float hue = u * 0.1 + sin(t * 1.3 + v * 20.0) * 0.05 + u_hueShift * 0.001;
    vec3 rgb = vec3(
      0.5 + 0.5 * sin(TAU * (hue + 0.0)),
      0.5 + 0.5 * sin(TAU * (hue + 0.3333333)),
      0.5 + 0.5 * sin(TAU * (hue + 0.6666667))
    );
    outCol += rgb * m * (0.45 + u_vertexIntensity * 1.35);
    hit += m;
  }
  vec3 col = outCol / max(hit, 1.0);
  col = pow(max(col, vec3(0.0)), vec3(0.9 + (1.0 - u_thickness) * 0.7));
  return clamp(col, 0.0, 1.0);
}

vec3 fxHelix(vec2 p, float t) {
  vec3 ro = vec3(
    2.5 * sin(t * 0.2 * (0.45 + u_helixMotion * 1.5)),
    0.8 * sin(t * 0.4 * (0.5 + u_helixMotion * 1.4)),
    2.5 * cos(t * 0.2 * (0.45 + u_helixMotion * 1.5))
  ) * (0.6 + u_helixWidth * 0.85);
  vec3 ta = vec3(0.0);
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(vec3(0.0, 1.0, 0.0), ww));
  vec3 vv = cross(ww, uu);
  vec3 rd = normalize(p.x * uu + p.y * vv + 1.8 * ww);
  float tmax = 12.0;
  float q = 0.55 + 0.45 * clamp(u_quality, 0.0, 1.0);
  float stepLen = tmax / ((34.0 + (52.0 + u_detail * 10.0) * q) * (0.55 + u_helixSpiral * 1.2));
  vec3 sum = vec3(0.0);
  float alpha = 0.0;
  float travel = 0.0;
  for (int k = 0; k < 96; k++) {
    if (alpha > 0.995 || travel > tmax) break;
    vec3 pp = ro + rd * travel;
    vec3 q = pp;
    q += 0.35 * sin(q.yzx * 1.7 + t * 1.1);
    q += 0.15 * sin(q.yzx * 4.0 - t * 1.7);
    float ang = atan(q.z, q.x);
    float rad = length(q.xz);
    float helix = abs(rad - (1.4 + 0.35 * sin((5.0 + u_helixSpiral * 4.0) * ang + t * 1.4) + 0.25 * sin((9.0 + u_helixSpiral * 5.0) * ang - t * 0.8)));
    float wave = 0.35 + 0.35 * sin(q.y * 1.6 - t * 1.5) + 0.15 * cos(rad * 3.0 + t * 0.7);
    float dens = exp(-6.0 * helix) * exp(-0.9 * abs(q.y - wave));
    float fil = sin(q.x * 3.5 + sin(q.y * 2.0 + t)) * sin(q.z * 3.0 - t * 1.2);
    dens *= clamp(0.6 + 0.6 * fil, 0.0, 1.0);
    dens *= smoothstep(0.1, 3.5, rad) * 1.2;
    float hue = 4.0 + ang * 0.5 + rad * 0.3 + t * 0.2 + u_hueShift * 0.002;
    vec3 base = 0.55 + 0.45 * cos(vec3(0.0, 2.1, 4.2) + hue);
    vec3 col = base * dens;
    float a = clamp(dens * 0.06, 0.0, 1.0);
    sum += (1.0 - alpha) * col;
    alpha += (1.0 - alpha) * a;
    travel += stepLen * mix(1.5, 0.6, clamp(dens * 1.2, 0.0, 1.0));
  }
  vec3 c = 1.0 - exp(-sum * (1.4 + u_helixGlow * 1.8));
  return pow(c, vec3(0.4545));
}

vec3 fxOrbital(vec2 p, float t) {
  vec4 O = vec4(0.0);
  float z = 0.0;
  float q = 0.5 + 0.5 * clamp(u_quality, 0.0, 1.0);
  float iterTarget = clamp((52.0 + u_detail * 10.0 + u_layers * 4.0) * q * (0.45 + u_orbitalBands * 1.35), 34.0, 100.0);
  for (int i = 0; i < 100; i++) {
    float active = step(float(i), iterTarget - 0.5);
    if (active < 0.5) break;
    vec3 ray = normalize(vec3(p, 1.0));
    vec3 pp = z * ray;
    vec3 a = pp;
    pp.z += 7.0;
    float s = length(pp);
    float d = 1.0;
    for (int j = 0; j < 9; j++) {
      float fj = float(j + 1);
      a += sin(a * fj - t).yzx / fj;
      d = fj;
    }
    float sb = s - 4.0;
    float dm = length(vec4(sin(s + s - t / 0.1 + a * sin(a.yzx / (3.0 + u_orbitalWarp * 2.2) + t * (0.55 + u_orbitalWarp * 1.1))) + 0.9, min(sb, -sb / 0.1) * 0.4)) * 0.1;
    z += dm;
    O += active * vec4(0.2 / max(dm, 1e-4), 9.0, 2.0, 1.0) / max(dm, 1e-4);
  }
  vec4 x = O / (8000.0 + u_density * 110.0);
  vec3 col = tanhCompat3(x.rgb) * (0.45 + u_orbitalGlow * 1.35);
  return mix(col, u_primary * col, clamp(u_orbitalBlend, 0.0, 1.0));
}

vec3 fxMonopolar(vec2 p, float t) {
  float a = atan(p.y, abs(p.x));
  float l = length(p);
  vec2 uvP = vec2(a, l);
  float n = fbm(uvP * 2.0 * (0.45 + u_monopolarNoise * 1.5) - t * 0.1);
  vec2 uvAbs = abs(p);
  float d = length(uvAbs + vec2(noise2Vec(vec2(uvAbs.x * (2.4 + u_monopolarNoise * 3.2) - t * 0.5, uvAbs.y * (1.2 + u_monopolarNoise * 2.2) - t * 0.5)))) - 0.3;
  n = n * smoothstep(0.0, 0.3, l) * 1.5;
  d += n;
  d = smoothstep(0.0, (0.15 + (1.0 - u_thickness) * 0.06) * (0.35 + u_monopolarEdge * 1.6), d);
  vec3 mono = vec3(d);
  vec3 glow = 1.0 - exp(-((0.5 + 0.5 * sin(vec3(3.0, 2.0, 1.0) + d * 10.0 + t)) * pow(0.1 / max(d, 1e-4), 2.0) * (0.45 + u_monopolarGlow * 1.5)));
  return clamp(mix(mono, glow, clamp(u_monopolarMix, 0.0, 1.0)), 0.0, 1.0);
}

vec3 fxFragments(vec2 p, float t) {
  vec4 O = vec4(0.0);
  float z = 0.0;
  float q = 0.55 + 0.45 * clamp(u_quality, 0.0, 1.0);
  float iterTarget = clamp((16.0 + u_detail * 4.0 + u_layers * 2.0) * q, 12.0, 30.0);

  for (int ii = 0; ii < 30; ii++) {
    float fi = float(ii);
    float active = step(fi, iterTarget - 0.5);
    vec3 dir = normalize(vec3(p * 1.6, 1.0));
    vec3 pp = z * dir;
    pp.z -= t * (0.5 + u_speed * 0.9);
    float foldTarget = clamp(3.0 + u_layers * 0.6 + u_detail * 0.2, 3.0, 6.0);
    for (int k = 0; k < 6; k++) {
      float fk = float(k) + 1.0;
      float foldActive = step(float(k), foldTarget - 0.5);
      pp += foldActive * sin(roundCompat3(pp.yzx * 6.0) / (3.0 + u_flowWarp * 1.6) * fk) / fk;
    }
    float d = 0.003 + abs(length(pp.xy) - (1.4 + u_radius * 2.2) + dot(cos(pp), sin(pp).yzx)) / (6.0 + u_density * 0.06 + u_flowWarp * 2.0);
    z += d;
    O += active * (1.0 + sin(fi * 0.3 + z + t + vec4(6.0, 1.0, 2.0, 0.0))) / max(d, 1e-4);
  }

  vec3 col = tanhCompat3(O.rgb / (1080.0 + u_density * 15.0));
  vec3 tint = mix(hueColor(rgbHue(u_primary) + 0.06), u_primary, 0.55);
  float r = length(p);
  float centerDamp = smoothstep(0.0, 0.28, r);
  col *= mix(0.76, 1.0, centerDamp);
  float edgeFill = smoothstep(0.18, 0.92, r) * (1.0 - smoothstep(0.92, 1.35, r));
  col += tint * edgeFill * (0.08 + 0.12 * u_flowGlow) * (0.82 + 0.18 * fbm(p * 2.4 + t * 0.08));
  col *= tint * (0.88 + u_flowGlow * 0.34);
  col = col / (1.0 + col * (0.35 + u_flowGlow * 0.25));
  col = pow(clamp(col, 0.0, 1.0), vec3(0.94));
  return clamp(col, 0.0, 1.0);
}

vec3 fxArcloop(vec2 uv, vec2 p, float t) {
  float time = 4.0 * t * (0.45 + u_speed * 0.9);
  float xClamp = clamp(uv.x, 0.0001, 0.9999);
  float acx = acos(1.0 - 2.0 * xClamp) / 3.14159265359;
  float angle = mix(3.14159265359, TAU, xClamp + sin(t * 0.2) * 0.02);
  float circx = 0.5 + 0.5 * cos(angle);
  float circy = 0.5 + 0.5 * sin(angle);
  float sweep = modCompat(acx * (6.0 + u_rippleFreq * 14.0) + time, 1.0);
  float sweepSignal = sweep * 2.0;
  float bandDist = abs(fract(sweepSignal) - 0.5);
  float bandAA = aaWidth(sweepSignal, 1.8 + u_rippleFreq * 1.1);
  float bands = 1.0 - smoothstep(0.1 + bandAA, 0.28 + bandAA * 1.8, bandDist);

  float radial = distance(uv, vec2(circx, circy));
  float ringTarget = 0.08 + u_radius * 0.22;
  float ringAA = aaWidth(radial, 2.6 + u_detail * 1.2);
  float ring = 1.0 - smoothstep(ringAA, ringAA * (2.5 + u_rippleFalloff * 0.9), abs(radial - ringTarget));

  float weave = 0.5 + 0.5 * sin((uv.y * (12.0 + u_density * 0.35) + time * (1.1 + u_ripplePhase * 1.2)) * (0.5 + u_layers * 0.08));
  float sweep2 = modCompat((1.0 - acx) * (4.0 + u_rippleFreq * 12.0) - time * 0.7 + u_ripplePhase, 1.0);
  float sweep2Signal = sweep2 * 2.0;
  float bandDist2 = abs(fract(sweep2Signal) - 0.5);
  float bandAA2 = aaWidth(sweep2Signal, 1.8 + u_rippleFreq * 1.1);
  float bands2 = 1.0 - smoothstep(0.1 + bandAA2, 0.3 + bandAA2 * 1.9, bandDist2);

  float finalx = clamp((bands * 0.62 + ring * 0.82) * (0.55 + weave * 0.62) + bands2 * 0.38, 0.0, 1.0);
  vec3 base = vec3(finalx);
  vec3 col = mix(base, hueColor(rgbHue(u_primary) + finalx * 0.25 + u_hueShift * 0.003), 0.52 + u_rippleChroma * 0.35);
  return clamp(col, 0.0, 1.0);
}

vec3 fxPulsebleed(vec2 uv, vec2 p, float t) {
  vec3 finalCol = vec3(0.0);
  float count = clamp(4.0 + u_layers * 0.8 + u_detail * 0.3, 4.0, 8.0);
  for (int i = 1; i < 8; i++) {
    float fi = float(i);
    float active = step(fi, count + 0.5);
    float tt = t * fi * (0.28 + u_speed * 0.55);
    float cx = abs(modCompat(tt * (0.5 + u_density * 0.04), 2.0) - 1.0);
    float cy = 0.5 + 0.5 * sin(tt * (0.8 + u_flowWarp * 0.5) + fi);
    vec2 center = vec2(cx, cy);
    float dist = distance(uv, center);
    float r1 = 0.08 + u_radius * 0.22;
    float r2 = r1 * (1.4 + u_sunveilSun * 0.75);
    float in1 = smoothstep(r1, 0.0, dist);
    float in2 = smoothstep(r2, 0.0, dist) * 0.6;
    float pulse1 = 0.5 + 0.5 * sin(t * (0.72 + u_sunveilAurora * 0.68) + fi * 0.7);
    float pulse2 = 0.5 + 0.5 * sin(t * (0.96 + u_sunveilStars * 0.74) + fi * 1.1 + 1.3);
    vec3 cA = hueColor(rgbHue(u_primary) + fi * 0.11 + pulse1 * 0.08);
    vec3 cB = hueColor(rgbHue(u_primary) - fi * 0.07 + pulse2 * 0.1);
    finalCol += active * (cA * pow(in1 * pulse1, 0.75) + cB * pow(in2 * pulse2, 0.75));
  }
  finalCol = tanhCompat3(finalCol * (1.1 + u_sunveilAurora * 0.8));
  return clamp(finalCol, 0.0, 1.0);
}

vec3 fxSwirlstack(vec2 p, float t) {
  vec3 col = vec3(0.0);
  vec2 uv = p * (0.85 + u_radius * 1.35);
  float layerTarget = clamp(18.0 + u_layers * 5.0 + u_detail * 1.5, 16.0, 36.0);
  for (int i = 0; i < 36; i++) {
    float fi = float(i);
    float active = step(fi, layerTarget - 0.5);
    float z = fi * (0.08 + u_thickness * 0.03);
    vec2 q = uv;
    q.y += sin(q.x * (1.8 + u_flowWarp * 1.2) + t * (0.7 + u_speed * 0.9) + z) * 0.22;
    q.x += cos(q.y * (1.5 + u_flowWarp * 1.0) - t * (0.6 + u_speed * 0.8) - z) * 0.14;
    q += sin(t + q.yx * (3.2 + u_detail * 0.4) + z) * 0.06;
    float shell = exp(-abs(length(q) - (0.58 + 0.22 * sin(z * 1.8 + t * 0.4))) * (8.0 + u_density * 0.25));
    float wave = 0.5 + 0.5 * cos((q.x + q.y) * (10.0 + u_density * 0.1) + z * 3.0 + t);
    float a = shell * (0.2 + wave * 0.8) * (0.04 + u_flowGlow * 0.06);
    vec3 tint = 0.5 + 0.5 * cos(vec3(0.0, 2.0, 4.0) + z * 1.7 + t * 0.35);
    col += active * tint * a;
  }
  col = tanhCompat3(col * (2.0 + u_flowGlow * 2.0));
  col = mix(col, u_primary * col, 0.22 + u_flowWarp * 0.2);
  return clamp(col, 0.0, 1.0);
}

vec3 fxWaveblend(vec2 p, float t) {
  vec2 uv = p * (1.2 + u_radius * 1.4);
  float time = t * 0.5 * (0.55 + u_speed * 1.1);
  float pattern1 = sin(uv.x * (2.0 + u_plasmaFreq * 3.0) + time * (1.0 + u_plasmaPulse * 0.9));
  float pattern2 = sin(uv.y * (0.5 + u_plasmaFreq * 2.0) + time * (0.7 + u_plasmaPulse * 0.6));
  float pattern3 = sin(length(uv) * (18.0 + u_density * 0.3) + time * (1.2 + u_plasmaSwirl * 1.2));
  float combined = pattern1 + pattern2 + pattern3 + u_plasmaBias;

  float energy = 0.5 + 0.5 * sin(1.3 * combined + 5.0 * time);
  float turbulence = 0.5 + 0.5 * sin((pattern1 - pattern2) * 1.8 + pattern3 * 0.7);
  float blend = clamp(energy * (0.72 + turbulence * 0.28), 0.1, 0.9);
  vec3 main = mix(vec3(0.02, 0.33, 0.42), u_bg, 0.24);
  vec3 secondary = mix(vec3(0.76, 0.9, 0.82), hueColor(rgbHue(u_primary) + 0.12) * 0.96, 0.54);
  vec3 color = mix(main, secondary, blend);
  float pulseDrive = abs(u_plasmaBias) * 0.45 + u_plasmaPulse * 0.3;
  float r = length(p);
  float centerDamp = smoothstep(0.0, 0.28, r);
  float edgeLift = smoothstep(0.2, 0.92, r) * (1.0 - smoothstep(0.92, 1.35, r));
  color *= mix(0.8, 1.0, centerDamp);
  color += secondary * edgeLift * (0.05 + u_plasmaSwirl * 0.05);
  color *= 0.88 + 0.26 * energy;
  color = 1.0 - exp(-color * (0.98 + pulseDrive * 0.65));
  color = color / (1.0 + color * (0.6 + pulseDrive * 0.35));
  color = pow(clamp(color, 0.0, 1.0), vec3(0.92 + (1.0 - u_thickness) * 0.2));
  return clamp(color, 0.0, 1.0);
}

vec3 fxBleedfield(vec2 p, float t) {
  vec3 ro = vec3(1.5, 1.0, 2.0);
  vec3 target = vec3(0.0, 0.0, 0.0);
  vec3 fw = normalize(target - ro);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(rt * p.x + up * p.y + fw * 0.7);

  vec3 color = vec3(0.0);
  float trans = 1.0;
  float q = 0.5 + 0.5 * clamp(u_quality, 0.0, 1.0);
  float stepTarget = clamp((10.0 + u_detail * 2.0 + u_layers * 1.5) * q, 8.0, 18.0);
  float bleedTarget = clamp(3.0 + u_layers * 0.9 + u_orbitalBands * 1.6, 3.0, 8.0);

  for (int si = 0; si < 18; si++) {
    float fs = float(si);
    float activeStep = step(fs, stepTarget - 0.5);
    vec3 pos = ro + rd * (fs * 0.42);
    float density = 0.0;
    vec3 tint = vec3(0.0);
    float weight = 0.0;

    for (int bi = 0; bi < 8; bi++) {
      float fb = float(bi);
      float activeBleed = step(fb, bleedTarget - 0.5);
      float seed = fb * 17.13;
      vec3 center = vec3(
        sin(seed * 1.1) * (1.8 + u_orbitalWarp * 1.2),
        sin(seed * 1.3 + t * 0.6) * (0.8 + u_orbitalWarp * 0.7),
        cos(seed * 1.2) * (1.6 + u_orbitalWarp * 1.1) + t * 0.22
      );
      float size = 0.45 + 0.25 * sin(t * (0.6 + u_speed * 0.6) + seed) + u_orbitalBands * 0.32;
      vec3 lp = pos - center;
      float n = (noise2XY(lp.x * 2.2 + seed, lp.y * 2.2 - lp.z * 1.7 + t * 0.3) - 0.5) * (0.45 + u_orbitalWarp * 0.45);
      float d = length(lp) - size + n;
      float den = smoothstep(0.35, -0.55, d) * activeBleed;
      vec3 bleedCol = hueColor(rgbHue(u_primary) + fb * 0.16 + n * 0.1);
      density += den;
      tint += bleedCol * den;
      weight += den;
    }

    density = clamp(density * 0.32, 0.0, 1.0);
    vec3 localCol = weight > 1e-4 ? (tint / weight) : u_primary;
    float depthFade = exp(-fs * (0.08 + u_orbitalBands * 0.02));
    vec3 lit = localCol * density * (0.55 + u_orbitalGlow * 0.95) * mix(0.78, 1.25, depthFade);
    color += activeStep * lit * trans * 0.45;
    trans *= (1.0 - density * 0.4);
    if (trans < 0.01) break;
  }

  color = tanhCompat3(color * (1.25 + u_orbitalGlow * 1.25));
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, 1.03 + u_orbitalBands * 0.07);
  color = pow(clamp(color, 0.0, 1.0), vec3(0.88));
  color *= 0.92 + 0.22 * smoothstep(0.0, 0.9, 1.0 - trans);
  color = mix(color, u_primary * color, clamp(u_orbitalBlend, 0.0, 1.0) * 0.6);
  return clamp(color, 0.0, 1.0);
}

float gyroidField(vec3 s, float scale, float tt) {
  vec3 q = s * scale;
  return dot(sin(q + vec3(0.0, 0.0, tt)), cos(q.zxy + tt)) / max(scale, 1e-3);
}

vec3 fbmVec3(vec3 p, float offset) {
  return vec3(
    noise2Vec(p.xy),
    noise2Vec(p.yz + vec2(offset, offset * 0.3)),
    noise2Vec(p.zx + vec2(offset * 4.9, offset * 1.7))
  );
}

vec3 fxGyroid(vec2 p, float t) {
  float gyScale = 0.8 + u_flowWarp * 9.2;
  float tt = t * (0.5 + u_speed * 0.9);
  vec3 rd = normalize(vec3(p, 1.0));
  vec3 sp = rd * (1.05 + u_radius * 0.95);
  float gy = gyroidField(sp, gyScale, tt);
  float n = noise2Vec(rd.xy * 2.0 + vec2(tt * 0.35, -tt * 0.27));
  vec3 grad = vec3(
    gyroidField(sp + vec3(0.02, 0.0, 0.0), gyScale, tt) - gy,
    gyroidField(sp + vec3(0.0, 0.02, 0.0), gyScale, tt) - gy,
    gyroidField(sp + vec3(0.0, 0.0, 0.02), gyScale, tt) - gy
  );
  vec3 nor = normalize(grad + vec3(1e-4));
  float glo = pow(max(1.0 - max(dot(-nor, rd), 0.0), 0.0), 1.2);
  float phase = u_flowGlow * 3.2 + u_hueShift * 0.003;
  float palT = length(sp) * (0.7 + u_density * 0.015);
  vec3 col = vec3(0.5) + vec3(0.5) * cos(TAU * (vec3(0.5, 0.0, 1.0) * palT + vec3(phase)));
  col += gy * n * 0.1;
  col += glo * 0.3;
  col = pow(clamp(col, 0.0, 1.0), vec3(2.0));
  return clamp(col, 0.0, 1.0);
}

vec3 fxFluxion(vec2 p, float t) {
  vec3 rd = normalize(vec3(p, 1.0));
  float scale = 0.08 + u_plasmaFreq * 0.9;
  float offset = clamp((u_plasmaBias + 1.0) * 0.03, 0.0, 0.06);
  vec3 s = 0.6 * vec3(rd.x - 5.0, rd.y + 2.0, rd.z) - 7.0 * (t * 0.004);
  vec3 q = s * scale + vec3(0.5, 0.0, -t * 0.08 * (0.4 + u_speed * 0.9));
  for (int i = 0; i < 4; i++) {
    q = fbmVec3(q, offset + float(i) * 0.004);
  }
  vec3 n = sin(q) * 0.4 + 0.79;
  n = pow(clamp(n, 0.0, 1.0), vec3(4.0 + u_detail * 1.8));
  float rim = pow(1.0 - max(dot(rd, vec3(0.0, 0.0, 1.0)), 0.0), 2.0) * (0.2 + u_thickness * 0.6);
  vec3 col = n + vec3(rim);
  col = mix(col, col * u_primary, 0.22);
  return clamp(col, 0.0, 1.0);
}

vec3 fxRelief(vec2 p, float t) {
  vec3 rd = normalize(vec3(p, 1.0));
  float scale = 0.4 + u_rampCount * 1.4;
  vec2 baseUV = vec2(rd.x, rd.y);
  vec2 warp = vec2(
    fbm(baseUV * 0.9 + vec2(t * 0.08, -t * 0.06)),
    fbm(baseUV.yx * 0.85 + vec2(-t * 0.07, t * 0.05))
  ) - 0.5;
  baseUV += warp * (0.12 + u_radius * 0.18);
  float n1 = noise2Vec(baseUV * scale + vec2(0.0, t * 0.4));
  float n2 = fbm((vec2(rd.x + rd.z * 0.4, rd.y - rd.z * 0.3) + warp * 0.8) * scale + vec2(0.0, t * 0.1));
  float n = clamp(n1 * 0.55 + n2 * 0.75 - 0.18, 0.0, 1.0);
  vec3 col = vec3(n) * 0.5 + 0.5 + rd * 0.2 + vec3(0.0, 0.0, 1.0);
  col = mix(col, u_primary * col, 0.18 + u_hueShift * 0.0015);
  float mask = smoothstep(1.08, 0.35, length(p) * (0.8 + u_radius * 0.6));
  col *= mask;
  return clamp(col, 0.0, 1.0);
}

vec3 fxLattice(vec2 p, float t) {
  vec2 s = p * (0.8 + u_radius * 1.2);
  vec2 warp = vec2(
    fbm(s * 0.85 + vec2(t * 0.09, -t * 0.08)),
    fbm(s.yx * 0.8 + vec2(-t * 0.07, t * 0.06))
  ) - 0.5;
  s += warp * (0.15 + u_radius * 0.2);
  float size = 18.0 + u_density * 1.4;
  float speed = 0.133 * (0.45 + u_speed);
  float x = fract(s.x * size) * 2.0;
  float y = fract(s.y * size) * 2.0;
  float jitter = (noise2Vec(floor(s * size) * 0.35 + vec2(t * 0.04, -t * 0.03)) - 0.5) * 0.28;
  x += jitter;
  y -= jitter * 0.6;
  y = y * 1.5 + 0.5;
  x = x * 1.5 - 1.0;
  float base = cos(x) * sin(y) - 0.4;
  float n = abs(1.0 - noise2Vec(s * 1.2 + vec2(t * speed, -t * speed * 0.6)) + 0.6);
  float patt = 1.0 - (1.0 - base) / max(n, 1e-3);
  float pattAA = aaWidth(patt, 2.2 + u_detail * 0.8);
  patt = smoothstep(0.6 - pattAA, 0.6 + pattAA, patt);
  vec3 col = vec3(patt - 0.4, patt + 0.5, patt - 0.3);
  col = mix(col, u_primary * col, 0.2 + u_hueShift * 0.001);
  float edge = max(abs(p.x), abs(p.y));
  float boxAA = aaWidth(edge, 1.5);
  float boxMask = 1.0 - smoothstep(0.95 - boxAA, 1.12 + boxAA, edge);
  col *= boxMask;
  return clamp(col, 0.0, 1.0);
}

vec3 fxWavefield(vec2 p, float t) {
  vec2 q = p;
  q *= rot(sin(t * 0.11) * 0.08);
  float waveFreqX = 2.5 + u_flowWarp * 3.8;
  float waveFreqY = 8.0 + u_density * 0.55;
  float drift = t * (0.55 + u_plasmaPulse * 0.75);
  float xOffset = sin(q.y * waveFreqY * (0.55 + u_flowSpread * 0.22) + drift * 2.3) * (0.16 + u_flowWarp * 0.18);
  float n1 = noise2Vec(vec2(q.x * waveFreqX + xOffset + drift * 0.12, q.y * waveFreqY));
  float n2 = noise2Vec(vec2(q.x * waveFreqX * 1.35 - drift * 0.23, q.y * waveFreqY * 0.46 + drift * 0.38));
  float n = n1 + n2 * 0.85;
  float biasNorm = clamp(u_plasmaBias * 0.5 + 0.5, 0.0, 1.0);
  float edgeLo = mix(0.25, -0.08, biasNorm);
  float edgeHi = mix(1.95, 1.15, biasNorm);
  float mask = 1.0 - smoothstep(edgeLo, edgeHi, n);
  vec3 patternColor = mix(u_primary, hueColor(rgbHue(u_primary) + 0.08), 0.32 + u_flowGlow * 0.08);
  vec3 bgShade = hueColor(rgbHue(u_primary) - 0.19) * 0.55;
  vec3 backgroundColor = mix(u_bg, bgShade, 0.22);
  float foam = smoothstep(0.52, 0.88, n1) * (0.2 + u_flowGlow * 0.26) * mask;
  vec3 col = mix(backgroundColor, patternColor, mask);
  col += vec3(0.92, 0.98, 0.9) * foam;
  return clamp(col, 0.0, 1.0);
}

vec3 fxDiamondscope(vec2 p, float t) {
  vec2 q = p;
  float seg = floor(6.0 + clamp(u_layers, 1.0, 10.0) * 2.6);
  float sector = TAU / max(seg, 1.0);
  float angle = atan(q.y, q.x);
  float radius = length(q) + 1e-5;
  angle = modCompat(angle, sector);
  angle = abs(angle - sector * 0.5);
  vec2 k = vec2(cos(angle), sin(angle)) * radius;
  float spin = t * (0.14 + u_polarTwist * 0.36) + sin(t * 0.27) * 0.25;
  k *= rot(spin);
  float scale = 3.0 + u_detail * 1.6 + sin(t * (0.24 + u_speed * 0.24)) * 0.55;
  float d = (abs(k.x) + abs(k.y)) * (0.8 + u_polarCore * 0.6) * scale;
  float layerA = sin(d * 10.0);
  float layerB = sin(d * 20.0 + t * (0.7 + u_polarFlow * 0.8));
  float layerC = sin((k.x - k.y) * 8.0 + t * 0.6);
  float patt = abs(layerA + layerB * 0.7 + layerC * 0.4);
  float ph = rgbHue(u_primary);
  vec3 pal = cosPalette(
    patt * 0.18 + t * 0.07,
    vec3(0.5),
    vec3(0.5),
    vec3(1.0),
    vec3(ph, ph + 0.19, ph + 0.37)
  );
  float glow = exp(-radius * (2.2 - u_flowGlow * 0.8));
  vec3 col = pal * (0.8 + 0.4 * glow) * (1.0 - patt * 0.22);
  col += hueColor(ph + 0.22) * glow * (0.18 + u_flowGlow * 0.32);
  return clamp(col, 0.0, 1.0);
}

vec3 fxStrata(vec2 p, float t) {
  vec2 q = p;
  float shear = (u_spectraSpin - 1.0) * 0.45;
  q.x += q.y * shear + sin(t * 0.22) * 0.08;
  float density = 7.0 + u_spectraBands * 12.0;
  float adv = t * (0.45 + u_spectraShift * 0.55);
  float stripeA = sin(q.x * density + adv);
  float stripeB = sin((q.x * 1.9 + q.y * 0.18) * (density * 0.66) - adv * 0.77);
  float stripeC = sin((q.x + fbm(q * 2.4 + vec2(adv * 0.22, -adv * 0.17)) * 0.35) * density * 0.44 + adv * 0.53);
  float signal = stripeA * 0.55 + stripeB * 0.3 + stripeC * 0.25;
  float ridge = smoothstep(-0.05, 0.65 + u_spectraGlow * 0.08, signal);
  float micro = fbm(vec2(q.x * 1.4, q.y * 3.2) + vec2(adv * 0.1, -adv * 0.06));
  vec3 dark = mix(u_bg, hueColor(rgbHue(u_primary) - 0.12) * 0.5, 0.15 + u_spectraGlow * 0.1);
  vec3 light = mix(u_primary, hueColor(rgbHue(u_primary) + 0.18), 0.35);
  vec3 col = mix(dark, light, ridge);
  col *= 0.88 + 0.22 * micro;
  return clamp(col, 0.0, 1.0);
}

vec3 fxHarmonic(vec2 p, float t) {
  vec2 q = p * rot(t * 0.08);
  float warpAmp = 0.05 + u_flowWarp * 0.06;
  q += vec2(
    sin(q.y * 5.0 + t * 1.4),
    cos(q.x * 4.0 - t * 1.1)
  ) * warpAmp;
  float horizon = -0.08 + sin(t * 0.17) * 0.03;
  float skyMask = smoothstep(horizon - 0.02, horizon + 0.22, q.y);

  vec3 skyTop = mix(vec3(0.33, 0.66, 0.94), hueColor(rgbHue(u_primary) + 0.1) * 0.85, 0.25 + u_sunveilAurora * 0.15);
  vec3 skyWarm = vec3(0.96, 0.78, 0.49);
  vec3 seaDeep = vec3(0.08, 0.3, 0.5);
  vec3 seaBright = mix(u_primary, vec3(0.2, 0.68, 0.74), 0.35);
  vec3 skyCol = mix(skyWarm, skyTop, smoothstep(-0.15, 0.85, q.y + 0.15));
  vec3 seaCol = mix(seaDeep, seaBright, smoothstep(-0.9, 0.15, -q.y));

  float wave = sin((q.x + fbm(q * 2.6 + vec2(t * 0.2, -t * 0.15)) * 0.22) * (9.0 + u_sunveilStars * 6.0) + t * (1.2 + u_sunveilAurora * 0.9));
  float ripple = sin(q.x * 23.0 - t * 2.4 + q.y * 6.0) * 0.5 + 0.5;
  float foam = smoothstep(0.55, 1.0, wave * 0.5 + 0.5) * (0.12 + u_sunveilSun * 0.2);
  float sun = exp(-length(vec2(q.x * 1.1, q.y - 0.35 + sin(t * 0.2) * 0.02)) * (8.5 - u_sunveilSun * 2.0));
  vec3 psyche = cosPalette(
    q.x * 0.5 + q.y * 0.35 + t * 0.12,
    vec3(0.5),
    vec3(0.5),
    vec3(1.0),
    vec3(0.18, 0.23, 0.35) + vec3(rgbHue(u_primary))
  );

  vec3 col = mix(seaCol, skyCol, skyMask);
  col += psyche * (0.05 + u_sunveilAurora * 0.1) * (1.0 - smoothstep(-0.3, 0.5, abs(q.y - horizon)));
  col += vec3(1.0, 0.84, 0.55) * sun * (0.65 + u_sunveilSun * 0.5);
  col += vec3(0.92, 0.96, 1.0) * foam * (1.0 - skyMask);
  col += vec3(ripple) * 0.06 * (1.0 - skyMask);
  return clamp(col, 0.0, 1.0);
}

vec3 chromaticDisc(vec2 p, vec2 center, float radius, vec3 baseColor, float chroma, float edge) {
  float dist = length(p - center);
  float offset = chroma * 0.018;
  float r = 1.0 - smoothstep(radius - edge, radius + edge, dist - offset);
  float g = 1.0 - smoothstep(radius - edge, radius + edge, dist);
  float b = 1.0 - smoothstep(radius - edge, radius + edge, dist + offset);
  return vec3(r, g, b) * baseColor;
}

vec3 fxIntersect(vec2 p, float t) {
  float orbCount = clamp(floor(2.0 + u_orbitalBands * 2.4), 2.0, 6.0);
  float baseRadius = 0.16 + u_orbitalGlow * 0.06;
  float travel = 0.18 + u_orbitalWarp * 0.22;
  float speed = 0.28 + u_speed * 0.34;
  vec3 bg = u_bg;

  vec3 additive = vec3(0.0);
  float coverage = 0.0;
  float baseHue = rgbHue(u_primary);
  float edge = 0.012 + (2.4 - clamp(u_orbitalGlow, 0.2, 2.2)) * 0.004;

  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float active = step(fi, orbCount - 0.5);
    float seed = fi * 13.1;
    float rx = hash21(vec2(seed, 1.7));
    float ry = hash21(vec2(seed, 4.2));
    vec2 center = vec2(
      sin(t * speed * (0.82 + rx * 0.7) + seed) * travel,
      cos(t * speed * (0.73 + ry * 0.8) + seed * 1.3) * (travel * 0.7)
    );
    float radius = baseRadius * (0.82 + rx * 0.55 + 0.18 * sin(t * 0.6 + seed));
    vec3 baseColor = hueColor(baseHue + fi * 0.17);
    vec3 orb = chromaticDisc(p, center, radius, baseColor, 0.55 + u_orbitalBlend * 0.9, edge);
    float mask = 1.0 - smoothstep(radius - edge, radius + edge, length(p - center));
    additive += orb * active;
    coverage += mask * active;
  }

  vec3 sum = clamp(additive, 0.0, 1.0);
  vec3 screen = 1.0 - (1.0 - bg) * (1.0 - sum);
  vec3 multiply = bg * (0.55 + sum * 1.25);
  float overlap = clamp((coverage - 1.0) * 0.7, 0.0, 1.0) * clamp(u_orbitalBlend, 0.0, 1.0);
  vec3 col = mix(screen, multiply, overlap);
  float grain = (noise2Vec(p * 120.0 + vec2(t * 0.3, -t * 0.25)) - 0.5) * 0.025;
  col += vec3(grain);
  return clamp(col, 0.0, 1.0);
}

vec3 toneMapFilmic(vec3 x) {
  x = max(vec3(0.0), x - 0.002);
  return (x * (6.2 * x + 0.5)) / (x * (6.2 * x + 1.7) + 0.06);
}

vec3 applyGlobalGrade(vec3 col, vec2 p, float effectId) {
  float quality = clamp(u_quality, 0.0, 1.0);
  float sat = mix(0.99, 1.03, quality);
  float exposure = mix(0.98, 1.02, quality);
  col = max(col, vec3(0.0)) * exposure;
  float peak = max(max(col.r, col.g), col.b);
  if (peak > 1.0) {
    col /= (1.0 + (peak - 1.0) * 0.22);
  }
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, sat);
  return clamp(col, 0.0, 1.0);
}

vec3 effectColor(vec2 uv) {
  float aspect = max(0.0001, u_resolution.x / u_resolution.y);
  float globalScale = (0.65 + scaleCtrl() * 1.25) / 3.0;
  vec2 p = vec2((uv.x - 0.5) * 2.0, (uv.y - 0.5) * 2.0 / aspect) * globalScale;
  float t = u_time * u_speed * (0.85 + u_density * 0.01);
  float effectId = NOVA_FORCED_EFFECT >= 0.0 ? NOVA_FORCED_EFFECT : u_effect;
  vec2 pSoft = p;
  vec2 pMed = p;
  vec2 pStrong = p;
  float tSoft = t;
  float tMed = t;
  float tStrong = t;
  vec3 col;
  if (effectId < 0.5) col = fxNeonflow(pMed, tMed);
  else if (effectId < 1.5) col = fxPlasma(pStrong, tStrong);
  else if (effectId < 2.5) col = fxGradient(pSoft, tSoft);
  else if (effectId < 3.5) col = fxChladni(pMed, tSoft);
  else if (effectId < 4.5) col = fxCaustic(uv, pMed, tMed);
  else if (effectId < 5.5) col = fxReactor(pStrong, tStrong);
  else if (effectId < 6.5) col = fxInversion(uv, pSoft, tMed);
  else if (effectId < 7.5) col = fxRamp(pMed, tStrong);
  else if (effectId < 8.5) col = fxHaloring(uv, pStrong, tMed);
  else if (effectId < 9.5) col = fxXorfield(pStrong, tStrong);
  else if (effectId < 10.5) col = fxSunveil(uv, pMed, tSoft);
  else if (effectId < 11.5) col = fxPolaris(pStrong, tStrong);
  else if (effectId < 12.5) col = fxFlarecore(pStrong, tStrong);
  else if (effectId < 13.5) col = fxInterference(uv, pMed, tMed);
  else if (effectId < 14.5) col = fxFacet(pSoft, tSoft);
  else if (effectId < 15.5) col = fxRipple(pSoft, tSoft);
  else if (effectId < 16.5) col = fxTrifold(uv, pMed, tMed);
  else if (effectId < 17.5) col = fxPetalgrid(pStrong, tSoft);
  else if (effectId < 18.5) col = fxCellmarch(pStrong, tStrong);
  else if (effectId < 19.5) col = fxPolarloom(pMed, tMed);
  else if (effectId < 20.5) col = fxSkylume(uv, pSoft, tSoft);
  else if (effectId < 21.5) col = fxSpectra(pMed, tMed);
  else if (effectId < 22.5) col = fxBoxray(pSoft, tSoft);
  else if (effectId < 23.5) col = fxVertex(uv, pStrong, tStrong);
  else if (effectId < 24.5) col = fxHelix(pStrong, tStrong);
  else if (effectId < 25.5) col = fxOrbital(pMed, tMed);
  else if (effectId < 26.5) col = fxMonopolar(pMed, tSoft);
  else if (effectId < 27.5) col = fxFragments(pStrong, tStrong);
  else if (effectId < 28.5) col = fxArcloop(uv, pSoft, tSoft);
  else if (effectId < 29.5) col = fxPulsebleed(uv, pMed, tMed);
  else if (effectId < 30.5) col = fxSwirlstack(pStrong, tStrong);
  else if (effectId < 31.5) col = fxWaveblend(pMed, tMed);
  else if (effectId < 32.5) col = fxBleedfield(pStrong, tStrong);
  else if (effectId < 33.5) col = fxGyroid(pMed, tMed);
  else if (effectId < 34.5) col = fxFluxion(pStrong, tStrong);
  else if (effectId < 35.5) col = fxRelief(pSoft, tSoft);
  else if (effectId < 36.5) col = fxLattice(pMed, tMed);
  else if (effectId < 37.5) col = fxWavefield(pMed, tMed);
  else if (effectId < 38.5) col = fxDiamondscope(pStrong, tStrong);
  else if (effectId < 39.5) col = fxStrata(pSoft, tSoft);
  else if (effectId < 40.5) col = fxHarmonic(pMed, tMed);
  else col = fxIntersect(pStrong, tStrong);
  col = applyGlobalGrade(col, p, effectId);
  return clamp(col, 0.0, 1.0);
}

void main() {
  vec3 col = effectColor(v_uv);
  col = clamp((col - 0.5) * u_contrast + 0.5, 0.0, 1.0);
  col = mix(u_bg, col, clamp(u_opacity, 0.0, 1.0));
  float grainStrength = clamp(u_grain, 0.0, 0.2);
  if (grainStrength > 0.0001) {
    vec2 pixel = floor(gl_FragCoord.xy);
    vec2 flicker = vec2(floor(u_time * 24.0), floor(u_time * 19.0));
    float n1 = hash21(pixel + flicker) - 0.5;
    float n2 = hash21(pixel * vec2(1.37, 1.91) + flicker.yx + 17.0) - 0.5;
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float mid = 1.0 - abs(luma * 2.0 - 1.0);
    float amount = pow(grainStrength / 0.2, 1.2) * (0.035 + mid * 0.055);
    vec3 grainVec = vec3(n1, mix(n1, n2, 0.35), n2);
    col = clamp(col + grainVec * amount, 0.0, 1.0);
  }
  gl_FragColor = vec4(col, 1.0);
}
