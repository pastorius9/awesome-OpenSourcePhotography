// Percentage-closer soft shadows: contact-hardening penumbrae for the window light and the bulb.
// Replaces three.js' BASIC shadow lookup (renderer.shadowMap.type = BasicShadowMap).
// shadow.radius is re-purposed as K = penumbra growth (shadow-uv per unit of normalised depth difference).
import * as THREE from 'three';

let installed = false;
export function installPCSS() {
  if (installed) return; installed = true;
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  // (the published build strips comments, so anchor on code)
  const vsm = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )');
  const vsmRet = chunk.indexOf('return mix( 1.0, shadow, shadowIntensity );', vsm);
  const start = chunk.indexOf('#else', vsmRet);
  const basicRet = chunk.indexOf('return mix( 1.0, shadow, shadowIntensity );', start);
  const end = chunk.indexOf('#endif', basicRet);
  if (vsm < 0 || vsmRet < 0 || basicRet < 0) throw new Error('PCSS: shadow chunk layout changed');
  if (start < 0 || end < 0) throw new Error('PCSS: shadow chunk layout changed');
  const pcss = /* glsl */`
	#else

		float pcssIGN( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
		vec2 pcssVogel( int i, int n, float phi ) {
			float r = sqrt( ( float( i ) + 0.5 ) / float( n ) );
			float th = float( i ) * 2.399963229728653 + phi;
			return vec2( cos( th ), sin( th ) ) * r;
		}

		float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			shadowCoord.z += shadowBias;
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			if ( inFrustum && shadowCoord.z <= 1.0 ) {
				float z = shadowCoord.z;
				vec2 texel = 1.0 / shadowMapSize;
				float K = shadowRadius;
				float phi = pcssIGN( gl_FragCoord.xy ) * 6.2831853;
				// 1) blocker search
				float searchR = clamp( K * 0.08, 2.0 * texel.x, 0.02 );
				float bsum = 0.0, bcnt = 0.0;
				for ( int i = 0; i < 12; i ++ ) {
					float d = texture2D( shadowMap, shadowCoord.xy + pcssVogel( i, 12, phi ) * searchR ).r;
					if ( d < z ) { bsum += d; bcnt += 1.0; }
				}
				if ( bcnt > 0.0 ) {
					float avg = bsum / bcnt;
					float pen = clamp( ( z - avg ) * K, 1.2 * texel.x, 0.03 );
					// 2) filtering
					float lit = 0.0;
					for ( int i = 0; i < 20; i ++ ) {
						float d = texture2D( shadowMap, shadowCoord.xy + pcssVogel( i, 20, phi + 1.7 ) * pen ).r;
						lit += step( z, d );
					}
					shadow = lit / 20.0;
				}
			}
			return mix( 1.0, shadow, shadowIntensity );
		}

	`;
  let out = chunk.slice(0, start) + pcss + chunk.slice(end);
  // soft point-light shadows (bulb): Vogel-disk PCF around the lookup direction
  const ps = out.indexOf('float getPointShadow( samplerCube shadowMap');
  const pe = out.indexOf('return mix( 1.0, shadow, shadowIntensity );', ps);
  if (ps < 0 || pe < 0) throw new Error('PCSS: point shadow layout changed');
  const point = /* glsl */`float getPointShadow( samplerCube shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		vec3 absVec = abs( lightToPosition );
		float viewSpaceZ = max( max( absVec.x, absVec.y ), absVec.z );
		if ( viewSpaceZ - shadowCameraFar <= 0.0 && viewSpaceZ - shadowCameraNear >= 0.0 ) {
			float dp = ( shadowCameraFar * ( viewSpaceZ - shadowCameraNear ) ) / ( viewSpaceZ * ( shadowCameraFar - shadowCameraNear ) );
			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			vec3 tA = normalize( cross( bd3D, abs( bd3D.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) );
			vec3 tB = cross( bd3D, tA );
			float phi = pcssIGN( gl_FragCoord.xy ) * 6.2831853;
			float lit = 0.0;
			for ( int i = 0; i < 12; i ++ ) {
				vec2 o = pcssVogel( i, 12, phi ) * shadowRadius;
				float depth = textureCube( shadowMap, normalize( bd3D + tA * o.x + tB * o.y ) ).r;
				lit += step( dp, depth );
			}
			shadow = lit / 12.0;
		}
		`;
  out = out.slice(0, ps) + point + out.slice(pe);
  THREE.ShaderChunk.shadowmap_pars_fragment = out;
}
