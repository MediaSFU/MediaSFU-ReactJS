import { producerClosed } from './producerClosed';

// The producer-closed handler keeps the parameters of the moment the consume socket
// connected. After the first close replaces the transport list, later closes must still
// find producers consumed afterwards (Dec 19 2026: "A remote media connection could not
// recover" shown about participants who had already left).
test('closes a producer consumed after the handler captured its parameters', async () => {
  const entry = (producerId: string) => ({
    producerId,
    consumerTransport: { close: jest.fn() },
    consumer: { kind: 'video', close: jest.fn() },
  });
  const first = entry('p-first');
  const later = entry('p-later');
  const state: any = { consumerTransports: [first] };
  const closeAndResize = jest.fn(async () => undefined);
  const updateConsumerTransports = jest.fn((next: any[]) => { state.consumerTransports = next; });
  const live = () => ({ ...snapshot, consumerTransports: state.consumerTransports });
  const snapshot: any = {
    consumerTransports: state.consumerTransports,
    closeAndResize,
    updateConsumerTransports,
    screenId: '',
    getUpdatedAllParams: () => live(),
  };

  await producerClosed({ remoteProducerId: 'p-first', parameters: snapshot });
  state.consumerTransports = [...state.consumerTransports, later];
  await producerClosed({ remoteProducerId: 'p-later', parameters: snapshot });

  expect(first.consumerTransport.close).toHaveBeenCalled();
  expect(later.consumerTransport.close).toHaveBeenCalled();
  expect(later.consumer.close).toHaveBeenCalled();
  expect(state.consumerTransports).toEqual([]);
  expect(closeAndResize).toHaveBeenCalledWith(expect.objectContaining({ producerId: 'p-later', kind: 'video' }));
});
