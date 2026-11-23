const bcrypt = require('bcryptjs');
const { pool } = require('./db');

const CATEGORIES = [
  ['plumbing', 'Plumbing', '🚰'],
  ['electrician', 'Electrician', '⚡'],
  ['roofing', 'Roofing', '🏠'],
  ['hvac', 'Heating & Cooling', '❄️'],
  ['pool', 'Pool Service', '🏊'],
  ['cleaning', 'Cleaning', '🧽'],
  ['landscaping', 'Landscaping', '🌵'],
  ['painting', 'Painting', '🎨'],
  ['carpentry', 'Carpentry', '🪚'],
  ['pest-control', 'Pest Control', '🦂'],
  ['locksmith', 'Locksmith', '🔑'],
  ['moving', 'Moving', '📦'],
  ['appliance-repair', 'Appliance Repair', '🔧'],
];

// Demo businesses across the Phoenix metro ("the Valley"). Prices are rough 2026 Phoenix-area
// ranges from public cost guides (Angi, Thumbtack, contractor price lists) — sample data only.
// [owner name, business name, category slug, city, street, description, hourly, years, services[[name, price, minutes, desc]]]
const BUSINESSES = [
  ['Mike Rivera', 'Rivera Plumbing Co.', 'plumbing', 'Phoenix', '4120 N 7th St',
    'Family-run plumbers handling leaks, clogs, water heaters and hard-water damage across the Valley. Same-day callouts.', 125, 14,
    [['Leak detection & repair', 225, 90, 'Find and fix leaking pipes, taps or fittings, including slab leak detection.'],
     ['Drain clearing', 175, 60, 'Kitchen, bathroom or main line drains cleared.'],
     ['Water heater replacement (50-gal tank)', 1450, 240, 'Haul away the old unit, supply and install a new tank. Permit included.']]],
  ['Sasha Kim', 'Desert Flow Plumbing', 'plumbing', 'Mesa', '1850 W Main St',
    'Licensed plumbers for repairs, remodels, tankless heaters and water softeners.', 115, 8,
    [['Toilet repair or replace', 275, 90, ''], ['Faucet installation', 195, 60, ''],
     ['Tankless water heater install', 2800, 360, 'Gas or electric tankless unit supplied and fitted.'],
     ['Emergency callout', 299, 60, 'Available 24/7. Repair work quoted on site.']]],
  ['Dev Patel', 'BrightSpark Electrical', 'electrician', 'Scottsdale', '7014 E Camelback Rd',
    'ROC-licensed electricians for homes and small businesses. Inspections, rewiring, lighting and panel upgrades.', 130, 11,
    [['Electrical safety inspection', 225, 90, 'Full home inspection with written report.'],
     ['Light fixture or ceiling fan install', 175, 60, 'Per fixture, using existing wiring.'],
     ['200-amp panel upgrade', 3200, 480, 'New breaker panel, permit and city inspection included.']]],
  ['Lena Okafor', 'Volt Masters', 'electrician', 'Chandler', '2990 W Chandler Blvd',
    'Fast, tidy electrical work. EV charger installs are our specialty.', 120, 6,
    [['Level 2 EV charger install', 1650, 300, 'Dedicated 240V circuit, wiring and permit. Charger unit not included.'],
     ['New outlet install', 165, 60, ''], ['Whole-home surge protector', 395, 90, 'Protects AC units and appliances from monsoon surges.']]],
  ['Tom Becker', 'Summit Roofing', 'roofing', 'Phoenix', '2240 E Indian School Rd',
    'Tile, foam and shingle roofs repaired and recoated, with a 10-year workmanship guarantee.', 95, 20,
    [['Roof inspection', 150, 60, 'Drone and on-roof inspection with photos.'],
     ['Tile roof leak repair', 650, 240, 'Lift tiles, replace damaged underlayment, reset tiles.'],
     ['Foam roof recoat (up to 1,000 sq ft)', 2200, 480, 'Clean and apply a fresh elastomeric coating to flat foam roofs.']]],
  ['Ana Silva', 'TopShield Roofers', 'roofing', 'Glendale', '5830 W Glendale Ave',
    'Tile, foam and metal roofing. Free quotes on full replacements.', 90, 12,
    [['Tile underlayment replacement (per 100 sq ft)', 900, 300, ''], ['Skylight sealing', 350, 120, ''],
     ['Monsoon storm damage check', 125, 60, 'Post-storm inspection with photos for insurance.']]],
  ['Jordan Lee', 'CoolBreeze AC & Heating', 'hvac', 'Tempe', '1315 E University Dr',
    'AC repair, tune-ups and replacements — we keep the Valley cool all summer.', 135, 9,
    [['AC tune-up', 149, 90, 'Clean coils, check refrigerant, test capacitor and system.'],
     ['AC repair diagnostic', 119, 60, 'Waived if you go ahead with the repair.'],
     ['Capacitor replacement', 295, 60, 'The most common summer AC failure.'],
     ['AC system replacement (3-ton)', 9800, 600, 'New condenser and air handler, installed and permitted.']]],
  ['Marcus Bell', 'Valley Air Pros', 'hvac', 'Phoenix', '3602 W Thomas Rd',
    '24/7 emergency AC service across Phoenix. Heat pumps, ductwork and indoor air quality.', 125, 16,
    [['Emergency AC repair visit', 189, 60, 'Same-day, nights and weekends.'],
     ['Air duct cleaning', 450, 240, 'Whole-home duct cleaning and sanitizing.'],
     ['Heat pump tune-up', 159, 90, '']]],
  ['Kayla Morris', 'Blue Oasis Pool Service', 'pool', 'Scottsdale', '8711 E Shea Blvd',
    'Weekly pool cleaning, chemical balancing and equipment repair.', 75, 10,
    [['Weekly pool service (per month)', 165, 45, 'Skim, brush, vacuum and balance chemicals, once a week.'],
     ['Green-to-clean recovery', 395, 240, 'Algae treatment and full clean to bring a green pool back.'],
     ['Pool pump repair', 350, 120, 'Diagnose and repair pump or motor; parts quoted separately.']]],
  ['Priya Nair', 'Sparkle Home Cleaning', 'cleaning', 'Scottsdale', '4400 N Scottsdale Rd',
    'Eco-friendly cleaning for homes and apartments. Fully insured staff.', 55, 5,
    [['Standard clean (2 bed)', 160, 150, ''], ['Deep clean', 325, 300, 'Inside cabinets, ovens, baseboards and more.'],
     ['Move-out clean', 395, 360, '']]],
  ['Carlos Mendes', 'Sonoran Landscaping', 'landscaping', 'Gilbert', '1525 N Higley Rd',
    'Desert landscaping, drip irrigation and tree care built for the Arizona climate.', 65, 15,
    [['Desert yard maintenance', 95, 90, 'Weed control, gravel raking, shrub shaping.'],
     ['Drip irrigation repair', 175, 120, 'Find and fix leaks, replace emitters and timers.'],
     ['Palm tree trimming (per tree)', 125, 60, '']]],
  ['Grace Turner', 'Fresh Coat Painters', 'painting', 'Phoenix', '1930 W Bethany Home Rd',
    'Interior and exterior painting with UV-resistant paints made for the desert sun.', 70, 10,
    [['Room repaint', 550, 360, 'Walls and ceiling, one standard room.'],
     ['Exterior stucco painting (single-story home)', 4500, 1440, 'Pressure wash, crack repair, two coats.']]],
  ['Ben Harper', 'Oak & Iron Carpentry', 'carpentry', 'Mesa', '640 E University Dr',
    'Custom shelving, doors, pergolas and general carpentry.', 85, 18,
    [['Door hanging', 225, 120, ''], ['Custom shelving', 650, 300, ''], ['Pergola or patio cover repair', 850, 360, '']]],
  ['Nadia Hassan', 'BugOff Pest Control', 'pest-control', 'Glendale', '7120 N 59th Ave',
    'Scorpion, termite and general pest control that is safe for kids and pets.', 90, 7,
    [['General pest treatment', 199, 60, 'Ants, roaches, spiders. Inside and out.'],
     ['Scorpion treatment', 175, 60, 'Targeted bark scorpion treatment and sealing advice.'],
     ['Termite inspection', 125, 60, ''], ['Rodent control', 275, 90, '']]],
  ['Sam Clarke', 'KeyPro Locksmiths', 'locksmith', 'Tempe', '920 S Mill Ave',
    '24/7 lockouts, rekeys and smart lock installs.', 95, 9,
    [['Lockout service', 125, 30, ''], ['Lock rekey', 150, 45, 'Per lock.'], ['Smart lock install', 225, 60, '']]],
  ['Eli Novak', 'EasyMove Movers', 'moving', 'Phoenix', '2810 S 24th St',
    'Local moves across the Valley with careful, fast crews and a truck. Early-morning starts in summer.', 150, 6,
    [['2 movers + truck (2-hr minimum)', 300, 120, 'Additional hours billed at $150/hr.'], ['Packing service', 250, 180, '']]],
  ['Rita Gomez', 'FixIt Appliance Repair', 'appliance-repair', 'Chandler', '3100 S Gilbert Rd',
    'Washers, dryers, fridges and ovens repaired by factory-trained techs.', 110, 13,
    [['Diagnostic visit', 95, 45, 'Waived if you go ahead with the repair.'], ['Washer repair', 245, 90, ''], ['Fridge repair', 295, 120, '']]],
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
        `INSERT INTO users (name, email, password_hash, role, phone) VALUES ($1,$2,$3,'customer','602-555-0100') RETURNING id`,
        [name, email, hash]
      );
      customers.push(rows[0].id);
    }

    let i = 0;
    for (const [owner, bizName, slug, city, street, desc, rate, years, services] of BUSINESSES) {
      i++;
      const email = i === 1 ? 'business@demo.test' : `owner${i}@demo.test`;
      const { rows: [u] } = await client.query(
        `INSERT INTO users (name, email, password_hash, role, phone) VALUES ($1,$2,$3,'business',$4) RETURNING id`,
        [owner, email, hash, `602-555-01${String(i).padStart(2, '0')}`]
      );
      const { rows: [b] } = await client.query(
        `INSERT INTO businesses (owner_id, name, category_id, city, description, address, phone, hourly_rate, years_experience)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [u.id, bizName, cats[slug], city, desc, `${street}, ${city}, AZ`, `602-555-01${String(i).padStart(2, '0')}`, rate, years]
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
           VALUES ($1,$2,$3,$4,$5, now() - ($6 || ' days')::interval, '1420 E Osborn Rd, Phoenix, AZ', 'completed', now() - ($6 || ' days')::interval)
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
       VALUES ($1,$2,$3,$4,$5, now() + interval '3 days', '42 N Central Ave, Phoenix, AZ', 'Kitchen sink is dripping constantly and the water heater is making popping noises.')`,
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
