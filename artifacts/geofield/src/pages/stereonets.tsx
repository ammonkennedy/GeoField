import { Stereonet3DPlot } from "@/components/Stereonet3DPlot";
import { DEFAULT_NET_CAMERA } from "@/lib/stereonet/view3d";
import { StructureTypeSelect } from "@/components/StructureTypeSelect";
import { useGetFolders } from "@workspace/api-client-react";
import { DatasetMultiSelect } from "@/components/DatasetMultiSelect";
import {
  datasetOptions,
  datasetSelected,
  type DatasetSelection,
} from "@/lib/dataset-selection";
import {
  getLocalDatasets,
  getVisibleLocalDatasets,
  LOCAL_DATASETS_UPDATED_EVENT,
} from "@/lib/local-datasets";
import {
  importMeasurementDatasets,
} from "@/lib/stereonet/dataset-import";
import { useEffect, useMemo, useRef, useState } from "react";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { StereonetPlot } from "@/components/StereonetPlot";
import {
  measurementVector,
  newStereonet,
  automaticStereonetPlot,
  type Stereonet,
} from "@/lib/stereonet/model";
import { greatCircle, girdle } from "@/lib/stereonet/math";
import { exportStereonet } from "@/lib/stereonet/export";
import {
  loadMeasurements,
  STRIKE_DIP_UPDATED_EVENT,
  type StrikeDipMeasurement,
} from "@/lib/strike-dip-measurements";
const input =
  "w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
const panel = "rounded-xl border bg-card p-4 space-y-3";
export default function StereonetsPage() {
  const { data: cloudDatasets } = useGetFolders();
  const [localDatasets, setLocalDatasets] = useState(getLocalDatasets);
  const [datasetSelection, setDatasetSelection] = useState<DatasetSelection>(
    [],
  );
  const [net, setNet] = useState<Stereonet | null>(null);
  const [error, setError] = useState("");
  const [existing, setExisting] = useState<StrikeDipMeasurement[]>([]);
  const [feature, setFeature] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [showData, setShowData] = useState(false);
  const [showCylindricalFit, setShowCylindricalFit] = useState(false);
  const [view3D, setView3D] = useState(false);
  const [camera, setCamera] = useState(DEFAULT_NET_CAMERA);
  const svgRef = useRef<SVGSVGElement>(null);
  const sourceDatasets = [
    ...(cloudDatasets ?? []),
    ...getVisibleLocalDatasets(localDatasets, cloudDatasets),
  ];
  const sourceOptions = datasetOptions(
    sourceDatasets,
    localDatasets,
    existing.map((m) => m.datasetId),
  ).filter((o) => o.count > 0);
  const selectedCount = existing.filter((m) =>
    datasetSelected(datasetSelection, m.datasetId, localDatasets),
  ).length;
  function plotDatasets() {
    try {
      const base = newStereonet("Measurement projects");
      if (net) {
        base.display = net.display;
        base.grid = net.grid;
      }
      const next = importMeasurementDatasets(
        base,
        existing,
        sourceDatasets,
        localDatasets,
        datasetSelection,
      );
      setNet(next);
      setFeature(null);
      setError("");
    } catch (e) {
      setError(`Could not plot selected projects. ${(e as Error).message}`);
    }
  }

  function refresh() {
    try {
      setLocalDatasets(getLocalDatasets());
      setExisting(loadMeasurements());
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    refresh();
    window.addEventListener(LOCAL_DATASETS_UPDATED_EVENT, refresh);
    window.addEventListener(STRIKE_DIP_UPDATED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(LOCAL_DATASETS_UPDATED_EVENT, refresh);
      window.removeEventListener(STRIKE_DIP_UPDATED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  const plotted = useMemo(
    () => (net ? automaticStereonetPlot(net, feature) : null),
    [net, feature],
  );
  const display = net?.display;
  const plottedItems = plotted?.items;
  const cylindricalFit = useMemo(() => {
    if (!showCylindricalFit || !plottedItems || display === "planes") return null;
    const poles = plottedItems.filter((m) => m.kind === "plane").map(measurementVector);
    if (poles.length === 0) return null;
    if (poles.length < 3) return { message: "At least three poles are needed for a cylindrical fit." };
    try {
      const { strike, dip } = girdle(poles);
      return { curve: greatCircle(strike, dip) };
    } catch {
      return { message: "The poles need more varied orientations for a cylindrical fit." };
    }
  }, [showCylindricalFit, display, plottedItems]);
  async function download(format: "png" | "pdf" | "csv") {
    if (!plotted || !svgRef.current) return;
    setBusy(true);
    try {
      await exportStereonet(plotted.net, svgRef.current, format, plotted.items);
      setError("");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Layout>
      <div className="mx-auto max-w-5xl space-y-4 pb-8 min-w-0">
        <h1 className="text-3xl font-bold">Stereographs</h1>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <div className={panel}>
          <h2 className="font-semibold">Plot measurement projects</h2>
          <DatasetMultiSelect
            options={sourceOptions}
            identities={localDatasets}
            value={datasetSelection}
            onChange={setDatasetSelection}
          />
          <Button disabled={!selectedCount} onClick={plotDatasets}>
            Plot selected projects
          </Button>
          {!sourceOptions.length && (
            <p className="text-sm text-muted-foreground">
              No saved structural measurements are available yet. Synced
              measurements and measurements saved offline appear here.
            </p>
          )}
        </div>
        {net && plotted && (
          <>
            <div className={panel}>
              <div className="flex flex-wrap gap-3">
                <label className="text-sm">
                  Planes
                  <select
                    aria-label="Plane display"
                    className={input}
                    value={net.display}
                    onChange={(e) =>
                      setNet({
                        ...net,
                        display: e.target.value as Stereonet["display"],
                      })
                    }
                  >
                    <option value="both">Great circles and poles</option>
                    <option value="poles">Poles</option>
                    <option value="planes">Great circles</option>
                  </select>
                </label>
                <StructureTypeSelect options={[...new Set(net.measurements.map(m => m.feature))]} value={feature} onChange={setFeature} />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={net.grid}
                    onChange={(e) => setNet({ ...net, grid: e.target.checked })}
                  />
                  Show grid
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={showCylindricalFit}
                    onChange={(e) => setShowCylindricalFit(e.target.checked)}
                  />
                  Cylindrical Best Fit
                </label>
              </div>
              {plotted.errors.length > 0 && (
                <div role="alert" className="text-sm text-amber-800">
                  {plotted.errors.length} measurement(s) excluded:{" "}
                  {plotted.errors.slice(0, 3).join(" ")}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={view3D ? "default" : "outline"} aria-pressed={view3D} onClick={() => setView3D(value => !value)}>3D</Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-expanded={showData}
                  aria-controls="stereonet-measurement-data"
                  onClick={() => setShowData(!showData)}
                >
                  {showData ? "Hide data" : "Display data"}
                </Button>
              </div>
              {cylindricalFit?.message && (
                <p role="status" className="text-sm text-muted-foreground">{cylindricalFit.message}</p>
              )}
              {view3D
                ? <Stereonet3DPlot net={plotted.net} items={plotted.items} cylindricalFit={cylindricalFit?.curve} svgRef={svgRef} camera={camera} onCameraChange={setCamera} />
                : <StereonetPlot net={plotted.net} items={plotted.items} cylindricalFit={cylindricalFit?.curve} svgRef={svgRef} />}
              <div className="grid grid-cols-3 gap-2">
                {(["png", "pdf", "csv"] as const).map((f) => (
                  <Button
                    key={f}
                    variant="outline"
                    className="min-w-0 px-1 text-xs sm:px-4 sm:text-sm"
                    disabled={busy}
                    onClick={() => download(f)}
                  >
                    Export {f.toUpperCase()}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Figure exports use the current 2D or 3D view
                and visible data; CSV includes all measurements and original
                metadata.
              </p>
              {showData && (
                <section id="stereonet-measurement-data" className="space-y-3">
                  <h2 className="font-semibold">Measurement data ({net.measurements.length})</h2>
                  {net.measurements.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No measurements in this stereograph.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead>
                          <tr className="border-b">
                            {["Name", "Strike / Azimuth", "Dip / Plunge"].map((heading) => (
                              <th key={heading} scope="col" className="p-2 whitespace-nowrap font-medium">{heading}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {net.measurements.map((measurement) => (
                            <tr key={measurement.id} className="border-b align-top">
                              <td className="p-2">{measurement.name || "Unnamed measurement"}</td>
                              <td className="p-2">
                                {measurement.kind === "plane" ? "Strike" : "Azimuth"} {measurement.azimuth}°
                              </td>
                              <td className="p-2">
                                {measurement.kind === "plane" ? "Dip" : "Plunge"} {measurement.inclination}°
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
