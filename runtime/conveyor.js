// Three.js is supplied by the caller; this module has no network dependencies.
export function readConveyorConfig(source) {
  const root = source.getObjectByName('conveyor_module') || source;
  const raw = root.userData.conveyor_config;
  const config = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!config || config.version !== 1) throw new Error('Unsupported conveyor configuration');
  return {root, config};
}

export function sampleConveyorPath(config, count, distance) {
  const D = count * config.moduleLength, R = config.radius, H = config.topCenter;
  const halfTurn = Math.PI * R, perimeter = 2 * D + 2 * halfTurn;
  const s = ((distance % perimeter) + perimeter) % perimeter;
  // y,z position; y,z tangent; y,z outward normal; signed outward curvature.
  if (s < D) return [H, -s, 0, -1, 1, 0, 0];
  if (s < D + halfTurn) {
    const a = (s - D) / R, sin = Math.sin(a), cos = Math.cos(a);
    return [H - R + R*cos, -D - R*sin, -sin, -cos, cos, -sin, 1/R];
  }
  if (s < 2*D + halfTurn) return [H - 2*R, -D + s - D - halfTurn, 0, 1, -1, 0, 0];
  const a = (s - 2*D - halfTurn) / R, sin = Math.sin(a), cos = Math.cos(a);
  return [H - R - R*cos, R*sin, sin, cos, -cos, sin, 1/R];
}

function groove(config, q) {
  const d = Math.min(q, 1-q), w = config.grooveHalfWidth;
  if (d >= w) return [0, 0];
  const sign = q < .5 ? 1 : -1;
  const a = Math.PI*d/w;
  return [config.grooveDepth*.5*(1+Math.cos(a)), -config.grooveDepth*.5*Math.sin(a)*Math.PI/w/config.pitch*sign];
}

export function createConveyor(THREE, source, {count = 1, speed = .06} = {}) {
  const {root: prototype, config} = readConveyorConfig(source);
  const beltNode = prototype.getObjectByName('belt_loop');
  let beltMaterial;
  beltNode.traverse(o => { if (o.isMesh && !beltMaterial) beltMaterial = o.material; });
  if (!beltMaterial) throw new Error('Belt material missing');
  const group = new THREE.Group(); group.name = 'conveyor';
  const staticGroup = new THREE.Group(); group.add(staticGroup);
  let belt, positions, normals, localData, ringCount, verticesPerRing, currentCount;
  let phase = 0, currentSpeed = speed, running = true, rollers = [];

  function rebuild(nextCount) {
    if (!Number.isSafeInteger(nextCount) || nextCount < 1) throw new Error('count must be a positive integer');
    currentCount = nextCount;
    staticGroup.clear(); rollers = [];
    for (let i = 0; i < nextCount; i++) {
      const part = prototype.clone(true);
      part.position.z -= i*config.moduleLength;
      part.getObjectByName('belt_loop').visible = false;
      for (const [name, visible] of [['cap_start',i===0],['cap_end',i===nextCount-1],['roller_start',i===0],['roller_end',i===nextCount-1]]) {
        const node = part.getObjectByName(name);
        if (node) {node.visible = visible; if (visible && name.startsWith('roller_')) rollers.push(node);}
      }
      staticGroup.add(part);
    }
    if (belt) {group.remove(belt); belt.geometry.dispose();}
    const perimeter = 2*nextCount*config.moduleLength + 2*Math.PI*config.radius;
    const panelCount = Math.round(perimeter/config.pitch);
    if (Math.abs(panelCount*config.pitch-perimeter) > 1e-8) throw new Error('Belt pitch does not close');
    verticesPerRing = config.section.length; ringCount = panelCount*config.samples.length;
    const vertexCount = verticesPerRing*ringCount;
    positions = new Float32Array(vertexCount*3); normals = new Float32Array(vertexCount*3);
    const uv = new Float32Array(vertexCount*2), indices = new (vertexCount>65535?Uint32Array:Uint16Array)(ringCount*verticesPerRing*6);
    localData = [];
    let ring = 0, offset = 0;
    for (let panel = 0; panel < panelCount; panel++) for (const q of config.samples) {
      const [depth, derivative] = groove(config,q), s = (panel+q)*config.pitch;
      const row = [];
      for (let j=0;j<verticesPerRing;j++) {
        const [x,h,nx,nh] = config.section[j], weight = h/config.thickness+.5;
        const scaledH = h-depth*weight, scale = 1-depth/config.thickness;
        row.push([x,scaledH,nx,nh/scale,-derivative*weight]);
        const v = ring*verticesPerRing+j;
        uv[v*2] = .02+.29*(x/config.beltWidth+.5); uv[v*2+1] = s/perimeter;
        const next = (ring+1)%ringCount, k = (j+1)%verticesPerRing;
        // Counterclockwise outward faces; the longitudinal loop closes globally.
        for (const index of [v,next*verticesPerRing+k,ring*verticesPerRing+k,v,next*verticesPerRing+j,next*verticesPerRing+k]) indices[offset++] = index;
      }
      localData.push([s,row]); ring++;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.setIndex(new THREE.BufferAttribute(indices,1));
    belt = new THREE.Mesh(geometry,beltMaterial);belt.name='moving_belt';belt.castShadow=true;belt.receiveShadow=false;belt.frustumCulled=false;group.add(belt);
    phase %= perimeter; writeGeometry();
    group.userData.collisionSurface = {xMin:-config.beltWidth/2,xMax:config.beltWidth/2,zStart:0,zEnd:-nextCount*config.moduleLength,y:config.topCenter+config.thickness/2};
  }

  function writeGeometry() {
    let index=0;
    for (const [s,row] of localData) {
      const [y,z,ty,tz,ny,nz,curvature] = sampleConveyorPath(config,currentCount,s+phase);
      for (const [x,h,nx,nh,dh] of row) {
        positions[index] = x;positions[index+1]=y+h*ny;positions[index+2]=z+h*nz;
        const tangentNormal = -nh*dh/(1+h*curvature);
        const normalY = nh*ny+tangentNormal*ty, normalZ = nh*nz+tangentNormal*tz;
        const inv = 1/Math.hypot(nx,normalY,normalZ);
        normals[index]=nx*inv;normals[index+1]=normalY*inv;normals[index+2]=normalZ*inv;index+=3;
      }
    }
    belt.geometry.attributes.position.needsUpdate=true;belt.geometry.attributes.normal.needsUpdate=true;
    for (const roller of rollers) roller.rotation.x = -phase/config.radius;
  }
  function perimeter() {return 2*currentCount*config.moduleLength+2*Math.PI*config.radius;}
  rebuild(count);
  return {
    group, config,
    update(deltaSeconds) {if (!Number.isFinite(deltaSeconds)||deltaSeconds<0) throw new Error('Invalid delta');if(running){phase=((phase+currentSpeed*deltaSeconds)%perimeter()+perimeter())%perimeter();writeGeometry();}},
    setTime(seconds) {if(!Number.isFinite(seconds))throw new Error('Invalid time');phase=((seconds*currentSpeed)%perimeter()+perimeter())%perimeter();writeGeometry();},
    setSpeed(value) {if(!Number.isFinite(value))throw new Error('Invalid speed');currentSpeed=value;},
    setPlaying(value) {running=!!value;},
    setCount(value) {rebuild(value);},
    getMetrics() {return {count:currentCount,length:currentCount*config.moduleLength,panelCount:ringCount/config.samples.length,period:perimeter(),phase,speed:currentSpeed,playing:running,vertices:positions.length/3};},
    getBeltMesh() {return belt;},
    dispose() {belt.geometry.dispose();group.removeFromParent();}
  };
}
