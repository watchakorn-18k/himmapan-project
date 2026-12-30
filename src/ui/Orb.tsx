import { useEffect, useRef } from "react";
import { u } from "./kit.js";

const VERTEX = "attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}";
/** Liquid in glass: warped noise that flows, a surface that slops, bubbles, and a lit rim. */
const FRAGMENT = `precision highp float;varying vec2 v;uniform float t,level;uniform vec3 deep,lit;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
void main(){float r=length(v);if(r>1.){gl_FragColor=vec4(0);return;}
float z=sqrt(1.-r*r);vec2 q=v/(.55+.6*z);
float line=mix(-1.08,1.08,level)+.022*sin(v.x*5.+t*1.7)+.014*sin(v.x*11.-t*2.3);
vec2 w=vec2(fbm(q*1.6+vec2(0,-t*.12)),fbm(q*1.6+vec2(5.2,t*.09)));
float f=fbm(q*2.1+w*2.4+vec2(t*.05,-t*.16));float vein=pow(1.-abs(2.*f-1.),5.);
vec3 c=mix(deep*.18,deep,smoothstep(.25,.75,f))+lit*vein*.75;
c*=.45+.75*z;c+=lit*.35*pow(1.-z,2.5);
c+=lit*exp(-abs(v.y-line)*26.)*.9*z;
vec2 b=vec2(v.x*7.,v.y*7.-t*.8);vec2 id=floor(b);vec2 o=fract(b)-.5-.28*(vec2(h(id),h(id+3.))-.5);
c+=lit*smoothstep(.09,.0,length(o))*step(.8,h(id+9.))*.7;
vec3 air=vec3(.012,.015,.02)+lit*.05*pow(1.-z,2.);
c=mix(c,air,smoothstep(-.01,.012,v.y-line));
c+=vec3(1.)*.5*smoothstep(.34,.0,length((v-vec2(-.34,.56))*vec2(1.,1.9)))*.55;
c*=1.-.75*smoothstep(.86,1.,r);
gl_FragColor=vec4(c,1.)*smoothstep(1.,.985,r);}`;

function shader(gl: WebGLRenderingContext, kind: number, source: string): WebGLShader | null {
  const made = gl.createShader(kind);
  if (made === null) return null;
  gl.shaderSource(made, source);
  gl.compileShader(made);
  return made;
}

type Colour = readonly [number, number, number];

function Liquid({ deep, lit, share }: { deep: Colour; lit: Colour; share: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const goal = useRef(share);
  goal.current = share;
  useEffect(() => {
    const gl = canvas.current?.getContext("webgl", { premultipliedAlpha: true });
    const program = gl?.createProgram();
    if (gl == null || program == null) return;
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const part = shader(gl, kind, source);
      if (part !== null) gl.attachShader(program, part);
    }
    gl.linkProgram(program);
    // Without a program the glass keeps its flat CSS colour, which still shows the level.
    if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, "p");
    gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    gl.uniform3f(at("deep"), ...deep);
    gl.uniform3f(at("lit"), ...lit);
    const time = at("t");
    const level = at("level");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let shown = goal.current;
    let frame = 0;
    let last = 0;
    const draw = (now: number): void => {
      frame = requestAnimationFrame(draw);
      // Thirty a second is plenty for a slow liquid.
      if (now - last < 30) return;
      last = now;
      shown += (goal.current - shown) * 0.18;
      gl.uniform1f(time, still ? 0 : now / 1000);
      gl.uniform1f(level, shown);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [deep, lit]);
  return (
    <canvas
      className="absolute inset-0 h-full w-full rounded-full"
      height={300}
      ref={canvas}
      style={{
        background: `linear-gradient(0deg, rgb(${deep.map((part) => part * 200).join(" ")}) ${share * 100}%, #05070a ${share * 100}%)`,
      }}
      width={300}
    />
  );
}

const point = (radius: number, degrees: number): string => {
  const angle = (degrees * Math.PI) / 180;
  return `${(150 + Math.cos(angle) * radius).toFixed(1)} ${(150 - Math.sin(angle) * radius).toFixed(1)}`;
};
/** One flame of a kanok: broad at the ring, swept round it, drawn out to a point. */
const blade = (at: number, reach: number, width: number, sweep: number): string =>
  `M${point(106, at - width)}Q${point(112 + reach * 0.5, at - width * 0.2)} ${point(108 + reach, at + sweep)}Q${point(108 + reach * 0.35, at + width * 1.1)} ${point(106, at + width)}Z`;
/** The crest stands on the outer shoulder of the left orb; the right one is its mirror. */
const CREST = [
  blade(196, 14, 7, 16),
  blade(178, 21, 8, 17),
  blade(159, 29, 9, 18),
  blade(139, 38, 10, 17),
  blade(118, 30, 9, 15),
  blade(100, 21, 8, 13),
  blade(84, 14, 7, 11),
];

/** A globe of life or spirit: the liquid, a black iron ring, and a crest of kanok blades. */
export function Orb({
  deep,
  full,
  id,
  label,
  left,
  lit,
  right = false,
}: {
  deep: Colour;
  full: number;
  id: string;
  label: string;
  left: number;
  lit: Colour;
  right?: boolean;
}) {
  const share = Math.max(0, Math.min(1, left / Math.max(1, full)));
  return (
    <div
      aria-label={`${label} ${Math.round(left)} จาก ${full}`}
      className="absolute bottom-0"
      role="img"
      style={{ [right ? "right" : "left"]: u(4), height: u(300), width: u(300) }}
    >
      <div className="absolute inset-[17.500%]">
        <Liquid deep={deep} lit={lit} share={share} />
      </div>
      <svg
        aria-hidden="true"
        className={`absolute inset-0 h-full w-full ${right ? "-scale-x-100" : ""}`}
        viewBox="0 0 300 300"
      >
        <defs>
          <linearGradient id={`${id}-iron`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#4a4d52" />
            <stop offset="0.3" stopColor="#17191d" />
            <stop offset="0.7" stopColor="#0a0b0d" />
            <stop offset="1" stopColor="#2b2d31" />
          </linearGradient>
          <linearGradient id={`${id}-edge`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#f3d9a4" />
            <stop offset="0.45" stopColor="#8d6c3a" />
            <stop offset="1" stopColor="#3b2d1a" />
          </linearGradient>
        </defs>
        <g
          fill={`url(#${id}-iron)`}
          stroke={`url(#${id}-edge)`}
          strokeLinejoin="round"
          strokeWidth="1.1"
        >
          {CREST.map((d) => (
            <path d={d} key={d} />
          ))}
        </g>
        <g fill="none">
          <circle cx="150" cy="150" r="103" stroke={`url(#${id}-iron)`} strokeWidth="9" />
          <circle cx="150" cy="150" r="108" stroke={`url(#${id}-edge)`} strokeWidth="1.2" />
          <circle cx="150" cy="150" r="98" stroke={`url(#${id}-edge)`} strokeWidth="1.2" />
          <circle
            cx="150"
            cy="150"
            opacity="0.7"
            r="103"
            stroke="#caa564"
            strokeDasharray="1.200 6.989"
            strokeWidth="3"
          />
        </g>
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center text-shadow-hud">
        <b className="font-semibold leading-none tabular-nums" style={{ fontSize: u(40) }}>
          {Math.round(left)}
        </b>
        <span className="font-medium leading-tight text-text" style={{ fontSize: u(19) }}>
          {label} / {full}
        </span>
      </div>
    </div>
  );
}
