// writes a small .xlsx file: a zip of XML parts, stored without compression
const NS = 'http://schemas.openxmlformats.org';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = s => String(s).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const letter = i => i < 26 ? String.fromCharCode(65 + i) : letter(Math.floor(i / 26) - 1) + letter(i % 26);

const TONES = { blue: 'FF0B4FB0', green: 'FF0A6148', indigo: 'FF1D2263' };
const FORMATS = { naira: '"₦"#,##0;[Red]-"₦"#,##0;"-"', litres: '#,##0.00;[Red]-#,##0.00;"-"', date: 'ddd d mmm yyyy' };
const formatId = Object.fromEntries(Object.keys(FORMATS).map((k, i) => [k, 164 + i]));
// name: [font, fill, border, number format, alignment]
const STYLES = {
  plain: [0, 0, 0, 0, ''], title: [2, 0, 0, 0, ''], soft: [3, 0, 0, 0, ''], text: [0, 0, 1, 0, 'vertical="top" wrapText="1"'],
  date: [0, 0, 1, formatId.date, 'horizontal="left" vertical="top"'], naira: [0, 0, 1, formatId.naira, 'vertical="top"'], litres: [0, 0, 1, formatId.litres, 'vertical="top"'],
  total: [4, 2, 2, 0, ''], nairaTotal: [4, 2, 2, formatId.naira, ''], litresTotal: [4, 2, 2, formatId.litres, ''],
  headblue: [1, 3, 0, 0, 'horizontal="center" vertical="center" wrapText="1"'], headgreen: [1, 4, 0, 0, 'horizontal="center" vertical="center" wrapText="1"'], headindigo: [1, 5, 0, 0, 'horizontal="center" vertical="center" wrapText="1"'],
};
const styleId = Object.fromEntries(Object.keys(STYLES).map((k, i) => [k, i]));

function styles() {
  const fill = rgb => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const font = (extra, size = 11, rgb = 'FF14203A') => `<font>${extra}<sz val="${size}"/><color rgb="${rgb}"/><name val="Calibri"/><family val="2"/></font>`;
  const side = (tag, style) => `<${tag} style="${style}"><color rgb="FFC9CFDA"/></${tag}>`;
  const xfs = Object.values(STYLES).map(([f, bg, b, n, a]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${bg}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${a ? ` applyAlignment="1"><alignment ${a}/></xf>` : '/>'}`);
  return `${HEAD}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="3">${Object.entries(FORMATS).map(([k, v]) => `<numFmt numFmtId="${formatId[k]}" formatCode="${esc(v)}"/>`).join('')}</numFmts>
<fonts count="5">${font('')}${font('<b/>', 11, 'FFFFFFFF')}${font('<b/>', 16)}${font('', 11, 'FF4D596F')}${font('<b/>')}</fonts>
<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['FFF7ECD6', TONES.blue, TONES.green, TONES.indigo].map(fill).join('')}</fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/>${side('bottom', 'thin')}<diagonal/></border><border><left/><right/>${side('top', 'medium')}<bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

function sheetXml({ rows, widths, freeze: [fr, fc], tone }) {
  const cell = (c, r, i) => {
    const at = `${letter(i)}${r + 1}`, s = styleId[c.s === 'head' ? `head${tone}` : c.s ?? 'plain'];
    if (typeof c.v === 'number') return `<c r="${at}" s="${s}">${c.f ? `<f>${esc(c.f)}</f>` : ''}<v>${c.v}</v></c>`;
    return `<c r="${at}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(c.v ?? '')}</t></is></c>`;
  };
  return `${HEAD}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetPr><tabColor rgb="${TONES[tone]}"/><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="${fc}" ySplit="${fr}" topLeftCell="${letter(fc)}${fr + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18" customHeight="1"/>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.map((row, r) => `<row r="${r + 1}"${row[0]?.s === 'head' ? ' ht="32" customHeight="1"' : row[0]?.s === 'title' ? ' ht="26" customHeight="1"' : ''}>${row.map((c, i) => cell(c, r, i)).join('')}</row>`).join('')}</sheetData>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = bytes => { let c = ~0; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

function zip(files) {
  const text = new TextEncoder(), parts = [], index = [];
  let at = 0;
  const block = (fields, ...tail) => {
    const view = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0)));
    let i = 0;
    for (const [size, v] of fields) { size === 2 ? view.setUint16(i, v, true) : view.setUint32(i, v, true); i += size; }
    return [new Uint8Array(view.buffer), ...tail];
  };
  for (const [path, xml] of Object.entries(files)) {
    const name = text.encode(path), data = text.encode(xml);
    const common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5C21], [4, crc(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    index.push(...block([[4, 0x02014B50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]], name));
    const local = block([[4, 0x04034B50], ...common], name, data);
    parts.push(...local);
    at += local.reduce((n, p) => n + p.length, 0);
  }
  const size = index.reduce((n, p) => n + p.length, 0), count = Object.keys(files).length;
  return new Blob([...parts, ...index, ...block([[4, 0x06054B50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, at], [2, 0]])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function workbook(sheets) {
  const each = draw => sheets.map((s, i) => draw(s, i + 1)).join('');
  const part = (path, type) => `<Override PartName="/xl/${path}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;
  const link = (id, type, to) => `<Relationship Id="rId${id}" Type="${NS}/officeDocument/2006/relationships/${type}" Target="${to}"/>`;
  return zip({
    '[Content_Types].xml': `${HEAD}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('workbook', 'sheet.main')}${part('styles', 'styles')}${each((s, i) => part(`worksheets/sheet${i}`, 'worksheet'))}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships">${link(1, 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${each((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i}" r:id="rId${i}"/>`)}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships">${each((s, i) => link(i, 'worksheet', `worksheets/sheet${i}.xml`))}${link(sheets.length + 1, 'styles', 'styles.xml')}</Relationships>`,
    'xl/styles.xml': styles(),
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)])),
  });
}
