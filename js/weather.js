// Vremenska napoved za Koper – MET Norway Locationforecast (podatki CC BY 4.0, dovoljena tudi poslovna raba).
// Shranimo jo za 1 uro v brskalniku, da ne kličemo strežnika po nepotrebnem.
import { ymd } from './util.js';

const LAT = 45.5469, LON = 13.7295; // Koper
const KEY = 'max-weather-v1';
const URL = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${LAT}&lon=${LON}`;

let mem = null;

function readCache() {
  try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.exp > Date.now()) return c.days; } catch (e) { /* */ }
  return null;
}

// Vrne { 'YYYY-MM-DD': { icon, tmax, tmin, rain } } ali {} če ni na voljo.
export async function getForecast() {
  if (mem && mem.exp > Date.now()) return mem.days;
  const cached = readCache(); if (cached) { mem = { days: cached, exp: Date.now() + 600000 }; return cached; }
  try {
    const r = await fetch(URL); // preprost GET brez dodatnih glav (zahteva MET za brskalnike)
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    const days = {};
    for (const t of data.properties.timeseries) {
      const d = new Date(t.time); const k = ymd(d); const h = d.getHours();
      const det = t.data.instant.details;
      const x = (days[k] = days[k] || { tmax: -99, tmin: 99, rain: 0, sym: null, symH: 99, hourly: false });
      x.tmax = Math.max(x.tmax, det.air_temperature); x.tmin = Math.min(x.tmin, det.air_temperature);
      if (t.data.next_1_hours) { x.hourly = true; if (h >= 7 && h <= 19) x.rain += t.data.next_1_hours.details.precipitation_amount || 0; }
      else if (t.data.next_6_hours && !x.hourly && h >= 6 && h <= 13) x.rain += t.data.next_6_hours.details.precipitation_amount || 0;
      const sym = (t.data.next_6_hours || t.data.next_1_hours)?.summary?.symbol_code;
      if (sym && Math.abs(h - 12) < x.symH) { x.sym = sym; x.symH = Math.abs(h - 12); }
    }
    for (const k of Object.keys(days)) {
      const x = days[k]; const s = x.sym || '';
      x.icon = /snow|sleet/.test(s) ? 'snow' : /thunder/.test(s) ? 'storm' : /rain|showers/.test(s) || x.rain >= 1 ? 'rain' : /cloudy|fog/.test(s) ? 'cloud' : /partlycloudy|fair/.test(s) ? 'partly' : 'sun';
      x.tmax = Math.round(x.tmax); x.tmin = Math.round(x.tmin); x.rain = Math.round(x.rain * 10) / 10;
    }
    mem = { days, exp: Date.now() + 3600000 };
    try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* */ }
    return days;
  } catch (e) {
    return {};
  }
}

const W = {
  sun: '<circle cx="12" cy="12" r="4.2" fill="#f1c75b" stroke="none"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="#f1c75b"/>',
  partly: '<circle cx="9" cy="9" r="3.4" fill="#f1c75b" stroke="none"/><path d="M8 19h9.5a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.4A2.8 2.8 0 0 0 8 19z" fill="#c9ced6" stroke="none"/>',
  cloud: '<path d="M7 18.5h10.5a4 4 0 0 0 .3-8 5.6 5.6 0 0 0-10.7 1.6A3.2 3.2 0 0 0 7 18.5z" fill="#aab1bb" stroke="none"/>',
  rain: '<path d="M7 14.5h10.5a4 4 0 0 0 .3-8 5.6 5.6 0 0 0-10.7 1.6A3.2 3.2 0 0 0 7 14.5z" fill="#aab1bb" stroke="none"/><path d="M8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5" stroke="#6fb3ff"/>',
  storm: '<path d="M7 14h10.5a4 4 0 0 0 .3-8 5.6 5.6 0 0 0-10.7 1.6A3.2 3.2 0 0 0 7 14z" fill="#8d949e" stroke="none"/><path d="M12.5 14.5l-2 3.5h3l-2 3.5" stroke="#f1c75b"/>',
  snow: '<path d="M7 14h10.5a4 4 0 0 0 .3-8 5.6 5.6 0 0 0-10.7 1.6A3.2 3.2 0 0 0 7 14z" fill="#aab1bb" stroke="none"/><path d="M9 18h.01M12 20h.01M15 18h.01" stroke="#fff" stroke-width="2.4"/>',
};
export const wIcon = (k) => `<svg class="wi" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">${W[k] || W.cloud}</svg>`;
export const W_LABEL = { sun: 'jasno', partly: 'delno oblačno', cloud: 'oblačno', rain: 'dež', storm: 'nevihte', snow: 'sneg' };
