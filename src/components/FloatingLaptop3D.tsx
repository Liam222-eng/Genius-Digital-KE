import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { buildRealisticLaptop } from './laptop3d/buildLaptop';
import { OFFICIAL_LOGO_WHITE_URL } from './BrandMark';

/**
 * Graceful non-WebGL fallback displaying the Genius Digital business dashboard
 * inside a crisp dark metallic frame with clearly labeled demonstration data.
 */
function LaptopFallback() {
  return (
    <div className="relative w-full max-w-[600px] mx-auto px-2 py-4">
      <div
        className="relative rounded-t-2xl p-2.5 sm:p-3 border border-[#3B5966]/80 shadow-[0_24px_65px_-20px_rgba(0,0,0,0.85),0_0_48px_-14px_rgba(0, 246, 197,0.3)]"
        style={{
          background:
            'linear-gradient(145deg, #2C414E 0%, #10202D 45%, #071420 100%)',
        }}
      >
        <div className="rounded-lg bg-[#091929] border border-[#16404A] overflow-hidden">
          <div className="px-4 py-2.5 bg-[#091929] border-b border-[#16404A] flex items-center justify-between gap-2">
            <img
              src={OFFICIAL_LOGO_WHITE_URL}
              alt="Genius Digital"
              className="h-4 w-auto object-contain"
              draggable={false}
            />
            <span className="text-[10px] font-mono text-[#AABBC7]">
              DEMONSTRATION DATA
            </span>
          </div>

          <div className="p-4 space-y-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'Revenue (Demo)', value: 'KES 1.84M' },
                { label: 'Completed', value: '24' },
                { label: 'Active', value: '7' },
                { label: 'Pending Quotes', value: '5' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-2.5 rounded-lg bg-[#0F2532] border border-[#16404A]"
                >
                  <p className="text-[10px] text-[#AABBC7]">{stat.label}</p>
                  <p className="text-sm font-bold text-[#F4F7FA] tabular-nums mt-0.5">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-lg bg-[#0F2532] border border-[#16404A]">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-[#F4F7FA]">
                  Revenue &amp; Quotations (Sample)
                </p>
                <span className="text-[10px] font-mono text-[#00F6C5]">
                  Jul – Dec 2026
                </span>
              </div>
              <svg
                viewBox="0 0 320 74"
                className="w-full h-16"
                fill="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="gdFallbackArea" x1="0" y1="0" x2="0" y2="74">
                    <stop offset="0%" stopColor="#00F6C5" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#00F6C5" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[18, 38, 58].map((y) => (
                  <line
                    key={y}
                    x1="0"
                    y1={y}
                    x2="320"
                    y2={y}
                    stroke="#16404A"
                    strokeDasharray="3 4"
                  />
                ))}
                <path
                  d="M8 58 C48 48, 72 44, 112 46 C152 48, 178 28, 224 24 C264 20, 290 12, 312 10 L312 74 L8 74 Z"
                  fill="url(#gdFallbackArea)"
                />
                <path
                  d="M8 58 C48 48, 72 44, 112 46 C152 48, 178 28, 224 24 C264 20, 290 12, 312 10"
                  stroke="#00F6C5"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx="312" cy="10" r="3.5" fill="#091929" stroke="#00F6C5" strokeWidth="2" />
              </svg>
            </div>

            <div className="space-y-1.5 text-[11px]">
              {[
                { ref: 'INV-2041', client: 'Kilimani Bistro', amount: 'KES 145,000', status: 'Paid' },
                { ref: 'INV-2040', client: 'Amani Clinic', amount: 'KES 92,000', status: 'Paid' },
                { ref: 'QT-1182', client: 'Grace Chapel', amount: 'KES 68,500', status: 'Pending' },
              ].map((tx) => (
                <div
                  key={tx.ref}
                  className="flex items-center justify-between gap-2 py-1.5 border-b border-[#16404A]/70 last:border-b-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[#00F6C5]">{tx.ref}</span>
                    <span className="text-[#F4F7FA] truncate">{tx.client}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-[#F4F7FA]">{tx.amount}</span>
                    <span className="text-[#AABBC7]">{tx.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div
        className="-mx-3 sm:-mx-5 h-3.5 rounded-b-xl border border-[#3C5B69]/70 shadow-[0_14px_34px_-10px_rgba(0,0,0,0.9)]"
        style={{
          background:
            'linear-gradient(90deg, #10202C 0%, #3F5E6E 24%, #5A7B8B 50%, #3F5E6E 76%, #10202C 100%)',
        }}
      />
      <p className="text-center text-[11px] text-[#7E98A6] mt-3">
        Illustrative sample dashboard figures shown for preview.
      </p>
    </div>
  );
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl'),
    );
  } catch {
    return false;
  }
}

/**
 * Real-time Three.js 3D hero laptop for the right side of the Genius Digital homepage.
 * Displays a realistic anodized aluminum unibody laptop at a three-quarter viewing
 * angle with a crisp live business dashboard screen, subtle Electric Cyan rim lighting,
 * studio reflections, smooth floating motion, and pointer-reactive 3D tilt.
 */
export function FloatingLaptop3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    if (!supportsWebGL()) {
      setWebglUnavailable(true);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL();
    const reducedMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute(
      'aria-label',
      'Interactive 3D laptop displaying the Genius Digital business dashboard interface',
    );
    container.innerHTML = '';
    container.appendChild(canvas);

    // Scene & Camera
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 16 / 10, 0.1, 40);

    // Mandatory procedural studio environment reflections for metallic PBR surfaces
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Balanced studio lighting rig with subtle Electric Cyan edge highlights
    const hemiLight = new THREE.HemisphereLight(0xcbe8f5, 0x091929, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.3);
    keyLight.position.set(4.5, 6.2, 5.4);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 20;
      keyLight.shadow.camera.left = -3.8;
      keyLight.shadow.camera.right = 3.8;
      keyLight.shadow.camera.top = 3.8;
      keyLight.shadow.camera.bottom = -3.8;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    // Soft cool fill opposite key light
    const fillLight = new THREE.DirectionalLight(0xa5d9ea, 0.9);
    fillLight.position.set(-5.0, 2.6, 3.8);
    scene.add(fillLight);

    // Electric Cyan back/rim lights tracing the anodized aluminum bevels
    const cyanRimRight = new THREE.DirectionalLight(0x00f6d5, 1.55);
    cyanRimRight.position.set(4.2, 2.0, -3.5);
    scene.add(cyanRimRight);

    const cyanRimLeft = new THREE.DirectionalLight(0x00bfa5, 1.15);
    cyanRimLeft.position.set(-4.6, 0.8, -2.6);
    scene.add(cyanRimLeft);

    // Subtle soft cyan glow bounce illuminating keyboard & lower bezel edge
    const cyanEdgePoint = new THREE.PointLight(0x00f6d5, 2.2, 8.5, 2);
    cyanEdgePoint.position.set(0.4, -0.35, 2.2);
    scene.add(cyanEdgePoint);

    // Studio softbox area lights for realistic metallic edge highlights (GPU only)
    let softboxTop: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softboxTop = new THREE.RectAreaLight(0xeef9ff, 3.2, 5.2, 2.0);
      softboxTop.position.set(-1.2, 4.4, 3.2);
      softboxTop.lookAt(0, 0.2, 0);
      scene.add(softboxTop);
    }

    // Build genuine multi-part 3D laptop
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    let renderBusy = false;
    let renderDirty = false;
    let frameId = 0;
    let isDisposed = false;
    let contextLost = false;

    const requestStaticRender = () => {
      if (isDisposed || contextLost) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (isDisposed || contextLost) return;
        renderDirty = false;
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestStaticRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const laptop = buildRealisticLaptop(maxAnisotropy, () => {
      if (reducedMotion) requestStaticRender();
    });

    // Flattering three-quarter hero angle facing slightly inward toward the visitor & headline
    const baseYaw = -0.37;
    const basePitch = 0.22;
    const baseRoll = -0.025;
    laptop.root.rotation.set(basePitch, baseYaw, baseRoll);
    scene.add(laptop.root);

    // Pre-compile shaders on real GPUs to prevent first-frame hitch
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Responsive camera framing so laptop fills the right hero cleanly on all viewports
    const updateSize = () => {
      if (isDisposed) return;
      const rect = container.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      camera.aspect = w / h;

      // Adapt distance & subtle horizontal centering based on viewport width/aspect
      if (w < 460) {
        camera.fov = 38;
        camera.position.set(0, 0.72, 6.45);
        laptop.root.scale.setScalar(0.92);
      } else if (w < 680) {
        camera.fov = 35;
        camera.position.set(0.05, 0.68, 6.25);
        laptop.root.scale.setScalar(0.98);
      } else {
        camera.fov = 32;
        camera.position.set(-0.08, 0.64, 6.55);
        laptop.root.scale.setScalar(1.04);
      }
      camera.lookAt(0, -0.02, 0.12);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);

      if (reducedMotion) {
        requestStaticRender();
      }
    };

    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);
    updateSize();

    // Pointer-reactive subtle 3D tilt (clamped for calm, premium feel)
    const targetTilt = { x: 0, y: 0 };
    const currentTilt = { x: 0, y: 0 };
    const glareMat = laptop.glareMesh.material as THREE.MeshBasicMaterial;
    const shadowMat = laptop.shadowPlane.material as THREE.MeshBasicMaterial;

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      targetTilt.y = THREE.MathUtils.clamp(nx * 0.16, -0.18, 0.18);
      targetTilt.x = THREE.MathUtils.clamp(ny * 0.085, -0.09, 0.09);
    };

    const onPointerLeave = () => {
      targetTilt.x = 0;
      targetTilt.y = 0;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
    };

    const onContextRestored = () => {
      contextLost = false;
      if (reducedMotion) {
        requestStaticRender();
      } else {
        lastTs = performance.now();
        frameId = window.requestAnimationFrame(tick);
      }
    };

    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    // Paced software-WebGL scheduling helper (avoids main-thread starvation)
    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (isDisposed || contextLost) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let elapsedSec = 0;
    let lastTs = performance.now();
    let hidden = document.hidden;

    const tick = () => {
      if (isDisposed || contextLost || hidden) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      elapsedSec += dt;

      // Smooth exponential damping for pointer-reactive tilt
      currentTilt.x = THREE.MathUtils.damp(currentTilt.x, targetTilt.x, 4.2, dt);
      currentTilt.y = THREE.MathUtils.damp(currentTilt.y, targetTilt.y, 4.2, dt);

      // Gentle floating vertical motion & ultra-subtle breathing rotation
      const bob = Math.sin(elapsedSec * 1.1) * 0.085;
      const breatheYaw = Math.sin(elapsedSec * 0.58) * 0.038;
      const breathePitch = Math.cos(elapsedSec * 0.48) * 0.016;
      const breatheRoll = Math.sin(elapsedSec * 0.42) * 0.008;

      laptop.bodyGroup.position.y = -0.58 + bob;
      laptop.root.rotation.y = baseYaw + breatheYaw + currentTilt.y;
      laptop.root.rotation.x = basePitch + breathePitch + currentTilt.x;
      laptop.root.rotation.z = baseRoll + breatheRoll;

      // Keep shadow plane anchored below while subtly reacting to float height
      const shadowScale = 1.0 - bob * 0.48;
      laptop.shadowPlane.scale.set(shadowScale, 1, shadowScale);
      shadowMat.opacity = 0.88 - bob * 0.65;

      // Natural subtle sheen shift across glass display as laptop tilts
      glareMat.opacity = THREE.MathUtils.clamp(
        0.34 + (currentTilt.y * 0.32) + Math.sin(elapsedSec * 0.8) * 0.05,
        0.22,
        0.52,
      );

      // Subtle breathing cyan glow pulse on edge point light (physical bounce)
      cyanEdgePoint.intensity = 2.0 + Math.sin(elapsedSec * 1.4) * 0.28;

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = window.requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      hidden = document.hidden;
      if (hidden) {
        window.cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
      } else if (!reducedMotion && !contextLost && !isDisposed) {
        lastTs = performance.now();
        frameId = window.requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (reducedMotion) {
      requestStaticRender();
    } else {
      frameId = window.requestAnimationFrame(tick);
    }

    return () => {
      isDisposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      laptop.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  if (webglUnavailable) {
    return <LaptopFallback />;
  }

  return (
    <div className="relative w-full h-[310px] sm:h-[390px] md:h-[440px] lg:h-[520px] select-none">
      {/* Subtle Electric Cyan atmospheric glow behind the 3D laptop */}
      <div
        className="pointer-events-none absolute inset-4 sm:inset-8 rounded-full blur-3xl opacity-75"
        style={{
          background:
            'radial-gradient(ellipse at 54% 48%, rgba(0, 246, 197, 0.24) 0%, rgba(0, 191, 165, 0.11) 42%, transparent 72%)',
        }}
        aria-hidden="true"
      />
      {/* Isolated dedicated WebGL canvas mount */}
      <div
        ref={mountRef}
        className="relative z-10 w-full h-full"
      />
    </div>
  );
}
