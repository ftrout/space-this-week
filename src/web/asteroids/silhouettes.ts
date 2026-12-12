// Landmarks as simple silhouettes, drawn to scale next to an asteroid.
// Each path sits in a box of `w` x `h` units; the landmark's real size maps
// to the box height ("tall") or width ("long").
import type { Landmark } from '../../shared/compare.ts';
import { s } from '../lib/dom.ts';

interface Shape {
  w: number;
  h: number;
  d: string;
  /** Shown from above rather than from the side. */
  plan?: boolean;
}

const SHAPES: Record<Landmark['id'], Shape> = {
  person: {
    w: 34,
    h: 100,
    d: 'M17 0a9 9 0 1 1 0 18a9 9 0 0 1 0-18zM6 22h22a5 5 0 0 1 5 5v30h-7v43h-7V62h-4v38H8V57H1V27a5 5 0 0 1 5-5z',
  },
  bus: {
    w: 100,
    h: 27,
    d: 'M3 0h90q7 0 7 7v15H0V3q0-3 3-3zM6 4h14v8H6zM24 4h14v8H24zM42 4h14v8H42zM60 4h14v8H60zM79 4h14v9H79zM13 22a5 5 0 1 0 10 0a5 5 0 1 0-10 0zM75 22a5 5 0 1 0 10 0a5 5 0 1 0-10 0z',
  },
  airliner: {
    w: 100,
    h: 25,
    d: 'M0 15q2-6 12-6h70l6-9h5l-3 9q8 1 10 5q-1 3-10 3H12Q2 17 0 15zM40 16h16l-10 9h-6z',
  },
  'statue-of-liberty': {
    w: 38,
    h: 100,
    d: 'M4 100V88h4V56h6v-6h10v6h6v32h4v12zM14 50V31q0-6 4-7l-1-4q2-4 5 0l-1 4q3 1 4 5l3-18l-2-1l1-3h4l1 3l-2 1l-2 24l-3 6v9z',
  },
  'football-pitch': {
    w: 100,
    h: 65,
    plan: true,
    d: 'M0 0h100v65H0zM2 2v61h47V2zM51 2v61h47V2zM50 22.5a10 10 0 1 0 .01 0zM50 24.5a8 8 0 1 1-.01 0z',
  },
  'eiffel-tower': {
    w: 38,
    h: 100,
    d: 'M18.2 0h1.6l1.2 30c1 22 6 48 17 70h-9c-2-8-5-12-10-12s-8 4-10 12H0c11-22 16-48 17-70z',
  },
  'empire-state': {
    w: 30,
    h: 100,
    d: 'M14.5 0h1v14h2v8h3v10h4v68h-19V32h4V22h3v-8h2z',
  },
  'burj-khalifa': {
    w: 22,
    h: 100,
    d: 'M10.6 0h.8l.6 30h2v14h2v16h2.5v18H21v22H1V78h2.5V60H6V44h2V30h2z',
  },
  'golden-gate': {
    w: 100,
    h: 9,
    d: 'M0 6.6h100V8H0zM22 0h1.6v9H22zM76.4 0H78v9h-1.6zM0 6.6Q11 6 22 .4l.4.8Q11 7 0 7.4zM23.6.4Q50 12 76.4.4l.4.8Q50 13 23.2 1.2zM78 .4Q89 6 100 6.6v.8Q89 7 77.6 1.2z',
  },
  everest: { w: 220, h: 100, d: 'M0 100l60-55l18 12l32-57l30 40l20-10l60 70z' },
  manhattan: {
    w: 100,
    h: 17,
    plan: true,
    d: 'M0 10q10-8 30-8q40-3 66 1q4 1 4 4q-2 6-20 8q-40 4-70 1q-9-2-10-6z',
  },
};

export const isPlanView = (id: Landmark['id']): boolean => SHAPES[id].plan === true;

export interface ScaleDrawing {
  landmark: Landmark;
  /** Size to draw the asteroid at, metres. */
  rockM: number;
  /** Smallest and largest estimate, when the size is a range. */
  rangeM?: readonly [number, number];
  rockLabel: string;
  landmarkLabel: string;
  hazardous: boolean;
}

const VIEW_W = 320;
const GROUND_Y = 86;
const MAX_H = 78;
const GAP = 28;

/** An SVG of the asteroid (a disc) beside the landmark, at one common scale. */
export function scaleDrawing(o: ScaleDrawing): SVGSVGElement {
  const shape = SHAPES[o.landmark.id];
  const perUnit =
    o.landmark.dimension === 'tall' ? o.landmark.meters / shape.h : o.landmark.meters / shape.w;
  const markW = shape.w * perUnit;
  const markH = shape.h * perUnit;
  const rockMax = o.rangeM ? o.rangeM[1] : o.rockM;

  // One scale for both, chosen so the taller fits and the pair fits the width.
  const px = Math.min(MAX_H / Math.max(markH, rockMax), (VIEW_W - GAP - 24) / (markW + rockMax));
  const rockR = Math.max(1.5, (o.rockM * px) / 2);
  const total = Math.max(rockMax * px, 2 * rockR) + GAP + markW * px;
  const left = (VIEW_W - total) / 2;
  const rockCx = left + Math.max(rockMax * px, 2 * rockR) / 2;
  const markX = left + total - markW * px;

  const svg = s('svg', {
    viewBox: `0 0 ${VIEW_W} 108`,
    role: 'img',
    'aria-label': `${o.rockLabel} asteroid drawn to scale next to ${o.landmark.name}, ${o.landmarkLabel}`,
  });
  svg.append(
    s('line', { class: 'scale__ground', x1: 0, x2: VIEW_W, y1: GROUND_Y, y2: GROUND_Y }),
    s('path', {
      class: 'scale__landmark',
      'fill-rule': 'evenodd',
      d: shape.d,
      transform: `translate(${markX} ${GROUND_Y - markH * px}) scale(${perUnit * px})`,
    }),
  );
  for (const m of o.rangeM ?? []) {
    const r = (m * px) / 2;
    if (r > rockR + 0.75 || r < rockR - 0.75) {
      svg.append(s('circle', { class: 'scale__range', cx: rockCx, cy: GROUND_Y - r, r }));
    }
  }
  svg.append(
    s('circle', {
      class: o.hazardous ? 'scale__rock scale__rock--hazard' : 'scale__rock',
      cx: rockCx,
      cy: GROUND_Y - rockR,
      r: rockR,
    }),
    s('text', { x: rockCx, y: 102, 'text-anchor': 'middle' }, o.rockLabel),
    s('text', { x: markX + (markW * px) / 2, y: 102, 'text-anchor': 'middle' }, o.landmarkLabel),
  );
  return svg;
}
