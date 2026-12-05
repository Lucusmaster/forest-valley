export function slideStep(x, z, dx, dz, fits, collidersAt, canWalk) {
  const nx = x + dx, nz = z + dz;
  if (fits(nx, nz)) return [nx, nz];

  // Keep the outward component and remove the part that enters the obstacle.
  let tx = dx, tz = dz;
  function slide(normalX, normalZ) {
    const length = Math.hypot(normalX, normalZ);
    if (!length) return;
    const inward = Math.min(0, (tx * normalX + tz * normalZ) / (length * length));
    tx -= inward * normalX;
    tz -= inward * normalZ;
  }
  for (const [cx, cz, radius] of collidersAt(nx, nz)) {
    if ((nx - cx) ** 2 + (nz - cz) ** 2 < radius ** 2) slide(x - cx, z - cz);
  }
  if (!canWalk(nx, nz)) {
    let gx = 0, gz = 0;
    for (const sample of [.12, .24, .48]) {
      // Sample a small stencil so diagonal bank/rail edges have a diagonal normal.
      for (const offset of [-sample, 0, sample]) {
        gx += Number(canWalk(nx + sample, nz + offset)) - Number(canWalk(nx - sample, nz + offset));
        gz += Number(canWalk(nx + offset, nz + sample)) - Number(canWalk(nx + offset, nz - sample));
      }
      if (gx || gz) break;
    }
    slide(gx, gz);
  }
  if (fits(x + tx, z + tz)) return [x + tx, z + tz];
  if (fits(x + tx * .5, z + tz * .5)) return [x + tx * .5, z + tz * .5];

  const alongX = fits(nx, z);
  const alongZ = fits(x, nz);
  if (alongX && (!alongZ || Math.abs(dx) >= Math.abs(dz))) return [nx, z];
  return alongZ ? [x, nz] : [x, z];
}
