import { numericExtent } from "@/lib/numeric-extent";
import { histogram, correlation, linePoints, descriptiveStatistics } from "@/lib/figure-statistics";
import { sampleFigureFields, figureParameters, figureNumber } from "@/lib/sample-figures";
import { measurementFigureRecords } from "@/lib/measurement-figures";
import type { StrikeDipMeasurement } from "@/lib/strike-dip-measurements";
import { useState, useMemo, useRef, useEffect } from "react";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
  ReferenceLine,
} from "recharts";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { BarChart2, ChevronDown, Download, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import type { Sample } from "@workspace/api-client-react";
import { saveFile } from "@/lib/save-file";

const TYPE_COLORS: Record<string, string> = {
  plane: "#60a5fa",
  lineation: "#3b82f6",
  water:     "#2d7dd2",
  rock:      "#8b5e3c",
  soil_sand: "#c49a3c",
  air:       "#64748b",
};

type ChartType = "bar" | "scatter" | "box" | "line" | "histogram" | "correlation";

const CHART_OPTIONS: { id: ChartType; label: string }[] = [
  { id: "bar", label: "Bar Chart" },
  { id: "scatter", label: "Scatter Plot" },
  { id: "box", label: "Box Plot" },
  { id: "line", label: "Line Chart" },
  { id: "histogram", label: "Histogram" },
  { id: "correlation", label: "Correlation Heatmap" },
];

function FigureViewport({ children }: { children: React.ReactNode | ((size: { width: number; height: number }) => React.ReactNode) }) {
  const [zoom, setZoom] = useState(1);
  const [customWidth, setCustomWidth] = useState<number | null>(null);
  const [customHeight, setCustomHeight] = useState<number | null>(null);
  const [available, setAvailable] = useState({ width: 640, height: 360 });
  const viewportRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setAvailable({ width: Math.max(280, element.clientWidth), height: Math.max(240, element.clientHeight) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const width = customWidth ?? available.width;
  const height = customHeight ?? available.height;
  const resetZoom = () => {
    setZoom(1);
    setCustomWidth(null);
    setCustomHeight(null);
    viewportRef.current?.scrollTo({ left: 0, top: 0 });
  };
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Figure zoom controls" data-html2canvas-ignore="true">
        <Button type="button" variant="outline" size="sm" className="min-h-11 gap-1" disabled={zoom <= 0.5} onClick={() => setZoom((value) => Math.max(0.5, value - 0.25))} aria-label="Zoom out of figure"><ZoomOut className="h-4 w-4" />Zoom out</Button>
        <span className="min-w-12 text-center text-sm tabular-nums" role="status" aria-live="polite">{Math.round(zoom * 100)}%</span>
        <Button type="button" variant="outline" size="sm" className="min-h-11 gap-1" disabled={zoom >= 3} onClick={() => setZoom((value) => Math.min(3, value + 0.25))} aria-label="Zoom into figure"><ZoomIn className="h-4 w-4" />Zoom in</Button>
        <Button type="button" variant="ghost" size="sm" className="min-h-11 gap-1" onClick={resetZoom}><RotateCcw className="h-4 w-4" />Reset view</Button>
      </div>
      <p className="text-xs text-muted-foreground">Drag the axis sliders to change the figure’s proportions. Zoom enlarges labels too.</p>
      <div className="grid min-w-0 grid-cols-[44px_minmax(0,1fr)] gap-2">
        <label className="flex min-h-0 flex-col items-center gap-2 text-xs" data-html2canvas-ignore="true">
          <span>Y length</span>
          <input type="range" aria-label="Y-axis length" min={240} max={1200} step={10} value={height}
            onChange={(event) => setCustomHeight(Number(event.target.value))}
            className="min-h-0 w-11 flex-1 cursor-pointer accent-primary"
            style={{ writingMode: "vertical-lr", direction: "rtl" }} />
        </label>
        <div ref={viewportRef} className="min-w-0 w-full overflow-auto overscroll-contain rounded-lg border border-border" style={{ height: 400, maxHeight: "55dvh" }} tabIndex={0} role="region" aria-label="Scrollable figure">
          <div style={{ width: width * zoom, height: height * zoom }}>
            <div style={{ width, height, transform: `scale(${zoom})`, transformOrigin: "top left" }}>
              {typeof children === "function" ? children({ width, height }) : children}
            </div>
          </div>
        </div>
        <label className="col-start-2 flex min-w-0 items-center gap-3 text-xs" data-html2canvas-ignore="true">
          <span className="shrink-0">X length</span>
          <input type="range" aria-label="X-axis length" min={280} max={2400} step={10} value={width}
            onChange={(event) => setCustomWidth(Number(event.target.value))}
            className="h-11 min-w-0 flex-1 cursor-pointer accent-primary" />
        </label>
      </div>
    </div>
  );
}

function CustomTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  return (
    <div className="bg-card border border-border rounded-xl shadow-lg px-4 py-3 text-sm">
      <p className="font-semibold">{d?.name}</p>
      <p className="text-muted-foreground">
        {payload[0]?.name}: <strong>{payload[0]?.value}</strong>{" "}
        {d?.unit}
      </p>
      {d?.type && (
        <p className="text-xs text-muted-foreground mt-1 capitalize">
          Type: {d.type.replace("_", "/")}
        </p>
      )}
    </div>
  );
}

function BarFigure({
  data,
  paramLabel,
  paramUnit,
  labelPoints,
}: {
  data: any[];
  paramLabel: string;
  paramUnit: string;
  labelPoints: boolean;
}) {
  return (
    <FigureViewport>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 28, right: 24, left: 20, bottom: 76 }}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
        <XAxis
          dataKey="name"
          tick={{ fontSize: 11 }}
          angle={-40}
          textAnchor="end"
          interval={0}
          height={76}
        />
        <YAxis tick={{ fontSize: 11 }} width={58} />
        <Tooltip content={<CustomTooltip />} />
        {!["Strike", "Azimuth"].includes(paramLabel) && <ReferenceLine
          y={data.reduce((s, d) => s + d.value, 0) / (data.length || 1)}
          stroke="#888"
          strokeDasharray="4 4"
        />}
        <Bar dataKey="value" radius={[4, 4, 0, 0]}>
          {data.map((d, i) => (
            <Cell key={i} fill={TYPE_COLORS[d.type] || "#8884d8"} opacity={0.85} />
          ))}
          <LabelList dataKey={labelPoints ? "name" : "value"} position="top" style={{ fontSize: 10, fill: "#374151" }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
    </FigureViewport>
  );
}

function ScatterTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm shadow-lg">
      <p className="font-semibold">{point?.name}</p>
      <p className="text-muted-foreground">{point?.xLabel}: <strong>{point?.x}</strong>{point?.xUnit ? ` ${point.xUnit}` : ""}</p>
      <p className="text-muted-foreground">{point?.yLabel}: <strong>{point?.value}</strong>{point?.unit ? ` ${point.unit}` : ""}</p>
    </div>
  );
}

function ScatterFigure({ data, xLabel, yLabel, labelPoints }: { data: any[]; xLabel: string; yLabel: string; labelPoints: boolean }) {
  return (
    <FigureViewport>
    <ResponsiveContainer width="100%" height="100%">
      <ScatterChart margin={{ top: 28, right: 24, left: 28, bottom: 44 }}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
        <XAxis dataKey="x" name={xLabel} type="number" tick={{ fontSize: 11 }} height={48} label={{ value: xLabel, position: "insideBottom", offset: 0 }} />
        <YAxis dataKey="value" name={yLabel} type="number" tick={{ fontSize: 11 }} width={66} label={{ value: yLabel, angle: -90, position: "insideLeft" }} />
        <Tooltip content={<ScatterTooltip />} cursor={{ strokeDasharray: "3 3" }} />
        <Scatter data={data}>
          {data.map((d, i) => (
            <Cell key={i} fill={TYPE_COLORS[d.type] || "#8884d8"} />
          ))}
          {labelPoints && <LabelList dataKey="name" position="top" offset={8} style={{ fontSize: 10, fill: "#374151" }} />}
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>
    </FigureViewport>
  );
}

function quantile(sorted: number[], percentile: number) {
  if (sorted.length === 1) return sorted[0];
  const index = (sorted.length - 1) * percentile;
  const lower = Math.floor(index);
  const fraction = index - lower;
  return sorted[lower] + ((sorted[lower + 1] ?? sorted[lower]) - sorted[lower]) * fraction;
}

function BoxFigure({ data, paramLabel, paramUnit, labelPoints }: { data: any[]; paramLabel: string; paramUnit: string; labelPoints: boolean }) {
  const types = [...new Set(data.map((item) => item.type))];
  const groups = [
    { label: "All Samples", points: data, values: data.map((item) => item.value) },
    ...types.map((type) => ({
      label: String(type).replace("_", "/"),
      points: data.filter((item) => item.type === type),
      values: data.filter((item) => item.type === type).map((item) => item.value),
    })),
  ].map((group) => {
    const values = [...group.values].sort((a, b) => a - b);
    return {
      ...group,
      min: values[0],
      q1: quantile(values, 0.25),
      median: quantile(values, 0.5),
      q3: quantile(values, 0.75),
      max: values[values.length - 1],
    };
  });
  const values = data.map((item) => item.value);
  const [minValue, maxValue] = numericExtent(values);
  const span = maxValue - minValue || 1;
  const domainMin = minValue - span * 0.08;
  const domainMax = maxValue + span * 0.08;
  return (
    <FigureViewport>
      {({ width, height }) => {
        const plot = { left: 76, right: 24, top: 24, bottom: 64 };
        const y = (value: number) => plot.top + ((domainMax - value) / (domainMax - domainMin)) * (height - plot.top - plot.bottom);
        const ticks = Array.from({ length: 6 }, (_, index) => domainMin + (domainMax - domainMin) * index / 5);
        return (
      <div className="recharts-wrapper" style={{ width, height }}>
        <svg className="recharts-surface" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={plot.left} x2={width - plot.right} y1={y(tick)} y2={y(tick)} stroke="#d1d5db" strokeDasharray="3 3" />
              <text x={plot.left - 9} y={y(tick) + 4} textAnchor="end" fontSize="11" fill="#6b7280">{Number(tick.toPrecision(4))}</text>
            </g>
          ))}
          <text x={15} y={height / 2} transform={`rotate(-90 15 ${height / 2})`} textAnchor="middle" fontSize="12" fill="#4b5563">
            {paramLabel}{paramUnit ? ` (${paramUnit})` : ""}
          </text>
          {groups.map((group, index) => {
            const x = plot.left + (index + 0.5) * (width - plot.left - plot.right) / groups.length;
            const color = index === 0 ? "#64748b" : TYPE_COLORS[types[index - 1]] || "#8884d8";
            return (
              <g key={group.label}>
                <line x1={x} x2={x} y1={y(group.max)} y2={y(group.min)} stroke={color} strokeWidth="2" />
                <line x1={x - 18} x2={x + 18} y1={y(group.max)} y2={y(group.max)} stroke={color} strokeWidth="2" />
                <line x1={x - 18} x2={x + 18} y1={y(group.min)} y2={y(group.min)} stroke={color} strokeWidth="2" />
                <rect x={x - 30} y={y(group.q3)} width="60" height={Math.max(1, y(group.q1) - y(group.q3))} fill={color} fillOpacity="0.25" stroke={color} strokeWidth="2" rx="3" />
                <line x1={x - 30} x2={x + 30} y1={y(group.median)} y2={y(group.median)} stroke={color} strokeWidth="3" />
                {labelPoints && group.points.map((point, pointIndex) => {
                  const pointX = x - 20 + (pointIndex % 5) * 10;
                  return (
                    <g key={pointIndex}>
                      <circle cx={pointX} cy={y(point.value)} r={3} fill={color} />
                      <text x={pointX + 5} y={y(point.value) - 5} fontSize="10" fill="#374151">{point.name}</text>
                    </g>
                  );
                })}
                <text x={x} y={height - 35} textAnchor="middle" fontSize="11" fill="#374151" style={{ textTransform: "capitalize" }}>{group.label}</text>
                <text x={x} y={height - 18} textAnchor="middle" fontSize="10" fill="#6b7280">n={group.values.length}</text>
              </g>
            );
          })}
        </svg>
      </div>
        );
      }}
    </FigureViewport>
  );
}

function LineFigure({ data, xLabel, yLabel, labelPoints }: { data: ReturnType<typeof linePoints>; xLabel: string; yLabel: string; labelPoints: boolean }) {
  return <FigureViewport><ResponsiveContainer width="100%" height="100%">
    <LineChart data={data} margin={{ top: 28, right: 24, left: 28, bottom: 44 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} label={{ value: xLabel, position: "insideBottom", offset: -15 }} />
      <YAxis label={{ value: yLabel, angle: -90, position: "insideLeft" }} />
      <Tooltip labelFormatter={(_, payload) => payload[0]?.payload?.name ?? ""} />
      <Line dataKey="value" name={yLabel} type="linear" stroke="#1677e8" dot connectNulls={false} isAnimationActive={false}>
        {labelPoints && <LabelList dataKey="name" position="top" />}
      </Line>
    </LineChart>
  </ResponsiveContainer></FigureViewport>;
}

function HistogramFigure({ values, bins, label, labelPoints }: { values: number[]; bins: number; label: string; labelPoints: boolean }) {
  const data = histogram(values, bins).map(bin => ({ ...bin, range: bin.lower === bin.upper ? String(bin.lower) : `${Number(bin.lower.toPrecision(5))}–${Number(bin.upper.toPrecision(5))}` }));
  return <FigureViewport><ResponsiveContainer width="100%" height="100%">
    <BarChart data={data} barCategoryGap={0} margin={{ top: 28, right: 24, left: 24, bottom: 70 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="range" angle={-35} textAnchor="end" height={65} label={{ value: label, position: "insideBottom", offset: -15 }} tick={{ fontSize: 10 }} />
      <YAxis allowDecimals={false} label={{ value: "Count", angle: -90, position: "insideLeft" }} />
      <Tooltip />
      <Bar dataKey="count" name="Count" fill="#1677e8" isAnimationActive={false}>
        {labelPoints && <LabelList dataKey="count" position="top" />}
      </Bar>
    </BarChart>
  </ResponsiveContainer></FigureViewport>;
}

function CorrelationFigure({ records, parameters }: { records: Record<string, unknown>[]; parameters: [string, { label: string }][] }) {
  const matrix = useMemo(() => parameters.map(([y]) => parameters.map(([x]) => correlation(records, x, y))), [records, parameters]);
  return <FigureViewport>{({ width, height }) => {
    const left = Math.min(190, width * .35), top = 100;
    const cell = Math.max(10, Math.min((width - left - 15) / parameters.length, (height - top - 40) / parameters.length));
    return <div className="recharts-wrapper"><svg className="recharts-surface" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Pearson correlation heatmap">
      {parameters.map(([key, meta], index) => <g key={key}>
        <text x={left - 8} y={top + (index + .5) * cell} textAnchor="end" fontSize={11}><title>{meta.label}</title>{meta.label.length > 24 ? meta.label.slice(0, 23) + '…' : meta.label}</text>
        <text transform={`translate(${left + (index + .5) * cell},${top - 8}) rotate(-45)`} fontSize={11}><title>{meta.label}</title>{index + 1}</text>
        {matrix[index].map(({ r, n }, column) => <g key={column}>
          <rect x={left + column * cell} y={top + index * cell} width={cell} height={cell} stroke="white" fill={r === null ? '#e5e7eb' : `hsl(${r < 0 ? 15 : 212} 75% ${96 - Math.abs(r) * 52}%)`}>
            <title>{meta.label} / {parameters[column][1].label}: {r === null ? 'Unavailable' : r.toFixed(3)}, n={n}</title>
          </rect>
          {cell >= 30 && <text x={left + (column + .5) * cell} y={top + (index + .5) * cell + 4} textAnchor="middle" fontSize={Math.min(12, cell / 4)} fill={r !== null && Math.abs(r) > .7 ? 'white' : '#111827'} pointerEvents="none">{r === null ? '—' : r.toFixed(2)}</text>}
        </g>)}
      </g>)}
      <text x={left} y={top + parameters.length * cell + 25} fontSize={11}>Orange: −1 · White: 0 · Blue: +1 · Gray: unavailable</text>
    </svg></div>;
  }}</FigureViewport>;
}

export function DatasetFigures({ samples: sampleRecords, measurements = [], datasetName }: { samples: Sample[]; measurements?: StrikeDipMeasurement[]; datasetName?: string }) {
  const samples = useMemo(() => [...sampleRecords, ...measurementFigureRecords(measurements)].map(sample => ({ ...sample, figure: sampleFigureFields(sample) })), [sampleRecords, measurements]);
  const [open, setOpen] = useState(false);
  const [selectedParam, setSelectedParam] = useState<string>("");
  const [scatterXParam, setScatterXParam] = useState<string>("");
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [bins, setBins] = useState(10);
  const [heatKeys, setHeatKeys] = useState<string[]>([]);
  const [labelPoints, setLabelPoints] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const chartContainerRef = useRef<HTMLDivElement>(null);

  const availableParams = useMemo(() => figureParameters(samples.map(sample => sample.figure)), [samples]);
  const parameterMap = useMemo(() => new Map(availableParams), [availableParams]);
  useEffect(() => {
    if (selectedParam && !parameterMap.has(selectedParam)) setSelectedParam("");
    if (scatterXParam && !parameterMap.has(scatterXParam)) setScatterXParam("");
  }, [parameterMap, selectedParam, scatterXParam]);

  const chartData = useMemo(() => {
    if (!selectedParam) return [];
    return samples
      .map((s) => {
        const val = figureNumber(s.figure.values[selectedParam]);
        const meta = parameterMap.get(selectedParam);
        if (val === undefined || !meta) return null;
        return {
          name: s.sampleId,
          value: val,
          type: s.sampleType,
          unit: meta.unit,
        };
      })
      .filter(Boolean) as any[];
  }, [samples, selectedParam, parameterMap]);

  const paramMeta = chartType === "correlation" ? { label: "Correlation Heatmap", unit: "" } : selectedParam ? parameterMap.get(selectedParam) : null;
  const scatterXMeta = scatterXParam ? parameterMap.get(scatterXParam) : null;
  const scatterData = useMemo(() => {
    if (!selectedParam || !scatterXParam) return [];
    return samples.flatMap((sample) => {
      const x = figureNumber(sample.figure.values[scatterXParam]);
      const value = figureNumber(sample.figure.values[selectedParam]);
      if (x === undefined || value === undefined) return [];
      return [{
        name: sample.sampleId,
        x,
        value,
        type: sample.sampleType,
        xLabel: scatterXMeta?.label,
        xUnit: scatterXMeta?.unit,
        yLabel: paramMeta?.label,
        unit: paramMeta?.unit,
      }];
    });
  }, [samples, selectedParam, scatterXParam, scatterXMeta, paramMeta]);

  const lineData = useMemo(() => linePoints(samples.map(sample => ({ name: sample.sampleId, values: sample.figure.values })), selectedParam, scatterXParam), [samples, selectedParam, scatterXParam]);
  const heatOptions = availableParams.filter(([key]) => !["strike", "azimuth"].includes(key));
  const heatParams = heatOptions.filter(([key]) => heatKeys.includes(key));
  const heatRecords = useMemo(() => samples.map(sample => sample.figure.values), [samples]);
  const plottedData = chartType === "scatter" ? scatterData : chartType === "line" ? lineData.filter(point => point.value !== null) : chartData;
  const recordCount = chartType === "correlation" ? samples.length : plottedData.length;
  const hasChart = chartType === "correlation" ? heatParams.length >= 2 : !!selectedParam && plottedData.length > 0;

  const downloadChart = () => {
    if (!chartContainerRef.current || !paramMeta) return;

    // Find the actual Recharts SVG — NOT the button icons
    const wrapper = chartContainerRef.current.querySelector(".recharts-wrapper");
    const svg = wrapper
      ? (wrapper.querySelector("svg") as SVGSVGElement | null)
      : (chartContainerRef.current.querySelector(".recharts-surface") as SVGSVGElement | null);
    if (!svg) return;

    setIsDownloading(true);

    const scale = 2;
    // Export the selected axis dimensions, independent of viewing zoom/pan.
    const W = Math.round(svg.viewBox.baseVal.width || svg.width.baseVal.value);
    const H = Math.round(svg.viewBox.baseVal.height || svg.height.baseVal.value);
    const PAD = 16;
    const HEADER = 110;

    const canvas = document.createElement("canvas");
    canvas.width  = (W + PAD * 2) * scale;
    canvas.height = (H + HEADER + PAD) * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(scale, scale);

    // White background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W + PAD * 2, H + HEADER + PAD);

    // Title + subtitle
    const title = `${paramMeta.label}${paramMeta.unit ? ` (${paramMeta.unit})` : ""}`;
    const subtitle = `${recordCount} record${recordCount !== 1 ? "s" : ""}${datasetName ? ` — ${datasetName}` : ""}`;
    ctx.fillStyle = "#111827";
    ctx.font = "bold 16px -apple-system, sans-serif";
    ctx.fillText(title, PAD, 24, W);
    ctx.fillStyle = "#6b7280";
    ctx.font = "12px -apple-system, sans-serif";
    ctx.fillText(subtitle, PAD, 46, W);

    // Stats row (right-aligned)
    if (stats) {
      const statsStr = `Min: ${stats.min}  Avg: ${stats.avg}  Max: ${stats.max}  n=${stats.n}`;
      ctx.fillText(statsStr, PAD, 67, W);
      ctx.fillText(`Median: ${stats.median}  Sample SD: ${stats.sd}  Range: ${stats.range}  IQR: ${stats.iqr}`, PAD, 86, W);
    }

    // Thin divider line
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, 98);
    ctx.lineTo(W + PAD, 98);
    ctx.stroke();

    // Serialize the SVG with proper dimensions so the browser renders it at full size
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(W));
    clone.setAttribute("height", String(H));

    // Inline background fill so it isn't transparent
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("width", "100%");
    bg.setAttribute("height", "100%");
    bg.setAttribute("fill", "#ffffff");
    clone.insertBefore(bg, clone.firstChild);

    const svgBlob = new Blob(
      [new XMLSerializer().serializeToString(clone)],
      { type: "image/svg+xml;charset=utf-8" }
    );
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = async () => {
      ctx.drawImage(img, PAD, HEADER, W, H);
      URL.revokeObjectURL(url);

      const fname = `${(datasetName || "project").replace(/[^a-zA-Z0-9]/g, "_")}_${paramMeta.label.replace(/[^a-zA-Z0-9]/g, "_")}_${chartType}.png`;
      try {
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not create the PNG image.")), "image/png")
        );
        await saveFile(blob, fname, { previewAfterSave: true });
      } catch (error: any) {
        if (error?.name !== "AbortError") console.error("Chart export failed", error);
      } finally {
        setIsDownloading(false);
      }
    };

    img.onerror = (e) => {
      console.error("SVG render failed", e);
      setIsDownloading(false);
    };

    img.src = url;
  };

  const stats = useMemo(() => {
    if (chartType === "correlation" || !plottedData.length || ["strike", "azimuth"].includes(selectedParam)) return null;
    const summary = descriptiveStatistics(plottedData.map((d: any) => d.value));
    if (!summary) return null;
    const format = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : value.toFixed(3);
    return {
      min: format(summary.min), max: format(summary.max), avg: format(summary.avg), n: summary.n,
      median: format(summary.median), sd: format(summary.sd), range: format(summary.range), iqr: format(summary.iqr),
    };
  }, [plottedData, selectedParam, chartType]);

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} className="gap-2">
        <BarChart2 className="w-4 h-4" />
        Generate Figures
      </Button>

      <Dialog open={open} onOpenChange={setOpen} panelClassName="max-w-5xl">
        <DialogContent className="w-full p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-xl">
              <BarChart2 className="w-5 h-5 text-primary" />
              Generate Figures
              {datasetName && (
                <Badge variant="secondary" className="ml-1 font-normal">
                  {datasetName}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="pt-2 space-y-5">
            {availableParams.length === 0 ? (
              <div className="py-12 text-center">
                <BarChart2 className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                <h3 className="font-semibold text-lg">No numeric data yet</h3>
                <p className="text-muted-foreground text-sm mt-1">
                  Add samples or capture strike-and-dip or lineation measurements to generate figures.
                </p>
              </div>
            ) : (
              <>
                {/* Controls row */}
                <div className="flex flex-wrap gap-3 items-end">
                  {chartType !== "correlation" && <div className="flex-1 min-w-48 space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Parameter
                    </label>
                    <div className="relative">
                      <select
                        className="w-full h-10 rounded-lg border border-input bg-card px-3 pr-8 text-sm appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/20"
                        value={selectedParam}
                        onChange={(e) => { setSelectedParam(e.target.value); if (["strike", "azimuth"].includes(e.target.value) && chartType === "box") setChartType("bar"); }}
                      >
                        <option value="">Choose a parameter...</option>
                        {availableParams.map(([key, meta]) => (
                          <option key={key} value={key}>
                            {meta.label}{meta.unit ? ` (${meta.unit})` : ""}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                    </div>
                  </div>}

                  {(chartType === "scatter" || chartType === "line") && (
                    <div className="flex-1 min-w-48 space-y-1.5">
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">X-axis Parameter</label>
                      <div className="relative">
                        <select
                          className="w-full h-10 rounded-lg border border-input bg-card px-3 pr-8 text-sm appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/20"
                          value={scatterXParam}
                          onChange={(event) => setScatterXParam(event.target.value)}
                        >
                          <option value="">{chartType === "line" ? "Sample order" : "Choose an X-axis parameter..."}</option>
                          {availableParams.filter(([key]) => key !== selectedParam).map(([key, meta]) => (
                            <option key={key} value={key}>{meta.label}{meta.unit ? ` (${meta.unit})` : ""}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Chart Type
                    </label>
                    <div className="flex flex-wrap items-center gap-1 bg-muted/50 border border-border rounded-lg p-0.5">
                      {CHART_OPTIONS.filter(opt => opt.id !== "box" || !["strike", "azimuth"].includes(selectedParam)).map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => { setChartType(opt.id); if (opt.id === "correlation" && heatKeys.length === 0) setHeatKeys(heatOptions.slice(0, 6).map(([key]) => key)); }}
                          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                            chartType === opt.id
                              ? "bg-card text-foreground shadow"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {chartType === "histogram" && <label className="flex items-center gap-3 text-sm">Bins
                  <input aria-label="Histogram bins" type="range" min={1} max={50} value={bins} onChange={event => setBins(Number(event.target.value))} />{bins}
                </label>}
                {chartType === "line" && <p className="text-xs text-muted-foreground">{scatterXParam ? "Points are ordered by the X-axis value." : "Points follow the current sample order; this is not elapsed time."} Missing readings leave gaps.</p>}
                {chartType === "correlation" && <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">Select 2–12 parameters. Pearson r uses matching numeric readings from at least three records per pair. Constant values are unavailable. Strike and azimuth are excluded because they wrap around north.</p>
                  <div className="flex flex-wrap gap-3">{heatOptions.map(([key, meta]) => <label key={key} className="text-sm flex items-center gap-2">
                    <input type="checkbox" checked={heatKeys.includes(key)} disabled={!heatKeys.includes(key) && heatParams.length >= 12} onChange={event => setHeatKeys(keys => event.target.checked ? [...keys, key] : keys.filter(item => item !== key))} />{meta.label}
                  </label>)}</div>
                  <p className="text-xs text-muted-foreground">{heatParams.map(([, meta], index) => `${index + 1}: ${meta.label}`).join(" · ")}</p>
                </div>}
                {/* Chart */}
                {hasChart ? (
                  <div className="bg-muted/30 rounded-2xl p-4 border border-border" ref={chartContainerRef}>
                    <div className="mb-4 flex flex-col gap-3 border-b border-border/70 pb-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0">
                        <h3 className="break-words text-lg font-semibold leading-tight">
                          {paramMeta?.label}{paramMeta?.unit ? ` (${paramMeta.unit})` : ""}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {recordCount} record{recordCount !== 1 ? "s" : ""}
                          {datasetName ? ` in ${datasetName}` : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-start gap-4">
                        {chartType !== "correlation" && <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm" data-html2canvas-ignore="true">
                          <input type="checkbox" checked={labelPoints} onChange={(event) => setLabelPoints(event.target.checked)} className="h-4 w-4 accent-primary" />
                          {chartType === "histogram" ? "Label counts" : "Label points"}
                        </label>}
                        {stats && (
                          <div className="grid grid-cols-4 gap-x-4 gap-y-2 text-center text-xs">
                            <div><p className="text-muted-foreground">Min</p><p className="font-semibold">{stats.min}</p></div>
                            <div><p className="text-muted-foreground">Avg</p><p className="font-semibold">{stats.avg}</p></div>
                            <div><p className="text-muted-foreground">Max</p><p className="font-semibold">{stats.max}</p></div>
                            <div><p className="text-muted-foreground">n</p><p className="font-semibold">{stats.n}</p></div>
                            <div title="Middle value"><p className="text-muted-foreground">Median</p><p className="font-semibold">{stats.median}</p></div>
                            <div title="Sample standard deviation; requires at least two readings"><p className="text-muted-foreground">Sample SD</p><p className="font-semibold">{stats.sd}</p></div>
                            <div title="Maximum minus minimum"><p className="text-muted-foreground">Range</p><p className="font-semibold">{stats.range}</p></div>
                            <div title="Interquartile range: 75th minus 25th percentile"><p className="text-muted-foreground">IQR</p><p className="font-semibold">{stats.iqr}</p></div>
                          </div>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5 shrink-0"
                          onClick={downloadChart}
                          disabled={isDownloading}
                          data-html2canvas-ignore="true"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {isDownloading ? "Saving..." : "Download PNG"}
                        </Button>
                      </div>
                    </div>

                    {chartType === "line" && <LineFigure data={lineData} xLabel={scatterXMeta?.label ?? "Sample order"} yLabel={paramMeta?.label ?? ""} labelPoints={labelPoints} />}
                    {chartType === "histogram" && <HistogramFigure values={chartData.map(point => point.value)} bins={bins} label={paramMeta?.label ?? ""} labelPoints={labelPoints} />}
                    {chartType === "correlation" && <CorrelationFigure records={heatRecords} parameters={heatParams} />}
                    {chartType === "bar" && (
                      <BarFigure
                        key={selectedParam}
                        data={chartData}
                        labelPoints={labelPoints}
                        paramLabel={paramMeta?.label ?? ""}
                        paramUnit={paramMeta?.unit ?? ""}
                      />
                    )}
                    {chartType === "scatter" && (
                      scatterXParam && scatterData.length > 0
                        ? <ScatterFigure key={`${selectedParam}:${scatterXParam}`} data={scatterData} labelPoints={labelPoints} xLabel={`${scatterXMeta?.label ?? ""}${scatterXMeta?.unit ? ` (${scatterXMeta.unit})` : ""}`} yLabel={`${paramMeta?.label ?? ""}${paramMeta?.unit ? ` (${paramMeta.unit})` : ""}`} />
                        : <div className="py-16 text-center text-sm text-muted-foreground">{scatterXParam ? "No records contain values for both selected parameters." : "Choose an X-axis parameter to generate the scatter plot."}</div>
                    )}
                    {chartType === "box" && (
                      <BoxFigure
                        key={selectedParam}
                        data={chartData}
                        labelPoints={labelPoints}
                        paramLabel={paramMeta?.label ?? ""}
                        paramUnit={paramMeta?.unit ?? ""}
                      />
                    )}

                    {/* Color legend */}
                    {!["line", "histogram", "correlation"].includes(chartType) && <div className="flex gap-4 justify-center mt-3 flex-wrap">
                      {[...new Set(chartData.map((d: any) => d.type))].map((t) => (
                        <div key={t as string} className="flex items-center gap-1.5 text-xs">
                          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: TYPE_COLORS[t as string] }} />
                          <span className="text-muted-foreground capitalize">{(t as string).replace("_", "/")}</span>
                        </div>
                      ))}
                    </div>}
                  </div>
                ) : chartType === "correlation" ? <p className="py-10 text-center text-sm text-muted-foreground">Select at least two numeric parameters.</p> : selectedParam ? (
                  <div className="py-10 text-center text-muted-foreground text-sm">
                    {chartType === "scatter" ? (scatterXParam ? "No records contain values for both selected parameters." : "Choose an X-axis parameter to generate the scatter plot.") : <>No records have values for <strong>{paramMeta?.label}</strong> in this project.</>}
                  </div>
                ) : (
                  <div className="py-10 text-center text-muted-foreground text-sm">
                    Select a parameter above to generate a figure.
                  </div>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
