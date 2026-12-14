// eslint-disable-next-line no-control-regex
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
export const esc = (s: unknown) => String(s ?? '').replace(BAD, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export function hex6(c: string | undefined, fallback = '000000'): string {
	if (!c) return fallback;
	let s = c.trim().toLowerCase().replace('#', '');
	if (/^[0-9a-f]{3}$/.test(s)) s = [...s].map((ch) => ch + ch).join('');
	return /^[0-9a-f]{6}$/.test(s) ? s.toUpperCase() : fallback;
}
export interface Run { t: string; b?: boolean; i?: boolean; code?: boolean }
export function inlineRuns(s: string): Run[] {
	const out: Run[] = [];
	const re = /(\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|`(.+?)`)/g;
	let last = 0, m: RegExpExecArray | null;
	while ((m = re.exec(s))) {
		if (m.index > last) out.push({ t: s.slice(last, m.index) });
		if (m[2] ?? m[3]) out.push({ t: (m[2] ?? m[3])!, b: true });
		else if (m[4]) out.push({ t: m[4], i: true });
		else out.push({ t: m[5], code: true });
		last = m.index + m[0].length;
	}
	if (last < s.length) out.push({ t: s.slice(last) });
	return out.length ? out : [{ t: '' }];
}
