/**
 * @jest-environment node
 */
import { personJoined } from './personJoined';

// Rooms store a readable displayName next to the 2-10 character member name; notices should use it.
test('the join notice uses the display name when known', async () => {
  const showAlert = jest.fn();
  await personJoined({ name: 'Asha748', displayName: 'Asha Test', showAlert });
  expect(showAlert).toHaveBeenCalledWith(expect.objectContaining({ message: 'Asha Test joined the event.' }));
});

test('the join notice falls back to the member name', async () => {
  const showAlert = jest.fn();
  await personJoined({ name: 'Asha748', showAlert });
  expect(showAlert).toHaveBeenCalledWith(expect.objectContaining({ message: 'Asha748 joined the event.' }));
});
