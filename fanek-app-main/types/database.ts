export type Role = 'customer' | 'technician' | 'admin' | 'agent';
export type AccountStatus = 'active' | 'banned' | 'blocked' | 'disabled';

export type VerificationStatus = 'pending' | 'approved' | 'rejected';
export type TechnicianStatus = 'available' | 'busy' | 'offline';

export type OrderStatus =
  | 'new'
  | 'accepted'
  | 'en_route'
  | 'arrived'
  | 'in_progress'
  | 'work_done'
  | 'invoice_issued'
  | 'awaiting_payment'
  | 'completed'
  | 'disputed'
  | 'cancelled';

export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'frozen' | 'cancelled';
export type LedgerType = 'earnings' | 'commission' | 'signup_bonus' | 'admin_credit' | 'admin_debit' | 'payout' | 'recharge';

export type RechargeCompany = 'libyana' | 'al_madar';
export type RechargeStatus = 'pending' | 'approved' | 'rejected';
export type DisputeStatus = 'open' | 'resolved_customer' | 'resolved_technician' | 'cancelled';

export interface Profile {
  id: string;
  full_name: string;
  employee_code?: string | null;
  phone: string | null;
  role: Role;
  location_lat: number | null;
  location_lng: number | null;
  location_address: string;
  id_photo_url: string;
  work_photos: string[];
  verification_status: VerificationStatus;
  technician_status: TechnicianStatus;
  technician_enabled?: boolean;
  specialty: string;
  commission_rate: number;
  commission_exempt: boolean;
  commission_exempt_until: string | null;
  promo_discount_used: boolean;
  promo_signup_bonus_used: boolean;
  account_status: AccountStatus;
  created_at: string;
  // الحقول الجديدة للإشعارات والمحفظة والرتب
  push_token?: string | null;
  loyalty_points?: number;
  tech_badge?: 'bronze' | 'silver' | 'gold';
  level_code?: 'bronze' | 'silver' | 'gold' | string;
  average_rating?: number;
  review_count?: number;
}

export interface Agent {
  id: string;
  shop_name: string;
  region: string | null;
  status: string;
  commission_rate: number;
  daily_limit: number;
  operation_limit: number;
  created_at: string;
}

export interface AgentWallet {
  id: string;
  agent_id: string;
  balance: number;
  daily_recharged: number;
  last_reset_at: string | null;
  updated_at: string;
}

export interface AgentTransaction {
  id: string;
  agent_id: string;
  technician_id: string | null;
  type: string;
  amount: number;
  balance_before: number;
  balance_after: number;
  idempotency_key: string;
  actor_id: string | null;
  note: string | null;
  created_at: string;
}

export interface TechnicianFinancialOverride {
  technician_id: string;
  guarantee_enabled: boolean;
  guarantee_percent: number;
  inspection_fee_enabled: boolean;
  inspection_fee: number;
  push_enabled: boolean;
  updated_at: string;
}

export interface Service {
  id: string;
  name: string;
  name_en: string;
  description: string;
  price_min: number;
  price_max: number;
  icon: string;
  category: string;
  created_at: string;
  active: boolean;
}

export interface Offer {
  id: string;
  title: string;
  description: string;
  target_type: 'customers' | 'technicians';
  discount_amount: number;
  active: boolean;
  starts_at: string;
  ends_at: string | null;
  created_by: string;
  created_at: string;
  image_url?: string | null;
  customer_description?: string | null;
  technician_description?: string | null;
  service_categories?: string[] | null;
}

export interface Order {
  id: string;
  customer_id: string;
  technician_id: string | null;
  service_id: string;
  status: OrderStatus;
  location_lat: number | null;
  location_lng: number | null;
  location_address: string;
  description: string;
  distance_km: number | null;
  created_at: string;
  accepted_at: string | null;
  completed_at: string | null;
  cancellation_reason?: string | null;
  visit_fee?: number | null;
  price_modification_pending?: boolean | null;
  proposed_price?: number | null;
  price_mod_reason?: string | null;
  service?: Service;
  customer?: Profile;
  technician?: Profile;
  invoice?: Invoice;
}

export interface Invoice {
  id: string;
  order_id: string;
  technician_id: string;
  customer_id: string;
  labor_cost: number;
  parts_cost: number;
  total: number;
  commission_amount: number;
  status: InvoiceStatus;
  locked: boolean;
  payment_method?: 'cash' | 'wallet';
  created_at: string;
  paid_at: string | null;
}

export interface Wallet {
  id: string;
  technician_id: string;
  balance: number;
  total_earnings: number;
  total_commission: number;
  held_balance?: number;
  created_at: string;
  updated_at: string;
}

export interface LedgerEntry {
  id: string;
  transaction_id: string;
  wallet_id: string | null;
  technician_id: string;
  order_id: string | null;
  invoice_id: string | null;
  type: LedgerType;
  amount: number;
  balance_before: number;
  balance_after: number;
  description: string;
  created_at: string;
}

export interface CustomerWalletTransaction {
  id: string;
  customer_id: string;
  type: 'recharge' | 'agent_recharge' | 'invoice_payment' | 'refund' | 'admin_adjustment';
  amount: number;
  balance_before: number;
  balance_after: number;
  invoice_id: string | null;
  recharge_request_id: string | null;
  agent_operation_id: string | null;
  idempotency_key: string;
  description: string;
  created_at: string;
}

export interface Dispute {
  id: string;
  order_id: string;
  invoice_id: string;
  customer_id: string;
  technician_id: string;
  reason: string;
  photos: string[];
  status: DisputeStatus;
  admin_notes: string;
  created_at: string;
  resolved_at: string | null;
  order?: Order;
  invoice?: Invoice;
  customer?: Profile;
  technician?: Profile;
}

export interface Review {
  id: string;
  order_id: string;
  reviewer_id: string;
  reviewed_id: string;
  reviewer_role: Role;
  rating: number;
  comment: string;
  created_at: string;
  reviewer?: Profile;
}

export interface ChatMessage {
  id: string;
  order_id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  image_url: string;
  read_at: string | null;
  created_at: string;
  sender?: Profile;
}

export interface AppSettings {
  id: string;
  support_phone: string;
  support_whatsapp: string;
  support_visible: boolean;
  updated_at: string;
  updated_by: string | null;
}

export interface RechargeRequest {
  id: string;
  technician_id: string | null;
  customer_id?: string | null;
  company: RechargeCompany;
  voucher_value: number;
  voucher_code: string;
  status: RechargeStatus;
  admin_notes: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  technician?: Profile;
  customer?: Profile;
}
