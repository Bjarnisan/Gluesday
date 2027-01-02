/** The card as a renderer-independent 3D scene. Everything a 3D render mode needs from here: */
export { SceneBuilder, ambientAt, buildScene3D, hexLinear, irradianceAt, singeAsk, srgbToLinear, type SceneOptions } from './build';
export { follow, type Following } from './follow';
export type { AreaLight3D, Ink3D, Leaf3D, Mesh3D, Scene3D, Sheet3D, SheetKind, SheetMaterial, SheetPart, SheetTear, Skin3D, Solid3D } from './types';
