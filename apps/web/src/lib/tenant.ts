import { headers } from 'next/headers';

export async function getTenantId(): Promise<string | null> {
  const headerList = await headers();
  return headerList.get('x-temir-tenant-id');
}
