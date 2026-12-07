/**
 * Apex Racer - three.js bootstrap
 * Loads three.js r187 (ES modules, bundled locally in vendor/three-r187) and the add-ons the game
 * uses, then exposes them as the global THREE namespace the game scripts are written against.
 * Every game script is a module loaded after this one, so THREE is ready when they run.
 */

import * as THREE_CORE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

window.THREE = Object.assign({}, THREE_CORE, {
  EffectComposer,
  RenderPass,
  ShaderPass,
  UnrealBloomPass,
  OutputPass,
  SMAAPass,
  HDRLoader,
  GLTFLoader,
  DRACOLoader
});
