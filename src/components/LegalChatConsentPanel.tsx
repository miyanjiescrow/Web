import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileSignature,
  Lock,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';

export interface LegalChatSignature {
  user_id: string;
  full_name: string;
  national_id_masked?: string | null;
  phone_masked?: string | null;
  signed_at: string;
  client_ip?: string | null;
  verification_method?: string;
  signature_image_data?: string | null;
  signature_hash: string;
  consent_scope: 'both' | 'contract_only';
  legal_terms_version?: string;
}

export interface LegalChatAccessLog {
  id: string;
  arbitrator_id: string;
  arbitrator_name: string;
  arbitrator_role: string;
  scope: 'contract' | 'direct' | 'both';
  accessed_at: string;
  client_ip?: string | null;
  message_counts?: { contract: number; direct: number };
}

export interface LegalChatConsent {
  status: 'none' | 'partial' | 'granted' | 'revoked';
  effective_scope: 'both' | 'contract_only' | null;
  legal_terms_version: string;
  legal_terms_text: string;
  direct_chat_id?: string | null;
  has_direct_room_candidate?: boolean;
  requested_at?: string | null;
  requested_by_id?: string | null;
  requested_by_name?: string | null;
  buyer_signature?: LegalChatSignature | null;
  seller_signature?: LegalChatSignature | null;
  granted_at?: string | null;
  revoked_at?: string | null;
  revoked_by_id?: string | null;
  revoked_by_name?: string | null;
  revoked_by_role?: 'buyer' | 'seller' | null;
  revoke_reason?: string | null;
  access_logs?: LegalChatAccessLog[];
}

interface TranscriptMessage {
  id: string;
  sender_id: string;
  sender_role: 'buyer' | 'seller' | 'system' | 'other';
  sender_label: string;
  text: string;
  type: string;
  attachment_url?: string | null;
  edited_at?: string | null;
  is_system?: boolean;
  created_at: string;
}

interface ConsentedChatsResponse {
  success: boolean;
  contract_id: string;
  effective_scope: 'both' | 'contract_only';
  direct_chat_id?: string | null;
  legal_terms_version: string;
  signatures: {
    buyer: { full_name?: string; signed_at?: string; signature_hash?: string; consent_scope?: string };
    seller: { full_name?: string; signed_at?: string; signature_hash?: string; consent_scope?: string };
  };
  access_log?: LegalChatAccessLog;
  chat_consent?: LegalChatConsent;
  contract_messages: TranscriptMessage[];
  direct_messages: TranscriptMessage[];
}

interface Props {
  contract: any;
  user: any;
  chatConsent: LegalChatConsent | null;
  canArbitrate: boolean;
  isBuyer: boolean;
  isSeller: boolean;
  isClosedWithoutAppeal: boolean;
  onConsentUpdated: (next: LegalChatConsent) => void;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  formatDateTimeFa: (iso?: string | null) => string;
}

function SignaturePad({
  onChangeDataUrl,
}: {
  onChangeDataUrl: (dataUrl: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const strokeCountRef = useRef(0);
  const [hasStroke, setHasStroke] = useState(false);

  const setupCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(280, Math.round(rect.width || 380));
    const height = 148;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  useEffect(() => {
    setupCanvas();
  }, []);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const p = getPoint(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const p = getPoint(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    strokeCountRef.current += 1;
    if (!hasStroke && strokeCountRef.current >= 4) {
      setHasStroke(true);
    }
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (strokeCountRef.current >= 4) {
      const dataUrl = canvas.toDataURL('image/png');
      onChangeDataUrl(dataUrl);
    }
  };

  const clearPad = () => {
    strokeCountRef.current = 0;
    setHasStroke(false);
    onChangeDataUrl(null);
    setupCanvas();
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-black text-slate-700 dark:text-slate-200">
          کادر امضای دیجیتال (با انگشت یا ماوس امضا کنید)
        </span>
        <button
          type="button"
          onClick={clearPad}
          className="h-7 px-2.5 rounded-lg bg-slate-100 dark:bg-white/10 text-[10px] font-black text-slate-600 dark:text-slate-200 flex items-center gap-1 hover:bg-slate-200 dark:hover:bg-white/15"
        >
          <RotateCcw size={11} />
          پاک کردن
        </button>
      </div>
      <div className="relative rounded-2xl border-2 border-dashed border-slate-300 dark:border-blue-400/40 bg-white overflow-hidden touch-none select-none">
        <canvas
          ref={canvasRef}
          className="w-full block cursor-crosshair touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
        {!hasStroke && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] font-bold text-slate-400">
            اینجا امضا کنید...
          </div>
        )}
        <div className="pointer-events-none absolute bottom-5 inset-x-6 border-b border-slate-200" />
      </div>
    </div>
  );
}

export default function LegalChatConsentPanel({
  contract,
  user,
  chatConsent,
  canArbitrate,
  isBuyer,
  isSeller,
  isClosedWithoutAppeal,
  onConsentUpdated,
  notify,
  formatDateTimeFa,
}: Props) {
  const [signModalOpen, setSignModalOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');
  const [scopeChoice, setScopeChoice] = useState<'both' | 'contract_only'>('both');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [signerName, setSignerName] = useState(() => String(user?.full_name || ''));
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [transcript, setTranscript] = useState<ConsentedChatsResponse | null>(null);
  const [transcriptTab, setTranscriptTab] = useState<'contract' | 'direct'>('contract');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (user?.full_name && !signerName) {
      setSignerName(String(user.full_name));
    }
  }, [user?.full_name, signerName]);

  const status = chatConsent?.status || 'none';
  const buyerSig = chatConsent?.buyer_signature || null;
  const sellerSig = chatConsent?.seller_signature || null;
  const myRole: 'buyer' | 'seller' | null = isBuyer ? 'buyer' : isSeller ? 'seller' : null;
  const mySig = myRole === 'buyer' ? buyerSig : myRole === 'seller' ? sellerSig : null;
  const canSign = Boolean(myRole && !isClosedWithoutAppeal && (status === 'revoked' || !mySig));
  const canRevoke = Boolean(myRole && !isClosedWithoutAppeal && status !== 'revoked' && (mySig || status === 'granted'));
  const accessLogs = Array.isArray(chatConsent?.access_logs) ? [...chatConsent.access_logs].reverse() : [];

  const scopeLabel = (s?: string | null) =>
    s === 'both' ? 'چت معامله و چت مستقیم طرفین' : s === 'contract_only' ? 'فقط چت داخل معامله' : 'تعیین‌نشده';

  const handleCopyHash = (hash: string) => {
    navigator.clipboard?.writeText(hash);
    notify('کد هش امضای دیجیتال کپی شد', 'success');
  };

  const handleRequestConsent = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; chat_consent: LegalChatConsent }>(
        `/api/disputes/${encodeURIComponent(contract.contract_id)}/chat-consent/request`,
        { method: 'POST' }
      );
      if (res.success && res.chat_consent) {
        onConsentUpdated(res.chat_consent);
        notify('درخواست رسمی رضایت‌نامه برای طرفین ارسال شد', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ارسال درخواست رضایت‌نامه', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSignConsent = async () => {
    if (!acceptedTerms) {
      notify('لطفاً تایید مطالعه متن قانونی رضایت‌نامه را فعال کنید', 'error');
      return;
    }
    if (!signatureDataUrl) {
      notify('لطفاً امضای خود را داخل کادر امضا رسم کنید', 'error');
      return;
    }
    if (signerName.trim().length < 2) {
      notify('نام و نام خانوادگی امضاکننده الزامی است', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; chat_consent: LegalChatConsent }>(
        `/api/disputes/${encodeURIComponent(contract.contract_id)}/chat-consent/sign`,
        {
          method: 'POST',
          body: JSON.stringify({
            accepted_terms: true,
            scope: scopeChoice,
            signer_full_name: signerName.trim(),
            signature_image_data: signatureDataUrl,
          }),
        }
      );
      if (res.success && res.chat_consent) {
        onConsentUpdated(res.chat_consent);
        setSignModalOpen(false);
        setAcceptedTerms(false);
        setSignatureDataUrl(null);
        notify(
          res.chat_consent.status === 'granted'
            ? 'مجوز قانونی بررسی چت‌ها با امضای دوطرفه فعال شد'
            : 'امضای قانونی شما ثبت شد؛ منتظر امضای طرف مقابل',
          'success'
        );
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در ثبت امضای رضایت‌نامه', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; chat_consent: LegalChatConsent }>(
        `/api/disputes/${encodeURIComponent(contract.contract_id)}/chat-consent/revoke`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: revokeReason.trim() || undefined }),
        }
      );
      if (res.success && res.chat_consent) {
        onConsentUpdated(res.chat_consent);
        setRevokeOpen(false);
        setRevokeReason('');
        setTranscript(null);
        setTranscriptOpen(false);
        notify('رضایت‌نامه لغو شد و دسترسی داور به چت‌ها بلافاصله قطع گردید', 'success');
      }
    } catch (err: any) {
      notify(err?.message || 'خطا در لغو رضایت‌نامه', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenConsentedChats = async () => {
    setTranscriptLoading(true);
    setTranscriptOpen(true);
    try {
      const res = await apiFetch<ConsentedChatsResponse>(
        `/api/disputes/${encodeURIComponent(contract.contract_id)}/consented-chats`
      );
      if (res.success) {
        setTranscript(res);
        setTranscriptTab('contract');
        if (res.chat_consent) {
          onConsentUpdated(res.chat_consent);
        }
      }
    } catch (err: any) {
      setTranscriptOpen(false);
      notify(err?.message || 'دسترسی به چت‌ها مجاز نیست', 'error');
    } finally {
      setTranscriptLoading(false);
    }
  };

  const activeMessages = useMemo(() => {
    if (!transcript) return [];
    const list = transcriptTab === 'direct' ? transcript.direct_messages : transcript.contract_messages;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) => m.text.toLowerCase().includes(q) || m.sender_label.toLowerCase().includes(q)
    );
  }, [transcript, transcriptTab, searchQuery]);

  const handleCopyTranscript = () => {
    if (!transcript) return;
    const header = [
      `گزارش رسمی چت‌های دارای رضایت دوطرفه — پرونده ${contract.contract_id}`,
      `محدوده مجاز: ${scopeLabel(transcript.effective_scope)}`,
      `امضای کارفرما: ${transcript.signatures.buyer.full_name || 'کارفرما'} | هش: ${transcript.signatures.buyer.signature_hash?.slice(0, 16) || ''}`,
      `امضای مجری: ${transcript.signatures.seller.full_name || 'مجری'} | هش: ${transcript.signatures.seller.signature_hash?.slice(0, 16) || ''}`,
      '---',
    ].join('\n');
    const body = activeMessages
      .map((m) => `[${formatDateTimeFa(m.created_at)}] ${m.sender_label}: ${m.text || '(فایل پیوست)'}`)
      .join('\n');
    navigator.clipboard?.writeText(`${header}\n${body}`);
    notify('گزارش متنی گفتگو کپی شد', 'success');
  };

  const statusMeta =
    status === 'granted'
      ? {
          label: 'مجوز قانونی فعال (امضای دوطرفه)',
          box: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300',
          icon: <Unlock size={18} className="text-emerald-500" />,
        }
      : status === 'partial'
      ? {
          label: 'در انتظار امضای طرف مقابل',
          box: 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300',
          icon: <Clock size={18} className="text-amber-500" />,
        }
      : status === 'revoked'
      ? {
          label: 'لغو شده — دسترسی داور مسدود است',
          box: 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300',
          icon: <Lock size={18} className="text-rose-500" />,
        }
      : {
          label: 'قفل‌شده — بدون رضایت دوطرفه',
          box: 'bg-slate-100 dark:bg-[#18202e] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300',
          icon: <Lock size={18} className="text-slate-500" />,
        };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2 px-2">
        <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck size={17} className="text-blue-500" />
          رضایت‌نامه قانونی بررسی چت‌های طرفین
        </h3>
        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
          نسخه حقوقی: {chatConsent?.legal_terms_version || 'v1.0'}
        </span>
      </div>

      <div className="card-refined rounded-3xl p-5 md:p-6 space-y-5">
        <div className={`p-3.5 rounded-2xl border flex items-center justify-between flex-wrap gap-2 ${statusMeta.box}`}>
          <div className="flex items-center gap-2.5">
            {statusMeta.icon}
            <div>
              <p className="text-xs font-black">{statusMeta.label}</p>
              <p className="text-[10px] opacity-85 mt-0.5">
                {status === 'granted'
                  ? `محدوده مجاز داور: ${scopeLabel(chatConsent?.effective_scope)}`
                  : status === 'revoked'
                  ? `لغو توسط ${chatConsent?.revoked_by_name || 'یکی از طرفین'}${chatConsent?.revoke_reason ? ` — ${chatConsent.revoke_reason}` : ''}`
                  : 'داور تا زمان ثبت امضای دیجیتال هر دو طرف (کارفرما و مجری) هیچ دسترسی به چت‌ها ندارد.'}
              </p>
            </div>
          </div>
        </div>

        {/* Dual signature cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { role: 'کارفرما', sig: buyerSig },
            { role: 'مجری', sig: sellerSig },
          ].map(({ role, sig }) => (
            <div
              key={role}
              className={`p-3.5 rounded-2xl border space-y-2.5 ${
                sig && status !== 'revoked'
                  ? 'bg-emerald-500/[0.04] border-emerald-500/30'
                  : 'bg-slate-50 dark:bg-[#18202e] border-slate-200/80 dark:border-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 dark:text-white">{role}</span>
                {sig && status !== 'revoked' ? (
                  <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 size={12} /> امضا شده
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-slate-400">در انتظار امضا</span>
                )}
              </div>

              {sig ? (
                <>
                  {sig.signature_image_data && (
                    <div className="rounded-xl bg-white border border-slate-200 p-1.5 flex items-center justify-center h-16">
                      <img
                        src={sig.signature_image_data}
                        alt={`امضای ${role}`}
                        className="max-h-12 object-contain"
                      />
                    </div>
                  )}
                  <div className="space-y-1 text-[10px] text-slate-600 dark:text-slate-300">
                    <p className="font-bold text-slate-800 dark:text-slate-100">{sig.full_name}</p>
                    <p>محدوده تاییدشده: {scopeLabel(sig.consent_scope)}</p>
                    <p>{formatDateTimeFa(sig.signed_at)}</p>
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <span dir="ltr" className="font-mono text-[9px] text-slate-500 truncate">
                        SHA256: {sig.signature_hash.slice(0, 14)}...
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyHash(sig.signature_hash)}
                        className="text-blue-500 hover:text-blue-600 shrink-0"
                        title="کپی کد هش"
                      >
                        <Copy size={11} />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-slate-400 py-3 text-center">هنوز امضایی ثبت نشده است.</p>
              )}
            </div>
          ))}
        </div>

        {/* Action controls */}
        <div className="flex flex-wrap gap-2">
          {canSign && (
            <button
              type="button"
              onClick={() => setSignModalOpen(true)}
              className="flex-1 min-w-[200px] h-11 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <FileSignature size={16} />
              {status === 'revoked' ? 'امضای مجدد رضایت‌نامه قانونی' : 'مشاهده متن قانونی و امضای رضایت‌نامه'}
            </button>
          )}

          {canRevoke && (
            <button
              type="button"
              onClick={() => setRevokeOpen((v) => !v)}
              className="h-11 px-4 rounded-2xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-black flex items-center justify-center gap-1.5"
            >
              <Lock size={14} />
              لغو رضایت و قطع دسترسی
            </button>
          )}

          {canArbitrate && status !== 'granted' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleRequestConsent}
              className="flex-1 min-w-[200px] h-11 rounded-2xl bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/15 text-white text-xs font-black flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              <Send size={14} />
              ارسال درخواست رسمی رضایت‌نامه به طرفین
            </button>
          )}

          {canArbitrate && status === 'granted' && (
            <button
              type="button"
              disabled={transcriptLoading}
              onClick={handleOpenConsentedChats}
              className="flex-1 min-w-[220px] h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg transition-all active:scale-95 disabled:opacity-50"
            >
              <Eye size={16} />
              {transcriptLoading ? 'در حال بارگذاری و ثبت لاگ...' : 'مشاهده چت‌های دارای مجوز (فقط‌خواندنی)'}
            </button>
          )}
        </div>

        {/* Inline revoke confirmation */}
        {revokeOpen && canRevoke && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-2.5">
            <p className="text-xs font-black text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
              <AlertTriangle size={14} />
              با لغو رضایت‌نامه، دسترسی داور به تمام چت‌ها فوراً قطع می‌شود و هر دو طرف مجدداً برای فعال‌سازی باید امضا کنند.
            </p>
            <input
              type="text"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="دلیل لغو (اختیاری)"
              className="input-refined !h-10 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleRevoke}
                className="flex-1 h-9 rounded-xl bg-rose-600 text-white text-xs font-black disabled:opacity-50"
              >
                تایید لغو رضایت‌نامه
              </button>
              <button
                type="button"
                onClick={() => setRevokeOpen(false)}
                className="h-9 px-4 rounded-xl bg-white dark:bg-[#131924] text-slate-600 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-white/10"
              >
                انصراف
              </button>
            </div>
          </div>
        )}

        {/* Transparent Access Audit Log */}
        {accessLogs.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-2">
            <p className="text-[11px] font-black text-slate-700 dark:text-slate-200">
              گزارش شفاف دسترسی داور به چت‌ها ({accessLogs.length} مورد):
            </p>
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {accessLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#18202e] border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between flex-wrap gap-2 text-[10px]"
                >
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {log.arbitrator_name} · {scopeLabel(log.scope)}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {log.message_counts ? `${log.message_counts.contract + log.message_counts.direct} پیام · ` : ''}
                    {formatDateTimeFa(log.accessed_at)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Sign Modal */}
      <AnimatePresence>
        {signModalOpen && (
          <div className="fixed inset-0 z-[270] flex items-end sm:items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.98 }}
              className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.1] p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileSignature size={18} className="text-blue-500" />
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">امضای رضایت‌نامه قانونی بررسی چت‌ها</h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSignModalOpen(false)}
                  className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-200"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#18202e] border border-slate-200 dark:border-white/[0.08] text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                {chatConsent?.legal_terms_text ||
                  'اینجانب با اراده آزاد و آگاهی کامل، به داور رسمی و مجاز پلتفرم میانجی اجازه می‌دهم صرفاً به منظور بررسی مستندات این پرونده داوری و صدور رأی عادلانه، تاریخچه گفتگوهای مشخص‌شده در محدوده زیر را به‌صورت فقط‌خواندنی مشاهده نماید.'}
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 block">
                  محدوده گفتگوهای مجاز برای داور:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setScopeChoice('both')}
                    className={`p-3 rounded-2xl border text-right transition-all ${
                      scopeChoice === 'both'
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-slate-50 dark:bg-[#18202e] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.08]'
                    }`}
                  >
                    <p className="text-xs font-black">چت معامله + چت مستقیم</p>
                    <p className="text-[10px] opacity-80 mt-0.5">پیشنهادی برای بررسی کامل</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScopeChoice('contract_only')}
                    className={`p-3 rounded-2xl border text-right transition-all ${
                      scopeChoice === 'contract_only'
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-slate-50 dark:bg-[#18202e] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.08]'
                    }`}
                  >
                    <p className="text-xs font-black">فقط چت معامله</p>
                    <p className="text-[10px] opacity-80 mt-0.5">چت مستقیم خصوصی می‌ماند</p>
                  </button>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  در صورت تفاوت انتخاب شما و طرف مقابل، محدوده محدودتر («فقط چت معامله») اعمال می‌شود.
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 block">
                  نام و نام خانوادگی امضاکننده
                </label>
                <input
                  type="text"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder="نام کامل مطابق حساب کاربری"
                  className="input-refined !h-11 text-xs"
                />
              </div>

              <SignaturePad onChangeDataUrl={setSignatureDataUrl} />

              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-blue-500/10 border border-blue-500/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-blue-600 rounded shrink-0"
                />
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
                  متن رضایت‌نامه را خواندم و با امضای دیجیتال فوق، اجازه دسترسی فقط‌خواندنی داور به محدوده انتخاب‌شده را صادر می‌کنم.
                </span>
              </label>

              <button
                type="button"
                disabled={busy || !acceptedTerms || !signatureDataUrl || signerName.trim().length < 2}
                onClick={handleSignConsent}
                className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black active:scale-95 transition-all disabled:opacity-50"
              >
                {busy ? 'در حال ثبت امضا...' : 'ثبت امضای قانونی و ارسال'}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Arbitrator Read-Only Transcript Modal */}
      <AnimatePresence>
        {transcriptOpen && (
          <div className="fixed inset-0 z-[280] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/[0.1] shadow-2xl overflow-hidden"
            >
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <MessageSquare size={17} className="text-emerald-500" />
                    رونوشت رسمی چت‌های دارای رضایت دوطرفه ({contract.contract_id})
                  </h4>
                  {transcript && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      محدوده مجاز: {scopeLabel(transcript.effective_scope)} · دسترسی شما در گزارش شفاف طرفین ثبت شد.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {transcript && (
                    <button
                      type="button"
                      onClick={handleCopyTranscript}
                      className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-white/10 text-[11px] font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                    >
                      <Copy size={13} /> کپی گزارش
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTranscriptOpen(false)}
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-200"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {transcriptLoading || !transcript ? (
                <div className="p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
                  <div className="w-7 h-7 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                  <p className="text-xs font-bold">در حال تایید امضای دوطرفه و بارگذاری گفتگوها...</p>
                </div>
              ) : (
                <>
                  <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-[#18202e] border-b border-slate-200/80 dark:border-white/[0.06] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setTranscriptTab('contract')}
                          className={`h-8 px-3 rounded-xl text-[11px] font-black transition-all ${
                            transcriptTab === 'contract'
                              ? 'bg-blue-600 text-white'
                              : 'bg-white dark:bg-[#131924] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10'
                          }`}
                        >
                          چت معامله ({transcript.contract_messages.length})
                        </button>
                        <button
                          type="button"
                          disabled={transcript.effective_scope !== 'both'}
                          onClick={() => setTranscriptTab('direct')}
                          className={`h-8 px-3 rounded-xl text-[11px] font-black transition-all disabled:opacity-45 ${
                            transcriptTab === 'direct'
                              ? 'bg-blue-600 text-white'
                              : 'bg-white dark:bg-[#131924] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10'
                          }`}
                        >
                          {transcript.effective_scope === 'both'
                            ? `چت مستقیم طرفین (${transcript.direct_messages.length})`
                            : 'چت مستقیم (خارج از مجوز)'}
                        </button>
                      </div>
                      <div className="relative flex-1 min-w-[180px] max-w-xs">
                        <Search size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="جستجو در پیام‌ها..."
                          className="w-full h-8 pr-8 pl-3 rounded-xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-white/10 text-[11px] outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                    {activeMessages.length === 0 ? (
                      <p className="text-center text-xs text-slate-400 py-10">پیامی در این گفتگو ثبت نشده است.</p>
                    ) : (
                      activeMessages.map((m) => (
                        <div
                          key={m.id}
                          className={`flex flex-col gap-1 ${
                            m.sender_role === 'system'
                              ? 'items-center'
                              : m.sender_role === 'buyer'
                              ? 'items-start'
                              : 'items-end'
                          }`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed space-y-1 ${
                              m.sender_role === 'system'
                                ? 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-[11px]'
                                : m.sender_role === 'buyer'
                                ? 'bg-blue-600/10 border border-blue-500/25 text-slate-900 dark:text-slate-100'
                                : 'bg-amber-500/10 border border-amber-500/25 text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 text-[10px] font-black opacity-75">
                              <span>
                                {m.sender_label}
                                {m.sender_role === 'buyer'
                                  ? ' (کارفرما)'
                                  : m.sender_role === 'seller'
                                  ? ' (مجری)'
                                  : ''}
                              </span>
                              <span dir="ltr" className="tabular-nums font-normal">
                                {formatDateTimeFa(m.created_at)}
                              </span>
                            </div>
                            {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
                            {m.attachment_url && (
                              <a
                                href={m.attachment_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] font-black text-blue-600 dark:text-blue-400 underline pt-1"
                              >
                                <Paperclip size={11} /> مشاهده پیوست
                              </a>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
