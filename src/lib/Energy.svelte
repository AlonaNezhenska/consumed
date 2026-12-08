<script lang="ts">
  import { onMount } from 'svelte';
  import type { EnergyMix } from './energy';

  interface Props {
    mix: EnergyMix;
    /** Called when the user taps the eclipse empty state to add their first item. */
    onadd?: () => void;
    /** Visual size in pixels (default 220). */
    size?: number;
  }
  let { mix, onadd, size = 220 }: Props = $props();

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

  // Organic melting liquid-light shader: layered metaball rings and domain-warped
  // color fields blended from the user's 30-day consumption colors.
  const FRAG = `
    precision mediump float;
    varying vec2 v_uv;
    uniform float u_time;
    uniform vec3 u_c0;
    uniform vec3 u_c1;
    uniform vec3 u_c2;
    uniform vec3 u_c3;
    uniform vec4 u_w;

    float blob(vec2 p, vec2 c, float r) {
      vec2 d = p - c;
      return exp(-dot(d, d) / (r * r));
    }

    void main() {
      vec2 p = v_uv * 2.0 - 1.0;
      float dist = length(p);
      if (dist > 1.02) discard;

      float t = u_time * 0.32;

      // Gentle liquid domain warp
      vec2 q = p;
      q.x += 0.16 * sin(p.y * 2.7 + t * 1.1) + 0.08 * cos(p.x * 3.1 - t * 0.8);
      q.y += 0.16 * cos(p.x * 2.5 - t * 0.9) + 0.08 * sin(p.y * 3.3 + t * 1.2);

      // Four drifting color pockets weighted by the user's 30-day mix
      float b0 = blob(q, vec2(0.32 * sin(t * 0.9), 0.34 * cos(t * 0.7)), 0.58 + u_w.x * 0.35);
      float b1 = blob(q, vec2(0.38 * cos(t * 0.8 + 1.6), 0.30 * sin(t * 1.0 + 0.8)), 0.52 + u_w.y * 0.35);
      float b2 = blob(q, vec2(0.34 * sin(t * 0.7 + 3.4), 0.38 * cos(t * 0.6 + 2.2)), 0.50 + u_w.z * 0.32);
      float b3 = blob(q, vec2(0.28 * cos(t * 0.6 + 4.9), 0.32 * sin(t * 0.9 + 4.1)), 0.56 + u_w.w * 0.28);

      // Soft dark velvet pocket that gives the thermal/aura depth
      float pocket = blob(q, vec2(0.26 * cos(t * 0.5 + 2.5), -0.22 * sin(t * 0.7 + 1.1)), 0.36);

      float total = b0 + b1 + b2 + b3 + 0.001;
      vec3 col = (u_c0 * b0 + u_c1 * b1 + u_c2 * b2 + u_c3 * b3) / total;

      // Subtle glowing halo ring near the outer rim
      float ring = smoothstep(0.45, 0.88, dist) * (1.0 - smoothstep(0.88, 1.0, dist));
      col = mix(col, u_c3 * 1.05 + vec3(0.08), ring * 0.38);

      // Darken inside the organic pocket for contrast
      col = mix(col, col * 0.28 + vec3(0.06, 0.04, 0.08), pocket * 0.65);

      // Soft feathered circular mask
      float alpha = 1.0 - smoothstep(0.90, 1.0, dist);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  // Read latest reactive mix inside the WebGL loop without recreating context.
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
      const px = Math.round(size * dpr);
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
        drawFrame(1.6);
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

    // Re-trigger when mix changes (e.g., empty -> non-empty or new item added).
    const interval = setInterval(() => {
      if (!getMix().empty && canvas && !gl && !webglFailed) startOrDraw();
      else if (reducedMotion && gl && !getMix().empty) drawFrame(1.6);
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
    `radial-gradient(circle at 32% 30%, ${mix.hexes[0]}, transparent 62%), ` +
      `radial-gradient(circle at 70% 68%, ${mix.hexes[1]}, transparent 60%), ` +
      `radial-gradient(circle at 35% 75%, ${mix.hexes[2]}, transparent 58%), ` +
      `radial-gradient(circle at 65% 28%, ${mix.hexes[3]}, ${mix.hexes[0]} 90%)`,
  );
</script>

<div
  class="energy-wrap"
  style:--energy-size={`${size}px`}
  role="img"
  aria-label={mix.description}
>
  {#if mix.empty}
    <div class="eclipse-stage">
      <div class="eclipse-corona" aria-hidden="true"></div>
      <div class="eclipse-disc" aria-hidden="true"></div>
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
      aria-hidden="true"
    ></div>
  {:else}
    <div class="orb-halo" style:background={fallbackGradient} aria-hidden="true"></div>
    <canvas bind:this={canvas} class="orb" width={size} height={size} aria-hidden="true"></canvas>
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

  .orb {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    filter: blur(2px) saturate(1.15);
  }

  .orb-halo {
    position: absolute;
    inset: -14%;
    border-radius: 50%;
    opacity: 0.42;
    filter: blur(28px);
    pointer-events: none;
  }

  .fallback {
    box-shadow: inset 0 0 36px rgb(16 10 24 / 0.35), 0 0 42px rgb(124 58 237 / 0.24);
    animation: breathe 10s ease-in-out infinite alternate;
  }

  .fallback.still {
    animation: none;
  }

  @keyframes breathe {
    from { transform: scale(0.97) rotate(0deg); }
    to { transform: scale(1.03) rotate(16deg); }
  }

  /* M11 #60: The dark eclipse empty state */
  .eclipse-stage {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
  }

  .eclipse-corona {
    position: absolute;
    inset: -8%;
    border-radius: 50%;
    background: conic-gradient(
      from 40deg,
      #d4e157,
      #7cb342,
      #e57373,
      #9575cd,
      #d4e157
    );
    filter: blur(18px);
    opacity: 0.85;
    animation: corona 14s linear infinite;
  }

  .eclipse-disc {
    position: relative;
    width: 92%;
    height: 92%;
    border-radius: 50%;
    background: radial-gradient(circle at 28% 36%, #59446e 0%, #26292c 52%, #19261d 100%);
    box-shadow:
      0 0 0 1px rgb(255 255 255 / 0.14),
      0 0 28px 2px rgb(212 225 87 / 0.55);
  }

  .eclipse-cta {
    position: relative;
    z-index: 2;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid rgb(255 255 255 / 0.32);
    border-radius: var(--radius-pill);
    background: rgb(20 18 22 / 0.72);
    color: #fff;
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
    backdrop-filter: blur(8px);
  }

  .eclipse-cta:hover {
    background: rgb(20 18 22 / 0.9);
  }

  @keyframes corona {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  @media (prefers-reduced-motion: reduce) {
    .eclipse-corona,
    .fallback {
      animation: none;
    }
  }
</style>
