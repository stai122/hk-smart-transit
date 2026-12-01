/**
 * Hong Kong 1980 Grid (EPSG:2326) ↔ WGS84.
 * Lands Department place search speaks HK1980 easting/northing.
 * The map and the planner speak WGS84.
 * Parameters match the EPSG transverse Mercator and the HK80-to-WGS84 Helmert.
 */

const WGS_A = 6_378_137;
const WGS_F = 1 / 298.257223563;
const INT_A = 6_378_388;
const INT_F = 1 / 297;
/** Local datum → WGS84, as published for HK80. */
const TO_WGS = {
  dx: -162.619,
  dy: -276.959,
  dz: -161.764,
  rx: 0.067753,
  ry: -2.243649,
  rz: -1.158827,
  ds: -1.094246e-6,
};
const LAT0 = (22.31213333333334 * Math.PI) / 180;
const LON0 = (114.1785555555556 * Math.PI) / 180;
const EAST0 = 836_694.05;
const NORTH0 = 819_069.8;

export interface Hk80Point {
  easting: number;
  northing: number;
}

function eccentricity2(flattening: number): number {
  return flattening * (2 - flattening);
}

function geocentric(
  lat: number,
  lon: number,
  semiMajor: number,
  ee: number,
): [number, number, number] {
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const radius = semiMajor / Math.sqrt(1 - ee * sinLat * sinLat);
  return [
    radius * cosLat * Math.cos(lon),
    radius * cosLat * Math.sin(lon),
    radius * (1 - ee) * sinLat,
  ];
}

function geodetic(
  x: number,
  y: number,
  z: number,
  semiMajor: number,
  ee: number,
): [number, number] {
  const semiMinor = semiMajor * Math.sqrt(1 - ee);
  const second = (semiMajor * semiMajor - semiMinor * semiMinor) / (semiMinor * semiMinor);
  const planar = Math.hypot(x, y);
  const longitude = Math.atan2(y, x);
  const theta = Math.atan2(z * semiMajor, planar * semiMinor);
  const sinTheta = Math.sin(theta);
  const cosTheta = Math.cos(theta);
  const latitude = Math.atan2(
    z + second * semiMinor * sinTheta ** 3,
    planar - ee * semiMajor * cosTheta ** 3,
  );
  return [latitude, longitude];
}

function helmert(
  x: number,
  y: number,
  z: number,
  towardWgs: boolean,
): [number, number, number] {
  const sign = towardWgs ? 1 : -1;
  const rx = (sign * TO_WGS.rx * Math.PI) / (180 * 3600);
  const ry = (sign * TO_WGS.ry * Math.PI) / (180 * 3600);
  const rz = (sign * TO_WGS.rz * Math.PI) / (180 * 3600);
  const scale = 1 + sign * TO_WGS.ds;
  const dx = sign * TO_WGS.dx;
  const dy = sign * TO_WGS.dy;
  const dz = sign * TO_WGS.dz;
  return [
    dx + scale * x - rz * y + ry * z,
    dy + rz * x + scale * y - rx * z,
    dz - ry * x + rx * y + scale * z,
  ];
}

function meridianCoefficients(ee: number): [number, number, number, number] {
  const e4 = ee * ee;
  const e6 = e4 * ee;
  return [
    1 - ee / 4 - (3 * e4) / 64 - (5 * e6) / 256,
    (3 / 8) * (ee + e4 / 4 + (15 * e6) / 128),
    (15 / 256) * (e4 + (3 * e6) / 4),
    (35 * e6) / 3072,
  ];
}

function meridianDistance(latitude: number, semiMajor: number, ee: number): number {
  const [a0, a2, a4, a6] = meridianCoefficients(ee);
  return (
    semiMajor *
    (a0 * latitude -
      a2 * Math.sin(2 * latitude) +
      a4 * Math.sin(4 * latitude) -
      a6 * Math.sin(6 * latitude))
  );
}

function gridFromInternational(latitude: number, longitude: number): Hk80Point {
  const ee = eccentricity2(INT_F);
  const second = ee / (1 - ee);
  const sinLat = Math.sin(latitude);
  const cosLat = Math.cos(latitude);
  const tanLat = Math.tan(latitude);
  const tan2 = tanLat * tanLat;
  const eta2 = second * cosLat * cosLat;
  const radius = INT_A / Math.sqrt(1 - ee * sinLat * sinLat);
  const delta = longitude - LON0;
  const delta2 = delta * delta;
  const delta3 = delta2 * delta;
  const delta4 = delta2 * delta2;
  const delta5 = delta4 * delta;
  const delta6 = delta4 * delta2;
  const east =
    radius *
    (delta * cosLat +
      (delta3 * cosLat ** 3 * (1 - tan2 + eta2)) / 6 +
      (delta5 * cosLat ** 5 * (5 - 18 * tan2 + tan2 * tan2 + 72 * eta2 - 58 * second)) / 120);
  const north =
    meridianDistance(latitude, INT_A, ee) -
    meridianDistance(LAT0, INT_A, ee) +
    radius *
      tanLat *
      ((delta2 * cosLat * cosLat) / 2 +
        (delta4 * cosLat ** 4 * (5 - tan2 + 9 * eta2 + 4 * eta2 * eta2)) / 24 +
        (delta6 * cosLat ** 6 * (61 - 58 * tan2 + tan2 * tan2 + 600 * eta2 - 330 * second)) / 720);
  return { easting: EAST0 + east, northing: NORTH0 + north };
}

function internationalFromGrid(point: Hk80Point): [number, number] {
  const ee = eccentricity2(INT_F);
  const second = ee / (1 - ee);
  const [a0] = meridianCoefficients(ee);
  const distance = meridianDistance(LAT0, INT_A, ee) + (point.northing - NORTH0);
  const mu = distance / (INT_A * a0);
  const e1 = (1 - Math.sqrt(1 - ee)) / (1 + Math.sqrt(1 - ee));
  const foot =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sinFoot = Math.sin(foot);
  const cosFoot = Math.cos(foot);
  const tanFoot = Math.tan(foot);
  const tan2 = tanFoot * tanFoot;
  const eta2 = second * cosFoot * cosFoot;
  const radius = INT_A / Math.sqrt(1 - ee * sinFoot * sinFoot);
  const rho = (INT_A * (1 - ee)) / (1 - ee * sinFoot * sinFoot) ** 1.5;
  const ratio = (point.easting - EAST0) / radius;
  const ratio2 = ratio * ratio;
  const latitude =
    foot -
    (radius * tanFoot / rho) *
      (ratio2 / 2 -
        (ratio2 * ratio2 * (5 + 3 * tan2 + 10 * eta2 - 4 * eta2 * eta2 - 9 * second)) / 24 +
        (ratio2 ** 3 * (61 + 90 * tan2 + 45 * tan2 * tan2 + 298 * eta2 - 252 * second - 3 * eta2 * eta2)) /
          720);
  const longitude =
    LON0 +
    (ratio -
      (ratio ** 3 * (1 + 2 * tan2 + eta2)) / 6 +
      (ratio ** 5 * (5 - 2 * eta2 + 28 * tan2 - 3 * eta2 * eta2 + 8 * second + 24 * tan2 * tan2)) / 120) /
      cosFoot;
  return [latitude, longitude];
}

/** WGS84 degrees → HK1980 grid metres. */
export function wgs84ToHk80(lat: number, lng: number): Hk80Point {
  const [x, y, z] = geocentric(
    (lat * Math.PI) / 180,
    (lng * Math.PI) / 180,
    WGS_A,
    eccentricity2(WGS_F),
  );
  const shifted = helmert(x, y, z, false);
  const [latitude, longitude] = geodetic(shifted[0], shifted[1], shifted[2], INT_A, eccentricity2(INT_F));
  return gridFromInternational(latitude, longitude);
}

/** HK1980 grid metres → WGS84 degrees. */
export function hk80ToWgs84(point: Hk80Point): { lat: number; lng: number } {
  const [latitude, longitude] = internationalFromGrid(point);
  const [x, y, z] = geocentric(latitude, longitude, INT_A, eccentricity2(INT_F));
  const shifted = helmert(x, y, z, true);
  const [lat, lng] = geodetic(shifted[0], shifted[1], shifted[2], WGS_A, eccentricity2(WGS_F));
  return { lat: (lat * 180) / Math.PI, lng: (lng * 180) / Math.PI };
}
