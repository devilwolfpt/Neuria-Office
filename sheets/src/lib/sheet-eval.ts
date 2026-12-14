export const colName = (n: number) => {
	let s = '';
	for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
	return s;
};
const colNum = (s: string) => [...s].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
export const keyOf = (r: number, c: number) => `${colName(c)}${r + 1}`;
const split = (k: string) => {
	const m = k.match(/^([A-Z]+)(\d+)$/)!;
	return { c: colNum(m[1]), r: Number(m[2]) - 1 };
};

function range(a: string, b: string) {
	const p = split(a),
		q = split(b),
		out: string[] = [];
	for (let r = Math.min(p.r, q.r); r <= Math.max(p.r, q.r); r++)
		for (let c = Math.min(p.c, q.c); c <= Math.max(p.c, q.c); c++) out.push(keyOf(r, c));
	return out;
}

/** Safe arithmetic parser: + - * / ( ) and unary minus. No eval. */
function calc(src: string): number {
	const t = src.match(/\d+\.?\d*(?:E[+-]?\d+)?|[()+\-*/]/gi) ?? [];
	if (t.join('') !== src.replace(/\s+/g, '')) return NaN;
	let i = 0;
	const expr = (): number => {
		let v = term();
		while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + term() : v - term();
		return v;
	};
	const term = (): number => {
		let v = unary();
		while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * unary() : v / unary();
		return v;
	};
	const unary = (): number => (t[i] === '-' ? (i++, -unary()) : atom());
	const atom = (): number => {
		if (t[i] === '(') {
			i++;
			const v = expr();
			if (t[i++] !== ')') return NaN;
			return v;
		}
		return Number(t[i++]);
	};
	const v = expr();
	return i === t.length ? v : NaN;
}

export function evalCell(
	key: string,
	cells: Record<string, string>,
	stack: Set<string> = new Set()
): number | string {
	const raw = cells[key] ?? '';
	if (!raw.startsWith('=')) return raw.trim() !== '' && !isNaN(Number(raw)) ? Number(raw) : raw;
	if (stack.has(key)) return '#CICLO';
	const next = new Set(stack).add(key);
	const nums = (a: string, b: string) =>
		range(a, b)
			.map((k) => evalCell(k, cells, next))
			.filter((v): v is number => typeof v === 'number');
	let expr = raw.slice(1).toUpperCase();
	try {
		expr = expr.replace(/(SUM|AVG|MIN|MAX|COUNT)\(([A-Z]+\d+):([A-Z]+\d+)\)/g, (_, f, a, b) => {
			const v = nums(a, b);
			if (f === 'COUNT') return String(v.length);
			if (!v.length) return '0';
			if (f === 'SUM') return String(v.reduce((x, y) => x + y, 0));
			if (f === 'AVG') return String(v.reduce((x, y) => x + y, 0) / v.length);
			return String(f === 'MIN' ? Math.min(...v) : Math.max(...v));
		});
		expr = expr.replace(/\b([A-Z]+\d+)\b/g, (_, k) => {
			const v = evalCell(k, cells, next);
			if (v === '#CICLO') throw new Error('ciclo');
			return `(${typeof v === 'number' ? v : 0})`;
		});
	} catch {
		return '#CICLO';
	}
	const r = calc(expr);
	return Number.isFinite(r) ? Math.round(r * 1e10) / 1e10 : '#ERRO';
}
