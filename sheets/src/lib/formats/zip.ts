/** Minimal ZIP writer (store only). Enough for .docx / .xlsx / .pptx. */
const enc = new TextEncoder();
let table: Uint32Array | undefined;
export function crc32(b: Uint8Array): number {
	if (!table) {
		table = new Uint32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
			table[n] = c >>> 0;
		}
	}
	let c = 0xffffffff;
	for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}
export type ZipFiles = Record<string, string | Uint8Array>;
export function zip(files: ZipFiles): Uint8Array {
	const entries = Object.entries(files).map(([name, data]) => ({ name: enc.encode(name), data: typeof data === 'string' ? enc.encode(data) : data }));
	let size = 22;
	for (const e of entries) size += 30 + e.name.length + e.data.length + 46 + e.name.length;
	const out = new Uint8Array(size);
	const dv = new DataView(out.buffer);
	let p = 0;
	const offsets: number[] = [], crcs: number[] = [];
	for (const e of entries) {
		const crc = crc32(e.data);
		crcs.push(crc); offsets.push(p);
		dv.setUint32(p, 0x04034b50, true); dv.setUint16(p + 4, 20, true); dv.setUint16(p + 6, 0x0800, true);
		dv.setUint16(p + 12, 0x0021, true); dv.setUint32(p + 14, crc, true);
		dv.setUint32(p + 18, e.data.length, true); dv.setUint32(p + 22, e.data.length, true);
		dv.setUint16(p + 26, e.name.length, true);
		out.set(e.name, p + 30); out.set(e.data, p + 30 + e.name.length);
		p += 30 + e.name.length + e.data.length;
	}
	const cd = p;
	entries.forEach((e, i) => {
		dv.setUint32(p, 0x02014b50, true); dv.setUint16(p + 4, 20, true); dv.setUint16(p + 6, 20, true);
		dv.setUint16(p + 8, 0x0800, true); dv.setUint16(p + 14, 0x0021, true);
		dv.setUint32(p + 16, crcs[i], true); dv.setUint32(p + 20, e.data.length, true); dv.setUint32(p + 24, e.data.length, true);
		dv.setUint16(p + 28, e.name.length, true); dv.setUint32(p + 42, offsets[i], true);
		out.set(e.name, p + 46);
		p += 46 + e.name.length;
	});
	dv.setUint32(p, 0x06054b50, true); dv.setUint16(p + 8, entries.length, true); dv.setUint16(p + 10, entries.length, true);
	dv.setUint32(p + 12, p - cd, true); dv.setUint32(p + 16, cd, true);
	return out;
}
