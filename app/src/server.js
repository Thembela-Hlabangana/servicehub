const path = require('path');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool, query, waitForDb, migrate } = require('./db');
const { seed } = require('./seed');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---------- helpers ----------

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Wrap async route handlers so thrown errors reach the error middleware.
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
// A positive database id, or null (Postgres INTEGER tops out at 2^31-1).
const intId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : null;
};
// Optional non-negative number within limits; throws a 400 on anything else.
function optNumber(v, label, { max, integer = false } = {}) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max || (integer && !Number.isInteger(n))) {
    throw new HttpError(400, `${label} must be ${integer ? 'a whole number' : 'a number'} from 0 to ${max.toLocaleString('en-US')}`);
  }
  return n;
}
const MAX_MONEY = 99999999; // NUMERIC(10,2)

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
}

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role, phone: u.phone };
}

function auth(requiredRole) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return next(new HttpError(401, 'Please log in'));
    try {
      req.user = jwt.verify(token, JWT_SECRET);
    } catch {
      return next(new HttpError(401, 'Session expired, please log in again'));
    }
    if (requiredRole && req.user.role !== requiredRole) {
      return next(new HttpError(403, `Only ${requiredRole} accounts can do that`));
    }
    next();
  };
}

async function businessForOwner(ownerId) {
  const { rows } = await query('SELECT * FROM businesses WHERE owner_id = $1', [ownerId]);
  if (!rows[0]) throw new HttpError(404, 'No business profile found for this account');
  return rows[0];
}

const BUSINESS_LIST_SQL = `
  SELECT b.id, b.name, b.city, b.description, b.hourly_rate::float AS hourly_rate,
         b.years_experience, c.name AS category, c.slug AS category_slug, c.icon,
         COALESCE(r.avg_rating, 0) AS rating, COALESCE(r.review_count, 0) AS review_count,
         s.min_price, COALESCE(s.service_count, 0) AS service_count
  FROM businesses b
  JOIN categories c ON c.id = b.category_id
  LEFT JOIN (SELECT business_id, ROUND(AVG(rating)::numeric, 1)::float AS avg_rating, COUNT(*)::int AS review_count
             FROM reviews GROUP BY business_id) r ON r.business_id = b.id
  LEFT JOIN (SELECT business_id, MIN(price)::float AS min_price, COUNT(*)::int AS service_count
             FROM services GROUP BY business_id) s ON s.business_id = b.id
`;

// ---------- auth ----------

app.post('/api/auth/register', h(async (req, res) => {
  const name = str(req.body.name, 100);
  const email = str(req.body.email, 200).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const role = req.body.role === 'business' ? 'business' : 'customer';
  const phone = str(req.body.phone, 40);

  if (!name) throw new HttpError(400, 'Name is required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'A valid email is required');
  if (password.length < 6) throw new HttpError(400, 'Password must be at least 6 characters');

  let biz;
  if (role === 'business') {
    const b = req.body.business || {};
    biz = {
      name: str(b.name, 120),
      category_id: intId(b.category_id),
      city: str(b.city, 100),
      description: str(b.description, 2000),
      address: str(b.address, 200),
      phone: str(b.phone, 40) || phone,
      hourly_rate: optNumber(b.hourly_rate, 'Hourly rate', { max: MAX_MONEY }),
      years_experience: optNumber(b.years_experience, 'Years of experience', { max: 100, integer: true }),
    };
    if (!biz.name) throw new HttpError(400, 'Business name is required');
    if (!biz.category_id) throw new HttpError(400, 'Choose a business type');
    if (!biz.city) throw new HttpError(400, 'City is required');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exists = await client.query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (exists.rows[0]) throw new HttpError(409, 'An account with that email already exists');

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await client.query(
      'INSERT INTO users (name, email, password_hash, role, phone) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [name, email, hash, role, phone || null]
    );
    const user = rows[0];

    if (biz) {
      const cat = await client.query('SELECT 1 FROM categories WHERE id = $1', [biz.category_id]);
      if (!cat.rows[0]) throw new HttpError(400, 'Unknown business type');
      await client.query(
        `INSERT INTO businesses (owner_id, name, category_id, city, description, address, phone, hourly_rate, years_experience)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [user.id, biz.name, biz.category_id, biz.city, biz.description, biz.address, biz.phone,
         biz.hourly_rate, biz.years_experience]
      );
    }
    await client.query('COMMIT');
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') throw new HttpError(409, 'An account with that email already exists');
    throw err;
  } finally {
    client.release();
  }
}));

app.post('/api/auth/login', h(async (req, res) => {
  const email = str(req.body.email, 200).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new HttpError(401, 'Incorrect email or password');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}));

app.get('/api/me', auth(), h(async (req, res) => {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (!rows[0]) throw new HttpError(401, 'Account no longer exists');
  res.json({ user: publicUser(rows[0]) });
}));

// ---------- public browsing ----------

app.get('/api/categories', h(async (req, res) => {
  const { rows } = await query(`
    SELECT c.id, c.slug, c.name, c.icon, COUNT(b.id)::int AS business_count
    FROM categories c LEFT JOIN businesses b ON b.category_id = c.id
    GROUP BY c.id ORDER BY c.name`);
  res.json(rows);
}));

app.get('/api/cities', h(async (req, res) => {
  const { rows } = await query('SELECT DISTINCT city FROM businesses ORDER BY city');
  res.json(rows.map((r) => r.city));
}));

app.get('/api/businesses', h(async (req, res) => {
  // Escape LIKE wildcards so a search for "50%" or "a_b" matches those characters literally.
  const likeSafe = (v) => (v ? v.replace(/[\\%_]/g, '\\$&') : null);
  const q = likeSafe(str(req.query.q, 100));
  const category = str(req.query.category, 60) || null;
  const city = likeSafe(str(req.query.city, 100));
  const sortMap = {
    rating: 'rating DESC, review_count DESC',
    price: 'min_price ASC NULLS LAST',
    reviews: 'review_count DESC',
    newest: 'b.created_at DESC',
  };
  const order = sortMap[req.query.sort] || sortMap.rating;

  const { rows } = await query(
    `${BUSINESS_LIST_SQL}
     WHERE ($1::text IS NULL
            OR b.name ILIKE '%' || $1 || '%'
            OR b.description ILIKE '%' || $1 || '%'
            OR c.name ILIKE '%' || $1 || '%'
            OR EXISTS (SELECT 1 FROM services sv WHERE sv.business_id = b.id AND sv.name ILIKE '%' || $1 || '%'))
       AND ($2::text IS NULL OR c.slug = $2)
       AND ($3::text IS NULL OR b.city ILIKE $3)
     ORDER BY ${order}, b.id
     LIMIT 100`,
    [q, category, city]
  );
  res.json(rows);
}));

app.get('/api/businesses/:id', h(async (req, res) => {
  const id = intId(req.params.id);
  if (!id) throw new HttpError(404, 'Business not found');
  const { rows } = await query(`${BUSINESS_LIST_SQL} WHERE b.id = $1`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Business not found');
  const extra = await query('SELECT address, phone FROM businesses WHERE id = $1', [id]);
  const services = await query(
    'SELECT id, name, description, price::float AS price, duration_minutes FROM services WHERE business_id = $1 ORDER BY price',
    [id]
  );
  const reviews = await query(
    `SELECT r.rating, r.comment, r.created_at, u.name AS customer_name, bk.service_name
     FROM reviews r JOIN users u ON u.id = r.customer_id JOIN bookings bk ON bk.id = r.booking_id
     WHERE r.business_id = $1 ORDER BY r.created_at DESC LIMIT 50`,
    [id]
  );
  res.json({ ...rows[0], ...extra.rows[0], services: services.rows, reviews: reviews.rows });
}));

// ---------- business owner ----------

app.get('/api/my/business', auth('business'), h(async (req, res) => {
  const biz = await businessForOwner(req.user.id);
  const services = await query(
    'SELECT id, name, description, price::float AS price, duration_minutes FROM services WHERE business_id = $1 ORDER BY price',
    [biz.id]
  );
  const stats = await query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE status = 'accepted')::int AS upcoming,
       COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
       COALESCE(SUM(price) FILTER (WHERE status = 'completed'), 0)::float AS earnings
     FROM bookings WHERE business_id = $1`,
    [biz.id]
  );
  const rating = await query(
    'SELECT ROUND(AVG(rating)::numeric,1)::float AS rating, COUNT(*)::int AS review_count FROM reviews WHERE business_id = $1',
    [biz.id]
  );
  res.json({
    ...biz,
    hourly_rate: biz.hourly_rate === null ? null : Number(biz.hourly_rate),
    services: services.rows,
    stats: { ...stats.rows[0], ...rating.rows[0] },
  });
}));

app.put('/api/my/business', auth('business'), h(async (req, res) => {
  const biz = await businessForOwner(req.user.id);
  const b = req.body;
  // Fields left out of the request keep their current value; sending '' clears an optional one.
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
  const name = str(b.name, 120) || biz.name;
  const city = str(b.city, 100) || biz.city;
  const categoryId = has('category_id') ? intId(b.category_id) : biz.category_id;
  const cat = await query('SELECT 1 FROM categories WHERE id = $1', [categoryId]);
  if (!cat.rows[0]) throw new HttpError(400, 'Unknown business type');
  const hourlyRate = has('hourly_rate') ? optNumber(b.hourly_rate, 'Hourly rate', { max: MAX_MONEY }) : biz.hourly_rate;
  const years = has('years_experience')
    ? optNumber(b.years_experience, 'Years of experience', { max: 100, integer: true })
    : biz.years_experience;
  await query(
    `UPDATE businesses SET name=$1, category_id=$2, city=$3, description=$4, address=$5, phone=$6,
       hourly_rate=$7, years_experience=$8 WHERE id=$9`,
    [name, categoryId, city,
     has('description') ? str(b.description, 2000) : biz.description,
     has('address') ? str(b.address, 200) : biz.address,
     has('phone') ? str(b.phone, 40) : biz.phone,
     hourlyRate, years, biz.id]
  );
  res.json({ ok: true });
}));

function readService(body) {
  const name = str(body.name, 120);
  const price = num(body.price);
  const duration = Math.round(num(body.duration_minutes) ?? 60);
  if (!name) throw new HttpError(400, 'Service name is required');
  if (price === null || price < 0 || price > MAX_MONEY) throw new HttpError(400, 'Enter a valid price');
  if (!(duration > 0 && duration <= 7 * 24 * 60)) throw new HttpError(400, 'Duration must be between 1 minute and 7 days');
  return { name, price, duration, description: str(body.description, 1000) };
}

app.post('/api/my/services', auth('business'), h(async (req, res) => {
  const biz = await businessForOwner(req.user.id);
  const s = readService(req.body);
  const { rows } = await query(
    `INSERT INTO services (business_id, name, description, price, duration_minutes)
     VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [biz.id, s.name, s.description, s.price, s.duration]
  );
  res.status(201).json({ id: rows[0].id });
}));

app.put('/api/my/services/:id', auth('business'), h(async (req, res) => {
  const biz = await businessForOwner(req.user.id);
  const s = readService(req.body);
  const { rowCount } = await query(
    `UPDATE services SET name=$1, description=$2, price=$3, duration_minutes=$4 WHERE id=$5 AND business_id=$6`,
    [s.name, s.description, s.price, s.duration, intId(req.params.id), biz.id]
  );
  if (!rowCount) throw new HttpError(404, 'Service not found');
  res.json({ ok: true });
}));

app.delete('/api/my/services/:id', auth('business'), h(async (req, res) => {
  const biz = await businessForOwner(req.user.id);
  const { rowCount } = await query('DELETE FROM services WHERE id=$1 AND business_id=$2', [intId(req.params.id), biz.id]);
  if (!rowCount) throw new HttpError(404, 'Service not found');
  res.json({ ok: true });
}));

app.get('/api/my/business/bookings', auth('business'), h(async (req, res) => {
  const biz = await businessForOwner(req.user.id);
  const { rows } = await query(
    `SELECT bk.id, bk.service_name, bk.price::float AS price, bk.scheduled_at, bk.address, bk.notes,
            bk.status, bk.created_at, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
            r.rating, r.comment AS review_comment
     FROM bookings bk JOIN users u ON u.id = bk.customer_id
     LEFT JOIN reviews r ON r.booking_id = bk.id
     WHERE bk.business_id = $1
     ORDER BY CASE bk.status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, bk.scheduled_at`,
    [biz.id]
  );
  res.json(rows);
}));

// ---------- customer bookings ----------

app.post('/api/bookings', auth('customer'), h(async (req, res) => {
  const serviceId = intId(req.body.service_id);
  const scheduled = new Date(req.body.scheduled_at);
  const address = str(req.body.address, 200);
  const notes = str(req.body.notes, 1000);

  const { rows } = await query(
    'SELECT id, business_id, name, price FROM services WHERE id = $1',
    [serviceId]
  );
  const service = rows[0];
  if (!service) throw new HttpError(404, 'Service not found');
  if (Number.isNaN(scheduled.getTime())) throw new HttpError(400, 'Choose a date and time');
  if (scheduled.getTime() < Date.now()) throw new HttpError(400, 'Choose a time in the future');
  if (scheduled.getTime() > Date.now() + 366 * 86400000) throw new HttpError(400, 'Bookings can be made up to a year ahead');
  if (!address) throw new HttpError(400, 'Service address is required');

  const result = await query(
    `INSERT INTO bookings (customer_id, business_id, service_id, service_name, price, scheduled_at, address, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [req.user.id, service.business_id, service.id, service.name, service.price, scheduled.toISOString(), address, notes]
  );
  res.status(201).json({ id: result.rows[0].id });
}));

app.get('/api/my/bookings', auth('customer'), h(async (req, res) => {
  const { rows } = await query(
    `SELECT bk.id, bk.service_name, bk.price::float AS price, bk.scheduled_at, bk.address, bk.notes,
            bk.status, bk.created_at, b.id AS business_id, b.name AS business_name, b.phone AS business_phone,
            c.icon, c.name AS category, r.rating, r.comment AS review_comment
     FROM bookings bk
     JOIN businesses b ON b.id = bk.business_id
     JOIN categories c ON c.id = b.category_id
     LEFT JOIN reviews r ON r.booking_id = bk.id
     WHERE bk.customer_id = $1
     ORDER BY bk.scheduled_at DESC`,
    [req.user.id]
  );
  res.json(rows);
}));

// Allowed status changes, by who is making them.
const TRANSITIONS = {
  business: { pending: ['accepted', 'declined'], accepted: ['completed', 'cancelled'] },
  customer: { pending: ['cancelled'], accepted: ['cancelled'] },
};

app.patch('/api/bookings/:id/status', auth(), h(async (req, res) => {
  const id = intId(req.params.id);
  const next = str(req.body.status, 20);
  const { rows } = await query(
    `SELECT bk.*, b.owner_id FROM bookings bk JOIN businesses b ON b.id = bk.business_id WHERE bk.id = $1`,
    [id]
  );
  const booking = rows[0];
  const isOwner = booking && req.user.role === 'business' && booking.owner_id === req.user.id;
  const isCustomer = booking && req.user.role === 'customer' && booking.customer_id === req.user.id;
  if (!isOwner && !isCustomer) throw new HttpError(404, 'Booking not found');

  const allowed = (TRANSITIONS[req.user.role][booking.status] || []);
  if (!allowed.includes(next)) {
    throw new HttpError(400, `Can't change a ${booking.status} booking to ${next || 'that status'}`);
  }
  // Only move from the status we checked, so two simultaneous changes can't skip a step.
  const { rowCount } = await query('UPDATE bookings SET status = $1 WHERE id = $2 AND status = $3', [next, id, booking.status]);
  if (!rowCount) throw new HttpError(409, 'This booking was just changed by someone else. Refresh and try again.');
  res.json({ ok: true, status: next });
}));

app.post('/api/bookings/:id/review', auth('customer'), h(async (req, res) => {
  const id = intId(req.params.id);
  const rating = Math.round(num(req.body.rating) || 0);
  if (rating < 1 || rating > 5) throw new HttpError(400, 'Rating must be 1 to 5 stars');
  const { rows } = await query('SELECT * FROM bookings WHERE id = $1 AND customer_id = $2', [id, req.user.id]);
  const booking = rows[0];
  if (!booking) throw new HttpError(404, 'Booking not found');
  if (booking.status !== 'completed') throw new HttpError(400, 'You can review a job once it is completed');
  try {
    await query(
      'INSERT INTO reviews (booking_id, business_id, customer_id, rating, comment) VALUES ($1,$2,$3,$4,$5)',
      [id, booking.business_id, req.user.id, rating, str(req.body.comment, 1000)]
    );
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'You already reviewed this booking');
    throw err;
  }
  res.status(201).json({ ok: true });
}));

// ---------- fallthrough ----------

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// SPA: any other route serves the app shell.
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.use((err, req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
  if (err.expose && err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

(async () => {
  await waitForDb();
  await migrate();
  await seed();
  app.listen(PORT, () => console.log(`ServiceHub listening on http://localhost:${PORT}`));
})().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
