/**
 * Validated JavaScript mirror of backend/calculations.py.
 * Used when no external FastAPI backend is configured or as an offline fallback.
 */

export const CONVERSIONS = {
  Mass: {
    "mg → g": { source_unit: "mg", target_unit: "g", factor: 0.001 },
    "g → mg": { source_unit: "g", target_unit: "mg", factor: 1000 },
    "g → kg": { source_unit: "g", target_unit: "kg", factor: 0.001 },
    "kg → g": { source_unit: "kg", target_unit: "g", factor: 1000 },
  },
  Volume: {
    "µL → mL": { source_unit: "µL", target_unit: "mL", factor: 0.001 },
    "mL → µL": { source_unit: "mL", target_unit: "µL", factor: 1000 },
    "mL → L": { source_unit: "mL", target_unit: "L", factor: 0.001 },
    "L → mL": { source_unit: "L", target_unit: "mL", factor: 1000 },
  },
  Length: {
    "mm → cm": { source_unit: "mm", target_unit: "cm", factor: 0.1 },
    "cm → mm": { source_unit: "cm", target_unit: "mm", factor: 10 },
    "cm → m": { source_unit: "cm", target_unit: "m", factor: 0.01 },
    "m → cm": { source_unit: "m", target_unit: "cm", factor: 100 },
  },
  Amount: {
    "µmol → mmol": { source_unit: "µmol", target_unit: "mmol", factor: 0.001 },
    "mmol → µmol": { source_unit: "mmol", target_unit: "µmol", factor: 1000 },
    "mmol → mol": { source_unit: "mmol", target_unit: "mol", factor: 0.001 },
    "mol → mmol": { source_unit: "mol", target_unit: "mmol", factor: 1000 },
  },
  Concentration: {
    "µM → mM": { source_unit: "µM", target_unit: "mM", factor: 0.001 },
    "mM → µM": { source_unit: "mM", target_unit: "µM", factor: 1000 },
    "mM → M": { source_unit: "mM", target_unit: "M", factor: 0.001 },
    "M → mM": { source_unit: "M", target_unit: "mM", factor: 1000 },
  },
};

export const MEDIA_PRESETS = {
  "LB Broth (illustrative)": 25.0,
  "Nutrient Broth (illustrative)": 13.0,
  "Nutrient Agar (illustrative)": 28.0,
  "Custom medium": 25.0,
};

export const BUFFER_PRESETS = [
  { name: "Phosphate (pH 7.4)", target_ph: 7.4, pka: 7.2, concentration_mm: 100, volume_ml: 500, acid_mw: 120.0, base_mw: 142.0 },
  { name: "Tris-HCl (pH 8.0)", target_ph: 8.0, pka: 8.06, concentration_mm: 50, volume_ml: 500, acid_mw: 157.6, base_mw: 121.14 },
  { name: "Acetate (pH 4.8)", target_ph: 4.8, pka: 4.76, concentration_mm: 100, volume_ml: 250, acid_mw: 60.05, base_mw: 82.03 },
  { name: "HEPES (pH 7.5)", target_ph: 7.5, pka: 7.55, concentration_mm: 25, volume_ml: 1000, acid_mw: 238.3, base_mw: 260.29 },
  { name: "MES (pH 6.1)", target_ph: 6.1, pka: 6.15, concentration_mm: 50, volume_ml: 500, acid_mw: 195.24, base_mw: 217.22 },
];

function requirePositive(name, value) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be finite and greater than zero`);
  }
}

function requireBounded(name, value, min, max) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${name} must be between ${min} and ${max}`);
  }
}

export function calculateBuffer({ target_ph, pka, concentration_mm, volume_ml, acid_mw, base_mw }) {
  requireBounded("Target pH", target_ph, 0, 14);
  requireBounded("pKa", pka, 0, 14);
  requirePositive("Concentration (mM)", concentration_mm);
  requirePositive("Volume (mL)", volume_ml);
  requirePositive("Acid MW (g/mol)", acid_mw);
  requirePositive("Base MW (g/mol)", base_mw);

  const ratio = 10 ** (target_ph - pka);
  const acid_fraction = 1 / (1 + ratio);
  const base_fraction = ratio / (1 + ratio);
  const total_mol = (concentration_mm * volume_ml) / 1_000_000;

  return {
    base_to_acid_ratio: ratio,
    acid_fraction,
    base_fraction,
    acid_amount_mmol: total_mol * acid_fraction * 1000,
    base_amount_mmol: total_mol * base_fraction * 1000,
    acid_mass_g: total_mol * acid_fraction * acid_mw,
    base_mass_g: total_mol * base_fraction * base_mw,
  };
}

export function convertUnits({ category, conversion, value }, options = CONVERSIONS) {
  if (!Number.isFinite(value)) {
    throw new Error("Value must be finite");
  }
  const cat = options[category];
  const spec = cat && cat[conversion];
  if (!spec) {
    throw new Error("Unsupported category or conversion");
  }
  return {
    category,
    conversion,
    source_unit: spec.source_unit,
    target_unit: spec.target_unit,
    value,
    factor: spec.factor,
    result: value * spec.factor,
  };
}

export function calculateMedia({ concentration_g_l, volume_l }) {
  requirePositive("Concentration (g/L)", concentration_g_l);
  requirePositive("Volume (L)", volume_l);
  return {
    concentration_g_l,
    volume_l,
    required_mass_g: concentration_g_l * volume_l,
  };
}

export function simulateGrowth({
  initial_od,
  maximum_od,
  growth_rate,
  duration_hours,
  interval_hours,
  glucose_g_l,
}) {
  requirePositive("Initial OD600", initial_od);
  requirePositive("Maximum OD600", maximum_od);
  if (initial_od >= maximum_od) {
    throw new Error("Initial OD600 must be lower than maximum OD600.");
  }
  requirePositive("Growth rate", growth_rate);
  requirePositive("Duration (hours)", duration_hours);
  requirePositive("Interval (hours)", interval_hours);
  if (duration_hours > 240) {
    throw new Error("Duration must not exceed 240 hours.");
  }
  if (!Number.isFinite(glucose_g_l) || glucose_g_l < 0) {
    throw new Error("Glucose (g/L) must be finite and non-negative.");
  }

  const steps = Math.min(1000, Math.floor(duration_hours / interval_hours) + 1);
  const times = [];
  for (let i = 0; i < steps; i++) {
    times.push(Math.min(i * interval_hours, duration_hours));
  }
  if (times.length === 0 || times[times.length - 1] < duration_hours) {
    times.push(duration_hours);
  }

  const points = times.map((t) => ({
    time_hours: t,
    od600: maximum_od / (1 + ((maximum_od - initial_od) / initial_od) * Math.exp(-growth_rate * t)),
    glucose_g_l,
  }));

  return { points, final_od: points[points.length - 1].od600 };
}
