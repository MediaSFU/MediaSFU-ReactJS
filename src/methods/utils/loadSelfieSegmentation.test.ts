import { loadSelfieSegmentation } from './loadSelfieSegmentation';

const mockPackage: { current: Record<string, unknown> } = { current: {} };
jest.mock('@mediapipe/selfie_segmentation', () => mockPackage.current);

class Model {}
const load = (exported: Record<string, unknown>) => {
  jest.resetModules();
  mockPackage.current = exported;
  return loadSelfieSegmentation();
};

describe('loadSelfieSegmentation', () => {
  afterEach(() => { delete (globalThis as any).SelfieSegmentation; });

  test('finds the class wherever the bundler put it', async () => {
    expect(await load({ SelfieSegmentation: Model })).toBe(Model);
    expect(await load({ __esModule: true, default: { SelfieSegmentation: Model } })).toBe(Model);
  });

  test('finds it on the global when the package exports nothing, and then skips the import', async () => {
    const pending = load({});
    (globalThis as any).SelfieSegmentation = Model;
    expect(await pending).toBe(Model);
    expect(await load({ SelfieSegmentation: class Other {} })).toBe(Model);
  });

  test('says so when it is nowhere', async () => {
    await expect(load({})).rejects.toThrow('did not load');
  });
});
