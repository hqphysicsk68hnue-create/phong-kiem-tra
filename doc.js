// Đọc đề từ file Word (.docx) theo mẫu: PHẦN I trắc nghiệm, II đúng/sai, III trả lời ngắn, IV tự luận.
// Đáp án: chữ cái được gạch chân, hoặc bảng đáp án sau dòng "Hết". Trả lời ngắn: dòng "A. 15", "Đáp án: 15", "Đáp số: 15", "<key=15>".
// Tự luận: lời giải nằm sau dòng "Lời giải:".
const TYPES = { I: 'mc', II: 'tf', III: 'sa', IV: 'es' };

// Quy ước nhóm trộn giống YoungMix, đặt trên một dòng riêng phía trên nhóm câu:
//   <g0> giữ nguyên, <g1> trộn câu, <g2> trộn đáp án, <g3> trộn cả câu và đáp án. <g3#2>: nhóm thuộc Phần II.
const MARK = /^#?<\s*#?g\s*([0-3])\s*(?:#\s*([1-4]))?\s*>$/i, ROMAN = ['I', 'II', 'III', 'IV'];

async function unzip(buf) {
  const v = new DataView(buf), u = new Uint8Array(buf), td = new TextDecoder();
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Đây không phải file .docx.');
  const files = {};
  for (let i = 0, p = v.getUint32(e + 16, true), n = v.getUint16(e + 10, true); i < n; i++) {
    const nl = v.getUint16(p + 28, true), name = td.decode(u.subarray(p + 46, p + 46 + nl));
    const o = v.getUint32(p + 42, true), size = v.getUint32(p + 20, true), packed = v.getUint16(p + 10, true);
    const s = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true), raw = u.slice(s, s + size);
    files[name] = async () => packed
      ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
      : raw;
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}

function mathText(e) {
  const t = e.localName, k = n => [...e.children].filter(c => c.localName === n).map(c => [...c.children].map(mathText).join('')).join('');
  if (t === 'f') return k('num') + '/' + k('den');
  if (t === 'rad') return '√(' + k('e') + ')';
  if (t === 'sSup') return k('e') + ({ 2: '²', 3: '³' }[k('sup')] || '^' + k('sup'));
  if (t === 'acc') return k('e') + '\u20d7';
  if (t === 't') return e.textContent;
  return /Pr$/.test(t) ? '' : [...e.children].map(mathText).join('');
}

// Tách các ý/phương án có nhãn (A. B. C. D. hoặc a) b) c) d)), kể cả khi viết chung một đoạn
function splitLabels(ch, first, marks) {
  const cut = []; let next = first.charCodeAt(0);
  const lead = ch.findIndex(c => c[0].trim());
  for (let i = 0; i < ch.length - 1; i++) {
    if (next > first.charCodeAt(0) + 3) break;
    const c = String.fromCharCode(next), before = i ? ch[i - 1][0] : '\n';
    if (ch[i][0] === c && marks.includes(ch[i + 1][0]) && (i === lead || /[\t\n]/.test(before) || (cut[0] === lead && /\s/.test(before)))) { cut.push(i); next++; }
  }
  return { pre: cut.length ? ch.slice(0, cut[0]) : ch, items: cut.map((x, n) => ch.slice(x, cut[n + 1])) };
}

// "3,3 m/s" -> "3,3"; đáp án không phải số thì giữ nguyên
const shortAns = s => (s.trim().match(/^[-−]?\d+(?:[.,]\d+)?/)?.[0] ?? s.trim()).replace('−', '-');
const headOf = t => t.match(/^PHẦN\s+(IV|III|II|I)\b/)?.[1] ?? t.match(/^(IV|III|II|I)\.\s*PHẦN\b/)?.[1];

// Đọc các bảng đáp án nằm sau phần đề
function readKey(exam, nodes) {
  let part;
  for (const e of nodes) {
    if (e.localName === 'p') { const h = headOf(e.textContent.trim()); if (h) part = exam.parts.find(p => p.type === TYPES[h]); continue; }
    if (!part) continue;
    const rows = [...e.children].filter(r => r.localName === 'tr').map(r => [...r.children].filter(c => c.localName === 'tc').map(c => [...c.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('').trim()));
    if (part.type === 'tf') {
      const h = rows[0]?.map(c => c.toLowerCase()) ?? [], at = ['a', 'b', 'c', 'd'].map(x => h.indexOf(x));
      if (at.includes(-1)) continue;
      for (const r of rows.slice(1)) { const q = part.qs[parseInt(r[0].replace(/\D/g, '')) - 1]; if (q) at.forEach((c, j) => { if (q.opts[j]) q.opts[j].ok = /^[ĐD]/i.test(r[c]); }); }
    } else for (let i = 0; i < rows.length - 1; i++) if (/^Câu/i.test(rows[i][0]) && /^(Đáp|ĐA|ĐS)/i.test(rows[i + 1][0])) rows[i].forEach((c, j) => {
      const q = j && part.qs[parseInt(c.replace(/\D/g, '')) - 1], a = rows[i + 1][j];
      if (!q || !a) return;
      if (part.type === 'mc') q.opts.forEach((o, n) => { o.ok = 'ABCD'[n] === a.trim().toUpperCase(); }); else if (part.type === 'sa') q.ans = shortAns(a);
    });
  }
}

const dataUrl = (bytes, type) => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob([bytes], { type })); });

async function readExam(buf, title) {
  const zip = await unzip(buf), td = new TextDecoder(), xml = async n => new DOMParser().parseFromString(td.decode(await zip[n]()), 'text/xml');
  if (!zip['word/document.xml']) throw new Error('File Word này thiếu nội dung.');
  const doc = await xml('word/document.xml'), rel = {};
  for (const r of (await xml('word/_rels/document.xml.rels')).getElementsByTagName('Relationship')) rel[r.getAttribute('Id')] = r.getAttribute('Target');
  const exam = { title, parts: [], bad: 0 };
  let part, q, sol = false, mark = null;
  const red = c => { const m = c?.getAttribute('w:val')?.match(/^(..)(..)(..)$/); return !!m && parseInt(m[1], 16) >= 0xb0 && parseInt(m[2], 16) < 0x50 && parseInt(m[3], 16) < 0x50; };
  const group = (p, g) => p.groups.push({ g: g ?? (p.type === 'es' ? 0 : p.type === 'sa' ? 1 : 3), lead: [] });
  const takeAns = s => { const m = s.trim().match(/^[<[(]?\s*(?:key|đáp án|đáp số|đs|đa|trả lời|A)\s*[.:=]\s*([^>\])]+)[>\])]?$/i); if (m) q.ans = shortAns(m[1]); return !!m; };
  for (const p of doc.getElementsByTagNameNS('*', 'p')) {
    if (!/wordprocessingml/.test(p.namespaceURI)) continue;
    const ch = [], im = [];
    const walk = (e, u, sub) => {
      for (const c of e.children) {
        const n = c.localName;
        if (n === 'r' && /wordprocessingml/.test(c.namespaceURI)) {
          const pr = [...c.children].find(x => x.localName === 'rPr'), get = k => pr && [...pr.children].find(x => x.localName === k);
          const un = get('u'), va = get('vertAlign');
          walk(c, (!!un && un.getAttribute('w:val') !== 'none') || red(get('color')), va?.getAttribute('w:val') === 'subscript');
        } else if (n === 'oMath' || n === 'oMathPara') for (const x of mathText(c)) ch.push([x, false, false]);
        else if (n === 't') for (const x of c.textContent) ch.push([x, u, sub]);
        else if (n === 'tab' && e.localName === 'r') ch.push(['\t', false, false]);
        else if (n === 'br' && e.localName === 'r') ch.push(['\n', false, false]);
        else if (n === 'object') { exam.bad++; for (const x of '[công thức]') ch.push([x, false, false]); }
        else if (n === 'drawing') { const b = c.getElementsByTagNameNS('*', 'blip')[0]; if (b) im.push(rel[b.getAttribute('r:embed')]); }
        else if (n !== 'pPr' && n !== 'rPr') walk(c, u, sub);
      }
    };
    walk(p, false, false);
    // ~x~ đánh dấu chỉ số dưới
    const str = a => { let s = '', on = false; for (const [c, , b] of a) { if (b !== on) { s += '~'; on = b; } s += c; } return (on ? s + '~' : s).trim(); };
    const t = str(ch); let m;
    const listed = [...p.children].some(x => x.localName === 'pPr' && [...x.children].some(y => y.localName === 'numPr' || (y.localName === 'pStyle' && /^ListNumber/.test(y.getAttribute('w:val')))));
    const add = (a, cutLabel) => { const s = str(a); q.opts.push({ t: (cutLabel ? s.replace(/^~?[A-Da-d][.)]~?/, '') : s).trim(), ok: !!a.find(c => c[0].trim())?.[1] }); };
    if ((m = t.match(MARK))) { mark = { g: +m[1], type: m[2] && TYPES[ROMAN[m[2] - 1]], n: m[2] }; continue; }
    if (part && /^[—–\-\s]*(HẾT|Hết)[—–\-\s.]*$|^(BẢNG |HƯỚNG DẪN GIẢI|)ĐÁP ÁN( VÀ|$)/.test(t)) {
      const all = [...doc.getElementsByTagNameNS('*', 'body')[0].children], i = all.indexOf(p);
      if (i >= 0) { readKey(exam, all.slice(i + 1).filter(x => x.localName === 'p' || x.localName === 'tbl')); break; }
    }
    if ((m = headOf(t))) { part = { type: TYPES[m], head: t, qs: [], groups: [] }; group(part, mark?.g); mark = null; exam.parts.push(part); q = null; continue; }
    if (mark && (t || im.length)) {
      if (mark.type && mark.type !== part?.type) { part = { type: mark.type, head: 'PHẦN ' + ROMAN[mark.n - 1] + '.', qs: [], groups: [] }; exam.parts.push(part); }
      if (part) { group(part, mark.g); q = null; mark = null; }
    }
    if (!part) continue;
    if ((m = t.match(/^Câu\s*\d+\s*[.:]\s*/))) {
      q = { body: [], opts: [], ans: '', sol: [], gi: part.groups.length - 1 }; part.qs.push(q); sol = false;
      const s = part.type === 'tf' ? splitLabels(ch, 'a', ').') : part.type === 'mc' ? splitLabels(ch, 'A', '.') : { pre: ch, items: [] };
      q.body.push(str(s.pre).replace(/^Câu\s*\d+\s*[.:]\s*/, '')); s.items.forEach(a => add(a, true));
      if (part.type === 'sa') q.body = q.body[0].split('\n').filter(x => !takeAns(x));
    }
    else if (q && t && (part.type === 'mc' || part.type === 'tf') && q.opts.length < 4) {
      // Nhãn kế tiếp tùy số ý đã đọc: a) b) c) d) ở các đoạn khác nhau vẫn ghép đúng thứ tự
      const s = splitLabels(ch, String.fromCharCode((part.type === 'tf' ? 97 : 65) + q.opts.length), part.type === 'tf' ? ').' : '.');
      if (s.items.length) { const x = str(s.pre); if (x) q.body.push(x); s.items.slice(0, 4 - q.opts.length).forEach(a => add(a, true)); }
      else if (part.type === 'tf' && listed) add(ch, false);
      else q.body.push(t);
    }
    else if (q && part.type === 'sa') q.body.push(...t.split('\n').filter(x => x.trim() && !takeAns(x)));
    else if (q && part.type === 'es' && /^Lời giải/i.test(t)) sol = true;
    else if (q && t) (sol ? q.sol : q.body).push(t);
    else if (!q && t && part.type !== 'es') part.groups[part.groups.length - 1].lead.push(t);
    for (const i of im) if (i) { const ext = i.split('.').pop().toLowerCase(); if (/png|jpe?g|gif/.test(ext)) (q ? q.body : part.groups[part.groups.length - 1].lead).push({ img: await dataUrl(await zip['word/' + i](), 'image/' + ext.replace('jpg', 'jpeg')) }); }
  }
  exam.parts = exam.parts.filter(x => x.qs.length);
  for (const p of exam.parts) {
    const used = [...new Set(p.qs.map(x => x.gi))]; p.groups = used.map(i => p.groups[i]); p.qs.forEach(x => { x.gi = used.indexOf(x.gi); });
    if (p.type === 'es') for (const x of p.qs) { x.sol = x.sol.join('\n'); x.rub = ''; const pt = String(x.body[0]).match(/\((\d+(?:[.,]\d+)?)\s*điểm\)/i); x.pt = pt ? +pt[1].replace(',', '.') : 1; }
  }
  if (!exam.parts.length) throw new Error('Không thấy "PHẦN I" và "Câu 1" trong file. Đề cần theo đúng mẫu.');
  return exam;
}
