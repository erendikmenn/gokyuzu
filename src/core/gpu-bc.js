// Block compression on the graphics card, while the game runs (WebGL 2; ?bc=0 turns it off).
//
// The big standalone textures (terrain imagery, the city's facade atlas, the airport pavements, the water depth map) come
// as WebP / JPEG / PNG: small to download, but 4 bytes per texel on the card. A KTX2 copy would be 1 byte per texel and
// three to five times the download (docs/perf/ktx2-inventory.md). So the picture is downloaded as before, uploaded once,
// and a fragment shader writes it as BC7 (colour, also with alpha) or BC5 (two channels): each output pixel (RGBA32UI) is
// one 4x4 block. The blocks go into a pixel buffer and from there into the compressed texture, without passing through
// the page's memory; the uncompressed copy is deleted. A quarter of the memory and of the texture bandwidth, no extra
// download. BC7: mode 6 (one line through colour and alpha, 16 steps) or, where that fits badly, mode 5 (alpha, or one
// other channel, on a line of its own). BC5: 8 steps between two 8-bit ends per channel, for data that changes smoothly.
// Phones and tablets have neither: they get ASTC 4x4 and EAC RG11, of the same size and with the same two ways to fit a
// block. There the uncompressed terrain alone was 171 of a tablet's 470 MB and 144 of a phone's 260, and a page that
// grows too large is ended by the system (docs/perf/windows-ve-mini-2026-12.md).
//
// Direct3D 11 (Windows) keeps pixel buffers in system memory and would wait for the card if they were used at once: a job
// therefore carries a fence, and its blocks are copied when ready() says so (a frame or two later). A second read into the
// same buffer waits for the first one there, so all pictures and levels of a job are drawn into one picture, block after
// block as the buffer wants them, and read with one call (bandsOf). One call per level cost ten waits a terrain tile and
// 1300 for the city's atlas: 1.6 s of the start on an integrated card.
// Nothing here is trusted blindly: a test picture goes through the whole path first (selfTest); a driver that gets it
// wrong, or one without the formats (FAMILIES), leaves encoder.ok false and every caller on
// its uncompressed path.
import { nextFrame } from './slices.js';
import * as THREE from 'three';
import { detectDevice } from './gpu-device.js';
import { switchedOff } from './switches.js';

const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;

/** How often the shaders' loops run (texels of a block, rounds of mode 6 and of mode 5, channels tried on their own). A uniform, not
 *  numbers: Direct3D's compiler writes every loop out whose length it knows, and took 1.4 to 2.1 s a program (now 0.4), three to four
 *  while a game loads. The pictures come out the same (at a tie another card may round the other way). */
const LOOPS = [16, 3, 2, 4];

const HEAD = /* glsl */`#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uA;
#ifdef TWO
uniform sampler2D uB;
#endif
#ifdef LAYER
uniform highp sampler2DArray uL;
uniform int uLayer;
#endif
uniform int uLod;
uniform ivec4 uRect;     // the picture's part to encode, in texels of this level: x, y, width, height
uniform int uLine;       // blocks in a row of the drawing …
uniform int uWide;       // … and of the picture's part
uniform int uFirst;      // where in the drawing (counted in blocks, row by row) the part's first block is
uniform ivec4 uN;        // LOOPS
out uvec4 o;
vec4 P[16];
vec4 toBytes(vec4 c) {
#ifdef SRGB
  c.rgb = mix(1.055 * pow(max(c.rgb, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, c.rgb * 12.92, vec3(lessThanEqual(c.rgb, vec3(0.0031308))));
#endif
  return clamp(c, 0.0, 1.0) * 255.0;
}
void load() {
  int k = int(gl_FragCoord.y) * uLine + int(gl_FragCoord.x) - uFirst;
  ivec2 b = ivec2(k % uWide, k / uWide) * 4;
  for (int i = 0; i < uN.x; i++) {
    ivec2 t = uRect.xy + min(b + ivec2(i & 3, i >> 2), uRect.zw - 1);
#ifdef LAYER
    vec4 c = toBytes(texelFetch(uL, ivec3(t, uLayer), uLod));
#else
    vec4 c = toBytes(texelFetch(uA, t, uLod));
#endif
#ifdef BLUE
    c.rg = c.bb;
#endif
#ifdef TWO
    vec4 d = texelFetch(uB, t, uLod) * 255.0;
    c = PICK;
#endif
    P[i] = c;
  }
}`;

const BC5 = /* glsl */`
uvec2 channel(int k) {
  float hi = 0.0, lo = 255.0;
  for (int i = 0; i < uN.x; i++) { float v = P[i][k]; hi = max(hi, v); lo = min(lo, v); }
  uint a = uint(hi + 0.5), b = uint(lo + 0.5);
  uvec2 w = uvec2(a | (b << 8), 0u);
  if (a > b) for (int i = 0; i < uN.x; i++) {
    int s = clamp(int((float(a) - P[i][k]) * 7.0 / float(a - b) + 0.5), 0, 7);
    uint c = s == 0 ? 0u : s == 7 ? 1u : uint(s + 1);
    int at = 16 + 3 * i;
    if (at < 32) { w.x |= c << at; if (at > 29) w.y |= c >> (32 - at); } else w.y |= c << (at - 32);
  }
  return w;
}
void main() { load(); o = uvec4(channel(0), channel(1)); }`;

const LINE_FIT = /* glsl */`
// the direction the 16 colours spread along (their covariance matrix's main axis), with the channels of m only
void line(vec4 m, out vec4 e0, out vec4 e1) {
  vec4 mean = vec4(0.0), lo = vec4(255.0), hi = vec4(0.0);
  for (int i = 0; i < uN.x; i++) { mean += P[i]; lo = min(lo, P[i]); hi = max(hi, P[i]); }
  mean = mean / 16.0 * m;
  vec4 cx = vec4(0.0), cy = vec4(0.0), cz = vec4(0.0), cw = vec4(0.0);
  for (int i = 0; i < uN.x; i++) { vec4 d = P[i] * m - mean; cx += d * d.x; cy += d * d.y; cz += d * d.z; cw += d * d.w; }
  // start from the widest channel's own row: never at right angles to the main axis
  vec4 var = vec4(cx.x, cy.y, cz.z, cw.w);
  float top = max(max(var.x, var.y), max(var.z, var.w));
  vec4 a = top == var.x ? cx : top == var.y ? cy : top == var.z ? cz : cw;
  if (top < 0.001) { e0 = e1 = mean; return; }
  for (int k = 0; k < uN.y + 2; k++) { a /= max(max(abs(a.x), abs(a.y)), max(abs(a.z), abs(a.w))); a = vec4(dot(cx, a), dot(cy, a), dot(cz, a), dot(cw, a)); }
  a = normalize(a);
  float t0 = 1e9, t1 = -1e9;
  for (int i = 0; i < uN.x; i++) { float t = dot(P[i] * m - mean, a); t0 = min(t0, t); t1 = max(t1, t); }
  e0 = clamp(mean + a * t0, 0.0, 255.0); e1 = clamp(mean + a * t1, 0.0, 255.0);
}
`;

const BC7 = LINE_FIT + /* glsl */`
float gErr;
uvec4 gOut;
float weight4(int i) { return float((i * 64 + 7) / 15); }     // 0 4 9 13 17 21 26 30 34 38 43 47 51 55 60 64
float weight2(int i) { return i == 0 ? 0.0 : i == 1 ? 21.0 : i == 2 ? 43.0 : 64.0; }
// 7 bits per channel and one shared low bit; fully opaque (and fully clear) ends stay exact
uvec4 ends6(vec4 e, bool opaque, bool clear, out uint p) {
  vec4 q0 = clamp(floor(e * 0.5 + 0.5), 0.0, 127.0), q1 = clamp(floor((e - 1.0) * 0.5 + 0.5), 0.0, 127.0);
  vec4 d0 = q0 * 2.0 - e, d1 = q1 * 2.0 + 1.0 - e;
  p = opaque || (!clear && dot(d1, d1) < dot(d0, d0)) ? 1u : 0u;
  return uvec4(p == 1u ? q1 : q0);
}
void mode6() {
  bool opaque = true, clear = true;
  for (int i = 0; i < uN.x; i++) { if (P[i].a < 254.5) opaque = false; if (P[i].a > 0.5) clear = false; }
  vec4 e0, e1;
  line(vec4(1.0), e0, e1);
  for (int pass = 0; pass < uN.y; pass++) {
    uint p0, p1;
    uvec4 q0 = ends6(e0, opaque, clear, p0), q1 = ends6(e1, opaque, clear, p1);
    vec4 v0 = vec4(q0 * 2u + p0), v1 = vec4(q1 * 2u + p1), d = v1 - v0;
    float dd = max(dot(d, d), 0.0001), err = 0.0, aa = 0.0, ab = 0.0, bb = 0.0;
    vec4 x = vec4(0.0), y = vec4(0.0);
    uint lo = 0u, hi = 0u;
    bool turn = false;
    for (int i = 0; i < uN.x; i++) {
      int k = clamp(int(dot(P[i] - v0, d) / dd * 15.0 + 0.5), 0, 15);
      float w = weight4(k);
      vec4 r = floor((v0 * (64.0 - w) + v1 * w + 32.0) / 64.0) - P[i];
      err += dot(r, r);
      w /= 64.0;
      aa += (1.0 - w) * (1.0 - w); ab += w * (1.0 - w); bb += w * w;
      x += P[i] * (1.0 - w); y += P[i] * w;
      if (i == 0) turn = k > 7;       // (the first index has no top bit: the ends change places)
      if (turn) k = 15 - k;
      if (i < 8) lo |= uint(k) << (i * 4); else hi |= uint(k) << ((i - 8) * 4);
    }
    if (err < gErr) {
      gErr = err;
      if (turn) { uvec4 t = q0; q0 = q1; q1 = t; uint s = p0; p0 = p1; p1 = s; }
      gOut = uvec4(64u | (q0.r << 7) | (q1.r << 14) | (q0.g << 21) | (q1.g << 28),
        (q1.g >> 4) | (q0.b << 3) | (q1.b << 10) | (q0.a << 17) | (q1.a << 24) | (p0 << 31),
        p1 | ((lo & 7u) << 1) | (lo & 0xfffffff0u), hi);
    }
    float det = aa * bb - ab * ab;     // least squares: the best ends for these steps
    if (err < 0.5 || abs(det) < 0.0001) break;
    e0 = clamp((x * bb - y * ab) / det, 0.0, 255.0); e1 = clamp((y * aa - x * ab) / det, 0.0, 255.0);
  }
}
uvec3 to7(vec3 e) { return uvec3(clamp(floor(e * 127.0 / 255.0 + 0.5), 0.0, 127.0)); }
vec4 swap(vec4 c, int rot) { return rot == 1 ? c.agbr : rot == 2 ? c.rabg : rot == 3 ? c.rgab : c; }
// one channel (rot 0: alpha; 1, 2, 3: red, green, blue, changing places with alpha) on a line of its own, 4 steps each
void mode5(int rot) {
  for (int i = 0; i < uN.x; i++) P[i] = swap(P[i], rot);
  vec4 e0, e1;
  line(vec4(1.0, 1.0, 1.0, 0.0), e0, e1);
  float a0 = 255.0, a1 = 0.0;
  for (int i = 0; i < uN.x; i++) { a0 = min(a0, P[i].a); a1 = max(a1, P[i].a); }
  for (int pass = 0; pass < uN.z; pass++) {
    uvec3 q0 = to7(e0.rgb), q1 = to7(e1.rgb);
    vec3 v0 = vec3((q0 << 1) | (q0 >> 6)), v1 = vec3((q1 << 1) | (q1 >> 6)), d = v1 - v0;
    float b0 = floor(a0 + 0.5), b1 = floor(a1 + 0.5), dd = max(dot(d, d), 0.0001), da = b1 - b0, err = 0.0;
    vec3 s = vec3(0.0), sa = vec3(0.0), x = vec3(0.0), y = vec3(0.0);
    vec2 za = vec2(0.0);
    uint kc = 0u, ka = 0u;
    for (int i = 0; i < uN.x; i++) {
      int c = clamp(int(dot(P[i].rgb - v0, d) / dd * 3.0 + 0.5), 0, 3), a = abs(da) < 0.5 ? 0 : clamp(int((P[i].a - b0) / da * 3.0 + 0.5), 0, 3);
      float w = weight2(c), wa = weight2(a);
      vec3 r = floor((v0 * (64.0 - w) + v1 * w + 32.0) / 64.0) - P[i].rgb;
      float ra = floor((b0 * (64.0 - wa) + b1 * wa + 32.0) / 64.0) - P[i].a;
      err += dot(r, r) + ra * ra;
      w /= 64.0; wa /= 64.0;
      s += vec3((1.0 - w) * (1.0 - w), w * (1.0 - w), w * w); x += P[i].rgb * (1.0 - w); y += P[i].rgb * w;
      sa += vec3((1.0 - wa) * (1.0 - wa), wa * (1.0 - wa), wa * wa); za += P[i].a * vec2(1.0 - wa, wa);
      kc |= uint(c) << (i * 2); ka |= uint(a) << (i * 2);
    }
    if (err < gErr) {
      gErr = err;
      uint A0 = uint(b0), A1 = uint(b1);
      if ((kc & 2u) != 0u) { uvec3 t = q0; q0 = q1; q1 = t; kc = ~kc; }
      if ((ka & 2u) != 0u) { uint t = A0; A0 = A1; A1 = t; ka = ~ka; }
      kc = (kc & 1u) | ((kc >> 2) << 1); ka = (ka & 1u) | ((ka >> 2) << 1);
      gOut = uvec4(32u | (uint(rot) << 6) | (q0.r << 8) | (q1.r << 15) | (q0.g << 22) | (q1.g << 29),
        (q1.g >> 3) | (q0.b << 4) | (q1.b << 11) | (A0 << 18) | (A1 << 26), (A1 >> 6) | (kc << 2), (kc >> 30) | (ka << 1));
    }
    float det = s.x * s.z - s.y * s.y, dea = sa.x * sa.z - sa.y * sa.y;
    if (abs(det) > 0.0001) { e0.rgb = clamp((x * s.z - y * s.y) / det, 0.0, 255.0); e1.rgb = clamp((y * s.x - x * s.y) / det, 0.0, 255.0); }
    if (abs(dea) > 0.0001) { a0 = clamp((za.x * sa.z - za.y * sa.y) / dea, 0.0, 255.0); a1 = clamp((za.y * sa.x - za.x * sa.y) / dea, 0.0, 255.0); }
  }
  for (int i = 0; i < uN.x; i++) P[i] = swap(P[i], rot);
}
void main() {
  load();
  gErr = 1e12; gOut = uvec4(0u);
  mode6();
  if (gErr > 24.0) {
#ifdef TWO
    for (int r = 0; r < uN.w; r++) mode5(r);
#else
    float lo = 255.0, hi = 0.0;
    for (int i = 0; i < uN.x; i++) { lo = min(lo, P[i].a); hi = max(hi, P[i].a); }
    if (hi - lo > 1.5) mode5(0);
#endif
  }
  o = gOut;
}`;

/** ASTC 4x4, what phones and tablets have instead of BC7 (as many bytes). One line through the colours: 16 steps for an opaque block (three
 *  channels), else 8; where that fits badly, alpha or one other channel on a line of its own, 4 steps each. The ends have 192 (48) levels: 6 (4)
 *  bits and a trit; the weights fill the block from its last bit downwards. */
const ASTC = LINE_FIT + /* glsl */`
float gErr;
uvec4 gOut;
uint cA[4], cB[4];     // the ends as they are written: their bits, and the trit from bit 6 on
// the nearest of the 192 levels (fine) or 48
float level(float f, bool fine, out uint code) {
  int v = int(clamp(f + 0.5, 0.0, 255.0)), d = v > 127 ? 255 - v : v, e, t;
  if (fine) { e = d >> 2; t = min(d & 3, 2); d = e * 4 + t; }
  else { int j = min((d * 3 + 8) >> 4, 23); e = j / 3; t = j - e * 3; d = (22 * t + 65 * e) >> 2; }
  code = uint(e << 1) | (v > 127 ? 1u : 0u) | uint(t << 6);
  return float(v > 127 ? 255 - d : d);
}
void put(inout uvec4 b, inout int at, uint v, int n) {
  int w = at >> 5, k = at & 31;
  b[w] |= v << k;
  if (k + n > 32) b[w + 1] |= v >> (32 - k);
  at += n;
}
uint endAt(int i) { return (i & 1) == 0 ? cA[i >> 1] : cB[i >> 1]; }
// n (up to five) ends from the first on: their bits, and between them the pieces of the 8 bits their trits make together
void five(inout uvec4 b, inout int at, int first, int n, int bits) {
  uint t[5];
  for (int i = 0; i < 5; i++) t[i] = i < n ? endAt(first + i) >> 6 : 0u;
  uint lo = t[2] == 2u ? (t[1] == 2u ? 12u | t[0] : 3u | (t[1] << 4) | (t[0] << 2)) : (t[2] << 4) | (t[1] << 2) | t[0];
  uint all = t[4] == 2u ? (t[3] == 2u ? 28u | (lo & 3u) | ((lo >> 2) << 5) : lo | 96u | (t[3] << 7)) : lo | (t[3] << 5) | (t[4] << 7);
  for (int i = 0; i < n; i++) {
    int w = i == 2 || i == 4 ? 1 : 2;
    put(b, at, endAt(first + i) & 63u, bits);
    put(b, at, all & (w == 1 ? 1u : 3u), w);
    all >>= w;
  }
}
uint back(uint v, int n) { return n == 2 ? ((v & 1u) << 1) | (v >> 1) : n == 3 ? ((v & 1u) << 2) | (v & 2u) | (v >> 2) : ((v & 1u) << 3) | ((v & 2u) << 1) | ((v & 4u) >> 1) | (v >> 3); }
// the end with the larger sum of red, green and blue has to come second
bool turned(vec4 v0, vec4 v1) { return v0.r + v0.g + v0.b > v1.r + v1.g + v1.b; }
void turn(int i) { uint t = cA[i]; cA[i] = cB[i]; cB[i] = t; }

void one(bool opaque) {
  float top = opaque ? 15.0 : 7.0;
  vec4 e0, e1;
  line(vec4(1.0), e0, e1);
  int K[16];
  for (int pass = 0; pass < uN.y; pass++) {
    vec4 v0, v1, x = vec4(0.0), y = vec4(0.0);
    for (int i = 0; i < 4; i++) { v0[i] = level(e0[i], true, cA[i]); v1[i] = level(e1[i], true, cB[i]); }
    vec4 d = v1 - v0;
    float dd = max(dot(d, d), 0.0001), err = 0.0, aa = 0.0, ab = 0.0, bb = 0.0;
    for (int i = 0; i < uN.x; i++) {
      float k = clamp(floor(dot(P[i] - v0, d) / dd * top + 0.5), 0.0, top), w = opaque ? k * 4.0 + floor(k / 4.0) : k * 9.0;
      if (w > 32.0) w += 1.0;
      vec4 r = floor((v0 * (64.0 - w) + v1 * w + 32.0) / 64.0) - P[i];
      err += dot(r, r);
      w /= 64.0;
      aa += (1.0 - w) * (1.0 - w); ab += w * (1.0 - w); bb += w * w;
      x += P[i] * (1.0 - w); y += P[i] * w;
      K[i] = int(k);
    }
    if (err < gErr) {
      gErr = err;
      bool other = turned(v0, v1);
      if (other) for (int i = 0; i < 4; i++) turn(i);
      uvec4 b = uvec4(opaque ? 0x10242u : 0x18053u, 0u, 0u, 0u);   // 4 x 4 weights of 4 (3) bits, one part, ends of three (four) channels
      int at = 17, n = opaque ? 4 : 3;
      five(b, at, 0, 5, 6);
      five(b, at, 5, opaque ? 1 : 3, 6);
      for (int i = 0; i < uN.x; i++) { at = 128 - n * (i + 1); put(b, at, back(uint(other ? int(top) - K[i] : K[i]), n), n); }
      gOut = b;
    }
    float det = aa * bb - ab * ab;     // least squares: the best ends for these steps
    if (err < 0.5 || abs(det) < 0.0001) break;
    e0 = clamp((x * bb - y * ab) / det, 0.0, 255.0); e1 = clamp((y * aa - x * ab) / det, 0.0, 255.0);
  }
}
// channel s on a line of its own
void two(int s) {
  vec4 e0, e1, own = vec4(s == 0, s == 1, s == 2, s == 3), m = 1.0 - own;
  line(m, e0, e1);
  float a0 = 255.0, a1 = 0.0;
  for (int i = 0; i < uN.x; i++) { float v = dot(P[i], own); a0 = min(a0, v); a1 = max(a1, v); }
  e0 = e0 * m + own * a0; e1 = e1 * m + own * a1;
  int K[16], G[16];
  for (int pass = 0; pass < uN.z; pass++) {
    vec4 v0, v1, x = vec4(0.0), y = vec4(0.0);
    for (int i = 0; i < 4; i++) { v0[i] = level(e0[i], false, cA[i]); v1[i] = level(e1[i], false, cB[i]); }
    vec4 d = (v1 - v0) * m, aa = vec4(0.0), ab = vec4(0.0), bb = vec4(0.0);
    float dd = max(dot(d, d), 0.0001), from = dot(v0, own), da = dot(v1, own) - from, err = 0.0;
    for (int i = 0; i < uN.x; i++) {
      float k = clamp(floor(dot(P[i] - v0, d) / dd * 3.0 + 0.5), 0.0, 3.0), g = abs(da) < 0.5 ? 0.0 : clamp(floor((dot(P[i], own) - from) / da * 3.0 + 0.5), 0.0, 3.0);
      vec4 w = m * (k * 21.0 + (k > 1.5 ? 1.0 : 0.0)) + own * (g * 21.0 + (g > 1.5 ? 1.0 : 0.0));
      vec4 r = floor((v0 * (64.0 - w) + v1 * w + 32.0) / 64.0) - P[i];
      err += dot(r, r);
      w /= 64.0;
      aa += (1.0 - w) * (1.0 - w); ab += w * (1.0 - w); bb += w * w;
      x += P[i] * (1.0 - w); y += P[i] * w;
      K[i] = int(k); G[i] = int(g);
    }
    if (err < gErr) {
      gErr = err;
      bool other = turned(v0, v1);
      if (other) for (int i = 0; i < 4; i++) turn(i);
      uvec4 b = uvec4(0x18442u, uint(s) << 30, 0u, 0u);   // 4 x 4 pairs of weights of 2 bits, one part, ends of four channels; which one is alone
      int at = 17;
      five(b, at, 0, 5, 4);
      five(b, at, 5, 3, 4);
      for (int i = 0; i < uN.x; i++) {
        at = 126 - 4 * i; put(b, at, back(uint(other ? 3 - K[i] : K[i]), 2), 2);
        at = 124 - 4 * i; put(b, at, back(uint(other ? 3 - G[i] : G[i]), 2), 2);
      }
      gOut = b;
    }
    vec4 det = aa * bb - ab * ab;
    for (int i = 0; i < 4; i++) if (abs(det[i]) > 0.0001) { e0[i] = clamp((x[i] * bb[i] - y[i] * ab[i]) / det[i], 0.0, 255.0); e1[i] = clamp((y[i] * aa[i] - x[i] * ab[i]) / det[i], 0.0, 255.0); }
  }
}
void main() {
  load();
  gErr = 1e12; gOut = uvec4(0u);
  float lo = 255.0, hi = 0.0;
  for (int i = 0; i < uN.x; i++) { lo = min(lo, P[i].a); hi = max(hi, P[i].a); }
  one(lo > 254.5);
  if (gErr > 24.0) {
#ifdef TWO
    for (int s = 0; s < uN.w; s++) two(s);
#else
    if (hi - lo > 1.5) two(3);
#endif
  }
  o = gOut;
}`;

/** EAC, two channels (the BC5 of phones and tablets): a middle value of 8 bits and 8 steps around it, in eighths of an 8-bit step for smooth
 *  data. The most even of the format's step tables: -9 -7 -5 -3 2 4 6 8. Its bytes run the other way round, its texels down the columns. */
const EAC = /* glsl */`
uvec2 channel(int k) {
  float hi = 0.0, lo = 255.0;
  for (int i = 0; i < uN.x; i++) { P[i][k] *= 2047.0 / 2040.0; hi = max(hi, P[i][k]); lo = min(lo, P[i][k]); }   // (its values: eighths, 2047 is full)
  float best = 1e12;
  uvec2 b = uvec2(0u);
  float m0 = floor((hi - lo) / 17.0);
  for (int pass = 0; pass < uN.y; pass++) {
    // steps of m (0: an eighth), as few as reach both ends; then one more, and the finest that may just do
    float m = min(m0 + float(pass), 15.0), s = m < 0.5 ? 0.125 : m, base = clamp(floor((hi + lo) * 0.5 + 0.5 * s), 0.0, 255.0), err = 0.0;
    uint a = 0u, c = 0u;      // the 48 bits of the steps: the upper 16, the lower 32
    for (int i = 0; i < uN.x; i++) {
      float f = (P[i][k] - base - 0.5) / s;
      int q = f < -0.5 ? int(clamp(floor((-f - 3.0) * 0.5 + 0.5), 0.0, 3.0)) : 4 + int(clamp(floor((f - 2.0) * 0.5 + 0.5), 0.0, 3.0));
      float r = clamp(base + 0.5 + s * (q < 4 ? -3.0 - 2.0 * float(q) : 2.0 + 2.0 * float(q - 4)), 0.0, 255.875) - P[i][k];
      err += r * r;
      int at = 45 - 3 * ((i & 3) * 4 + (i >> 2));
      if (at >= 32) a |= uint(q) << (at - 32); else { c |= uint(q) << at; if (at > 29) a |= uint(q) >> (32 - at); }
    }
    if (err < best) { best = err; b = uvec2((uint(base) << 24) | (uint(m) << 20) | (15u << 16) | a, c); }
  }
  return b;
}
uvec2 bytesBack(uvec2 v) { return (v >> 24) | ((v >> 8) & 0xff00u) | ((v << 8) & 0xff0000u) | (v << 24); }
void main() { load(); o = uvec4(bytesBack(channel(0)), bytesBack(channel(1))); }`;

/** What to write. bc7: rgba; bc7s: the same from an sRGB texture; bc7two: the first texture's rgb and the second's blue; bc7layer: a
 *  layer of an sRGB array (compiled when first asked for); bc5: red and green; bc5blue: blue, in both channels. The names are the desktop
 *  formats'; phones and tablets write ASTC 4x4 and EAC RG11 for them (FAMILIES). */
const KINDS = {
  bc7: { defines: '' },
  bc7s: { defines: '#define SRGB\n', srgb: true },
  bc7two: { defines: '#define TWO\n#define PICK vec4(c.rgb, d.b)\n' },
  bc5: { defines: '', two: true },
  bc5blue: { defines: '#define BLUE\n', two: true },
  bc7layer: { defines: '#define SRGB\n#define LAYER\n', srgb: true, rare: true },
};
/** three's format, the GL names (constants, so that a lost context cannot take them away), the shader; none: a clear black block. */
export const FAMILIES = {
  bc: {
    needs: ['EXT_texture_compression_bptc', 'EXT_texture_compression_rgtc'], none: [64],
    colour: { three: THREE.RGBA_BPTC_Format, gl: 0x8E8C, srgb: 0x8E8D, body: BC7 }, two: { three: THREE.RED_GREEN_RGTC2_Format, gl: 0x8DBD, body: BC5 },
  },
  astc: {
    needs: ['WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc'], none: [0xFC, 0xFD, 255, 255, 255, 255, 255, 255],
    colour: { three: THREE.RGBA_ASTC_4x4_Format, gl: 0x93B0, srgb: 0x93D0, body: ASTC }, two: { three: THREE.RG11_EAC_Format, gl: 0x9272, body: EAC },
  },
};
const formatOf = (kind, family) => FAMILIES[family][KINDS[kind].two ? 'two' : 'colour'];
/** The GL name of a kind's format. */
export const glFormat = (kind, family = 'bc') => formatOf(kind, family)[KINDS[kind].srgb ? 'srgb' : 'gl'];
const BLOCK = 16;   // bytes, all formats
const LUMP = 2e6, STEPS = 3;   // bytes and levels written in one frame (copyPaced: small levels share one)
const LINE = [256, 1024], KEEP = 128;   // blocks in a row of the drawing: of a small job (KEEP rows: one drawing, kept), of a large one …
const ROWS = 1024, BAND = 64;           // … and the rows it has at most (16 MB), or a gentle job draws in one frame (1024 x 1024 texels)
const side = (n, l) => Math.max(1, n >> l), blocks = (n) => Math.ceil(n / 4);

/** Bytes and offsets of a mip chain of `count` equal pictures (w x h), level by level, the pictures of a level together. */
export function chainLayout(w, h, levels, count = 1) {
  const parts = [];
  let at = 0;
  for (let l = 0; l < levels; l++) {
    const pw = side(w, l), ph = side(h, l), bytes = blocks(pw) * blocks(ph) * BLOCK * count;
    parts.push({ level: l, w: pw, h: ph, bw: blocks(pw), bh: blocks(ph), at, bytes });
    at += bytes;
  }
  return { parts, bytes: at };
}

/** The levels copyPaced writes in each frame. The small ones first: they also bring the blocks out of the pixel buffer. */
export function framesOf(parts) {
  const frames = [];
  for (let to = parts.length; to > 0;) {
    let from = to - 1, bytes = parts[from].bytes;
    while (from && to - from < STEPS && bytes + parts[from - 1].bytes <= LUMP) bytes += parts[--from].bytes;
    frames.push({ from, to });
    to = from;
  }
  return frames;
}
/**
 * How a job is drawn: its blocks lie in the drawing as they do in the buffer, one after the other, `line` to a row, `rows` rows at a time.
 * Returns [{ top, rows, draws }]: the band's first row, its rows, and rectangles [part, picture, x, y, width, height, first]
 * (y: in the band; first: where the picture's first block would be, counted from the band's first).
 */
export function bandsOf(parts, count, line, rows) {
  const last = parts[parts.length - 1], total = Math.ceil((last.at + last.bytes) / BLOCK / line), bands = [];
  for (let top = 0; top < total; top += rows) bands.push({ top, rows: Math.min(rows, total - top), draws: [] });
  for (const p of parts) for (let i = 0; i < count; i++) {
    const n = p.bw * p.bh, first = p.at / BLOCK + i * n;
    for (let at = first; at < first + n;) {
      const x = at % line, row = Math.floor(at / line), band = bands[Math.floor(row / rows)], left = first + n - at;
      // a part of a row, or as many whole rows as there are in this band
      const whole = x || left < line ? 0 : Math.min(Math.floor(left / line), band.top + band.rows - row);
      const w = whole ? line : Math.min(line - x, left), h = whole || 1;
      band.draws.push([p, i, x, row - band.top, w, h, first - band.top * line]);
      at += w * h;
    }
  }
  return bands;
}

/** An empty compressed texture (storage only, filled by a job's copyTo): 2D, or an array with `depth` layers. */
export function compressedTexture(kind, w, h, levels, depth = 0, family = 'bc') {
  const mips = Array.from({ length: levels }, (_, l) => ({ data: null, width: side(w, l), height: side(h, l) }));
  const format = formatOf(kind, family).three, t = depth ? new THREE.CompressedArrayTexture(mips, w, h, depth, format) : new THREE.CompressedTexture(mips, w, h, format);
  t.colorSpace = KINDS[kind].srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = levels > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.source.dataReady = false;   // (three allocates, never uploads)
  t.needsUpdate = true;
  return t;
}

const off = (() => { try { return typeof location !== 'undefined' && new URLSearchParams(location.search).get('bc') === '0'; } catch { return false; } })();
const made = new WeakMap();
/**
 * The page's encoder for this renderer (made on the first call: its shaders compile in the background). family: FAMILIES.
 *   ready            Promise<boolean>: tested and usable
 *   ok               the same once known (false until then)
 *   start(kind, sources, { w, h, levels, at })  → job. sources: uploaded THREE textures with their mip chain (one, or two
 *                    for bc7two); at: [[x, y], …] of the pictures (w x h each) inside them, default the whole texture;
 *                    base: the level of the source that becomes level 0 (w, h: its size); gentle: in flight, a large
 *                    picture in bands over several frames (its sources stay until job.done)
 *   job.ready()      may its blocks be copied without waiting? · job.done: the same as a promise
 *   job.copyTo(texture, layer = 0)   a compressedTexture of the same size and levels · job.free()
 *                    { from, to }: these levels only · { first, count }: these pictures only
 *   job.copyPaced(texture)           the same into a new array in flight, over several frames. Direct3D 11 clears a level of a new
 *                    array when a part of it is written, and reads a layer back on its next two writes, waiting for the card each
 *                    time (docs/perf/windows-ve-mini-2026-12.md). So a level is written whole, the large one in a frame of its own.
 *   collect(kind, { w, h, levels, count })   → a job whose sources come one after the other, drawn over several frames and read
 *                    once: await job.add(sources, [[picture, x, y], …]), then these sources may go; job.close() after the last,
 *                    from there on it is a job as above
 */
export function blockEncoder(renderer, family = 'bc') {
  if (!renderer || off || renderer.isWebGPURenderer || !renderer.getContext || switchedOff('bc', detectDevice())) return NONE;
  let e = made.get(renderer);
  if (!e) { try { e = create(renderer, family); } catch (x) { console.warn('[bc]', x); e = NONE; } made.set(renderer, e); }
  return e;
}
/**
 * A decoded picture (ImageBitmap, closed here) on the card with its mip chain, as a source for the encoder or to be drawn as it is.
 * like: colorSpace, flipY, anisotropy.
 * gentle: in flight, in strips over several frames (2048² in one piece: a frame of 25-30 ms, a 3584² atlas 90 ms).
 */
export async function uploadPicture(renderer, image, like = {}, gentle = false, { wrapS, signal } = {}) {
  const t = new THREE.Texture(image), { width: w, height: h } = image;
  t.colorSpace = like.colorSpace || THREE.NoColorSpace;
  t.flipY = !!like.flipY; t.premultiplyAlpha = !!like.premultiplyAlpha;
  if (like.anisotropy > 1) t.anisotropy = like.anisotropy;   // (for a picture that is drawn as it is)
  // Set longitude wrap before allocation. Reconfiguring the sampler later
  // would request the source again, after its bitmap has been released.
  if (wrapS !== undefined) t.wrapS = wrapS;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  try {
    signal?.throwIfAborted();
    if (!gentle || !image.close || t.flipY || t.premultiplyAlpha || w * h < 512 * 512) renderer.initTexture(t);
    else await uploadBands(renderer, image, t, signal);
    t.image = { width: w, height: h };   // (a closed bitmap has no size)
    return t;
  } catch (error) {
    t.dispose();
    throw error;
  } finally {
    image.close?.();
  }
}

/** Rows `top` to `top + h` of a decoded picture (left open) as a texture of their own with a mip chain, in strips over several frames.
 *  For a picture that would be too much memory at once: 4096² with its mips is 85 MB. */
export async function uploadPart(renderer, image, like, top, h) {
  const t = new THREE.Texture(image);
  t.colorSpace = like.colorSpace || THREE.NoColorSpace;
  t.flipY = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  try {
    await uploadBands(renderer, image, t, undefined, top, h);
    return t;
  } catch (error) {
    t.dispose();
    throw error;
  }
}

async function uploadBands(renderer, image, t, signal, top = 0, h = image.height) {
  const { width: w } = image;
  const gl = renderer.getContext(), rows = Math.max(4, Math.floor(STRIP / w) & ~3);
  t.image = { width: w, height: h };
  t.source.dataReady = false;   // (storage only)
  renderer.initTexture(t);
  const bind = () => { renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(t).__webglTexture); };
  for (let y = 0; y < h; y += rows) {
    signal?.throwIfAborted();
    const strip = await createImageBitmap(image, 0, top + y, w, Math.min(rows, h - y), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    try {
      signal?.throwIfAborted();
      bind();
      // (through three, which remembers them: set behind its back, its next canvas would go up upside down)
      for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 4]]) renderer.state.pixelStorei(k, v);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, strip.height, gl.RGBA, gl.UNSIGNED_BYTE, strip);
    } finally {
      strip.close();
    }
    await nextUpload();
  }
  signal?.throwIfAborted();
  bind();
  gl.generateMipmap(gl.TEXTURE_2D);
}
const STRIP = 512 * 1024;   // texels a frame
// one strip a frame from all pictures together: four that arrived at once (ground, city, displays) put four into every frame
let frames = Promise.resolve();
const nextUpload = () => (frames = frames.then(() => new Promise((r) => setTimeout(r, 16))));
/** The game has drawn once more. Not every callback of the browser is a drawn frame: held at 30 the game leaves out every other one. Nothing drawn (hidden, under the map, no picture): a fifth of a second or
 *  more, twice for a write. The counter also rises with a render() into a texture: those belong in the task that draws the frame. */
async function nextDrawn(renderer) {
  const drawn = renderer.info?.render, from = drawn?.frame, until = performance.now() + 200;
  do await nextFrame(); while (drawn && drawn.frame === from && performance.now() < until);
}
/** The turn of a large write or read, in the same queue: it has a drawn frame to itself, and the next one in the queue waits until that is over. */
export function nextWrite(renderer) {
  const turn = frames.then(() => nextDrawn(renderer));
  frames = turn.then(() => nextDrawn(renderer));
  return turn;
}

/**
 * Give `t` (a plain THREE.Texture its materials keep) this picture as BC7 (ASTC) instead of an upload: in place, so nobody else
 * has to know. t's own colour space, flipY and sampling stay; an earlier, smaller picture of it is dropped when the new
 * one is there. image: a decoded picture (closed here). wanted(): asked when the picture is encoded; false (a better one is
 * on its way or already there) leaves t alone. Resolves with t once it is ready to draw, else with null.
 */
export async function compressInto(renderer, encoder, t, image, gentle = false, wanted = null) {
  const w = image.width, h = image.height, levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
  const kind = t.colorSpace === THREE.SRGBColorSpace ? 'bc7s' : 'bc7', whole = await uploadPicture(renderer, image, t, gentle);
  const job = encoder.start(kind, [whole], { w, h, levels, gentle });
  await job.done;
  whole.dispose();
  if (wanted && !wanted()) { job.free(); return null; }
  t.dispose();   // (its storage has another format or size)
  const c = compressedTexture(kind, w, h, levels, 0, encoder.family);
  t.isCompressedTexture = true;
  t.source = c.source; t.mipmaps = c.mipmaps; t.format = c.format;
  t.minFilter = c.minFilter; t.generateMipmaps = false;
  t.needsUpdate = true;
  job.copyTo(t);
  job.free();
  return t;
}

/** The colour pictures of a loaded model's materials as BC7 (ASTC), one after the other (GLTFLoader's ImageBitmaps; a picture that
 *  two textures share, that is small or not on the 4 texel grid stays as it is). */
export async function compressModel(renderer, encoder, root, gentle = false) {
  const users = new Map();
  root.traverse((o) => { for (const m of [].concat(o.material || [])) { const t = m.map; if (t && t.isTexture && !t.isCompressedTexture) users.set(t.source, (users.get(t.source) || new Set()).add(t)); } });
  for (const [source, set] of users) {
    const image = source.data, [t] = set;
    if (set.size > 1 || !image || !image.close || image.width < 256 || image.height < 256 || image.width & 3 || image.height & 3) continue;
    await compressInto(renderer, encoder, t, image, gentle);
  }
}

/** The encoder where it is worth it and tested, else null: desktop classes with a real graphics card write BC7 / BC5, phones and tablets
 *  ASTC / EAC. (A software renderer would encode on the processor.) */
export async function textureEncoder(renderer, quality) {
  const cls = quality && quality.deviceClass, hand = cls === 'phone' || cls === 'tablet';
  if (cls === 'software') return null;
  if (hand && !made.has(renderer) && !firstTry(renderer)) { made.set(renderer, NONE); report = 'al'; }
  const family = hand ? 'astc' : 'bc', first = !made.has(renderer), e = blockEncoder(renderer, family), t0 = performance.now();
  if (first && e !== NONE) e.ready.then((ok) => { e.over = true; report = `${family[0]}${ok ? 'k' : 'f'}${Math.round((performance.now() - t0) / 100) * 100}`; });
  if (!hand || e.over) return (await e.ready) ? e : null;
  if (e.late) return null;   // (one wait is enough; once it is through after all, `over`)
  let timer = 0;
  const ok = await Promise.race([e.ready, new Promise((r) => { timer = setTimeout(r, WAIT_MS, 'late'); })]);
  clearTimeout(timer);
  if (ok === 'late') { e.late = true; report = 'aw'; console.warn('[bc] the compiler takes too long: plain pictures'); return null; }
  return ok ? e : null;
}
const WAIT_MS = 4000;   // a phone's or tablet's flight waits no longer for the encoder's programs: whole pictures instead
let report = '';
/** For the statistics (`te`): family a / b, then k = works, f = failed its test, both with the ms until that was known; w = waited in vain, l = left out (firstTry). */
export const encoderReport = () => report;

/**
 * Phones and tablets: many kinds of driver, none of them tried by hand. The tab keeps a mark while the programs compile and are tested; a page that dies of
 * it or loses its picture meanwhile leaves the mark, and the tab's next pages go without the encoder. (Every page starts it: such a phone
 * lost every page, down to the last word of gpu-guard.js.)
 */
function firstTry(renderer) {
  const KEY = 'gokyuzu.encoder', gl = renderer.getContext();
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, '1');
  } catch { return true; }
  let lost = false;
  const clear = () => { if (!lost && !gl.isContextLost()) sessionStorage.removeItem(KEY); };
  renderer.domElement?.addEventListener('webglcontextlost', () => { lost = true; }, { once: true });
  globalThis.addEventListener?.('pagehide', clear, { once: true });
  queueMicrotask(() => (made.get(renderer) || NONE).ready.then(clear));
  return true;
}
const NONE = { ok: false, ready: Promise.resolve(false), stats: { jobs: 0 } };

function create(renderer, family) {
  const gl = renderer.getContext();
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return NONE;
  // (asked through three, which then knows them too)
  if (!FAMILIES[family].needs.every((x) => renderer.extensions.has(x))) return NONE;
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const programs = {};
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const program = (frag) => {
    const p = gl.createProgram(), v = compile(gl.VERTEX_SHADER, VERT), f = compile(gl.FRAGMENT_SHADER, frag);
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    return { p, v, f, u: null };
  };
  const make = (k) => program(HEAD.replace('precision', KINDS[k].defines + 'precision') + formatOf(k, family).body);
  for (const k in KINDS) if (!KINDS[k].rare) programs[k] = make(k);
  const checker = program(`#version 300 es
precision highp float; uniform sampler2D uA; uniform int uTop; out vec4 o;
void main() { o = texelFetch(uA, ivec2(gl_FragCoord.xy) - ivec2(0, uTop), 0); }`);
  const layerChecker = program(`#version 300 es
precision highp float; precision highp sampler2DArray; uniform sampler2DArray uL; uniform int uTop; uniform int uLod; uniform int uLayer; out vec4 o;
void main() { o = texelFetch(uL, ivec3(ivec2(gl_FragCoord.xy) - ivec2(0, uTop), uLayer), uLod); }`);
  const linked = (x) => {
    if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) { console.warn('[bc] shader', gl.getProgramInfoLog(x.p), gl.getShaderInfoLog(x.f)); return false; }
    gl.deleteShader(x.v); gl.deleteShader(x.f);
    x.u = Object.fromEntries(['uA', 'uB', 'uL', 'uLayer', 'uLod', 'uRect', 'uTop', 'uLine', 'uWide', 'uFirst', 'uN'].map((n) => [n, gl.getUniformLocation(x.p, n)]));
    return true;
  };
  const vao = gl.createVertexArray(), fbo = gl.createFramebuffer(), nearest = gl.createSampler();
  gl.samplerParameteri(nearest, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
  gl.samplerParameteri(nearest, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  // the picture the blocks are drawn into: one for the terrain tiles' size (kept), larger ones for the time of a job
  let small = null;
  const target = (line, rows) => {
    if (line === LINE[0] && small) return small;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, line, line === LINE[0] ? KEEP : rows);
    if (line === LINE[0]) small = t;
    return t;
  };
  const pools = new Map();   // bytes → free pixel buffers (one size per kind of tile)
  const buffer = (bytes) => {
    const b = pools.get(bytes)?.pop();
    if (b) return b;
    const n = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, n);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_COPY);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return n;
  };
  const giveBack = (b, bytes) => {
    const p = pools.get(bytes) || pools.set(bytes, []).get(bytes);
    if (bytes < 1e6 && p.length < 8) p.push(b); else gl.deleteBuffer(b);
  };
  const stats = { jobs: 0, bytes: 0, ms: 0 };
  const glTexture = (t) => renderer.properties.get(t).__webglTexture;
  const fenceDone = (f) => { const s = gl.getSyncParameter(f, gl.SYNC_STATUS); return s === gl.SIGNALED || gl.isContextLost(); };

  const compiled = (x) => !parallel || gl.getProgramParameter(x.p, parallel.COMPLETION_STATUS_KHR);
  /** May start(kind) run without waiting for the compiler? (the rare kinds; asking starts it) */
  function has(kind) {
    const x = programs[kind] ||= make(kind);
    if (!x.u && !x.broken && compiled(x)) x.broken = !linked(x);
    return !!x.u;
  }
  /** Draws a band of a job (bandsOf) and reads it into its buffer (without one: only draws). */
  function draw(kind, sources, band, { at, base, layer, buf, rt, line }) {
    const prog = programs[kind];
    gl.bindVertexArray(vao);
    gl.useProgram(prog.p);
    sources.forEach((s, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(s.isCompressedArrayTexture ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, glTexture(s)); gl.bindSampler(i, nearest); });
    gl.uniform1i(prog.u.uA || prog.u.uL, 0);
    gl.uniform4i(prog.u.uN, ...LOOPS);
    if (prog.u.uL) gl.uniform1i(prog.u.uLayer, layer);
    if (prog.u.uB) gl.uniform1i(prog.u.uB, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rt, 0);
    for (const cap of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.POLYGON_OFFSET_FILL, gl.SAMPLE_ALPHA_TO_COVERAGE, gl.RASTERIZER_DISCARD]) gl.disable(cap);
    gl.colorMask(true, true, true, true);
    for (const p of [gl.PACK_ROW_LENGTH, gl.PACK_SKIP_ROWS, gl.PACK_SKIP_PIXELS]) gl.pixelStorei(p, 0);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    gl.uniform1i(prog.u.uLine, line);
    let level = -1;
    for (const [p, i, x, y, w, h, first] of band.draws) {
      if (level !== p.level) { gl.uniform1i(prog.u.uLod, base + (level = p.level)); gl.uniform1i(prog.u.uWide, p.bw); }
      gl.viewport(x, y, w, h);
      gl.uniform1i(prog.u.uFirst, first);
      gl.uniform4i(prog.u.uRect, at[i][0] >> p.level, at[i][1] >> p.level, p.w, p.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (buf) {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.readPixels(0, 0, line, band.rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, band.top * line * BLOCK);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    sources.forEach((s, i) => gl.bindSampler(i, null));
    renderer.resetState();
  }
  function start(kind, sources, { w, h, levels, at = [[0, 0]], base = 0, layer = 0, gentle = false }) {
    const { parts, bytes: used } = chainLayout(w, h, levels, at.length), line = LINE[used > LINE[0] * KEEP * BLOCK ? 1 : 0];
    const bands = bandsOf(parts, at.length, line, gentle && line === LINE[1] ? BAND : ROWS);
    const bytes = Math.ceil(used / BLOCK / line) * line * BLOCK;   // (whole rows are read)
    const how = { at, base, layer, line, buf: buffer(bytes), rt: target(line, bands[0].rows) }, { buf } = how;
    let fence = null, open = true;
    const next = () => {
      if (!open) return;
      const t1 = performance.now();
      draw(kind, sources, bands.shift(), how);
      if (bands.length) setTimeout(next, 16);   // (gentle: about one band a frame)
      else {
        if (how.rt !== small) gl.deleteTexture(how.rt);
        how.rt = small;
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      }
      gl.flush();
      stats.ms += performance.now() - t1;
    };
    next();
    stats.jobs++; stats.bytes += bytes;
    const job = {
      kind, bytes,
      ready() { if (fence && fenceDone(fence)) { gl.deleteSync(fence); fence = null; } return !fence && (!bands.length || gl.isContextLost()); },
      get done() { return new Promise((r) => { const look = () => (job.ready() ? r() : setTimeout(look, 4)); look(); }); },
      copyTo(texture, layer = 0, part) { copy(texture, layer, part); },
      copyPaced(texture) { return paced(copy, parts, texture); },
      free() {
        open = false;
        if (fence) { gl.deleteSync(fence); fence = null; }
        if (how.rt !== small) { gl.deleteTexture(how.rt); how.rt = small; }
        giveBack(buf, bytes);
      },
    };
    const copy = copier(kind, parts, at.length, buf);
    return job;
  }
  /** Writes a job's blocks from its buffer into a texture. */
  function copier(kind, parts, n, buf) {
    return (texture, layer = 0, { from = 0, to = parts.length, first = 0, count = n } = {}) => {
      const t1 = performance.now();
      renderer.initTexture(texture);
      const arr = !!texture.isCompressedArrayTexture, T = arr ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
      const fmt = glFormat(kind, family);
      renderer.state.activeTexture(gl.TEXTURE0);
      renderer.state.bindTexture(T, glTexture(texture));
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, buf);
      for (const p of parts.slice(from, to)) {
        const one = p.bytes / n;
        if (arr) gl.compressedTexSubImage3D(T, p.level, 0, 0, layer, p.w, p.h, count, fmt, one * count, p.at + one * first);
        else gl.compressedTexSubImage2D(T, p.level, 0, 0, p.w, p.h, fmt, p.bytes, p.at);
      }
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      stats.ms += performance.now() - t1;
    };
  }
  async function paced(copy, parts, texture) {
    for (const part of framesOf(parts)) { await nextWrite(renderer); copy(texture, 0, part); }
    await nextDrawn(renderer);   // (what follows is not in the frame of the largest level)
  }
  function collect(kind, { w, h, levels, count }) {
    const { parts, bytes: used } = chainLayout(w, h, levels, count), line = LINE[1];
    const [all] = bandsOf(parts, count, line, Infinity), bytes = all.rows * line * BLOCK;
    if (all.rows > renderer.capabilities.maxTextureSize) throw new Error('too many blocks for one drawing');
    let rt = target(line, all.rows), buf = null, fence = null;
    renderer.resetState();
    stats.jobs++; stats.bytes += used;
    const job = {
      kind, bytes,
      async add(sources, pictures) {
        const at = [];
        for (const [i, x, y] of pictures) at[i] = [x, y];
        const mine = all.draws.filter((d) => at[d[1]]);
        while (mine.length) {
          const draws = [];
          for (let n = 0; mine.length && (!n || n + mine[0][4] * mine[0][5] <= BAND * line);) { n += mine[0][4] * mine[0][5]; draws.push(mine.shift()); }
          await nextUpload();
          if (!rt) return;
          const t1 = performance.now();
          draw(kind, sources, { draws }, { at, base: 0, layer: 0, rt, line });
          gl.flush();
          stats.ms += performance.now() - t1;
        }
      },
      close() {
        buf = buffer(bytes);
        draw(kind, [], { top: 0, rows: all.rows, draws: [] }, { rt, line, buf });
        gl.deleteTexture(rt); rt = null;
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      },
      ready() { if (fence && fenceDone(fence)) { gl.deleteSync(fence); fence = null; } return !fence && (!!buf || gl.isContextLost()); },
      get done() { return new Promise((r) => { const look = () => (job.ready() ? r() : setTimeout(look, 4)); look(); }); },
      copyTo(texture, layer = 0, part) { copier(kind, parts, count, buf)(texture, layer, part); },
      copyPaced(texture) { return paced(copier(kind, parts, count, buf), parts, texture); },
      free() {
        if (rt) gl.deleteTexture(rt);
        if (fence) gl.deleteSync(fence);
        if (buf) giveBack(buf, bytes);
        rt = buf = fence = null;
      },
    };
    return job;
  }

  /** A picture with slopes, edges and changing alpha through every program and back: within a few steps of 255? */
  async function selfTest() {
    const N = 16, px = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px.set([40 + 9 * x, 200 - 6 * y, y < 8 ? 90 : 30 + 4 * x, x < 8 ? 255 : y > 9 ? 0 : 180], (y * N + x) * 4);
    const src = (srgb) => {
      const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
      renderer.initTexture(t);
      return t;
    };
    const plain = src(false), srgb = src(true), out = gl.createTexture(), used = [plain, srgb];
    gl.bindTexture(gl.TEXTURE_2D, out);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N * 5);
    renderer.resetState();
    while (gl.getError() !== gl.NO_ERROR) { /* (errors of others) */ }
    const kinds = ['bc7', 'bc7s', 'bc7two', 'bc5'], jobs = kinds.map((k) => start(k, k === 'bc7s' ? [srgb] : k === 'bc7two' ? [plain, plain] : [plain], { w: N, h: N, levels: 3 }));
    await Promise.all(jobs.map((j) => j.done));
    const texs = kinds.map((k, i) => { const t = compressedTexture(k, N, N, 3, 0, family); jobs[i].copyTo(t); if (i) jobs[i].free(); used.push(t); return t; });
    const array = compressedTexture('bc7', N, N, 3, 3, family);   // (the way of terrain and atlas: a layer of an array, with its small levels)
    jobs[0].copyTo(array, 1); jobs[0].free(); used.push(array);
    gl.bindVertexArray(vao); gl.useProgram(checker.p); gl.uniform1i(checker.u.uA, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
    for (const cap of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(cap);
    gl.activeTexture(gl.TEXTURE0);
    const got = [];
    for (let i = 0; i < 4; i++) {   // (one under the other, read back at once)
      gl.viewport(0, i * N, N, N);
      gl.uniform1i(checker.u.uTop, i * N);
      gl.bindTexture(gl.TEXTURE_2D, glTexture(texs[i]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.useProgram(layerChecker.p); gl.uniform1i(layerChecker.u.uL, 0); gl.uniform1i(layerChecker.u.uTop, 4 * N); gl.uniform1i(layerChecker.u.uLod, 1); gl.uniform1i(layerChecker.u.uLayer, 1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, glTexture(array));
    gl.viewport(0, 4 * N, N / 2, N / 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const read = gl.createBuffer();
    gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, read);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, N * N * 20, gl.STREAM_READ);
    gl.readPixels(0, 0, N, N * 5, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    renderer.resetState();
    await new Promise((r) => { const look = () => (fenceDone(f) ? r() : setTimeout(look, 4)); look(); });
    gl.deleteSync(f);
    const back = new Uint8Array(N * N * 20);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, read);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, back);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const err = gl.getError();
    gl.deleteTexture(out); gl.deleteBuffer(read);
    for (const t of used) t.dispose();
    const lin = (v) => { const c = v / 255; return Math.round(255 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); };
    const want = [(p) => p, (p) => [lin(p[0]), lin(p[1]), lin(p[2]), p[3]], (p) => [p[0], p[1], p[2], p[2]], (p) => [p[0], p[1], 0, 255]];
    for (let i = 0; i < 4; i++) {
      let worst = 0, sum = 0;
      for (let k = 0; k < N * N; k++) {
        const w = want[i]([...px.subarray(k * 4, k * 4 + 4)]);
        for (let c = 0; c < 4; c++) { const d = Math.abs(w[c] - back[(i * N * N + k) * 4 + c]); worst = Math.max(worst, d); sum += d; }
      }
      got.push([kinds[i], worst, +(sum / (N * N * 4)).toFixed(2)]);
    }
    let worst = 0, sum = 0;
    for (let y = 0; y < N / 2; y++) for (let x = 0; x < N / 2; x++) for (let c = 0; c < 4; c++) {
      const at = (i, j) => px[((2 * y + j) * N + 2 * x + i) * 4 + c], d = Math.abs((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4 - back[(4 * N * N + y * N + x) * 4 + c]);
      worst = Math.max(worst, d); sum += d;
    }
    got.push(['array', Math.round(worst), +(sum / (N * N)).toFixed(2)]);
    stats.test = got;
    // (array: against a plain average of 2 x 2, but the driver makes the small level: more room)
    return err === gl.NO_ERROR && got.every(([kind, worst, mean]) => worst <= 40 && mean <= (kind === 'array' ? 6 : 4));
  }

  const enc = { ok: false, ready: null, family, start, collect, has, stats };
  enc.ready = (async () => {
    const all = [...Object.values(programs), checker, layerChecker];
    while (!all.every(compiled) && !gl.isContextLost()) await new Promise((r) => setTimeout(r, 5));
    if (gl.isContextLost() || !all.map(linked).every(Boolean)) return false;
    enc.ok = await selfTest();
    if (!enc.ok) console.warn('[bc] self test failed, textures stay uncompressed', JSON.stringify(stats.test));
    return enc.ok;
  })().catch((e) => { console.warn('[bc]', e); return false; });
  return enc;
}
