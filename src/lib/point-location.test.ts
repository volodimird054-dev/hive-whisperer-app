import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { getPointLocation, parsePointCoordinates } from "./point-location";

describe("point coordinates", () => {
  test("accepts decimal commas and zero coordinates", () => {
    assert.deepEqual(parsePointCoordinates("49,123456", "24,123456"), { lat: 49.123456, lng: 24.123456 });
    assert.deepEqual(parsePointCoordinates("0", "0"), { lat: 0, lng: 0 });
  });
  test("rejects partial, invalid and out-of-range coordinates", () => {
    for (const [lat, lng] of [["49", ""], ["abc", "24"], ["91", "24"], ["49", "181"]]) {
      assert.throws(() => parsePointCoordinates(lat, lng));
    }
  });
  test("retries unavailable GPS with lower accuracy, but never retries denial", async () => {
    const calls: boolean[] = [];
    Object.defineProperty(globalThis, "window", { configurable: true, value: { isSecureContext: true } });
    Object.defineProperty(globalThis, "document", { configurable: true, value: {} });
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { geolocation: {
      getCurrentPosition(success: (position: unknown) => void, failure: (error: unknown) => void, options: PositionOptions) {
        calls.push(Boolean(options.enableHighAccuracy));
        if (options.enableHighAccuracy) failure({ code: 2 });
        else success({ coords: { latitude: 49.123456, longitude: 24.123456 } });
      },
    } } });
    assert.deepEqual(await getPointLocation(), { lat: 49.123456, lng: 24.123456 });
    assert.deepEqual(calls, [true, false]);
    calls.length = 0;
    navigator.geolocation.getCurrentPosition = (_success, failure, options) => { calls.push(Boolean(options?.enableHighAccuracy)); failure?.({ code: 1 } as GeolocationPositionError); };
    await assert.rejects(getPointLocation(), /заборонено/);
    assert.deepEqual(calls, [true]);
  });
});