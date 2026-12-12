import { NextResponse } from 'next/server';
import { customerApiContract } from '@/lib/customer-api/api-links';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json(customerApiContract(), {
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
