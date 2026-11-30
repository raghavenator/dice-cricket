import * as THREE from 'three';

/**
 * Shader additions for the players' materials (playerLook in look.ts). All worked out in the
 * material's own pass, so none adds a draw call.
 *
 * - `rim`: a soft rim of light along a player's outline, like the backlight in TV coverage, so players stand out
 *   from the grass. Stronger along the top edges than the bottom ones, and tinted a little by the surface colour.
 * - `accent`: kit trim. Vertices with an `accent` weight of 1 (cuffs, side panels, trouser stripes,
 *   built in body.ts) take this colour instead of the material's. It's the side's own Color, so recolouring it in
 *   dressCast recolours every player in that kit.
 */
export const RIM = { strength: 0.55, power: 2.2, sky: 0.3 };

export interface PlayerShade {
  rim: boolean;
  accent?: THREE.Color;
}

export function shadePlayer(mat: THREE.Material, o: PlayerShade) {
  const m = mat as THREE.MeshStandardMaterial;
  if (m.userData.shaded) return;
  m.userData.shaded = true;
  if (!o.rim && !o.accent) return;
  const key = `player-${o.rim ? 'rim' : ''}-${o.accent ? 'accent' : ''}`;
  m.onBeforeCompile = (shader) => {
    if (o.accent) {
      shader.uniforms.accentColor = { value: o.accent };
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'attribute float accent;\nvarying float vAccent;\nvoid main() {')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAccent = accent;');
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 accentColor;\nvarying float vAccent;\nvoid main() {')
        // Before the vertex colours, so the baked contact shadows still darken the trim.
        .replace('#include <color_fragment>', 'diffuseColor.rgb = mix( diffuseColor.rgb, accentColor, vAccent );\n#include <color_fragment>');
    }
    if (o.rim) {
      shader.uniforms.rimStrength = { value: RIM.strength };
      shader.uniforms.rimPower = { value: RIM.power };
      shader.uniforms.rimSky = { value: RIM.sky };
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform float rimStrength;\nuniform float rimPower;\nuniform float rimSky;\nvoid main() {')
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 rimView = normalize( vViewPosition );
            // The normal in world space (the view matrix is a rotation, so its transpose undoes it): up is up
            // whichever way the camera looks.
            vec3 rimUp = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
            float rimEdge = pow( 1.0 - clamp( dot( normal, rimView ), 0.0, 1.0 ), rimPower );
            float rimTop = clamp( rimUp.y * 0.5 + 0.6, 0.0, 1.0 );
            vec3 rimColour = mix( vec3( 1.0, 0.95, 0.86 ), diffuseColor.rgb, 0.35 );
            outgoingLight += rimColour * rimEdge * rimTop * rimStrength;
            // A little light from the sky on whatever faces up (shoulder tops, helmets), so the outline isn't
            // brighter than the shoulders.
            outgoingLight += diffuseColor.rgb * max( rimUp.y, 0.0 ) * rimSky;
          }
          #include <opaque_fragment>`,
        );
    }
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
}
