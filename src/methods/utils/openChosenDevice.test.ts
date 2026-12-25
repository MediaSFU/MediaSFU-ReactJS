import { openChosenDevice } from './openChosenDevice';

const ask = async (constraints: MediaStreamConstraints, gone: string[] = [], refused = false) => {
  const asked: unknown[] = [];
  const result = await openChosenDevice('audio', constraints, async (wanted) => {
    const id = (wanted.audio as any)?.deviceId;
    asked.push(id);
    if (refused) throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
    if (gone.includes(id?.exact)) throw Object.assign(new Error('gone'), { name: 'OverconstrainedError' });
    // As Chrome does: a device that is only named is not the one that opens.
    return (id?.exact ?? 'usual') as any;
  }).catch((error) => error.name);
  return [result, asked];
};

test('the chosen device opens, and the usual one when it is gone', async () => {
  expect(await ask({ audio: { deviceId: 'mic 2' } })).toEqual(['mic 2', [{ exact: 'mic 2' }]]);
  expect(await ask({ audio: { deviceId: 'mic 2' } }, ['mic 2'])).toEqual(['usual', [{ exact: 'mic 2' }, 'mic 2']]);
});
test('without a choice, or with one in other words, it is asked as given', async () => {
  expect(await ask({ audio: true })).toEqual(['usual', [undefined]]);
  expect(await ask({ audio: { echoCancellation: false } })).toEqual(['usual', [undefined]]);
  expect(await ask({ audio: { deviceId: { ideal: 'mic 2' } } })).toEqual(['usual', [{ ideal: 'mic 2' }]]);
  expect(await ask({ audio: { deviceId: { exact: 'mic 2' } } }, ['mic 2'])).toEqual(['OverconstrainedError', [{ exact: 'mic 2' }]]);
});
test('whoever says no is asked once', async () => {
  expect(await ask({ audio: { deviceId: 'mic 2' } }, [], true)).toEqual(['NotAllowedError', [{ exact: 'mic 2' }]]);
});
test('React Native is asked as before', async () => {
  const product = Object.getOwnPropertyDescriptor(navigator, 'product');
  Object.defineProperty(navigator, 'product', { value: 'ReactNative', configurable: true });
  expect(await ask({ audio: { deviceId: 'mic 2' } })).toEqual(['usual', ['mic 2']]);
  if (product) Object.defineProperty(navigator, 'product', product); else delete (navigator as any).product;
});
