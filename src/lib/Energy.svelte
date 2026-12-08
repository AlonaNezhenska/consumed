<script lang="ts">
  import { onMount } from 'svelte';
  import type { EnergyMix } from './energy';

  interface Props {
    mix: EnergyMix;
    /** Called when the user taps the eclipse empty state to add their first item. */
    onadd?: () => void;
    /** Visual size in pixels (default 250). */
    size?: number;
  }
  let { mix, onadd, size = 250 }: Props = $props();

  let canvas = $state<HTMLCanvasElement>();
  let webglFailed = $state(false);
  let reducedMotion = $state(false);

  const VERT = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  // High-contrast organic melting thermal-aura shader inspired by materials/16.55.52.mp4:
  // deep velvet-dark pockets ringed by blazing luminous bands of your 30-day colors.
  const FRAG = `
    precision mediump float;
    varying vec2 v_uv;
    uniform float u_time;
    uniform vec3 u_c0;
    uniform vec3 u_c1;
    uniform vec3 u_c2;
    uniform vec3 u_c3;
    uniform vec4 u_w;

    float metaball(vec2 p, vec2 c, float r) {
      vec2 d = p - c;
      return (r * r) / (dot(d, d) + 0.055);
    }

    void main() {
      vec2 p = v_uv * 2.0 - 1.0;
      float dist = length(p);
      float t = u_time * 0.42;

      // A free-form outline: the edge breathes in and out with layered waves,
      // so the energy is a living blob rather than a circle.
      float ang = atan(p.y, p.x);
      float edge = 0.74
        + 0.10 * sin(3.0 * ang + t * 1.35)
        + 0.06 * sin(5.0 * ang - t * 1.9 + 1.3)
        + 0.045 * sin(2.0 * ang + t * 0.8 + 2.1)
        + 0.03 * sin(7.0 * ang + t * 2.6);
      if (dist > edge + 0.04) discard;

      // Fluid organic warp so blobs stretch, pinch and merge like liquid light
      vec2 q = p;
      q.x += 0.28 * sin(p.y * 2.6 + t * 1.25) + 0.12 * cos(p.x * 3.4 - t * 0.95);
      q.y += 0.28 * cos(p.x * 2.4 - t * 1.1) + 0.12 * sin(p.y * 3.1 + t * 1.38);

      // Four orbiting metaball fields weighted by 30-day consumption
      float m0 = metaball(q, vec2(0.36 * sin(t * 0.85), 0.34 * cos(t * 0.68)), 0.34 + u_w.x * 0.22);
      float m1 = metaball(q, vec2(0.40 * cos(t * 0.74 + 1.8), 0.32 * sin(t * 0.95 + 0.7)), 0.30 + u_w.y * 0.20);
      float m2 = metaball(q, vec2(0.34 * sin(t * 0.66 + 3.6), 0.40 * cos(t * 0.58 + 2.4)), 0.28 + u_w.z * 0.18);
      float m3 = metaball(q, vec2(0.28 * cos(t * 0.55 + 5.1), 0.28 * sin(t * 0.82 + 4.0)), 0.26 + u_w.w * 0.16);

      float field = m0 + m1 + m2 + m3;

      // Chromatic ring mapping: concentric bands around each blob create the
      // glowing lime / violet / crimson / cream aura look from the reference video.
      vec3 baseCol = (u_c0 * m0 + u_c1 * m1 + u_c2 * m2 + u_c3 * m3) / (field + 0.001);

      // Bright cream-white energy ridge between blobs
      float ridge = exp(-pow((field - 2.35) * 1.35, 2.0));
      // Saturated halo ring
      float halo = exp(-pow((field - 1.55) * 1.5, 2.0));
      // Deep velvety core pocket inside high-density blobs
      float coreDark = smoothstep(2.9, 4.8, field);

      vec3 col = baseCol * 1.15;
      col = mix(col, u_c2 * 1.25 + vec3(0.06), halo * 0.55);
      col = mix(col, vec3(0.98, 0.95, 0.88), ridge * 0.62);
      col = mix(col, vec3(0.05, 0.03, 0.07) + baseCol * 0.18, coreDark * 0.82);

      // Subtle atmospheric glow towards the wobbling edge
      float edgeGlow = smoothstep(edge * 0.6, edge, dist);
      col = mix(col, u_c0 * 0.85 + u_c3 * 0.25, edgeGlow * 0.25);

      // Soft feathered blob silhouette
      float alpha = 1.0 - smoothstep(edge - 0.07, edge + 0.03, dist);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const getMix = () => mix;

  onMount(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = mq.matches;
    const onMq = (e: MediaQueryListEvent) => (reducedMotion = e.matches);
    mq.addEventListener('change', onMq);

    let raf = 0;
    let gl: WebGLRenderingContext | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uC0: WebGLUniformLocation | null = null;
    let uC1: WebGLUniformLocation | null = null;
    let uC2: WebGLUniformLocation | null = null;
    let uC3: WebGLUniformLocation | null = null;
    let uW: WebGLUniformLocation | null = null;
    let startTime = performance.now();

    function initWebGL(el: HTMLCanvasElement): boolean {
      gl = el.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'low-power' });
      if (!gl) return false;

      const compile = (type: number, src: string) => {
        const s = gl!.createShader(type);
        if (!s) return null;
        gl!.shaderSource(s, src);
        gl!.compileShader(s);
        if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) {
          gl!.deleteShader(s);
          return null;
        }
        return s;
      };

      const vs = compile(gl.VERTEX_SHADER, VERT);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG);
      if (!vs || !fs) return false;

      const prog = gl.createProgram();
      if (!prog) return false;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;

      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      uTime = gl.getUniformLocation(prog, 'u_time');
      uC0 = gl.getUniformLocation(prog, 'u_c0');
      uC1 = gl.getUniformLocation(prog, 'u_c1');
      uC2 = gl.getUniformLocation(prog, 'u_c2');
      uC3 = gl.getUniformLocation(prog, 'u_c3');
      uW = gl.getUniformLocation(prog, 'u_w');
      return true;
    }

    function drawFrame(tSeconds: number) {
      const m = getMix();
      if (!gl || !canvas || m.empty) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const px = Math.round(size * 1.18 * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }
      gl.viewport(0, 0, px, px);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uTime, tSeconds);
      gl.uniform3fv(uC0, m.colors[0]);
      gl.uniform3fv(uC1, m.colors[1]);
      gl.uniform3fv(uC2, m.colors[2]);
      gl.uniform3fv(uC3, m.colors[3]);
      gl.uniform4fv(uW, m.weights);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function tickLoop(now: number) {
      if (document.hidden || reducedMotion || getMix().empty) {
        raf = 0;
        return;
      }
      drawFrame((now - startTime) / 1000);
      raf = requestAnimationFrame(tickLoop);
    }

    function startOrDraw() {
      if (getMix().empty || !canvas) return;
      if (!gl && !webglFailed) {
        if (!initWebGL(canvas)) {
          webglFailed = true;
          return;
        }
      }
      if (reducedMotion) {
        drawFrame(2.4);
        return;
      }
      if (!document.hidden && !raf) {
        raf = requestAnimationFrame(tickLoop);
      }
    }

    const onVisibility = () => {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else {
        startOrDraw();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const interval = setInterval(() => {
      if (!getMix().empty && canvas && !gl && !webglFailed) startOrDraw();
      else if (reducedMotion && gl && !getMix().empty) drawFrame(2.4);
    }, 300);

    startOrDraw();

    return () => {
      clearInterval(interval);
      if (raf) cancelAnimationFrame(raf);
      mq.removeEventListener('change', onMq);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });

  const fallbackGradient = $derived(
    `radial-gradient(circle at 38% 36%, #140f1c 0%, ${mix.hexes[0]} 34%, ${mix.hexes[2]} 58%, ${mix.hexes[1]} 78%, ${mix.hexes[3]} 100%)`,
  );
</script>

<div class="energy-wrap" class:floating={!mix.empty} class:empty={mix.empty} style:--energy-size={`${size}px`}>
  {#if mix.empty}
    <!-- A crisp sphere drifting over a slow, liquid field of colour (materials/16.55.48.mp4, 16.55.56.mp4). -->
    <div class="eclipse-stage">
      <div class="eclipse-field" aria-hidden="true">
        <span class="flow flow-a"></span>
        <span class="flow flow-b"></span>
      </div>
      <div class="eclipse-sphere" role="img" aria-label={mix.description}></div>
      {#if onadd}
        <button type="button" class="eclipse-cta" onclick={onadd}>
          Add your first item
        </button>
      {/if}
    </div>
  {:else if webglFailed}
    <div
      class="orb fallback"
      class:still={reducedMotion}
      style:background={fallbackGradient}
      role="img"
      aria-label={mix.description}
    ></div>
  {:else}
    <div class="orb-halo" style:background={fallbackGradient} aria-hidden="true"></div>
    <canvas bind:this={canvas} class="orb" width={size} height={size} aria-label={mix.description}></canvas>
  {/if}
</div>

<style>
  .energy-wrap {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--energy-size);
    height: var(--energy-size);
    user-select: none;
  }

  /* The empty state is a framed picture, so it can take more of the screen. */
  .energy-wrap.empty {
    width: min(86vw, 420px, 62dvh);
    height: auto;
    aspect-ratio: 5 / 6;
  }

  /* The energy drifts and turns a little, as if floating. */
  .energy-wrap.floating {
    animation: float 11s ease-in-out infinite;
  }

  @keyframes float {
    0% { transform: translate(0, 0) rotate(0deg); }
    25% { transform: translate(5%, -6%) rotate(6deg); }
    50% { transform: translate(-3%, -2%) rotate(-4deg); }
    75% { transform: translate(-6%, 5%) rotate(3deg); }
    100% { transform: translate(0, 0) rotate(0deg); }
  }

  .orb {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
    filter: blur(1px) saturate(1.25) contrast(1.08);
  }

  canvas.orb {
    /* Room for the wobbling edge to reach past where a circle would end. */
    width: 118%;
    height: 118%;
    margin: -9%;
  }

  .orb-halo {
    position: absolute;
    inset: -18%;
    border-radius: 46% 54% 58% 42% / 52% 40% 60% 48%;
    opacity: 0.4;
    filter: blur(36px) saturate(1.3);
    pointer-events: none;
    animation: morph 9s ease-in-out infinite alternate;
  }

  @keyframes morph {
    0% { border-radius: 46% 54% 58% 42% / 52% 40% 60% 48%; }
    50% { border-radius: 60% 40% 44% 56% / 42% 58% 44% 56%; }
    100% { border-radius: 40% 60% 52% 48% / 58% 46% 54% 42%; }
  }

  .fallback {
    border-radius: 46% 54% 58% 42% / 52% 40% 60% 48%;
    box-shadow:
      inset 0 0 42px rgb(10 6 18 / 0.55),
      0 0 54px rgb(124 58 237 / 0.3);
    animation:
      breathe 9s ease-in-out infinite alternate,
      morph 6s ease-in-out infinite alternate;
  }

  .fallback.still {
    animation: none;
  }

  @keyframes breathe {
    from { transform: scale(0.96) rotate(0deg); }
    to { transform: scale(1.04) rotate(22deg); }
  }

  /* M11 #60: empty state, after materials/16.55.48.mp4 and 16.55.56.mp4: a crisp sphere
     with a thin bright rim, drifting over a flowing field of vertical colour bands.
     The palette moves slowly through the five moods of the reference. */
  @property --f1 { syntax: '<color>'; inherits: true; initial-value: #e2541c; }
  @property --f2 { syntax: '<color>'; inherits: true; initial-value: #c23ab0; }
  @property --f3 { syntax: '<color>'; inherits: true; initial-value: #f1dcef; }
  @property --s1 { syntax: '<color>'; inherits: true; initial-value: #3b2c8c; }
  @property --s2 { syntax: '<color>'; inherits: true; initial-value: #141a4e; }
  @property --rim { syntax: '<color>'; inherits: true; initial-value: #ff6a3c; }

  .eclipse-stage {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: 28px;
    isolation: isolate;
    box-shadow: 0 24px 60px rgb(20 10 30 / 0.22);
    animation: moods 40s ease-in-out infinite;
  }

  .eclipse-stage > * {
    grid-area: 1 / 1;
  }

  .eclipse-field {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, var(--f1) 0%, var(--f1) 18%, var(--f2) 55%, var(--f3) 88%);
  }

  /* Soft vertical bands that sway, so the field reads as liquid rather than a flat gradient. */
  .flow {
    position: absolute;
    top: -20%;
    bottom: -20%;
    width: 46%;
    border-radius: 50%;
    filter: blur(28px);
  }

  .flow-a {
    left: 8%;
    background: var(--f2);
    opacity: 0.75;
    animation: sway 17s ease-in-out infinite alternate;
  }

  .flow-b {
    right: -6%;
    background: var(--f3);
    opacity: 0.7;
    animation: sway 23s ease-in-out -7s infinite alternate-reverse;
  }

  .eclipse-sphere {
    position: relative;
    width: 58%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle at 64% 70%, var(--s2) 0%, var(--s1) 78%);
    box-shadow:
      0 0 0 1.5px var(--rim),
      0 0 22px 3px color-mix(in srgb, var(--rim) 55%, transparent),
      0 18px 40px rgb(10 6 20 / 0.28);
    animation: drift 19s ease-in-out infinite alternate;
  }

  .eclipse-cta {
    position: relative;
    z-index: 2;
    align-self: end;
    margin-bottom: 9%;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid rgb(255 255 255 / 0.4);
    border-radius: var(--radius-pill);
    background: rgb(16 14 20 / 0.62);
    color: #fff;
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
    backdrop-filter: blur(10px);
  }

  .eclipse-cta:hover {
    background: rgb(16 14 20 / 0.82);
  }

  @keyframes sway {
    from { transform: translateX(-14%) scaleX(0.85); }
    to { transform: translateX(18%) scaleX(1.15); }
  }

  @keyframes drift {
    from { transform: translate(-10%, -8%); }
    to { transform: translate(9%, -2%); }
  }

  @keyframes moods {
    0%, 100% { --f1: #e2541c; --f2: #c23ab0; --f3: #f1dcef; --s1: #3b2c8c; --s2: #141a4e; --rim: #ff6a3c; }
    20% { --f1: #f3d4e4; --f2: #d8661e; --f3: #f3d4e4; --s1: #e8a33a; --s2: #c0571c; --rim: #fff4e6; }
    40% { --f1: #4d6fc4; --f2: #8e3aa6; --f3: #f07a2a; --s1: #a6cf3c; --s2: #e4ef5a; --rim: #fff7b0; }
    60% { --f1: #e8705c; --f2: #e9d64c; --f3: #86bf4a; --s1: #2f3d2c; --s2: #e48ab4; --rim: #d8f05a; }
    80% { --f1: #a9e4cd; --f2: #7d8b85; --f3: #b4ead6; --s1: #9b6a28; --s2: #d4923a; --rim: #ffffff; }
  }

  @media (prefers-reduced-motion: reduce) {
    .eclipse-stage,
    .eclipse-sphere,
    .flow,
    .fallback,
    .orb-halo,
    .energy-wrap.floating {
      animation: none;
    }
  }
</style>
