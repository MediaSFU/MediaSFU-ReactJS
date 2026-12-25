import { saveSingleListenChoices } from './saveSingleListenChoices';

const server = (answer?: { success: boolean; remainingSeconds?: number }) => {
  const sent: string[] = [];
  return { sent, emit: (event: string, data: any, ack?: (a?: any) => void) => {
    sent.push(`${event.replace('translation:', '')} ${data.speakerId ?? 'everyone'} ${data.language}`);
    if (ack && answer) setTimeout(() => { sent.push('answer'); ack(answer); }, 5);
  } };
};
const save = (socket: any, everyone: string | null, before: [string, string][], wanted: [string, string][], timeoutMs?: number) =>
  saveSingleListenChoices({ socket, roomName: 'r', everyone, before: new Map(before), wanted: new Map(wanted), timeoutMs });

test('from everyone to one speaker: everyone is off, and confirmed, before the single choice goes out', async () => {
  const s = server({ success: true });
  await save(s, 'es', [], [['bob', 'fr']]);
  expect(s.sent).toEqual(['setDefaultListenLanguage everyone null', 'answer', 'subscribe bob fr']);
});
test('from everyone to nobody: everyone is off', async () => {
  const s = server({ success: true });
  await save(s, 'es', [], []);
  expect(s.sent).toEqual(['setDefaultListenLanguage everyone null', 'answer']);
});
test('the same language for one speaker is sent again after everyone is off, because that ended it', async () => {
  const s = server({ success: true });
  await save(s, 'es', [['bob', 'es']], [['bob', 'es']]);
  expect(s.sent).toEqual(['setDefaultListenLanguage everyone null', 'answer', 'subscribe bob es']);
});
test('refused within 30 seconds: nothing else is sent, and the message says how long to wait', async () => {
  const s = server({ success: false, remainingSeconds: 12 });
  await expect(save(s, 'es', [], [['bob', 'fr']])).rejects.toThrow('Please wait 12 seconds');
  expect(s.sent).toEqual(['setDefaultListenLanguage everyone null', 'answer']);
});
test('no answer: nothing else is sent', async () => {
  const s = server();
  await expect(save(s, 'es', [], [['bob', 'fr']], 20)).rejects.toThrow('No answer');
  expect(s.sent).toEqual(['setDefaultListenLanguage everyone null']);
});
test('nobody had everyone on: only what changed is sent, as before', async () => {
  const s = server({ success: true });
  await save(s, null, [['bob', 'es'], ['cem', 'es'], ['dan', 'de']], [['bob', 'fr'], ['cem', 'es']]);
  expect(s.sent).toEqual(['unsubscribe bob es', 'subscribe bob fr', 'unsubscribe dan de']);
});
test('choices from before are ended too, also on a server that leaves them when everyone goes off', async () => {
  const s = server({ success: true });
  await save(s, 'es', [['bob', 'es'], ['cem', 'es']], [['bob', 'fr']]);
  expect(s.sent).toEqual(['setDefaultListenLanguage everyone null', 'answer', 'unsubscribe bob es', 'subscribe bob fr', 'unsubscribe cem es']);
});
