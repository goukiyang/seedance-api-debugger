import {feedbackActionJson} from '@/lib/feedback/action-request';
import {feedbackPrisma as db} from '@/lib/feedback/notification';
import {machine,field,respond} from '@/lib/loop/api';
import {heartbeat} from '@/lib/loop/schedule';
import {owner} from '@/lib/loop/store';

export function POST(request: Request) {
  return respond(async () => {
    machine(request);
    const project = field((await feedbackActionJson(request)).project,80,'project');
    await owner(db);
    return db.$transaction(tx => heartbeat(tx,project));
  });
}
