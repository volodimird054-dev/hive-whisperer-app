import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { assessSeasonalWeather as assess, assessWeatherDay, buildAdvice, buildAlerts, type WeatherData, type DailyDay } from "./weather";

const day = (date: string, temperature = 20): DailyDay => ({ date, tmin: 10, tmax: temperature, weather_code: 0, precipitation_sum: 0, precipitation_probability_max: 0, wind_speed_max: 2, wind_gusts_max: 3, humidity_mean: 50, uv_index_max: 1, sunrise: `${date}T07:00`, sunset: `${date}T17:00` });
const data = (date: string, temperature: number): WeatherData => ({ current: { time: `${date}T12:00`, temperature_2m: temperature, apparent_temperature: temperature, relative_humidity_2m: 50, precipitation: 0, cloud_cover: 0, wind_speed_10m: 2, wind_direction_10m: 0, surface_pressure: 1000, weather_code: 0 }, daily: [day(date, temperature)], hourly: { time: [], precipitation_probability: [] }, precip_prob_next_24h_max: 0 });

describe("Ukraine seasonal weather advice", () => {
  test("October through February never report honey flow even when warm", () => {
    for (const month of [10, 11, 12, 1, 2]) assert.equal(assess(`2026-${String(month).padStart(2, "0")}-15`, 20, 2, 0, 0).flow, "Медозбору немає");
  });
  test("March is capped at pollen; April and September at supporting flow", () => {
    assert.equal(assess("2026-03-15", 20, 2, 0, 0).flow, "Можливий перший пилок");
    for (const month of [4, 9]) assert.equal(assess(`2026-0${month}-15`, 20, 2, 0, 0).flow, "Медозбір — підтримуючий");
  });
  test("summer flow responds to temperature and wind", () => {
    assert.equal(assess("2026-07-15", 20, 2, 0, 0).flow, "Медозбір — активний");
    assert.equal(assess("2026-07-15", 14, 2, 0, 0).flow, "Медозбір — помірний");
    assert.equal(assess("2026-07-15", 10, 2, 0, 0).flow, "Медозбір — слабкий");
  });
  test("rain, storm, strong wind, cold and extreme heat prevent flow", () => {
    for (const [t, wind, rain, code] of [[20, 2, 1, 0], [20, 2, 0, 95], [20, 10, 0, 0], [4, 2, 0, 0], [36, 2, 0, 0]]) assert.equal(assess("2026-07-15", t!, wind!, rain!, code!).flow, "Медозбору немає");
  });
  test("winter flight distinguishes rest and possible cleansing flight", () => {
    assert.equal(assess("2026-12-23", 7, 2, 0, 0).flight, "зимовий спокій");
    assert.equal(assess("2026-12-23", 8, 2, 0, 0).flight, "можливий очисний обліт");
  });
  test("winter never recommends a full inspection", () => {
    const s = assess("2026-12-23", 20, 2, 0, 0);
    assert.equal(s.rating, "bad"); assert.match(s.inspection, /огляд не рекомендується/);
  });
  test("broodless treatment reminder is conditional and limited to agreed seasonal window", () => {
    for (const date of ["2026-10-20", "2026-11-30", "2026-02-01", "2026-03-10"]) {
      for (const t of [4, 11]) { const s = assess(date, t, 2, 0, 0); assert.equal(s.treatmentWindow, true); assert.match(s.inspection, /За відсутності розплоду/); }
    }
    for (const date of ["2026-10-19", "2026-12-15", "2026-03-11", "2026-07-01"]) assert.equal(assess(date, 7, 2, 0, 0).treatmentWindow, false);
    for (const [t, wind, rain, code] of [[3, 2, 0, 0], [12, 2, 0, 0], [7, 5, 0, 0], [7, 2, 1, 0], [7, 2, 0, 61]]) assert.equal(assess("2026-11-01", t!, wind!, rain!, code!).treatmentWindow, false);
    assert.match(buildAdvice(data("2026-11-01", 7)).join(" "), /підтверджено відсутність розплоду/);
    assert.match(buildAdvice(data("2026-11-01", 7)).join(" "), /за інструкцією конкретного препарату/);
  });
  test("spring and autumn allow only short inspections in suitable weather", () => {
    for (const date of ["2026-03-20", "2026-10-25"]) assert.equal(assess(date, 12, 2, 0, 0).inspection, "Короткий огляд без охолодження гнізда");
  });
  test("summer distinguishes full, quick and unsuitable inspection conditions", () => {
    assert.equal(assess("2026-06-01", 20, 2, 0, 0).inspection, "Сприятливо для повного огляду");
    assert.equal(assess("2026-06-01", 12, 2, 0, 0).inspection, "Лише швидкий огляд");
    assert.equal(assess("2026-06-01", 20, 6, 0, 0).inspection, "Лише швидкий огляд");
    assert.equal(assess("2026-06-01", 20, 2, 1, 61).inspection, "Огляд не рекомендується");
  });
  test("forecast uses the forecast date including month transitions", () => {
    assert.equal(assessWeatherDay(day("2026-09-30")).flow, "Медозбір — підтримуючий");
    assert.equal(assessWeatherDay(day("2026-10-01")).flow, "Медозбору немає");
  });
  test("water setup belongs to spring; heat advice checks existing water, ventilation and sun protection", () => {
    assert.match(buildAdvice(data("2026-03-15", 12)).join(" "), /підготуйте напувалки/);
    const hot = data("2026-07-15", 36);
    assert.match(buildAdvice(hot).join(" "), /воду в напувалках, вентиляцію та накрийте або притініть/);
    assert.doesNotMatch(buildAdvice(hot).join(" "), /підготуйте напувалки/);
    assert.match(buildAlerts(hot).find(a => a.key === "heat")!.body, /накрийте або притініть/);
  });
  test("cold and storm advice avoids rejected insulation and obvious commands", () => {
    const w = data("2026-09-15", 20);
    w.daily = [day("2026-09-15", 20), day("2026-09-16", 5)];
    w.daily[0]!.tmin = -1;
    w.current.weather_code = 95;
    const tips = buildAdvice(w).join(" ");
    assert.match(tips, /сирості/);
    assert.match(tips, /сплануйте роботи на пасіці раніше/);
    assert.doesNotMatch(tips, /утеплення|не відкривайте вулики/);
    const alerts = buildAlerts(w);
    assert.match(alerts.find(a => a.key === "frost")!.body, /відсутність сирості/);
    assert.equal(alerts.find(a => a.key === "storm")!.body, "Сплануйте роботи на пасіці раніше.");
  });
  test("winter does not suggest honey extraction on a warm day", () => {
    assert.doesNotMatch(buildAdvice(data("2026-12-23", 25)).join(" "), /відкачки|Хороший день для огляду/);
  });
});
