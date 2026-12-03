// Truy vấn SQL đọc/ghi sổ địa chỉ 2 cấp của khách hàng.
import type { PoolClient } from 'pg';
import { query } from '../../lib/db';
import type { CreateCustomerAddressInput, CustomerAddressData } from '../../contracts/customer-addresses';

interface AddressRow {
  id: string;
  label: string | null;
  recipient_name: string;
  recipient_phone: string;
  address_line: string;
  ward_name: string;
  province_name: string;
  is_default: boolean;
}

function present(row: AddressRow): CustomerAddressData {
  return {
    id: row.id,
    label: row.label ?? undefined,
    recipientName: row.recipient_name,
    recipientPhone: row.recipient_phone,
    addressLine: row.address_line,
    wardName: row.ward_name,
    provinceName: row.province_name,
    isDefault: row.is_default,
  };
}

export async function listCustomerAddresses(userId: string): Promise<CustomerAddressData[]> {
  const result = await query<AddressRow>(`SELECT id,label,recipient_name,recipient_phone,address_line,
    ward_name,province_name,is_default FROM addresses WHERE user_id=$1
    ORDER BY is_default DESC, created_at DESC, id DESC`, [userId]);
  return result.rows.map(present);
}

export class PostgresAddressBookWriter {
  constructor(private readonly client: PoolClient) {}

  async saveDefault(userId: string, input: CreateCustomerAddressInput): Promise<CustomerAddressData> {
    await this.client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    const result = await this.client.query<AddressRow>(`UPDATE addresses SET
      recipient_name=$2, recipient_phone=$3, address_line=$4, ward_name=$5, province_name=$6
      WHERE user_id=$1 AND is_default
      RETURNING id,label,recipient_name,recipient_phone,address_line,ward_name,province_name,is_default`, [
      userId, input.recipientName, input.recipientPhone, input.addressLine, input.wardName, input.provinceName,
    ]);
    return result.rows[0] ? present(result.rows[0]) : this.create(userId, { ...input, isDefault: true });
  }

  async create(userId: string, input: CreateCustomerAddressInput): Promise<CustomerAddressData> {
    await this.client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    const existing = await this.client.query<{ found: boolean }>(
      'SELECT EXISTS(SELECT 1 FROM addresses WHERE user_id=$1) AS found', [userId]);
    const isDefault = input.isDefault || !existing.rows[0]?.found;
    if (isDefault) await this.client.query('UPDATE addresses SET is_default=false WHERE user_id=$1', [userId]);
    const result = await this.client.query<AddressRow>(`INSERT INTO addresses (
      user_id,label,recipient_name,recipient_phone,address_line,ward_name,province_name,is_default,country_code
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'VN')
    RETURNING id,label,recipient_name,recipient_phone,address_line,ward_name,province_name,is_default`, [
      userId, input.label || null, input.recipientName, input.recipientPhone, input.addressLine,
      input.wardName, input.provinceName, isDefault,
    ]);
    return present(result.rows[0]);
  }
}
