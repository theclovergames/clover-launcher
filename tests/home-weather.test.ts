import assert from "node:assert/strict";
import test from "node:test";

import { cachedWeather, landscapeAt } from "../src/lib/home-weather.ts";
import { sunTimes } from "../src/lib/appearance.ts";
import type { Weather } from "../src/types.ts";

const noon = new Date(2026, 9, 22, 12);
const forecast = (sky: Weather["sky"], heavy = false) => ({ sky, heavy, temperature: null });

test("le ciel reste lié à l’heure sans relais, sans inventer de précipitations", () => {
  const day = landscapeAt(noon, null);
  const night = landscapeAt(new Date(2026, 9, 22, 0), null);
  assert.equal(day.body, "sun");
  assert.equal(night.body, "moon");
  assert.equal(day.night, 0);
  assert.equal(night.night, 1);
  assert.equal(day.fall, null);
  assert.equal(night.fall, null);
  const { sunset } = sunTimes(noon);
  const evening = landscapeAt(new Date(2026, 9, 22, 0, Math.floor(sunset * 60)), null);
  assert.ok(evening.dusk > .95);
  assert.ok(evening.x > day.x);
});

test("les quatre degrés de couverture nuageuse masquent progressivement les astres", () => {
  const skies = (["clear", "fair", "cloudy", "overcast"] as const).map((sky) => landscapeAt(noon, forecast(sky)));
  assert.deepEqual(skies.map((sky) => sky.clouds), [0, 1, 2, 3]);
  assert.ok(skies[0].visibility > skies[2].visibility);
  assert.equal(skies[3].visibility, 0);
});

test("le brouillard voile le lac, l’orage apporte de la pluie et les fortes chutes restent distinctes", () => {
  const current = (sky: Weather["sky"], heavy = false) => landscapeAt(noon, forecast(sky, heavy));
  assert.equal(current("fog").fog, true);
  assert.equal(current("fog").fall, null);
  assert.equal(current("storm").storm, true);
  assert.equal(current("storm").fall, "rain");
  for (const sky of ["rain", "snow"] as const) {
    assert.equal(current(sky).fall, sky);
    assert.equal(current(sky).heavy, false);
    assert.equal(current(sky, true).heavy, true);
    assert.equal(current(sky).visibility, 0);
  }
});

test("aucune requête si désactivé, cache partagé pendant 30 minutes même en cas d’erreur", async () => {
  let calls = 0;
  const read = cachedWeather(async () => {
    if (++calls === 1) throw Error("hors ligne");
    return forecast("rain");
  });
  const ttl = 30 * 60_000;
  assert.equal(await read(false, 0), null);
  assert.equal(calls, 0);
  assert.deepEqual(await Promise.all([read(true, 0), read(true, 0)]), [null, null]);
  assert.equal(await read(true, ttl - 1), null);
  assert.equal(calls, 1);
  assert.deepEqual(await read(true, ttl), forecast("rain"));
  assert.equal(await read(false, ttl + 1), null);
  assert.deepEqual(await read(true, ttl + 2), forecast("rain"));
  assert.equal(calls, 2);
});
