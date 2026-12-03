/* expo-symbols is a peer of Expo Router used only by its native tabs, which this app does not use. The real
   package bundles about 15 MB of Material Symbols fonts, so Metro resolves it here instead. */
export const SymbolView = () => null;
export async function unstable_getMaterialSymbolSourceAsync(): Promise<null> {
  return null;
}
export default { SymbolView };
