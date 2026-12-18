export type StaffRole = 'owner' | 'admin' | 'support';

export type AdminPermissionKey =
  | 'manage_receipts'
  | 'manage_users'
  | 'manage_kyc'
  | 'manage_support'
  | 'manage_finance'
  | 'manage_disputes';

export type AdminPermissions = Record<AdminPermissionKey, boolean>;

export const DEFAULT_ADMIN_PERMISSIONS: AdminPermissions = {
  manage_receipts: true,
  manage_users: true,
  manage_kyc: true,
  manage_support: true,
  manage_finance: true,
  manage_disputes: true,
};

export const DEFAULT_SUPPORT_PERMISSIONS: AdminPermissions = {
  manage_receipts: true,
  manage_support: true,
  manage_users: false,
  manage_kyc: false,
  manage_finance: false,
  manage_disputes: false,
};

export const EMPTY_ADMIN_PERMISSIONS: AdminPermissions = {
  manage_receipts: false,
  manage_users: false,
  manage_kyc: false,
  manage_support: false,
  manage_finance: false,
  manage_disputes: false,
};

export const ADMIN_PERMISSION_META: Array<{
  key: AdminPermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'manage_receipts',
    label: 'بررسی و تایید فیش‌های واریزی و معامله',
    description: 'مشاهده، تایید یا رد فیش‌های کارت‌به‌کارت شارژ کیف پول و پرداخت معامله (ربات و سایت)',
  },
  {
    key: 'manage_support',
    label: 'پشتیبانی و پاسخ به تیکت‌ها',
    description: 'مشاهده و پاسخگویی به تیکت‌های پشتیبانی کاربران',
  },
  {
    key: 'manage_kyc',
    label: 'بررسی و تایید احراز هویت (KYC)',
    description: 'مشاهده مدارک کد ملی و سلفی و تایید یا رد درخواست‌های احراز هویت',
  },
  {
    key: 'manage_finance',
    label: 'بخش مالی، برداشت‌ها و گزارش درآمد',
    description: 'تسویه برداشت‌ها، مشاهده گزارش کارمزدها و خروجی مالی (شامل تایید فیش‌ها نیز می‌شود)',
  },
  {
    key: 'manage_users',
    label: 'مدیریت کاربران و لیمیت‌ها',
    description: 'مشاهده لیست کاربران، ویرایش مشخصات/لیمیت، مسدودسازی و ورود به حساب کاربر',
  },
  {
    key: 'manage_disputes',
    label: 'نظارت معاملات و داوری اختلافات',
    description: 'مشاهده کل قراردادها، صدور رأی داوری و بررسی درخواست‌های تجدیدنظر',
  },
];

export function isStaffRole(role?: string | null): role is StaffRole {
  return role === 'owner' || role === 'admin' || role === 'support';
}

export function normalizeAdminPermissions(raw?: unknown, role?: string | null): AdminPermissions {
  const defaults = role === 'support' ? DEFAULT_SUPPORT_PERMISSIONS : DEFAULT_ADMIN_PERMISSIONS;
  if (!raw || typeof raw !== 'object') {
    return { ...defaults };
  }
  const obj = raw as Record<string, unknown>;
  const manageFinance = typeof obj.manage_finance === 'boolean' ? obj.manage_finance : defaults.manage_finance;
  return {
    manage_receipts:
      typeof obj.manage_receipts === 'boolean'
        ? obj.manage_receipts
        : role === 'support'
        ? defaults.manage_receipts
        : manageFinance,
    manage_users: typeof obj.manage_users === 'boolean' ? obj.manage_users : defaults.manage_users,
    manage_kyc: typeof obj.manage_kyc === 'boolean' ? obj.manage_kyc : defaults.manage_kyc,
    manage_support: typeof obj.manage_support === 'boolean' ? obj.manage_support : defaults.manage_support,
    manage_finance: manageFinance,
    manage_disputes: typeof obj.manage_disputes === 'boolean' ? obj.manage_disputes : defaults.manage_disputes,
  };
}

export function sanitizeAdminPermissionsPatch(raw: unknown, fallback?: AdminPermissions): AdminPermissions {
  const base = fallback ? normalizeAdminPermissions(fallback) : { ...DEFAULT_ADMIN_PERMISSIONS };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  return {
    manage_receipts: typeof obj.manage_receipts === 'boolean' ? obj.manage_receipts : base.manage_receipts,
    manage_users: typeof obj.manage_users === 'boolean' ? obj.manage_users : base.manage_users,
    manage_kyc: typeof obj.manage_kyc === 'boolean' ? obj.manage_kyc : base.manage_kyc,
    manage_support: typeof obj.manage_support === 'boolean' ? obj.manage_support : base.manage_support,
    manage_finance: typeof obj.manage_finance === 'boolean' ? obj.manage_finance : base.manage_finance,
    manage_disputes: typeof obj.manage_disputes === 'boolean' ? obj.manage_disputes : base.manage_disputes,
  };
}

export function getEffectiveActorPermissions(actor?: { role?: string | null; permissions?: unknown } | null): AdminPermissions {
  if (!actor) {
    return { ...EMPTY_ADMIN_PERMISSIONS };
  }
  if (actor.role === 'owner') {
    return { ...DEFAULT_ADMIN_PERMISSIONS };
  }
  if (actor.role === 'admin' || actor.role === 'support') {
    return normalizeAdminPermissions(actor.permissions, actor.role);
  }
  return { ...EMPTY_ADMIN_PERMISSIONS };
}

export function hasAdminPermission(
  actor: { role?: string | null; permissions?: unknown } | null | undefined,
  permission: AdminPermissionKey
): boolean {
  if (!actor) return false;
  if (actor.role === 'owner') return true;
  if (actor.role !== 'admin' && actor.role !== 'support') return false;
  const effective = getEffectiveActorPermissions(actor);
  if (permission === 'manage_receipts') {
    return Boolean(effective.manage_receipts || effective.manage_finance);
  }
  return Boolean(effective[permission]);
}

export function hasAnyAdminPermission(
  actor: { role?: string | null; permissions?: unknown } | null | undefined,
  permissions: AdminPermissionKey[]
): boolean {
  return permissions.some((p) => hasAdminPermission(actor, p));
}
