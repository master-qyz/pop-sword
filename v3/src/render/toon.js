// 卡通材质：三阶光照 + 逐实例切割平面 + 受击闪白 + 屏幕空间描边。
// 切割原理：片元按局部平面丢弃一侧；露出的背面用纯色 cut 填充，看起来就是实心切口。
import * as THREE from 'three';

const ramp = new Uint8Array([120, 120, 178, 178, 255, 255, 255, 255]);
export const gradientMap = new THREE.DataTexture(ramp, ramp.length, 1, THREE.RedFormat);
gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
gradientMap.needsUpdate = true;

const INK = new THREE.Color(0x1d1238);
/** 全局共享 uniform：描边像素宽、视口、时间 */
export const shared = {
  uOutPx: { value: 2.2 },
  uView: { value: new THREE.Vector2(1280, 720) },
  uTime: { value: 0 },
};

const VERT_DECL = /* glsl */`
  attribute vec4 aPlane; attribute float aFlash;
  varying vec3 vLocal; varying vec4 vPlane; varying float vFlash;
`;
const FRAG_DECL = /* glsl */`
  varying vec3 vLocal; varying vec4 vPlane; varying float vFlash;
  uniform vec3 uCut;
`;

/** 逐实例可切割的卡通材质 */
export function sliceToon({ cut = 0xff5d73, emissive = 0x000000 } = {}) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap, side: THREE.DoubleSide, emissive });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCut = { value: new THREE.Color(cut) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>' + VERT_DECL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLocal = position; vPlane = aPlane; vFlash = aFlash;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + FRAG_DECL)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (dot(vLocal, vPlane.xyz) > vPlane.w) discard;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        if (!gl_FrontFacing) gl_FragColor.rgb = uCut;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), clamp(vFlash, 0.0, 1.0));`);
  };
  m.customProgramCacheKey = () => 'sliceToon';
  return m;
}

export function sliceDepth() {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPlane; varying vec3 vLocal; varying vec4 vPlane;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLocal = position; vPlane = aPlane;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal; varying vec4 vPlane;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (dot(vLocal, vPlane.xyz) > vPlane.w) discard;');
  };
  m.customProgramCacheKey = () => 'sliceDepth';
  return m;
}

/** 描边材质（反转外壳，屏幕空间恒定像素宽）。sliced: 是否带切割属性；bias: 描边壳往后退多少米，按米计才不会在远镜头下沉到地里 */
export function outlineMat({ sliced = false, color = INK, width = 1, bias = 0.06 } = {}) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uOutPx: shared.uOutPx, uView: shared.uView, uColor: { value: new THREE.Color(color) }, uW: { value: width }, uBias: { value: bias } },
    vertexShader: /* glsl */`
      attribute vec3 aSmooth;
      uniform float uOutPx, uW, uBias; uniform vec2 uView;
      ${sliced ? 'attribute vec4 aPlane; varying vec3 vLocal; varying vec4 vPlane;' : ''}
      void main() {
        mat4 mm = modelMatrix;
        #ifdef USE_INSTANCING
          mm = modelMatrix * instanceMatrix;
        #endif
        ${sliced ? 'vLocal = position; vPlane = aPlane;' : ''}
        vec4 mv = viewMatrix * mm * vec4(position, 1.0), cp = projectionMatrix * mv, cq = projectionMatrix * (mv + vec4(0.0, 0.0, -uBias, 0.0));
        vec3 n = mat3(viewMatrix) * mat3(mm) * aSmooth;
        vec2 d = n.xy; float l = length(n) + 1e-5; float k = length(d) / l;
        d = d / (length(d) + 1e-5);
        cp.xy += d * smoothstep(0.0, 0.25, k) * uOutPx * uW * 2.0 / uView * cp.w;
        cp.z = cq.z / cq.w * cp.w;
        gl_Position = cp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      ${sliced ? 'varying vec3 vLocal; varying vec4 vPlane;' : ''}
      void main() {
        ${sliced ? 'if (dot(vLocal, vPlane.xyz) > vPlane.w) discard;' : ''}
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return m;
}

/**
 * 透视剪影：被别的东西挡在后面时才显形的纯色影子，画在挡它的东西之后、本体之前。
 * near：挡在身前这么多米以内的不算（脚边的草、手里的剑）；fat 往外胖几个像素，胖一圈的那层当描边
 */
export function ghostMat(color, fat = 0, near = 1.3) {
  return new THREE.ShaderMaterial({
    depthFunc: THREE.GreaterDepth, depthWrite: false, uniforms: { uOutPx: shared.uOutPx, uView: shared.uView, uColor: { value: new THREE.Color(color) }, uFat: { value: fat }, uNear: { value: near } },
    vertexShader: /* glsl */`
      attribute vec3 aSmooth; uniform float uOutPx, uFat, uNear; uniform vec2 uView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0), cp = projectionMatrix * mv, cq = projectionMatrix * (mv + vec4(0.0, 0.0, uNear, 0.0));
        vec2 d = (mat3(modelViewMatrix) * aSmooth).xy; cp.xy += d / (length(d) + 1e-5) * uOutPx * uFat * 2.0 / uView * cp.w;
        cp.z = cq.z / cq.w * cp.w; gl_Position = cp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** 普通（非实例化）卡通材质，带 uFlash 受击闪白；用于主角 / Boss 等层级模型 */
export function toonMat({ emissive = 0x000000, emissiveIntensity = 1, side = THREE.FrontSide, transparent = false, opacity = 1 } = {}) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap, emissive, emissiveIntensity, side, transparent, opacity });
  m.userData.flash = { value: 0 };
  m.userData.flashColor = { value: new THREE.Color(1, 1, 1) };
  m.userData.cutFill = { value: new THREE.Vector4(0, 0, 0, 0) }; // rgb + 开关；切开后填充背面
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlash = m.userData.flash;
    s.uniforms.uFlashC = m.userData.flashColor;
    s.uniforms.uCutFill = m.userData.cutFill;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFlash; uniform vec3 uFlashC; uniform vec4 uCutFill;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n if (uCutFill.w > 0.5 && !gl_FrontFacing) gl_FragColor.rgb = uCutFill.rgb;\n gl_FragColor.rgb = mix(gl_FragColor.rgb, uFlashC, clamp(uFlash, 0.0, 1.0));');
  };
  m.customProgramCacheKey = () => 'toonFlash';
  return m;
}

const sharedOutline = outlineMat();
/** 由 merge() 几何体生成带描边的卡通 Mesh（层级模型用）。共享 mat 便于整体闪白 */
export function toonMesh(geo, { mat = toonMat(), outline = true, shadow = true } = {}) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = shadow;
  if (outline) {
    const o = new THREE.Mesh(geo, outline === true ? sharedOutline : outline);
    o.userData.outline = true;
    mesh.add(o);
  }
  return mesh;
}
