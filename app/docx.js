// 워드 파일 만들기. 한글에서도 열린다.
const Docx = (() => {
  const x = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}<w:sz w:val="${o.sz || 20}"/></w:rPr>${String(t ?? '').split('\n').map(l => `<w:t xml:space="preserve">${x(l)}</w:t>`).join('<w:br/>')}</w:r>`;
  const p = (t, o = {}) => `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after ?? 60}" w:line="300" w:lineRule="auto"/>${o.ind ? `<w:ind w:left="${o.ind}" w:hanging="${o.hang || 0}"/>` : ''}${o.al ? `<w:jc w:val="${o.al}"/>` : ''}</w:pPr>${run(t, o)}</w:p>`;
  const table = (rows, w, head = true) => { const sum = w.reduce((a, b) => a + b, 0);
    return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map(v => `<w:gridCol w:w="${v}"/>`).join('')}</w:tblGrid>${rows.map((r, i) => `<w:tr>${r.map((c, j) => `<w:tc><w:tcPr><w:tcW w:w="${Math.round(w[j] / sum * 5000)}" w:type="pct"/>${head && !i ? '<w:shd w:val="clear" w:color="auto" w:fill="EEEEEC"/>' : ''}</w:tcPr>${p(c, { b: head && !i, sz: 18, after: 30 })}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>${p('', { after: 40 })}`; };
  const sect = (cols, last) => { const s = `<w:sectPr>${last ? '' : ''}<w:type w:val="nextPage"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="900" w:bottom="1000" w:left="900" w:header="500" w:footer="500" w:gutter="0"/><w:cols w:num="${cols}" w:space="500"${cols > 1 ? ' w:sep="1"' : ''}/></w:sectPr>`; return last ? s : `<w:p><w:pPr>${s}</w:pPr></w:p>`; };
  // sections: [{cols, body}]
  async function build(sections) {
    await Files.lib('jszip.min.js');
    const z = new JSZip(), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    z.file('[Content_Types].xml', H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
    z.file('_rels/.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    z.file('word/_rels/document.xml.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    z.file('word/styles.xml', H + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="바탕" w:hAnsi="바탕" w:eastAsia="바탕"/><w:sz w:val="20"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>');
    z.file('word/document.xml', H + `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${sections.map((s, i) => s.body + sect(s.cols || 1, i === sections.length - 1)).join('')}</w:body></w:document>`);
    return z.generateAsync({ type: 'blob' });
  }
  const plain = (title, text) => p(title, { b: true, sz: 28, after: 160 }) + String(text).split('\n').map(l => /^#+ /.test(l) ? p(l.replace(/^#+ /, ''), { b: true, sz: 22, before: 160, keep: true }) : /^[-•] /.test(l) ? p('· ' + l.slice(2), { ind: 260, hang: 200 }) : p(l)).join('');
  return { p, table, build, plain };
})();
