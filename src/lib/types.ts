export type Role = 'super_admin' | 'administrator' | 'staff';

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: 'Super Admin',
  administrator: 'Administrator',
  staff: 'Staff',
};

export const SUPER_ADMIN_EMAIL = 'lukelabrador05@gmail.com';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface Product {
  id: string;
  product_name: string;
  quantity: number;
  unit: string;
  cost_price: number;
  selling_price: number;
  minimum_stock: number;
  created_at: string;
  updated_at: string;
}

export type ProductInput = Omit<Product, 'id' | 'created_at' | 'updated_at'>;

export type TxType = 'stock_in' | 'stock_out' | 'adjustment';

export interface StockTx {
  id: string;
  product_id: string | null;
  product_name: string;
  transaction_type: TxType;
  previous_quantity: number;
  quantity_changed: number;
  new_quantity: number;
  reference_number: string | null;
  reason: string | null;
  notes: string | null;
  transaction_date: string;
  performed_by: string | null;
  performed_by_name: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string | null;
  user_name: string | null;
  action: string;
  description: string;
  created_at: string;
}

export type StockStatus = 'normal' | 'low' | 'out';

export function stockStatus(p: Pick<Product, 'quantity' | 'minimum_stock'>): StockStatus {
  if (p.quantity <= 0) return 'out';
  if (p.quantity <= p.minimum_stock) return 'low';
  return 'normal';
}

export const STATUS_LABEL: Record<StockStatus, string> = {
  normal: 'Normal Stock',
  low: 'Low Stock',
  out: 'Out of Stock',
};

export const TX_LABEL: Record<TxType, string> = {
  stock_in: 'Stock In',
  stock_out: 'Stock Out',
  adjustment: 'Adjustment',
};
