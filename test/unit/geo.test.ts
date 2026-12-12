import { describe, expect, it } from 'vitest';
import {
  distanceKm,
  formatLatLon,
  interpolate,
  pathLengthKm,
  subsolarLatitudeDeg,
  toUnitVector,
} from '../../src/shared/geo.ts';

const london = { lat: 51.5074, lon: -0.1278 };
const newYork = { lat: 40.7128, lon: -74.006 };

describe('geo', () => {
  it('measures great-circle distance', () => {
    // About 5,570 km by any great-circle calculator.
    expect(distanceKm(london, newYork)).toBeGreaterThan(5540);
    expect(distanceKm(london, newYork)).toBeLessThan(5600);
    expect(distanceKm(london, london)).toBe(0);
    // A quarter of the way round the equator.
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 90 })).toBeCloseTo(
      (Math.PI / 2) * 6371,
      0,
    );
    // Across the date line is short, not the long way round.
    expect(distanceKm({ lat: 0, lon: 179 }, { lat: 0, lon: -179 })).toBeLessThan(250);
  });

  it('adds up a path', () => {
    const path = [london, newYork, london];
    expect(pathLengthKm(path)).toBeCloseTo(2 * distanceKm(london, newYork));
    expect(pathLengthKm([london])).toBe(0);
  });

  it('places points on the unit sphere: north up, 0\u00b0E toward +Z, 90\u00b0E toward +X', () => {
    const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!));
    close(toUnitVector({ lat: 90, lon: 0 }), [0, 1, 0]);
    close(toUnitVector({ lat: 0, lon: 0 }), [0, 0, 1]);
    close(toUnitVector({ lat: 0, lon: 90 }), [1, 0, 0]);
    close(toUnitVector({ lat: 0, lon: -90 }), [-1, 0, 0]);
    expect(Math.hypot(...toUnitVector(london))).toBeCloseTo(1);
  });

  it('interpolates along the great circle', () => {
    expect(interpolate(london, newYork, 0)).toEqual(london);
    const end = interpolate(london, newYork, 1);
    expect(end.lat).toBeCloseTo(newYork.lat);
    expect(end.lon).toBeCloseTo(newYork.lon);
    const mid = interpolate(london, newYork, 0.5);
    expect(distanceKm(london, mid)).toBeCloseTo(distanceKm(mid, newYork), 3);
    // The great circle between them bulges north of both cities.
    expect(mid.lat).toBeGreaterThan(london.lat);
    const across = interpolate({ lat: 0, lon: 170 }, { lat: 0, lon: -170 }, 0.5);
    expect(Math.abs(across.lon)).toBeCloseTo(180);
  });

  it('formats coordinates', () => {
    expect(formatLatLon({ lat: -25.94, lon: 171.57 })).toBe('25.9\u00b0S, 171.6\u00b0E');
    expect(formatLatLon({ lat: 48.81, lon: -117.53 })).toBe('48.8\u00b0N, 117.5\u00b0W');
  });

  it('puts the Sun over the tropics at the solstices and the equator at the equinoxes', () => {
    expect(subsolarLatitudeDeg(90)).toBeCloseTo(23.44);
    expect(subsolarLatitudeDeg(270)).toBeCloseTo(-23.44);
    expect(subsolarLatitudeDeg(0)).toBeCloseTo(0);
    expect(subsolarLatitudeDeg(180)).toBeCloseTo(0);
  });
});
