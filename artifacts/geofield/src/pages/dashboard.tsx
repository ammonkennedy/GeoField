import { ImportSampleData } from "@/components/ImportSampleData";
import { applyProjectContents, type ProjectDeletionMode } from "@/lib/project-deletion";
import { editCloudDatasetOffline, markProjectDeleted } from "@/lib/local-datasets";
import { formatDateTime24 } from "@/lib/date-time";
import { ProjectTypeFilter } from "@/components/ProjectTypeFilter";
import { DatasetSection } from "@/components/DatasetSection";
import { DatasetStereonets } from "@/components/DatasetStereonets";
import { loadTrips, TRIPS_UPDATED } from "@/lib/trips";
import { DatasetTracks } from '@/components/DatasetTracks';
import { BulkRecords } from "@/components/BulkRecords";
import { MeasurementRow } from "@/components/MeasurementRow";
import { applyMeasurementEdit } from "@/lib/measurement-edit";
import { orderMeasurements } from "@/lib/measurement-order";
import { useToast } from "@/hooks/use-toast";
import { resolveDatasetId } from "@/lib/dataset-identity";
import { useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "wouter";
import { useGetCurrentAuthUser, useGetSamples, useGetFolders } from "@workspace/api-client-react";
import { Layout } from "@/components/Layout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Download, Search, Edit2, Trash2, FolderOpen, MapPin, Calendar, Cloud, Database, Compass, Route, Share2, Upload } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useSamplesMutations } from "@/hooks/use-geofield";
import { ExportDialog } from "@/components/ExportDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getQueue, deleteQueuedSample, QUEUE_UPDATED_EVENT } from "@/lib/offline-queue";
import { getLocalDatasets, getVisibleLocalDatasets, LOCAL_DATASETS_UPDATED_EVENT, type LocalDataset } from "@/lib/local-datasets";
import { saveMeasurements, deleteMeasurement, loadMeasurements, STRIKE_DIP_UPDATED_EVENT, type StrikeDipMeasurement } from "@/lib/strike-dip-measurements";
import { archiveLocalItem } from "@/lib/recently-deleted";
import { CLOUD_SAMPLES_UPDATED_EVENT, cacheCloudSamples, getCachedCloudSamples, mergeCloudAndLocal } from "@/lib/cloud-samples";
import { requireAccountForSave } from "@/lib/guest-access";
import { buildProjectBundle, importProjectBundle, readProjectBundleFile, shareProjectBundle } from "@/lib/project-transfer";

const typeStyles = {
  water: { label: "Water", variant: "water" as const },
  rock: { label: "Rock", variant: "rock" as const },
  soil_sand: { label: "Soil", variant: "soil" as const },
  air: { label: "Air", variant: "secondary" as const },
  other: { label: "Other", variant: "secondary" as const },
};

function getSampleTypeLabel(sample: any) {
  if (sample.fields?.collectionStatus === "planned") return "Future Sample Site";
  if (sample.sampleType === "other") {
    return sample.fields?.otherSampleTitle || sample.fields?.title || sample.sampleId || "Other";
  }
  return typeStyles[sample.sampleType as keyof typeof typeStyles]?.label || "Sample";
}

function parseRouteId(value?: string): string | number | undefined {
  if (!value) return undefined;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : value;
}

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { data: authData } = useGetCurrentAuthUser();
  const { folderId } = useParams();
  const [localDatasets, setLocalDatasets] = useState<LocalDataset[]>(getLocalDatasets);
  const activeFolderId = resolveDatasetId(parseRouteId(folderId), localDatasets);
  const isLocalFolder = typeof activeFolderId === "number" && activeFolderId < 0;
  const shouldLoadServerSamples = !isLocalFolder;

  const { data: samples, isLoading } = useGetSamples(shouldLoadServerSamples && activeFolderId ? { folderId: activeFolderId } : undefined);
  const { data: exportCloudSamples } = useGetSamples();
  const { data: folders } = useGetFolders();

  const [searchTerm, setSearchTerm] = useState("");
  const [sampleTypeFilter, setSampleTypeFilter] = useState("");
  const [featureTypeFilter, setFeatureTypeFilter] = useState("");
  useEffect(() => {
    setSampleTypeFilter("");
    setFeatureTypeFilter("");
  }, [folderId, authData?.user?.id]);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [deleteId, setDeleteId] = useState<string | number | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [sharingProject, setSharingProject] = useState(false);
  const [importingProject, setImportingProject] = useState(false);
  const importProjectInput = useRef<HTMLInputElement>(null);
  const [queuedSamples, setQueuedSamples] = useState(() => getQueue(true));
  const [measurements, setMeasurements] = useState<StrikeDipMeasurement[]>(loadMeasurements);
  const [trips, setTrips] = useState(() => loadTrips());
  const [cachedCloudSamples, setCachedCloudSamples] = useState(getCachedCloudSamples);

  useEffect(() => {
    const refreshTrips = () => setTrips(loadTrips());
    refreshTrips();
    window.addEventListener(TRIPS_UPDATED, refreshTrips);
    window.addEventListener("storage", refreshTrips);
    return () => {
      window.removeEventListener(TRIPS_UPDATED, refreshTrips);
      window.removeEventListener("storage", refreshTrips);
    };
  }, [authData?.user?.id]);

  const { deleteSample } = useSamplesMutations();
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

  const visibleLocalDatasets = getVisibleLocalDatasets(localDatasets, folders);
  const deletedCloudIds = new Set(getLocalDatasets(true).filter(item => item.deletedAt).map(item => item.cloudId));
  const allFolders = [...(folders || []).filter(item => !deletedCloudIds.has(String(item.id))), ...visibleLocalDatasets];
  const activeFolder = allFolders.find((f: any) => String(resolveDatasetId(f.id, localDatasets)) === String(activeFolderId));

  const allLocalSamples = queuedSamples
    .filter((item) => !item.deletedAt)
    .map((item, index) => ({
      id: item.queuedId,
      targetId: item.targetId,
      ...(item.payload || {}),
      folderId: resolveDatasetId(item.payload.folderId, localDatasets),
      sampleId: item.payload.sampleId || `offline-${index + 1}`,
      createdAt: item.queuedAt,
      isOffline: true,
    }));

  const localSamples = allLocalSamples.filter(sample => !activeFolderId || String(sample.folderId ?? "") === String(activeFolderId));
  const exportSamples = mergeCloudAndLocal((mergeCloudAndLocal(exportCloudSamples ?? [], cachedCloudSamples) as any[]).filter(sample => !queuedSamples.some(item => String(item.targetId ?? item.queuedId) === String(sample.id))), allLocalSamples as any[]);

  const cachedForView = cachedCloudSamples.filter((sample) => !activeFolderId || String(resolveDatasetId(sample.folderId, localDatasets) ?? "") === String(activeFolderId));
  const serverSamples = isLocalFolder ? [] : mergeCloudAndLocal(samples ?? [], cachedForView);
  const allSamples = mergeCloudAndLocal((serverSamples as any[]).filter((sample) => !queuedSamples.some((item) => String(item.targetId ?? item.queuedId) === String(sample.id))), localSamples as any[]);

  const filteredSamples = allSamples.filter((s: any) =>
    (!activeFolder || !sampleTypeFilter || String(s.sampleType || "unknown") === sampleTypeFilter) && (
    String(s.sampleId || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(getSampleTypeLabel(s)).toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(s.notes || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(s.fields?.location || "").toLowerCase().includes(searchTerm.toLowerCase()))
  ) || [];
  const datasetMeasurements = activeFolderId
    ? measurements.filter((measurement) => String(resolveDatasetId(measurement.datasetId, localDatasets) ?? "") === String(activeFolderId))
    : measurements;
  const filteredMeasurements = datasetMeasurements.filter((measurement) =>
    !featureTypeFilter || (measurement.featureType || "Unspecified") === featureTypeFilter,
  );
  const sampleTypeOptions = [...new Set(allSamples.map((sample: any) => String(sample.sampleType || "unknown")))]
    .sort().map((value) => ({ value, label: typeStyles[value as keyof typeof typeStyles]?.label ?? value }));
  const featureTypeOptions = [...new Set(datasetMeasurements.map((measurement) => measurement.featureType || "Unspecified"))]
    .sort().map((value) => ({ value, label: value }));
  const newSamplePath = activeFolderId
    ? `/sample/new?folderId=${encodeURIComponent(String(activeFolderId))}`
    : "/sample/new";

  const handleDeleteFolder = () => {
    if (!requireAccountForSave(authData?.user, setLocation)) return;
    setDeleteProjectOpen(true);
  };
  const confirmDeleteProject = async (mode: ProjectDeletionMode) => {
    if (!activeFolder || !authData?.user?.id || deletingProject) return;
    setDeletingProject(true);
    try {
      const dataset = getLocalDatasets(true).find(item => String(item.id) === String(activeFolder.id) || item.cloudId === String(activeFolder.id))
        ?? await editCloudDatasetOffline(activeFolder.id, { name: activeFolder.name, description: activeFolder.description ?? '' });
      if (samples?.length) await cacheCloudSamples(samples);
      await applyProjectContents(dataset, mode, String(authData.user.id));
      await markProjectDeleted(dataset.id, mode);
      setDeleteProjectOpen(false);
      toast({ title: mode === 'delete-data' ? 'Project and contents moved to Recently Deleted' : 'Project deleted; contents kept', description: 'Saved on this device. Cloud changes will sync when connected.' });
      setLocation('/');
    } catch (error) {
      toast({ title: 'Project deletion could not finish', description: error instanceof Error ? error.message : 'Please retry. Saved data has been retained.', variant: 'destructive' });
    } finally { setDeletingProject(false); }
  };

  const handleShareProject = async () => {
    if (!activeFolder || !activeFolderId || !authData?.user?.id || sharingProject) return;
    if (!requireAccountForSave(authData.user, setLocation)) return;
    setSharingProject(true);
    try {
      const bundle = await buildProjectBundle({ project: activeFolder, samples: allSamples, measurements, accountId: authData.user.id });
      const safeName = activeFolder.name.trim().replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-|-$/g, "") || "GeoField-Project";
      const result = await shareProjectBundle(bundle, `${safeName}.geofield`);
      toast({ title: result === "shared" ? "Project ready to share" : "Project file downloaded", description: result === "shared" ? "Choose a messaging or file-sharing app. The recipient can import this as their own copy." : "Send this .geofield file to the recipient; they can import it from the GeoField dashboard." });
    } catch (error) {
      if ((error as Error)?.name !== "AbortError") toast({ title: "Project could not be shared", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally { setSharingProject(false); }
  };

  const handleImportProject = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || importingProject) return;
    if (!requireAccountForSave(authData?.user, setLocation)) return;
    setImportingProject(true);
    try {
      const bundle = await readProjectBundleFile(file);
      const dataset = await importProjectBundle(bundle, authData!.user!.id);
      toast({ title: "Project imported", description: `${dataset.name} and its contents were added to your projects. They will sync when connected.` });
      setLocation(`/dataset/${encodeURIComponent(String(dataset.id))}`);
    } catch (error) {
      toast({ title: "Project could not be imported", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally { setImportingProject(false); }
  };

  const handleDeleteSample = async () => {
    if (!requireAccountForSave(authData?.user, setLocation)) return;
    if (!deleteId) return;
    if (getQueue().some((item) => item.queuedId === deleteId)) {
      const queued = getQueue().find((item) => item.queuedId === deleteId);
      if (queued) await archiveLocalItem("sample", queued.payload.sampleId || "Offline sample", queued);
      await deleteQueuedSample(String(deleteId));
      setDeleteId(null);
      return;
    }
    deleteSample.mutate({ id: deleteId }, { onSuccess: () => setDeleteId(null) });
  };

  const totalSamples = allSamples.length;
  const totalMeasurements = datasetMeasurements.length;
  const mappedSamples = allSamples.filter((sample: any) => sample.fields?.location).length;
  const pendingSamples = localSamples.length;
  const datasetCount = allFolders.length;
  const pageTitle = activeFolder ? activeFolder.name : "Field Samples";
  const pageSubtitle = activeFolder?.description || "Field data that's accurate, organized, and always with you.";

  return (
    <Layout>
      <div className="mb-8 overflow-hidden rounded-[28px] border border-border bg-card shadow-sm">
        <div className="border-b border-border/70 bg-gradient-to-br from-white via-white to-blue-50/70 px-5 py-6 md:px-7 md:py-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="mb-3 rounded-xl bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700">
                Access the GeoField Data Website at{" "}
                <a href="https://geofielddata.com" target="_blank" rel="noopener noreferrer" className="rounded underline underline-offset-2 hover:text-blue-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                  geofielddata.com
                </a>
              </p>
              <h1 className="flex items-center gap-3 text-3xl font-bold font-display md:text-4xl">
            {activeFolder ? (
              <>
                    <FolderOpen className="h-9 w-9 text-primary" />
                    {pageTitle}
              </>
                ) : pageTitle}
              </h1>
              <p className="mt-2 max-w-2xl text-base text-muted-foreground">{pageSubtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {activeFolder && (
                <Button variant="outline" className="border-destructive/20 text-destructive hover:bg-destructive/10" onClick={handleDeleteFolder}>
                  Delete Project
                </Button>
              )}
              <div className="flex flex-col gap-2">
                <Button variant="secondary" className="rounded-full bg-white shadow-sm" onClick={() => setExportOpen(true)}>
                  <Download className="w-4 h-4 mr-2" />
                  Export
                </Button>
                {activeFolder && <Button variant="outline" className="rounded-full bg-white shadow-sm" onClick={handleShareProject} disabled={sharingProject || isLoading}>
                  <Share2 className="w-4 h-4 mr-2" />
                  {sharingProject ? "Preparing…" : "Share Project"}
                </Button>}
              </div>
              {!activeFolder && <Button variant="outline" className="rounded-full bg-white shadow-sm" onClick={() => importProjectInput.current?.click()} disabled={importingProject}>
                <Upload className="w-4 h-4 mr-2" />
                {importingProject ? "Importing…" : "Import Project"}
              </Button>}
              {activeFolder && activeFolderId != null && <ImportSampleData key={String(activeFolderId)} projectId={activeFolderId} />}
              <Button className="rounded-full px-5 shadow-sm" onClick={() => setLocation(newSamplePath)}>
                <Plus className="w-4 h-4 mr-2" />
                New Sample
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-border/70 md:grid-cols-4 md:divide-y-0">
          {[
            { label: "Samples", value: totalSamples, icon: Database },
            { label: "Measurements", value: totalMeasurements, icon: Compass },
            activeFolder
              ? { label: "Mapped", value: mappedSamples, icon: MapPin }
              : { label: "Trips", value: trips.length, icon: Route },
            activeFolder
              ? { label: "Pending Sync", value: pendingSamples, icon: Cloud }
              : { label: "Projects", value: datasetCount, icon: FolderOpen },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="flex items-center gap-3 px-5 py-4">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-2xl font-bold leading-none">{stat.value}</div>
                  <div className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{stat.label}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mb-6 relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground w-5 h-5" />
        <Input
          placeholder="Search by ID, location, or notes..."
          className="h-12 rounded-2xl border-border/80 bg-card pl-12 text-base shadow-sm"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="mb-4"><BulkRecords samples={filteredSamples} measurements={activeFolder ? filteredMeasurements : []} datasets={allFolders} /></div>

      <DatasetSection key={`samples-${activeFolderId ?? "all"}`} title="Samples" enabled={Boolean(activeFolder)}>
      <div className={activeFolder ? "p-3 sm:p-5" : undefined}>
      {activeFolder && (
        <div className="mb-4">
          <ProjectTypeFilter label="sample type" value={sampleTypeFilter} options={sampleTypeOptions} onChange={setSampleTypeFilter} />
        </div>
      )}
      {isLoading && shouldLoadServerSamples ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map(i => <div key={i} className="h-48 bg-muted/50 rounded-xl animate-pulse" />)}
        </div>
      ) : filteredSamples.length === 0 ? (
        <Card className="p-12 flex flex-col items-center justify-center text-center border-dashed bg-card/90 shadow-sm">
          <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mb-4">
            <Search className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-xl font-semibold">No samples found</h3>
          <p className="text-muted-foreground mt-2 max-w-sm">
            {searchTerm || sampleTypeFilter ? "Try adjusting your search or sample type filter." : "You haven't recorded any samples in this view yet."}
          </p>
          {!searchTerm && !sampleTypeFilter && (
            <Button className="mt-6" onClick={() => setLocation(newSamplePath)}>Record First Sample</Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredSamples.map((sample: any) => {
            const style = typeStyles[sample.sampleType as keyof typeof typeStyles] || typeStyles.rock;
            const folder = allFolders.find((f: any) => String(f.id) === String(sample.folderId));
            const rawDate = sample.fields?.collectionDate as string || sample.createdAt;
            const date = rawDate ? formatDateTime24(rawDate) : "";
            const locationStr = sample.fields?.location as string;

            return (
              <Card key={sample.id} className="group overflow-hidden border-border/80 bg-card shadow-sm hover:-translate-y-0.5 hover:shadow-xl hover:border-primary/30 transition-all duration-300 flex flex-col">
                <div className="h-1.5 bg-primary/80" />
                <div className="p-5 flex-1 cursor-pointer" onClick={() => setLocation(`/sample/${encodeURIComponent(String(sample.id))}${activeFolderId ? `?folderId=${encodeURIComponent(String(activeFolderId))}` : ""}`)}>
                  <div className="flex justify-between items-start mb-4 gap-2">
                    <Badge variant={style.variant} className="capitalize text-sm px-3 py-1">
                      {getSampleTypeLabel(sample)}{sample.isOffline ? " · Offline" : ""}
                    </Badge>
                    <span className="text-xs text-muted-foreground font-mono bg-muted px-2 py-1 rounded-md truncate">
                      {sample.sampleId}
                    </span>
                  </div>

                  <div className="space-y-3 mt-5">
                    <div className="flex items-center gap-2 text-sm text-foreground/80">
                      <Calendar className="w-4 h-4 text-primary" />
                      {date}
                    </div>
                    {locationStr && (
                      <div className="flex items-start gap-2 text-sm text-foreground/80">
                        <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{locationStr}</span>
                      </div>
                    )}
                    {folder && !activeFolder && (
                      <div className="flex items-center gap-2 text-sm text-foreground/80">
                        <FolderOpen className="w-4 h-4 text-primary" />
                        <span className="truncate">{folder.name}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="border-t border-border/60 bg-slate-50/70 p-3 flex justify-end gap-2 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button variant="ghost" size="sm" onClick={() => setLocation(`/sample/${encodeURIComponent(String(sample.id))}${activeFolderId ? `?folderId=${encodeURIComponent(String(activeFolderId))}` : ""}`)}>
                    <Edit2 className="w-4 h-4 mr-2" /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setDeleteId(sample.id)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      </div>
      </DatasetSection>

      {activeFolder && (
        <DatasetSection key={`measurements-${activeFolderId}`} title="Structural Measurements">
          <div className="px-3 pt-3 sm:px-5 sm:pt-5">
            <ProjectTypeFilter label="feature type" value={featureTypeFilter} options={featureTypeOptions} onChange={setFeatureTypeFilter} />
          </div>
          {filteredMeasurements.length === 0 ? (
            <div className="px-5 py-8 text-sm text-muted-foreground">
              {featureTypeFilter ? "No measurements match this feature type." : "No structural measurements are assigned to this project yet."}
            </div>
          ) : (
            <div className="space-y-3 p-3 sm:p-5">
              {orderMeasurements(filteredMeasurements).reverse().map((measurement, index) => (
                <MeasurementRow key={measurement.id} measurement={measurement} index={index} allFolders={allFolders}
                  onChange={async patch => {
                    if (!requireAccountForSave(authData?.user, setLocation, window.location.pathname)) return false;
                    try {
                      const current = loadMeasurements();
                      if (!current.some(item => item.id === measurement.id)) throw new Error("This measurement is no longer available.");
                      await saveMeasurements(current.map(item => item.id === measurement.id ? {
                        ...applyMeasurementEdit(item, patch),
                        updatedAt: new Date(Math.max(Date.now(), (Date.parse(item.updatedAt || "") || 0) + 1)).toISOString(),
                      } : item));
                      setMeasurements(loadMeasurements());
                      return true;
                    } catch (error) {
                      toast({ title: "Measurement edit could not be saved", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
                      return false;
                    }
                  }}
                  onDelete={async () => {
                    if (!requireAccountForSave(authData?.user, setLocation, window.location.pathname)) return;
                    if (!confirm(`Delete "${measurement.label || "this measurement"}"? You can restore it from Settings.`)) return;
                    try { await deleteMeasurement(measurement.id); setMeasurements(loadMeasurements()); }
                    catch { toast({ title: "Measurement could not be deleted", description: "Please try again.", variant: "destructive" }); }
                  }}
                />
              ))}
            </div>
          )}
        </DatasetSection>
      )}

      {activeFolder && activeFolderId != null && <DatasetStereonets key={`stereonets-${activeFolderId}`} datasetId={activeFolderId} localDatasets={localDatasets} />}
      {activeFolder && activeFolderId != null && <DatasetTracks key={`tracks-${activeFolderId}`} datasetId={activeFolderId} localDatasets={localDatasets} />}

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        samples={exportSamples}
        measurements={measurements}
        initialSelection={activeFolderId ?? "all"}
      />

      <input ref={importProjectInput} type="file" accept=".geofield,application/vnd.geofield.project+json" className="hidden" onChange={handleImportProject} />

      <Dialog open={deleteId !== null} onOpenChange={(o) => !o && setDeleteId(null)}>
        <DialogHeader>
          <DialogTitle>Delete Sample</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <p className="py-4">Delete this sample? You can restore it from Settings.</p>
          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDeleteSample} disabled={deleteSample.isPending}>
              {deleteSample.isPending ? "Deleting..." : "Delete Sample"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={deleteProjectOpen} onOpenChange={open => { if (!deletingProject) setDeleteProjectOpen(open); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {activeFolder?.name || 'project'}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Delete only the project and keep its contents as uncategorized, or delete the project and all its samples, measurements, tracks, trips and saved stereographs. Deleted items can be restored in Recently Deleted.</p>
          <div className="flex flex-col gap-2">
            <Button variant="outline" disabled={deletingProject} onClick={() => confirmDeleteProject('project-only')}>Project only</Button>
            <Button variant="destructive" disabled={deletingProject} onClick={() => confirmDeleteProject('delete-data')}>Delete data</Button>
            <Button variant="ghost" disabled={deletingProject} onClick={() => setDeleteProjectOpen(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
