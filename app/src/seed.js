const bcrypt = require('bcryptjs');
const { pool } = require('./db');

const CATEGORIES = [
  ['plumbing', 'Plumbing', '🚰'],
  ['electrician', 'Electrician', '⚡'],
  ['roofing', 'Roofing', '🏠'],
  ['hvac', 'Heating & Cooling', '❄️'],
  ['cleaning', 'Cleaning', '🧽'],
  ['landscaping', 'Landscaping', '🌿'],
  ['painting', 'Painting', '🎨'],
  ['carpentry', 'Carpentry', '🪚'],
  ['pest-control', 'Pest Control', '🐜'],
  ['locksmith', 'Locksmith', '🔑'],
  ['moving', 'Moving', '📦'],
  ['appliance-repair', 'Appliance Repair', '🔧'],
];

// [owner name, business name, category slug, city, description, hourly, years, services[[name, price, minutes, desc]]]
const BUSINESSES = [
  ['Mike Rivera', 'Rivera Plumbing Co.', 'plumbing', 'Springfield',
    'Family-run plumbers handling leaks, clogs, water heaters and full re-pipes. Same-day callouts available.', 85, 14,
    [['Leak inspection & repair', 120, 60, 'Find and fix leaking pipes, taps or fittings.'],
     ['Drain unclogging', 95, 45, 'Kitchen, bathroom or main line drains cleared.'],
     ['Water heater install', 650, 240, 'Remove old unit and install a new tank or tankless heater.']]],
  ['Sasha Kim', 'FlowRight Plumbing', 'plumbing', 'Riverton',
    'Licensed plumbers specialising in bathroom and kitchen renovations.', 90, 8,
    [['Toilet repair or replace', 140, 90, ''], ['Faucet installation', 110, 60, ''], ['Emergency callout', 180, 60, 'Available 24/7.']]],
  ['Dev Patel', 'BrightSpark Electrical', 'electrician', 'Springfield',
    'Certified electricians for homes and small businesses. Safety inspections, rewiring, lighting.', 95, 11,
    [['Electrical safety inspection', 150, 90, 'Full home inspection with written report.'],
     ['Light fixture installation', 85, 45, 'Per fixture, including ceiling fans.'],
     ['Panel upgrade', 1200, 360, 'Upgrade to a modern breaker panel.']]],
  ['Lena Okafor', 'Volt Masters', 'electrician', 'Oakville',
    'Fast, tidy electrical work. EV charger installs are our specialty.', 100, 6,
    [['EV charger installation', 800, 240, 'Level 2 home charger supplied and fitted.'], ['Outlet installation', 75, 30, '']]],
  ['Tom Becker', 'Summit Roofing', 'roofing', 'Springfield',
    'Roof repairs, replacements and gutter work with a 10-year workmanship guarantee.', 110, 20,
    [['Roof inspection', 99, 60, 'Drone and on-roof inspection with photos.'],
     ['Leak repair', 350, 180, ''], ['Gutter cleaning', 160, 120, 'Clean and flush all gutters and downpipes.']]],
  ['Ana Silva', 'TopShield Roofers', 'roofing', 'Riverton',
    'Shingle, tile and metal roofing. Free quotes on full replacements.', 105, 12,
    [['Shingle replacement', 450, 240, 'Up to 100 sq ft.'], ['Skylight sealing', 220, 120, '']]],
  ['Jordan Lee', 'CoolBreeze HVAC', 'hvac', 'Oakville',
    'Air-conditioning and heating install, service and repair.', 95, 9,
    [['AC tune-up', 129, 90, 'Clean coils, check refrigerant, test system.'], ['Furnace repair', 250, 120, '']]],
  ['Priya Nair', 'Sparkle Home Cleaning', 'cleaning', 'Springfield',
    'Eco-friendly cleaning for homes and apartments. Fully insured staff.', 45, 5,
    [['Standard clean (2 bed)', 120, 150, ''], ['Deep clean', 240, 300, 'Inside cabinets, ovens, baseboards and more.'],
     ['Move-out clean', 300, 360, '']]],
  ['Carlos Mendes', 'GreenLeaf Landscaping', 'landscaping', 'Riverton',
    'Lawn care, garden design and tree trimming.', 60, 15,
    [['Lawn mowing', 55, 60, 'Up to quarter acre.'], ['Hedge trimming', 90, 120, ''], ['Garden makeover consult', 75, 60, '']]],
  ['Grace Turner', 'Fresh Coat Painters', 'painting', 'Oakville',
    'Interior and exterior painting with premium paints and clean-up included.', 65, 10,
    [['Room repaint', 380, 360, 'Walls and ceiling, one standard room.'], ['Exterior trim painting', 600, 480, '']]],
  ['Ben Harper', 'Oak & Iron Carpentry', 'carpentry', 'Springfield',
    'Custom shelving, decks, doors and general carpentry.', 75, 18,
    [['Door hanging', 150, 120, ''], ['Custom shelving', 420, 300, ''], ['Deck repair', 500, 360, '']]],
  ['Nadia Hassan', 'BugOff Pest Control', 'pest-control', 'Riverton',
    'Safe, family- and pet-friendly pest treatments.', 70, 7,
    [['General pest treatment', 140, 60, 'Ants, roaches, spiders.'], ['Rodent control', 220, 90, '']]],
  ['Sam Clarke', 'KeyPro Locksmiths', 'locksmith', 'Oakville',
    '24/7 lockouts, lock changes and smart lock installs.', 80, 9,
    [['Lockout service', 95, 30, ''], ['Lock change', 120, 45, 'Per lock, hardware included.'], ['Smart lock install', 160, 60, '']]],
  ['Eli Novak', 'EasyMove Movers', 'moving', 'Springfield',
    'Local moves with careful, fast crews and a truck.', 120, 6,
    [['2 movers + truck (per 2 hrs)', 240, 120, ''], ['Packing service', 180, 180, '']]],
  ['Rita Gomez', 'FixIt Appliance Repair', 'appliance-repair', 'Riverton',
    'Washers, dryers, fridges and ovens repaired by factory-trained techs.', 85, 13,
    [['Diagnostic visit', 79, 45, 'Waived if you go ahead with the repair.'], ['Washer repair', 180, 90, ''], ['Fridge repair', 220, 120, '']]],
];

const REVIEW_TEXT = [
  [5, 'Showed up on time and did a fantastic job. Highly recommend!'],
  [5, 'Professional, friendly and fairly priced.'],
  [4, 'Great work, arrived a little late but kept me updated.'],
  [5, 'Fixed the problem fast and explained everything.'],
  [4, 'Solid job, would book again.'],
  [3, 'Job got done, but communication could be better.'],
];

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [slug, name, icon] of CATEGORIES) {
      await client.query(
        `INSERT INTO categories (slug, name, icon) VALUES ($1,$2,$3)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon`,
        [slug, name, icon]
      );
    }

    const { rows: userCount } = await client.query('SELECT COUNT(*)::int AS n FROM users');
    if (userCount[0].n > 0 || process.env.SEED_DEMO === 'false') {
      await client.query('COMMIT');
      return;
    }

    console.log('Seeding demo data...');
    const hash = await bcrypt.hash('password123', 10);
    const cats = Object.fromEntries(
      (await client.query('SELECT id, slug FROM categories')).rows.map((r) => [r.slug, r.id])
    );

    const customers = [];
    for (const [name, email] of [
      ['Demo Customer', 'customer@demo.test'],
      ['Alex Morgan', 'alex@demo.test'],
      ['Jamie Fox', 'jamie@demo.test'],
    ]) {
      const { rows } = await client.query(
        `INSERT INTO users (name, email, password_hash, role, phone) VALUES ($1,$2,$3,'customer','555-0100') RETURNING id`,
        [name, email, hash]
      );
      customers.push(rows[0].id);
    }

    let i = 0;
    for (const [owner, bizName, slug, city, desc, rate, years, services] of BUSINESSES) {
      i++;
      const email = i === 1 ? 'business@demo.test' : `owner${i}@demo.test`;
      const { rows: [u] } = await client.query(
        `INSERT INTO users (name, email, password_hash, role, phone) VALUES ($1,$2,$3,'business',$4) RETURNING id`,
        [owner, email, hash, `555-01${String(i).padStart(2, '0')}`]
      );
      const { rows: [b] } = await client.query(
        `INSERT INTO businesses (owner_id, name, category_id, city, description, address, phone, hourly_rate, years_experience)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [u.id, bizName, cats[slug], city, desc, `${100 + i * 7} Main St, ${city}`, `555-01${String(i).padStart(2, '0')}`, rate, years]
      );
      const serviceIds = [];
      for (const [sName, price, mins, sDesc] of services) {
        const { rows: [s] } = await client.query(
          `INSERT INTO services (business_id, name, description, price, duration_minutes) VALUES ($1,$2,$3,$4,$5) RETURNING id, name, price`,
          [b.id, sName, sDesc, price, mins]
        );
        serviceIds.push(s);
      }

      // A few past completed jobs with reviews so ratings aren't empty.
      const reviewCount = 1 + (i % 4);
      for (let r = 0; r < reviewCount; r++) {
        const s = serviceIds[r % serviceIds.length];
        const cust = customers[(i + r) % customers.length];
        const [rating, comment] = REVIEW_TEXT[(i * 3 + r) % REVIEW_TEXT.length];
        const daysAgo = 5 + r * 9 + i;
        const { rows: [bk] } = await client.query(
          `INSERT INTO bookings (customer_id, business_id, service_id, service_name, price, scheduled_at, address, status, created_at)
           VALUES ($1,$2,$3,$4,$5, now() - ($6 || ' days')::interval, '12 Elm Rd', 'completed', now() - ($6 || ' days')::interval)
           RETURNING id`,
          [cust, b.id, s.id, s.name, s.price, String(daysAgo)]
        );
        await client.query(
          `INSERT INTO reviews (booking_id, business_id, customer_id, rating, comment, created_at)
           VALUES ($1,$2,$3,$4,$5, now() - ($6 || ' days')::interval)`,
          [bk.id, b.id, cust, rating, comment, String(daysAgo - 1)]
        );
      }
    }

    // One pending request for the demo business so its dashboard has something to act on.
    const { rows: [first] } = await client.query(
      `SELECT s.id, s.name, s.price, s.business_id FROM services s
       JOIN businesses b ON b.id = s.business_id JOIN users u ON u.id = b.owner_id
       WHERE u.email = 'business@demo.test' ORDER BY s.id LIMIT 1`
    );
    await client.query(
      `INSERT INTO bookings (customer_id, business_id, service_id, service_name, price, scheduled_at, address, notes)
       VALUES ($1,$2,$3,$4,$5, now() + interval '3 days', '42 Demo Ave, Springfield', 'Kitchen sink is dripping constantly.')`,
      [customers[0], first.business_id, first.id, first.name, first.price]
    );

    await client.query('COMMIT');
    console.log('Demo data ready.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { seed };
