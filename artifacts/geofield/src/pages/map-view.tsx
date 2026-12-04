import { Capacitor } from "@capacitor/core";
import { SATELLITE_SOURCE } from "@/lib/satellite-map";
import { TOPOGRAPHIC_MAP } from "@/lib/topographic-map";
import { formatDateTime24 } from "@/lib/date-time";
import { MapConnectivity } from "@/components/MapConnectivity";
import { registerGeologyProtocol } from "@/lib/geology-tile-cache";
import { GeologyOfflineStatus } from "@/components/GeologyOfflineStatus";
import { buildGoogleEarthKml, type EarthPoint } from "@/lib/google-earth";
import { openGoogleEarth } from "@/lib/open-google-earth";
import { mapNavigablePopup } from "@/lib/map-popup-gestures";
import { addUserHeading } from "@/lib/map-user-heading";
import { TRACK_MAP_SOURCE, trackIdAtPoint, trackPopupContent } from "@/lib/track-map";
import { loadTracks, TRACKS_UPDATED } from '@/lib/tracks';
import { DatasetMultiSelect } from "@/components/DatasetMultiSelect";
import { datasetOptions, datasetSelected, datasetSelectionLabel, type DatasetSelection } from "@/lib/dataset-selection";
import { trailDownloadButton } from '@/lib/trail-download-button';
import { observeMapSize } from "@/lib/map-resize";
import { FaultOverlay } from "@/components/FaultOverlay";
import { TrackOverlay } from "@/components/TrackOverlay";
import { getStoredMediaDataUrl } from "@/lib/media-storage";
import { PrismOverlay } from "@/components/PrismOverlay";
import { parseMacrostratSelection } from "@/lib/macrostrat-service";
import { addDetailedTrails, removeDetailedTrails, showDetailedTrailPopup } from "@/lib/detailed-trail-overlay";
import { applyBaseMap } from "@/lib/base-map";
import { exportMapImage } from "@/lib/export-map";
import { saveFile } from "@/lib/save-file";
import { lookupHikingTrails } from "@/lib/hiking-trails";
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Layout } from "@/components/Layout";
import { resolveSampleMediaUrl, useGetCurrentAuthUser, useGetSamples, useGetFolders } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { MapPin, Layers, Satellite, Map as MapIcon, Mountain, Plus, Upload, X as XIcon, Search, Loader2, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  loadCustomLayers,
  addCustomLayer,
  deleteCustomLayer,
  safeAddCustomLayer,
  safeRemoveCustomLayer,
  parseCustomLayerFile,
  SUPPORTED_LAYER_ACCEPT,
  type CustomMapLayer,
} from "@/lib/custom-layers";
import { getQueue, QUEUE_UPDATED_EVENT } from "@/lib/offline-queue";
import { getLocalDatasets, getVisibleLocalDatasets, LOCAL_DATASETS_UPDATED_EVENT, type LocalDataset } from "@/lib/local-datasets";
import { geocodeAddress, geocodeAddressSuggestions, type GeocodeResult } from "@/lib/geocoding";
import { lookupSoil } from "@/lib/soil-data";
import { CombinedGeologyInfo } from "@/components/CombinedGeologyInfo";
import { renderedMacrostratUnit, ensureMacrostratLayer, setMacrostratOpacity, setMacrostratVisibility } from "@/lib/macrostrat-layer";
import { MACROSTRAT_DEFAULT_OPACITY } from "@/lib/macrostrat-config";
import { queryCombinedGeology, type CombinedGeology } from "@/lib/combined-geology";
import { CLOUD_SAMPLES_UPDATED_EVENT, getCachedCloudSamples, mergeCloudAndLocal } from "@/lib/cloud-samples";
import "maplibre-gl/dist/maplibre-gl.css";
import { requireAccountForSave } from "@/lib/guest-access";
import { loadMeasurements, STRIKE_DIP_UPDATED_EVENT, type StrikeDipMeasurement } from "@/lib/strike-dip-measurements";

const TYPE_COLORS: Record<string, string> = {
  water: "#2d7dd2",
  rock: "#8b5e3c",
  soil_sand: "#c49a3c",
  air: "#64748b",
  other: "#64748b",
};
const TYPE_LABELS: Record<string, string> = {
  water: "Water",
  rock: "Rock",
  soil_sand: "Soil/Sediment",
  air: "Air",
  other: "Other",
};

function formatCoord(value: number) {
  return value.toFixed(7);
}

function measurementCoords(measurement: StrikeDipMeasurement): [number, number] | null {
  if (Number.isFinite(measurement.latitude) && Number.isFinite(measurement.longitude)) {
    return [measurement.latitude!, measurement.longitude!];
  }
  return parseCoords(measurement.location);
}

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character]!);
}

function getSampleLabel(sample: any) {
  if (sample.fields?.collectionStatus === "planned") return "Future Sample Site";
  if (sample.sampleType === "other") {
    return sample.fields?.otherSampleTitle || sample.fields?.title || sample.sampleId || "Other";
  }
  return TYPE_LABELS[sample.sampleType] || sample.sampleType || "Sample";
}

type BaseLayer = "street" | "satellite" | "topographic";
type OverlayLayer = "none" | "geology" | "soil" | "trails" | "prism" | "faults";

const ESRI_STREET_TILES = "https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
const TRAILS_TILES = "https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png";
const SOIL_WMS =
  "https://SDMDataAccess.sc.egov.usda.gov/Spatial/SDM.wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&FORMAT=image%2Fpng&TRANSPARENT=TRUE&LAYERS=mapunitpoly&STYLES=default&WIDTH=256&HEIGHT=256&SRS=EPSG%3A3857&BBOX={bbox-epsg-3857}";

function parseCoords(raw: unknown): [number, number] | null {
  if (!raw && raw !== 0) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const match = str.match(/^(-?\d+\.?\d*)[,\s]+(-?\d+\.?\d*)$/);
  if (match) {
    const lat = parseFloat(match[1]);
    const lng = parseFloat(match[2]);
    if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)
      return [lat, lng];
  }
  const nums = str.match(/-?\d+\.?\d*/g);
  if (nums && nums.length >= 2) {
    const lat = parseFloat(nums[0]);
    const lng = parseFloat(nums[1]);
    if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)
      return [lat, lng];
  }
  return null;
}

// Build the initial static map style (both raster sources baked in, toggle via visibility)
const INITIAL_STYLE: any = {
  version: 8,
  sources: {
    satellite: { ...SATELLITE_SOURCE },
    street: {
      type: "raster",
      tiles: [ESRI_STREET_TILES],
      tileSize: 256,
      attribution: "© Esri",
      maxzoom: 19,
    },
    topographic: TOPOGRAPHIC_MAP.source,
    terrain: {
      type: "raster-dem",
      tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 15,
      encoding: "terrarium",
      attribution: "Mapzen terrain tiles on AWS",
    },
  },
  layers: [
    { id: "offline-background", type: "background", paint: { "background-color": "#eef2f6" } },
    { id: "satellite-layer", type: "raster", source: "satellite", layout: { visibility: "visible" } },
    { id: "street-layer", type: "raster", source: "street", layout: { visibility: "none" } },
    { id: "topographic-layer", type: "raster", source: "topographic", layout: { visibility: "none" } },
  ],
  sky: {
    "sky-color": "#87CEEB",
    "sky-horizon-blend": 0.5,
    "horizon-color": "#f9f5e4",
    "horizon-fog-blend": 0.5,
    "fog-color": "#f9f5e4",
    "fog-ground-blend": 0.5,
  },
};

function safeRemoveOverlays(map: any) {
  removeDetailedTrails(map);
  setMacrostratVisibility(map, false);
  for (const id of ["soil-overlay", "trails-overlay"]) {
    try { if (map.getLayer(id)) map.removeLayer(id); } catch {}
  }
  for (const id of ["soil", "trails-src"]) {
    try { if (map.getSource(id)) map.removeSource(id); } catch {}
  }
}

function safeAddOverlay(map: any, overlay: OverlayLayer, geologyOpacity = MACROSTRAT_DEFAULT_OPACITY) {
  try {
    if (overlay === "geology") {
      ensureMacrostratLayer(map, geologyOpacity);
    } else if (overlay === "soil") {
      map.addSource("soil", { type: "raster", tiles: [SOIL_WMS], tileSize: 256, minzoom: 4, maxzoom: 18, attribution: "USDA NRCS SSURGO via Soil Data Access" });
      map.addLayer({ id: "soil-overlay", type: "raster", source: "soil", paint: { "raster-opacity": 0.65 } });
    } else if (overlay === "trails") {
      map.addSource("trails-src", {
        type: "raster",
        tiles: [TRAILS_TILES],
        tileSize: 256,
        attribution: "© <a href='https://www.waymarkedtrails.org'>Waymarked Trails</a>, © OpenStreetMap contributors",
        minzoom: 5,
      });
      map.addLayer({ id: "trails-overlay", type: "raster", source: "trails-src", paint: { "raster-opacity": 0.9 } });
      addDetailedTrails(map);
      // Saved routes should cover the general trail geometry underneath.
      for (const id of [TRACK_MAP_SOURCE + "-outline", TRACK_MAP_SOURCE, TRACK_MAP_SOURCE + "-ends"]) {
        if (map.getLayer(id)) map.moveLayer(id);
      }
    }
  } catch {}
}

interface GeoInfo {
  loading: boolean;
  data?: Record<string, string> | null;
  error?: string;
  lngLat?: [number, number];
  geology?: CombinedGeology;
}

export default function MapViewPage() {
  const isIos = Capacitor.getPlatform() === "ios";
  const [, setLocation] = useLocation();
  const { data: authData } = useGetCurrentAuthUser();
  const fitMarkersRequested = useRef(true);
  const [selectedFolderId, setSelectedFolderId] = useState<DatasetSelection>("all");
  const [baseLayer, setBaseLayer] = useState<BaseLayer>("satellite");
  const baseLayerRef = useRef<BaseLayer>("satellite");
  const [overlayLayer, setOverlayLayer] = useState<OverlayLayer>(() => new URLSearchParams(window.location.search).has("track") ? "trails" : "none");
  const [geologyOpacity, setGeologyOpacity] = useState(MACROSTRAT_DEFAULT_OPACITY);
  const [terrain, setTerrain] = useState(false);
  const trailRequestRef = useRef<AbortController | null>(null);
  const trailPopupRef = useRef<any>(null);
  const selectedTrackRef = useRef<string | null>(null);
  const [geoInfo, setGeoInfo] = useState<GeoInfo | null>(null);
  const [customLayers, setCustomLayers] = useState<CustomMapLayer[]>(loadCustomLayers);
  const [queuedSamples, setQueuedSamples] = useState(() => getQueue(true));
  const [localDatasets, setLocalDatasets] = useState<LocalDataset[]>(getLocalDatasets);
  const [sampleSearch, setSampleSearch] = useState("");
  const [addressLookupLoading, setAddressLookupLoading] = useState(false);
  const [addressLookupError, setAddressLookupError] = useState("");
  const [addressSuggestions, setAddressSuggestions] = useState<GeocodeResult[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [exportMode, setExportMode] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportImage, setExportImage] = useState<{ blob: Blob; url: string } | null>(null);
  const exportModeRef = useRef(false);
  useEffect(() => { exportModeRef.current = exportMode; }, [exportMode]);
  useEffect(() => () => { if (exportImage) URL.revokeObjectURL(exportImage.url); }, [exportImage]);
  const [mapFullScreen, setMapFullScreen] = useState(false);
  const scrollBeforeFullScreen = useRef<number | null>(null);
  const [fullScreenInsets, setFullScreenInsets] = useState({ top: 0, left: 0, right: 0 });
  const [layerModalOpen, setLayerModalOpen] = useState(false);
  const [newLayerName, setNewLayerName] = useState("");
  const [newLayerColor, setNewLayerColor] = useState("#e63946");
  const [newLayerGeoJson, setNewLayerGeoJson] = useState<string | null>(null);
  const [newLayerError, setNewLayerError] = useState("");
  const [newLayerFileName, setNewLayerFileName] = useState("");
  const [newLayerFileSummary, setNewLayerFileSummary] = useState("");
  const [cachedCloudSamples, setCachedCloudSamples] = useState(getCachedCloudSamples);
  const [earthBusy, setEarthBusy] = useState(false);
  const [earthMessage, setEarthMessage] = useState("");
  const [earthError, setEarthError] = useState("");
  const [tracks, setTracks] = useState(loadTracks);
  useEffect(() => {
    const refresh = () => setTracks(loadTracks());
    window.addEventListener(TRACKS_UPDATED, refresh);
    return () => window.removeEventListener(TRACKS_UPDATED, refresh);
  }, []);
  const [measurements, setMeasurements] = useState<StrikeDipMeasurement[]>(loadMeasurements);

  const { data: folders } = useGetFolders();
  const { data: serverSamples } = useGetSamples();
  const offlineSamples = useMemo(() => queuedSamples.filter((item) => !item.deletedAt).map((item: any, index: number) => ({
    id: item.queuedId || `offline-${index}`,
    ...item.payload,
    targetId: item.targetId,
    isOffline: true,
    offline: true,
    queuedAt: item.queuedAt,
  })), [queuedSamples]);
  const allSamples = useMemo(() => mergeCloudAndLocal((mergeCloudAndLocal(serverSamples ?? [], cachedCloudSamples) as any[]).filter((sample) => !queuedSamples.some((item) => String(item.targetId ?? item.queuedId) === String(sample.id))), offlineSamples as any[]), [serverSamples, cachedCloudSamples, offlineSamples, queuedSamples]);
  const hasLegacyAirSamples = allSamples.some((sample: any) => sample.sampleType === "air");
  const visibleLocalDatasets = getVisibleLocalDatasets(localDatasets, folders);
  const allFolders = [...(folders || []), ...visibleLocalDatasets];
  const datasetChoices = datasetOptions(allFolders, localDatasets, [...allSamples.map(sample => sample.folderId), ...measurements.map(item => item.datasetId), ...tracks.map(item => item.datasetId)]);

  useEffect(() => {
    if (!selectedTrackRef.current) return;
    const track = tracks.find(item => item.id === selectedTrackRef.current && (overlayLayer === "trails" || (item.visible && datasetSelected(selectedFolderId, item.datasetId, localDatasets))));
    if (track) trailPopupRef.current?.setDOMContent(trackPopupContent(track));
    else { trailPopupRef.current?.remove(); selectedTrackRef.current = null; }
  }, [tracks, selectedFolderId, localDatasets, overlayLayer]);

  const mapRef = useRef<any>(null);
  const [prismMap, setPrismMap] = useState<any>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const markersRef = useRef<any[]>([]);
  const popupRef = useRef<any>(null);
  const layerFileInputRef = useRef<HTMLInputElement>(null);
  const customLayersRef = useRef<CustomMapLayer[]>(loadCustomLayers());
  // Use refs for values accessed inside async / event-handler closures to avoid stale captures
  const overlayLayerRef = useRef<OverlayLayer>(overlayLayer);
  const terrainRef = useRef(false);
  const mapLoadedRef = useRef(false);
  const geologyOpacityRef = useRef(MACROSTRAT_DEFAULT_OPACITY);
  const geologyRequestRef = useRef<AbortController | null>(null);
  const geologyRequestIdRef = useRef(0);

  function startMapExport() {
    setGeoInfo(null);
    geologyRequestRef.current?.abort();
    trailRequestRef.current?.abort();
    trailPopupRef.current?.remove();
    popupRef.current?.remove();
    setExportError("");
    setExportImage(null);
    setMapFullScreen(false);
    setExportMode(true);
  }

  async function prepareMapExport() {
    if (!mapRef.current || exportBusy) return;
    setExportBusy(true);
    setExportError("");
    try {
      const blob = await exportMapImage(mapRef.current);
      setExportImage({ blob, url: URL.createObjectURL(blob) });
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not export this map. Please try again.");
    } finally { setExportBusy(false); }
  }

  async function saveMapExport() {
    if (!exportImage || exportBusy) return;
    setExportBusy(true);
    setExportError("");
    try {
      await saveFile(exportImage.blob, `GeoField-map-${new Date().toISOString().replace(/[:.]/g, "-")}.png`);
      setExportImage(null);
      setExportMode(false);
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        setExportError("Could not save the image. Please try again.");
      }
    } finally { setExportBusy(false); }
  }

  const filteredSamples = (allSamples || []).filter((s) =>
    datasetSelected(selectedFolderId, s.folderId, localDatasets)
  );
  const samplesWithCoords = filteredSamples.filter((s) => parseCoords((s.fields as any)?.location));
  const filteredMeasurements = measurements.filter((measurement) =>
    datasetSelected(selectedFolderId, measurement.datasetId, localDatasets)
  );
  const measurementsWithCoords = filteredMeasurements.filter(measurementCoords);
  const searchableSamples = (allSamples || [])
    .map((sample) => ({ sample, coords: parseCoords((sample.fields as any)?.location) }))
    .filter((entry) => entry.coords);
  const searchMatches = sampleSearch.trim()
    ? searchableSamples
        .filter(({ sample }) => {
          const query = sampleSearch.trim().toLowerCase();
          return String(sample.sampleId || "").toLowerCase().includes(query) ||
            getSampleLabel(sample).toLowerCase().includes(query);
        })
        .slice(0, 8)
    : [];

  useEffect(() => {
    const query = sampleSearch.trim();
    if (query.length < 3) {
      setAddressSuggestions([]);
      setSuggestionsLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true);
      try {
        setAddressSuggestions(await geocodeAddressSuggestions(query, 6, controller.signal));
      } catch (error: any) {
        if (error?.name !== "AbortError") setAddressSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false);
      }
    }, 450);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [sampleSearch]);

  // Fixed positioning keeps the map out of WKWebView's scrolling content layer.
  // Measure the app pane so the mobile header and desktop sidebar stay accessible.
  useLayoutEffect(() => {
    if (!mapFullScreen) return;
    const pane = mapContainerRef.current?.closest('main');
    if (!pane) return;
    const update = () => {
      const bounds = pane.getBoundingClientRect();
      setFullScreenInsets({ top: Math.max(0, bounds.top), left: Math.max(0, bounds.left), right: Math.max(0, window.innerWidth - bounds.right) });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(pane);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update); };
  }, [mapFullScreen]);

  useLayoutEffect(() => {
    if (!mapFullScreen && scrollBeforeFullScreen.current !== null) {
      const scroller = document.getElementById('geofield-page-scroll');
      if (scroller) scroller.scrollTop = scrollBeforeFullScreen.current;
      scrollBeforeFullScreen.current = null;
    }
    mapRef.current?.resize();
    mapRef.current?.triggerRepaint();
  }, [mapFullScreen, fullScreenInsets]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMapFullScreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Keep overlayLayerRef in sync with state
  useEffect(() => {
    overlayLayerRef.current = overlayLayer;
    trailRequestRef.current?.abort();
    trailPopupRef.current?.remove();
    trailPopupRef.current = null;
    if (overlayLayer !== "geology") {
      geologyRequestRef.current?.abort();
      geologyRequestRef.current = null;
    }
  }, [overlayLayer]);

  useEffect(() => {
    geologyOpacityRef.current = geologyOpacity;
    if (mapRef.current && mapLoadedRef.current) setMacrostratOpacity(mapRef.current, geologyOpacity);
  }, [geologyOpacity]);

  useEffect(() => {
    terrainRef.current = terrain;
  }, [terrain]);

  useEffect(() => {
    const refreshQueue = () => setQueuedSamples(getQueue(true));
    window.addEventListener(QUEUE_UPDATED_EVENT, refreshQueue);
    window.addEventListener("storage", refreshQueue);
    return () => {
      window.removeEventListener(QUEUE_UPDATED_EVENT, refreshQueue);
      window.removeEventListener("storage", refreshQueue);
    };
  }, []);

  useEffect(() => {
    const refresh = () => setCachedCloudSamples(getCachedCloudSamples());
    window.addEventListener(CLOUD_SAMPLES_UPDATED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CLOUD_SAMPLES_UPDATED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  useEffect(() => {
    const refreshDatasets = () => setLocalDatasets(getLocalDatasets());
    window.addEventListener(LOCAL_DATASETS_UPDATED_EVENT, refreshDatasets);
    window.addEventListener("storage", refreshDatasets);
    return () => {
      window.removeEventListener(LOCAL_DATASETS_UPDATED_EVENT, refreshDatasets);
      window.removeEventListener("storage", refreshDatasets);
    };
  }, []);

  useEffect(() => {
    const refreshMeasurements = () => setMeasurements(loadMeasurements());
    window.addEventListener(STRIKE_DIP_UPDATED_EVENT, refreshMeasurements);
    window.addEventListener("storage", refreshMeasurements);
    return () => {
      window.removeEventListener(STRIKE_DIP_UPDATED_EVENT, refreshMeasurements);
      window.removeEventListener("storage", refreshMeasurements);
    };
  }, []);

  // Sync customLayers from localStorage changes (e.g. after delete)
  useEffect(() => {
    const handler = () => setCustomLayers(loadCustomLayers());
    window.addEventListener("custom-layers-updated", handler);
    return () => window.removeEventListener("custom-layers-updated", handler);
  }, []);

  // Keep customLayersRef in sync + update map when list changes
  useEffect(() => {
    customLayersRef.current = customLayers;
    if (!mapRef.current || !mapLoadedRef.current) return;
    const map = mapRef.current;
    const existingIds = new Set<string>(
      (map.getStyle()?.layers ?? [])
        .filter((l: any) => l.id.startsWith("clayer_fill_"))
        .map((l: any) => (l.id as string).replace("clayer_fill_", ""))
    );
    const newIds = new Set<string>(customLayers.map((l) => l.id));
    existingIds.forEach((id) => { if (!newIds.has(id)) safeRemoveCustomLayer(map, id); });
    customLayers.forEach((layer) => { if (!existingIds.has(layer.id)) safeAddCustomLayer(map, layer); });
  }, [customLayers]);

  // ── INITIALIZE MAP ONCE ───────────────────────────────────────────────────
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    import("maplibre-gl").then((L) => {
      registerGeologyProtocol(L);
      if (!mapContainerRef.current || mapRef.current) return;

      const stopAutomaticFit = () => { fitMarkersRequested.current = false; };
      const container = mapContainerRef.current!;
      container.addEventListener("pointerdown", stopAutomaticFit, { passive: true });
      container.addEventListener("wheel", stopAutomaticFit, { passive: true });
      container.addEventListener("touchstart", stopAutomaticFit, { passive: true });
      const map = new L.Map({
        container: mapContainerRef.current!,
        // iOS may discard WebGL pixels after presenting a frame. Retain them
        // so export can copy the actual map, not an empty graphics buffer.
        canvasContextAttributes: { preserveDrawingBuffer: true },
        style: INITIAL_STYLE,
        center: [-98.35, 39.5],
        zoom: 4,
        pitch: 0,
        maxPitch: 85,
        dragRotate: true,
        pitchWithRotate: true,
        touchPitch: true,
        attributionControl: {},
      });
      map.on("remove", () => {
        container.removeEventListener("pointerdown", stopAutomaticFit);
        container.removeEventListener("wheel", stopAutomaticFit);
        container.removeEventListener("touchstart", stopAutomaticFit);
      });
      observeMapSize(map);
      mapRef.current = map;
      setPrismMap(map);

      map.addControl(new L.NavigationControl({ visualizePitch: true }), "top-right");
      const geolocateControl = new L.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
        showAccuracyCircle: true,
      });
      map.addControl(geolocateControl, "top-right");
      addUserHeading(map, geolocateControl);
      map.addControl({
        onAdd(controlMap: any) {
          const container = document.createElement("div");
          container.className = "maplibregl-ctrl maplibregl-ctrl-group";

          const makeTiltButton = (direction: "up" | "down") => {
            const button = document.createElement("button");
            button.type = "button";
            const towardHorizon = direction === "up";
            button.title = towardHorizon ? "Tilt view toward the horizon" : "Tilt view toward the ground";
            button.setAttribute("aria-label", button.title);
            button.innerHTML = `<span aria-hidden="true" style="display:block;font-size:20px;line-height:20px;font-weight:700;transform:${towardHorizon ? "translateY(2px)" : "translateY(-2px)"}">${towardHorizon ? "⌃" : "⌄"}</span>`;
            button.addEventListener("click", () => {
              if (towardHorizon && !terrainRef.current) {
                setTerrain(true);
                return;
              }
              if (!terrainRef.current) return;
              const nextPitch = Math.max(0, Math.min(80, controlMap.getPitch() + (towardHorizon ? 10 : -10)));
              controlMap.easeTo({ pitch: nextPitch, duration: 250, essential: true });
            });
            return button;
          };

          const makeRotateButton = (direction: "left" | "right") => {
            const button = document.createElement("button");
            button.type = "button";
            button.title = `Rotate view ${direction} 15°`;
            button.setAttribute("aria-label", button.title);
            button.innerHTML = `<span aria-hidden="true" style="display:block;font-size:20px;line-height:20px;font-weight:700">${direction === "left" ? "←" : "→"}</span>`;
            button.addEventListener("click", () => {
              controlMap.easeTo({
                bearing: controlMap.getBearing() + (direction === "left" ? -15 : 15),
                duration: 250,
              });
            });
            return button;
          };

          container.append(makeTiltButton("up"), makeTiltButton("down"), makeRotateButton("left"), makeRotateButton("right"));
          return container;
        },
        onRemove() {},
      }, "top-right");
      map.addControl(new L.ScaleControl(), "bottom-left");

      // Local pins and GPS must not wait for remote basemap tiles to finish.
      map.once("style.load", () => {
        mapLoadedRef.current = true;
        applyBaseMap(map, baseLayerRef.current);
        if (terrainRef.current) map.setTerrain({ source: "terrain", exaggeration: 1.5 });
        if (overlayLayerRef.current !== "none") {
          safeAddOverlay(map, overlayLayerRef.current, geologyOpacityRef.current);
        }
        // Add any saved custom layers
        customLayersRef.current.forEach((layer) => safeAddCustomLayer(map, layer));
        placeMarkers(L, map);
        // A saved-track link owns the initial view. Starting GPS follow here
        // would move away from the trail as soon as a location fix arrives.
        // The location control remains available for an explicit user tap.
        if (!new URLSearchParams(window.location.search).has('track')) {
          geolocateControl.trigger();
        }
      });

      // Click handler — reads overlayLayerRef (never stale)
      map.on("click", async (e: any) => {
        if (exportModeRef.current) return;
        const trackId = trackIdAtPoint(map, e.point);
        const track = trackId ? loadTracks().find(item => item.id === trackId && (overlayLayerRef.current === "trails" || item.visible)) : undefined;
        if (track) {
          trailRequestRef.current?.abort();
          geologyRequestRef.current?.abort();
          setGeoInfo(null);
          popupRef.current?.remove();
          trailPopupRef.current?.remove();
          selectedTrackRef.current = track.id;
          const popup = mapNavigablePopup(new L.Popup({ maxWidth: "min(300px, calc(100% - 24px))" })
            .setLngLat(e.lngLat).setDOMContent(trackPopupContent(track)).addTo(map));
          trailPopupRef.current = popup;
          popup.on("close", () => { if (trailPopupRef.current === popup) selectedTrackRef.current = null; });
          return;
        }
        selectedTrackRef.current = null;
        const over = overlayLayerRef.current;
        if (over === "none" || over === "prism" || over === "faults") return;
        if (over === "trails") {
          trailRequestRef.current?.abort();
          trailPopupRef.current?.remove();
          if (showDetailedTrailPopup(map, e.point, e.lngLat, L.Popup)) return;
          const controller = new AbortController();
          trailRequestRef.current = controller;
          const content = document.createElement("div");
          content.style.cssText = "max-height:300px;overflow-y:auto;color:#0f172a;padding:4px;";
          content.setAttribute("aria-live", "polite");
          content.textContent = map.getZoom() < 12 ? "Zoom in closer, then tap a hiking trail." : "Loading trail information…";
          const popup = mapNavigablePopup(new L.Popup({ maxWidth: "300px", closeOnClick: false }).setLngLat(e.lngLat).setDOMContent(content).addTo(map));
          trailPopupRef.current = popup;
          popup.on("close", () => controller.abort());
          if (map.getZoom() < 12) return;
          const corners = [[-20, -20], [-20, 20], [20, -20], [20, 20]].map(([x, y]) => map.unproject([e.point.x + x, e.point.y + y]));
          const bbox = [Math.min(...corners.map((p) => p.lng)), Math.min(...corners.map((p) => p.lat)), Math.max(...corners.map((p) => p.lng)), Math.max(...corners.map((p) => p.lat))];
          const timeout = setTimeout(() => {
            content.textContent = "Trail lookup timed out. Check your connection and tap the trail to retry.";
            controller.abort();
          }, 20000);
          controller.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
          try {
            const routes = await lookupHikingTrails(bbox, controller.signal);
            if (controller.signal.aborted || overlayLayerRef.current !== "trails") return;
            content.replaceChildren();
            if (!routes.length) content.textContent = "No named hiking route found here. Zoom in and tap a blue USGS trail for local trail details.";
            for (const route of routes) {
              const section = document.createElement("section");
              section.style.marginBottom = "12px";
              const title = document.createElement("strong");
              title.textContent = route.name;
              const distance = document.createElement("p");
              distance.textContent = `Full route: ${route.distance}`;
              const link = document.createElement("a");
              link.textContent = "View route details";
              link.href = `https://hiking.waymarkedtrails.org/#route?id=${route.id}&type=relation`;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              section.append(title, distance, link, trailDownloadButton({ source: 'osm', id: route.id, name: route.name }));
              content.append(section);
            }
            if (routes.length) {
              const note = document.createElement("p");
              note.textContent = "Routes near this point · Full route length, not a planned round trip. Source: Waymarked Trails / OpenStreetMap.";
              note.style.fontSize = "11px";
              content.append(note);
            }
          } catch {
            if (!controller.signal.aborted) content.textContent = "Trail information is unavailable. An internet connection is needed; tap the trail to retry.";
          } finally { clearTimeout(timeout); }
          return;
        }
        const { lng, lat } = e.lngLat;
        setGeoInfo({ loading: true, lngLat: [lng, lat] });

        if (over === "geology") {
          geologyRequestRef.current?.abort();
          const controller = new AbortController();
          geologyRequestRef.current = controller;
          const requestId = ++geologyRequestIdRef.current;
          try {
            const unit = renderedMacrostratUnit(map, e.point);
            const selected = parseMacrostratSelection({ data: unit ? [unit] : [] });
            const geology = await queryCombinedGeology(lat, lng, controller.signal, selected);
            if (!selected) geology.warnings.unshift("No visible geology unit at this point. Let the overlay load, then tap inside a colored area.");
            if (controller.signal.aborted || requestId !== geologyRequestIdRef.current) return;
            setGeoInfo({ loading: false, lngLat: [lng, lat], geology });
          } catch (error) {
            if (controller.signal.aborted || requestId !== geologyRequestIdRef.current) return;
            setGeoInfo({ loading: false, lngLat: [lng, lat], error: "Geologic unit information is temporarily unavailable." });
          }
        }

        if (over === "soil") {
          try {
            const d = await lookupSoil(lat, lng);
            if (d?.noData) {
              setGeoInfo({ loading: false, lngLat: [lng, lat], data: { Note: "No detailed SSURGO map unit covers this point. USDA coverage is primarily the United States and territories." } });
            } else {
              const info: Record<string, string> = {};
              if (d.mapUnit) info["Map Unit"] = d.mapUnit;
              if (d.soilSeries) info["Soil Series"] = d.soilSeries;
              if (d.taxClass) info["Taxonomic Class"] = d.taxClass;
              if (d.order) info["Order"] = d.order;
              if (d.suborder) info["Suborder"] = d.suborder;
              if (d.drainage) info["Drainage Class"] = d.drainage;
              if (d.slope != null) info["Slope (%)"] = String(d.slope);
              if (d.pctComponent != null) info["Composition"] = `${d.pctComponent}% of map unit`;
              setGeoInfo({ loading: false, lngLat: [lng, lat], data: info });
            }
          } catch {
            setGeoInfo({ loading: false, lngLat: [lng, lat], error: "Soil data unavailable for this location." });
          }
        }
      });
    });

    return () => {
      trailRequestRef.current?.abort();
      trailPopupRef.current?.remove();
      geologyRequestRef.current?.abort();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      if (popupRef.current) { try { popupRef.current.remove(); } catch {} popupRef.current = null; }
      if (mapRef.current) {
        try { mapRef.current.remove(); } catch {}
        mapRef.current = null;
      }
      mapLoadedRef.current = false;
    };
  }, []); // only once

  // ── BASE LAYER ─────────────────────────────────────────────────────────────
  useEffect(() => {
    baseLayerRef.current = baseLayer;
    if (!mapRef.current || !mapLoadedRef.current) return;
    applyBaseMap(mapRef.current, baseLayer);
  }, [baseLayer]);

  // ── TERRAIN ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!mapRef.current || !mapLoadedRef.current) return;
    try {
      if (terrain) {
        mapRef.current.setTerrain({ source: "terrain", exaggeration: 1.5 });
        mapRef.current.setMaxPitch(85);
        mapRef.current.easeTo({
          pitch: Math.max(mapRef.current.getPitch(), 62),
          bearing: mapRef.current.getBearing() === 0 ? -25 : mapRef.current.getBearing(),
          duration: 900,
          essential: true,
        });
      } else {
        mapRef.current.setTerrain(null);
        mapRef.current.setMaxPitch(60);
        mapRef.current.easeTo({ pitch: 0, bearing: 0, duration: 600, essential: true });
      }
    } catch {}
  }, [terrain]);

  // ── OVERLAY LAYER (dynamic add/remove — no map rebuild needed) ─────────────
  useEffect(() => {
    overlayLayerRef.current = overlayLayer;
    if (!mapRef.current || !mapLoadedRef.current) return;
    const map = mapRef.current;
    safeRemoveOverlays(map);
    if (overlayLayer !== "none") {
      safeAddOverlay(map, overlayLayer, geologyOpacityRef.current);
    }
  }, [overlayLayer]);

  // ── MARKERS ────────────────────────────────────────────────────────────────
  function placeMarkers(L: any, map: any) {
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    if (popupRef.current) { try { popupRef.current.remove(); } catch {} }

    const popup = new L.Popup({ closeButton: true, maxWidth: 260 });
    popupRef.current = popup;

    const currentFiltered = (allSamples || []).filter((s) =>
      datasetSelected(selectedFolderId, s.folderId, localDatasets)
    );

    const allCoords: [number, number][] = [];

    currentFiltered.forEach((sample) => {
      const coords = parseCoords((sample.fields as any)?.location);
      if (!coords) return;
      allCoords.push([coords[1], coords[0]]);

      const isFutureSite = (sample.fields as any)?.collectionStatus === "planned";
      const color = isFutureSite ? "#f59e0b" : TYPE_COLORS[sample.sampleType] || "#666";
      const label = getSampleLabel(sample);
      const letter = sample.sampleType === "water" ? "W" : sample.sampleType === "rock" ? "R" : sample.sampleType === "air" ? "A" : sample.sampleType === "other" ? String(label).charAt(0).toUpperCase() || "O" : "S";
      const dateStr = (sample.fields as any)?.collectionDate
        ? formatDateTime24((sample.fields as any).collectionDate)
        : "";
      const fields = sample.fields as any;
      const firstPhotoIndex = Array.isArray(fields?.media) ? fields.media.findIndex((item: any) => (item?.kind || item?.type) === "photo") : -1;
      const firstMedia = firstPhotoIndex >= 0 ? fields.media[firstPhotoIndex] : null;
      const photoHtml = firstMedia || fields?.photo
        ? `<img alt="Sample photo" style="width:100%;height:140px;object-fit:cover;border-radius:6px;margin-bottom:8px;"/>` : "";

      const el = document.createElement("div");
      el.innerHTML = isFutureSite
        ? `<div aria-label="Future sample site" style="background:${color};border-radius:50%;width:20px;height:20px;border:3px solid white;box-shadow:0 2px 7px rgba(0,0,0,0.4);cursor:pointer;"></div>`
        : `<svg width="34" height="42" viewBox="0 0 34 42" style="display:block;cursor:pointer;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))" aria-hidden="true"><path d="M17 40 L5 25 A15 15 0 1 1 29 25 Z" fill="${color}" stroke="white" stroke-width="2"/><text x="17" y="22" text-anchor="middle" fill="white" font-size="14" font-weight="700" font-family="system-ui">${escapeHtml(letter)}</text></svg>`;
      const marker = new L.Marker({ element: el, anchor: isFutureSite ? "center" : "bottom", offset: isFutureSite ? [0, 0] : [0, 1] }).setLngLat([coords[1], coords[0]]).addTo(map);

      el.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        if (exportModeRef.current) return;
        popup
          .setLngLat([coords[1], coords[0]])
          .setHTML(`
            <div style="font-family:system-ui,sans-serif;min-width:180px;">
              ${photoHtml}
              <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                <span style="background:${color};color:white;border-radius:4px;padding:2px 8px;font-size:11px;font-weight:600;">${label}</span>
                <strong style="font-size:13px;">${sample.sampleId}</strong>
              </div>
              ${dateStr ? `<div style="font-size:11px;color:#666;margin-bottom:3px;">📅 ${dateStr}</div>` : ""}
              <div style="font-size:11px;color:#666;">📍 ${formatCoord(coords[0])}, ${formatCoord(coords[1])}</div>
              <a href="/sample/${sample.id}" style="display:block;margin-top:10px;background:${color};color:white;text-align:center;border-radius:6px;padding:5px;font-size:12px;text-decoration:none;font-weight:600;">View Sample →</a>
            </div>
          `)
          .addTo(map);
        const image = popup.getElement().querySelector("img");
        if (image) {
          void (async () => {
            const key = firstMedia?.localKey || firstMedia?.storageKey;
            const local = key ? await getStoredMediaDataUrl(key).catch(() => null) : null;
            const previewUrl = local || firstMedia?.dataUrl || firstMedia?.cloudUrl || (!firstMedia ? fields?.photo : undefined)
              || (firstMedia?.storageKey?.startsWith("media/") ? await resolveSampleMediaUrl(firstMedia.storageKey) : null);
            if (typeof previewUrl === "string" && /^(data:image\/|blob:|https?:)/i.test(previewUrl) && image.isConnected) image.src = previewUrl;
          })().catch(() => { if (image.isConnected) image.alt = "Photo unavailable offline"; });
          const photoFrame = document.createElement("div"); photoFrame.style.position = "relative";
          image.before(photoFrame); photoFrame.append(image);
          const showPhoto = (read = false) => setLocation(`/sample/${sample.id}?photo=${Math.max(0, firstPhotoIndex)}${read ? "&label=read" : ""}`);
          image.style.cursor = "pointer";
          image.setAttribute("role", "button"); image.setAttribute("tabindex", "0"); image.setAttribute("aria-label", "View sample photo");
          image.addEventListener("click", () => showPhoto());
          image.addEventListener("keydown", (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); showPhoto(); } });
          const caption = firstMedia ? firstMedia.caption : fields?.photoCaption;
          if (caption) {
            const button = document.createElement("button"); button.type = "button";
            button.textContent = caption; button.setAttribute("aria-label", "Read full photo label");
            button.style.cssText = "position:absolute;bottom:8px;left:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;background:#000b;color:white;font-size:11px;line-height:14px;width:100%;text-align:left;padding:3px 5px;";
            button.addEventListener("click", () => showPhoto(true)); image.after(button);
          }
        }
      });

      markersRef.current.push(marker);
    });

    const currentMeasurements = measurements.filter((measurement) =>
      datasetSelected(selectedFolderId, measurement.datasetId, localDatasets)
    );
    currentMeasurements.forEach((measurement) => {
      const coords = measurementCoords(measurement);
      if (!coords) return;
      allCoords.push([coords[1], coords[0]]);

      const isLineation = measurement.measurementType === "lineation";
      const bearing = isLineation
        ? measurement.trendDegrees ?? 0
        : Number.isFinite(measurement.strikeDegrees)
          ? measurement.strikeDegrees!
          : Number.parseFloat(measurement.strike) || 0;
      const el = document.createElement("button");
      el.type = "button";
      el.setAttribute("aria-label", `${isLineation ? "Lineation" : "Strike and dip"} measurement ${measurement.label || measurement.strike}`);
      el.style.cssText = "width:42px;height:42px;border:0;background:transparent;padding:0;cursor:pointer;filter:drop-shadow(0 2px 3px rgba(0,0,0,.55));";
      el.innerHTML = `
        <svg viewBox="0 0 42 42" width="42" height="42" aria-hidden="true">
          <g transform="rotate(${bearing} 21 21)">
            <path d="${isLineation ? "M21 34V8 M15 14L21 8L27 14" : "M21 7V35 M21 21H34"}" fill="none" stroke="#dbeafe" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="${isLineation ? "M21 34V8" : "M21 7V35"}" fill="none" stroke="${isLineation ? "#3b82f6" : "#60a5fa"}" stroke-width="3.5" stroke-linecap="round"/>
            <path d="${isLineation ? "M15 14L21 8L27 14" : "M21 21H34"}" fill="none" stroke="#fbbf24" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
        </svg>`;
      const marker = new L.Marker({ element: el, anchor: "center", rotationAlignment: "map" })
        .setLngLat([coords[1], coords[0]])
        .addTo(map);
      el.addEventListener("click", (event: Event) => {
        event.stopPropagation();
        if (exportModeRef.current) return;
        popup
          .setLngLat([coords[1], coords[0]])
          .setHTML(`
            <div style="font-family:system-ui,sans-serif;min-width:190px;">
              ${measurement.photo || measurement.photoLocalKey || measurement.photoKey ? '<img alt="Measurement photo" style="width:100%;height:140px;object-fit:cover;border-radius:6px;margin-bottom:8px;"/>' : ""}
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                <span style="color:#60a5fa;font-size:22px;font-weight:800;">${isLineation ? "↑" : "⊢"}</span>
                <div><strong style="font-size:13px;">${escapeHtml(measurement.label || (isLineation ? "Lineation" : "Strike & Dip"))}</strong><div style="font-size:10px;color:#7c3aed;font-weight:700;text-transform:uppercase;">Structural measurement</div></div>
              </div>
              ${isLineation
                ? `<div style="font-size:12px;margin-bottom:4px;"><strong>Azimuth:</strong> ${Math.round(measurement.trendDegrees ?? 0)}° &nbsp; <strong>Plunge:</strong> ${Math.round(measurement.plungeDegrees ?? 0)}°</div>`
                : `<div style="font-size:12px;margin-bottom:4px;"><strong>Strike:</strong> ${escapeHtml(measurement.strike)} &nbsp; <strong>Dip:</strong> ${escapeHtml(measurement.dip)}</div>`}
              ${!isLineation && measurement.dipDir ? `<div style="font-size:11px;color:#666;margin-bottom:4px;"><strong>Dip direction:</strong> ${escapeHtml(measurement.dipDir)}</div>` : ""}
              ${measurement.featureType ? `<div style="font-size:11px;color:#666;margin-bottom:4px;"><strong>Feature:</strong> ${escapeHtml(measurement.featureType)}</div>` : ""}
              <div style="font-size:11px;color:#666;">📍 ${formatCoord(coords[0])}, ${formatCoord(coords[1])}</div>
              <a href="/strike-dip" style="display:block;margin-top:10px;background:#7c3aed;color:white;text-align:center;border-radius:6px;padding:6px;font-size:12px;text-decoration:none;font-weight:600;">View Measurements →</a>
            </div>`)
          .addTo(map);
        const image = popup.getElement().querySelector("img") as HTMLImageElement | null;
        if (image) {
          void (async () => {
            const local = measurement.photoLocalKey ? await getStoredMediaDataUrl(measurement.photoLocalKey).catch(() => null) : null;
            const url = local || measurement.photo || (measurement.photoKey ? await resolveSampleMediaUrl(measurement.photoKey) : null);
            if (url && image.isConnected) image.src = url;
          })().catch(() => { if (image.isConnected) image.alt = "Photo unavailable offline"; });
        }
      });
      markersRef.current.push(marker);
    });

    // Refresh marker data without resetting a view the user has chosen.
    if (new URLSearchParams(window.location.search).has('track') || !fitMarkersRequested.current || exportModeRef.current || !allCoords.length) return;
    fitMarkersRequested.current = false;
    if (allCoords.length === 1) {
      map.flyTo({ center: allCoords[0], zoom: 13 });
    } else if (allCoords.length > 1) {
      const lngs = allCoords.map((c) => c[0]);
      const lats = allCoords.map((c) => c[1]);
      map.fitBounds(
        [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
        { padding: 80 }
      );
    }
  }

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let cancelled = false;
    let onLoad: (() => void) | undefined;
    import("maplibre-gl").then((L) => {
      registerGeologyProtocol(L);
      if (cancelled || mapRef.current !== map) return;
      if (mapLoadedRef.current) placeMarkers(L, map);
      else {
        onLoad = () => { if (!cancelled && mapRef.current === map) placeMarkers(L, map); };
        map.once("style.load", onLoad);
      }
    });
    return () => { cancelled = true; if (onLoad) map.off("style.load", onLoad); };
  }, [allSamples, measurements, selectedFolderId, localDatasets, prismMap]);

  function focusSample(coords: [number, number]) {
    fitMarkersRequested.current = false;
    setSelectedFolderId("all");
    setSampleSearch("");
    setAddressLookupError("");
    if (!mapRef.current) return;
    mapRef.current.flyTo({
      center: [coords[1], coords[0]],
      zoom: terrain ? 14 : Math.max(mapRef.current.getZoom?.() ?? 0, 16),
      pitch: terrain ? 64 : 0,
      bearing: terrain ? -25 : 0,
      essential: true,
    });
  }

  function focusAddress(result: GeocodeResult) {
    fitMarkersRequested.current = false;
    setSelectedFolderId("all");
    setSampleSearch("");
    setAddressSuggestions([]);
    setAddressLookupError("");
    mapRef.current?.flyTo({
      center: [result.lng, result.lat],
      zoom: terrain ? 13.5 : 16,
      pitch: terrain ? 64 : 0,
      bearing: terrain ? -25 : 0,
      essential: true,
    });
  }

  async function handleMapSearch(event?: React.FormEvent) {
    event?.preventDefault();
    const query = sampleSearch.trim();
    if (!query || !mapRef.current) return;

    const exactSample = searchableSamples.find(({ sample }) =>
      String(sample.sampleId || "").toLowerCase() === query.toLowerCase()
    );
    if (exactSample?.coords) {
      focusSample(exactSample.coords);
      return;
    }

    setAddressLookupLoading(true);
    setAddressLookupError("");
    try {
      const result = await geocodeAddress(query);
      if (!result) {
        setAddressLookupError("Address not found.");
        return;
      }
      focusAddress(result);
    } catch {
      setAddressLookupError("Address lookup failed.");
    } finally {
      setAddressLookupLoading(false);
    }
  }

  const handleGoogleEarth = async () => {
    if (earthBusy) return;
    setEarthBusy(true); setEarthMessage(""); setEarthError("");
    try {
      const points: EarthPoint[] = samplesWithCoords.map(sample => {
        const fields = sample.fields as any;
        const [latitude, longitude] = parseCoords(fields?.location)!;
        return {
          name: sample.sampleId || getSampleLabel(sample),
          description: [getSampleLabel(sample), fields?.collectionStatus === "planned" ? "Future sample site" : "", sample.notes || ""].filter(Boolean).join("\n"),
          latitude, longitude,
          color: fields?.collectionStatus === "planned" ? "#f59e0b" : TYPE_COLORS[sample.sampleType] || "#666666",
        };
      });
      for (const measurement of measurementsWithCoords) {
        const [latitude, longitude] = measurementCoords(measurement)!;
        const lineation = measurement.measurementType === "lineation";
        points.push({
          name: measurement.label || (lineation ? "Lineation" : "Strike / Dip"),
          description: [lineation ? `Azimuth: ${measurement.trendDegrees ?? ""}°; plunge: ${measurement.plungeDegrees ?? ""}°` : `Strike: ${measurement.strike}; dip: ${measurement.dip}`, measurement.notes || ""].filter(Boolean).join("\n"),
          latitude, longitude, color: "#60a5fa",
        });
      }
      const selectedTracks = tracks.filter(track => overlayLayer === "trails" || (track.visible && datasetSelected(selectedFolderId, track.datasetId, localDatasets)));
      const result = await openGoogleEarth(buildGoogleEarthKml(points, selectedTracks));
      setEarthMessage(result === "chooser"
        ? "Choose Google Earth to open this snapshot. If it is not listed, save the KML file and import it from Google Earth."
        : "KML file saved. Open Google Earth and import the file to view your selected points and tracks.");
    } catch (error: any) {
      if (error?.name !== "AbortError" && !/cancel/i.test(error?.message || "")) setEarthError(error?.message || "Could not prepare the Google Earth file.");
    } finally { setEarthBusy(false); }
  };

  return (
    <Layout lockPageScroll={mapFullScreen}>
      <div className="min-w-0 flex flex-col gap-4 mb-4">
        <div className="flex min-w-0 flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold font-display flex items-center gap-3">
              <MapPin className="text-primary w-8 h-8" />
              Geological Map
            </h1>
            <p className="text-muted-foreground mt-1">
              {samplesWithCoords.length} sample{samplesWithCoords.length !== 1 ? "s" : ""} and {measurementsWithCoords.length} structural measurement{measurementsWithCoords.length !== 1 ? "s" : ""} plotted
              {selectedFolderId !== "all" && (
                <span className="ml-1">from <strong>{datasetSelectionLabel(selectedFolderId, datasetChoices, localDatasets)}</strong></span>
              )}
            </p>
          </div>
          <div className={isIos ? "flex w-full min-w-0 flex-col gap-2" : "flex min-w-0 max-w-full flex-col sm:flex-row sm:flex-wrap gap-2"}>
            <div className={isIos ? "grid w-full min-w-0 grid-cols-2 gap-2" : "contents"}>
              <Button className={isIos ? "h-auto min-h-11 min-w-0 whitespace-normal px-1 py-2 text-xs leading-tight" : undefined} onClick={startMapExport} disabled={exportBusy || exportMode}>Export</Button>
              <Button className={isIos ? "h-auto min-h-11 min-w-0 whitespace-normal px-1 py-2 text-xs leading-tight" : undefined} variant="outline" onClick={handleGoogleEarth} disabled={earthBusy}>{earthBusy ? "Preparing…" : "Open in Google Earth"}</Button>
            </div>
            <form className="relative" onSubmit={handleMapSearch}>
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              <Input
                value={sampleSearch}
                onChange={(e) => { setSampleSearch(e.target.value); setAddressLookupError(""); }}
                placeholder="Find sample or address..."
                className="h-9 pl-8 pr-9 w-full sm:w-64 bg-card"
              />
              <button
                type="submit"
                disabled={addressLookupLoading || !sampleSearch.trim()}
                className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                title="Search map"
              >
                {addressLookupLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
              </button>
              {(searchMatches.length > 0 || addressSuggestions.length > 0 || suggestionsLoading) && (
                <div className="absolute right-0 top-10 z-30 w-full sm:w-72 bg-card border border-border rounded-lg shadow-lg overflow-hidden">
                  {searchMatches.length > 0 && <div className="bg-muted/60 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Samples</div>}
                  {searchMatches.map(({ sample, coords }) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => coords && focusSample(coords)}
                      className="w-full text-left px-3 py-2 hover:bg-muted transition-colors border-b border-border/50 last:border-b-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-sm truncate">{sample.sampleId}</span>
                        <span className="text-xs text-muted-foreground shrink-0">{formatCoord(coords![0])}, {formatCoord(coords![1])}</span>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{getSampleLabel(sample)}</p>
                    </button>
                  ))}
                  {(addressSuggestions.length > 0 || suggestionsLoading) && <div className="bg-muted/60 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Address options</div>}
                  {suggestionsLoading && <div className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Finding matching places…</div>}
                  {!suggestionsLoading && addressSuggestions.map((result, index) => (
                    <button key={`${result.lat}-${result.lng}-${index}`} type="button" onClick={() => focusAddress(result)} className="flex w-full items-start gap-2 border-b border-border/50 px-3 py-2.5 text-left transition-colors last:border-b-0 hover:bg-muted">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span className="text-xs leading-4 text-foreground">{result.label}</span>
                    </button>
                  ))}
                </div>
              )}
              {addressLookupError && (
                <div className="absolute right-0 top-10 z-30 w-full sm:w-72 rounded-lg border border-destructive/20 bg-card px-3 py-2 text-xs text-destructive shadow-lg">
                  {addressLookupError}
                </div>
              )}
            </form>
            <div className="grid w-full min-w-0 grid-cols-2 gap-2">
              <div className="min-w-0 [&>button]:w-full">
                <DatasetMultiSelect options={datasetChoices} identities={localDatasets} value={selectedFolderId} onChange={selection => { fitMarkersRequested.current = true; setSelectedFolderId(selection); }} />
              </div>
              <div className="relative min-w-0 w-full">
                <select
                  aria-label="Overlays"
                  className="w-full min-w-0 max-w-full flex items-center pl-8 pr-4 h-10 rounded-lg border border-border bg-card text-sm font-medium shadow-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none"
                  value={overlayLayer}
                  onChange={(e) => { setOverlayLayer(e.target.value as OverlayLayer); setGeoInfo(null); }}
                >
                  <option value="none">No Overlay</option>
                  <option value="geology">Regional Geology</option>
                  <option value="soil">Soil Types</option>
                  <option value="prism">PRISM Climate Data</option>
                  <option value="faults">Active Faults</option>
                  <option value="trails">Hiking Trails and Tracks</option>
                </select>
                <Layers className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {earthError && <p role="alert" className="text-sm text-destructive">{earthError}</p>}
        {earthMessage && <div role="status" className="rounded-lg border bg-card p-3 text-sm">
          {earthMessage}{" "}
          <a href="https://earth.google.com/web/" target="_blank" rel="noopener noreferrer" className="text-primary underline">Open Google Earth</a>
          <p className="mt-1 text-xs text-muted-foreground">Exports selected records and saved tracks, including those outside the current screen. Background maps, overlay services, and photos are not included. This copy does not update automatically.</p>
        </div>}
        {/* Controls */}
        <div className="flex flex-wrap gap-3 items-center">
          {/* Base layer */}
          <div className="flex w-full min-w-0 items-center gap-1 bg-card border border-border rounded-lg p-1 shadow-sm sm:w-auto">
            {(["satellite", "street", "topographic"] as const).map((bl) => (
              <button
                key={bl}
                title={bl === "topographic" && TOPOGRAPHIC_MAP.onlineOnly ? "Worldwide topographic map · online only" : undefined}
                onClick={() => setBaseLayer(bl)}
                className={`flex min-w-0 flex-1 items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-xs font-medium transition-all sm:flex-none sm:gap-1.5 sm:px-3 sm:text-sm ${baseLayer === bl ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}
              >
                {bl === "satellite" ? <Satellite className="w-3.5 h-3.5" /> : bl === "topographic" ? <Mountain className="w-3.5 h-3.5" /> : <MapIcon className="w-3.5 h-3.5" />}
                {bl === "topographic" ? TOPOGRAPHIC_MAP.label : bl.charAt(0).toUpperCase() + bl.slice(1)}
              </button>
            ))}
          </div>

          {/* Terrain */}
          <button
            onClick={() => setTerrain((enabled) => !enabled)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-all shadow-sm ${terrain ? "bg-accent text-accent-foreground border-accent" : "bg-card border-border text-muted-foreground hover:text-foreground"}`}
          >
            <Mountain className="w-3.5 h-3.5" />
            {terrain ? "3D Terrain" : "2D Map"}
          </button>

          {overlayLayer === "geology" && (
            <label className="flex min-w-36 items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm">
              Geology opacity
              <input aria-label="Geology opacity" type="range" min="0" max="1" step="0.05" value={geologyOpacity} onChange={(event) => setGeologyOpacity(Number(event.target.value))} className="w-20 accent-primary" />
              <span className="w-8 tabular-nums">{Math.round(geologyOpacity * 100)}%</span>
            </label>
          )}

          {/* Insert Map Layer */}
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              setNewLayerName(""); setNewLayerColor("#e63946");
              setNewLayerGeoJson(null); setNewLayerFileName(""); setNewLayerFileSummary(""); setNewLayerError("");
              setLayerModalOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Insert Map Layer
          </Button>

          {/* Legend */}
          <div className="flex min-w-0 gap-3 ml-auto flex-wrap">
            {Object.entries(TYPE_COLORS)
              .filter(([type]) => type !== "air" || hasLegacyAirSamples)
              .map(([type, color]) => (
              <div key={type} className="flex items-center gap-1.5 text-sm">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: color }} />
                <span className="text-muted-foreground">{TYPE_LABELS[type]}</span>
              </div>
            ))}
            <div className="flex items-center gap-1.5 text-sm">
              <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
                <path d="M10 2v16" fill="none" stroke="#60a5fa" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M10 10h8" fill="none" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <span className="text-muted-foreground">Strike/Dip</span>
            </div>
          </div>
        </div>

        {customLayers.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {customLayers.map((layer) => (
              <div
                key={layer.id}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium"
                style={{ borderColor: layer.color + "99", backgroundColor: layer.color + "18" }}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: layer.color }} />
                <span>{layer.name}</span>
                <button
                  onClick={() => {
                    if (!requireAccountForSave(authData?.user, setLocation, "/map")) return;
                    if (!confirm(`Remove the "${layer.name}" layer?`)) return;
                    deleteCustomLayer(layer.id);
                  }}
                  className="ml-0.5 text-muted-foreground hover:text-destructive transition-colors"
                  title="Remove layer"
                >
                  <XIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {prismMap && <TrackOverlay map={prismMap} selection={selectedFolderId} identities={localDatasets} showAll={overlayLayer === "trails"} />}
        {overlayLayer === "faults" && prismMap && <FaultOverlay map={prismMap} exportMode={exportMode} />}
        {overlayLayer === "prism" && prismMap && <PrismOverlay map={prismMap} exportMode={exportMode} />}

        <MapConnectivity map={prismMap} />
        {overlayLayer === "geology" && <GeologyOfflineStatus map={prismMap} />}
        {overlayLayer !== "none" && overlayLayer !== "prism" && overlayLayer !== "faults" && (
          <div className="text-xs text-muted-foreground bg-card border border-border rounded-lg px-3 py-2 flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-primary shrink-0" />
            {overlayLayer === "geology"
              ? "Click anywhere to get rock formation and geological age data."
              : overlayLayer === "trails" ? "Green: your recorded and downloaded tracks. Blue: general trails. Zoom in for smaller U.S. trails; tap a trail or track for details." : "Click a visible USDA soil map unit to get SSURGO classification data (US coverage)."}
          </div>
        )}

      </div>

      {/* Map + info panel */}
      {exportMode && (
        <div className="mb-3 rounded-xl border border-border bg-card p-3 space-y-2">
          <p className="text-sm">Pan and zoom the map to frame your picture, then select Preview image.</p>
          <div className="flex gap-2">
            <Button onClick={prepareMapExport} disabled={exportBusy}>{exportBusy ? "Preparing…" : "Preview image"}</Button>
            <Button variant="outline" disabled={exportBusy} onClick={() => { setExportMode(false); setExportError(""); }}>Cancel</Button>
          </div>
          {exportError && !exportImage && <p role="alert" className="text-sm text-destructive">{exportError}</p>}
        </div>
      )}
      <div
        className={mapFullScreen ? "geofield-map-frame geofield-fullscreen-map fixed bottom-0 z-[90] flex min-w-0 overflow-hidden overscroll-none bg-background" : "geofield-map-frame relative flex min-w-0 max-w-full gap-4"}
        style={{
          ...(mapFullScreen ? fullScreenInsets : {}),
          height: mapFullScreen ? undefined : "calc(100dvh - 320px)",
          minHeight: mapFullScreen ? 0 : "400px",
        }}
      >
        {geoInfo && (
          <div className="absolute bottom-3 left-3 right-3 max-h-[55%] min-w-0 break-words bg-card border border-border rounded-2xl shadow-lg overflow-y-auto overscroll-contain p-5 space-y-3 z-20 sm:static sm:max-h-full sm:w-72 sm:shrink-0">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold font-display text-sm flex items-center gap-2">
                <Layers className="w-4 h-4 text-primary" />
                {overlayLayer === "geology" ? "Rock Formation" : overlayLayer === "trails" ? "Trail Info" : "Soil Data"}
              </h3>
              <button aria-label="Close map details" onClick={() => setGeoInfo(null)} className="flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground text-lg leading-none">×</button>
            </div>
            {geoInfo.lngLat && (
              <p className="text-xs text-muted-foreground">📍 {formatCoord(geoInfo.lngLat[1])}, {formatCoord(geoInfo.lngLat[0])}</p>
            )}
            {geoInfo.loading && (
              <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-4 bg-muted animate-pulse rounded" />)}</div>
            )}
            {geoInfo.error && <p className="text-sm text-destructive">{geoInfo.error}</p>}
            {overlayLayer === "geology" && !geoInfo.loading && !geoInfo.error && (
              geoInfo.geology && <CombinedGeologyInfo geology={geoInfo.geology} />
            )}
            {overlayLayer !== "geology" && geoInfo.data && !geoInfo.loading && (
              <div className="space-y-2.5">
                {Object.entries(geoInfo.data).map(([k, v]) => (
                  <div key={k}>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{k}</p>
                    <p className="text-sm text-foreground mt-0.5">{v || "—"}</p>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground pt-2 border-t border-border">
                  Source: USDA SSURGO
                </p>
              </div>
            )}
          </div>
        )}
        <div className="relative isolate min-h-0 min-w-0 flex-1 overflow-hidden [contain:paint]">
          <div ref={mapContainerRef} className={`maplibregl-map h-full w-full overflow-hidden border border-border shadow-lg ${mapFullScreen ? "rounded-none" : "rounded-2xl"}`} />
          {!exportMode && <button type="button" onClick={() => { setGeoInfo(null); if (!mapFullScreen) scrollBeforeFullScreen.current = document.getElementById("geofield-page-scroll")?.scrollTop ?? 0; setMapFullScreen((value) => !value); }} className="absolute left-3 top-3 z-[110] flex min-h-11 touch-manipulation items-center gap-2 rounded-lg border border-border bg-card/95 px-3 py-2 text-sm font-semibold text-foreground shadow-lg backdrop-blur transition-colors hover:bg-muted" title={mapFullScreen ? "Return to normal map size" : "Make map full screen"} aria-label={mapFullScreen ? "Exit full-screen map" : "Open full-screen map"}>
            {mapFullScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            {mapFullScreen ? "Exit Full Screen" : "Full Screen"}
          </button>}
          {exportBusy && <div className="absolute inset-0 z-[120] cursor-wait bg-black/10" aria-label="Preparing map image" />}
          {terrain && (
            <div className="pointer-events-none absolute bottom-7 left-3 right-3 mx-auto w-fit max-w-[calc(100%-1.5rem)] rounded-lg bg-black/65 px-3 py-1.5 text-center text-xs text-white shadow backdrop-blur-sm">
              Two-finger drag tilts · twist rotates · use the right-side arrows to tilt and rotate
            </div>
          )}
        </div>
      </div>

      {exportImage && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Map export preview">
          <div className="w-full max-w-3xl rounded-xl bg-card p-4 space-y-3 max-h-[90dvh] overflow-auto">
            <h2 className="text-lg font-semibold">Map export preview</h2>
            <img src={exportImage.url} alt="Map image ready to export" className="max-h-[60dvh] w-full object-contain" />
            <p className="text-sm text-muted-foreground">Save as a PNG picture. On iPhone, choose Save to Files in the share menu.</p>
            {exportError && <p role="alert" className="text-sm text-destructive">{exportError}</p>}
            <div className="flex gap-2">
              <Button disabled={exportBusy} onClick={saveMapExport}>Save image</Button>
              <Button disabled={exportBusy} variant="outline" onClick={() => { setExportImage(null); setExportError(""); }}>Adjust map</Button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden file input for custom map layer upload */}
      <input
        ref={layerFileInputRef}
        type="file"
        accept={SUPPORTED_LAYER_ACCEPT}
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          e.target.value = "";
          setNewLayerFileName(file.name);
          setNewLayerFileSummary("");
          try {
            const parsed = await parseCustomLayerFile(file);
            setNewLayerGeoJson(parsed.geojson);
            setNewLayerFileSummary(`${parsed.kind} · ${parsed.featureCount} feature${parsed.featureCount === 1 ? "" : "s"}`);
            setNewLayerError("");
          } catch (error) {
            setNewLayerGeoJson(null);
            setNewLayerError(error instanceof Error ? error.message : "Invalid map layer file. Please check the file and try again.");
          }
        }}
      />

      {/* Insert Map Layer modal */}
      {layerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-card rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg flex items-center gap-2">
                <Layers className="w-5 h-5 text-primary" />
                Insert Map Layer
              </h2>
              <button
                type="button"
                onClick={() => setLayerModalOpen(false)}
                className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Close map layer popup"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              Upload a GeoJSON, KML, GPX, CSV, or TSV file to overlay on the map. CSV files need latitude and longitude columns.
            </p>

            <div className="space-y-1">
              <Label className="text-xs">Layer Name</Label>
              <Input
                value={newLayerName}
                onChange={(e) => setNewLayerName(e.target.value)}
                placeholder="e.g. Fault lines, Sample zones, Survey boundary"
                className="h-9"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Layer Color</Label>
              <div className="flex gap-2 flex-wrap">
                {["#e63946","#2d7dd2","#06d6a0","#ffd166","#9b5de5","#f77f00","#4cc9f0","#8b5e3c"].map((c) => (
                  <button
                    key={c}
                    onClick={() => setNewLayerColor(c)}
                    className={`w-8 h-8 rounded-full border-2 transition-all ${newLayerColor === c ? "border-foreground scale-110 shadow-md" : "border-transparent hover:scale-105"}`}
                    style={{ backgroundColor: c }}
                    title={c}
                  />
                ))}
                <input
                  type="color"
                  value={newLayerColor}
                  onChange={(e) => setNewLayerColor(e.target.value)}
                  className="w-8 h-8 rounded-full border-2 border-border cursor-pointer"
                  title="Custom color"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Map Layer File</Label>
              <button
                type="button"
                onClick={() => layerFileInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-2 py-6 border-2 border-dashed border-border rounded-xl hover:border-primary transition-colors text-muted-foreground hover:text-primary"
              >
                {newLayerFileName ? (
                  <>
                    <p className="text-sm font-medium text-foreground">{newLayerFileName}</p>
                    {newLayerFileSummary && <p className="text-xs text-muted-foreground">{newLayerFileSummary}</p>}
                  </>
                ) : (
                  <>
                    <Upload className="w-6 h-6" />
                    <p className="text-sm">Click to upload .geojson, .kml, .gpx, .csv, or .tsv</p>
                  </>
                )}
              </button>
            </div>

            {newLayerError && (
              <p className="text-sm text-destructive">{newLayerError}</p>
            )}

            <div className="flex gap-3 pt-1">
              <Button
                className="flex-1"
                disabled={!newLayerName.trim() || !newLayerGeoJson}
                onClick={() => {
                  if (!newLayerName.trim() || !newLayerGeoJson) return;
                  if (!requireAccountForSave(authData?.user, setLocation, "/map")) return;
                  const layer: CustomMapLayer = {
                    id: crypto.randomUUID(),
                    name: newLayerName.trim(),
                    color: newLayerColor,
                    geojson: newLayerGeoJson,
                    createdAt: new Date().toISOString(),
                  };
                  addCustomLayer(layer);
                  setLayerModalOpen(false);
                  setNewLayerGeoJson(null);
                  setNewLayerFileName("");
                  setNewLayerFileSummary("");
                }}
              >
                Add to Map
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => setLayerModalOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
