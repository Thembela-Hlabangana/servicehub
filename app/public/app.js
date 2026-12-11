/* ServiceHub single-page front end. Hash-based routing, no build step. */

const $app = document.getElementById('app');
const $nav = document.getElementById('nav');
const $modalRoot = document.getElementById('modalRoot');

// ---------- state & API ----------

const store = {
  get token() { return localStorage.getItem('sh_token'); },
  get user() {
    try { return JSON.parse(localStorage.getItem('sh_user')); } catch { return null; }
  },
  set(token, user) {
    localStorage.setItem('sh_token', token);
    localStorage.setItem('sh_user', JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem('sh_token');
    localStorage.removeItem('sh_user');
  },
};

let categoriesCache = null;

async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (store.token) headers.Authorization = `Bearer ${store.token}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && store.token && !path.startsWith('/auth')) {
    store.clear();
    renderNav();
    go('/login');
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

async function getCategories() {
  if (!categoriesCache) categoriesCache = await api('/categories');
  return categoriesCache;
}

// ---------- utils ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n === null || n === undefined ? '—' : `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`);
const stars = (n) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
const fmtDate = (d) => new Date(d).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const duration = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);

const GRADIENTS = {
  plumbing: ['#dbeafe', '#93c5fd'], electrician: ['#fef3c7', '#fcd34d'], roofing: ['#fee2e2', '#fca5a5'],
  hvac: ['#e0f2fe', '#7dd3fc'], pool: ['#cffafe', '#22d3ee'], cleaning: ['#f3e8ff', '#d8b4fe'], landscaping: ['#dcfce7', '#86efac'],
  painting: ['#ffe4e6', '#fda4af'], carpentry: ['#fef3c7', '#d6a96b'], 'pest-control': ['#ecfccb', '#bef264'],
  locksmith: ['#e5e7eb', '#9ca3af'], moving: ['#ffedd5', '#fdba74'], 'appliance-repair': ['#e0e7ff', '#a5b4fc'],
};
const bannerStyle = (slug) => {
  const [a, b] = GRADIENTS[slug] || ['#eee', '#ccc'];
  return `background: linear-gradient(135deg, ${a}, ${b});`;
};

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2600);
}

function go(path) { location.hash = `#${path}`; }

function formData(form) { return Object.fromEntries(new FormData(form).entries()); }

function showError(form, msg) {
  let el = form.querySelector('.error');
  if (!el) {
    el = document.createElement('div');
    el.className = 'error';
    form.prepend(el);
  }
  el.textContent = msg;
}

async function submitting(form, fn) {
  const btn = form.querySelector('button[type=submit]');
  if (btn) btn.disabled = true;
  try { await fn(); } catch (err) { showError(form, err.message); } finally { if (btn) btn.disabled = false; }
}

function modal(html, onMount) {
  $modalRoot.innerHTML = `<div class="modal-back"><div class="modal">${html}</div></div>`;
  const back = $modalRoot.firstElementChild;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { $modalRoot.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  document.addEventListener('keydown', onKey);
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  onMount?.(back.querySelector('.modal'), close);
  return close;
}

// ---------- nav ----------

function renderNav() {
  const u = store.user;
  if (!u) {
    $nav.innerHTML = `<a class="btn btn-ghost" href="#/login">Log in</a><a class="btn btn-dark" href="#/signup">Sign up</a>`;
    return;
  }
  const link = u.role === 'business'
    ? `<a class="btn" href="#/dashboard">📋 Dashboard</a>`
    : `<a class="btn" href="#/bookings">🧾 My bookings</a>`;
  $nav.innerHTML = `${link}<span class="small muted" style="padding:0 6px">Hi, ${esc(u.name.split(' ')[0])}</span>
    <button class="btn btn-ghost btn-sm" id="logout">Log out</button>`;
  document.getElementById('logout').onclick = () => { store.clear(); renderNav(); toast('Logged out'); go('/'); };
}

document.getElementById('topSearch').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = e.target.q.value.trim();
  go(`/search?q=${encodeURIComponent(q)}`);
});

// ---------- shared pieces ----------

function businessCard(b) {
  return `
    <a class="card" href="#/business/${b.id}">
      <div class="banner" style="${bannerStyle(b.category_slug)}">
        <span class="badge">${esc(b.category)}</span>${b.icon}
      </div>
      <div class="meta">
        <div>
          <div class="name">${esc(b.name)}</div>
          <div class="small muted">${b.min_price !== null ? `From ${money(b.min_price)}` : 'No services listed yet'} · ${esc(b.city)}</div>
        </div>
        <span class="rating">${b.review_count ? `★ ${b.rating.toFixed(1)}` : 'New'}</span>
      </div>
    </a>`;
}

function categoryRow(cats, active) {
  return `<div class="cats">
    ${cats.map((c) => `
      <a class="cat ${c.slug === active ? 'active' : ''}" href="#/search?category=${c.slug}">
        <div class="bubble">${c.icon}</div><span>${esc(c.name)}</span>
      </a>`).join('')}
  </div>`;
}

// ---------- pages ----------

async function pageHome() {
  const [cats, top, cities] = await Promise.all([
    getCategories(), api('/businesses?sort=rating'), api('/cities'),
  ]);
  $app.innerHTML = `
    <div class="container">
      <section class="hero">
        <h1>Trusted local pros,<br/>booked in minutes.</h1>
        <p>Find plumbers, electricians, roofers and more near you. Compare prices and reviews, then book.</p>
        <form class="hero-search" id="heroSearch">
          <input name="q" placeholder="What do you need done?" />
          <select name="city">
            <option value="">All cities</option>
            ${cities.map((c) => `<option>${esc(c)}</option>`).join('')}
          </select>
          <button class="btn btn-accent" type="submit" style="padding:14px 24px">Find pros</button>
        </form>
      </section>

      <section class="section">
        <h2>Browse by business type</h2>
        ${categoryRow(cats)}
      </section>

      <section class="section">
        <div class="section-head">
          <h2>Top rated near you</h2>
          <a class="small" href="#/search" style="font-weight:600">See all →</a>
        </div>
        <div class="grid">${top.slice(0, 8).map(businessCard).join('')}</div>
      </section>

      ${!store.user ? `
      <section class="section panel" style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap">
        <div>
          <h3>Run a service business?</h3>
          <p class="muted" style="margin:0">List your business, set your prices and start receiving bookings.</p>
        </div>
        <a class="btn btn-dark" href="#/signup?role=business">List your business</a>
      </section>` : ''}
    </div>`;

  document.getElementById('heroSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    const { q, city } = formData(e.target);
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (city) p.set('city', city);
    go(`/search?${p}`);
  });
}

async function pageSearch(params) {
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const city = params.get('city') || '';
  const sort = params.get('sort') || 'rating';
  document.querySelector('#topSearch input').value = q;

  const qs = new URLSearchParams({ q, category, city, sort });
  const [cats, cities, results] = await Promise.all([getCategories(), api('/cities'), api(`/businesses?${qs}`)]);
  const activeCat = cats.find((c) => c.slug === category);

  const update = (changes) => {
    const p = new URLSearchParams({ q, category, city, sort, ...changes });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    go(`/search?${p}`);
  };

  const title = activeCat ? `${activeCat.icon} ${activeCat.name}` : q ? `Results for “${esc(q)}”` : 'All services';
  $app.innerHTML = `
    <div class="container">
      ${categoryRow(cats, category)}
      <div class="section-head" style="margin-top:12px">
        <h2>${title}</h2>
        <span class="muted small">${results.length} business${results.length === 1 ? '' : 'es'}</span>
      </div>
      <div class="filters">
        ${category ? `<button class="pill active" data-clear="category">${esc(activeCat?.name || category)} ✕</button>` : ''}
        ${q ? `<button class="pill active" data-clear="q">“${esc(q)}” ✕</button>` : ''}
        <select id="city">
          <option value="">All cities</option>
          ${cities.map((c) => `<option ${c === city ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        <select id="sort">
          <option value="rating" ${sort === 'rating' ? 'selected' : ''}>Sort: Highest rated</option>
          <option value="price" ${sort === 'price' ? 'selected' : ''}>Sort: Lowest price</option>
          <option value="reviews" ${sort === 'reviews' ? 'selected' : ''}>Sort: Most reviews</option>
          <option value="newest" ${sort === 'newest' ? 'selected' : ''}>Sort: Newest</option>
        </select>
      </div>
      ${results.length
        ? `<div class="grid">${results.map(businessCard).join('')}</div>`
        : `<div class="empty"><div class="big">🔎</div><p>No businesses match that search yet.</p>
           <a class="btn" href="#/search">Clear filters</a></div>`}
    </div>`;

  $app.querySelectorAll('[data-clear]').forEach((b) => (b.onclick = () => update({ [b.dataset.clear]: '' })));
  document.getElementById('city').onchange = (e) => update({ city: e.target.value });
  document.getElementById('sort').onchange = (e) => update({ sort: e.target.value });
}

async function pageBusiness(id) {
  const b = await api(`/businesses/${id}`);
  const u = store.user;
  $app.innerHTML = `
    <div class="container">
      <a href="javascript:history.back()" class="small muted">← Back</a>
      <div class="biz-hero" style="${bannerStyle(b.category_slug)};margin-top:12px">${b.icon}</div>
      <div class="biz-head">
        <div>
          <h1 style="margin-bottom:4px">${esc(b.name)}</h1>
          <div class="biz-facts">
            <span>${b.review_count ? `<span class="stars">★</span> <b style="color:var(--text)">${b.rating.toFixed(1)}</b> (${b.review_count} reviews)` : 'New on ServiceHub'}</span>
            <span>${b.icon} ${esc(b.category)}</span>
            <span>📍 ${esc(b.city)}</span>
            ${b.years_experience ? `<span>🏅 ${b.years_experience} yrs experience</span>` : ''}
            ${b.hourly_rate ? `<span>💲 ${money(b.hourly_rate)}/hr</span>` : ''}
          </div>
        </div>
      </div>
      <div class="biz-layout">
        <div>
          <p>${esc(b.description) || '<span class="muted">No description yet.</span>'}</p>
          <h2 style="margin-top:24px">Services</h2>
          ${b.services.length ? b.services.map((s) => `
            <div class="service">
              <div>
                <div style="font-weight:700">${esc(s.name)}</div>
                ${s.description ? `<div class="small muted">${esc(s.description)}</div>` : ''}
                <div class="small muted" style="margin-top:4px">⏱ ${duration(s.duration_minutes)}</div>
              </div>
              <div style="display:flex;align-items:center;gap:12px">
                <span class="price">${money(s.price)}</span>
                <button class="btn btn-dark btn-sm" data-book="${s.id}">Book</button>
              </div>
            </div>`).join('') : '<p class="muted">This business hasn’t listed any services yet.</p>'}

          <h2 style="margin-top:32px">Reviews</h2>
          ${b.reviews.length ? b.reviews.map((r) => `
            <div class="review">
              <div style="display:flex;justify-content:space-between;gap:8px">
                <b>${esc(r.customer_name)}</b><span class="stars">${stars(r.rating)}</span>
              </div>
              <div class="small muted">${esc(r.service_name)} · ${new Date(r.created_at).toLocaleDateString()}</div>
              ${r.comment ? `<p style="margin:6px 0 0">${esc(r.comment)}</p>` : ''}
            </div>`).join('') : '<p class="muted">No reviews yet.</p>'}
        </div>
        <aside>
          <div class="panel">
            <h3>Contact</h3>
            ${b.phone ? `<p class="small" style="margin:6px 0">📞 ${esc(b.phone)}</p>` : ''}
            ${b.address ? `<p class="small" style="margin:6px 0">🏢 ${esc(b.address)}</p>` : ''}
            <p class="small muted" style="margin-bottom:0">Pick a service to request a booking. The business will confirm your time.</p>
          </div>
        </aside>
      </div>
    </div>`;

  $app.querySelectorAll('[data-book]').forEach((btn) => {
    btn.onclick = () => {
      if (!u) { toast('Log in to book a service'); return go(`/login?next=/business/${id}`); }
      if (u.role !== 'customer') return toast('Switch to a customer account to book services');
      openBookingModal(b, b.services.find((s) => String(s.id) === btn.dataset.book));
    };
  });
}

function openBookingModal(biz, service) {
  const tomorrow = new Date(Date.now() + 86400000);
  tomorrow.setHours(9, 0, 0, 0);
  const toLocalInput = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const local = toLocalInput(tomorrow);
  const min = toLocalInput(new Date());
  const max = toLocalInput(new Date(Date.now() + 365 * 86400000));
  modal(`
    <div class="modal-head">
      <div><h2 style="margin-bottom:2px">${esc(service.name)}</h2>
      <div class="muted small">${esc(biz.name)} · ${money(service.price)} · ${duration(service.duration_minutes)}</div></div>
      <button class="btn btn-ghost btn-sm" data-close>✕</button>
    </div>
    <form id="bookForm" style="margin-top:18px">
      <div class="field"><label>Date & time</label><input type="datetime-local" name="scheduled_at" value="${local}" min="${min}" max="${max}" required /></div>
      <div class="field"><label>Service address</label><input name="address" placeholder="Where should they come?" required /></div>
      <div class="field"><label>Notes for the pro (optional)</label><textarea name="notes" placeholder="Describe the job, access instructions…"></textarea></div>
      <button class="btn btn-accent btn-block" type="submit">Request booking · ${money(service.price)}</button>
    </form>`, (el, close) => {
    const form = el.querySelector('form');
    form.onsubmit = (e) => {
      e.preventDefault();
      submitting(form, async () => {
        const d = formData(form);
        await api('/bookings', { method: 'POST', body: { ...d, service_id: service.id, scheduled_at: new Date(d.scheduled_at).toISOString() } });
        close();
        toast('Booking requested! 🎉');
        go('/bookings');
      });
    };
  });
}

function pageLogin(params) {
  $app.innerHTML = `
    <div class="container"><div class="auth">
      <h1>Welcome back</h1>
      <form id="loginForm">
        <div class="field"><label>Email</label><input type="email" name="email" required autocomplete="email" /></div>
        <div class="field"><label>Password</label><input type="password" name="password" required autocomplete="current-password" /></div>
        <button class="btn btn-dark btn-block" type="submit">Log in</button>
      </form>
      <p class="small muted" style="text-align:center">No account? <a href="#/signup" style="font-weight:600;color:var(--text)">Sign up</a></p>
      <div class="demo">
        <b>Demo accounts</b> (password <code>password123</code>)<br/>
        Customer: <code>customer@demo.test</code><br/>
        Business: <code>business@demo.test</code>
      </div>
    </div></div>`;
  const form = document.getElementById('loginForm');
  form.onsubmit = (e) => {
    e.preventDefault();
    submitting(form, async () => {
      const { token, user } = await api('/auth/login', { method: 'POST', body: formData(form) });
      store.set(token, user);
      renderNav();
      toast(`Welcome back, ${user.name.split(' ')[0]}!`);
      go(params.get('next') || (user.role === 'business' ? '/dashboard' : '/'));
    });
  };
}

async function pageSignup(params) {
  const cats = await getCategories();
  let role = params.get('role') === 'business' ? 'business' : 'customer';

  const render = () => {
    $app.innerHTML = `
      <div class="container"><div class="auth">
        <h1>Create your account</h1>
        <div class="role-toggle">
          <button data-role="customer" class="${role === 'customer' ? 'active' : ''}">🙋 I need services</button>
          <button data-role="business" class="${role === 'business' ? 'active' : ''}">🧰 I'm a business</button>
        </div>
        <form id="signupForm">
          <div class="field"><label>${role === 'business' ? 'Your name' : 'Full name'}</label><input name="name" required autocomplete="name" /></div>
          <div class="field"><label>Email</label><input type="email" name="email" required autocomplete="email" /></div>
          <div class="row">
            <div class="field"><label>Password</label><input type="password" name="password" minlength="6" required autocomplete="new-password" /></div>
            <div class="field"><label>Phone</label><input name="phone" autocomplete="tel" /></div>
          </div>
          ${role === 'business' ? `
            <h3 style="margin-top:8px">Business details</h3>
            <div class="field"><label>Business name</label><input name="biz_name" required /></div>
            <div class="row">
              <div class="field"><label>Business type</label>
                <select name="category_id" required>
                  <option value="">Choose…</option>
                  ${cats.map((c) => `<option value="${c.id}">${c.icon} ${esc(c.name)}</option>`).join('')}
                </select>
              </div>
              <div class="field"><label>City</label><input name="city" required /></div>
            </div>
            <div class="row">
              <div class="field"><label>Hourly rate ($)</label><input type="number" min="0" step="0.01" name="hourly_rate" /></div>
              <div class="field"><label>Years of experience</label><input type="number" min="0" max="100" step="1" name="years_experience" /></div>
            </div>
            <div class="field"><label>Describe your business</label><textarea name="description" placeholder="What do you specialise in?"></textarea></div>
          ` : ''}
          <button class="btn btn-dark btn-block" type="submit">${role === 'business' ? 'Create business account' : 'Sign up'}</button>
        </form>
        <p class="small muted" style="text-align:center">Already have an account? <a href="#/login" style="font-weight:600;color:var(--text)">Log in</a></p>
      </div></div>`;

    $app.querySelectorAll('[data-role]').forEach((b) => (b.onclick = () => { role = b.dataset.role; render(); }));
    const form = document.getElementById('signupForm');
    form.onsubmit = (e) => {
      e.preventDefault();
      submitting(form, async () => {
        const d = formData(form);
        const body = { name: d.name, email: d.email, password: d.password, phone: d.phone, role };
        if (role === 'business') {
          body.business = {
            name: d.biz_name, category_id: d.category_id, city: d.city, description: d.description,
            hourly_rate: d.hourly_rate || null, years_experience: d.years_experience || null,
          };
        }
        const { token, user } = await api('/auth/register', { method: 'POST', body });
        store.set(token, user);
        categoriesCache = null;
        renderNav();
        toast('Account created!');
        go(role === 'business' ? '/dashboard?tab=services' : '/');
      });
    };
  };
  render();
}

async function pageBookings(params) {
  if (!requireRole('customer')) return;
  const bookings = await api('/my/bookings');
  const tab = params.get('tab') || 'upcoming';
  const isActive = (b) => b.status === 'pending' || b.status === 'accepted';
  const list = bookings.filter((b) => (tab === 'upcoming' ? isActive(b) : !isActive(b)));
  if (tab === 'upcoming') list.reverse(); // soonest first

  $app.innerHTML = `
    <div class="container">
      <h1>My bookings</h1>
      <div class="tabs">
        <a class="pill ${tab === 'upcoming' ? 'active' : ''}" href="#/bookings?tab=upcoming">Upcoming (${bookings.filter(isActive).length})</a>
        <a class="pill ${tab === 'past' ? 'active' : ''}" href="#/bookings?tab=past">Past (${bookings.filter((b) => !isActive(b)).length})</a>
      </div>
      ${list.length ? list.map((b) => `
        <div class="booking">
          <div class="left">
            <div class="ico">${b.icon}</div>
            <div>
              <a href="#/business/${b.business_id}" style="font-weight:700">${esc(b.business_name)}</a>
              <div>${esc(b.service_name)} · ${money(b.price)}</div>
              <div class="small muted">📅 ${fmtDate(b.scheduled_at)} · 📍 ${esc(b.address)}</div>
              ${b.business_phone && isActive(b) ? `<div class="small muted">📞 ${esc(b.business_phone)}</div>` : ''}
              <div style="margin-top:6px"><span class="status ${b.status}">${b.status === 'pending' ? 'Awaiting confirmation' : b.status}</span></div>
              ${b.rating ? `<div class="small" style="margin-top:6px"><span class="stars">${stars(b.rating)}</span> ${esc(b.review_comment)}</div>` : ''}
            </div>
          </div>
          <div class="actions">
            ${isActive(b) ? `<button class="btn btn-danger btn-sm" data-cancel="${b.id}">Cancel</button>` : ''}
            ${b.status === 'completed' && !b.rating ? `<button class="btn btn-accent btn-sm" data-review="${b.id}">Leave a review</button>` : ''}
            ${!isActive(b) ? `<a class="btn btn-sm" href="#/business/${b.business_id}">Book again</a>` : ''}
          </div>
        </div>`).join('') : `
        <div class="empty"><div class="big">🧾</div><p>No ${tab} bookings.</p><a class="btn btn-dark" href="#/search">Find a pro</a></div>`}
    </div>`;

  $app.querySelectorAll('[data-cancel]').forEach((btn) => (btn.onclick = async () => {
    if (!confirm('Cancel this booking?')) return;
    try {
      await api(`/bookings/${btn.dataset.cancel}/status`, { method: 'PATCH', body: { status: 'cancelled' } });
      toast('Booking cancelled');
      router();
    } catch (err) { toast(err.message); }
  }));
  $app.querySelectorAll('[data-review]').forEach((btn) => (btn.onclick = () => openReviewModal(btn.dataset.review)));
}

function openReviewModal(bookingId) {
  let rating = 5;
  modal(`
    <div class="modal-head"><h2>How did it go?</h2><button class="btn btn-ghost btn-sm" data-close>✕</button></div>
    <form id="reviewForm">
      <div class="star-input">${[1, 2, 3, 4, 5].map((n) => `<span data-n="${n}">★</span>`).join('')}</div>
      <div class="field"><label>Comment (optional)</label><textarea name="comment" placeholder="Tell others about your experience"></textarea></div>
      <button class="btn btn-accent btn-block" type="submit">Submit review</button>
    </form>`, (el, close) => {
    const starsEl = el.querySelectorAll('.star-input span');
    const paint = () => starsEl.forEach((s) => s.classList.toggle('on', Number(s.dataset.n) <= rating));
    starsEl.forEach((s) => (s.onclick = () => { rating = Number(s.dataset.n); paint(); }));
    paint();
    const form = el.querySelector('form');
    form.onsubmit = (e) => {
      e.preventDefault();
      submitting(form, async () => {
        await api(`/bookings/${bookingId}/review`, { method: 'POST', body: { rating, comment: form.comment.value } });
        close();
        toast('Thanks for your review!');
        router();
      });
    };
  });
}

async function pageDashboard(params) {
  if (!requireRole('business')) return;
  const tab = params.get('tab') || 'requests';
  const [biz, cats] = await Promise.all([api('/my/business'), getCategories()]);
  const cat = cats.find((c) => c.id === biz.category_id);
  const s = biz.stats;

  let body = '';
  if (tab === 'requests') {
    const bookings = await api('/my/business/bookings');
    body = bookings.length ? bookings.map((b) => `
      <div class="booking">
        <div class="left">
          <div class="ico">${cat?.icon || '🧰'}</div>
          <div>
            <div style="font-weight:700">${esc(b.service_name)} · ${money(b.price)}</div>
            <div>${esc(b.customer_name)} <span class="small muted">· ${esc(b.customer_email)}${b.customer_phone ? ` · ${esc(b.customer_phone)}` : ''}</span></div>
            <div class="small muted">📅 ${fmtDate(b.scheduled_at)} · 📍 ${esc(b.address)}</div>
            ${b.notes ? `<div class="small" style="margin-top:4px">📝 ${esc(b.notes)}</div>` : ''}
            <div style="margin-top:6px"><span class="status ${b.status}">${b.status}</span></div>
            ${b.rating ? `<div class="small" style="margin-top:6px"><span class="stars">${stars(b.rating)}</span> ${esc(b.review_comment)}</div>` : ''}
          </div>
        </div>
        <div class="actions">
          ${b.status === 'pending' ? `
            <button class="btn btn-accent btn-sm" data-status="accepted" data-id="${b.id}">Accept</button>
            <button class="btn btn-danger btn-sm" data-status="declined" data-id="${b.id}">Decline</button>` : ''}
          ${b.status === 'accepted' ? `
            <button class="btn btn-dark btn-sm" data-status="completed" data-id="${b.id}">Mark completed</button>
            <button class="btn btn-danger btn-sm" data-status="cancelled" data-id="${b.id}">Cancel</button>` : ''}
        </div>
      </div>`).join('') : `<div class="empty"><div class="big">📭</div><p>No booking requests yet. Make sure you’ve listed some services!</p></div>`;
  } else if (tab === 'services') {
    body = `
      <div style="display:flex;justify-content:flex-end;margin-bottom:12px"><button class="btn btn-dark" id="addService">+ Add service</button></div>
      ${biz.services.length ? biz.services.map((sv) => `
        <div class="service">
          <div>
            <div style="font-weight:700">${esc(sv.name)}</div>
            ${sv.description ? `<div class="small muted">${esc(sv.description)}</div>` : ''}
            <div class="small muted">⏱ ${duration(sv.duration_minutes)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="price">${money(sv.price)}</span>
            <button class="btn btn-sm" data-edit="${sv.id}">Edit</button>
            <button class="btn btn-danger btn-sm" data-del="${sv.id}">Delete</button>
          </div>
        </div>`).join('') : `<div class="empty"><div class="big">🧰</div><p>Add your first service so customers can book you.</p></div>`}`;
  } else {
    body = `
      <form id="profileForm" style="max-width:640px">
        <div class="field"><label>Business name</label><input name="name" value="${esc(biz.name)}" required /></div>
        <div class="row">
          <div class="field"><label>Business type</label>
            <select name="category_id">${cats.map((c) => `<option value="${c.id}" ${c.id === biz.category_id ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}</select>
          </div>
          <div class="field"><label>City</label><input name="city" value="${esc(biz.city)}" required /></div>
        </div>
        <div class="row">
          <div class="field"><label>Address</label><input name="address" value="${esc(biz.address)}" /></div>
          <div class="field"><label>Phone</label><input name="phone" value="${esc(biz.phone)}" /></div>
        </div>
        <div class="row">
          <div class="field"><label>Hourly rate ($)</label><input type="number" min="0" step="0.01" name="hourly_rate" value="${biz.hourly_rate ?? ''}" /></div>
          <div class="field"><label>Years of experience</label><input type="number" min="0" max="100" step="1" name="years_experience" value="${biz.years_experience ?? ''}" /></div>
        </div>
        <div class="field"><label>Description</label><textarea name="description">${esc(biz.description)}</textarea></div>
        <button class="btn btn-dark" type="submit">Save profile</button>
      </form>`;
  }

  $app.innerHTML = `
    <div class="container">
      <div class="section-head" style="flex-wrap:wrap">
        <div>
          <h1 style="margin-bottom:4px">${esc(biz.name)}</h1>
          <div class="muted">${cat?.icon || ''} ${esc(cat?.name || '')} · 📍 ${esc(biz.city)}</div>
        </div>
        <a class="btn" href="#/business/${biz.id}">View public page →</a>
      </div>
      <div class="stats">
        <div class="stat"><div class="v">${s.pending}</div><div class="l">New requests</div></div>
        <div class="stat"><div class="v">${s.upcoming}</div><div class="l">Upcoming jobs</div></div>
        <div class="stat"><div class="v">${s.completed}</div><div class="l">Completed jobs</div></div>
        <div class="stat"><div class="v">${money(s.earnings)}</div><div class="l">Earned</div></div>
        <div class="stat"><div class="v">${s.review_count ? `★ ${s.rating.toFixed(1)}` : '—'}</div><div class="l">${s.review_count} reviews</div></div>
      </div>
      <div class="tabs">
        <a class="pill ${tab === 'requests' ? 'active' : ''}" href="#/dashboard?tab=requests">Bookings</a>
        <a class="pill ${tab === 'services' ? 'active' : ''}" href="#/dashboard?tab=services">Services & prices</a>
        <a class="pill ${tab === 'profile' ? 'active' : ''}" href="#/dashboard?tab=profile">Business profile</a>
      </div>
      ${body}
    </div>`;

  $app.querySelectorAll('[data-status]').forEach((btn) => (btn.onclick = async () => {
    try {
      await api(`/bookings/${btn.dataset.id}/status`, { method: 'PATCH', body: { status: btn.dataset.status } });
      toast(`Booking ${btn.dataset.status}`);
      router();
    } catch (err) { toast(err.message); }
  }));
  document.getElementById('addService')?.addEventListener('click', () => openServiceModal());
  $app.querySelectorAll('[data-edit]').forEach((btn) => (btn.onclick = () => openServiceModal(biz.services.find((x) => String(x.id) === btn.dataset.edit))));
  $app.querySelectorAll('[data-del]').forEach((btn) => (btn.onclick = async () => {
    if (!confirm('Delete this service?')) return;
    try { await api(`/my/services/${btn.dataset.del}`, { method: 'DELETE' }); toast('Service deleted'); router(); } catch (err) { toast(err.message); }
  }));
  const pf = document.getElementById('profileForm');
  if (pf) pf.onsubmit = (e) => {
    e.preventDefault();
    submitting(pf, async () => {
      await api('/my/business', { method: 'PUT', body: formData(pf) });
      categoriesCache = null;
      toast('Profile saved');
      router();
    });
  };
}

function openServiceModal(sv) {
  modal(`
    <div class="modal-head"><h2>${sv ? 'Edit service' : 'New service'}</h2><button class="btn btn-ghost btn-sm" data-close>✕</button></div>
    <form>
      <div class="field"><label>Service name</label><input name="name" value="${esc(sv?.name)}" placeholder="e.g. Leak repair" required /></div>
      <div class="row">
        <div class="field"><label>Price ($)</label><input type="number" min="0" step="0.01" name="price" value="${sv?.price ?? ''}" required /></div>
        <div class="field"><label>Duration (minutes)</label><input type="number" min="5" step="5" name="duration_minutes" value="${sv?.duration_minutes ?? 60}" required /></div>
      </div>
      <div class="field"><label>Description</label><textarea name="description">${esc(sv?.description)}</textarea></div>
      <button class="btn btn-dark btn-block" type="submit">${sv ? 'Save changes' : 'Add service'}</button>
    </form>`, (el, close) => {
    const form = el.querySelector('form');
    form.onsubmit = (e) => {
      e.preventDefault();
      submitting(form, async () => {
        await api(sv ? `/my/services/${sv.id}` : '/my/services', { method: sv ? 'PUT' : 'POST', body: formData(form) });
        close();
        toast(sv ? 'Service updated' : 'Service added');
        router();
      });
    };
  });
}

function requireRole(role) {
  const u = store.user;
  if (!u) { go(`/login?next=${encodeURIComponent(location.hash.slice(1))}`); return false; }
  if (u.role !== role) { go(u.role === 'business' ? '/dashboard' : '/'); return false; }
  return true;
}

// ---------- router ----------

let routeSeq = 0;

async function router() {
  const seq = ++routeSeq;
  const raw = location.hash.slice(1) || '/';
  const [path, qs] = raw.split('?');
  const params = new URLSearchParams(qs || '');
  $modalRoot.innerHTML = '';
  window.scrollTo(0, 0);
  try {
    if (path === '/' ) await pageHome();
    else if (path === '/search') await pageSearch(params);
    else if (path.startsWith('/business/')) await pageBusiness(path.split('/')[2]);
    else if (path === '/login') pageLogin(params);
    else if (path === '/signup') await pageSignup(params);
    else if (path === '/bookings') await pageBookings(params);
    else if (path === '/dashboard') await pageDashboard(params);
    else $app.innerHTML = `<div class="container empty"><div class="big">🤷</div><p>Page not found.</p><a class="btn" href="#/">Go home</a></div>`;
  } catch (err) {
    if (seq !== routeSeq) return; // the user has already moved on to another page
    $app.innerHTML = `<div class="container empty"><div class="big">⚠️</div><p>${esc(err.message)}</p><a class="btn" href="#/">Go home</a></div>`;
  }
}

window.addEventListener('hashchange', router);
renderNav();
router();
