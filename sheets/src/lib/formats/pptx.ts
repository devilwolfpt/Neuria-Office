import type { DeckModel, El } from './model';
import { SW } from './deck';
import { chartPrims } from './chart';
import { imgInfo } from './img';
import { XML_HEAD, esc, hex6 } from './xml';
import { zip } from './zip';

const EW = 12192000, EH = 6858000, K = EW / SW;
const e = (v: number) => Math.round(v * K);
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const xfrm = (el: { x: number; y: number; w: number; h: number }) => `<a:xfrm><a:off x="${e(el.x)}" y="${e(el.y)}"/><a:ext cx="${e(el.w)}" cy="${e(el.h)}"/></a:xfrm>`;
const sz = (size: number) => Math.round(size * 0.75 * 100);

const FILL = (c: string | undefined, op?: number) =>
	!c ? '<a:noFill/>' : `<a:solidFill><a:srgbClr val="${hex6(c)}">${op != null && op < 1 ? `<a:alpha val="${Math.round(op * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>`;
const rotAttr = (el: { rot?: number }) => (el.rot ? ` rot="${Math.round((((el.rot % 360) + 360) % 360) * 60000)}"` : '');
const xf = (el: { x: number; y: number; w: number; h: number; rot?: number; flipH?: boolean; flipV?: boolean }) =>
	`<a:xfrm${rotAttr(el)}${el.flipH ? ' flipH="1"' : ''}${el.flipV ? ' flipV="1"' : ''}><a:off x="${e(el.x)}" y="${e(el.y)}"/><a:ext cx="${e(el.w)}" cy="${e(el.h)}"/></a:xfrm>`;

function shape(el: Extract<El, { type: 'rect' }>, i: number) {
	const g = el.geom ?? (el.ellipse ? 'ellipse' : el.radius ? 'roundRect' : 'rect');
	const line = g === 'line';
	const av = g === 'roundRect' ? '<a:gd name="adj" fmla="val 12000"/>' : g === 'pie' && el.adj ? `<a:gd name="adj1" fmla="val ${Math.round(((el.adj[0] % 360) + 360) % 360 * 60000)}"/><a:gd name="adj2" fmla="val ${Math.round(((el.adj[1] % 360) + 360) % 360 * 60000)}"/>` : '';
	const sw = (el.strokeW ?? 2) * 0.75 * 12700;
	const ln = line
		? `<a:ln w="${Math.round(sw)}">${FILL(el.stroke ?? el.fill)}${el.dash ? '<a:prstDash val="dash"/>' : ''}${el.arrow === 'both' ? '<a:headEnd type="triangle"/>' : ''}${el.arrow === 'end' || el.arrow === 'both' ? '<a:tailEnd type="triangle"/>' : ''}</a:ln>`
		: el.stroke ? `<a:ln w="${Math.round(sw)}">${FILL(el.stroke)}${el.dash ? '<a:prstDash val="dash"/>' : ''}</a:ln>` : '<a:ln><a:noFill/></a:ln>';
	const tag = line ? 'p:cxnSp' : 'p:sp';
	const nv = line ? `<p:nvCxnSpPr><p:cNvPr id="${i}" name="Linha ${i}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>` : `<p:nvSpPr><p:cNvPr id="${i}" name="${el.name ? esc(el.name) : 'Forma ' + i}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>`;
	return `<${tag}>${nv}<p:spPr>${xf(el)}<a:prstGeom prst="${g}"><a:avLst>${av}</a:avLst></a:prstGeom>${line ? '' : FILL(el.fill, el.opacity)}${ln}</p:spPr>${line ? '' : '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="pt-PT"/></a:p></p:txBody>'}</${tag}>`;
}
function text(el: Extract<El, { type: 'text' }>, i: number) {
	const ps = el.paras.map((p) => {
		const algn = p.align === 'c' ? 'ctr' : p.align === 'r' ? 'r' : p.align === 'j' ? 'just' : 'l';
		const bu = p.bullet ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buNone/>';
		return `<a:p><a:pPr algn="${algn}"${p.bullet ? ' marL="285750" indent="-285750"' : ''}><a:spcBef><a:spcPts val="${p.bullet ? 900 : 0}"/></a:spcBef>${bu}</a:pPr><a:r><a:rPr lang="pt-PT" sz="${sz(p.size)}" b="${p.bold ? 1 : 0}" i="${p.italic ? 1 : 0}"${p.underline ? ' u="sng"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${hex6(p.color, '1B2733')}"/></a:solidFill><a:latin typeface="${esc(p.font || 'Calibri')}"/></a:rPr><a:t>${esc(p.text)}</a:t></a:r></a:p>`;
	}).join('');
	const anchor = el.anchor === 'm' ? 'ctr' : el.anchor === 'b' ? 'b' : 't';
	const pad = el.fill || el.stroke ? 91440 : 0;
	return `<p:sp><p:nvSpPr><p:cNvPr id="${i}" name="Texto ${i}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xf(el)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${FILL(el.fill)}${el.stroke ? `<a:ln w="12700">${FILL(el.stroke)}</a:ln>` : '<a:ln><a:noFill/></a:ln>'}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${pad}" tIns="${pad / 2}" rIns="${pad}" bIns="${pad / 2}" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${ps}</p:txBody></p:sp>`;
}
function table(el: Extract<El, { type: 'table' }>, i: number) {
	const cols = Math.max(1, ...el.rows.map((r) => r.length));
	const cw = Math.floor(e(el.w) / cols), rh = Math.floor(e(el.h) / Math.max(1, el.rows.length));
	const fs = sz(el.size ?? 16);
	const ln = (s: string) => `<a:${s} w="6350"><a:solidFill><a:srgbClr val="D5DAE0"/></a:solidFill></a:${s}>`;
	const rows = el.rows.map((r, ri) => {
		const head = ri === 0;
		const cells = Array.from({ length: cols }, (_, ci) => {
			const fill = head ? hex6(el.color) : ri % 2 ? 'F4F6F9' : 'FFFFFF';
			return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-PT" sz="${fs}" b="${head ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${head ? 'FFFFFF' : '1B2733'}"/></a:solidFill></a:rPr><a:t>${esc(r[ci] ?? '')}</a:t></a:r></a:p></a:txBody><a:tcPr marL="91440" marR="91440" marT="45720" marB="45720" anchor="ctr">${ln('lnL')}${ln('lnR')}${ln('lnT')}${ln('lnB')}<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></a:tcPr></a:tc>`;
		}).join('');
		return `<a:tr h="${rh}">${cells}</a:tr>`;
	}).join('');
	return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${i}" name="Tabela ${i}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${e(el.x)}" y="${e(el.y)}"/><a:ext cx="${e(el.w)}" cy="${e(el.h)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${Array(cols).fill(`<a:gridCol w="${cw}"/>`).join('')}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}
function picture(el: Extract<El, { type: 'img' }>, i: number, rid: string) {
	return `<p:pic><p:nvPicPr><p:cNvPr id="${i}" name="Imagem ${i}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xf(el)}<a:prstGeom prst="${el.geom ?? 'rect'}"><a:avLst>${el.geom === 'roundRect' ? '<a:gd name="adj" fmla="val 12000"/>' : ''}</a:avLst></a:prstGeom></p:spPr></p:pic>`;
}

/** chart element -> plain shapes */
function expandChart(el: Extract<El, { type: 'chart' }>): El[] {
	let n = 0;
	const id = () => `c${++n}`;
	return chartPrims(el.chart, el.color, el.w, el.h).map((p): El => {
		if (p.k === 'rect') return { id: id(), type: 'rect', x: el.x + p.x, y: el.y + p.y, w: p.w, h: p.h, fill: p.fill, radius: p.radius };
		if (p.k === 'ellipse') return { id: id(), type: 'rect', x: el.x + p.x, y: el.y + p.y, w: p.w, h: p.h, fill: p.fill, ellipse: true };
		if (p.k === 'pie') return { id: id(), type: 'rect', x: el.x + p.cx - p.r, y: el.y + p.cy - p.r, w: p.r * 2, h: p.r * 2, fill: p.fill, geom: 'pie', adj: [p.a0, p.a1] };
		if (p.k === 'seg') {
			const L = Math.hypot(p.x2 - p.x1, p.y2 - p.y1), cx = (p.x1 + p.x2) / 2, cy = (p.y1 + p.y2) / 2;
			return { id: id(), type: 'rect', x: el.x + cx - L / 2, y: el.y + cy - p.width / 2, w: L, h: p.width, fill: p.color, rot: (Math.atan2(p.y2 - p.y1, p.x2 - p.x1) * 180) / Math.PI };
		}
		return { id: id(), type: 'text', x: el.x + p.x, y: el.y + p.y, w: p.w, h: p.h, anchor: 'm', paras: [{ text: p.text, size: p.size, bold: p.bold, color: p.color, align: p.align === 'c' ? 'c' : p.align === 'r' ? 'r' : 'l' }] };
	});
}

export function pptxFile(d: DeckModel): Uint8Array {
	const files: Record<string, string> = {};
	const slides = d.slides.length ? d.slides : [{ bg: 'FFFFFF', els: [] as El[] }];
	const media: Record<string, Uint8Array> = {};
	const exts = new Set<string>();
	let mediaN = 0;
	slides.forEach((s, si) => {
		let i = 2;
		const rels: string[] = [`<Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`];
		const flat = s.els.flatMap((el) => (el.type === 'chart' ? expandChart(el) : [el]));
		const body = flat.map((el) => {
			i++;
			if (el.type === 'rect') return shape(el, i);
			if (el.type === 'text') return text(el, i);
			if (el.type === 'table') return table(el, i);
			if (el.type === 'chart') return '';
			const info = imgInfo(el.src);
			if (!info) return shape({ id: el.id, type: 'rect', x: el.x, y: el.y, w: el.w, h: el.h, fill: 'E3E7EC', geom: el.geom, rot: el.rot }, i);
			const name = `image${++mediaN}.${info.ext === 'jpeg' ? 'jpg' : 'png'}`;
			media[`ppt/media/${name}`] = info.bytes;
			exts.add(info.ext);
			const rid = `rId${rels.length + 1}`;
			rels.push(`<Relationship Id="${rid}" Type="${REL}/image" Target="../media/${name}"/>`);
			return picture(el, i, rid);
		}).join('');
		files[`ppt/slides/slide${si + 1}.xml`] = `${XML_HEAD}<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex6(s.bg, 'FFFFFF')}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${body}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
		files[`ppt/slides/_rels/slide${si + 1}.xml.rels`] = `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
	});
	const clr = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
	const fill3 = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3);
	const ln3 = [6350, 12700, 19050].map((w) => `<a:ln w="${w}"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>`).join('');
	const theme = `${XML_HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Officify"><a:themeElements><a:clrScheme name="Officify">${clr('dk1', '1B2733')}${clr('lt1', 'FFFFFF')}${clr('dk2', '16202B')}${clr('lt2', 'F4F6F9')}${clr('accent1', hex6(d.accent))}${clr('accent2', 'E4572E')}${clr('accent3', '17BEBB')}${clr('accent4', 'FFC914')}${clr('accent5', '76B041')}${clr('accent6', '7B5EA7')}${clr('hlink', '0563C1')}${clr('folHlink', '954F72')}</a:clrScheme><a:fontScheme name="Officify"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Officify"><a:fillStyleLst>${fill3}</a:fillStyleLst><a:lnStyleLst>${ln3}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill3}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
	const tree = '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>';
	const master = `${XML_HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`;
	const layout = `${XML_HEAD}<p:sldLayout ${NS} type="blank" preserve="1">${tree}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
	const CT = 'application/vnd.openxmlformats-officedocument.presentationml';
	const RELS = (inner: string) => `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`;
	return zip({
		'[Content_Types].xml': `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts.has('png') ? '<Default Extension="png" ContentType="image/png"/>' : ''}${exts.has('jpeg') ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ''}<Override PartName="/ppt/presentation.xml" ContentType="${CT}.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${CT}.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${CT}.slide+xml"/>`).join('')}</Types>`,
		'_rels/.rels': RELS(`<Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/>`),
		'ppt/presentation.xml': `${XML_HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${EW}" cy="${EH}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
		'ppt/_rels/presentation.xml.rels': RELS(`<Relationship Id="rId1" Type="${REL}/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slides.map((_, i) => `<Relationship Id="rId${i + 2}" Type="${REL}/slide" Target="slides/slide${i + 1}.xml"/>`).join('')}<Relationship Id="rId${slides.length + 2}" Type="${REL}/theme" Target="theme/theme1.xml"/>`),
		'ppt/slideMasters/slideMaster1.xml': master,
		'ppt/slideMasters/_rels/slideMaster1.xml.rels': RELS(`<Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${REL}/theme" Target="../theme/theme1.xml"/>`),
		'ppt/slideLayouts/slideLayout1.xml': layout,
		'ppt/slideLayouts/_rels/slideLayout1.xml.rels': RELS(`<Relationship Id="rId1" Type="${REL}/slideMaster" Target="../slideMasters/slideMaster1.xml"/>`),
		'ppt/theme/theme1.xml': theme,
		...files,
		...media
	});
}
