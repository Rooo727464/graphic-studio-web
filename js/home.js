/* =====================================================================
   หน้าแรก: รวมผลงานทั้งหมด (ค้นหา / กรองหมวด / เรียงลำดับ / โหลดเพิ่ม)
   ===================================================================== */
const PAGE_SIZE = 12;
const state = { q: '', cat: '', sort: 'new', page: 0, total: 0, loading: false };

runPage(async () => {
  await boot();

  // อ่านค่าจากลิงก์ เช่น index.html?cat=ภาพถ่าย&sort=hot
  state.q = (getParam('q') || '').slice(0, 60);
  state.cat = CATEGORIES.includes(getParam('cat')) ? getParam('cat') : '';
  state.sort = ['new', 'hot', 'views'].includes(getParam('sort')) ? getParam('sort') : 'new';
  $('#searchInput').value = state.q;

  renderChips();
  $$('#sortBar button').forEach((b) => b.classList.toggle('active', b.dataset.sort === state.sort));

  $('#searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.q = $('#searchInput').value.trim();
    reload();
  });
  $('#sortBar').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-sort]');
    if (!b || b.dataset.sort === state.sort) return;
    state.sort = b.dataset.sort;
    $$('#sortBar button').forEach((x) => x.classList.toggle('active', x === b));
    reload();
  });
  $('#loadMoreBtn').addEventListener('click', () => loadPosts(true));

  loadStats();
  await loadPosts(false);
});

function renderChips() {
  const all = [''].concat(CATEGORIES);
  $('#chips').innerHTML = all.map((c) =>
    `<button type="button" class="chip ${c === state.cat ? 'active' : ''}" data-cat="${esc(c)}">${c ? esc(c) : 'ทั้งหมด'}</button>`).join('');
  $('#chips').onclick = (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    state.cat = b.dataset.cat;
    $$('#chips .chip').forEach((x) => x.classList.toggle('active', x === b));
    reload();
  };
}

function reload() {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.cat) params.set('cat', state.cat);
  if (state.sort !== 'new') params.set('sort', state.sort);
  history.replaceState(null, '', 'index.html' + (params.toString() ? '?' + params : ''));
  loadPosts(false);
}

// ตัดอักขระพิเศษออกจากคำค้น (กันคำค้นไปรบกวนคำสั่งค้นหา)
function cleanTerm(q) { return q.replace(/[%*,()"'\\]/g, ' ').replace(/\s+/g, ' ').trim(); }

async function loadPosts(more) {
  if (state.loading) return;
  state.loading = true;
  const list = $('#postList');
  if (!more) { state.page = 0; list.innerHTML = skeletonCards(8); }
  setLoading($('#loadMoreBtn'), more);

  try {
    let query = sb.from('post_feed').select('*', { count: 'exact' });
    if (state.cat) query = query.eq('category', state.cat);
    const term = cleanTerm(state.q);
    if (term) {
      const p = `"%${term}%"`;
      query = query.or(`title.ilike.${p},concept.ilike.${p},display_name.ilike.${p},username.ilike.${p}`);
    }
    if (state.sort === 'hot') query = query.order('like_count', { ascending: false }).order('created_at', { ascending: false });
    else if (state.sort === 'views') query = query.order('views', { ascending: false }).order('created_at', { ascending: false });
    else query = query.order('created_at', { ascending: false });
    const from = state.page * PAGE_SIZE;
    query = query.range(from, from + PAGE_SIZE - 1);

    const { data, error, count } = await query;
    if (error) throw error;
    state.total = count || 0;

    const html = data.map(artCard).join('');
    if (more) list.insertAdjacentHTML('beforeend', html);
    else list.innerHTML = html;
    state.page++;

    if (!state.total) list.innerHTML = noResultHTML();
    $('#loadMoreWrap').classList.toggle('hidden', state.page * PAGE_SIZE >= state.total);
    renderResultInfo();
  } catch (err) {
    console.error(err);
    if (!more) list.innerHTML = emptyState('⚠️', 'โหลดผลงานไม่สำเร็จ', thaiError(err));
    else toast(thaiError(err), 'error');
  } finally {
    state.loading = false;
    setLoading($('#loadMoreBtn'), false);
  }
}

function noResultHTML() {
  if (state.q || state.cat) {
    return `<div style="grid-column:1/-1">${emptyState('🔍', 'ไม่พบผลงานที่ตรงกับการค้นหา', 'ลองใช้คำค้นอื่น หรือเลือกหมวดหมู่ "ทั้งหมด"',
      '<button class="btn" onclick="clearFilters()">ล้างการค้นหา</button>')}</div>`;
  }
  const action = GS.me ? '<a class="btn btn-primary" href="post-create.html">+ โพสต์ผลงานชิ้นแรก</a>'
    : '<a class="btn btn-primary" href="register.html">สมัครสมาชิกแล้วเริ่มโพสต์</a>';
  return `<div style="grid-column:1/-1">${emptyState('🎨', 'ยังไม่มีผลงานในเว็บเลย', 'มาเป็นคนแรกที่แบ่งปันผลงานกันเถอะ', action)}</div>`;
}

function renderResultInfo() {
  const box = $('#resultInfo');
  if (!state.q && !state.cat) { box.classList.add('hidden'); return; }
  const parts = [];
  if (state.q) parts.push(`คำค้น "${esc(state.q)}"`);
  if (state.cat) parts.push(`หมวด ${esc(state.cat)}`);
  box.innerHTML = `พบ ${formatNumber(state.total)} ผลงาน จาก${parts.join(' และ ')} <button class="link-btn" onclick="clearFilters()">✕ ล้าง</button>`;
  box.classList.remove('hidden');
}

function clearFilters() {
  state.q = ''; state.cat = '';
  $('#searchInput').value = '';
  renderChips();
  reload();
}

async function loadStats() {
  try {
    const [posts, members] = await Promise.all([
      sb.from('posts').select('id', { count: 'exact', head: true }),
      sb.from('profiles').select('id', { count: 'exact', head: true })
    ]);
    if (posts.error || members.error) return;
    $('#heroStats').innerHTML = `
      <div><b>${formatNumber(posts.count)}</b>ผลงาน</div>
      <div><b>${formatNumber(members.count)}</b>สมาชิก</div>
      <div><b>8</b>บทเรียนการออกแบบ</div>`;
  } catch (e) { /* ไม่แสดงสถิติก็ได้ */ }
}
