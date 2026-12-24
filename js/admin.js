/* =====================================================================
   หน้าแอดมิน (เข้าได้เฉพาะบัญชีที่เป็นแอดมิน)
   ความปลอดภัยจริงอยู่ที่ฐานข้อมูล (RLS) ถึงคนอื่นแอบเปิดหน้านี้ก็ทำอะไรไม่ได้
   ===================================================================== */
const ADMIN_PAGE = 30;
const admin = { tab: 'members', q: '', page: 0, rows: [] };

const TABS = {
  members: { search: 'ค้นหาชื่อบัญชีหรือชื่อที่แสดง...', load: loadMembers },
  posts: { search: 'ค้นหาชื่อผลงาน...', load: loadPosts },
  comments: { search: 'ค้นหาข้อความในความคิดเห็น...', load: loadComments },
  feedback: { search: 'ค้นหาข้อความ...', load: loadFeedback }
};

runPage(async () => {
  await boot({ auth: 'required', admin: true });
  loadStats();
  const fromHash = location.hash.slice(1);
  if (TABS[fromHash]) admin.tab = fromHash;

  $('#adminTabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b) switchTab(b.dataset.tab);
  });
  $('#adminSearch').addEventListener('input', debounce(() => { admin.q = $('#adminSearch').value.trim(); reloadTab(); }, 400));
  $('#adminMore').addEventListener('click', () => TABS[admin.tab].load(true));
  $('#adminContent').addEventListener('click', onAction);
  await switchTab(admin.tab);
});

async function loadStats() {
  const count = (table) => sb.from(table).select('*', { count: 'exact', head: true });
  const [m, p, c, f, b] = await Promise.all([count('profiles'), count('posts'), count('comments'), count('feedback'),
    sb.from('profiles').select('*', { count: 'exact', head: true }).eq('is_banned', true)]);
  $('#statCards').innerHTML = `
    <div class="stat-card"><span>👥 สมาชิก</span><b>${formatNumber(m.count)}</b></div>
    <div class="stat-card"><span>🖼️ ผลงาน</span><b>${formatNumber(p.count)}</b></div>
    <div class="stat-card"><span>💬 ความคิดเห็น</span><b>${formatNumber(c.count)}</b></div>
    <div class="stat-card"><span>✉️ ข้อความถึงผู้จัดทำ</span><b>${formatNumber(f.count)}</b></div>
    <div class="stat-card"><span>⛔ ถูกระงับ</span><b>${formatNumber(b.count)}</b></div>`;
}

async function switchTab(tab) {
  admin.tab = tab;
  history.replaceState(null, '', '#' + tab);
  $$('#adminTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('#adminSearch').placeholder = TABS[tab].search;
  $('#adminSearch').value = admin.q = '';
  await reloadTab();
}

function reloadTab() { return TABS[admin.tab].load(false); }

// ตัดอักขระพิเศษออกจากคำค้น แล้วครอบด้วย % (ค้นหาคำที่อยู่ตรงไหนก็ได้)
function likePattern(q) { return '%' + q.replace(/[\\%_,()"*]/g, '') + '%'; }

// ดึงข้อมูลทีละหน้า แล้ววาดตาราง
async function fetchPage(more, buildQuery, renderRows, emptyText) {
  if (!more) { admin.page = 0; admin.rows = []; $('#adminContent').innerHTML = '<div class="skeleton" style="height:220px"></div>'; }
  setLoading($('#adminMore'), more);
  try {
    const from = admin.page * ADMIN_PAGE;
    const { data, error } = await buildQuery().range(from, from + ADMIN_PAGE - 1);
    if (error) throw error;
    admin.rows = admin.rows.concat(data);
    admin.page++;
    $('#adminContent').innerHTML = admin.rows.length ? renderRows(admin.rows) : emptyState('📭', emptyText);
    $('#adminMoreWrap').classList.toggle('hidden', data.length < ADMIN_PAGE);
  } catch (err) {
    $('#adminContent').innerHTML = emptyState('⚠️', 'โหลดไม่สำเร็จ', thaiError(err));
  } finally {
    setLoading($('#adminMore'), false);
  }
}

/* ---------- สมาชิก ---------- */
function loadMembers(more) {
  return fetchPage(more, () => {
    let q = sb.from('profiles').select('id, username, display_name, avatar_url, is_admin, is_banned, created_at').order('created_at', { ascending: false });
    if (admin.q) q = q.or(`username.ilike."${likePattern(admin.q)}",display_name.ilike."${likePattern(admin.q)}"`);
    return q;
  }, (rows) => `
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>สมาชิก</th><th>สมัครเมื่อ</th><th>สถานะ</th><th></th></tr></thead>
      <tbody>${rows.map((u) => `
        <tr>
          <td><a class="cell-user" href="profile.html?id=${u.id}">${avatarHTML(u, 'avatar-sm')}<span><b>${esc(displayName(u))}</b><br><span class="muted small">@${esc(u.username)}</span></span></a></td>
          <td class="small" data-label="สมัครเมื่อ">${fullDate(u.created_at, false)}</td>
          <td data-label="สถานะ">${u.is_admin ? '<span class="badge badge-admin">แอดมิน</span>' : u.is_banned ? '<span class="badge badge-banned">ถูกระงับ</span>' : '<span class="badge">ปกติ</span>'}</td>
          <td class="cell-actions">${u.is_admin ? '' : `
            <button class="btn btn-sm" data-act="ban" data-id="${u.id}">${u.is_banned ? 'ยกเลิกระงับ' : 'ระงับ'}</button>
            <button class="btn btn-sm btn-danger" data-act="del-user" data-id="${u.id}">ลบบัญชี</button>`}</td>
        </tr>`).join('')}</tbody>
    </table></div>`, 'ไม่พบสมาชิก');
}

/* ---------- ผลงาน ---------- */
function loadPosts(more) {
  return fetchPage(more, () => {
    let q = sb.from('posts').select('id, title, image_url, image_path, created_at, views, user_id, author:profiles!posts_user_id_fkey(username, display_name)').order('created_at', { ascending: false });
    if (admin.q) q = q.ilike('title', likePattern(admin.q));
    return q;
  }, (rows) => `
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>รูป</th><th>ผลงาน</th><th>โดย</th><th>โพสต์เมื่อ</th><th></th></tr></thead>
      <tbody>${rows.map((p) => `
        <tr>
          <td class="cell-thumb"><a href="post.html?id=${p.id}"><img src="${esc(p.image_url)}" alt="" loading="lazy"></a></td>
          <td class="cell-text"><a href="post.html?id=${p.id}"><b>${esc(p.title)}</b></a><br><span class="muted small">👁 ${formatNumber(p.views)}</span></td>
          <td data-label="โดย"><a href="profile.html?id=${p.user_id}">${esc(displayName(p.author))}</a></td>
          <td class="small" data-label="โพสต์เมื่อ">${fullDate(p.created_at)}</td>
          <td class="cell-actions"><button class="btn btn-sm btn-danger" data-act="del-post" data-id="${p.id}">ลบ</button></td>
        </tr>`).join('')}</tbody>
    </table></div>`, 'ไม่พบผลงาน');
}

/* ---------- ความคิดเห็น ---------- */
function loadComments(more) {
  return fetchPage(more, () => {
    let q = sb.from('comments').select('id, body, created_at, post_id, parent_id, user_id, author:profiles(username, display_name), post:posts(title)').order('created_at', { ascending: false });
    if (admin.q) q = q.ilike('body', likePattern(admin.q));
    return q;
  }, (rows) => `
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>ความคิดเห็น</th><th>โดย</th><th>ในผลงาน</th><th>เมื่อ</th><th></th></tr></thead>
      <tbody>${rows.map((c) => `
        <tr>
          <td class="cell-text">${c.parent_id ? '<span class="badge">ตอบกลับ</span> ' : ''}${esc(c.body)}</td>
          <td data-label="โดย"><a href="profile.html?id=${c.user_id}">${esc(displayName(c.author))}</a></td>
          <td data-label="ในผลงาน"><a href="post.html?id=${c.post_id}#c${c.id}">${esc(c.post?.title || '-')}</a></td>
          <td class="small" data-label="เมื่อ">${timeAgo(c.created_at)}</td>
          <td class="cell-actions"><button class="btn btn-sm btn-danger" data-act="del-comment" data-id="${c.id}">ลบ</button></td>
        </tr>`).join('')}</tbody>
    </table></div>`, 'ไม่พบความคิดเห็น');
}

/* ---------- ข้อความถึงผู้จัดทำ ---------- */
function loadFeedback(more) {
  return fetchPage(more, () => {
    let q = sb.from('feedback').select('id, name, message, created_at, user_id, sender:profiles(username, display_name)').order('created_at', { ascending: false });
    if (admin.q) q = q.ilike('message', likePattern(admin.q));
    return q;
  }, (rows) => `
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>ข้อความ</th><th>จาก</th><th>เมื่อ</th><th></th></tr></thead>
      <tbody>${rows.map((f) => `
        <tr>
          <td class="cell-text" style="white-space:pre-line">${esc(f.message)}</td>
          <td data-label="จาก">${esc(f.name || 'ไม่ระบุชื่อ')}${f.sender ? ` <a class="small" href="profile.html?id=${f.user_id}">@${esc(f.sender.username)}</a>` : ' <span class="muted small">(ผู้เยี่ยมชม)</span>'}</td>
          <td class="small" data-label="เมื่อ">${fullDate(f.created_at)}</td>
          <td class="cell-actions"><button class="btn btn-sm btn-danger" data-act="del-feedback" data-id="${f.id}">ลบ</button></td>
        </tr>`).join('')}</tbody>
    </table></div>`, 'ยังไม่มีข้อความถึงผู้จัดทำ');
}

/* ---------- ปุ่มจัดการ ---------- */
async function onAction(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.dataset.id;
  const row = admin.rows.find((r) => String(r.id) === id);
  if (!row) return;
  try {
    switch (btn.dataset.act) {
      case 'ban': {
        const ban = !row.is_banned;
        if (!(await confirmBox({ title: `${ban ? 'ระงับ' : 'ยกเลิกระงับ'} @${row.username}?`,
          message: ban ? 'จะโพสต์ แสดงความคิดเห็น และกดถูกใจไม่ได้' : 'จะกลับมาใช้งานได้ตามปกติ', ok: ban ? 'ระงับ' : 'ยกเลิกระงับ', danger: ban }))) return;
        setLoading(btn, true);
        await adminSetBanned(row.id, ban);
        row.is_banned = ban;
        toast(ban ? 'ระงับแล้ว' : 'ยกเลิกระงับแล้ว', 'success');
        break;
      }
      case 'del-user': {
        const typed = await confirmBox({ title: `ลบบัญชี @${row.username}?`,
          message: 'ผลงาน ความคิดเห็น และรูปทั้งหมดของสมาชิกคนนี้จะถูกลบถาวร\nพิมพ์ชื่อบัญชีเพื่อยืนยัน', ok: 'ลบถาวร', danger: true,
          input: { label: 'ชื่อบัญชี', placeholder: row.username } });
        if (typed === null) return;
        if (typed.trim().toLowerCase() !== row.username.toLowerCase()) { toast('ชื่อบัญชีไม่ตรง ยกเลิกการลบ', 'error'); return; }
        setLoading(btn, true);
        await adminDeleteUser(row.id);
        admin.rows = admin.rows.filter((r) => r !== row);
        toast(`ลบบัญชี @${row.username} แล้ว`, 'success');
        break;
      }
      case 'del-post': {
        if (!(await confirmBox({ title: 'ลบผลงานนี้?', message: `"${row.title}" ของ ${displayName(row.author)}\nความคิดเห็นและยอดถูกใจจะถูกลบด้วย`, ok: 'ลบ', danger: true }))) return;
        setLoading(btn, true);
        await deletePost(row);
        admin.rows = admin.rows.filter((r) => r !== row);
        toast('ลบผลงานแล้ว', 'success');
        break;
      }
      case 'del-comment': {
        if (!(await confirmBox({ title: 'ลบความคิดเห็นนี้?', message: row.parent_id ? '' : 'คำตอบกลับของความคิดเห็นนี้จะถูกลบด้วย', ok: 'ลบ', danger: true }))) return;
        setLoading(btn, true);
        const { error } = await sb.from('comments').delete().eq('id', row.id);
        if (error) throw error;
        admin.rows = admin.rows.filter((r) => r !== row && r.parent_id !== row.id);
        toast('ลบความคิดเห็นแล้ว', 'success');
        break;
      }
      case 'del-feedback': {
        if (!(await confirmBox({ title: 'ลบข้อความนี้?', ok: 'ลบ', danger: true }))) return;
        setLoading(btn, true);
        const { error } = await sb.from('feedback').delete().eq('id', row.id);
        if (error) throw error;
        admin.rows = admin.rows.filter((r) => r !== row);
        toast('ลบข้อความแล้ว', 'success');
        break;
      }
    }
    // โหลดตารางและตัวเลขสรุปใหม่
    await reloadTab();
    loadStats();
  } catch (err) {
    toast(thaiError(err), 'error', 4500);
    setLoading(btn, false);
  }
}
