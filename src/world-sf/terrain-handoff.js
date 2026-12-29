// Do not move the global surface through its own rooftops as the charts mix.
// Let the regional ground start behind it. Bring only that surface back to
// its surveyed depth when local colours dominate. Keep both grids untouched
// for the near field, standalone flights and the ends of the transition.
export const fadeDepth = `
  #ifdef WORLD_REGION
    if (uSurfaceFade>0. && uSurfaceFade<1. && isPerspectiveMatrix(projectionMatrix)){
      float margin=.42*smoothstep(300.,1400.,gl_Position.w);
      float bias=1./(1.-margin*(1.-smoothstep(.5,1.,uSurfaceFade)));
      #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
        vFragDepth=1.+gl_Position.w*bias;
      #else
        gl_Position.z+=projectionMatrix[3].z*(1./bias-1.);
      #endif
    }
  #endif
`;
