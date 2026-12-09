// React Native's jest preset defines __DEV__ = true. Tests that change it restore it here.
beforeEach(() => {
  (globalThis as { __DEV__?: boolean }).__DEV__ = true;
});
