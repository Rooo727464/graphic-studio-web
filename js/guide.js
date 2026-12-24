/* =====================================================================
   หน้าแนะนำการออกแบบ
   - กดหัวข้อเพื่อเปิด/ปิด (ใช้แท็ก <details> ของ HTML)
   - ปุ่มเปิด/ปิดทั้งหมด, ค้นหาในบทเรียน, สารบัญที่ไฮไลต์ตามตำแหน่งที่อ่าน
   ===================================================================== */
runPage(async () => {
  await boot({ optionalDb: true });
  const accs = $$('#guideContent details.acc');

  $('#openAll').addEventListener('click', () => accs.forEach((d) => { if (!d.closest('.hidden')) d.open = true; }));
  $('#closeAll').addEventListener('click', () => accs.forEach((d) => { d.open = false; }));

  openFromHash();
  window.addEventListener('hashchange', openFromHash);
  setupScrollSpy();
  setupSearch(accs);

  const backTop = $('#backTop');
  window.addEventListener('scroll', () => backTop.classList.toggle('show', window.scrollY > 900), { passive: true });
  backTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
});

// เปิดหัวข้อตามลิงก์ เช่น guide.html#color-complementary
function openFromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  const target = document.getElementById(id);
  if (!target) return;
  if (target.tagName === 'DETAILS') target.open = true;
  setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
}

// ไฮไลต์สารบัญตามหัวข้อที่กำลังอ่าน
function setupScrollSpy() {
  const links = new Map($$('#toc a').map((a) => [a.getAttribute('href').slice(1), a]));
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      links.forEach((a) => a.classList.remove('active'));
      const a = links.get(entry.target.id);
      if (a) a.classList.add('active');
    });
  }, { rootMargin: '-30% 0px -60% 0px' });
  $$('.guide-section').forEach((s) => observer.observe(s));
}

// ค้นหาในบทเรียน: ซ่อนหัวข้อที่ไม่เกี่ยว เปิดหัวข้อที่เจอ และไฮไลต์คำ
function setupSearch(accs) {
  const input = $('#guideSearch');
  const info = $('#searchInfo');
  const sections = $$('.guide-section');

  input.addEventListener('input', debounce(() => {
    const term = input.value.trim().toLowerCase();
    clearMarks();
    if (!term) {
      accs.forEach((d) => { d.classList.remove('hidden', 'search-hit'); d.open = false; });
      sections.forEach((s) => s.classList.remove('hidden'));
      $$('.guide-section > .table-title, .guide-section > .table-wrap, .guide-section > .summary-box, .guide-section > .cta-box, .guide-section > .sub-title')
        .forEach((el) => el.classList.remove('hidden'));
      info.classList.add('hidden');
      return;
    }
    let hits = 0;
    accs.forEach((d) => {
      const match = d.textContent.toLowerCase().includes(term);
      d.classList.toggle('hidden', !match);
      d.classList.toggle('search-hit', match);
      d.open = match;
      if (match) { hits++; highlight(d, term); }
    });
    sections.forEach((s) => s.classList.toggle('hidden', !s.querySelector('details.acc:not(.hidden)')));
    $$('.guide-section > .table-title, .guide-section > .table-wrap, .guide-section > .summary-box, .guide-section > .cta-box, .guide-section > .sub-title')
      .forEach((el) => el.classList.add('hidden'));
    info.textContent = hits ? `พบ ${hits} หัวข้อที่มีคำว่า "${input.value.trim()}"` : `ไม่พบคำว่า "${input.value.trim()}" ลองใช้คำอื่นดูนะ`;
    info.classList.remove('hidden');
  }, 300));
}

function highlight(root, term) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement.closest('svg, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((node) => {
    const text = node.nodeValue;
    const idx = text.toLowerCase().indexOf(term);
    if (idx < 0) return;
    const mark = document.createElement('mark');
    mark.textContent = text.slice(idx, idx + term.length);
    const after = node.splitText(idx);
    after.nodeValue = after.nodeValue.slice(term.length);
    node.parentNode.insertBefore(mark, after);
  });
}

function clearMarks() {
  $$('#guideContent mark').forEach((m) => {
    const parent = m.parentNode;
    parent.replaceChild(document.createTextNode(m.textContent), m);
    parent.normalize();
  });
}
