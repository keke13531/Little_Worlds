import * as THREE from 'three';
import type { MaterialPresetId } from '../domain/types.ts';
import type { ProceduralTextureSet } from './proceduralTextures.ts';

export class MaterialFactory {
  private readonly cache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly textures: ProceduralTextureSet;

  constructor(textures: ProceduralTextureSet) {
    this.textures = textures;
  }

  getCraftMaterial(
    presetId: MaterialPresetId,
    tintHex: string,
    options: { isCutEdge?: boolean; highlighted?: boolean } = {}
  ): THREE.MeshStandardMaterial {
    const isCutEdge = options.isCutEdge ?? false;
    const highlighted = options.highlighted ?? false;
    const key = `${presetId}:${tintHex}:${isCutEdge ? 'edge' : 'face'}:${highlighted ? 'hi' : 'std'}`;
    const existing = this.cache.get(key);
    if (existing) {
      return existing;
    }

    const baseColor = new THREE.Color(tintHex);
    if (isCutEdge) {
      const coreTone =
        presetId === 'wood_balsa'
          ? new THREE.Color('#c7ac89')
          : new THREE.Color('#dfd0b6');
      baseColor.lerp(coreTone, 0.52).multiplyScalar(0.92);
    }

    let map = this.textures.paperCard.map;
    let bumpMap = this.textures.paperCard.bumpMap;
    let bumpScale = 0.012;
    let roughness = 0.9;

    if (presetId === 'paper_corrugated') {
      map = this.textures.paperCorrugated.map;
      bumpMap = this.textures.paperCorrugated.bumpMap;
      bumpScale = 0.032;
      roughness = 0.88;
    } else if (presetId === 'paper_kraft') {
      map = this.textures.paperKraft.map;
      bumpMap = this.textures.paperKraft.bumpMap;
      bumpScale = 0.018;
      roughness = 0.92;
    } else if (presetId === 'paper_embossed') {
      map = this.textures.paperEmbossed.map;
      bumpMap = this.textures.paperEmbossed.bumpMap;
      bumpScale = 0.028;
      roughness = 0.87;
    } else if (presetId === 'wood_balsa') {
      map = this.textures.woodBalsa.map;
      bumpMap = this.textures.woodBalsa.bumpMap;
      bumpScale = 0.022;
      roughness = 0.8;
    } else if (presetId === 'clay_matte') {
      map = this.textures.clayMatte.map;
      bumpMap = this.textures.clayMatte.bumpMap;
      bumpScale = 0.016;
      roughness = 0.92;
    } else if (presetId === 'foliage_sponge') {
      map = this.textures.foliageSponge.map;
      bumpMap = this.textures.foliageSponge.bumpMap;
      bumpScale = 0.042;
      roughness = 0.96;
    } else if (presetId === 'fabric_linen') {
      map = this.textures.fabricLinen.map;
      bumpMap = this.textures.fabricLinen.bumpMap;
      bumpScale = 0.024;
      roughness = 0.94;
    }

    const material = new THREE.MeshStandardMaterial({
      color: baseColor,
      map,
      bumpMap,
      bumpScale,
      roughness,
      metalness: 0,
      emissive: highlighted ? new THREE.Color('#d7b774') : new THREE.Color('#000000'),
      emissiveIntensity: highlighted ? 0.22 : 0
    });

    this.cache.set(key, material);
    return material;
  }

  getWindowBackingMaterial(): THREE.MeshStandardMaterial {
    const key = 'internal:window_backing';
    const existing = this.cache.get(key);
    if (existing) return existing;

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4a433c'),
      roughness: 0.95,
      metalness: 0
    });
    this.cache.set(key, mat);
    return mat;
  }

  dispose(): void {
    for (const mat of this.cache.values()) {
      mat.dispose();
    }
    this.cache.clear();
  }
}
