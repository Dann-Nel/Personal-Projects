// Sun shadows. The town hardly ever changes, so its shadows are drawn once and kept; each frame copies them back and adds only what moves.
export const STILL = 3, MOVES = 2; // layers that say who casts what

export function keepShadows(renderer, sun) {
  const map = renderer.shadowMap, draw = map.render, gl = renderer.getContext(), clear = renderer.clear, who = sun.shadow.camera.layers;
  let kept = null, store = null, size = 0, stale = true, last = -1e9;
  const buffer = () => renderer.properties.get(sun.shadow.map).__webglFramebuffer;
  function copy(from, to) {
    gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(0, 0, size, size, 0, 0, size, size, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function room() { // a depth buffer of the same kind as three's own
    if (kept) { gl.deleteFramebuffer(kept); gl.deleteRenderbuffer(store); }
    size = sun.shadow.map.width; const t = store = gl.createRenderbuffer(); kept = gl.createFramebuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, t); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, size); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, kept); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  map.render = (lights, scene, camera) => {
    if (!map.needsUpdate) return;
    const resized = size !== sun.shadow.mapSize.x;
    if (resized || stale && performance.now() - last > 250) { // several walls falling together share one redraw
      who.set(STILL); draw.call(map, lights, scene, camera); if (!sun.shadow.map) return;
      const target = renderer.getRenderTarget(); if (size !== sun.shadow.map.width) room(); copy(buffer(), kept); renderer.setRenderTarget(target);
      stale = false; last = performance.now(); map.needsUpdate = true;
    }
    who.set(MOVES);
    renderer.clear = () => { const to = buffer(); copy(kept, to); renderer.state.bindFramebuffer(gl.FRAMEBUFFER, to); };
    try { draw.call(map, lights, scene, camera); } finally { renderer.clear = clear; }
  };
  return () => { stale = true; };
}
