import { useEffect, useRef, useState } from 'react';
import { useStoredFlag } from '@/hooks/useStoredFlag';

/** localStorage flag of the « Fond animé » toggle (sidebar, Apparence). */
export const NEON_KEY = 'neon_background';

const FRAME_MS = 1000 / 30; // 30 fps is plenty for slow curves
const SCALE = 0.5; // drawn at half resolution, stretched by CSS: the glow hides it

const VERTEX = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

// Four drifting neon curves, Malakoff blue (#003478) to Humanis magenta (#E6007E), with a
// light pulse running along each. Output is premultiplied, at most 25 % opaque.
const FRAGMENT = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
const vec3 BLUE = vec3(0.0, 0.204, 0.471);
const vec3 MAGENTA = vec3(0.902, 0.0, 0.494);
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 color = vec3(0.0);
  float glow = 0.0;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    float y = 0.5
      + 0.24 * sin(uv.x * (1.6 + f * 0.6) + uTime * (0.12 + f * 0.04) + f * 1.7)
      + 0.06 * sin(uv.x * 6.0 - uTime * 0.25 + f * 2.3);
    float g = min(0.004 / (abs(uv.y - y) + 0.003), 1.0);
    g *= 0.55 + 0.45 * sin(uv.x * 9.0 - uTime * 1.2 + f * 2.0);
    color += mix(BLUE, MAGENTA, clamp(uv.x + 0.25 * sin(uTime * 0.2 + f), 0.0, 1.0)) * g;
    glow += g;
  }
  float alpha = clamp(glow * 0.18, 0.0, 0.25);
  gl_FragColor = vec4(color / max(glow, 0.001) * alpha, alpha);
}`;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

/** Sets up the shader; null when WebGL or the shader is unavailable. */
function start(canvas: HTMLCanvasElement, still: boolean): (() => void) | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: true });
  if (!gl) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // One triangle covering the viewport.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(program, 'uRes');
  const uTime = gl.getUniformLocation(program, 'uTime');

  // Each page mounts its own layout: release the GPU context instead of piling them up.
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  const draw = (ms: number) => {
    const width = Math.max(1, Math.round(window.innerWidth * SCALE));
    const height = Math.max(1, Math.round(window.innerHeight * SCALE));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.uniform2f(uRes, width, height);
    gl.uniform1f(uTime, ms / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  if (still) {
    draw(20_000); // one frozen frame
    const redraw = () => {
      draw(20_000);
    };
    window.addEventListener('resize', redraw);
    return () => {
      window.removeEventListener('resize', redraw);
      release();
    };
  }
  let frame = 0;
  let last = 0;
  const loop = (ms: number) => {
    frame = requestAnimationFrame(loop); // paused by the browser in hidden tabs
    if (ms - last < FRAME_MS) return;
    last = ms;
    draw(ms);
  };
  frame = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(frame);
    release();
  };
}

const FALLBACK_STYLE = {
  background:
    'radial-gradient(60% 50% at 15% 85%, rgb(0 52 120 / 0.18), transparent 70%), radial-gradient(50% 45% at 85% 15%, rgb(230 0 126 / 0.15), transparent 70%)',
};

/** Animated neon curves behind the app (fixed, behind everything, ignores the mouse). */
export function NeonBackground() {
  const [enabled] = useStoredFlag(NEON_KEY, true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webgl, setWebgl] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !canvas) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stop = start(canvas, still);
    if (!stop) {
      setWebgl(false);
      return;
    }
    return stop;
  }, [enabled]);

  if (!enabled) return null;
  return webgl ? (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 size-full"
    />
  ) : (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10" style={FALLBACK_STYLE} />
  );
}
