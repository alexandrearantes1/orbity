import * as THREE from 'three';
import { equatorialToEclipticThreeYUp } from '../astronomy/stars';

const SIMPLEX_NOISE_3D = /* glsl */ `
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}

float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0/7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy,h.x);
  vec3 p1 = vec3(a0.zw,h.y);
  vec3 p2 = vec3(a1.xy,h.z);
  vec3 p3 = vec3(a1.zw,h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * snoise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
`;

const ECLIPSE_SHADOW_GLSL = /* glsl */ `
float computeConicalShadow(
  vec3 fragPosW,
  vec3 sunPosW,
  float sunRadius,
  vec3 occPosW,
  float occRadius
) {
  vec3 toSun = sunPosW - fragPosW;
  float dSun = length(toSun);
  vec3 dirSun = toSun / max(dSun, 1e-5);

  vec3 toOcc = occPosW - fragPosW;
  float proj = dot(toOcc, dirSun);
  if (proj <= 0.0 || proj >= dSun) {
    return 1.0;
  }

  vec3 perp = toOcc - dirSun * proj;
  float distPerp = length(perp);

  float angSun = sunRadius / dSun;
  float angOcc = occRadius / max(proj, 1e-5);
  float angSep = distPerp / max(proj, 1e-5);

  if (angSep >= angSun + angOcc) {
    return 1.0;
  }
  if (angSep <= abs(angOcc - angSun)) {
    if (angOcc >= angSun) {
      return 0.04;
    }
    float ratio = (angOcc * angOcc) / max(angSun * angSun, 1e-9);
    return clamp(1.0 - ratio, 0.12, 1.0);
  }
  float t = smoothstep(abs(angOcc - angSun), angSun + angOcc, angSep);
  float minShadow = angOcc >= angSun ? 0.04 : clamp(1.0 - (angOcc * angOcc) / max(angSun * angSun, 1e-9), 0.12, 1.0);
  return mix(minShadow, 1.0, t);
}
`;

export function createSunMaterial(sunMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunMap: { value: sunMap },
      uTime: { value: 0 },
      uHasTexture: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vLocalPos;
      varying vec3 vViewDirW;

      void main() {
        vUv = uv;
        vLocalPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uSunMap;
      uniform float uTime;
      uniform float uHasTexture;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vLocalPos;
      varying vec3 vViewDirW;
      ${SIMPLEX_NOISE_3D}

      void main() {
        float t = uTime * 0.035;
        vec2 uvFlow = vec2(
          snoise(vLocalPos * 7.0 + vec3(t, 0.0, t * 0.6)) * 0.0045,
          snoise(vLocalPos * 7.0 + vec3(0.0, t * 0.8, -t * 0.5)) * 0.0045
        );

        vec3 texCol = pow(texture2D(uSunMap, vUv + uvFlow).rgb, vec3(2.2));
        float procGran = 0.5 + 0.5 * fbm3(vLocalPos * 5.0 + vec3(t, -t * 0.7, t * 0.4));
        vec3 procCol = mix(vec3(0.95, 0.35, 0.04), vec3(1.0, 0.82, 0.45), procGran);

        vec3 baseCol = mix(procCol, texCol, uHasTexture);
        float ndotv = max(dot(normalize(vNormalW), normalize(vViewDirW)), 0.0);
        float limb = pow(ndotv, 0.44);

        vec3 limbTint = vec3(1.15, 0.32, 0.05);
        vec3 hdrCol = mix(baseCol * limbTint * 0.9, baseCol * 1.85, limb);
        hdrCol += baseCol * 0.25 * smoothstep(0.65, 1.0, ndotv);

        gl_FragColor = vec4(hdrCol, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function createSolarCoronaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec3 vLocalPos;

      void main() {
        vLocalPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec3 vLocalPos;
      ${SIMPLEX_NOISE_3D}

      void main() {
        float fresnel = clamp(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0);
        float glow = pow(1.0 - fresnel, 3.2);
        float streamer = 0.75 + 0.25 * snoise(vLocalPos * 4.0 + vec3(uTime * 0.08));
        vec3 col = mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.78, 0.38), glow) * glow * streamer * 0.85;
        gl_FragColor = vec4(col, clamp(glow * 0.9, 0.0, 1.0));
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function createEarthSurfaceMaterial(params: {
  albedoMap: THREE.Texture;
  specularMap: THREE.Texture;
  normalMap: THREE.Texture;
  nightLightsMap: THREE.Texture;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlbedoMap: { value: params.albedoMap },
      uSpecularMap: { value: params.specularMap },
      uNormalMap: { value: params.normalMap },
      uNightMap: { value: params.nightLightsMap },
      uSunPosW: { value: new THREE.Vector3(1e5, 0, 0) },
      uSunRadius: { value: 696.34 },
      uMoonPosW: { value: new THREE.Vector3(0, 0, 384.4) },
      uMoonRadius: { value: 1.7374 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDirW;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uAlbedoMap;
      uniform sampler2D uSpecularMap;
      uniform sampler2D uNormalMap;
      uniform sampler2D uNightMap;
      uniform vec3 uSunPosW;
      uniform float uSunRadius;
      uniform vec3 uMoonPosW;
      uniform float uMoonRadius;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDirW;

      ${ECLIPSE_SHADOW_GLSL}

      vec3 perturbNormalFromTangentMap(vec3 pos, vec3 surfNorm, vec2 uv, vec3 mapN) {
        vec3 q0 = dFdx(pos);
        vec3 q1 = dFdy(pos);
        vec2 st0 = dFdx(uv);
        vec2 st1 = dFdy(uv);
        float det = st0.x * st1.y - st1.x * st0.y;
        if (abs(det) < 1e-10) return surfNorm;
        vec3 S = normalize(q0 * st1.y - q1 * st0.y);
        vec3 T = normalize(-q0 * st1.x + q1 * st0.x);
        if (dot(cross(S, T), surfNorm) < 0.0) {
          S = -S;
          T = -T;
        }
        mat3 tsn = mat3(S, T, surfNorm);
        return normalize(tsn * mapN);
      }

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewDirW);
        vec3 L = normalize(uSunPosW - vWorldPos);

        vec3 mapN = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
        mapN.xy *= 0.6;
        vec3 bumpN = perturbNormalFromTangentMap(vWorldPos, N, vUv, normalize(mapN));

        vec3 albedo = pow(texture2D(uAlbedoMap, vUv).rgb, vec3(2.2));
        float specMask = texture2D(uSpecularMap, vUv).r;
        vec3 nightCol = pow(texture2D(uNightMap, vUv).rgb, vec3(2.2));

        float ndotl = dot(N, L);
        float bumpNdotl = max(dot(bumpN, L), 0.0);
        float diffuse = smoothstep(-0.04, 0.14, ndotl) * mix(max(ndotl, 0.0), bumpNdotl, 0.65);

        float eclipseShadow = computeConicalShadow(
          vWorldPos,
          uSunPosW,
          uSunRadius,
          uMoonPosW,
          uMoonRadius
        );

        vec3 H = normalize(L + V);
        float specPow = mix(16.0, 72.0, specMask);
        float spec = pow(max(dot(bumpN, H), 0.0), specPow) * specMask * smoothstep(0.0, 0.12, ndotl);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.3);
        float dayLimb = smoothstep(-0.18, 0.35, ndotl);
        vec3 skyScatter = vec3(0.22, 0.54, 1.0) * fresnel * dayLimb * 0.48;

        float twilight = exp(-pow((ndotl - 0.02) / 0.09, 2.0));
        vec3 twilightTint = vec3(0.95, 0.42, 0.16) * twilight * 0.14;

        vec3 dayLit = (albedo * (diffuse * 1.45 + twilightTint) + vec3(1.0, 0.96, 0.88) * spec * 0.65) * eclipseShadow;

        vec3 ambient = albedo * 0.014;
        float nightMask = smoothstep(0.05, -0.15, ndotl) + (1.0 - eclipseShadow) * 0.45 * smoothstep(-0.05, 0.25, ndotl);
        vec3 cities = nightCol * clamp(nightMask, 0.0, 1.0) * 1.65;

        vec3 finalColor = ambient + dayLit + skyScatter * eclipseShadow + cities;
        gl_FragColor = vec4(finalColor, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function createEarthCloudsMaterial(cloudsMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uCloudsMap: { value: cloudsMap },
      uUseLumaAlpha: { value: 0 },
      uSunPosW: { value: new THREE.Vector3(1e5, 0, 0) },
      uSunRadius: { value: 696.34 },
      uMoonPosW: { value: new THREE.Vector3(0, 0, 384.4) },
      uMoonRadius: { value: 1.7374 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uCloudsMap;
      uniform float uUseLumaAlpha;
      uniform vec3 uSunPosW;
      uniform float uSunRadius;
      uniform vec3 uMoonPosW;
      uniform float uMoonRadius;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      ${ECLIPSE_SHADOW_GLSL}

      void main() {
        vec4 tex = texture2D(uCloudsMap, vUv);
        float lumaAlpha = smoothstep(0.06, 0.86, tex.r);
        float cloudAlpha = mix(tex.a, lumaAlpha, uUseLumaAlpha);
        if (cloudAlpha < 0.015) discard;

        vec3 N = normalize(vNormalW);
        vec3 L = normalize(uSunPosW - vWorldPos);
        float ndotl = dot(N, L);
        float diffuse = smoothstep(-0.08, 0.25, ndotl);
        float eclipseShadow = computeConicalShadow(
          vWorldPos,
          uSunPosW,
          uSunRadius,
          uMoonPosW,
          uMoonRadius
        );

        float twilight = exp(-pow((ndotl + 0.01) / 0.08, 2.0));
        vec3 cloudCol = vec3(0.96, 0.98, 1.0);
        vec3 col = mix(vec3(0.025, 0.035, 0.06), cloudCol * 1.15, diffuse * eclipseShadow);
        col += vec3(0.95, 0.45, 0.2) * twilight * 0.2 * eclipseShadow;

        gl_FragColor = vec4(col, cloudAlpha * 0.88 * (0.18 + 0.82 * diffuse));
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function createEarthAtmosphereMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {
      uSunPosW: { value: new THREE.Vector3(1e5, 0, 0) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDirW;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uSunPosW;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDirW;

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewDirW);
        vec3 L = normalize(uSunPosW - vWorldPos);

        float rim = pow(clamp(0.65 - dot(N, V), 0.0, 1.0), 4.0);
        float sunMask = smoothstep(-0.25, 0.35, dot(N, L));
        vec3 dayBlue = vec3(0.26, 0.62, 1.0);
        vec3 sunset = vec3(0.95, 0.42, 0.18) * exp(-pow((dot(N, L) + 0.05) / 0.14, 2.0));
        vec3 col = (dayBlue * sunMask + sunset * 0.45) * rim * 0.9;

        gl_FragColor = vec4(col, clamp(rim * sunMask * 0.85, 0.0, 1.0));
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function createMoonSurfaceMaterial(params: {
  albedoMap: THREE.Texture;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlbedoMap: { value: params.albedoMap },
      uSunPosW: { value: new THREE.Vector3(1e5, 0, 0) },
      uSunRadius: { value: 696.34 },
      uEarthPosW: { value: new THREE.Vector3(0, 0, -384.4) },
      uEarthRadius: { value: 6.371 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDirW;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uAlbedoMap;
      uniform vec3 uSunPosW;
      uniform float uSunRadius;
      uniform vec3 uEarthPosW;
      uniform float uEarthRadius;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDirW;

      ${ECLIPSE_SHADOW_GLSL}

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewDirW);
        vec3 L = normalize(uSunPosW - vWorldPos);

        vec3 dPdx = dFdx(vWorldPos);
        vec3 dPdy = dFdy(vWorldPos);
        vec2 dUVdx = dFdx(vUv);
        vec2 dUVdy = dFdy(vUv);
        float hC = texture2D(uAlbedoMap, vUv).r;
        float hU = texture2D(uAlbedoMap, vUv + vec2(0.0007, 0.0)).r;
        float hV = texture2D(uAlbedoMap, vUv + vec2(0.0, 0.0007)).r;
        vec3 bumpN = N;
        float det = dUVdx.x * dUVdy.y - dUVdy.x * dUVdx.y;
        if (abs(det) > 1e-12) {
          vec3 sRaw = (dPdx * dUVdy.y - dPdy * dUVdx.y) * sign(det);
          vec3 tRaw = (-dPdx * dUVdy.x + dPdy * dUVdx.x) * sign(det);
          float sLen = length(sRaw);
          float tLen = length(tRaw);
          if (sLen > 1e-8 && tLen > 1e-8) {
            vec3 S = sRaw / sLen;
            vec3 T = tRaw / tLen;
            bumpN = normalize(N - (S * (hU - hC) + T * (hV - hC)) * 3.8);
          }
        }

        vec3 albedo = pow(texture2D(uAlbedoMap, vUv).rgb, vec3(2.2));
        float ndotl = max(dot(N, L), 0.0);
        float bndotl = max(dot(bumpN, L), 0.0);
        float ndotv = max(dot(N, V), 0.05);
        float regolith = (bndotl / (bndotl + ndotv * 0.42 + 0.07)) * 1.48;
        float lit = smoothstep(0.0, 0.05, ndotl) * regolith;

        float eclipseShadow = computeConicalShadow(
          vWorldPos,
          uSunPosW,
          uSunRadius,
          uEarthPosW,
          uEarthRadius
        );
        float umbraDepth = clamp(1.0 - eclipseShadow, 0.0, 1.0);
        vec3 bloodMoonGlow = albedo * vec3(0.55, 0.13, 0.04) * umbraDepth * smoothstep(0.0, 0.2, ndotl);

        vec3 toEarth = normalize(uEarthPosW - vWorldPos);
        float earthshine = max(dot(N, toEarth), 0.0) * 0.032;

        vec3 finalCol = albedo * (0.008 + earthshine) + albedo * lit * eclipseShadow + bloodMoonGlow;
        gl_FragColor = vec4(finalCol, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

/**
 * Generic photorealistic shader for planets, dwarf planets, and moons.
 * Supports tangent-free relief, atmospheric limb scattering, and planetary ring shadows.
 */
export function createGenericBodyMaterial(params: {
  fallbackMap: THREE.Texture;
  fallbackColor: string;
  roughness: number;
  albedoBoost?: number;
  albedoGamma?: number;
  atmoColor?: string;
  atmoStrength?: number;
  ringMap?: THREE.Texture;
}): THREE.ShaderMaterial {
  const fCol = new THREE.Color(params.fallbackColor);
  const aCol = new THREE.Color(params.atmoColor ?? '#ffffff');
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlbedoMap: { value: params.fallbackMap },
      uHasTexture: { value: 0 },
      uFallbackColor: { value: new THREE.Vector3(fCol.r, fCol.g, fCol.b) },
      uAlbedoBoost: { value: params.albedoBoost ?? 1.0 },
      uAlbedoGamma: { value: params.albedoGamma ?? 2.2 },
      uRoughness: { value: params.roughness },
      uAtmoColor: { value: new THREE.Vector3(aCol.r, aCol.g, aCol.b) },
      uAtmoStrength: { value: params.atmoStrength ?? 0 },
      uSunPosW: { value: new THREE.Vector3(1e5, 0, 0) },
      uHasRing: { value: 0 },
      uRingInner: { value: 1.24 },
      uRingOuter: { value: 2.27 },
      uRingNormalW: { value: new THREE.Vector3(0, 1, 0) },
      uRingCenterW: { value: new THREE.Vector3(0, 0, 0) },
      uRingMap: { value: params.ringMap ?? params.fallbackMap },
      uHasRingTex: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDirW;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uAlbedoMap;
      uniform float uHasTexture;
      uniform vec3 uFallbackColor;
      uniform float uAlbedoBoost;
      uniform float uAlbedoGamma;
      uniform float uRoughness;
      uniform vec3 uAtmoColor;
      uniform float uAtmoStrength;
      uniform vec3 uSunPosW;

      uniform float uHasRing;
      uniform float uRingInner;
      uniform float uRingOuter;
      uniform vec3 uRingNormalW;
      uniform vec3 uRingCenterW;
      uniform sampler2D uRingMap;
      uniform float uHasRingTex;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDirW;

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewDirW);
        vec3 L = normalize(uSunPosW - vWorldPos);

        // Scale-invariant micro-relief derivative for rocky/cratered bodies (works at 6 km -> 70,000 km)
        vec3 bumpN = N;
        if (uRoughness > 0.25 && uHasTexture > 0.5) {
          vec3 dPdx = dFdx(vWorldPos);
          vec3 dPdy = dFdy(vWorldPos);
          vec2 dUVdx = dFdx(vUv);
          vec2 dUVdy = dFdy(vUv);
          float hC = min(texture2D(uAlbedoMap, vUv).r * uAlbedoBoost, 1.0);
          float hU = min(texture2D(uAlbedoMap, vUv + vec2(0.0008, 0.0)).r * uAlbedoBoost, 1.0);
          float hV = min(texture2D(uAlbedoMap, vUv + vec2(0.0, 0.0008)).r * uAlbedoBoost, 1.0);
          float det = dUVdx.x * dUVdy.y - dUVdy.x * dUVdx.y;
          if (abs(det) > 1e-12) {
            vec3 sRaw = (dPdx * dUVdy.y - dPdy * dUVdx.y) * sign(det);
            vec3 tRaw = (-dPdx * dUVdy.x + dPdy * dUVdx.x) * sign(det);
            float sLen = length(sRaw);
            float tLen = length(tRaw);
            if (sLen > 1e-8 && tLen > 1e-8) {
              vec3 S = sRaw / sLen;
              vec3 T = tRaw / tLen;
              bumpN = normalize(N - (S * (hU - hC) + T * (hV - hC)) * (3.6 * uRoughness));
            }
          }
        }

        vec3 rawSrgb = min(texture2D(uAlbedoMap, vUv).rgb * uAlbedoBoost, vec3(1.0));
        vec3 texAlb = pow(rawSrgb, vec3(uAlbedoGamma));
        vec3 albedo = mix(uFallbackColor, texAlb, uHasTexture);

        float ndotl = dot(N, L);
        float bndotl = max(dot(bumpN, L), 0.0);
        float diffuse = smoothstep(-0.05, 0.14, ndotl) * mix(max(ndotl, 0.0), bndotl, 0.55);

        // Ring shadow cast onto planet (Saturn / Uranus)
        float ringShadow = 1.0;
        if (uHasRing > 0.5 && ndotl > -0.02) {
          float denom = dot(L, uRingNormalW);
          if (abs(denom) > 1e-4) {
            float tHit = dot(uRingCenterW - vWorldPos, uRingNormalW) / denom;
            if (tHit > 0.0) {
              vec3 hitPos = vWorldPos + L * tHit;
              float rDist = length(hitPos - uRingCenterW);
              if (rDist > uRingInner && rDist < uRingOuter) {
                float uRing = (rDist - uRingInner) / max(uRingOuter - uRingInner, 1e-4);
                float alphaRing = uHasRingTex > 0.5
                  ? texture2D(uRingMap, vec2(uRing, 0.5)).a
                  : 0.25;
                ringShadow = 1.0 - alphaRing * 0.72;
              }
            }
          }
        }

        // Atmospheric Fresnel limb scattering
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.1);
        float dayLimb = smoothstep(-0.2, 0.35, ndotl);
        vec3 atmo = pow(uAtmoColor, vec3(2.2)) * fresnel * dayLimb * uAtmoStrength;

        float ambientFactor = uAlbedoBoost > 1.5 ? 0.032 : 0.015;
        vec3 ambient = albedo * ambientFactor;
        vec3 litCol = albedo * (diffuse * 1.42) * ringShadow;
        vec3 finalCol = ambient + litCol + atmo * ringShadow;

        gl_FragColor = vec4(finalCol, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function createPlanetaryRingMaterial(params: {
  ringMap: THREE.Texture;
  color: string;
  opacity: number;
}): THREE.ShaderMaterial {
  const col = new THREE.Color(params.color);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uRingMap: { value: params.ringMap },
      uHasTexture: { value: 0 },
      uColor: { value: new THREE.Vector3(col.r, col.g, col.b) },
      uOpacity: { value: params.opacity },
      uSunPosW: { value: new THREE.Vector3(1e5, 0, 0) },
      uPlanetCenterW: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetRadius: { value: 58.232 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uRingMap;
      uniform float uHasTexture;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform vec3 uSunPosW;
      uniform vec3 uPlanetCenterW;
      uniform float uPlanetRadius;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        float u = clamp(vUv.x, 0.0, 1.0);
        vec4 tex = texture2D(uRingMap, vec2(u, 0.5));

        // Procedural delicate bands fallback (used for Uranus faint rings or before load)
        float bands = 0.55 + 0.45 * sin(u * 68.0) * cos(u * 23.0);
        float edgeFade = smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.9, u);
        vec3 procCol = pow(uColor, vec3(2.2)) * (0.75 + 0.35 * bands);
        float procAlpha = bands * edgeFade * uOpacity;

        vec3 ringCol = mix(procCol, pow(tex.rgb, vec3(2.2)), uHasTexture);
        float alpha = mix(procAlpha, tex.a * uOpacity, uHasTexture);
        if (alpha < 0.01) discard;

        // Analytical spherical planet shadow cast across the rings
        vec3 toSun = normalize(uSunPosW - vWorldPos);
        vec3 toPlanet = uPlanetCenterW - vWorldPos;
        float proj = dot(toPlanet, toSun);
        float planetShadow = 1.0;
        if (proj > 0.0) {
          vec3 perp = toPlanet - toSun * proj;
          float dPerp = length(perp);
          planetShadow = smoothstep(uPlanetRadius * 0.96, uPlanetRadius * 1.03, dPerp);
        }

        vec3 shaded = ringCol * (0.03 + 1.25 * planetShadow);
        gl_FragColor = vec4(shaded, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function createMilkyWaySkyboxMaterial(): THREE.ShaderMaterial {
  const gNorth = equatorialToEclipticThreeYUp(192.85948, 27.12825);
  const gCenter = equatorialToEclipticThreeYUp(266.4051, -28.93617);

  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uGalacticNorth: { value: new THREE.Vector3(gNorth.x, gNorth.y, gNorth.z).normalize() },
      uGalacticCenter: { value: new THREE.Vector3(gCenter.x, gCenter.y, gCenter.z).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uGalacticNorth;
      uniform vec3 uGalacticCenter;
      ${SIMPLEX_NOISE_3D}

      void main() {
        vec3 dir = normalize(vDir);
        float galLat = dot(dir, uGalacticNorth);
        float plane = exp(-pow(galLat * 5.6, 2.0));
        float centerProx = max(0.0, dot(dir, uGalacticCenter));
        float core = pow(centerProx, 3.2) * plane;

        float cloud = fbm3(dir * 3.8);
        float dust = smoothstep(-0.08, 0.48, fbm3(dir * 9.5 + vec3(2.4)));

        vec3 deepSpace = vec3(0.005, 0.008, 0.015);
        vec3 bandCol = vec3(0.036, 0.048, 0.082) * plane * (0.52 + 0.55 * cloud);
        vec3 warmCore = vec3(0.068, 0.048, 0.036) * core * 1.4;
        vec3 finalCol = deepSpace + (bandCol + warmCore) * (1.0 - dust * 0.62 * plane);

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

export function createStarfieldMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aSize;
      attribute vec3 aColor;
      varying vec3 vColor;
      uniform float uPixelRatio;

      void main() {
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio;
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vColor;

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float core = exp(-d * d * 24.0);
        float halo = pow(1.0 - d * 2.0, 2.2) * 0.45;
        float alpha = clamp(core + halo, 0.0, 1.0);
        gl_FragColor = vec4(vColor, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}
