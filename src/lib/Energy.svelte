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

  // Energy ball shader inspired by materials/16.55.52.mp4:
  // luminous bands of your 30-day colors, glowing brighter where they gather (never dark).
  const FRAG = `
    precision mediump float;
    varying vec2 v_uv;
    uniform float u_time;
    uniform vec3 u_c0;
    uniform vec3 u_c1;
    uniform vec3 u_c2;
    uniform vec3 u_c3;
    uniform vec4 u_w;
    uniform float u_dark;

    float metaball(vec2 p, vec2 c, float r) {
      vec2 d = p - c;
      return (r * r) / (dot(d, d) + 0.055);
    }

    void main() {
      vec2 p = v_uv * 2.0 - 1.0;
      float dist = length(p);
      float t = u_time * 0.42;

      // A ball: a crisp round edge, the colours flowing inside it.
      float ang = atan(p.y, p.x);
      float edge = 0.86;
      if (dist > edge + 0.01) discard;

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
      // Where the colours gather most, they glow: a soft, pale, bright core.
      float core = smoothstep(2.9, 4.8, field);

      vec3 col = baseCol * 1.15;
      col = mix(col, u_c2 * 1.25 + vec3(0.06), halo * 0.55);
      col = mix(col, vec3(0.98, 0.95, 0.88), ridge * 0.62);
      col = mix(col, mix(baseCol, vec3(1.0, 0.98, 0.95), 0.6), core * 0.55);

      // Sphere shading: lit from the upper left, darker towards the lower right.
      float r = dist / edge;
      vec3 n = vec3(p / edge, sqrt(max(0.0, 1.0 - r * r)));
      float lit = clamp(dot(n, normalize(vec3(-0.45, 0.5, 0.75))), 0.0, 1.0);
      // Gentle: the far side only dims a little, so no muddy shadow.
      col *= 0.86 + 0.24 * lit;
      // A soft highlight where the light falls.
      float spec = pow(clamp(dot(n, normalize(vec3(-0.5, 0.55, 0.9))), 0.0, 1.0), 18.0);
      col += vec3(1.0) * spec * 0.28;
      // A thin bright rim, like light catching the edge of a sphere.
      float rimBand = smoothstep(edge - 0.06, edge - 0.008, dist);
      vec3 rimCol = mix(u_c0, u_c3, 0.5 + 0.5 * sin(ang * 2.0 + t * 0.7));
      rimCol = mix(rimCol, u_c1, 0.5 + 0.5 * sin(ang * 3.0 - t * 0.5 + 1.7));
      col += rimCol * rimBand * 0.55;

      float alpha = 1.0 - smoothstep(edge - 0.008, edge + 0.006, dist);

      // Nothing logged yet: the same living shape, but nearly black, with only a
      // dim light catching the rim, like an eclipse.
      if (u_dark > 0.5) {
        vec3 dark = vec3(0.026, 0.022, 0.038) + baseCol * 0.03 * smoothstep(0.0, 4.0, field);
        dark += baseCol * ridge * 0.04;
        dark *= 0.7 + 0.5 * lit;
        float glow = smoothstep(edge - 0.2, edge - 0.01, dist);
        dark += rimCol * (glow * glow * 0.2 + rimBand * 0.22);
        col = dark;
      }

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
    let uDark: WebGLUniformLocation | null = null;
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
      uDark = gl.getUniformLocation(prog, 'u_dark');
      return true;
    }

    function drawFrame(tSeconds: number) {
      const m = getMix();
      if (!gl || !canvas) return;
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
      gl.uniform1f(uDark, m.empty ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function tickLoop(now: number) {
      if (document.hidden || reducedMotion) {
        raf = 0;
        return;
      }
      drawFrame((now - startTime) / 1000);
      raf = requestAnimationFrame(tickLoop);
    }

    function startOrDraw() {
      if (!canvas) return;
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
      if (canvas && !gl && !webglFailed) startOrDraw();
      else if (reducedMotion && gl) drawFrame(2.4);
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
    mix.empty
      ? `radial-gradient(circle at 50% 50%, #08070c 0%, #08070c 60%, ${mix.hexes[0]}66 84%, ${mix.hexes[3]}22 94%, transparent 100%)`
      : `radial-gradient(circle at 38% 36%, #fffaf2 0%, ${mix.hexes[0]} 30%, ${mix.hexes[2]} 58%, ${mix.hexes[1]} 78%, ${mix.hexes[3]} 100%)`,
  );
</script>

<div class="energy-wrap" class:floating={!mix.empty} class:empty={mix.empty} style:--energy-size={`${size}px`}>
  {#if webglFailed}
    <div
      class="orb fallback"
      class:still={reducedMotion}
      style:background={fallbackGradient}
      role="img"
      aria-label={mix.description}
    ></div>
  {:else}
    {#if !mix.empty}
      <div class="orb-halo" style:background={fallbackGradient} aria-hidden="true"></div>
    {/if}
    <canvas bind:this={canvas} class="orb" width={size} height={size} aria-label={mix.description}></canvas>
  {/if}
  {#if mix.empty && onadd}
    <button type="button" class="eclipse-cta" onclick={onadd}>Add your first item</button>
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

  /* Empty: the dark energy drifts slowly too, just less. */
  .energy-wrap.empty .orb {
    animation: float 16s ease-in-out infinite;
  }

  /* The energy drifts and turns a little, as if floating. */
  .energy-wrap.floating {
    animation: float 11s ease-in-out infinite;
  }

  @keyframes float {
    0% { transform: translate(0, 0); }
    25% { transform: translate(3%, -4%); }
    50% { transform: translate(-2%, -1%); }
    75% { transform: translate(-3%, 3%); }
    100% { transform: translate(0, 0); }
  }

  .orb {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
    filter: saturate(1.2);
  }

  canvas.orb {
    /* Room for the wobbling edge to reach past where a circle would end. */
    width: 118%;
    height: 118%;
    margin: -9%;
  }

  .orb-halo {
    position: absolute;
    inset: -6%;
    border-radius: 50%;
    opacity: 0.35;
    filter: blur(36px) saturate(1.3);
    pointer-events: none;
  }


  .fallback {
    border-radius: 50%;
    box-shadow:
      inset 0 0 42px rgb(255 255 255 / 0.22),
      0 0 54px rgb(124 58 237 / 0.3);
    animation: breathe 9s ease-in-out infinite alternate;
  }

  .fallback.still {
    animation: none;
  }

  @keyframes breathe {
    from { transform: scale(0.98); }
    to { transform: scale(1.02); }
  }

  /* The button sits over the dark energy. */
  .eclipse-cta {
    position: absolute;
    z-index: 2;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid rgb(255 255 255 / 0.28);
    border-radius: var(--radius-pill);
    background: rgb(14 12 20 / 0.78);
    color: #fff;
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
    backdrop-filter: blur(10px);
  }

  .eclipse-cta:hover {
    background: rgb(14 12 20 / 0.92);
  }

  @media (prefers-reduced-motion: reduce) {
    .energy-wrap.empty .orb,
    .fallback,
    .orb-halo,
    .energy-wrap.floating {
      animation: none;
    }
  }
</style>
