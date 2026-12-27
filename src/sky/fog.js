// Aerial perspective shared by every material. Three's fog chunks are replaced before any
// material compiles, so all modules get direction-aware haze (sun glow in the distance) and a
// layer of mist that settles in the valleys, without doing anything beyond `fog: true`.
import * as THREE from 'three';

// A plain Float32Array is copied by reference by UniformsUtils.clone, so one array drives all
// materials: 6 vec4 (see FOG_GLSL).
export const fogData = new Float32Array(24);

export const FOG_GLSL = /* glsl */`
uniform vec4 flSky[6];
// 0 horizon towards the sun, haze density | 1 horizon at 90 degrees, mist density at y = 0
// 2 horizon away from the sun, 1 / mist height | 3 sun direction, enabled | 4 sun glow, glow power | 5 x: heavy weather 0..1, y: how much darker the air gets upwards under a closed deck
vec3 flFogColor(vec3 d) {
  float cosAz = dot(d.xz, flSky[3].xz) / (length(d.xz) * length(flSky[3].xz) + 1e-4);
  vec3 c = mix(flSky[1].rgb, cosAz > 0.0 ? flSky[0].rgb : flSky[2].rgb, cosAz * cosAz);
  c *= 1.0 - flSky[5].y * smoothstep(0.0, 0.38, d.y);
  float g = max(dot(d, flSky[3].xyz), 0.0);
  return c + flSky[4].rgb * (pow(g, flSky[4].w) + 0.18 * g * g * g * g);
}
// rel: point relative to the eye, eyeY: world height of the eye
float flMistDepth(vec3 rel, float dist, float eyeY) {
  float x = clamp(rel.y * flSky[2].w, -5.0, 60.0);
  float f = abs(x) < 1e-3 ? 1.0 : (1.0 - exp(-x)) / x;
  return flSky[1].w * exp(clamp(-eyeY * flSky[2].w, -8.0, 2.4)) * f * dist;
}
float flFogAmount(vec3 rel, float dist, float eyeY) {
  return 1.0 - exp(-(flSky[0].w * dist + flMistDepth(rel, dist, eyeY)));
}
`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogView;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogView = mvPosition.xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogView;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${FOG_GLSL}
#endif`;
C.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  vec3 flFogCol = fogColor;
  float flFloor = 0.0; // landmarks cap their fog to stay readable; heavy weather overrides the cap
  vec3 flPure = fogColor;
  if ( flSky[3].w > 0.5 ) {
    vec3 flRel = ( vec4( vFogView, 0.0 ) * viewMatrix ).xyz;
    float flDist = length( flRel ) + 1e-4;
    fogFactor = flFogAmount( flRel, flDist, cameraPosition.y );
    flFogCol = flPure = flFogColor( flRel / flDist );
    flFloor = fogFactor * flSky[5].x;
  }
  gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( flFogCol, flPure, flSky[5].x ), max( fogFactor, flFloor ) );
#endif`;

const uniform = { value: fogData };
THREE.UniformsLib.fog.flSky = uniform;
for (const k in THREE.ShaderLib) {
  const u = THREE.ShaderLib[k].uniforms;
  if (u.fogColor) u.flSky = uniform;
}
