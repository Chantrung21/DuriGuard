// Shared values. Parameter limits MUST match backend/config.py: change both on the same day.

export const RISK_LEVELS = ['Low', 'Medium', 'High'];

export const RISK_COLORS = { Low: '#91bfdb', Medium: '#fc8d59', High: '#d73027' };

export const USE_MOCK = String(import.meta.env.VITE_USE_MOCK ?? 'true') !== 'false';
export const API_BASE = import.meta.env.VITE_API_BASE || '/api';
export const API_TIMEOUT_MS = 15000;

export const DEBOUNCE_MS = 300; // what-if inputs wait this long before calling /predict
export const DRY_MAX_DAYS = 15; // end of the dry-spell bar
export const DRY_TRIGGER_DAYS = 7; // flowering stress trigger

export const DATE_DISPLAY = 'dd/mm/yyyy';
export const FIRST_DATE = '2015-01-01';

// Fallback only. The app loads the authoritative list from GET /meta.
export const DISTRICTS = [
  { key: 'raub-lipis', name: 'Raub & Lipis', state: 'Pahang', lat: 3.79, lon: 101.86 },
  { key: 'bentong', name: 'Bentong', state: 'Pahang', lat: 3.52, lon: 101.92 },
  { key: 'jerantut', name: 'Jerantut', state: 'Pahang', lat: 3.94, lon: 102.36 },
  { key: 'kluang-batu-pahat', name: 'Kluang & Batu Pahat', state: 'Johor', lat: 2.03, lon: 103.32 },
  { key: 'segamat', name: 'Segamat', state: 'Johor', lat: 2.52, lon: 102.82 },
  { key: 'muar', name: 'Muar', state: 'Johor', lat: 2.04, lon: 102.57 },
];
export const DEFAULT_DISTRICT = 'raub-lipis';

// The 6 model inputs, in display order. `softMin/softMax` = range the models were trained on
// (only a warning outside it); `min/max` = hard limits (blocking error outside it).
export const PARAMS = [
  { key: 'rainfall_mm', label: 'Rain today', unit: 'mm', step: 0.1, min: 0, max: 500, softMax: 120, sliderMax: 150, typical: 4, integer: false,
    info: 'Rain recorded today. Under 1 mm counts as a dry day.' },
  { key: 'rain_7day_sum', label: 'Rain, last 7 days', unit: 'mm', step: 0.1, min: 0, max: 1000, softMax: 400, sliderMax: 250, typical: 38, integer: false,
    info: 'Total rain over the last 7 days, including today. It cannot be lower than today’s rain.' },
  { key: 'humidity_7day_avg', label: 'Humidity, 7-day average', unit: '%', step: 0.1, min: 0, max: 100, softMin: 55, softMax: 100, sliderMax: 100, typical: 82, integer: false,
    info: 'Average relative humidity over the last 7 days.' },
  { key: 'wind_speed_ms', label: 'Wind speed', unit: 'm/s', step: 0.1, min: 0, max: 30, softMax: 6, sliderMax: 8, typical: 1.3, integer: false,
    info: 'Wind speed measured at 2 m above ground.' },
  { key: 'temp_7day_avg', label: 'Temperature, 7-day average', unit: '°C', step: 0.1, min: 0, max: 45, softMin: 20, softMax: 34, sliderMax: 40, typical: 26.5, integer: false,
    info: 'Average air temperature over the last 7 days.' },
  { key: 'consecutive_dry_days', label: 'Dry days in a row', unit: 'days', step: 1, min: 0, max: 60, softMax: 30, sliderMax: 30, typical: 0, integer: true,
    info: 'Days in a row with less than 1 mm of rain, counting back from today.' },
];

export const PARAM_KEYS = PARAMS.map((p) => p.key);

export const METRICS = [
  { key: 'rain', label: 'Rain', title: 'rainfall', unit: 'mm', icon: 'water_drop', color: '#1f6f4a' },
  { key: 'humidity', label: 'Humidity', title: 'humidity', unit: '%', icon: 'humidity_percentage', color: '#35647c' },
  { key: 'temp', label: 'Temperature', title: 'temperature', unit: '°C', icon: 'thermostat', color: '#a14719' },
];

export const SOURCE_LABELS = { nasa: 'NASA POWER (live)', csv: 'Historical dataset', manual: 'Manual' };

export const MODE_BASIC = 'basic';
export const MODE_ADVANCED = 'advanced';
