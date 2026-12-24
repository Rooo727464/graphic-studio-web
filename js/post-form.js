/* =====================================================================
   หน้าโพสต์ผลงานใหม่ และแก้ไขผลงาน (post-create.html?edit=รหัสผลงาน)
   ===================================================================== */
const TEXT_FIELDS = ['title', 'concept', 'colors', 'lines', 'technique', 'other'];
const DRAFT_KEY = 'gs-post-draft';
let editing = null;     // ผลงานที่กำลังแก้ไข
let image = null;       // { blob, width, height }
let palette = [];

runPage(async () => {
  const me = await boot({ auth: 'required' });
  $('#category').innerHTML = CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join('');

  const editId = Number(getParam('edit'));
  if (editId) await loadForEdit(editId, me);
  else restoreDraft();

  if (me.is_banned && !editing) {
    $('#bannedNotice').innerHTML = '<div class="alert alert-error">บัญชีของคุณถูกระงับการโพสต์ชั่วคราว หากคิดว่าเป็นความผิดพลาด ติดต่อแอดมินที่หน้าเกี่ยวกับเรา</div>';
    $('#submitBtn').disabled = true;
  }

  setupCounters();
  setupImagePicker();
  $('#postForm').addEventListener('input', debounce(saveDraft, 600));
  $('#postForm').addEventListener('submit', onSubmit);
  $('#usePalette').addEventListener('click', addPaletteToColors);
});

/* ---------- โหมดแก้ไข ---------- */
async function loadForEdit(id, me) {
  const { data: post, error } = await sb.from('posts').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!post) { showPageMessage('🔍', 'ไม่พบผลงานนี้', 'ผลงานอาจถูกลบไปแล้ว', '<a class="btn btn-primary" href="index.html">กลับหน้าแรก</a>'); throw new StopPage(); }
  if (post.user_id !== me.id) { showPageMessage('🔒', 'แก้ไขไม่ได้', 'แก้ไขได้เฉพาะผลงานของตัวเองเท่านั้น', `<a class="btn btn-primary" href="post.html?id=${id}">กลับไปที่ผลงาน</a>`); throw new StopPage(); }
  editing = post;
  document.title = 'แก้ไขผลงาน | Graphic Studio';
  $('#formTitle').textContent = 'แก้ไขผลงาน';
  $('#submitBtn').textContent = 'บันทึกการแก้ไข';
  $('#cancelBtn').href = `post.html?id=${id}`;
  TEXT_FIELDS.forEach((f) => { $('#' + f).value = post[f] || ''; });
  if (!CATEGORIES.includes(post.category) && post.category) $('#category').insertAdjacentHTML('beforeend', `<option>${esc(post.category)}</option>`);
  $('#category').value = post.category || CATEGORIES[CATEGORIES.length - 1];
  // รูปเปลี่ยนไม่ได้ในโหมดแก้ไข
  $('#dropzone').classList.add('hidden');
  $('#preview').classList.remove('hidden');
  $('#previewImg').src = post.image_url;
  $('#changeImage').remove();
  $('#imageInfo').textContent = 'ถ้าต้องการเปลี่ยนรูป ให้ลบผลงานนี้แล้วโพสต์ใหม่';
  if (post.palette) showPalette(post.palette.split(','));
}

/* ---------- เลือกรูป ---------- */
function setupImagePicker() {
  const input = $('#imageInput');
  const dz = $('#dropzone');
  input.addEventListener('change', () => input.files[0] && handleFile(input.files[0]));
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) handleFile(f); });
  const change = $('#changeImage');
  if (change) change.addEventListener('click', () => input.click());
}

async function handleFile(file) {
  if (!/^image\//.test(file.type)) { toast('กรุณาเลือกไฟล์รูปภาพ', 'error'); return; }
  if (file.size > 25 * 1024 * 1024) { toast('ไฟล์ใหญ่เกิน 25 MB ลองย่อรูปก่อน', 'error'); return; }
  $('#imageInfo').textContent = 'กำลังเตรียมรูป...';
  try {
    const result = await resizeImage(file, 1600, 0.86);
    image = result;
    $('#previewImg').src = URL.createObjectURL(result.blob);
    $('#dropzone').classList.add('hidden');
    $('#preview').classList.remove('hidden');
    $('#imageInfo').textContent = `${result.width} × ${result.height} px · ${(result.blob.size / 1024).toFixed(0)} KB (ย่อให้แล้ว)`;
    showPalette(extractPalette(result.canvas, 6));
    if (!$('#title').value.trim()) {
      $('#title').value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120);
    }
  } catch (err) {
    $('#imageInfo').textContent = '';
    toast(thaiError(err), 'error');
  }
}

function showPalette(colors) {
  palette = colors.filter((c) => /^#[0-9a-f]{6}$/.test(c));
  $('#palette').innerHTML = paletteHTML(palette);
  $('#paletteBox').classList.toggle('hidden', !palette.length);
  if (editing) $('#usePalette').classList.add('hidden');
}

function addPaletteToColors() {
  const field = $('#colors');
  const line = 'สีหลักในภาพ: ' + palette.join(', ');
  if (field.value.includes(line)) return;
  field.value = (field.value.trim() ? field.value.trim() + '\n' : '') + line;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
  toast('ใส่รหัสสีแล้ว ลองเขียนต่อว่าเลือกสีเหล่านี้เพราะอะไร', 'success');
}

/* ---------- บันทึกร่างอัตโนมัติ (เฉพาะข้อความ) ---------- */
function saveDraft() {
  if (editing) return;
  const draft = { category: $('#category').value };
  TEXT_FIELDS.forEach((f) => { draft[f] = $('#' + f).value; });
  if (TEXT_FIELDS.some((f) => draft[f].trim())) {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    $('#draftStatus').textContent = '💾 บันทึกร่างไว้ในเครื่องแล้ว';
  }
}
function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (!draft) return;
    TEXT_FIELDS.forEach((f) => { if (draft[f]) $('#' + f).value = draft[f]; });
    if (draft.category) $('#category').value = draft.category;
    $('#draftStatus').innerHTML = '💾 กู้ข้อความร่างที่พิมพ์ค้างไว้ให้แล้ว <button type="button" class="link-btn" id="clearDraft">ล้างร่าง</button>';
    $('#clearDraft').onclick = () => {
      localStorage.removeItem(DRAFT_KEY);
      TEXT_FIELDS.forEach((f) => { $('#' + f).value = ''; $('#' + f).dispatchEvent(new Event('input')); });
      $('#draftStatus').textContent = '';
    };
  } catch (e) { localStorage.removeItem(DRAFT_KEY); }
}

/* ---------- ส่งฟอร์ม ---------- */
async function onSubmit(e) {
  e.preventDefault();
  const values = {};
  TEXT_FIELDS.forEach((f) => { values[f] = $('#' + f).value.trim(); });
  values.category = $('#category').value;

  if (!editing && !image) { toast('กรุณาเลือกรูปผลงาน', 'error'); $('#dropzone').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (!values.title) { toast('กรุณาใส่ชื่อผลงาน', 'error'); $('#title').focus(); return; }
  if (!values.concept) { toast('กรุณาเล่าแนวคิดของผลงาน', 'error'); $('#concept').focus(); return; }

  const btn = $('#submitBtn');
  setLoading(btn, true);
  try {
    if (editing) {
      const { error } = await sb.from('posts').update(values).eq('id', editing.id);
      if (error) throw error;
      flash('บันทึกการแก้ไขแล้ว ✨', 'success');
      location.href = `post.html?id=${editing.id}`;
      return;
    }
    // 1) อัปโหลดรูปไปที่โฟลเดอร์ของตัวเอง
    const path = `${GS.me.id}/${Date.now()}-${randomHex(4)}.jpg`;
    const up = await sb.storage.from('artworks').upload(path, image.blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (up.error) throw up.error;
    const imageUrl = sb.storage.from('artworks').getPublicUrl(path).data.publicUrl;
    // 2) บันทึกข้อมูลผลงาน
    const { data, error } = await sb.from('posts')
      .insert({ ...values, image_url: imageUrl, image_path: path, palette: palette.join(',') })
      .select('id').single();
    if (error) {
      await sb.storage.from('artworks').remove([path]);   // บันทึกไม่สำเร็จ ลบรูปทิ้ง
      throw error;
    }
    localStorage.removeItem(DRAFT_KEY);
    flash('โพสต์ผลงานสำเร็จ 🎉', 'success');
    location.href = `post.html?id=${data.id}`;
  } catch (err) {
    console.error(err);
    toast(thaiError(err), 'error', 5000);
    setLoading(btn, false);
  }
}
