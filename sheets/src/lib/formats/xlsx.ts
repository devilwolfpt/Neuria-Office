import type { BookModel } from './model';
import { XML_HEAD, esc, hex6 } from './xml';
import { zip } from './zip';

const colName = (n: number) => {
	let s = '';
	for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
	return s;
};
const num = (t: string) => {
	const s = t.trim().replace(/\s/g, '');
	if (!/^-?\d+([.,]\d+)?%?$/.test(s)) return null;
	const v = Number(s.replace('%', '').replace(',', '.'));
	return s.endsWith('%') ? v / 100 : v;
};
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export function xlsxFile(b: BookModel): Uint8Array {
	const accent = hex6(b.accent, '1F4E79');
	const sheets = b.sheets.length ? b.sheets : [{ name: 'Folha1', rows: [[]] }];
	const used = new Set<string>();
	const names = sheets.map((s, i) => {
		let n = (s.name || `Folha${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || `Folha${i + 1}`;
		while (used.has(n.toLowerCase())) n = n.slice(0, 28) + `_${i + 1}`;
		used.add(n.toLowerCase());
		return n;
	});
	// 0 default,1 header,2 text,3 number,4 percent,5 total number,6 total text
	const bd = '<left style="thin"><color rgb="FFD0D7DE"/></left><right style="thin"><color rgb="FFD0D7DE"/></right><top style="thin"><color rgb="FFD0D7DE"/></top><bottom style="thin"><color rgb="FFD0D7DE"/></bottom><diagonal/>';
	const styles = `${XML_HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${accent}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF0F7"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${bd}</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs></styleSheet>`;
	const files: Record<string, string> = {};
	sheets.forEach((s, si) => {
		const nCols = Math.max(1, ...s.rows.map((r) => r.length));
		const widths = Array.from({ length: nCols }, (_, c) => s.widths?.[c] ?? Math.min(50, Math.max(10, ...s.rows.map((r) => String(r[c] ?? '').length + 3))));
		const lastTotal = s.rows.length > 2 && /total|soma|média|media/i.test(s.rows[s.rows.length - 1][0] ?? '');
		const rows = s.rows.map((r, ri) => {
			const total = lastTotal && ri === s.rows.length - 1;
			const cells = r.map((raw, ci) => {
				const t = String(raw ?? '');
				if (t === '') return '';
				const ref = `${colName(ci)}${ri + 1}`;
				if (ri === 0 && s.rows.length > 1) return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>`;
				if (t.startsWith('=')) return `<c r="${ref}" s="${total ? 5 : 3}"><f>${esc(t.slice(1))}</f></c>`;
				const n = num(t);
				if (n !== null) return `<c r="${ref}" s="${t.trim().endsWith('%') ? 4 : total ? 5 : 3}"><v>${n}</v></c>`;
				return `<c r="${ref}" s="${total ? 6 : 2}" t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>`;
			}).join('');
			return `<row r="${ri + 1}"${ri === 0 ? ' ht="24" customHeight="1"' : ''}>${cells}</row>`;
		}).join('');
		const last = colName(nCols - 1);
		files[`xl/worksheets/sheet${si + 1}.xml`] = `${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ''} showGridLines="0">${s.freeze !== false && s.rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${s.rows.length > 1 ? `<autoFilter ref="A1:${last}${s.rows.length}"/>` : ''}</worksheet>`;
	});
	return zip({
		'[Content_Types].xml': `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
		'_rels/.rels': `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
		'xl/workbook.xml': `${XML_HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
		'xl/_rels/workbook.xml.rels': `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
		'xl/styles.xml': styles,
		...files
	});
}
