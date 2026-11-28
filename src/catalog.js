// Part metadata keyed by GLB node name. explosionVector is in the part's parent space (x right, y up, z toward camera).
export const VARIANTS = {
  '3.5kVA / 100Ah': { kva: '3.5 kVA', kw: 2.8, ah: '100Ah', kwh: 5.12, pv: '4000 W' },
  '5kVA / 200Ah':   { kva: '5 kVA',   kw: 4.0, ah: '200Ah', kwh: 10.24, pv: '6000 W' },
};
export const fmt = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => VARIANTS[v]?.[k] ?? '');
export const UNIT = { serial: 'VX-HYB-26-00417', batch: 'NG-LGS-2026-B11', hash: '7f3a9c1e5b2d48a0c6e1f9d3a7b5c2e8' };

export const LOADS = [
  { id: 'ac_fridge', label: '1.5HP AC + fridge', run: 1300, surge: 4200 },
  { id: 'pump', label: '1HP water pump', run: 750, surge: 2800 },
  { id: 'office', label: 'Laptops, lights, router, fans', run: 450, surge: 650 },
  { id: 'freezer', label: 'Freezer + TV + fans', run: 520, surge: 1400 },
];

export function loadCheck(id, v) {
  const L = LOADS.find(l => l.id === id), V = VARIANTS[v];
  const kw = L.run / 1000, okRun = kw <= V.kw * 0.85, okSurge = L.surge <= V.kw * 2000;
  const hrs = (V.kwh * 0.9 * 0.92) / kw;
  const verdict = okRun && okSurge ? 'Runs fine' : okRun ? 'Marginal: start-up surge is too high' : 'Overloaded';
  return `${L.label} on ${V.kva} / ${V.ah}\n${verdict}.\nRunning ${L.run} W, start-up surge about ${L.surge} W. Inverter continuous ${V.kw} kW.\nBattery backup about ${hrs.toFixed(1)} h with no solar input.\nEstimates for a typical fixed-speed load. Inverter-type compressors surge much less.`;
}

export const PARTS = {
  top_cover: {
    name: 'Top cover', category: 'Enclosure', service: 8, explosionVector: [0, 1, 0],
    specs: { Material: '1.2 mm powder-coated steel', Rating: 'IP20 indoor', Display: 'LCD with fault codes', Weight: '2.1 kg' },
    notes: 'Check the coating is even, vent slots are deburred and panel gaps are consistent. Hand-bent seams are a cost-cutting tell.',
    warn: 'IP20 only. Outdoor use needs a weatherproof enclosure.', stellarHash: 'a41c…e90f',
    ai: [
      { q: 'How do I judge casing quality?', a: 'Press the centre of the panel: it should not flex. Run a finger along the vent slots for burrs. Look at the coating on edges and screw holes; thin coating chips there first. Weight matters too: very light units usually use thinner steel.' },
      { q: 'Can I install it outdoors?', a: 'Not as built. IP20 means no protection against water. Use a ventilated, rain-proof enclosure in shade, or a sheltered wall indoors.' },
    ],
  },
  back_cover: {
    name: 'Back cover', category: 'Enclosure', service: 7, explosionVector: [0, 0, -1],
    specs: { Material: '1.2 mm galvanised steel', Mounting: 'Wall bracket, 4-point', 'Cable entry': 'Bottom knockouts + glands', Clearance: '20 cm sides, 30 cm top' },
    notes: 'Rear panel carries the wall mount and the thermal path to the wall. Confirm the bracket points are reinforced.',
    warn: 'Do not mount on a flammable surface or block the rear vents.', stellarHash: 'b72d…14a3',
    ai: [
      { q: 'What wall can hold this?', a: 'Block or concrete with proper anchors. Total installed weight with a battery rack is high, so avoid plain plasterboard. Mount on studs or masonry and keep it level for correct fan airflow.' },
      { q: 'What clearance do I need?', a: 'Leave about 20 cm on both sides and 30 cm above. In hot rooms, add more. Crowded installs run hotter and derate sooner.' },
    ],
  },
  cooling_block: {
    name: 'Cooling block', category: 'Thermal', service: 6, explosionVector: [1, 0, -0.5],
    specs: { Material: 'Extruded aluminium heatsink', Fins: 'Dense straight fin array', Contact: 'Thermal pad on MOSFET bank', 'Derating': 'Starts at about 60 C heatsink' },
    notes: 'Fin spacing sets how well it breathes. Dust-clogged fins are the most common reason for thermal shutdowns.',
    stellarHash: 'c03e…7b58',
    ai: [
      { q: 'Aluminium or copper heatsink?', a: 'Aluminium is normal and fine here: lighter and cheaper, and fin area matters more than material. Copper bases are better but rare. Be suspicious of a very light block with few fins.' },
      { q: 'Why does it need a fan too?', a: 'The heatsink moves heat out of the MOSFETs. The fans move that heat out of the case. At high load, passive cooling alone cannot keep up in Nigerian ambient temperatures.' },
    ],
  },
  fan_system: {
    name: 'Cooling fans', category: 'Thermal', service: 9, explosionVector: [-1, -0.3, -0.5],
    specs: { Fans: '2 x 120 mm, temperature controlled', Bearing: 'Ball bearing', Sensor: 'NTC on heatsink', Replacement: 'Plug-in header, no solder' },
    notes: 'Fans are the first wear item. A plug-in header makes replacement a five-minute job.',
    stellarHash: 'd8a5…02c1',
    ai: [
      { q: 'How long do the fans last?', a: 'Ball-bearing fans typically last far longer than sleeve types, but dust shortens that. Clean every few months and expect a replacement in a few years of heavy use.' },
      { q: 'Where is the thermal sensor?', a: 'On the heatsink near the MOSFETs. Fan speed ramps with that reading, so a loose sensor means late cooling and early shutdowns.' },
    ],
  },
  main_board: {
    name: 'Main inverter board', category: 'Power electronics', service: 5, explosionVector: [0, -0.2, 1],
    specs: { Output: 'Pure sine wave, {kva}', Topology: 'MOSFET H-bridge + toroidal transformer', 'PV input': 'MPPT, up to {pv}', Battery: '{ah} LiFePO4 compatible' },
    notes: 'Look for clean solder joints, conformal coating, thick busbars and branded capacitors.',
    warn: 'Mains-level voltages. Never open a unit that has been powered in the last 10 minutes.', stellarHash: 'e19b…93d6',
    ai: [
      { q: 'What fails first on this board?', a: 'Electrolytic capacitors and MOSFETs, almost always from heat. Look for bulging capacitor tops and brown marks on the board near the heatsink.' },
      { q: 'How do I verify copper vs aluminium windings?', a: 'Compare the transformer weight against the stated rating, since copper is much heavier. Aluminium shows a silver-grey colour when scratched, copper shows orange-red. A technician can also compare winding resistance.' },
      { q: 'Will this run a 1.5HP AC + fridge?', a: (v) => loadCheck('ac_fridge', v) },
    ],
  },
};

export const getPart = (id) => PARTS[id] || { name: id, category: 'Imported part', specs: {}, service: 0, stellarHash: '-', ai: [] };

export async function askInspector(id, q, v) {
  await new Promise(r => setTimeout(r, 450 + Math.random() * 500)); // swap for a real LLM call later
  const a = getPart(id).ai.find(x => x.q === q)?.a;
  return typeof a === 'function' ? a(v) : a || 'No guidance for that yet.';
}
PARTS.front_cover = PARTS.top_cover;