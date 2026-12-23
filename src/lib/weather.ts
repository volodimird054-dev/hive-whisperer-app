// Open-Meteo integration (no API key needed)

export type CurrentWeather = {
  time: string;
  temperature_2m: number;
  apparent_temperature: number;
  relative_humidity_2m: number;
  precipitation: number;
  cloud_cover: number;
  wind_speed_10m: number;
  wind_direction_10m: number;
  surface_pressure: number;
  weather_code: number;
};

export type DailyDay = {
  date: string;
  weather_code: number;
  tmin: number;
  tmax: number;
  precipitation_sum: number;
  precipitation_probability_max: number;
  wind_speed_max: number;
  wind_gusts_max: number;
  humidity_mean: number;
  uv_index_max: number;
  sunrise: string;
  sunset: string;
};

export type WeatherData = {
  current: CurrentWeather;
  daily: DailyDay[];
  hourly: { time: string[]; precipitation_probability: number[] };
  precip_prob_next_24h_max: number;
};

export async function fetchWeather(lat: number, lng: number): Promise<WeatherData> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lng));
  url.searchParams.set(
    "current",
    "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m,wind_direction_10m,surface_pressure,weather_code",
  );
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset,relative_humidity_2m_mean",
  );
  url.searchParams.set("hourly", "precipitation_probability");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", "7");
  url.searchParams.set("wind_speed_unit", "ms");

  const res = await fetch(url.toString());
  if (!res.ok) throw new Error("Не вдалося отримати погоду");
  const j = await res.json();

  const daily: DailyDay[] = (j.daily?.time ?? []).map((d: string, i: number) => ({
    date: d,
    weather_code: j.daily.weather_code[i],
    tmin: j.daily.temperature_2m_min[i],
    tmax: j.daily.temperature_2m_max[i],
    precipitation_sum: j.daily.precipitation_sum[i],
    precipitation_probability_max: j.daily.precipitation_probability_max?.[i] ?? 0,
    wind_speed_max: j.daily.wind_speed_10m_max[i],
    wind_gusts_max: j.daily.wind_gusts_10m_max[i],
    humidity_mean: j.daily.relative_humidity_2m_mean?.[i] ?? 0,
    uv_index_max: j.daily.uv_index_max?.[i] ?? 0,
    sunrise: j.daily.sunrise[i],
    sunset: j.daily.sunset[i],
  }));

  // max precip probability in next 24h
  const now = Date.now();
  const in24 = now + 24 * 3600 * 1000;
  const hours: string[] = j.hourly?.time ?? [];
  const probs: number[] = j.hourly?.precipitation_probability ?? [];
  let maxProb = 0;
  hours.forEach((t, i) => {
    const ts = new Date(t).getTime();
    if (ts >= now && ts <= in24) maxProb = Math.max(maxProb, probs[i] ?? 0);
  });

  return {
    current: j.current,
    daily,
    hourly: { time: hours, precipitation_probability: probs },
    precip_prob_next_24h_max: maxProb,
  };
}

// WMO weather code → emoji + label
export function weatherCodeInfo(code: number): { emoji: string; label: string } {
  if (code === 0) return { emoji: "☀️", label: "Ясно" };
  if (code === 1) return { emoji: "🌤️", label: "Переважно ясно" };
  if (code === 2) return { emoji: "⛅", label: "Мінлива хмарність" };
  if (code === 3) return { emoji: "☁️", label: "Хмарно" };
  if (code === 45 || code === 48) return { emoji: "🌫️", label: "Туман" };
  if (code >= 51 && code <= 57) return { emoji: "🌦️", label: "Мряка" };
  if (code >= 61 && code <= 67) return { emoji: "🌧️", label: "Дощ" };
  if (code >= 71 && code <= 77) return { emoji: "🌨️", label: "Сніг" };
  if (code >= 80 && code <= 82) return { emoji: "🌦️", label: "Зливи" };
  if (code === 85 || code === 86) return { emoji: "❄️", label: "Снігові зливи" };
  if (code >= 95 && code <= 99) return { emoji: "⛈️", label: "Гроза" };
  return { emoji: "🌡️", label: "—" };
}

export function windDirLabel(deg: number): string {
  const dirs = ["Пн", "Пн-Сх", "Сх", "Пд-Сх", "Пд", "Пд-Зх", "Зх", "Пн-Зх"];
  return dirs[Math.round(deg / 45) % 8];
}

export type BeekeepingRating = "great" | "good" | "poor" | "bad";

export function ratingInfo(r: BeekeepingRating) {
  switch (r) {
    case "great": return { emoji: "🟢", label: "Дуже сприятливий", color: "bg-green-500/15 text-green-700 dark:text-green-400" };
    case "good": return { emoji: "🟡", label: "Сприятливий", color: "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400" };
    case "poor": return { emoji: "🟠", label: "Небажаний", color: "bg-orange-500/15 text-orange-700 dark:text-orange-400" };
    case "bad": return { emoji: "🔴", label: "Не рекомендується", color: "bg-red-500/15 text-red-700 dark:text-red-400" };
  }
}

export type SeasonalAssessment = {
  flow: string;
  flight: string;
  inspection: string;
  rating: BeekeepingRating;
  treatmentWindow: boolean;
};

/** Open-Meteo supplies the point's local ISO date; do not shift it through UTC. */
export function assessSeasonalWeather(date: string, temperature: number, wind: number, precipitation: number, code: number): SeasonalAssessment {
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const winter = month >= 11 || month <= 2;
  const dry = precipitation === 0 && code < 51;
  const calm = wind < 5;
  const blocked = !dry || wind > 8 || temperature < 8 || temperature > 35;
  const weatherRating: BeekeepingRating = blocked ? "bad"
    : temperature >= 15 && temperature <= 28 && calm ? "great"
    : temperature >= 12 && temperature <= 32 && wind <= 5 ? "good" : "poor";
  const treatmentSeason = (month === 10 && day >= 20) || month === 11 || month === 2 || (month === 3 && day <= 10);
  const treatmentWindow = treatmentSeason && temperature >= 4 && temperature <= 11 && dry && calm;

  let flow = "Медозбору немає";
  if (!blocked) {
    if (month === 3) flow = "Можливий перший пилок";
    else if ((month === 4 || month === 9) && temperature >= 12) flow = "Медозбір — підтримуючий";
    else if (month >= 5 && month <= 8) flow = weatherRating === "great" ? "Медозбір — активний" : weatherRating === "good" ? "Медозбір — помірний" : "Медозбір — слабкий";
  }
  const flight = winter
    ? temperature >= 8 && temperature <= 35 && dry && calm ? "можливий очисний обліт" : "зимовий спокій"
    : weatherRating === "great" ? "активний літ бджіл" : weatherRating === "good" ? "нормальний літ бджіл" : weatherRating === "poor" ? "слабкий літ бджіл" : "бджоли сидять у вуликах";

  let inspection = "Огляд не рекомендується";
  let rating: BeekeepingRating = "bad";
  if (winter) inspection = "Можливий безрозплідний період · огляд не рекомендується";
  if (treatmentWindow) {
    inspection = "За відсутності розплоду · можливе вікно для обробки проливом";
    rating = "poor";
  } else if (!winter && dry && wind <= 8 && temperature >= 12 && temperature <= 32) {
    if (month === 3 || month === 10) {
      inspection = "Короткий огляд без охолодження гнізда";
      rating = "poor";
    } else if (temperature >= 15 && temperature <= 28 && calm) {
      inspection = "Сприятливо для повного огляду";
      rating = "great";
    } else {
      inspection = "Лише швидкий огляд";
      rating = "good";
    }
  }
  return { flow, flight, inspection, rating, treatmentWindow };
}

export function assessCurrentWeather(w: CurrentWeather): SeasonalAssessment {
  return assessSeasonalWeather(w.time, w.temperature_2m, w.wind_speed_10m, w.precipitation, w.weather_code);
}

export function assessWeatherDay(d: DailyDay): SeasonalAssessment {
  // Daytime maximum is a planning estimate, not permission to inspect at any hour.
  return assessSeasonalWeather(d.date, d.tmax, d.wind_speed_max, d.precipitation_sum, d.weather_code);
}

export function rateDay(d: DailyDay): BeekeepingRating {
  return assessWeatherDay(d).rating;
}

export function rateCurrent(w: CurrentWeather, _todayPrecip = 0): BeekeepingRating {
  return assessCurrentWeather(w).rating;
}

const HEAT_ADVICE = "Перевірте воду в напувалках, вентиляцію та накрийте або притініть вулики під прямим сонцем.";
const FROST_ADVICE = "Перевірте вентиляцію та відсутність сирості.";
const STORM_ADVICE = "Сплануйте роботи на пасіці раніше.";

export function buildAdvice(data: WeatherData): string[] {
  const tips: string[] = [];
  const cur = data.current;
  const today = data.daily[0];
  const tomorrow = data.daily[1];

  const season = assessCurrentWeather(cur);
  const month = Number(cur.time.slice(5, 7));
  if (month >= 11 || month <= 2) {
    tips.push("Можливий безрозплідний період — розбирати гніздо не варто. За потреби перевірте льотки та слухайте сім’ї.");
    if (season.flight === "можливий очисний обліт") tips.push("Можливий очисний обліт — не заважайте бджолам біля льотків.");
  }
  if (season.treatmentWindow) {
    tips.push("Якщо підтверджено відсутність розплоду, можливе вікно для обробки від вароатозу проливом. Біпін / препарат на основі амітразу або щавлевої кислоти — лише за інструкцією конкретного препарату, з урахуванням дозволеної температури. Не змішуйте препарати.");
  }
  if (month === 3) tips.push("Початок сезону — підготуйте напувалки для бджіл.");
  if (season.inspection === "Короткий огляд без охолодження гнізда") tips.push("Можливий короткий огляд: перевірка кормів і наявності розплоду.");
  else if (season.rating === "great") tips.push("Хороший день для огляду сімей.");
  else if (season.inspection === "Лише швидкий огляд") tips.push("Лише швидкий огляд без охолодження гнізда.");
  else if (!season.treatmentWindow && month >= 3 && month <= 10) tips.push("Огляд не рекомендується.");
  if (month >= 5 && month <= 8 && today && today.tmax >= 22 && today.tmax <= 30 && today.precipitation_sum === 0 && today.wind_speed_max < 6 && today.weather_code < 51) {
    tips.push("Хороший день для відкачки меду за наявності зрілого меду.");
  }
  if (cur.wind_speed_10m > 10 || (today && today.wind_speed_max > 10)) {
    tips.push("Очікується сильний вітер — уникайте огляду з відкритим гніздом.");
  }
  if (tomorrow && (tomorrow.precipitation_sum > 5 || tomorrow.precipitation_probability_max > 70)) {
    tips.push("Не рекомендується перевозити пасіку — завтра прогнозується дощ.");
  }
  // rain later today
  const now = Date.now();
  const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
  const hours = data.hourly.time;
  const probs = data.hourly.precipitation_probability;
  let laterRain = 0;
  hours.forEach((t, i) => {
    const ts = new Date(t).getTime();
    if (ts >= now && ts <= endOfDay.getTime()) laterRain = Math.max(laterRain, probs[i] ?? 0);
  });
  if (laterRain >= 60 && cur.precipitation === 0) tips.push("Очікується дощ пізніше сьогодні.");
  if (cur.temperature_2m > 35 || (today && today.tmax > 35)) {
    tips.push(`Спека понад +35°C — ${HEAT_ADVICE.charAt(0).toLowerCase()}${HEAT_ADVICE.slice(1)}`);
  }
  if (tomorrow && (today && today.tmax - tomorrow.tmax > 10)) {
    tips.push("Очікується різке похолодання — скоротіть льотки та перевірте, чи немає сирості у вуликах.");
  }
  if ((today && today.weather_code >= 95) || cur.weather_code >= 95) tips.push(`Очікується гроза — ${STORM_ADVICE.charAt(0).toLowerCase()}${STORM_ADVICE.slice(1)}`);
  if (today && today.tmin < 0) tips.push(`Очікуються заморозки — ${FROST_ADVICE.charAt(0).toLowerCase()}${FROST_ADVICE.slice(1)}`);
  return tips;
}

export type WeatherAlert = {
  key: string;
  title: string;
  body: string;
};

export function buildAlerts(data: WeatherData): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];
  const cur = data.current;
  const today = data.daily[0];
  const tomorrow = data.daily[1];
  if (tomorrow && (tomorrow.precipitation_sum > 5 || tomorrow.precipitation_probability_max > 70)) {
    alerts.push({ key: "rain-tomorrow", title: "Завтра сильний дощ", body: `Опади: ${tomorrow.precipitation_sum.toFixed(1)} мм` });
  }
  if (data.precip_prob_next_24h_max >= 70 && cur.precipitation === 0) {
    alerts.push({ key: "rain-soon", title: "Скоро почнеться дощ", body: `Ймовірність: ${data.precip_prob_next_24h_max}%` });
  }
  if (cur.temperature_2m > 35 || (today && today.tmax > 35)) {
    alerts.push({ key: "heat", title: "Спека понад +35°C", body: HEAT_ADVICE });
  }
  if (cur.wind_speed_10m > 15 || (today && today.wind_gusts_max > 15)) {
    alerts.push({ key: "wind", title: "Пориви вітру понад 15 м/с", body: "Уникайте огляду сімей" });
  }
  if (today && today.tmin < 0) {
    alerts.push({ key: "frost", title: "Заморозки", body: `Мінімум: ${today.tmin.toFixed(0)}°C. ${FROST_ADVICE}` });
  }
  if ((today && today.weather_code >= 95) || (cur.weather_code >= 95 && cur.weather_code <= 99)) {
    alerts.push({ key: "storm", title: "Гроза", body: STORM_ADVICE });
  }
  return alerts;
}

export function dayOfWeekShort(d: string): string {
  const dt = new Date(d);
  return ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"][dt.getDay()];
}

export function formatHM(iso: string): string {
  const dt = new Date(iso);
  return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
}

// ---- Geocoding: address -> coordinates (Open-Meteo geocoding, no API key) ----
export async function geocodeAddress(
  address: string,
): Promise<{ lat: number; lng: number; label: string } | null> {
  const q = address.trim();
  if (!q) return null;
  // Take the most specific token chain: strip common Ukrainian prefixes
  const cleaned = q
    .replace(/\b(с\.|м\.|смт\.?|вул\.|буд\.?)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const attempts = [cleaned, cleaned.split(",")[0]?.trim() ?? ""];
  for (const term of attempts) {
    if (!term) continue;
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(term)}&count=1&language=uk&format=json`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const json = await res.json();
      const hit = json?.results?.[0];
      if (hit?.latitude != null && hit?.longitude != null) {
        return {
          lat: Number(hit.latitude),
          lng: Number(hit.longitude),
          label: [hit.name, hit.admin1, hit.country].filter(Boolean).join(", "),
        };
      }
    } catch { /* try next */ }
  }
  return null;
}
