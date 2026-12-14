import type { Block, BookModel, ChartData, DeckSpec, DocModel, SheetModel, SlideSpec } from './model';

/* ---------- helpers ---------- */
const FN: [RegExp, string][] = [
	[/\bSOMA\(/gi, 'SUM('], [/\bM[ÉE]DIA\(/gi, 'AVERAGE('], [/\bAVG\(/gi, 'AVERAGE('], [/\bM[ÁA]XIMO\(/gi, 'MAX('],
	[/\bM[ÍI]NIMO\(/gi, 'MIN('], [/\bCONTAR\(/gi, 'COUNT('], [/\bSE\(/gi, 'IF('], [/\bARRED\(/gi, 'ROUND('], [/\bABS\(/gi, 'ABS(']
];
/** Turns Portuguese / semicolon formulas into the English form Excel stores in the file. */
export function normFormula(f: string): string {
	if (!f.startsWith('=')) return f;
	let out = '';
	let q = false;
	for (const ch of f) { if (ch === '"') q = !q; out += ch === ';' && !q ? ',' : ch; }
	for (const [re, to] of FN) out = out.replace(re, to);
	return out;
}
const clean = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/`/g, '').trim();
const isSep = (l: string) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(l.trim());
const isPipe = (l: string) => l.trim().startsWith('|') || (l.includes('|') && l.trim().split('|').length >= 3);
const splitPipe = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const BULLET = /^\s*(?:[-*•–]|\+)\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;

export function stripFences(md: string): string {
	const m = md.match(/```(?:markdown|md|text|txt)?\s*\n([\s\S]*?)```/i);
	return (m && m[0].length > md.length * 0.6 ? m[1] : md).replace(/\r/g, '');
}

export function parseCsv(text: string): string[][] {
	const t = text.replace(/^\uFEFF/, '').replace(/\r/g, '');
	const first = t.split('\n').find((l) => l.trim()) ?? '';
	const delim = [';', '\t', ','].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
	const rows: string[][] = [];
	let row: string[] = [], cell = '', q = false;
	for (let i = 0; i < t.length; i++) {
		const ch = t[i];
		if (q) { if (ch === '"') { if (t[i + 1] === '"') (cell += '"', i++); else q = false; } else cell += ch; }
		else if (ch === '"' && cell === '') q = true;
		else if (ch === delim) (row.push(cell), (cell = ''));
		else if (ch === '\n') (row.push(cell), rows.push(row), (row = []), (cell = ''));
		else cell += ch;
	}
	if (cell !== '' || row.length) (row.push(cell), rows.push(row));
	return rows.filter((r) => r.some((c) => c.trim() !== ''));
}
export const toCsv = (rows: string[][], d = ';') =>
	'\uFEFF' + rows.map((r) => r.map((c) => (/["\n;,]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(d)).join('\r\n');

/* ---------- Markdown -> document ---------- */
export function mdToDoc(input: string, accent?: string): DocModel {
	const lines = stripFences(input).split('\n');
	const blocks: Block[] = [];
	let para: string[] = [];
	let list: Extract<Block, { type: 'list' }> | null = null;
	let table: string[][] | null = null;
	let inCode = false;
	const flushP = () => { if (para.length) blocks.push({ type: 'paragraph', text: para.join(' ') }); para = []; };
	const flushL = () => { list = null; };
	const flushT = () => { if (table?.length) blocks.push({ type: 'table', rows: table }); table = null; };
	const flush = () => { flushP(); flushL(); flushT(); };
	for (const raw of lines) {
		const l = raw.trimEnd();
		if (/^```/.test(l.trim())) { flush(); inCode = !inCode; continue; }
		if (inCode) { blocks.push({ type: 'paragraph', text: l ? '`' + l + '`' : ' ' }); continue; }
		const t = l.trim();
		let m: RegExpMatchArray | null;
		if (!t) { flush(); continue; }
		if (/^(<!--\s*pagebreak\s*-->|\\pagebreak|\\newpage|\[quebra de p[áa]gina\])$/i.test(t)) { flush(); blocks.push({ type: 'pagebreak' }); continue; }
		if (/^([-*_])\1{2,}$/.test(t)) { flush(); continue; }
		if ((m = t.match(/^(#{1,6})\s+(.*)$/))) { flush(); blocks.push({ type: 'heading', level: Math.min(3, m[1].length) as 1 | 2 | 3, text: clean(m[2]) }); continue; }
		if (isPipe(t)) { flushP(); flushL(); if (!table) table = []; if (!isSep(t)) table.push(splitPipe(t).map(clean)); continue; }
		flushT();
		if ((m = t.match(/^>\s?(.*)$/))) { flush(); blocks.push({ type: 'quote', text: clean(m[1]) }); continue; }
		if ((m = l.match(BULLET))) { flushP(); if (!list || list.ordered) { list = { type: 'list', items: [] }; blocks.push(list); } list.items.push(m[1].trim()); continue; }
		if ((m = l.match(ORDERED))) { flushP(); if (!list || !list.ordered) { list = { type: 'list', ordered: true, items: [] }; blocks.push(list); } list.items.push(m[1].trim()); continue; }
		flushL();
		para.push(t);
	}
	flush();
	const h1 = blocks.find((b) => b.type === 'heading') as Extract<Block, { type: 'heading' }> | undefined;
	return { title: h1?.text ?? 'Documento', accent, blocks };
}

/* ---------- Markdown / CSV -> workbook ---------- */
export function mdToBook(input: string, accent?: string): BookModel {
	const text = stripFences(input);
	const lines = text.split('\n');
	const sheets: SheetModel[] = [];
	let name = '';
	let cur: string[][] | null = null;
	let gap = false;
	const push = () => { if (cur?.length) sheets.push({ name: name || `Folha${sheets.length + 1}`, rows: cur }); cur = null; };
	const piped = lines.filter(isPipe).length;
	if (piped < 2) {
		const rows = parseCsv(text.replace(/^#+\s.*$/gm, '')).map((r) => r.map((c) => normFormula(clean(c))));
		return { title: 'Folha de cálculo', accent, sheets: [{ name: 'Folha1', rows: rows.length ? rows : [['']] }] };
	}
	for (const raw of lines) {
		const t = raw.trim();
		let m: RegExpMatchArray | null;
		if (!t) { gap = true; continue; }
		if ((m = t.match(/^#{1,4}\s+(.*)$/))) { push(); name = clean(m[1]).replace(/^(folha|sheet)\s*\d*\s*[:\-–]\s*/i, ''); gap = false; continue; }
		if (isPipe(t)) {
			if (cur && gap && !isSep(t)) { push(); name = ''; }
			gap = false;
			if (!cur) cur = [];
			if (!isSep(t)) cur.push(splitPipe(t).map((c) => normFormula(clean(c))));
		} else gap = true;
	}
	push();
	return { title: sheets[0]?.name ?? 'Folha de cálculo', accent, sheets: sheets.length ? sheets : [{ name: 'Folha1', rows: [['']] }] };
}

/* ---------- Markdown -> presentation ---------- */
const num = (s: string) => { const v = Number(String(s).replace(/[%€$\s]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')); return Number.isFinite(v) && /\d/.test(s) ? v : NaN; };
const KINDS: Record<string, ChartData['kind']> = { bar: 'bar', barras: 'bar', coluna: 'bar', colunas: 'bar', column: 'bar', line: 'line', linha: 'line', linhas: 'line', pie: 'pie', pizza: 'pie', circular: 'pie', tarte: 'pie', hbar: 'bar' };

export function tableToChart(rows: string[][], kind: ChartData['kind'], title?: string): ChartData | null {
	if (rows.length < 2 || rows[0].length < 2) return null;
	const head = rows[0], body = rows.slice(1);
	const series = head.slice(1).map((name, i) => ({ name, values: body.map((r) => { const v = num(r[i + 1] ?? ''); return Number.isFinite(v) ? v : 0; }) }));
	return { kind, title, labels: body.map((r) => r[0] ?? ''), series };
}

export function mdToDeck(input: string, accent?: string): DeckSpec {
	const lines = stripFences(input).split('\n');
	const slides: SlideSpec[] = [];
	let title = '';
	let s: SlideSpec | null = null;
	let side: 'left' | 'right' = 'left';
	let chartKind: ChartData['kind'] | null = null;
	let chartTitle: string | undefined;
	let table: string[][] | null = null;
	let sawH1 = false;
	const endTable = () => {
		if (!table || !s) { table = null; return; }
		const ch = chartKind ? tableToChart(table, chartKind, chartTitle) : null;
		if (ch) s.chart = ch; else s.table = table;
		table = null; chartKind = null; chartTitle = undefined;
	};
	const open = (t: string) => { endTable(); s = { title: clean(t) }; slides.push(s); side = 'left'; };
	for (const raw of lines) {
		const l = raw.trimEnd();
		const t = l.trim();
		let m: RegExpMatchArray | null;
		if (!t) continue;
		if ((m = t.match(/^#\s+(.*)$/)) && !sawH1 && !slides.length) { sawH1 = true; title = clean(m[1]); open(m[1]); continue; }
		if ((m = t.match(/^#{1,3}\s+(.*)$/)) || (m = t.match(/^(?:slide|diapositivo)\s*\d+\s*[:.\-–]\s*(.*)$/i))) { open(m[1]); continue; }
		if (!s) open(title || 'Apresentação');
		const cur = s as unknown as SlideSpec;
		if (/^([-*_])\1{2,}$/.test(t) || /^\|\|$/.test(t)) { cur.right = cur.right ?? []; side = 'right'; continue; }
		if ((m = t.match(/^(?:notas?|notes?|orador|speaker)\s*:\s*(.*)$/i))) { cur.notes = ((cur.notes ?? '') + ' ' + m[1]).trim(); continue; }
		if ((m = t.match(/^(?:gr[aá]fico|chart)\s*(?:de\s+)?[:=]?\s*([a-zçã]+)\s*(?:[:\-–]\s*(.*))?$/i)) && KINDS[m[1].toLowerCase()]) { endTable(); chartKind = KINDS[m[1].toLowerCase()]; chartTitle = m[2] ? clean(m[2]) : undefined; continue; }
		if ((m = t.match(/^(?:stat|kpi|n[úu]mero|indicador)\s*:\s*(.+?)\s*[|–—]\s*(.+)$/i))) { (cur.stats ??= []).push({ value: clean(m[1]), label: clean(m[2]) }); continue; }
		if (isPipe(t)) { if (!table) table = []; if (!isSep(t)) table.push(splitPipe(t).map(clean)); continue; }
		endTable();
		if ((m = t.match(/^>\s?(.*)$/))) { cur.layout = 'quote'; (cur.bullets ??= []).push(clean(m[1])); continue; }
		if ((m = t.match(/^(?:[—–-]\s*)?(?:autor|by|—)\s*:?\s*(.+)$/i)) && cur.layout === 'quote') { cur.subtitle = clean(m[1]); continue; }
		const b = (m = t.match(BULLET)) ? m[1] : (m = t.match(ORDERED)) ? m[1] : t;
		const item = clean(b);
		if (side === 'right') (cur.right ??= []).push(item); else (cur.bullets ??= []).push(item);
	}
	endTable();
	slides.forEach((sl, i) => {
		if (i === 0) {
			if (!sl.subtitle && sl.bullets?.length) sl.subtitle = sl.bullets.join(' · ');
			sl.bullets = undefined; sl.layout = 'title';
		} else if (!sl.layout && !sl.bullets?.length && !sl.right?.length && !sl.table && !sl.chart && !sl.stats?.length) sl.layout = 'section';
		if (sl.layout === 'quote' && sl.bullets) sl.bullets = [sl.bullets.join(' ')];
	});
	return { title: title || slides[0]?.title || 'Apresentação', accent, slides: slides.length ? slides : [{ title: 'Apresentação', layout: 'title' }] };
}
