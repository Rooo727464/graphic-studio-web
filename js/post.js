/* =====================================================================
   หน้ารายละเอียดผลงาน: ภาพ + คำอธิบาย + ถูกใจ + ความคิดเห็นแบบกระทู้
   ===================================================================== */
let post = null;
let liked = false;
let likeCount = 0;
let comments = [];

const SECTIONS = [
  ['concept', '💭', 'แนวคิด'],
  ['colors', '🎨', 'การใช้สี'],
  ['lines', '✒️', 'รูปแบบของเส้น'],
  ['technique', '🛠️', 'เทคนิค / โปรแกรม'],
  ['other', '📝', 'รายละเอียดอื่น ๆ']
];

runPage(async () => {
  await boot();
  const id = Number(getParam('id'));
  if (!id) { showPageMessage('🔍', 'ไม่พบผลงาน', 'ลิงก์ไม่ถูกต้อง', '<a class="btn btn-primary" href="index.html">กลับหน้าแรก</a>'); return; }

  const { data, error } = await sb.from('posts')
    .select('*, author:profiles!posts_user_id_fkey(id, username, display_name, avatar_url, is_admin, is_banned)')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) { showPageMessage('🔍', 'ไม่พบผลงานนี้', 'ผลงานอาจถูกลบไปแล้ว', '<a class="btn btn-primary" href="index.html">กลับหน้าแรก</a>'); return; }
  post = data;
  document.title = `${post.title} | Graphic Studio`;

  await Promise.all([loadLikes(), loadComments()]);
  if (countView()) post.views += 1;
  render();
  loadMoreFromAuthor();
});

// นับยอดเข้าชม 1 ครั้งต่อการเปิดเบราว์เซอร์ (คืนค่า true ถ้านับเพิ่ม)
function countView() {
  const key = 'gs-viewed-' + post.id;
  if (sessionStorage.getItem(key)) return false;
  sessionStorage.setItem(key, '1');
  sb.rpc('add_view', { p_post_id: post.id }).then(() => {});
  return true;
}

async function loadLikes() {
  const { count } = await sb.from('likes').select('post_id', { count: 'exact', head: true }).eq('post_id', post.id);
  likeCount = count || 0;
  liked = false;
  if (GS.me) {
    const { data } = await sb.from('likes').select('post_id').eq('post_id', post.id).eq('user_id', GS.me.id).maybeSingle();
    liked = !!data;
  }
}

async function loadComments() {
  const { data, error } = await sb.from('comments')
    .select('id, parent_id, body, created_at, user_id, author:profiles(id, username, display_name, avatar_url, is_admin)')
    .eq('post_id', post.id).order('created_at', { ascending: true });
  if (error) throw error;
  comments = data || [];
}

/* ---------- วาดหน้า ---------- */
function render() {
  const a = post.author || {};
  const me = GS.me;
  const isOwner = me && me.id === post.user_id;
  const canDelete = isOwner || me?.is_admin;
  const sections = SECTIONS.filter(([key]) => (post[key] || '').trim()).map(([key, icon, label]) => `
    <div class="detail-section">
      <h3><span aria-hidden="true">${icon}</span>${label}</h3>
      <p>${esc(post[key])}</p>
    </div>`).join('');
  const paletteColors = (post.palette || '').split(',').filter(Boolean);

  $('#postView').innerHTML = `
    <nav class="breadcrumb"><a href="index.html">ผลงานทั้งหมด</a>
      ${post.category ? ` › <a href="index.html?cat=${encodeURIComponent(post.category)}">${esc(post.category)}</a>` : ''}</nav>
    <div class="post-detail fade-up">
      <div class="card post-image">
        <img src="${esc(post.image_url)}" alt="${esc(post.title)}" id="mainImage">
        <p class="zoom-hint">แตะที่ภาพเพื่อดูแบบเต็มจอ</p>
      </div>
      <div class="post-info">
        <div class="card">
          ${post.category ? `<span class="tag">${esc(post.category)}</span>` : ''}
          <h1>${esc(post.title)}</h1>
          <div class="author" style="margin:14px 0">
            <a href="profile.html?id=${a.id}" aria-label="โปรไฟล์ของ ${esc(displayName(a))}">${avatarHTML(a)}</a>
            <div>
              <a href="profile.html?id=${a.id}">${esc(displayName(a))}</a>${userBadges(a)}
              <div class="muted small">@${esc(a.username || '')} · <span title="${esc(fullDate(post.created_at))}">${timeAgo(post.created_at)}</span>
                ${post.updated_at ? ` · <span title="แก้ไขเมื่อ ${esc(fullDate(post.updated_at))}">แก้ไขแล้ว</span>` : ''}</div>
            </div>
          </div>
          <div class="post-stats">
            <span>👁 ${formatNumber(post.views)} ครั้ง</span>
            <span>💬 ${formatNumber(comments.length)} ความคิดเห็น</span>
          </div>
          <div class="actions" style="margin-top:14px">
            <button class="btn ${liked ? 'btn-liked' : ''}" id="likeBtn" aria-pressed="${liked}">${liked ? '♥' : '♡'} ถูกใจ <b id="likeCount">${formatNumber(likeCount)}</b></button>
            <button class="btn" id="shareBtn">🔗 คัดลอกลิงก์</button>
            ${isOwner ? `<a class="btn" href="post-create.html?edit=${post.id}">✏️ แก้ไข</a>` : ''}
            ${canDelete ? `<button class="btn btn-danger" id="deleteBtn">🗑️ ลบ${isOwner ? '' : ' (แอดมิน)'}</button>` : ''}
          </div>
        </div>
        <div class="card">
          ${sections || '<p class="muted">ไม่มีคำอธิบาย</p>'}
          ${paletteColors.length ? `
            <div class="detail-section">
              <h3><span aria-hidden="true">🌈</span>จานสีจากภาพ</h3>
              <div class="palette">${paletteHTML(paletteColors)}</div>
              <p class="muted small" style="margin-top:6px">กดที่สีเพื่อคัดลอกรหัสสี</p>
            </div>` : ''}
        </div>
      </div>
    </div>

    <section class="card comments" id="comments">
      <h2>ความคิดเห็น <span class="badge" id="commentCount">${formatNumber(comments.length)}</span></h2>
      ${commentFormHTML()}
      <div id="commentList"></div>
    </section>

    <section id="moreSection" class="hidden" style="margin-top:28px">
      <div class="page-title"><h2 style="margin:0">ผลงานอื่นของ ${esc(displayName(a))}</h2>
        <a class="btn btn-sm" href="profile.html?id=${a.id}">ดูทั้งหมด →</a></div>
      <div class="grid" id="moreList"></div>
    </section>`;

  renderComments();
  bindEvents();
}

function commentFormHTML() {
  const me = GS.me;
  if (!me) {
    return `<div class="notice-box"><a href="login.html?next=${encodeURIComponent(currentPage())}">เข้าสู่ระบบ</a> หรือ
      <a href="register.html?next=${encodeURIComponent(currentPage())}">สมัครสมาชิก</a> เพื่อร่วมแสดงความคิดเห็น</div>`;
  }
  if (me.is_banned) return '<div class="notice-box">บัญชีของคุณถูกระงับการแสดงความคิดเห็นชั่วคราว</div>';
  return `
    <div class="comment-form">
      ${avatarHTML(me)}
      <form class="form" id="commentForm">
        <textarea id="commentBody" rows="3" maxlength="1000" placeholder="ชมผลงาน แนะนำอย่างสุภาพ หรือถามเทคนิคได้เลย" required></textarea>
        <div class="form-actions"><span class="counter" data-for="commentBody"></span>
          <button class="btn btn-primary btn-sm" id="commentSubmit">ส่งความคิดเห็น</button></div>
      </form>
    </div>`;
}

function commentHTML(c, isReply) {
  const me = GS.me;
  const a = c.author || {};
  const canDelete = me && (me.id === c.user_id || me.is_admin);
  const canReply = me && !me.is_banned && !isReply;
  return `
    <div class="comment" id="c${c.id}">
      <a href="profile.html?id=${a.id}" aria-hidden="true" tabindex="-1">${avatarHTML(a, isReply ? 'avatar-sm' : '')}</a>
      <div class="comment-main">
        <div class="comment-head">
          <a href="profile.html?id=${a.id}">${esc(displayName(a))}</a>${userBadges(a, post.user_id)}
          <span class="muted small" title="${esc(fullDate(c.created_at))}">${timeAgo(c.created_at)}</span>
        </div>
        <p class="comment-body">${esc(c.body)}</p>
        <div class="comment-tools">
          ${canReply ? `<button class="link-btn" data-reply="${c.id}">↩ ตอบกลับ</button>` : ''}
          ${canDelete ? `<button class="link-btn danger" data-delete-comment="${c.id}">ลบ</button>` : ''}
        </div>
        ${isReply ? '' : `<div class="reply-slot" id="replySlot${c.id}"></div>${repliesHTML(c.id)}`}
      </div>
    </div>`;
}

function repliesHTML(parentId) {
  const replies = comments.filter((r) => r.parent_id === parentId);
  if (!replies.length) return '';
  return `<div class="replies">${replies.map((r) => commentHTML(r, true)).join('')}</div>`;
}

function renderComments() {
  const top = comments.filter((c) => !c.parent_id);
  $('#commentList').innerHTML = top.length
    ? top.map((c) => commentHTML(c, false)).join('')
    : '<p class="muted center" style="padding:16px 0">ยังไม่มีความคิดเห็น มาเป็นคนแรกกันเถอะ 💬</p>';
  $('#commentCount').textContent = formatNumber(comments.length);
}

/* ---------- ปุ่มต่าง ๆ ---------- */
function bindEvents() {
  setupCounters($('#postView'));
  $('#mainImage').addEventListener('click', openLightbox);
  $('#likeBtn').addEventListener('click', toggleLike);
  $('#shareBtn').addEventListener('click', async () => {
    await copyText(location.href.split('#')[0]);
    toast('คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย', 'success');
  });
  const del = $('#deleteBtn');
  if (del) del.addEventListener('click', onDeletePost);
  const form = $('#commentForm');
  if (form) form.addEventListener('submit', (e) => { e.preventDefault(); submitComment($('#commentBody'), null, $('#commentSubmit')); });

  $('#commentList').addEventListener('click', async (e) => {
    const replyBtn = e.target.closest('[data-reply]');
    const delBtn = e.target.closest('[data-delete-comment]');
    if (replyBtn) openReplyForm(Number(replyBtn.dataset.reply));
    if (delBtn) deleteComment(Number(delBtn.dataset.deleteComment));
  });
}

function openLightbox() {
  const lb = $('#lightbox');
  $('#lightboxImg').src = post.image_url;
  $('#lightboxImg').alt = post.title;
  lb.classList.add('open');
  const close = () => { lb.classList.remove('open'); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  lb.onclick = close;
  document.addEventListener('keydown', onKey);
}

async function toggleLike() {
  if (!GS.me) {
    flash('เข้าสู่ระบบก่อนกดถูกใจนะ', 'info');
    location.href = 'login.html?next=' + encodeURIComponent(currentPage());
    return;
  }
  const btn = $('#likeBtn');
  btn.disabled = true;
  const wasLiked = liked;
  // อัปเดตหน้าจอทันที แล้วค่อยบันทึก
  liked = !liked; likeCount += liked ? 1 : -1; paintLike();
  try {
    const res = wasLiked
      ? await sb.from('likes').delete().eq('post_id', post.id).eq('user_id', GS.me.id)
      : await sb.from('likes').insert({ post_id: post.id });
    if (res.error) throw res.error;
  } catch (err) {
    liked = wasLiked; likeCount += liked ? 1 : -1; paintLike();
    toast(thaiError(err), 'error');
  } finally {
    btn.disabled = false;
  }
}
function paintLike() {
  const btn = $('#likeBtn');
  btn.classList.toggle('btn-liked', liked);
  btn.setAttribute('aria-pressed', liked);
  btn.innerHTML = `${liked ? '♥' : '♡'} ถูกใจ <b id="likeCount">${formatNumber(likeCount)}</b>`;
}

async function onDeletePost() {
  const isOwner = GS.me.id === post.user_id;
  const ok = await confirmBox({
    title: 'ลบผลงานนี้?',
    message: `"${post.title}"${isOwner ? '' : ` ของ ${displayName(post.author)}`}\nความคิดเห็นและยอดถูกใจทั้งหมดจะถูกลบด้วย และกู้คืนไม่ได้`,
    ok: 'ลบผลงาน', danger: true
  });
  if (!ok) return;
  const btn = $('#deleteBtn');
  setLoading(btn, true);
  try {
    await deletePost(post);
    flash('ลบผลงานแล้ว', 'success');
    location.href = isOwner ? `profile.html?id=${GS.me.id}` : 'index.html';
  } catch (err) {
    toast(thaiError(err), 'error');
    setLoading(btn, false);
  }
}

/* ---------- ความคิดเห็น ---------- */
function openReplyForm(parentId) {
  $$('.reply-slot').forEach((s) => { if (s.id !== 'replySlot' + parentId) s.innerHTML = ''; });
  const slot = $('#replySlot' + parentId);
  if (slot.innerHTML) { slot.innerHTML = ''; return; }
  slot.innerHTML = `
    <form class="form reply-form">
      <textarea rows="2" maxlength="1000" placeholder="เขียนคำตอบ..." required id="replyBody${parentId}"></textarea>
      <div class="form-actions">
        <button type="button" class="btn btn-sm" data-cancel>ยกเลิก</button>
        <button class="btn btn-primary btn-sm">ตอบกลับ</button>
      </div>
    </form>`;
  const form = slot.querySelector('form');
  const area = form.querySelector('textarea');
  area.focus();
  form.querySelector('[data-cancel]').onclick = () => { slot.innerHTML = ''; };
  form.addEventListener('submit', (e) => { e.preventDefault(); submitComment(area, parentId, form.querySelector('.btn-primary')); });
}

async function submitComment(area, parentId, btn) {
  const body = area.value.trim();
  if (!body) { area.focus(); return; }
  setLoading(btn, true);
  try {
    const { error } = await sb.from('comments').insert({ post_id: post.id, parent_id: parentId, body });
    if (error) throw error;
    area.value = '';
    area.dispatchEvent(new Event('input'));
    await loadComments();
    renderComments();
    const last = comments.filter((c) => c.parent_id === parentId && c.user_id === GS.me.id).pop();
    if (last) {
      const el = $('#c' + last.id);
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('fade-up');
    }
    toast(parentId ? 'ตอบกลับแล้ว' : 'ส่งความคิดเห็นแล้ว', 'success');
  } catch (err) {
    toast(thaiError(err), 'error');
  } finally {
    setLoading(btn, false);
  }
}

async function deleteComment(id) {
  const c = comments.find((x) => x.id === id);
  const replies = comments.filter((x) => x.parent_id === id).length;
  const ok = await confirmBox({
    title: 'ลบความคิดเห็นนี้?',
    message: replies ? `คำตอบกลับอีก ${replies} รายการจะถูกลบไปด้วย` : '',
    ok: 'ลบ', danger: true
  });
  if (!ok) return;
  try {
    const { data, error } = await sb.from('comments').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data.length) throw new Error('คุณไม่มีสิทธิ์ลบความคิดเห็นนี้');
    comments = comments.filter((x) => x.id !== id && x.parent_id !== id);
    renderComments();
    toast('ลบความคิดเห็นแล้ว', 'success');
  } catch (err) {
    toast(thaiError(err), 'error');
  }
  return c;
}

/* ---------- ผลงานอื่นของศิลปินคนเดียวกัน ---------- */
async function loadMoreFromAuthor() {
  const { data } = await sb.from('post_feed').select('*').eq('user_id', post.user_id).neq('id', post.id)
    .order('created_at', { ascending: false }).limit(4);
  if (!data || !data.length) return;
  $('#moreList').innerHTML = data.map(artCard).join('');
  $('#moreSection').classList.remove('hidden');
}
