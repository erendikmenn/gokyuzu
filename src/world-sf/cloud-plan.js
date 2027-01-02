// The clouds' part in the programs of the world, before there are clouds: what a material asks about the shade and the rain is known from the kind
// of weather alone. The world gets it with its first material (index.js), so a program is linked once, as it will be drawn. installClouds
// (clouds.js) fills in the values; until then they say: full sun, dry, no lightning.
import { createCloudField } from './cloud-field.js';
import { groundUniforms, hookGround, shadeStanding, wetPavements } from './cloud-ground.js';
import { rainUniforms } from './cloud-rain.js';
import { stormUniforms } from './cloud-storm.js';

/** @param {{kind: string, seed: number}} wanted  Null for the flat test sheet, which has neither shade nor rain. */
export function planClouds({ kind, seed }) {
  if (kind === 'levha') return null;
  const { rains } = createCloudField({ kind, seed });
  const plan = {
    uniforms: null, rain: null, storm: null, standing: null, wetten: null, dress: null,
    late: false,   // (clouds.js: the world was made without it)
    /** As soon as the world knows its hour. Returns dress(part): for an object before its programs are linked; without one, for all that is in the scene. */
    begin(scene, night) {
      plan.storm = rains ? stormUniforms(night) : null;
      plan.rain = rains ? rainUniforms() : null;
      plan.uniforms = groundUniforms({ rain: plan.rain, storm: plan.storm });
      hookGround(plan.uniforms, { rain: rains, storm: rains });
      const standing = shadeStanding(scene, plan.uniforms, { storm: rains, night }), wet = rains ? wetPavements(scene, plan.uniforms) : null;
      plan.standing = standing;
      /** The pavements that are in the scene: World's are somewhere below its one layer, the other maps have a layer of airports. */
      plan.wetten = wet && (() => { const fields = ['world-terrain', 'airports'].map((n) => scene.children.find((o) => o.name === n)).find(Boolean); if (fields) wet(fields); });
      return (plan.dress = (part) => {
        if (part) { standing(part); if (wet) wet(part); } else { standing(); standing.edges(); if (wet) plan.wetten(); }
      });
    },
  };
  return plan;
}
