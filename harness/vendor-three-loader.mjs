// Match the browser import map, without fetching a second Three.js version.
const vendorThree = new URL('../vendor/three/three.module.js', import.meta.url).href;

export function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') return { url: vendorThree, shortCircuit: true };
  return nextResolve(specifier, context);
}
