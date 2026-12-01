import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Car,
  ClipboardCheck,
  FileCode2,
  LayoutDashboard,
  LogOut,
  Navigation,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  googleAuthProvider,
} from './lib/firebase';
import {
  seedInitialFleetIfEmpty,
  subscribeDrivers,
  subscribeRequests,
  subscribeVehicles,
  syncUserAccount,
} from './lib/fleetStore';
import type {
  DriverProfile,
  MobilityRequest,
  UserAccount,
  Vehicle,
} from './types/fleet';
import { AdminView } from './views/AdminView';
import { BlueprintView } from './views/BlueprintView';
import { DriverView } from './views/DriverView';
import { EmployeeView } from './views/EmployeeView';
import { ManagerView } from './views/ManagerView';

type ActiveWorkspace = 'EMPLOYEE' | 'DRIVER' | 'MANAGER' | 'ADMIN' | 'BLUEPRINTS';

const NAV_ITEMS: { id: ActiveWorkspace; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'EMPLOYEE', label: 'Employee', icon: UserCheck },
  { id: 'DRIVER', label: 'Driver', icon: Navigation },
  { id: 'MANAGER', label: 'Manager', icon: ClipboardCheck },
  { id: 'ADMIN', label: 'Admin', icon: LayoutDashboard },
  { id: 'BLUEPRINTS', label: 'GitHub Docs', icon: FileCode2 },
];

function DigimoFleetShell() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveWorkspace>('EMPLOYEE');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [requests, setRequests] = useState<MobilityRequest[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  // Listen for Google Maps Platform quota alerts
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setFbUser(nextUser);
      if (nextUser && nextUser.email) {
        try {
          const account = await syncUserAccount(
            nextUser.uid,
            nextUser.email,
            nextUser.displayName
          );
          setUserAccount(account);
          if (account.role === 'ADMIN' || nextUser.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
            await seedInitialFleetIfEmpty(nextUser.uid, account.name);
          }
        } catch (err) {
          console.error('Failed to sync account:', err);
        }
      } else {
        setUserAccount(null);
        setVehicles([]);
        setDrivers([]);
        setRequests([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Firestore real-time subscriptions gated strictly on authenticated state
  useEffect(() => {
    if (!authReady || !fbUser || !userAccount) return;

    const isAdmin =
      userAccount.role === 'ADMIN' ||
      (fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && fbUser.emailVerified);

    const unsubVehicles = subscribeVehicles(setVehicles);
    const unsubDrivers = subscribeDrivers(setDrivers);
    const unsubRequests = subscribeRequests(fbUser.uid, isAdmin, setRequests);

    return () => {
      unsubVehicles();
      unsubDrivers();
      unsubRequests();
    };
  }, [authReady, fbUser, userAccount]);

  // Real WebSocket connection to Node.js server (/ws) for live dispatch events
  useEffect(() => {
    if (!fbUser) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      socketRef.current = ws;
      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: 'join', role: activeTab }));
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            payload?: { nextDriver?: string | null };
          };
          if (msg.type === 'dispatch:rematch' && msg.payload?.nextDriver) {
            showToast(`Live dispatch rematch: assigned to ${msg.payload.nextDriver}.`);
          }
        } catch {
          // Ignore invalid socket frames
        }
      };
    } catch {
      // Ignore WebSocket errors if proxy blocks upgrade
    }
    return () => {
      ws?.close();
      socketRef.current = null;
    };
  }, [fbUser, activeTab, showToast]);

  const emitSocket = useCallback((type: string, payload: Record<string, unknown>) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type, payload }));
    }
  }, []);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Mandatory Demo Key Quota Banner */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('EMPLOYEE')}
            className="text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Digimo Fleet
          </button>

          {/* Zone 2: Clean single-line text nav links (Desktop) */}
          {fbUser && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Workspace roles">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    activeTab === item.id
                      ? 'text-blue-600 border-blue-600 font-semibold'
                      : 'border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            {fbUser ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignIn()}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {signingIn ? 'Signing in...' : 'Sign in'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <APIProvider apiKey={apiKey} libraries={['places', 'routes', 'marker']}>
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-10">
          {!authReady ? (
            <div className="py-20 text-center text-sm text-slate-500">Loading workspace...</div>
          ) : !fbUser || !userAccount ? (
            <div className="max-w-5xl mx-auto py-8 sm:py-14 space-y-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
                  <p className="text-xs font-semibold text-blue-700 tracking-wide">
                    Ride + Driver · Self-Drive · Delivery
                  </p>
                  <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.1]">
                    Smarter mobility for a more connected workplace.
                  </h1>
                  <p className="text-base text-slate-600 max-w-xl leading-relaxed">
                    Replace calls and spreadsheets with one clean five-step flow — Request, Approve, Match, Track, and Complete — built with privacy-by-design on-trip GPS across Web and Android.
                  </p>

                  {authError && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 max-w-md">
                      {authError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void handleSignIn()}
                      className="px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors min-h-[46px] disabled:opacity-60"
                    >
                      {signingIn ? 'Connecting Google Account...' : 'Sign in with Google to launch'}
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-slate-900">One experience · Four roles</span>
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-blue-600 text-white p-4">
                        <p className="text-xs font-mono opacity-80">01</p>
                        <p className="text-sm font-bold mt-2">Ride + Driver</p>
                        <p className="text-xs text-blue-100 mt-0.5">Auto-rematch dispatch</p>
                      </div>
                      <div className="rounded-xl bg-amber-300 text-slate-900 p-4">
                        <p className="text-xs font-mono text-slate-800">02</p>
                        <p className="text-sm font-bold mt-2">Self-Drive</p>
                        <p className="text-xs text-slate-800 mt-0.5">QR pickup & return</p>
                      </div>
                      <div className="rounded-xl bg-red-500 text-white p-4">
                        <p className="text-xs font-mono opacity-85">03</p>
                        <p className="text-sm font-bold mt-2">Delivery</p>
                        <p className="text-xs text-red-50 mt-0.5">Signature proof</p>
                      </div>
                      <div className="rounded-xl bg-slate-900 text-white p-4">
                        <p className="text-xs font-mono text-slate-400">04</p>
                        <p className="text-sm font-bold mt-2">Admin Cockpit</p>
                        <p className="text-xs text-slate-300 mt-0.5">Live map & CSV</p>
                      </div>
                    </div>
                  </div>
                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>On-trip GPS only · Auto-off</span>
                    <Car className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200 pt-8">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Less admin</h2>
                  <p className="text-xs text-slate-600 mt-1">
                    One structured flow replaces booking calls, chat threads, and manual car-pool spreadsheets.
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Better vehicle use</h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Shared EVs, sedans, and delivery vans stay visible, checked in via QR, and moving across teams.
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">GitHub-ready architecture</h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Includes monorepo specs for React, Node.js, React Native Android, Supabase SQL, and multi-AI workflows.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'EMPLOYEE' && (
                <EmployeeView
                  user={userAccount}
                  requests={requests}
                  vehicles={vehicles}
                  onNotify={showToast}
                  onEmitSocket={emitSocket}
                />
              )}
              {activeTab === 'DRIVER' && (
                <DriverView
                  drivers={drivers}
                  requests={requests}
                  vehicles={vehicles}
                  onNotify={showToast}
                  onEmitSocket={emitSocket}
                />
              )}
              {activeTab === 'MANAGER' && (
                <ManagerView
                  requests={requests}
                  drivers={drivers}
                  vehicles={vehicles}
                  onNotify={showToast}
                  onEmitSocket={emitSocket}
                />
              )}
              {activeTab === 'ADMIN' && (
                <AdminView
                  vehicles={vehicles}
                  drivers={drivers}
                  requests={requests}
                  onNotify={showToast}
                />
              )}
              {activeTab === 'BLUEPRINTS' && <BlueprintView />}
            </>
          )}
        </main>
      </APIProvider>

      {/* Mobile Bottom Tab Navigation (Natural Thumb Reach, <= 15% Sticky Cap) */}
      {fbUser && (
        <nav
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 h-16"
          aria-label="Mobile workspace navigation"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
                  active ? 'text-blue-600' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight truncate max-w-full px-1">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Completion Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 max-w-sm bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg border border-white/10"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DigimoFleetShell />
    </ErrorBoundary>
  );
}
