export interface ImgInfo { bytes: Uint8Array; ext: 'png' | 'jpeg'; w: number; h: number }
export function imgInfo(src: string | undefined): ImgInfo | null {
	const m = src?.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
	if (!m) return null;
	let bin: string;
	try { bin = atob(m[2]); } catch { return null; }
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	if (m[1].toLowerCase() === 'png') {
		if (bytes.length < 24) return null;
		const dv = new DataView(bytes.buffer);
		return { bytes, ext: 'png', w: dv.getUint32(16), h: dv.getUint32(20) };
	}
	return { bytes, ext: 'jpeg', w: 0, h: 0 };
}
