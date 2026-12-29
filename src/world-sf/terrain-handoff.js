// Two surveys of a hill can disagree by much more than a polygon offset.
// Keep their depth ratio constant while the regional chart fades in. On the
// first frame the globe must still be behind its own rooftops and trees, so
// initially move the regional ground back, then ease the globe forwards.
// Only the two terrain surfaces use this code. Never move the aircraft.
export const fadeDepth = `
  #if defined(WORLD_FLIGHT) || defined(WORLD_REGION)
    if (uSurfaceFade>0. && uSurfaceFade<1. && isPerspectiveMatrix(projectionMatrix)){
      float margin=.42*smoothstep(300.,1400.,gl_Position.w);
      float handoff=smoothstep(0.,.4,uSurfaceFade);
      float bias=1.-margin*handoff*handoff;
      #ifdef WORLD_REGION
        bias/=1.-margin;
      #endif
      #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
        vFragDepth=1.+gl_Position.w*bias;
      #else
        gl_Position.z+=projectionMatrix[3].z*(1./bias-1.);
      #endif
    }
  #endif
`;
