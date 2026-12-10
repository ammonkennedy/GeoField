import { initializeProjectRecords } from "@/lib/local-datasets";
import { initializeTripRecords } from "@/lib/trips";
import { initializeStereonetRecords } from "@/lib/stereonet/storage";
import { initializeRecordStorage } from "@/lib/record-storage";
import { initializeMeasurementRecords } from "@/lib/strike-dip-measurements";
import { releaseIdenticalAccountBackups } from "@/lib/durable-storage";
import { initializeAccountPreferences } from "@/lib/account-preferences";
import { useEffect, useState } from "react";
import { initializeSampleCache } from "@/lib/sample-cache-storage";
import { initializeTrackStorage } from "@/lib/track-storage";
import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useGetCurrentAuthUser } from "@workspace/api-client-react";

import Login from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import SampleEntry from "@/pages/sample-entry";
import MapViewPage from "@/pages/map-view";
import TripPlannerPage from "@/pages/trip-planner";
import FieldNotesPage from "@/pages/field-notes";
import StrikeDipPage from "@/pages/strike-dip";
import AccountSettingsPage from "@/pages/account-settings";
import FiguresPage from "@/pages/figures";
import StereonetsPage from "@/pages/stereonets";
import TrackPage from "@/pages/track";
import SupportPage from "@/pages/support";
import NotFound from "@/pages/not-found";
import { isGuestMode } from "@/lib/guest-access";

const queryClient = new QueryClient();

function TrackStorageReady({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      releaseIdenticalAccountBackups();
      // Reclaim migrated record arrays before legacy caches/settings need any small markers.
      await initializeRecordStorage(true);
      await Promise.all([initializeTrackStorage(), initializeSampleCache()]);
      await initializeProjectRecords();
      await initializeMeasurementRecords();
      await initializeTripRecords();
      await initializeStereonetRecords();
      await initializeAccountPreferences();
    }).then(() => { if (!cancelled) setReady(true); })
      .catch(error => { if (!cancelled) setError(error?.message || "Could not load saved data."); });
    return () => { cancelled = true; };
  }, [attempt]);
  if (ready) return <>{children}</>;
  return <div className="p-6" role="status">{error || "Loading saved data…"}
    {error && <button className="ml-3 text-primary" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Retry</button>}
  </div>;
}

function AccessibleRoute({ component: Component }: { component: React.ComponentType }) {
  const { data, isLoading } = useGetCurrentAuthUser();

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div></div>;
  }

  if (!data?.user && !isGuestMode()) {
    return <Redirect to="/login" />;
  }

  return <TrackStorageReady key={data?.user?.id ?? "guest"}><Component /></TrackStorageReady>;
}

function AccountRoute({ component: Component }: { component: React.ComponentType }) {
  const { data, isLoading } = useGetCurrentAuthUser();
  if (isLoading) return <div className="min-h-screen flex items-center justify-center bg-background"><div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" /></div>;
  return data?.user ? <TrackStorageReady key={data.user.id}><Component /></TrackStorageReady> : <Redirect to="/login" />;
}

function Router() {
  return (
    <Switch>
      <Route path="/login" component={Login} />
      <Route path="/support" component={SupportPage} />
      <Route path="/">
        <AccessibleRoute component={Dashboard} />
      </Route>
      <Route path="/dataset/:folderId">
        <AccessibleRoute component={Dashboard} />
      </Route>
      <Route path="/map">
        <AccessibleRoute component={MapViewPage} />
      </Route>
      <Route path="/trip/:tripId">
        <AccessibleRoute component={TripPlannerPage} />
      </Route>
      <Route path="/strike-dip">
        <AccessibleRoute component={StrikeDipPage} />
      </Route>
      <Route path="/notes">
        <AccessibleRoute component={FieldNotesPage} />
      </Route>
      <Route path="/stereographs"><AccountRoute component={StereonetsPage} /></Route>
      <Route path="/stereonets"><AccountRoute component={StereonetsPage} /></Route>
      <Route path="/track">
        <AccountRoute component={TrackPage} />
      </Route>
      <Route path="/figures">
        <AccessibleRoute component={FiguresPage} />
      </Route>
      <Route path="/sample/:id">
        <AccessibleRoute component={SampleEntry} />
      </Route>
      <Route path="/account">
        <AccountRoute component={AccountSettingsPage} />
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
