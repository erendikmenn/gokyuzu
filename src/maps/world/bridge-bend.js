// Plan of a landmark bridge whose road leaves its straight axis. The model and
// the removal of the surveyed ways read the same line.

/** Offset of a bent bridge from its straight axis, d metres along it.
 * bend: [along, offset] in order. Straight before the first point. */
export function offset(bend,d) {
  if(d<=bend[0][0])return 0;
  const i=bend.findIndex(p=>p[0]>=d);
  if(i<0)return bend.at(-1)[1];
  const [a,u]=bend[i-1],[b,v]=bend[i];
  return u+(v-u)*(d-a)/(b-a);
}
