/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Shield, Plus, Home, User, ChevronLeft, CheckCircle2, Clock,
  AlertCircle, Wallet, ClipboardList, Bell, ArrowUpRight,
  MessageCircle, LogOut, Search, Filter, MoreVertical, ChevronRight,
  Send, MessageSquare, HelpCircle, Check, Lock, Gavel, QrCode,
  Camera, Mic, Image as ImageIcon, FileText, Paperclip,
  Play, Pause, X, Settings, Users, ShieldCheck, Info,
  Menu, CreditCard, Sparkles, Sun, Moon, Copy, ExternalLink, Minus, Trash2,
  Star, Layers, Timer, UserPlus, Link2, Share2,
  Phone, PhoneOff, PhoneIncoming, Video, VideoOff, MicOff, Volume2,
  Monitor, Smartphone, Globe, Edit3, Briefcase, ShoppingBag, Code, Palette,
  Database, Download, Upload, AlertTriangle, Printer, FileSpreadsheet, Activity, Server, BookOpen,
  Eye, EyeOff, ArrowDownLeft, ZoomIn, ZoomOut, RotateCw, RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';
import { auth, db, firebaseConfig, handleFirestoreError, OperationType } from './lib/firebase';
import {
  doc, getDoc, getDocFromServer, setDoc, serverTimestamp, disableNetwork, enableNetwork
} from 'firebase/firestore';
import { signInWithCustomToken, onAuthStateChanged, signOut } from 'firebase/auth';
import { apiFetch, getAuthHeaders, uploadMediaFile } from './lib/apiClient';
import { realtimeClient } from './services/realtimeClient';
import {
  getEscrowActions,
  EscrowAction,
  transitionEscrowContract,
  transitionMilestone,
  submitDealReview,
  isPendingPartyId,
  buildDealInviteUrl,
  extractDealInviteFromQr,
  fetchDealInvitePreview,
  claimAndSignDeal,
  DealInvitePreview,
} from './services/escrowService';
import { TelegramMessagesHub, TelegramChatRoom } from './components/TelegramMessenger';
import AdminUserManager, { PlatformLimits } from './components/AdminUserManager';
import { DealsView, CreateDealView } from './components/DealsWorkspace';
import ConfirmDialog from './components/ConfirmDialog';
import { HoldToSignControl, HoldToSignModal } from './components/HoldToSignControl';
import PrintableDocumentModal, { PrintableReceiptData } from './components/PrintableDocumentModal';
import OnboardingTutorialModal from './components/OnboardingTutorialModal';
import RulesAndHelpCenter from './components/RulesAndHelpCenter';
import LegalChatConsentPanel, { LegalChatConsent } from './components/LegalChatConsentPanel';
import { downloadCsvFile } from './lib/csvExport';
import {
  ADMIN_PERMISSION_META,
  AdminPermissionKey,
  AdminPermissions,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_SUPPORT_PERMISSIONS,
  hasAdminPermission,
  isStaffRole,
  normalizeAdminPermissions,
} from './lib/adminPermissions';
import {
  NotificationPreferences,
  DEFAULT_NOTIFICATION_PREFS,
  PushNavigationPayload,
  isBrowserPushSupported,
  getBrowserNotificationPermission,
  isPushBannerDismissed,
  dismissPushBanner,
  loadCachedNotificationPrefs,
  registerPushServiceWorker,
  fetchNotificationPreferences,
  saveNotificationPreferences,
  subscribeToBrowserPush,
  unsubscribeFromBrowserPush,
  syncExistingPushSubscription,
  sendServerTestPush,
  showLocalBrowserNotification,
  subscribeToSwNotificationClicks,
} from './services/pushNotifications';
import {
  validateIranianPayoutDestination,
  isValidIranianNationalId,
  isValidIranianCard,
  formatIranianCard,
  formatCardInputLive,
  formatShebaDisplay,
  detectIranianBankName,
} from './lib/bankValidation';
import { PWAInstallButton, OfflineIndicator } from './hooks/usePWA';
import {
  CanonicalDealStatus,
  DEFAULT_PLATFORM_FEE_PERCENT,
  buildTelegramBotDealLink,
  computeCommissionBreakdown,
  getCategoryMeta,
  getCommissionPayerLabel,
  getDealStatusMeta,
  getMilestoneStatusMeta,
  getPhoneCore10,
  isDisputedStatus,
  isUserDealBuyer,
  isUserDealSeller,
  isValidIranMobile,
  normalizeDealStatus,
  normalizeDigits,
  normalizeIranPhone,
  normalizeMilestoneStatus,
  parseIranMobile,
} from './lib/dealSync';

const toMillis = (ts: any): number => {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.toDate === 'function') return ts.toDate().getTime();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  const parsed = Date.parse(String(ts));
  return Number.isNaN(parsed) ? 0 : parsed;
};

const formatTimeFa = (ts: any): string => {
  const ms = toMillis(ts);
  if (!ms) return 'لحظاتی پیش';
  return new Date(ms).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
};

const formatDateFa = (ts: any): string => {
  const ms = toMillis(ts);
  if (!ms) return 'امروز';
  return new Date(ms).toLocaleDateString('fa-IR');
};

const formatDateTimeFa = (ts: any): string => {
  const ms = toMillis(ts);
  if (!ms) return 'اکنون';
  return new Date(ms).toLocaleString('fa-IR');
};

const getAvailableBalance = (user: UserProfile | null) =>
  Math.max(
    0,
    Number(user?.wallet_balance ?? 0) -
      Number(user?.escrow_locked_balance ?? 0) -
      Number(user?.pending_withdraw_total ?? 0)
  );

const remoteLog = (level: 'info' | 'warn' | 'error', message: string, details?: any) => {
  const logFn = console[level] || console.log;
  logFn(`[Mianji-${level.toUpperCase()}] ${message}`, details || '');

  if (details instanceof Error) {
    details = { message: details.message, stack: details.stack };
  }

  fetch('/api/logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ level, message, details })
  }).catch(() => {});
};

let firestoreClientReachable = true;

// Firestore connection validation helper called during app boot
const testFirestoreConnection = async () => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    firestoreClientReachable = false;
    return;
  }

  // Fast REST reachability check (3.5s) before opening a persistent Firestore Listen stream
  try {
    const projectId = (firebaseConfig as any).projectId;
    const databaseId = (firebaseConfig as any).firestoreDatabaseId || '(default)';
    const apiKey = (firebaseConfig as any).apiKey;
    if (projectId && apiKey) {
      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 3500);
      try {
        await fetch(
          `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/test/connection?key=${encodeURIComponent(apiKey)}`,
          { signal: controller.signal }
        );
      } finally {
        window.clearTimeout(abortTimer);
      }
    }
  } catch {
    // Direct browser access to firestore.googleapis.com is blocked/throttled; operate via backend API without triggering 10s SDK timeout
    firestoreClientReachable = false;
    await disableNetwork(db).catch(() => {});
    return;
  }

  let timedOut = false;
  const safeguardTimer = window.setTimeout(() => {
    timedOut = true;
    firestoreClientReachable = false;
    void disableNetwork(db).catch(() => {});
  }, 7000);

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    firestoreClientReachable = true;
  } catch (err: any) {
    const code = String(err?.code || '');
    const msg = String(err?.message || '');
    if (code === 'permission-denied') {
      firestoreClientReachable = true;
      return;
    }
    if (timedOut) {
      firestoreClientReachable = false;
      return;
    }
    if (msg.includes('the client is offline') || code === 'unavailable') {
      firestoreClientReachable = false;
      console.warn('Firestore client is temporarily offline or unreachable.');
    }
  } finally {
    window.clearTimeout(safeguardTimer);
  }
};

// --- Error Boundary ---
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  componentDidCatch(error: any, errorInfo: any) {
    remoteLog('error', `ErrorBoundary Catch: ${error?.message || 'Unknown'}`, { error, errorInfo });
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center bg-[#0E0F12] text-white font-sans" dir="rtl">
          <div className="w-16 h-16 bg-rose-500/10 rounded-2xl flex items-center justify-center text-rose-500 mb-6">
            <AlertCircle size={32} />
          </div>
          <h1 className="text-xl font-black mb-4">خطای سیستم</h1>
          <p className="text-slate-400 text-sm mb-8 leading-relaxed">برنامه با خطا مواجه شد. گزارش به سرور ارسال گردید.</p>
          <button onClick={() => window.location.reload()} className="h-12 px-8 bg-white text-black font-bold rounded-xl active:scale-95 transition-all">بارگذاری مجدد</button>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Types ---
type View =
  | 'auth'
  | 'dashboard'
  | 'deals'
  | 'create'
  | 'wallet'
  | 'profile'
  | 'detail'
  | 'support'
  | 'notifications'
  | 'messages'
  | 'contacts'
  | 'dispute'
  | 'marketplace'
  | 'admin';

type InfoModalType = 'rules' | 'about' | 'support' | 'settings' | 'invite' | 'kyc' | 'notif_prefs' | 'security' | null;

interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
}

export interface SavedBankMethod {
  id: string;
  type: 'card' | 'sheba';
  number: string;
  formatted: string;
  bank_name: string;
  label: string;
  holder_name?: string;
  is_default?: boolean;
  created_at?: string;
}

interface UserProfile {
  id: string | number;
  full_name: string | null;
  username?: string | null;
  avatar_url?: string | null;
  phone_number: string | null;
  role: string | null; // 'owner' | 'admin' | 'user'
  permissions?: Partial<AdminPermissions>;
  wallet_balance: number;
  escrow_locked_balance: number;
  pending_withdraw_total?: number;
  kyc_status: string;
  trust_score?: number;
  is_blocked?: boolean;
  blocked_reason?: string;
  max_deal_amount?: number;
  daily_withdraw_limit?: number;
  max_active_deals?: number;
  is_withdraw_locked?: boolean;
  is_deal_locked?: boolean;
  admin_note?: string;
  national_id?: string;
  kyc_id_card_url?: string;
  kyc_selfie_url?: string;
  kyc_bank_card?: string;
  kyc_bank_name?: string;
  kyc_match_status?: 'matched' | 'mismatch' | 'pending_manual';
  kyc_match_note?: string;
  kyc_match_checked_at?: string;
  kyc_submitted_at?: string;
  kyc_reject_reason?: string;
  saved_cards?: SavedBankMethod[];
  rating_avg?: number;
  rating_count?: number;
  completed_deals_count?: number;
}

interface ContractMilestone {
  id: string;
  order?: number;
  title: string;
  amount: number;
  status: string;
  deadline_days?: number;
  submitted_at?: string;
  completed_at?: string;
  auto_release_at?: string | null;
  delivery_note?: string;
  delivery_attachment_url?: string;
  revision_note?: string;
}

interface DealReview {
  id: string;
  contract_id: string;
  reviewer_id: string;
  reviewer_name: string;
  target_user_id: string;
  score: number;
  comment?: string;
  created_at: string;
}

interface Contract {
  id?: string;
  contract_id: string;
  title: string;
  amount: number;
  fee_percent?: number;
  fee_amount?: number;
  employer_fee?: number;
  freelancer_fee?: number;
  employer_total_payable?: number;
  net_seller_amount?: number;
  commission_payer?: 'freelancer' | 'employer' | 'shared' | string;
  staged_payment?: boolean;
  is_milestone?: boolean;
  milestones?: ContractMilestone[];
  free_edits?: number;
  free_edits_total?: number;
  free_edits_left?: number;
  work_submitted_at?: string;
  delivery_due_at?: string;
  auto_release_at?: string | null;
  auto_released?: boolean;
  escrow_deposit_status?: 'unpaid' | 'paid_locked' | 'released' | 'refunded' | string;
  buyer_rating_avg?: number;
  buyer_rating_count?: number;
  seller_rating_avg?: number;
  seller_rating_count?: number;
  reviews?: DealReview[];
  resolution?: {
    verdict: 'refund' | 'release' | 'split';
    seller_percent: number;
    buyer_percent: number;
    settled_amount?: number;
    seller_gross?: number;
    seller_net?: number;
    buyer_refund?: number;
    fee_amount?: number;
    note?: string;
    arbitrator_id?: string;
    arbitrator_name?: string;
    resolved_at?: string;
    decided_at?: string;
  };
  appeal?: {
    id: string;
    requester_id: string;
    requester_name: string;
    requester_role: 'buyer' | 'seller';
    reason: string;
    attachment_url?: string;
    status: 'pending' | 'accepted' | 'rejected';
    created_at: string;
    reviewed_by?: string;
    reviewed_by_name?: string;
    reviewed_at?: string;
    review_note?: string;
  };
  buyer_id: string | number | null;
  seller_id: string | number | null;
  buyer_name?: string;
  seller_name?: string;
  buyer_fullname?: string | null;
  buyer_phone?: string | null;
  buyer_national_id?: string | null;
  seller_fullname?: string | null;
  seller_phone?: string | null;
  seller_national_id?: string | null;
  creator_id?: string | number;
  created_by?: string | number;
  invite_mode?: boolean;
  invite_token?: string;
  bot_link?: string;
  pending_phone?: string;
  is_pending_counterparty?: boolean;
  status: string;
  created_at?: any;
  createdAt?: any;
  updated_at?: any;
  category?: string;
  description?: string;
  deadline?: string | number;
  revisions?: string | number;
  inspection_hours?: number | string;
  delivery_note?: string;
  delivery_attachment_url?: string;
  revision_note?: string;
  dispute_reason?: string;
  history?: Array<{
    event: string;
    timestamp: string;
    actor: string;
    actor_id?: string | number;
  }>;
  timeline?: Array<{
    id: string;
    type: string;
    status?: string;
    actor_id?: string | number;
    actor_name?: string;
    note?: string;
    attachment_url?: string;
    timestamp: string;
  }>;
  buyer?: UserProfile;
  seller?: UserProfile;
}

interface Message {
  id: string;
  contract_id: string;
  sender_id: string | number;
  message_text: string;
  message_type: 'text' | 'image' | 'voice' | 'file';
  attachment_url?: string;
  is_system?: boolean;
  created_at?: any;
}

// --- App Component ---
export default function App() {
  const [view, setView] = useState<View>('auth');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDebug, setIsDebug] = useState(localStorage.getItem('mianji_debug') === 'true');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showWebScanner, setShowWebScanner] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingInitialStep, setOnboardingInitialStep] = useState(0);
  const [isDarkMode, setIsDarkMode] = useState(() => localStorage.getItem('mianji_theme') !== 'light');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [infoModal, setInfoModal] = useState<InfoModalType>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [walletModalPreset, setWalletModalPreset] = useState<'deposit' | 'withdraw' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMobileChat, setActiveMobileChat] = useState<{ type: 'direct' | 'contract' | 'channel'; id: string } | null>(null);
  const [pendingInviteTarget, setPendingInviteTarget] = useState<{ contractId: string; token?: string; deferredForAuth?: boolean } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const pathMatch = window.location.pathname.match(/^\/deal\/([^/?#]+)/i);
      const pathDeal = pathMatch?.[1] ? decodeURIComponent(pathMatch[1]).replace(/\.pdf$/i, '').trim() : '';
      const signDeal = String(params.get('deal') || params.get('sign_deal') || pathDeal || '').trim();
      const token = String(params.get('token') || '').trim() || undefined;
      if (signDeal) {
        const target = { contractId: signDeal, token };
        sessionStorage.setItem('mianji_pending_sign_invite', JSON.stringify(target));
        return target;
      }
      const saved = sessionStorage.getItem('mianji_pending_sign_invite');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [pendingAdminTab, setPendingAdminTab] = useState<'receipts' | 'manage_users' | 'kyc' | 'support' | 'finance' | 'deals' | 'users' | 'readiness' | null>(() => {
    try {
      const valid = new Set(['receipts', 'manage_users', 'kyc', 'support', 'finance', 'deals', 'users', 'readiness']);
      const params = new URLSearchParams(window.location.search);
      const qTab = String(params.get('tab') || '').trim().toLowerCase();
      if (qTab && valid.has(qTab)) {
        sessionStorage.setItem('mianji_pending_admin_tab', qTab);
        return qTab as any;
      }
      const saved = String(sessionStorage.getItem('mianji_pending_admin_tab') || '').trim().toLowerCase();
      return saved && valid.has(saved) ? (saved as any) : null;
    } catch {
      return null;
    }
  });
  const [activeAdminInitialTab, setActiveAdminInitialTab] = useState<'receipts' | 'manage_users' | 'kyc' | 'support' | 'finance' | 'deals' | 'users' | 'readiness' | null>(null);

  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [loginPhone, setLoginPhone] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [otpChallenge, setOtpChallenge] = useState<string | null>(null);
  const [botAuthError, setBotAuthError] = useState<string>('');
  const sessionExpireGuardRef = useRef<number>(0);
  const [platformLimits, setPlatformLimits] = useState<PlatformLimits>({
    min_deal_amount: 10000,
    default_max_deal_amount: 100000000,
    default_daily_withdraw_limit: 50000000,
    default_max_active_deals: 10,
    max_admin_balance_adjust: 20000000,
    platform_fee_percent: DEFAULT_PLATFORM_FEE_PERCENT,
    deposit_card_number: '',
    deposit_card_holder: '',
    deposit_bank_name: '',
    deposit_sheba: '',
    deposit_note: '',
  });
  const [botUsername, setBotUsername] = useState('mianji_ir_bot');
  const [previewMode, setPreviewMode] = useState(!Boolean((import.meta as any).env?.PROD));
  const [platformStats, setPlatformStats] = useState<{ total_fees_collected: number }>({
    total_fees_collected: 0,
  });
  const [persistenceStatus, setPersistenceStatus] = useState<{
    mode: 'supabase' | 'firestore' | 'local_disk' | 'memory_ephemeral';
    supabaseReady?: boolean;
    supabaseConfigured?: boolean;
    supabaseHost?: string | null;
    firebaseAdminReady: boolean;
    projectId: string;
    databaseId: string;
    credentialSource: string;
    credentialDetail?: string;
    lastError: string | null;
    verifiedAt: string | null;
  } | null>(null);
  const [impersonatorAdmin, setImpersonatorAdmin] = useState<{ user: UserProfile; sessionToken: string | null } | null>(() => {
    try {
      const saved = localStorage.getItem('mianji_admin_return_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() => loadCachedNotificationPrefs());
  const [pushSubCount, setPushSubCount] = useState(0);
  const [pushActive, setPushActive] = useState(false);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(() => isPushBannerDismissed());

  const [showQuickCallModal, setShowQuickCallModal] = useState(false);
  const [activeCall, setActiveCall] = useState<{
    callId: string;
    peerId: string;
    peerName: string;
    mode: 'audio' | 'video';
    direction: 'outgoing' | 'incoming';
    status: 'ringing' | 'connecting' | 'connected';
    scope?: 'direct' | 'contract';
    chatId?: string;
    offerSdp?: any;
  } | null>(null);
  const [callMuted, setCallMuted] = useState(false);
  const [callCameraOff, setCallCameraOff] = useState(false);
  const [localCallStream, setLocalCallStream] = useState<MediaStream | null>(null);
  const [remoteCallStream, setRemoteCallStream] = useState<MediaStream | null>(null);

  const pendingUserRef = useRef<UserProfile | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewRef = useRef<View>(view);
  const activeChatRef = useRef(activeMobileChat);
  const notifPrefsRef = useRef<NotificationPreferences>(notifPrefs);
  const pushPermissionRef = useRef(pushPermission);
  const contractsRef = useRef<Contract[]>(contracts);
  const activeCallRef = useRef(activeCall);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  useEffect(() => {
    activeChatRef.current = activeMobileChat;
  }, [activeMobileChat]);
  useEffect(() => {
    notifPrefsRef.current = notifPrefs;
  }, [notifPrefs]);
  useEffect(() => {
    pushPermissionRef.current = pushPermission;
  }, [pushPermission]);
  useEffect(() => {
    contractsRef.current = contracts;
  }, [contracts]);
  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const notify = (message: string, type: ToastState['type'] = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  };

  const cleanupCallResources = () => {
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      localStreamRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalCallStream(null);
    setRemoteCallStream(null);
    setCallMuted(false);
    setCallCameraOff(false);
  };

  const createPeerConnection = (callId: string, peerId: string) => {
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });
    const remoteStream = new MediaStream();
    setRemoteCallStream(remoteStream);

    pc.ontrack = (event) => {
      event.streams?.[0]?.getTracks().forEach((track) => {
        remoteStream.addTrack(track);
      });
      if (event.track && !remoteStream.getTracks().some((t) => t.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }
      setRemoteCallStream(new MediaStream(remoteStream.getTracks()));
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        realtimeClient.sendCallEvent('call:signal', {
          callId,
          targetUserId: peerId,
          signal: {
            candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate,
          },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setActiveCall((prev) => (prev && prev.callId === callId ? { ...prev, status: 'connected' } : prev));
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        if (activeCallRef.current?.callId === callId) {
          cleanupCallResources();
          setActiveCall(null);
        }
      }
    };

    pcRef.current = pc;
    return pc;
  };

  const startCall = async (opts: {
    targetUserId: string;
    targetName: string;
    mode: 'audio' | 'video';
    scope: 'direct' | 'contract';
    chatId: string;
  }) => {
    const targetId = String(opts.targetUserId || '').trim();
    if (!targetId || isPendingPartyId(targetId)) {
      notify('طرف مقابل هنوز عضو میانجی نشده است', 'error');
      return;
    }
    if (String(user?.id || '') === targetId) {
      notify('امکان برقراری تماس با خودتان وجود ندارد', 'error');
      return;
    }
    if (activeCallRef.current) {
      notify('در حال حاضر یک تماس فعال دارید', 'info');
      return;
    }

    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        notify('مرورگر شما از تماس صوتی/تصویری پشتیبانی نمی‌کند', 'error');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: opts.mode === 'video',
      });
      localStreamRef.current = stream;
      setLocalCallStream(stream);
      setCallMuted(false);
      setCallCameraOff(false);

      const pc = createPeerConnection(callId, targetId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      setActiveCall({
        callId,
        peerId: targetId,
        peerName: opts.targetName || 'کاربر میانجی',
        mode: opts.mode,
        direction: 'outgoing',
        status: 'ringing',
        scope: opts.scope,
        chatId: opts.chatId,
      });

      const sent = realtimeClient.sendCallEvent('call:invite', {
        callId,
        targetUserId: targetId,
        mode: opts.mode,
        scope: opts.scope,
        chatId: opts.chatId,
        signal: { sdp: offer },
      });
      if (!sent) {
        cleanupCallResources();
        setActiveCall(null);
        notify('اتصال زنده برقرار نیست. لطفاً چند لحظه بعد تلاش کنید.', 'error');
      }
    } catch {
      cleanupCallResources();
      setActiveCall(null);
      notify('دسترسی به میکروفون یا دوربین داده نشد یا سخت‌افزار در دسترس نیست', 'error');
    }
  };

  const acceptIncomingCall = async () => {
    const cur = activeCallRef.current;
    if (!cur || cur.direction !== 'incoming' || !cur.offerSdp) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        notify('مرورگر از تماس پشتیبانی نمی‌کند', 'error');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: cur.mode === 'video',
      });
      localStreamRef.current = stream;
      setLocalCallStream(stream);
      setCallMuted(false);
      setCallCameraOff(false);

      const pc = createPeerConnection(cur.callId, cur.peerId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(cur.offerSdp));
      for (const ice of pendingIceRef.current) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(ice));
        } catch {}
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      setActiveCall((prev) => (prev ? { ...prev, status: 'connecting', offerSdp: undefined } : prev));
      realtimeClient.sendCallEvent('call:accept', {
        callId: cur.callId,
        targetUserId: cur.peerId,
        signal: { sdp: answer },
      });
    } catch {
      realtimeClient.sendCallEvent('call:reject', {
        callId: cur.callId,
        targetUserId: cur.peerId,
        reason: 'media_error',
      });
      cleanupCallResources();
      setActiveCall(null);
      notify('دسترسی به میکروفون یا دوربین برقرار نشد', 'error');
    }
  };

  const rejectIncomingCall = () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    realtimeClient.sendCallEvent('call:reject', {
      callId: cur.callId,
      targetUserId: cur.peerId,
      reason: 'declined',
    });
    cleanupCallResources();
    setActiveCall(null);
  };

  const endCurrentCall = (notifyPeer = true) => {
    const cur = activeCallRef.current;
    if (cur && notifyPeer) {
      realtimeClient.sendCallEvent('call:end', {
        callId: cur.callId,
        targetUserId: cur.peerId,
      });
    }
    cleanupCallResources();
    setActiveCall(null);
  };

  const toggleCallMute = () => {
    if (!localStreamRef.current) return;
    const nextMuted = !callMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setCallMuted(nextMuted);
  };

  const toggleCallCamera = () => {
    if (!localStreamRef.current) return;
    const nextOff = !callCameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setCallCameraOff(nextOff);
  };

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDarkMode);
    root.style.colorScheme = isDarkMode ? 'dark' : 'only light';
    localStorage.setItem('mianji_theme', isDarkMode ? 'dark' : 'light');

    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      colorSchemeMeta.setAttribute('content', isDarkMode ? 'dark' : 'only light');
    }
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isDarkMode ? '#0E0F12' : '#F0F2F5');
    }

    const tg = (window as any).Telegram?.WebApp;
    if (tg) {
      try {
        tg.setHeaderColor?.(isDarkMode ? '#0E0F12' : '#F0F2F5');
        tg.setBackgroundColor?.(isDarkMode ? '#0E0F12' : '#F0F2F5');
      } catch {}
    }
  }, [isDarkMode]);

  useEffect(() => {
    const handleOpenScanner = () => setShowWebScanner(true);
    document.addEventListener('open-qr-scanner', handleOpenScanner);
    return () => document.removeEventListener('open-qr-scanner', handleOpenScanner);
  }, []);

  useEffect(() => {
    const isViteHmrWsError = (reason: any, filename?: string) => {
      const msg = String(reason?.message || reason || '');
      const stack = String(reason?.stack || filename || '');
      return msg.includes('WebSocket closed without opened') && stack.includes('@vite/client');
    };

    const handleError = (event: ErrorEvent) => {
      if (isViteHmrWsError(event.error || event.message, event.filename)) return;
      remoteLog('error', `Global Error: ${event.message}`, {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        error: event.error
      });
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      if (isViteHmrWsError(event.reason)) {
        event.preventDefault();
        return;
      }
      remoteLog('error', `Unhandled Rejection: ${event.reason}`, event.reason);
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  const toggleDebug = () => {
    const newState = !isDebug;
    setIsDebug(newState);
    localStorage.setItem('mianji_debug', newState.toString());
    notify(newState ? 'حالت دیباگ فعال شد' : 'حالت دیباگ غیرفعال شد', 'info');
  };

  const fetchInitialData = async (userId: string | number) => {
    const uid = String(userId);
    try {
      const [dealsRes, notesRes, walletRes, profileRes] = await Promise.allSettled([
        apiFetch<{ success: boolean; deals?: Contract[] }>('/api/deals'),
        apiFetch<{ success: boolean; notifications?: any[] }>('/api/notifications'),
        apiFetch<{
          success: boolean;
          balances?: { wallet_balance: number; escrow_locked_balance: number; pending_withdraw_total?: number };
        }>('/api/wallet/requests'),
        apiFetch<{ success: boolean; user?: UserProfile }>('/api/profile'),
      ]);

      if (dealsRes.status === 'fulfilled' && dealsRes.value?.success && Array.isArray(dealsRes.value.deals)) {
        const sortedDeals = [...dealsRes.value.deals].sort(
          (a, b) => toMillis(b.createdAt || b.created_at) - toMillis(a.createdAt || a.created_at)
        );
        setContracts(sortedDeals);
      }

      if (notesRes.status === 'fulfilled' && notesRes.value?.success && Array.isArray(notesRes.value.notifications)) {
        setNotifications(notesRes.value.notifications);
      }

      const liveBalances =
        walletRes.status === 'fulfilled' && walletRes.value?.success ? walletRes.value.balances : undefined;

      if (
        profileRes.status === 'rejected' &&
        (profileRes.reason as any)?.status === 401 &&
        (localStorage.getItem('mianji_session_token') || localStorage.getItem('mianji_mock_user'))
      ) {
        const now = Date.now();
        if (now - sessionExpireGuardRef.current > 2000) {
          sessionExpireGuardRef.current = now;
          void handleLogout(true);
          notify('نشست شما منقضی شده است. لطفاً دوباره وارد شوید.', 'error');
        }
        return;
      }

      if (profileRes.status === 'fulfilled' && profileRes.value?.success && profileRes.value.user) {
        const serverUser = profileRes.value.user;
        setUser((prev) => {
          const nextUser: UserProfile = {
            ...(prev || ({} as UserProfile)),
            ...serverUser,
            id: String(serverUser.id || prev?.id || uid),
            wallet_balance: Number(liveBalances?.wallet_balance ?? serverUser.wallet_balance ?? 0),
            escrow_locked_balance: Number(
              liveBalances?.escrow_locked_balance ?? serverUser.escrow_locked_balance ?? 0
            ),
            pending_withdraw_total: Number(liveBalances?.pending_withdraw_total ?? 0),
            saved_cards: Array.isArray(serverUser.saved_cards)
              ? serverUser.saved_cards
              : Array.isArray(prev?.saved_cards)
              ? prev.saved_cards
              : [],
          };
          localStorage.setItem('mianji_mock_user', JSON.stringify(nextUser));
          return nextUser;
        });
      } else if (liveBalances) {
        setUser((prev) => {
          if (!prev || String(prev.id) !== uid) return prev;
          const nextUser = {
            ...prev,
            wallet_balance: Number(liveBalances.wallet_balance ?? prev.wallet_balance ?? 0),
            escrow_locked_balance: Number(liveBalances.escrow_locked_balance ?? prev.escrow_locked_balance ?? 0),
            pending_withdraw_total: Number(liveBalances.pending_withdraw_total ?? prev.pending_withdraw_total ?? 0),
          };
          localStorage.setItem('mianji_mock_user', JSON.stringify(nextUser));
          return nextUser;
        });
      } else if (auth.currentUser && firestoreClientReachable) {
        try {
          const userDoc = await Promise.race([
            getDoc(doc(db, 'users', uid)),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('firestore-read-timeout')), 7000)),
          ]);
          if (userDoc.exists()) {
            const fresh = { id: userDoc.id, ...userDoc.data() } as UserProfile;
            setUser(fresh);
            localStorage.setItem('mianji_mock_user', JSON.stringify(fresh));
          }
        } catch (err: any) {
          if (String(err?.code || '') === 'permission-denied') {
            handleFirestoreError(err, OperationType.GET, `users/${uid}`);
          }
          if (String(err?.message || '') === 'firestore-read-timeout') {
            firestoreClientReachable = false;
            await disableNetwork(db).catch(() => {});
          }
        }
      }
    } catch (err) {
      remoteLog('warn', 'Fetch Initial Data error', err);
    }
  };

  // Auth & Init
  useEffect(() => {
    void testFirestoreConnection();

    let magicToken = '';
    try {
      const searchParams = new URLSearchParams(window.location.search);
      magicToken = String(searchParams.get('tg_login') || '').trim();
      if (magicToken) {
        searchParams.delete('tg_login');
        const nextQuery = searchParams.toString();
        const cleanUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash || ''}`;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch {}

    const tg = (window as any).Telegram?.WebApp;
    if (tg) {
      try {
        tg.expand();
        tg.ready();
      } catch {}
    }
    const tgInitData = typeof tg?.initData === 'string' ? tg.initData.trim() : '';
    let botAutoLoginPending = Boolean(magicToken || tgInitData);

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      try {
        // Explicit ?tg_login link must replace any stale cached user before rendering dashboard
        if (magicToken && botAutoLoginPending) {
          return;
        }
        if (tgInitData && botAutoLoginPending && !fbUser) {
          return;
        }

        const savedMock = localStorage.getItem('mianji_mock_user');
        const savedSession = localStorage.getItem('mianji_session_token');
        if (savedMock && savedSession) {
          try {
            const parsed = JSON.parse(savedMock) as UserProfile;
            if (parsed?.id === 'u_admin_owner') {
              localStorage.removeItem('mianji_mock_user');
              localStorage.removeItem('mianji_session_token');
              localStorage.removeItem('mianji_demo_mode');
            } else if (parsed?.id) {
              setUser(parsed);
              setIsAuthenticated(true);
              setView((prev) => (prev === 'auth' ? 'dashboard' : prev));
              fetchInitialData(parsed.id);
              return;
            }
          } catch {
            localStorage.removeItem('mianji_mock_user');
          }
        }

        if (fbUser) {
          const userRef = doc(db, 'users', fbUser.uid);
          let userDoc: any = null;
          if (firestoreClientReachable) {
            await enableNetwork(db).catch(() => {});
            try {
              userDoc = await Promise.race([
                getDoc(userRef),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('firestore-read-timeout')), 7000)),
              ]);
            } catch (readErr: any) {
              if (String(readErr?.code || '') === 'permission-denied') {
                // Keep server-issued session alive even if direct browser Firestore read is restricted
                remoteLog('warn', 'Firestore user profile read restricted; keeping server session', readErr?.message);
              } else if (String(readErr?.message || '') === 'firestore-read-timeout') {
                firestoreClientReachable = false;
                await disableNetwork(db).catch(() => {});
              } else {
                remoteLog('warn', 'Firestore profile read fallback activated', readErr?.message);
              }
            }
          }
          if (userDoc?.exists?.()) {
            const userData = { id: userDoc.id, ...userDoc.data() } as UserProfile;
            setUser(userData);
            setIsAuthenticated(true);
            setView((prev) => (prev === 'auth' ? 'dashboard' : prev));
            fetchInitialData(fbUser.uid);
          } else if (pendingUserRef.current) {
            const pending = pendingUserRef.current;
            const profileData = {
              id: fbUser.uid,
              phone_number: String(pending.phone_number || ''),
              full_name: String(pending.full_name || 'کاربر میانجی'),
              kyc_status: 'pending',
              wallet_balance: 0,
              escrow_locked_balance: 0,
              role: 'user',
              updatedAt: serverTimestamp()
            };
            try {
              await setDoc(userRef, profileData);
            } catch (writeErr: any) {
              remoteLog('warn', 'Could not create Firestore user profile, using session profile', writeErr?.message);
            }
            const activeProfile: UserProfile = {
              ...pending,
              id: fbUser.uid
            };
            pendingUserRef.current = null;
            setUser(activeProfile);
            setIsAuthenticated(true);
            setView('dashboard');
            fetchInitialData(fbUser.uid);
          } else {
            remoteLog('warn', `Firebase user ${fbUser.uid} has no Firestore profile.`);
            setIsAuthenticated(false);
            setUser(null);
            setView('auth');
          }
        } else {
          // Restore server-token session if present (rejecting legacy u_admin_owner demo cache)
          const savedMock = localStorage.getItem('mianji_mock_user');
          const savedSession = localStorage.getItem('mianji_session_token');
          if (savedMock) {
            try {
              const parsed = JSON.parse(savedMock) as UserProfile;
              if (parsed?.id === 'u_admin_owner') {
                localStorage.removeItem('mianji_mock_user');
                localStorage.removeItem('mianji_session_token');
                localStorage.removeItem('mianji_demo_mode');
              } else if (parsed?.id && savedSession) {
                setUser(parsed);
                setIsAuthenticated(true);
                setView((prev) => (prev === 'auth' ? 'dashboard' : prev));
                fetchInitialData(parsed.id);
                return;
              } else if (parsed?.id && localStorage.getItem('mianji_demo_mode') === '1') {
                setUser(parsed);
                setIsAuthenticated(true);
                setView((prev) => (prev === 'auth' ? 'dashboard' : prev));
                fetchInitialData(parsed.id);
                return;
              } else {
                localStorage.removeItem('mianji_mock_user');
              }
            } catch {
              localStorage.removeItem('mianji_mock_user');
            }
          }
          setIsAuthenticated(false);
          setUser(null);
          setView('auth');
        }
      } catch (err: any) {
        remoteLog('error', 'Auth state change initialization failed', err);
      } finally {
        if (!botAutoLoginPending) {
          setLoading(false);
        }
      }
    });

    const completeBotSession = async (data: any, label = 'خوش آمدید!') => {
      if (data?.sessionToken) {
        localStorage.setItem('mianji_session_token', data.sessionToken);
      }
      if (data?.success && data?.user) {
        setBotAuthError('');
        localStorage.setItem('mianji_mock_user', JSON.stringify(data.user));
        setUser(data.user);
        setIsAuthenticated(true);
        setIsOtpSent(false);
        setView('dashboard');
        fetchInitialData(data.user.id);
        notify(label, 'success');
        if (data?.customToken) {
          pendingUserRef.current = data.user;
          void signInWithCustomToken(auth, data.customToken).catch((authErr) => {
            remoteLog('warn', 'Bot customToken sign-in fallback activated', authErr);
          });
        } else if (auth.currentUser) {
          void signOut(auth).catch(() => {});
        }
      }
    };

    const failBotAutoLogin = (errMsg: string) => {
      localStorage.removeItem('mianji_session_token');
      localStorage.removeItem('mianji_mock_user');
      setBotAuthError(errMsg);
      setIsAuthenticated(false);
      setUser(null);
      setView('auth');
      notify(errMsg, 'error');
    };

    // Priority 1: Direct one-click Magic Login token from Telegram Bot (?tg_login=...)
    if (magicToken) {
      fetch('/api/auth/telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: magicToken }),
      })
        .then((res) => res.json().catch(() => ({})))
        .then(async (data) => {
          if (data?.success) {
            await completeBotSession(data, 'ورود مستقیم از ربات تلگرام انجام شد');
          } else {
            failBotAutoLogin(data?.error || 'لینک ورود منقضی یا قبلاً استفاده شده است. لطفاً از ربات لینک جدید دریافت کنید.');
          }
        })
        .catch((err) => {
          remoteLog('warn', 'Telegram magic link login failed', err);
          failBotAutoLogin('ارتباط با سرور برای تایید لینک ورود برقرار نشد. لطفاً دوباره تلاش کنید.');
        })
        .finally(() => {
          botAutoLoginPending = false;
          setLoading(false);
        });
    } else if (tgInitData && !auth.currentUser) {
      // Priority 2: Telegram Web App (Mini App) auto-login
      fetch('/api/auth/telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: tgInitData }),
      })
        .then((res) => res.json().catch(() => ({})))
        .then(async (data) => {
          if (data?.success) {
            await completeBotSession(data, 'خوش آمدید!');
          } else {
            failBotAutoLogin(data?.error || 'احراز هویت مینی‌اپ تلگرام ناموفق بود.');
          }
        })
        .catch((err) => {
          remoteLog('warn', 'Telegram WebApp auto-login failed', err);
          failBotAutoLogin('خطا در اتصال خودکار مینی‌اپ تلگرام به سرور.');
        })
        .finally(() => {
          botAutoLoginPending = false;
          setLoading(false);
        });
    } else {
      botAutoLoginPending = false;
    }

    fetch('/api/limits/effective')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.limits) setPlatformLimits(d.limits);
        if (d.success && d.platformStats) setPlatformStats(d.platformStats);
        if (d.success && d.bot_username) setBotUsername(String(d.bot_username).replace(/^@/, ''));
        if (d.success && typeof d.previewMode === 'boolean') setPreviewMode(d.previewMode);
        if (d.success && d.persistence) setPersistenceStatus(d.persistence);
      })
      .catch(() => {});

    return () => unsubscribe();
  }, []);

  const navigateFromPushPayload = (payload: PushNavigationPayload) => {
    try {
      const parsedUrl = payload.url ? new URL(payload.url, window.location.origin) : null;
      const qView = (parsedUrl?.searchParams.get('view') || '') as View;
      const cid = payload.contract_id || parsedUrl?.searchParams.get('contract_id') || '';
      const scope = (payload.scope || parsedUrl?.searchParams.get('scope') || '') as 'direct' | 'contract' | 'channel' | '';
      const chatId = payload.chat_id || payload.channel_id || parsedUrl?.searchParams.get('chat_id') || '';

      if (cid) {
        const found = contractsRef.current.find((c) => c.contract_id === cid);
        if (found) {
          localStorage.setItem('selected_contract', JSON.stringify(found));
        } else {
          localStorage.setItem('selected_contract', JSON.stringify({ contract_id: cid }));
        }
        setView(qView === 'dispute' ? 'dispute' : 'detail');
        return;
      }

      if (scope && chatId && (scope === 'direct' || scope === 'contract' || scope === 'channel')) {
        setActiveMobileChat({ type: scope, id: chatId });
        setView('messages');
        return;
      }

      const qTab = (parsedUrl?.searchParams.get('tab') || '').trim().toLowerCase();
      if (qTab && ['receipts', 'manage_users', 'kyc', 'support', 'finance', 'deals', 'users', 'readiness'].includes(qTab)) {
        setPendingAdminTab(qTab as any);
        setView('admin');
        return;
      }

      if (qView && ['dashboard', 'deals', 'wallet', 'messages', 'profile', 'support', 'notifications', 'dispute', 'detail', 'admin'].includes(qView)) {
        setView(qView);
      } else if (payload.kind === 'wallet') {
        setView('wallet');
      } else if (payload.kind === 'support') {
        setView('support');
      } else if (payload.kind === 'message' || payload.kind === 'channel') {
        setView('messages');
      } else {
        setView('notifications');
      }
    } catch {}
  };

  useEffect(() => {
    return subscribeToSwNotificationClicks(navigateFromPushPayload);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (pendingInviteTarget?.deferredForAuth) {
      setPendingInviteTarget((prev) => (prev ? { ...prev, deferredForAuth: false } : null));
    }
    const params = new URLSearchParams(window.location.search);
    const pathDealMatch = window.location.pathname.match(/^\/deal\/([^/?#]+)/i);
    const pathDealId = pathDealMatch?.[1] ? decodeURIComponent(pathDealMatch[1]).replace(/\.pdf$/i, '').trim() : '';
    const dealLink = String(params.get('deal') || params.get('sign_deal') || pathDealId || '').trim();
    const tokenLink = String(params.get('token') || '').trim() || undefined;
    const validAdminTabs = new Set(['receipts', 'manage_users', 'kyc', 'support', 'finance', 'deals', 'users', 'readiness']);
    const qTabRaw = String(params.get('tab') || '').trim().toLowerCase();
    const resolvedAdminTab = (validAdminTabs.has(qTabRaw) ? qTabRaw : pendingAdminTab) as any;
    const paymentStatus = params.get('payment_status');
    const payAmt = params.get('amount');
    const payRef = params.get('ref');
    const qView = params.get('view') as View | null;
    const cid = params.get('contract_id');
    const scope = params.get('scope') as 'direct' | 'contract' | 'channel' | null;
    const chatId = params.get('chat_id');

    if (dealLink) {
      const target = { contractId: dealLink, token: tokenLink, deferredForAuth: false };
      try {
        sessionStorage.setItem('mianji_pending_sign_invite', JSON.stringify({ contractId: dealLink, token: tokenLink }));
      } catch {}
      setPendingInviteTarget(target);
    } else if (resolvedAdminTab && user?.role) {
      try {
        sessionStorage.removeItem('mianji_pending_admin_tab');
      } catch {}
      setPendingAdminTab(null);
      const isAllowed =
        resolvedAdminTab === 'receipts'
          ? hasAdminPermission(user, 'manage_receipts') || hasAdminPermission(user, 'manage_finance')
          : resolvedAdminTab === 'kyc'
          ? hasAdminPermission(user, 'manage_kyc')
          : resolvedAdminTab === 'support'
          ? hasAdminPermission(user, 'manage_support')
          : resolvedAdminTab === 'finance'
          ? hasAdminPermission(user, 'manage_finance')
          : resolvedAdminTab === 'deals'
          ? hasAdminPermission(user, 'manage_disputes')
          : resolvedAdminTab === 'manage_users'
          ? hasAdminPermission(user, 'manage_users')
          : user.role === 'owner';
      if (isAllowed) {
        setActiveAdminInitialTab(resolvedAdminTab);
        setView('admin');
      } else {
        notify('شما مجوز دسترسی به این بخش از پنل مدیریت را ندارید.', 'error');
      }
    } else if (paymentStatus === 'success') {
      notify(
        `پرداخت با موفقیت انجام شد${payAmt ? ` (${Number(payAmt).toLocaleString()} تومان)` : ''}${payRef ? ` • کد پیگیری: ${payRef}` : ''}`,
        'success'
      );
      setView('wallet');
    } else if (paymentStatus === 'failed') {
      notify('پرداخت لغو شد یا ناموفق بود.', 'error');
      setView('wallet');
    } else if (cid || qView || (scope && chatId)) {
      navigateFromPushPayload({
        url: window.location.pathname + window.location.search,
        contract_id: cid,
        scope: scope === 'direct' || scope === 'contract' ? scope : null,
        chat_id: chatId,
      });
    }

    if (window.location.search || pathDealMatch) {
      window.history.replaceState({}, '', pathDealMatch ? '/' : window.location.pathname);
    }
  }, [isAuthenticated, user?.id, user?.role, pendingAdminTab]);

  // First-login onboarding tutorial trigger (per user)
  useEffect(() => {
    if (!isAuthenticated || !user?.id || pendingInviteTarget) return;
    try {
      const key = `mianji_onboarding_v1_done_${user.id}`;
      if (!localStorage.getItem(key)) {
        setOnboardingInitialStep(0);
        setShowOnboarding(true);
      }
    } catch {}
  }, [isAuthenticated, user?.id, pendingInviteTarget]);

  const handleCloseOnboarding = () => {
    setShowOnboarding(false);
    if (user?.id) {
      try {
        localStorage.setItem(`mianji_onboarding_v1_done_${user.id}`, '1');
      } catch {}
    }
  };

  const refreshPushState = async () => {
    setPushPermission(getBrowserNotificationPermission());
    const { prefs, subscriptionsCount, hasLocalSubscription } = await fetchNotificationPreferences();
    setNotifPrefs(prefs);
    setPushSubCount(subscriptionsCount);
    setPushActive(hasLocalSubscription);
  };

  const handleEnablePush = async () => {
    const res = await subscribeToBrowserPush();
    setPushPermission(res.permission);
    if (res.success) {
      setPushActive(true);
      setPushBannerDismissed(true);
      dismissPushBanner();
      await refreshPushState();
      notify('اعلان لحظه‌ای مرورگر با موفقیت فعال شد', 'success');
    } else {
      notify(res.error || 'امکان فعال‌سازی اعلان وجود ندارد', 'error');
    }
    return res;
  };

  const handleDisablePush = async () => {
    await unsubscribeFromBrowserPush();
    setPushActive(false);
    await refreshPushState();
    notify('اعلان مرورگر برای این دستگاه غیرفعال شد', 'info');
  };

  const handleUpdateNotifPrefs = async (partial: Partial<NotificationPreferences>) => {
    const next = await saveNotificationPreferences(partial);
    setNotifPrefs(next);
    notify('تنظیمات اطلاع‌رسانی ذخیره شد', 'success');
  };

  const handleTestPush = async () => {
    try {
      const res = await sendServerTestPush();
      if (res.deliveredCount > 0) {
        notify(`اعلان آزمایشی برای ${res.deliveredCount} دستگاه ارسال شد`, 'success');
      } else {
        const shown = await showLocalBrowserNotification({
          title: '🛡️ تست اعلان فوری میانجی',
          body: 'این یک پیش‌نمایش محلی اعلان مرورگر است و اتصال به‌درستی کار می‌کند.',
          tag: `mianji-test-${Date.now()}`,
          url: '/?view=notifications',
          onClick: () => setView('notifications'),
        });
        notify(
          shown
            ? 'اعلان آزمایشی در این مرورگر نمایش داده شد'
            : 'لطفاً ابتدا مجوز اعلان مرورگر را فعال کنید',
          shown ? 'success' : 'error'
        );
      }
    } catch {
      notify('خطا در ارسال اعلان آزمایشی', 'error');
    }
  };

  const handleDismissPushBanner = () => {
    dismissPushBanner();
    setPushBannerDismissed(true);
  };

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      realtimeClient.disconnect();
      return;
    }

    const uid = String(user.id);
    realtimeClient.connect(uid);
    void registerPushServiceWorker()
      .then(() => syncExistingPushSubscription())
      .then(() => refreshPushState())
      .catch(() => {});

    const offDeal = realtimeClient.on('deal:updated', (payload: any) => {
      if (!payload?.contract) return;
      const updated = payload.contract as Contract;
      setContracts((prev) => {
        const exists = prev.some((c) => c.contract_id === updated.contract_id);
        const next = exists
          ? prev.map((c) => (c.contract_id === updated.contract_id ? { ...c, ...updated } : c))
          : [updated, ...prev];
        return next.sort((a, b) => toMillis(b.createdAt || b.created_at) - toMillis(a.createdAt || a.created_at));
      });
      try {
        const sel = localStorage.getItem('selected_contract');
        if (sel) {
          const parsedSel = JSON.parse(sel);
          if (parsedSel.contract_id === updated.contract_id) {
            localStorage.setItem('selected_contract', JSON.stringify(updated));
          }
        }
      } catch {}

      if (payload.balances?.[uid]) {
        const b = payload.balances[uid];
        setUser((prev) => {
          if (!prev) return prev;
          const nextUser = {
            ...prev,
            wallet_balance: Number(b.wallet_balance ?? prev.wallet_balance ?? 0),
            escrow_locked_balance: Number(b.escrow_locked_balance ?? prev.escrow_locked_balance ?? 0)
          };
          localStorage.setItem('mianji_mock_user', JSON.stringify(nextUser));
          return nextUser;
        });
      }

      const lastStep = Array.isArray(updated.timeline) && updated.timeline.length > 0
        ? updated.timeline[updated.timeline.length - 1]
        : null;
      const actorId = lastStep?.actor_id ? String(lastStep.actor_id) : '';
      if (
        actorId !== uid &&
        pushPermissionRef.current === 'granted' &&
        notifPrefsRef.current.deals_enabled &&
        (document.hidden || notifPrefsRef.current.foreground_alerts)
      ) {
        const label = getDealStatusMeta(updated.status).label || 'تغییر وضعیت معامله';
        void showLocalBrowserNotification({
          title: `معامله ${updated.contract_id}`,
          body: `${updated.title || 'قرارداد میانجی'} • ${label}`,
          tag: `mianji-deal-${updated.contract_id}-${updated.status}`,
          url: `/?view=detail&contract_id=${updated.contract_id}`,
          data: { kind: 'deal', contract_id: updated.contract_id },
          onClick: () => navigateFromPushPayload({ kind: 'deal', contract_id: updated.contract_id }),
        });
      }
    });

    const offChatMessage = realtimeClient.on('chat:message', (payload: any) => {
      const msg = payload?.message;
      const scope = payload?.scope;
      const chatId = payload?.chatId;
      if (!msg || String(msg.sender_id) === uid) return;
      if (pushPermissionRef.current !== 'granted' || !notifPrefsRef.current.messages_enabled) return;

      const isViewingThisRoom =
        viewRef.current === 'messages' &&
        activeChatRef.current?.type === scope &&
        String(activeChatRef.current?.id) === String(chatId);

      if (document.hidden || (notifPrefsRef.current.foreground_alerts && !isViewingThisRoom)) {
        void showLocalBrowserNotification({
          title: msg.sender_name ? `پیام از ${msg.sender_name}` : 'پیام جدید در میانجی',
          body: msg.message_text || 'فایل جدید ارسال شد',
          tag: `mianji-msg-${msg.id}`,
          url: `/?view=messages&scope=${scope}&chat_id=${chatId}`,
          data: { kind: 'message', scope, chat_id: String(chatId) },
          onClick: () => navigateFromPushPayload({ kind: 'message', scope, chat_id: String(chatId) }),
        });
      }
    });

    const offChannelPost = realtimeClient.on('channel:post', (payload: any) => {
      const post = payload?.post;
      const channelId = payload?.channelId;
      if (!post || post.silent || String(post.author_id) === uid) return;
      if (pushPermissionRef.current !== 'granted' || !notifPrefsRef.current.channels_enabled) return;

      const isViewingChannel =
        viewRef.current === 'messages' &&
        activeChatRef.current?.type === 'channel' &&
        String(activeChatRef.current?.id) === String(channelId);

      if (document.hidden || (notifPrefsRef.current.foreground_alerts && !isViewingChannel)) {
        void showLocalBrowserNotification({
          title: `📢 ${post.author_name || 'کانال میانجی'}`,
          body: String(post.text || '').slice(0, 140),
          tag: `mianji-channel-${post.id}`,
          url: `/?view=messages&scope=channel&chat_id=${channelId}`,
          data: { kind: 'channel', channel_id: String(channelId) },
          onClick: () => navigateFromPushPayload({ kind: 'channel', channel_id: String(channelId) }),
        });
      }
    });

    const offWallet = realtimeClient.on('wallet:updated', (payload: any) => {
      if (String(payload?.userId) !== uid || !payload?.balances) return;
      const b = payload.balances;
      setUser((prev) => {
        if (!prev) return prev;
        const nextUser = {
          ...prev,
          wallet_balance: Number(b.wallet_balance ?? prev.wallet_balance ?? 0),
          escrow_locked_balance: Number(b.escrow_locked_balance ?? prev.escrow_locked_balance ?? 0),
          pending_withdraw_total: Number(b.pending_withdraw_total ?? prev.pending_withdraw_total ?? 0),
        };
        localStorage.setItem('mianji_mock_user', JSON.stringify(nextUser));
        return nextUser;
      });
    });

    const offUserUpdated = realtimeClient.on('user:updated', (payload: any) => {
      if (String(payload?.userId) !== uid || !payload?.user) return;
      setUser((prev) => {
        if (!prev) return prev;
        const nextUser = { ...prev, ...payload.user };
        localStorage.setItem('mianji_mock_user', JSON.stringify(nextUser));
        return nextUser;
      });
    });

    const offNote = realtimeClient.on('notification:new', (payload: any) => {
      if (String(payload?.userId) !== uid || !payload?.notification) return;
      const note = payload.notification;
      setNotifications((prev) => (prev.some((n) => n.id === note.id) ? prev : [note, ...prev]));
      const noteTitle = String(note.title || 'اعلان جدید');
      const noteBody = String(note.message || note.body || note.text || '');
      const noteType: ToastState['type'] =
        /رد|لغو|خطا/.test(noteTitle) ? 'error' : /تایید|تکمیل|قفل/.test(noteTitle) ? 'success' : 'info';
      if (noteBody) {
        notify(`${noteTitle}: ${noteBody}`, noteType);
      } else {
        notify(noteTitle, noteType);
      }
      if (
        pushPermissionRef.current === 'granted' &&
        (document.hidden || notifPrefsRef.current.foreground_alerts)
      ) {
        void showLocalBrowserNotification({
          title: noteTitle,
          body: noteBody || 'یک به‌روزرسانی جدید ثبت شد.',
          tag: `mianji-note-${note.id}`,
          url: note.url || '/',
          data: {
            kind: note.kind || 'system',
            url: note.url || '/',
            contract_id: note.contract_id || undefined,
          },
          onClick: () =>
            navigateFromPushPayload({
              kind: note.kind || 'system',
              url: note.url || '/',
              contract_id: note.contract_id || undefined,
            }),
        });
      }
    });

    const offCallInvite = realtimeClient.on('call:invite', (payload: any) => {
      if (!payload?.callId || !payload?.fromUserId) return;
      if (activeCallRef.current) {
        realtimeClient.sendCallEvent('call:reject', {
          callId: payload.callId,
          targetUserId: payload.fromUserId,
          reason: 'busy',
        });
        return;
      }
      pendingIceRef.current = [];
      setActiveCall({
        callId: String(payload.callId),
        peerId: String(payload.fromUserId),
        peerName: String(payload.fromName || payload.callerName || 'کاربر میانجی'),
        mode: payload.mode === 'video' ? 'video' : 'audio',
        direction: 'incoming',
        status: 'ringing',
        scope: payload.scope,
        chatId: payload.chatId,
        offerSdp: payload.signal?.sdp || payload.sdp,
      });
    });

    const offCallAccept = realtimeClient.on('call:accept', async (payload: any) => {
      if (!payload?.callId || activeCallRef.current?.callId !== payload.callId) return;
      const pc = pcRef.current;
      const answerSdp = payload.signal?.sdp || payload.sdp;
      if (pc && answerSdp) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(answerSdp));
          for (const ice of pendingIceRef.current) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(ice));
            } catch {}
          }
          pendingIceRef.current = [];
          setActiveCall((prev) => (prev && prev.callId === payload.callId ? { ...prev, status: 'connecting' } : prev));
        } catch {}
      }
    });

    const offCallSignal = realtimeClient.on('call:signal', async (payload: any) => {
      if (!payload?.callId || activeCallRef.current?.callId !== payload.callId) return;
      const pc = pcRef.current;
      const candidate = payload.signal?.candidate || payload.candidate;
      if (candidate) {
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch {}
        } else {
          pendingIceRef.current.push(candidate);
        }
      }
    });

    const offCallReject = realtimeClient.on('call:reject', (payload: any) => {
      if (!payload?.callId || activeCallRef.current?.callId !== payload.callId) return;
      cleanupCallResources();
      setActiveCall(null);
      notify(payload.reason === 'busy' ? 'کاربر در حال مکالمه دیگری است' : 'تماس توسط طرف مقابل رد شد', 'info');
    });

    const offCallEnd = realtimeClient.on('call:end', (payload: any) => {
      if (!payload?.callId || activeCallRef.current?.callId !== payload.callId) return;
      cleanupCallResources();
      setActiveCall(null);
      notify('تماس پایان یافت', 'info');
    });

    const offCallUnavailable = realtimeClient.on('call:unavailable', (payload: any) => {
      if (!payload?.callId || activeCallRef.current?.callId !== payload.callId) return;
      cleanupCallResources();
      setActiveCall(null);
      notify('طرف مقابل در حال حاضر آنلاین نیست', 'error');
    });

    let lastForegroundSyncAt = Date.now();
    const triggerForegroundSync = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastForegroundSyncAt < 15000) return;
      lastForegroundSyncAt = now;
      void fetchInitialData(uid);
    };
    document.addEventListener('visibilitychange', triggerForegroundSync);
    window.addEventListener('focus', triggerForegroundSync);

    return () => {
      document.removeEventListener('visibilitychange', triggerForegroundSync);
      window.removeEventListener('focus', triggerForegroundSync);
      offDeal();
      offChatMessage();
      offChannelPost();
      offWallet();
      offUserUpdated();
      offNote();
      offCallInvite();
      offCallAccept();
      offCallSignal();
      offCallReject();
      offCallEnd();
      offCallUnavailable();
    };
  }, [isAuthenticated, user?.id]);

  const handleLogin = async (phone: string) => {
    const parsedPhone = parseIranMobile(phone);
    if (!parsedPhone.valid) {
      return { error: 'شماره همراه وارد شده معتبر نیست' };
    }
    const cleanPhone = parsedPhone.local;
    setIsLoggingIn(true);
    setPreviewOtp(null);
    remoteLog('info', `Login attempt for phone: ${cleanPhone}`);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 28000);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ phone: cleanPhone })
      });

      const rawText = await res.text();
      let otpRes: any = {};
      try {
        otpRes = JSON.parse(rawText);
      } catch {
        remoteLog('error', 'send-otp returned non-JSON', rawText.slice(0, 300));
        return {
          error:
            res.status === 504 || res.status === 502
              ? 'پاسخ سرور با تاخیر همراه شد. اگر کد تایید در ربات تلگرام برای شما ارسال شده، می‌توانید کد را وارد کنید یا دوباره تلاش نمایید.'
              : 'سرور در حال بارگذاری است. لطفاً چند لحظه دیگر امتحان کنید.',
          otpMaybeDelivered: res.status === 504 || res.status === 502,
          phone: cleanPhone,
        };
      }

      if (otpRes.success && (otpRes.telegramDelivered || otpRes.previewOtp)) {
        setLoginPhone(otpRes.phone || cleanPhone);
        setPreviewOtp(otpRes.previewOtp || null);
        setOtpChallenge(otpRes.otpChallenge || null);
        setIsOtpSent(true);
        return { success: true };
      } else {
        return {
          error: otpRes.previewMode
            ? ''
            : otpRes.error || 'ارسال کد تایید به تلگرام انجام نشد. لطفاً ابتدا ربات را استارت کنید.',
          needRegistration: otpRes.needRegistration,
          previewMode: Boolean(otpRes.previewMode),
          otpMaybeDelivered: Boolean(otpRes.otpMaybeDelivered) || res.status === 504,
          phone: otpRes.phone || cleanPhone,
        };
      }
    } catch (err: any) {
      remoteLog('error', 'Login Exception', err);
      if (err?.name === 'AbortError') {
        return {
          error:
            'مدت زیادی پاسخی از سمت سرور نیومده. اگر کد تایید در ربات تلگرام برای شما ارسال شده، می‌توانید کد را وارد کنید یا دوباره تلاش نمایید.',
          otpMaybeDelivered: true,
          phone: cleanPhone,
        };
      }
      return { error: `خطای ارتباط با سرور: ${err.message}` };
    } finally {
      window.clearTimeout(timeoutId);
      setIsLoggingIn(false);
    }
  };

  const handleRegisterPreview = async (phone: string, fullName: string) => {
    const parsedPhone = parseIranMobile(phone);
    const cleanName = fullName.trim();
    if (!parsedPhone.valid) {
      return { error: 'شماره همراه وارد شده معتبر نیست' };
    }
    if (cleanName.length < 2) {
      return { error: 'لطفاً نام و نام خانوادگی خود را وارد کنید' };
    }
    const cleanPhone = parsedPhone.local;
    setIsLoggingIn(true);
    setPreviewOtp(null);
    setOtpChallenge(null);
    try {
      const res = await fetch('/api/auth/register-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, full_name: cleanName })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setLoginPhone(data.phone || cleanPhone);
        setPreviewOtp(data.previewOtp || null);
        setOtpChallenge(data.otpChallenge || null);
        setIsOtpSent(true);
        notify('حساب کاربری ایجاد و کد ورود آماده شد', 'success');
        return { success: true };
      }
      return { error: data.error || 'خطا در ثبت‌نام پیش‌نمایش' };
    } catch (err: any) {
      return { error: `خطای ارتباط با سرور: ${err.message}` };
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleVerifyOtp = async (code: string, fallbackPhone?: string) => {
    const cleanCode = normalizeDigits(code).replace(/[^0-9]/g, '');
    if (cleanCode.length < 4 || cleanCode.length > 8) {
      return { error: 'لطفاً کد تایید ارسال‌شده را کامل وارد کنید' };
    }
    const rawTarget = loginPhone || fallbackPhone || '';
    const parsedTarget = parseIranMobile(rawTarget);
    const targetPhone = parsedTarget.valid
      ? parsedTarget.local
      : normalizeDigits(rawTarget).replace(/[^0-9]/g, '');
    setIsLoggingIn(true);

    const verifyController = new AbortController();
    const verifyTimeoutId = window.setTimeout(() => verifyController.abort(), 25000);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: verifyController.signal,
        body: JSON.stringify({ phone: targetPhone, code: cleanCode, otpChallenge })
      });

      const rawText = await res.text();
      let result: any = {};
      try {
        result = JSON.parse(rawText);
      } catch {
        return { error: 'سرور در حال بارگذاری است. لطفاً دوباره تلاش کنید.' };
      }

      if (result.success && result.user) {
        setPreviewOtp(null);
        setOtpChallenge(null);
        setIsOtpSent(false);
        if (result.sessionToken) {
          localStorage.setItem('mianji_session_token', result.sessionToken);
        }
        localStorage.setItem('mianji_mock_user', JSON.stringify(result.user));
        setUser(result.user);
        setIsAuthenticated(true);
        setView('dashboard');
        fetchInitialData(result.user.id);
        notify('خوش آمدید!', 'success');
        if (result.customToken) {
          pendingUserRef.current = result.user;
          void signInWithCustomToken(auth, result.customToken).catch((authErr) => {
            remoteLog('warn', 'Custom token sign-in fallback activated', authErr);
          });
        } else if (auth.currentUser) {
          void signOut(auth).catch(() => {});
        }
        return { success: true };
      } else {
        remoteLog('warn', 'OTP verification rejected', result.error);
        return { error: result.error || 'کد تایید اشتباه است.' };
      }
    } catch (err: any) {
      remoteLog('error', 'OTP Verify Exception', err);
      if (err?.name === 'AbortError') {
        return { error: 'پاسخ سرور برای تایید کد طولانی شد. لطفاً دوباره تلاش کنید.' };
      }
      return { error: err.message || 'خطای ارتباط با سرور' };
    } finally {
      window.clearTimeout(verifyTimeoutId);
      setIsLoggingIn(false);
    }
  };

  const handleImpersonateUser = async ({
    user: targetUser,
    customToken,
    sessionToken,
  }: {
    user: any;
    customToken?: string | null;
    sessionToken?: string | null;
  }) => {
    if (!impersonatorAdmin && user) {
      const savedAdmin = {
        user,
        sessionToken: localStorage.getItem('mianji_session_token'),
      };
      setImpersonatorAdmin(savedAdmin);
      localStorage.setItem('mianji_admin_return_session', JSON.stringify(savedAdmin));
    }

    if (sessionToken) {
      localStorage.setItem('mianji_session_token', sessionToken);
    }
    localStorage.setItem('mianji_mock_user', JSON.stringify(targetUser));

    if (customToken) {
      try {
        pendingUserRef.current = targetUser;
        await signInWithCustomToken(auth, customToken);
      } catch {
        // Fallback session already stored cleanly
      }
    }

    setUser(targetUser);
    setIsAuthenticated(true);
    setView('dashboard');
    fetchInitialData(String(targetUser.id));
    notify(`وارد حساب «${targetUser.full_name || targetUser.id}» شدید`, 'info');
  };

  const handleExitImpersonation = async () => {
    if (!impersonatorAdmin) return;
    const { user: adminUser, sessionToken } = impersonatorAdmin;
    localStorage.removeItem('mianji_admin_return_session');
    setImpersonatorAdmin(null);

    if (sessionToken) {
      localStorage.setItem('mianji_session_token', sessionToken);
    } else {
      localStorage.removeItem('mianji_session_token');
    }
    localStorage.setItem('mianji_mock_user', JSON.stringify(adminUser));

    setUser(adminUser);
    setIsAuthenticated(true);
    setView('admin');
    fetchInitialData(String(adminUser.id));
    notify('به حساب مدیریت بازگشتید', 'success');
  };

  const handleResetOtp = () => {
    setIsOtpSent(false);
    setLoginPhone('');
    setPreviewOtp(null);
    setOtpChallenge(null);
  };

  const handleProceedToOtp = (phone: string) => {
    const parsed = parseIranMobile(phone);
    if (!parsed.valid) return;
    setLoginPhone(parsed.local);
    setPreviewOtp(null);
    setOtpChallenge(null);
    setIsOtpSent(true);
  };

  const handleLogout = async (skipServerLogout = false) => {
    remoteLog('info', 'User logged out');
    endCurrentCall(true);
    if (!skipServerLogout) {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    }
    try {
      await signOut(auth);
    } catch {}
    realtimeClient.disconnect();
    localStorage.removeItem('mianji_mock_user');
    localStorage.removeItem('mianji_demo_mode');
    localStorage.removeItem('selected_contract');
    localStorage.removeItem('mianji_session_token');
    localStorage.removeItem('mianji_admin_return_session');
    setImpersonatorAdmin(null);
    pendingUserRef.current = null;
    setIsOtpSent(false);
    setLoginPhone('');
    setPreviewOtp(null);
    setContracts([]);
    setNotifications([]);
    setIsAuthenticated(false);
    setUser(null);
    setView('auth');
  };

  useEffect(() => {
    const handleUnauthorizedSession = (ev: any, fallbackMsg: string) => {
      const now = Date.now();
      if (now - sessionExpireGuardRef.current < 2000) return;
      sessionExpireGuardRef.current = now;
      const msg = ev?.detail || fallbackMsg;
      void handleLogout(true);
      notify(msg, 'error');
    };
    const onSessionRevoked = (ev: any) =>
      handleUnauthorizedSession(ev, 'نشست این دستگاه لغو شد. لطفاً دوباره وارد شوید.');
    const onSessionExpired = (ev: any) =>
      handleUnauthorizedSession(ev, 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.');
    window.addEventListener('mianji:session-revoked', onSessionRevoked);
    window.addEventListener('mianji:session-expired', onSessionExpired);
    return () => {
      window.removeEventListener('mianji:session-revoked', onSessionRevoked);
      window.removeEventListener('mianji:session-expired', onSessionExpired);
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#0E0F12] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#3390EC] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const hideBottomNavOnMobile = isAuthenticated && view === 'messages' && activeMobileChat !== null;

  return (
    <ErrorBoundary>
      <OfflineIndicator />
      <div
        className="min-h-screen bg-[#F0F2F5] dark:bg-[#0E0F12] text-slate-900 dark:text-[#F4F4F5] font-sans selection:bg-[#3390EC]/30 overflow-x-hidden transition-colors duration-300"
        dir="rtl"
      >
        <Sidebar
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          user={user}
          setView={setView}
          onLogout={() => setLogoutConfirmOpen(true)}
          onOpenModal={setInfoModal}
          onOpenQuickCall={() => setShowQuickCallModal(true)}
          onOpenTutorial={() => {
            setView('dashboard');
            setOnboardingInitialStep(0);
            setShowOnboarding(true);
          }}
        />

        {/* Global Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={`fixed top-5 left-1/2 -translate-x-1/2 z-[1500] px-5 py-3 rounded-2xl shadow-2xl border backdrop-blur-xl flex items-center gap-3 text-xs font-black max-w-[90vw] ${
                toast.type === 'success'
                  ? 'bg-emerald-600/95 border-emerald-400/40 text-white shadow-[0_8px_24px_rgba(16,185,129,0.35)]'
                  : toast.type === 'error'
                  ? 'bg-rose-600/95 border-rose-400/40 text-white shadow-[0_8px_24px_rgba(244,63,94,0.35)]'
                  : 'bg-white/95 dark:bg-[#131924]/95 border-slate-200/90 dark:border-white/[0.08] text-slate-900 dark:text-white shadow-[0_12px_32px_rgba(15,23,42,0.16)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.55)]'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 size={16} />
              ) : toast.type === 'error' ? (
                <AlertCircle size={16} />
              ) : (
                <Info size={16} />
              )}
              <span>{toast.message}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className={`${isAuthenticated && view === 'messages' ? 'max-w-[1440px] px-0 sm:px-3 lg:px-5 pt-0 sm:pt-2 lg:pt-2.5' : 'max-w-6xl px-3.5 md:px-8 lg:px-12 pt-2.5 lg:pt-4'} mx-auto min-h-screen flex flex-col relative ${hideBottomNavOnMobile ? 'pb-0 lg:pb-4' : 'pb-24 lg:pb-8'}`}>
          {/* Active Impersonation Banner */}
          {isAuthenticated && impersonatorAdmin && (
            <div className="mb-3 px-4 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-black text-amber-700 dark:text-amber-300">
                <Shield size={16} />
                <span>
                  در حال مشاهده و مدیریت اکانت: {user?.full_name || user?.id} ({user?.phone_number || 'بدون شماره'})
                </span>
              </div>
              <button
                onClick={handleExitImpersonation}
                className="h-8 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px] active:scale-95 transition-all"
              >
                بازگشت به پنل مدیریت
              </button>
            </div>
          )}

          {/* Blocked User Guard */}
          {isAuthenticated && user?.is_blocked && !impersonatorAdmin ? (
            <div className="flex-1 flex items-center justify-center p-4">
              <div className="max-w-md w-full card-refined p-7 text-center space-y-4 border-rose-500/35">
                <div className="w-14 h-14 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto">
                  <AlertCircle size={28} />
                </div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">حساب کاربری مسدود شده است</h2>
                <p className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
                  {user.blocked_reason || 'دسترسی این حساب توسط تیم مدیریت محدود و مسدود شده است. برای پیگیری با پشتیبانی تماس بگیرید.'}
                </p>
                <button
                  onClick={() => setLogoutConfirmOpen(true)}
                  className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black"
                >
                  خروج از حساب
                </button>
              </div>
            </div>
          ) : (
            <>
          {/* Header */}
          {isAuthenticated && view !== 'messages' && (
            <header className="h-16 md:h-20 mb-4 sticky top-3 flex items-center justify-between gap-2 bg-white dark:bg-[#202126] z-50 border border-slate-200/70 dark:border-transparent rounded-2xl px-3 sm:px-4 shadow-none">
              <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
                <button
                  type="button"
                  data-tour-id="tour-header-menu"
                  onClick={() => setIsSidebarOpen(true)}
                  className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-slate-100 dark:bg-[#2A2C32] flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-90 transition-all shrink-0 shadow-none"
                >
                  <Menu size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => setView('dashboard')}
                  className="cursor-pointer shrink-0 flex items-center bg-transparent border-0 p-0 shadow-none active:scale-95 transition-transform"
                  aria-label="میانجی"
                >
                  <img
                    src="/assets/aistudio/________________47d33e49.webp"
                    alt="لوگو میانجی"
                    className="h-12 md:h-14 w-auto object-contain brightness-0 opacity-90 dark:brightness-100 dark:opacity-100 select-none"
                  />
                  <span className="sr-only">میانجی</span>
                </button>
              </div>

              <div className="hidden md:flex flex-1 max-w-sm mx-6 lg:mx-8">
                <div className="w-full h-10 bg-[#F2F4F7] dark:bg-[#2A2C32] rounded-full flex items-center px-4 gap-2 text-slate-500 dark:text-[#8E9297] focus-within:ring-2 focus-within:ring-[#3390EC]/35 transition-all">
                  <Search size={16} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      if (view !== 'deals' && e.target.value.trim()) setView('deals');
                    }}
                    placeholder="جستجو در معاملات..."
                    className="bg-transparent outline-none font-sans text-[14px] font-medium text-slate-900 dark:text-white w-full placeholder:text-slate-400 dark:placeholder:text-[#8E9297]"
                  />
                  {searchQuery && (
                    <button onClick={() => setSearchQuery('')} className="bg-transparent shadow-none text-slate-400 hover:text-slate-700 dark:hover:text-white">
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 md:gap-2.5 shrink-0">
                <button
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-slate-100 dark:bg-[#2A2C32] flex items-center justify-center text-slate-700 dark:text-amber-300 active:scale-90 transition-all shadow-none"
                  title={isDarkMode ? 'تم روز' : 'تم شب'}
                >
                  {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
                </button>
                <button
                  onClick={() => setView('notifications')}
                  className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-slate-100 dark:bg-[#2A2C32] flex items-center justify-center relative text-slate-700 dark:text-slate-200 active:scale-90 transition-all shadow-none"
                >
                  <Bell size={16} />
                  {notifications.some((n) => !n.is_read) && (
                    <div className="absolute top-2.5 right-2.5 w-1.5 h-1.5 bg-[#3390EC] rounded-full" />
                  )}
                </button>
                <button
                  onClick={() => setView('profile')}
                  className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-slate-100 dark:bg-[#2A2C32] flex items-center justify-center text-slate-700 dark:text-white active:scale-90 transition-all overflow-hidden shadow-none"
                >
                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={user.full_name || 'آواتار'} className="w-full h-full object-cover" />
                  ) : user?.full_name ? (
                    <div className="w-full h-full flex items-center justify-center bg-[#3390EC] text-white font-black text-[10px] md:text-xs">
                      {user.full_name[0]}
                    </div>
                  ) : (
                    <User size={16} />
                  )}
                </button>
              </div>
            </header>
          )}

          <main className="flex-1 overflow-x-hidden">
            <AnimatePresence mode="wait">
              {!isAuthenticated && (
                <AuthView
                  onLogin={handleLogin}
                  onRegisterPreview={handleRegisterPreview}
                  onVerify={handleVerifyOtp}
                  onResetPhone={handleResetOtp}
                  onProceedToOtp={handleProceedToOtp}
                  isLoading={isLoggingIn}
                  isOtpSent={isOtpSent}
                  loginPhone={loginPhone}
                  previewOtp={previewOtp}
                  botUsername={botUsername}
                  previewMode={previewMode}
                  botAuthError={botAuthError}
                  onClearBotAuthError={() => setBotAuthError('')}
                  onToggleDebug={toggleDebug}
                  isDebug={isDebug}
                  isDarkMode={isDarkMode}
                  onToggleTheme={() => setIsDarkMode(!isDarkMode)}
                  onOpenSupport={() => setInfoModal('support')}
                  onOpenAbout={() => setInfoModal('about')}
                />
              )}
              {isAuthenticated && view === 'dashboard' && (
                <DashboardView
                  user={user}
                  contracts={contracts}
                  setView={setView}
                  onOpenRules={() => setInfoModal('rules')}
                  onStartTour={() => {
                    setOnboardingInitialStep(0);
                    setShowOnboarding(true);
                  }}
                  onOpenWalletAction={(mode: 'deposit' | 'withdraw') => {
                    setWalletModalPreset(mode);
                    setView('wallet');
                  }}
                  isDebug={isDebug}
                  showPushBanner={
                    isBrowserPushSupported() &&
                    pushPermission === 'default' &&
                    !pushBannerDismissed
                  }
                  onEnablePush={handleEnablePush}
                  onDismissPushBanner={handleDismissPushBanner}
                />
              )}
              {isAuthenticated && view === 'deals' && (
                <DealsView
                  user={user}
                  contracts={contracts}
                  platformLimits={platformLimits}
                  botUsername={botUsername}
                  setView={setView}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  onOpenQrScanner={() => setShowWebScanner(true)}
                  notify={notify}
                  onOpenDealChat={(c: any) => {
                    localStorage.setItem('selected_contract', JSON.stringify(c));
                    setActiveMobileChat({ type: 'contract', id: c.contract_id });
                    setView('messages');
                  }}
                />
              )}
              {isAuthenticated && view === 'wallet' && (
                <WalletView
                  user={user}
                  setUser={setUser}
                  notify={notify}
                  platformLimits={platformLimits}
                  initialAction={walletModalPreset}
                  onConsumeInitialAction={() => setWalletModalPreset(null)}
                  onOpenContract={(cid: string) => {
                    const found = contracts.find((c) => c.contract_id === cid);
                    if (found) {
                      localStorage.setItem('selected_contract', JSON.stringify(found));
                      setView('detail');
                    } else {
                      notify('جزئیات این قرارداد در فهرست فعلی یافت نشد', 'info');
                    }
                  }}
                />
              )}
              {isAuthenticated && view === 'messages' && (
                <TelegramMessagesHub
                  user={user}
                  contracts={contracts}
                  setView={setView}
                  notify={notify}
                  activeMobileChat={activeMobileChat}
                  setActiveMobileChat={setActiveMobileChat}
                  onStartCall={startCall}
                  onOpenMenu={() => setIsSidebarOpen(true)}
                  onOpenDealById={(cid: string) => {
                    const found = contracts.find((c) => c.contract_id === cid);
                    if (found) {
                      localStorage.setItem('selected_contract', JSON.stringify(found));
                      setView('detail');
                    } else {
                      notify('قرارداد مورد نظر یافت نشد', 'error');
                    }
                  }}
                  onDealUpdated={async (updated: any, balances?: any) => {
                    if (updated?.contract_id) {
                      setContracts((prev) => {
                        const exists = prev.some((c) => c.contract_id === updated.contract_id);
                        const next = exists
                          ? prev.map((c) => (c.contract_id === updated.contract_id ? { ...c, ...updated } : c))
                          : [updated, ...prev];
                        return next.sort((a, b) => toMillis(b.createdAt || b.created_at) - toMillis(a.createdAt || a.created_at));
                      });
                      localStorage.setItem('selected_contract', JSON.stringify(updated));
                    }
                    if (balances && user?.id && balances[String(user.id)]) {
                      const b = balances[String(user.id)];
                      setUser((prev) => {
                        if (!prev) return prev;
                        const nextUser = {
                          ...prev,
                          wallet_balance: Number(b.wallet_balance ?? prev.wallet_balance ?? 0),
                          escrow_locked_balance: Number(b.escrow_locked_balance ?? prev.escrow_locked_balance ?? 0)
                        };
                        localStorage.setItem('mianji_mock_user', JSON.stringify(nextUser));
                        return nextUser;
                      });
                    }
                    if (user?.id) await fetchInitialData(user.id);
                  }}
                />
              )}
              {isAuthenticated && view === 'contacts' && (
                <ContactsView
                  setView={setView}
                  notify={notify}
                  onOpenChat={(contactId: string) => {
                    setActiveMobileChat({ type: 'direct', id: contactId });
                    setView('messages');
                  }}
                />
              )}
              {isAuthenticated && view === 'marketplace' && (
                <MarketplaceView
                  setView={setView}
                  notify={notify}
                />
              )}
              {isAuthenticated && view === 'profile' && (
                <ProfileView
                  user={user}
                  setUser={setUser}
                  contracts={contracts}
                  setView={setView}
                  onLogout={() => setLogoutConfirmOpen(true)}
                  onOpenModal={setInfoModal}
                  notify={notify}
                />
              )}
              {isAuthenticated && view === 'support' && <SupportView user={user} setView={setView} notify={notify} botUsername={botUsername} />}
              {isAuthenticated && view === 'dispute' && (
                <DisputeView user={user} setView={setView} refresh={() => user && fetchInitialData(user.id)} notify={notify} />
              )}
              {isAuthenticated && view === 'detail' && (
                <DealDetailView
                  user={user}
                  setUser={setUser}
                  contracts={contracts}
                  setView={setView}
                  refresh={() => user && fetchInitialData(user.id)}
                  isDebug={isDebug}
                  notify={notify}
                  botUsername={botUsername}
                  platformLimits={platformLimits}
                  onOpenDirectChat={async (targetUserId: string) => {
                    try {
                      const res = await apiFetch<{ success: boolean; chat?: { id: string } }>('/api/chats/direct/open', {
                        method: 'POST',
                        body: JSON.stringify({ target_user_id: targetUserId })
                      });
                      if (res.success && res.chat?.id) {
                        setActiveMobileChat({ type: 'direct', id: res.chat.id });
                        setView('messages');
                      }
                    } catch (err: any) {
                      notify(err?.message || 'خطا در باز کردن گفتگوی مستقیم', 'error');
                    }
                  }}
                  onDealUpdated={async (updated: any, balances?: any) => {
                    if (updated?.contract_id) {
                      setContracts((prev) => {
                        const exists = prev.some((c) => c.contract_id === updated.contract_id);
                        return exists
                          ? prev.map((c) => (c.contract_id === updated.contract_id ? { ...c, ...updated } : c))
                          : [updated, ...prev];
                      });
                    }
                    if (balances && user?.id && balances[String(user.id)]) {
                      const b = balances[String(user.id)];
                      setUser((prev) => {
                        if (!prev) return prev;
                        const nextUser = {
                          ...prev,
                          wallet_balance: Number(b.wallet_balance ?? prev.wallet_balance ?? 0),
                          escrow_locked_balance: Number(b.escrow_locked_balance ?? prev.escrow_locked_balance ?? 0)
                        };
                        localStorage.setItem('mianji_mock_user', JSON.stringify(nextUser));
                        return nextUser;
                      });
                    }
                    if (user?.id) await fetchInitialData(user.id);
                  }}
                />
              )}
              {isAuthenticated && view === 'create' && (
                <CreateDealView
                  user={user}
                  contracts={contracts}
                  platformLimits={platformLimits}
                  botUsername={botUsername}
                  onBack={() => setView('dashboard')}
                  onCreated={(createdContract?: any) => {
                    if (createdContract?.contract_id) {
                      setContracts((prev) => [
                        createdContract,
                        ...prev.filter((c) => c.contract_id !== createdContract.contract_id),
                      ]);
                      localStorage.setItem('selected_contract', JSON.stringify(createdContract));
                    }
                    user && fetchInitialData(user.id);
                  }}
                  onSuccess={(createdContract?: any) => {
                    if (createdContract) {
                      localStorage.setItem('selected_contract', JSON.stringify(createdContract));
                      setView('detail');
                    } else {
                      setView('deals');
                    }
                    user && fetchInitialData(user.id);
                  }}
                  notify={notify}
                />
              )}
              {isAuthenticated && view === 'notifications' && (
                <NotificationsView
                  notifications={notifications}
                  setNotifications={setNotifications}
                  setView={setView}
                  onOpenNotification={(note) =>
                    navigateFromPushPayload({
                      kind: note.kind || 'system',
                      url: note.url || '/',
                      contract_id: note.contract_id || undefined,
                    })
                  }
                />
              )}
              {isAuthenticated && view === 'admin' && (
                <AdminPanelView
                  user={user}
                  contracts={contracts}
                  platformLimits={platformLimits}
                  platformStats={platformStats}
                  persistenceStatus={persistenceStatus}
                  onPersistenceUpdated={setPersistenceStatus}
                  setView={setView}
                  notify={notify}
                  onImpersonate={handleImpersonateUser}
                  onLimitsUpdated={setPlatformLimits}
                  initialTab={activeAdminInitialTab}
                  onInitialTabConsumed={() => setActiveAdminInitialTab(null)}
                />
              )}
            </AnimatePresence>
          </main>
            </>
          )}

          {/* Floating Telegram-Style Bottom Capsule Nav */}
          {isAuthenticated && (
            <nav
              className={`fixed bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-md h-16 md:h-18 bg-white dark:bg-[#212226] border border-slate-200/70 dark:border-transparent rounded-full items-center justify-around px-2.5 md:px-4 shadow-[0_6px_18px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.6)] z-[100] transition-all ${
                hideBottomNavOnMobile ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <NavBtn active={view === 'dashboard'} onClick={() => setView('dashboard')} icon={<Home size={17} />} label="خانه" />
              <NavBtn active={view === 'deals'} onClick={() => setView('deals')} icon={<ClipboardList size={17} />} label="معاملات" />
              <div className="relative -translate-y-3 md:-translate-y-3.5">
                <button
                  type="button"
                  data-tour-id="tour-nav-create"
                  onClick={() => setView('create')}
                  aria-label="ایجاد معامله جدید"
                  className="w-14 h-14 md:w-16 md:h-16 bg-[#3390EC] hover:bg-[#2A82DB] rounded-full flex items-center justify-center text-white shadow-[0_4px_12px_rgba(15,23,42,0.16)] dark:shadow-[0_6px_16px_rgba(0,0,0,0.55)] active:scale-90 transition-all"
                >
                  <Plus className="w-7 h-7 md:w-8 md:h-8" strokeWidth={2.75} />
                </button>
              </div>
              <NavBtn
                tourId="tour-nav-messages"
                active={view === 'messages'}
                onClick={() => {
                  setActiveMobileChat(null);
                  setView('messages');
                }}
                icon={<MessageSquare size={16} />}
                label="پیام‌ها"
              />
              <NavBtn active={view === 'profile'} onClick={() => setView('profile')} icon={<User size={16} />} label="پنل" />
            </nav>
          )}

          {/* Web QR Scanner Modal */}
          <AnimatePresence>
            {showWebScanner && (
              <QrScannerModal
                onClose={() => setShowWebScanner(false)}
                onOpenSignTutorial={() => {
                  setShowWebScanner(false);
                  setView('dashboard');
                  setOnboardingInitialStep(1);
                  setShowOnboarding(true);
                }}
                onScan={async (code) => {
                  setShowWebScanner(false);
                  const extracted = extractDealInviteFromQr(code);
                  if (!extracted?.contractId) {
                    notify('کد معامله یا QR نامعتبر است. نمونه معتبر: DEV-0508-4821 یا لینک دعوت قرارداد.', 'error');
                    return;
                  }
                  const contract = contracts.find(
                    (c) => String(c.contract_id || '').toUpperCase() === extracted.contractId.toUpperCase()
                  );
                  const isOpenInvite = Boolean(
                    extracted.token ||
                      !contract ||
                      contract.is_pending_counterparty ||
                      isPendingPartyId(contract.buyer_id) ||
                      isPendingPartyId(contract.seller_id) ||
                      ['draft', 'pending_party_b'].includes(normalizeDealStatus(contract.status))
                  );
                  if (isOpenInvite) {
                    setPendingInviteTarget({ contractId: extracted.contractId, token: extracted.token });
                    return;
                  }
                  if (contract) {
                    localStorage.setItem('selected_contract', JSON.stringify(contract));
                    setView('detail');
                    const isBuyer = isUserDealBuyer(contract, user);
                    const canonicalSt = normalizeDealStatus(contract.status);
                    if ((canonicalSt === 'draft' || canonicalSt === 'pending_party_b') && isBuyer) {
                      try {
                        await transitionEscrowContract(
                          contract,
                          'awaiting_payment',
                          async () => {
                            if (user?.id) await fetchInitialData(user.id);
                          },
                          false,
                          { note: 'تایید و امضای قرارداد با اسکن QR' }
                        );
                        notify('قرارداد با اسکن QR تایید شد و در انتظار پرداخت است', 'success');
                      } catch {
                        notify('قرارداد با موفقیت شناسایی شد', 'success');
                      }
                    } else {
                      notify('قرارداد با موفقیت شناسایی شد', 'success');
                    }
                  } else {
                    notify('قرارداد یافت نشد یا معتبر نیست.', 'error');
                  }
                }}
              />
            )}
          </AnimatePresence>

          {/* Active WebRTC Voice/Video Call Overlay */}
          <AnimatePresence>
            {activeCall && (
              <CallOverlayModal
                call={activeCall}
                localStream={localCallStream}
                remoteStream={remoteCallStream}
                muted={callMuted}
                cameraOff={callCameraOff}
                onAccept={acceptIncomingCall}
                onReject={rejectIncomingCall}
                onEnd={() => endCurrentCall(true)}
                onToggleMute={toggleCallMute}
                onToggleCamera={toggleCallCamera}
              />
            )}
          </AnimatePresence>

          {/* Quick Call Picker Modal (Activated from Sidebar) */}
          <AnimatePresence>
            {showQuickCallModal && isAuthenticated && (
              <QuickCallModal
                user={user}
                contracts={contracts}
                onClose={() => setShowQuickCallModal(false)}
                onStartCall={(opts: any) => {
                  setShowQuickCallModal(false);
                  void startCall(opts);
                }}
              />
            )}
          </AnimatePresence>

          {/* Open-Invite Link / QR Sign Modal (Works both before & after login) */}
          <AnimatePresence>
            {pendingInviteTarget && !pendingInviteTarget.deferredForAuth && (
              <InviteSignModal
                target={pendingInviteTarget}
                isAuthenticated={isAuthenticated}
                user={user}
                notify={notify}
                onRequireAuth={() => {
                  try {
                    sessionStorage.setItem(
                      'mianji_pending_sign_invite',
                      JSON.stringify({ contractId: pendingInviteTarget.contractId, token: pendingInviteTarget.token })
                    );
                  } catch {}
                  setPendingInviteTarget((prev) => (prev ? { ...prev, deferredForAuth: true } : null));
                  notify('برای امضا و ثبت نهایی قرارداد، لطفاً وارد حساب خود شوید', 'info');
                }}
                onClose={() => {
                  try {
                    sessionStorage.removeItem('mianji_pending_sign_invite');
                  } catch {}
                  setPendingInviteTarget(null);
                }}
                onSigned={async (deal: any) => {
                  try {
                    sessionStorage.removeItem('mianji_pending_sign_invite');
                  } catch {}
                  setPendingInviteTarget(null);
                  if (deal?.contract_id) {
                    localStorage.setItem('selected_contract', JSON.stringify(deal));
                    setContracts((prev) => {
                      const exists = prev.some((c) => c.contract_id === deal.contract_id);
                      return exists
                        ? prev.map((c) => (c.contract_id === deal.contract_id ? { ...c, ...deal } : c))
                        : [deal, ...prev];
                    });
                    setView('detail');
                  }
                  if (user?.id) await fetchInitialData(user.id);
                }}
                onOpenDealDetail={async (contractId: string) => {
                  try {
                    sessionStorage.removeItem('mianji_pending_sign_invite');
                  } catch {}
                  setPendingInviteTarget(null);
                  const found = contracts.find((c) => String(c.contract_id || '').toUpperCase() === contractId.toUpperCase());
                  if (found) {
                    localStorage.setItem('selected_contract', JSON.stringify(found));
                    setView('detail');
                    return;
                  }
                  if (user?.id) {
                    await fetchInitialData(user.id);
                  }
                  localStorage.setItem('selected_contract', JSON.stringify({ contract_id: contractId }));
                  setView('detail');
                }}
              />
            )}
          </AnimatePresence>

          {/* Unified Platform Info & Settings Modal */}
          <AnimatePresence>
            {infoModal && (
              <PlatformModal
                type={infoModal}
                user={user}
                setUser={setUser}
                isDarkMode={isDarkMode}
                setIsDarkMode={setIsDarkMode}
                isDebug={isDebug}
                onToggleDebug={toggleDebug}
                pushPermission={pushPermission}
                notifPrefs={notifPrefs}
                pushSubCount={pushSubCount}
                pushActive={pushActive}
                onEnablePush={handleEnablePush}
                onDisablePush={handleDisablePush}
                onUpdateNotifPrefs={handleUpdateNotifPrefs}
                onTestPush={handleTestPush}
                onSwitchType={(next: InfoModalType) => setInfoModal(next)}
                onStartTour={(step = 0) => {
                  setInfoModal(null);
                  setView('dashboard');
                  setOnboardingInitialStep(step);
                  setShowOnboarding(true);
                }}
                onOpenScanAndSign={
                  isAuthenticated
                    ? () => {
                        setInfoModal(null);
                        setShowWebScanner(true);
                      }
                    : undefined
                }
                onOpenSupport={
                  isAuthenticated
                    ? () => {
                        setInfoModal(null);
                        setView('support');
                      }
                    : undefined
                }
                onClose={() => setInfoModal(null)}
                notify={notify}
                botUsername={botUsername}
              />
            )}
          </AnimatePresence>

          {/* First-Login & On-Demand Onboarding Tutorial (with Signing Guide) */}
          <OnboardingTutorialModal
            open={showOnboarding && isAuthenticated}
            initialStep={onboardingInitialStep}
            userName={user?.full_name || undefined}
            onClose={handleCloseOnboarding}
            onOpenScanAndSign={() => {
              handleCloseOnboarding();
              setShowWebScanner(true);
            }}
            onCreateDeal={() => {
              handleCloseOnboarding();
              setView('create');
            }}
          />

          <ConfirmDialog
            open={logoutConfirmOpen}
            title="خروج از حساب کاربری"
            description="آیا مطمئن هستید که می‌خواهید از حساب کاربری خود خارج شوید؟ برای ورود مجدد نیاز به دریافت کد تایید خواهید داشت."
            previewText={
              user
                ? `${user.full_name || 'کاربر میانجی'}${user.phone_number ? ` — ${user.phone_number}` : ''}`
                : undefined
            }
            confirmLabel="بله، خروج از حساب"
            cancelLabel="ماندن در حساب"
            tone="danger"
            icon="logout"
            busy={logoutBusy}
            onCancel={() => {
              if (!logoutBusy) setLogoutConfirmOpen(false);
            }}
            onConfirm={async () => {
              setLogoutBusy(true);
              try {
                await handleLogout(false);
              } finally {
                setLogoutBusy(false);
                setLogoutConfirmOpen(false);
              }
            }}
          />
        </div>
      </div>
    </ErrorBoundary>
  );
}

// --- View Components ---

function AuthView({
  onLogin,
  onRegisterPreview,
  onVerify,
  onResetPhone,
  onProceedToOtp,
  isLoading,
  isOtpSent,
  loginPhone,
  previewOtp,
  botUsername,
  previewMode,
  botAuthError,
  onClearBotAuthError,
  onToggleDebug,
  isDebug,
  isDarkMode,
  onToggleTheme,
  onOpenSupport,
  onOpenAbout,
}: {
  onLogin: (p: string) => Promise<{
    success?: boolean;
    error?: string;
    needRegistration?: boolean;
    previewMode?: boolean;
    otpMaybeDelivered?: boolean;
    phone?: string;
  } | void>;
  onRegisterPreview?: (p: string, fullName: string) => Promise<{ success?: boolean; error?: string }>;
  onVerify: (c: string, fallbackPhone?: string) => Promise<{ success?: boolean; error?: string }>;
  onResetPhone: () => void;
  onProceedToOtp?: (p: string) => void;
  isLoading: boolean;
  isOtpSent: boolean;
  loginPhone: string;
  previewOtp: string | null;
  botUsername?: string;
  previewMode?: boolean;
  botAuthError?: string;
  onClearBotAuthError?: () => void;
  onToggleDebug: () => void;
  isDebug: boolean;
  isDarkMode?: boolean;
  onToggleTheme?: () => void;
  onOpenSupport?: () => void;
  onOpenAbout?: () => void;
}) {
  const cleanBotUsername = String(botUsername || 'mianji_ir_bot').replace(/^@/, '');
  const botLink = `https://t.me/${cleanBotUsername}`;
  const [phone, setPhone] = useState(loginPhone || '');
  const [fullName, setFullName] = useState('');
  const [showQuickReg, setShowQuickReg] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [needReg, setNeedReg] = useState(false);
  const [canProceedToOtp, setCanProceedToOtp] = useState(false);
  const [clickCount, setClickCount] = useState(0);
  const autoSubmittedCodeRef = useRef<string>('');
  const isPreviewMode = previewMode === true;

  useEffect(() => {
    if (!isOtpSent) {
      autoSubmittedCodeRef.current = '';
      setCode('');
    } else {
      setCanProceedToOtp(false);
      setError('');
    }
  }, [isOtpSent]);

  const handleLogoClick = () => {
    const newCount = clickCount + 1;
    if (newCount >= 5) {
      onToggleDebug();
      setClickCount(0);
    } else {
      setClickCount(newCount);
    }
  };

  const submitPhone = async () => {
    if (isLoading || !phone) return;
    setError('');
    setNeedReg(false);
    setCanProceedToOtp(false);
    const res = await onLogin(phone);
    if (res && typeof res === 'object') {
      if (res.error) setError(res.error);
      setCanProceedToOtp(Boolean(res.otpMaybeDelivered));
      if (res.needRegistration) {
        setNeedReg(true);
        if (res.previewMode === true) {
          setShowQuickReg(true);
        }
      }
    }
  };

  const submitQuickRegister = async () => {
    if (isLoading || !onRegisterPreview) return;
    setError('');
    const res = await onRegisterPreview(phone, fullName);
    if (res?.error) setError(res.error);
  };

  const parsedPhoneInput = parseIranMobile(phone);

  const submitOtp = async (overrideCode?: string) => {
    const targetCode = normalizeDigits(typeof overrideCode === 'string' ? overrideCode : code).replace(/[^0-9]/g, '');
    if (isLoading || targetCode.length < 4) return;
    setError('');
    autoSubmittedCodeRef.current = targetCode;
    const res = await onVerify(targetCode, loginPhone || phone);
    if (res?.error) setError(res.error);
  };

  const resendOtp = async () => {
    const target = loginPhone || phone;
    if (isLoading || !target) return;
    setError('');
    setCode('');
    autoSubmittedCodeRef.current = '';
    const res = await onLogin(target);
    if (res && typeof res === 'object' && res.error) {
      setError(res.error);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="min-h-[82vh] flex flex-col justify-center px-4 py-6 max-w-[430px] mx-auto"
    >
      {/* Clean Telegram Matte Brand Card */}
      <div
        onClick={handleLogoClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') handleLogoClick();
        }}
        className="relative overflow-hidden rounded-[28px] bg-[#17212B] px-6 pt-7 pb-7 mb-4 select-none cursor-pointer group"
      >
        {/* Top Corner Controls Inside Card */}
        <div className="relative z-10 flex items-center justify-between mb-3">
          <span className="text-[10px] font-bold tracking-[0.18em] text-slate-400/80 uppercase">
            ESCROW PLATFORM
          </span>
          {onToggleTheme && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleTheme();
              }}
              aria-label="تغییر تم روز و شب"
              className="w-9 h-9 rounded-xl bg-[#242F3D] hover:bg-[#2B3848] flex items-center justify-center text-slate-200 transition-all active:scale-90"
            >
              {isDarkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          )}
        </div>

        {/* Large Calligraphy Logo */}
        <div className="relative z-10 flex flex-col items-center text-center">
          <h1 className="sr-only">میانجی</h1>
          <div className="relative flex items-center justify-center mb-2">
            <img
              src="/assets/aistudio/________________47d33e49.webp"
              alt="لوگو میانجی"
              referrerPolicy="no-referrer"
              className="relative h-28 sm:h-32 w-auto object-contain transition-transform duration-300 group-active:scale-95"
            />
          </div>

          <p className="mt-1 text-xs sm:text-[13px] font-medium text-slate-400">
            ضمانت هوشمند و امانی معاملات دیجیتال
          </p>

          {isDebug && (
            <span className="mt-3 px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[10px] font-mono">
              DEBUG MODE
            </span>
          )}
        </div>
      </div>

      {/* Minimal Matte Charcoal Auth Card */}
      <div className="bg-[#202126] p-5 sm:p-6 rounded-[26px] space-y-4 text-white transition-colors">
        {botAuthError && (
          <div className="p-3.5 bg-amber-500/12 border border-amber-500/30 rounded-2xl space-y-2.5 text-right">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs font-bold text-amber-200 flex-1 leading-relaxed">{botAuthError}</p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={botLink}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 h-9 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-[11px] flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                <Send size={12} className="-rotate-45" />
                دریافت لینک جدید از ربات
              </a>
              {onClearBotAuthError && (
                <button
                  type="button"
                  onClick={onClearBotAuthError}
                  className="h-9 px-3 bg-white/10 hover:bg-white/15 text-slate-200 rounded-xl text-[11px] font-bold transition-all active:scale-95"
                >
                  بستن
                </button>
              )}
            </div>
          </div>
        )}

        {!isOtpSent ? (
          <>
            <div className="space-y-2 text-right">
              <label className="block text-xs font-black text-slate-200 px-1">
                شماره همراه
              </label>
              <input
                type="tel"
                inputMode="tel"
                dir="ltr"
                placeholder="0912..."
                value={phone}
                onChange={(e) => {
                  setPhone(normalizeDigits(e.target.value));
                  setError('');
                  setNeedReg(false);
                  setCanProceedToOtp(false);
                  onClearBotAuthError?.();
                }}
                onKeyDown={(e) => e.key === 'Enter' && (showQuickReg ? submitQuickRegister() : submitPhone())}
                disabled={isLoading}
                className="w-full h-13 px-4 rounded-2xl !bg-[#0c111c] !border !border-white/[0.1] !text-white placeholder:!text-slate-500 text-center text-base font-sans tabular-nums tracking-wider outline-none focus:!bg-[#111827] focus:!border-blue-500/60 focus:!ring-2 focus:!ring-blue-500/20 transition-all disabled:opacity-50"
              />
              {phone.trim().length > 0 && parsedPhoneInput.valid ? (
                <p className="text-[11px] font-bold text-emerald-400 px-1 flex items-center justify-between">
                  <span>شماره معتبر شناسایی شد</span>
                  <span dir="ltr" className="font-mono tabular-nums">{parsedPhoneInput.local}</span>
                </p>
              ) : phone.trim().length >= 10 && !parsedPhoneInput.valid ? (
                <p className="text-[10px] font-medium text-rose-400 px-1 leading-relaxed">
                  شماره همراه وارد شده معتبر نیست
                </p>
              ) : null}
            </div>

            {((needReg && isPreviewMode) || showQuickReg) && isPreviewMode && (
              <div className="p-4 bg-blue-500/10 border border-blue-500/25 rounded-2xl space-y-3 text-right">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-blue-400">
                    ساخت حساب جدید (پیش‌نمایش)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickReg(false);
                      setNeedReg(false);
                      setError('');
                    }}
                    className="text-[10px] font-bold text-slate-400 hover:text-white"
                  >
                    بازگشت به ورود
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="نام و نام خانوادگی"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submitQuickRegister()}
                  disabled={isLoading}
                  className="w-full h-12 px-4 rounded-xl !bg-[#0a0f19] !border !border-white/[0.1] !text-white placeholder:!text-slate-500 text-right text-[14px] outline-none focus:!bg-[#101726] focus:!border-blue-500/60 transition-all disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={submitQuickRegister}
                  disabled={isLoading || !phone || fullName.trim().length < 2}
                  className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50"
                >
                  {isLoading ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    'ساخت حساب و دریافت کد ورود'
                  )}
                </button>
              </div>
            )}

            {error && (
              <div className="p-3.5 bg-rose-500/12 border border-rose-500/25 rounded-2xl space-y-2.5 text-right">
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <p className="text-xs font-bold text-rose-400 flex-1 leading-relaxed">{error}</p>
                </div>
                {canProceedToOtp && parsedPhoneInput.valid && onProceedToOtp && (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setCanProceedToOtp(false);
                      onProceedToOtp(parsedPhoneInput.local);
                    }}
                    className="w-full h-9 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-[11px] flex items-center justify-center gap-1.5 transition-all active:scale-95"
                  >
                    <CheckCircle2 size={13} />
                    کد را دریافت کرده‌ام / ورود کد تایید
                  </button>
                )}
                <div className="flex items-center gap-2">
                  {needReg && (
                    <a
                      href={botLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 h-9 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-[11px] flex items-center justify-center gap-1.5 transition-all active:scale-95"
                    >
                      <Send size={12} className="-rotate-45" />
                      استارت ربات تلگرام
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNeedReg(false);
                      setCanProceedToOtp(false);
                    }}
                    className={`h-9 px-3 bg-white/10 hover:bg-white/15 text-slate-200 rounded-xl text-[11px] font-bold transition-all active:scale-95 ${
                      needReg ? '' : 'w-full'
                    }`}
                  >
                    تلاش مجدد
                  </button>
                </div>
              </div>
            )}

            {!(((needReg && isPreviewMode) || showQuickReg) && isPreviewMode) && (
              <button
                onClick={submitPhone}
                disabled={isLoading || !phone}
                className="w-full h-13 bg-[#3390EC] hover:bg-[#2A82DB] text-white rounded-2xl font-black text-sm active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  'ورود با کد تلگرام'
                )}
              </button>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
              <a
                href={botLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-slate-400 hover:text-blue-400 transition-colors"
              >
                <Send size={12} className="-rotate-45 text-blue-400" />
                <span>ثبت‌نام و ورود با ربات @{cleanBotUsername}</span>
              </a>
              {isPreviewMode && !showQuickReg && !needReg && (
                <button
                  type="button"
                  onClick={() => setShowQuickReg(true)}
                  className="font-bold text-blue-400 hover:underline"
                >
                  حساب آزمایشی
                </button>
              )}
            </div>

            {!isPreviewMode && !needReg && (
              <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06] text-right space-y-1">
                <p className="text-[11px] font-black text-slate-200">تازه‌وارد هستید؟</p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  ابتدا در ربات تلگرام{' '}
                  <a
                    href={botLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    className="text-blue-400 font-bold hover:underline"
                  >
                    @{cleanBotUsername}
                  </a>{' '}
                  شماره خود را ارسال کنید تا حساب شما در وب‌سایت و ربات هم‌زمان ساخته شود.
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="space-y-2.5 text-right">
              <div className="flex items-center justify-between px-1">
                <label className="text-xs font-black text-emerald-400">
                  کد تایید ۶ رقمی
                </label>
                <span dir="ltr" className="text-[11px] font-sans tabular-nums text-slate-400">
                  {loginPhone || phone}
                </span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                dir="ltr"
                placeholder="------"
                value={code}
                onChange={(e) => {
                  const clean = normalizeDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 6);
                  setCode(clean);
                  setError('');
                  if (clean.length < 6) {
                    autoSubmittedCodeRef.current = '';
                  } else if (clean.length === 6 && autoSubmittedCodeRef.current !== clean && !isLoading) {
                    void submitOtp(clean);
                  }
                }}
                onKeyDown={(e) => e.key === 'Enter' && void submitOtp()}
                disabled={isLoading}
                className={`w-full h-14 !bg-[#0c111c] border rounded-2xl text-center font-sans tabular-nums text-2xl font-black tracking-[0.5em] outline-none transition-all !text-white placeholder:!text-slate-600 disabled:opacity-50 ${
                  error
                    ? '!border-rose-500 ring-4 ring-rose-500/15'
                    : '!border-white/[0.1] focus:!border-blue-500/60 focus:!bg-[#111827]'
                }`}
              />

              {previewOtp && (
                <div className="p-3 bg-white/[0.05] border border-white/[0.08] rounded-2xl flex items-center justify-between gap-2 text-right">
                  <div>
                    <p className="text-[10px] font-black text-blue-400">کد آزمایشی پیش‌نمایش</p>
                    <p className="text-xs font-mono font-black text-white tracking-widest mt-0.5">
                      {previewOtp}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const cleanPreview = normalizeDigits(previewOtp).replace(/[^0-9]/g, '').slice(0, 6);
                      setCode(cleanPreview);
                      setError('');
                      if (cleanPreview.length === 6 && !isLoading) {
                        void submitOtp(cleanPreview);
                      }
                    }}
                    className="h-8 px-3 bg-blue-600 text-white rounded-lg text-[10px] font-black active:scale-95 transition-all"
                  >
                    درج و ورود
                  </button>
                </div>
              )}

              {error && (
                <div className="p-3.5 bg-rose-500/12 border border-rose-500/25 rounded-2xl flex items-center gap-2.5 text-right">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <p className="text-xs font-bold text-rose-400 flex-1">{error}</p>
                  <button
                    onClick={() => {
                      setError('');
                      setCode('');
                      autoSubmittedCodeRef.current = '';
                    }}
                    className="text-[11px] font-bold text-slate-300 hover:text-white"
                  >
                    پاک کردن
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => void submitOtp()}
              disabled={isLoading || code.length < 4}
              className="w-full h-13 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-sm active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                'تایید و ورود'
              )}
            </button>

            <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
              <button
                type="button"
                disabled={isLoading}
                onClick={resendOtp}
                className="text-blue-400 font-bold hover:underline disabled:opacity-50"
              >
                ارسال مجدد کد
              </button>
              <button
                type="button"
                onClick={() => {
                  setCode('');
                  setError('');
                  onResetPhone();
                }}
                className="text-slate-400 font-bold hover:text-white transition-colors"
              >
                تغییر شماره همراه
              </button>
            </div>
          </>
        )}
      </div>

      {/* Quick QR / Contract Code Entry Before Login */}
      <button
        type="button"
        onClick={() => document.dispatchEvent(new CustomEvent('open-qr-scanner'))}
        className="w-full h-12 mt-3 rounded-2xl bg-[#202126] hover:bg-[#282A30] text-amber-300 text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
      >
        <QrCode size={16} />
        <span>کد معامله یا QR دارید؟ مشاهده و امضای قرارداد</span>
      </button>

      {/* Bottom Support & About Quick Actions */}
      <div className="grid grid-cols-2 gap-3 mt-3">
        <button
          type="button"
          onClick={onOpenSupport}
          className="h-12 rounded-2xl bg-[#202126] hover:bg-[#282A30] text-slate-200 text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-95"
        >
          <MessageSquare size={15} className="text-[#3390EC]" />
          <span>پشتیبانی</span>
        </button>
        <button
          type="button"
          onClick={onOpenAbout}
          className="h-12 rounded-2xl bg-[#202126] hover:bg-[#282A30] text-slate-200 text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-95"
        >
          <Info size={15} className="text-[#3390EC]" />
          <span>درباره ما</span>
        </button>
      </div>
    </motion.div>
  );
}

function EscrowBalanceCard({
  availableBalance,
  lockedBalance,
  pendingWithdrawTotal = 0,
  walletBalance,
  onDeposit,
  onWithdraw,
  onCardClick,
  tourId,
}: {
  availableBalance: number;
  lockedBalance: number;
  pendingWithdrawTotal?: number;
  walletBalance: number;
  onDeposit: () => void;
  onWithdraw: () => void;
  onCardClick?: () => void;
  tourId?: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  const [hideBalance, setHideBalance] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || shouldReduceMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-py * 6).toFixed(2)),
      ry: Number((px * 7).toFixed(2)),
    });
  };

  const formattedAvailable = availableBalance.toLocaleString();
  const heroDigitsLen = formattedAvailable.length;
  const heroSizeClass =
    heroDigitsLen > 14
      ? 'text-[1.05rem] sm:text-[1.15rem]'
      : heroDigitsLen > 11
      ? 'text-[1.2rem] sm:text-[1.3rem]'
      : 'text-[1.4rem] sm:text-[1.5rem]';

  const formattedTotal = walletBalance.toLocaleString();
  const formattedLocked = lockedBalance.toLocaleString();
  const formattedPending = pendingWithdrawTotal.toLocaleString();
  const maxSubLen = Math.max(formattedTotal.length, formattedLocked.length, formattedPending.length);
  const subNumClass = maxSubLen > 10 ? 'text-[10px]' : 'text-[11px]';

  return (
    <div className="relative w-full max-w-[295px] sm:max-w-[300px] mx-auto py-1.5 [perspective:1100px]">
      {/* Levitating Cast Floor Shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1 inset-x-8 h-6 rounded-full bg-gradient-to-r from-emerald-500/25 via-slate-600/25 to-sky-500/20 blur-2xl opacity-80 dark:opacity-95"
      />

      {/* Subtle Ambient Light Behind Smoked Glass */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-2 -right-3 w-28 h-28 rounded-full bg-sky-400/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1 -left-3 w-32 h-32 rounded-full bg-emerald-400/25 blur-3xl"
      />

      <motion.div
        data-tour-id={tourId}
        onClick={onCardClick}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
        animate={
          shouldReduceMotion
            ? { rotateX: 0, rotateY: 0 }
            : {
                y: [0, -4, 0],
                rotateX: tilt.rx,
                rotateY: tilt.ry,
              }
        }
        transition={{
          y: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
          rotateX: { type: 'spring', stiffness: 260, damping: 24 },
          rotateY: { type: 'spring', stiffness: 260, damping: 24 },
        }}
        whileHover={{ scale: 1.01 }}
        className={`group relative overflow-hidden rounded-[14px] border border-slate-200/25 px-3 py-3 text-white backdrop-blur-xl shadow-[0_20px_42px_-16px_rgba(8,13,26,0.72),inset_0_1px_1px_rgba(255,255,255,0.34)] [transform-style:preserve-3d] ${
          onCardClick ? 'cursor-pointer' : ''
        }`}
        style={{
          background:
            'radial-gradient(circle at 86% 12%, rgba(56, 189, 248, 0.14) 0%, transparent 46%), radial-gradient(circle at 14% 92%, rgba(16, 185, 129, 0.16) 0%, transparent 50%), linear-gradient(138deg, rgba(22, 28, 45, 0.80) 0%, rgba(13, 17, 28, 0.86) 54%, rgba(18, 25, 40, 0.80) 100%)',
        }}
      >
        {/* Specular Glass Sheen & Crisp Rim Hairlines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 -left-1/3 w-2/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/[0.06] to-transparent transition-transform duration-700 group-hover:translate-x-full"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-slate-100/70 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 bottom-0 h-px bg-gradient-to-r from-transparent via-emerald-300/45 to-transparent"
        />

        <div className="relative z-10">
          {/* Top Header */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <div
                aria-hidden="true"
                className="w-7 h-7 rounded-full bg-white/[0.09] backdrop-blur-md border border-slate-200/30 shadow-[inset_0_1px_1px_rgba(255,255,255,0.38)] flex items-center justify-center text-emerald-300 shrink-0"
              >
                <ShieldCheck size={13} strokeWidth={2.2} />
              </div>

              <div className="min-w-0">
                <span className="text-[11px] font-black tracking-tight text-white block whitespace-nowrap truncate">
                  کیف پول امانی
                </span>
                <span className="text-[9.5px] font-medium text-slate-300/85 block whitespace-nowrap truncate">
                  تضمین امن معامله
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setHideBalance((prev) => !prev)}
                aria-label={hideBalance ? 'نمایش موجودی' : 'مخفی‌سازی موجودی'}
                title={hideBalance ? 'نمایش موجودی' : 'مخفی‌سازی موجودی'}
                className="w-6 h-6 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] backdrop-blur-md border border-slate-200/20 text-slate-200 hover:text-white flex items-center justify-center transition-colors active:scale-95"
              >
                {hideBalance ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              {onCardClick && (
                <button
                  type="button"
                  onClick={onCardClick}
                  className="h-6 px-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] backdrop-blur-md border border-slate-200/20 text-[10px] font-bold text-slate-200 hover:text-white flex items-center gap-0.5 transition-colors whitespace-nowrap active:scale-95"
                >
                  <span>گردش</span>
                  <ChevronLeft size={11} />
                </button>
              )}
            </div>
          </div>

          {/* Center Hero Balance: Guaranteed Single Line */}
          <div className="mt-2.5">
            <span className="text-[10px] font-semibold text-slate-400 block whitespace-nowrap">
              موجودی قابل برداشت
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 flex-nowrap overflow-x-auto scrollbar-hide">
              <span className={`${heroSizeClass} font-black text-white tabular-nums tracking-tight leading-none whitespace-nowrap drop-shadow-[0_2px_10px_rgba(0,0,0,0.35)]`}>
                {hideBalance ? '••••••••' : formattedAvailable}
              </span>
              <span className="text-[10px] font-bold text-emerald-300/95 whitespace-nowrap shrink-0">تومان</span>
            </div>
          </div>

          {/* Clear Unboxed Breakdown Grid: Each Balance On Its Own Single Line */}
          <div className="mt-2.5 pt-2.5 border-t border-white/15 grid grid-cols-2 gap-1.5">
            <div className="rounded-xl bg-white/[0.05] border border-white/10 px-2 py-1.5 min-w-0">
              <span className="text-[9.5px] text-slate-300/80 font-medium block whitespace-nowrap">
                کل موجودی
              </span>
              <div className="mt-0.5 flex items-baseline gap-1 flex-nowrap">
                <span className={`${subNumClass} font-black text-white tabular-nums whitespace-nowrap`}>
                  {hideBalance ? '••••' : formattedTotal}
                </span>
                <span className="text-[9px] font-bold text-slate-300/80 whitespace-nowrap shrink-0">ت</span>
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.05] border border-white/10 px-2 py-1.5 min-w-0">
              <span className="text-[9.5px] text-slate-300/80 font-medium block whitespace-nowrap">
                در ضمانت
              </span>
              <div className="mt-0.5 flex items-baseline gap-1 flex-nowrap">
                <span className={`${subNumClass} font-black text-emerald-300 tabular-nums whitespace-nowrap`}>
                  {hideBalance ? '••••' : formattedLocked}
                </span>
                <span className="text-[9px] font-bold text-emerald-300/75 whitespace-nowrap shrink-0">ت</span>
              </div>
            </div>

            {pendingWithdrawTotal > 0 && (
              <div className="col-span-2 rounded-xl bg-amber-400/10 border border-amber-300/25 px-2.5 py-1 flex items-center justify-between gap-2">
                <span className="text-[10px] text-amber-200/90 font-semibold whitespace-nowrap">
                  در صف برداشت
                </span>
                <div className="flex items-baseline gap-1 flex-nowrap">
                  <span className={`${subNumClass} font-black text-amber-200 tabular-nums whitespace-nowrap`}>
                    {hideBalance ? '••••' : formattedPending}
                  </span>
                  <span className="text-[9px] font-bold text-amber-200/80 whitespace-nowrap shrink-0">تومان</span>
                </div>
              </div>
            )}
          </div>

          {/* High-End Glass Action Buttons */}
          <div className="grid grid-cols-2 gap-1.5 mt-2.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={onDeposit}
              className="group/btn h-8 px-2.5 rounded-[9px] bg-gradient-to-r from-emerald-400/28 via-emerald-500/24 to-teal-400/26 hover:from-emerald-400/40 hover:via-emerald-500/34 hover:to-teal-400/38 backdrop-blur-xl border border-emerald-300/40 text-white font-black text-[11px] flex items-center justify-center gap-1 shadow-[0_6px_20px_-4px_rgba(16,185,129,0.40),inset_0_1px_1px_rgba(255,255,255,0.45)] transition-all active:scale-[0.96] whitespace-nowrap"
            >
              <span className="w-4 h-4 rounded-md bg-emerald-300/20 border border-emerald-200/30 flex items-center justify-center text-emerald-200 transition-transform group-hover/btn:scale-105">
                <ArrowDownLeft size={11} strokeWidth={2.5} />
              </span>
              <span>واریز و شارژ</span>
            </button>

            <button
              type="button"
              onClick={onWithdraw}
              className="group/btn h-8 px-2.5 rounded-[9px] bg-white/[0.07] hover:bg-white/[0.14] backdrop-blur-xl border border-slate-200/20 text-slate-100 hover:text-white font-bold text-[11px] flex items-center justify-center gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] transition-all active:scale-[0.96] whitespace-nowrap"
            >
              <span className="w-4 h-4 rounded-md bg-white/[0.10] border border-slate-200/15 flex items-center justify-center transition-transform group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5">
                <ArrowUpRight size={11} strokeWidth={2.3} />
              </span>
              <span>برداشت وجه</span>
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

type HomeDealFilter = 'all' | 'active' | 'pending' | 'closed';

function DashboardView({
  user,
  contracts,
  setView,
  onOpenRules,
  onStartTour,
  onOpenWalletAction,
  showPushBanner,
  onEnablePush,
  onDismissPushBanner,
}: any) {
  const [dealFilter, setDealFilter] = useState<HomeDealFilter>('all');

  const walletBalance = Number(user?.wallet_balance ?? 0);
  const lockedBalance = Number(user?.escrow_locked_balance ?? 0);
  const pendingWithdrawTotal = Number(user?.pending_withdraw_total ?? 0);
  const availableBalance = getAvailableBalance(user);

  const normalizedList = contracts.map((c: any) => ({
    contract: c,
    status: normalizeDealStatus(c?.status),
  }));

  const activeExecutionItems = normalizedList.filter((item: any) =>
    ['active', 'work_submitted', 'revisions_requested', 'in_dispute'].includes(item.status)
  );
  const pendingItems = normalizedList.filter((item: any) =>
    ['draft', 'pending_party_b', 'awaiting_payment', 'awaiting_receipt_approval'].includes(item.status)
  );
  const closedItems = normalizedList.filter((item: any) =>
    ['completed', 'cancelled'].includes(item.status)
  );
  const completedCount = normalizedList.filter((item: any) => item.status === 'completed').length;
  const disputeCount = normalizedList.filter((item: any) => item.status === 'in_dispute').length;

  const activeVolume = activeExecutionItems.reduce(
    (sum: number, item: any) => sum + Number(item.contract?.amount || 0),
    0
  );

  // Urgent contracts needing direct attention, prioritized cleanly
  const priorityOrder: Record<string, number> = {
    in_dispute: 1,
    work_submitted: 2,
    awaiting_payment: 3,
    awaiting_receipt_approval: 4,
    pending_party_b: 5,
    revisions_requested: 6,
  };

  const attentionItems = normalizedList
    .filter((item: any) => item.status in priorityOrder)
    .sort((a: any, b: any) => (priorityOrder[a.status] || 99) - (priorityOrder[b.status] || 99))
    .slice(0, 2);

  const getAttentionHint = (c: any, st: CanonicalDealStatus) => {
    if (st === 'in_dispute') return 'پرونده در حال داوری · مشاهده وضعیت';
    if (st === 'work_submitted') {
      return isUserDealBuyer(c, user) ? 'تحویل ثبت شده · نیازمند بررسی و تایید شما' : 'تحویل داده شده · در انتظار تایید خریدار';
    }
    if (st === 'awaiting_payment') {
      return isUserDealBuyer(c, user) ? 'در انتظار واریز وجه امانی توسط شما' : 'در انتظار واریز وجه توسط خریدار';
    }
    if (st === 'awaiting_receipt_approval') return 'فیش واریزی در انتظار تایید مدیریت';
    if (st === 'pending_party_b') return 'در انتظار تایید و امضای طرف دوم قرارداد';
    if (st === 'revisions_requested') return 'درخواست اصلاح ثبت شده · مشاهده گفتگو';
    return 'نیازمند بررسی';
  };

  const filteredContracts = (() => {
    if (dealFilter === 'active') return activeExecutionItems.map((i: any) => i.contract);
    if (dealFilter === 'pending') return pendingItems.map((i: any) => i.contract);
    if (dealFilter === 'closed') return closedItems.map((i: any) => i.contract);
    return contracts;
  })();

  const filterTabs: { id: HomeDealFilter; label: string; count: number }[] = [
    { id: 'all', label: 'همه', count: contracts.length },
    { id: 'active', label: 'جاری', count: activeExecutionItems.length },
    { id: 'pending', label: 'انتظار', count: pendingItems.length },
    { id: 'closed', label: 'مختومه', count: closedItems.length },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="relative space-y-4 md:space-y-5">
      {/* Subtle Ambient Color Glow Behind Glass Cards */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-12 right-6 w-80 h-80 rounded-full bg-[#3390EC]/12 dark:bg-[#3390EC]/18 blur-3xl" />
        <div className="absolute top-64 -left-16 w-72 h-72 rounded-full bg-emerald-400/10 dark:bg-emerald-500/12 blur-3xl" />
        <div className="absolute bottom-16 right-1/4 w-64 h-64 rounded-full bg-indigo-400/10 dark:bg-indigo-500/12 blur-3xl" />
      </div>

      {/* Browser Push Opt-In Banner */}
      {showPushBanner && (
        <div className="p-4 rounded-2xl bg-[#E8F3FE]/80 dark:bg-[#192838]/75 backdrop-blur-xl border border-[#B8D7F7] dark:border-[#3A648F]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#3390EC] text-white flex items-center justify-center shrink-0">
              <Bell size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-black text-slate-900 dark:text-white">فعال‌سازی اعلان لحظه‌ای مرورگر</h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                تغییرات وضعیت قراردادها و پیام‌های جدید را حتی در پس‌زمینه فوراً دریافت کنید.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEnablePush}
              className="h-9 px-4 rounded-xl bg-[#3390EC] hover:bg-[#2A82DB] text-white text-xs font-black active:scale-95 transition-all whitespace-nowrap"
            >
              فعال‌سازی
            </button>
            <button
              type="button"
              onClick={onDismissPushBanner}
              className="h-9 px-3 rounded-xl bg-white/75 dark:bg-[#243242]/75 backdrop-blur-md border border-[#CBD8E8] dark:border-[#3B516A] text-slate-700 dark:text-slate-200 text-xs font-bold whitespace-nowrap"
            >
              بعداً
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Responsive Home Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Primary Column */}
        <div className="lg:col-span-8 space-y-4">
          {/* Escrow Wallet Hub */}
          <EscrowBalanceCard
            tourId="tour-wallet"
            availableBalance={availableBalance}
            lockedBalance={lockedBalance}
            pendingWithdrawTotal={pendingWithdrawTotal}
            walletBalance={walletBalance}
            onDeposit={() => (onOpenWalletAction ? onOpenWalletAction('deposit') : setView('wallet'))}
            onWithdraw={() => (onOpenWalletAction ? onOpenWalletAction('withdraw') : setView('wallet'))}
            onCardClick={() => setView('wallet')}
          />

          {/* Quick Command Strip (Frosted Glass Tiles) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => setView('create')}
              className="min-h-[56px] p-3.5 rounded-2xl bg-gradient-to-br from-[#3390EC]/95 to-[#2176CC]/95 hover:from-[#2B86E0] hover:to-[#1D6AB8] backdrop-blur-xl border border-[#7AC0FF]/45 text-white text-right flex items-center gap-3 transition-all active:scale-[0.98]"
            >
              <div className="w-10 h-10 rounded-xl bg-[#66B5FF]/25 border border-[#8AC9FF]/30 flex items-center justify-center shrink-0">
                <Plus size={20} strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-black block whitespace-nowrap">معامله جدید</span>
                <span className="text-[10px] text-white/85 block whitespace-nowrap">قرارداد امانی</span>
              </div>
            </button>

            <button
              type="button"
              data-tour-id="tour-scan-sign"
              onClick={() => document.dispatchEvent(new CustomEvent('open-qr-scanner'))}
              className="min-h-[56px] p-3.5 rounded-2xl bg-white/70 dark:bg-[#1E222B]/65 hover:bg-white/88 dark:hover:bg-[#252A36]/80 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 hover:border-amber-500/50 dark:hover:border-amber-400/50 text-right flex items-center gap-3 transition-all active:scale-[0.98]"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-500/14 dark:bg-amber-500/20 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <QrCode size={19} />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-black text-slate-900 dark:text-white block whitespace-nowrap">اسکن و امضا</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-300/80 block whitespace-nowrap">QR یا کد معامله</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setView('contacts')}
              className="min-h-[56px] p-3.5 rounded-2xl bg-white/70 dark:bg-[#1E222B]/65 hover:bg-white/88 dark:hover:bg-[#252A36]/80 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 hover:border-indigo-500/50 dark:hover:border-indigo-400/50 text-right flex items-center gap-3 transition-all active:scale-[0.98]"
            >
              <div className="w-10 h-10 rounded-xl bg-indigo-500/14 dark:bg-indigo-500/20 border border-indigo-500/20 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                <Users size={19} />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-black text-slate-900 dark:text-white block whitespace-nowrap">مخاطبین من</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-300/80 block whitespace-nowrap">طرف‌های مطمئن</span>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenRules}
              className="min-h-[56px] p-3.5 rounded-2xl bg-white/70 dark:bg-[#1E222B]/65 hover:bg-white/88 dark:hover:bg-[#252A36]/80 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 hover:border-emerald-500/50 dark:hover:border-emerald-400/50 text-right flex items-center gap-3 transition-all active:scale-[0.98]"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-500/14 dark:bg-emerald-500/20 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck size={19} />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-black text-slate-900 dark:text-white block whitespace-nowrap">قوانین و راهنما</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-300/80 block whitespace-nowrap">راهنمای قرارداد</span>
              </div>
            </button>
          </div>

          {/* Conditional Urgent Action Radar OR First-Deal Quick Start */}
          {attentionItems.length > 0 ? (
            <div className="rounded-2xl bg-white/70 dark:bg-[#1E222B]/65 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#DCE5F0]/80 dark:border-[#303746]/80 flex items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-900 dark:text-white">نیازمند پیگیری سریع</span>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300/80 tabular-nums whitespace-nowrap">
                  {attentionItems.length} مورد اولویت‌دار
                </span>
              </div>
              <div className="divide-y divide-[#DCE5F0]/75 dark:divide-[#303746]/75">
                {attentionItems.map(({ contract, status }: any) => {
                  const meta = getDealStatusMeta(status);
                  return (
                    <button
                      key={`attn-${contract.contract_id}`}
                      type="button"
                      onClick={() => {
                        localStorage.setItem('selected_contract', JSON.stringify(contract));
                        setView('detail');
                      }}
                      className="w-full px-4 py-3.5 text-right flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-[#272C38]/70 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5 flex-1">
                        <p className="text-xs font-black text-slate-900 dark:text-white leading-snug">{contract.title}</p>
                        <p className={`text-[11px] font-bold leading-snug ${meta.toneClass}`}>
                          {getAttentionHint(contract, status)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300/80 tabular-nums whitespace-nowrap hidden sm:inline">
                          {Number(contract.amount || 0).toLocaleString()} تومان
                        </span>
                        <ChevronLeft size={16} className="text-slate-400 dark:text-slate-400" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : contracts.length === 0 ? (
            <div className="rounded-2xl bg-white/70 dark:bg-[#1E222B]/65 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">چطور معامله امن را شروع کنیم؟</h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-300/80 mt-0.5">
                    مبلغ تا لحظه تایید نهایی شما در حساب امانی میانجی محفوظ می‌ماند.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView('create')}
                  className="h-9 px-4 rounded-xl bg-[#3390EC] hover:bg-[#2A82DB] text-white text-xs font-black whitespace-nowrap shrink-0 active:scale-95 transition-all"
                >
                  ساخت اولین قرارداد
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-right">
                <div className="p-3 rounded-xl bg-white/60 dark:bg-[#272C37]/60 backdrop-blur-md border border-[#DCE5F0]/80 dark:border-[#3A4354]/70 space-y-1">
                  <span className="text-[11px] font-black text-[#3390EC] dark:text-[#5CB0FF] block">۱. ثبت شروط و دعوت</span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    قرارداد را بسازید و QR یا لینک را برای طرف مقابل بفرستید.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/60 dark:bg-[#272C37]/60 backdrop-blur-md border border-[#DCE5F0]/80 dark:border-[#3A4354]/70 space-y-1">
                  <span className="text-[11px] font-black text-amber-600 dark:text-amber-400 block">۲. امضا و قفل وجه</span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    پس از امضای دوطرفه، مبلغ با امنیت کامل در کیف امانی قفل می‌شود.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/60 dark:bg-[#272C37]/60 backdrop-blur-md border border-[#DCE5F0]/80 dark:border-[#3A4354]/70 space-y-1">
                  <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 block">۳. تحویل و تسویه</span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    با تایید تحویل کار، وجه فوراً به حساب فروشنده آزاد می‌شود.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {/* Filterable Recent Deals Feed */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h2 className="text-sm md:text-base font-black text-slate-900 dark:text-white">معاملات اخیر</h2>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-white/60 dark:bg-[#191C23]/70 backdrop-blur-xl border border-[#CBD8E8]/80 dark:border-[#343B4A]/80 overflow-x-auto max-w-full scrollbar-hide">
                {filterTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDealFilter(tab.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      dealFilter === tab.id
                        ? 'bg-[#3390EC]/12 dark:bg-[#3390EC]/25 text-[#227AD3] dark:text-[#66B5FF] border border-[#3390EC]/25'
                        : 'bg-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredContracts.slice(0, 6).map((c: any) => (
                <DealCard
                  key={c.contract_id}
                  contract={c}
                  onClick={() => {
                    localStorage.setItem('selected_contract', JSON.stringify(c));
                    setView('detail');
                  }}
                />
              ))}

              {filteredContracts.length === 0 && (
                <div className="md:col-span-2 p-7 text-center rounded-2xl bg-white/70 dark:bg-[#1E222B]/65 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 space-y-2.5">
                  <ClipboardList size={28} className="mx-auto text-slate-400 dark:text-slate-500" />
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {contracts.length === 0
                      ? 'هنوز هیچ معامله‌ای ثبت نکرده‌اید'
                      : 'معامله‌ای در این فیلتر یافت نشد'}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {dealFilter !== 'all' ? (
                      <button
                        type="button"
                        onClick={() => setDealFilter('all')}
                        className="h-9 px-4 rounded-xl bg-white/80 dark:bg-[#2A303B]/80 border border-[#CBD8E8] dark:border-[#3E4757] text-slate-800 dark:text-white font-bold text-xs"
                      >
                        نمایش همه معاملات
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setView('create')}
                        className="h-9 px-4 rounded-xl bg-[#3390EC] hover:bg-[#2A82DB] text-white font-bold text-xs"
                      >
                        ایجاد اولین معامله
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {contracts.length > 0 && (
              <div className="flex justify-end px-1">
                <button
                  type="button"
                  onClick={() => setView('deals')}
                  className="h-9 px-4 rounded-xl bg-white/70 dark:bg-[#1E222B]/65 hover:bg-white/90 dark:hover:bg-[#252A36]/80 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 hover:border-[#3390EC]/50 text-xs font-black text-[#3390EC] dark:text-[#5CB0FF] flex items-center gap-1.5 transition-colors"
                >
                  <span>مشاهده همه معاملات ({contracts.length})</span>
                  <ChevronLeft size={14} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Secondary Sidebar Column: Frosted Glass Summary & Services */}
        <div className="lg:col-span-4 space-y-4">
          {/* Escrow Activity Summary */}
          <div className="rounded-2xl bg-white/70 dark:bg-[#1E222B]/65 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 overflow-hidden">
            <div className="p-4 border-b border-[#DCE5F0]/80 dark:border-[#303746]/80">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300/80 block whitespace-nowrap">
                حجم معاملات جاری
              </span>
              <div className="flex items-baseline gap-1.5 mt-1 flex-nowrap overflow-x-auto scrollbar-hide">
                <span className={`${activeVolume.toLocaleString().length > 11 ? 'text-lg' : 'text-2xl'} font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap`}>
                  {activeVolume.toLocaleString()}
                </span>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">تومان</span>
              </div>
            </div>

            <div className="divide-y divide-[#DCE5F0]/75 dark:divide-[#303746]/75 text-xs">
              <div className="px-4 py-3 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-600 dark:text-slate-300">در حال اجرا و تحویل</span>
                <span className="font-black text-[#3390EC] dark:text-[#5CB0FF] tabular-nums whitespace-nowrap shrink-0">
                  {activeExecutionItems.length} مورد
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-600 dark:text-slate-300">در انتظار امضا یا واریز</span>
                <span className="font-black text-amber-600 dark:text-amber-400 tabular-nums whitespace-nowrap shrink-0">
                  {pendingItems.length} مورد
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-600 dark:text-slate-300">تکمیل و تسویه‌شده</span>
                <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
                  {completedCount} مورد
                </span>
              </div>
              {disputeCount > 0 && (
                <div className="px-4 py-3 flex items-center justify-between gap-2">
                  <span className="font-bold text-rose-600 dark:text-rose-400">پرونده در حال داوری</span>
                  <span className="font-black text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap shrink-0">
                    {disputeCount} پرونده
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Quick Services Panel */}
          <div className="rounded-2xl bg-white/70 dark:bg-[#1E222B]/65 backdrop-blur-xl border border-[#CBD8E8]/85 dark:border-[#394253]/80 overflow-hidden divide-y divide-[#DCE5F0]/75 dark:divide-[#303746]/75">
            <button
              type="button"
              onClick={() => setView('messages')}
              className="w-full p-3.5 text-right flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-[#272C38]/70 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#3390EC]/14 dark:bg-[#3390EC]/22 border border-[#3390EC]/20 text-[#3390EC] dark:text-[#5CB0FF] flex items-center justify-center shrink-0">
                  <MessageSquare size={17} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">گفتگوهای معاملاتی</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-300/80 block leading-snug">چت قراردادها، فایل‌ها و تماس امن</span>
                </div>
              </div>
              <ChevronLeft size={16} className="text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setView('marketplace')}
              className="w-full p-3.5 text-right flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-[#272C38]/70 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-purple-500/14 dark:bg-purple-500/22 border border-purple-500/20 text-purple-600 dark:text-purple-300 flex items-center justify-center shrink-0">
                  <ShoppingBag size={17} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">بازارچه میانجی</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-300/80 block leading-snug">مشاهده و ثبت خدمات با ضمانت امانی</span>
                </div>
              </div>
              <ChevronLeft size={16} className="text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setView('support')}
              className="w-full p-3.5 text-right flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-[#272C38]/70 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/14 dark:bg-emerald-500/22 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <HelpCircle size={17} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">پشتیبانی آنلاین ۲۴/۷</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-300/80 block leading-snug">ارتباط مستقیم با داوری و تیم پشتیبانی</span>
                </div>
              </div>
              <ChevronLeft size={16} className="text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function DealDetailView({
  user,
  setUser,
  contracts,
  setView,
  refresh,
  isDebug,
  notify,
  botUsername,
  platformLimits,
  onOpenDirectChat,
  onDealUpdated,
}: any) {
  const [contract, setContract] = useState<Contract | null>(null);
  const [activeTab, setActiveTab] = useState<'info' | 'chat'>('info');
  const [showQr, setShowQr] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [pendingModal, setPendingModal] = useState<{
    status: 'work_submitted' | 'active' | 'revisions_requested' | 'in_dispute';
    milestoneId?: string;
    milestoneAction?: 'submit' | 'revision';
    title: string;
    placeholder: string;
    submitLabel: string;
  } | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reviewScore, setReviewScore] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptAmountInput, setReceiptAmountInput] = useState('');
  const [dealReceiptMode, setDealReceiptMode] = useState<'image' | 'text'>('image');
  const [receiptSourceCard, setReceiptSourceCard] = useState('');
  const [receiptNote, setReceiptNote] = useState('');
  const [receiptSlipUrl, setReceiptSlipUrl] = useState('');
  const [uploadingReceiptSlip, setUploadingReceiptSlip] = useState(false);
  const [submittingReceipt, setSubmittingReceipt] = useState(false);
  const receiptFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingActionConfirm, setPendingActionConfirm] = useState<{
    title: string;
    description: string;
    previewText?: string;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
    run: () => Promise<void>;
  } | null>(null);
  const [pendingSignAction, setPendingSignAction] = useState<{
    title: string;
    actionLabel: string;
    run: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem('selected_contract');
    if (saved) {
      try {
        setContract(JSON.parse(saved));
      } catch {}
    }

    const offDeal = realtimeClient.on('deal:updated', (payload: any) => {
      if (!payload?.contract) return;
      setContract((prev) => {
        if (!prev || prev.contract_id !== payload.contract.contract_id) return prev;
        localStorage.setItem('selected_contract', JSON.stringify(payload.contract));
        return payload.contract;
      });
    });
    return () => {
      offDeal();
    };
  }, []);

  useEffect(() => {
    if (!contract?.contract_id || !Array.isArray(contracts)) return;
    const fresh = contracts.find((c: Contract) => c.contract_id === contract.contract_id);
    if (fresh) {
      setContract(fresh);
      localStorage.setItem('selected_contract', JSON.stringify(fresh));
    }
  }, [contracts, contract?.contract_id]);

  useEffect(() => {
    const hasActiveCountdown =
      normalizeDealStatus(contract?.status) === 'work_submitted' ||
      (Array.isArray(contract?.milestones) &&
        contract.milestones.some((m) => normalizeMilestoneStatus(m.status) === 'work_submitted'));
    if (!hasActiveCountdown) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [contract?.status, contract?.milestones]);

  const handleTransitionSync = async (updatedDeal?: any, balances?: any) => {
    if (updatedDeal) {
      setContract(updatedDeal);
      localStorage.setItem('selected_contract', JSON.stringify(updatedDeal));
    }
    if (balances && user?.id && balances[String(user.id)] && setUser) {
      const b = balances[String(user.id)];
      setUser((prev: any) => {
        if (!prev) return prev;
        const nextUser = {
          ...prev,
          wallet_balance: Number(b.wallet_balance ?? prev.wallet_balance ?? 0),
          escrow_locked_balance: Number(b.escrow_locked_balance ?? prev.escrow_locked_balance ?? 0),
        };
        localStorage.setItem('mianji_mock_user', JSON.stringify(nextUser));
        return nextUser;
      });
    }
    if (onDealUpdated) {
      await onDealUpdated(updatedDeal, balances);
    } else {
      await refresh();
    }
  };

  const scanQr = () => {
    const tg = (window as any).Telegram?.WebApp;
    if (tg && tg.showScanQrPopup) {
      tg.showScanQrPopup({ text: 'کد QR قرارداد را اسکن کنید' }, (text: string) => {
        const parsed = extractDealInviteFromQr(text);
        if (parsed?.contractId && parsed.contractId.toUpperCase() === String(contract?.contract_id || '').toUpperCase()) {
          tg.closeScanQrPopup();
          const isBuyerNow = isUserDealBuyer(contract, user);
          const stNow = normalizeDealStatus(contract?.status);
          if ((stNow === 'draft' || stNow === 'pending_party_b') && isBuyerNow) {
            transitionEscrowContract(contract, 'awaiting_payment', handleTransitionSync, false, {
              note: 'تایید و امضای قرارداد با اسکن QR',
            })
              .then(() => notify('قرارداد تایید و آماده پرداخت شد.', 'success'))
              .catch(() => notify('قرارداد شناسایی شد.', 'info'));
          } else {
            notify('قرارداد با موفقیت شناسایی شد.', 'success');
          }
          return true;
        }
        return false;
      });
    } else {
      document.dispatchEvent(new CustomEvent('open-qr-scanner'));
    }
  };

  const actions: EscrowAction[] = contract
    ? getEscrowActions(contract, user || user?.id, handleTransitionSync, false)
    : [];

  if (!contract) {
    return (
      <div className="p-16 text-center space-y-4">
        <p className="text-sm font-bold text-slate-500">قراردادی انتخاب نشده است</p>
        <button onClick={() => setView('deals')} className="px-6 py-2 bg-blue-600 text-white rounded-xl text-xs font-black">
          بازگشت به لیست معاملات
        </button>
      </div>
    );
  }

  const uid = String(user?.id || '');
  const isBuyer = isUserDealBuyer(contract, user);
  const isSeller = isUserDealSeller(contract, user);
  const buyerPending = isPendingPartyId(contract.buyer_id);
  const sellerPending = isPendingPartyId(contract.seller_id);
  const isPendingInvite = Boolean(contract.is_pending_counterparty || buyerPending || sellerPending);
  const counterpartyId = isBuyer ? String(contract.seller_id || '') : String(contract.buyer_id || '');
  const buyerLabel = isBuyer
    ? 'شما'
    : buyerPending
    ? 'در انتظار پیوستن طرف مقابل'
    : contract.buyer_fullname || contract.buyer_name || contract.buyer?.full_name || 'کارفرما';
  const sellerLabel = isSeller
    ? 'شما'
    : sellerPending
    ? 'در انتظار پیوستن طرف مقابل'
    : contract.seller_fullname || contract.seller_name || contract.seller?.full_name || 'مجری';
  const availableBalance = getAvailableBalance(user);
  const amountNum = Number(contract.amount || 0);
  const canonicalStatus = normalizeDealStatus(contract.status);
  const breakdown = computeCommissionBreakdown(
    amountNum,
    Number(contract.fee_percent ?? DEFAULT_PLATFORM_FEE_PERCENT),
    contract.commission_payer
  );
  const employerPayable = Number(contract.employer_total_payable ?? breakdown.employerTotalPayable);
  const insufficientForEscrow =
    canonicalStatus === 'awaiting_payment' && isBuyer && availableBalance < employerPayable;
  const inviteUrl = buildDealInviteUrl(contract.contract_id, contract.invite_token);
  const botLink = contract.bot_link || buildTelegramBotDealLink(contract.contract_id, botUsername || 'mianji_ir_bot');
  const categoryMeta = getCategoryMeta(contract.category);
  const hasMilestones = Boolean(
    (contract.staged_payment ?? contract.is_milestone) &&
      Array.isArray(contract.milestones) &&
      contract.milestones.length >= 2
  );

  const handleActionClick = async (act: EscrowAction) => {
    if (act.label.includes('تحویل کار')) {
      setNoteInput('');
      setAttachmentUrl('');
      setPendingModal({
        status: 'work_submitted',
        title: 'ثبت تحویل کار و فایل نهایی',
        placeholder: 'توضیحات تحویل پروژه، لینک یا نکات بررسی برای کارفرما...',
        submitLabel: 'ارسال تحویل کار',
      });
      return;
    }
    if (act.label.includes('درخواست اصلاح')) {
      setNoteInput('');
      setAttachmentUrl('');
      setPendingModal({
        status: 'revisions_requested',
        title: 'ثبت درخواست اصلاحات',
        placeholder: 'موارد نیازمند اصلاح را به صورت شفاف برای مجری بنویسید...',
        submitLabel: 'ارسال درخواست اصلاحات',
      });
      return;
    }
    if (act.label.includes('گزارش اختلاف')) {
      setNoteInput('');
      setAttachmentUrl('');
      setPendingModal({
        status: 'in_dispute',
        title: 'ثبت اختلاف و ارجاع به داور میانجی',
        placeholder: 'شرح دقیق اختلاف یا تخلف برای بررسی تیم داوری...',
        submitLabel: 'ثبت رسمی اختلاف',
      });
      return;
    }

    if (act.label.includes('آزادسازی')) {
      setPendingActionConfirm({
        title: 'تایید نهایی و آزادسازی وجه',
        description:
          'با تایید شما، مبلغ قفل‌شده در حساب امانت به موجودی مجری واریز می‌شود و قرارداد بسته خواهد شد. این اقدام غیرقابل بازگشت است.',
        previewText: `${contract.title} — مبلغ: ${amountNum.toLocaleString()} تومان`,
        confirmLabel: 'بله، وجه آزاد شود',
        tone: 'warning',
        run: async () => {
          await act.action();
          notify('وضعیت قرارداد با موفقیت به‌روزرسانی و وجه آزاد شد', 'success');
        },
      });
      return;
    }

    if (act.label.includes('لغو')) {
      setPendingActionConfirm({
        title: 'لغو معامله',
        description: 'آیا از لغو دائمی این قرارداد مطمئن هستید؟ پس از لغو، امکان ادامه این قرارداد وجود نخواهد داشت.',
        previewText: `${contract.title} (${contract.contract_id})`,
        confirmLabel: 'بله، معامله لغو شود',
        tone: 'danger',
        run: async () => {
          await act.action();
          notify('قرارداد با موفقیت لغو شد', 'info');
        },
      });
      return;
    }

    if (act.label.includes('پرداخت') || act.label.includes('قفل وجه')) {
      setPendingActionConfirm({
        title: 'تایید پرداخت و قفل وجه امانی',
        description:
          'مبلغ قابل پرداخت از موجودی کیف پول شما کسر و تا پایان تحویل و تایید کار به صورت امن نزد میانجی قفل می‌ماند.',
        previewText: `${contract.title} — مبلغ قابل پرداخت: ${employerPayable.toLocaleString()} تومان`,
        confirmLabel: 'تایید و قفل وجه',
        tone: 'primary',
        run: async () => {
          await act.action();
          notify('وجه معامله با موفقیت در حساب امانت قفل شد', 'success');
        },
      });
      return;
    }

    if (act.label.includes('امضا') || act.label.includes('تایید و درخواست پرداخت')) {
      setPendingSignAction({
        title: act.label,
        actionLabel: act.label,
        run: async () => {
          await act.action();
          notify('امضای شما با موفقیت ثبت و وضعیت قرارداد به‌روزرسانی شد', 'success');
        },
      });
      return;
    }

    setPendingActionConfirm({
      title: act.label,
      description: 'آیا از انجام این عملیات روی قرارداد مطمئن هستید؟',
      previewText: `${contract.title} — مبلغ: ${amountNum.toLocaleString()} تومان`,
      confirmLabel: 'تایید و ادامه',
      tone: act.variant === 'danger' ? 'danger' : 'primary',
      run: async () => {
        await act.action();
        notify('وضعیت قرارداد با موفقیت به‌روزرسانی شد', 'success');
      },
    });
  };

  const handleAttachmentSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAttachment(true);
    try {
      const uploadedUrl = await uploadMediaFile(file, file.name);
      if (uploadedUrl) {
        setAttachmentUrl(uploadedUrl);
        notify('فایل با موفقیت پیوست شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در آپلود فایل پیوست', 'error');
    } finally {
      setUploadingAttachment(false);
      e.target.value = '';
    }
  };

  const submitPendingModal = async () => {
    if (!pendingModal || !contract) return;
    if (noteInput.trim().length < 3 && !attachmentUrl) {
      notify('لطفاً توضیح کوتاه یا یک فایل پیوست ثبت کنید', 'error');
      return;
    }
    setActionBusy(true);
    try {
      if (pendingModal.milestoneId && pendingModal.milestoneAction) {
        await transitionMilestone(
          contract,
          pendingModal.milestoneId,
          pendingModal.milestoneAction,
          handleTransitionSync,
          {
            note: noteInput.trim() || undefined,
            attachment_url: attachmentUrl || undefined,
          }
        );
      } else {
        await transitionEscrowContract(
          contract,
          pendingModal.status,
          handleTransitionSync,
          false,
          {
            note: noteInput.trim() || undefined,
            attachment_url: attachmentUrl || undefined,
          }
        );
      }
      setPendingModal(null);
      setNoteInput('');
      setAttachmentUrl('');
      notify('وضعیت قرارداد و پیام سیستمی با موفقیت ثبت شد', 'success');
    } catch (err: any) {
      notify(err?.message || 'خطا در به‌روزرسانی قرارداد', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleMilestoneDirectRelease = (msId: string, msTitle: string, msAmount?: number) => {
    if (!contract) return;
    setPendingActionConfirm({
      title: `آزادسازی مبلغ مرحله «${msTitle}»`,
      description:
        'با تایید شما، مبلغ این مرحله از حساب امانت آزاد و به موجودی مجری واریز می‌شود. این عملیات قابل بازگشت نیست.',
      previewText: msAmount ? `مبلغ مرحله: ${Number(msAmount).toLocaleString()} تومان` : undefined,
      confirmLabel: 'تایید و آزادسازی',
      tone: 'warning',
      run: async () => {
        await transitionMilestone(contract, msId, 'release', handleTransitionSync);
        notify(`مبلغ مرحله «${msTitle}» با موفقیت آزاد شد`, 'success');
      },
    });
  };

  const handleReviewSubmit = async () => {
    if (!contract) return;
    setSubmittingReview(true);
    try {
      await submitDealReview(contract.contract_id, reviewScore, reviewComment.trim(), handleTransitionSync);
      setReviewComment('');
      notify('امتیاز و دیدگاه شما با موفقیت ثبت شد', 'success');
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت امتیاز', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const formatCountdown = (iso?: string | null) => {
    if (!iso) return '';
    const diff = Math.max(0, Date.parse(iso) - nowMs);
    if (diff <= 0) return 'در آستانه آزادسازی خودکار...';
    const totalSec = Math.floor(diff / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5 h-full flex flex-col lg:max-w-6xl lg:mx-auto pb-8">
      {/* Header & Mobile Tab Switcher */}
      <div className="flex items-center justify-between gap-4">
        <button
          onClick={() => setView('deals')}
          className="w-10 h-10 rounded-xl bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white active:scale-90 transition-all shrink-0 shadow-[0_8px_22px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]"
        >
          <ChevronRight size={20} />
        </button>

        <div className="flex-1 flex justify-center lg:hidden">
          <div className="flex p-1 bg-white dark:bg-[#131924] rounded-2xl border border-slate-200/90 dark:border-white/[0.08] shadow-[0_8px_24px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]">
            <button
              onClick={() => setActiveTab('info')}
              className={`px-6 py-2 rounded-xl text-[11px] font-black transition-all ${
                activeTab === 'info' ? 'bg-blue-600 text-white shadow-md dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              جزئیات
            </button>
            <button
              onClick={() => setActiveTab('chat')}
              className={`px-6 py-2 rounded-xl text-[11px] font-black transition-all ${
                activeTab === 'chat' ? 'bg-blue-600 text-white shadow-md dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              گفتگو
            </button>
          </div>
        </div>

        <div className="hidden lg:block flex-1 text-center">
          <h2 className="text-xl font-black text-slate-900 dark:text-white">مدیریت قرارداد</h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isPendingInvite && counterpartyId && !isPendingPartyId(counterpartyId) && onOpenDirectChat && (
            <button
              onClick={() => onOpenDirectChat(counterpartyId)}
              title="گفتگوی مستقیم با طرف مقابل"
              className="h-10 px-3 rounded-xl card-obsidian flex items-center justify-center gap-1.5 text-[11px] font-black text-blue-600 dark:text-blue-400 active:scale-95"
            >
              <MessageCircle size={16} />
              <span className="hidden sm:inline">پیام مستقیم</span>
            </button>
          )}
          <button
            onClick={() => setShowPrintModal(true)}
            className="h-10 px-3 rounded-xl card-obsidian flex items-center justify-center gap-1.5 text-[11px] font-black text-slate-700 dark:text-white active:scale-95"
            title="چاپ یا ذخیره PDF قرارداد رسمی"
          >
            <Printer size={16} />
            <span className="hidden sm:inline">چاپ / PDF</span>
          </button>
          <button
            onClick={() => setShowQr(true)}
            className="w-10 h-10 rounded-xl card-obsidian flex items-center justify-center text-slate-700 dark:text-white active:scale-90"
            title="نمایش کد QR و لینک امضا"
          >
            <QrCode size={20} />
          </button>
        </div>
      </div>

      <div className="flex-1 lg:grid lg:grid-cols-12 lg:gap-6 min-h-0 overflow-hidden">
        {/* Info Column */}
        <div className={`lg:col-span-5 lg:flex lg:flex-col space-y-4 ${activeTab === 'info' ? 'block' : 'hidden lg:block'} overflow-y-auto pr-1`}>
          <div className="flex flex-col items-center gap-4 py-7 card-obsidian rounded-3xl relative overflow-hidden shrink-0">
            <div className="absolute top-0 left-0 w-full h-1.5 bg-slate-100 dark:bg-white/10">
              <div className="h-full bg-blue-600 dark:bg-white transition-all" style={{ width: getProgress(contract.status) }} />
            </div>
            <StatusIcon status={contract.status} />
            <div className="text-center px-4">
              <h1 className="text-lg font-black text-slate-900 dark:text-white mb-1">{contract.title}</h1>
              <span className="text-[10px] font-bold text-blue-600 dark:text-slate-300 uppercase tracking-widest">{contract.contract_id}</span>
              {isDebug && <p className="text-[10px] font-sans tabular-nums text-rose-400 mt-1">UUID: {contract.id || 'N/A'}</p>}
            </div>
            <StatusLabel status={contract.status} />
          </div>

          {(isPendingInvite || (['draft', 'pending_party_b'].includes(canonicalStatus) && contract.invite_token)) && (
            <div className="p-4 card-obsidian border-blue-500/35 dark:border-blue-400/30 space-y-3 shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0">
                    <Link2 size={16} />
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900 dark:text-white">
                      {isPendingInvite ? 'در انتظار پیوستن طرف مقابل (سایت یا ربات)' : 'دعوت و امضای همگام با ربات'}
                    </h3>
                    <p className="text-[10px] text-slate-500 dark:text-slate-300 leading-snug">
                      {isPendingInvite
                        ? 'طرف دوم با لمس لینک ربات تلگرام یا اسکن QR مستقیم همین قرارداد را می‌بیند و امضا می‌کند.'
                        : 'امضا و پیگیری از طریق سایت یا ربات تلگرام میانجی کاملاً یکپارچه است.'}
                    </p>
                  </div>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2">
                <div className="text-right min-w-0">
                  <span className="text-[9px] font-bold text-amber-700 dark:text-amber-300 block">کد معامله (برای مشاهده یا امضای نفر دوم)</span>
                  <span className="text-xs font-mono font-black text-slate-900 dark:text-white select-all" dir="ltr">
                    {contract.contract_id}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(String(contract.contract_id));
                      notify(`کد معامله ${contract.contract_id} کپی شد`, 'success');
                    } catch {
                      notify(String(contract.contract_id), 'info');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[10px] font-black flex items-center gap-1 shrink-0"
                >
                  <Copy size={12} />
                  <span>کپی کد</span>
                </button>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-black/25 border border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-2" dir="ltr">
                <span className="text-[10px] font-mono text-slate-700 dark:text-slate-200 truncate">{botLink}</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(botLink);
                      notify('لینک مستقیم ربات تلگرام کپی شد', 'success');
                    } catch {
                      notify(botLink, 'info');
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[10px] font-black shrink-0"
                >
                  کپی لینک ربات
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={botLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black flex items-center justify-center gap-1 transition-colors"
                >
                  <ExternalLink size={13} />
                  <span>باز کردن در ربات</span>
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(botLink)}&text=${encodeURIComponent(`🤝 دعوت به قرارداد امن میانجی (${contract.contract_id}): ${contract.title} — ${amountNum.toLocaleString()} تومان`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-white text-[11px] font-black flex items-center justify-center gap-1 transition-colors"
                >
                  <Share2 size={13} />
                  <span>اشتراک‌گذاری</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowQr(true)}
                  className="h-9 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-[11px] font-black flex items-center justify-center gap-1 transition-transform active:scale-95"
                >
                  <QrCode size={13} />
                  <span>QR و راهنما</span>
                </button>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(inviteUrl);
                    notify('لینک وب امضای قرارداد کپی شد', 'success');
                  } catch {
                    notify(inviteUrl, 'info');
                  }
                }}
                className="w-full h-8 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 text-[10px] font-bold flex items-center justify-center gap-1.5"
              >
                <Copy size={12} />
                <span>کپی لینک مستقیم امضا در وب‌اپ</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 shrink-0">
            <DetailItem label="بودجه پروژه" value={amountNum.toLocaleString()} unit="تومان" />
            <DetailItem label="وضعیت" value={translateStatus(contract.status)} color="text-blue-600 dark:text-blue-400" />
            <DetailItem label="دسته‌بندی" value={categoryMeta.label} />
            <DetailItem label="پرداخت‌کننده کارمزد" value={getCommissionPayerLabel(contract.commission_payer)} />
            <DetailItem
              label="کارفرما"
              value={
                <span className="inline-flex items-center gap-1.5 flex-wrap">
                  <span>{buyerLabel}</span>
                  {Number(contract.buyer_rating_count || 0) > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-500">
                      <Star size={11} className="fill-amber-400 text-amber-400" />
                      {Number(contract.buyer_rating_avg || 0).toFixed(1)}
                    </span>
                  )}
                </span>
              }
            />
            <DetailItem
              label="مجری"
              value={
                <span className="inline-flex items-center gap-1.5 flex-wrap">
                  <span>{sellerLabel}</span>
                  {Number(contract.seller_rating_count || 0) > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-500">
                      <Star size={11} className="fill-amber-400 text-amber-400" />
                      {Number(contract.seller_rating_avg || 0).toFixed(1)}
                    </span>
                  )}
                </span>
              }
            />
            {breakdown.feePercent > 0 && (
              <>
                <DetailItem
                  label={`کارمزد پلتفرم (${breakdown.feePercent}٪)`}
                  value={Number(contract.fee_amount ?? breakdown.totalFee).toLocaleString()}
                  unit="تومان"
                  color="text-amber-600 dark:text-amber-300"
                />
                <DetailItem
                  label="خالص دریافتی مجری"
                  value={Number(contract.net_seller_amount ?? breakdown.netSellerAmount).toLocaleString()}
                  unit="تومان"
                  color="text-emerald-600 dark:text-emerald-400"
                />
              </>
            )}
            <DetailItem
              label="مهلت تحویل و بررسی"
              value={`${contract.deadline || '۷'} روز · ${contract.inspection_hours ?? 24} ساعت بررسی`}
            />
            <DetailItem
              label="ویرایش رایگان"
              value={
                contract.free_edits_left !== undefined && contract.free_edits_total !== undefined
                  ? `${contract.free_edits_left} از ${contract.free_edits_total} باقی‌مانده`
                  : `${contract.free_edits ?? contract.revisions ?? '۰'} نوبت`
              }
            />
          </div>

          {(canonicalStatus === 'active' || canonicalStatus === 'revisions_requested') && (contract.delivery_due_at || contract.deadline) && (() => {
            const deadlineDays = Math.max(1, Math.min(365, Number(contract.deadline || 7) || 7));
            const createdMs = toMillis(contract.createdAt || contract.created_at) || nowMs;
            const dueIso = contract.delivery_due_at || new Date(createdMs + deadlineDays * 86400000).toISOString();
            const dueMs = Date.parse(dueIso);
            if (Number.isNaN(dueMs)) return null;
            const diffMs = dueMs - nowMs;
            const isOverdue = diffMs <= 0;
            const totalMin = Math.max(0, Math.floor(Math.abs(diffMs) / 60000));
            const days = Math.floor(totalMin / 1440);
            const hours = Math.floor((totalMin % 1440) / 60);
            const mins = totalMin % 60;
            return (
              <div
                className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                  isOverdue
                    ? 'bg-rose-500/10 border-rose-500/30'
                    : diffMs <= 24 * 3600 * 1000
                    ? 'bg-amber-500/10 border-amber-500/30'
                    : 'bg-slate-50 dark:bg-[#18202e] border-slate-200/80 dark:border-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Clock size={18} className={isOverdue ? 'text-rose-500 shrink-0' : diffMs <= 24 * 3600 * 1000 ? 'text-amber-500 shrink-0' : 'text-blue-500 shrink-0'} />
                  <div>
                    <span className="text-[11px] font-black text-slate-900 dark:text-white block">
                      {isOverdue ? 'مهلت تحویل به پایان رسیده است' : 'مهلت سررسید تحویل پروژه'}
                    </span>
                    <span className="text-[10px] text-slate-600 dark:text-slate-300">
                      {isOverdue
                        ? 'هشدار سررسید ارسال شده است؛ در چت هماهنگ یا در صورت نیاز داوری ثبت کنید.'
                        : 'یادآوری خودکار ۲۴ ساعت پیش از سررسید برای طرفین ارسال می‌شود.'}
                    </span>
                  </div>
                </div>
                <span
                  className={`text-xs font-black tabular-nums shrink-0 ${
                    isOverdue ? 'text-rose-500' : diffMs <= 24 * 3600 * 1000 ? 'text-amber-600 dark:text-amber-300' : 'text-slate-800 dark:text-white'
                  }`}
                >
                  {isOverdue ? `${days > 0 ? `${days} روز و ` : ''}${hours} ساعت تاخیر` : `${days > 0 ? `${days} روز و ` : ''}${hours} ساعت و ${mins} دقیقه`}
                </span>
              </div>
            );
          })()}

          {canonicalStatus === 'work_submitted' && !hasMilestones && contract.auto_release_at && (
            <div className="p-4 bg-blue-500/10 border border-blue-500/30 rounded-2xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Timer size={18} className="text-blue-600 dark:text-blue-300 shrink-0" />
                <div>
                  <span className="text-[11px] font-black text-slate-900 dark:text-white block">بازه بازرسی هوشمند کارفرما</span>
                  <span className="text-[10px] text-slate-600 dark:text-slate-300">
                    در صورت عدم ثبت اعتراض یا اصلاح تا پایان شمارشگر، وجه خودکار آزاد می‌شود.
                  </span>
                </div>
              </div>
              <span className="text-sm font-black font-mono text-blue-600 dark:text-blue-300 tabular-nums shrink-0" dir="ltr">
                {formatCountdown(contract.auto_release_at)}
              </span>
            </div>
          )}

          {hasMilestones && contract.milestones && (
            <div className="p-4 bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl space-y-3 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.08)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Layers size={15} className="text-blue-500" />
                  مراحل پرداخت قرارداد ({contract.milestones.filter((m) => normalizeMilestoneStatus(m.status) === 'completed').length}/{contract.milestones.length})
                </span>
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">آزادسازی گام‌به‌گام</span>
              </div>
              <div className="space-y-2.5">
                {contract.milestones.map((ms, msIdx) => {
                  const msCanonical = normalizeMilestoneStatus(ms.status);
                  const { label: msStatusLabel, tone: msTone } = getMilestoneStatusMeta(ms.status);
                  const msOrder = ms.order ?? msIdx + 1;

                  return (
                    <div
                      key={ms.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.08] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-black text-slate-900 dark:text-white">
                              {msOrder}. {ms.title}
                            </span>
                            <span className={`px-2 py-0.5 rounded-md text-[9px] font-black ${msTone}`}>
                              {msStatusLabel}
                            </span>
                          </div>
                          <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums block">
                            {Number(ms.amount || 0).toLocaleString()} تومان
                          </span>
                        </div>
                        {msCanonical === 'work_submitted' && ms.auto_release_at && (
                          <span className="text-[11px] font-black font-mono text-amber-600 dark:text-amber-300 tabular-nums shrink-0" dir="ltr">
                            {formatCountdown(ms.auto_release_at)}
                          </span>
                        )}
                      </div>

                      {ms.delivery_note && (
                        <p className="text-[11px] text-slate-700 dark:text-slate-200 bg-white dark:bg-[#131924] p-2.5 rounded-lg border border-slate-200/60 dark:border-white/10">
                          📦 گزارش تحویل: {ms.delivery_note}
                        </p>
                      )}
                      {ms.delivery_attachment_url && (
                        <a
                          href={ms.delivery_attachment_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-black text-blue-600 dark:text-blue-300 hover:underline"
                        >
                          <ExternalLink size={12} />
                          مشاهده فایل پیوست مرحله
                        </a>
                      )}
                      {ms.revision_note && msCanonical !== 'completed' && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 p-2 rounded-lg">
                          🔁 اصلاحیه درخواستی: {ms.revision_note}
                        </p>
                      )}

                      {(canonicalStatus === 'active' || canonicalStatus === 'revisions_requested') && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {isSeller && msCanonical === 'active' && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => {
                                setNoteInput('');
                                setAttachmentUrl('');
                                setPendingModal({
                                  status: 'work_submitted',
                                  milestoneId: ms.id,
                                  milestoneAction: 'submit',
                                  title: `تحویل مرحله ${msOrder}: ${ms.title}`,
                                  placeholder: 'توضیحات تحویل این مرحله برای کارفرما...',
                                  submitLabel: 'ارسال تحویل مرحله',
                                });
                              }}
                              className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black active:scale-95 transition-all disabled:opacity-50"
                            >
                              تحویل مرحله
                            </button>
                          )}
                          {isBuyer && msCanonical === 'work_submitted' && (
                            <>
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => handleMilestoneDirectRelease(ms.id, ms.title, Number(ms.amount || 0))}
                                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black active:scale-95 transition-all disabled:opacity-50"
                              >
                                تایید و آزادسازی ({Number(ms.amount || 0).toLocaleString()} ت)
                              </button>
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => {
                                  setNoteInput('');
                                  setAttachmentUrl('');
                                  setPendingModal({
                                    status: 'active',
                                    milestoneId: ms.id,
                                    milestoneAction: 'revision',
                                    title: `درخواست اصلاح مرحله ${msOrder}`,
                                    placeholder: 'موارد نیازمند اصلاح در این مرحله را بنویسید...',
                                    submitLabel: 'ارسال درخواست اصلاح',
                                  });
                                }}
                                className="h-9 px-3.5 rounded-xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-white text-[11px] font-black active:scale-95 transition-all disabled:opacity-50"
                              >
                                درخواست اصلاح
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {canonicalStatus === 'awaiting_receipt_approval' && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/35 rounded-2xl flex items-start gap-2.5 text-right">
              <Clock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1">
                <p className="text-xs font-black text-slate-900 dark:text-white">فیش کارت‌به‌کارت در انتظار تایید مالک/پشتیبان است</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  فیش پرداخت شما ثبت شده است. بلافاصله پس از بررسی ساعت و مبلغ توسط مالک یا پشتیبان، مبلغ در حساب امانت قفل و معامله فعال می‌شود.
                </p>
              </div>
            </div>
          )}

          {insufficientForEscrow && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-3 text-right">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <p className="text-xs font-black text-slate-900 dark:text-white">موجودی کیف پول برای قفل امانی کافی نیست</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    مبلغ قابل پرداخت: {employerPayable.toLocaleString()} تومان · موجودی قابل برداشت: {availableBalance.toLocaleString()} تومان · کسری: {Math.max(0, employerPayable - availableBalance).toLocaleString()} تومان
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReceiptAmountInput(String(employerPayable));
                    setReceiptModalOpen(true);
                  }}
                  className="w-full h-10 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-95"
                >
                  <CreditCard size={15} />
                  پرداخت کارت‌به‌کارت و ارسال فیش
                </button>
                <button
                  type="button"
                  onClick={() => setView('wallet')}
                  className="w-full h-10 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-95"
                >
                  <Wallet size={15} />
                  افزایش موجودی کیف پول
                </button>
              </div>
            </div>
          )}

          {contract.description && (
            <div className="p-4 bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl text-xs text-slate-700 dark:text-slate-200 leading-relaxed shadow-[0_10px_28px_-6px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]">
              <span className="text-[10px] font-black text-blue-600 dark:text-white block mb-1">شرایط قرارداد:</span>
              {contract.description}
            </div>
          )}

          {(contract.delivery_note || contract.delivery_attachment_url) && (
            <div className="p-4 bg-purple-500/10 border border-purple-500/25 rounded-2xl text-xs space-y-2">
              <span className="text-[10px] font-black text-purple-600 dark:text-purple-300 block">گزارش و فایل تحویل کار:</span>
              {contract.delivery_note && <p className="text-slate-800 dark:text-slate-100 leading-relaxed">{contract.delivery_note}</p>}
              {contract.delivery_attachment_url && (
                <a
                  href={contract.delivery_attachment_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <ExternalLink size={13} />
                  مشاهده فایل تحویلی پیوست‌شده
                </a>
              )}
            </div>
          )}

          {contract.revision_note && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/25 rounded-2xl text-xs space-y-1">
              <span className="text-[10px] font-black text-amber-600 dark:text-amber-300 block">توضیحات اصلاحیه کارفرما:</span>
              <p className="text-slate-800 dark:text-slate-100 leading-relaxed">{contract.revision_note}</p>
            </div>
          )}

          {canonicalStatus === 'completed' && (
            <div className="p-4 bg-white dark:bg-[#131924] border border-amber-500/35 rounded-2xl space-y-3 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.08)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Star size={15} className="fill-amber-400 text-amber-400" />
                  امتیازدهی و بازخورد معامله
                </span>
                {Array.isArray(contract.reviews) && contract.reviews.length > 0 && (
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">
                    {contract.reviews.length} نظر ثبت‌شده
                  </span>
                )}
              </div>

              {Array.isArray(contract.reviews) && contract.reviews.length > 0 && (
                <div className="space-y-2">
                  {contract.reviews.map((rev) => (
                    <div key={rev.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/10 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black text-slate-800 dark:text-white">{rev.reviewer_name}</span>
                        <span className="text-[11px] font-black text-amber-500 flex items-center gap-0.5">
                          <Star size={12} className="fill-amber-400 text-amber-400" />
                          {rev.score} از ۵
                        </span>
                      </div>
                      {rev.comment && <p className="text-[11px] text-slate-600 dark:text-slate-300">{rev.comment}</p>}
                    </div>
                  ))}
                </div>
              )}

              {(isBuyer || isSeller) && !(contract.reviews || []).some((r) => String(r.reviewer_id) === uid) && (
                <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-2.5">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                    امتیاز شما به {isBuyer ? 'مجری' : 'کارفرما'}:
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setReviewScore(s)}
                        className="p-1.5 rounded-lg hover:bg-amber-500/10 transition-colors"
                      >
                        <Star
                          size={22}
                          className={s <= reviewScore ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'}
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="نظر کوتاه درباره کیفیت انجام کار یا خوش‌قولی طرف مقابل (اختیاری)..."
                    className="w-full p-3 rounded-xl bg-[#f8fafc] dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08] font-sans text-[14px] font-medium text-slate-900 dark:text-white outline-none focus:border-blue-500 resize-none leading-relaxed"
                  />
                  <button
                    type="button"
                    disabled={submittingReview}
                    onClick={handleReviewSubmit}
                    className="w-full h-10 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-black active:scale-95 transition-all disabled:opacity-50"
                  >
                    {submittingReview ? 'در حال ثبت...' : 'ثبت امتیاز و نظر'}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="pt-1 space-y-2.5 shrink-0">
            <button
              onClick={scanQr}
              className="w-full h-13 bg-slate-900 dark:bg-white text-white dark:text-black border-0 rounded-2xl font-black flex items-center justify-center gap-3 transition-all active:scale-95 shadow-none"
            >
              <Camera size={18} />
              امضای حضوری (اسکن QR)
            </button>
            {isBuyer && canonicalStatus === 'awaiting_payment' && !insufficientForEscrow && (
              <button
                type="button"
                onClick={() => {
                  setReceiptAmountInput(String(employerPayable));
                  setReceiptModalOpen(true);
                }}
                className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-xs flex items-center justify-center gap-2.5 transition-all active:scale-95"
              >
                <CreditCard size={17} />
                پرداخت کارت‌به‌کارت و ارسال فیش معامله
              </button>
            )}
            {actions.map((act, idx) => (
              <button
                key={idx}
                disabled={actionBusy}
                onClick={() => handleActionClick(act)}
                className={`w-full h-13 rounded-2xl font-black flex items-center justify-center gap-3 transition-all active:scale-95 disabled:opacity-50 shadow-none ${
                  act.variant === 'primary'
                    ? 'bg-[#3390EC] hover:bg-[#2A82DB] text-white border-0'
                    : act.variant === 'danger'
                    ? 'bg-rose-500/15 text-rose-500 border border-rose-500/35'
                    : 'bg-white dark:bg-[#202126] text-slate-800 dark:text-white border border-slate-200/80 dark:border-transparent'
                }`}
              >
                {act.label}
              </button>
            ))}
          </div>

          {Array.isArray(contract.timeline) && contract.timeline.length > 0 && (
            <div className="p-4 bg-white dark:bg-[#202126] border border-slate-200/80 dark:border-transparent rounded-2xl space-y-3 shadow-none">
              <span className="text-[10px] font-black text-slate-500 dark:text-slate-300 block">تاریخچه مراحل قرارداد</span>
              <div className="space-y-2.5">
                {[...contract.timeline].reverse().map((ev, i) => (
                  <div key={ev.id || i} className="flex items-start gap-2.5 text-right border-r-2 border-blue-500/40 pr-2.5">
                    <div className="flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black text-slate-900 dark:text-white">
                          {ev.status ? translateStatus(ev.status) : 'رویداد قرارداد'}
                          {ev.actor_name ? ` · ${ev.actor_name}` : ''}
                        </span>
                        <span className="text-[9px] text-slate-400 tabular-nums">{formatDateTimeFa(ev.timestamp)}</span>
                      </div>
                      {ev.note && <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{ev.note}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Telegram-Style Contract Chat Column */}
        <div className={`lg:col-span-7 h-[70vh] lg:h-[78vh] ${activeTab === 'chat' ? 'block' : 'hidden lg:block'}`}>
          <TelegramChatRoom
            mode="contract"
            chatId={contract.contract_id}
            counterpartyId={counterpartyId}
            canViewPhone={true}
            isMutualContact={Boolean((contract as any).is_mutual_contact)}
            title={contract.title}
            subtitle={`${translateStatus(contract.status)} · ${amountNum.toLocaleString()} تومان`}
            avatarChar={contract.title?.[0] || 'C'}
            isOnline={canonicalStatus === 'active' || canonicalStatus === 'work_submitted' || canonicalStatus === 'revisions_requested'}
            contract={contract}
            contracts={contracts}
            user={user}
            onOpenDealById={(cid: string) => {
              const found = (contracts || []).find((c: Contract) => c.contract_id === cid);
              if (found) {
                setContract(found);
                localStorage.setItem('selected_contract', JSON.stringify(found));
              }
            }}
            onDealUpdated={handleTransitionSync}
            notify={notify}
            fullHeightClass="h-full"
          />
        </div>
      </div>

      {(isDisputedStatus(contract.status) || Boolean(contract.resolution) || Boolean(contract.appeal) || (contract.timeline || []).some((t) => t.type === 'verdict' || isDisputedStatus(t.status))) && (
        <div className="p-4 bg-white dark:bg-[#131924] border border-rose-400/50 rounded-2xl flex items-center justify-between gap-4 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white ${isDisputedStatus(contract.status) ? 'bg-rose-500' : 'bg-amber-500'}`}>
              <Gavel size={20} />
            </div>
            <div>
              <p className="text-xs font-black text-slate-900 dark:text-white">
                {isDisputedStatus(contract.status)
                  ? 'اختلاف ثبت شده است'
                  : contract.appeal?.status === 'pending'
                  ? 'درخواست تجدیدنظر در حال بررسی است'
                  : 'پرونده داوری و رأی نهایی'}
              </p>
              <p className="text-[10px] text-rose-600 dark:text-rose-300">
                {isDisputedStatus(contract.status)
                  ? contract.dispute_reason || 'در حال بررسی توسط داور میانجی'
                  : 'مشاهده جزئیات رأی داور یا ثبت درخواست تجدیدنظر'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setView('dispute')}
            className="px-5 py-2.5 bg-rose-600 text-white border border-white/15 rounded-xl text-[11px] font-black active:scale-95 transition-all shrink-0"
          >
            {isDisputedStatus(contract.status) ? 'مرکز حل اختلاف' : 'پرونده داوری / تجدیدنظر'}
          </button>
        </div>
      )}

      {/* Delivery / Revision / Dispute Modal */}
      <AnimatePresence>
        {pendingModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-md z-[300] flex items-center justify-center p-6">
            <div className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-3xl p-6 space-y-4 relative shadow-2xl">
              <button
                onClick={() => setPendingModal(null)}
                className="absolute top-5 left-5 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white"
              >
                <X size={18} />
              </button>
              <h3 className="text-base font-black text-slate-900 dark:text-white text-right pt-1">{pendingModal.title}</h3>
              <textarea
                rows={4}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={pendingModal.placeholder}
                className="w-full p-3.5 rounded-2xl bg-[#f8fafc] dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08] font-sans text-[14px] font-medium text-slate-900 dark:text-white outline-none focus:border-blue-500 resize-none leading-relaxed"
              />
              {pendingModal.status === 'work_submitted' && (
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08]">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                    {attachmentUrl ? 'فایل خروجی پیوست شد' : uploadingAttachment ? 'در حال آپلود...' : 'پیوست فایل تحویل (اختیاری)'}
                  </span>
                  <label className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[10px] font-black cursor-pointer shrink-0">
                    انتخاب فایل
                    <input type="file" className="hidden" onChange={handleAttachmentSelect} disabled={uploadingAttachment} />
                  </label>
                </div>
              )}
              <button
                onClick={submitPendingModal}
                disabled={actionBusy || uploadingAttachment}
                className={`w-full h-12 rounded-xl font-black text-xs text-white transition-all active:scale-95 disabled:opacity-50 ${
                  isDisputedStatus(pendingModal.status) ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {actionBusy ? 'در حال ثبت...' : pendingModal.submitLabel}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR Code Modal */}
      <AnimatePresence>
        {showQr && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowQr(false)}
            className="fixed inset-0 bg-black/90 backdrop-blur-md z-[200] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm card-obsidian rounded-3xl p-6 text-center space-y-4 relative"
            >
              <button onClick={() => setShowQr(false)} className="absolute top-4 left-4 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white">
                <X size={18} />
              </button>
              <div className="pt-4">
                <div className="p-4 bg-white rounded-3xl inline-block shadow-lg border border-slate-100">
                  <QRCodeSVG value={inviteUrl} size={188} />
                </div>
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-black text-slate-900 dark:text-white">کد QR و شناسه امضای قرارداد</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-300 leading-relaxed">
                  نفر دوم می‌تواند این QR را با دوربین یا اسکنر میانجی اسکن کند، یا پیش از پیوستن، با وارد کردن کد معامله زیر جزئیات قرارداد را ببیند و امضا نماید.
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2">
                <div className="text-right">
                  <span className="text-[9px] font-bold text-amber-700 dark:text-amber-300 block">کد معامله</span>
                  <span className="text-xs font-mono font-black text-slate-900 dark:text-white select-all" dir="ltr">
                    {contract.contract_id}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(String(contract.contract_id));
                      notify('کد معامله کپی شد', 'success');
                    } catch {}
                  }}
                  className="h-8 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-black flex items-center gap-1"
                >
                  <Copy size={12} />
                  <span>کپی کد</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(inviteUrl);
                      notify('لینک مستقیم وب کپی شد', 'success');
                    } catch {}
                  }}
                  className="h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Copy size={13} />
                  <span>کپی لینک وب</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(botLink);
                      notify('لینک مستقیم ربات تلگرام کپی شد', 'success');
                    } catch {}
                  }}
                  className="h-10 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Send size={13} />
                  <span>کپی لینک ربات</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(pendingActionConfirm)}
        title={pendingActionConfirm?.title || 'تایید عملیات'}
        description={pendingActionConfirm?.description}
        previewText={pendingActionConfirm?.previewText}
        confirmLabel={pendingActionConfirm?.confirmLabel || 'تایید و ادامه'}
        cancelLabel="انصراف"
        tone={pendingActionConfirm?.tone || 'primary'}
        busy={actionBusy}
        onCancel={() => {
          if (!actionBusy) setPendingActionConfirm(null);
        }}
        onConfirm={async () => {
          if (!pendingActionConfirm) return;
          setActionBusy(true);
          try {
            await pendingActionConfirm.run();
            setPendingActionConfirm(null);
          } catch (e: any) {
            notify(e?.message || 'خطا در به‌روزرسانی وضعیت قرارداد', 'error');
          } finally {
            setActionBusy(false);
          }
        }}
      />

      <HoldToSignModal
        open={Boolean(pendingSignAction)}
        title={pendingSignAction?.title || 'تایید و امضای قرارداد'}
        contractTitle={contract.title}
        contractId={contract.contract_id}
        amount={amountNum}
        roleLabel={isBuyer ? 'خریدار / کارفرما' : isSeller ? 'فروشنده / مجری' : undefined}
        deadlineText={contract.deadline ? `${contract.deadline} روز` : undefined}
        actionLabel={pendingSignAction?.actionLabel || 'امضای دیجیتال قرارداد'}
        busy={actionBusy}
        onCancel={() => {
          if (!actionBusy) setPendingSignAction(null);
        }}
        onConfirmSign={async () => {
          if (!pendingSignAction) return;
          setActionBusy(true);
          try {
            await pendingSignAction.run();
            setPendingSignAction(null);
          } catch (e: any) {
            notify(e?.message || 'خطا در ثبت امضای قرارداد', 'error');
          } finally {
            setActionBusy(false);
          }
        }}
      />

      <PrintableDocumentModal
        open={showPrintModal}
        mode="contract"
        contract={contract}
        currentUser={user}
        onClose={() => setShowPrintModal(false)}
      />

      <AnimatePresence>
        {receiptModalOpen && (
          <div className="fixed inset-0 z-[260] flex items-end sm:items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.1] p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">پرداخت کارت‌به‌کارت معامله</h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                    مبلغ واریزی را وارد کنید و رسید تصویری یا متنی را ارسال نمایید.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptModalOpen(false)}
                  className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-200"
                >
                  <X size={18} />
                </button>
              </div>

              {platformLimits?.deposit_card_number ? (
                <div className="p-3.5 rounded-2xl bg-blue-600/10 border border-blue-500/25 space-y-2 text-right">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-blue-600 dark:text-blue-300">حساب مقصد واریز</span>
                    {(platformLimits.deposit_bank_name || detectIranianBankName(platformLimits.deposit_card_number)) && (
                      <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                        {platformLimits.deposit_bank_name || detectIranianBankName(platformLimits.deposit_card_number)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-white/80 dark:bg-[#0e1420] rounded-xl px-3 py-2 border border-slate-200/80 dark:border-white/[0.08]">
                    <span dir="ltr" className="font-sans text-sm font-black tracking-wider text-slate-900 dark:text-white tabular-nums">
                      {formatIranianCard(platformLimits.deposit_card_number)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(String(platformLimits.deposit_card_number).replace(/[^0-9]/g, ''));
                        notify('شماره کارت مقصد کپی شد', 'success');
                      }}
                      className="h-7 px-2.5 rounded-lg bg-blue-600 text-white text-[10px] font-black flex items-center gap-1 shrink-0"
                    >
                      <Copy size={11} /> کپی
                    </button>
                  </div>
                  {platformLimits.deposit_card_holder && (
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      به نام: <span className="font-black">{platformLimits.deposit_card_holder}</span>
                    </p>
                  )}
                  {platformLimits.deposit_note && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-300 leading-relaxed">{platformLimits.deposit_note}</p>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  شماره کارت مقصد هنوز ثبت نشده است؛ پیش از واریز با پشتیبانی هماهنگ کنید.
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-500 dark:text-slate-300 block">مبلغ واریزی (تومان)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="مثلاً: 500000"
                  value={receiptAmountInput}
                  onChange={(e) => setReceiptAmountInput(normalizeDigits(e.target.value).replace(/[^0-9]/g, ''))}
                  className="input-refined !h-11 text-center font-sans tabular-nums text-[13px]"
                />
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setDealReceiptMode('image')}
                    className={`h-9 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
                      dealReceiptMode === 'image'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <ImageIcon size={13} />
                    رسید تصویری
                  </button>
                  <button
                    type="button"
                    onClick={() => setDealReceiptMode('text')}
                    className={`h-9 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
                      dealReceiptMode === 'text'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <FileText size={13} />
                    رسید متنی
                  </button>
                </div>

                {dealReceiptMode === 'text' && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300 block px-1">
                      متن رسید یا پیامک بانکی واریز:
                    </span>
                    <textarea
                      rows={3}
                      value={receiptNote}
                      onChange={(e) => setReceiptNote(e.target.value)}
                      placeholder="متن پیامک بانکی یا توضیحات رسید واریز را اینجا بنویسید..."
                      className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08] font-sans text-[13px] font-medium text-slate-900 dark:text-white outline-none focus:border-blue-500 resize-none leading-relaxed"
                    />
                  </div>
                )}

                {dealReceiptMode === 'image' && (
                  <>
                    <input
                      ref={receiptFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setUploadingReceiptSlip(true);
                        try {
                          const url = await uploadMediaFile(file, file.name || 'deal-receipt.webp');
                          setReceiptSlipUrl(url);
                          notify('تصویر فیش با موفقیت بارگذاری شد', 'success');
                        } catch (err: any) {
                          notify(err?.message || 'خطا در آپلود تصویر فیش', 'error');
                        } finally {
                          setUploadingReceiptSlip(false);
                        }
                      }}
                    />
                    {receiptSlipUrl ? (
                      <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
                        <img src={receiptSlipUrl} alt="تصویر فیش" className="w-14 h-10 rounded-xl object-cover shrink-0" />
                        <span className="text-[11px] font-bold text-emerald-500 flex-1">
                          {uploadingReceiptSlip ? 'در حال تغییر فیش...' : 'تصویر فیش پیوست شد'}
                        </span>
                        <button
                          type="button"
                          disabled={uploadingReceiptSlip}
                          onClick={() => receiptFileInputRef.current?.click()}
                          className="h-8 px-2.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-black shrink-0 disabled:opacity-50"
                        >
                          تغییر فیش
                        </button>
                        <button
                          type="button"
                          disabled={uploadingReceiptSlip}
                          onClick={() => setReceiptSlipUrl('')}
                          className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0 disabled:opacity-50"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={uploadingReceiptSlip}
                        onClick={() => receiptFileInputRef.current?.click()}
                        className="w-full h-14 rounded-2xl border border-dashed border-blue-400/50 dark:border-blue-400/35 bg-blue-500/5 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 hover:border-blue-500 transition-colors"
                      >
                        <ImageIcon size={16} className="text-blue-500" />
                        {uploadingReceiptSlip ? 'در حال فشرده‌سازی و آپلود...' : 'انتخاب و ارسال تصویر فیش واریزی'}
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-300 block">شماره کارت مبدأ (اختیاری — برای تطبیق سریع‌تر فیش)</label>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="۱۶ رقم یا ۴ رقم آخر کارت مبدأ (اختیاری)"
                  value={receiptSourceCard}
                  onChange={(e) => setReceiptSourceCard(formatCardInputLive(e.target.value).slice(0, 19))}
                  className="input-refined !h-10 text-center font-sans tabular-nums text-[13px]"
                />
              </div>

              <button
                type="button"
                disabled={submittingReceipt || uploadingReceiptSlip || (receiptNote.trim().length < 3 && !receiptSlipUrl)}
                onClick={async () => {
                  const amt = Math.floor(Number(receiptAmountInput || employerPayable));
                  if (!Number.isFinite(amt) || amt < 10000) {
                    notify('مبلغ واریزی باید حداقل ۱۰,۰۰۰ تومان باشد', 'error');
                    return;
                  }
                  if (receiptNote.trim().length < 3 && !receiptSlipUrl) {
                    notify('لطفاً تصویر فیش یا متن رسید را وارد کنید', 'error');
                    return;
                  }
                  setSubmittingReceipt(true);
                  try {
                    const res = await apiFetch<{ success: boolean; receipt?: any; deal?: Contract }>(
                      `/api/deals/${encodeURIComponent(contract.contract_id)}/receipt`,
                      {
                        method: 'POST',
                        body: JSON.stringify({
                          amount: amt,
                          source_card: receiptSourceCard.trim() ? normalizeDigits(receiptSourceCard).replace(/[^0-9]/g, '') : undefined,
                          receipt_text: receiptNote.trim() || undefined,
                          slip_image_url: receiptSlipUrl || undefined,
                        }),
                      }
                    );
                    if (res.success && res.deal) {
                      setContract(res.deal);
                      localStorage.setItem('selected_contract', JSON.stringify(res.deal));
                      onDealUpdated?.(res.deal);
                      setReceiptModalOpen(false);
                      setDealReceiptMode('image');
                      setReceiptSourceCard('');
                      setReceiptNote('');
                      setReceiptSlipUrl('');
                      notify('فیش پرداخت معامله ثبت و برای تایید ارسال شد', 'success');
                    }
                  } catch (err: any) {
                    notify(err?.message || 'خطا در ثبت فیش پرداخت معامله', 'error');
                  } finally {
                    setSubmittingReceipt(false);
                  }
                }}
                className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black active:scale-95 transition-all disabled:opacity-50"
              >
                {submittingReceipt ? 'در حال ثبت فیش...' : 'ثبت فیش و ارسال برای تایید'}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// --- Helpers & Small Components ---

function Sidebar({ isOpen, onClose, user, setView, onLogout, onOpenModal, onOpenQuickCall, onOpenTutorial }: any) {
  const menuItems: { icon: React.ReactNode; label: string; action: () => void; badge?: string; disabled?: boolean }[] = [
    ...(isStaffRole(user?.role)
      ? [{
          icon: <Shield />,
          label: user?.role === 'support' ? 'پنل پشتیبان' : 'پنل مدیریت و پشتیبانی',
          action: () => setView('admin'),
        }]
      : []),
    { icon: <User />, label: 'پروفایل کاربری', action: () => setView('profile') },
    { icon: <CreditCard />, label: 'تراکنش‌های مالی', action: () => setView('wallet') },
    { icon: <Sparkles />, label: 'بازارچه میانجی', action: () => setView('marketplace') },
    { icon: <Phone />, label: 'تماس صوتی و تصویری', action: () => onOpenQuickCall?.() },
    { icon: <BookOpen />, label: 'آموزش میانجی و امضا', badge: 'راهنما', action: () => onOpenTutorial?.() },
    { icon: <Users />, label: 'معرفی به دوستان', action: () => onOpenModal('invite') },
    { icon: <ShieldCheck />, label: 'قوانین و راهنما', badge: 'تور و FAQ', action: () => onOpenModal('rules') },
    { icon: <HelpCircle />, label: 'پشتیبانی آنلاین', action: () => setView('support') },
    { icon: <Settings />, label: 'تنظیمات پنل', action: () => onOpenModal('settings') },
    { icon: <Info />, label: 'درباره میانجی', action: () => onOpenModal('about') }
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[1000]"
          />
          <motion.div
            initial={{ x: '100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.6 }}
            transition={{ type: 'spring', damping: 26, stiffness: 230 }}
            className="fixed top-3 right-3 bottom-3 w-[80%] max-w-xs bg-white dark:bg-[#202126] border border-slate-200/70 dark:border-transparent rounded-3xl z-[1001] p-4 flex flex-col shadow-[0_10px_30px_rgba(15,23,42,0.14)] dark:shadow-[0_14px_40px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between mb-4 px-1">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full overflow-hidden bg-[#17212B] shrink-0">
                  <img
                    src="/pwa-192x192.png"
                    alt="میانجی"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="font-black text-sm text-slate-900 dark:text-white transition-colors">منوی میانجی</span>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2C32] flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-90 transition-all shadow-none"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto scrollbar-hide px-0.5 py-0.5">
              {menuItems.map((item, idx) => (
                <button
                  key={idx}
                  disabled={item.disabled}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`w-full flex items-center gap-3 p-2.5 rounded-2xl transition-all group relative shadow-none ${
                    item.disabled
                      ? 'opacity-30 grayscale cursor-not-allowed'
                      : 'bg-slate-50 dark:bg-[#292B31] hover:bg-slate-100 dark:hover:bg-[#32343B] text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white active:scale-[0.98]'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl bg-white dark:bg-[#202126] flex items-center justify-center text-[#3390EC] dark:text-[#4FA8F8] transition-colors shrink-0 ${
                      !item.disabled && 'group-hover:bg-[#3390EC] group-hover:text-white'
                    }`}
                  >
                    {React.cloneElement(item.icon as any, { size: 15 })}
                  </div>
                  <div className="flex-1 text-right min-w-0">
                    <span className="text-[11px] font-bold block leading-snug">{item.label}</span>
                    {item.badge && <span className="text-[10px] font-black text-[#3390EC] dark:text-[#4FA8F8] tracking-tight mt-0.5 block">{item.badge}</span>}
                  </div>
                </button>
              ))}
            </div>

            <div className="pt-4 mt-2 border-t border-slate-200/70 dark:border-white/[0.06] space-y-3">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#292B31] flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#3390EC] flex items-center justify-center text-white font-black text-sm overflow-hidden shrink-0">
                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={user.full_name || 'آواتار'} className="w-full h-full object-cover" />
                  ) : (
                    user?.full_name?.[0] || 'U'
                  )}
                </div>
                <div className="flex-1 overflow-hidden">
                  <p className="text-xs font-black text-slate-900 dark:text-white truncate transition-colors">{user?.full_name || 'کاربر مهمان'}</p>
                  <p className="text-[9px] text-slate-500 dark:text-[#8E9297] font-mono" dir="ltr">
                    {user?.phone_number}
                  </p>
                </div>
              </div>
              <PWAInstallButton variant="sidebar" />
              <button
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="w-full h-11 rounded-xl bg-rose-500/12 text-rose-500 font-bold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all shadow-none"
              >
                <LogOut size={16} /> خروج از حساب
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function NavBtn({ active, onClick, icon, label, tourId }: any) {
  return (
    <button
      data-tour-id={tourId}
      onClick={onClick}
      className={`shadow-none flex flex-col items-center justify-center gap-1 px-3.5 py-1.5 rounded-full transition-all ${
        active
          ? 'bg-[#E8F3FE] dark:bg-[#2E3138] text-[#3390EC] dark:text-[#4FA8F8]'
          : 'bg-transparent text-slate-500 dark:text-[#8E9297] hover:text-slate-800 dark:hover:text-slate-200'
      }`}
    >
      <div className="transition-transform duration-200">{icon}</div>
      <span className="text-[10px] font-black leading-none">{label}</span>
    </button>
  );
}

const DEAL_CARD_THEME: Record<
  CanonicalDealStatus,
  {
    surface: string;
    stripe: string;
    iconBox: string;
    badge: string;
    titleHover: string;
    icon: React.ReactNode;
  }
> = {
  active: {
    surface:
      'bg-white/75 dark:bg-[#1E2531]/70 backdrop-blur-xl border border-[#C7DAEF] dark:border-[#3390EC]/45 hover:border-[#3390EC]/65 dark:hover:border-[#3390EC]/75 hover:bg-white/90 dark:hover:bg-[#232C3B]/80',
    stripe: 'bg-[#3390EC]',
    iconBox: 'bg-[#3390EC]/15 dark:bg-[#1C324A]/85 text-[#247AD1] dark:text-[#5CB0FF]',
    badge: 'bg-[#3390EC]/15 dark:bg-[#1C324A]/85 text-[#1D6FC4] dark:text-[#6EBEFF]',
    titleHover: 'group-hover:text-[#3390EC] dark:group-hover:text-[#5CB0FF]',
    icon: <Lock size={17} />,
  },
  in_dispute: {
    surface:
      'bg-[#FFF5F6]/78 dark:bg-[#2A1C21]/72 backdrop-blur-xl border border-rose-200/90 dark:border-rose-500/50 hover:border-rose-400 dark:hover:border-rose-400/80 hover:bg-rose-50/85 dark:hover:bg-[#312026]/82',
    stripe: 'bg-rose-500',
    iconBox: 'bg-rose-500/15 dark:bg-rose-500/25 text-rose-600 dark:text-rose-300',
    badge: 'bg-rose-500/15 dark:bg-rose-500/25 text-rose-700 dark:text-rose-300',
    titleHover: 'group-hover:text-rose-600 dark:group-hover:text-rose-300',
    icon: <Gavel size={17} />,
  },
  completed: {
    surface:
      'bg-white/75 dark:bg-[#1B2622]/72 backdrop-blur-xl border border-emerald-200/90 dark:border-emerald-500/42 hover:border-emerald-400 dark:hover:border-emerald-400/70 hover:bg-emerald-50/60 dark:hover:bg-[#1F2E28]/82',
    stripe: 'bg-emerald-500',
    iconBox: 'bg-emerald-500/15 dark:bg-emerald-500/22 text-emerald-600 dark:text-emerald-300',
    badge: 'bg-emerald-500/15 dark:bg-emerald-500/22 text-emerald-700 dark:text-emerald-300',
    titleHover: 'group-hover:text-emerald-600 dark:group-hover:text-emerald-300',
    icon: <CheckCircle2 size={17} />,
  },
  work_submitted: {
    surface:
      'bg-white/75 dark:bg-[#21202E]/72 backdrop-blur-xl border border-indigo-200/90 dark:border-indigo-400/45 hover:border-indigo-400 dark:hover:border-indigo-400/75 hover:bg-indigo-50/60 dark:hover:bg-[#272638]/82',
    stripe: 'bg-indigo-500 dark:bg-indigo-400',
    iconBox: 'bg-indigo-500/15 dark:bg-indigo-500/25 text-indigo-600 dark:text-indigo-300',
    badge: 'bg-indigo-500/15 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300',
    titleHover: 'group-hover:text-indigo-600 dark:group-hover:text-indigo-300',
    icon: <Sparkles size={17} />,
  },
  revisions_requested: {
    surface:
      'bg-white/75 dark:bg-[#29211B]/72 backdrop-blur-xl border border-orange-200/90 dark:border-orange-500/45 hover:border-orange-400 dark:hover:border-orange-400/75 hover:bg-orange-50/60 dark:hover:bg-[#31271F]/82',
    stripe: 'bg-orange-500',
    iconBox: 'bg-orange-500/15 dark:bg-orange-500/25 text-orange-600 dark:text-orange-300',
    badge: 'bg-orange-500/15 dark:bg-orange-500/25 text-orange-700 dark:text-orange-300',
    titleHover: 'group-hover:text-orange-600 dark:group-hover:text-orange-300',
    icon: <AlertTriangle size={17} />,
  },
  awaiting_payment: {
    surface:
      'bg-white/75 dark:bg-[#272219]/72 backdrop-blur-xl border border-amber-200/90 dark:border-amber-500/45 hover:border-amber-400 dark:hover:border-amber-400/75 hover:bg-amber-50/60 dark:hover:bg-[#2F291E]/82',
    stripe: 'bg-amber-500',
    iconBox: 'bg-amber-500/15 dark:bg-amber-500/22 text-amber-600 dark:text-amber-300',
    badge: 'bg-amber-500/15 dark:bg-amber-500/22 text-amber-700 dark:text-amber-300',
    titleHover: 'group-hover:text-amber-600 dark:group-hover:text-amber-300',
    icon: <CreditCard size={17} />,
  },
  awaiting_receipt_approval: {
    surface:
      'bg-white/75 dark:bg-[#272219]/72 backdrop-blur-xl border border-amber-200/90 dark:border-amber-500/45 hover:border-amber-400 dark:hover:border-amber-400/75 hover:bg-amber-50/60 dark:hover:bg-[#2F291E]/82',
    stripe: 'bg-amber-500',
    iconBox: 'bg-amber-500/15 dark:bg-amber-500/22 text-amber-600 dark:text-amber-300',
    badge: 'bg-amber-500/15 dark:bg-amber-500/22 text-amber-700 dark:text-amber-300',
    titleHover: 'group-hover:text-amber-600 dark:group-hover:text-amber-300',
    icon: <Clock size={17} />,
  },
  pending_party_b: {
    surface:
      'bg-white/75 dark:bg-[#1B242D]/72 backdrop-blur-xl border border-sky-200/90 dark:border-sky-400/40 hover:border-sky-400 dark:hover:border-sky-400/70 hover:bg-sky-50/60 dark:hover:bg-[#202C37]/82',
    stripe: 'bg-sky-500 dark:bg-sky-400',
    iconBox: 'bg-sky-500/15 dark:bg-sky-500/22 text-sky-600 dark:text-sky-300',
    badge: 'bg-sky-500/15 dark:bg-sky-500/22 text-sky-700 dark:text-sky-300',
    titleHover: 'group-hover:text-sky-600 dark:group-hover:text-sky-300',
    icon: <Clock size={17} />,
  },
  cancelled: {
    surface:
      'bg-[#F7F8FA]/75 dark:bg-[#1B1C20]/70 backdrop-blur-xl border border-[#DCE1E8] dark:border-zinc-700/75 hover:border-zinc-400 dark:hover:border-zinc-600 hover:bg-[#EFF2F6]/85 dark:hover:bg-[#22242A]/80',
    stripe: 'bg-zinc-400 dark:bg-zinc-500',
    iconBox: 'bg-zinc-200/80 dark:bg-zinc-800/85 text-zinc-500 dark:text-zinc-400',
    badge: 'bg-zinc-200/80 dark:bg-zinc-800/85 text-zinc-600 dark:text-zinc-300',
    titleHover: 'group-hover:text-zinc-700 dark:group-hover:text-zinc-200',
    icon: <X size={17} />,
  },
  draft: {
    surface:
      'bg-white/72 dark:bg-[#1F2128]/70 backdrop-blur-xl border border-[#D4DCE6] dark:border-[#383D4A] hover:border-slate-400 dark:hover:border-slate-500/70 hover:bg-white/88 dark:hover:bg-[#262831]/80',
    stripe: 'bg-slate-400 dark:bg-slate-500',
    iconBox: 'bg-slate-100/90 dark:bg-[#2A2C35]/85 text-slate-600 dark:text-slate-300',
    badge: 'bg-slate-100/90 dark:bg-[#2A2C35]/85 text-slate-600 dark:text-slate-300',
    titleHover: 'group-hover:text-[#3390EC] dark:group-hover:text-[#5CB0FF]',
    icon: <FileText size={17} />,
  },
};

function DealCard({ contract, onClick }: { contract: Contract; onClick: () => void }) {
  const canonical = normalizeDealStatus(contract.status);
  const theme = DEAL_CARD_THEME[canonical] || DEAL_CARD_THEME.draft;

  return (
    <button
      onClick={onClick}
      className={`w-full p-3.5 md:p-4 rounded-2xl text-right flex items-center justify-between gap-3 group transition-all duration-150 active:scale-[0.98] shadow-none ${theme.surface}`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span aria-hidden="true" className={`w-1 self-stretch min-h-[2.5rem] rounded-full shrink-0 ${theme.stripe}`} />
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${theme.iconBox}`}>
          {theme.icon}
        </div>
        <div className="space-y-1 text-right min-w-0 flex-1">
          <h3 className={`text-sm font-black text-slate-900 dark:text-white transition-colors leading-snug ${theme.titleHover}`}>
            {contract.title}
          </h3>
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300/80 tabular-nums block whitespace-nowrap">
            {Number(contract.amount || 0).toLocaleString()} تومان
          </span>
        </div>
      </div>
      <StatusLabel status={contract.status} small badgeClass={theme.badge} />
    </button>
  );
}

function DetailItem({ label, value, unit, color }: any) {
  const valStr = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const compactClass = valStr.length > 13 ? 'text-xs' : 'text-sm';
  return (
    <div className="p-4 card-obsidian">
      <span className="text-[10px] font-black text-slate-500 dark:text-slate-300 block mb-1 whitespace-nowrap">{label}</span>
      <div className={`${compactClass} font-black text-slate-900 dark:text-white ${unit ? 'flex items-baseline gap-1 flex-nowrap whitespace-nowrap tabular-nums' : 'leading-snug'} ${color || ''}`}>
        <span>{value}</span>
        {unit && <span className="text-[10px] text-slate-500 dark:text-slate-300 whitespace-nowrap shrink-0">{unit}</span>}
      </div>
    </div>
  );
}

function StatusLabel({ status, small, badgeClass }: { status: string; small?: boolean; badgeClass?: string }) {
  const meta = getDealStatusMeta(status);
  return (
    <span className={`px-3 py-1 rounded-full ${small ? 'text-[10px]' : 'text-[11px]'} font-black uppercase tracking-wider shrink-0 ${badgeClass || meta.badgeClass}`}>
      {meta.shortLabel}
    </span>
  );
}

function StatusIcon({ status }: { status: string }) {
  const canonical = normalizeDealStatus(status);
  if (canonical === 'completed')
    return (
      <div className="w-16 h-16 bg-emerald-500/10 text-emerald-500 rounded-full flex items-center justify-center border border-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.1)]">
        <Check size={32} strokeWidth={3} />
      </div>
    );
  if (['active', 'work_submitted', 'revisions_requested'].includes(canonical))
    return (
      <div className="w-16 h-16 bg-blue-600 text-white rounded-full flex items-center justify-center shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]">
        <Lock size={32} strokeWidth={3} />
      </div>
    );
  if (canonical === 'in_dispute')
    return (
      <div className="w-16 h-16 bg-rose-500/10 text-rose-500 rounded-full flex items-center justify-center border border-rose-500/20">
        <Gavel size={32} strokeWidth={3} />
      </div>
    );
  return (
    <div className="w-16 h-16 bg-slate-100 dark:bg-[#18202e] text-slate-500 dark:text-slate-200 rounded-full flex items-center justify-center border border-slate-200 dark:border-white/[0.08]">
      <Clock size={32} strokeWidth={3} />
    </div>
  );
}

function getProgress(status: string) {
  return getDealStatusMeta(status).progressPercent;
}

function translateStatus(status: string) {
  return getDealStatusMeta(status).label;
}

function DisputeView({ user, setView, refresh, notify }: any) {
  const [contract, setContract] = useState<any>(null);
  const [evidence, setEvidence] = useState<any[]>([]);
  const [resolution, setResolution] = useState<any>(null);
  const [appeal, setAppeal] = useState<any>(null);
  const [chatConsent, setChatConsent] = useState<LegalChatConsent | null>(null);
  const [appealReason, setAppealReason] = useState('');
  const [appealAttachmentUrl, setAppealAttachmentUrl] = useState('');
  const [appealUploading, setAppealUploading] = useState(false);
  const [appealBusy, setAppealBusy] = useState(false);
  const [appealReviewNote, setAppealReviewNote] = useState('');
  const [newEvidenceText, setNewEvidenceText] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [verdict, setVerdict] = useState<'refund' | 'release' | 'split'>('release');
  const [sellerPercent, setSellerPercent] = useState(50);
  const [arbitratorNote, setArbitratorNote] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('selected_contract');
    if (!saved) return;
    const c = JSON.parse(saved);
    setContract(c);
    if (c?.resolution) setResolution(c.resolution);
    if (c?.appeal) setAppeal(c.appeal);

    let cancelled = false;
    apiFetch<{
      success: boolean;
      contract?: any;
      evidence?: any[];
      resolution?: any;
      appeal?: any;
      chat_consent?: LegalChatConsent | null;
    }>(
      `/api/disputes/${encodeURIComponent(c.contract_id)}`
    )
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          if (res.contract) {
            setContract(res.contract);
            localStorage.setItem('selected_contract', JSON.stringify(res.contract));
          }
          if (Array.isArray(res.evidence)) setEvidence(res.evidence);
          if (res.resolution || res.contract?.resolution) {
            setResolution(res.resolution || res.contract?.resolution);
          }
          if (res.appeal || res.contract?.appeal) {
            setAppeal(res.appeal || res.contract?.appeal);
          }
          if (res.chat_consent) {
            setChatConsent(res.chat_consent);
          }
        }
      })
      .catch(() => {});

    const offDispute = realtimeClient.on('dispute:updated', (payload: any) => {
      const targetCid = payload?.contract_id || payload?.contractId;
      if (targetCid !== c.contract_id) return;
      const evItem = payload?.item || payload?.evidence;
      if (evItem) {
        setEvidence((prev) => (prev.some((e) => e.id === evItem.id) ? prev : [...prev, evItem]));
      }
      if (payload?.resolution) {
        setResolution(payload.resolution);
      }
      if (payload?.appeal) {
        setAppeal(payload.appeal);
      }
      if (payload?.chat_consent) {
        setChatConsent(payload.chat_consent);
      }
      if (payload?.contract) {
        setContract(payload.contract);
        localStorage.setItem('selected_contract', JSON.stringify(payload.contract));
      } else {
        const nextStatus = payload?.status || payload?.deal?.status;
        if (nextStatus) {
          setContract((prev: any) => (prev ? { ...prev, status: nextStatus } : prev));
        } else if (payload?.verdict) {
          const vStatus = payload.verdict === 'refund' ? 'cancelled' : 'completed';
          setContract((prev: any) => (prev ? { ...prev, status: vStatus } : prev));
        }
      }
    });

    return () => {
      cancelled = true;
      offDispute();
    };
  }, []);

  const submitEvidence = async (customText?: string, attachmentUrl?: string) => {
    const txt = (customText ?? newEvidenceText).trim();
    if (!txt || !contract) return;

    try {
      const res = await apiFetch<{ success: boolean; item?: any; evidence?: any[] }>(
        `/api/disputes/${encodeURIComponent(contract.contract_id)}/evidence`,
        {
          method: 'POST',
          body: JSON.stringify({ text: txt, attachment_url: attachmentUrl })
        }
      );
      if (res.success) {
        if (Array.isArray(res.evidence)) {
          setEvidence(res.evidence);
        } else if (res.item) {
          setEvidence((prev) => (prev.some((e) => e.id === res.item.id) ? prev : [...prev, res.item]));
        }
        if (!customText) setNewEvidenceText('');
        notify('گزارش شما در پرونده داوری ثبت شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت گزارش داوری', 'error');
    }
  };

  const canArbitrate = hasAdminPermission(user, 'manage_disputes');

  const handleVerdict = async () => {
    if (!contract) return;
    setLoading(true);

    try {
      const res = await apiFetch<{ success: boolean; deal?: any; resolution?: any }>(
        `/api/disputes/${encodeURIComponent(contract.contract_id)}/verdict`,
        {
          method: 'POST',
          body: JSON.stringify({
            verdict,
            seller_percent: verdict === 'split' ? sellerPercent : verdict === 'release' ? 100 : 0,
            note: arbitratorNote.trim() || undefined,
          })
        }
      );
      if (res.deal) {
        setContract(res.deal);
        localStorage.setItem('selected_contract', JSON.stringify(res.deal));
      }
      if (res.resolution) setResolution(res.resolution);
      await refresh();
      setView('detail');
      notify('رأی داور با موفقیت ثبت و تسویه حساب انجام شد.', 'success');
    } catch (err: any) {
      notify(err?.message || 'تنها داور یا مدیر سیستم مجاز به ثبت رأی نهایی است.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAppeal = async () => {
    if (!contract) return;
    const reason = appealReason.trim();
    if (reason.length < 10) {
      notify('لطفاً دلیل درخواست تجدیدنظر را حداقل در ۱۰ کاراکتر بنویسید', 'error');
      return;
    }
    setAppealBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; appeal?: any; contract?: any }>(
        `/api/disputes/${encodeURIComponent(contract.contract_id)}/appeal`,
        {
          method: 'POST',
          body: JSON.stringify({
            reason,
            attachment_url: appealAttachmentUrl || undefined,
          }),
        }
      );
      if (res.success && res.appeal) {
        setAppeal(res.appeal);
        if (res.contract) {
          setContract(res.contract);
          localStorage.setItem('selected_contract', JSON.stringify(res.contract));
        }
        setAppealReason('');
        setAppealAttachmentUrl('');
        await refresh();
        notify('درخواست تجدیدنظر شما با موفقیت ثبت و برای هیئت داوری ارسال شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت درخواست تجدیدنظر', 'error');
    } finally {
      setAppealBusy(false);
    }
  };

  const handleAppealDecision = async (decision: 'accepted' | 'rejected') => {
    if (!contract) return;
    const note = appealReviewNote.trim();
    if (note.length < 3) {
      notify('لطفاً شرح دلیل تصمیم هیئت داوری را بنویسید', 'error');
      return;
    }
    setAppealBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; appeal?: any; contract?: any }>(
        `/api/disputes/${encodeURIComponent(contract.contract_id)}/appeal-decision`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, note }),
        }
      );
      if (res.success && res.appeal) {
        setAppeal(res.appeal);
        if (res.contract) {
          setContract(res.contract);
          localStorage.setItem('selected_contract', JSON.stringify(res.contract));
        }
        setAppealReviewNote('');
        await refresh();
        notify(decision === 'accepted' ? 'درخواست تجدیدنظر پذیرفته و در پرونده ثبت شد' : 'درخواست تجدیدنظر رد و رأی پیشین ابقا شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت تصمیم تجدیدنظر', 'error');
    } finally {
      setAppealBusy(false);
    }
  };

  if (!contract) return null;

  const isMilestoneContract = Boolean(
    (contract.staged_payment ?? contract.is_milestone) &&
      Array.isArray(contract.milestones) &&
      contract.milestones.length > 0
  );
  const remainingEscrow = isMilestoneContract
    ? contract.milestones
        .filter((m: any) => normalizeMilestoneStatus(m.status) !== 'completed')
        .reduce((acc: number, m: any) => acc + Number(m.amount || 0), 0) || Number(contract.amount || 0)
    : Number(contract.amount || 0);
  const disputeFeePercent = Math.max(0, Math.min(15, Number(contract.fee_percent || 0)));
  const previewSellerGross =
    verdict === 'refund' ? 0 : verdict === 'release' ? remainingEscrow : Math.round((remainingEscrow * sellerPercent) / 100);
  const previewBreakdown = computeCommissionBreakdown(previewSellerGross, disputeFeePercent, contract.commission_payer);
  const previewBuyerRefund = Math.max(0, remainingEscrow - previewSellerGross);
  const previewFeeAmount = previewBreakdown.totalFee;
  const previewSellerNet = previewBreakdown.netSellerAmount;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 max-w-4xl mx-auto pb-10">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setView('detail')}
          className="w-10 h-10 rounded-xl bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white active:scale-90 transition-all shadow-[0_8px_22px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]"
        >
          <ChevronRight size={20} />
        </button>
        <h2 className="text-xl font-black text-slate-900 dark:text-white">مرکز حل اختلاف</h2>
      </div>

      <div className="card-refined rounded-3xl p-6 md:p-8 space-y-6 relative">
        <div className="flex items-center gap-4 relative z-10">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-400/40 flex items-center justify-center text-rose-500 shadow-sm dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]">
            <Gavel size={28} />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white">پرونده شماره {contract.contract_id.replace('M-', 'D-')}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-300">مربوط به معامله: {contract.title}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 bg-slate-50 dark:bg-[#18202e] rounded-2xl border border-slate-200/70 dark:border-white/[0.08]">
            <span className="text-[10px] font-black text-slate-500 dark:text-slate-300 uppercase block mb-1">
              {isMilestoneContract ? 'مانده وجه امانی در تنازع' : 'مبلغ مورد تنازع'}
            </span>
            <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{remainingEscrow.toLocaleString()} تومان</span>
          </div>
          <div className="p-5 bg-slate-50 dark:bg-[#18202e] rounded-2xl border border-rose-300/60 dark:border-rose-400/40">
            <span className="text-[10px] font-black text-slate-500 dark:text-slate-300 uppercase block mb-1">وضعیت فعلی</span>
            <span className="text-xs font-black text-rose-500">
              {isDisputedStatus(contract.status) ? 'در حال داوری رسمی' : translateStatus(contract.status)}
            </span>
          </div>
        </div>

        {resolution && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5 text-xs">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="font-black text-emerald-700 dark:text-emerald-300">رأی نهایی داور صادر شده است</span>
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                مجری: {resolution.seller_percent}٪ · کارفرما: {resolution.buyer_percent}٪
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] tabular-nums">
              <span className="text-slate-700 dark:text-slate-200">
                سهم مجری: {Number(resolution.seller_net ?? resolution.seller_net_amount ?? resolution.seller_gross ?? resolution.seller_amount ?? 0).toLocaleString()} تومان
              </span>
              <span className="text-slate-700 dark:text-slate-200">
                عودت کارفرما: {Number(resolution.buyer_refund ?? resolution.buyer_refund_amount ?? 0).toLocaleString()} تومان
              </span>
              {Number(resolution.fee_amount || 0) > 0 && (
                <span className="text-slate-700 dark:text-slate-200">
                  کارمزد پلتفرم: {Number(resolution.fee_amount).toLocaleString()} تومان
                </span>
              )}
            </div>
            {resolution.note && <p className="text-slate-700 dark:text-slate-200 pt-1">📝 دلیل رسمی حکم: {resolution.note}</p>}
            {(resolution.arbitrator_name || resolution.decided_at || resolution.resolved_at) && (
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                صادرکننده: {resolution.arbitrator_name || 'داور میانجی'} · {formatDateTimeFa(resolution.decided_at || resolution.resolved_at)}
              </p>
            )}
          </div>
        )}

        {/* Appeal Section (after verdict) */}
        {resolution && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-black text-slate-900 dark:text-white">بخش تجدیدنظر پرونده داوری</span>
              {appeal && (
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black ${
                    appeal.status === 'accepted'
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : appeal.status === 'rejected'
                      ? 'bg-rose-500/15 text-rose-500'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {appeal.status === 'accepted'
                    ? 'تجدیدنظر پذیرفته شد'
                    : appeal.status === 'rejected'
                    ? 'تجدیدنظر رد شد'
                    : 'در انتظار بررسی هیئت داوری'}
                </span>
              )}
            </div>

            {appeal ? (
              <div className="space-y-2 text-xs">
                <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  درخواست‌کننده: {appeal.requester_name} ({appeal.requester_role === 'buyer' ? 'کارفرما' : 'مجری'}) · {formatDateTimeFa(appeal.created_at)}
                </p>
                <p className="p-3 rounded-xl bg-white dark:bg-[#131924] border border-slate-200/70 dark:border-white/10 text-slate-800 dark:text-slate-100 leading-relaxed">
                  {appeal.reason}
                </p>
                {appeal.attachment_url && (
                  <a
                    href={appeal.attachment_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[11px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <Paperclip size={13} /> مشاهده مدرک پیوست تجدیدنظر
                  </a>
                )}
                {appeal.review_note && (
                  <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/25 space-y-1">
                    <span className="text-[10px] font-black text-blue-600 dark:text-blue-300 block">
                      نظر رسمی هیئت داوری ({appeal.reviewed_by_name || 'داور'}):
                    </span>
                    <p className="text-xs text-slate-800 dark:text-slate-100">{appeal.review_note}</p>
                  </div>
                )}

                {canArbitrate && appeal.status === 'pending' && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-2.5">
                    <textarea
                      rows={2}
                      value={appealReviewNote}
                      onChange={(e) => setAppealReviewNote(e.target.value)}
                      placeholder="متن دلیل رسمی پذیرش یا رد درخواست تجدیدنظر..."
                      className="w-full p-3 rounded-xl bg-[#f8fafc] dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08] font-sans text-[14px] font-medium text-slate-900 dark:text-white outline-none resize-none leading-relaxed"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={appealBusy}
                        onClick={() => handleAppealDecision('accepted')}
                        className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black active:scale-95 transition-all disabled:opacity-50"
                      >
                        پذیرش تجدیدنظر
                      </button>
                      <button
                        type="button"
                        disabled={appealBusy}
                        onClick={() => handleAppealDecision('rejected')}
                        className="flex-1 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black active:scale-95 transition-all disabled:opacity-50"
                      >
                        رد تجدیدنظر
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              (isUserDealBuyer(contract, user) || isUserDealSeller(contract, user)) && (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-300">
                    در صورت وجود مستندات جدید یا اعتراض مستدل به رأی داور، می‌توانید یک‌بار درخواست تجدیدنظر ثبت کنید.
                  </p>
                  <textarea
                    rows={3}
                    maxLength={1500}
                    value={appealReason}
                    onChange={(e) => setAppealReason(e.target.value)}
                    placeholder="دلیل و مستندات درخواست تجدیدنظر را دقیق بنویسید (حداقل ۱۰ کاراکتر)..."
                    className="w-full p-3 rounded-xl bg-[#f8fafc] dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08] font-sans text-[14px] font-medium text-slate-900 dark:text-white outline-none resize-none leading-relaxed"
                  />
                  <div className="flex flex-wrap gap-2">
                    <input
                      id="appealFileInput"
                      type="file"
                      hidden
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setAppealUploading(true);
                        try {
                          const url = await uploadMediaFile(file, file.name);
                          setAppealAttachmentUrl(url);
                          notify('فایل پیوست تجدیدنظر بارگذاری شد', 'success');
                        } catch (err: any) {
                          notify(err?.message || 'خطا در آپلود فایل', 'error');
                        } finally {
                          setAppealUploading(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={appealUploading}
                      onClick={() => document.getElementById('appealFileInput')?.click()}
                      className="h-10 px-4 rounded-xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.08] text-xs font-bold text-slate-700 dark:text-white flex items-center gap-1.5"
                    >
                      <Paperclip size={13} />
                      {appealUploading ? 'در حال آپلود...' : appealAttachmentUrl ? 'فایل پیوست آماده است' : 'پیوست مدرک (اختیاری)'}
                    </button>
                    <button
                      type="button"
                      disabled={appealBusy || appealUploading || appealReason.trim().length < 10}
                      onClick={handleSubmitAppeal}
                      className="flex-1 h-10 rounded-xl bg-amber-500 hover:bg-amber-600 text-black text-xs font-black active:scale-95 transition-all disabled:opacity-50"
                    >
                      {appealBusy ? 'در حال ثبت...' : 'ثبت درخواست تجدیدنظر'}
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Evidence Timeline */}
      <div className="space-y-4">
        <h3 className="text-sm font-black text-slate-900 dark:text-white px-2">شواهد و مستندات</h3>
        <div className="card-refined rounded-3xl p-5 md:p-6 space-y-5">
          {evidence.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-4">هنوز مدرکی در پرونده ثبت نشده است.</p>
          ) : (
            evidence.map((item) => {
              const isOwn = String(item.sender_id) === String(user?.id);
              const isBuyer = String(item.sender_id) === String(contract.buyer_id);
              const isSeller = String(item.sender_id) === String(contract.seller_id);
              const roleLabel = item.sender_name || (isBuyer ? 'کارفرما' : isSeller ? 'مجری' : 'داور');
              const isImageAttachment =
                typeof item.attachment_url === 'string' &&
                /\.(png|jpe?g|webp|gif)(\?|$)/i.test(item.attachment_url);
              return (
                <div key={item.id} className={`flex flex-col gap-2 ${isOwn ? 'items-start' : 'items-end'}`}>
                  <div
                    className={`p-4 rounded-2xl text-[11px] md:text-xs leading-relaxed max-w-[90%] space-y-2 ${
                      isOwn
                        ? 'bg-blue-600 text-white border border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]'
                        : 'bg-slate-50 dark:bg-[#18202e] text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-white/[0.08] shadow-sm dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]'
                    }`}
                  >
                    <p className="font-bold opacity-75 text-[10px]">{roleLabel}</p>
                    <p className="whitespace-pre-wrap">{item.text}</p>
                    {item.attachment_url && (
                      isImageAttachment ? (
                        <a href={item.attachment_url} target="_blank" rel="noopener noreferrer" className="block pt-1">
                          <img src={item.attachment_url} alt="مدرک پیوست" className="max-h-52 rounded-xl border border-white/20 object-cover" />
                        </a>
                      ) : (
                        <a
                          href={item.attachment_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[10px] font-black underline pt-1"
                        >
                          <Paperclip size={12} /> دانلود فایل پیوست
                        </a>
                      )
                    )}
                  </div>
                </div>
              );
            })
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-4">
            <textarea
              value={newEvidenceText}
              onChange={(e) => setNewEvidenceText(e.target.value)}
              className="w-full h-24 bg-[#f8fafc] dark:bg-[#0e1420] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 font-sans text-[14px] font-medium text-slate-900 dark:text-white focus:border-slate-400 dark:focus:border-blue-500/50 outline-none transition-all resize-none leading-relaxed"
              placeholder="توضیحات تکمیلی یا دفاعیه خود را اینجا بنویسید..."
            />
            <div className="flex gap-2">
              <input
                id="disputeFileInput"
                type="file"
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setUploadingFile(true);
                  try {
                    const url = await uploadMediaFile(file, file.name);
                    await submitEvidence(`📎 مدرک پیوست: ${file.name}`, url);
                  } catch (err: any) {
                    notify(err?.message || 'خطا در آپلود مدرک', 'error');
                  } finally {
                    setUploadingFile(false);
                  }
                }}
              />
              <button
                type="button"
                disabled={uploadingFile}
                onClick={() => document.getElementById('disputeFileInput')?.click()}
                className="flex-1 h-12 bg-white dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-white rounded-xl text-[11px] font-black flex items-center justify-center gap-2 btn-protruding disabled:opacity-50"
              >
                <Paperclip size={14} /> {uploadingFile ? 'در حال آپلود...' : 'ضمیمه فایل/تصویر'}
              </button>
              <button
                type="button"
                onClick={() => submitEvidence()}
                disabled={!newEvidenceText.trim() || uploadingFile}
                className="flex-1 h-12 bg-blue-600 text-white border border-white/15 rounded-xl text-[11px] font-black active:scale-95 transition-all shadow-lg btn-protruding disabled:opacity-50"
              >
                ارسال گزارش به داور
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Legal Dual-Consent Chat Inspection Panel */}
      <LegalChatConsentPanel
        contract={contract}
        user={user}
        chatConsent={chatConsent}
        canArbitrate={canArbitrate}
        isBuyer={isUserDealBuyer(contract, user)}
        isSeller={isUserDealSeller(contract, user)}
        isClosedWithoutAppeal={Boolean(resolution && !appeal)}
        onConsentUpdated={(next) => setChatConsent(next)}
        notify={notify}
        formatDateTimeFa={formatDateTimeFa}
      />

      {/* Arbitrator Panel */}
      {canArbitrate && isDisputedStatus(contract.status) && (
        <div className="p-6 md:p-8 bg-white dark:bg-[#131924] border border-amber-400/50 rounded-3xl space-y-6 shadow-xl dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)] relative overflow-hidden">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-500">
              <Sparkles size={20} />
            </div>
            <h3 className="text-sm font-black text-amber-500 uppercase tracking-widest">پنل داوری</h3>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            داور محترم، پس از بررسی کامل شواهد و مستندات{chatConsent?.status === 'granted' ? ' و گفتگوهای دارای مجوز دوطرفه' : ' (دسترسی به چت‌ها منوط به امضای رضایت‌نامه هر دو طرف است)'}، می‌توانید نسبت به تخصیص وجه معامله اقدام کنید. این تصمیم قطعی و غیرقابل بازگشت است.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <VerdictBtn active={verdict === 'refund'} onClick={() => setVerdict('refund')} label="برگشت کامل وجه" desc="۱۰۰٪ به حساب کارفرما" />
            <VerdictBtn active={verdict === 'release'} onClick={() => setVerdict('release')} label="تسویه کامل" desc="۱۰۰٪ به حساب مجری" />
            <VerdictBtn active={verdict === 'split'} onClick={() => setVerdict('split')} label="تقسیم درصدی وجه" desc={`سهم مجری: ${sellerPercent}٪`} />
          </div>

          {verdict === 'split' && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums">
                  تنظیم درصد سهم طرفین: {sellerPercent}٪ مجری / {100 - sellerPercent}٪ کارفرما
                </span>
                <div className="flex items-center gap-1.5">
                  {[30, 50, 70].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setSellerPercent(pct)}
                      className={`h-7 px-2.5 rounded-lg text-[10px] font-black transition-all ${
                        sellerPercent === pct ? 'bg-amber-500 text-black' : 'bg-white dark:bg-[#131924] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {pct}/{100 - pct}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={sellerPercent}
                onChange={(e) => setSellerPercent(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                  خالص مجری: {previewSellerNet.toLocaleString()} ت
                </span>
                <span className="text-blue-600 dark:text-blue-300 font-bold">
                  عودت کارفرما: {previewBuyerRefund.toLocaleString()} ت
                </span>
                <span className="text-slate-500 dark:text-slate-300">
                  کارمزد ({disputeFeePercent}٪): {previewFeeAmount.toLocaleString()} ت
                </span>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">توضیح و مستندات رأی داور (اختیاری)</label>
            <textarea
              rows={2}
              maxLength={800}
              value={arbitratorNote}
              onChange={(e) => setArbitratorNote(e.target.value)}
              placeholder="شرح دلیل رأی برای شفافیت طرفین معامله..."
              className="w-full p-3.5 rounded-2xl bg-[#f8fafc] dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08] font-sans text-[14px] font-medium text-slate-900 dark:text-white outline-none focus:border-amber-500 resize-none leading-relaxed"
            />
          </div>

          <button
            onClick={handleVerdict}
            disabled={loading}
            className="w-full h-14 bg-amber-500 text-black font-black border border-amber-300 rounded-2xl shadow-xl active:scale-95 transition-all flex items-center justify-center gap-3"
          >
            {loading ? <div className="w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin" /> : 'ثبت رأی نهایی داور'}
          </button>
        </div>
      )}
    </motion.div>
  );
}

function VerdictBtn({ active, onClick, label, desc }: any) {
  return (
    <button
      onClick={onClick}
      className={`p-4 rounded-2xl border transition-all text-right space-y-1 ${
        active
          ? 'bg-amber-500 border-amber-300 text-black shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]'
          : 'bg-slate-50 dark:bg-[#18202e] border-slate-200/80 dark:border-white/[0.08] text-slate-900 dark:text-slate-200'
      }`}
    >
      <p className="text-xs font-black">{label}</p>
      <p className={`text-[10px] font-bold ${active ? 'text-black/70' : 'text-slate-500 dark:text-slate-300'}`}>{desc}</p>
    </button>
  );
}

function CategoryBtn({ active, onClick, label, icon }: any) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-12 rounded-xl flex items-center justify-center gap-2 text-[10px] font-bold border transition-all ${
        active
          ? 'bg-blue-600/15 border-slate-400 dark:border-white/35 text-blue-700 dark:text-white shadow-md dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]'
          : 'bg-white dark:bg-[#131924] border-slate-200/90 dark:border-white/[0.08] text-slate-600 dark:text-slate-200'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function ContactsView({ setView, notify, onOpenChat }: any) {
  const [contacts, setContacts] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [invitingSms, setInvitingSms] = useState(false);
  const [newContact, setNewAddContact] = useState({ name: '', phone: '', category: 'طرف معامله', note: '' });
  const [lookupResult, setLookupResult] = useState<{ status: 'idle' | 'checking' | 'found' | 'not_found'; name?: string }>({ status: 'idle' });
  const [pendingDeleteContact, setPendingDeleteContact] = useState<any | null>(null);
  const [deletingContact, setDeletingContact] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ success: boolean; contacts?: any[] }>('/api/contacts')
      .then((res) => {
        if (!cancelled && res.success && Array.isArray(res.contacts)) {
          setContacts(res.contacts);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!showAddModal) {
      setLookupResult({ status: 'idle' });
      return;
    }
    const parsedPhone = parseIranMobile(newContact.phone);
    if (!parsedPhone.valid) {
      setLookupResult({ status: 'idle' });
      return;
    }
    const timer = setTimeout(async () => {
      setLookupResult({ status: 'checking' });
      try {
        const data = await apiFetch<{ success: boolean; user?: any }>(
          `/api/users/lookup?phone=${encodeURIComponent(parsedPhone.local)}`
        );
        if (data.success && data.user) {
          setLookupResult({ status: 'found', name: data.user.full_name });
        } else {
          setLookupResult({ status: 'not_found' });
        }
      } catch {
        setLookupResult({ status: 'not_found' });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [newContact.phone, showAddModal]);

  const handleInviteViaSms = async () => {
    const parsedPhone = parseIranMobile(newContact.phone);
    if (!parsedPhone.valid) {
      notify('لطفاً شماره همراه معتبر (مثل 09123456789) وارد کنید', 'error');
      return;
    }
    setInvitingSms(true);
    try {
      const res = await apiFetch<{
        success: boolean;
        smsSentViaGateway?: boolean;
        inviteText?: string;
        smsUri?: string;
      }>('/api/contacts/invite-sms', {
        method: 'POST',
        body: JSON.stringify({
          phone_number: parsedPhone.local,
          full_name: newContact.name.trim() || undefined,
        }),
      });
      if (res?.smsSentViaGateway) {
        notify('دعوت‌نامه پیامکی با موفقیت برای کاربر ارسال شد', 'success');
      } else if (res?.smsUri) {
        if (res.inviteText) {
          navigator.clipboard?.writeText(res.inviteText).catch(() => {});
        }
        const a = document.createElement('a');
        a.href = res.smsUri;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        notify('برنامه پیامک با متن دعوت آماده شد و متن کپی گردید', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در آماده‌سازی دعوت‌نامه پیامکی', 'error');
    } finally {
      setInvitingSms(false);
    }
  };

  const handleAdd = async () => {
    const parsedPhone = parseIranMobile(newContact.phone);
    if (!newContact.name.trim() || !parsedPhone.valid) {
      notify('لطفاً نام و شماره تماس معتبر (مثل 09123456789) وارد کنید', 'error');
      return;
    }
    const cleanPhone = parsedPhone.local;

    if (lookupResult.status === 'not_found') {
      notify('این شماره در میانجی ثبت‌نام نکرده است؛ از دکمه دعوت پیامکی استفاده کنید.', 'error');
      return;
    }

    setSavingContact(true);
    try {
      if (lookupResult.status !== 'found') {
        try {
          const checkData = await apiFetch<{ success: boolean; user?: any }>(
            `/api/users/lookup?phone=${encodeURIComponent(cleanPhone)}`
          );
          if (!checkData?.success || !checkData?.user) {
            setLookupResult({ status: 'not_found' });
            notify('این شماره در میانجی ثبت‌نام نکرده است؛ می‌توانید با پیامک دعوتش کنید.', 'error');
            setSavingContact(false);
            return;
          }
          setLookupResult({ status: 'found', name: checkData.user.full_name });
        } catch {
          setLookupResult({ status: 'not_found' });
          notify('این شماره در میانجی ثبت‌نام نکرده است؛ می‌توانید با پیامک دعوتش کنید.', 'error');
          setSavingContact(false);
          return;
        }
      }

      const res = await apiFetch<{ success: boolean; contact?: any }>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({
          full_name: newContact.name.trim(),
          phone_number: cleanPhone,
          category: newContact.category || 'طرف معامله',
          note: newContact.note.trim()
        })
      });
      if (res.success && res.contact) {
        const nextList = [res.contact, ...contacts.filter((c) => c.id !== res.contact.id)];
        setContacts(nextList);
        try {
          localStorage.setItem('mianji_contacts', JSON.stringify(nextList));
        } catch {}
        setNewAddContact({ name: '', phone: '', category: 'طرف معامله', note: '' });
        setShowAddModal(false);
        notify('مخاطب جدید در حساب شما ذخیره شد', 'success');
      }
    } catch (err: any) {
      if (err?.status === 404 || String(err?.message || '').includes('ثبت‌نام نکرده')) {
        setLookupResult({ status: 'not_found' });
      }
      notify(err?.message || 'خطا در ذخیره مخاطب', 'error');
    } finally {
      setSavingContact(false);
    }
  };

  const handleDeleteContact = async (contactId: string | number) => {
    try {
      await apiFetch(`/api/contacts/${encodeURIComponent(String(contactId))}`, { method: 'DELETE' });
      const nextList = contacts.filter((c) => String(c.id) !== String(contactId));
      setContacts(nextList);
      try {
        localStorage.setItem('mianji_contacts', JSON.stringify(nextList));
      } catch {}
      notify('مخاطب حذف شد', 'info');
    } catch (err: any) {
      notify(err?.message || 'خطا در حذف مخاطب', 'error');
    }
  };

  const openContactChat = async (contact: any) => {
    try {
      const res = await apiFetch<{ success: boolean; chat?: any }>('/api/chats/direct/open', {
        method: 'POST',
        body: JSON.stringify({
          targetId: contact.target_user_id || undefined,
          phone: contact.phone_number,
          fullName: contact.full_name
        })
      });
      if (res.success && res.chat) {
        localStorage.setItem('mianji_chat_target', JSON.stringify(res.chat));
        if (onOpenChat) onOpenChat(String(res.chat.id));
        else setView('messages');
      }
    } catch (err: any) {
      notify(err?.message || 'این مخاطب هنوز عضو میانجی نیست یا امکان گفتگو با او وجود ندارد', 'error');
    }
  };

  const normalizedQuery = normalizeDigits(searchTerm).toLowerCase();
  const queryDigits = normalizedQuery.replace(/[^0-9]/g, '');
  const filtered = contacts.filter(
    (c) =>
      String(c.full_name || '').toLowerCase().includes(normalizedQuery) ||
      String(c.phone_number || '').includes(normalizedQuery) ||
      (queryDigits ? getPhoneCore10(c.phone_number || '').includes(queryDigits.slice(-10)) : false) ||
      String(c.category || '').toLowerCase().includes(normalizedQuery) ||
      String(c.note || '').toLowerCase().includes(normalizedQuery)
  );

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5 max-w-4xl mx-auto pb-24 relative">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-xl font-black text-slate-900 dark:text-white">مخاطبین من</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black flex items-center gap-1 active:scale-95 transition-all whitespace-nowrap shrink-0"
          >
            <Plus size={14} /> ایجاد مخاطب
          </button>
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300 tabular-nums whitespace-nowrap shrink-0">
            {filtered.length} مخاطب
          </span>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-300" size={18} />
        <input
          placeholder="جستجوی نام، شماره همراه یا دسته‌بندی..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="input-refined pr-12"
        />
      </div>

      <div className="bg-white dark:bg-[#202126] border border-slate-200/80 dark:border-transparent rounded-3xl overflow-hidden divide-y divide-slate-100 dark:divide-[#2B2D33] shadow-none">
        {filtered.length > 0 ? (
          filtered.map((contact) => (
            <div key={contact.id} className="p-4 md:p-5 flex items-center gap-4 hover:bg-slate-50 dark:hover:bg-[#282A30] transition-colors relative group">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#2A2C32] flex items-center justify-center text-blue-700 dark:text-white font-black relative shrink-0">
                {contact.full_name?.[0] || 'م'}
                <div
                  className={`absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-[#202126] ${
                    contact.status === 'verified' ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
              </div>
              <div className="flex-1 min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black text-slate-900 dark:text-white truncate">{contact.full_name}</span>
                  {contact.category && (
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">· {contact.category}</span>
                  )}
                  {contact.status === 'verified' && (
                    <span className="text-[10px] font-black text-emerald-500 tabular-nums">· عضو میانجی</span>
                  )}
                  {contact.trust_score > 0 && (
                    <span className="text-[10px] font-black text-blue-600 dark:text-slate-200 tabular-nums">· اعتبار {contact.trust_score}٪</span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-300 font-mono" dir="ltr">
                  {contact.phone_number}
                </p>
                {contact.note && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{contact.note}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openContactChat(contact)}
                  className="w-10 h-10 rounded-xl bg-[#3390EC] text-white flex items-center justify-center hover:bg-[#2A82DB] transition-all active:scale-90"
                  title="ارسال پیام"
                >
                  <MessageCircle size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem('mianji_prefill_phone', contact.phone_number);
                    setView('create');
                  }}
                  className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#2A2C32] text-slate-700 dark:text-white flex items-center justify-center hover:bg-slate-200 dark:hover:bg-[#32343B] transition-all active:scale-90"
                  title="معامله جدید"
                >
                  <Plus size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteContact(contact)}
                  className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center hover:bg-rose-500/20 transition-all active:scale-90"
                  title="حذف مخاطب"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="py-16 px-6 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-slate-50 dark:bg-[#282A30] flex items-center justify-center mx-auto text-[#3390EC] dark:text-[#4FA8F8]">
              <Users size={26} />
            </div>
            <p className="text-xs font-black text-slate-900 dark:text-white">
              {searchTerm.trim() ? 'مخاطبی با این مشخصات پیدا نشد' : 'هنوز مخاطبی اضافه نکرده‌اید'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-300 max-w-xs mx-auto">
              مخاطبین پرکاربرد خود را ذخیره کنید تا در ساخت قرارداد و شروع گفتگو سریع‌تر انتخاب شوند.
            </p>
            <div className="pt-1 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="h-10 px-4 rounded-xl bg-[#3390EC] hover:bg-[#2A82DB] text-white text-xs font-black inline-flex items-center gap-1.5 active:scale-95 transition-all"
              >
                <UserPlus size={15} /> ایجاد مخاطب جدید
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom-corner Floating Add Contact Button */}
      <button
        type="button"
        onClick={() => setShowAddModal(true)}
        aria-label="ایجاد مخاطب جدید"
        title="ایجاد مخاطب جدید"
        className="fixed bottom-24 left-5 lg:bottom-8 lg:left-8 w-14 h-14 rounded-full bg-[#3390EC] hover:bg-[#2A82DB] text-white border-0 flex items-center justify-center shadow-[0_6px_18px_rgba(15,23,42,0.18)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.65)] active:scale-90 transition-all z-40"
      >
        <UserPlus size={22} strokeWidth={2.2} />
      </button>

      {/* Create New Contact Modal (matching Create Channel layout & UX) */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAddModal(false)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[650] flex items-center justify-center p-5"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.08] rounded-3xl p-6 space-y-4 shadow-2xl dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                    <UserPlus size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">ایجاد مخاطب جدید</h3>
                    <p className="text-[10px] text-slate-500 dark:text-slate-300">ذخیره طرف معامله در دفترچه امن میانجی</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1c2536] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center text-slate-600 dark:text-white"
                  aria-label="بستن"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 px-1 block">نام و نام خانوادگی مخاطب</label>
                  <input
                    value={newContact.name}
                    onChange={(e) => setNewAddContact({ ...newContact, name: e.target.value })}
                    placeholder="مثلاً: علی رضایی"
                    className="input-refined !h-11"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 px-1 block">شماره همراه</label>
                    <input
                      dir="ltr"
                      inputMode="tel"
                      value={newContact.phone}
                      onChange={(e) => setNewAddContact({ ...newContact, phone: normalizeDigits(e.target.value) })}
                      placeholder="0912..."
                      className="input-refined !h-11 text-center font-sans tabular-nums text-[14px]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 px-1 block">دسته‌بندی / نقش</label>
                    <select
                      value={newContact.category}
                      onChange={(e) => setNewAddContact({ ...newContact, category: e.target.value })}
                      className="input-refined !h-11 text-[14px]"
                    >
                      <option value="طرف معامله">طرف معامله</option>
                      <option value="فروشنده / مجری">فروشنده / مجری</option>
                      <option value="کارفرما / خریدار">کارفرما / خریدار</option>
                      <option value="همکار">همکار</option>
                      <option value="عمومی">عمومی</option>
                    </select>
                  </div>
                </div>

                {parseIranMobile(newContact.phone).valid && (
                  <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 px-1 flex items-center justify-between">
                    <span>فرمت استاندارد شناسایی شد</span>
                    <span dir="ltr" className="font-mono tabular-nums">{parseIranMobile(newContact.phone).local}</span>
                  </p>
                )}

                {lookupResult.status === 'checking' && (
                  <p className="text-[11px] font-bold text-blue-600 dark:text-blue-300 px-1">در حال استعلام عضویت در میانجی...</p>
                )}
                {lookupResult.status === 'found' && lookupResult.name && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-between text-[11px]">
                    <span className="text-emerald-700 dark:text-emerald-300 font-bold">عضو میانجی: {lookupResult.name}</span>
                    {!newContact.name.trim() && (
                      <button
                        type="button"
                        onClick={() => setNewAddContact((p) => ({ ...p, name: lookupResult.name || '' }))}
                        className="text-blue-600 dark:text-white font-black underline"
                      >
                        درج نام
                      </button>
                    )}
                  </div>
                )}
                {lookupResult.status === 'not_found' && parseIranMobile(newContact.phone).valid && (
                  <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-500/40 space-y-2.5 text-right">
                    <div className="space-y-0.5">
                      <p className="text-xs font-black text-amber-700 dark:text-amber-300">
                        این شماره هنوز در میانجی ثبت‌نام نکرده است
                      </p>
                      <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        شماره واردشده در دیتابیس میانجی وجود ندارد. می‌توانید از طریق پیامک او را دعوت کنید.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={invitingSms}
                      onClick={handleInviteViaSms}
                      className="w-full h-10 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50"
                    >
                      <MessageSquare size={15} />
                      <span>{invitingSms ? 'در حال آماده‌سازی پیامک...' : 'دعوت کاربر به میانجی از طریق پیامک'}</span>
                    </button>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 px-1 block">یادداشت کوتاه (اختیاری)</label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={newContact.note}
                    onChange={(e) => setNewAddContact({ ...newContact, note: e.target.value })}
                    placeholder="توضیح کوتاه درباره همکاری یا نوع معامله با این مخاطب..."
                    className="w-full rounded-xl p-3 font-sans text-[14px] font-medium bg-[#f8fafc] dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08] text-slate-900 dark:text-white resize-none leading-relaxed"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleAdd}
                disabled={!newContact.name.trim() || !newContact.phone.trim() || savingContact || lookupResult.status === 'not_found'}
                className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs border border-white/25 active:scale-95 transition-all disabled:opacity-50"
              >
                {savingContact ? 'در حال ایجاد مخاطب...' : 'ساخت و ذخیره مخاطب'}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(pendingDeleteContact)}
        title="حذف مخاطب"
        description="آیا از حذف این مخاطب از دفترچه حساب خود مطمئن هستید؟"
        previewText={
          pendingDeleteContact
            ? `${pendingDeleteContact.full_name || 'مخاطب'} — ${pendingDeleteContact.phone_number || ''}`
            : undefined
        }
        confirmLabel="بله، حذف شود"
        cancelLabel="انصراف"
        tone="danger"
        busy={deletingContact}
        onCancel={() => {
          if (!deletingContact) setPendingDeleteContact(null);
        }}
        onConfirm={async () => {
          if (!pendingDeleteContact) return;
          setDeletingContact(true);
          try {
            await handleDeleteContact(pendingDeleteContact.id);
            setPendingDeleteContact(null);
          } finally {
            setDeletingContact(false);
          }
        }}
      />
    </motion.div>
  );
}

function WalletView({ user, setUser, notify, platformLimits, initialAction, onConsumeInitialAction, onOpenContract }: any) {
  const [modalMode, setModalMode] = useState<'deposit' | 'withdraw' | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [refInput, setRefInput] = useState('');
  const [receiptText, setReceiptText] = useState('');
  const [depositReceiptMode, setDepositReceiptMode] = useState<'image' | 'text'>('image');
  const [sourceCardInput, setSourceCardInput] = useState('');
  const [saveCardOnWithdraw, setSaveCardOnWithdraw] = useState(true);
  const [slipImageUrl, setSlipImageUrl] = useState('');
  const [uploadingSlip, setUploadingSlip] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [pendingCancelReq, setPendingCancelReq] = useState<any | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'deposits' | 'withdraws' | 'escrow'>('all');
  const [txSearch, setTxSearch] = useState('');
  const [ledgerTxs, setLedgerTxs] = useState<any[]>([]);
  const slipFileInputRef = useRef<HTMLInputElement | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [printReceipt, setPrintReceipt] = useState<PrintableReceiptData | null>(null);

  // Saved Bank Cards / Sheba Management State inside Wallet
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<SavedBankMethod | null>(null);
  const [cardNumberInput, setCardNumberInput] = useState('');
  const [cardHolderInput, setCardHolderInput] = useState('');
  const [cardLabelInput, setCardLabelInput] = useState('');
  const [cardMakeDefault, setCardMakeDefault] = useState(false);
  const [cardBusy, setCardBusy] = useState(false);
  const [confirmDeleteCardId, setConfirmDeleteCardId] = useState<string | null>(null);
  const [reopenWithdrawAfterCardAdd, setReopenWithdrawAfterCardAdd] = useState(false);

  const savedCards: SavedBankMethod[] = Array.isArray(user?.saved_cards) ? user.saved_cards : [];

  const updateSavedCardsState = (nextCards: SavedBankMethod[]) => {
    setUser?.((prev: any) => {
      if (!prev) return prev;
      const next = { ...prev, saved_cards: nextCards };
      try {
        localStorage.setItem('mianji_mock_user', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (!initialAction) return;
    if (initialAction === 'withdraw') {
      const def = savedCards.find((c) => c.is_default) || savedCards[0];
      setRefInput(def ? (def.type === 'card' ? formatIranianCard(def.number) : def.number) : '');
      setSaveCardOnWithdraw(true);
    } else {
      setRefInput('');
      setReceiptText('');
      setSourceCardInput('');
    }
    setModalMode(initialAction);
    onConsumeInitialAction?.();
  }, [initialAction]);

  useEffect(() => {
    let cancelled = false;
    const loadRequests = async () => {
      try {
        const [reqRes, txRes] = await Promise.allSettled([
          apiFetch<{
            success: boolean;
            requests?: any[];
            saved_cards?: SavedBankMethod[];
            balances?: { wallet_balance: number; escrow_locked_balance: number; pending_withdraw_total?: number };
          }>('/api/wallet/requests'),
          apiFetch<{
            success: boolean;
            transactions?: any[];
          }>('/api/wallet/transactions')
        ]);

        if (cancelled) return;
        if (reqRes.status === 'fulfilled' && reqRes.value?.success) {
          if (Array.isArray(reqRes.value.requests)) {
            setHistory(reqRes.value.requests.map((r) => ({ ...r, ref: r.ref_code || r.ref })));
          }
          if (reqRes.value.balances || Array.isArray(reqRes.value.saved_cards)) {
            const b = reqRes.value.balances;
            const syncedCards = Array.isArray(reqRes.value.saved_cards) ? reqRes.value.saved_cards : undefined;
            setUser((prev: any) => {
              if (!prev) return prev;
              const next = {
                ...prev,
                ...(b
                  ? {
                      wallet_balance: Number(b.wallet_balance ?? prev.wallet_balance ?? 0),
                      escrow_locked_balance: Number(b.escrow_locked_balance ?? prev.escrow_locked_balance ?? 0),
                      pending_withdraw_total: Number(b.pending_withdraw_total ?? prev.pending_withdraw_total ?? 0),
                    }
                  : {}),
                ...(syncedCards ? { saved_cards: syncedCards } : {}),
              };
              try {
                localStorage.setItem('mianji_mock_user', JSON.stringify(next));
              } catch {}
              return next;
            });
          }
        }
        if (txRes.status === 'fulfilled' && txRes.value?.success && Array.isArray(txRes.value.transactions)) {
          setLedgerTxs(txRes.value.transactions);
        }
      } catch {}
    };

    loadRequests();
    const offWallet = realtimeClient.on('wallet:updated', (payload: any) => {
      if (String(payload?.userId) === String(user?.id)) {
        loadRequests();
      }
    });
    const offDeal = realtimeClient.on('deal:updated', () => {
      loadRequests();
    });
    return () => {
      cancelled = true;
      offWallet();
      offDeal();
    };
  }, [user?.id]);

  const walletBalance = Number(user?.wallet_balance ?? 0);
  const lockedBalance = Number(user?.escrow_locked_balance ?? 0);
  const pendingWithdrawFromHistory = history
    .filter((h) => h.type === 'withdraw' && h.status === 'pending')
    .reduce((sum, h) => sum + Number(h.amount || 0), 0);
  const pendingWithdrawTotal = Math.max(Number(user?.pending_withdraw_total ?? 0), pendingWithdrawFromHistory);
  const availableBalance = Math.max(0, walletBalance - lockedBalance - pendingWithdrawTotal);
  const dailyWithdrawLimit = Number(user?.daily_withdraw_limit || platformLimits?.default_daily_withdraw_limit || 0);
  const todayWithdrawn = history
    .filter(
      (h) =>
        h.type === 'withdraw' &&
        h.status !== 'rejected' &&
        h.status !== 'cancelled' &&
        new Date(h.created_at).toDateString() === new Date().toDateString()
    )
    .reduce((sum, h) => sum + Number(h.amount || 0), 0);

  const payoutCheck = React.useMemo(
    () => (modalMode === 'withdraw' && refInput.trim() ? validateIranianPayoutDestination(refInput) : null),
    [modalMode, refInput]
  );

  const isWithdrawDestNew = React.useMemo(() => {
    if (modalMode !== 'withdraw' || !payoutCheck?.valid || !payoutCheck.normalized) return false;
    return !savedCards.some((c) => String(c.number) === payoutCheck.normalized);
  }, [modalMode, payoutCheck, savedCards]);

  const cardInputValidation = React.useMemo(
    () => (!editingCard && cardNumberInput.trim() ? validateIranianPayoutDestination(cardNumberInput) : null),
    [editingCard, cardNumberInput]
  );

  const sourceCardValidation = React.useMemo(() => {
    if (modalMode !== 'deposit' || !sourceCardInput.trim()) return null;
    const digits = normalizeDigits(sourceCardInput).replace(/[^0-9]/g, '');
    if (digits.length === 16) {
      const check = isValidIranianCard(digits);
      return check.valid
        ? { valid: true, bank: detectIranianBankName(check.normalized) }
        : { valid: false, error: 'شماره کارت مبدأ ۱۶ رقمی معتبر نیست.' };
    }
    if (digits.length === 4) {
      return { valid: true, bank: null };
    }
    return { valid: false, error: '۱۶ رقم کامل کارت یا ۴ رقم آخر کارت مبدأ را وارد کنید.' };
  }, [modalMode, sourceCardInput]);

  const openAddCardModal = (fromWithdraw = false) => {
    setEditingCard(null);
    setCardNumberInput('');
    setCardHolderInput(user?.full_name || '');
    setCardLabelInput('');
    setCardMakeDefault(savedCards.length === 0);
    setReopenWithdrawAfterCardAdd(fromWithdraw);
    setCardModalOpen(true);
  };

  const openEditCardModal = (card: SavedBankMethod) => {
    setEditingCard(card);
    setCardNumberInput(card.formatted || card.number);
    setCardHolderInput(card.holder_name || user?.full_name || '');
    setCardLabelInput(card.label || '');
    setCardMakeDefault(Boolean(card.is_default));
    setReopenWithdrawAfterCardAdd(false);
    setCardModalOpen(true);
  };

  const handleSaveCardModal = async () => {
    if (editingCard) {
      setCardBusy(true);
      try {
        const res = await apiFetch<{ success: boolean; saved_cards?: SavedBankMethod[] }>(
          `/api/wallet/cards/${encodeURIComponent(editingCard.id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              label: cardLabelInput.trim() || editingCard.bank_name,
              holder_name: cardHolderInput.trim(),
              is_default: cardMakeDefault,
            }),
          }
        );
        if (res?.success && Array.isArray(res.saved_cards)) {
          updateSavedCardsState(res.saved_cards);
          setCardModalOpen(false);
          setEditingCard(null);
          notify('اطلاعات کارت / شبا با موفقیت ویرایش شد', 'success');
        }
      } catch (err: any) {
        notify(err?.message || 'خطا در ویرایش کارت بانکی', 'error');
      } finally {
        setCardBusy(false);
      }
      return;
    }

    const check = validateIranianPayoutDestination(cardNumberInput);
    if (!check.valid || !check.normalized) {
      notify(check.error || 'شماره کارت یا شبا معتبر نیست', 'error');
      return;
    }
    setCardBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; card?: SavedBankMethod; saved_cards?: SavedBankMethod[] }>(
        '/api/wallet/cards',
        {
          method: 'POST',
          body: JSON.stringify({
            number: check.normalized,
            label: cardLabelInput.trim() || undefined,
            holder_name: cardHolderInput.trim() || undefined,
            is_default: cardMakeDefault,
          }),
        }
      );
      if (res?.success && Array.isArray(res.saved_cards)) {
        updateSavedCardsState(res.saved_cards);
        setCardModalOpen(false);
        setCardNumberInput('');
        setCardLabelInput('');
        if (reopenWithdrawAfterCardAdd && res.card) {
          setRefInput(res.card.type === 'card' ? formatIranianCard(res.card.number) : res.card.number);
          setModalMode('withdraw');
        }
        setReopenWithdrawAfterCardAdd(false);
        notify('شماره کارت / شبا با موفقیت به کیف پول اضافه شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ذخیره شماره کارت یا شبا', 'error');
    } finally {
      setCardBusy(false);
    }
  };

  const handleSetDefaultCard = async (cardId: string) => {
    setCardBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; saved_cards?: SavedBankMethod[] }>(
        `/api/wallet/cards/${encodeURIComponent(cardId)}/default`,
        { method: 'PATCH' }
      );
      if (res?.success && Array.isArray(res.saved_cards)) {
        updateSavedCardsState(res.saved_cards);
        notify('روش تسویه پیش‌فرض تغییر یافت', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در تنظیم کارت پیش‌فرض', 'error');
    } finally {
      setCardBusy(false);
    }
  };

  const handleDeleteSavedCard = async (cardId: string) => {
    setCardBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; saved_cards?: SavedBankMethod[] }>(
        `/api/wallet/cards/${encodeURIComponent(cardId)}`,
        { method: 'DELETE' }
      );
      if (res?.success && Array.isArray(res.saved_cards)) {
        updateSavedCardsState(res.saved_cards);
        setConfirmDeleteCardId(null);
        notify('کارت / شبا از کیف پول حذف شد', 'info');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در حذف کارت / شبا', 'error');
    } finally {
      setCardBusy(false);
    }
  };

  const handleSlipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlip(true);
    try {
      const uploadedUrl = await uploadMediaFile(file, file.name || 'slip-receipt.webp');
      setSlipImageUrl(uploadedUrl);
      notify('تصویر فیش با موفقیت بارگذاری شد', 'success');
    } catch (err: any) {
      notify(err?.message || 'خطا در بارگذاری تصویر فیش', 'error');
    } finally {
      setUploadingSlip(false);
      if (slipFileInputRef.current) slipFileInputRef.current.value = '';
    }
  };

  const handleWalletSubmit = async () => {
    const amt = Number(normalizeDigits(amountInput).replace(/[^0-9]/g, ''));
    if (!amt || amt < 10000) {
      notify('حداقل مبلغ تراکنش ۱۰,۰۰۰ تومان است', 'error');
      return;
    }
    if (modalMode === 'withdraw' && user?.is_withdraw_locked) {
      notify('برداشت وجه برای حساب شما محدود (قفل) شده است', 'error');
      return;
    }
    if (modalMode === 'withdraw' && dailyWithdrawLimit > 0 && todayWithdrawn + amt > dailyWithdrawLimit) {
      const remaining = Math.max(0, dailyWithdrawLimit - todayWithdrawn);
      notify(
        `سقف برداشت روزانه شما ${dailyWithdrawLimit.toLocaleString()} تومان است (باقیمانده امروز: ${remaining.toLocaleString()} تومان)`,
        'error'
      );
      return;
    }
    if (modalMode === 'withdraw' && amt > availableBalance) {
      notify('موجودی قابل برداشت کافی نیست', 'error');
      return;
    }
    let normalizedDest = refInput.trim();
    const cleanReceiptText = receiptText.trim();
    if (modalMode === 'deposit') {
      if (cleanReceiptText.length < 3 && !slipImageUrl) {
        notify('لطفاً تصویر فیش واریزی را پیوست کنید یا متن رسید را بنویسید', 'error');
        return;
      }
      if (sourceCardInput.trim() && sourceCardValidation && !sourceCardValidation.valid) {
        notify(sourceCardValidation.error || 'شماره کارت مبدأ معتبر نیست', 'error');
        return;
      }
    }
    if (modalMode === 'withdraw') {
      const destCheck = validateIranianPayoutDestination(refInput);
      if (!destCheck.valid) {
        notify(destCheck.error || 'شماره شبا یا کارت مقصد معتبر نیست', 'error');
        return;
      }
      normalizedDest = destCheck.normalized || normalizedDest;
    }

    const matchedCard =
      modalMode === 'withdraw' ? savedCards.find((c) => String(c.number) === normalizedDest) : undefined;

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        success: boolean;
        request?: any;
        pending_withdraw_total?: number;
        saved_cards?: SavedBankMethod[];
        card_saved?: boolean;
      }>('/api/wallet/requests', {
        method: 'POST',
        body: JSON.stringify({
          type: modalMode,
          amount: amt,
          ref_code: modalMode === 'withdraw' ? normalizedDest : undefined,
          receipt_text: modalMode === 'deposit' && cleanReceiptText ? cleanReceiptText : undefined,
          card_id: matchedCard?.id,
          holder_name: matchedCard?.holder_name || user?.full_name || undefined,
          save_card: modalMode === 'withdraw' && isWithdrawDestNew && saveCardOnWithdraw,
          source_card:
            modalMode === 'deposit' && sourceCardInput.trim()
              ? normalizeDigits(sourceCardInput).replace(/[^0-9]/g, '')
              : undefined,
          slip_image_url: modalMode === 'deposit' && slipImageUrl ? slipImageUrl : undefined,
        })
      });
      if (res.success && res.request) {
        const mapped = { ...res.request, ref: res.request.ref_code || res.request.ref };
        setHistory((prev) => [mapped, ...prev.filter((h) => h.id !== mapped.id)]);
        if (modalMode === 'withdraw') {
          setUser((prev: any) => {
            if (!prev) return prev;
            const next = {
              ...prev,
              pending_withdraw_total: Number(res.pending_withdraw_total ?? Number(prev.pending_withdraw_total ?? 0) + amt),
              ...(Array.isArray(res.saved_cards) ? { saved_cards: res.saved_cards } : {}),
            };
            try {
              localStorage.setItem('mianji_mock_user', JSON.stringify(next));
            } catch {}
            return next;
          });
        }
        notify(
          modalMode === 'deposit'
            ? 'فیش واریزی ثبت و برای تایید دستی مدیریت ارسال شد'
            : res.card_saved
            ? 'درخواست تسویه ثبت شد و کارت مقصد در کیف پول شما ذخیره گردید'
            : 'درخواست تسویه حساب ثبت و مبلغ آن تا زمان واریز رزرو شد',
          'success'
        );
        setAmountInput('');
        setRefInput('');
        setReceiptText('');
        setSourceCardInput('');
        setSlipImageUrl('');
        setModalMode(null);
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت درخواست مالی', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async (reqId: string) => {
    setCancellingId(reqId);
    try {
      const res = await apiFetch<{
        success: boolean;
        request?: any;
        balances?: { wallet_balance: number; escrow_locked_balance: number; pending_withdraw_total?: number };
      }>(`/api/wallet/requests/${encodeURIComponent(reqId)}/cancel`, {
        method: 'POST',
      });
      if (res.success && res.request) {
        setHistory((prev) => prev.map((h) => (String(h.id) === String(reqId) ? { ...h, ...res.request } : h)));
        if (res.balances) {
          const b = res.balances;
          setUser((prev: any) => {
            if (!prev) return prev;
            const next = {
              ...prev,
              wallet_balance: Number(b.wallet_balance ?? prev.wallet_balance ?? 0),
              escrow_locked_balance: Number(b.escrow_locked_balance ?? prev.escrow_locked_balance ?? 0),
              pending_withdraw_total: Number(b.pending_withdraw_total ?? 0),
            };
            localStorage.setItem('mianji_mock_user', JSON.stringify(next));
            return next;
          });
        }
        notify('درخواست با موفقیت لغو و اعتبار رزروشده آزاد شد', 'info');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در لغو درخواست', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  const copyDestinationText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      notify(`${label} کپی شد`, 'success');
    } catch {
      notify('امکان کپی خودکار وجود ندارد', 'error');
    }
  };

  const allLedgerEntries = React.useMemo(() => {
    const approvedRequestIds = new Set(
      history.filter((r) => r.status === 'approved' || r.status === 'completed').map((r) => String(r.id))
    );

    const reqItems = history.map((r) => ({
      id: `req_${r.id}`,
      rawId: String(r.id),
      source: 'request',
      type: r.type as string,
      amount: Number(r.amount || 0),
      status: r.status || 'pending',
      title: r.type === 'deposit' ? 'شارژ کیف پول (درخواست)' : 'درخواست تسویه حساب',
      subtitle:
        r.type === 'withdraw' && r.bank_name
          ? `${r.bank_name} • ${r.ref_code || r.ref}`
          : r.receipt_text || r.document_note || r.ref_code || r.ref || (r.slip_image_url ? 'فیش تصویری پیوست‌شده' : `شناسه: ${r.id}`),
      contractId: undefined as string | undefined,
      bank_name: r.bank_name,
      holder_name: r.holder_name,
      ref_code: r.ref_code || r.ref,
      payout_kind: r.payout_kind,
      isPositive: r.type === 'deposit',
      timestamp: toMillis(r.created_at || r.createdAt),
      rawDate: r.created_at || r.createdAt,
    }));

    const txItems = ledgerTxs
      .filter((t) => {
        if ((t.type === 'deposit' || t.type === 'withdraw') && t.contract_id && approvedRequestIds.has(String(t.contract_id))) {
          return false;
        }
        return true;
      })
      .map((t) => {
        const cidMatch = typeof t.contract_id === 'string' && t.contract_id.startsWith('M-') ? t.contract_id : undefined;
        const isPos = t.type === 'deposit' || t.type === 'escrow_release' || t.type === 'admin_credit';
        const title =
          t.type === 'escrow_lock'
            ? 'قفل وجه در امانت معامله'
            : t.type === 'escrow_release'
            ? 'آزادسازی و واریز وجه معامله'
            : t.type === 'platform_fee'
            ? 'کارمزد حفاظت میانجی'
            : t.type === 'deposit'
            ? 'شارژ مستقیم کیف پول'
            : t.type === 'withdraw'
            ? 'برداشت و تسویه بانکی'
            : t.type === 'admin_credit'
            ? 'افزایش اعتبار سیستمی'
            : 'تراکنش مالی';

        return {
          id: `tx_${t.id}`,
          source: 'ledger',
          type: t.type as string,
          amount: Number(t.amount || 0),
          status: t.status || 'completed',
          title,
          subtitle: t.description || (cidMatch ? `قرارداد ${cidMatch}` : t.contract_id || t.id),
          contractId: cidMatch,
          isPositive: isPos,
          timestamp: toMillis(t.createdAt || t.created_at),
          rawDate: t.createdAt || t.created_at,
        };
      });

    return [...reqItems, ...txItems].sort((a, b) => b.timestamp - a.timestamp);
  }, [history, ledgerTxs]);

  const txTotals = React.useMemo(() => {
    let inflows = 0;
    let outflows = 0;
    for (const tx of allLedgerEntries) {
      if (tx.status === 'rejected' || tx.status === 'cancelled') continue;
      if (tx.type === 'deposit' || tx.type === 'escrow_release' || tx.type === 'admin_credit') {
        if (tx.status === 'completed' || tx.status === 'approved') inflows += tx.amount;
      } else if (tx.type === 'withdraw' || tx.type === 'escrow_lock' || tx.type === 'platform_fee') {
        outflows += tx.amount;
      }
    }
    return { inflows, outflows };
  }, [allLedgerEntries]);

  const unifiedEntries = React.useMemo(() => {
    const q = normalizeDigits(txSearch).toLowerCase();
    return allLedgerEntries.filter((tx) => {
      if (historyFilter === 'deposits' && tx.type !== 'deposit' && tx.type !== 'admin_credit') return false;
      if (historyFilter === 'withdraws' && tx.type !== 'withdraw') return false;
      if (historyFilter === 'escrow' && tx.type !== 'escrow_lock' && tx.type !== 'escrow_release' && tx.type !== 'platform_fee') return false;
      if (!q) return true;
      return (
        tx.title.toLowerCase().includes(q) ||
        String(tx.subtitle || '').toLowerCase().includes(q) ||
        String(tx.amount || '').includes(q)
      );
    });
  }, [allLedgerEntries, historyFilter, txSearch]);

  const savedOnlyCards = savedCards.filter((c) => c.type === 'card');

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 max-w-2xl mx-auto pb-24">
      <div className="flex items-center justify-between px-1">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white">کیف پول من</h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">مدیریت موجودی، کارت‌های بانکی و تسویه حساب</p>
        </div>
        <div className="w-10 h-10 bg-emerald-500/10 text-emerald-500 rounded-xl flex items-center justify-center border border-emerald-500/20">
          <Wallet size={20} />
        </div>
      </div>

      <EscrowBalanceCard
        availableBalance={availableBalance}
        lockedBalance={lockedBalance}
        pendingWithdrawTotal={pendingWithdrawTotal}
        walletBalance={walletBalance}
        onDeposit={() => {
          setRefInput('');
          setReceiptText('');
          setSourceCardInput('');
          setModalMode('deposit');
        }}
        onWithdraw={() => {
          const def = savedCards.find((c) => c.is_default) || savedCards[0];
          setRefInput(def ? (def.type === 'card' ? formatIranianCard(def.number) : def.number) : '');
          setSaveCardOnWithdraw(true);
          setModalMode('withdraw');
        }}
      />

      {/* Saved Bank Cards & Sheba Management inside Wallet */}
      <div className="card-obsidian rounded-[1.75rem] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
              <CreditCard size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">کارت‌ها و شباهای بانکی من</h3>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] text-[10px] font-black text-slate-500 dark:text-slate-300 tabular-nums">
                  {savedCards.length} / 10
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                ثبت و مدیریت شماره کارت شتاب یا شبای بانکی برای تسویه سریع و واریز آسان
              </p>
            </div>
          </div>
          {savedCards.length < 10 && (
            <button
              type="button"
              onClick={() => openAddCardModal(false)}
              className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black flex items-center gap-1.5 shadow-sm shadow-blue-600/20 active:scale-95 transition-all shrink-0"
            >
              <Plus size={14} />
              <span>افزودن کارت</span>
            </button>
          )}
        </div>

        {savedCards.length === 0 ? (
          <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#0e1420] border border-dashed border-slate-200 dark:border-white/[0.1] text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-600/10 text-blue-500 mx-auto flex items-center justify-center">
              <CreditCard size={20} />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-black text-slate-800 dark:text-slate-100">هنوز شماره کارت یا شبای بانکی ثبت نکرده‌اید</p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                با ثبت کارت بانکی ۱۶ رقمی یا شماره شبا (IR)، هنگام درخواست تسویه نیازی به وارد کردن مجدد اطلاعات بانکی نخواهید داشت.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAddCardModal(false)}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black inline-flex items-center gap-1.5 active:scale-95 transition-all"
            >
              <Plus size={14} />
              <span>ثبت اولین کارت یا شبا</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {savedCards.map((card) => {
              const displayFormatted =
                card.type === 'card'
                  ? formatIranianCard(card.number)
                  : formatShebaDisplay(card.number);
              const isConfirmingDel = confirmDeleteCardId === card.id;
              return (
                <div
                  key={card.id}
                  className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                    card.is_default
                      ? 'bg-gradient-to-br from-blue-600/12 via-blue-500/5 to-transparent border-blue-500/45 shadow-sm'
                      : 'bg-slate-50/90 dark:bg-[#0e1420] border-slate-200/80 dark:border-white/[0.08]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-2 py-0.5 rounded-md bg-white/90 dark:bg-white/[0.07] border border-slate-200/70 dark:border-white/[0.08] text-[10px] font-black text-slate-800 dark:text-white truncate">
                          {card.bank_name || (card.type === 'sheba' ? 'حساب شبا' : 'کارت بانکی')}
                        </span>
                        <span className="text-[9px] font-bold text-slate-400 shrink-0">
                          {card.type === 'sheba' ? 'شبا' : 'شتاب'}
                        </span>
                      </div>
                      {card.is_default && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[9px] font-black shrink-0">
                          کارت پیش‌فرض
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-white/80 dark:bg-[#131924] rounded-xl px-2.5 py-2 border border-slate-200/70 dark:border-white/[0.07]">
                      <span
                        dir="ltr"
                        className="font-mono text-xs font-black tracking-wide text-slate-900 dark:text-white tabular-nums truncate"
                      >
                        {displayFormatted}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyDestinationText(card.number, card.type === 'sheba' ? 'شماره شبا' : 'شماره کارت')}
                        className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-white/[0.07] hover:bg-blue-600 hover:text-white text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors"
                        title="کپی شماره"
                      >
                        <Copy size={12} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] px-0.5">
                      <span className="font-bold text-slate-600 dark:text-slate-300 truncate">
                        {card.holder_name ? `به نام: ${card.holder_name}` : card.label}
                      </span>
                      {card.holder_name && card.label && card.label !== card.bank_name && (
                        <span className="text-slate-400 truncate max-w-[45%]">{card.label}</span>
                      )}
                    </div>
                  </div>

                  {isConfirmingDel ? (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-rose-500/20">
                      <span className="text-[10px] font-black text-rose-500">کارت حذف شود؟</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={cardBusy}
                          onClick={() => handleDeleteSavedCard(card.id)}
                          className="h-7 px-2.5 rounded-lg bg-rose-600 text-white text-[10px] font-black disabled:opacity-50"
                        >
                          حذف قطعی
                        </button>
                        <button
                          type="button"
                          disabled={cardBusy}
                          onClick={() => setConfirmDeleteCardId(null)}
                          className="h-7 px-2.5 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[10px] font-black"
                        >
                          انصراف
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => {
                          setRefInput(card.type === 'card' ? formatIranianCard(card.number) : card.number);
                          setSaveCardOnWithdraw(false);
                          setModalMode('withdraw');
                        }}
                        className="h-7 px-2.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-600 hover:text-white text-emerald-600 dark:text-emerald-400 text-[10px] font-black transition-colors"
                      >
                        برداشت به این حساب
                      </button>
                      <div className="flex items-center gap-1">
                        {!card.is_default && (
                          <button
                            type="button"
                            disabled={cardBusy}
                            onClick={() => handleSetDefaultCard(card.id)}
                            className="h-7 px-2 rounded-lg bg-white dark:bg-white/[0.07] border border-slate-200 dark:border-white/[0.08] text-[10px] font-black text-blue-600 dark:text-blue-300 hover:bg-blue-600 hover:text-white transition-colors"
                          >
                            پیش‌فرض
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={cardBusy}
                          onClick={() => openEditCardModal(card)}
                          className="w-7 h-7 rounded-lg bg-white dark:bg-white/[0.07] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:text-blue-500 flex items-center justify-center"
                          title="ویرایش عنوان / نام صاحب کارت"
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={cardBusy}
                          onClick={() => setConfirmDeleteCardId(card.id)}
                          className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-600 hover:text-white flex items-center justify-center transition-colors"
                          title="حذف کارت"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Always-Visible Transaction & Ledger History */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">سابقه تراکنش‌ها و گردش حساب</h3>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">تمام واریزها، تسویه‌ها و عملیات قفل و آزادسازی امانی</p>
          </div>
          <span className="text-[11px] font-black text-slate-500 dark:text-slate-300 tabular-nums">
            {allLedgerEntries.length} تراکنش
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3.5 card-obsidian flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300 whitespace-nowrap">مجموع واریز و دریافت</span>
            <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0" dir="ltr">
              +{txTotals.inflows.toLocaleString()} تومان
            </span>
          </div>
          <div className="p-3.5 card-obsidian flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300 whitespace-nowrap">برداشت و قفل امانی</span>
            <span className="text-xs font-black text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap shrink-0" dir="ltr">
              -{txTotals.outflows.toLocaleString()} تومان
            </span>
          </div>
        </div>

        <div className="p-3 card-obsidian space-y-2.5">
          <div className="relative">
            <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={txSearch}
              onChange={(e) => setTxSearch(e.target.value)}
              placeholder="جستجو در کد پیگیری، شناسه قرارداد (#M-...) یا مبلغ..."
              className="input-refined !h-10 pr-9 pl-7 text-[14px]"
            />
            {txSearch && (
              <button
                type="button"
                onClick={() => setTxSearch('')}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white p-1"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
            {[
              { id: 'all', label: 'همه' },
              { id: 'deposits', label: 'واریزها' },
              { id: 'withdraws', label: 'تسویه و برداشت' },
              { id: 'escrow', label: 'امانی قراردادها' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setHistoryFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-black transition-colors whitespace-nowrap shrink-0 ${
                  historyFilter === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="card-obsidian rounded-[1.75rem] divide-y divide-slate-100 dark:divide-white/10 overflow-hidden">
          {unifiedEntries.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CreditCard size={24} className="mx-auto text-slate-400 dark:text-slate-500" />
              <p className="text-xs font-black text-slate-700 dark:text-slate-200">
                {allLedgerEntries.length === 0 ? 'هنوز تراکنش مالی در این حساب ثبت نشده است' : 'تراکنشی مطابق جستجو یا فیلتر فعلی پیدا نشد'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {allLedgerEntries.length === 0
                  ? 'با شارژ کیف پول، ثبت تسویه یا قفل امن وجه در قراردادها، جزئیات گردش حساب اینجا نمایش داده می‌شود.'
                  : 'فیلتر دسته یا متن جستجو را تغییر دهید.'}
              </p>
            </div>
          ) : (
            unifiedEntries.map((tx: any) => {
              const isOk = tx.status === 'completed' || tx.status === 'approved';
              const isRejected = tx.status === 'rejected';
              const isCancelled = tx.status === 'cancelled';
              const isPendingReq = tx.source === 'request' && tx.status === 'pending';
              const isLock = tx.type === 'escrow_lock';
              return (
                <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs font-black text-slate-900 dark:text-white">{tx.title}</p>
                      <span
                        className={`text-xs font-black tabular-nums whitespace-nowrap ${
                          isLock
                            ? 'text-amber-600 dark:text-amber-300'
                            : tx.isPositive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                        dir="ltr"
                      >
                        {tx.isPositive ? '+' : '-'}{Number(tx.amount).toLocaleString()} تومان
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-300 leading-relaxed">{tx.subtitle}</p>
                    <div className="flex items-center gap-2 text-[9px] text-slate-400 tabular-nums">
                      {tx.rawDate && <span>{formatDateTimeFa(tx.rawDate)}</span>}
                      {tx.contractId && onOpenContract && (
                        <button
                          type="button"
                          onClick={() => onOpenContract(tx.contractId)}
                          className="text-blue-600 dark:text-blue-300 font-black hover:underline"
                        >
                          مشاهده قرارداد {tx.contractId}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isPendingReq && tx.rawId && (
                      <button
                        type="button"
                        disabled={cancellingId === tx.rawId}
                        onClick={() => setPendingCancelReq(tx)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-[10px] font-black transition-colors disabled:opacity-50"
                      >
                        {cancellingId === tx.rawId ? '...' : 'لغو درخواست'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPrintReceipt({
                          id: tx.rawId || tx.id,
                          title: tx.title,
                          subtitle: tx.subtitle,
                          type: tx.type,
                          amount: Number(tx.amount || 0),
                          status: tx.status,
                          isPositive: tx.isPositive,
                          rawDate: tx.rawDate,
                          contractId: tx.contractId,
                          bank_name: tx.bank_name,
                          holder_name: tx.holder_name,
                          ref_code: tx.ref_code,
                          payout_kind: tx.payout_kind,
                          user_name: user?.full_name,
                          user_id: user?.id,
                          user_phone: user?.phone_number,
                        })
                      }
                      title="مشاهده و چاپ رسید رسمی"
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.08] hover:bg-blue-600 hover:text-white text-slate-700 dark:text-slate-200 text-[10px] font-black flex items-center gap-1 transition-colors"
                    >
                      <Printer size={12} />
                      <span className="hidden sm:inline">رسید</span>
                    </button>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${
                        isLock
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                          : isOk
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : isRejected
                          ? 'bg-rose-500/15 text-rose-500'
                          : isCancelled
                          ? 'bg-slate-200/80 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                          : 'bg-amber-500/15 text-amber-500'
                      }`}
                    >
                      {isLock ? 'قفل در امانت' : isOk ? 'تایید شد' : isRejected ? 'رد شد' : isCancelled ? 'لغو شد' : 'در حال بررسی'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Add / Edit Bank Card or Sheba Modal inside Wallet */}
      <AnimatePresence>
        {cardModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !cardBusy && setCardModalOpen(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-md z-[550] flex items-center justify-center p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-3xl p-6 space-y-4 relative shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <button
                type="button"
                onClick={() => {
                  setCardModalOpen(false);
                  setEditingCard(null);
                  setReopenWithdrawAfterCardAdd(false);
                }}
                className="absolute top-5 left-5 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white"
              >
                <X size={18} />
              </button>

              <div className="text-right space-y-1 pt-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {editingCard ? 'ویرایش مشخصات کارت / شبا' : 'افزودن شماره کارت یا شبا'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-300">
                  {editingCard
                    ? 'عنوان نمایشی، نام صاحب حساب و وضعیت پیش‌فرض را تغییر دهید'
                    : 'شماره کارت ۱۶ رقمی شتاب یا شبای ۲۴ رقمی (IR...) متعلق به خودتان را وارد کنید'}
                </p>
              </div>

              <div className="space-y-3 text-right">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300 px-1">
                    شماره کارت ۱۶ رقمی یا شماره شبا (IR)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    disabled={Boolean(editingCard)}
                    value={cardNumberInput}
                    onChange={(e) => setCardNumberInput(formatCardInputLive(e.target.value))}
                    placeholder="6037-9911-2233-4457  یا  IR..."
                    className="input-refined text-center font-mono tabular-nums text-[14px] disabled:opacity-65"
                  />
                  {!editingCard && cardInputValidation && (
                    <p className={`text-[10px] font-bold text-center ${cardInputValidation.valid ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {cardInputValidation.valid
                        ? `${cardInputValidation.kind === 'sheba' ? 'شماره شبا معتبر است' : 'شماره کارت معتبر است'}${
                            detectIranianBankName(cardInputValidation.normalized || '')
                              ? ` (${detectIranianBankName(cardInputValidation.normalized || '')})`
                              : ''
                          }`
                        : cardInputValidation.error}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300 px-1">
                    نام و نام خانوادگی صاحب کارت / حساب
                  </label>
                  <input
                    type="text"
                    value={cardHolderInput}
                    onChange={(e) => setCardHolderInput(e.target.value)}
                    placeholder="مثلاً علی محمدی (به نام خودتان)"
                    className="input-refined text-[14px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300 px-1">
                    عنوان دلخواه (اختیاری)
                  </label>
                  <input
                    type="text"
                    value={cardLabelInput}
                    onChange={(e) => setCardLabelInput(e.target.value)}
                    placeholder="مثلاً کارت اصلی، کارت حقوق یا بانک ملت"
                    className="input-refined text-[14px]"
                  />
                </div>

                <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-[#0e1420] border border-slate-200/80 dark:border-white/[0.08] cursor-pointer">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    انتخاب به‌عنوان کارت پیش‌فرض برداشت وجه
                  </span>
                  <input
                    type="checkbox"
                    checked={cardMakeDefault}
                    onChange={(e) => setCardMakeDefault(e.target.checked)}
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={cardBusy || (!editingCard && !cardInputValidation?.valid)}
                onClick={handleSaveCardModal}
                className="w-full h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs shadow-lg shadow-blue-600/20 active:scale-95 transition-all disabled:opacity-50"
              >
                {cardBusy
                  ? 'در حال ذخیره...'
                  : editingCard
                  ? 'ذخیره تغییرات کارت'
                  : 'ثبت کارت در کیف پول'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {modalMode && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-md z-[500] flex items-center justify-center p-6">
            <div className="w-full max-w-sm bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-3xl p-7 space-y-4 relative shadow-2xl dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)] max-h-[90vh] overflow-y-auto">
              <button
                onClick={() => {
                  setModalMode(null);
                  setSlipImageUrl('');
                  setSourceCardInput('');
                }}
                className="absolute top-5 left-5 w-10 h-10 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white"
              >
                <X size={20} />
              </button>
              <div className="text-center pt-3">
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {modalMode === 'deposit' ? 'واریز کارت‌به‌کارت و ارسال فیش' : 'درخواست تسویه حساب'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-300 mt-1">
                  {modalMode === 'deposit'
                    ? 'مبلغ را وارد کنید و سپس رسید تصویری یا متنی خود را ارسال نمایید'
                    : `حداکثر قابل برداشت: ${availableBalance.toLocaleString()} تومان`}
                </p>
              </div>
              {modalMode === 'deposit' && (
                platformLimits?.deposit_card_number ? (
                  <div className="p-3.5 rounded-2xl bg-blue-600/10 border border-blue-500/25 space-y-2 text-right">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-blue-600 dark:text-blue-300">حساب مقصد واریز (کارت‌به‌کارت)</span>
                      {(platformLimits.deposit_bank_name || detectIranianBankName(platformLimits.deposit_card_number)) && (
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          {platformLimits.deposit_bank_name || detectIranianBankName(platformLimits.deposit_card_number)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 bg-white/80 dark:bg-[#0e1420] rounded-xl px-3 py-2 border border-slate-200/80 dark:border-white/[0.08]">
                      <span dir="ltr" className="font-sans text-sm font-black tracking-wider text-slate-900 dark:text-white tabular-nums">
                        {formatIranianCard(platformLimits.deposit_card_number)}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyDestinationText(String(platformLimits.deposit_card_number).replace(/[^0-9]/g, ''), 'شماره کارت مقصد')}
                        className="h-7 px-2.5 rounded-lg bg-blue-600 text-white text-[10px] font-black flex items-center gap-1 shrink-0 active:scale-95"
                      >
                        <Copy size={11} /> کپی کارت
                      </button>
                    </div>
                    {platformLimits.deposit_card_holder && (
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        به نام: <span className="font-black">{platformLimits.deposit_card_holder}</span>
                      </p>
                    )}
                    {platformLimits.deposit_sheba && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span dir="ltr" className="font-sans text-[11px] text-slate-600 dark:text-slate-300 truncate tabular-nums">
                          {platformLimits.deposit_sheba}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyDestinationText(String(platformLimits.deposit_sheba), 'شماره شبا')}
                          className="text-[10px] font-black text-blue-600 dark:text-blue-400 shrink-0 hover:underline"
                        >
                          کپی شبا
                        </button>
                      </div>
                    )}
                    {platformLimits.deposit_note && (
                      <p className="text-[10px] text-slate-500 dark:text-slate-300 leading-relaxed">{platformLimits.deposit_note}</p>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-700 dark:text-amber-300 font-bold leading-relaxed text-right">
                    شماره کارت مقصد هنوز در تنظیمات مدیریت ثبت نشده است. لطفاً پیش از واریز، شماره کارت را از پشتیبانی دریافت کنید.
                  </div>
                )
              )}
              <div className="grid grid-cols-2 gap-2">
                {[500000, 1000000, 5000000, 10000000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountInput(String(preset))}
                    className="py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-blue-600 hover:text-white text-[10px] font-black text-slate-700 dark:text-slate-200 tabular-nums transition-all"
                  >
                    {preset.toLocaleString()} تومان
                  </button>
                ))}
              </div>
              <div className="space-y-3">
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="مبلغ به تومان (مثلا 500000)"
                  value={amountInput}
                  onChange={(e) => setAmountInput(normalizeDigits(e.target.value).replace(/[^0-9]/g, ''))}
                  className="input-refined text-center font-sans tabular-nums"
                />
                {modalMode === 'withdraw' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[10px] font-black text-slate-500 dark:text-slate-300">
                        {savedCards.length > 0 ? 'انتخاب سریع از کارت‌ها و شباهای من:' : 'کارت یا شبای مقصد:'}
                      </span>
                      {savedCards.length < 10 && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalMode(null);
                            openAddCardModal(true);
                          }}
                          className="text-[10px] font-black text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
                        >
                          <Plus size={11} /> افزودن کارت
                        </button>
                      )}
                    </div>
                    {savedCards.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {savedCards.map((card) => {
                          const selected =
                            normalizeDigits(refInput).replace(/[^A-Za-z0-9]/g, '').toUpperCase() === card.number;
                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() =>
                                setRefInput(card.type === 'card' ? formatIranianCard(card.number) : card.number)
                              }
                              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black border transition-all flex items-center gap-1.5 ${
                                selected
                                  ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                                  : 'bg-slate-50 dark:bg-[#18202e] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.08] hover:border-blue-500/50'
                              }`}
                            >
                              <CreditCard size={12} />
                              <span>{card.bank_name || card.label}</span>
                              <span dir="ltr" className="font-sans tabular-nums opacity-85">
                                {card.type === 'sheba' ? `...${card.number.slice(-6)}` : `...${card.number.slice(-4)}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                {modalMode === 'withdraw' && (
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="شماره شبا (IR...) یا کارت ۱۶ رقمی"
                    value={refInput}
                    onChange={(e) => setRefInput(formatCardInputLive(e.target.value))}
                    className="input-refined text-center font-sans tabular-nums"
                  />
                )}
                {modalMode === 'deposit' && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => setDepositReceiptMode('image')}
                        className={`h-9 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
                          depositReceiptMode === 'image'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <ImageIcon size={13} />
                        رسید تصویری
                      </button>
                      <button
                        type="button"
                        onClick={() => setDepositReceiptMode('text')}
                        className={`h-9 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
                          depositReceiptMode === 'text'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <FileText size={13} />
                        رسید متنی
                      </button>
                    </div>

                    {depositReceiptMode === 'text' && (
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300 block px-1">
                          متن رسید یا پیامک بانکی واریز:
                        </span>
                        <textarea
                          rows={3}
                          value={receiptText}
                          onChange={(e) => setReceiptText(e.target.value)}
                          placeholder="متن پیامک بانکی یا توضیحات رسید واریز را اینجا بنویسید..."
                          className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.08] font-sans text-[13px] font-medium text-slate-900 dark:text-white outline-none focus:border-blue-500 resize-none leading-relaxed"
                        />
                      </div>
                    )}
                  </div>
                )}
                {modalMode === 'withdraw' && payoutCheck && (
                  <p className={`text-[10px] font-bold text-center ${payoutCheck.valid ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {payoutCheck.valid
                      ? `${payoutCheck.kind === 'sheba' ? 'شماره شبا معتبر است' : 'شماره کارت بانکی معتبر است'}${
                          detectIranianBankName(payoutCheck.normalized || '')
                            ? ` (${detectIranianBankName(payoutCheck.normalized || '')})`
                            : ''
                        }`
                      : payoutCheck.error}
                  </p>
                )}
                {modalMode === 'withdraw' && isWithdrawDestNew && savedCards.length < 10 && (
                  <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-500/10 border border-blue-500/20 cursor-pointer">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      ذخیره این کارت/شبا در کیف پول برای برداشت‌های بعدی
                    </span>
                    <input
                      type="checkbox"
                      checked={saveCardOnWithdraw}
                      onChange={(e) => setSaveCardOnWithdraw(e.target.checked)}
                      className="w-4 h-4 accent-blue-600 rounded"
                    />
                  </label>
                )}
                {modalMode === 'deposit' && (
                  <div className="space-y-2.5">
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300 block px-1">
                        کارت مبدأ واریز (اختیاری — برای تطبیق سریع‌تر فیش):
                      </span>
                      {savedOnlyCards.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {savedOnlyCards.map((card) => {
                            const selected =
                              normalizeDigits(sourceCardInput).replace(/[^0-9]/g, '') === card.number;
                            return (
                              <button
                                key={card.id}
                                type="button"
                                onClick={() => setSourceCardInput(formatIranianCard(card.number))}
                                className={`px-2 py-1 rounded-lg text-[10px] font-black border transition-all flex items-center gap-1 ${
                                  selected
                                    ? 'bg-blue-600 text-white border-blue-500'
                                    : 'bg-slate-50 dark:bg-[#18202e] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.08]'
                                }`}
                              >
                                <span>{card.bank_name}</span>
                                <span dir="ltr" className="tabular-nums">...{card.number.slice(-4)}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="۱۶ رقم یا ۴ رقم آخر کارت مبدأ (اختیاری)"
                        value={sourceCardInput}
                        onChange={(e) => setSourceCardInput(formatCardInputLive(e.target.value).slice(0, 19))}
                        className="input-refined text-center font-sans tabular-nums text-[13px]"
                      />
                      {sourceCardValidation && (
                        <p className={`text-[10px] font-bold text-center ${sourceCardValidation.valid ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {sourceCardValidation.valid
                            ? `کارت مبدأ معتبر${sourceCardValidation.bank ? ` (${sourceCardValidation.bank})` : ''}`
                            : sourceCardValidation.error}
                        </p>
                      )}
                    </div>
                    {depositReceiptMode === 'image' && (
                      <>
                        <input
                          ref={slipFileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleSlipUpload}
                          className="hidden"
                        />
                        {slipImageUrl ? (
                          <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
                            <img src={slipImageUrl} alt="تصویر فیش" className="w-14 h-10 rounded-xl object-cover shrink-0" />
                            <span className="text-[11px] font-bold text-emerald-500 flex-1">
                              {uploadingSlip ? 'در حال تغییر فیش...' : 'تصویر فیش پیوست شد'}
                            </span>
                            <button
                              type="button"
                              disabled={uploadingSlip}
                              onClick={() => slipFileInputRef.current?.click()}
                              className="h-8 px-2.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-black shrink-0 disabled:opacity-50"
                            >
                              تغییر فیش
                            </button>
                            <button
                              type="button"
                              disabled={uploadingSlip}
                              onClick={() => setSlipImageUrl('')}
                              className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0 disabled:opacity-50"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={uploadingSlip}
                            onClick={() => slipFileInputRef.current?.click()}
                            className="w-full h-14 rounded-2xl border border-dashed border-blue-400/50 dark:border-blue-400/35 bg-blue-500/5 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 hover:border-blue-500 transition-colors"
                          >
                            <ImageIcon size={16} className="text-blue-500" />
                            {uploadingSlip ? 'در حال فشرده‌سازی و آپلود...' : 'انتخاب و ارسال تصویر فیش واریزی'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
              <button
                onClick={handleWalletSubmit}
                disabled={
                  submitting ||
                  uploadingSlip ||
                  (modalMode === 'deposit' && receiptText.trim().length < 3 && !slipImageUrl)
                }
                className="w-full h-14 bg-blue-600 hover:bg-blue-700 text-white border border-white/15 rounded-2xl font-black shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)] active:scale-95 transition-all disabled:opacity-50"
              >
                {submitting ? 'در حال ثبت...' : modalMode === 'deposit' ? 'ارسال فیش برای تایید' : 'ثبت درخواست تسویه'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(pendingCancelReq)}
        title="لغو درخواست مالی"
        description={
          pendingCancelReq?.type === 'withdraw'
            ? 'با لغو این درخواست تسویه، عملیات واریز متوقف شده و مبلغ رزروشده به موجودی قابل برداشت شما بازمی‌گردد.'
            : 'آیا مطمئن هستید که می‌خواهید این درخواست شارژ کیف پول را لغو کنید؟'
        }
        previewText={
          pendingCancelReq
            ? `${pendingCancelReq.title} — مبلغ: ${Number(pendingCancelReq.amount || 0).toLocaleString()} تومان`
            : undefined
        }
        confirmLabel="بله، درخواست لغو شود"
        cancelLabel="انصراف"
        tone="danger"
        busy={Boolean(pendingCancelReq && cancellingId === pendingCancelReq.rawId)}
        onCancel={() => {
          if (!cancellingId) setPendingCancelReq(null);
        }}
        onConfirm={async () => {
          if (!pendingCancelReq?.rawId) return;
          await handleCancelRequest(pendingCancelReq.rawId);
          setPendingCancelReq(null);
        }}
      />

      <PrintableDocumentModal
        open={Boolean(printReceipt)}
        mode="receipt"
        receipt={printReceipt}
        currentUser={user}
        onClose={() => setPrintReceipt(null)}
      />
    </motion.div>
  );
}

function ProfileView({ user, setUser, contracts, setView, onLogout, onOpenModal, notify }: any) {
  const completedCount = (contracts || []).filter((c: any) => c.status === 'completed').length;
  const [recentReviews, setRecentReviews] = useState<DealReview[]>([]);
  const [ratingStats, setRatingStats] = useState({
    avg: Number(user?.rating_avg || 0),
    count: Number(user?.rating_count || 0),
  });

  // Profile Edit Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState(user?.full_name || '');
  const [editUsername, setEditUsername] = useState(user?.username || '');
  const [editAvatarUrl, setEditAvatarUrl] = useState(user?.avatar_url || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  // Saved Bank Cards/Sheba Modal State
  const [showCardsModal, setShowCardsModal] = useState(false);
  const [cardNumberInput, setCardNumberInput] = useState('');
  const [cardHolderInput, setCardHolderInput] = useState(user?.full_name || '');
  const [cardLabelInput, setCardLabelInput] = useState('');
  const [cardBusy, setCardBusy] = useState(false);
  const [pendingDeleteCard, setPendingDeleteCard] = useState<SavedBankMethod | null>(null);

  const savedCards: SavedBankMethod[] = Array.isArray(user?.saved_cards) ? user.saved_cards : [];

  const cardInputValidation = React.useMemo(
    () => (cardNumberInput.trim() ? validateIranianPayoutDestination(cardNumberInput) : null),
    [cardNumberInput]
  );

  useEffect(() => {
    setRatingStats({
      avg: Number(user?.rating_avg || 0),
      count: Number(user?.rating_count || 0),
    });
    if (!user?.id) return;
    apiFetch<{ success: boolean; rating_avg?: number; rating_count?: number; reviews?: DealReview[] }>(
      `/api/users/${encodeURIComponent(String(user.id))}/reviews`
    )
      .then((res) => {
        if (res.success) {
          setRatingStats({ avg: Number(res.rating_avg || 0), count: Number(res.rating_count || 0) });
          if (Array.isArray(res.reviews)) setRecentReviews(res.reviews);
        }
      })
      .catch(() => {});
  }, [user?.id, user?.rating_avg, user?.rating_count]);

  const openEditProfile = () => {
    setEditName(user?.full_name || '');
    setEditUsername(user?.username || '');
    setEditAvatarUrl(user?.avatar_url || '');
    setShowEditModal(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const url = await uploadMediaFile(file, file.name || 'avatar.webp');
      setEditAvatarUrl(url);
      notify?.('تصویر آواتار آماده ذخیره است', 'success');
    } catch (err: any) {
      notify?.(err?.message || 'خطا در آپلود آواتار', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    const cleanName = editName.trim();
    if (cleanName.length < 2) {
      notify?.('نام و نام خانوادگی باید حداقل ۲ کاراکتر باشد', 'error');
      return;
    }
    const cleanUsername = editUsername.trim().replace(/^@+/, '').toLowerCase();
    if (cleanUsername && !/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      notify?.('نام کاربری باید ۳ تا ۲۴ کاراکتر انگلیسی، عدد یا _ باشد', 'error');
      return;
    }

    setSavingProfile(true);
    try {
      const res = await apiFetch<{ success: boolean; user?: any }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: cleanName,
          username: cleanUsername || null,
          avatar_url: editAvatarUrl || '',
        }),
      });
      if (res?.success && res.user) {
        setUser?.((prev: any) => {
          const next = { ...prev, ...res.user };
          try {
            localStorage.setItem('mianji_mock_user', JSON.stringify(next));
          } catch {}
          return next;
        });
        setShowEditModal(false);
        notify?.('اطلاعات پروفایل با موفقیت ذخیره شد', 'success');
      }
    } catch (err: any) {
      notify?.(err?.message || 'خطا در ذخیره پروفایل', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddSavedCard = async () => {
    const check = validateIranianPayoutDestination(cardNumberInput);
    if (!check.valid || !check.normalized) {
      notify?.(check.error || 'شماره کارت یا شبا معتبر نیست', 'error');
      return;
    }
    setCardBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; saved_cards?: SavedBankMethod[] }>('/api/profile/cards', {
        method: 'POST',
        body: JSON.stringify({
          number: check.normalized,
          label: cardLabelInput.trim() || undefined,
          holder_name: cardHolderInput.trim() || undefined,
        }),
      });
      if (res?.success && Array.isArray(res.saved_cards)) {
        setUser?.((prev: any) => {
          const next = { ...prev, saved_cards: res.saved_cards };
          try {
            localStorage.setItem('mianji_mock_user', JSON.stringify(next));
          } catch {}
          return next;
        });
        setCardNumberInput('');
        setCardLabelInput('');
        notify?.('روش تسویه بانکی با موفقیت ذخیره شد', 'success');
      }
    } catch (err: any) {
      notify?.(err?.message || 'خطا در ذخیره شماره کارت یا شبا', 'error');
    } finally {
      setCardBusy(false);
    }
  };

  const handleSetDefaultCard = async (cardId: string) => {
    setCardBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; saved_cards?: SavedBankMethod[] }>(
        `/api/profile/cards/${encodeURIComponent(cardId)}/default`,
        { method: 'PATCH' }
      );
      if (res?.success && Array.isArray(res.saved_cards)) {
        setUser?.((prev: any) => {
          const next = { ...prev, saved_cards: res.saved_cards };
          try {
            localStorage.setItem('mianji_mock_user', JSON.stringify(next));
          } catch {}
          return next;
        });
        notify?.('روش تسویه پیش‌فرض تغییر یافت', 'success');
      }
    } catch (err: any) {
      notify?.(err?.message || 'خطا در تنظیم کارت پیش‌فرض', 'error');
    } finally {
      setCardBusy(false);
    }
  };

  const handleDeleteSavedCard = async (cardId: string) => {
    setCardBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; saved_cards?: SavedBankMethod[] }>(
        `/api/profile/cards/${encodeURIComponent(cardId)}`,
        { method: 'DELETE' }
      );
      if (res?.success && Array.isArray(res.saved_cards)) {
        setUser?.((prev: any) => {
          const next = { ...prev, saved_cards: res.saved_cards };
          try {
            localStorage.setItem('mianji_mock_user', JSON.stringify(next));
          } catch {}
          return next;
        });
        notify?.('کارت / شبا از حساب شما حذف شد', 'info');
      }
    } catch (err: any) {
      notify?.(err?.message || 'خطا در حذف کارت / شبا', 'error');
    } finally {
      setCardBusy(false);
    }
  };

  const profileMenu = [
    { icon: <Wallet size={16} />, label: 'مدیریت کیف پول', desc: 'شارژ و برداشت موجودی', action: () => setView('wallet') },
    {
      icon: <CreditCard size={16} />,
      label: 'کارت‌ها و شباهای بانکی',
      desc: 'مدیریت حساب‌های مقصد تسویه سریع',
      badge: savedCards.length > 0 ? `${savedCards.length} روش ثبت‌شده` : 'ثبت نشده',
      badgeColor: savedCards.length > 0 ? 'text-blue-500' : 'text-slate-400',
      action: () => setShowCardsModal(true),
    },
    {
      icon: <ShieldCheck size={16} />,
      label: 'احراز هویت (KYC)',
      desc: 'تایید هویت برای افزایش سقف معامله',
      badge: user?.kyc_status === 'verified' ? 'تایید شده' : 'در انتظار',
      badgeColor: user?.kyc_status === 'verified' ? 'text-emerald-500' : 'text-amber-500',
      action: () => onOpenModal('kyc')
    },
    { icon: <ClipboardList size={16} />, label: 'تاریخچه معاملات', desc: 'مشاهده تمام قراردادهای قبلی', action: () => setView('deals') },
    { icon: <Bell size={16} />, label: 'تنظیمات اطلاع‌رسانی', desc: 'پیامک و نوتیفیکیشن تلگرام', action: () => onOpenModal('notif_prefs') },
    { icon: <Lock size={16} />, label: 'امنیت و ورود', desc: 'مدیریت دستگاه‌ها و نشست‌های فعال', action: () => onOpenModal('security') },
    { icon: <HelpCircle size={16} />, label: 'مرکز پشتیبانی', desc: 'پاسخ به سوالات و ارسال تیکت', action: () => setView('support') }
  ];

  return (
    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="space-y-4 max-w-2xl mx-auto pb-24">
      <div className="card-refined p-6 md:p-7 flex flex-col items-center text-center space-y-4 relative">
        <button
          type="button"
          onClick={openEditProfile}
          className="absolute top-4 left-4 h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] text-[11px] font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5 hover:border-blue-500/40 active:scale-95 transition-all"
        >
          <Edit3 size={13} />
          <span>ویرایش پروفایل</span>
        </button>

        <div className="relative cursor-pointer" onClick={openEditProfile}>
          <div className="w-20 h-20 rounded-2xl bg-[#3390EC] flex items-center justify-center text-white font-black text-2xl shadow-none border-4 border-white dark:border-[#202126] overflow-hidden">
            {user?.avatar_url ? (
              <img src={user.avatar_url} alt={user.full_name || 'آواتار'} className="w-full h-full object-cover" />
            ) : (
              user?.full_name?.[0] || 'U'
            )}
          </div>
          <div className="absolute -bottom-1 -right-1 w-7 h-7 bg-emerald-500 rounded-full border-4 border-white dark:border-[#202126] flex items-center justify-center text-white shadow-none">
            <ShieldCheck size={12} fill="currentColor" />
          </div>
        </div>
        <div className="relative z-10 space-y-1">
          <h2 className="text-lg font-black text-slate-900 dark:text-white">{user?.full_name || 'کاربر مهمان'}</h2>
          {user?.username && (
            <p className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400" dir="ltr">
              @{user.username}
            </p>
          )}
          {user?.phone_number ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
              {user.phone_number}
            </p>
          ) : (
            <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
              شماره همراه ثبت نشده (در ربات ارسال کنید)
            </p>
          )}
        </div>
        <span className="text-[10px] font-black text-blue-600 dark:text-slate-400 uppercase tracking-widest">
          {user?.role === 'owner'
            ? 'Platform Owner'
            : user?.role === 'admin'
            ? 'Platform Admin'
            : user?.role === 'support'
            ? 'Support Agent'
            : 'Verified Member'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="card-refined p-4 space-y-1.5">
          <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase block">احراز هویت</span>
          <div className="flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-blue-500 shrink-0" fill="currentColor" />
            <span className="text-xs md:text-sm font-black text-slate-900 dark:text-white whitespace-nowrap">{user?.kyc_status === 'verified' ? 'تایید شده' : 'در بررسی'}</span>
          </div>
        </div>
        <div className="card-refined p-4 space-y-1.5">
          <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase block">معاملات موفق</span>
          <div className="flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
            <span className="text-xs md:text-sm font-black text-slate-900 dark:text-white tabular-nums">{completedCount}</span>
          </div>
        </div>
        <div className="card-refined p-4 space-y-1.5">
          <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase block">امتیاز کاربران</span>
          <div className="flex items-center gap-1.5">
            <Star size={14} className="fill-amber-400 text-amber-400 shrink-0" />
            <span className="text-xs md:text-sm font-black text-slate-900 dark:text-white tabular-nums">
              {ratingStats.count > 0 ? `${ratingStats.avg.toFixed(1)} (${ratingStats.count})` : '—'}
            </span>
          </div>
        </div>
      </div>

      {recentReviews.length > 0 && (
        <div className="card-refined p-5 space-y-3">
          <h3 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <Star size={14} className="fill-amber-400 text-amber-400" />
            بازخوردهای اخیر طرفین معامله
          </h3>
          <div className="space-y-2">
            {recentReviews.slice(0, 5).map((rev) => (
              <div key={rev.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.06] space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-black text-slate-800 dark:text-white">{rev.reviewer_name}</span>
                  <span className="font-black text-amber-500 tabular-nums">{rev.score} ★</span>
                </div>
                {rev.comment && <p className="text-[11px] text-slate-600 dark:text-slate-300">{rev.comment}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card-refined divide-y divide-slate-100 dark:divide-white/[0.06]">
        {profileMenu.map((item, idx) => (
          <button
            key={idx}
            onClick={item.action}
            className="w-full p-4 md:p-4.5 flex items-center gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-all active:bg-slate-100 dark:active:bg-white/[0.06] text-right group"
          >
            <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.07] flex items-center justify-center text-blue-600 dark:text-slate-200 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-600 transition-colors shrink-0">
              {item.icon}
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-black text-slate-900 dark:text-white">{item.label}</span>
                {item.badge && <span className={`text-[9px] font-black uppercase tracking-widest ${item.badgeColor}`}>{item.badge}</span>}
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">{item.desc}</p>
            </div>
            <ChevronLeft size={16} className="text-slate-400 dark:text-slate-500 group-hover:-translate-x-1 transition-transform" />
          </button>
        ))}
      </div>

      <PWAInstallButton variant="card" />

      <button
        onClick={onLogout}
        className="w-full h-12 rounded-2xl bg-rose-500/10 text-rose-500 font-black flex items-center justify-center gap-3 active:scale-95 transition-all border border-rose-500/20 hover:bg-rose-500/15"
      >
        <LogOut size={18} /> خروج از حساب کاربری
      </button>

      <div className="text-center">
        <p className="text-[9px] text-slate-500 uppercase tracking-widest font-bold">Mianji Escrow v2.4.0</p>
      </div>

      {/* Edit Profile Modal */}
      <AnimatePresence>
        {showEditModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !savingProfile && setShowEditModal(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-md z-[1100] flex items-center justify-center p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-3xl p-6 space-y-5 relative shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="absolute top-5 left-5 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white"
              >
                <X size={18} />
              </button>

              <div className="text-right space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">ویرایش مشخصات پروفایل</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-300">نام نمایشی، نام کاربری و تصویر پروفایل خود را به‌روزرسانی کنید</p>
              </div>

              <div className="flex flex-col items-center gap-3">
                <input
                  ref={avatarFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                <div className="w-20 h-20 rounded-[1.5rem] bg-blue-600 text-white flex items-center justify-center font-black text-2xl overflow-hidden border-2 border-slate-200 dark:border-white/[0.08] shadow-lg">
                  {editAvatarUrl ? (
                    <img src={editAvatarUrl} alt="آواتار" className="w-full h-full object-cover" />
                  ) : (
                    (editName.trim()?.[0] || user?.full_name?.[0] || 'U')
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarFileInputRef.current?.click()}
                    className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-[#18202e] border border-slate-200 dark:border-white/[0.08] text-xs font-black text-slate-800 dark:text-white flex items-center gap-1.5 active:scale-95 transition-all"
                  >
                    <Camera size={14} />
                    <span>{uploadingAvatar ? 'در حال آپلود...' : 'انتخاب تصویر آواتار'}</span>
                  </button>
                  {editAvatarUrl && (
                    <button
                      type="button"
                      onClick={() => setEditAvatarUrl('')}
                      className="h-9 px-3 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/25 text-xs font-black"
                    >
                      حذف تصویر
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 text-right">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300 px-1">نام و نام خانوادگی</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="نام کامل شما..."
                    className="input-refined text-[14px]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300 px-1">نام کاربری (اختیاری - انگلیسی)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                    placeholder="mianji_user"
                    className="input-refined text-[14px] font-sans text-left"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={savingProfile || uploadingAvatar}
                onClick={handleSaveProfile}
                className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs active:scale-95 transition-all disabled:opacity-50"
              >
                {savingProfile ? 'در حال ذخیره...' : 'ذخیره تغییرات پروفایل'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Saved Bank Cards / Sheba Modal */}
      <AnimatePresence>
        {showCardsModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !cardBusy && setShowCardsModal(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-md z-[1100] flex items-center justify-center p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-3xl p-6 space-y-4 relative shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <button
                type="button"
                onClick={() => setShowCardsModal(false)}
                className="absolute top-5 left-5 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white"
              >
                <X size={18} />
              </button>

              <div className="text-right space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">کارت‌ها و شباهای بانکی من</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-300">برای ثبت سریع درخواست تسویه حساب، شماره کارت ۱۶ رقمی یا شبای خود را ذخیره کنید</p>
              </div>

              <div className="space-y-2.5">
                {savedCards.length === 0 ? (
                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.08] text-center text-xs text-slate-500 dark:text-slate-300">
                    هنوز کارت یا شبای بانکی ذخیره نشده است.
                  </div>
                ) : (
                  savedCards.map((c) => (
                    <div
                      key={c.id}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-2 ${
                        c.is_default
                          ? 'bg-blue-600/10 border-blue-500/45'
                          : 'bg-slate-50 dark:bg-[#18202e] border-slate-200/80 dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="min-w-0 space-y-1 text-right">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black text-slate-900 dark:text-white">{c.bank_name || c.label}</span>
                          {c.label && c.label !== c.bank_name && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-300">({c.label})</span>
                          )}
                          {c.is_default && (
                            <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[9px] font-black">پیش‌فرض</span>
                          )}
                        </div>
                        <p dir="ltr" className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate">
                          {c.type === 'card' ? formatIranianCard(c.number) : formatShebaDisplay(c.number)}
                        </p>
                        {c.holder_name && (
                          <p className="text-[10px] text-slate-400">به نام: {c.holder_name}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!c.is_default && (
                          <button
                            type="button"
                            disabled={cardBusy}
                            onClick={() => handleSetDefaultCard(c.id)}
                            className="h-8 px-2.5 rounded-lg bg-white dark:bg-white/10 border border-slate-200 dark:border-white/[0.08] text-[10px] font-black text-blue-600 dark:text-white"
                          >
                            پیش‌فرض
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={cardBusy}
                          onClick={() => setPendingDeleteCard(c)}
                          className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center"
                          title="حذف"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] space-y-2.5 text-right">
                <span className="text-xs font-black text-slate-900 dark:text-white block">افزودن کارت یا شبا جدید</span>
                <input
                  type="text"
                  dir="ltr"
                  value={cardNumberInput}
                  onChange={(e) => setCardNumberInput(formatCardInputLive(e.target.value))}
                  placeholder="شماره کارت ۱۶ رقمی یا IR + 24 رقم شبا"
                  className="input-refined text-center font-sans tabular-nums text-[14px]"
                />
                {cardInputValidation && (
                  <p className={`text-[10px] font-bold text-center ${cardInputValidation.valid ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {cardInputValidation.valid
                      ? `${cardInputValidation.kind === 'sheba' ? 'شماره شبا معتبر است' : 'شماره کارت معتبر است'}${
                          detectIranianBankName(cardInputValidation.normalized || '')
                            ? ` (${detectIranianBankName(cardInputValidation.normalized || '')})`
                            : ''
                        }`
                      : cardInputValidation.error}
                  </p>
                )}
                <input
                  type="text"
                  value={cardHolderInput}
                  onChange={(e) => setCardHolderInput(e.target.value)}
                  placeholder="نام صاحب کارت / حساب (مثلاً علی محمدی)"
                  className="input-refined text-[14px]"
                />
                <input
                  type="text"
                  value={cardLabelInput}
                  onChange={(e) => setCardLabelInput(e.target.value)}
                  placeholder="عنوان دلخواه (مثلاً کارت اصلی یا حساب کاری)"
                  className="input-refined text-[14px]"
                />
                <button
                  type="button"
                  disabled={cardBusy || !cardInputValidation?.valid}
                  onClick={handleAddSavedCard}
                  className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs active:scale-95 transition-all disabled:opacity-50"
                >
                  {cardBusy ? 'در حال ثبت...' : 'افزودن به روش‌های تسویه'}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(pendingDeleteCard)}
        title="حذف کارت / شبا بانکی"
        description="آیا از حذف این روش تسویه از حساب خود مطمئن هستید؟"
        previewText={
          pendingDeleteCard
            ? `${pendingDeleteCard.bank_name || pendingDeleteCard.label || 'حساب بانکی'} — ${
                pendingDeleteCard.type === 'card'
                  ? formatIranianCard(pendingDeleteCard.number)
                  : formatShebaDisplay(pendingDeleteCard.number)
              }`
            : undefined
        }
        confirmLabel="بله، حذف شود"
        cancelLabel="انصراف"
        tone="danger"
        busy={cardBusy}
        onCancel={() => {
          if (!cardBusy) setPendingDeleteCard(null);
        }}
        onConfirm={async () => {
          if (!pendingDeleteCard) return;
          await handleDeleteSavedCard(pendingDeleteCard.id);
          setPendingDeleteCard(null);
        }}
      />
    </motion.div>
  );
}

function SupportView({ user, setView, notify, botUsername }: any) {
  const cleanBotUsername = String(botUsername || 'mianji_ir_bot').replace(/^@/, '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [tickets, setTickets] = useState<any[]>([]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ success: boolean; tickets?: any[] }>('/api/support/tickets')
      .then((res) => {
        if (!cancelled && res.success && Array.isArray(res.tickets)) {
          setTickets(res.tickets);
        }
      })
      .catch(() => {});

    const offTicket = realtimeClient.on('ticket:updated', (payload: any) => {
      if (!payload?.ticket) return;
      const t = payload.ticket;
      if (String(t.user_id) !== String(user?.id)) return;
      setTickets((prev) => {
        const exists = prev.some((x) => x.id === t.id);
        return exists ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev];
      });
    });

    return () => {
      cancelled = true;
      offTicket();
    };
  }, [user?.id]);

  const submitTicket = async () => {
    if (!subject.trim() || !message.trim()) {
      notify('لطفاً موضوع و متن پیام را وارد کنید', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ success: boolean; ticket?: any }>('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject: subject.trim(), message: message.trim() })
      });
      if (res.success && res.ticket) {
        setTickets((prev) => [res.ticket, ...prev.filter((t) => t.id !== res.ticket.id)]);
        setSubject('');
        setMessage('');
        notify('تیکت پشتیبانی ثبت و به تیم پشتیبانی ارسال شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت تیکت پشتیبانی', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 max-w-2xl mx-auto pb-24">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setView('dashboard')}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white shadow-[0_8px_22px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]"
          >
            <ChevronRight size={20} />
          </button>
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">مرکز پشتیبانی آنلاین</h2>
            <p className="text-[10px] text-blue-600 dark:text-slate-300 font-bold">پاسخگویی سریع تیم میانجی</p>
          </div>
        </div>
        <a
          href={`https://t.me/${cleanBotUsername}`}
          target="_blank"
          rel="noopener noreferrer"
          className="h-9 px-4 bg-blue-600 text-white border border-white/15 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]"
        >
          <ExternalLink size={14} /> ربات تلگرام
        </a>
      </div>

      <div className="card-refined p-6 space-y-4">
        <h3 className="text-sm font-black text-slate-900 dark:text-white">ارسال تیکت جدید</h3>
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="موضوع درخواست یا مشکل..."
          className="input-refined"
        />
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="توضیحات کامل خود را بنویسید..."
          className="w-full h-28 bg-[#f8fafc] dark:bg-[#0e1420] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 font-sans text-[14px] font-medium text-slate-900 dark:text-white outline-none focus:border-slate-400 dark:focus:border-blue-500/50 resize-none leading-relaxed"
        />
        <button
          onClick={submitTicket}
          disabled={submitting}
          className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white border border-white/15 rounded-xl font-black text-xs active:scale-95 transition-all shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)] disabled:opacity-50"
        >
          {submitting ? 'در حال ارسال...' : 'ارسال تیکت پشتیبانی'}
        </button>
      </div>

      {tickets.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-black text-slate-900 dark:text-white px-2">تیکت‌های ارسالی</h3>
          {tickets.map((t) => (
            <div key={t.id} className="card-refined p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 dark:text-white">{t.subject}</span>
                <span className={`text-[10px] font-black ${t.status === 'resolved' ? 'text-emerald-500' : 'text-amber-500'}`}>
                  {t.status === 'resolved' ? 'پاسخ داده شده' : 'در انتظار بررسی'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">{t.message}</p>
              {t.reply && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                  <span className="font-black block text-[10px] mb-1">پاسخ پشتیبانی:</span>
                  {t.reply}
                </div>
              )}
              <p className="text-[9px] text-slate-400 font-mono">{t.id} • {formatDateTimeFa(t.created_at)}</p>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

// --- Web QR Scanner & Contract Code Lookup Modal ---
function QrScannerModal({
  onClose,
  onScan,
  onOpenSignTutorial,
}: {
  onClose: () => void;
  onScan: (res: string) => void;
  onOpenSignTutorial?: () => void;
}) {
  const [manualInput, setManualInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [scanError, setScanError] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : undefined;
  const hasTelegramScanner = Boolean(tg?.showScanQrPopup);

  const stopCamera = async () => {
    const inst = scannerRef.current;
    if (!inst) return;
    try {
      if (inst.isScanning) {
        await inst.stop();
      }
    } catch {}
    try {
      inst.clear();
    } catch {}
    scannerRef.current = null;
    setCameraActive(false);
    setCameraStarting(false);
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const handleParsedResult = async (raw: string) => {
    const extracted = extractDealInviteFromQr(raw);
    if (!extracted?.contractId) {
      setScanError('کد یا لینک قرارداد معتبر تشخیص داده نشد. مثال: DEV-0508-4821');
      return;
    }
    setScanError('');
    await stopCamera();
    onScan(raw);
  };

  const startCameraScan = async () => {
    setScanError('');
    setCameraStarting(true);
    try {
      await stopCamera();
      const qr = new Html5Qrcode('qr-reader');
      scannerRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void handleParsedResult(decodedText);
        },
        () => {}
      );
      setCameraActive(true);
    } catch {
      setScanError('دسترسی به دوربین در دسترس نیست. می‌توانید عکس QR را انتخاب کنید یا کد معامله را پایین وارد نمایید.');
      setCameraActive(false);
    } finally {
      setCameraStarting(false);
    }
  };

  const handleGalleryPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    try {
      await stopCamera();
      const qr = new Html5Qrcode('qr-reader-file-helper');
      const result = await qr.scanFile(file, false);
      qr.clear();
      await handleParsedResult(result);
    } catch {
      setScanError('در تصویر انتخاب‌شده کد QR خوانا پیدا نشد. مطمئن شوید تصویر واضح است یا کد معامله را دستی وارد کنید.');
    }
  };

  const handleTelegramQr = () => {
    if (!tg?.showScanQrPopup) return;
    setScanError('');
    tg.showScanQrPopup({ text: 'کد QR قرارداد میانجی را اسکن کنید' }, (text: string) => {
      const extracted = extractDealInviteFromQr(text);
      if (extracted?.contractId) {
        tg.closeScanQrPopup?.();
        void handleParsedResult(text);
        return true;
      }
      return false;
    });
  };

  const submitManualCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) {
      setScanError('لطفاً کد معامله (مثل DEV-0508-4821) یا لینک دعوت را وارد کنید.');
      return;
    }
    void handleParsedResult(manualInput);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 bg-black/85 backdrop-blur-xl z-[300] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-3xl p-5 sm:p-6 space-y-4 relative shadow-2xl dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]"
      >
        <button
          type="button"
          onClick={() => {
            void stopCamera();
            onClose();
          }}
          className="absolute top-4 left-4 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white z-10"
        >
          <X size={18} />
        </button>

        <div className="text-right space-y-1 pt-1 pl-10">
          <h3 className="text-lg font-black text-slate-900 dark:text-white">اسکن و امضای قرارداد</h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-300 leading-relaxed">
            پیش از پیوستن نفر دوم، جزئیات کامل قرارداد را ببینید و در صورت تایید امضا کنید.
          </p>
        </div>

        {/* Step-by-step quick guide */}
        <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/20 space-y-1.5 text-right text-[11px] text-slate-700 dark:text-slate-200">
          <div className="flex items-center justify-between gap-2">
            <p className="font-black text-blue-600 dark:text-blue-300">راهنمای سریع مشاهده و امضا:</p>
            {onOpenSignTutorial && (
              <button
                type="button"
                onClick={onOpenSignTutorial}
                className="bg-transparent text-[10px] font-black text-blue-600 dark:text-blue-300 hover:underline flex items-center gap-1 shrink-0"
              >
                <BookOpen size={12} />
                <span>آموزش کامل امضا</span>
              </button>
            )}
          </div>
          <p>۱. دوربین را روی کد QR قرارداد بگیرید، عکس QR را از گالری انتخاب کنید یا کد معامله را پایین بنویسید.</p>
          <p>۲. اطلاعات مبلغ، مراحل و توضیحات پیش از عضویت به شما نمایش داده می‌شود.</p>
          <p>۳. می‌توانید مستقیم امضا کنید یا فقط برای گفتگو به پیش‌نویس بپیوندید.</p>
        </div>

        {/* Camera / Gallery / Telegram Big Easy Buttons */}
        <div className="space-y-2">
          {hasTelegramScanner && (
            <button
              type="button"
              onClick={handleTelegramQr}
              className="w-full h-11 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all"
            >
              <QrCode size={16} />
              <span>اسکن سریع با دوربین تلگرام</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            {!cameraActive ? (
              <button
                type="button"
                disabled={cameraStarting}
                onClick={startCameraScan}
                className="h-11 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all disabled:opacity-60"
              >
                <Camera size={16} />
                <span>{cameraStarting ? 'در حال اتصال...' : 'اسکن با دوربین'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void stopCamera()}
                className="h-11 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
              >
                <X size={16} />
                <span>توقف دوربین</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-11 rounded-2xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 border border-slate-200/80 dark:border-white/[0.08] text-slate-800 dark:text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              <ImageIcon size={16} />
              <span>انتخاب عکس از گالری</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleGalleryPick}
              className="hidden"
            />
          </div>
        </div>

        {/* Camera Viewport */}
        <div className={cameraActive || cameraStarting ? 'block' : 'hidden'}>
          <div id="qr-reader" className="overflow-hidden rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-black min-h-[220px]" />
          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold text-center mt-1.5">
            کد QR را داخل کادر نگه دارید تا خودکار شناسایی شود
          </p>
        </div>
        <div id="qr-reader-file-helper" className="hidden" />

        {/* Direct Contract Code / Invite Link Entry */}
        <form onSubmit={submitManualCode} className="pt-2 border-t border-slate-200/80 dark:border-white/[0.08] space-y-2.5 text-right">
          <label className="block text-xs font-black text-slate-800 dark:text-slate-100">
            یا وارد کردن دستی کد معامله / لینک دعوت:
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              dir="ltr"
              value={manualInput}
              onChange={(e) => {
                setManualInput(e.target.value);
                if (scanError) setScanError('');
              }}
              placeholder="مثال: DEV-0508-4821"
              className="flex-1 h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-[#0e1420] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white text-xs font-mono font-bold outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shrink-0 active:scale-95 transition-all"
            >
              مشاهده و امضا
            </button>
          </div>
        </form>

        {scanError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[11px] font-bold text-rose-600 dark:text-rose-300 text-right leading-relaxed">
            {scanError}
          </div>
        )}
      </div>
    </motion.div>
  );
}

// --- Open-Invite Link / QR Sign Modal ---
function InviteSignModal({
  target,
  isAuthenticated,
  user,
  notify,
  onRequireAuth,
  onClose,
  onSigned,
  onOpenDealDetail,
}: {
  target: { contractId: string; token?: string; deferredForAuth?: boolean };
  isAuthenticated: boolean;
  user: UserProfile | null;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onRequireAuth: () => void;
  onClose: () => void;
  onSigned: (deal: any) => void | Promise<void>;
  onOpenDealDetail?: (contractId: string) => void;
}) {
  const [preview, setPreview] = useState<DealInvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reviewStep, setReviewStep] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setReviewStep(false);
    fetchDealInvitePreview(target.contractId, target.token)
      .then((data) => {
        if (!active) return;
        setPreview(data);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || 'امکان دریافت اطلاعات قرارداد وجود ندارد.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [target.contractId, target.token, isAuthenticated, user?.id]);

  const handleAction = async (mode: 'join_and_sign' | 'join_only') => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    try {
      const updated = await claimAndSignDeal(target.contractId, target.token, mode);
      notify(
        mode === 'join_and_sign'
          ? 'قرارداد با موفقیت امضا و به نام شما ثبت شد'
          : 'به پیش‌نویس قرارداد پیوستید',
        'success'
      );
      await onSigned(updated);
    } catch (err: any) {
      notify(err?.message || 'خطا در امضای قرارداد', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const categoryLabel = getCategoryMeta(preview?.category).label;

  const roleLabel =
    preview?.missing_role === 'buyer'
      ? 'خریدار / کارفرما (پرداخت‌کننده وجه)'
      : preview?.missing_role === 'seller'
      ? 'فروشنده / مجری (تحویل‌دهنده)'
      : preview?.is_caller_buyer || String(user?.id || '') === String(preview?.buyer_id || '')
      ? 'خریدار / کارفرما'
      : 'فروشنده / مجری';

  const buyerSigned = Boolean(preview?.buyer_signed_at);
  const sellerSigned = Boolean(preview?.seller_signed_at);
  const isTerminalDeal = preview ? ['completed', 'cancelled'].includes(normalizeDealStatus(preview.status)) : false;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/80 backdrop-blur-md z-[320] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.96, y: 12, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        exit={{ scale: 0.96, y: 12, opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#0d121c] border border-slate-200 dark:border-white/[0.08] p-6 sm:p-7 space-y-5 relative shadow-2xl"
      >
        <button
          onClick={onClose}
          className="absolute top-5 left-5 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-3 pt-1">
          <div className="w-11 h-11 rounded-2xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-500 shrink-0">
            <ShieldCheck size={22} />
          </div>
          <div>
            <span className="text-[10px] font-black text-blue-500 uppercase tracking-wider block">دعوت امضای قرارداد امن</span>
            <h3 className="text-lg font-black text-slate-900 dark:text-white">
              قرارداد {target.contractId}
            </h3>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">در حال دریافت جزئیات قرارداد...</p>
          </div>
        ) : error ? (
          <div className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-center space-y-3">
            <AlertCircle size={28} className="text-rose-500 mx-auto" />
            <p className="text-xs font-bold text-rose-500 leading-relaxed">{error}</p>
            <button
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-black text-slate-800 dark:text-white"
            >
              بستن
            </button>
          </div>
        ) : preview ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#131926] border border-slate-200/80 dark:border-white/12 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">{categoryLabel}</span>
                  <h4 className="text-sm font-black text-slate-900 dark:text-white mt-0.5">{preview.title}</h4>
                </div>
                <span className="text-sm font-black text-blue-500 shrink-0">
                  {Number(preview.amount || 0).toLocaleString()} تومان
                </span>
              </div>

              {preview.description && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 border-t border-slate-200/70 dark:border-white/10 pt-2.5">
                  {preview.description}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1 text-[11px]">
                <div className="p-2.5 rounded-xl bg-white dark:bg-black/25 border border-slate-200/70 dark:border-white/10">
                  <span className="text-[9px] text-slate-400 block">ایجادکننده</span>
                  <span className="font-bold text-slate-800 dark:text-white">{preview.creator_name || 'کاربر میانجی'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-black/25 border border-slate-200/70 dark:border-white/10">
                  <span className="text-[9px] text-slate-400 block">نقش شما در معامله</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">{roleLabel}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-black/25 border border-slate-200/70 dark:border-white/10">
                  <span className="text-[9px] text-slate-400 block">مهلت تحویل</span>
                  <span className="font-bold text-slate-800 dark:text-white">{preview.deadline || 'توافقی'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-black/25 border border-slate-200/70 dark:border-white/10">
                  <span className="text-[9px] text-slate-400 block">مهلت بررسی / اصلاحات</span>
                  <span className="font-bold text-slate-800 dark:text-white">
                    {preview.inspection_hours || 48} ساعت • {preview.revisions || '۲ بار'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 text-[10px]">
                <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-black/20 border border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 truncate">امضای خریدار</span>
                  <span className={buyerSigned ? 'font-black text-emerald-600 dark:text-emerald-400' : 'font-bold text-amber-600 dark:text-amber-400'}>
                    {buyerSigned ? 'امضا شده' : 'در انتظار'}
                  </span>
                </div>
                <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-black/20 border border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 truncate">امضای فروشنده</span>
                  <span className={sellerSigned ? 'font-black text-emerald-600 dark:text-emerald-400' : 'font-bold text-amber-600 dark:text-amber-400'}>
                    {sellerSigned ? 'امضا شده' : 'در انتظار'}
                  </span>
                </div>
              </div>

              {(preview.staged_payment ?? preview.is_milestone) && Array.isArray(preview.milestones) && preview.milestones.length > 0 && (
                <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-1.5">
                  <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 block">
                    پرداخت مرحله‌ای ({preview.milestones.length} مرحله)
                  </span>
                  <div className="space-y-1 max-h-24 overflow-y-auto">
                    {preview.milestones.map((m: any, idx: number) => (
                      <div key={m.id || idx} className="flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-300">
                        <span>{idx + 1}. {m.title}</span>
                        <span className="font-bold">{Number(m.amount || 0).toLocaleString()} ت</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {isTerminalDeal ? (
              <div className="space-y-2.5">
                <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-white/5 text-center text-xs font-bold text-slate-500">
                  این قرارداد پیش‌تر مختومه شده است.
                </div>
                {onOpenDealDetail && isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => onOpenDealDetail(preview.contract_id)}
                    className="w-full h-10 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-white text-xs font-black"
                  >
                    مشاهده صفحه کامل قرارداد
                  </button>
                )}
              </div>
            ) : !isAuthenticated ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-bold text-amber-600 dark:text-amber-400 leading-relaxed">
                  برای بررسی نهایی و امضای قانونی این قرارداد به نام خودتان، ابتدا وارد حساب میانجی شوید. پس از ورود همین قرارداد به‌صورت خودکار باز می‌شود.
                </div>
                <button
                  onClick={onRequireAuth}
                  className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25"
                >
                  <ShieldCheck size={16} />
                  <span>بررسی و امضای قرارداد (ورود به حساب)</span>
                </button>
              </div>
            ) : preview.can_claim_and_sign ? (
              <div className="space-y-3">
                {!reviewStep ? (
                  <>
                    <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/25 text-[11px] font-bold text-blue-700 dark:text-blue-300 leading-relaxed">
                      شرایط، مبلغ و تعهدات قرارداد را بررسی کنید و سپس با فشردن دکمه زیر وارد مرحله امضای دیجیتال شوید. وضعیت امضا بلافاصله در ربات تلگرام نیز به‌روز می‌شود.
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewStep(true)}
                      className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20"
                    >
                      <ShieldCheck size={16} />
                      <span>بررسی و امضای قرارداد</span>
                    </button>
                  </>
                ) : (
                  <>
                    <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 leading-relaxed">
                      با نگه‌داشتن دکمه زیر، مفاد قرارداد {preview.contract_id} را به‌عنوان «{roleLabel}» به‌صورت رسمی و دیجیتال امضا می‌کنید.
                    </div>
                    <HoldToSignControl
                      label={
                        preview.missing_role !== null
                          ? 'نگه دارید: تایید، عضویت و امضای قرارداد'
                          : 'نگه دارید: تایید و امضای نهایی قرارداد'
                      }
                      busy={submitting}
                      busyLabel="در حال ثبت امضای دیجیتال..."
                      onSign={() => handleAction('join_and_sign')}
                    />
                  </>
                )}
                {preview.missing_role !== null && ['draft', 'pending_party_b'].includes(normalizeDealStatus(preview.status)) && (
                  <button
                    disabled={submitting}
                    onClick={() => handleAction('join_only')}
                    className="w-full h-10 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-white text-[11px] font-bold disabled:opacity-50"
                  >
                    فقط پیوستن به پیش‌نویس (بررسی بیشتر در چت)
                  </button>
                )}
              </div>
            ) : preview.is_caller_creator ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/25 text-xs font-bold text-blue-600 dark:text-blue-400 leading-relaxed">
                  شما ایجادکننده این قرارداد هستید. کد معامله یا لینک امضا را برای طرف مقابل بفرستید تا پیش از پیوستن آن را مشاهده و امضا کند.
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(preview.contract_id);
                      notify('کد معامله کپی شد', 'success');
                    }}
                    className="h-11 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <Copy size={14} />
                    <span>کپی کد ({preview.contract_id})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const url = buildDealInviteUrl(preview.contract_id, target.token);
                      navigator.clipboard?.writeText(url);
                      notify('لینک دعوت امضای قرارداد کپی شد', 'success');
                    }}
                    className="h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <Copy size={14} />
                    <span>کپی لینک امضا</span>
                  </button>
                </div>
                {onOpenDealDetail && (
                  <button
                    type="button"
                    onClick={() => onOpenDealDetail(preview.contract_id)}
                    className="w-full h-10 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-white text-xs font-black"
                  >
                    مشاهده صفحه کامل قرارداد
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-center text-xs font-bold text-amber-600 dark:text-amber-400">
                  {preview.caller_already_signed
                    ? 'شما پیش‌تر این قرارداد را امضا کرده‌اید.'
                    : 'جایگاه طرف مقابل این قرارداد پیش‌تر تکمیل شده است.'}
                </div>
                {onOpenDealDetail && (preview.is_caller_buyer || preview.is_caller_seller) && (
                  <button
                    type="button"
                    onClick={() => onOpenDealDetail(preview.contract_id)}
                    className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black"
                  >
                    مشاهده صفحه کامل قرارداد
                  </button>
                )}
              </div>
            )}
          </div>
        ) : null}
      </motion.div>
    </motion.div>
  );
}

// --- Unified Platform Info Modal ---
function PlatformModal({
  type,
  user,
  setUser,
  isDarkMode,
  setIsDarkMode,
  isDebug,
  onToggleDebug,
  pushPermission,
  notifPrefs,
  pushSubCount,
  pushActive,
  onEnablePush,
  onDisablePush,
  onUpdateNotifPrefs,
  onTestPush,
  onSwitchType,
  onStartTour,
  onOpenScanAndSign,
  onOpenSupport,
  onClose,
  notify,
  botUsername,
}: any) {
  const cleanBotUsername = String(botUsername || 'mianji_ir_bot').replace(/^@/, '');
  const botLink = `https://t.me/${cleanBotUsername}`;
  const [kycFullName, setKycFullName] = useState(user?.full_name || '');
  const [kycNationalId, setKycNationalId] = useState(user?.national_id || '');
  const [kycBankCard, setKycBankCard] = useState(user?.kyc_bank_card || '');
  const [kycCardUrl, setKycCardUrl] = useState(user?.kyc_id_card_url || '');
  const [kycSelfieUrl, setKycSelfieUrl] = useState(user?.kyc_selfie_url || '');
  const [kycMatchState, setKycMatchState] = useState<{ status?: string; note?: string } | null>(
    user?.kyc_match_status ? { status: user.kyc_match_status, note: user.kyc_match_note } : null
  );
  const [kycCheckingMatch, setKycCheckingMatch] = useState(false);
  const [kycUploading, setKycUploading] = useState<'card' | 'selfie' | null>(null);
  const [kycSubmitting, setKycSubmitting] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionBusyId, setSessionBusyId] = useState<string | null>(null);
  const [pendingRevokeConfirm, setPendingRevokeConfirm] = useState<
    { type: 'single'; session: any } | { type: 'others' } | null
  >(null);
  const kycFileInputRef = useRef<HTMLInputElement | null>(null);
  const kycSelfieInputRef = useRef<HTMLInputElement | null>(null);

  const loadActiveSessions = async () => {
    setSessionsLoading(true);
    try {
      const res = await apiFetch<{ success: boolean; sessions?: any[] }>('/api/auth/sessions');
      if (res?.success && Array.isArray(res.sessions)) {
        setSessions(res.sessions);
      }
    } catch {
      // Keep current list on transient error
    } finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    if (type === 'security') {
      void loadActiveSessions();
    }
  }, [type]);

  const handleRevokeSession = async (sessionId: string) => {
    setSessionBusyId(sessionId);
    try {
      const res = await apiFetch<{ success: boolean }>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      });
      if (res?.success) {
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        notify('نشست دستگاه مورد نظر با موفقیت بسته شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در بستن نشست', 'error');
    } finally {
      setSessionBusyId(null);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setSessionBusyId('__others__');
    try {
      const res = await apiFetch<{ success: boolean; sessionToken?: string; revokedCount?: number }>(
        '/api/auth/sessions/revoke-others',
        { method: 'POST' }
      );
      if (res?.success) {
        if (res.sessionToken) {
          localStorage.setItem('mianji_session_token', res.sessionToken);
          realtimeClient.updateSessionToken(res.sessionToken);
        }
        await loadActiveSessions();
        notify('تمامی نشست‌های دیگر با موفقیت بسته شدند', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در بستن سایر نشست‌ها', 'error');
    } finally {
      setSessionBusyId(null);
    }
  };

  const nidValidation = React.useMemo(
    () => (kycNationalId.trim() ? isValidIranianNationalId(kycNationalId) : null),
    [kycNationalId]
  );

  const cardValidation = React.useMemo(() => {
    const cleaned = normalizeDigits(kycBankCard).replace(/[^0-9]/g, '');
    if (!cleaned) return null;
    const res = isValidIranianCard(cleaned);
    return {
      ...res,
      bankName: detectIranianBankName(cleaned),
    };
  }, [kycBankCard]);

  const copyText = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      notify('لینک با موفقیت کپی شد', 'success');
    } catch {
      notify('کپی انجام نشد', 'error');
    }
  };

  const handleKycImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'card' | 'selfie') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setKycUploading(target);
    try {
      const url = await uploadMediaFile(file, file.name || `kyc-${target}.webp`);
      if (target === 'card') {
        setKycCardUrl(url);
        notify('تصویر کارت ملی بارگذاری شد', 'success');
      } else {
        setKycSelfieUrl(url);
        notify('تصویر سلفی همراه با کارت ملی بارگذاری شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در بارگذاری تصویر', 'error');
    } finally {
      setKycUploading(null);
      if (target === 'card' && kycFileInputRef.current) kycFileInputRef.current.value = '';
      if (target === 'selfie' && kycSelfieInputRef.current) kycSelfieInputRef.current.value = '';
    }
  };

  const handleCheckIdentityMatch = async () => {
    const check = isValidIranianNationalId(kycNationalId);
    if (!check.valid) {
      notify(check.error || 'کد ملی واردشده معتبر نیست', 'error');
      return;
    }
    setKycCheckingMatch(true);
    try {
      const res = await apiFetch<{ success: boolean; status?: string; matched?: boolean; note?: string; user?: any }>(
        '/api/kyc/check-match',
        {
          method: 'POST',
          body: JSON.stringify({ national_id: check.normalized }),
        }
      );
      if (res.success) {
        setKycMatchState({ status: res.status, note: res.note });
        if (res.user) {
          setUser?.((prev: any) => {
            const next = { ...prev, ...res.user };
            localStorage.setItem('mianji_mock_user', JSON.stringify(next));
            return next;
          });
        }
        notify(res.note || 'نتیجه بررسی کد ملی دریافت شد', res.matched ? 'success' : 'error');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در بررسی اعتبار و یکتایی کد ملی', 'error');
    } finally {
      setKycCheckingMatch(false);
    }
  };

  const handleSubmitKyc = async () => {
    const check = isValidIranianNationalId(kycNationalId);
    if (!check.valid) {
      notify(check.error || 'کد ملی واردشده معتبر نیست', 'error');
      return;
    }
    if (kycFullName.trim().length < 2) {
      notify('نام و نام خانوادگی را کامل وارد کنید', 'error');
      return;
    }
    const cardCheck = isValidIranianCard(kycBankCard);
    if (!cardCheck.valid) {
      notify('لطفاً شماره کارت بانکی ۱۶ رقمی معتبر به نام خودتان وارد کنید', 'error');
      return;
    }
    if (!kycCardUrl) {
      notify('لطفاً تصویر کارت ملی خود را آپلود کنید', 'error');
      return;
    }
    if (!kycSelfieUrl) {
      notify('لطفاً تصویر سلفی همراه با کارت ملی را آپلود کنید', 'error');
      return;
    }
    setKycSubmitting(true);
    try {
      const res = await apiFetch<{ success: boolean; user?: any; match?: { status?: string; note?: string } }>('/api/kyc/submit', {
        method: 'POST',
        body: JSON.stringify({
          national_id: check.normalized,
          full_name: kycFullName.trim(),
          card_number: cardCheck.normalized,
          id_card_image_url: kycCardUrl,
          selfie_image_url: kycSelfieUrl,
        }),
      });
      if (res.success && res.user) {
        if (res.match) setKycMatchState(res.match);
        setUser?.((prev: any) => {
          const next = { ...prev, ...res.user };
          localStorage.setItem('mianji_mock_user', JSON.stringify(next));
          return next;
        });
        notify('مدارک هویتی و شماره کارت با موفقیت ثبت و برای بررسی دستی مدیریت ارسال شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت اطلاعات احراز هویت', 'error');
    } finally {
      setKycSubmitting(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/75 backdrop-blur-md z-[1100] flex items-center justify-center p-4 sm:p-6">
      <div className={`w-full ${type === 'rules' ? 'max-w-xl' : 'max-w-md'} bg-white dark:bg-[#202126] border border-slate-200/70 dark:border-transparent rounded-3xl p-5 sm:p-7 space-y-5 relative shadow-[0_18px_48px_-12px_rgba(15,23,42,0.22)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.85)] max-h-[90vh] overflow-y-auto`}>
        <button onClick={onClose} className="absolute top-5 left-5 sm:top-6 sm:left-6 w-9 h-9 rounded-full bg-slate-100 dark:bg-[#2A2C32] flex items-center justify-center text-slate-700 dark:text-white z-10 shadow-none">
          <X size={18} />
        </button>

        {type === 'rules' && (
          <RulesAndHelpCenter
            onStartTour={onStartTour}
            onOpenScanAndSign={onOpenScanAndSign}
            onOpenSupport={onOpenSupport}
            botLink={botLink}
            cleanBotUsername={cleanBotUsername}
          />
        )}

        {type === 'invite' && (
          <div className="space-y-4 text-center pt-4">
            <div className="w-14 h-14 bg-slate-100 dark:bg-white/10 text-blue-600 dark:text-white border border-slate-200/80 dark:border-white/[0.08] rounded-2xl flex items-center justify-center mx-auto">
              <Users size={26} />
            </div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white">معرفی میانجی به دوستان</h3>
            <p className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">برای انجام معاملات امن با همکاران و مشتریان خود، لینک ربات میانجی را برای آن‌ها ارسال کنید.</p>
            <div className="p-3 bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl font-mono text-xs text-blue-600 dark:text-white" dir="ltr">
              {botLink}
            </div>
            <button onClick={() => copyText(botLink)} className="w-full h-12 bg-blue-600 text-white border border-white/15 rounded-xl font-black text-xs flex items-center justify-center gap-2 shadow-md dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]">
              <Copy size={16} /> کپی لینک دعوت
            </button>
          </div>
        )}

        {type === 'settings' && (
          <div className="space-y-4 text-right pt-2">
            <h3 className="text-lg font-black text-slate-900 dark:text-white">تنظیمات پنل</h3>
            <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl">
              <span className="text-xs font-bold text-slate-900 dark:text-white">حالت شب (Dark Mode)</span>
              <button onClick={() => setIsDarkMode(!isDarkMode)} className="px-4 py-1.5 rounded-xl bg-blue-600 text-white border border-white/15 text-[11px] font-black">
                {isDarkMode ? 'فعال' : 'غیرفعال'}
              </button>
            </div>
            <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl">
              <span className="text-xs font-bold text-slate-900 dark:text-white">حالت عیب‌یابی (Debug)</span>
              <button onClick={onToggleDebug} className={`px-4 py-1.5 rounded-xl text-[11px] font-black border ${isDebug ? 'bg-amber-500 text-black border-amber-300' : 'bg-white dark:bg-white/10 text-slate-600 dark:text-slate-200 border-slate-200/80 dark:border-white/[0.08]'}`}>
                {isDebug ? 'فعال' : 'غیرفعال'}
              </button>
            </div>
          </div>
        )}

        {type === 'about' && (
          <div className="space-y-4 text-center pt-2">
            <div className="rounded-2xl bg-[#17212B] py-5 px-4 flex flex-col items-center">
              <img
                src="/assets/aistudio/________________47d33e49.webp"
                alt="میانجی"
                referrerPolicy="no-referrer"
                className="h-18 w-auto object-contain mb-1.5"
              />
              <span className="text-[10px] font-mono text-slate-400 mt-0.5">Version 2.4.0</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed text-right">
              میانجی یک بستر هوشمند واسطه‌گری مالی (Escrow) است که مبلغ قرارداد را تا زمان تحویل و تایید کامل طرفین در حساب امانت قفل می‌کند و با تکیه بر گفتگوهای مستند و احراز تلگرامی، ریسک معاملات فریلنسری و آنلاین را به صفر می‌رساند.
            </p>
            <div className="grid grid-cols-2 gap-2.5 text-right text-[11px]">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.06]">
                <p className="font-black text-slate-900 dark:text-white">امانت امن وجه</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">آزادسازی فقط پس از تایید</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.06]">
                <p className="font-black text-slate-900 dark:text-white">داوری مستند</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">بررسی بر اساس چت قرارداد</p>
              </div>
            </div>
            {onSwitchType && (
              <button
                type="button"
                onClick={() => onSwitchType('rules')}
                className="w-full h-11 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-800 dark:text-white text-xs font-black transition-all"
              >
                قوانین و راهنمای میانجی
              </button>
            )}
          </div>
        )}

        {type === 'support' && (
          <div className="space-y-4 text-right pt-2">
            <div className="flex items-center gap-3 pl-10">
              <div className="w-11 h-11 rounded-2xl bg-blue-600/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <MessageSquare size={20} />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">پشتیبانی و راهنمای ورود</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">پاسخگویی مستقیم از طریق ربات رسمی</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>برای دریافت کد تایید، حل مشکل ورود یا ارتباط با تیم پشتیبانی، ربات تلگرام میانجی را باز کنید و شماره خود را به اشتراک بگذارید.</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                کاربران دارای حساب می‌توانند پس از ورود، از بخش پشتیبانی داخل پنل تیکت مستقیم ثبت کنند.
              </p>
            </div>

            <a
              href={botLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <Send size={15} className="-rotate-45" />
              <span>باز کردن ربات تلگرام (@{cleanBotUsername})</span>
            </a>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => copyText(`@${cleanBotUsername}`)}
                className="h-10 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-800 dark:text-slate-200 text-[11px] font-black flex items-center justify-center gap-1.5 transition-all"
              >
                <Copy size={14} />
                <span>کپی آیدی ربات</span>
              </button>
              {onSwitchType && (
                <button
                  type="button"
                  onClick={() => onSwitchType('rules')}
                  className="h-10 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-800 dark:text-slate-200 text-[11px] font-black flex items-center justify-center gap-1.5 transition-all"
                >
                  <FileText size={14} />
                  <span>قوانین و راهنما</span>
                </button>
              )}
            </div>
          </div>
        )}

        {type === 'kyc' && (
          <div className="space-y-4 text-right pt-2">
            <div className="flex items-center justify-between pl-12">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">احراز هویت واقعی (KYC)</h3>
              <span
                className={`px-2.5 py-1 rounded-xl text-[10px] font-black ${
                  user?.kyc_status === 'verified'
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : user?.kyc_status === 'rejected'
                    ? 'bg-rose-500/15 text-rose-500'
                    : 'bg-amber-500/15 text-amber-500'
                }`}
              >
                {user?.kyc_status === 'verified'
                  ? 'تایید شده'
                  : user?.kyc_status === 'rejected'
                  ? 'نیاز به اصلاح'
                  : user?.kyc_submitted_at
                  ? 'در انتظار بررسی'
                  : 'تکمیل نشده'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-300 leading-relaxed">
              برای افزایش امنیت معاملات، کد ملی، شماره کارت بانکی به نام خودتان، تصویر کارت ملی و سلفی را ثبت کنید.
            </p>
            {user?.kyc_status === 'rejected' && user?.kyc_reject_reason && (
              <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500 font-bold">
                دلیل رد: {user.kyc_reject_reason}
              </div>
            )}
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300">نام و نام خانوادگی مطابق کارت ملی</label>
                <input
                  type="text"
                  value={kycFullName}
                  disabled={user?.kyc_status === 'verified'}
                  onChange={(e) => setKycFullName(e.target.value)}
                  className="input-refined text-[14px] disabled:opacity-60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300">کد ملی ۱۰ رقمی (بررسی یکتایی و تطابق دستی)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={10}
                    value={kycNationalId}
                    disabled={user?.kyc_status === 'verified'}
                    onChange={(e) => {
                      setKycNationalId(normalizeDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 10));
                      setKycMatchState(null);
                    }}
                    placeholder="0012345678"
                    className="input-refined flex-1 text-center font-sans tabular-nums tracking-widest disabled:opacity-60"
                  />
                  {user?.kyc_status !== 'verified' && (
                    <button
                      type="button"
                      disabled={kycCheckingMatch || !nidValidation?.valid}
                      onClick={handleCheckIdentityMatch}
                      className="h-12 px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-black text-[11px] font-black shrink-0 active:scale-95 transition-all disabled:opacity-40"
                    >
                      {kycCheckingMatch ? 'بررسی...' : 'بررسی یکتابودن'}
                    </button>
                  )}
                </div>
                {nidValidation && (
                  <p className={`text-[10px] font-bold ${nidValidation.valid ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {nidValidation.valid ? 'فرمت کد ملی صحیح است' : nidValidation.error}
                  </p>
                )}
                {kycMatchState?.note && (
                  <p className={`text-[10px] font-bold px-2.5 py-1.5 rounded-xl ${
                    kycMatchState.status === 'matched'
                      ? 'bg-emerald-500/10 text-emerald-500'
                      : kycMatchState.status === 'mismatch'
                      ? 'bg-rose-500/10 text-rose-500'
                      : 'bg-amber-500/10 text-amber-500'
                  }`}>
                    {kycMatchState.note}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300">شماره کارت بانکی به نام خود شخص (۱۶ رقم)</label>
                <input
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={19}
                  value={formatIranianCard(kycBankCard)}
                  disabled={user?.kyc_status === 'verified'}
                  onChange={(e) => setKycBankCard(normalizeDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 16))}
                  placeholder="6037-99xx-xxxx-xxxx"
                  className="input-refined text-center font-sans tabular-nums tracking-wider disabled:opacity-60"
                />
                {cardValidation && (
                  <p className={`text-[10px] font-bold ${cardValidation.valid ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {cardValidation.valid
                      ? `کارت معتبر${cardValidation.bankName ? ` · ${cardValidation.bankName}` : ''}`
                      : 'شماره کارت ۱۶ رقمی معتبر نیست'}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <input
                  ref={kycFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleKycImageUpload(e, 'card')}
                  className="hidden"
                />
                {kycCardUrl ? (
                  <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
                    <img src={kycCardUrl} alt="تصویر کارت ملی" className="w-16 h-11 rounded-xl object-cover" />
                    <span className="text-[11px] font-bold text-emerald-500 flex-1">تصویر کارت ملی آماده بررسی</span>
                    {user?.kyc_status !== 'verified' && (
                      <button
                        type="button"
                        onClick={() => setKycCardUrl('')}
                        className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ) : (
                  user?.kyc_status !== 'verified' && (
                    <button
                      type="button"
                      disabled={kycUploading !== null}
                      onClick={() => kycFileInputRef.current?.click()}
                      className="w-full h-11 rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18202e] text-xs font-bold text-slate-600 dark:text-slate-200 flex items-center justify-center gap-2 hover:border-blue-500 transition-colors"
                    >
                      <ImageIcon size={15} />
                      {kycUploading === 'card' ? 'در حال بارگذاری...' : 'آپلود تصویر کارت ملی (الزامی)'}
                    </button>
                  )
                )}
              </div>

              <div className="space-y-2">
                <input
                  ref={kycSelfieInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleKycImageUpload(e, 'selfie')}
                  className="hidden"
                />
                {kycSelfieUrl ? (
                  <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
                    <img src={kycSelfieUrl} alt="تصویر سلفی" className="w-16 h-11 rounded-xl object-cover" />
                    <span className="text-[11px] font-bold text-emerald-500 flex-1">تصویر سلفی با کارت ملی آماده بررسی</span>
                    {user?.kyc_status !== 'verified' && (
                      <button
                        type="button"
                        onClick={() => setKycSelfieUrl('')}
                        className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ) : (
                  user?.kyc_status !== 'verified' && (
                    <button
                      type="button"
                      disabled={kycUploading !== null}
                      onClick={() => kycSelfieInputRef.current?.click()}
                      className="w-full h-11 rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18202e] text-xs font-bold text-slate-600 dark:text-slate-200 flex items-center justify-center gap-2 hover:border-blue-500 transition-colors"
                    >
                      <Camera size={15} />
                      {kycUploading === 'selfie' ? 'در حال بارگذاری...' : 'آپلود سلفی همراه با کارت ملی (الزامی)'}
                    </button>
                  )
                )}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-300">
                شماره همراه ثبت‌شده:{' '}
                {user?.phone_number ? (
                  <span dir="ltr" className="font-mono">{user.phone_number}</span>
                ) : (
                  <span className="text-amber-500 font-bold">ثبت نشده (ابتدا شماره خود را در ربات تایید کنید)</span>
                )}
              </p>
            </div>
            {user?.kyc_status !== 'verified' && (
              <button
                type="button"
                disabled={kycSubmitting || kycUploading !== null}
                onClick={handleSubmitKyc}
                className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs active:scale-95 transition-all disabled:opacity-50"
              >
                {kycSubmitting ? 'در حال ثبت...' : 'ارسال مدارک به صف بررسی احراز هویت'}
              </button>
            )}
          </div>
        )}

        {type === 'notif_prefs' && (
          <div className="space-y-4 text-right pt-2">
            <h3 className="text-lg font-black text-slate-900 dark:text-white">تنظیمات اعلان لحظه‌ای</h3>
            <p className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
              علاوه بر پیام‌رسان تلگرام، می‌توانید اعلان‌های مرورگر را برای تغییر وضعیت معاملات و پیام‌های جدید فعال کنید.
            </p>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">وضعیت مجوز مرورگر</span>
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black ${
                    pushPermission === 'granted'
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : pushPermission === 'denied'
                      ? 'bg-rose-500/15 text-rose-500'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {pushPermission === 'granted'
                    ? 'مجاز'
                    : pushPermission === 'denied'
                    ? 'مسدود'
                    : pushPermission === 'unsupported'
                    ? 'پشتیبانی نمی‌شود'
                    : 'در انتظار تایید'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-300">
                <span>دستگاه‌های ثبت‌شده در سرور</span>
                <span className="font-mono font-bold">{pushSubCount} دستگاه</span>
              </div>

              <div className="flex gap-2 pt-1">
                {pushPermission === 'granted' && pushActive ? (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={async () => {
                      setPushBusy(true);
                      await onDisablePush?.();
                      setPushBusy(false);
                    }}
                    className="flex-1 h-10 rounded-xl bg-rose-500/15 text-rose-500 border border-rose-500/30 text-xs font-black active:scale-95 transition-all"
                  >
                    غیرفعال‌سازی روی این مرورگر
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pushBusy || pushPermission === 'unsupported'}
                    onClick={async () => {
                      setPushBusy(true);
                      await onEnablePush?.();
                      setPushBusy(false);
                    }}
                    className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black active:scale-95 transition-all disabled:opacity-50"
                  >
                    فعال‌سازی اعلان در این مرورگر
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {[
                { key: 'deals_enabled', label: 'تغییرات وضعیت و تایید معاملات' },
                { key: 'messages_enabled', label: 'پیام‌های جدید در چت مستقیم و قراردادها' },
                { key: 'channels_enabled', label: 'پست‌های جدید کانال‌های اطلاع‌رسانی' },
                { key: 'foreground_alerts', label: 'نمایش اعلان دسکتاپ هنگام باز بودن سایت' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between cursor-pointer"
                >
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean((notifPrefs || DEFAULT_NOTIFICATION_PREFS)[item.key as keyof NotificationPreferences])}
                    onChange={(e) => onUpdateNotifPrefs?.({ [item.key]: e.target.checked })}
                    className="w-4 h-4 accent-blue-600 cursor-pointer"
                  />
                </label>
              ))}
            </div>

            <button
              type="button"
              onClick={onTestPush}
              className="w-full h-11 rounded-xl bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] text-xs font-black text-slate-800 dark:text-white hover:border-blue-500/50 active:scale-95 transition-all"
            >
              ارسال اعلان آزمایشی
            </button>
          </div>
        )}

        {type === 'security' && (
          <div className="space-y-4 text-right pt-2">
            <div className="space-y-1 pl-10">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">امنیت و نشست‌های فعال</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-300 leading-relaxed">
                ورود دو مرحله‌ای از طریق ربات رسمی تلگرام میانجی فعال است و هر کد تایید تنها یک‌بار و تا ۱۵ دقیقه معتبر است.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300 font-bold">
              <ShieldCheck size={18} className="shrink-0" />
              <span>محافظت نشست امضاشده (HMAC) و کنترل دسترسی دستگاه‌ها فعال است.</span>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 dark:text-white">دستگاه‌های متصل ({sessions.length})</span>
                {sessions.some((s) => !s.is_current) && (
                  <button
                    type="button"
                    disabled={sessionBusyId === '__others__'}
                    onClick={() => setPendingRevokeConfirm({ type: 'others' })}
                    className="h-8 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 border border-rose-500/30 text-[10px] font-black active:scale-95 transition-all disabled:opacity-50"
                  >
                    {sessionBusyId === '__others__' ? 'در حال خروج...' : 'خروج از همه نشست‌های دیگر'}
                  </button>
                )}
              </div>

              {sessionsLoading ? (
                <div className="space-y-2">
                  {[1, 2].map((i) => (
                    <div key={i} className="h-16 rounded-2xl bg-slate-100 dark:bg-white/5 animate-pulse" />
                  ))}
                </div>
              ) : sessions.length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#18202e] text-center text-xs text-slate-500 dark:text-slate-300">
                  اطلاعاتی از نشست‌های فعال در دسترس نیست.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {sessions.map((s) => {
                    const isMobile = /Android|iPhone|iPad|موبایل/i.test(`${s.device_label || ''} ${s.platform || ''}`);
                    return (
                      <div
                        key={s.id}
                        className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                          s.is_current
                            ? 'bg-blue-600/10 border-blue-500/40'
                            : 'bg-slate-50 dark:bg-[#18202e] border-slate-200/80 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center text-blue-600 dark:text-white shrink-0">
                            {isMobile ? <Smartphone size={17} /> : <Monitor size={17} />}
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                                {s.device_label || 'مرورگر وب'}
                              </span>
                              {s.is_current && (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-white text-[9px] font-black">
                                  نشست فعلی
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-300">
                              <span dir="ltr" className="font-mono">{s.ip_masked || '—'}</span>
                              <span>·</span>
                              <span>{formatDateTimeFa(s.last_seen_at || s.created_at)}</span>
                            </div>
                          </div>
                        </div>

                        {!s.is_current && (
                          <button
                            type="button"
                            disabled={sessionBusyId === s.id}
                            onClick={() => setPendingRevokeConfirm({ type: 'single', session: s })}
                            className="h-8 px-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/25 text-[10px] font-black shrink-0 disabled:opacity-50"
                          >
                            {sessionBusyId === s.id ? '...' : 'خروج'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingRevokeConfirm)}
        title={
          pendingRevokeConfirm?.type === 'others'
            ? 'خروج از تمامی نشست‌های دیگر'
            : 'قطع دسترسی دستگاه'
        }
        description={
          pendingRevokeConfirm?.type === 'others'
            ? 'تمامی دستگاه‌های دیگر از حساب کاربری شما خارج می‌شوند و تنها همین دستگاه متصل باقی می‌ماند.'
            : 'نشست این دستگاه بسته شده و برای استفاده مجدد نیاز به ورود دوباره دارد.'
        }
        previewText={
          pendingRevokeConfirm?.type === 'single'
            ? `${pendingRevokeConfirm.session?.device_label || 'مرورگر وب'}${
                pendingRevokeConfirm.session?.ip_masked ? ` (${pendingRevokeConfirm.session.ip_masked})` : ''
              }`
            : undefined
        }
        confirmLabel="بله، خروج از نشست"
        cancelLabel="انصراف"
        tone="danger"
        icon="logout"
        busy={Boolean(sessionBusyId)}
        onCancel={() => {
          if (!sessionBusyId) setPendingRevokeConfirm(null);
        }}
        onConfirm={async () => {
          if (!pendingRevokeConfirm) return;
          if (pendingRevokeConfirm.type === 'others') {
            await handleRevokeOtherSessions();
          } else {
            await handleRevokeSession(pendingRevokeConfirm.session.id);
          }
          setPendingRevokeConfirm(null);
        }}
      />
    </motion.div>
  );
}

function NotificationsView({
  notifications,
  setNotifications,
  setView,
  onOpenNotification,
}: {
  notifications: any[];
  setNotifications: React.Dispatch<React.SetStateAction<any[]>>;
  setView: (v: View) => void;
  onOpenNotification?: (note: any) => void;
}) {
  const markAsRead = async (id: string) => {
    const next = notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n));
    setNotifications(next);
    try {
      await apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify({ id })
      });
    } catch {}
  };

  const markAllAsRead = async () => {
    const next = notifications.map((n) => ({ ...n, is_read: true }));
    setNotifications(next);
    try {
      await apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify({})
      });
    } catch {}
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 pb-20">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setView('dashboard')}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#202126] border border-slate-200/80 dark:border-transparent flex items-center justify-center text-slate-700 dark:text-white active:scale-95 transition-all shadow-none"
          >
            <ChevronRight size={20} />
          </button>
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">اعلان‌ها</h2>
            <p className="text-[10px] text-blue-600 dark:text-slate-300 uppercase tracking-widest font-bold">Notifications</p>
          </div>
        </div>
        {notifications.some((n) => !n.is_read) && (
          <button onClick={markAllAsRead} className="text-xs font-bold text-blue-600 dark:text-white px-3 py-1.5 bg-white dark:bg-[#202126] border border-slate-200/80 dark:border-transparent rounded-xl shadow-none">
            خواندن همه
          </button>
        )}
      </div>

      <div className="space-y-3">
        {notifications.length === 0 ? (
          <div className="card-refined p-12 text-center text-slate-500 dark:text-slate-300">
            <Bell size={36} className="mx-auto mb-3 text-slate-400/60" />
            <p className="text-xs font-bold">هیچ اعلانی وجود ندارد</p>
          </div>
        ) : (
          notifications.map((n: any) => (
            <div
              key={n.id}
              onClick={() => {
                if (!n.is_read) void markAsRead(n.id);
                if (n.url || n.contract_id) onOpenNotification?.(n);
              }}
              className={`card-refined p-5 flex items-start gap-4 cursor-pointer transition-all hover:bg-slate-50/70 dark:hover:bg-[#23252c] ${!n.is_read ? 'ring-1 ring-[#3390EC]/45 dark:ring-[#3390EC]/50' : ''}`}
            >
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  !n.is_read ? 'bg-[#3390EC] text-white' : 'bg-slate-100 dark:bg-[#282A30] text-blue-500 dark:text-white'
                }`}
              >
                <Bell size={18} />
              </div>
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">{n.title || 'اعلان جدید'}</h4>
                  {!n.is_read && <span className="text-[10px] font-black text-blue-600 dark:text-white">جدید</span>}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">{n.message || n.body || n.text || ''}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </motion.div>
  );
}

function TelegramReceiptImage({
  src,
  alt,
  className,
  style,
}: {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const isProxy =
    typeof src === 'string' &&
    (src.startsWith('/api/telegram/file/') || src.startsWith('/api/admin/receipts/'));
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isProxy) {
      setBlobUrl(null);
      setFailed(false);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    setFailed(false);
    setBlobUrl(null);

    (async () => {
      try {
        const headers = await getAuthHeaders(false);
        const res = await fetch(src, { headers });
        if (!res.ok) throw new Error('proxy_fetch_failed');
        const blob = await res.blob();
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      } catch {
        if (active) setFailed(true);
      }
    })();

    return () => {
      active = false;
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {}
      }
    };
  }, [src, isProxy]);

  if (!isProxy) {
    return <img src={src} alt={alt} className={className} style={style} draggable={false} />;
  }
  if (failed) {
    return (
      <div className={`${className || ''} flex flex-col items-center justify-center gap-1 bg-slate-100 dark:bg-white/5 text-slate-400 p-2 text-center`}>
        <ImageIcon size={18} />
        <span className="text-[9px] font-bold leading-tight">عدم دسترسی به تصویر فیش</span>
      </div>
    );
  }
  if (!blobUrl) {
    return (
      <div className={`${className || ''} flex items-center justify-center bg-slate-100 dark:bg-white/5 animate-pulse`}>
        <ImageIcon size={18} className="text-slate-400" />
      </div>
    );
  }
  return <img src={blobUrl} alt={alt} className={className} style={style} draggable={false} />;
}

function ReceiptZoomModal({
  src,
  onClose,
}: {
  src: string;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)));
      if (e.key === '-') setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const resetView = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/90 backdrop-blur-md z-[1300] flex flex-col items-center justify-center p-4 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-[#0e1420] border border-white/15 rounded-3xl overflow-hidden flex flex-col shadow-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#131924]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, +(z + 0.35).toFixed(2)))}
              title="بزرگ‌نمایی"
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1"
            >
              <ZoomIn size={15} />
              <span className="hidden sm:inline">بزرگ‌نمایی</span>
            </button>
            <span dir="ltr" className="px-2.5 py-1 rounded-lg bg-black/30 text-[11px] font-mono font-bold text-slate-200 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => {
                setZoom((z) => {
                  const next = Math.max(0.75, +(z - 0.35).toFixed(2));
                  if (next <= 1) setOffset({ x: 0, y: 0 });
                  return next;
                });
              }}
              title="کوچک‌نمایی"
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1"
            >
              <ZoomOut size={15} />
              <span className="hidden sm:inline">کوچک‌نمایی</span>
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              title="چرخش ۹۰ درجه"
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1"
            >
              <RotateCw size={15} />
              <span className="hidden sm:inline">چرخش</span>
            </button>
            <button
              type="button"
              onClick={resetView}
              title="بازنشانی"
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
            >
              <RefreshCw size={14} />
              <span className="hidden sm:inline">بازنشانی</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-rose-500/30 text-white flex items-center justify-center"
            title="بستن"
          >
            <X size={18} />
          </button>
        </div>
        <div
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.2 : -0.2;
            setZoom((z) => {
              const next = Math.max(0.75, Math.min(4, +(z + delta).toFixed(2)));
              if (next <= 1) setOffset({ x: 0, y: 0 });
              return next;
            });
          }}
          onDoubleClick={() => {
            if (zoom > 1) {
              setZoom(1);
              setOffset({ x: 0, y: 0 });
            } else {
              setZoom(2.2);
            }
          }}
          onPointerDown={(e) => {
            if (zoom <= 1) return;
            setDragging(true);
            dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragging || !dragStartRef.current) return;
            setOffset({
              x: dragStartRef.current.ox + (e.clientX - dragStartRef.current.x),
              y: dragStartRef.current.oy + (e.clientY - dragStartRef.current.y),
            });
          }}
          onPointerUp={() => {
            setDragging(false);
            dragStartRef.current = null;
          }}
          className={`relative w-full h-[72vh] overflow-hidden flex items-center justify-center bg-[#090d14] select-none ${zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'}`}
        >
          <TelegramReceiptImage
            src={src}
            alt="پیش‌نمایش تصویر فیش"
            className="max-w-full max-h-full object-contain transition-transform duration-150"
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom}) rotate(${rotation}deg)`,
            }}
          />
        </div>
        <div className="px-4 py-2 text-[10px] text-slate-400 text-center bg-[#131924] border-t border-white/10">
          برای بزرگ‌نمایی دوبار کلیک کنید یا از غلتک ماوس استفاده نمایید؛ هنگام بزرگ‌نمایی می‌توانید تصویر را جابه‌جا کنید.
        </div>
      </div>
    </div>
  );
}

function AdminPanelView({
  user,
  contracts,
  platformLimits,
  platformStats,
  persistenceStatus,
  onPersistenceUpdated,
  setView,
  notify,
  onImpersonate,
  onLimitsUpdated,
  initialTab,
  onInitialTabConsumed,
}: {
  user: UserProfile | null;
  contracts: Contract[];
  platformLimits?: PlatformLimits;
  platformStats?: { total_fees_collected: number };
  persistenceStatus?: {
    mode: 'supabase' | 'firestore' | 'local_disk' | 'memory_ephemeral';
    supabaseReady?: boolean;
    supabaseConfigured?: boolean;
    supabaseHost?: string | null;
    firebaseAdminReady: boolean;
    projectId: string;
    databaseId: string;
    credentialSource: string;
    credentialDetail?: string;
    lastError: string | null;
    verifiedAt: string | null;
  } | null;
  onPersistenceUpdated?: (p: any) => void;
  setView: (v: View) => void;
  notify: (m: string, t?: ToastState['type']) => void;
  onImpersonate: (payload: { user: any; customToken?: string | null; sessionToken?: string | null }) => Promise<void>;
  onLimitsUpdated: (limits: PlatformLimits) => void;
  initialTab?: 'receipts' | 'manage_users' | 'kyc' | 'support' | 'finance' | 'deals' | 'users' | 'readiness' | null;
  onInitialTabConsumed?: () => void;
}) {
  const isOwner = user?.role === 'owner';
  const isSupportRole = user?.role === 'support';
  const canManageReceipts = hasAdminPermission(user, 'manage_receipts') || hasAdminPermission(user, 'manage_finance');
  const canManageUsers = hasAdminPermission(user, 'manage_users');
  const canManageKyc = hasAdminPermission(user, 'manage_kyc');
  const canManageSupport = hasAdminPermission(user, 'manage_support');
  const canManageFinance = hasAdminPermission(user, 'manage_finance');
  const canManageDisputes = hasAdminPermission(user, 'manage_disputes');

  type AdminTabKey = 'receipts' | 'manage_users' | 'kyc' | 'support' | 'finance' | 'deals' | 'users' | 'readiness';
  const firstPermittedTab = (): AdminTabKey => {
    if (canManageReceipts) return 'receipts';
    if (canManageSupport) return 'support';
    if (canManageKyc) return 'kyc';
    if (canManageFinance) return 'finance';
    if (canManageUsers) return 'manage_users';
    if (canManageDisputes) return 'deals';
    return isOwner ? 'users' : 'receipts';
  };

  const [activeTab, setActiveTab] = useState<AdminTabKey>(() => {
    if (initialTab) return initialTab;
    return firstPermittedTab();
  });
  useEffect(() => {
    if (!initialTab) return;
    setActiveTab(initialTab);
    onInitialTabConsumed?.();
  }, [initialTab]);

  const [unifiedReceipts, setUnifiedReceipts] = useState<any[]>([]);
  const [receiptFilter, setReceiptFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [receiptTypeFilter, setReceiptTypeFilter] = useState<'all' | 'wallet' | 'contract' | 'milestone' | 'extra_edit'>('all');
  const [receiptSearchQuery, setReceiptSearchQuery] = useState('');
  const [receiptLast4Query, setReceiptLast4Query] = useState('');
  const [receiptAmountQuery, setReceiptAmountQuery] = useState('');
  const [receiptAmountOverrideMap, setReceiptAmountOverrideMap] = useState<Record<string, string>>({});
  const [receiptRejectReasonMap, setReceiptRejectReasonMap] = useState<Record<string, string>>({});
  const [pendingReceiptConfirm, setPendingReceiptConfirm] = useState<{ receipt: any; decision: 'approved' | 'rejected'; overrideAmount?: number } | null>(null);
  const [newStaffMode, setNewStaffMode] = useState<'create' | 'promote'>('create');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'support' | 'admin'>('support');
  const [newStaffPerms, setNewStaffPerms] = useState<AdminPermissions>({ ...DEFAULT_SUPPORT_PERMISSIONS });
  const [promoteUserId, setPromoteUserId] = useState('');
  const [promoteBusy, setPromoteBusy] = useState(false);
  const [supportInquiries, setSupportInquiries] = useState<any[]>([]);
  const [manualSlips, setManualSlips] = useState<any[]>([]);
  const [financeFilter, setFinanceFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [kycUsers, setKycUsers] = useState<any[]>([]);
  const [allAdminUsers, setAllAdminUsers] = useState<any[]>([]);
  const [kycFilter, setKycFilter] = useState<'pending' | 'verified' | 'rejected' | 'all'>('pending');
  const [feeSummary, setFeeSummary] = useState<{
    platform_fee_percent: number;
    total_fees_collected: number;
    recent_fee_transactions: any[];
  } | null>(null);
  const [financeReport, setFinanceReport] = useState<{
    summary: {
      platform_fee_percent: number;
      total_fees_collected: number;
      fees_7d: number;
      fees_30d: number;
      approved_deposits_total: number;
      approved_withdraws_total: number;
      total_user_wallets: number;
      total_escrow_locked: number;
      deals_total: number;
      deals_completed: number;
      deals_disputed: number;
    };
    transactions: any[];
    wallet_requests: any[];
  } | null>(null);
  const [readinessData, setReadinessData] = useState<{
    env?: string;
    persistence?: {
      mode?: string;
      projectId?: string;
      databaseId?: string;
      supabaseHost?: string | null;
      lastError?: string | null;
      lastWriteError?: string | null;
    };
    checks?: Array<{ id: string; label: string; ok: boolean; severity: string; detail: string }>;
    db_tables?: Array<{ name: string; ok: boolean; count: number | null; error?: string }>;
    rpc_status?: { ok: boolean; detail: string };
    bot_sync_telemetry?: {
      lastBotSyncAt: string | null;
      lastBotSyncAction: string | null;
      lastBotSyncError: string | null;
      botSyncSuccessCount: number;
      botSyncAuthFailCount: number;
      users_row_count: number | null;
    };
    runtime_logs?: Array<{
      id: string;
      level: 'error' | 'warn' | 'info' | 'success';
      source: string;
      message: string;
      detail?: string;
      created_at: string;
    }>;
    security_logs?: Array<{
      id: string;
      user_id?: string | null;
      phone_number?: string | null;
      event: string;
      category: string;
      status: string;
      details?: string;
      ip?: string;
      created_at: string;
    }>;
    audit_logs?: Array<{
      id: string;
      actor_id: string;
      actor_name: string;
      actor_role: string;
      action: string;
      summary: string;
      target_type?: string;
      target_id?: string;
      created_at: string;
    }>;
  } | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [testConnLoading, setTestConnLoading] = useState(false);
  const [testConnResult, setTestConnResult] = useState<{ supabase?: any; telegram?: any } | null>(null);
  const [readinessLogTab, setReadinessLogTab] = useState<'runtime' | 'security' | 'audit'>('runtime');
  const [runtimeLevelFilter, setRuntimeLevelFilter] = useState<'all' | 'error' | 'warn' | 'info' | 'success'>('all');
  const [runtimeSourceFilter, setRuntimeSourceFilter] = useState<string>('all');
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [rbacSavingId, setRbacSavingId] = useState<string | null>(null);
  const [allDeals, setAllDeals] = useState<Contract[]>(contracts);
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [kycReasonMap, setKycReasonMap] = useState<Record<string, string>>({});
  const [previewSlipUrl, setPreviewSlipUrl] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingSlipConfirm, setPendingSlipConfirm] = useState<{ slip: any; decision: 'approved' | 'rejected' } | null>(null);
  const [pendingKycConfirm, setPendingKycConfirm] = useState<{ user: any; decision: 'verified' | 'rejected' } | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [localPersistence, setLocalPersistence] = useState(persistenceStatus || null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const dbStatus = localPersistence || persistenceStatus;

  useEffect(() => {
    const allowedMap: Record<AdminTabKey, boolean> = {
      receipts: canManageReceipts,
      manage_users: canManageUsers,
      kyc: canManageKyc,
      support: canManageSupport,
      finance: canManageFinance,
      deals: canManageDisputes,
      users: isOwner,
      readiness: isOwner,
    };
    if (!allowedMap[activeTab]) {
      setActiveTab(firstPermittedTab());
    }
  }, [activeTab, isOwner, canManageReceipts, canManageUsers, canManageKyc, canManageSupport, canManageFinance, canManageDisputes]);

  useEffect(() => {
    if (persistenceStatus) setLocalPersistence(persistenceStatus);
  }, [persistenceStatus]);

  useEffect(() => {
    setAllDeals(contracts);
  }, [contracts]);

  const fetchReadinessData = async () => {
    if (!isOwner) return;
    setReadinessLoading(true);
    try {
      const res = await apiFetch<any>('/api/admin/system/readiness');
      if (res?.success) {
        setReadinessData(res);
        if (res.persistence) {
          setLocalPersistence(res.persistence);
          onPersistenceUpdated?.(res.persistence);
        }
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در دریافت وضعیت و لاگ‌های سیستم', 'error');
    } finally {
      setReadinessLoading(false);
    }
  };

  const handleTestConnection = async () => {
    if (!isOwner) return;
    setTestConnLoading(true);
    try {
      const res = await apiFetch<{ success: boolean; results?: { supabase?: any; telegram?: any }; error?: string }>(
        '/api/admin/system/test-connection',
        {
          method: 'POST',
          body: JSON.stringify({ target: 'all' }),
        }
      );
      if (res?.success && res.results) {
        setTestConnResult(res.results);
        const sbOk = Boolean(res.results.supabase?.ok);
        const tgOk = Boolean(res.results.telegram?.ok);
        notify(
          sbOk && tgOk
            ? `اتصال دیتابیس (${res.results.supabase.latency_ms}ms) و ربات @${res.results.telegram.username || 'bot'} برقرار است`
            : `نتیجه تست: دیتابیس ${sbOk ? 'متصل' : 'ناموفق'} | ربات ${tgOk ? 'متصل' : 'ناموفق'}`,
          sbOk && tgOk ? 'success' : 'error'
        );
      }
      await fetchReadinessData();
    } catch (err: any) {
      notify(err?.message || 'خطا در اجرای تست زنده اتصال', 'error');
    } finally {
      setTestConnLoading(false);
    }
  };

  const handleClearRuntimeLogs = async () => {
    if (!isOwner) return;
    try {
      const res = await apiFetch<{ success: boolean }>('/api/admin/system/clear-runtime-logs', { method: 'POST' });
      if (res?.success) {
        notify('لاگ‌های زنده سرور پاک‌سازی شد', 'success');
        await fetchReadinessData();
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در پاک‌سازی لاگ‌ها', 'error');
    }
  };

  const handleExportDiagnosticLogs = () => {
    if (!readinessData) return;
    const blob = new Blob([JSON.stringify(readinessData, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mianji-diagnostics-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('خروجی گزارش تشخیصی سیستم دانلود شد', 'success');
  };

  const handleCopyLogEntry = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLogId(id);
      setTimeout(() => setCopiedLogId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      notify('امکان کپی خودکار در این مرورگر وجود ندارد', 'error');
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadAdminFeeds = async () => {
      const [rcptRes, supRes, finRes, dealsRes, usersRes, feeRes, finReportRes, limRes] = await Promise.allSettled([
        canManageReceipts
          ? apiFetch<{ success: boolean; receipts?: any[] }>('/api/admin/pending-receipts')
          : Promise.resolve(null),
        canManageSupport
          ? apiFetch<{ success: boolean; tickets?: any[] }>('/api/support/tickets?scope=admin')
          : Promise.resolve(null),
        canManageFinance
          ? apiFetch<{ success: boolean; requests?: any[] }>('/api/wallet/requests?scope=admin')
          : Promise.resolve(null),
        canManageDisputes
          ? apiFetch<{ success: boolean; deals?: Contract[] }>('/api/deals?scope=all')
          : Promise.resolve(null),
        isOwner || canManageUsers || canManageKyc
          ? apiFetch<{ success: boolean; users?: any[] }>('/api/admin/users')
          : Promise.resolve(null),
        canManageFinance
          ? apiFetch<{ success: boolean; platform_fee_percent: number; total_fees_collected: number; recent_fee_transactions: any[] }>('/api/admin/finance/summary')
          : Promise.resolve(null),
        canManageFinance
          ? apiFetch<any>('/api/admin/finance/report')
          : Promise.resolve(null),
        apiFetch<{ success: boolean; limits?: PlatformLimits; persistence?: any }>('/api/limits/effective'),
      ]);
      if (cancelled) return;
      if (rcptRes.status === 'fulfilled' && rcptRes.value?.success && Array.isArray(rcptRes.value.receipts)) {
        setUnifiedReceipts(rcptRes.value.receipts);
      }
      if (supRes.status === 'fulfilled' && supRes.value?.success && Array.isArray(supRes.value.tickets)) {
        setSupportInquiries(supRes.value.tickets);
      }
      if (finRes.status === 'fulfilled' && finRes.value?.success && Array.isArray(finRes.value.requests)) {
        setManualSlips(finRes.value.requests);
      }
      if (dealsRes.status === 'fulfilled' && dealsRes.value?.success && Array.isArray(dealsRes.value.deals)) {
        setAllDeals(dealsRes.value.deals);
      }
      if (usersRes.status === 'fulfilled' && usersRes.value?.success && Array.isArray(usersRes.value.users)) {
        setAllAdminUsers(usersRes.value.users);
        setKycUsers(usersRes.value.users.filter((u) => Boolean(u.national_id || u.kyc_id_card_url || u.kyc_selfie_url || u.kyc_bank_card || u.kyc_submitted_at)));
      }
      if (feeRes.status === 'fulfilled' && feeRes.value?.success) {
        setFeeSummary(feeRes.value);
      }
      if (finReportRes.status === 'fulfilled' && finReportRes.value?.success) {
        setFinanceReport(finReportRes.value);
      }
      if (limRes.status === 'fulfilled' && limRes.value?.success) {
        if (limRes.value.limits) {
          onLimitsUpdated(limRes.value.limits);
        }
        if (limRes.value.persistence) {
          setLocalPersistence(limRes.value.persistence);
          onPersistenceUpdated?.(limRes.value.persistence);
        }
      }
    };

    loadAdminFeeds();
    if (isOwner) {
      fetchReadinessData();
    }

    const offReceipt = realtimeClient.on('receipt:updated', (payload: any) => {
      if (!payload?.receipt) return;
      const r = payload.receipt;
      setUnifiedReceipts((prev) => {
        const exists = prev.some((x) => x.id === r.id);
        return exists ? prev.map((x) => (x.id === r.id ? { ...x, ...r } : x)) : [r, ...prev];
      });
      if (r.source_table === 'wallet_requests') {
        setManualSlips((prev) => {
          const exists = prev.some((x) => x.id === r.id);
          return exists ? prev.map((x) => (x.id === r.id ? { ...x, ...r } : x)) : [r, ...prev];
        });
      }
    });

    const offTicket = realtimeClient.on('ticket:updated', (payload: any) => {
      if (!payload?.ticket) return;
      const t = payload.ticket;
      setSupportInquiries((prev) => {
        const exists = prev.some((x) => x.id === t.id);
        return exists ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev];
      });
    });

    const offWallet = realtimeClient.on('wallet:updated', (payload: any) => {
      if (!payload?.request) return;
      const r = payload.request;
      setManualSlips((prev) => {
        const exists = prev.some((x) => x.id === r.id);
        return exists ? prev.map((x) => (x.id === r.id ? r : x)) : [r, ...prev];
      });
    });

    const offKyc = realtimeClient.on('kyc:updated', (payload: any) => {
      if (!payload?.user) return;
      const u = payload.user;
      setKycUsers((prev) => {
        const exists = prev.some((x) => x.id === u.id);
        return exists ? prev.map((x) => (x.id === u.id ? u : x)) : [u, ...prev];
      });
    });

    const offDeal = realtimeClient.on('deal:updated', (payload: any) => {
      if (!payload?.contract) return;
      const d = payload.contract as Contract;
      setAllDeals((prev) => {
        const exists = prev.some((x) => x.contract_id === d.contract_id);
        return exists ? prev.map((x) => (x.contract_id === d.contract_id ? d : x)) : [d, ...prev];
      });
    });

    return () => {
      cancelled = true;
      offReceipt();
      offTicket();
      offWallet();
      offKyc();
      offDeal();
    };
  }, [isOwner, canManageReceipts, canManageUsers, canManageKyc, canManageSupport, canManageFinance, canManageDisputes]);

  const handleToggleAdminPermission = async (targetUser: any, permKey: AdminPermissionKey, value: boolean) => {
    const tid = String(targetUser.id);
    const currentPerms = normalizeAdminPermissions(targetUser.permissions, targetUser.role);
    const nextPerms: AdminPermissions = { ...currentPerms, [permKey]: value };
    setRbacSavingId(`${tid}:${permKey}`);
    try {
      const res = await apiFetch<{ success: boolean; user?: any; permissions?: AdminPermissions }>(
        `/api/admin/users/${encodeURIComponent(tid)}/permissions`,
        {
          method: 'PATCH',
          body: JSON.stringify({ role: targetUser.role, permissions: nextPerms }),
        }
      );
      if (res.success && res.user) {
        setAllAdminUsers((prev) => prev.map((u) => (String(u.id) === tid ? res.user : u)));
        notify(`دسترسی «${targetUser.full_name || tid}» ذخیره شد`, 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در به‌روزرسانی دسترسی', 'error');
    } finally {
      setRbacSavingId(null);
    }
  };

  const handleChangeStaffRole = async (targetUser: any, nextRole: 'support' | 'admin' | 'user') => {
    const tid = String(targetUser.id);
    setRbacSavingId(`${tid}:role`);
    try {
      const res = await apiFetch<{ success: boolean; user?: any }>(
        `/api/admin/users/${encodeURIComponent(tid)}/permissions`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            role: nextRole,
            permissions: nextRole === 'support' ? DEFAULT_SUPPORT_PERMISSIONS : nextRole === 'admin' ? DEFAULT_ADMIN_PERMISSIONS : {},
          }),
        }
      );
      if (res.success && res.user) {
        setAllAdminUsers((prev) => prev.map((u) => (String(u.id) === tid ? res.user : u)));
        notify(
          nextRole === 'support'
            ? 'نقش به «پشتیبان» تغییر یافت'
            : nextRole === 'admin'
            ? 'نقش به «ادمین» تغییر یافت'
            : 'دسترسی مدیریتی لغو شد',
          'success'
        );
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در تغییر نقش', 'error');
    } finally {
      setRbacSavingId(null);
    }
  };

  const handleCreateOrPromoteStaff = async () => {
    setPromoteBusy(true);
    try {
      if (newStaffMode === 'create') {
        if (!newStaffName.trim() || !newStaffPhone.trim()) {
          notify('نام کامل و شماره همراه پشتیبان الزامی است', 'error');
          return;
        }
        const res = await apiFetch<{ success: boolean; user?: any }>('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            full_name: newStaffName.trim(),
            phone_number: newStaffPhone.trim(),
            role: newStaffRole,
            permissions: newStaffPerms,
            kyc_status: 'verified',
          }),
        });
        if (res.success && res.user) {
          setAllAdminUsers((prev) => [res.user, ...prev]);
          setNewStaffName('');
          setNewStaffPhone('');
          setNewStaffPerms({ ...DEFAULT_SUPPORT_PERMISSIONS });
          notify(`${newStaffRole === 'support' ? 'پشتیبان' : 'ادمین'} جدید با موفقیت اضافه شد`, 'success');
        }
      } else {
        if (!promoteUserId) {
          notify('لطفاً یک کاربر را انتخاب کنید', 'error');
          return;
        }
        const res = await apiFetch<{ success: boolean; user?: any }>(
          `/api/admin/users/${encodeURIComponent(promoteUserId)}/permissions`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              role: newStaffRole,
              permissions: newStaffPerms,
            }),
          }
        );
        if (res.success && res.user) {
          setAllAdminUsers((prev) => prev.map((u) => (String(u.id) === promoteUserId ? res.user : u)));
          setPromoteUserId('');
          notify(`کاربر به ${newStaffRole === 'support' ? 'پشتیبان' : 'ادمین'} ارتقا یافت`, 'success');
        }
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در افزودن پشتیبان', 'error');
    } finally {
      setPromoteBusy(false);
    }
  };

  const handleUnifiedReceiptDecision = async (
    receipt: any,
    decision: 'approved' | 'rejected',
    overrideAmount?: number
  ) => {
    const id = String(receipt.id);
    const reason = (receiptRejectReasonMap[id] || '').trim();
    if (decision === 'rejected' && !reason) {
      notify('وارد کردن دلیل رد فیش الزامی است.', 'error');
      return;
    }
    const bodyPayload: Record<string, any> = {
      decision,
      ...(decision === 'rejected' ? { reason, reject_reason: reason } : {}),
      ...(decision === 'approved' && overrideAmount && overrideAmount > 0 ? { amount: Math.round(overrideAmount) } : {}),
    };
    setBusyId(id);
    try {
      const endpoint =
        receipt.source_table === 'wallet_requests'
          ? `/api/admin/wallet-requests/${encodeURIComponent(id)}/decide`
          : `/api/admin/pending-receipts/${encodeURIComponent(id)}/decide`;
      const res = await apiFetch<{ success: boolean; receipt?: any; request?: any; deal?: Contract; bot_notified?: boolean; notification_queued?: boolean }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(bodyPayload),
      });
      const updated = res.receipt || res.request;
      if (res.success && updated) {
        setUnifiedReceipts((prev) => prev.map((x) => (String(x.id) === id ? { ...x, ...updated } : x)));
        if (receipt.source_table === 'wallet_requests') {
          setManualSlips((prev) => prev.map((x) => (String(x.id) === id ? updated : x)));
        }
        if (res.deal) {
          setAllDeals((prev) => prev.map((d) => (d.contract_id === res.deal?.contract_id ? res.deal! : d)));
        }
        setReceiptRejectReasonMap((prev) => ({ ...prev, [id]: '' }));
        setReceiptAmountOverrideMap((prev) => ({ ...prev, [id]: '' }));
        const tgNote = res.bot_notified
          ? ' (اطلاع‌رسانی تلگرام ارسال شد)'
          : res.notification_queued
            ? ' (در حال ارسال اعلان اپلیکیشن و تلگرام)'
            : '';
        notify(
          decision === 'approved'
            ? receipt.type === 'contract' || receipt.type === 'milestone' || receipt.type === 'extra_edit'
              ? `فیش معامله تایید، موجودی قفل و قرارداد فعال شد${tgNote}`
              : `فیش تایید و کیف پول کاربر شارژ شد${tgNote}`
            : `فیش واریزی رد شد و دلیل آن ثبت گردید${tgNote}`,
          decision === 'approved' ? 'success' : 'info'
        );
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در بررسی فیش', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveSupport = async (id: string) => {
    const reply = (replyMap[id] || '').trim() || 'بررسی و تایید شد.';

    setBusyId(id);
    try {
      const res = await apiFetch<{ success: boolean; ticket?: any }>(
        `/api/admin/support/tickets/${encodeURIComponent(id)}/reply`,
        {
          method: 'POST',
          body: JSON.stringify({ reply })
        }
      );
      if (res.success && res.ticket) {
        setSupportInquiries((prev) => prev.map((s) => (s.id === id ? res.ticket : s)));
        setReplyMap((prev) => ({ ...prev, [id]: '' }));
        notify('پاسخ تیکت برای کاربر ارسال شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ارسال پاسخ پشتیبانی', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSlipDecision = async (id: string, decision: 'approved' | 'rejected') => {
    setBusyId(id);
    try {
      const res = await apiFetch<{ success: boolean; request?: any }>(
        `/api/admin/wallet-requests/${encodeURIComponent(id)}/decide`,
        {
          method: 'POST',
          body: JSON.stringify({ decision })
        }
      );
      if (res.success && res.request) {
        setManualSlips((prev) => prev.map((s) => (s.id === id ? res.request : s)));
        notify(
          decision === 'approved' ? 'درخواست مالی تایید و موجودی کاربر به‌روزرسانی شد' : 'درخواست مالی رد شد',
          decision === 'approved' ? 'success' : 'info'
        );
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت تصمیم مالی', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleKycAdminDecision = async (targetId: string, decision: 'verified' | 'rejected') => {
    setBusyId(targetId);
    try {
      const res = await apiFetch<{ success: boolean; user?: any }>(
        `/api/admin/users/${encodeURIComponent(targetId)}/kyc-decide`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            reason: decision === 'rejected' ? (kycReasonMap[targetId] || '').trim() : '',
          }),
        }
      );
      if (res.success && res.user) {
        setKycUsers((prev) => prev.map((u) => (u.id === targetId ? res.user : u)));
        notify(decision === 'verified' ? 'کد ملی و احراز هویت کاربر تایید شد' : 'درخواست احراز هویت رد شد', decision === 'verified' ? 'success' : 'info');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در بررسی احراز هویت', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; backup?: any; error?: string }>('/api/admin/backup/export');
      if (!res?.success || !res.backup) {
        throw new Error(res?.error || 'خطا در دریافت نسخه پشتیبان');
      }
      const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mianji-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('فایل پشتیبان دیتابیس با موفقیت دانلود شد', 'success');
    } catch (err: any) {
      notify(err?.message || 'خطا در دانلود نسخه پشتیبان', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const res = await apiFetch<{ success: boolean; imported?: Record<string, number>; persistence?: any; error?: string }>(
        '/api/admin/backup/import',
        {
          method: 'POST',
          body: JSON.stringify({ backup: parsed?.backup || parsed }),
        }
      );
      if (!res?.success) {
        throw new Error(res?.error || 'خطا در بازیابی فایل پشتیبان');
      }
      if (res.persistence) {
        setLocalPersistence(res.persistence);
        onPersistenceUpdated?.(res.persistence);
      }
      const counts = res.imported || {};
      notify(
        `بازیابی انجام شد (${counts.users || 0} کاربر، ${counts.deals || 0} قرارداد، ${counts.walletRequests || 0} درخواست مالی)`,
        'success'
      );
      const [dealsRes, finRes, supRes] = await Promise.allSettled([
        apiFetch<{ success: boolean; deals?: Contract[] }>('/api/deals?scope=all'),
        apiFetch<{ success: boolean; requests?: any[] }>('/api/wallet/requests?scope=admin'),
        apiFetch<{ success: boolean; tickets?: any[] }>('/api/support/tickets?scope=admin'),
      ]);
      if (dealsRes.status === 'fulfilled' && dealsRes.value?.success && Array.isArray(dealsRes.value.deals)) {
        setAllDeals(dealsRes.value.deals);
      }
      if (finRes.status === 'fulfilled' && finRes.value?.success && Array.isArray(finRes.value.requests)) {
        setManualSlips(finRes.value.requests);
      }
      if (supRes.status === 'fulfilled' && supRes.value?.success && Array.isArray(supRes.value.tickets)) {
        setSupportInquiries(supRes.value.tickets);
      }
    } catch (err: any) {
      notify(err?.message || 'فایل پشتیبان نامعتبر است یا خطایی رخ داد', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 pb-24">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setView('dashboard')}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white active:scale-95 transition-all shadow-[0_8px_22px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]"
          >
            <ChevronRight size={20} />
          </button>
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">
              {isSupportRole ? 'پنل پشتیبان' : 'پنل مدیریت و پشتیبانی'}
            </h2>
            <p className="text-[10px] text-blue-600 dark:text-slate-300 uppercase tracking-widest font-bold">
              {isOwner ? 'مالک کل (Owner)' : isSupportRole ? 'پشتیبان سیستم (Support)' : 'ادمین سیستم (Admin)'}
            </p>
          </div>
        </div>
      </div>

      {dbStatus && (
        <div
          className={`rounded-2xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            dbStatus.mode === 'supabase' || dbStatus.mode === 'firestore'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
              : dbStatus.mode === 'local_disk'
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-950 dark:text-amber-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-950 dark:text-rose-200'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                dbStatus.mode === 'supabase' || dbStatus.mode === 'firestore'
                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                  : dbStatus.mode === 'local_disk'
                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                  : 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
              }`}
            >
              {dbStatus.mode === 'supabase' || dbStatus.mode === 'firestore' ? <Database size={20} /> : <AlertTriangle size={20} />}
            </div>
            <div className="space-y-1 text-right">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black">
                  {dbStatus.mode === 'supabase'
                    ? 'اتصال دائمی و امن به Supabase PostgreSQL برقرار است'
                    : dbStatus.mode === 'firestore'
                    ? 'اتصال دائمی Firestore برقرار است'
                    : dbStatus.mode === 'local_disk'
                    ? 'هشدار: سرور روی حافظه دیسک محلی است (Supabase هنوز تنظیم نشده)'
                    : 'هشدار فوری: سرور در حالت موقت حافظه RAM است'}
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-sans font-bold bg-black/10 dark:bg-white/10">
                  {dbStatus.mode === 'supabase'
                    ? `${dbStatus.supabaseHost || dbStatus.projectId} · RLS Active`
                    : `${dbStatus.projectId} / ${dbStatus.databaseId}`}
                  {dbStatus.credentialDetail && dbStatus.mode !== 'supabase' ? ` (${dbStatus.credentialDetail})` : ''}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed opacity-90">
                {dbStatus.mode === 'supabase'
                  ? 'تمامی اکانت‌ها، کارت‌های بانکی، موجودی کیف پول، قراردادها، پیام‌ها و تراکنش‌ها با امنیت RLS در Supabase PostgreSQL ذخیره و با ربات تلگرام همگام هستند.'
                  : dbStatus.mode === 'firestore'
                  ? 'تمامی قراردادها، موجودی‌ها، کاربران و تراکنش‌ها مستقیم روی Firestore مشترک با ربات ذخیره می‌شوند.'
                  : 'برای فعال‌سازی ذخیره دائمی و امن در Supabase، فایل supabase/schema.sql را در SQL Editor سوپابیس اجرا کرده و متغیرهای SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY را در تنظیمات محیطی سرور اضافه کنید.'}
              </p>
              {((dbStatus as any).lastWriteError || (dbStatus.lastError && dbStatus.mode !== 'supabase' && dbStatus.mode !== 'firestore')) && (
                <p className="text-[11px] font-mono text-rose-600 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-2.5 py-1.5 break-all" dir="ltr">
                  {(dbStatus as any).lastWriteError || dbStatus.lastError}
                </p>
              )}
            </div>
          </div>

          {isOwner && (
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <input
                ref={backupInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportBackupFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={backupBusy}
                onClick={handleExportBackup}
                className="h-9 px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-black flex items-center gap-1.5 active:scale-95 transition-all disabled:opacity-50"
              >
                <Download size={14} />
                دانلود بکاپ (JSON)
              </button>
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => backupInputRef.current?.click()}
                className="h-9 px-3.5 rounded-xl bg-white/80 dark:bg-white/10 border border-slate-300 dark:border-white/20 text-slate-900 dark:text-white text-[11px] font-black flex items-center gap-1.5 active:scale-95 transition-all disabled:opacity-50"
              >
                <Upload size={14} />
                بازیابی بکاپ
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {canManageReceipts && (
          <button
            onClick={() => setActiveTab('receipts')}
            className={`p-4 rounded-2xl border text-right transition-all flex items-center gap-3 ${
              activeTab === 'receipts' ? 'bg-emerald-600 text-white border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'card-refined text-slate-900 dark:text-slate-200'
            }`}
          >
            <CheckCircle2 size={20} />
            <div>
              <span className="text-xs font-black block">تایید فیش‌ها</span>
              <span className="text-[9px] opacity-80">
                {unifiedReceipts.filter((r) => r.status === 'pending').length} در انتظار
              </span>
            </div>
          </button>
        )}
        {canManageUsers && (
          <button
            onClick={() => setActiveTab('manage_users')}
            className={`p-4 rounded-2xl border text-right transition-all flex items-center gap-3 ${
              activeTab === 'manage_users' ? 'bg-blue-600 text-white border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'card-refined text-slate-900 dark:text-slate-200'
            }`}
          >
            <Users size={20} />
            <div>
              <span className="text-xs font-black block">کاربران و لیمیت</span>
              <span className="text-[9px] opacity-80">جستجو، بلاک، ورود</span>
            </div>
          </button>
        )}
        {canManageKyc && (
          <button
            onClick={() => setActiveTab('kyc')}
            className={`p-4 rounded-2xl border text-right transition-all flex items-center gap-3 ${
              activeTab === 'kyc' ? 'bg-blue-600 text-white border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'card-refined text-slate-900 dark:text-slate-200'
            }`}
          >
            <ShieldCheck size={20} />
            <div>
              <span className="text-xs font-black block">تایید کد ملی</span>
              <span className="text-[9px] opacity-80">{kycUsers.filter((u) => u.kyc_status === 'pending').length} در انتظار</span>
            </div>
          </button>
        )}
        {canManageSupport && (
          <button
            onClick={() => setActiveTab('support')}
            className={`p-4 rounded-2xl border text-right transition-all flex items-center gap-3 ${
              activeTab === 'support' ? 'bg-blue-600 text-white border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'card-refined text-slate-900 dark:text-slate-200'
            }`}
          >
            <MessageSquare size={20} />
            <div>
              <span className="text-xs font-black block">پشتیبانی و تیکت‌ها</span>
              <span className="text-[9px] opacity-80">{supportInquiries.filter((s) => s.status === 'pending').length} در انتظار</span>
            </div>
          </button>
        )}
        {canManageFinance && (
          <button
            onClick={() => setActiveTab('finance')}
            className={`p-4 rounded-2xl border text-right transition-all flex items-center gap-3 ${
              activeTab === 'finance' ? 'bg-blue-600 text-white border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'card-refined text-slate-900 dark:text-slate-200'
            }`}
          >
            <CreditCard size={20} />
            <div>
              <span className="text-xs font-black block">مالی و گزارش درآمد</span>
              <span className="text-[9px] opacity-80">{manualSlips.filter((s) => s.status === 'pending').length} درخواست</span>
            </div>
          </button>
        )}
        {canManageDisputes && (
          <button
            onClick={() => setActiveTab('deals')}
            className={`p-4 rounded-2xl border text-right transition-all flex items-center gap-3 ${
              activeTab === 'deals' ? 'bg-blue-600 text-white border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'card-refined text-slate-900 dark:text-slate-200'
            }`}
          >
            <ClipboardList size={20} />
            <div>
              <span className="text-xs font-black block">نظارت بر معاملات</span>
              <span className="text-[9px] opacity-80">{allDeals.length} قرارداد</span>
            </div>
          </button>
        )}
        {isOwner && (
          <button
            onClick={() => setActiveTab('users')}
            className={`p-4 rounded-2xl border text-right transition-all flex items-center gap-3 ${
              activeTab === 'users' ? 'bg-blue-600 text-white border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'card-refined text-slate-900 dark:text-slate-200'
            }`}
          >
            <Shield size={20} />
            <div>
              <span className="text-xs font-black block">پشتیبان‌ها و دسترسی‌ها</span>
              <span className="text-[9px] opacity-80">افزودن پشتیبان / RBAC</span>
            </div>
          </button>
        )}
        {isOwner && (
          <button
            onClick={() => {
              setActiveTab('readiness');
              void fetchReadinessData();
            }}
            className={`p-4 rounded-2xl border text-right transition-all flex items-center gap-3 ${
              activeTab === 'readiness' ? 'bg-blue-600 text-white border-white/15 shadow-lg dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]' : 'card-refined text-slate-900 dark:text-slate-200'
            }`}
          >
            <Server size={20} />
            <div className="min-w-0">
              <span className="text-xs font-black block">سلامت و لاگ‌ها</span>
              <span className="text-[9px] opacity-80 block leading-snug">
                {(readinessData?.runtime_logs || []).some((l) => l.level === 'error') || (dbStatus as any)?.lastWriteError
                  ? 'دارای خطای ثبت‌شده'
                  : 'دیتابیس، ربات و ممیزی'}
              </span>
            </div>
          </button>
        )}
      </div>

      {activeTab === 'receipts' && canManageReceipts && (() => {
        const cleanSearch = normalizeDigits(receiptSearchQuery).trim().toLowerCase();
        const cleanLast4Query = normalizeDigits(receiptLast4Query).replace(/[^0-9]/g, '');
        const cleanAmountQuery = normalizeDigits(receiptAmountQuery).replace(/[^0-9]/g, '');
        const pendingCount = unifiedReceipts.filter((r) => r.status === 'pending').length;
        const filteredReceipts = unifiedReceipts.filter((r) => {
          if (receiptFilter !== 'all' && r.status !== receiptFilter) return false;
          if (receiptTypeFilter !== 'all' && String(r.type || 'wallet') !== receiptTypeFilter) return false;
          if (cleanLast4Query) {
            const cardDigits = normalizeDigits(String(r.source_card_last4 || r.source_card || '')).replace(/[^0-9]/g, '');
            if (!cardDigits.includes(cleanLast4Query)) return false;
          }
          if (cleanAmountQuery) {
            const amtDigits = String(Math.round(Number(r.amount || 0)));
            if (!amtDigits.includes(cleanAmountQuery)) return false;
          }
          if (cleanSearch) {
            const hay = normalizeDigits([
              r.id,
              r.contract_id,
              r.related_id,
              r.ref_code,
              r.user_name,
              r.phone,
              r.source_card_last4,
              r.source_card,
              r.description,
              r.receipt_text,
            ].filter(Boolean).join(' ')).toLowerCase();
            if (!hay.includes(cleanSearch)) return false;
          }
          return true;
        });

        const destCard = platformLimits?.deposit_card_number || '';
        const destBank = platformLimits?.deposit_bank_name || (destCard ? detectIranianBankName(destCard) : '');
        const destSheba = platformLimits?.deposit_sheba || '';
        const destHolder = platformLimits?.deposit_card_holder || '';
        const destNote = platformLimits?.deposit_note || '';
        const hasFilters = receiptTypeFilter !== 'all' || Boolean(cleanLast4Query) || Boolean(cleanAmountQuery) || Boolean(cleanSearch);

        return (
          <div className="space-y-4">
            {/* Live destination card reference (from system_settings/limits) */}
            {destCard ? (
              <div className="card-refined p-4 border-blue-500/25 bg-blue-500/5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-blue-600 dark:text-blue-300">
                    <CreditCard size={15} />
                    <span>کارت مقصد فعال پلتفرم</span>
                    {destBank && (
                      <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-[10px] font-bold">
                        {destBank}
                      </span>
                    )}
                  </div>
                  {destHolder && (
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      به نام: <span className="font-black">{destHolder}</span>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(destCard.replace(/[^0-9]/g, ''));
                      notify('شماره کارت مقصد کپی شد', 'success');
                    }}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#0e1420] border border-slate-200 dark:border-white/10 text-xs font-black text-slate-900 dark:text-white"
                  >
                    <span dir="ltr" className="font-mono tracking-wider tabular-nums">{formatIranianCard(destCard)}</span>
                    <Copy size={12} className="text-blue-500" />
                  </button>
                  {destSheba && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(destSheba);
                        notify('شماره شبا مقصد کپی شد', 'success');
                      }}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#0e1420] border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                    >
                      <span dir="ltr" className="font-mono tabular-nums">{destSheba}</span>
                      <Copy size={12} className="text-blue-500" />
                    </button>
                  )}
                </div>
                {destNote && <p className="text-[10px] text-slate-500 dark:text-slate-300 leading-relaxed">{destNote}</p>}
              </div>
            ) : (
              <div className="card-refined p-3.5 border-amber-500/30 bg-amber-500/10 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                هنوز شماره کارت مقصد در تنظیمات سیستم ثبت نشده است.
              </div>
            )}

            <div className="card-refined p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <CheckCircle2 size={17} className="text-emerald-500" />
                    مدیریت متمرکز فیش‌های واریزی (ربات و وب‌سایت)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    تمام بررسی‌ها، تطبیق کد پیگیری، ویرایش مبلغ قبل از تایید و رد فیش‌های ارسالی در این بخش انجام می‌شود.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {([
                    { id: 'pending', label: `در انتظار بررسی (${pendingCount})` },
                    { id: 'approved', label: 'تایید شده' },
                    { id: 'rejected', label: 'رد شده' },
                    { id: 'all', label: 'همه' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setReceiptFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-black border transition-all ${
                        receiptFilter === tab.id
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-slate-50 dark:bg-[#0e1420] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.08]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Unified Search + Filters */}
              <div className="relative">
                <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="جست‌وجو بر اساس شناسه فیش، شناسه معامله، کد پیگیری، نام/موبایل کاربر یا ۴ رقم آخر کارت مبدأ..."
                  value={receiptSearchQuery}
                  onChange={(e) => setReceiptSearchQuery(e.target.value)}
                  className="input-refined !h-10 !pr-9 text-[12px] w-full"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <select
                  value={receiptTypeFilter}
                  onChange={(e) => setReceiptTypeFilter(e.target.value as any)}
                  className="input-refined !h-9 text-[11px] font-bold"
                >
                  <option value="all">همه انواع فیش</option>
                  <option value="wallet">شارژ کیف پول</option>
                  <option value="contract">پرداخت معامله</option>
                  <option value="milestone">مرحله قرارداد</option>
                  <option value="extra_edit">اصلاحیه اضافه</option>
                </select>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={16}
                  placeholder="۴ رقم آخر کارت مبدأ..."
                  value={receiptLast4Query}
                  onChange={(e) => setReceiptLast4Query(normalizeDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 16))}
                  className="input-refined !h-9 text-[11px] font-mono tabular-nums"
                />
                <input
                  type="text"
                  dir="ltr"
                  placeholder="فیلتر مبلغ (تومان)..."
                  value={receiptAmountQuery}
                  onChange={(e) => setReceiptAmountQuery(normalizeDigits(e.target.value).replace(/[^0-9]/g, ''))}
                  className="input-refined !h-9 text-[11px] font-mono tabular-nums"
                />
                <button
                  type="button"
                  disabled={!hasFilters}
                  onClick={() => {
                    setReceiptSearchQuery('');
                    setReceiptTypeFilter('all');
                    setReceiptLast4Query('');
                    setReceiptAmountQuery('');
                  }}
                  className="h-9 rounded-xl border border-slate-200 dark:border-white/10 text-[11px] font-black text-slate-600 dark:text-slate-300 disabled:opacity-40"
                >
                  پاک‌کردن فیلترها
                </button>
              </div>
            </div>

            {filteredReceipts.length === 0 ? (
              <div className="card-refined p-10 text-center text-xs font-bold text-slate-500">
                فیشی با این شرایط یافت نشد.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredReceipts.map((r) => {
                  const isPending = r.status === 'pending';
                  const numericAmt = Math.max(0, Math.round(Number(r.amount || 0)));
                  const isZeroAmt = numericAmt === 0;
                  const hasOverrideKey = Object.prototype.hasOwnProperty.call(receiptAmountOverrideMap, r.id);
                  const overrideValRaw = hasOverrideKey
                    ? receiptAmountOverrideMap[r.id]
                    : isZeroAmt
                    ? ''
                    : String(numericAmt);
                  const overrideValNum = Math.round(Number(normalizeDigits(overrideValRaw).replace(/[^0-9]/g, '') || 0));
                  const effectiveAmt = overrideValNum > 0 ? overrideValNum : numericAmt;
                  const rejectReasonVal = (receiptRejectReasonMap[r.id] || '').trim();
                  const typeLabel =
                    r.type === 'contract'
                      ? 'پرداخت معامله'
                      : r.type === 'milestone'
                      ? 'مرحله قرارداد'
                      : r.type === 'extra_edit'
                      ? 'اصلاحیه اضافه'
                      : 'شارژ کیف پول';
                  const sourceLabel = r.source === 'bot' ? 'ربات تلگرام' : 'وب‌سایت';
                  const last4 = String(r.source_card_last4 || '').replace(/[^0-9]/g, '').slice(-4);
                  const imagePreviewSrc = r.admin_image_url || r.slip_image_url || '';

                  return (
                    <div
                      key={`${r.source_table}:${r.id}`}
                      className={`card-refined p-4 space-y-3 ${
                        r.is_duplicate_ref
                          ? 'border-rose-500/45'
                          : r.amount_mismatch
                          ? 'border-amber-500/45'
                          : isPending
                          ? 'border-amber-500/30'
                          : ''
                      }`}
                    >
                      {/* Warning banners: duplicate ref_code & deal amount mismatch */}
                      {r.is_duplicate_ref && (
                        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2 text-[11px] font-black text-rose-600 dark:text-rose-300">
                          <AlertTriangle size={15} className="shrink-0" />
                          <span>
                            هشدار کد پیگیری تکراری: کد <span dir="ltr" className="font-mono">{r.ref_code}</span> در {r.duplicate_ref_count} فیش دیگر نیز ثبت شده است!
                          </span>
                        </div>
                      )}
                      {r.amount_mismatch && Number(r.expected_amount) > 0 && (
                        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2 text-[11px] font-black text-amber-700 dark:text-amber-300">
                          <AlertTriangle size={15} className="shrink-0" />
                          <span>
                            هشدار عدم تطابق مبلغ: مبلغ مورد انتظار معامله {Number(r.expected_amount).toLocaleString()} تومان است (اختلاف: {Math.abs(Number(r.amount_diff || 0)).toLocaleString()} تومان {Number(r.amount_diff || 0) < 0 ? 'کسری' : 'اضافه'}).
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`text-base font-black tabular-nums ${isZeroAmt ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                              {isZeroAmt ? 'مبلغ نامشخص (نیاز به ثبت)' : `${numericAmt.toLocaleString()} تومان`}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-300 text-[10px] font-black">
                              {typeLabel}
                            </span>
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                              r.source === 'bot'
                                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                                : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                            }`}>
                              {sourceLabel}
                            </span>
                            {last4 && (
                              <span dir="ltr" className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-black font-mono tabular-nums">
                                ••••-{last4}
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                              r.status === 'pending'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : r.status === 'approved'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            }`}>
                              {r.status === 'pending' ? 'در انتظار بررسی' : r.status === 'approved' ? 'تایید شده' : 'رد شده'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            <span className="text-amber-600 dark:text-amber-300 flex items-center gap-1">
                              <Clock size={12} />
                              ساعت واریز: {r.transfer_time || formatDateTimeFa(r.created_at)}
                            </span>
                            <span>کاربر: {r.user_name || r.user_id}</span>
                            {r.phone && <span dir="ltr" className="font-mono">{r.phone}</span>}
                            {r.telegram_id && <span dir="ltr" className="font-mono text-sky-600 dark:text-sky-400">TG: {r.telegram_id}</span>}
                            {r.contract_id && (
                              <span className="text-blue-600 dark:text-blue-400">
                                معامله: {r.contract_title ? `${r.contract_title} (${r.contract_id})` : r.contract_id}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
                            <span>شناسه فیش: <span dir="ltr" className="font-mono">{r.id}</span></span>
                            {r.source_card && <span dir="ltr" className="font-mono">کارت مبدأ: {r.source_card}</span>}
                            {r.ref_code && <span dir="ltr" className="font-mono font-bold text-slate-700 dark:text-slate-200">کد پیگیری: {r.ref_code}</span>}
                            <span>ثبت: {formatDateTimeFa(r.created_at)}</span>
                            {r.decided_by_name && <span>بررسی توسط: {r.decided_by_name}</span>}
                            {typeof r.original_amount === 'number' && r.original_amount !== numericAmt && (
                              <span className="text-amber-600 dark:text-amber-300">مبلغ اولیه: {r.original_amount.toLocaleString()} تومان</span>
                            )}
                          </div>
                        </div>

                        {imagePreviewSrc && (
                          <button
                            type="button"
                            onClick={() => setPreviewSlipUrl(imagePreviewSrc)}
                            className="group relative w-24 h-24 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/15 shrink-0 bg-slate-100 dark:bg-white/5"
                            title="مشاهده و بزرگ‌نمایی تصویر فیش"
                          >
                            <TelegramReceiptImage src={imagePreviewSrc} alt="تصویر فیش" className="w-full h-full object-cover" />
                            <span className="absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                              <ZoomIn size={20} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                            </span>
                          </button>
                        )}
                      </div>

                      {(r.receipt_text || r.description) && (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0e1420] text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {r.receipt_text || r.description}
                        </div>
                      )}
                      {r.reject_reason && (
                        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[11px] font-bold text-rose-600 dark:text-rose-300">
                          دلیل رد: {r.reject_reason}
                        </div>
                      )}

                      {isPending && (
                        <div className="space-y-2.5 pt-1 border-t border-slate-200/70 dark:border-white/10">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                                مبلغ نهایی جهت تایید (تومان — قابل ویرایش):
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                placeholder="مثلاً 500000"
                                value={overrideValRaw}
                                onChange={(e) =>
                                  setReceiptAmountOverrideMap((prev) => ({
                                    ...prev,
                                    [r.id]: normalizeDigits(e.target.value).replace(/[^0-9]/g, ''),
                                  }))
                                }
                                className={`input-refined !h-9 w-full text-[12px] font-mono tabular-nums ${isZeroAmt ? 'border-amber-500/50' : ''}`}
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                                دلیل رد فیش (الزامی برای رد):
                              </label>
                              <input
                                type="text"
                                placeholder="مثلاً مغایرت مبلغ یا نامعتبر بودن تصویر..."
                                value={receiptRejectReasonMap[r.id] || ''}
                                onChange={(e) => setReceiptRejectReasonMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                className="input-refined !h-9 w-full text-[12px]"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={busyId === r.id || effectiveAmt <= 0}
                              onClick={() =>
                                setPendingReceiptConfirm({
                                  receipt: r,
                                  decision: 'approved',
                                  overrideAmount: effectiveAmt,
                                })
                              }
                              className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black disabled:opacity-50"
                            >
                              تایید فیش ({effectiveAmt > 0 ? `${effectiveAmt.toLocaleString()} ت` : '—'})
                            </button>
                            <button
                              type="button"
                              disabled={busyId === r.id || !rejectReasonVal}
                              title={!rejectReasonVal ? 'ابتدا دلیل رد فیش را وارد کنید' : undefined}
                              onClick={() => setPendingReceiptConfirm({ receipt: r, decision: 'rejected' })}
                              className="h-10 px-5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-500/30 text-xs font-black disabled:opacity-50"
                            >
                              رد فیش
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <ConfirmDialog
              open={Boolean(pendingReceiptConfirm)}
              title={pendingReceiptConfirm?.decision === 'approved' ? 'تایید نهایی فیش واریزی' : 'رد فیش واریزی'}
              description={(() => {
                const effAmt = pendingReceiptConfirm?.overrideAmount ?? Number(pendingReceiptConfirm?.receipt?.amount || 0);
                const rsn = pendingReceiptConfirm?.receipt?.id ? (receiptRejectReasonMap[pendingReceiptConfirm.receipt.id] || '').trim() : '';
                return pendingReceiptConfirm?.decision === 'approved'
                  ? `آیا از تایید فیش مبلغ ${effAmt.toLocaleString()} تومان اطمینان دارید؟ پس از تایید، موجودی اعمال و نتیجه در تلگرام اطلاع‌رسانی می‌شود.`
                  : `آیا از رد فیش مبلغ ${effAmt.toLocaleString()} تومان به دلیل «${rsn}» اطمینان دارید؟`;
              })()}
              confirmLabel={pendingReceiptConfirm?.decision === 'approved' ? 'بله، تایید و اعمال موجودی' : 'بله، رد فیش'}
              tone={pendingReceiptConfirm?.decision === 'approved' ? 'primary' : 'danger'}
              onCancel={() => setPendingReceiptConfirm(null)}
              onConfirm={async () => {
                if (!pendingReceiptConfirm) return;
                const snap = pendingReceiptConfirm;
                setPendingReceiptConfirm(null);
                await handleUnifiedReceiptDecision(snap.receipt, snap.decision, snap.overrideAmount);
              }}
            />
          </div>
        );
      })()}

      {activeTab === 'manage_users' && canManageUsers && (
        <AdminUserManager
          currentUser={user}
          notify={notify}
          onImpersonate={onImpersonate}
          onLimitsUpdated={onLimitsUpdated}
        />
      )}

      {activeTab === 'kyc' && canManageKyc && (() => {
        const filteredKyc = kycFilter === 'all' ? kycUsers : kycUsers.filter((u) => u.kyc_status === kycFilter);
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">صف بررسی و تایید مدارک احراز هویت (KYC)</h3>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'pending', label: `در انتظار (${kycUsers.filter((u) => u.kyc_status === 'pending').length})` },
                  { id: 'verified', label: `تایید شده (${kycUsers.filter((u) => u.kyc_status === 'verified').length})` },
                  { id: 'rejected', label: `رد شده (${kycUsers.filter((u) => u.kyc_status === 'rejected').length})` },
                  { id: 'all', label: `همه (${kycUsers.length})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setKycFilter(f.id as any)}
                    className={`h-8 px-3 rounded-xl text-[10px] font-black transition-all ${
                      kycFilter === f.id
                        ? 'bg-blue-600 text-white shadow'
                        : 'bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-3">
              {filteredKyc.length === 0 ? (
                <div className="card-refined p-10 text-center text-xs font-bold text-slate-500">درخواست احراز هویتی در این بخش یافت نشد</div>
              ) : (
                filteredKyc.map((ku) => (
                  <div key={ku.id} className="card-refined p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="flex items-center gap-2 shrink-0">
                        {ku.kyc_id_card_url && (
                          <button
                            type="button"
                            onClick={() => setPreviewSlipUrl(ku.kyc_id_card_url)}
                            className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08] text-center"
                            title="مشاهده تصویر کارت ملی"
                          >
                            <img src={ku.kyc_id_card_url} alt="کارت ملی" className="w-16 h-12 object-cover" />
                            <span className="text-[10px] font-bold block bg-slate-100 dark:bg-white/10 py-0.5 text-slate-600 dark:text-slate-300">کارت ملی</span>
                          </button>
                        )}
                        {ku.kyc_selfie_url && (
                          <button
                            type="button"
                            onClick={() => setPreviewSlipUrl(ku.kyc_selfie_url)}
                            className="rounded-xl overflow-hidden border border-blue-400/50 text-center"
                            title="مشاهده سلفی با کارت ملی"
                          >
                            <img src={ku.kyc_selfie_url} alt="سلفی" className="w-16 h-12 object-cover" />
                            <span className="text-[10px] font-bold block bg-blue-500/15 py-0.5 text-blue-600 dark:text-blue-300">سلفی</span>
                          </button>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-black text-slate-900 dark:text-white">{ku.full_name || ku.id}</h4>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                              ku.kyc_status === 'verified'
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : ku.kyc_status === 'rejected'
                                ? 'bg-rose-500/15 text-rose-500'
                                : 'bg-amber-500/15 text-amber-500'
                            }`}
                          >
                            {ku.kyc_status === 'verified' ? 'تایید شده' : ku.kyc_status === 'rejected' ? 'رد شده' : 'در انتظار بررسی'}
                          </span>
                          {ku.kyc_match_status && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                ku.kyc_match_status === 'matched'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                                  : ku.kyc_match_status === 'mismatch'
                                  ? 'bg-rose-500/10 text-rose-500'
                                  : 'bg-amber-500/10 text-amber-500'
                              }`}
                            >
                              {ku.kyc_match_status === 'matched' ? 'کد ملی معتبر و یکتا ✓ (بررسی دستی)' : ku.kyc_match_status === 'mismatch' ? 'عدم انطباق ✕' : 'نیازمند بررسی دستی'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-sans tabular-nums font-bold text-blue-600 dark:text-blue-300">
                          کد ملی: {ku.national_id || 'ثبت نشده'} • {ku.phone_number || ''}
                        </p>
                        {ku.kyc_bank_card && (
                          <p className="text-[11px] font-sans tabular-nums text-slate-600 dark:text-slate-300">
                            کارت بانکی: {formatIranianCard(ku.kyc_bank_card)} {ku.kyc_bank_name ? `(${ku.kyc_bank_name})` : ''}
                          </p>
                        )}
                        {ku.kyc_submitted_at && (
                          <span className="text-[10px] text-slate-400 block">زمان ارسال: {formatDateTimeFa(ku.kyc_submitted_at)}</span>
                        )}
                      </div>
                    </div>
                    {ku.kyc_status === 'pending' && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          placeholder="علت رد (در صورت رد)..."
                          value={kycReasonMap[ku.id] || ''}
                          onChange={(e) => setKycReasonMap((p) => ({ ...p, [ku.id]: e.target.value }))}
                          className="input-refined !h-10 text-[14px] sm:w-44"
                        />
                        <button
                          type="button"
                          disabled={busyId === ku.id}
                          onClick={() => setPendingKycConfirm({ user: ku, decision: 'verified' })}
                          className="h-10 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black active:scale-95 transition-all disabled:opacity-50"
                        >
                          تایید هویت
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ku.id}
                          onClick={() => setPendingKycConfirm({ user: ku, decision: 'rejected' })}
                          className="h-10 px-4 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black active:scale-95 transition-all disabled:opacity-50"
                        >
                          رد
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'support' && canManageSupport && (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">پیام‌ها و مشکلات کاربران (پشتیبانی زنده)</h3>
          </div>
          <div className="space-y-3">
            {supportInquiries.length === 0 ? (
              <div className="card-refined p-10 text-center text-xs font-bold text-slate-500">هیچ تیکت پشتیبانی ثبت نشده است</div>
            ) : (
              supportInquiries.map((item) => (
                <div key={item.id} className="card-refined p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-500 flex items-center justify-center font-black text-sm">
                        {(item.user_name || 'ک')[0]}
                      </div>
                      <div>
                        <h4 className="text-xs font-black text-slate-900 dark:text-white">
                          {item.user_name || 'کاربر میانجی'} {item.phone ? `(${item.phone})` : ''}
                        </h4>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">{formatDateTimeFa(item.created_at)}</span>
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-[10px] font-bold ${
                        item.status === 'pending' ? 'bg-amber-500/10 text-amber-500' : 'bg-emerald-500/10 text-emerald-500'
                      }`}
                    >
                      {item.status === 'pending' ? 'در انتظار پاسخ' : 'پاسخ داده شده'}
                    </span>
                  </div>
                  {item.subject && <p className="text-xs font-black text-slate-800 dark:text-slate-100">{item.subject}</p>}
                  <div className="p-4 bg-slate-50 dark:bg-[#18202e] rounded-2xl text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {item.message || item.text}
                  </div>
                  {item.reply && (
                    <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300">
                      <span className="font-black text-[10px] block mb-1">پاسخ ثبت‌شده:</span>
                      {item.reply}
                    </div>
                  )}
                  {item.status === 'pending' && (
                    <div className="flex items-center gap-2 pt-2">
                      <input
                        type="text"
                        placeholder="پاسخ به کاربر..."
                        className="input-refined flex-1 !h-11 text-[14px]"
                        value={replyMap[item.id] || ''}
                        onChange={(e) => setReplyMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      />
                      <button
                        disabled={busyId === item.id}
                        onClick={() => handleResolveSupport(item.id)}
                        className="h-11 px-5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-md dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)] active:scale-95 transition-all disabled:opacity-50"
                      >
                        ارسال پاسخ و حل مشکل
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'finance' && canManageFinance && (() => {
        const filteredSlips =
          financeFilter === 'all'
            ? manualSlips
            : financeFilter === 'rejected'
            ? manualSlips.filter((s) => s.status === 'rejected' || s.status === 'cancelled')
            : manualSlips.filter((s) => s.status === financeFilter);
        const rep = financeReport?.summary;
        const exportTransactionsCsv = () => {
          const rows = financeReport?.transactions || feeSummary?.recent_fee_transactions || [];
          downloadCsvFile(`mianji-transactions-${new Date().toISOString().slice(0, 10)}.csv`, rows, [
            { header: 'شناسه تراکنش', value: (r) => r.id },
            { header: 'شناسه کاربر', value: (r) => r.user_id },
            { header: 'نوع تراکنش', value: (r) => r.type },
            { header: 'مبلغ (تومان)', value: (r) => Number(r.amount || 0) },
            { header: 'وضعیت', value: (r) => r.status },
            { header: 'کد قرارداد / مرجع', value: (r) => r.contract_id || '' },
            { header: 'شرح', value: (r) => r.description || '' },
            { header: 'تاریخ ثبت', value: (r) => formatDateTimeFa(r.created_at || r.createdAt) },
          ]);
          notify('فایل اکسل تراکنش‌ها (CSV) دانلود شد', 'success');
        };
        const exportRequestsCsv = () => {
          const rows = financeReport?.wallet_requests || manualSlips || [];
          downloadCsvFile(`mianji-wallet-requests-${new Date().toISOString().slice(0, 10)}.csv`, rows, [
            { header: 'شناسه درخواست', value: (r) => r.id },
            { header: 'کاربر', value: (r) => r.user_name || r.user_id },
            { header: 'شناسه کاربر', value: (r) => r.user_id },
            { header: 'نوع', value: (r) => (r.type === 'deposit' ? 'واریز' : 'برداشت') },
            { header: 'مبلغ (تومان)', value: (r) => Number(r.amount || 0) },
            { header: 'وضعیت', value: (r) => r.status },
            { header: 'کد پیگیری / مقصد', value: (r) => r.ref_code || r.ref || '' },
            { header: 'بانک', value: (r) => r.bank_name || '' },
            { header: 'تاریخ ثبت', value: (r) => formatDateTimeFa(r.created_at || r.createdAt) },
          ]);
          notify('فایل اکسل فیش‌ها و برداشت‌ها (CSV) دانلود شد', 'success');
        };
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">بررسی فیش‌های واریزی و گزارش مالی پلتفرم</h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={exportTransactionsCsv}
                  className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-black flex items-center gap-1.5 active:scale-95 transition-all"
                >
                  <FileSpreadsheet size={14} />
                  <span>خروجی اکسل تراکنش‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={exportRequestsCsv}
                  className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black flex items-center gap-1.5 active:scale-95 transition-all"
                >
                  <Download size={14} />
                  <span>خروجی اکسل فیش/برداشت</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="card-refined p-3.5 space-y-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">کل کارمزد پلتفرم</span>
                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {Number(rep?.total_fees_collected ?? feeSummary?.total_fees_collected ?? platformStats?.total_fees_collected ?? 0).toLocaleString()} ت
                </span>
              </div>
              <div className="card-refined p-3.5 space-y-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">کارمزد ۷ روز / ۳۰ روز اخیر</span>
                <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums block">
                  {Number(rep?.fees_7d ?? 0).toLocaleString()} / {Number(rep?.fees_30d ?? 0).toLocaleString()} ت
                </span>
              </div>
              <div className="card-refined p-3.5 space-y-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">وجوه قفل در امانت / کیف‌پول‌ها</span>
                <span className="text-xs font-black text-blue-600 dark:text-blue-300 tabular-nums block">
                  {Number(rep?.total_escrow_locked ?? 0).toLocaleString()} / {Number(rep?.total_user_wallets ?? 0).toLocaleString()} ت
                </span>
              </div>
              <div className="card-refined p-3.5 space-y-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">واریز تاییدشده / برداشت تاییدشده</span>
                <span className="text-xs font-black text-amber-600 dark:text-amber-300 tabular-nums block">
                  {Number(rep?.approved_deposits_total ?? 0).toLocaleString()} / {Number(rep?.approved_withdraws_total ?? 0).toLocaleString()} ت
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap px-1">
              {[
                { id: 'pending', label: `در انتظار (${manualSlips.filter((s) => s.status === 'pending').length})` },
                { id: 'approved', label: `تایید شده (${manualSlips.filter((s) => s.status === 'approved').length})` },
                { id: 'rejected', label: `رد و لغو شده (${manualSlips.filter((s) => s.status === 'rejected' || s.status === 'cancelled').length})` },
                { id: 'all', label: `همه (${manualSlips.length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFinanceFilter(f.id as any)}
                  className={`h-8 px-3 rounded-xl text-[10px] font-black transition-all ${
                    financeFilter === f.id
                      ? 'bg-blue-600 text-white shadow'
                      : 'bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {feeSummary && feeSummary.recent_fee_transactions.length > 0 && (
              <div className="card-refined p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-slate-900 dark:text-white">دفترچه درآمد کارمزد پلتفرم ({feeSummary.platform_fee_percent}٪)</span>
                  <span className="text-[10px] text-slate-400">{feeSummary.recent_fee_transactions.length} تراکنش اخیر</span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {feeSummary.recent_fee_transactions.slice(0, 8).map((ft: any) => (
                    <div key={ft.id} className="flex items-center justify-between text-[11px] p-2.5 rounded-xl bg-slate-50 dark:bg-[#18202e]">
                      <span className="text-slate-700 dark:text-slate-200 truncate flex-1 pl-2">{ft.description || `کارمزد ${ft.contract_id}`}</span>
                      <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        +{Number(ft.amount || 0).toLocaleString()} تومان
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-3">
              {filteredSlips.length === 0 ? (
                <div className="card-refined p-10 text-center text-xs font-bold text-slate-500">درخواست مالی در این بخش ثبت نشده است</div>
              ) : (
                filteredSlips.map((slip) => (
                  <div key={slip.id} className="card-refined p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      {slip.slip_image_url && (
                        <button
                          type="button"
                          onClick={() => setPreviewSlipUrl(slip.slip_image_url)}
                          className="shrink-0 rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08]"
                          title="مشاهده تصویر فیش"
                        >
                          <img src={slip.slip_image_url} alt="فیش" className="w-16 h-12 object-cover" />
                        </button>
                      )}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase ${
                              slip.type === 'deposit' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-amber-500/10 text-amber-500'
                            }`}
                          >
                            {slip.type === 'deposit' ? 'واریز (فیش)' : 'برداشت وجه'}
                          </span>
                          <span className="text-xs font-bold text-slate-500 dark:text-slate-300 font-sans tabular-nums">
                            {slip.type === 'withdraw'
                              ? `مقصد: ${slip.payout_kind === 'card' ? formatIranianCard(slip.ref_code) : slip.ref_code}`
                              : slip.ref_code
                              ? `شناسه/پیگیری: ${slip.ref_code}`
                              : slip.receipt_text || slip.document_note
                              ? 'فیش متنی'
                              : 'فیش تصویری'}
                          </span>
                          {slip.ref_code && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(String(slip.ref_code)).then(() => notify('کد / مقصد کپی شد', 'success')).catch(() => {});
                              }}
                              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-[10px] font-black text-slate-600 dark:text-slate-200 hover:bg-blue-600 hover:text-white transition-colors"
                            >
                              کپی
                            </button>
                          )}
                        </div>
                        <h4 className="text-sm font-black text-slate-900 dark:text-white">
                          {slip.user_name || slip.user_id} — <span className="text-blue-500 whitespace-nowrap">{Number(slip.amount).toLocaleString()} تومان</span>
                        </h4>
                        {(slip.receipt_text || slip.document_note) && (
                          <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] rounded-xl px-3 py-2 leading-relaxed">
                            {slip.receipt_text || slip.document_note}
                          </p>
                        )}
                        {(slip.bank_name || slip.holder_name || slip.source_card) && (
                          <div className="flex items-center gap-2 flex-wrap text-[10px] font-bold text-slate-500 dark:text-slate-300">
                            {slip.bank_name && <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-500">{slip.bank_name}</span>}
                            {slip.holder_name && <span>به نام: {slip.holder_name}</span>}
                            {slip.source_card && (
                              <span dir="ltr" className="font-mono text-slate-600 dark:text-slate-200">
                                کارت مبدأ: {slip.source_card}
                                {slip.source_bank_name ? ` (${slip.source_bank_name})` : ''}
                              </span>
                            )}
                          </div>
                        )}
                        <span className="text-[9px] text-slate-400 block">{formatDateTimeFa(slip.created_at)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {slip.status === 'pending' ? (
                        <>
                          <button
                            disabled={busyId === slip.id}
                            onClick={() => setPendingSlipConfirm({ slip, decision: 'approved' })}
                            className="h-10 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md shadow-emerald-600/20 active:scale-95 transition-all disabled:opacity-50"
                          >
                            تایید و اعمال
                          </button>
                          <button
                            disabled={busyId === slip.id}
                            onClick={() => setPendingSlipConfirm({ slip, decision: 'rejected' })}
                            className="h-10 px-4 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-md shadow-rose-600/20 active:scale-95 transition-all disabled:opacity-50"
                          >
                            رد درخواست
                          </button>
                        </>
                      ) : (
                        <span
                          className={`px-3 py-1 rounded-xl text-xs font-bold ${
                            slip.status === 'approved'
                              ? 'bg-emerald-500/10 text-emerald-500'
                              : slip.status === 'cancelled'
                              ? 'bg-slate-200/80 dark:bg-white/10 text-slate-500 dark:text-slate-300'
                              : 'bg-rose-500/10 text-rose-500'
                          }`}
                        >
                          {slip.status === 'approved' ? 'تایید و اعمال شد' : slip.status === 'cancelled' ? 'لغو توسط کاربر' : 'رد شد'}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })()}

      {previewSlipUrl && (
        <ReceiptZoomModal src={previewSlipUrl} onClose={() => setPreviewSlipUrl(null)} />
      )}

      {activeTab === 'deals' && canManageDisputes && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">نظارت بر تمامی معاملات پلتفرم</h3>
            <button
              type="button"
              onClick={() => {
                downloadCsvFile(`mianji-deals-${new Date().toISOString().slice(0, 10)}.csv`, allDeals, [
                  { header: 'شناسه قرارداد', value: (d) => d.contract_id },
                  { header: 'عنوان', value: (d) => d.title },
                  { header: 'دسته‌بندی', value: (d) => getCategoryMeta(d.category).label },
                  { header: 'مبلغ (تومان)', value: (d) => Number(d.amount || 0) },
                  { header: 'وضعیت', value: (d) => d.status },
                  { header: 'کارفرما', value: (d) => d.buyer_fullname || d.buyer_id || '' },
                  { header: 'مجری', value: (d) => d.seller_fullname || d.seller_id || '' },
                  { header: 'پرداخت‌کننده کارمزد', value: (d) => d.commission_payer || 'shared' },
                  { header: 'تاریخ ثبت', value: (d) => formatDateTimeFa((d as any).created_at || (d as any).createdAt) },
                ]);
                notify('فایل اکسل لیست قراردادها (CSV) دانلود شد', 'success');
              }}
              className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-black flex items-center gap-1.5 active:scale-95 transition-all"
            >
              <FileSpreadsheet size={14} />
              <span>خروجی اکسل قراردادها</span>
            </button>
          </div>
          <div className="space-y-3">
            {allDeals.length > 0 ? (
              allDeals.map((c) => (
                <div
                  key={c.id || c.contract_id}
                  onClick={() => {
                    localStorage.setItem('selected_contract', JSON.stringify(c));
                    setView(isDisputedStatus(c.status) || c.appeal || c.resolution ? 'dispute' : 'detail');
                  }}
                  className="card-refined p-5 flex items-center justify-between gap-4 cursor-pointer hover:border-blue-500/40 transition-all"
                >
                  <div>
                    <h4 className="text-sm font-black text-slate-900 dark:text-white">{c.title}</h4>
                    <span className="text-[10px] text-slate-500">
                      شناسه: {c.contract_id} | دسته: {getCategoryMeta(c.category).label} | مبلغ: {Number(c.amount || 0).toLocaleString()} تومان | کارفرما: {c.buyer_fullname || c.buyer_id || 'در انتظار'} | مجری: {c.seller_fullname || c.seller_id || 'در انتظار'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusLabel status={c.status} />
                    {isDisputedStatus(c.status) && (
                      <span className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[9px] font-black">داوری</span>
                    )}
                    {c.appeal?.status === 'pending' && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-500 text-black text-[9px] font-black">تجدیدنظر باز</span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="card-refined p-10 text-center text-xs font-bold text-slate-500">قراردادی ثبت نشده است</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'users' && isOwner && (() => {
        const staffMembers = allAdminUsers.filter((u) => u.role === 'support' || u.role === 'admin');
        const regularUsers = allAdminUsers.filter((u) => !isStaffRole(u.role));
        return (
          <div className="space-y-4">
            {/* Add / Promote Support Staff Form */}
            <div className="card-refined p-5 space-y-4 border-emerald-500/25">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <UserPlus size={17} className="text-emerald-500" />
                    افزودن پشتیبان یا ادمین جدید
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    می‌توانید حساب پشتیبان جدید بسازید یا یکی از کاربران فعلی را ارتقا دهید و دسترسی دلخواه بدهید.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNewStaffMode('create')}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black border ${
                      newStaffMode === 'create'
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-slate-50 dark:bg-[#0e1420] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.08]'
                    }`}
                  >
                    ساخت حساب جدید
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewStaffMode('promote')}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black border ${
                      newStaffMode === 'promote'
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-slate-50 dark:bg-[#0e1420] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.08]'
                    }`}
                  >
                    ارتقای کاربر فعلی
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {newStaffMode === 'create' ? (
                  <>
                    <input
                      type="text"
                      placeholder="نام کامل پشتیبان"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      className="input-refined !h-11 text-[13px]"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="شماره همراه (0912...)"
                      value={newStaffPhone}
                      onChange={(e) => setNewStaffPhone(e.target.value)}
                      className="input-refined !h-11 text-[13px] font-sans tabular-nums"
                    />
                  </>
                ) : (
                  <select
                    value={promoteUserId}
                    onChange={(e) => setPromoteUserId(e.target.value)}
                    className="input-refined !h-11 text-[13px] md:col-span-2 px-3"
                  >
                    <option value="">انتخاب کاربر برای ارتقا...</option>
                    {regularUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name || 'کاربر'} — {u.phone_number || u.id}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={newStaffRole}
                  onChange={(e) => {
                    const r = e.target.value === 'admin' ? 'admin' : 'support';
                    setNewStaffRole(r);
                    setNewStaffPerms(r === 'support' ? { ...DEFAULT_SUPPORT_PERMISSIONS } : { ...DEFAULT_ADMIN_PERMISSIONS });
                  }}
                  className="input-refined !h-11 text-[13px] px-3"
                >
                  <option value="support">نقش: پشتیبان (Support)</option>
                  <option value="admin">نقش: ادمین (Admin)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {ADMIN_PERMISSION_META.map((meta) => (
                  <label
                    key={meta.key}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">{meta.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(newStaffPerms[meta.key])}
                      onChange={(e) => setNewStaffPerms((prev) => ({ ...prev, [meta.key]: e.target.checked }))}
                      className="w-4 h-4 accent-emerald-600 shrink-0"
                    />
                  </label>
                ))}
              </div>

              <button
                type="button"
                disabled={promoteBusy}
                onClick={handleCreateOrPromoteStaff}
                className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black active:scale-95 transition-all disabled:opacity-50"
              >
                {promoteBusy
                  ? 'در حال ثبت...'
                  : newStaffMode === 'create'
                  ? `افزودن ${newStaffRole === 'support' ? 'پشتیبان' : 'ادمین'} جدید`
                  : `ارتقا به ${newStaffRole === 'support' ? 'پشتیبان' : 'ادمین'}`}
              </button>
            </div>

            <div className="card-refined p-5 space-y-2">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Shield size={17} className="text-blue-500" />
                مدیریت دسترسی پشتیبان‌ها و ادمین‌ها ({staffMembers.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                تغییرات مستقیماً در دیتابیس ذخیره شده و بلافاصله روی APIهای سرور و تب‌های پنل هر پشتیبان یا ادمین اعمال می‌شود. دسترسی مالک کل همیشه کامل است.
              </p>
            </div>

            {staffMembers.length === 0 ? (
              <div className="card-refined p-8 text-center text-xs font-bold text-slate-500">
                هنوز هیچ پشتیبان یا ادمینی اضافه نشده است. از فرم بالا پشتیبان جدید اضافه کنید.
              </div>
            ) : (
              <div className="space-y-3">
                {staffMembers.map((adm) => {
                  const perms = normalizeAdminPermissions(adm.permissions, adm.role);
                  return (
                    <div key={adm.id} className="card-refined p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/10 pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-black text-slate-900 dark:text-white">
                              {adm.full_name || 'پشتیبان بدون نام'}
                            </h4>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                                adm.role === 'support'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                  : 'bg-blue-500/15 text-blue-600 dark:text-blue-300'
                              }`}
                            >
                              {adm.role === 'support' ? 'پشتیبان' : 'ادمین'}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400">
                            ID: {adm.id} {adm.phone_number ? `• ${adm.phone_number}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={adm.role}
                            disabled={rbacSavingId === `${adm.id}:role`}
                            onChange={(e) => handleChangeStaffRole(adm, e.target.value as 'support' | 'admin' | 'user')}
                            className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#18202e] border border-slate-200 dark:border-white/10 text-[11px] font-black text-slate-800 dark:text-white"
                          >
                            <option value="support">پشتیبان</option>
                            <option value="admin">ادمین</option>
                            <option value="user">لغو دسترسی (کاربر عادی)</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {ADMIN_PERMISSION_META.map((meta) => {
                          const busy = rbacSavingId === `${adm.id}:${meta.key}`;
                          return (
                            <label
                              key={meta.key}
                              className="p-3.5 bg-slate-50 dark:bg-[#18202e] rounded-2xl flex items-center justify-between gap-3 cursor-pointer border border-slate-200/60 dark:border-white/[0.06]"
                            >
                              <div className="min-w-0">
                                <h5 className="text-xs font-black text-slate-900 dark:text-white">{meta.label}</h5>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 block leading-snug mt-0.5">
                                  {meta.description}
                                </span>
                              </div>
                              <input
                                type="checkbox"
                                disabled={busy}
                                checked={Boolean(perms[meta.key])}
                                onChange={(e) => handleToggleAdminPermission(adm, meta.key, e.target.checked)}
                                className="w-5 h-5 accent-blue-600 rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {activeTab === 'readiness' && isOwner && (() => {
        const checks = readinessData?.checks || [];
        const dbTables = readinessData?.db_tables || [];
        const rpcStatus = readinessData?.rpc_status;
        const persistenceInfo = readinessData?.persistence;
        const runtimeLogsAll = readinessData?.runtime_logs || [];
        const securityLogsAll = readinessData?.security_logs || [];
        const auditLogsAll = readinessData?.audit_logs || [];
        const runtimeErrorCount = runtimeLogsAll.filter((l) => l.level === 'error').length;
        const q = auditSearch.trim().toLowerCase();

        const filteredRuntimeLogs = runtimeLogsAll.filter((l) => {
          if (runtimeLevelFilter !== 'all' && l.level !== runtimeLevelFilter) return false;
          if (runtimeSourceFilter !== 'all' && l.source !== runtimeSourceFilter) return false;
          if (!q) return true;
          return (
            String(l.message || '').toLowerCase().includes(q) ||
            String(l.detail || '').toLowerCase().includes(q) ||
            String(l.source || '').toLowerCase().includes(q)
          );
        });

        const filteredSecurityLogs = securityLogsAll.filter((l) => {
          if (!q) return true;
          return (
            String(l.event || '').toLowerCase().includes(q) ||
            String(l.category || '').toLowerCase().includes(q) ||
            String(l.details || '').toLowerCase().includes(q) ||
            String(l.user_id || '').toLowerCase().includes(q) ||
            String(l.phone_number || '').toLowerCase().includes(q)
          );
        });

        const filteredAuditLogs = auditLogsAll.filter((log) => {
          if (!q) return true;
          return (
            String(log.action || '').toLowerCase().includes(q) ||
            String(log.actor_name || '').toLowerCase().includes(q) ||
            String(log.summary || '').toLowerCase().includes(q) ||
            String(log.target_id || '').toLowerCase().includes(q)
          );
        });

        const runtimeSources = Array.from(new Set(runtimeLogsAll.map((l) => l.source))).filter(Boolean);

        return (
          <div className="space-y-4">
            {/* Header & Live Connection Tester */}
            <div className="card-refined p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Server size={17} className="text-emerald-500" />
                    مانیتورینگ زنده اتصال، دیتابیس و ربات ({readinessData?.env || 'production'})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    بررسی وضعیت واقعی جداول مشترک Supabase، تابع اتمیک کیف پول، اتصال ربات تلگرام و خطاهای لحظه‌ای سرور
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={testConnLoading}
                    onClick={handleTestConnection}
                    className="h-9 px-3.5 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-500 text-white text-xs font-black flex items-center gap-1.5 shadow-[0_6px_18px_-4px_rgba(16,185,129,0.45)] disabled:opacity-50"
                  >
                    <Activity size={14} className={testConnLoading ? 'animate-spin' : ''} />
                    <span>{testConnLoading ? 'در حال تست...' : 'تست زنده اتصال دیتابیس و ربات'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={readinessLoading}
                    onClick={fetchReadinessData}
                    className="h-9 px-3.5 rounded-xl bg-blue-600 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Activity size={14} className={readinessLoading ? 'animate-spin' : ''} />
                    <span>بروزرسانی</span>
                  </button>
                  <button
                    type="button"
                    disabled={!readinessData}
                    onClick={handleExportDiagnosticLogs}
                    className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-slate-200 text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <Download size={14} />
                    <span>خروجی JSON</span>
                  </button>
                </div>
              </div>

              {(persistenceInfo?.lastWriteError || persistenceInfo?.lastError) && (
                <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5">
                  <AlertCircle size={17} className="text-rose-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <span className="text-xs font-black text-rose-700 dark:text-rose-300 block">
                      آخرین خطای ثبت‌شده دیتابیس:
                    </span>
                    <p className="text-[11px] font-mono text-rose-800 dark:text-rose-200 break-all" dir="ltr">
                      {persistenceInfo.lastWriteError || persistenceInfo.lastError}
                    </p>
                  </div>
                </div>
              )}

              {testConnResult && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {testConnResult.supabase && (
                    <div
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                        testConnResult.supabase.ok
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : 'bg-rose-500/10 border-rose-500/30'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Database size={14} className={testConnResult.supabase.ok ? 'text-emerald-500' : 'text-rose-500'} />
                          پینگ و تست نوشتن Supabase PostgreSQL
                        </span>
                        <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 block mt-0.5 break-all" dir="ltr">
                          {testConnResult.supabase.ok
                            ? `OK · ${testConnResult.supabase.latency_ms}ms · users=${testConnResult.supabase.users_count} · write=OK · role=${testConnResult.supabase.key_role || 'service_role'}`
                            : testConnResult.supabase.error}
                        </span>
                      </div>
                      {testConnResult.supabase.ok ? (
                        <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle size={18} className="text-rose-500 shrink-0" />
                      )}
                    </div>
                  )}
                  {testConnResult.telegram && (
                    <div
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                        testConnResult.telegram.ok
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : 'bg-rose-500/10 border-rose-500/30'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Shield size={14} className={testConnResult.telegram.ok ? 'text-emerald-500' : 'text-rose-500'} />
                          پینگ زنده Telegram Bot API
                        </span>
                        <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 block mt-0.5 break-all" dir="ltr">
                          {testConnResult.telegram.ok
                            ? `OK · @${testConnResult.telegram.username} · ${testConnResult.telegram.latency_ms}ms`
                            : testConnResult.telegram.error}
                        </span>
                      </div>
                      {testConnResult.telegram.ok ? (
                        <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle size={18} className="text-rose-500 shrink-0" />
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Environment Checks */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {checks.map((chk) => (
                  <div
                    key={chk.id}
                    className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 ${
                      chk.ok
                        ? 'bg-emerald-500/5 border-emerald-500/25'
                        : chk.severity === 'critical'
                        ? 'bg-rose-500/10 border-rose-500/30'
                        : 'bg-amber-500/10 border-amber-500/25'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-xs font-black text-slate-900 dark:text-white block">{chk.label}</span>
                      <span className="text-[10px] text-slate-600 dark:text-slate-300 font-mono block break-all" dir="auto">
                        {chk.detail}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                        chk.ok
                          ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                          : chk.severity === 'critical'
                          ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                          : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {chk.ok ? 'آماده ✓' : chk.severity === 'critical' ? 'ضروری' : 'پیشنهادی'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Supabase Shared Tables & Atomic RPC Probe */}
            <div className="card-refined p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Database size={17} className="text-blue-500" />
                    وضعیت جداول مشترک Supabase و تابع اتمیک کیف پول
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    تعداد رکوردهای زنده و سلامت دسترسی سرویس بک‌اند به هر جدول
                  </p>
                </div>
                {rpcStatus && (
                  <div
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 ${
                      rpcStatus.ok
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {rpcStatus.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                    <span>{rpcStatus.detail}</span>
                  </div>
                )}
              </div>

              {readinessData?.bot_sync_telemetry && (
                <div
                  className={`p-3.5 rounded-2xl border text-[11px] leading-relaxed space-y-1 ${
                    readinessData.bot_sync_telemetry.botSyncAuthFailCount > 0 ||
                    (readinessData.bot_sync_telemetry.users_row_count === 0 &&
                      readinessData.bot_sync_telemetry.botSyncSuccessCount === 0)
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                      : 'bg-emerald-500/5 border-emerald-500/20 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <div className="font-black flex flex-wrap items-center justify-between gap-2">
                    <span>تله‌متری همگام‌سازی ربات تلگرام و دیتابیس مشترک</span>
                    <span dir="ltr" className="font-mono text-[10px] opacity-80">
                      sync_ok={readinessData.bot_sync_telemetry.botSyncSuccessCount} · auth_fail={readinessData.bot_sync_telemetry.botSyncAuthFailCount} · users={readinessData.bot_sync_telemetry.users_row_count ?? '-'}
                    </span>
                  </div>
                  {readinessData.bot_sync_telemetry.botSyncAuthFailCount > 0 ? (
                    <p>
                      ربات درخواست همگام‌سازی ارسال کرده ولی به دلیل عدم تطابق کلید <code dir="ltr">BOT_SYNC_SECRET</code> بین سرور ربات و رندر با خطای ۴۰۱ رد شده است.
                    </p>
                  ) : readinessData.bot_sync_telemetry.users_row_count === 0 &&
                    readinessData.bot_sync_telemetry.botSyncSuccessCount === 0 ? (
                    <p>
                      وب‌سایت به Supabase متصل و آماده نوشتن است، اما جدول <code dir="ltr">users</code> هنوز ۰ رکورد دارد و هیچ درخواستی از سمت ربات ثبت نشده است؛ یعنی پروژه ربات هنوز به همین <code dir="ltr">SUPABASE_URL</code> و <code dir="ltr">SUPABASE_SERVICE_ROLE_KEY</code> متصل نشده یا ریدپلوی نشده است.
                    </p>
                  ) : (
                    <p>
                      آخرین تعامل موفق ربات:{' '}
                      <span dir="ltr" className="font-mono">
                        {readinessData.bot_sync_telemetry.lastBotSyncAction || 'Supabase direct'}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {dbTables.length === 0 ? (
                <div className="p-6 text-center text-xs font-bold text-slate-500 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/70 dark:border-white/[0.06]">
                  داده جداول Supabase در دسترس نیست (یا هنوز به Supabase متصل نشده است)
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {dbTables.map((tbl) => (
                    <div
                      key={tbl.name}
                      className={`p-3 rounded-2xl border space-y-1 ${
                        tbl.ok
                          ? 'bg-slate-50 dark:bg-[#18202e] border-slate-200/80 dark:border-white/[0.07]'
                          : 'bg-rose-500/10 border-rose-500/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-mono font-bold text-slate-800 dark:text-slate-200 truncate" dir="ltr">
                          {tbl.name}
                        </span>
                        {tbl.ok ? (
                          <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                        ) : (
                          <AlertCircle size={13} className="text-rose-500 shrink-0" />
                        )}
                      </div>
                      {tbl.ok ? (
                        <div className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                          {Number(tbl.count || 0).toLocaleString('fa-IR')}
                          <span className="text-[10px] font-normal text-slate-400 mr-1">رکورد</span>
                        </div>
                      ) : (
                        <div className="text-[10px] font-mono text-rose-600 dark:text-rose-300 break-all" dir="ltr">
                          {tbl.error || 'خطای خواندن جدول'}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Unified 3-Tab Log Explorer */}
            <div className="card-refined p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReadinessLogTab('runtime')}
                    className={`h-9 px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
                      readinessLogTab === 'runtime'
                        ? 'bg-blue-600 text-white shadow'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Activity size={14} />
                    <span>لاگ زنده سیستم و خطاها ({runtimeLogsAll.length})</span>
                    {runtimeErrorCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-rose-500 text-white text-[10px] tabular-nums">
                        {runtimeErrorCount} خطا
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadinessLogTab('security')}
                    className={`h-9 px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
                      readinessLogTab === 'security'
                        ? 'bg-blue-600 text-white shadow'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Shield size={14} />
                    <span>لاگ امنیتی و ورود ({securityLogsAll.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadinessLogTab('audit')}
                    className={`h-9 px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
                      readinessLogTab === 'audit'
                        ? 'bg-blue-600 text-white shadow'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Eye size={14} />
                    <span>ممیزی مدیران ({auditLogsAll.length})</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="جستجو در پیام، خطا، آیدی..."
                      className="input-refined !h-9 !pr-8 sm:w-56 text-xs"
                    />
                  </div>
                  {readinessLogTab === 'runtime' && (
                    <button
                      type="button"
                      onClick={handleClearRuntimeLogs}
                      className="h-9 px-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/25 text-xs font-black flex items-center gap-1"
                    >
                      <Trash2 size={13} />
                      <span>پاک‌کردن</span>
                    </button>
                  )}
                </div>
              </div>

              {readinessLogTab === 'runtime' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: 'all', label: 'همه سطوح' },
                        { id: 'error', label: `خطا (${runtimeLogsAll.filter((l) => l.level === 'error').length})` },
                        { id: 'warn', label: `هشدار (${runtimeLogsAll.filter((l) => l.level === 'warn').length})` },
                        { id: 'success', label: 'موفق' },
                        { id: 'info', label: 'اطلاعات' },
                      ].map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setRuntimeLevelFilter(lvl.id as any)}
                          className={`h-7 px-2.5 rounded-lg text-[10px] font-black transition-all ${
                            runtimeLevelFilter === lvl.id
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                              : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRuntimeSourceFilter('all')}
                        className={`h-7 px-2.5 rounded-lg text-[10px] font-bold ${
                          runtimeSourceFilter === 'all'
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        همه منابع
                      </button>
                      {runtimeSources.map((src) => (
                        <button
                          key={src}
                          type="button"
                          onClick={() => setRuntimeSourceFilter(src)}
                          className={`h-7 px-2.5 rounded-lg text-[10px] font-mono font-bold ${
                            runtimeSourceFilter === src
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
                          }`}
                          dir="ltr"
                        >
                          {src}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredRuntimeLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs font-bold text-slate-500">
                      رویدادی با فیلتر فعلی یافت نشد
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[460px] overflow-y-auto">
                      {filteredRuntimeLogs.map((log) => {
                        const levelBadge =
                          log.level === 'error'
                            ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-500/30'
                            : log.level === 'warn'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            : log.level === 'success'
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            : 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/25';
                        return (
                          <div
                            key={log.id}
                            className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-start justify-between gap-2 ${
                              log.level === 'error'
                                ? 'bg-rose-500/5 border-rose-500/25'
                                : 'bg-slate-50 dark:bg-[#18202e] border-slate-200/70 dark:border-white/[0.06]'
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`px-2 py-0.5 rounded border text-[10px] font-mono font-black uppercase ${levelBadge}`}>
                                  {log.level}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[10px] font-mono font-bold" dir="ltr">
                                  {log.source}
                                </span>
                                <span className="text-xs font-black text-slate-900 dark:text-white">{log.message}</span>
                              </div>
                              {log.detail && (
                                <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all" dir="ltr">
                                  {log.detail}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[10px] text-slate-400 tabular-nums flex items-center gap-1">
                                <Clock size={11} />
                                {formatDateTimeFa(log.created_at)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyLogEntry(
                                    log.id,
                                    `[${log.created_at}] [${log.level}] [${log.source}] ${log.message}${log.detail ? ' | ' + log.detail : ''}`
                                  )
                                }
                                className="w-7 h-7 rounded-lg bg-slate-200/70 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300"
                                title="کپی لاگ"
                              >
                                {copiedLogId === log.id ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {readinessLogTab === 'security' && (
                filteredSecurityLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs font-bold text-slate-500">
                    لاگ امنیتی و ورود ثبت نشده است
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto">
                    {filteredSecurityLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                                log.status === 'success'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                  : log.status === 'blocked' || log.status === 'failed'
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                              }`}
                            >
                              {log.status}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-300 text-[10px] font-mono font-bold" dir="ltr">
                              {log.event}
                            </span>
                            {log.user_id && (
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-300" dir="ltr">
                                uid:{log.user_id}
                              </span>
                            )}
                            {log.phone_number && (
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-300" dir="ltr">
                                {log.phone_number}
                              </span>
                            )}
                          </div>
                          {log.details && <p className="text-[11px] text-slate-600 dark:text-slate-300">{log.details}</p>}
                        </div>
                        <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                          {formatDateTimeFa(log.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              )}

              {readinessLogTab === 'audit' && (
                filteredAuditLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs font-bold text-slate-500">رویداد ممیزی ثبت نشده است</div>
                ) : (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto">
                    {filteredAuditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-300 text-[10px] font-mono font-bold">
                              {log.action}
                            </span>
                            <span className="text-xs font-black text-slate-900 dark:text-white">
                              {log.actor_name} ({log.actor_role})
                            </span>
                            {log.target_id && (
                              <span className="text-[10px] font-mono text-slate-400">#{log.target_id}</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">{log.summary}</p>
                        </div>
                        <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                          {formatDateTimeFa(log.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        );
      })()}

      <ConfirmDialog
        open={Boolean(pendingSlipConfirm)}
        title={
          pendingSlipConfirm?.decision === 'approved'
            ? 'تایید و اعمال درخواست مالی'
            : 'رد درخواست مالی'
        }
        description={
          pendingSlipConfirm?.decision === 'approved'
            ? pendingSlipConfirm?.slip?.type === 'deposit'
              ? 'با تایید این فیش واریزی، مبلغ به موجودی کیف پول کاربر اضافه می‌شود.'
              : 'با تایید این درخواست برداشت، مبلغ از حساب کاربر کسر و تسویه نهایی ثبت می‌شود.'
            : 'آیا از رد این درخواست مالی مطمئن هستید؟'
        }
        previewText={
          pendingSlipConfirm?.slip
            ? `${pendingSlipConfirm.slip.user_name || pendingSlipConfirm.slip.user_id} — ${
                pendingSlipConfirm.slip.type === 'deposit' ? 'واریز' : 'برداشت'
              } ${Number(pendingSlipConfirm.slip.amount || 0).toLocaleString()} تومان`
            : undefined
        }
        confirmLabel={pendingSlipConfirm?.decision === 'approved' ? 'بله، تایید و اعمال' : 'بله، رد شود'}
        cancelLabel="انصراف"
        tone={pendingSlipConfirm?.decision === 'approved' ? 'primary' : 'danger'}
        busy={Boolean(pendingSlipConfirm && busyId === pendingSlipConfirm.slip.id)}
        onCancel={() => {
          if (!busyId) setPendingSlipConfirm(null);
        }}
        onConfirm={async () => {
          if (!pendingSlipConfirm) return;
          await handleSlipDecision(pendingSlipConfirm.slip.id, pendingSlipConfirm.decision);
          setPendingSlipConfirm(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingKycConfirm)}
        title={
          pendingKycConfirm?.decision === 'verified'
            ? 'تایید نهایی احراز هویت (KYC)'
            : 'رد درخواست احراز هویت'
        }
        description={
          pendingKycConfirm?.decision === 'verified'
            ? 'آیا مدارک و تطابق هویتی این کاربر را تایید می‌کنید؟'
            : 'آیا مطمئن هستید که می‌خواهید درخواست احراز هویت این کاربر را رد کنید؟'
        }
        previewText={
          pendingKycConfirm?.user
            ? `${pendingKycConfirm.user.full_name || pendingKycConfirm.user.id}${
                pendingKycConfirm.user.national_id ? ` — کد ملی: ${pendingKycConfirm.user.national_id}` : ''
              }`
            : undefined
        }
        confirmLabel={pendingKycConfirm?.decision === 'verified' ? 'بله، تایید هویت' : 'بله، رد شود'}
        cancelLabel="انصراف"
        tone={pendingKycConfirm?.decision === 'verified' ? 'primary' : 'danger'}
        busy={Boolean(pendingKycConfirm && busyId === pendingKycConfirm.user.id)}
        onCancel={() => {
          if (!busyId) setPendingKycConfirm(null);
        }}
        onConfirm={async () => {
          if (!pendingKycConfirm) return;
          await handleKycAdminDecision(pendingKycConfirm.user.id, pendingKycConfirm.decision);
          setPendingKycConfirm(null);
        }}
      />
    </motion.div>
  );
}

// --- Mianji Escrow Marketplace (Templates & Guaranteed Categories) ---
const MARKETPLACE_TEMPLATES = [
  {
    id: 'tpl_web_app',
    category: 'توسعه و فناوری',
    title: 'طراحی و پیاده‌سازی وب‌سایت یا اپلیکیشن اختصاصی',
    suggestedAmount: 18000000,
    feePayer: 'split' as const,
    icon: <Code size={20} />,
    terms:
      'تحویل کد منبع کامل روی گیت‌هاب، نصب روی سرور کارفرما، ریسپانسیو موبایل و ۳ روز پشتیبانی پس از تحویل نهایی با ضمانت امانت میانجی.',
    milestones: [
      { title: 'طراحی رابط کاربری و تایید طرح اولیه', percent: 30 },
      { title: 'پیاده‌سازی نسخه آزمایشی و پنل مدیریت', percent: 40 },
      { title: 'تحویل سورس نهایی و راه‌اندازی روی دامنه', percent: 30 },
    ],
  },
  {
    id: 'tpl_design_brand',
    category: 'طراحی و گرافیک',
    title: 'طراحی هویت بصری، لوگو و UI/UX محصول',
    suggestedAmount: 7500000,
    feePayer: 'buyer' as const,
    icon: <Palette size={20} />,
    terms:
      'ارائه حداقل ۲ اتود اولیه، اصلاحات تا ۲ مرحله، و تحویل فایل‌های لایه‌باز Figma / AI / SVG با کیفیت چاپ و وب.',
    milestones: [
      { title: 'ارائه اتودهای اولیه و انتخاب مسیر طراحی', percent: 40 },
      { title: 'تکمیل پکیج و تحویل فایل‌های لایه‌باز', percent: 60 },
    ],
  },
  {
    id: 'tpl_digital_goods',
    category: 'کالای دیجیتال',
    title: 'خرید و فروش لپ‌تاپ، موبایل یا تجهیزات دیجیتال',
    suggestedAmount: 35000000,
    feePayer: 'split' as const,
    icon: <ShoppingBag size={20} />,
    terms:
      'ضمانت اصالت و سلامت فنی کالا، ثبت شماره سریال در چت قرارداد، و مهلت ۴۸ ساعته تست کالا توسط خریدار پیش از آزادسازی وجه امانی.',
    milestones: [],
  },
  {
    id: 'tpl_channel_account',
    category: 'اکانت و رسانه',
    title: 'انتقال مالکیت کانال تلگرام، پیج اینستاگرام یا دامنه',
    suggestedAmount: 12000000,
    feePayer: 'split' as const,
    icon: <Globe size={20} />,
    terms:
      'انتقال کامل مالکیت به ایمیل/سیم‌کارت خریدار، تغییر رمز دومرحله‌ای و تایید عدم وجود محدودیت یا اخطار پیش از آزادسازی وجه.',
    milestones: [],
  },
  {
    id: 'tpl_consulting',
    category: 'خدمات تخصصی',
    title: 'قرارداد سئو، تولید محتوا و کمپین تبلیغاتی',
    suggestedAmount: 9000000,
    feePayer: 'buyer' as const,
    icon: <Briefcase size={20} />,
    terms:
      'تحویل گزارش فنی کلمات کلیدی، انتشار محتوای تاییدشده و گزارش پیشرفت ماهانه بر اساس شاخص‌های توافق‌شده در قرارداد.',
    milestones: [
      { title: 'آنالیز فنی و تدوین استراتژی', percent: 40 },
      { title: 'اجرا و تحویل گزارش نهایی', percent: 60 },
    ],
  },
];

function MarketplaceView({ setView, notify }: { setView: (v: View) => void; notify: any }) {
  const [catFilter, setCatFilter] = useState<string>('همه');
  const [search, setSearch] = useState('');

  const categories = ['همه', 'توسعه و فناوری', 'طراحی و گرافیک', 'کالای دیجیتال', 'اکانت و رسانه', 'خدمات تخصصی'];

  const filtered = MARKETPLACE_TEMPLATES.filter((t) => {
    if (catFilter !== 'همه' && t.category !== catFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return t.title.toLowerCase().includes(q) || t.terms.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
  });

  const handleUseTemplate = (tpl: (typeof MARKETPLACE_TEMPLATES)[number]) => {
    try {
      const payload: any = {
        title: tpl.title,
        amount: String(tpl.suggestedAmount),
        fee_payer: tpl.feePayer,
        terms: tpl.terms,
      };
      if (tpl.milestones.length >= 2) {
        payload.milestones = tpl.milestones.map((m) => ({
          title: m.title,
          amount: Math.round((tpl.suggestedAmount * m.percent) / 100),
        }));
      }
      localStorage.setItem('mianji_create_template', JSON.stringify(payload));
      setView('create');
      notify('الگوی معامله انتخاب شد. مشخصات طرف مقابل را وارد کنید.', 'info');
    } catch {
      setView('create');
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 max-w-4xl mx-auto pb-20">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setView('dashboard')}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white active:scale-90 transition-all"
          >
            <ChevronRight size={20} />
          </button>
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles size={18} className="text-blue-600 dark:text-blue-400" />
              بازارچه الگوهای معامله امن میانجی
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-300">شروع سریع قرارداد استاندارد با شرایط حقوقی آماده و مراحل امانی</p>
          </div>
        </div>
      </div>

      <div className="card-refined p-4 space-y-3">
        <div className="relative">
          <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در الگوهای قرارداد (طراحی، کالا، اکانت، سایت...)"
            className="input-refined !h-10 pr-10 text-[14px]"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap shrink-0 transition-all ${
                catFilter === cat
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((tpl) => (
          <div key={tpl.id} className="card-obsidian rounded-[1.75rem] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-blue-600/15 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0">
                  {tpl.icon}
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-[10px] font-black text-slate-600 dark:text-slate-200">
                  {tpl.category}
                </span>
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-black text-slate-900 dark:text-white leading-snug">{tpl.title}</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-300 leading-relaxed">{tpl.terms}</p>
              </div>
              {tpl.milestones.length > 0 && (
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/10 space-y-1">
                  <span className="text-[10px] font-black text-blue-600 dark:text-blue-300 block">
                    دارای {tpl.milestones.length} مرحله پرداخت امانی پیشنهادی
                  </span>
                  {tpl.milestones.map((m, i) => (
                    <div key={i} className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-300">
                      <span className="truncate">{i + 1}. {m.title}</span>
                      <span className="font-mono font-bold shrink-0 mr-2">{m.percent}٪</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between gap-3">
              <div>
                <span className="text-[9px] font-bold text-slate-400 block">مبلغ پایه پیشنهادی</span>
                <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums">
                  {tpl.suggestedAmount.toLocaleString()} تومان
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleUseTemplate(tpl)}
                className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5 active:scale-95 transition-all shrink-0"
              >
                <Plus size={14} />
                <span>ایجاد معامله با این الگو</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

// --- Quick Call Picker Modal (Sidebar Voice & Video Call Entry) ---
function QuickCallModal({ user, contracts, onClose, onStartCall }: any) {
  const [targets, setTargets] = useState<Array<{
    uid: string;
    targetUserId: string;
    name: string;
    subtitle: string;
    scope: 'direct' | 'contract';
    chatId: string;
    online?: boolean;
  }>>([]);
  const [search, setSearch] = useState('');
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const myId = String(user?.id || '');
    const map = new Map<string, any>();

    for (const c of contracts || []) {
      const amBuyer = String(c.buyer_id) === myId;
      const peerId = amBuyer ? String(c.seller_id || '') : String(c.buyer_id || '');
      const peerName = amBuyer ? c.seller_name || 'مجری معامله' : c.buyer_name || 'کارفرما';
      if (peerId && peerId !== myId && !isPendingPartyId(peerId) && !map.has(peerId)) {
        map.set(peerId, {
          uid: `user_${peerId}`,
          targetUserId: peerId,
          name: peerName,
          subtitle: `قرارداد: ${c.title || c.contract_id}`,
          scope: 'contract' as const,
          chatId: String(c.contract_id),
          online: realtimeClient.isUserOnline(peerId),
        });
      }
    }

    Promise.allSettled([
      apiFetch<{ success: boolean; chats?: any[] }>('/api/chats/direct'),
      apiFetch<{ success: boolean; contacts?: any[] }>('/api/contacts'),
    ])
      .then(([chatsRes, contactsRes]) => {
        if (cancelled) return;
        if (chatsRes.status === 'fulfilled' && Array.isArray(chatsRes.value?.chats)) {
          for (const d of chatsRes.value.chats) {
            const peerId = String(d.counterparty_id || '');
            if (peerId && peerId !== myId && !isPendingPartyId(peerId)) {
              map.set(peerId, {
                uid: `user_${peerId}`,
                targetUserId: peerId,
                name: d.full_name || d.phone_number || 'کاربر میانجی',
                subtitle: d.is_support ? 'پشتیبانی رسمی' : d.phone_number || 'گفتگوی مستقیم',
                scope: 'direct' as const,
                chatId: String(d.id),
                online: Boolean(d.online || realtimeClient.isUserOnline(peerId)),
              });
            }
          }
        }
        if (contactsRes.status === 'fulfilled' && Array.isArray(contactsRes.value?.contacts)) {
          for (const cnt of contactsRes.value.contacts) {
            const peerId = String(cnt.target_user_id || '');
            if (peerId && peerId !== myId && !isPendingPartyId(peerId) && !map.has(peerId)) {
              map.set(peerId, {
                uid: `user_${peerId}`,
                targetUserId: peerId,
                name: cnt.full_name || cnt.phone_number,
                subtitle: cnt.phone_number || 'مخاطب ذخیره‌شده',
                scope: 'direct' as const,
                chatId: String(cnt.id),
                online: realtimeClient.isUserOnline(peerId),
              });
            }
          }
        }
        setTargets(Array.from(map.values()));
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, contracts]);

  const filtered = targets.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return t.name.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q);
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 bg-black/80 backdrop-blur-md z-[1100] flex items-center justify-center p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-white/[0.08] rounded-3xl p-6 space-y-4 relative shadow-2xl max-h-[85vh] flex flex-col"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 left-5 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white"
        >
          <X size={18} />
        </button>

        <div className="text-right space-y-1 pl-10">
          <h3 className="text-base font-black text-slate-900 dark:text-white">تماس صوتی و تصویری امن</h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-300">طرف مقابل را برای برقراری تماس مستقیم WebRTC انتخاب کنید</p>
        </div>

        <div className="relative">
          <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی نام یا شماره..."
            className="input-refined !h-10 pr-10 text-[14px]"
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 min-h-[160px] max-h-[340px]">
          {loadingList ? (
            <div className="py-10 text-center text-xs text-slate-400">در حال بارگذاری مخاطبین آنلاین...</div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
              هنوز طرف معامله یا مخاطب عضو میانجی برای تماس پیدا نشد. از بخش پیام‌رسان یا مخاطبین گفتگویی آغاز کنید.
            </div>
          ) : (
            filtered.map((t) => (
              <div
                key={t.uid}
                className="p-3 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-10 h-10 rounded-full bg-blue-600/15 text-blue-600 dark:text-blue-300 flex items-center justify-center font-black text-sm shrink-0">
                    {t.name[0] || 'U'}
                    {t.online && (
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#18202e]" />
                    )}
                  </div>
                  <div className="min-w-0 text-right">
                    <p className="text-xs font-black text-slate-900 dark:text-white truncate">{t.name}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-300 truncate">{t.subtitle}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onStartCall({
                        targetUserId: t.targetUserId,
                        targetName: t.name,
                        mode: 'audio',
                        scope: t.scope,
                        chatId: t.chatId,
                      })
                    }
                    className="w-9 h-9 rounded-xl bg-emerald-500/15 hover:bg-emerald-600 text-emerald-600 hover:text-white border border-emerald-500/30 flex items-center justify-center transition-colors"
                    title="تماس صوتی"
                  >
                    <Phone size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartCall({
                        targetUserId: t.targetUserId,
                        targetName: t.name,
                        mode: 'video',
                        scope: t.scope,
                        chatId: t.chatId,
                      })
                    }
                    className="w-9 h-9 rounded-xl bg-blue-600/15 hover:bg-blue-600 text-blue-600 dark:text-blue-300 hover:text-white border border-blue-500/30 flex items-center justify-center transition-colors"
                    title="تماس تصویری"
                  >
                    <Video size={15} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </motion.div>
  );
}

// --- Active WebRTC Audio/Video Call Overlay ---
function CallOverlayModal({
  call,
  localStream,
  remoteStream,
  muted,
  cameraOff,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleCamera,
}: any) {
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream || null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream || null;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream || null;
    }
  }, [localStream]);

  useEffect(() => {
    if (call.status !== 'connected') {
      setElapsedSec(0);
      return;
    }
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [call.status]);

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-[#0b0f17]/92 backdrop-blur-xl z-[1400] flex items-center justify-center p-4"
    >
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      <div className="w-full max-w-md bg-[#0e1420] border border-white/20 rounded-3xl p-6 text-white shadow-2xl flex flex-col items-center justify-between gap-6 relative overflow-hidden min-h-[420px]">
        <div className="w-full flex items-center justify-between text-xs text-slate-300">
          <span className="flex items-center gap-1.5 font-black text-emerald-400">
            <ShieldCheck size={14} /> تماس رمزنگاری‌شده همتابه‌همتا
          </span>
          <span className="font-mono text-[11px]">
            {call.mode === 'video' ? 'تماس تصویری' : 'تماس صوتی'}
          </span>
        </div>

        {call.mode === 'video' ? (
          <div className="relative w-full aspect-[4/3] rounded-2xl bg-black/60 border border-white/15 overflow-hidden flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            {call.status !== 'connected' && (
              <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-2">
                <div className="w-16 h-16 rounded-full bg-blue-600 flex items-center justify-center font-black text-2xl">
                  {call.peerName?.[0] || 'U'}
                </div>
                <span className="text-sm font-black">{call.peerName}</span>
                <span className="text-xs text-slate-300">
                  {call.status === 'ringing'
                    ? call.direction === 'incoming'
                      ? 'تماس تصویری ورودی...'
                      : 'در حال زنگ خوردن...'
                    : 'در حال برقراری ارتباط...'}
                </span>
              </div>
            )}
            {localStream && (
              <video
                ref={localVideoRef}
                muted
                autoPlay
                playsInline
                className={`absolute bottom-3 left-3 w-24 h-32 rounded-xl object-cover border-2 border-white/40 bg-black shadow-lg ${
                  cameraOff ? 'opacity-20' : ''
                }`}
              />
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 py-6">
            <div className="relative">
              <div className="w-24 h-24 rounded-full bg-blue-600 flex items-center justify-center font-black text-3xl shadow-2xl border-4 border-white/25">
                {call.peerName?.[0] || 'U'}
              </div>
              {call.status === 'ringing' && (
                <span className="absolute -inset-2 rounded-full border-2 border-blue-400/50 animate-ping" />
              )}
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-lg font-black">{call.peerName}</h3>
              <p className="text-xs text-slate-300 font-mono">
                {call.status === 'connected'
                  ? `${mins}:${secs}`
                  : call.status === 'connecting'
                  ? 'در حال برقراری ارتباط...'
                  : call.direction === 'incoming'
                  ? 'تماس صوتی ورودی...'
                  : 'در حال زنگ خوردن...'}
              </p>
            </div>
          </div>
        )}

        <div className="w-full flex items-center justify-center gap-4">
          {call.direction === 'incoming' && call.status === 'ringing' ? (
            <>
              <button
                type="button"
                onClick={onAccept}
                className="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-lg active:scale-90 transition-all"
                title="پاسخ"
              >
                <PhoneIncoming size={24} />
              </button>
              <button
                type="button"
                onClick={onReject}
                className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg active:scale-90 transition-all"
                title="رد تماس"
              >
                <PhoneOff size={24} />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleMute}
                className={`w-12 h-12 rounded-full border flex items-center justify-center transition-all ${
                  muted ? 'bg-amber-500 text-black border-amber-300' : 'bg-white/10 text-white border-white/25'
                }`}
                title={muted ? 'وصل میکروفون' : 'قطع میکروفون'}
              >
                {muted ? <MicOff size={20} /> : <Mic size={20} />}
              </button>
              {call.mode === 'video' && (
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className={`w-12 h-12 rounded-full border flex items-center justify-center transition-all ${
                    cameraOff ? 'bg-amber-500 text-black border-amber-300' : 'bg-white/10 text-white border-white/25'
                  }`}
                  title={cameraOff ? 'روشن کردن دوربین' : 'خاموش کردن دوربین'}
                >
                  {cameraOff ? <VideoOff size={20} /> : <Video size={20} />}
                </button>
              )}
              <button
                type="button"
                onClick={onEnd}
                className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg active:scale-90 transition-all"
                title="قطع تماس"
              >
                <PhoneOff size={24} />
              </button>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}
