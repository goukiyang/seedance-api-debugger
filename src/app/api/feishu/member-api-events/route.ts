import { NextRequest, NextResponse } from 'next/server';
import { feedbackPrisma, feedbackConfig } from '@/lib/feedback/notification';
import { feedbackRequestText } from '@/lib/feedback/action-request';
import { verifyCreditCallback } from '@/lib/feishu/credit-callback';
import { recordMemberApiDeparture } from '@/lib/customer-api/member-api-renewal-delivery';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const config = feedbackConfig();
  let message;
  try {
    message = verifyCreditCallback(await feedbackRequestText(request, 32768), request.headers, {
      appId: config.appId, tenantKey: config.tenant, eventType: 'contact.user.deleted_v3',
      encryptKey: process.env.FEISHU_MEMBER_API_EVENT_ENCRYPT_KEY || '',
      verificationToken: process.env.FEISHU_MEMBER_API_EVENT_VERIFICATION_TOKEN || '',
    });
  } catch {
    return NextResponse.json({ error: 'callback_verification_failed' }, { status: 401 });
  }
  if (message.challenge) return NextResponse.json({ challenge: message.challenge });
  const user = message.event?.object;
  const eventId = message.eventId;
  if (typeof eventId !== 'string' || !/^[\w-]{1,128}$/.test(eventId)
    || !(typeof user?.open_id === 'string' && user.open_id || typeof user?.user_id === 'string' && user.user_id)) {
    return NextResponse.json({ error: 'invalid_departure_event' }, { status: 400 });
  }
  try {
    await feedbackPrisma.$transaction(tx => recordMemberApiDeparture(tx, {
      open_id: typeof user.open_id === 'string' ? user.open_id : undefined,
      user_id: typeof user.user_id === 'string' ? user.user_id : undefined,
    }, eventId), { maxWait: 750, timeout: 1250 });
    return NextResponse.json({});
  } catch {
    return NextResponse.json({ error: 'departure_write_failed' }, { status: 503 });
  }
}
