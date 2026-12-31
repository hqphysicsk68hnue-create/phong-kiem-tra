{
const $ = i => document.getElementById(i);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const txt = s => esc(s).replace(/~([^~]+)~/g, '<sub>$1</sub>').replace(/([A-Za-z])\u20d7/g, '<span class="vec">$1</span>').replace(/\n/g, '<br>');
const pt = n => String(Math.round(n * 100) / 100);           // điểm luôn viết dấu chấm: 11.5
const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const n2 = s => { const t = String(s).trim().replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(t) ? +t : NaN; };
const NAME = { mc: 'Trắc nghiệm', tf: 'Đúng/sai', sa: 'Trả lời ngắn', es: 'Tự luận' }, UP = 'ABCD', LO = 'abcd';
const G = ['g0: giữ nguyên', 'g1: trộn câu hỏi', 'g2: trộn đáp án', 'g3: trộn câu và đáp án'];
const MAXP = 4;                                               // số ảnh tối đa mỗi câu tự luận
const TF = [0, .1, .25, .5, 1];                               // phần điểm khi đúng 0..4 ý
let classes = [], pick = 0, exam, sessions = [], results = [], run = null, cur = null, timer;

// ---- Lưu trên trình duyệt (IndexedDB vì đề có hình)
const dbp = new Promise(ok => { try { const r = indexedDB.open('phong-kiem-tra', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const load = async k => { const d = await dbp; if (!d) return; return new Promise(ok => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(); }); };
const save = async (k, v) => { const d = await dbp; try { d?.transaction('kv', 'readwrite').objectStore('kv').put(structuredClone(v), k); } catch {} };
let dt; const draft = () => { clearTimeout(dt); dt = setTimeout(() => save('draft', exam), 300); };

const view = v => {
  for (const i of ['home', 'cls', 'list', 'exam', 'done']) $(i).hidden = i !== v;
  $('top').hidden = v === 'exam'; $('t1').setAttribute('aria-selected', v === 'home'); $('t3').setAttribute('aria-selected', v === 'cls'); $('t2').setAttribute('aria-selected', v === 'list' || v === 'done'); scrollTo(0, 0);
};
const ask = (title, html, yes, no) => new Promise(ok => {
  $('dt').textContent = title; $('db').innerHTML = html; $('dy').textContent = yes; $('dn').textContent = no; $('dlg').showModal();
  let r = false; $('dy').onclick = () => { r = true; $('dlg').close(); }; $('dn').onclick = () => $('dlg').close(); $('dlg').onclose = () => ok(r);
});
const body = a => a.map(b => b.img ? `<img alt="Hình của câu hỏi" src="${esc(b.img)}">` : `<p>${txt(b)}</p>`).join('');
const qmax = (e, p, q) => p.type === 'es' ? q.pt : e.pts[p.type];
const full = (e, p) => p.qs.reduce((s, q) => s + qmax(e, p, q), 0);
const total = e => Math.round(e.parts.reduce((s, p) => s + full(e, p), 0) * 1000) / 1000;

// ---- Soạn đề: thông tin bên trái, xem trước bên phải
const lacks = () => exam.parts.flatMap(p => p.qs.map((q, i) => (p.type === 'mc' && q.opts.filter(o => o.ok).length !== 1) || (p.type === 'tf' && (q.opts.length !== 4 || !q.opts.some(o => o.ok))) || (p.type === 'sa' && !q.ans) || (p.type === 'es' && !q.sol.trim() && !q.rub.trim()) ? NAME[p.type] + ' câu ' + (i + 1) : '')).filter(Boolean);
function check() {
  const t = total(exam), l = lacks();
  $('total').textContent = 'Tổng điểm: ' + pt(t); $('total').className = t === 10 ? 'good' : 'bad';
  $('sum').innerHTML = `<span>${exam.parts.length} phần, ${exam.parts.reduce((s, p) => s + p.qs.length, 0)} câu</span><b>${exam.parts.map(p => p.qs.length).join(' | ')}</b>`;
  $('miss').textContent = [l.length ? 'Thiếu đáp án: ' + l.join(', ') + '.' : '', exam.bad ? exam.bad + ' công thức MathType chưa đọc được.' : ''].join(' ').trim(); $('miss').hidden = !$('miss').textContent;
}
// Cơ sở chấm của một câu tự luận: điểm, lời giải, barem (gõ tay, AI gợi ý, hoặc ảnh viết tay)
function basis(a, i) {
  const q = exam.parts[a].qs[i], at = `data-a="${a}" data-i="${i}"`, S = q.sug;
  return `<label class="f" style="max-width:130px">Điểm của câu<input type="text" inputmode="decimal" ${at} data-k="pt" value="${pt(q.pt)}"></label><label class="f">Lời giải mẫu<textarea ${at} data-k="sol">${esc(q.sol)}</textarea></label><label class="f">Barem chấm<textarea ${at} data-k="rub" placeholder="Ví dụ: đúng công thức 0.25, thay số 0.25, kết quả và đơn vị 0.5">${esc(q.rub)}</textarea></label>
  <div class="act"><button ${at} data-rub="1">AI gợi ý barem</button><label class="file">Gửi ảnh barem viết tay<input type="file" accept="image/*" multiple ${at} data-rp="1"></label>${q.own ? `<button ${at} data-del="1">Xóa câu này</button>` : ''}</div>
  <p role="status" id="bs-${a}-${i}" style="margin:8px 0 0"></p>
  ${q.rubPics?.length ? `<div class="shots">${thumbs(q.rubPics)}</div><div class="act"><button ${at} data-nopic="1">Bỏ ảnh barem</button></div>` : ''}
  ${S ? `<div class="ai"><b>${S.read ? 'AI chép từ ảnh barem của cô' : 'AI gợi ý barem'}, chờ cô duyệt</b>${S.sol && !q.sol.trim() ? `<label class="f" style="margin-top:8px">Lời giải<textarea ${at} data-s="sol">${esc(S.sol)}</textarea></label>` : ''}<label class="f" style="margin-top:8px">Barem<textarea ${at} data-s="rub">${esc(S.rub)}</textarea></label>${Math.abs(S.sum - q.pt) > 1e-9 ? `<p class="bad">Tổng barem là ${pt(S.sum)}, khác điểm của câu là ${pt(q.pt)}.</p>` : ''}${S.check ? `<p class="bad">Cô nên xem lại: ${esc(S.check)}</p>` : ''}<div class="act"><button class="main" ${at} data-use="1">${q.rub.trim() ? 'Thay barem hiện tại' : 'Dùng barem này'}</button><button ${at} data-skip="1">Bỏ gợi ý</button></div></div>` : ''}
  <small>AI chấm gợi ý theo lời giải và barem ở trên. Cô duyệt mới tính điểm.</small>`;
}
const redo = (a, i) => { const e = $(`ba-${a}-${i}`); if (e) e.innerHTML = basis(a, i); check(); draft(); };
// ---- AI gợi ý đáp án cho trắc nghiệm, đúng/sai, trả lời ngắn. Giáo viên bấm "Dùng" mới đổi đáp án.
const sameAns = (p, q, x) => p.type === 'mc' ? q.opts.findIndex(o => o.ok) === x : p.type === 'tf' ? q.opts.every((o, j) => o.ok === x[j]) : Math.abs(n2(q.ans) - n2(x)) < 1e-9 || q.ans.toLowerCase() === x.toLowerCase();
const noAns = (p, q) => p.type === 'sa' ? !q.ans : !q.opts.some(o => o.ok);
function hint(a, i) {
  const p = exam.parts[a], q = p.qs[i], at = `data-a="${a}" data-i="${i}"`, H = q.hint;
  if (!H) return `<div class="act"><button ${at} data-hint="1">AI gợi ý đáp án</button><span role="status" id="hs-${a}-${i}" style="align-self:center"></span></div>`;
  const same = sameAns(p, q, H.ans), say = p.type === 'mc' ? UP[H.ans] : p.type === 'tf' ? H.ans.map((v, j) => LO[j] + (v ? ' Đúng' : ' Sai')).join(', ') : H.ans;
  return `<div class="ai"><b class="${same ? 'good' : 'bad'}">AI gợi ý: ${esc(say)}. ${same ? 'Trùng đáp án của cô.' : noAns(p, q) ? 'Câu này chưa có đáp án.' : 'Khác đáp án của cô.'}</b><p style="margin:6px 0 0">${txt(H.why)}</p>${H.sure ? '' : '<p class="bad" style="margin:6px 0 0">AI không chắc câu này, cô nên tự giải lại.</p>'}<div class="act">${same ? '' : `<button class="main" ${at} data-take="1">Dùng đáp án này</button>`}<button ${at} data-nohint="1">Bỏ gợi ý</button></div></div>`;
}
const where = q => { for (const [a, p] of exam.parts.entries()) { const i = p.qs.indexOf(q); if (i >= 0) return [a, i]; } };
let hinting = false;
async function hints(list, say) {
  if (hinting) return say('AI đang làm một lượt khác, cô đợi một chút.'); hinting = true; let done = 0, lost = 0;
  try {
    for (let k = 0; k < list.length; k += 6) {                   // chia nhỏ để không mất hết khi lỗi giữa chừng
      const part = list.slice(k, k + 6); say(list.length > 1 ? `AI đang giải câu ${k + 1} đến ${k + part.length} trong ${list.length} câu…` : 'AI đang giải…');
      const out = await aiAnswers(part);
      part.forEach(({ q }, n) => { if (!out[n]) { lost++; return; } q.hint = out[n]; done++; const w = where(q); if (w && $('hi-' + w.join('-'))) $('hi-' + w.join('-')).innerHTML = hint(...w); });
      draft();
    }
    const diff = list.filter(({ p, q }) => q.hint && !noAns(p, q) && !sameAns(p, q, q.hint.ans)).length, unsure = list.filter(({ q }) => q.hint && !q.hint.sure).length;
    say(`Xong ${done} câu` + (diff ? `, ${diff} câu khác đáp án của cô` : '') + (unsure ? `, ${unsure} câu AI không chắc` : '') + (lost ? `, ${lost} câu AI chưa trả lời` : '') + '.');
  } catch (e) { say((done ? `Đã xong ${done} câu. ` : '') + e.message); } finally { hinting = false; }
}
const pack = (p, a) => p.qs.map((q, i) => ({ id: a + '-' + i, p, q }));
$('aiall').onclick = async () => {
  const all = exam.parts.flatMap((p, a) => p.type === 'es' ? [] : pack(p, a)), miss = all.filter(({ p, q }) => noAns(p, q)), say = t => { $('aim').textContent = t; };
  if (!all.length) return say('Đề chưa có câu nào để gợi ý.');
  const p = ask('AI gợi ý đáp án', `<p>AI tự giải rồi so với đáp án của cô. Đáp án chỉ đổi khi cô bấm "Dùng đáp án này".</p><label class="ck"><input type="radio" name="hw" value="miss"${miss.length ? ' checked' : ' disabled'}>Chỉ câu chưa có đáp án (${miss.length} câu)</label><label class="ck"><input type="radio" name="hw" value="all"${miss.length ? '' : ' checked'}>Cả đề, để soát lại đáp án (${all.length} câu)</label>`, 'Nhờ AI', 'Thôi');
  if (await p) hints(document.querySelector('[name=hw]:checked')?.value === 'miss' ? miss : all, say);
};

// ---- Nối AI bằng khóa API (chỉ khi trang không mở trong Claude)
const aiState = () => { $('aic').hidden = AI.inClaude; $('aic').textContent = AI.key ? 'Đã nối ' + AI.name.split(' ')[0] : 'Kết nối AI'; };
$('aic').onclick = async () => {
  if (AI.key) { if (await ask('Đang nối với AI', `<p>Trang đang dùng ${AI.name}, bằng khóa cô đã nhập trên trình duyệt này.</p>`, 'Ngắt kết nối', 'Đóng')) { AI.set(''); aiState(); } return; }
  let note = '';
  for (;;) {
    if (!await ask('Kết nối AI', `<p>Dán một trong hai loại khóa, trang tự nhận ra:</p><p><b>Gemini Flash, miễn phí.</b> Tạo tại <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>. Dùng cho gợi ý đáp án và barem. Google có thể đọc nội dung gửi lên, nên đừng dùng với đề mật.</p><p><b>Claude, trả phí.</b> Tạo tại <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a>. Dùng được cả chấm bài học sinh.</p><label class="f">Khóa API<input type="password" id="ak" autocomplete="off" spellcheck="false"></label><label class="ck"><input type="checkbox" id="ar">Nhớ trên máy này</label><small>Khóa chỉ lưu trong trình duyệt này và gửi thẳng tới Google hoặc Anthropic. Không chọn "Nhớ" thì khóa mất khi đóng tab. Đừng nhập khóa trên máy dùng chung.</small><p class="bad" role="alert" style="margin:10px 0 0">${esc(note)}</p>`, 'Kiểm tra và nối', 'Thôi')) { $('db').innerHTML = ''; return; }
    const k = $('ak').value.trim(), keepIt = $('ar').checked; $('db').innerHTML = '';
    if (!k) { note = 'Cô chưa nhập khóa.'; continue; }
    $('aic').textContent = 'Đang kiểm tra…';
    try { await AI.check(k); AI.set(k, keepIt); aiState(); return; } catch (e) { note = e.message; aiState(); }
  }
};
aiState();
async function rubric(q, shots) {                               // vị trí câu có thể đổi trong lúc chờ
  const at = () => { for (const [a, p] of exam.parts.entries()) { const i = p.qs.indexOf(q); if (i >= 0) return [a, i]; } };
  const say = t => { const x = at(); if (x && $('bs-' + x.join('-'))) $('bs-' + x.join('-')).textContent = t; };
  if (q.busy) return; q.busy = true; say(shots ? 'AI đang đọc ảnh barem…' : 'AI đang soạn barem…');
  try { q.sug = await aiRubric(q, shots); delete q.busy; const x = at(); if (x) redo(...x); } catch (e) { delete q.busy; say(e.message); }
}
function classPick() {
  const c = exam.info.class, names = classes.map(x => x.name);
  $('i-class').innerHTML = `<option value="">${names.length ? 'Chọn lớp' : 'Chưa có lớp, thêm ở mục Lớp học'}</option>` + [...new Set(c ? [...names, c] : names)].map(n => `<option>${esc(n)}</option>`).join('');
}
function home() {
  classPick();
  for (const k of ['title', 'grade', 'subject', 'class', 'min', 'max']) $('i-' + k).value = exam.info[k];
  $('pts').innerHTML = exam.parts.filter(p => p.type !== 'es').map(p => `<label class="f">${NAME[p.type]}<input type="text" inputmode="decimal" id="pt-${p.type}" data-t="${p.type}" value="${pt(exam.pts[p.type])}"></label>`).join('');
  $('mix').innerHTML = exam.parts.map((p, a) => p.groups.map((g, b) => `<label class="f">${NAME[p.type]}${p.groups.length > 1 ? ', nhóm ' + (b + 1) : ''}<select id="g-${a}-${b}" data-a="${a}" data-b="${b}">${G.map((x, n) => `<option value="${n}"${n === g.g ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`).join('')).join('');
  $('pre').innerHTML = exam.parts.map((p, a) => `<div class="part">${txt(p.head)}</div>` + p.qs.map((q, i) => {
    const at = `data-a="${a}" data-i="${i}"`, g = p.groups[q.gi], first = !i || p.qs[i - 1].gi !== q.gi;
    return (first ? `<span class="tag" data-tag="${a}-${q.gi}">${G[g.g]}</span>${g.lead.length ? `<div class="card lead">${body(g.lead)}</div>` : ''}` : '') + `<div class="card q"><h2>Câu ${i + 1}</h2>${body(q.body)}` + (
      p.type === 'mc' ? q.opts.map((o, j) => `<div class="o"><button class="k${o.ok ? ' on' : ''}" ${at} data-j="${j}" aria-pressed="${o.ok}" aria-label="Chọn ${UP[j]} làm đáp án đúng">${UP[j]}</button><span class="t">${txt(o.t)}</span></div>`).join('') :
      p.type === 'tf' ? q.opts.map((o, j) => `<div class="o"><button class="k wide${o.ok ? ' on' : ''}" ${at} data-j="${j}" aria-label="Ý ${LO[j]}: ${o.ok ? 'Đúng' : 'Sai'}, bấm để đổi">${o.ok ? 'Đúng' : 'Sai'}</button><span class="t">${LO[j]}) ${txt(o.t)}</span></div>`).join('') :
      p.type === 'sa' ? `<label class="f sa">Đáp án<input type="text" ${at} data-k="ans" value="${esc(q.ans)}" class="${q.ans ? '' : 'lack'}"></label>` :
      `<div class="basis" id="ba-${a}-${i}">${basis(a, i)}</div>`) + (p.type === 'es' ? '' : `<div id="hi-${a}-${i}">${hint(a, i)}</div>`) + '</div>';
  }).join('')).join('');
  check();
}
function use(e) {
  exam = e; exam.pts ??= { mc: .25, tf: 1, sa: .5 };
  exam.info ??= { title: e.title, grade: '10', subject: 'Vật lí', class: '', min: 45, max: 3 };
  home(); draft();
}
$('docx').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  $('msg').textContent = 'Đang đọc ' + f.name;
  try { use(await readExam(await f.arrayBuffer(), f.name.replace(/\.docx$/i, ''))); $('msg').textContent = 'Đã nạp ' + f.name; }
  catch (x) { $('msg').textContent = 'Chưa nạp được. ' + x.message; }
  e.target.value = '';
};
$('side').addEventListener('input', e => {
  const t = e.target;
  if (t.id.startsWith('i-')) exam.info[t.id.slice(2)] = t.value;
  else if (t.dataset.t) { const v = n2(t.value); exam.pts[t.dataset.t] = v > 0 ? v : 0; }
  else if (t.dataset.b) { const g = exam.parts[t.dataset.a].groups[t.dataset.b]; g.g = +t.value; document.querySelector(`[data-tag="${t.dataset.a}-${t.dataset.b}"]`).textContent = G[g.g]; }
  else return;
  check(); draft();
});
$('pre').addEventListener('input', e => {
  const { a, i, k, s } = e.target.dataset; if (s) { exam.parts[a].qs[i].sug[s] = e.target.value; return draft(); }
  if (!k) return; const q = exam.parts[a].qs[i];
  if (k === 'pt') { const v = n2(e.target.value); q.pt = v > 0 ? v : 0; } else q[k] = k === 'ans' ? e.target.value.trim() : e.target.value;
  if (k === 'ans') { e.target.classList.toggle('lack', !q.ans); if (q.hint) $(`hi-${a}-${i}`).innerHTML = hint(a, i); }
  check(); draft();
});
$('pre').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !b.dataset.a) return; const { a, i, j, del } = b.dataset, p = exam.parts[a], q = p.qs[i];
  if (b.dataset.rub) return void rubric(q);
  if (b.dataset.hint) return void hints([{ id: a + '-' + i, p, q }], t => { const w = where(q), e = w && $('hs-' + w.join('-')); if (e) e.textContent = t; });
  if (b.dataset.nohint) { delete q.hint; $(`hi-${a}-${i}`).innerHTML = hint(a, i); return draft(); }
  if (b.dataset.take) {
    const x = q.hint.ans; if (p.type === 'mc') q.opts.forEach((o, n) => { o.ok = n === x; }); else if (p.type === 'tf') q.opts.forEach((o, n) => { o.ok = x[n]; }); else q.ans = x;
    const y = scrollY; home(); draft(); return scrollTo(0, y);
  }
  if (b.dataset.use) { q.rub = q.sug.rub; if (!q.sol.trim()) q.sol = q.sug.sol; delete q.sug; return redo(a, i); }
  if (b.dataset.skip) { delete q.sug; return redo(a, i); }
  if (b.dataset.nopic) { delete q.rubPics; return redo(a, i); }
  if (del) { p.qs.splice(i, 1); if (!p.qs.length) exam.parts.splice(a, 1); return use(exam); }
  const o = p.qs[i].opts; if (p.type === 'tf') o[j].ok = !o[j].ok; else o.forEach((x, n) => { x.ok = n === +j; });
  const y = scrollY; home(); draft(); $('pre').querySelector(`button[data-a="${a}"][data-i="${i}"][data-j="${j}"]`).focus({ preventScroll: true }); scrollTo(0, y);
});
$('pre').addEventListener('change', async e => {
  const d = e.target.dataset; if (!d.rp) return;
  const q = exam.parts[d.a].qs[d.i], files = [...e.target.files].slice(0, MAXP), out = []; e.target.value = ''; if (!files.length) return;
  for (const f of files) try { out.push(await shrink(f)); } catch {}
  if (!out.length) { $(`bs-${d.a}-${d.i}`).textContent = 'Không mở được ảnh. Cô chọn ảnh JPG hoặc PNG.'; return; }
  q.rubPics = out; redo(d.a, d.i); rubric(q, out);
});
$('addes').onclick = async () => {
  if (!await ask('Thêm câu tự luận', '<label class="f">Đề bài<textarea id="nq"></textarea></label>', 'Thêm vào đề', 'Thôi') || !$('nq').value.trim()) return;
  let p = exam.parts.find(x => x.type === 'es');
  if (!p) exam.parts.push(p = { type: 'es', head: 'PHẦN IV. Tự luận.', qs: [], groups: [{ g: 0, lead: [] }] });
  p.qs.push({ body: $('nq').value.trim().split('\n'), opts: [], ans: '', sol: '', rub: '', pt: 1, gi: p.groups.length - 1, own: true });
  use(exam); $('pre').lastElementChild.scrollIntoView();
};
const clamp = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Math.round(+v) || d));
$('give').onclick = async () => {
  const t = total(exam), l = lacks(), f = exam.info;
  const ok = await ask('Cô chắc chắn giao đề này không?', `<p><b>${esc(f.title)}</b></p><ul><li class="${f.class ? '' : 'bad'}">Lớp: ${esc(f.class ? f.class + (roster(f.class).length ? `, ${roster(f.class).length} học sinh` : '') : 'chưa chọn')}</li><li>${exam.parts.map(p => p.qs.length + ' câu ' + NAME[p.type].toLowerCase()).join(', ')}</li><li>Thời gian: ${clamp(f.min, 1, 180, 45)} phút</li><li class="${t === 10 ? '' : 'bad'}">Tổng điểm: ${pt(t)}</li></ul>${l.length ? `<p class="bad">Thiếu đáp án: ${esc(l.join(', '))}.</p>` : ''}`, 'Chắc chắn giao', 'Xem lại đề');
  if (!ok) return;
  sessions.unshift({ id: Date.now(), at: Date.now(), exam: structuredClone(exam), min: clamp(f.min, 1, 180, 45), max: clamp(f.max, 1, 20, 3) }); save('sessions', sessions); list();
};

// ---- Lớp học và học sinh
const roster = n => classes.find(c => c.name === n)?.students.filter(s => s.name) ?? [];
const keep = () => save('classes', classes);
// Dán từ Excel: mỗi dòng một học sinh, cột số báo danh và ghi chú có thể bỏ trống
function parseList(t) {
  return t.split(/\r?\n/).filter(l => l.trim() && !/(họ\s*(và\s*)?tên|số báo danh|\bsbd\b|\bstt\b)/i.test(l)).map(l => {
    const c = (l.includes('\t') ? l.split('\t') : l.split(/[;,]/)).map(x => x.trim()), i = c.findIndex(x => x.length > 1 && !/\d/.test(x));
    return i < 0 ? null : { sbd: c.slice(0, i).filter(Boolean).pop() ?? '', name: c[i], note: c.slice(i + 1).filter(Boolean).join(', ') };
  }).filter(Boolean);
}
// Ghép danh sách dán vào với danh sách đang có. Cùng số báo danh là cùng một em; nếu không thì so họ tên (khi không trùng tên).
function mergeList(cur, inc, replace) {
  const key = x => x.name.toLowerCase().replace(/\s+/g, ' ').normalize('NFC'), left = new Set(cur), hit = new Map(), ids = new Set(inc.map(x => x.sbd).filter(Boolean));
  const once = (a, k) => a.filter(x => key(x) === k).length === 1;
  for (const x of inc) if (x.sbd) { const m = cur.find(y => left.has(y) && y.sbd === x.sbd); if (m) { hit.set(x, m); left.delete(m); } }
  for (const x of inc) if (!hit.has(x) && once(inc, key(x)) && once(cur, key(x))) { const m = cur.find(y => key(y) === key(x)); if (left.has(m) && !(x.sbd && ids.has(m.sbd))) { hit.set(x, m); left.delete(m); } }
  const r = { add: [], edit: [], same: 0, gone: replace ? [...left].filter(x => x.name) : [] }, now = new Map();
  for (const x of inc) {
    const m = hit.get(x); if (!m) { r.add.push(x); now.set(x, { ...x }); continue; }
    const n = { sbd: x.sbd || m.sbd, name: x.name, note: x.note || m.note };
    if (n.sbd === m.sbd && n.name === m.name && n.note === m.note) r.same++; else r.edit.push([m, n]); now.set(m, n); now.set(x, n);
  }
  r.list = replace ? inc.map(x => now.get(x)) : [...cur.map(y => now.get(y) ?? y), ...r.add.map(x => now.get(x))];
  return r;
}
async function pasteList(c) {
  const has = c.students.some(s => s.name), names = a => esc(a.slice(0, 8).join(', ')) + (a.length > 8 ? ` và ${a.length - 8} em nữa` : '');
  const p = ask('Dán danh sách từ Excel', `<p>Mỗi dòng một học sinh, các cột theo thứ tự: số báo danh, họ và tên, ghi chú. Chỉ có họ tên cũng được.</p>${has ? `<label class="ck"><input type="radio" name="pm" value="0" checked>Cập nhật em đã có và thêm em mới</label><label class="ck"><input type="radio" name="pm" value="1">Thay toàn bộ bằng danh sách mới</label>` : ''}<label class="f" style="margin-top:8px">Danh sách<textarea id="pl" style="min-height:180px"></textarea></label>${has ? '<button type="button" id="pc">Lấy danh sách hiện tại để sửa</button>' : ''}<div id="pv" role="status" style="margin-top:10px"></div>`, 'Áp dụng', 'Thôi');
  const calc = () => mergeList(c.students.filter(s => s.name), parseList($('pl').value), document.querySelector('[name=pm]:checked')?.value === '1');
  const see = () => {
    const n = parseList($('pl').value).length, r = calc(); $('dy').disabled = !n;
    $('pv').innerHTML = !$('pl').value.trim() ? '' : !n ? '<p class="bad">Không thấy họ tên nào trong phần vừa dán.</p>' : `<ul><li>Thêm mới: ${r.add.length}${r.add.length && has ? ' (' + names(r.add.map(x => x.name)) + ')' : ''}</li>${has ? `<li>Sửa: ${r.edit.length}${r.edit.length ? ' (' + names(r.edit.map(([a, b]) => a.name === b.name ? b.name : a.name + ' thành ' + b.name)) + ')' : ''}</li><li>Không đổi: ${r.same}</li>` : ''}${r.gone.length ? `<li class="bad">Xóa khỏi lớp: ${r.gone.length} (${names(r.gone.map(x => x.name))})</li>` : ''}</ul>`;
  };
  $('db').oninput = see; see(); $('pl').focus();
  if (has) $('pc').onclick = () => { $('pl').value = c.students.filter(s => s.name).map(s => [s.sbd, s.name, s.note].join('\t')).join('\n'); see(); $('pl').focus(); };
  const ok = await p, r = ok && calc(); $('db').oninput = null; $('dy').disabled = false; if (!ok) return;
  c.students = r.list; keep(); classView();
}
function classCheck() {
  const c = classes[pick], e = $('cm'); if (!c || !e) return;
  const twice = [...new Set(c.students.map(s => s.sbd).filter((x, i, a) => x && a.indexOf(x) !== i))], none = c.students.filter(s => !s.name).length;
  e.textContent = [twice.length ? 'Trùng số báo danh: ' + twice.join(', ') + '.' : '', none ? none + ' dòng chưa có họ tên.' : ''].join(' ').trim();
  $('cn').textContent = c.students.filter(s => s.name).length + ' học sinh';
}
function classView() {
  pick = Math.max(0, Math.min(pick, classes.length - 1)); const c = classes[pick];
  $('cl').innerHTML = classes.map((x, n) => `<button class="c" data-n="${n}" aria-current="${n === pick}"><span>${esc(x.name)}</span><small>${x.students.filter(s => s.name).length}</small></button>`).join('') + '<button class="main" id="newc" style="width:100%">Thêm lớp</button>';
  $('cd').innerHTML = !c ? 'Chưa có lớp nào. Bấm "Thêm lớp", rồi dán danh sách học sinh từ Excel.' : `<div class="pair"><label class="f">Tên lớp<input type="text" id="c-name" value="${esc(c.name)}"></label><label class="f">Năm học<input type="text" id="c-year" value="${esc(c.year)}" placeholder="2026 - 2027"></label></div>
  <h2 id="cn"></h2><p id="cm" class="bad" role="status"></p>
  ${c.students.length ? `<div class="scroll"><table><thead><tr><th></th><th>Số báo danh</th><th>Họ và tên</th><th>Ghi chú</th><th></th></tr></thead><tbody>${c.students.map((s, n) => `<tr><td>${n + 1}</td>${[['sbd', 'Số báo danh'], ['name', 'Họ và tên'], ['note', 'Ghi chú']].map(([k, w]) => `<td><input type="text" data-n="${n}" data-f="${k}" value="${esc(s[k])}" aria-label="${w}, dòng ${n + 1}"></td>`).join('')}<td><button data-out="${n}" aria-label="Xóa ${esc(s.name || 'dòng ' + (n + 1))}">Xóa</button></td></tr>`).join('')}</tbody></table></div>` : '<p>Lớp chưa có học sinh.</p>'}
  <div class="act"><button class="main" id="paste">${c.students.length ? 'Dán danh sách để thêm hoặc sửa' : 'Dán danh sách từ Excel'}</button><button id="adds">Thêm một học sinh</button><button id="delc">Xóa lớp</button></div>`;
  classCheck();
}
$('t3').onclick = () => { classView(); view('cls'); };
$('cl').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id !== 'newc') { pick = +b.dataset.n; return classView(); }
  if (!await ask('Thêm lớp', '<label class="f">Tên lớp<input type="text" id="nc" placeholder="Ví dụ: 10A1"></label>', 'Thêm', 'Thôi')) return;
  const n = $('nc').value.trim(); if (!n) return;
  const old = classes.findIndex(c => c.name === n); if (old >= 0) { pick = old; return classView(); }
  classes.push({ name: n, year: '', students: [] }); pick = classes.length - 1; keep(); classView();
};
$('cd').addEventListener('input', e => {
  const c = classes[pick], { n, f } = e.target.dataset;
  if (f) c.students[n][f] = e.target.value.trim(); else if (e.target.id === 'c-year') c.year = e.target.value.trim(); else return;
  keep(); classCheck();
});
$('cd').addEventListener('change', e => {                       // đổi tên lớp thì đề đang soạn và đề đã giao đổi theo
  if (e.target.id !== 'c-name') return; const c = classes[pick], old = c.name, n = e.target.value.trim();
  if (!n || classes.some(x => x !== c && x.name === n)) { e.target.value = old; $('cm').textContent = n ? 'Đã có lớp tên này.' : 'Tên lớp không được để trống.'; return; }
  c.name = n; for (const x of [exam, ...sessions.map(s => s.exam)]) if (x?.info.class === old) x.info.class = n;
  keep(); save('draft', exam); save('sessions', sessions); classView();
});
$('cd').addEventListener('click', async e => {
  const b = e.target.closest('button'), c = classes[pick]; if (!b) return;
  if (b.dataset.out) { c.students.splice(+b.dataset.out, 1); keep(); return classView(); }
  if (b.id === 'adds') { c.students.push({ sbd: '', name: '', note: '' }); keep(); classView(); return $('cd').querySelector('tr:last-child [data-f=name]').focus(); }
  if (b.id === 'delc' && await ask('Xóa lớp ' + c.name + '?', `<p>Danh sách ${c.students.length} học sinh sẽ mất, không lấy lại được. Bài đã nộp vẫn được giữ.</p>`, 'Xóa lớp', 'Giữ lại')) { classes.splice(pick, 1); keep(); return classView(); }
  if (b.id === 'paste') return pasteList(c);
});

// ---- Đề đã giao và bài đã nộp
const pend = r => r.es.filter(x => !x.ok).length;
const sumOf = r => r.auto + r.es.reduce((s, x) => s + (x.ok ? x.score : 0), 0);
function list() {
  $('ses').innerHTML = sessions.length ? '<div class="scroll"><table><thead><tr><th>Đề</th><th>Lớp</th><th>Giao lúc</th><th>Thời gian</th><th></th></tr></thead><tbody>' + sessions.map(s => `<tr><td>${esc(s.exam.info.title)}</td><td>${esc(s.exam.info.class || 'Chưa chọn')}</td><td>${new Date(s.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${s.min} phút</td><td><button class="main" data-run="${s.id}">Làm thử</button> <button data-rm="${s.id}">Xóa</button></td></tr>`).join('') + '</tbody></table></div>' : 'Chưa giao đề nào. Cô soạn đề rồi bấm "Giao đề".';
  $('res').innerHTML = results.length ? '<div class="scroll"><table><thead><tr><th>Học sinh</th><th>Lớp</th><th>Đề</th><th>Điểm</th><th>Tự luận</th><th>Rời bài</th><th>Cách nộp</th><th></th></tr></thead><tbody>' + results.map(r => `<tr><td>${esc(r.who)}</td><td>${esc(r.exam.info.class || '')}</td><td>${esc(r.exam.info.title)}</td><td><b>${pt(sumOf(r))}/${pt(total(r.exam))}</b></td><td>${!r.es.length ? 'Không có' : pend(r) ? `<span class="bad">Chờ chấm ${pend(r)} câu</span>` : 'Đã chấm'}</td><td>${r.log.length} lần</td><td>${esc(r.why)}</td><td><button data-see="${r.id}">${pend(r) ? 'Chấm bài' : 'Xem bài'}</button></td></tr>`).join('') + '</tbody></table></div>' : 'Chưa có bài nào.';
  view('list');
}
$('t1').onclick = () => { home(); view('home'); }; $('t2').onclick = list; $('back').onclick = list;
$('list').onclick = async e => {
  const d = e.target.dataset;
  if (d.see) return show(results.find(r => r.id === +d.see));
  if (d.rm && await ask('Xóa đề đã giao?', '<p>Bài đã nộp vẫn được giữ lại.</p>', 'Xóa', 'Giữ lại')) { sessions = sessions.filter(s => s.id !== +d.rm); save('sessions', sessions); list(); }
  if (d.run) {
    const s = sessions.find(x => x.id === +d.run);
    const R = roster(s.exam.info.class);
    if (await ask('Vào làm bài', `<p>Em có ${s.min} phút. Đồng hồ vẫn chạy khi mở tab khác. Mỗi lần rời bài được ghi lại, đến lần thứ ${s.max} bài tự nộp.</p><label class="f">Tên học sinh${R.length ? `<select id="who">${R.map(x => `<option>${esc((x.sbd ? x.sbd + ' - ' : '') + x.name)}</option>`).join('')}</select>` : '<input type="text" id="who" value="Học sinh thử">'}</label>`, 'Bắt đầu tính giờ', 'Để sau')) begin(s, $('who').value.trim() || 'Học sinh thử');
  }
};

// ---- Trộn theo nhóm g0..g3, chỉ trộn trong từng nhóm
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const tied = q => q.opts.some(o => /^([Cc]ả|[Tt]ất cả|[Hh]ai|[Bb]a)\s.*((^|[\s,])[A-D](?=[\s,.]|$)|trên|đều (đúng|sai))/.test(o.t) || /(đáp án|phương án)\s+(khác|trên)/i.test(o.t));
const arrange = e => e.parts.map(p => p.groups.flatMap((g, b) => {
  const ids = p.qs.map((_, i) => i).filter(i => p.qs[i].gi === b);
  return (g.g === 1 || g.g === 3 ? shuffle(ids) : ids).map(i => { const o = p.qs[i].opts.map((_, j) => j); return { i, o: g.g >= 2 && !(p.type === 'mc' && tied(p.qs[i])) ? shuffle(o) : o }; });
}));

// ---- Làm bài
function begin(s, who) { run = { id: Date.now(), who, exam: s.exam, t0: Date.now(), end: Date.now() + s.min * 6e4, max: s.max, ans: {}, pics: {}, log: [], order: arrange(s.exam) }; paper(); }
const units = (p, a, x) => p.type === 'tf' ? x.o.map(j => `${a}-${x.i}-${j}`) : [`${a}-${x.i}`];
const leadOf = (p, x, prev) => !prev || p.qs[prev.i].gi !== p.qs[x.i].gi ? p.groups[p.qs[x.i].gi].lead : [];
function paper() {
  save('run', run); const E = run.exam;
  $('paper').innerHTML = E.parts.map((p, a) => `<div class="part">${txt(p.head)}</div>` + run.order[a].map((x, n) => {
    const q = p.qs[x.i], k = a + '-' + x.i, L = leadOf(p, x, run.order[a][n - 1]);
    return (L.length ? `<div class="card lead">${body(L)}</div>` : '') + `<section class="card q" id="q${k}"><h2>Câu ${n + 1}</h2>${body(q.body)}` + (
      p.type === 'mc' ? x.o.map((j, m) => `<label class="o"><input type="radio" name="${k}" value="${j}"><span class="k">${UP[m]}</span><span class="t">${txt(q.opts[j].t)}</span></label>`).join('') :
      p.type === 'tf' ? x.o.map((j, m) => `<div class="tf" id="q${k}-${j}"><span>${LO[m]}) ${txt(q.opts[j].t)}</span><span class="c">${['Đúng', 'Sai'].map((w, y) => `<label><input type="radio" name="${k}-${j}" value="${'ds'[y]}" aria-label="Ý ${LO[m]} ${w}">${w}</label>`).join('')}</span></div>`).join('') :
      p.type === 'sa' ? `<input class="sa" type="text" inputmode="decimal" name="${k}" aria-label="Đáp số câu ${n + 1}" placeholder="Chỉ nhập số">` :
      `<textarea name="${k}" aria-label="Bài làm câu ${n + 1}" placeholder="Viết công thức, thay số và đáp số, hoặc chụp ảnh bài viết tay"></textarea><div class="shots" id="ph-${k}"></div><div class="act"><label class="file">Chụp hoặc chọn ảnh bài làm<input type="file" accept="image/*" multiple data-ph="${k}"></label><span role="status" id="pm-${k}" style="align-self:center"><small>Tối đa ${MAXP} ảnh. Chụp thẳng, đủ sáng, thấy hết trang giấy.</small></span></div>`) + '</section>';
  }).join('')).join('');
  $('nav').innerHTML = E.parts.map((p, a) => `<b>${NAME[p.type]}</b>` + (p.type === 'tf' ? '' : '<div>') + run.order[a].map((x, n) => {
    const s = units(p, a, x).map((k, m) => `<a href="#q${k}" data-k="${k}">${n + 1}${p.type === 'tf' ? LO[m] : ''}</a>`).join(''); return p.type === 'tf' ? `<div>${s}</div>` : s;
  }).join('') + (p.type === 'tf' ? '' : '</div>')).join('');
  for (const [k, v] of Object.entries(run.ans)) for (const e of document.getElementsByName(k)) e.type === 'radio' ? e.checked = e.value === v : e.value = v;
  for (const k of Object.keys(run.pics ??= {})) shots(k);
  view('exam'); state(); tick(); clearInterval(timer); timer = setInterval(tick, 500);
}
$('nav').onclick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); $('q' + a.dataset.k).scrollIntoView(); } };
// ---- Ảnh bài viết tay
let picking = 0;
const thumbs = (a, k) => a.map((s, n) => `<figure><button class="shot" data-zoom="${n}" aria-label="Phóng to ảnh ${n + 1}"><img alt="Ảnh bài làm ${n + 1}" src="${esc(s)}"></button>${k ? `<button data-drop="${n}" data-k="${k}">Xóa ảnh</button>` : ''}</figure>`).join('');
function shots(k) { const e = $('ph-' + k); if (e) e.innerHTML = thumbs(run.pics[k] ?? [], k); }
$('paper').addEventListener('click', e => {
  if (e.target.dataset.ph) picking = Date.now();               // mở máy ảnh không tính là rời bài
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.drop) { run.pics[b.dataset.k].splice(+b.dataset.drop, 1); shots(b.dataset.k); state(); save('run', run); }
});
document.addEventListener('click', e => { const b = e.target.closest('.shot'); if (b) { $('zi').src = b.firstElementChild.src; $('zoom').showModal(); } });
$('zc').onclick = () => $('zoom').close();
$('paper').addEventListener('change', async e => {
  const k = e.target.dataset.ph; if (!k) return; picking = 0;
  const r = run, a = r.pics[k] ??= [], files = [...e.target.files], m = $('pm-' + k); e.target.value = ''; let bad = 0;
  m.textContent = 'Đang thêm ảnh…';
  for (const f of files.slice(0, MAXP - a.length)) try { a.push(await shrink(f)); } catch { bad++; }
  if (run !== r) return; const over = a.length >= MAXP && files.length > a.length;
  m.textContent = bad ? 'Có ảnh không mở được. Em chụp lại hoặc chọn ảnh JPG, PNG.' : over ? `Chỉ nhận tối đa ${MAXP} ảnh.` : `Đã thêm, có ${a.length} ảnh.`;
  shots(k); state(); save('run', run);
});
let st; $('paper').addEventListener('input', e => { if (e.target.type === 'file') return; run.ans[e.target.name] = e.target.value; state(); clearTimeout(st); st = setTimeout(() => run && save('run', run), 300); });
function state() {
  const ks = run.exam.parts.flatMap((p, a) => run.order[a].flatMap(x => units(p, a, x))), n = ks.filter(k => { const y = !!(run.ans[k] ?? '').trim() || !!run.pics?.[k]?.length; document.querySelector(`#nav [data-k="${k}"]`)?.classList.toggle('on', y); return y; }).length;
  $('left').textContent = `${run.who}. Đã trả lời ${n}/${ks.length} câu và ý, rời bài ${run.log.length}/${run.max} lần`; return ks.length - n;
}
function tick() { if (!run) return; const s = Math.max(0, (run.end - Date.now()) / 1000); $('clock').textContent = mmss(Math.ceil(s)); if (!s) submit('Hết giờ'); }
$('sub').onclick = async () => { const n = state(); if (await ask('Nộp bài?', `<p>${n ? `Em còn ${n} câu hoặc ý chưa trả lời.` : 'Em đã trả lời hết các câu.'}</p>`, 'Nộp bài', 'Làm tiếp')) submit('Học sinh nộp'); };

// ---- Rời tab
let away = null;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (!run || away) return; if (picking && Date.now() - picking < 5000) return void (run.cam = Date.now());
    away = { at: Date.now(), sec: 0 }; run.log.push(away); state(); save('run', run); if (run.log.length >= run.max) submit('Tự nộp do rời bài'); return; }
  if (run?.cam) { const s = Math.round((Date.now() - run.cam) / 1000); run.cam = 0; picking = 0; (run.shoot ??= []).push(s); save('run', run); tick(); return; }
  if (!away) return; const a = away; away = null; a.sec = Math.round((Date.now() - a.at) / 1000);
  if (!run) { save('results', results); if (cur) show(cur); return; }
  tick(); if (!run) return; const r = run.max - run.log.length;
  $('wt').textContent = `Em đã rời ${a.sec} giây và lần này được ghi lại. ` + (r === 1 ? 'Rời thêm một lần nữa, bài sẽ tự nộp.' : `Còn ${r} lần nữa là bài tự nộp.`);
  $('dlg').close(); if (!$('warn').open) $('warn').showModal();
});
$('wok').onclick = () => $('warn').close();

// ---- Chấm
function mark(E, p, q, k, ans) {
  if (p.type === 'mc') return q.opts[ans[k]]?.ok ? E.pts.mc : 0;
  if (p.type === 'tf') return E.pts.tf * TF[q.opts.filter((o, j) => ans[k + '-' + j] === (o.ok ? 'd' : 's')).length];
  const y = String(ans[k] ?? '').trim(); return q.ans && (Math.abs(n2(y) - n2(q.ans)) < 1e-9 || y.toLowerCase() === q.ans.toLowerCase()) ? E.pts.sa : 0;
}
function submit(why) {
  if (!run) return; clearInterval(timer); clearTimeout(st); const r = run; run = null; save('run', null); $('warn').close(); $('dlg').close();
  const by = r.exam.parts.map((p, a) => p.type === 'es' ? 0 : p.qs.reduce((s, q, i) => s + mark(r.exam, p, q, a + '-' + i, r.ans), 0));
  const es = r.exam.parts.flatMap((p, a) => p.type === 'es' ? r.order[a].map(x => ({ a, i: x.i, score: 0, note: '', ok: false, ai: null })) : []);
  Object.assign(r, { why, by, es, auto: by.reduce((s, x) => s + x, 0), used: (Math.min(Date.now(), r.end) - r.t0) / 1000 });
  results.unshift(r); results = results.slice(0, 40); save('results', results); show(r);
}
function head(r) {
  const w = pend(r);
  $('dh').textContent = r.who + ', ' + r.why.toLowerCase();
  $('score').innerHTML = `${pt(sumOf(r))}<span> / ${pt(total(r.exam))} điểm${w ? `, chờ chấm ${w} câu tự luận` : ''}</span>`;
  $('kv').innerHTML = r.exam.parts.map((p, a) => `<div>${NAME[p.type]}<b>${p.type === 'es' ? pt(r.es.filter(x => x.ok).reduce((s, x) => s + x.score, 0)) : pt(r.by[a])}/${pt(full(r.exam, p))}</b></div>`).join('') + `<div>Rời bài<b>${r.log.length} lần</b></div><div>Thời gian<b>${mmss(r.used)}</b></div>`;
}
function essay(r, n) {
  const x = r.es[n], q = r.exam.parts[x.a].qs[x.i], can = q.sol.trim() || q.rub.trim(), A = x.ai, P = r.pics?.[x.a + '-' + x.i] ?? [];
  return `<h2>Câu ${n + 1} <small>tối đa ${pt(q.pt)} điểm</small></h2>${body(q.body)}<div class="mark"><div><b>Bài làm của học sinh</b><div class="box">${esc(r.ans[x.a + '-' + x.i] || (P.length ? 'Nộp bằng ảnh' : 'Bỏ trống'))}</div><div class="shots">${thumbs(P)}</div></div><div><b>Cơ sở chấm của cô</b><div class="box">${esc([q.sol, q.rub && 'Barem: ' + q.rub].filter(Boolean).join('\n') || 'Chưa có')}</div>${q.rubPics?.length ? `<div class="shots">${thumbs(q.rubPics)}</div>` : ''}</div></div>
  ${A ? `<div class="ai"><b>AI gợi ý ${pt(A.score)}/${pt(q.pt)} điểm</b><ul>${A.steps.map(s => `<li>${esc(s.name)}: ${pt(s.got)}/${pt(s.max)}. ${esc(s.why)}</li>`).join('')}</ul>${A.read ? `<p><b>AI đọc từ ảnh:</b><br>${esc(A.read).replace(/\n/g, '<br>')}</p>` : ''}${A.check ? `<p class="bad">Cô nên xem lại: ${esc(A.check)}</p>` : ''}</div>` : ''}
  <div class="act"><button data-ai="${n}"${can ? '' : ' disabled'}>${A ? 'Nhờ AI chấm lại' : 'Nhờ AI chấm gợi ý'}</button><span role="status" id="as-${n}" style="align-self:center">${can ? '' : 'Cần có lời giải mẫu hoặc barem để AI chấm.'}</span></div>
  <label class="f" style="margin-top:12px">Nhận xét cho học sinh<textarea id="nt-${n}">${esc(x.note)}</textarea></label>
  <div class="fin"><label class="f">Điểm cô cho<input type="text" inputmode="decimal" id="sc-${n}" value="${x.ok || A ? pt(x.score) : ''}"></label><button class="main" data-ok="${n}">${x.ok ? 'Cập nhật điểm' : 'Duyệt điểm'}</button><span id="ok-${n}" role="status" style="align-self:center" class="good">${x.ok ? 'Đã duyệt' : ''}</span></div>`;
}
function show(r) {
  cur = r; head(r);
  $('grade').innerHTML = r.es.length ? '<h1>Chấm tự luận</h1>' + r.es.map((_, n) => `<section class="card q" id="es-${n}">${essay(r, n)}</section>`).join('') : '';
  $('log').innerHTML = r.log.length ? '<table><thead><tr><th>Lúc</th><th>Rời trong</th></tr></thead><tbody>' + r.log.map(l => `<tr><td>${new Date(l.at).toLocaleTimeString('vi-VN')}</td><td>${l.sec} giây</td></tr>`).join('') + '</tbody></table>' : 'Không rời bài lần nào.';
  if (r.shoot?.length) $('log').insertAdjacentHTML('beforeend', `<p style="margin:10px 0 0">Mở máy ảnh hoặc thư viện ảnh ${r.shoot.length} lần, mỗi lần: ${r.shoot.map(s => s + ' giây').join(', ')}. Không tính là rời bài.</p>`);
  const word = { d: 'Đúng', s: 'Sai' };
  $('rev').innerHTML = r.exam.parts.map((p, a) => p.type === 'es' ? '' : `<div class="part">${NAME[p.type]}</div>` + r.order[a].map((x, n) => {
    const q = p.qs[x.i], k = a + '-' + x.i, s = mark(r.exam, p, q, k, r.ans), m = r.exam.pts[p.type], L = i => i < 0 ? 'bỏ trống' : UP[i];
    const line = (y, c) => `<p class="v ${s === m ? 'good' : 'bad'}" style="margin-top:10px">Em trả lời: ${esc(y)}. Đáp án: ${esc(c || 'đề chưa có')}. ${pt(s)}/${pt(m)} điểm</p>`;
    return `<section class="card q"><h2>Câu ${n + 1}</h2>${body(q.body)}` + (
      p.type === 'mc' ? x.o.map((j, i) => `<div class="o"><span class="k${q.opts[j].ok ? ' on' : ''}">${UP[i]}</span><span class="t">${txt(q.opts[j].t)}</span></div>`).join('') + line(L(r.ans[k] === undefined ? -1 : x.o.indexOf(+r.ans[k])), L(x.o.findIndex(j => q.opts[j].ok))) :
      p.type === 'tf' ? x.o.map((j, i) => { const c = q.opts[j].ok ? 'd' : 's', y = r.ans[k + '-' + j]; return `<div class="tf"><span>${LO[i]}) ${txt(q.opts[j].t)}</span><span class="v ${y === c ? 'good' : 'bad'}">Em chọn: ${word[y] ?? 'bỏ trống'}. Đáp án: ${word[c]}</span></div>`; }).join('') + `<p class="v" style="margin-top:10px">Đúng ${q.opts.filter((o, j) => r.ans[k + '-' + j] === (o.ok ? 'd' : 's')).length}/4 ý, được ${pt(s)}/${pt(m)} điểm</p>` :
      line(r.ans[k] || 'bỏ trống', q.ans)) + '</section>';
  }).join('')).join('');
  view('done');
}
$('grade').onclick = async e => {
  const d = e.target.dataset, r = cur;
  if (d.ai) {
    const n = +d.ai, x = r.es[n], q = r.exam.parts[x.a].qs[x.i], b = e.target; b.disabled = true; $('as-' + n).textContent = 'AI đang đọc bài…';
    try { x.ai = await aiGrade(q, r.ans[x.a + '-' + x.i], r.pics?.[x.a + '-' + x.i]); if (!x.ok) { x.score = x.ai.score; x.note = x.ai.feedback; } save('results', results); if (cur === r) $('es-' + n).innerHTML = essay(r, n); }
    catch (err) { b.disabled = false; if (cur === r) $('as-' + n).textContent = err.message; }
  }
  if (d.ok) {
    const n = +d.ok, x = r.es[n], q = r.exam.parts[x.a].qs[x.i], v = n2($('sc-' + n).value);
    if (!(v >= 0 && v <= q.pt)) { $('ok-' + n).className = 'bad'; $('ok-' + n).textContent = `Nhập điểm từ 0 đến ${pt(q.pt)}`; return; }
    x.score = v; x.note = $('nt-' + n).value; x.ok = true; save('results', results); $('es-' + n).innerHTML = essay(r, n); head(r);
  }
};

(async () => {
  sessions = await load('sessions') ?? []; results = await load('results') ?? []; classes = await load('classes') ?? [];
  try { use(await load('draft') ?? await (await fetch('exam.json')).json()); view('home'); }
  catch { $('msg').textContent = 'Chưa mở được đề mẫu. Cô nạp một đề Word để tiếp tục.'; }
  run = await load('run') ?? null; if (run) paper();
})();
}
