export type AppRole = 'owner' | 'driver';
export type DeliveryStatus = 'open' | 'assigned' | 'completed' | 'cancelled';

export type Profile = {
  id: string;
  full_name: string;
  phone: string;
  role: AppRole;
  vehicle_types: string[];
  referral_code: string;
  referred_by_code?: string | null;
};

export type Delivery = {
  id: string;
  owner_id: string;
  driver_id: string | null;
  title: string;
  origin: string;
  destination: string;
  vehicle_type: string;
  pickup_date: string | null;
  price: number | null;
  notes: string | null;
  status: DeliveryStatus;
  created_at: string;
};

export type DeliveryContact = {
  full_name: string;
  phone: string;
  role: AppRole;
};
