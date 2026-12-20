import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const VignetteGrainLowHpShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uLowHealth: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uLowHealth;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec4 col = texture2D(tDiffuse, vUv);

      // Subtle film grain
      float grain = (rand(vUv + fract(uTime)) - 0.5) * 0.03;
      col.rgb += grain;

      // Low-health desaturation + red edge tint
      if (uLowHealth > 0.01) {
        float luma = dot(col.rgb, vec3(0.299, 0.587, 0.114));
        col.rgb = mix(col.rgb, vec3(luma), uLowHealth * 0.55);
      }

      // Vignette
      vec2 centered = vUv - 0.5;
      float dist = dot(centered, centered);
      float vig = smoothstep(0.18, 0.78, dist);
      col.rgb = mix(col.rgb, vec3(0.02, 0.03, 0.06), vig * 0.45);
      if (uLowHealth > 0.01) {
        col.rgb = mix(col.rgb, vec3(0.55, 0.04, 0.06), vig * uLowHealth * 0.65);
      }

      gl_FragColor = col;
    }
  `,
};

/**
 * Post-Processing Pipeline (Bloom + Vignette/Grain/Low-Health Pass)
 */
export function createPostProcessing(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.42, // subtle bloom strength
    0.35, // radius
    0.72  // threshold
  );
  composer.addPass(bloomPass);

  const finalPass = new ShaderPass(VignetteGrainLowHpShader);
  composer.addPass(finalPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    render(timeSec, lowHealthAmount = 0) {
      finalPass.uniforms.uTime.value = timeSec;
      finalPass.uniforms.uLowHealth.value = lowHealthAmount;
      composer.render();
    },

    resize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      bloomPass.setSize(width, height);
    },

    dispose() {
      bloomPass.dispose();
      composer.dispose();
    },
  };
}
