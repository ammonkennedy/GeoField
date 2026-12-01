/** One worldwide imagery mosaic; missing detail falls back without changing controls. */
export const SATELLITE_SERVICE = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer';
export const SATELLITE_PROTOCOL = 'geofield-satellite';
export const SATELLITE_SOURCE = {
  type: 'raster' as const,
  tiles: [`${SATELLITE_PROTOCOL}://tile/{z}/{y}/{x}`],
  tileSize: 256,
  maxzoom: 23,
  attribution: 'Source: <a href="https://goto.arcgisonline.com/maps/World_Imagery" target="_blank" rel="noopener noreferrer">Esri World Imagery</a>, Vantor, Earthstar Geographics, and the GIS User Community',
};

export type SatelliteTile = { z: number; x: number; y: number };
export function satelliteParentCrop(target: SatelliteTile, parent: SatelliteTile) {
  const scale = 2 ** (target.z - parent.z);
  return { x: (target.x % scale) * 256 / scale, y: (target.y % scale) * 256 / scale, size: 256 / scale };
}

async function cropParent(bytes: ArrayBuffer, target: SatelliteTile, parent: SatelliteTile): Promise<ArrayBuffer> {
  const blob = new Blob([bytes], { type: 'image/jpeg' });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Satellite image rendering unavailable');
    const crop = satelliteParentCrop(target, parent);
    ctx.drawImage(image, crop.x, crop.y, crop.size, crop.size, 0, 0, 256, 256);
    const result = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Satellite image rendering failed')), 'image/png'));
    return result.arrayBuffer();
  } finally { URL.revokeObjectURL(url); }
}

export function createSatelliteLoader(fetchTile: typeof fetch = fetch, crop = cropParent) {
  // Small session-only caches: never consume durable storage needed for field data.
  const images = new Map<string, ArrayBuffer>();
  const missing = new Map<string, number>();
  return async (url: string, signal: AbortSignal) => {
    const match = /^geofield-satellite:\/\/tile\/(\d+)\/(\d+)\/(\d+)$/.exec(url);
    if (!match) throw new Error('Invalid satellite tile');
    const target = { z: +match[1], y: +match[2], x: +match[3] };
    if (target.z > 23 || target.x >= 2 ** target.z || target.y >= 2 ** target.z) throw new Error('Invalid satellite tile coordinates');
    for (let z = target.z; z >= 0; z--) {
      signal.throwIfAborted();
      const divisor = 2 ** (target.z - z);
      const parent = { z, x: Math.floor(target.x / divisor), y: Math.floor(target.y / divisor) };
      const key = `${z}/${parent.y}/${parent.x}`;
      let bytes = images.get(key);
      if (!bytes) {
        if ((missing.get(key) ?? 0) > Date.now()) continue;
        const response = await fetchTile(`${SATELLITE_SERVICE}/tile/${key}?blankTile=false`, { signal });
        if (response.status === 404 || response.headers.get('blank-tile') === 'true') {
          missing.set(key, Date.now() + 300_000);
          if (missing.size > 512) missing.delete(missing.keys().next().value!);
          continue;
        }
        // Do not mistake auth, rate-limit or connectivity errors for absent coverage.
        if (!response.ok) throw new Error(`Satellite imagery unavailable (${response.status})`);
        if (!response.headers.get('content-type')?.startsWith('image/')) throw new Error('Invalid satellite imagery response');
        bytes = await response.arrayBuffer();
        signal.throwIfAborted();
        images.set(key, bytes);
        if (images.size > 128) images.delete(images.keys().next().value!);
      }
      const data = z === target.z ? bytes.slice(0) : await crop(bytes, target, parent);
      signal.throwIfAborted();
      return { data };
    }
    throw new Error('Satellite imagery is unavailable in this area');
  };
}

export function registerSatelliteProtocol(maplibre: Pick<typeof import('maplibre-gl'), 'addProtocol'>) {
  const load = createSatelliteLoader();
  maplibre.addProtocol(SATELLITE_PROTOCOL, (request, controller) => load(request.url, controller.signal));
}
