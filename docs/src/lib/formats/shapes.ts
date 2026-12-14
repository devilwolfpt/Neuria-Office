/** Shape catalogue: `geom` is also the DrawingML preset name used by the .pptx exporter. */
export interface ShapeDef { geom: string; label: string; group: 'basic' | 'arrows' }
export const SHAPES: ShapeDef[] = [
	{ geom: 'rect', label: 'Retângulo', group: 'basic' },
	{ geom: 'roundRect', label: 'Retângulo arredondado', group: 'basic' },
	{ geom: 'ellipse', label: 'Elipse', group: 'basic' },
	{ geom: 'triangle', label: 'Triângulo', group: 'basic' },
	{ geom: 'rtTriangle', label: 'Triângulo retângulo', group: 'basic' },
	{ geom: 'diamond', label: 'Losango', group: 'basic' },
	{ geom: 'parallelogram', label: 'Paralelogramo', group: 'basic' },
	{ geom: 'trapezoid', label: 'Trapézio', group: 'basic' },
	{ geom: 'pentagon', label: 'Pentágono', group: 'basic' },
	{ geom: 'hexagon', label: 'Hexágono', group: 'basic' },
	{ geom: 'octagon', label: 'Octógono', group: 'basic' },
	{ geom: 'star5', label: 'Estrela', group: 'basic' },
	{ geom: 'plus', label: 'Cruz', group: 'basic' },
	{ geom: 'rightArrow', label: 'Seta para a direita', group: 'arrows' },
	{ geom: 'leftArrow', label: 'Seta para a esquerda', group: 'arrows' },
	{ geom: 'upArrow', label: 'Seta para cima', group: 'arrows' },
	{ geom: 'downArrow', label: 'Seta para baixo', group: 'arrows' },
	{ geom: 'leftRightArrow', label: 'Seta dupla horizontal', group: 'arrows' },
	{ geom: 'upDownArrow', label: 'Seta dupla vertical', group: 'arrows' },
	{ geom: 'chevron', label: 'Divisa', group: 'arrows' },
	{ geom: 'homePlate', label: 'Pentágono seta', group: 'arrows' }
];
export const LINES: { label: string; arrow: 'none' | 'end' | 'both'; dash?: boolean }[] = [
	{ label: 'Linha', arrow: 'none' },
	{ label: 'Linha tracejada', arrow: 'none', dash: true },
	{ label: 'Seta', arrow: 'end' },
	{ label: 'Seta dupla', arrow: 'both' }
];

const poly = (pts: [number, number][]) => 'M' + pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('L') + 'Z';
const regular = (n: number, w: number, h: number, start: number) =>
	poly(Array.from({ length: n }, (_, i) => {
		const a = ((start + (i * 360) / n) * Math.PI) / 180;
		return [w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a)] as [number, number];
	}));

/** SVG path (pixel coordinates) for a preset shape of size w x h */
export function shapePath(geom: string, w: number, h: number): string {
	const m = Math.min(w, h);
	switch (geom) {
		case 'roundRect': {
			const r = m * 0.12;
			return `M${r} 0H${w - r}Q${w} 0 ${w} ${r}V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0Z`;
		}
		case 'ellipse':
			return `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 0 0 ${h / 2}Z`;
		case 'triangle': return poly([[w / 2, 0], [w, h], [0, h]]);
		case 'rtTriangle': return poly([[0, 0], [0, h], [w, h]]);
		case 'diamond': return poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
		case 'parallelogram': return poly([[w * 0.25, 0], [w, 0], [w * 0.75, h], [0, h]]);
		case 'trapezoid': return poly([[w * 0.2, 0], [w * 0.8, 0], [w, h], [0, h]]);
		case 'pentagon': return regular(5, w, h, -90);
		case 'hexagon': return regular(6, w, h, 0);
		case 'octagon': return regular(8, w, h, 22.5);
		case 'star5':
			return poly(Array.from({ length: 10 }, (_, i) => {
				const a = ((-90 + i * 36) * Math.PI) / 180, k = i % 2 ? 0.382 : 1;
				return [w / 2 + (w / 2) * k * Math.cos(a), h / 2 + (h / 2) * k * Math.sin(a)] as [number, number];
			}));
		case 'plus': {
			const a = w / 3, b = h / 3;
			return poly([[a, 0], [2 * a, 0], [2 * a, b], [w, b], [w, 2 * b], [2 * a, 2 * b], [2 * a, h], [a, h], [a, 2 * b], [0, 2 * b], [0, b], [a, b]]);
		}
		case 'rightArrow': { const k = Math.min(w, h) * 0.5; return poly([[0, h * 0.25], [w - k, h * 0.25], [w - k, 0], [w, h / 2], [w - k, h], [w - k, h * 0.75], [0, h * 0.75]]); }
		case 'leftArrow': { const k = Math.min(w, h) * 0.5; return poly([[w, h * 0.25], [k, h * 0.25], [k, 0], [0, h / 2], [k, h], [k, h * 0.75], [w, h * 0.75]]); }
		case 'upArrow': { const k = Math.min(w, h) * 0.5; return poly([[w * 0.25, h], [w * 0.25, k], [0, k], [w / 2, 0], [w, k], [w * 0.75, k], [w * 0.75, h]]); }
		case 'downArrow': { const k = Math.min(w, h) * 0.5; return poly([[w * 0.25, 0], [w * 0.25, h - k], [0, h - k], [w / 2, h], [w, h - k], [w * 0.75, h - k], [w * 0.75, 0]]); }
		case 'leftRightArrow': { const k = Math.min(h * 0.5, w * 0.25); return poly([[0, h / 2], [k, 0], [k, h * 0.25], [w - k, h * 0.25], [w - k, 0], [w, h / 2], [w - k, h], [w - k, h * 0.75], [k, h * 0.75], [k, h]]); }
		case 'upDownArrow': { const k = Math.min(w * 0.5, h * 0.25); return poly([[w / 2, 0], [w, k], [w * 0.75, k], [w * 0.75, h - k], [w, h - k], [w / 2, h], [0, h - k], [w * 0.25, h - k], [w * 0.25, k], [0, k]]); }
		case 'chevron': { const o = Math.min(w * 0.35, h * 0.5); return poly([[0, 0], [w - o, 0], [w, h / 2], [w - o, h], [0, h], [o, h / 2]]); }
		case 'homePlate': { const o = Math.min(w * 0.35, h * 0.5); return poly([[0, 0], [w - o, 0], [w, h / 2], [w - o, h], [0, h]]); }
		default: return `M0 0H${w}V${h}H0Z`;
	}
}

/** SVG path of a pie slice; angles in degrees, clockwise from east (same as DrawingML) */
export function piePath(cx: number, cy: number, r: number, a0: number, a1: number) {
	const p = (a: number) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
	const [x0, y0] = p(a0), [x1, y1] = p(a1);
	return `M${cx} ${cy}L${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`;
}
