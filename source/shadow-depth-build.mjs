import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

function replace(source, anchor, code) {
  if (source.split(anchor).length !== 2) throw new Error("Three.js 0.180 shadow warmup hook has moved: " + anchor);
  return source.replace(anchor, code);
}

// These hooks use the pinned renderer's actual material selection and program keys.
export const valleyShadowDepthPlugin = {
  name: "valley-shadow-depth",
  setup(build) {
    build.onResolve({ filter: /^three$/ }, () => ({
      path: fileURLToPath(new URL("./node_modules/three/src/Three.js", import.meta.url)),
    }));
    build.onLoad({ filter: /[\\/]three[\\/]src[\\/]renderers[\\/](?:WebGLRenderer|webgl[\\/]WebGLShadowMap)\.js$/ }, async ({ path }) => {
      let contents = (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
      if (path.endsWith("WebGLShadowMap.js")) {
        contents = replace(contents, "function getDepthMaterial( object, material, light, type ) {", `
    this.visitValleyDepthMaterials = function* ( root, camera, light, warmMaterials ) {
      if ( ( root.isMesh || root.isLine || root.isPoints ) && root.castShadow && root.layers.test( camera.layers ) ) {
        for ( const material of [].concat( root.material ) ) {
          if ( material?.visible ) yield [ root, getDepthMaterial( root, material, light, this.type, warmMaterials ) ];
        }
      }
      for ( const child of root.children ) yield* this.visitValleyDepthMaterials( child, camera, light, warmMaterials );
    };

    function getDepthMaterial( object, material, light, type, warmMaterials ) {`);
        contents = replace(contents, "if ( customMaterial !== undefined ) {", `if ( warmMaterials ) {
        const base = customMaterial ?? _depthMaterial;
        if ( ! warmMaterials.has( base ) ) {
          const copy = base.clone();
          copy.onBeforeCompile = base.onBeforeCompile;
          copy.customProgramCacheKey = base.customProgramCacheKey;
          warmMaterials.set( base, copy );
        }
        result = warmMaterials.get( base );
      } else if ( customMaterial !== undefined ) {`);
      } else {
        contents = replace(contents, "\t\t// Compile\n", `
    let valleyDepthKeys, valleyDepthUses;
    this.createValleyDepthWarmup = function ( scene, camera, light, extraMasks ) {
      if ( ! extensions.has( 'KHR_parallel_shader_compile' ) || ! light.isDirectionalLight || this.localClippingEnabled ) return null;
      const materials = new Map(), programs = new Map(), initialized = new Set();
      const offscreen = { isXRRenderTarget: false };
      const masks = Array.from( new Set( [ camera.layers.mask, ...extraMasks ] ) );
      const lightStates = [ renderStates.get( {} ), ...masks.map( () => renderStates.get( {} ) ) ];
      valleyDepthKeys = programs;
      valleyDepthUses = new Map();

      function* collect( root ) {
        for ( let i = 0; i < lightStates.length; i ++ ) {
          const state = lightStates[ i ];
          state.init( camera );
          scene.traverseVisible( object => {
            if ( i && object.isLight && ( object.layers.mask & masks[ i - 1 ] ) ) state.pushLight( object );
          } );
          if ( i ) state.setupLights();
          state.pushShadow( light );
        }
        const casterCamera = { layers: { mask: masks.reduce( ( union, mask ) => union | mask, 0 ) } };
        for ( const [ object, material ] of shadowMap.visitValleyDepthMaterials( root, casterCamera, light, materials ) ) {
          const previousState = currentRenderState;
          const previousTarget = _currentRenderTarget;
          _currentRenderTarget = offscreen;
          try {
            for ( const state of lightStates ) {
              currentRenderState = state;
              const { lights, shadowsArray } = state.state;
              const parameters = programCache.getParameters( material, lights.state, shadowsArray, _emptyScene, object );
              const key = programCache.getProgramCacheKey( parameters );
              if ( ! programs.has( key ) ) programs.set( key, getProgram( material, _emptyScene, object ) );
            }
          } finally {
            currentRenderState = previousState;
            _currentRenderTarget = previousTarget;
          }
          yield;
        }
      }

      return {
        collect,
        poll() {
          for ( const program of programs.values() ) {
            if ( ! initialized.has( program ) && program.isReady() ) {
              // Populate the native reflection cache before the first real draw.
              program.getUniforms();
              initialized.add( program );
              return initialized.size === programs.size;
            }
          }
          return initialized.size === programs.size;
        },
        stats: () => ({ programs: programs.size, ready: initialized.size, actualVariants: [...valleyDepthUses.values()] }),
        dispose() { for ( const material of materials.values() ) material.dispose(); },
      };
    };

    // Compile
`);
        contents = replace(contents, "const programCacheKey = programCache.getProgramCacheKey( parameters );", `
      const programCacheKey = programCache.getProgramCacheKey( parameters );
      if ( valleyDepthKeys && _currentRenderTarget?.texture?.name?.endsWith( '.shadowMap' ) &&
        ! valleyDepthUses.has( programCacheKey ) ) {
        valleyDepthUses.set( programCacheKey, {
          warmed: valleyDepthKeys.has( programCacheKey ),
          time: performance.now(),
          layer: object.layers.mask, instancing: parameters.instancing, alphaTest: parameters.alphaTest,
          dir: parameters.numDirLights, hemi: parameters.numHemiLights, point: parameters.numPointLights,
          shadows: parameters.shadowMapEnabled, key: programCacheKey,
        } );
      }
`);
      }
      return { contents, loader: "js" };
    });
  },
};
