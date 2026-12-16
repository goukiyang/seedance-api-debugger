import {feedbackActionJson} from '@/lib/feedback/action-request';
import {feedbackPrisma as db} from '@/lib/feedback/notification';
import {machine,field,respond} from '@/lib/loop/api';
import {heartbeat} from '@/lib/loop/schedule';
import {owner} from '@/lib/loop/store';

export function POST(request: Request) {
  return respond(async () => {
    machine(request);
    const input = await feedbackActionJson(request);
    const project = field(input.project,80,'project');
    const version = input.version == null ? undefined : field(input.version,40,'version');
    await owner(db);
    return db.$transaction(tx => heartbeat(tx,project,version));
  });
}
